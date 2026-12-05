const { createDatabase }=require('./fixtures/postgres');
process.env.NODE_ENV='test';process.env.OSRM_BASE_URL='https://automatic-routing.example.test';process.env.VALHALLA_BASE_URL='https://automatic-tricycle.example.test';process.env.GEOCODING_BASE_URL='';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),postgres=require('../src/config/postgres'),request=require('supertest');
const env=require('../src/config/env'),db=require('../src/config/db');
const name='naicgo_auto_route_test_'+crypto.randomBytes(6).toString('hex');let conn,created=false,calls=0,fail=false,routeId;
const a=[120.77184,14.32178],b=[120.791221,14.3406334];
const geometry={type:'LineString',coordinates:[a,[120.7805,14.3335],b]};
db.query=async(sql,params=[],connection=conn)=>(await connection.query(sql,params))[0];
db.transaction=async fn=>{await conn.beginTransaction();try{const result=await fn(conn);await conn.commit();return result;}catch(e){await conn.rollback();throw e;}};
const originalFetch=global.fetch;
global.fetch=async(url,options)=>{calls++;if(fail)throw Error('Synthetic network failure');assert.equal(options.headers['X-Client-Id'],'naicgo-local-development');return {ok:true,json:async()=>({code:'Ok',routes:[{geometry,distance:2500,duration:350,legs:[{steps:[{mode:'driving'}]}]}]})};};
const app=require('../src/app'),{signSession}=require('../src/shared/utils/tokens');
const send=(method,url,body,id=1)=>request(app)[method]('/api'+url).set('Cookie',env.cookieName+'='+signSession({id,role:id===1?'admin':'commuter'})).send(body);
const body=()=>({name:'Automatic test route',origin:'Synthetic boarding',destination:'Synthetic drop-off',vehicle_type_id:3,
  stops:[{name:'Origin',terminal_id:1,longitude:a[0],latitude:a[1]},{name:'Destination',terminal_id:2,longitude:b[0],latitude:b[1]}],
  path:{segments:[{type:'bus',waypoints:[a,b],geometry,provider:'osrm',road_reviewed:false,duration_seconds:350,duration_basis:'routing_estimate'}]},publication_action:'draft'});
before(async()=>{
  conn=await createDatabase(name,{referenceData:false});created=true;
    await db.query("INSERT INTO users (id,username,password_hash,full_name,role,status) VALUES (1,'auto_admin','synthetic','Synthetic admin','admin','active'),(2,'auto_commuter','synthetic','Synthetic commuter','commuter','active') RETURNING id");
  await db.query("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
  for(const [id,title,p] of [[1,'Synthetic boarding',a],[2,'Synthetic drop-off',b]]){await db.query("INSERT INTO terminals (id,name,address,latitude,longitude,status,verification_status,is_demo,publication_state,verification_source,published_by) VALUES (?,?, 'Synthetic test location',?,?,'active','verified',0,'published','Synthetic test evidence',1) RETURNING id",[id,title,p[1],p[0]]);await db.query('INSERT INTO terminal_vehicle_types VALUES (?,3)',[id]);}
});
after(async()=>{global.fetch=originalFetch;if(conn){if(created){assert.match(name,/^naicgo_auto_route_test_[a-f0-9]{12}$/);await conn.dropTestDatabase();}await conn.end();}await db.pool.end();});
test('routing and destination endpoints enforce administrator access and validate before external calls',async()=>{
  assert.equal((await request(app).post('/api/admin/routes/road-preview').send({waypoints:[a,b]})).status,401);
  assert.equal((await send('post','/admin/routes/road-preview',{waypoints:[a,b]},2)).status,403);
  assert.equal((await send('post','/admin/routes/road-preview',{waypoints:[[null,14],b]})).status,400);assert.equal(calls,0);
  assert.equal((await send('post','/admin/routes/road-preview',{waypoints:[a,a]})).status,400);assert.equal(calls,0);
  assert.equal((await request(app).get('/api/admin/locations/destinations?q=abc')).status,401);
});
test('two-pin preview sends longitude first, returns proposals and caches identical requests',async()=>{
  const r=await send('post','/admin/routes/road-preview',{waypoints:[a,b],transport:'bus'});assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.data.approved,false);assert.equal(r.body.data.duration_seconds,350);assert.ok(r.body.data.distance_km>0);
  const count=calls;assert.equal((await send('post','/admin/routes/road-preview',{waypoints:[a,b],transport:'bus'})).status,200);assert.equal(calls,count);
});
test('draft save restores both route-specific pins, geometry and time without moving the terminal master pin',async()=>{
  const input=body();input.stops[0].longitude+=.0001;input.path.segments[0].waypoints[0]=[input.stops[0].longitude,a[1]];
  const r=await send('post','/admin/routes',input);assert.equal(r.status,201,JSON.stringify(r.body));routeId=r.body.data.id;
  const loaded=await send('get','/admin/routes/'+routeId);assert.equal(loaded.body.data.stops[0].longitude,input.stops[0].longitude);assert.equal(loaded.body.data.stops.at(-1).longitude,b[0]);assert.deepEqual(loaded.body.data.path.segments[0].geometry,geometry);assert.equal(loaded.body.data.path.segments[0].duration_seconds,350);
  assert.equal((await db.query('SELECT longitude FROM terminals WHERE id=1'))[0].longitude,a[0]);
});
test('generated road geometry publishes immediately; optional confirmation and saved time survive reload',async()=>{
  const input=body();input.publication_action='publish';input.accuracy_confirmed=true;
  assert.equal((await send('put','/admin/routes/'+routeId,input)).status,200);
  input.path.segments[0].road_reviewed=true;assert.equal((await send('put','/admin/routes/'+routeId,input)).status,200);
  const count=calls,r=await request(app).get('/api/routes/'+routeId);assert.equal(r.status,200);assert.equal(r.body.data.path.duration_seconds,350);assert.deepEqual(r.body.data.path.segments[0].geometry,geometry);assert.equal(calls,count);
});
test('matching verified service geometry is reused before any external routing request',async()=>{
  const count=calls,r=await send('post','/admin/routes/road-preview',{waypoints:[a,b],transport:'bus'});assert.equal(r.status,200);assert.equal(r.body.data.provider,'verified_saved_route');assert.equal(calls,count);
});
test('manually pinned boarding locations are created atomically as drafts and can publish with an explicit municipal decision',async()=>{
  const input=body();input.name='Manual pin test route';input.stops[0]={name:'Synthetic manually pinned origin',latitude:a[1]-.002,longitude:a[0]-.002};input.stops.at(-1).name='Synthetic manual drop-off';input.stops.at(-1).terminal_id=null;
  input.origin_location={address:'Synthetic pinned boarding area'};input.origin_duplicates_confirmed=true;
  input.path.segments[0].geometry={type:'LineString',coordinates:[[a[0]-.002,a[1]-.002],a,b]};input.path.segments[0].waypoints=[input.path.segments[0].geometry.coordinates[0],b];
  const r=await send('post','/admin/routes',input);assert.equal(r.status,201,JSON.stringify(r.body));const id=r.body.data.id;
  const [stop]=await db.query('SELECT * FROM route_stops WHERE route_id=? AND stop_order=1',[id]);assert.ok(stop.terminal_id);
  const [terminal]=await db.query('SELECT * FROM terminals WHERE id=?',[stop.terminal_id]);assert.equal(terminal.publication_state,'draft');
  input.stops[0].terminal_id=terminal.id;input.publication_action='publish';input.accuracy_confirmed=true;input.origin_publication_action='publish';input.path.segments[0].road_reviewed=true;
  const published=await send('put','/admin/routes/'+id,input);assert.equal(published.status,200,JSON.stringify(published.body));assert.equal((await db.query('SELECT publication_state FROM terminals WHERE id=?',[terminal.id]))[0].publication_state,'published');
});
test('publication failures roll back newly created boarding locations',async()=>{
  const before=(await db.query('SELECT COUNT(*) n FROM terminals'))[0].n;
  const input=body();input.stops[0]={name:'Rollback boarding pin',longitude:120.75,latitude:14.32};input.origin_location={};input.origin_duplicates_confirmed=true;input.publication_action='publish';input.accuracy_confirmed=true;input.origin_publication_action='publish';
  assert.equal((await send('post','/admin/routes',input)).status,422);assert.equal((await db.query('SELECT COUNT(*) n FROM terminals'))[0].n,before);
});
test('an existing terminal without coordinates accepts a route pin and publishes only after explicit boarding confirmation',async()=>{
  const t=await db.query("INSERT INTO terminals (name,address,status,verification_status,is_demo,publication_state) VALUES ('Synthetic terminal without GPS','Synthetic test location','inactive','unverified',0,'draft') RETURNING id");
  await db.query('INSERT INTO terminal_vehicle_types VALUES (?,3)',[t.insertId]);
  const input=body();input.name='Missing GPS test route';input.stops[0].terminal_id=t.insertId;input.publication_action='publish';input.accuracy_confirmed=true;input.path.segments[0].road_reviewed=true;
  assert.equal((await send('post','/admin/routes',input)).status,422);
  input.origin_publication_action='publish';const r=await send('post','/admin/routes',input);assert.equal(r.status,201,JSON.stringify(r.body));
  const [saved]=await db.query('SELECT * FROM terminals WHERE id=?',[t.insertId]);assert.equal(saved.longitude,a[0]);assert.equal(saved.latitude,a[1]);assert.equal(saved.publication_state,'published');assert.equal(saved.published_by,1);
});
test('saved destination lookup includes documented drop-off coordinates',async()=>{
  const r=await send('get','/admin/locations/destinations?q=Synthetic');assert.equal(r.status,200);assert.ok(r.body.data.results.some(x=>x.name==='Synthetic drop-off' && x.longitude===b[0]));
});
test('network failure returns an actionable error with no invented geometry',async()=>{
  fail=true;const r=await send('post','/admin/routes/road-preview',{waypoints:[[120.77,14.32],[120.78,14.33]],transport:'jeepney',use_verified:false});assert.equal(r.status,503);assert.equal(r.body.data,undefined);assert.match(r.body.message,/pins are retained/);fail=false;
});
test('cancellation prevents a queued routing request from reaching its provider',async()=>{
  const {suggestOsrm}=require('../src/modules/routes/osrm.service');const controller=new AbortController();controller.abort();let fetched=false;
  await assert.rejects(suggestOsrm([a,b],{baseUrl:'https://cancel.example.test',signal:controller.signal,fetchRoute:async()=>{fetched=true;}}));assert.equal(fetched,false);
});
test('Valhalla tricycle requests use road exclusions and reject restricted or disconnected responses',async()=>{
  const {suggestTricycle}=require('../src/modules/routes/tricycle-routing.service');
  const encode=points=>{let lat=0,lon=0,out='';const n=v=>{v=v<0?~(v<<1):v<<1;while(v>=32){out+=String.fromCharCode((32|(v&31))+63);v>>=5;}out+=String.fromCharCode(v+63);};for(const [x,y] of points){const a=Math.round(y*1e6),b=Math.round(x*1e6);n(a-lat);n(b-lon);lat=a;lon=b;}return out;};
  const data={trip:{status:0,summary:{length:2.5,time:300,has_highway:false,has_ferry:false,has_toll:false},legs:[{shape:encode(geometry.coordinates)}]}};
  const result=await suggestTricycle([a,b],{baseUrl:'https://tricycle-test.example.test',fetchRoute:async url=>{const input=JSON.parse(url.searchParams.get('json'));assert.equal(input.costing,'motor_scooter');assert.equal(input.costing_options.motor_scooter.exclude_highways,true);return {ok:true,json:async()=>data};}});
  assert.equal(result.provider,'valhalla');assert.deepEqual(result.geometry,{...geometry,coordinates:geometry.coordinates.map(p=>p.map(v=>Math.round(v*1e6)/1e6))});assert.equal(result.approved,false);
  await assert.rejects(suggestTricycle([a,b],{baseUrl:'https://tricycle-restricted.example.test',fetchRoute:async()=>({ok:true,json:async()=>({...data,trip:{...data.trip,summary:{...data.trip.summary,has_highway:true}}})})}),/restricted highway/);
});

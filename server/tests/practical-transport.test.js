const { createDatabase }=require('./fixtures/postgres');
process.env.NODE_ENV='test';process.env.OSRM_BASE_URL='https://practical-osrm.example.test';process.env.VALHALLA_BASE_URL='https://practical-foot.example.test';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),postgres=require('../src/config/postgres'),request=require('supertest');
const env=require('../src/config/env'),db=require('../src/config/db');
const schema='naicgo_practical_test_'+crypto.randomBytes(6).toString('hex');let conn,created=false,origin,destination,routeId,providerCalls=0;
const originalFetch=global.fetch;
function encode(points){let lat=0,lon=0,out='';const n=v=>{v=v<0?~(v<<1):v<<1;while(v>=32){out+=String.fromCharCode((32|(v&31))+63);v>>=5;}out+=String.fromCharCode(v+63);};for(const [x,y] of points){const a=Math.round(y*1e6),b=Math.round(x*1e6);n(a-lat);n(b-lon);lat=a;lon=b;}return out;}
global.fetch=async url=>{
 providerCalls++;const foot=url.hostname.includes('foot');
 const points=foot?JSON.parse(url.searchParams.get('json')).locations.map(p=>[p.lon,p.lat]):url.pathname.split('/').at(-1).split(';').map(p=>p.split(',').map(Number));
 const a=points[0],b=points.at(-1),coordinates=[a,[(a[0]+b[0])/2+.0001,(a[1]+b[1])/2],b];
 return {ok:true,json:async()=>foot?{trip:{status:0,summary:{length:1.234,time:456},legs:[{shape:encode(coordinates),maneuvers:[{instruction:'Synthetic walking step',length:1.234,time:456}]}]}}:{code:'Ok',routes:[{distance:2345,duration:345,geometry:{type:'LineString',coordinates},legs:[{steps:[{mode:'driving'}]}]}]}};
};
db.query=async(sql,params=[],connection=conn)=>(await connection.query(sql,params))[0];
db.transaction=async fn=>{await conn.beginTransaction();try{const result=await fn(conn);await conn.commit();return result;}catch(e){await conn.rollback();throw e;}};
const app=require('../src/app'),{signSession}=require('../src/shared/utils/tokens');
const send=(method,url,body,id=1)=>request(app)[method]('/api'+url).set('Cookie',env.cookieName+'='+signSession({id,role:id===1?'admin':'commuter'})).send(body);
before(async()=>{
 conn=await createDatabase(schema,{referenceData:false});created=true;
   await db.query("INSERT INTO users (id,username,password_hash,full_name,role,status) VALUES (1,'practical_admin','synthetic','Synthetic admin','admin','active'),(2,'practical_commuter','synthetic','Synthetic commuter','commuter','active') RETURNING id");
 await db.query("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
});
after(async()=>{global.fetch=originalFetch;if(conn){if(created){assert.match(schema,/^naicgo_practical_test_[a-f0-9]{12}$/);await conn.dropTestDatabase();}await conn.end();}await db.pool.end();});
test('minimal terminal saves publish all three types without address, evidence, dates or approval',async()=>{
 for(const id of [1,2,3]){
  const body={name:'Synthetic '+['','tricycle','jeepney','bus'][id],vehicle_type_ids:[id],latitude:14.3186+id*.003,longitude:120.766+id*.003};
  const result=await send('post','/admin/terminals',body);assert.equal(result.status,201,JSON.stringify(result.body));
  const publicResult=await request(app).get('/api/terminals/'+result.body.data.id);assert.equal(publicResult.status,200,JSON.stringify(publicResult.body));
  assert.equal(publicResult.body.data.verification_status,'unverified');assert.equal(publicResult.body.data.latitude,body.latitude);assert.equal(publicResult.body.data.longitude,body.longitude);
  const options=await send('get','/admin/options');assert.ok(options.body.data.terminals.some(t=>t.id===result.body.data.id && t.public_visible));
  if(id===3)origin=result.body.data.id;
 }
 const r=await send('post','/admin/terminals',{name:'Synthetic destination',vehicle_type_ids:[3],latitude:14.334,longitude:120.787});assert.equal(r.status,201,JSON.stringify(r.body));destination=r.body.data.id;
});
test('authentication, coordinate ranges, Naic geography, vehicle relationships and duplicate protection remain enforced',async()=>{
 assert.equal((await request(app).post('/api/admin/terminals').send({})).status,401);
 assert.equal((await send('post','/admin/terminals',{},2)).status,403);
 for(const p of [{latitude:91,longitude:120.77},{latitude:14.32,longitude:181},{latitude:14.32,longitude:null},{latitude:15,longitude:121}])assert.equal((await send('post','/admin/terminals',{name:'Rejected synthetic terminal',vehicle_type_ids:[3],...p})).status,422);
 assert.equal((await send('post','/admin/terminals',{name:'Synthetic bus',vehicle_type_ids:[3],latitude:14.3276,longitude:120.775})).status,409);
});
test('two terminal IDs generate a public suggested road route and optional fare in one transaction',async()=>{
 const result=await send('post','/admin/routes',{name:'Synthetic practical route',vehicle_type_id:3,stops:[{name:'Origin',terminal_id:origin},{name:'Destination',terminal_id:destination}],fare:25});
 assert.equal(result.status,201,JSON.stringify(result.body));routeId=result.body.data.id;
 const detail=await request(app).get('/api/routes/'+routeId);assert.equal(detail.status,200,JSON.stringify(detail.body));
 assert.equal(detail.body.data.path.generated,true);assert.equal(detail.body.data.path.duration_seconds,345);assert.equal(detail.body.data.distance_km,2.345);assert.equal(detail.body.data.fare.amount_min,25);
 assert.equal((await request(app).get('/api/fares')).body.data[0].amount_min,25);
 const found=await request(app).get('/api/routes?to=Synthetic%20practical%20route');assert.ok(found.body.data.results.some(r=>r.id===routeId));
 assert.ok((await request(app).get('/api/terminals/'+origin)).body.data.destinations.length);
 const count=providerCalls;await request(app).get('/api/routes/'+routeId);assert.equal(providerCalls,count);
 assert.equal((await send('post','/admin/routes',{name:'Duplicate route',vehicle_type_id:3,stops:[{name:'A',terminal_id:origin},{name:'B',terminal_id:destination}]})).status,409);
});
test('administrator route edits retain stop IDs, numeric boarding flags and stop-specific fare relationships',async()=>{
 const route=(await send('get','/admin/routes/'+routeId)).body.data;
 const stops=route.stops.map((s,i)=>({...s,is_boarding:i===0?1:0,is_dropoff:i===0?0:1}));
 const ids=stops.map(s=>s.id);
 const inserted=await db.query("INSERT INTO fares (route_id,passenger_category,service_type,fare_type,amount_min,effective_date,is_current,verification_status,origin_stop_id,destination_stop_id) VALUES (?,'student','standard','stop_to_stop',20,CURRENT_DATE,1,'unverified',?,?) RETURNING id",[routeId,ids[0],ids[1]]);
 const body={name:route.name,vehicle_type_id:route.vehicle_type_id,stops,path:route.path,bidirectional:true};
 assert.equal((await send('put','/admin/routes/'+routeId,body)).status,200);
 const updated=(await send('get','/admin/routes/'+routeId)).body.data;
 assert.deepEqual(updated.stops.map(s=>s.id),ids);
 assert.equal(updated.stops[0].is_dropoff,0);assert.equal(updated.stops[1].is_boarding,0);
 const [fare]=await db.query('SELECT origin_stop_id,destination_stop_id,is_current FROM fares WHERE id=?',[inserted.insertId]);
 assert.deepEqual(fare,{origin_stop_id:ids[0],destination_stop_id:ids[1],is_current:1});
 const reverse=await request(app).get('/api/routes').query({fromStopId:ids[1],toStopId:ids[0]});
 assert.ok(reverse.body.data.results.some(r=>r.id===routeId && r.match.reverse));
 assert.equal((await send('put','/admin/routes/'+routeId,{...body,bidirectional:false})).status,200);
 assert.equal((await request(app).get('/api/routes').query({fromStopId:ids[1],toStopId:ids[0]})).body.data.results.length,0);
});
test('walking directions use a pedestrian provider without verification approval',async()=>{
 const r=await request(app).post('/api/terminals/'+origin+'/directions').send({latitude:14.32,longitude:120.77,routing_consent:true});assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.data.profile,'walking');assert.equal(r.body.data.distance_metres,1234);assert.equal(r.body.data.duration_seconds,456);assert.equal(r.body.data.path.length,3);
 assert.equal((await request(app).post('/api/terminals/'+origin+'/directions').send({latitude:null,longitude:120.77,routing_consent:true})).status,422);
});
test('fare edits immediately synchronize route, terminal, fare directory and search',async()=>{
 const [fare]=await db.query('SELECT * FROM fares WHERE route_id=? AND is_current=1',[routeId]);
 const result=await send('put','/admin/fares/'+fare.id,{route_id:routeId,fare_type:'fixed',amount_min:30});assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await request(app).get('/api/routes/'+routeId)).body.data.fare.amount_min,30);
 assert.equal((await request(app).get('/api/terminals/'+origin)).body.data.published_fares[0].amount_min,30);
 assert.equal((await request(app).get('/api/fares')).body.data[0].amount_min,30);
});
test('moving a terminal preserves the pin and flags connected geometry without hiding the route',async()=>{
 const r=await send('put','/admin/terminals/'+origin,{name:'Synthetic bus',vehicle_type_ids:[3],latitude:14.328,longitude:120.7754});assert.equal(r.status,200,JSON.stringify(r.body));
 const detail=await request(app).get('/api/terminals/'+origin);assert.equal(detail.body.data.longitude,120.7754);
 const path=(await request(app).get('/api/routes/'+routeId)).body.data.path;assert.equal(path.needs_recalculation,true);assert.deepEqual(path.segments,[]);
 const adminList=await send('get','/admin/routes');assert.equal(adminList.body.data.find(x=>x.id===routeId)?.needs_recalculation,true);
 const byMunicipality=await request(app).get('/api/routes?from=Naic');assert.ok(byMunicipality.body.data.results.some(x=>x.id===routeId));
 assert.equal((await db.query('SELECT longitude FROM route_stops WHERE route_id=? AND stop_order=1',[routeId]))[0].longitude,120.7754);
});
test('deletion safeguards reject linked active terminals and archive safely after route deactivation',async()=>{
 assert.equal((await send('delete','/admin/terminals/'+origin)).status,409);
 assert.equal((await send('patch','/admin/routes/'+routeId+'/status',{status:'inactive'})).status,200);
 assert.equal((await send('delete','/admin/terminals/'+origin)).status,200);
 assert.equal((await request(app).get('/api/terminals/'+origin)).status,404);
 assert.equal((await db.query('SELECT status FROM terminals WHERE id=?',[origin]))[0].status,'archived');
 assert.equal((await send('delete','/admin/routes/'+routeId)).status,200);
 assert.equal((await db.query('SELECT COUNT(*) n FROM route_stops WHERE route_id=?',[routeId]))[0].n,2);
});

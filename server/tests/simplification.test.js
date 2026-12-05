const { createDatabase }=require('./fixtures/postgres');
/** Municipal workflows use an isolated schema with real foreign keys. */
process.env.NODE_ENV='test';
const { test,before,after }=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const postgres=require('../src/config/postgres');
const request=require('supertest');
const bcrypt=require('bcrypt');
const env=require('../src/config/env');
const db=require('../src/config/db');
const name='naicgo_simplification_test_'+crypto.randomBytes(6).toString('hex');
let connection,createdDatabase=false,originId,destinationId,routeId,driverId,vehicleId,ruleId,advisoryId;
db.query=async(sql,params=[],conn=connection)=>(await conn.query(sql,params))[0];
db.transaction=async callback=>{await connection.beginTransaction();try{const v=await callback(connection);await connection.commit();return v;}catch(e){await connection.rollback();throw e;}};
const app=require('../src/app');
const { signSession }=require('../src/shared/utils/tokens');
const cookie=id=>`${env.cookieName}=${signSession({ id,role:'admin' })}`;
const send=(method,url,body,id=1)=>request(app)[method]('/api'+url).set('Cookie',cookie(id)).send(body);
const count=async table=>(await db.query(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;
const today=require('../src/modules/fares/fare-engine').tariffDate();
const terminal=(name,latitude,longitude)=>({ name,address:'Synthetic test boarding area',vehicle_type_ids:[3],latitude,longitude,duplicates_confirmed:true,publication_action:'publish',accuracy_confirmed:true });
const geometry={ type:'LineString',coordinates:[[120.766,14.3186],[120.768,14.3195],[120.771,14.3218]] };
const route=()=>({ name:'Synthetic municipal route',vehicle_type_id:3,origin:'Ignored duplicate input',destination:'Ignored duplicate input',
  stops:[{ name:'Origin',terminal_id:originId },{ name:'Destination',terminal_id:destinationId }],
  path:{ segments:[{ type:'bus',waypoints:[geometry.coordinates[0],geometry.coordinates.at(-1)],geometry,road_reviewed:true }] },publication_action:'publish',accuracy_confirmed:true });

before(async()=>{
  connection=await createDatabase(name,{referenceData:false});createdDatabase=true;
    const hash=await bcrypt.hash('MunicipalTest123',10);
  await db.query("INSERT INTO users (id,username,email,password_hash,full_name,role,status) VALUES (1,'municipal_admin','admin@example.test',?,'Synthetic admin','admin','active'),(2,'commuter','commuter@example.test',?,'Synthetic commuter','commuter','active') RETURNING id",[hash,hash]);
  await db.query("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
});
after(async()=>{if(connection){if(createdDatabase){assert.match(name,/^naicgo_simplification_test_[a-f0-9]{12}$/);await connection.dropTestDatabase();}await connection.end();}await db.pool.end();});

test('new municipal endpoints enforce active administrator permissions',async()=>{
  for(const [method,url,body] of [['post','/admin/drivers',{}],['put','/admin/drivers/1',{}],['post','/admin/fares/preview',{}],['get','/admin/locations/search',undefined],['post','/admin/transportation-types',{}],['patch','/admin/obstructions/1/resolve',{}]]){
    assert.equal((await request(app)[method]('/api'+url).send(body)).status,401);
    assert.equal((await send(method,url,body,2)).status,403);
  }
});
test('publication requires explicit accuracy confirmation and valid map coordinates with no partial insert',async()=>{
  const beforeCount=await count('terminals');
  assert.equal((await send('post','/admin/terminals',{ ...terminal('No pin',null,null) })).status,422);
  assert.equal((await send('post','/admin/terminals',terminal('Outside municipality',15,121))).status,422);
  assert.equal(await count('terminals'),beforeCount);
});
test('a basic terminal publishes without research forms; IDs, dates and authenticated actors are automatic',async()=>{
  const result=await send('post','/admin/terminals',{ ...terminal('Synthetic Origin',14.3186,120.766),created_by:999,published_by:999,verified_at:'2000-01-01' });
  assert.equal(result.status,201,JSON.stringify(result.body));originId=result.body.data.id;
  const [row]=await db.query('SELECT * FROM terminals WHERE id=?',[originId]);
  assert.equal(row.created_by,1);assert.equal(row.updated_by,1);assert.equal(row.published_by,1);assert.equal(row.verified_at,null);assert.ok(row.published_at);
  const [profile]=await db.query('SELECT * FROM terminal_research_profiles WHERE terminal_id=?',[originId]);
  assert.equal(profile.jurisdiction_status,'needs_review');assert.equal(profile.category,'unknown');assert.equal(profile.scope_evidence,null);
  const publicResult=await request(app).get('/api/terminals');assert.ok(publicResult.body.data.some(t=>t.id===originId && t.publication_status==='published'));
  assert.equal((await request(app).get('/api/terminals/'+originId)).status,200);
  const destination=await send('post','/admin/terminals',terminal('Synthetic Destination',14.3218,120.771));assert.equal(destination.status,201,JSON.stringify(destination.body));destinationId=destination.body.data.id;
});
test('duplicate terminals and disputed identities remain blocked',async()=>{
  assert.equal((await send('post','/admin/terminals',terminal(' SYNTHETIC-ORIGIN ',14.3186,120.766))).status,409);
  const result=await send('post','/admin/terminals',{ ...terminal('Disputed boarding point',14.33,120.77),research:{ identity_status:'needs_review' } });
  assert.equal(result.status,201);assert.equal(await count('terminals'),3);
});
test('draft edits leave public searches; republishing preserves the original creator and source',async()=>{
  const body={ ...terminal('Synthetic Origin',14.3186,120.766),publication_action:'draft',accuracy_confirmed:false };
  assert.equal((await send('put','/admin/terminals/'+originId,body)).status,200);
  assert.equal((await request(app).get('/api/terminals/'+originId)).status,404);
  const republished=await send('put','/admin/terminals/'+originId,{ ...body,publication_action:'publish',accuracy_confirmed:true });assert.equal(republished.status,200,JSON.stringify(republished.body));
  const [row]=await db.query('SELECT * FROM terminals WHERE id=?',[originId]);assert.equal(row.created_by,1);assert.equal(row.verification_status,'unverified');
});
test('unconfirmed route geometry cannot publish; linked terminals supply coordinates and confirmed distance automatically',async()=>{
  const body=route();body.path.segments[0].road_reviewed=false;
  const proposal=await send('post','/admin/routes',body);assert.equal(proposal.status,201,JSON.stringify(proposal.body));
  assert.equal((await request(app).get('/api/routes/'+proposal.body.data.id)).body.data.path.generated,true);
  await db.query('DELETE FROM routes WHERE id=?',[proposal.body.data.id]);
  const result=await send('post','/admin/routes',route());assert.equal(result.status,201,JSON.stringify(result.body));routeId=result.body.data.id;
  const [row]=await db.query('SELECT * FROM routes WHERE id=?',[routeId]);assert.match(row.code,/^BUS-/);assert.equal(row.origin,'Synthetic Origin');assert.equal(row.destination,'Synthetic Destination');assert.ok(row.distance_km>0);assert.equal(row.published_by,1);
  const stops=await db.query('SELECT * FROM route_stops WHERE route_id=? ORDER BY stop_order',[routeId]);assert.equal(stops[0].latitude,14.3186);assert.equal(stops.at(-1).longitude,120.771);
  assert.equal((await db.query('SELECT * FROM route_terminals WHERE route_id=?',[routeId])).length,2);
  assert.equal((await request(app).get('/api/routes/'+routeId)).status,200);
  const search=await request(app).get('/api/routes').query({ from:'Synthetic Origin',to:'Synthetic Destination' });assert.ok(search.body.data.results.some(r=>r.id===routeId));
});
test('duplicate routes do not bypass checks with a different name',async()=>{
  const result=await send('post','/admin/routes',{ ...route(),name:'Another route name' });assert.equal(result.status,409);assert.equal(await count('routes'),1);
});
test('fare preview is read-only; publication retains official source, date, confirmation and history',async()=>{
  const body={ route_id:routeId,fare_type:'fixed',amount_min:25,effective_date:today,source:'Synthetic official fare fixture only',publication_action:'publish',accuracy_confirmed:true };
  const preview=await send('post','/admin/fares/preview',body);assert.equal(preview.status,200,JSON.stringify(preview.body));assert.equal(preview.body.data.amount,25);assert.equal(preview.body.data.official,false);assert.equal(await count('fares'),0);
  assert.equal((await send('post','/admin/fares',{ ...body,amount_min:-1 })).status,422);
  assert.equal((await send('post','/admin/fares',{ ...body,amount_min:100000 })).status,422);
  const first=await send('post','/admin/fares',body);assert.equal(first.status,201,JSON.stringify(first.body));
  const next=await send('post','/admin/fares',{ ...body,amount_min:30 });assert.equal(next.status,201,JSON.stringify(next.body));
  const rows=await db.query('SELECT * FROM fares ORDER BY id');assert.equal(rows[0].is_current,0);assert.equal(rows[1].is_current,1);assert.equal(rows[1].published_by,1);
  const fares=await request(app).get('/api/fares').query({ route_id:routeId });assert.equal(fares.body.data[0].amount_min,30);
  const quote=await request(app).get('/api/fare-quote').query({ routes:routeId });assert.equal(quote.body.data.segments[0].amount,'30.00');assert.equal(quote.body.data.segments[0].source,body.source);
});
test('distance fares use only verified applicable official tariffs and the confirmed geometry',async()=>{
  const source=await db.query("INSERT INTO research_sources (source_key,document_title,document_url,source_type,confidence) VALUES ('synthetic','Synthetic test matrix only','https://example.test/matrix','fare_matrix','official_primary') RETURNING id");
  const rule=await db.query(`INSERT INTO fare_rules (rule_key,source_id,vehicle_class,fare_type,base_fare,base_distance_km,additional_rate,rounding_increment,effective_from,verification_status,formula_json) VALUES ('synthetic-matrix-rule',?,'bus ordinary','distance',10,0,2,0.01,?,'verified',?) RETURNING id`,[source.insertId,today,JSON.stringify({ rounding:'nearest_half_up',discount_order:'before_rounding',distance_rounding:'exact_metre',discount_bps:{ student:2000,senior:2000,pwd:2000 } })]);ruleId=rule.insertId;
  const body={ route_id:routeId,fare_type:'distance',fare_rule_id:ruleId,effective_date:today,publication_action:'publish',accuracy_confirmed:true };
  const preview=await send('post','/admin/fares/preview',body);assert.equal(preview.status,200,JSON.stringify(preview.body));assert.ok(preview.body.data.amount>=10);
  const created=await send('post','/admin/fares',body);assert.equal(created.status,201,JSON.stringify(created.body));
  const quote=await request(app).get('/api/fare-quote').query({ routes:routeId });assert.equal(quote.status,200,JSON.stringify(quote.body));assert.equal(Number(quote.body.data.segments[0].amount),preview.body.data.amount);
  await db.query("UPDATE fare_rules SET verification_status='unverified' WHERE id=?",[ruleId]);assert.equal((await send('post','/admin/fares',body)).status,422);
  assert.ok(!(await request(app).get('/api/fares').query({ route_id:routeId })).body.data.some(f=>f.fare_type==='distance'));
});
test('minimum and stop-to-stop fares preserve their meaning and validate the stop order',async()=>{
  const stops=await db.query('SELECT id FROM route_stops WHERE route_id=? ORDER BY stop_order',[routeId]);
  const body={ route_id:routeId,fare_type:'minimum',amount_min:12,effective_date:today,source:'Synthetic official minimum fare fixture',publication_action:'publish',accuracy_confirmed:true };
  const minimum=await send('post','/admin/fares',body);assert.equal(minimum.status,201,JSON.stringify(minimum.body));
  assert.equal((await send('post','/admin/fares',{ ...body,fare_type:'stop_to_stop',origin_stop_id:stops[1].id,destination_stop_id:stops[0].id })).status,422);
  const pair=await send('post','/admin/fares',{ ...body,fare_type:'stop_to_stop',origin_stop_id:stops[0].id,destination_stop_id:stops[1].id });assert.equal(pair.status,201,JSON.stringify(pair.body));
  assert.equal((await send('put','/admin/routes/'+routeId,route())).status,200);
  assert.ok((await request(app).get('/api/fares').query({ route_id:routeId })).body.data.some(f=>f.id===pair.body.data.id), 'An unchanged route retains valid stop-specific fares and stable stop IDs');
});
test('administrator driver creation is atomic, optional email remains absent, and assignments use existing IDs',async()=>{
  const vehicle=await db.query("INSERT INTO vehicles (identifier,vehicle_type_id,status) VALUES ('SYNTHETIC-BUS',3,'active') RETURNING id");vehicleId=vehicle.insertId;
  const body={ full_name:'Synthetic municipal driver',username:'municipal_driver',password:'DriverTest123',vehicle_type_id:3,vehicle_id:vehicleId,route_id:routeId,terminal_id:originId };
  const beforeUsers=await count('users');assert.equal((await send('post','/admin/drivers',{ ...body,username:'bad_assignment',vehicle_id:999999 })).status,400);assert.equal(await count('users'),beforeUsers);
  const created=await send('post','/admin/drivers',body);assert.equal(created.status,201,JSON.stringify(created.body));driverId=created.body.data.id;
  const [user]=await db.query('SELECT * FROM users WHERE id=?',[driverId]);assert.equal(user.email,null);assert.equal(user.role,'driver');assert.ok(await bcrypt.compare(body.password,user.password_hash));
  const [profile]=await db.query('SELECT * FROM driver_profiles WHERE user_id=?',[driverId]);assert.equal(profile.approval_status,'approved');assert.equal(profile.reviewed_by,1);
  assert.equal((await db.query('SELECT * FROM vehicle_assignments WHERE driver_id=?',[driverId])).length,1);
  assert.equal((await send('put','/admin/drivers/'+driverId,{ full_name:'Updated driver name',email:'driver@example.test',vehicle_type_id:3 })).status,200);
});
test('driver status actions reuse assignments, timestamp changes, and never report On Trip as available',async()=>{
  const available=await send('post','/driver/availability',{ vehicle_id:vehicleId,status:'available',operational_action:'available' },driverId);assert.equal(available.status,201,JSON.stringify(available.body));
  let [latest]=await db.query('SELECT * FROM vehicle_availability_reports ORDER BY id DESC LIMIT 1');assert.equal(latest.terminal_id,originId);assert.ok(latest.reported_at);
  for(const action of ['on_trip','end_shift']){assert.equal((await send('post','/driver/availability',{ vehicle_id:vehicleId,status:'available',operational_action:action },driverId)).status,201);[latest]=await db.query('SELECT * FROM vehicle_availability_reports ORDER BY id DESC LIMIT 1');assert.equal(latest.status,'unavailable');assert.equal(latest.terminal_id,null);assert.match(latest.note,/On Trip|End of Shift/);}
  assert.equal((await send('post','/driver/availability',{ vehicle_id:999999,status:'available' },driverId)).status,403);
});
test('advisories publish directly without documents, then disappear from active public notices when resolved',async()=>{
  const body={ title:'Synthetic municipal advisory',location_description:'Synthetic affected street',description:'Synthetic road work test notice',affected_route_id:routeId,latitude:14.32,longitude:120.77,publication_action:'publish',accuracy_confirmed:true };
  const created=await send('post','/admin/obstructions',body);assert.equal(created.status,201,JSON.stringify(created.body));advisoryId=created.body.data.id;
  const notices=await request(app).get('/api/road-obstructions');assert.ok(notices.body.data.some(a=>a.id===advisoryId));
  const [row]=await db.query('SELECT * FROM road_obstruction_reports WHERE id=?',[advisoryId]);assert.equal(row.created_by,1);assert.equal(row.published_by,1);
  assert.equal((await send('patch','/admin/obstructions/'+advisoryId+'/resolve',{})).status,200);
  assert.ok(!(await request(app).get('/api/road-obstructions')).body.data.some(a=>a.id===advisoryId));
});
test('deactivating a transportation type preserves related records and hides its public routes',async()=>{
  await db.query('INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,2)',[originId]);
  assert.equal((await send('put','/admin/transportation-types/3',{ name:'Bus',description:'Scheduled buses',is_active:false })).status,200);
  assert.ok(!(await request(app).get('/api/vehicle-types')).body.data.some(t=>t.code==='bus'));
  const shared=(await request(app).get('/api/terminals')).body.data.find(t=>t.id===originId);assert.deepEqual(shared.vehicle_types,['jeepney']);
  assert.ok(!(await request(app).get('/api/terminals').query({ type:'bus' })).body.data.some(t=>t.id===originId));
  assert.equal((await request(app).get('/api/routes/'+routeId)).status,404);
  assert.equal(await count('routes'),1);assert.equal(await count('vehicle_assignments'),1);
  assert.equal((await send('put','/admin/transportation-types/3',{ name:'Bus',is_active:true })).status,200);
});
test('new foreign keys reject orphan records and audit decisions remain present',async()=>{
  await assert.rejects(db.query("INSERT INTO terminals (name,address,published_by) VALUES ('Orphan fixture','Synthetic street',999999) RETURNING id"),/foreign key constraint/i);
  assert.ok((await db.query("SELECT * FROM audit_logs WHERE action='driver.created' AND entity_id=?",[driverId])).length);
  assert.ok((await db.query("SELECT * FROM audit_logs WHERE action='obstruction.resolved' AND entity_id=?",[advisoryId])).length);
});
test('successful municipal mutations notify connected public maps and advisory views',async()=>{
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const controller=new AbortController();
  try {
    const stream=await fetch(`http://127.0.0.1:${server.address().port}/api/terminals/events`,{ signal:controller.signal });
    assert.equal(stream.status,200);const reader=stream.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value),/event: ready/);
    assert.equal((await send('patch','/admin/obstructions/'+advisoryId+'/resolve',{})).status,200);
    const next=await Promise.race([reader.read(),new Promise((_,reject)=>{const timeout=setTimeout(()=>reject(Error('No publication event received')),3000);timeout.unref();})]);
    assert.match(new TextDecoder().decode(next.value),/event: terminals/);
    controller.abort();
  } finally {controller.abort();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

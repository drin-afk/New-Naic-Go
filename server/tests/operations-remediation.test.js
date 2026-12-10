const { createDatabase }=require('./fixtures/postgres');
process.env.NODE_ENV='test';
process.env.OSRM_BASE_URL='';process.env.VALHALLA_BASE_URL='';
const crypto=require('node:crypto');
const name='naicgo_api_test_'+crypto.randomBytes(8).toString('hex');process.env.PGDATABASE=name;
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),postgres=require('../src/config/postgres'),request=require('supertest');
const env=require('../src/config/env'),db=require('../src/config/db'),{signSession}=require('../src/shared/utils/tokens'),app=require('../src/app');
const {municipalDate}=require('../src/shared/utils/publication');
let connection,created=false;
const send=(method,url,body,id=1)=>request(app)[method]('/api'+url).set('Cookie',env.cookieName+'='+signSession({id,role:id===1?'admin':'driver'})).send(body);
before(async()=>{
  connection=await createDatabase(name,{referenceData:true});created=true;
    await db.query("INSERT INTO users (id,username,password_hash,full_name,role,status) VALUES (1,'synthetic_admin','unusable','Synthetic admin','admin','active'),(2,'synthetic_driver','unusable','Synthetic driver','driver','active'),(3,'synthetic_replacement','unusable','Synthetic replacement','driver','active') RETURNING id");
  await db.query("INSERT INTO driver_profiles (user_id,vehicle_type_id,approval_status) VALUES (2,1,'approved'),(3,1,'approved')");
  await require('./fixtures/load-transport')(db.query);
});
after(async()=>{await db.pool.end();if(created){assert.match(name,/^naicgo_api_test_[a-f0-9]{16}$/);await connection.dropTestDatabase();}await connection?.end();});
async function assignment(start=municipalDate(),end=null,driver=2) {
  return (await db.query("INSERT INTO vehicle_assignments (driver_id,vehicle_id,route_id,terminal_id,start_date,end_date,is_active,assigned_by) VALUES (?,1,3,1,?,?,1,1) RETURNING id",[driver,start,end])).insertId;
}
test('NG-005 future/expired/inactive assignments reject vehicle edits and availability',async()=>{
  for(const [start,end,active] of [['2099-01-01',null,1],['2000-01-01','2000-01-02',1],[municipalDate(),null,0]]){
    await db.query('DELETE FROM vehicle_assignments');const id=await assignment(start,end);await db.query('UPDATE vehicle_assignments SET is_active=? WHERE id=?',[active,id]);
    assert.equal((await send('patch','/driver/vehicles/1',{description:'Synthetic change'},2)).status,403);
    assert.equal((await send('post','/driver/availability',{vehicle_id:1,status:'available'},2)).status,403);
    assert.equal((await send('get','/driver/vehicles',undefined,2)).body.data.length,0);
    assert.equal((await send('get','/driver/dashboard',undefined,2)).body.data.assignments.length,0);
  }
});
test('NG-005 inclusive Manila start/end dates permit current actions and preserve historical views',async()=>{
  await db.query('DELETE FROM vehicle_assignments');await assignment(municipalDate(),municipalDate());
  assert.equal((await send('patch','/driver/vehicles/1',{description:'Synthetic change'},2)).status,200);
  assert.equal((await send('post','/driver/availability',{vehicle_id:1,status:'available',terminal_id:1},2)).status,201);
  assert.equal((await send('get','/driver/assignments',undefined,2)).body.data.length,1);
});
test('NG-007 public summaries exclude suspended/unapproved/inactive or reassigned reports',async()=>{
  const availability=require('../src/modules/vehicles/availability.service');
  const count=async()=>[(await availability.byTerminal(1)).available,(await availability.byRoutes([3])).get(3).available,(await availability.list()).available];
  assert.deepEqual(await count(),[1,1,1]);
  await db.query("UPDATE users SET status='suspended' WHERE id=2");assert.deepEqual(await count(),[0,0,0]);
  await db.query("UPDATE users SET status='active' WHERE id=2");await db.query("UPDATE driver_profiles SET approval_status='pending' WHERE user_id=2");assert.deepEqual(await count(),[0,0,0]);
  await db.query("UPDATE driver_profiles SET approval_status='approved' WHERE user_id=2");
  await db.query('UPDATE vehicle_assignments SET is_active=0');await assignment(municipalDate(),null,3);assert.deepEqual(await count(),[0,0,0]);
  assert.equal((await send('post','/driver/availability',{vehicle_id:1,status:'available',terminal_id:1},3)).status,201);assert.deepEqual(await count(),[1,1,1]);
  assert.equal((await db.query('SELECT COUNT(*) n FROM vehicle_availability_reports'))[0].n,2);
});
test('NG-005 overlap validation permits disjoint historical/future ranges and rejects overlapping ones',async()=>{
  await db.query('UPDATE vehicle_assignments SET is_active=0');
  const body={driver_id:2,vehicle_id:1,route_id:3,terminal_id:1,start_date:'2090-01-01',end_date:'2090-01-31'};
  assert.equal((await send('post','/admin/assignments',body)).status,201);
  assert.equal((await send('post','/admin/assignments',{...body,start_date:'2090-01-31',end_date:'2090-02-10'})).status,409);
  assert.equal((await send('post','/admin/assignments',{...body,start_date:'2090-02-01',end_date:'2090-02-10'})).status,201);
  assert.equal((await send('post','/admin/assignments',{...body,start_date:'2090-03-02',end_date:'2090-03-01'})).status,400);
});
test('NG-008 malformed stored geometries never break healthy routes, location search or admin warnings',async()=>{
  // Model a pre-migration damaged row; the current DB contract rejects [null].
  await assert.rejects(db.query('UPDATE route_paths SET segments=? WHERE route_id=1',['[null]']));
  await db.query('ALTER TABLE route_paths DROP CONSTRAINT chk_route_segment_objects');
  const [{segments}]=await db.query('SELECT segments FROM route_paths WHERE route_id=1');
  for(const value of ['null','{}','[null]','[{"type":"jeepney","geometry":{"type":"Polygon","coordinates":[]}}]','[{"type":"jeepney","geometry":{"type":"LineString","coordinates":[[181,14],[120,14]]}}]']){
    await db.query('UPDATE route_paths SET segments=? WHERE route_id=1',[value]);
    const r=await request(app).get('/api/routes');assert.equal(r.status,200);assert.ok(r.body.data.results.some(r=>r.id===2));
    assert.equal((await request(app).get('/api/routes/1')).body.data.path,null);
    const admin=await send('get','/admin/routes/1');assert.equal(admin.status,200);assert.match(admin.body.data.path.warning,/invalid/);
    assert.equal((await request(app).get('/api/places?q=Town')).status,200);
  }
  await db.query('UPDATE route_paths SET segments=? WHERE route_id=1',[segments]);
  await require('../src/scripts/migrateGeometryGuard').migrateGeometryGuard(db.query);
});
test('NG-009 invalid pagination is controlled for every shared pagination API',async()=>{
  for(const endpoint of ['/admin/users','/admin/routes','/admin/terminals','/admin/drivers','/admin/vehicles','/admin/assignments','/admin/audit-logs']){
    for(const value of ['-1','0','1e20','1.5','12abc','9007199254740992','999999999999999999999999999'])assert.equal((await send('get',endpoint+'?page='+value)).status,400,endpoint+value);
    assert.equal((await send('get',endpoint+'?pageSize=201')).status,400);
  }
});
test('NG-010 analytics JSON and CSV reject impossible dates and reversed ranges',async()=>{
  for(const suffix of ['', '&format=csv'])for(const range of ['from=2026-02-30','to=2026-13-01','from=2025-02-29','from=2026-12-01&to=2026-01-01','from=bad','from=']){
    const r=await send('get','/admin/analytics/routes?'+range+suffix);assert.equal(r.status,400);assert.ok(r.body.errors.length);
  }
  assert.equal((await send('get','/admin/analytics/routes?from=2024-02-29&to=2024-03-01')).status,200);
});
test('NG-020 supported categories remain editable, duplicate and unsupported creation are rejected',async()=>{
  assert.equal((await send('post','/admin/transportation-types',{name:'Bus'})).status,409);
  assert.equal((await send('post','/admin/transportation-types',{name:'Boat'})).status,400);
  assert.equal((await send('put','/admin/transportation-types/3',{name:'Bus',is_active:false})).status,200);
  assert.equal((await send('put','/admin/transportation-types/3',{name:'Bus',is_active:true})).status,200);
});
test('NG-022 lean location projection preserves saved IDs, coordinates, ordering and publication gates',async()=>{
  const routes=require('../src/modules/routes/route.service'),journey=require('../src/modules/routes/journey.service');
  const original=await journey.locations(await routes.loadRoutes()),lean=await journey.locations(await require('../src/modules/routes/location-projection').locationRoutes());
  const project=all=>all.map(p=>({key:p.key,name:p.name,latitude:p.latitude,longitude:p.longitude,terminal_id:p.terminal_id,stop_id:p.stop_id}));
  assert.deepEqual(project(lean),project(original));
  await db.query("UPDATE routes SET status='inactive' WHERE id=1");
  assert.ok(!(await require('../src/modules/routes/location-projection').locationRoutes()).some(r=>r.id===1));
});
test('NG-024 endpoint warning does not rewrite an unconfirmed route name or destination',()=>{
  const {routeNameWarning}=require('../src/modules/routes/route-warnings');
  const route={name:'Hillsview – Naic Town Plaza',origin:'Hillsview',destination:'Naic Grand Central Terminal'};
  assert.match(routeNameWarning(route),/municipal/);assert.equal(route.name,'Hillsview – Naic Town Plaza');
  assert.equal(routeNameWarning({name:'Hillsview – Plaza',origin:'Hillsview',destination:'Plaza'}),null);
});
test('NG-006 administrator email change invalidates outstanding verification and recovery links',async()=>{
  await db.query('UPDATE users SET email=?,email_verified_at=NOW() WHERE id=2',['old@example.test']);
  const tokens={};
  for(const table of ['email_verification_tokens','password_reset_tokens']){
    const token=crypto.randomBytes(32).toString('hex');tokens[table]=token;
    await db.query(`INSERT INTO ${table} (user_id,token_hash,target_email,expires_at) VALUES (2,?,?,(NOW() + INTERVAL '1 hour'))`,[require('../src/shared/utils/tokens').sha256(token),'old@example.test']);
  }
  const r=await send('put','/admin/drivers/2',{full_name:'Synthetic updated driver',email:'replacement@example.test',vehicle_type_id:1});assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal((await db.query('SELECT email_verified_at FROM users WHERE id=2'))[0].email_verified_at,null);
  for(const [table,token] of Object.entries(tokens)){
    assert.ok((await db.query(`SELECT used_at FROM ${table} WHERE token_hash=?`,[require('../src/shared/utils/tokens').sha256(token)]))[0].used_at);
    const endpoint=table==='email_verification_tokens'?'verify-email':'reset-password';
    assert.equal((await request(app).post('/api/auth/'+endpoint).send({token,password:'SyntheticNew123!',confirm_password:'SyntheticNew123!'})).status,400);
  }
});

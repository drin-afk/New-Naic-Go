const { createDatabase }=require('./fixtures/postgres');
/** Real foreign-key cleanup regression; only a disposable test database is mutated. */
process.env.NODE_ENV = 'test';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const postgres=require('../src/config/postgres');
const request = require('supertest');
const { spawnSync } = require('node:child_process');
const env = require('../src/config/env');
const db = require('../src/config/db');
const name = 'naicgo_cleanup_test_' + crypto.randomBytes(6).toString('hex');
let conn, created = false;
const execute = async (sql, params = []) => (await conn.query(sql, params))[0];
db.query = execute;
db.transaction = async callback => {
  await conn.beginTransaction();
  try { const result = await callback(conn); await conn.commit(); return result; }
  catch (error) { await conn.rollback(); throw error; }
};
const { cleanTransportation, checkRelationships } = require('../src/modules/transport/cleanup.service');
const app = require('../src/app');
const { signSession } = require('../src/shared/utils/tokens');
const cookie = `${env.cookieName}=${signSession({ id:1, role:'admin' })}`;
const count = async table => (await execute('SELECT COUNT(*) AS n FROM ' + table))[0].n;
const tableHash = async table => crypto.createHash('sha256').update(JSON.stringify(await execute('SELECT * FROM ' + table))).digest('hex');

before(async () => {
  conn=await createDatabase(name,{referenceData:true});created=true;
    await execute("INSERT INTO users (id,username,password_hash,full_name,role,status) VALUES (1,'cleanup_admin','preserved-hash','Preserved administrator','admin','active'),(2,'cleanup_driver','preserved-driver-hash','Preserved driver','driver','active'),(3,'cleanup_commuter','preserved-commuter-hash','Preserved commuter','commuter','active') RETURNING id");
  await execute("INSERT INTO driver_profiles (user_id,vehicle_type_id,approval_status) VALUES (2,2,'approved')");
  await execute('INSERT INTO commuter_profiles (user_id) VALUES (3)');
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/transport.sql'), 'utf8').replace(/^--.*$/gm, '');
  for (const statement of fixture.split(';').map(s => s.trim()).filter(Boolean)) await execute(statement);
  await execute("INSERT INTO terminals (id,name,address,latitude,longitude,status,verification_status,verified_at,verification_source,is_demo,publication_state,published_by) VALUES (100,'Preserved facility','Preserved address',14.32,120.77,'active','verified',CURRENT_DATE,'Synthetic test facility evidence',0,'published',1),(101,'Naic Grand Central Terminal','Placeholder address',14.319,120.7665,'active','verified',NULL,NULL,0,NULL,NULL) RETURNING id");
  await execute("UPDATE terminals SET barangay='Town Proper (demo)',description='Demonstration terminal',operating_hours='5 AM (demo)' WHERE id=101");
  await execute('INSERT INTO terminal_vehicle_types VALUES (100,2),(101,2)');
  await execute("INSERT INTO terminal_research_profiles (terminal_id) VALUES (100),(101)");
  await execute("INSERT INTO routes (id,code,name,origin,destination,vehicle_type_id,status,verification_status,verified_at,source_reference) VALUES (100,'PRESERVED','Preserved service','Preserved facility','Preserved drop-off',2,'active','verified',CURRENT_DATE,'Synthetic test service evidence'),(101,'PENDING','Preserved pending service','Unknown boarding','Unknown destination',2,'inactive','unverified',NULL,'Synthetic pending evidence') RETURNING id");
  await execute("INSERT INTO route_terminals VALUES (100,100,'origin')");
  await execute("INSERT INTO route_stops (route_id,stop_order,name,terminal_id,latitude,longitude,is_boarding,is_dropoff) VALUES (100,1,'Preserved facility',100,14.32,120.77,1,0),(100,2,'Preserved drop-off',NULL,14.33,120.78,0,1) RETURNING id");
  const coords = [[120.77,14.32],[120.78,14.33]];
  await execute("INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km) VALUES (100,?,'Synthetic reviewed service geometry',1,1)", [JSON.stringify([{ type:'jeepney',waypoints:coords,geometry:{ type:'LineString',coordinates:coords },road_reviewed:true }])]);
  await execute("INSERT INTO fares (route_id,fare_type,amount_min,amount_max,verification_status,verified_at,source,effective_date,is_current) VALUES (100,'fixed',20,20,'verified',CURRENT_DATE,'Synthetic documented fare','2020-01-01',1),(100,'fixed',20,20,'verified',CURRENT_DATE,'Synthetic documented fare','2020-01-01',1) RETURNING id");
  await execute("INSERT INTO fares (route_id,fare_type,verification_status,is_current) VALUES (101,'requires_confirmation','unverified',0) RETURNING id");
  await execute("INSERT INTO vehicle_assignments (driver_id,vehicle_id,route_id,start_date,notes) VALUES (2,3,1,CURRENT_DATE,'Demo assignment') RETURNING id");
  await execute("INSERT INTO vehicle_availability_reports (driver_id,vehicle_id,terminal_id,status,note) VALUES (2,3,1,'available','Demo seeded availability') RETURNING id");
  await execute("INSERT INTO driver_reports (reference_no,commuter_id,vehicle_type_id,vehicle_id,route_id,incident_date,category,description) VALUES ('REAL-PRESERVE',3,2,3,1,CURRENT_DATE,'other','A genuine historical report must survive removal of a fictional selection') RETURNING id");
});
after(async () => {
  if (conn) {
    if (created) { assert.match(name, /^naicgo_cleanup_test_[a-f0-9]{12}$/); await conn.dropTestDatabase(); }
    await conn.end();
  }
  await db.pool.end();
});

test('public APIs reject flagged records even when an advisory is marked verified', async () => {
  for (const url of ['/api/routes/1','/api/terminals/1']) assert.equal((await request(app).get(url)).status,404);
  assert.deepEqual((await request(app).get('/api/road-obstructions')).body.data,[]);
  assert.equal((await request(app).get('/api/availability')).body.data.vehicles.length,0);
  assert.deepEqual((await request(app).get('/api/routes?type=jeepney')).body.data.results.map(r=>r.id),[100]);
  assert.deepEqual((await request(app).get('/api/fares')).body.data.map(f=>f.route_id),[100,100]);
});

test('cleanup rolls back completely when validation or a later operation fails', async () => {
  const before = await tableHash('terminals');
  await assert.rejects(db.transaction(async () => {
    await cleanTransportation(execute);
    throw Error('simulated post-cleanup failure');
  }), /simulated/);
  assert.equal(await tableHash('terminals'),before);
  assert.equal(await count('routes'),8);
  assert.equal(await count('vehicles'),5);
});

test('cleanup removes confirmed fiction and duplicate fares while preserving accounts, genuine evidence and pending records', async () => {
  const accounts = await tableHash('users');
  const result = await db.transaction(() => cleanTransportation(execute));
  assert.equal(result.removed.terminals,5);
  assert.equal(result.removed.routes,6);
  assert.equal(result.removed.fares,9);
  assert.equal(result.removed.duplicate_fares,1);
  assert.equal(result.removed.empty_fare_placeholders,1);
  assert.equal(await tableHash('users'),accounts);
  assert.equal(await count('driver_profiles'),1); assert.equal(await count('commuter_profiles'),1);
  assert.equal(await count('vehicles'),0); assert.equal(await count('vehicle_assignments'),0); assert.equal(await count('vehicle_availability_reports'),0);
  assert.equal(await count('routes'),2); assert.equal(await count('terminals'),2);
  const [grand] = await execute('SELECT * FROM terminals WHERE id=101');
  assert.equal(grand.name,'Naic Grand Central Terminal'); assert.equal(grand.latitude,null); assert.equal(grand.operating_hours,null); assert.equal(grand.description,null); assert.equal(grand.verification_status,'needs_review');
  const [historical] = await execute("SELECT * FROM driver_reports WHERE reference_no='REAL-PRESERVE'");
  assert.equal(historical.route_id,null); assert.equal(historical.vehicle_id,null);
  assert.equal((await request(app).get('/api/routes/100')).status,200);
  assert.equal((await request(app).get('/api/routes/101')).status,404);
  assert.equal((await request(app).get('/api/routes/100')).body.data.fare.amount_min,20);
  assert.equal((await checkRelationships(execute)).orphaned_references,0);
});

test('repeated cleanup preserves later municipal edits and never generates replacement records', async () => {
  await execute("UPDATE terminals SET description='Later municipal correction' WHERE id=101");
  const before = await tableHash('terminals');
  const result = await db.transaction(() => cleanTransportation(execute));
  assert.equal(result.removed.terminals,0); assert.equal(result.removed.routes,0); assert.equal(result.removed.fares,0);
  assert.equal(await tableHash('terminals'),before);
  assert.equal(await count('routes'),2);
});

test('new demo records cannot be submitted through administrator validators', async () => {
  for (const [url,body] of [
    ['/api/admin/terminals',{name:'Rejected demo',address:'Test address',verification_status:'demo'}],
    ['/api/admin/routes',{name:'Rejected demo',origin:'Test origin',destination:'Test destination',vehicle_type_id:2,verification_status:'demo'}],
    ['/api/admin/fares',{route_id:100,fare_type:'fixed',amount_min:20,verification_status:'demo'}],
  ]) assert.equal((await request(app).post(url).set('Cookie',cookie).send(body)).status,422);
});

test('retired generation commands exit before opening a database connection', () => {
  for (const script of ['seedDemoUsers.js','seedOperationalAndDemoData.js']) {
    const result = spawnSync(process.execPath,[path.resolve(__dirname,'../src/scripts',script)],{ encoding:'utf8',windowsHide:true,env:{ ...process.env,PGDATABASE:name } });
    assert.equal(result.status,1); assert.match(result.stderr,/removed/);
  }
  assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname,'../../database/seed.sql'),'utf8'), /INSERT\s+INTO/i);
});

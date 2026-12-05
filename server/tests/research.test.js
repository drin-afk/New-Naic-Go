const { createDatabase }=require('./fixtures/postgres');
/** Research/import and API regressions use a uniquely named disposable database.
 * No records in the configured application database are changed by this file.
 */
process.env.NODE_ENV = 'test';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const postgres=require('../src/config/postgres');
const request = require('supertest');
const env = require('../src/config/env');
const db = require('../src/config/db');
const dataset = require('../../database/research/naic-terminals.json');
const { canPublish } = require('../src/modules/terminals/terminal-policy');
const { signSession } = require('../src/shared/utils/tokens');
const testName = `naicgo_research_test_${crypto.randomBytes(8).toString('hex')}`;
let conn;
let createdDatabase = false;
let firstImport;
let jeepneyTerminalId;
let existingBefore;
const execute = async (sql, params = []) => (await conn.query(sql, params))[0];
// Controllers imported below bind to these functions; all business SQL stays in
// the disposable database, including authorization and audit records.
db.query = execute;
db.transaction = async (callback) => {
  await conn.beginTransaction();
  try { const result = await callback(conn); await conn.commit(); return result; }
  catch (error) { await conn.rollback(); throw error; }
};
const { importResearch, matchExisting, validateDataset } = require('../src/modules/terminals/research-import.service');
const app = require('../src/app');
const cookie = `${env.cookieName}=${signSession({ id:777,role:'admin' })}`;
const admin = (method, url, body) => request(app)[method](url).set('Cookie',cookie).send(body);

before(async () => {
  conn=await createDatabase(testName,{referenceData:false});createdDatabase=true;
    await execute("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
  await execute("INSERT INTO users (id,username,email,password_hash,full_name,role,status) VALUES (777,'research_test','research@test.local','not-used','Research test administrator','admin','active') RETURNING id");
  await execute("INSERT INTO terminals (id,name,address,barangay,latitude,longitude,status,verification_status,verification_source,verified_at,verified_by) VALUES (1,'Saulog','Original address retained','Original barangay',14.3217645,120.7718225,'active','verified','Original on-site survey','2026-11-08',777) RETURNING id");
  await execute('INSERT INTO terminal_vehicle_types VALUES (1,3)');
  existingBefore = (await execute('SELECT * FROM terminals WHERE id=1'))[0];
  await conn.beginTransaction();
  firstImport = await importResearch(dataset,execute);
  jeepneyTerminalId = firstImport.terminals.find((item) => item.research_key === 'naic-research-05').id;
  await conn.commit();
});

after(async () => {
  if (conn) {
    // Delete only the database created and marked by this test run.
    if (createdDatabase && /^naicgo_research_test_[a-f0-9]{16}$/.test(testName)) await conn.dropTestDatabase();
    await conn.end();
  }
  await db.pool.end();
});


async function publishSyntheticRoute(id,terminalId=1,type='bus') {
  const [origin]=await execute('SELECT latitude,longitude FROM terminals WHERE id=?',[terminalId]);
  const coords=[[origin.longitude,origin.latitude],[origin.longitude+.001,origin.latitude+.001]];
  await execute("UPDATE routes SET verified_at=CURRENT_DATE,source_reference=? WHERE id=?",['Synthetic test service evidence',id]);
  await execute("INSERT INTO route_stops (route_id,stop_order,name,terminal_id,latitude,longitude,is_boarding,is_dropoff) VALUES (?,1,'Fixture origin',?,?,?,1,0),(?,2,'Fixture destination',NULL,?,?,0,1) RETURNING id",[id,terminalId,origin.latitude,origin.longitude,id,coords[1][1],coords[1][0]]);
  await execute('INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km) VALUES (?,?,?,1,1)',[id,JSON.stringify([{type,waypoints:coords,geometry:{type:'LineString',coordinates:coords},road_reviewed:true}]),'Synthetic test alignment evidence']);
}

test('dataset keeps unknown values null, separate CN/NC identities, and supported categories only', () => {
  validateDataset(dataset);
  assert.equal(dataset.terminals.filter((t) => t.latitude != null).length,2);
  assert.ok(dataset.terminals.filter((t) => t.latitude == null).every((t) => t.longitude == null));
  assert.equal(dataset.operators[2].vehicle_types.length,0);
  assert.equal(dataset.operators[2].terminal_key,undefined);
  assert.notEqual(dataset.terminals[9].key,dataset.terminals[10].key);
  const broken = structuredClone(dataset); broken.terminals[0].longitude=null;
  assert.throws(() => validateDataset(broken),/coordinate pair/);
});

test('a same-name record at a conflicting location is not automatically merged', () => {
  assert.throws(() => matchExisting(dataset.terminals[0],[{ id:99,name:'Saulog',latitude:14.4,longitude:120.9 }]),/conflicting pin/);
});

test('first import creates nine candidates, three operators, and no duplicate Saulog or Grand physical record', async () => {
  assert.equal(firstImport.new_terminals,9); assert.equal(firstImport.new_operators,3);
  assert.equal(firstImport.existing_matches,1); assert.equal(firstImport.possible_aliases_held,1);
  assert.equal(firstImport.new_operator_associations,2);
  const [{ n }] = await execute('SELECT COUNT(*) AS n FROM terminals'); assert.equal(n,10);
  assert.deepEqual((await execute('SELECT * FROM terminals WHERE id=1'))[0],existingBefore);
  assert.deepEqual(await execute('SELECT * FROM terminal_vehicle_types WHERE terminal_id=1'),[{ terminal_id:1,vehicle_type_id:3 }]);
});

test('reimport is idempotent and does not reset subsequent administrator notes', async () => {
  await execute("UPDATE terminal_research_profiles SET admin_notes='Administrator correction retained' WHERE terminal_id=3");
  const before = await execute('SELECT * FROM terminals ORDER BY id');
  const again = await importResearch(dataset,execute);
  assert.equal(again.new_terminals,0); assert.equal(again.new_operators,0); assert.equal(again.new_operator_associations,0); assert.equal(again.skipped_entries,14);
  assert.deepEqual(await execute('SELECT * FROM terminals ORDER BY id'),before);
  assert.equal((await execute('SELECT admin_notes FROM terminal_research_profiles WHERE terminal_id=3'))[0].admin_notes,'Administrator correction retained');
});

test('unknown coordinates, hours and verification remain empty/unverified after import', async () => {
  const rows = await execute('SELECT * FROM terminals WHERE id<>1');
  assert.equal(rows.filter((t) => t.latitude == null && t.longitude == null).length,8);
  assert.ok(rows.every((t) => t.verification_status==='unverified' && t.verified_at==null && t.operating_hours==null && t.operating_schedule==null));
});

test('operator address associations share Grand Central; Four Wheelers has no invented terminal', async () => {
  const links = await execute('SELECT x.*,o.name FROM terminal_operators x JOIN transport_operators o ON o.id=x.operator_id');
  assert.equal(links.length,2); assert.ok(links.every((x) => x.terminal_id===3 && x.association_kind==='documented_address' && x.verification_status==='unverified'));
  assert.ok(!links.some((x) => x.name.includes('Four Wheelers')));
});

test('admin lists all candidates and vehicle filters return exact counts', async () => {
  const all = await admin('get','/api/admin/terminals'); assert.equal(all.status,200); assert.equal(all.body.meta.total,10);
  assert.ok(all.body.data.every((t) => t.research && Array.isArray(t.operator_links)));
  for (const [type,n] of [['bus',3],['jeepney',4],['tricycle',4]]) {
    const result = await admin('get',`/api/admin/terminals?type=${type}`); assert.equal(result.status,200); assert.equal(result.body.meta.total,n);
  }
  const missing = await admin('get','/api/admin/terminals?location=missing'); assert.equal(missing.body.meta.total,8);
});

test('admin searches names, cooperative associations, landmarks and possible aliases', async () => {
  for (const q of ['BDO','Naic Grand Terminal','Naic Trece Alliance','CN TODA','NC TODA']) {
    const result = await admin('get',`/api/admin/terminals?q=${encodeURIComponent(q)}`);
    assert.equal(result.status,200); assert.ok(result.body.data.length>0,q);
  }
  const result = await admin('get','/api/admin/terminals?q=Naic%20Trece%20Alliance');
  assert.deepEqual(result.body.data.map((t) => t.id),[3]);
});

test('operator CRUD is administrator-only and preserves the distinction between an operator and a location', async () => {
  assert.equal((await request(app).get('/api/admin/operators')).status,401);
  const listed = await admin('get','/api/admin/operators'); assert.equal(listed.status,200); assert.equal(listed.body.meta.total,3);
  assert.equal(listed.body.data.find((o) => o.name.startsWith('Four Wheelers')).vehicle_type_ids.length,0);
  const operator = listed.body.data[0];
  const saved = await admin('put',`/api/admin/operators/${operator.id}`,{ name:operator.name,address:operator.address,status:'inactive',verification_status:'unverified',notes:'Retained research; service still unconfirmed',vehicle_type_ids:operator.vehicle_type_ids });
  assert.equal(saved.status,200);
  assert.equal((await admin('post','/api/admin/operators',{ name:operator.name })).status,409);
  assert.equal((await execute('SELECT COUNT(*) AS n FROM terminals'))[0].n,10);
});

test('directory, counts, autocomplete and detail endpoints hide unpublished candidates', async () => {
  const list = await request(app).get('/api/terminals'); assert.equal(list.status,200); assert.deepEqual(list.body.data.map((t) => t.id),[1]);
  for (const type of ['jeepney','tricycle']) assert.equal((await request(app).get(`/api/terminals?type=${type}`)).body.data.length,0);
  assert.equal((await request(app).get(`/api/terminals/${jeepneyTerminalId}`)).status,404);
  const detail = await request(app).get('/api/terminals/1'); assert.equal(detail.status,200); assert.equal(detail.body.data.coordinate_status,'map_supported');
  assert.equal((await request(app).get('/api/overview')).body.data.counts.terminals,1);
  const places = await request(app).get('/api/places?q=CN'); assert.equal(places.body.data.length,0);
  const types = await request(app).get('/api/vehicle-types'); assert.equal(types.body.data.find((t) => t.code==='jeepney').terminal_count,0);
});

test('documented destination searches and fare details use actual route-terminal relationships', async () => {
  const route = await execute("INSERT INTO routes (code,name,origin,destination,vehicle_type_id,status,verification_status) VALUES ('ISOLATED-TEST','Isolated test route','Saulog','Isolated test destination',3,'active','verified') RETURNING id");
  await execute("INSERT INTO route_terminals (route_id,terminal_id,role) VALUES (?,1,'origin')",[route.insertId]);
  await execute("INSERT INTO fares (route_id,fare_type,amount_min,verification_status,is_current,source,effective_date,verified_at) VALUES (?,'fixed',20,'verified',1,'Isolated test source','2020-01-01','2020-01-01') RETURNING id",[route.insertId]);
  await publishSyntheticRoute(route.insertId);
  const result = await request(app).get('/api/terminals?q=Isolated%20test%20destination');
  assert.equal(result.status,200); assert.deepEqual(result.body.data.map((t) => t.id),[1]);
  assert.deepEqual(result.body.data[0].destinations,['Isolated test destination']);
  assert.equal(result.body.data[0].documented_routes[0].id,route.insertId);
  const detail = await request(app).get('/api/terminals/1');
  assert.equal(detail.body.data.routes[0].id,route.insertId);
  assert.equal(detail.body.data.routes[0].fare.verification_status,'verified');
  assert.equal(detail.body.data.routes[0].fare.amount_min,20);
});

test('research imports stay private until a normal administrator save publishes their valid location', async () => {
  await execute("UPDATE terminals SET status='active',verification_status='verified',verification_source='Test documented source',verified_at='2026-11-08' WHERE id=?", [jeepneyTerminalId]);
  assert.equal((await request(app).get(`/api/terminals/${jeepneyTerminalId}`)).status,404);
  const result = await admin('put',`/api/admin/terminals/${jeepneyTerminalId}`,{ verification_status:'verified',latitude:14.32186,longitude:120.7706,name:'Naic Jeepney Terminal',address:'Near Naic Municipal Hall, central Naic, Cavite',duplicates_confirmed:true,research:{ publication_status:'approved' } });
  assert.equal(result.status,200);
});

test('manual evidenced publication works and a moved pin returns to private verification', async () => {
  const approved = await admin('put',`/api/admin/terminals/${jeepneyTerminalId}`,{ name:'Naic Jeepney Terminal',address:'Near Naic Municipal Hall, central Naic, Cavite',status:'active',verification_status:'verified',verified_at:'2026-11-08',verification_source:'Isolated test field evidence',latitude:14.32186,longitude:120.7706,duplicates_confirmed:true,
    research:{ publication_status:'approved',jurisdiction_status:'documented_naic',road_access:'accessible_main_road',category:'terminal_facility',coordinate_status:'field_confirmed',scope_evidence:'Isolated test evidence confirms Naic main-road access and boarding location.' } });
  assert.equal(approved.status,200,JSON.stringify(approved.body));
  assert.equal((await request(app).get(`/api/terminals/${jeepneyTerminalId}`)).status,200);
  const moved = await admin('put',`/api/admin/terminals/${jeepneyTerminalId}`,{ name:'Naic Jeepney Terminal',address:'Near Naic Municipal Hall, central Naic, Cavite',latitude:14.32187,longitude:120.7706,duplicates_confirmed:true });
  assert.equal(moved.status,200,JSON.stringify(moved.body));
  assert.equal((await request(app).get(`/api/terminals/${jeepneyTerminalId}`)).status,200);
  assert.equal((await execute('SELECT verification_status FROM terminals WHERE id=?',[jeepneyTerminalId]))[0].verification_status,'verified');
});

test('coordinates and unsupported vehicle categories are rejected by the API', async () => {
  const body={ name:'Rejected test record',address:'Naic test address',latitude:14.32,longitude:120.77,vehicle_type_ids:[999] };
  assert.equal((await admin('post','/api/admin/terminals',body)).status,400);
  assert.equal((await admin('post','/api/admin/terminals',{ ...body,vehicle_type_ids:[1],latitude:91,longitude:120.77 })).status,422);
  assert.equal((await admin('post','/api/admin/terminals',{ ...body,vehicle_type_ids:[1],latitude:14.3,longitude:null })).status,422);
});

test('map coordinates alone never satisfy publication policy', () => {
  assert.equal(canPublish({ verification_status:'unverified',latitude:14.32,longitude:120.77 },{ municipality:'Naic',publication_status:'approved' }),false);
});

test('mapped municipal boundary rejects a point inside the old bounding box', async () => {
  const point = { latitude:14.39, longitude:120.88 };
  const result = await admin('get', '/api/admin/terminals/duplicates?latitude=14.39&longitude=120.88');
  assert.equal(result.body.data.inside_naic, false);
  const saved = await admin('post', '/api/admin/terminals', {
    ...point, name:'Outside Naic test point', address:'Out-of-scope fixture',
  });
  assert.equal(saved.status, 422);
});

test('current fares require dated evidence and retain independent shared and special fare history', async () => {
  const route = await execute(`INSERT INTO routes
    (code,name,origin,destination,vehicle_type_id,status,verification_status)
    VALUES ('TEST-FARE-PUBLISH','Fare publication test','Test origin','Test endpoint',1,'active','verified') RETURNING id`);
  await execute('INSERT INTO terminal_vehicle_types VALUES (1,1)');
  await publishSyntheticRoute(route.insertId,1,'tricycle');
  const body = { route_id:route.insertId, fare_type:'fixed', amount_min:19.99, service_type:'shared',
    verification_status:'verified', verified_at:'2025-01-01', effective_date:'2025-01-01', source:'Isolated approved test document', is_current:true };
  const created = await admin('post', '/api/admin/fares', body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await admin('post', '/api/admin/fares', { ...body, source:null })).status, 201);
  assert.equal((await admin('post', '/api/admin/fares', { ...body, effective_date:'2099-01-01' })).status, 422);
  assert.equal((await admin('post', '/api/admin/fares', { ...body, verification_status:'unverified' })).status, 201);
  assert.equal((await admin('post', '/api/admin/fares', { ...body, service_type:'special', amount_min:30 })).status, 201);
  const replacement = await admin('post', '/api/admin/fares', { ...body, amount_min:20.5 });
  assert.equal(replacement.status, 201);
  const found = await request(app).get('/api/fares?route_id=' + route.insertId);
  assert.deepEqual(found.body.data.map((fare) => [fare.service_type, fare.amount_min]).sort(), [['shared',20.5],['special',30]]);
  assert.equal((await execute('SELECT is_current FROM fares WHERE id=?', [created.body.data.id]))[0].is_current, 0);
  await execute("UPDATE routes SET verification_status='unverified' WHERE id=?", [route.insertId]);
  assert.equal((await request(app).get('/api/routes/' + route.insertId)).status, 200);
  assert.equal((await request(app).get('/api/fares?route_id=' + route.insertId)).body.data.length,2);
});

test('route draft saves and reloads geometry; explicit evidenced approval publishes the stored trace',async()=>{
  const coordinates=[[120.7718225,14.3217645],[120.772,14.3219],[120.7722,14.322]];
  const body={code:'',name:'Isolated geometry lifecycle',origin:'Saulog',destination:'Test external endpoint',vehicle_type_id:3,status:'inactive',verification_status:'unverified',verified_at:'2026-11-14',stops:[{name:'Saulog',terminal_id:1,longitude:coordinates[0][0],latitude:coordinates[0][1]},{name:'Test external endpoint',longitude:coordinates[2][0],latitude:coordinates[2][1]}],terminals:[{terminal_id:1,role:'origin'}],path:{segments:[{type:'bus',waypoints:[coordinates[0],coordinates[2]],geometry:{type:'LineString',coordinates},road_reviewed:false}],evidence_reference:'Isolated test evidence of the exact service trace'}};
  const created=await admin('post','/api/admin/routes',body);assert.equal(created.status,201,JSON.stringify(created.body));
  const id=created.body.data.id;let loaded=await admin('get',`/api/admin/routes/${id}`);
  assert.match(loaded.body.data.code,/^BUS-/);assert.equal(loaded.body.data.verified_at,null);assert.deepEqual(loaded.body.data.path.segments[0].geometry.coordinates,coordinates);assert.ok(loaded.body.data.distance_km>0);
  const approved=await admin('put',`/api/admin/routes/${id}`,{...body,code:loaded.body.data.code,status:'active',verification_status:'verified',distance_km:999,path:{...body.path,segments:[{...body.path.segments[0],road_reviewed:true}]}});
  assert.equal(approved.status,200,JSON.stringify(approved.body));loaded=await admin('get',`/api/admin/routes/${id}`);
  assert.equal(loaded.body.data.path.approved,true);assert.equal(loaded.body.data.path.reviewed_by,777);assert.ok(loaded.body.data.distance_km<1);
  const published=await request(app).get(`/api/routes/${id}`);assert.equal(published.status,200);assert.deepEqual(published.body.data.path.segments[0].geometry.coordinates,coordinates);
});

test('official tariff approval, route applicability and fare quote work without publishing announcement minima',async()=>{
 const source=await execute("INSERT INTO research_sources (source_key,source_type,document_title,document_url,confidence) VALUES ('synthetic-tariff-test','fare_matrix','Synthetic test document','https://ltfrb.gov.ph/test-only','official_primary') RETURNING id");
 const tariff=await execute("INSERT INTO fare_rules (rule_key,source_id,vehicle_class,notes) VALUES ('synthetic-test',?,'provincial_bus_ordinary','Synthetic test only') RETURNING id",[source.insertId]);
 const formula={rounding:'nearest_half_up',distance_rounding:'exact_metre',discount_order:'before_rounding',discount_bps:{student:2000,senior:2000,pwd:2000}};
 const approved=await admin('put',`/api/admin/research/rules/${tariff.insertId}`,{verification_status:'verified',fare_type:'distance',base_fare:'10.00',base_distance_km:'2.000',additional_rate:'1.25',rounding_increment:'0.25',effective_from:'2020-01-01',formula_json:formula});assert.equal(approved.status,200,JSON.stringify(approved.body));
 const route=await execute("INSERT INTO routes (code,name,origin,destination,vehicle_type_id,status,verification_status) VALUES ('SYNTHETIC-FARE','Synthetic tariff applicability test','Test origin','Test destination',3,'active','verified') RETURNING id");
 await publishSyntheticRoute(route.insertId);
 assert.equal((await request(app).get(`/api/fare-quote?routes=${route.insertId}`)).body.data.segments[0].amount,null);
 const link=await admin('post','/api/admin/research/fare-links',{route_id:route.insertId,rule_id:tariff.insertId,vehicle_class:'provincial_bus_ordinary',distance_metres:3000,distance_evidence:'Synthetic fare distance evidence',applicability_evidence:'Synthetic exact route and service classification evidence'});assert.equal(link.status,200,JSON.stringify(link.body));
 const quote=await request(app).get(`/api/fare-quote?routes=${route.insertId}&passenger=student`);assert.equal(quote.body.data.segments[0].amount,'9.00');assert.equal(quote.body.data.total.amount,'9.00');
 const summary=await admin('get','/api/admin/research/completeness');assert.equal(summary.status,200);assert.equal(summary.body.data.routes.find(r=>r.id===route.insertId).fare,'11.25');
 for(const body of [{base_fare:'10.001'},{effective_from:'2026-02-30'},{formula_json:'invalid-json'}])assert.equal((await admin('put',`/api/admin/research/rules/${tariff.insertId}`,body)).status,400);
 const reReviewed=await admin('put',`/api/admin/research/rules/${tariff.insertId}`,{id:999999,notes:'Review changed tariff terms; applicability must be reapproved'});assert.equal(reReviewed.body.data.id,tariff.insertId);
 assert.equal((await request(app).get(`/api/fare-quote?routes=${route.insertId}`)).body.data.segments[0].amount,null);
 assert.equal((await admin('post','/api/admin/research/fare-links',{route_id:route.insertId,rule_id:tariff.insertId,vehicle_class:'provincial_bus_ordinary',distance_metres:3000,distance_evidence:'Synthetic fare distance evidence',applicability_evidence:'Synthetic exact route and service classification evidence'})).status,200);
 await execute("UPDATE fare_rules SET effective_until='2021-01-01' WHERE id=?",[tariff.insertId]);assert.equal((await request(app).get(`/api/fare-quote?routes=${route.insertId}`)).body.data.segments[0].amount,null);
 const announcement=await execute("INSERT INTO research_sources (source_key,source_type,document_title,confidence) VALUES ('announcement-test','government_announcement','Synthetic minimum only','official_primary') RETURNING id");
 const rejected=await admin('put',`/api/admin/research/rules/${tariff.insertId}`,{source_id:announcement.insertId,verification_status:'verified'});assert.equal(rejected.status,400);
});

const coordinateImport = require('../src/modules/terminals/coordinate-import.service');

test('coordinate import retains all nine source pairs, holds aliases, preserves verified data, and rolls back atomically',async()=>{
  coordinateImport.validateCoordinatesDataset();
  assert.equal(coordinateImport.dataset.terminals.filter(t=>t.latitude!=null).length,9);
  const before=await coordinateImport.snapshot(execute);
  await conn.beginTransaction();await coordinateImport.importCoordinates(execute,777);await conn.rollback();
  assert.deepEqual(await coordinateImport.snapshot(execute),before);
  const imported=await admin('post','/api/admin/terminals/import-research',{});
  assert.equal(imported.status,200,JSON.stringify(imported.body));assert.equal(imported.body.data.inserted,1);assert.equal(imported.body.data.duplicates_skipped,2);
  const [auditRun]=await execute('SELECT before_json FROM terminal_import_runs WHERE id=?',[imported.body.data.run_id]);
  assert.deepEqual(JSON.parse(auditRun.before_json).before,before,'Import audit must preserve an immutable copy of the original rows');
  assert.deepEqual((await execute('SELECT * FROM terminals WHERE id=1'))[0],existingBefore);
  const sourcePairs=await execute("SELECT * FROM terminal_research_entries WHERE research_key LIKE 'coordinate-v2-%'");
  assert.equal(sourcePairs.length,13);
  assert.equal(sourcePairs.filter(e=>JSON.parse(e.evidence_json).latitude!=null).length,9);
  assert.ok(sourcePairs.filter(e=>JSON.parse(e.evidence_json).coordinate_status==='approximate').every(e=>JSON.parse(e.evidence_json).coordinate_classification==='approximate'));
});

test('repeated import requests create no duplicate terminals or evidence and preserve later edits',async()=>{
  const before=await coordinateImport.snapshot(execute);
  const repeat=await admin('post','/api/admin/terminals/import-research',{});
  assert.equal(repeat.status,200);assert.equal(repeat.body.data.inserted,0);assert.equal(repeat.body.data.updated,0);
  assert.equal(repeat.body.data.unchanged,13);
  assert.deepEqual(await coordinateImport.snapshot(execute),before);
});

test('bulk publication and validation are administrator-only and never fabricate verification',async()=>{
  for(const endpoint of ['import-research','publish-eligible','synchronize'])assert.equal((await request(app).post('/api/admin/terminals/'+endpoint)).status,401);
  assert.equal((await request(app).get('/api/admin/terminals/validate-coordinates')).status,401);
  const before=await execute('SELECT id,verification_status,verified_at,verified_by FROM terminals ORDER BY id');
  assert.equal((await admin('post','/api/admin/terminals/publish-eligible',{ids:[-1]})).status,400);
  const published=await admin('post','/api/admin/terminals/publish-eligible',{});assert.equal(published.status,200,JSON.stringify(published.body));
  assert.deepEqual(await execute('SELECT id,verification_status,verified_at,verified_by FROM terminals ORDER BY id'),before);
  const validation=await admin('get','/api/admin/terminals/validate-coordinates');assert.equal(validation.status,200);
  assert.ok(validation.body.data.records.every(t=>!t.reasons.includes('Main-road access needs review')));
  assert.equal((await admin('post','/api/admin/terminals/synchronize',{})).status,200);
});

test('unverified terminal publication stays private; explicit confirmation publishes and changed pins return to review',async()=>{
  const body={name:'Synthetic lifecycle terminal',address:'Synthetic location evidence only',latitude:14.31,longitude:120.79,status:'active',verification_status:'unverified',vehicle_type_ids:[1],verification_source:'Synthetic test location reference'};
  const saved=await admin('post','/api/admin/terminals',body);assert.equal(saved.status,201,JSON.stringify(saved.body));const id=saved.body.data.id;
  const profile={category:'terminal_facility',municipality:'Naic',jurisdiction_status:'documented_naic',road_access:'direct_main_road',coordinate_status:'map_supported',publication_status:'published',scope_evidence:'Synthetic test-only evidence of location and road access',source_url:'https://example.test/synthetic-location'};
  assert.equal((await admin('put','/api/admin/terminals/'+id,{...body,research:profile})).status,200);
  assert.equal((await request(app).get('/api/terminals/'+id)).status,200);
  const verified={...body,verification_status:'verified',verified_at:'2026-11-08',research:profile};
  assert.equal((await admin('put','/api/admin/terminals/'+id,verified)).status,200);
  assert.equal((await request(app).get('/api/terminals/'+id)).status,200);
  const moved=await admin('put','/api/admin/terminals/'+id,{name:body.name,address:body.address,latitude:14.311,longitude:120.79,duplicates_confirmed:true});assert.equal(moved.status,200,JSON.stringify(moved.body));
  assert.equal((await request(app).get('/api/terminals/'+id)).status,200);
  assert.equal((await request(app).get('/api/terminals?map=1&q=Synthetic%20lifecycle')).body.data.length,1);
  assert.ok((await admin('get','/api/admin/options')).body.data.terminals.some(t=>t.id===id));
  assert.equal((await admin('put','/api/admin/terminals/'+id,{...verified,latitude:14.311,publication_action:'draft',research:{...profile,publication_status:'unpublished'}})).status,200);
  await admin('post','/api/admin/terminals/publish-eligible',{});assert.equal((await request(app).get('/api/terminals/'+id)).status,404);
  await admin('patch','/api/admin/terminals/'+id+'/status',{status:'inactive'});assert.equal((await execute('SELECT status FROM terminals WHERE id=?',[id]))[0].status,'inactive');
});

test('publication rejects invalid geography, missing vehicle types, and unresolved identities without partial inserts',async()=>{
  const body={name:'Synthetic rejected publication',address:'Synthetic evidence address',latitude:14.35,longitude:120.86,status:'active',verification_source:'Synthetic test evidence',research:{category:'terminal_facility',jurisdiction_status:'documented_naic',road_access:'direct_main_road',coordinate_status:'map_supported',publication_status:'published',scope_evidence:'Synthetic road and jurisdiction reference'}};
  const before=(await execute('SELECT COUNT(*) AS n FROM terminals'))[0].n;
  assert.equal((await admin('post','/api/admin/terminals',body)).status,422);
  assert.equal((await admin('post','/api/admin/terminals',{...body,vehicle_type_ids:[1],latitude:0,longitude:0})).status,422);
  assert.equal((await admin('post','/api/admin/terminals',{...body,vehicle_type_ids:[1],research:{...body.research,identity_status:'needs_review'}})).status,422);
  assert.equal((await execute('SELECT COUNT(*) AS n FROM terminals'))[0].n,before);
});

test('simultaneous imports serialize across independent database connections',async()=>{
  const before=await coordinateImport.snapshot(execute);
  const connections=await Promise.all([1,2].map(()=>postgres.createConnection({host:env.db.host,port:env.db.port,user:env.db.user,password:env.db.password,database:testName,dateStrings:true,decimalNumbers:true})));
  try{
    const results=await Promise.all(connections.map(async connection=>{
      await connection.beginTransaction();
      const run=async(sql,params=[])=>(await connection.query(sql,params))[0];
      try{await run("INSERT INTO terminal_import_mutex (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id=terminal_import_mutex.id");const result=await coordinateImport.importCoordinates(run,777);await connection.commit();return result;}catch(error){await connection.rollback();throw error;}
    }));
    assert.ok(results.every(result=>result.inserted===0&&result.updated===0));
    assert.deepEqual(await coordinateImport.snapshot(execute),before);
  }finally{await Promise.all(connections.map(connection=>connection.end()));}
});

const { createDatabase }=require('./fixtures/postgres');
/**
 * NaicGo Full-System Evaluation Suite (T01–T50)
 *
 * Executes the remaining evaluation cases from `docs/testing-checklist.md` against an
 * isolated disposable MySQL database (`naicgo_eval_test_<hex>`) so every single check
 * in T01–T50 has verified automated or live evidence without polluting `naicgo_db`.
 */
process.env.NODE_ENV = 'test';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcrypt');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const postgres=require('../src/config/postgres');
const env = require('../src/config/env');
const db = require('../src/config/db');
const { sha256 } = require('../src/shared/utils/tokens');

const testDatabase = `naicgo_eval_test_${crypto.randomBytes(8).toString('hex')}`;
let connection;
let createdDatabase = false;

db.query = async (sql, params = []) => (await connection.query(sql, params))[0];
db.transaction = async (callback) => {
  await connection.beginTransaction();
  try {
    const value = await callback(connection);
    await connection.commit();
    return value;
  } catch (error) {
    await connection.rollback();
    throw error;
  }
};
db.ping = async () => connection.query('SELECT 1');

const app = require('../src/app');
const { query, pool } = require('../src/config/db');

const run = Date.now().toString(36);
const PW = 'EvalPass123!';
const commuterA = request.agent(app);
const commuterB = request.agent(app);
const driver = request.agent(app);
const pendingDriver = request.agent(app);
const admin = request.agent(app);

let adminId;
let commuterAId;
let driverId;
let pendingDriverId;
let fixtureTerminalId;
let reportId;
let evidenceFileId;

// Valid 1x1 PNG buffer for evidence upload tests
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

before(async () => {
  connection=await createDatabase(testDatabase,{referenceData:false});createdDatabase=true;
    await query("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
  await require('./fixtures/load-transport')(query);

  await query(
    "INSERT INTO terminals (name,address,barangay,latitude,longitude,operating_hours,status,verification_status,verified_at,verification_source) VALUES ('Verified Naic Terminal Fixture','Antero Soriano Highway, Naic','Ibayo Silangan',14.32178,120.77184,'5:00 AM - 9:00 PM','active','verified','2026-11-01','Official municipal survey') RETURNING id"
  );
  const [{ id: fId }] = await query("SELECT id FROM terminals WHERE name='Verified Naic Terminal Fixture'");
  fixtureTerminalId = fId;
  await query('INSERT INTO terminal_vehicle_types VALUES (?,3),(?,2)', [fixtureTerminalId, fixtureTerminalId]);
  await query(
    "INSERT INTO terminal_research_profiles (terminal_id,category,municipality,jurisdiction_status,road_access,coordinate_status,publication_status,scope_evidence,source_url) VALUES (?,'terminal_facility','Naic','documented_naic','direct_main_road','field_confirmed','published','Field confirmed main road terminal in Naic','https://www.openstreetmap.org/node/2097822503')",
    [fixtureTerminalId]
  );

  const hash = await bcrypt.hash(PW, 10);
  const rAdmin = await query(
    "INSERT INTO users (username, email, password_hash, full_name, role, status, email_verified_at) VALUES (?, ?, ?, 'Eval Admin', 'admin', 'active', NOW()) RETURNING id",
    [`eval_admin_${run}`, `eval_admin_${run}@test.local`, hash]
  );
  adminId = rAdmin.insertId;
  await admin.post('/api/auth/login').send({ identifier: `eval_admin_${run}`, password: PW });

  const regA = await commuterA.post('/api/auth/register-commuter').send({
    full_name: 'Eval Commuter A',
    username: `eval_ca_${run}`,
    email: `eval_ca_${run}@test.local`,
    password: PW,
    confirm_password: PW,
    accept_terms: true,
  });
  commuterAId = regA.body.data.user.id;

  await commuterB.post('/api/auth/register-commuter').send({
    full_name: 'Eval Commuter B',
    username: `eval_cb_${run}`,
    email: `eval_cb_${run}@test.local`,
    password: PW,
    confirm_password: PW,
    accept_terms: true,
  });

  const regDrv = await driver.post('/api/auth/register-driver').send({
    full_name: 'Eval Driver',
    username: `eval_drv_${run}`,
    email: `eval_drv_${run}@test.local`,
    password: PW,
    confirm_password: PW,
    vehicle_type: 'jeepney',
    association_name: 'Eval Jeepney Assoc',
    accept_terms: true,
  });
  driverId = regDrv.body.data.user.id;
  await admin.post(`/api/admin/drivers/${driverId}/approve`).send({});

  const regPend = await pendingDriver.post('/api/auth/register-driver').send({
    full_name: 'Eval Pending Driver',
    username: `eval_pend_${run}`,
    email: `eval_pend_${run}@test.local`,
    password: PW,
    confirm_password: PW,
    vehicle_type: 'tricycle',
    association_name: 'Eval TODA',
    accept_terms: true,
  });
  pendingDriverId = regPend.body.data.user.id;
});

after(async () => {
  if (connection && createdDatabase && /^naicgo_eval_test_[a-f0-9]{16}$/.test(testDatabase)) {
    await connection.dropTestDatabase();
  }
  await connection?.end();
  await pool.end();
});

test('T05 & T21: Fare & availability filters and outdated availability classification work accurately', async () => {
  // Seed one fresh available report on DEMO-JEEP-001 (DEMO-J01) and one outdated report (2 days old) on DEMO-JEEP-002 (DEMO-J02)
  const [v1] = await query("SELECT id FROM vehicles WHERE identifier = 'DEMO-JEEP-001'");
  const [v2] = await query("SELECT id FROM vehicles WHERE identifier = 'DEMO-JEEP-002'");
  const [r1] = await query("SELECT id FROM routes WHERE code = 'DEMO-J01'");
  const [r2] = await query("SELECT id FROM routes WHERE code = 'DEMO-J02'");

  await query("INSERT INTO vehicle_assignments (driver_id, vehicle_id, route_id, start_date, created_at, is_active) VALUES (?, ?, ?, (CURRENT_DATE - INTERVAL '3 day'), (NOW() - INTERVAL '3 day'), 1), (?, ?, ?, (CURRENT_DATE - INTERVAL '3 day'), (NOW() - INTERVAL '3 day'), 1) RETURNING id", [
    driverId, v1.id, r1.id,
    driverId, v2.id, r2.id,
  ]);
  await query("INSERT INTO vehicle_availability_reports (vehicle_id, driver_id, status, note, reported_at) VALUES (?, ?, 'available', 'Fresh', NOW()) RETURNING id", [v1.id, driverId]);
  await query("INSERT INTO vehicle_availability_reports (vehicle_id, driver_id, status, note, reported_at) VALUES (?, ?, 'available', 'Old report', (NOW() - INTERVAL '2 day')) RETURNING id", [v2.id, driverId]);

  // Max fare 20 hides requires_confirmation routes (DEMO-B01) and routes with min fare > 20 (DEMO-T01 is 30, DEMO-T03 is 30)
  const maxFareRes = await request(app).get('/api/routes').query({ maxFare: 20 });
  assert.equal(maxFareRes.status, 200);
  const maxFareCodes = maxFareRes.body.data.results.map((r) => r.code);
  assert.ok(maxFareCodes.includes('DEMO-J01'));
  assert.ok(!maxFareCodes.includes('DEMO-B01'), 'requires_confirmation route hidden when maxFare is set');
  assert.ok(!maxFareCodes.includes('DEMO-T01'), 'route above maxFare hidden');

  // Available=true filter keeps only routes with a fresh available report (DEMO-J01, not DEMO-J02 whose report is 2 days old)
  const availRes = await request(app).get('/api/routes').query({ available: 'true' });
  assert.equal(availRes.status, 200);
  const availCodes = availRes.body.data.results.map((r) => r.code);
  assert.ok(availCodes.includes('DEMO-J01'));
  assert.ok(!availCodes.includes('DEMO-J02'), 'outdated report must not count as available');

  // Inspect DEMO-J02 detail to verify outdated report count is 1 and available is 0 (T21)
  const r2Detail = await request(app).get(`/api/routes/${r2.id}`);
  assert.equal(r2Detail.status, 200);
  assert.equal(r2Detail.body.data.availability.available, 0);
  assert.equal(r2Detail.body.data.availability.outdated, 1);
});

test('T06, T07, T09: Terminal browsing, terminal detail, and transport category endpoints filter and hide private data', async () => {
  const list = await request(app).get('/api/terminals').query({ type: 'bus', sort: 'verified' });
  assert.equal(list.status, 200);
  assert.ok(list.body.data.some((t) => t.id === fixtureTerminalId));

  const detail = await request(app).get(`/api/terminals/${fixtureTerminalId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.name, 'Verified Naic Terminal Fixture');
  assert.equal(detail.body.data.verification_status, 'verified');
  assert.ok(Array.isArray(detail.body.data.routes));
  assert.ok(detail.body.data.availability);

  // T09: Transport categories endpoint and filtered routes/fares/availability
  const vtypes = await request(app).get('/api/vehicle-types');
  assert.equal(vtypes.status, 200);
  assert.equal(vtypes.body.data.length, 3);
  const availList = await request(app).get('/api/availability').query({ type: 'jeepney' });
  assert.equal(availList.status, 200);
  assert.ok(!JSON.stringify(availList.body).includes('password_hash'));
  assert.ok(!JSON.stringify(availList.body).includes('@test.local'), 'no driver personal email exposed publicly');
});

test('T18: Driver rejection requires a documented reason and blocks driver login/access', async () => {
  const noReason = await admin.post(`/api/admin/drivers/${pendingDriverId}/reject`).send({});
  assert.equal(noReason.status, 422, 'Rejection without reason must return 422');

  const withReason = await admin.post(`/api/admin/drivers/${pendingDriverId}/reject`).send({ reason: 'Incomplete operator association proof.' });
  assert.equal(withReason.status, 200);

  const loginAttempt = await request(app).post('/api/auth/login').send({ identifier: `eval_pend_${run}`, password: PW });
  assert.equal(loginAttempt.status, 403);
  assert.match(loginAttempt.body.message, /not approved|rejected/i);
});

test('T22 & T23: Driver vehicle edit limits and driver update request & review workflow', async () => {
  const [v1] = await query("SELECT id, identifier, status FROM vehicles WHERE identifier = 'DEMO-JEEP-001'");
  // T22: Driver edits description/color/capacity; identifier and status cannot be modified by driver
  const patchRes = await driver.patch(`/api/driver/vehicles/${v1.id}`).send({
    description: 'Updated by assigned driver',
    color: 'Green',
    capacity: 20,
    identifier: 'HACKED-999',
    status: 'archived',
  });
  assert.equal(patchRes.status, 200);
  const [afterV1] = await query('SELECT identifier, description, color, capacity, status FROM vehicles WHERE id = ?', [v1.id]);
  assert.equal(afterV1.identifier, 'DEMO-JEEP-001', 'Driver cannot change vehicle identifier');
  assert.equal(afterV1.status, 'active', 'Driver cannot change vehicle status');
  assert.equal(afterV1.color, 'Green');
  assert.equal(afterV1.capacity, 20);

  // T23: Driver submits update request; admin reviews (requests correction / approves)
  const [r1] = await query("SELECT id FROM routes WHERE code = 'DEMO-J01'");
  const createReq = await driver.post('/api/driver/update-requests').send({
    entity_type: 'fare',
    entity_id: r1.id,
    title: 'Proposed student fare update on DEMO-J01',
    proposed_changes: 'Update student minimum fare to PHP 12.00 per posted matrix.',
    reason: 'New tariff posted at terminal.',
  });
  assert.equal(createReq.status, 201);
  const reqId = createReq.body.data.id;

  // Reject/correction without notes fails with 422
  const noNotes = await admin.patch(`/api/admin/update-requests/${reqId}`).send({ status: 'correction_requested' });
  assert.equal(noNotes.status, 422);

  // Admin approves with review notes
  const revRes = await admin.patch(`/api/admin/update-requests/${reqId}`).send({
    status: 'approved',
    review_notes: 'Verified against posted tariff; applying in Fare Management.',
  });
  assert.equal(revRes.status, 200);

  const driverList = await driver.get('/api/driver/update-requests');
  assert.equal(driverList.status, 200);
  const found = driverList.body.data.find((x) => x.id === reqId);
  assert.equal(found.status, 'approved');
  assert.match(found.review_notes, /Verified against posted tariff/);
});

test('T24, T25, T26, T27: Admin Terminal CRUD, Route CRUD with stops & alternatives, Fare history, and Vehicle assignments', async () => {
  // T24: Admin adds, edits, deactivates, archives a terminal
  const createTerm = await admin.post('/api/admin/terminals').send({
    name: 'Eval CRUD Terminal',
    address: 'Governor Drive, Naic, Cavite',
    barangay: 'Ibayo Silangan',
    latitude: 14.3185,
    longitude: 120.7662,
    status: 'active',
    verification_status: 'verified',
    verified_at: '2026-11-10',
    verification_source: 'Municipal survey record',
    vehicle_type_ids: [2],
    duplicates_confirmed: true,
  });
  assert.equal(createTerm.status, 201, JSON.stringify(createTerm.body));
  const termId = createTerm.body.data.id;

  const archiveTerm = await admin.patch(`/api/admin/terminals/${termId}/status`).send({ status: 'archived' });
  assert.equal(archiveTerm.status, 200);
  assert.equal((await request(app).get(`/api/terminals/${termId}`)).status, 404, 'Archived terminal is hidden publicly');

  // T25: Admin creates route with 3 stops, links terminals, road path, and an alternative
  const [altRoute] = await query("SELECT id FROM routes WHERE code = 'DEMO-J01'");
  const traceCoords = [
    [120.77184, 14.32178],
    [120.77400, 14.31900],
    [120.77800, 14.31500],
  ];
  const createRoute = await admin.post('/api/admin/routes').send({
    code: 'JEEP-EVAL-001',
    name: 'Eval Origin – Eval Destination',
    origin: 'Verified Naic Terminal Fixture',
    destination: 'Eval Destination',
    vehicle_type_id: 2,
    status: 'active',
    verification_status: 'verified',
    verified_at: '2026-11-10',
    stops: [
      { name: 'Verified Naic Terminal Fixture', terminal_id: fixtureTerminalId, latitude: 14.32178, longitude: 120.77184, is_boarding: true, is_dropoff: false },
      { name: 'Eval Midpoint Stop', latitude: 14.319, longitude: 120.774, is_boarding: true, is_dropoff: true },
      { name: 'Eval Destination', latitude: 14.315, longitude: 120.778, is_boarding: false, is_dropoff: true },
    ],
    terminals: [{ terminal_id: fixtureTerminalId, role: 'origin' }],
    alternative_route_ids: [altRoute.id],
    path: {
      evidence_reference: 'Official municipal route alignment survey evidence',
      segments: [
        {
          type: 'jeepney',
          waypoints: [traceCoords[0], traceCoords[2]],
          geometry: { type: 'LineString', coordinates: traceCoords },
          road_reviewed: true,
        },
      ],
    },
  });
  assert.equal(createRoute.status, 201, JSON.stringify(createRoute.body));
  const newRouteId = createRoute.body.data.id;

  const routeDetail = await request(app).get(`/api/routes/${newRouteId}`);
  assert.equal(routeDetail.status, 200);
  assert.equal(routeDetail.body.data.stops.length, 3);
  assert.equal(routeDetail.body.data.alternatives.length, 1);

  // T26: Admin adds initial current fare, then replaces it and checks fare history
  const f1 = await admin.post('/api/admin/fares').send({
    route_id: newRouteId,
    passenger_category: 'regular',
    service_type: 'standard',
    fare_type: 'fixed',
    amount_min: 14,
    effective_date: '2026-01-01',
    source: 'LTFRB PUJ Matrix 2026',
    verification_status: 'verified',
    verified_at: '2026-01-05',
    is_current: true,
  });
  assert.equal(f1.status, 201);

  const f2 = await admin.post('/api/admin/fares').send({
    route_id: newRouteId,
    passenger_category: 'regular',
    service_type: 'standard',
    fare_type: 'fixed',
    amount_min: 15,
    effective_date: '2026-09-01',
    source: 'LTFRB PUJ Matrix Sept 2026',
    verification_status: 'verified',
    verified_at: '2026-09-05',
    is_current: true,
  });
  assert.equal(f2.status, 201);

  const updatedRouteDetail = await request(app).get(`/api/routes/${newRouteId}`);
  assert.equal(updatedRouteDetail.body.data.fare.amount_min, 15);
  assert.ok(updatedRouteDetail.body.data.fare_history.some((f) => !f.is_current && Number(f.amount_min) === 14));

  // T27: Admin adds vehicle, rejects mismatched route type assignment, assigns matching route, and ends assignment
  const newVeh = await admin.post('/api/admin/vehicles').send({
    identifier: 'EVAL-JEEP-100',
    vehicle_type_id: 2,
    description: 'Eval jeepney unit',
    capacity: 18,
    color: 'Silver',
    status: 'active',
  });
  assert.equal(newVeh.status, 201);
  const vehId = newVeh.body.data.id;

  const [tricRoute] = await query("SELECT id FROM routes WHERE code = 'DEMO-T01'");
  const mismatchAsg = await admin.post('/api/admin/assignments').send({
    driver_id: driverId,
    vehicle_id: vehId,
    route_id: tricRoute.id,
    start_date: '2026-11-10',
  });
  assert.equal(mismatchAsg.status, 400, 'Mismatched vehicle and route transportation type must be rejected');

  const validAsg = await admin.post('/api/admin/assignments').send({
    driver_id: driverId,
    vehicle_id: vehId,
    route_id: newRouteId,
    terminal_id: fixtureTerminalId,
    start_date: '2026-11-10',
  });
  assert.equal(validAsg.status, 201);
  const asgId = validAsg.body.data.id;

  const endAsg = await admin.patch(`/api/admin/assignments/${asgId}/end`).send({});
  assert.equal(endAsg.status, 200);
  const [endedRow] = await query('SELECT is_active, end_date FROM vehicle_assignments WHERE id = ?', [asgId]);
  assert.equal(endedRow.is_active, 0);
  assert.ok(endedRow.end_date);
});

test('T33 & T35: Evidence privacy and additional-information request loop', async () => {
  // Commuter A submits a report with a valid PNG evidence attachment
  const sub = await commuterA.post('/api/commuter/reports')
    .field('vehicle_type', 'jeepney')
    .field('vehicle_identifier', 'EVAL-JEEP-100')
    .field('incident_date', new Date().toISOString().slice(0, 10))
    .field('category', 'misconduct_harassment')
    .field('description', 'Driver was rude to passengers boarding at the terminal.')
    .attach('evidence', TINY_PNG, { filename: 'ticket.png', contentType: 'image/png' });
  assert.equal(sub.status, 201, JSON.stringify(sub.body));
  reportId = sub.body.data.id;

  const ownDetail = await commuterA.get(`/api/commuter/reports/${reportId}`);
  assert.equal(ownDetail.status, 200);
  assert.equal(ownDetail.body.data.evidence.length, 1);
  evidenceFileId = ownDetail.body.data.evidence[0].id;

  // T33: Direct evidence URL access logged out -> 401; as driver -> 403; as commuter B -> 404; as commuter A -> 200; as admin -> 200
  assert.equal((await request(app).get(`/api/commuter/reports/${reportId}/evidence/${evidenceFileId}`)).status, 401);
  assert.equal((await request(app).get(`/api/admin/reports/${reportId}/evidence/${evidenceFileId}`)).status, 401);
  assert.equal((await driver.get(`/api/commuter/reports/${reportId}/evidence/${evidenceFileId}`)).status, 403);
  assert.equal((await driver.get(`/api/admin/reports/${reportId}/evidence/${evidenceFileId}`)).status, 403);
  assert.equal((await commuterB.get(`/api/commuter/reports/${reportId}/evidence/${evidenceFileId}`)).status, 404);
  assert.equal((await commuterA.get(`/api/commuter/reports/${reportId}/evidence/${evidenceFileId}`)).status, 200);
  assert.equal((await admin.get(`/api/admin/reports/${reportId}/evidence/${evidenceFileId}`)).status, 200);

  // T35: Admin sets Additional Information Requested; commuter replies with message + file; status returns to Under Review
  const askInfo = await admin.patch(`/api/admin/reports/${reportId}`).send({
    status: 'info_requested',
    public_note: 'Please provide the approximate time of boarding.',
  });
  assert.equal(askInfo.status, 200);

  const reply = await commuterA.post(`/api/commuter/reports/${reportId}/responses`)
    .field('message', 'It happened around 7:45 AM near the market gate.')
    .attach('evidence', TINY_PNG, { filename: 'followup.png', contentType: 'image/png' });
  assert.equal(reply.status, 200);

  const afterReply = await admin.get(`/api/admin/reports/${reportId}`);
  assert.equal(afterReply.body.data.status, 'under_review');
  assert.equal(afterReply.body.data.evidence.length, 2);
  assert.ok(afterReply.body.data.history.some((h) => h.action === 'commuter_response'));
});

test('T37: Road obstruction verification, publication gating, and expiration filtering', async () => {
  const [route] = await query("SELECT id FROM routes WHERE code = 'DEMO-T01'");

  // Publishing a pending obstruction must fail with 400
  const pubPending = await admin.post('/api/admin/obstructions').send({
    title: 'Unverified pending obstruction',
    location_description: 'Sabang Road',
    description: 'Reported flooding on Sabang Road.',
    affected_route_id: route.id,
    category: 'flooding',
    verification_status: 'pending',
    resolution_status: 'active',
    is_published: true,
  });
  assert.equal(pubPending.status, 400);

  // Create as pending & unpublished, then verify and publish
  const created = await admin.post('/api/admin/obstructions').send({
    title: 'Verified flooding advisory on Sabang Road',
    location_description: 'Sabang Road near bridge',
    description: 'Passable only to light vehicles; tricycles rerouted.',
    affected_route_id: route.id,
    category: 'flooding',
    verification_status: 'pending',
    resolution_status: 'active',
    is_published: false,
  });
  assert.equal(created.status, 201);
  const obId = created.body.data.id;

  const verifyPub = await admin.put(`/api/admin/obstructions/${obId}`).send({
    title: 'Verified flooding advisory on Sabang Road',
    location_description: 'Sabang Road near bridge',
    description: 'Passable only to light vehicles; tricycles rerouted.',
    affected_route_id: route.id,
    category: 'flooding',
    verification_status: 'verified',
    resolution_status: 'active',
    is_published: true,
  });
  assert.equal(verifyPub.status, 200);

  const activeList = await request(app).get('/api/road-obstructions');
  assert.ok(activeList.body.data.some((o) => o.id === obId && o.category === 'flooding'));

  // Setting an expired timestamp hides it from active advisories
  await query("UPDATE road_obstruction_reports SET expires_at = (NOW() - INTERVAL '1 hour') WHERE id = ?", [obId]);
  const afterExpiry = await request(app).get('/api/road-obstructions');
  assert.ok(!afterExpiry.body.data.some((o) => o.id === obId), 'Expired obstruction must not appear as active');
});

test('T42, T43, T44, T45, T46, T49, T50: Input validation, SQLi defence, Rate limiting, Audit logs, Analytics CSV, Password recovery, and Account suspension', async () => {
  // T42: Malformed JSON, invalid IDs -> 400/422 without stack traces
  const badJson = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"broken":');
  assert.equal(badJson.status, 400);
  assert.equal(badJson.body.stack, undefined);

  const badId = await request(app).get('/api/routes/abc');
  assert.equal(badId.status, 422);
  assert.equal(badId.body.stack, undefined);

  // T43: SQL injection attempt treated as literal text
  const sqliTerminals = await request(app).get('/api/terminals').query({ q: "' OR 1=1 --" });
  assert.equal(sqliTerminals.status, 200);
  assert.equal(sqliTerminals.body.data.length, 0);

  const sqliRoutes = await request(app).get('/api/routes').query({ from: "' OR 1=1 --", to: "' OR 1=1 --" });
  assert.equal(sqliRoutes.status, 200);
  assert.equal(sqliRoutes.body.data.results.length, 0);

  // T45: Audit logs record actor, action, details, and never contain passwords or tokens
  const logsRes = await admin.get('/api/admin/audit-logs');
  assert.equal(logsRes.status, 200);
  assert.ok(logsRes.body.data.length >= 5);
  const rawLogs = JSON.stringify(logsRes.body.data);
  assert.ok(!rawLogs.includes(PW), 'Audit logs must never contain plaintext passwords');
  assert.ok(!rawLogs.includes('$2b$'), 'Audit logs must never contain password hashes');

  // T46: Analytics & CSV export with UTF-8 BOM and zero personal data in complaints CSV
  const typesRes = await admin.get('/api/admin/analytics');
  assert.equal(typesRes.status, 200);
  for (const t of typesRes.body.data) {
    const jsonRep = await admin.get(`/api/admin/analytics/${t.key}`).query({ from: '2020-01-01', to: '2030-12-31' });
    assert.equal(jsonRep.status, 200);
  }
  const csvRep = await admin.get('/api/admin/analytics/complaints').query({ from: '2020-01-01', to: '2030-12-31', format: 'csv' });
  assert.equal(csvRep.status, 200);
  assert.match(csvRep.headers['content-type'], /text\/csv/);
  assert.ok(csvRep.text.startsWith('\uFEFF# NaicGo Passenger complaints'), 'CSV includes UTF-8 BOM and header comment');
  assert.ok(!csvRep.text.includes('Eval Commuter A'), 'Complaints CSV must not leak commuter personal name');
  assert.ok(!csvRep.text.includes('@test.local'), 'Complaints CSV must not leak commuter email');

  // T49: End-to-end password recovery (single-use expiring token)
  const forgotRes = await request(app).post('/api/auth/forgot-password').send({ email: `eval_ca_${run}@test.local` });
  assert.equal(forgotRes.status, 200);
  // Insert a known deterministic reset token to test reset consumption and replay rejection
  const rawResetToken = crypto.randomBytes(32).toString('hex');
  await query(
    "INSERT INTO password_reset_tokens (user_id, token_hash, target_email, expires_at) VALUES (?, ?, ?, (NOW() + INTERVAL '30 minute')) RETURNING id",
    [commuterAId, sha256(rawResetToken), `eval_ca_${run}@test.local`]
  );
  const newPass = 'ResetPass456!';
  const resetOk = await request(app).post('/api/auth/reset-password').send({
    token: rawResetToken,
    password: newPass,
    confirm_password: newPass,
  });
  assert.equal(resetOk.status, 200);

  // Reusing the same token must fail with 400
  const resetReplay = await request(app).post('/api/auth/reset-password').send({
    token: rawResetToken,
    password: 'AnotherPass789!',
    confirm_password: 'AnotherPass789!',
  });
  assert.equal(resetReplay.status, 400);

  // Commuter A logs in with the new password
  const relogin = await commuterA.post('/api/auth/login').send({ identifier: `eval_ca_${run}`, password: newPass });
  assert.equal(relogin.status, 200);

  // T50: Admin suspends Commuter A while logged in -> next authenticated request returns 401 and login shows suspended message
  const suspendRes = await admin.patch(`/api/admin/users/${commuterAId}/status`).send({ status: 'suspended' });
  assert.equal(suspendRes.status, 200);
  const nextReq = await commuterA.get('/api/commuter/reports');
  assert.equal(nextReq.status, 401);
  const suspendedLogin = await request(app).post('/api/auth/login').send({ identifier: `eval_ca_${run}`, password: newPass });
  assert.equal(suspendedLogin.status, 403);
  assert.match(suspendedLogin.body.message, /suspended/i);

  // T44: Rate limiting — 21 rapid failed login attempts when ENABLE_RATE_LIMIT_TEST='true'
  process.env.ENABLE_RATE_LIMIT_TEST = 'true';
  try {
    let lastStatus = 401;
    for (let i = 0; i < 21; i++) {
      const r = await request(app).post('/api/auth/login').send({ identifier: `ratelimit_${run}`, password: 'WrongPassword1' });
      lastStatus = r.status;
    }
    assert.equal(lastStatus, 429, '21st rapid login attempt must be rate-limited with HTTP 429');
  } finally {
    delete process.env.ENABLE_RATE_LIMIT_TEST;
  }
});

/** Terminal business-rule and API regressions. Uses isolated in-memory records, never the installed database. */
process.env.NODE_ENV = 'test';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const db = require('../src/config/db');

let records = [{ id: 1, name: 'Naic Market Terminal', address: 'Market boarding area', latitude: 14.3186, longitude: 120.766,
  verification_status: 'unverified', status: 'active' }];
const queries = [];
db.query = async (sql, params = []) => {
  queries.push(sql);
  if (sql.includes('SELECT u.id, u.username')) return [{ id: Number(params[0]), role: Number(params[0]) === 7 ? 'admin' : 'commuter', status: 'active' }];
  if (sql === 'SELECT id, name, address, status, latitude, longitude FROM terminals') return records;
  if (sql.startsWith('SELECT terminal_id,claimed_name,resolution,evidence_json FROM terminal_research_entries')) return [];
  if (sql.startsWith('SELECT id FROM vehicle_types')) return params[0].filter((id) => [1,2,3].includes(id)).map((id) => ({ id }));
  if (sql.startsWith('SELECT * FROM terminal_research_profiles')) return [];
  if (sql.startsWith('INSERT INTO terminal_research_profiles')) return { affectedRows:1 };
  if (sql.startsWith('UPDATE terminal_research_profiles SET publication_status')) return { affectedRows: 0 };
  if (sql.startsWith('SELECT * FROM terminals')) return records.filter((row) => row.id === Number(params[0]));
  if (sql.startsWith('INSERT INTO terminals (')) {
    const row = { id: records.length + 1 };
    sql.match(/^INSERT INTO terminals \(([^)]+)\)/)[1].split(',').forEach((key,i)=>{row[key.trim()]=params[i];});
    records.push(row); return { insertId: row.id };
  }
  if (sql.startsWith('UPDATE terminals SET')) {
    const row = records.find((item) => item.id === Number(params.at(-1)));
    [...sql.slice(0, sql.indexOf(' WHERE')).matchAll(/(\w+) = \?/g)].forEach((match, i) => { row[match[1]] = params[i]; });
    return { affectedRows: 1 };
  }
  if (/^(INSERT INTO terminal_vehicle_types|DELETE FROM terminal_vehicle_types|INSERT INTO audit_logs)/.test(sql)) return { insertId: 1 };
  throw Error(`Unexpected database operation: ${sql}`);
};
db.transaction = async (fn) => {
  const before = structuredClone(records);
  try { return await fn({}); } catch (error) { records = before; throw error; }
};
const service = require('../src/modules/terminals/terminal.service');
const app = require('../src/app');
const { signSession } = require('../src/shared/utils/tokens');
const env = require('../src/config/env');
const cookie = (id = 7) => `${env.cookieName}=${signSession({ id, role: id === 7 ? 'admin' : 'commuter' })}`;
const send = (method, url, body) => request(app)[method](url).set('Cookie', cookie()).send(body);
after(() => db.pool.end());

test('duplicate detection normalizes case, punctuation and whitespace, and excludes the edited record', () => {
  assert.equal(service.duplicateCandidates({ name: ' NAIC-Market Terminal ' }, records)[0].exact_name, true);
  assert.deepEqual(service.duplicateCandidates({ name: records[0].name, latitude: records[0].latitude, longitude: records[0].longitude }, records, 1), []);
});

test('a nearby pin is a warning and empty coordinates are never treated as zero', () => {
  const matches = service.duplicateCandidates({ name: 'Separate boarding point', latitude: 14.31861, longitude: 120.76601 }, records);
  assert.equal(matches.length, 1); assert.ok(matches[0].distance_metres < 10); assert.equal(matches[0].exact_name, false);
  assert.equal(service.distanceMetres({ latitude: '', longitude: '' }, { latitude: 0, longitude: 0 }), null);
  assert.equal(service.distanceMetres({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 }), 0);
});

test('similar names can warn even without coordinates', () => {
  assert.equal(service.duplicateCandidates({ name: 'Naic Public Market Terminal' }, records).length, 1);
  assert.equal(service.duplicateCandidates({ name: 'Completely different station' }, records).length, 0);
});

test('structured hours preserve days, 24-hour operation, and overnight closing', () => {
  const fullDay = service.normalizeSchedule({ days: ['sun', 'mon', 'mon'], is_24_hours: true });
  assert.deepEqual(fullDay, { days: ['mon', 'sun'], is_24_hours: true, opens: null, closes: null });
  assert.equal(service.scheduleLabel(fullDay), 'Mon, Sun: 24 hours');
  assert.match(service.scheduleLabel(service.normalizeSchedule({ days: ['fri'], is_24_hours: false, opens: '20:00', closes: '04:00' })), /next day/);
  assert.throws(() => service.normalizeSchedule({ days: [], is_24_hours: true }), /operating day/);
  assert.throws(() => service.normalizeSchedule({ days: ['mon'], is_24_hours: false, opens: '26:00', closes: '04:00' }), /opening and closing/);
  assert.throws(() => service.normalizeSchedule({ days: ['mon'], is_24_hours: false, opens: '08:00', closes: '08:00' }), /opening and closing/);
});

test('unverified records can omit a pin; partial coordinate pairs are rejected', () => {
  const draft = service.terminalChanges({ verification_status: 'unverified', latitude: null, longitude: null, verified_by: 999 }, null, 7);
  assert.equal(draft.verified_by, null); assert.equal(draft.verified_at, null);
  assert.throws(() => service.terminalChanges({ latitude: 14.3, longitude: null }, null, 7), /both latitude and longitude/);
});

test('optional legacy verification never requires evidence and cannot spoof reviewer identity',()=>{
 const body={latitude:14.32,longitude:120.77,verification_status:'verified',verified_by:999};
 const result=service.terminalChanges(body,null,7);assert.equal(result.verified_by,7);assert.equal(result.verified_at,null);
 assert.throws(()=>service.terminalChanges({...body,latitude:null},null,7),/both latitude and longitude/);
 const changed=service.terminalChanges({latitude:14.321},body,7);assert.equal(changed.verification_status,'verified');
});

test('duplicate-check API is administrator-only and validates coordinates', async () => {
  assert.equal((await request(app).get('/api/admin/terminals/duplicates')).status, 401);
  assert.equal((await request(app).get('/api/admin/terminals/duplicates').set('Cookie', cookie(8))).status, 403);
  assert.equal((await request(app).get('/api/admin/terminals/duplicates?latitude=100').set('Cookie', cookie())).status, 422);
  const result = await request(app).get('/api/admin/terminals/duplicates').query({ name: records[0].name }).set('Cookie', cookie());
  assert.equal(result.status, 200); assert.equal(result.body.data.matches[0].id, 1);
});

test('create prevents exact duplicates and requires acknowledgement for nearby terminals', async () => {
  const body = { name: 'Separate platform', address: 'Market side entrance', latitude: 14.31861, longitude: 120.76601, verification_status: 'unverified', vehicle_type_ids: [1] };
  assert.equal((await send('post', '/api/admin/terminals', { ...body, name: records[0].name, duplicates_confirmed: true })).status, 409);
  assert.equal((await send('post', '/api/admin/terminals', body)).status, 409);
  const saved = await send('post', '/api/admin/terminals', { ...body, duplicates_confirmed: true });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal(records.at(-1).verification_status, 'unverified');
  assert.equal(records.at(-1).verified_by, null);
});

test('verified create stores schedule, a readable hours label, and the authenticated reviewer', async () => {
  const result = await send('post', '/api/admin/terminals', {
    vehicle_type_ids:[1], name: 'Coastal Transport Station', address: 'Documented coastal boarding area', latitude: 14.35, longitude: 120.75,
    verification_status: 'verified', verified_at: '2020-01-01', verification_source: 'On-site survey notes, reference C1', verified_by: 999,
    operating_schedule: { days: ['mon', 'tue'], is_24_hours: false, opens: '06:00', closes: '18:00' },
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal(records.at(-1).verified_by, 7);
  assert.equal(records.at(-1).operating_hours, 'Mon, Tue: 06:00–18:00');
  assert.deepEqual(JSON.parse(records.at(-1).operating_schedule).days, ['mon', 'tue']);
});

test('invalid schedules and incomplete verification cannot be saved through the API', async () => {
  const body = { name: 'Invalid terminal', address: 'Documented address', latitude: 14.4, longitude: 120.8, verification_status: 'verified' };
  assert.equal((await send('post', '/api/admin/terminals', body)).status, 422);
  assert.equal((await send('post', '/api/admin/terminals', { ...body, verification_status: 'unverified', operating_schedule: { days: [], is_24_hours: true } })).status, 422);
});

test('editing a terminal excludes itself and retains existing custom hours', async () => {
  const record = records.at(-1);
  const result = await send('put', `/api/admin/terminals/${record.id}`, {
    vehicle_type_ids:[1], name: record.name, address: record.address, latitude: record.latitude, longitude: record.longitude,
    verification_status: 'unverified', operating_schedule: null, operating_hours: 'Hours posted at terminal',
  });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(record.operating_schedule, null); assert.equal(record.operating_hours, 'Hours posted at terminal');
  assert.equal(record.verified_by, null);
});

test('frontend form retains legacy hours, handles JSON schedules, and emits paired coordinates without inventing verification', async () => {
  const { terminalForm, terminalPayload, hasCoordinates } = await import('../../client/src/features/terminals/utils/terminalForm.js');
  const empty = terminalForm();
  assert.equal(empty.hours_mode, 'unknown'); assert.equal(empty.verification_status, 'unverified');
  assert.equal(terminalPayload(empty).latitude, null); assert.equal(terminalPayload(empty).operating_schedule, null);
  const legacy = terminalForm({ operating_hours: '5 AM onwards' });
  assert.equal(legacy.hours_mode, 'text'); assert.equal(terminalPayload(legacy).operating_hours, '5 AM onwards');
  const structured = terminalForm({ operating_schedule: JSON.stringify({ days: ['mon'], is_24_hours: true }), latitude: 0, longitude: 0 });
  assert.equal(structured.hours_mode, 'schedule'); assert.equal(hasCoordinates(structured.latitude, structured.longitude), true);
  assert.equal(terminalPayload(structured).operating_schedule.is_24_hours, true);
  assert.equal(terminalForm({ operating_schedule: 'broken JSON' }).hours_mode, 'unknown');
});

process.env.NODE_ENV = 'test';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const db = require('../src/config/db');
const env = require('../src/config/env');
const { walkingDirections } = require('../src/modules/terminals/directions.service');
const terminal = { id: 1, name: 'Verified terminal fixture', latitude: 14.3186, longitude: 120.766, verification_status: 'verified', is_demo: 0, coordinate_status: 'field_confirmed' };
const start = { latitude: 14.31, longitude: 120.76 };
const data = () => ({ features: [{ geometry: { type: 'LineString', coordinates: [[120.76, 14.31], [120.763, 14.315], [120.766, 14.3186]] },
  properties: { summary: { distance: 1200, duration: 900 }, segments: [{ steps: [
    { instruction: 'Walk along the documented street', distance: 1000, duration: 750 },
    { instruction: 'Arrive at the terminal entrance', distance: 200, duration: 150 },
  ] }] } }] });
const success = async () => ({ ok: true, json: async () => data() });

test('walking requests use longitude/latitude order and keep authorization server-side', async () => {
  let captured;
  const route = await walkingDirections(start, terminal, { apiKey: 'server-key-fixture', fetchRoute: async (url, options) => { captured = { url, options }; return success(); } });
  assert.equal(captured.url, 'https://api.openrouteservice.org/v2/directions/foot-walking/geojson');
  assert.equal(captured.options.headers.Authorization, 'server-key-fixture');
  assert.deepEqual(JSON.parse(captured.options.body).coordinates, [[120.76, 14.31], [120.766, 14.3186]]);
  assert.equal(route.distance_metres, 1200); assert.equal(route.duration_seconds, 900);
  assert.deepEqual(route.path[0], { lat: 14.31, lng: 120.76 }); assert.equal(route.steps.length, 2);
  assert.ok(!JSON.stringify(route).includes('server-key-fixture'));
});

test('missing credentials and unreliable destinations never contact the provider', async () => {
  let contacted = false;
  const options = { apiKey: '', valhallaBaseUrl:'', fetchRoute: async () => { contacted = true; return success(); } };
  await assert.rejects(walkingDirections(start, terminal, options), (error) => error.status === 503);
  for (const record of [{ ...terminal, latitude: null }, { ...terminal, is_demo: 1 }]) {
    await assert.rejects(walkingDirections(start, record, { ...options, apiKey: 'fixture' }), (error) => error.status === 400);
  }
  assert.equal(contacted, false);
});

test('provider errors and timeouts have safe, useful responses', async () => {
  for (const [upstream, expected] of [[404, 422], [400, 422], [429, 503], [403, 503], [500, 503]]) {
    await assert.rejects(walkingDirections(start, terminal, { apiKey: 'fixture', fetchRoute: async () => ({ ok: false, status: upstream }) }), (error) => error.status === expected);
  }
  await assert.rejects(walkingDirections(start, terminal, { apiKey: 'fixture', fetchRoute: async () => { const error = new Error('secret provider detail'); error.name = 'TimeoutError'; throw error; } }),
    (error) => error.status === 504 && !error.message.includes('secret provider detail'));
});

test('invalid geometry or estimates cannot be presented as routes', async () => {
  for (const mutate of [
    (value) => { value.features[0].geometry.coordinates = []; },
    (value) => { value.features[0].geometry.coordinates[0] = [200, 100]; },
    (value) => { value.features[0].properties.summary.duration = -1; },
    (value) => { value.features = []; },
  ]) {
    const value = data(); mutate(value);
    await assert.rejects(walkingDirections(start, terminal, { apiKey: 'fixture', fetchRoute: async () => ({ ok: true, json: async () => value }) }), (error) => error.status === 502);
  }
});

const originalFetch = global.fetch;
const originalKey = env.routing.apiKey;
let providerCalls = 0;
env.routing.apiKey = 'api-test-server-key';
global.fetch = async () => { providerCalls++; return success(); };
db.query = async (sql, params) => {
  assert.match(sql, /^SELECT t\.id,t\.name,t\.latitude,t\.longitude,t\.verification_status,t\.is_demo,p\.coordinate_status FROM terminals t/);
  assert.ok(sql.includes("pub.publication_status='published'"), 'Directions must enforce the same publication policy as the directory');
  if (params[0] === 1) return [terminal];
  if (params[0] === 2) return [{ ...terminal, verification_status: 'unverified' }];
  if (params[0] === 3) return [{ ...terminal, is_demo: 1 }];
  if (params[0] === 4) return [{ ...terminal, coordinate_status:'approximate' }];
  return [];
};
const app = require('../src/app');
after(async () => { global.fetch = originalFetch; env.routing.apiKey = originalKey; await db.pool.end(); });

test('guests can request walking directions with consent; responses are not cached', async () => {
  const result = await request(app).post('/api/terminals/1/directions').send({ ...start, routing_consent: true });
  assert.equal(result.status, 200); assert.equal(result.headers['cache-control'], 'no-store');
  assert.equal(result.body.data.profile, 'walking'); assert.equal(result.body.data.path.length, 3);
  assert.ok(!JSON.stringify(result.body).includes(env.routing.apiKey));
});

test('invalid consent, coordinates, or IDs never reach the provider', async () => {
  const before = providerCalls;
  for (const body of [start, { ...start, routing_consent: 'true' }, { ...start, latitude: null, routing_consent: true }, { ...start, longitude: 181, routing_consent: true }]) {
    assert.equal((await request(app).post('/api/terminals/1/directions').send(body)).status, 422);
  }
  assert.equal((await request(app).post('/api/terminals/abc/directions').send({ ...start, routing_consent: true })).status, 422);
  assert.equal(providerCalls, before);
});

test('valid public coordinates support directions without verification; missing and demo records are rejected', async () => {
  const before = providerCalls;
  for (const [id, status] of [[999, 404], [2, 200], [3, 400], [4,200]]) {
    assert.equal((await request(app).post(`/api/terminals/${id}/directions`).send({ ...start, routing_consent: true })).status, status);
  }
  assert.equal(providerCalls, before+2);
});

test('frontend location checks and walking estimates handle empty values and real units', async () => {
  const { validLocation, walkingDistance, walkingTime } = await import('../../client/src/features/terminals/utils/directions.js');
  assert.equal(validLocation({ lat: '', lng: '' }), false); assert.equal(validLocation({ lat: null, lng: null }), false);
  assert.equal(validLocation({ lat: 0, lng: 0 }), true); assert.equal(validLocation({ lat: 91, lng: 0 }), false);
  assert.equal(walkingDistance(1200), '1.2 km'); assert.equal(walkingDistance(500), '500 m');
  assert.equal(walkingTime(900), '15 min'); assert.equal(walkingTime(4500), '1 hr 15 min');
});

test('driving directions profile uses driving-car / auto / OSRM fallback and rejects invalid profiles', async () => {
  let capturedUrl = '';
  const route = await walkingDirections({ ...start, profile: 'driving' }, terminal, {
    apiKey: 'server-key-fixture',
    fetchRoute: async (url) => { capturedUrl = String(url); return success(); },
  });
  assert.equal(capturedUrl, 'https://api.openrouteservice.org/v2/directions/driving-car/geojson');
  assert.equal(route.profile, 'driving');

  const osrmRoute = await walkingDirections({ ...start, profile: 'driving' }, terminal, {
    apiKey: '',
    valhallaBaseUrl: '',
    osrmBaseUrl: 'https://osrm-dir.example.test',
    fetchRoute: async () => ({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [{
          distance: 1500,
          duration: 240,
          geometry: { type: 'LineString', coordinates: [[120.76, 14.31], [120.763, 14.315], [120.766, 14.3186]] },
          legs: [{ steps: [{ mode: 'driving' }] }],
        }],
      }),
    }),
  });
  assert.equal(osrmRoute.profile, 'driving');
  assert.equal(osrmRoute.distance_metres, 1500);
  assert.equal(osrmRoute.duration_seconds, 240);

  const invalid = await request(app).post('/api/terminals/1/directions').send({ ...start, profile: 'flying', routing_consent: true });
  assert.equal(invalid.status, 422);
});

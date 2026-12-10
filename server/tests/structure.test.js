/** Refactor regressions: route contracts and access gates, without a running database. */
process.env.NODE_ENV = 'test';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const db = require('../src/config/db');

// Authentication normally loads current permissions from MySQL. Supply only those
// rows here; an unexpected business-data query makes this test fail.
const users = {
  1: { id: 1, role: 'commuter', status: 'active' },
  2: { id: 2, role: 'driver', status: 'pending', approval_status: 'pending' },
  3: { id: 3, role: 'driver', status: 'active', approval_status: 'approved' },
  4: { id: 4, role: 'commuter', status: 'suspended' },
};
db.query = async (sql, params) => {
  assert.match(sql, /SELECT u\.id, u\.username/, 'Access gate must run before business-data queries');
  return users[Number(params[0])] ? [users[Number(params[0])]] : [];
};
const app = require('../src/app');
const router = require('../src/routes');
const { signSession } = require('../src/shared/utils/tokens');
const env = require('../src/config/env');
const cookie = (id) => `${env.cookieName}=${signSession(users[id])}`;
after(() => db.pool.end());

function controllerExports(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) return controllerExports(target);
    return entry.name.endsWith('.controller.js') ? Object.entries(require(target)) : [];
  });
}

test('API routes match their documented method, URL, ordering, and controller handler', () => {
  const expected = require('./fixtures/api-routes.json');
  const handlers = controllerExports(path.resolve(__dirname, '../src/modules'));
  const prefixes = ['/auth', '', '', '/commuter', '/driver', '/operations', '/admin'];
  assert.equal(router.stack.length, prefixes.length);
  const actual = router.stack.flatMap((mount, i) => mount.handle.stack.filter((layer) => layer.route).map(({ route }) => {
    const handler = route.stack.at(-1).handle;
    const entry = handlers.find(([, fn]) => fn === handler);
    assert.ok(entry, `Controller handler exists for ${route.path}`);
    return { method: Object.keys(route.methods)[0].toUpperCase(), path: prefixes[i] + route.path, handler: entry[0] };
  }));
  assert.deepEqual(actual, expected);
});

test('guests cannot access commuter, driver, or administrator data', async () => {
  for (const url of ['/api/commuter/reports', '/api/driver/dashboard', '/api/admin/dashboard', '/api/notifications']) {
    assert.equal((await request(app).get(url)).status, 401, url);
  }
});

test('commuters cannot cross the driver or administrator access gates', async () => {
  for (const url of ['/api/driver/dashboard', '/api/admin/dashboard']) {
    assert.equal((await request(app).get(url).set('Cookie', cookie(1))).status, 403, url);
  }
});

test('pending drivers remain blocked from operational driver endpoints', async () => {
  for (const url of ['/api/driver/dashboard', '/api/driver/assignments', '/api/driver/vehicles']) {
    assert.equal((await request(app).get(url).set('Cookie', cookie(2))).status, 403, url);
  }
});

test('approved drivers cannot access private commuter complaints or administration', async () => {
  for (const url of ['/api/commuter/reports', '/api/admin/reports', '/api/admin/dashboard']) {
    assert.equal((await request(app).get(url).set('Cookie', cookie(3))).status, 403, url);
  }
});

test('suspended accounts lose access even with a signed session cookie', async () => {
  assert.equal((await request(app).get('/api/commuter/reports').set('Cookie', cookie(4))).status, 401);
});

test('cross-origin writes are rejected before reaching feature handlers', async () => {
  const res = await request(app).post('/api/auth/logout').set('Origin', 'https://untrusted.example');
  assert.equal(res.status, 403);
});

test('public registration validation still runs without accessing the database', async () => {
  assert.equal((await request(app).post('/api/auth/register-commuter').send({})).status, 422);
  assert.equal((await request(app).post('/api/auth/register-driver').send({})).status, 422);
});

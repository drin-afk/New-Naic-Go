process.env.NODE_ENV = 'test';
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { bootstrap, seedPublicTransportData, defaultSeedFile } = require('../src/scripts/renderBootstrap');
const { PASSWORD_MESSAGE } = require('../src/shared/validation/password');

function createMockConnection({ tables = [], existingAdmins = [], terminalCount = 0 } = {}) {
  const queries = [];
  const txEvents = [];
  let initCalled = 0;
  const connection = {
    async beginTransaction() {
      txEvents.push('BEGIN');
    },
    async commit() {
      txEvents.push('COMMIT');
    },
    async rollback() {
      txEvents.push('ROLLBACK');
    },
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes('information_schema.tables') && sql.includes('is_identity')) return [[]];
      if (sql.includes('information_schema.tables') && sql.includes('BASE TABLE')) return [tables];
      if (sql.includes('information_schema.columns')) return [[]];
      if (sql.includes('COUNT(*)::int AS cnt FROM terminals')) return [[{ cnt: terminalCount }]];
      if (sql.includes("role = 'admin'")) return [existingAdmins];
      if (sql.startsWith('INSERT INTO users')) return [{ insertId: 101, affectedRows: 1, rows: [{ id: 101 }] }];
      if (sql.startsWith('INSERT INTO audit_logs')) return [{ insertId: 1, affectedRows: 1, rows: [{ id: 1 }] }];
      return [[]];
    },
  };
  const initFn = async () => {
    initCalled += 1;
  };
  return { connection, initFn, queries, txEvents, getInitCount: () => initCalled };
}

test('renderBootstrap initializes empty DB and creates initial admin when password is provided', async () => {
  const { connection, initFn, queries, getInitCount } = createMockConnection({ tables: [], existingAdmins: [] });
  const result = await bootstrap(connection, {
    initFn,
    seedFile: null,
    username: 'admin',
    email: 'Admin@NaicGo.Local',
    fullName: 'NaicGo Admin',
    password: 'StrongPassword1',
  });

  assert.deepEqual(result, { schemaInitialized: true, transportSeeded: false, adminCreated: true });
  assert.equal(getInitCount(), 1);
  const userInsert = queries.find((q) => q.sql.startsWith('INSERT INTO users'));
  assert.ok(userInsert);
  assert.equal(userInsert.params[0], 'admin');
  assert.equal(userInsert.params[1], 'admin@naicgo.local');
  assert.notEqual(userInsert.params[2], 'StrongPassword1');
  assert.ok(queries.some((q) => q.sql.startsWith('INSERT INTO audit_logs')));
});

test('renderBootstrap is idempotent when tables and admin already exist', async () => {
  const { connection, initFn, queries, getInitCount } = createMockConnection({
    tables: [{ TABLE_NAME: 'users' }],
    existingAdmins: [{ id: 1 }],
    terminalCount: 16,
  });

  const result = await bootstrap(connection, {
    initFn,
    password: 'StrongPassword1',
  });

  assert.deepEqual(result, { schemaInitialized: false, transportSeeded: false, adminCreated: false });
  assert.equal(getInitCount(), 0);
  assert.equal(queries.some((q) => q.sql.startsWith('INSERT INTO users')), false);
});

test('renderBootstrap rejects weak admin password with policy message', async () => {
  const { connection, initFn } = createMockConnection({
    tables: [{ TABLE_NAME: 'users' }],
    existingAdmins: [],
  });

  await assert.rejects(
    () => bootstrap(connection, { initFn, seedFile: null, password: 'weak' }),
    { message: PASSWORD_MESSAGE }
  );
});

test('seedPublicTransportData loads public-transport-seed.json when terminals table is empty', async () => {
  const { connection, queries, txEvents } = createMockConnection({ terminalCount: 0 });
  const result = await seedPublicTransportData(connection, defaultSeedFile);

  assert.equal(result.seeded, true);
  assert.equal(result.counts.terminals, 16);
  assert.equal(result.counts.routes, 9);
  assert.equal(result.counts.route_stops, 41);
  assert.equal(result.counts.route_paths, 9);
  assert.equal(result.counts.fares, 8);
  assert.equal(result.counts.fare_rules, 10);
  assert.equal(result.counts.transport_operators, 6);
  assert.equal(result.counts.road_obstruction_reports, 1);
  assert.equal(result.counts.users, undefined);
  assert.deepEqual(txEvents, ['BEGIN', 'COMMIT']);
  assert.ok(queries.some((q) => q.sql === 'SET CONSTRAINTS ALL DEFERRED'));
  assert.equal(queries.some((q) => q.sql.includes('INSERT INTO "users"')), false);
});

test('seedPublicTransportData skips seeding when terminals already exist', async () => {
  const { connection, queries, txEvents } = createMockConnection({ terminalCount: 5 });
  const result = await seedPublicTransportData(connection, defaultSeedFile);

  assert.deepEqual(result, { seeded: false, counts: {} });
  assert.deepEqual(txEvents, []);
  assert.equal(queries.some((q) => q.sql.startsWith('INSERT INTO')), false);
});

test('production app serves client/dist SPA with CSP and uses RENDER_EXTERNAL_URL fallback', () => {
  const validJwt = crypto.randomBytes(48).toString('hex');
  const script = `
    require('dotenv').config = () => {};
    const http = require('node:http');
    const assert = require('node:assert/strict');
    const env = require('./src/config/env');
    assert.deepEqual(env.clientOrigin, ['https://naicgo.onrender.com']);
    const app = require('./src/app');
    const db = require('./src/config/db');
    (async () => {
      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const base = 'http://127.0.0.1:' + server.address().port;
      try {
        const rootRes = await fetch(base + '/');
        assert.equal(rootRes.status, 200);
        assert.match(rootRes.headers.get('content-type') || '', /text\\/html/);
        assert.equal(rootRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
        const csp = rootRes.headers.get('content-security-policy') || '';
        assert.match(csp, /tile\\.openstreetmap\\.org/);
        assert.match(csp, /fonts\\.googleapis\\.com/);
        const rootHtml = await rootRes.text();
        assert.match(rootHtml, /<div id="root"><\\/div>/);

        const spaRes = await fetch(base + '/routes');
        assert.equal(spaRes.status, 200);
        assert.match(spaRes.headers.get('content-type') || '', /text\\/html/);

        const apiMissing = await fetch(base + '/api/nonexistent');
        assert.equal(apiMissing.status, 404);
        const apiJson = await apiMissing.json();
        assert.equal(apiJson.success, false);
      } finally {
        await new Promise((resolve) => server.close(resolve));
        await db.pool.end();
      }
    })().catch((err) => { console.error(err); process.exit(1); });
  `;

  const proc = spawnSync(process.execPath, ['-e', script], {
    cwd: path.resolve(__dirname, '..'),
    windowsHide: true,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      JWT_SECRET: validJwt,
      CLIENT_ORIGIN: '',
      RENDER_EXTERNAL_URL: 'https://naicgo.onrender.com/',
    },
  });

  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
});

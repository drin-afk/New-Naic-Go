process.env.NODE_ENV = 'test';
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { bootstrap } = require('../src/scripts/renderBootstrap');
const { PASSWORD_MESSAGE } = require('../src/shared/validation/password');

function createMockConnection({ tables = [], existingAdmins = [] } = {}) {
  const queries = [];
  let initCalled = 0;
  const connection = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes('information_schema.tables')) return [tables];
      if (sql.includes("role = 'admin'")) return [existingAdmins];
      if (sql.startsWith('INSERT INTO users')) return [{ insertId: 101, affectedRows: 1, rows: [{ id: 101 }] }];
      if (sql.startsWith('INSERT INTO audit_logs')) return [{ insertId: 1, affectedRows: 1, rows: [{ id: 1 }] }];
      return [[]];
    },
  };
  const initFn = async () => {
    initCalled += 1;
  };
  return { connection, initFn, queries, getInitCount: () => initCalled };
}

test('renderBootstrap initializes empty DB and creates initial admin when password is provided', async () => {
  const { connection, initFn, queries, getInitCount } = createMockConnection({ tables: [], existingAdmins: [] });
  const result = await bootstrap(connection, {
    initFn,
    username: 'admin',
    email: 'Admin@NaicGo.Local',
    fullName: 'NaicGo Admin',
    password: 'StrongPassword1',
  });

  assert.deepEqual(result, { schemaInitialized: true, adminCreated: true });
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
  });

  const result = await bootstrap(connection, {
    initFn,
    password: 'StrongPassword1',
  });

  assert.deepEqual(result, { schemaInitialized: false, adminCreated: false });
  assert.equal(getInitCount(), 0);
  assert.equal(queries.some((q) => q.sql.startsWith('INSERT INTO users')), false);
});

test('renderBootstrap rejects weak admin password with policy message', async () => {
  const { connection, initFn } = createMockConnection({
    tables: [{ TABLE_NAME: 'users' }],
    existingAdmins: [],
  });

  await assert.rejects(
    () => bootstrap(connection, { initFn, password: 'weak' }),
    { message: PASSWORD_MESSAGE }
  );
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

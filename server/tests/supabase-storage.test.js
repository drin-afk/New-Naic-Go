process.env.NODE_ENV = 'test';
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');

const envPath = require.resolve('../src/config/env');
const evidencePath = require.resolve('../src/shared/utils/evidence');
const db = require('../src/config/db');

const recordedRequests = [];
const storedObjects = new Map();

const mockSupabase = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    recordedRequests.push({
      method: req.method,
      url: req.url,
      headers: req.headers,
      body,
    });
    const key = req.url;
    if (req.method === 'POST') {
      storedObjects.set(key, { body, contentType: req.headers['content-type'] });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ Key: key }));
      return;
    }
    if (req.method === 'GET') {
      const item = storedObjects.get(key);
      if (!item) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ statusCode: '404', error: 'not_found', message: 'Object not found' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': item.contentType || 'application/octet-stream' });
      res.end(item.body);
      return;
    }
    if (req.method === 'DELETE') {
      storedObjects.delete(key);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'deleted' }));
      return;
    }
    res.writeHead(405);
    res.end();
  });
});

let baseUrl = '';
const dbQueries = [];
const origQuery = db.query;

function loadEvidenceWithKey(key) {
  process.env.SUPABASE_URL = baseUrl;
  process.env.SUPABASE_SECRET_KEY = key;
  process.env.SUPABASE_STORAGE_BUCKET = 'complaint-evidence';
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete require.cache[envPath];
  delete require.cache[evidencePath];
  return require(evidencePath);
}

test('Supabase Storage save, send, removeFiles with sb_secret_ and legacy keys', async (t) => {
  await new Promise((resolve) => mockSupabase.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${mockSupabase.address().port}`;
  db.query = async (sql, params) => {
    dbQueries.push({ sql, params });
    return [{ id: 1 }];
  };

  await t.test('sb_secret_ key uses apikey header without Authorization Bearer', async () => {
    recordedRequests.length = 0;
    const evidence = loadEvidenceWithKey('sb_secret_test_key_123');
    const pdfBuffer = Buffer.from('%PDF-1.4\nhello world\n');
    const inspected = evidence.inspect([{ originalname: 'ticket.pdf', buffer: pdfBuffer, size: pdfBuffer.length }]);

    const written = await evidence.save(inspected, 42, 7, {});
    assert.equal(written.length, 1);
    assert.equal(recordedRequests.length, 1);
    assert.equal(recordedRequests[0].method, 'POST');
    assert.equal(recordedRequests[0].url, `/storage/v1/object/complaint-evidence/${written[0]}`);
    assert.equal(recordedRequests[0].headers.apikey, 'sb_secret_test_key_123');
    assert.equal(recordedRequests[0].headers.authorization, undefined);
    assert.equal(recordedRequests[0].headers['x-upsert'], 'false');
    assert.equal(recordedRequests[0].headers['content-type'], 'application/pdf');
    assert.equal(dbQueries.length, 1);

    const app = express();
    app.get('/file', async (req, res, next) => {
      try {
        await evidence.send(res, {
          stored_name: written[0],
          original_name: 'ticket.pdf',
          mime_type: 'application/pdf',
        });
      } catch (err) {
        next(err);
      }
    });
    app.use((err, _req, res, _next) => res.status(err.status || 500).json({ success: false, message: err.message }));

    const res = await request(app).get('/file');
    assert.equal(res.status, 200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['cache-control'], 'private, no-store');
    assert.match(res.headers['content-security-policy'], /sandbox/);
    assert.match(res.headers['content-disposition'], /^attachment; filename="ticket\.pdf"$/);
    assert.deepEqual(res.body, pdfBuffer);

    await evidence.removeFiles(written);
    const delReq = recordedRequests.at(-1);
    assert.equal(delReq.method, 'DELETE');
    assert.equal(delReq.headers.apikey, 'sb_secret_test_key_123');
    assert.equal(delReq.headers.authorization, undefined);

    const missingRes = await request(app).get('/file');
    assert.equal(missingRes.status, 404);
    assert.equal(missingRes.body.message, 'Evidence file is missing from storage.');
  });

  await t.test('legacy service_role key sends both apikey and Authorization Bearer', async () => {
    recordedRequests.length = 0;
    const evidence = loadEvidenceWithKey('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy');
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const inspected = evidence.inspect([{ originalname: 'photo.png', buffer: pngBuffer, size: pngBuffer.length }]);
    const written = await evidence.save(inspected, 99, 8, {});
    assert.equal(recordedRequests[0].headers.apikey, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy');
    assert.equal(recordedRequests[0].headers.authorization, 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.legacy');
    await evidence.removeFiles(written);
  });
});

test('production rejects incomplete or non-HTTPS Supabase Storage configuration', () => {
  const validJwt = crypto.randomBytes(48).toString('hex');
  const runEnv = (extraEnv) => spawnSync(process.execPath, ['-e', `
    require('dotenv').config = () => {};
    require('./src/config/env');
  `], {
    cwd: path.resolve(__dirname, '..'),
    windowsHide: true,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: validJwt, ...extraEnv },
  });

  const partial = runEnv({ SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_SECRET_KEY: '', SUPABASE_STORAGE_BUCKET: '' });
  assert.notEqual(partial.status, 0);

  const insecure = runEnv({
    SUPABASE_URL: 'http://demo.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_abc',
    SUPABASE_STORAGE_BUCKET: 'complaint-evidence',
  });
  assert.notEqual(insecure.status, 0);
});

after(async () => {
  db.query = origQuery;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
  delete process.env.SUPABASE_STORAGE_BUCKET;
  delete require.cache[envPath];
  delete require.cache[evidencePath];
  await new Promise((resolve) => mockSupabase.close(resolve));
  await db.pool.end();
});

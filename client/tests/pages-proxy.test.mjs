import http from 'node:http';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/[[path]].js';

const captured = [];
const mockApi = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    captured.push({
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Set-Cookie', [
      'naicgo_session=abc; Path=/; HttpOnly; SameSite=Lax',
      'csrf_hint=1; Path=/',
    ]);
    res.end(JSON.stringify({ ok: true, path: req.url }));
  });
});

let apiOrigin = '';

test('Cloudflare Pages API proxy forwards requests, cookies, and client IP safely', async (t) => {
  await new Promise((resolve) => mockApi.listen(0, '127.0.0.1', resolve));
  apiOrigin = `http://127.0.0.1:${mockApi.address().port}`;

  await t.test('forwards POST body, query string, multiple Set-Cookie headers, and replaces spoofed x-forwarded-for', async () => {
    captured.length = 0;
    const req = new Request('https://naicgo.pages.dev/api/auth/login?next=%2Fadmin', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.9',
        'x-forwarded-for': '198.51.100.77',
        origin: 'https://naicgo.pages.dev',
      },
      body: JSON.stringify({ identifier: 'admin' }),
    });

    const res = await onRequest({ request: req, env: { API_ORIGIN: apiOrigin } });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data, { ok: true, path: '/api/auth/login?next=%2Fadmin' });

    assert.equal(captured.length, 1);
    assert.equal(captured[0].method, 'POST');
    assert.equal(captured[0].body, '{"identifier":"admin"}');
    assert.equal(captured[0].headers['x-forwarded-for'], '203.0.113.9');
    assert.equal(captured[0].headers['x-forwarded-proto'], 'https');
    assert.equal(captured[0].headers.origin, 'https://naicgo.pages.dev');

    const cookies = res.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    assert.match(cookies[0], /^naicgo_session=abc;/);
  });

  await t.test('rejects missing or non-HTTPS remote API_ORIGIN with 503', async () => {
    for (const badOrigin of ['', 'http://example.com', 'https://user:pass@example.com', 'https://example.com/subpath']) {
      const req = new Request('https://naicgo.pages.dev/api/health');
      const res = await onRequest({ request: req, env: { API_ORIGIN: badOrigin } });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.message, 'API proxy is not configured.');
    }
  });

  await t.test('returns sanitized 502 when upstream is unreachable', async () => {
    const req = new Request('https://naicgo.pages.dev/api/health');
    const res = await onRequest({ request: req, env: { API_ORIGIN: 'http://127.0.0.1:1' } });
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.message, 'NaicGo API is currently unavailable. Please try again shortly.');
  });
});

after(async () => {
  await new Promise((resolve) => mockApi.close(resolve));
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');

function configuration(nodeEnv, secret) {
  return spawnSync(process.execPath, ['-e', `
    require('dotenv').config = () => {};
    const env = require('./src/config/env');
    console.log(require('node:crypto').createHash('sha256').update(env.jwt.secret).digest('hex'));
  `], {
    cwd: path.resolve(__dirname, '..'), windowsHide: true, encoding: 'utf8',
    env: { ...process.env, NODE_ENV: nodeEnv, JWT_SECRET: secret },
  });
}

test('production rejects missing and published placeholder signing secrets', () => {
  for (const secret of ['', 'change-me-to-a-long-random-secret',
    'replace-with-a-unique-random-signing-secret', 'dev-only-insecure-secret-change-me']) {
    assert.notEqual(configuration('production', secret).status, 0);
  }
  assert.equal(configuration('production', crypto.randomBytes(48).toString('hex')).status, 0);
});

test('development without a configured secret receives an unpredictable per-process key', () => {
  const first = configuration('development', '');
  const second = configuration('development', '');
  assert.equal(first.status, 0);
  assert.equal(second.status, 0);
  assert.notEqual(first.stdout.trim(), second.stdout.trim());
});

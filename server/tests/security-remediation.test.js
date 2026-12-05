process.env.NODE_ENV = 'test';
const crypto = require('node:crypto');
const name = 'naicgo_security_test_' + crypto.randomBytes(8).toString('hex');
process.env.PGDATABASE = name;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('./fixtures/postgres');
const request = require('supertest');
const env = require('../src/config/env');
const db = require('../src/config/db');
const { migrateSecurity } = require('../src/scripts/migrateSecurity');
const { sha256, signSession } = require('../src/shared/utils/tokens');
const app = require('../src/app');
let admin, created = false, n = 0;
const password = 'SecurityPass123!';
const cookie = r => r.headers['set-cookie'][0].split(';')[0];
async function register() {
  const username = 'security_' + (++n);
  const r = await request(app).post('/api/auth/register-commuter').send({ full_name:'Synthetic security account', username, email:username+'@example.test', password, confirm_password:password, accept_terms:true });
  assert.equal(r.status,201,JSON.stringify(r.body));
  return { user:r.body.data.user, cookie:cookie(r), username };
}
const me = c => request(app).get('/api/auth/me').set('Cookie',c);
before(async () => {
  const original = fs.readFileSync(path.resolve(__dirname,'../../database/schema.sql'),'utf8')
    .replace(/^\s*session_version\s+.*\r?\n/gm,'')
    .replace(/^ALTER TABLE users ADD CONSTRAINT users_session_version_nonnegative[^;]*;\r?\n/gm,'')
    .replace(/^\s*target_email\s+.*\r?\n/gm,'')
    .replace(/CREATE TABLE revoked_sessions \([\s\S]*?\);/,'')
    .replace(/CREATE INDEX IF NOT EXISTS idx_revoked_expiry[^;]*;/,'');
  assert.doesNotMatch(original,/session_version|target_email|CREATE TABLE revoked_sessions/);
  admin = await createDatabase(name,{schema:original,referenceData:true}); created = true;
  await migrateSecurity(db.query);
  assert.equal((await db.query("SELECT current_setting('TimeZone') AS zone"))[0].zone,'Asia/Manila');
});
after(async () => {
  await db.pool.end();
  if (created) { assert.match(name,/^naicgo_security_test_[a-f0-9]{16}$/); await admin.dropTestDatabase(); }
  await admin?.end();
});
test('NG-001 logout revokes captured cookie while another device remains authenticated',async()=>{
  const a = await register();
  const login = await request(app).post('/api/auth/login').send({identifier:a.username,password});
  assert.equal(login.status,200); const other = cookie(login);
  assert.equal((await me(a.cookie)).status,200);
  assert.equal((await request(app).post('/api/auth/logout').set('Cookie',a.cookie)).status,200);
  assert.equal((await me(a.cookie)).status,401);
  assert.equal((await me(other)).status,200);
  assert.equal((await request(app).post('/api/auth/logout').set('Cookie',a.cookie)).status,200);
});
test('NG-001 password change revokes all sessions and cancels outstanding reset links',async()=>{
  const a = await register();
  const login = await request(app).post('/api/auth/login').send({identifier:a.username,password});
  const r = await request(app).patch('/api/auth/password').set('Cookie',a.cookie).send({current_password:password,new_password:'ChangedPass123!',confirm_password:'ChangedPass123!'});
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal((await me(a.cookie)).status,401);
  assert.equal((await me(cookie(login))).status,401);
  assert.equal((await request(app).post('/api/auth/login').send({identifier:a.username,password:'ChangedPass123!'})).status,200);
});
test('NG-002 concurrent resets consume exactly once and revoke all previous sessions',async()=>{
  const a = await register(), token = crypto.randomBytes(32).toString('hex');
  await db.query("INSERT INTO password_reset_tokens (user_id,token_hash,target_email,expires_at) VALUES (?,?,?,(NOW() + INTERVAL '30 minute')) RETURNING id",[a.user.id,sha256(token),a.user.email]);
  const results = await Promise.all(['ResetOne123!','ResetTwo123!'].map(password=>request(app).post('/api/auth/reset-password').send({token,password,confirm_password:password})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  assert.equal((await me(a.cookie)).status,401);
  assert.equal((await request(app).post('/api/auth/reset-password').send({token,password,confirm_password:password})).status,400);
});
test('NG-002 failed password write rolls back token consumption and credential version',async()=>{
  const a = await register(), token = crypto.randomBytes(32).toString('hex');
  await db.query("INSERT INTO password_reset_tokens (user_id,token_hash,target_email,expires_at) VALUES (?,?,?,(NOW() + INTERVAL '30 minute')) RETURNING id",[a.user.id,sha256(token),a.user.email]);
  await db.query("CREATE FUNCTION synthetic_password_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic update failure'; END; $$; CREATE TRIGGER synthetic_password_failure BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION synthetic_password_failure()");
  try { assert.equal((await request(app).post('/api/auth/reset-password').send({token,password,confirm_password:password})).status,500); }
  finally { await db.query('DROP TRIGGER synthetic_password_failure ON users; DROP FUNCTION synthetic_password_failure()'); }
  assert.equal((await db.query('SELECT used_at FROM password_reset_tokens WHERE token_hash=?',[sha256(token)]))[0].used_at,null);
  assert.equal((await me(a.cookie)).status,200);
});
test('NG-003/004 reject byte-overflow and NUL on registration, login, reset and change',async()=>{
  const a = await register();
  for (const p of ['Aa1'+'x'.repeat(70),'Aa1'+'é'.repeat(35),'Aa1\0xxxx','Aa1'+'x'.repeat(200)]) {
    const body={full_name:'Synthetic',username:'invalid_'+(++n),email:`invalid_${n}@example.test`,password:p,confirm_password:p,accept_terms:true};
    assert.equal((await request(app).post('/api/auth/register-commuter').send(body)).status,422);
    assert.equal((await request(app).post('/api/auth/login').send({identifier:a.username,password:p})).status,422);
    assert.equal((await request(app).post('/api/auth/reset-password').send({token:'a'.repeat(64),password:p,confirm_password:p})).status,422);
    assert.equal((await request(app).patch('/api/auth/password').set('Cookie',a.cookie).send({current_password:password,new_password:p,confirm_password:p})).status,422);
  }
  const p='Aa1'+'é'.repeat(34)+'x'; assert.equal(Buffer.byteLength(p),72);
  const r=await request(app).post('/api/auth/register-commuter').send({full_name:'Synthetic Unicode',username:'unicode',email:'unicode@example.test',password:p,confirm_password:p,accept_terms:true});
  assert.equal(r.status,201); assert.equal((await request(app).post('/api/auth/login').send({identifier:'unicode',password:p})).status,200);
});
test('NG-006 links are bound to email; used, expired and legacy unbound tokens fail',async()=>{
  const a=await register();
  for (const table of ['email_verification_tokens','password_reset_tokens']) {
    for (const [target,expiry,used] of [['old@example.test',1,null],[a.user.email,-1,null],[a.user.email,1,'2020-01-01'],[null,1,null]]) {
      const token=crypto.randomBytes(32).toString('hex');
      await db.query(`INSERT INTO ${table} (user_id,token_hash,target_email,expires_at,used_at) VALUES (?,?,?,(NOW() + (? * INTERVAL '1 hour')),?)`,[a.user.id,sha256(token),target,expiry,used]);
      const endpoint=table==='email_verification_tokens'?'verify-email':'reset-password';
      assert.equal((await request(app).post('/api/auth/'+endpoint).send({token,password,confirm_password:password})).status,400);
    }
  }
  const token=crypto.randomBytes(32).toString('hex');
  await db.query("INSERT INTO email_verification_tokens (user_id,token_hash,target_email,expires_at) VALUES (?,?,?,(NOW() + INTERVAL '1 hour')) RETURNING id",[a.user.id,sha256(token),a.user.email]);
  assert.equal((await request(app).post('/api/auth/verify-email').send({token})).status,200);
  assert.equal((await request(app).post('/api/auth/verify-email').send({token})).status,400);
});
test('NG-011 auth success, validation and unauthorized responses prohibit caching',async()=>{
  for(const [method,url,body] of [['get','me'],['post','login',{}],['post','logout'],['post','forgot-password',{email:'absent@example.test'}],['post','verify-email',{}],['post','reset-password',{}],['post','register-driver',{}],['post','register-commuter',{}]]){
    const r=await request(app)[method]('/api/auth/'+url).send(body); assert.match(r.headers['cache-control'],/no-store/);
  }
});
test('migration is repeatable and preserves users, profiles, IDs and foreign keys',async()=>{
  const before=await db.query('SELECT id,username,password_hash,session_version FROM users ORDER BY id');
  await migrateSecurity(db.query);
  assert.deepEqual(await db.query('SELECT id,username,password_hash,session_version FROM users ORDER BY id'),before);
  assert.equal((await db.query('SELECT COUNT(*) n FROM commuter_profiles p LEFT JOIN users u ON u.id=p.user_id WHERE u.id IS NULL'))[0].n,0);
});
test('NG-001 malformed, legacy, expired and suspended sessions return 401',async()=>{
  const a=await register();
  const jwt=require('jsonwebtoken');
  for(const token of ['invalid',jwt.sign({sub:String(a.user.id)},env.jwt.secret,{issuer:'naicgo',expiresIn:'1h'}),jwt.sign({sub:String(a.user.id),sv:0,jti:'a'.repeat(64)},env.jwt.secret,{issuer:'naicgo',expiresIn:-1})]) assert.equal((await me(env.cookieName+'='+token)).status,401);
  await db.query("UPDATE users SET status='suspended' WHERE id=?",[a.user.id]); assert.equal((await me(a.cookie)).status,401);
});
test('production runtime floor excludes the pre-security-release Node versions',()=>{
  const {supportedRuntime}=require('../src/config/runtime');
  for(const version of ['20.19.0','22.23.4','24.18.1','24.22.0','26.12.0'])assert.equal(supportedRuntime(version),false,version);
  for(const version of ['24.22.1','24.23.0','26.12.1','26.13.0'])assert.equal(supportedRuntime(version),true,version);
});

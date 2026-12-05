/** Read-only verification of the configured database and two independent API starts. */
process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { query, pool } = require('../config/db');
const { inventory, checkRelationships } = require('../modules/transport/cleanup.service');
const { signSession } = require('../shared/utils/tokens');
const env = require('../config/env');
const root = path.resolve(__dirname, '../../..');
const hashDatabase = async () => {
  const data = {};
  for (const { TABLE_NAME: table } of await query(require('../shared/utils/postgres-metadata').tableSql)) {
    assert.match(table,/^[a-z_]+$/);
    data[table] = await query('SELECT * FROM '+require('../shared/utils/postgres-metadata').quoteIdentifier(table)+' ORDER BY 1');
  }
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
};
async function runServerCheck(port) {
  const child = spawn(process.execPath,[path.join(__dirname,'../server.js')], { env:{ ...process.env,PORT:String(port),NODE_ENV:'test' },windowsHide:true,stdio:['ignore','pipe','pipe'] });
  let output = '';
  child.stdout.on('data', data => { output += data; }); child.stderr.on('data', data => { output += data; });
  try {
    await new Promise((resolve,reject) => {
      const deadline = setTimeout(() => { clearInterval(poll); reject(Error('API start timeout: ' + output)); },15000);
      const poll = setInterval(() => { if (output.includes('Connected to PostgreSQL')) { clearInterval(poll);clearTimeout(deadline);resolve(); } },50);
      child.once('exit',code => { clearInterval(poll);clearTimeout(deadline);reject(Error('API exited: ' + code + ' ' + output)); });
    });
    const get = async (url, cookie) => {
      const res = await fetch('http://127.0.0.1:' + port + '/api' + url, { headers:cookie ? { Cookie:cookie } : {},signal:AbortSignal.timeout(15000) });
      const body = await res.json(); assert.equal(res.status,200,url + ': ' + JSON.stringify(body)); return body;
    };
    const [overview,terminals,routes,fares,availability,advisories] = await Promise.all([
      get('/overview'),get('/terminals?map=1'),get('/routes'),get('/fares'),get('/availability'),get('/road-obstructions'),
    ]);
    const expected = await inventory(query);
    assert.equal(overview.data.counts.terminals,expected.verified_public_terminals.length);
    assert.equal(overview.data.counts.routes,expected.verified_public_routes.length);
    assert.equal(terminals.data.length,expected.verified_public_terminals.length);
    assert.equal(routes.data.results.length,expected.verified_public_routes.length);
    assert.equal(fares.data.length,expected.verified_public_fares.length);
    for (const terminal of terminals.data) {
      assert.equal(terminal.verification_status,'verified'); assert.equal(terminal.is_demo,false);
      assert.equal((await get('/terminals/' + terminal.id)).data.id,terminal.id);
    }
    for (const type of ['bus','jeepney','tricycle']) assert.ok((await get('/terminals?type=' + type)).data.every(t => t.vehicle_types.includes(type)));
    assert.equal((await get('/terminals?q=ImpossiblePlaceCleanupCheck')).data.length,0);
    assert.equal((await get('/routes?from=ImpossiblePlaceCleanupCheck')).data.results.length,0);
    for (const route of expected.pending_routes) {
      const res = await fetch('http://127.0.0.1:' + port + '/api/routes/' + route.id);
      assert.equal(res.status,404);
    }
    const [admin] = await query("SELECT id,role FROM users WHERE role='admin' AND status='active' ORDER BY id LIMIT 1");
    if (admin) {
      const cookie = env.cookieName + '=' + signSession(admin);
      for (const url of ['/admin/dashboard','/admin/terminals','/admin/routes','/admin/fares','/admin/vehicles','/admin/assignments','/admin/options','/admin/research/completion']) await get(url,cookie);
    }
    return { port,public_terminals:terminals.data.length,public_routes:routes.data.results.length,public_fares:fares.data.length,availability_reports:availability.data.vehicles.length,advisories:advisories.data.length,admin_reads_passed:Boolean(admin) };
  } finally {
    if (child.exitCode === null) {
      await new Promise(resolve => { child.once('exit',resolve);child.kill(); });
    }
  }
}
async function verify() {
  const before = await hashDatabase();
  for (const table of ['terminals','routes','vehicles','road_obstruction_reports']) {
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM `' + table + '` WHERE is_demo=1'); assert.equal(n,0,table);
  }
  assert.equal((await query("SELECT COUNT(*) AS n FROM fares WHERE verification_status='demo'"))[0].n,0);
  const starts = [await runServerCheck(5068),await runServerCheck(5068)];
  const relationships = await checkRelationships(query);
  assert.equal(await hashDatabase(),before,'API starts and read requests must never create records');
  const result = { status:'PASS',checked_at:new Date().toISOString(),restarts:starts,database_hash_unchanged:true,relationships,inventory:await inventory(query) };
  fs.writeFileSync(path.join(root,'docs/transportation-data-cleanup-verification.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({ status:result.status,restarts:starts,relationships,database_hash_unchanged:true },null,2));
}
if (require.main === module) verify().catch(error => { console.error(error); process.exitCode=1; }).finally(() => pool.end());
module.exports = { verify };

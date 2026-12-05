const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pool,query } = require('../config/db');
const env = require('../config/env');
const root = path.resolve(__dirname,'../../..');
async function backup() {
  const directory = path.join(root,'database/backups'); fs.mkdirSync(directory,{ recursive:true });
  const target = path.join(directory,`before_terminal_publication_${new Date().toISOString().replace(/[:.]/g,'-')}.sql`);
  const dump = process.env.MYSQLDUMP_PATH || 'C:\\xampp\\mysql\\bin\\mysqldump.exe';
  const result = spawnSync('rtk',['proxy',dump,'--host',env.db.host,'--port',String(env.db.port),'--user',env.db.user,'--single-transaction','--quick','--hex-blob',`--result-file=${target}`,env.db.name],
    { env:{ ...process.env,MYSQL_PWD:env.db.password },encoding:'utf8',windowsHide:true,timeout:60000 });
  if (result.error || result.status !== 0 || !fs.readFileSync(target,'utf8').includes('Dump completed on')) throw Error('Backup failed; no changes applied.');
  return target;
}
async function main() {
  if (env.isProd || env.db.name !== 'naicgo_db' || !['localhost','127.0.0.1','::1'].includes(env.db.host)) throw Error('This runner is restricted to local development naicgo_db. Production requires separate authorization.');
  const profiles = await query('SHOW COLUMNS FROM terminal_research_profiles');
  const columns = await query('SHOW COLUMNS FROM terminals');
  console.log(JSON.stringify({ environment:env.nodeEnv,database:env.db.name,host:env.db.host,existing_terminals:(await query('SELECT COUNT(*) AS n FROM terminals'))[0].n,needsMigration:!profiles.some((field) => field.Field === 'identity_status') || !columns.find((field) => field.Field === 'status').Type.includes('unknown') }));
  if (!process.argv.includes('--apply')) return;
  console.log(JSON.stringify({ backup:await backup() }));
  let sql = fs.readFileSync(path.join(root,'database/migrations/005_terminal_publication.sql'),'utf8');
  // MySQL also supports the migration through this runner (MariaDB supports IF NOT EXISTS directly).
  if (profiles.some((field) => field.Field === 'identity_status')) sql = sql.replace(/,\s*ADD COLUMN IF NOT EXISTS identity_status[^;]+/,'');
  else sql = sql.replace('ADD COLUMN IF NOT EXISTS','ADD COLUMN');
  for (const statement of sql.split(';').map((value) => value.trim()).filter(Boolean)) await query(statement);
  console.log('Publication migration applied. Existing terminal values and route IDs preserved.');
}
if (require.main === module) main().catch((error) => { console.error(error.message);process.exitCode=1; }).finally(() => pool.end());
module.exports = { backup };

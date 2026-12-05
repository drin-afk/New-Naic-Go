/* Recover the first import's immutable before-state from its actual backup.
 * Restores ONLY into a random disposable schema; changes only the audit log. */
const fs=require('node:fs');
const crypto=require('node:crypto');
const mysql=require('mysql2/promise');
const env=require('../config/env');
const {query,pool,transaction}=require('../config/db');
const {snapshot,dataset}=require('../modules/terminals/coordinate-import.service');
const execution=require('../../../docs/terminal-coordinate-execution.json');
const name='naicgo_import_audit_'+crypto.randomBytes(8).toString('hex');
let conn,created=false;
(async()=>{
  if(env.isProd||env.db.name!=='naicgo_db'||!['localhost','127.0.0.1','::1'].includes(env.db.host))throw Error('Local development database only.');
  const existing=await query("SELECT id FROM terminal_import_runs WHERE action='audit_correction'");
  if(existing.length){console.log('Correction already recorded; no changes.');return;}
  const dump=fs.readFileSync(execution.backup,'utf8');
  if(/\b(?:USE\s+|CREATE\s+DATABASE|DROP\s+DATABASE|SET\s+GLOBAL)/i.test(dump)||dump.includes('`naicgo_db`.'))throw Error('Backup contains external database operations; restoration refused.');
  conn=await mysql.createConnection({host:env.db.host,port:env.db.port,user:env.db.user,password:env.db.password,dateStrings:true,decimalNumbers:true,multipleStatements:true});
  if(!/^naicgo_import_audit_[a-f0-9]{16}$/.test(name))throw Error('Invalid disposable database name.');
  await conn.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);created=true;
  await conn.changeUser({database:name});await conn.query(dump);
  const before=await snapshot(async(sql,params=[]) => (await conn.query(sql,params))[0]);
  if(before.terminals.length!==execution.imported.existing_records)throw Error('Backup terminal count differs from initial execution report.');
  const report={corrects_run:execution.imported.run_id,reason:'Original importer shared mutable working rows with its before snapshot; corrected importer now clones rows. Original audit entry retained.',
    backup:execution.backup,backup_sha256:crypto.createHash('sha256').update(dump).digest('hex'),recovered_before_count:before.terminals.length};
  if(process.argv.includes('--apply'))await transaction(async connection=>{
    const run=(sql,params)=>query(sql,params,connection);
    await run('INSERT INTO terminal_import_mutex (id) VALUES (1) ON DUPLICATE KEY UPDATE id=id');
    const after=await snapshot(run);
    const result=await run("INSERT INTO terminal_import_runs (dataset_version,action,administrator_id,report_json,before_json) VALUES (?,'audit_correction',NULL,?,?)",[dataset.version,JSON.stringify(report),JSON.stringify({before,after})]);
    report.correction_run_id=result.insertId;
  });
  console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(async()=>{
  if(conn&&created&&/^naicgo_import_audit_[a-f0-9]{16}$/.test(name))await conn.query(`DROP DATABASE \`${name}\``);
  await conn?.end();await pool.end();
});

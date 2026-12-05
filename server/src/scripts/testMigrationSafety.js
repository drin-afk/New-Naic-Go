/** Resume/conflict tests modify only a randomly named clone of the migrated database. */
const fs=require('node:fs'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {createConnection}=require('../config/postgres');
const {quoteIdentifier,tableSql}=require('../shared/utils/postgres-metadata');
const {backupDatabase}=require('../shared/utils/backup');
const {binary,processEnv}=require('../shared/utils/pg-tools');
const env=require('../config/env');
const rowHash=rows=>crypto.createHash('sha256').update(JSON.stringify(rows.map(row=>JSON.stringify(Object.fromEntries(Object.keys(row).sort().map(key=>[key,row[key]])))).sort())).digest('hex');
async function hashes(connection){
 const values={};for(const {TABLE_NAME:table}of (await connection.query(tableSql))[0])values[table]=rowHash((await connection.query('SELECT * FROM '+quoteIdentifier(table)))[0]);return values;
}
async function main(){
 const name='naicgo_migration_test_'+crypto.randomBytes(8).toString('hex');
 if(!/^naicgo_migration_test_[a-f0-9]{16}$/.test(name)||name===env.db.name)throw new Error('Unsafe migration test target.');
 const admin=await createConnection({database:'postgres'}),source=await createConnection();let clone,created=false;
 const cases=[];
 try{
  const beforeMain=await hashes(source),backup=backupDatabase('migration-safety-fixture');
  await admin.query('CREATE DATABASE '+quoteIdentifier(name));created=true;
  const restored=spawnSync(binary('psql'),['-X','--no-password','--set=ON_ERROR_STOP=1','--single-transaction','--file='+backup.file],{env:processEnv(name),encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:1024*1024});
  if(restored.error||restored.status!==0)throw new Error('Migration test clone restore failed.');
  clone=await createConnection({database:name});
  const run=()=>spawnSync(process.execPath,[path.join(__dirname,'migrateMySqlToPostgres.js'),'--apply'],{env:{...process.env,PGDATABASE:name,NODE_ENV:'test'},encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:4*1024*1024});
  const [[log]]=await clone.query('SELECT id FROM audit_logs ORDER BY id LIMIT 1');
  if(!log)throw new Error('A source audit record is required for this clone regression.');
  await clone.query('DELETE FROM audit_logs WHERE id=?',[log.id]);
  const resumed=run();if(resumed.status!==0)throw new Error('Partial-copy resume failed.');
  const resumedReport=JSON.parse(resumed.stdout);
  if(resumedReport.mode!=='resumed'||resumedReport.inserted!==1||JSON.stringify(await hashes(clone))!==JSON.stringify(beforeMain))throw new Error('Partial-copy resume did not restore exactly the missing row.');
  cases.push('partial copy resumes with exactly one missing record restored');
  await clone.query("INSERT INTO users (id,username,password_hash,full_name,role,status) SELECT MAX(id)+1000,'migration_target_only','synthetic-unusable-hash','Synthetic target-only record','commuter','active' FROM users");
  const extra=run();if(extra.status!==0)throw new Error('Target-only preservation failed.');
  const extraReport=JSON.parse(extra.stdout);
  if(extraReport.inserted!==0||extraReport.comparison.users.preservedTargetOnly!==1)throw new Error('Existing target-only record was not preserved.');
  cases.push('target-only records are preserved on rerun without duplicate inserts');
  await clone.query("UPDATE users SET full_name='Synthetic migration conflict' WHERE id=(SELECT MIN(id) FROM users)");
  const conflictBefore=await hashes(clone),conflict=run();
  if(conflict.status===0||!conflict.stderr.includes('Conflicting existing PostgreSQL record')||JSON.stringify(await hashes(clone))!==JSON.stringify(conflictBefore))throw new Error('Conflict did not abort without changing target records.');
  cases.push('conflicting primary keys abort with all target records unchanged');
  if(JSON.stringify(await hashes(source))!==JSON.stringify(beforeMain))throw new Error('Installed application records changed during the migration regression.');
  return {passed:true,cases,mainDatabaseUnchanged:true,fixtureBackup:backup.file};
 }finally{
  await source.end();await clone?.end();
  if(created)await admin.query('DROP DATABASE '+quoteIdentifier(name)+' WITH (FORCE)');await admin.end();
 }
}
module.exports={main};
if(require.main===module)main().then(report=>console.log(JSON.stringify(report,null,2))).catch(error=>{console.error(error.code||error.message);process.exitCode=1;});

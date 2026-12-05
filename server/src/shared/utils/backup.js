const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const { spawnSync }=require('node:child_process');
const env=require('../../config/env');

function backupDatabase(label='transport-completion', { snapshot, requiredTables=['terminals','routes'] }={}) {
  if(!/^[a-z0-9-]+$/.test(label))throw Error('Invalid backup label.');
  const dir=path.resolve(__dirname,'../../../../database/backups');fs.mkdirSync(dir,{ recursive:true });
  const file=path.join(dir,`${label}-${new Date().toISOString().replace(/[:.]/g,'-')}.sql`);
  const {binary,processEnv}=require('./pg-tools');
  const result=spawnSync(binary('pg_dump'),['--no-owner','--no-privileges','--format=plain','--file='+file,...(snapshot?['--snapshot='+snapshot]:[])],
    {env:processEnv(),encoding:'utf8',windowsHide:true,timeout:60000});
  if(result.error || result.status!==0)throw Error('PostgreSQL backup failed. No records were changed.');
  const bytes=fs.readFileSync(file),sql=bytes.toString();
  if(!sql.includes('PostgreSQL database dump complete') || requiredTables.some(table=>!sql.includes('CREATE TABLE public.'+table)))throw Error('Backup validation failed. No records were changed.');
  return { file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex') };
}
module.exports={ backupDatabase };

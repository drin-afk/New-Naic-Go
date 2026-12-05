const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
require('../../config/env');

function sourceOptions(database = process.env.DB_NAME || 'naicgo_db') {
  return { host:process.env.DB_HOST || '127.0.0.1',port:Number(process.env.DB_PORT || 3306),
    user:process.env.DB_USER || 'root',password:process.env.DB_PASSWORD || '',database,
    dateStrings:true,supportBigNumbers:true,bigNumberStrings:true };
}
function identifier(value) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error('Unsafe source database identifier.');
  return '`'+value+'`';
}
function mysqlBinary(name) {
  return process.env[name === 'mysqldump' ? 'MYSQLDUMP_PATH' : 'MYSQL_PATH']
    || (process.platform === 'win32' ? 'C:/xampp/mysql/bin/'+name+'.exe' : name);
}
const rowDigest = rows => crypto.createHash('sha256').update(JSON.stringify(rows.map(row=>
  JSON.stringify(Object.fromEntries(Object.keys(row).sort().map(key=>[key,row[key]])))).sort())).digest('hex');

async function backupMySql({ verifyRestore = false } = {}) {
  const mysql = require('mysql2/promise'); // Only the one-time migration/backup uses MySQL.
  const options = sourceOptions(), database = options.database;
  identifier(database);
  const connection = await mysql.createConnection(options);
  const stamp = new Date().toISOString().replace(/[:.]/g,'-');
  const directory = path.resolve(__dirname,'../../../../database/backups');fs.mkdirSync(directory,{recursive:true});
  const file = path.join(directory,'mysql-before-postgres-'+stamp+'.sql');
  let temporary;
  try {
    const [tables] = await connection.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
    if (tables.some(table=>table.engine!=='InnoDB')) throw new Error('Consistent migration backup requires transactional source tables.');
    const rows = {};
    for (const {name} of tables) rows[name] = (await connection.query('SELECT COUNT(*) n FROM '+identifier(name)))[0][0].n;
    const result = spawnSync(mysqlBinary('mysqldump'),['--host',options.host,'--port',String(options.port),'--user',options.user,
      '--single-transaction','--quick','--routines','--events','--triggers','--hex-blob','--databases',database,'--result-file='+file],
    {env:{...process.env,MYSQL_PWD:options.password},encoding:'utf8',windowsHide:true,timeout:60000});
    if (result.error || result.status!==0) throw new Error('MySQL SQL backup failed; source data was not changed.');
    const bytes = fs.readFileSync(file), sql = bytes.toString('utf8');
    if (!sql.includes('Dump completed on') || tables.some(table=>!sql.includes('CREATE TABLE '+identifier(table.name)))) throw new Error('MySQL SQL backup is incomplete.');
    const report = { file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),tables:tables.length,rowCounts:rows,
      includes:['schema','records','indexes','constraints','routines','events','triggers'],restoreVerified:false };
    if (verifyRestore) {
      temporary='naicgo_mysql_restore_test_'+crypto.randomBytes(8).toString('hex');
      if (!/^naicgo_mysql_restore_test_[a-f0-9]{16}$/.test(temporary) || temporary===database) throw new Error('Unsafe MySQL restore target.');
      await connection.query('CREATE DATABASE '+identifier(temporary));
      const restoredSql = sql.replace(/^CREATE DATABASE[^\r\n]*;\r?$/gm,line=>{
        if (!line.includes(identifier(database))) throw new Error('Unexpected database directive in source backup.');
        return 'CREATE DATABASE IF NOT EXISTS '+identifier(temporary)+';';
      }).replace(/^USE `([^`]+)`;\r?$/gm,(_line,name)=>{
        if (name!==database) throw new Error('Unexpected USE directive in source backup.');
        return 'USE '+identifier(temporary)+';';
      }).replace(new RegExp(identifier(database).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\.','g'),identifier(temporary)+'.');
      if (/^DROP DATABASE/m.test(restoredSql)) throw new Error('Unexpected destructive database directive.');
      const restore = spawnSync(mysqlBinary('mysql'),['--host',options.host,'--port',String(options.port),'--user',options.user,'--binary-mode',temporary],
        {input:restoredSql,env:{...process.env,MYSQL_PWD:options.password},encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:4*1024*1024});
      if (restore.error || restore.status!==0) throw new Error('Isolated MySQL backup restore failed.');
      const verified = {};
      for (const {name} of tables) {
        const sourceRows = (await connection.query('SELECT * FROM '+identifier(database)+'.'+identifier(name)))[0];
        const restoredRows = (await connection.query('SELECT * FROM '+identifier(temporary)+'.'+identifier(name)))[0];
        if (sourceRows.length!==restoredRows.length || rowDigest(sourceRows)!==rowDigest(restoredRows)) throw new Error('MySQL restore record comparison failed: '+name);
        verified[name]={rows:sourceRows.length,sha256:rowDigest(sourceRows)};
      }
      report.restoreVerified=true;report.verifiedTables=verified;
    }
    fs.writeFileSync(file.replace(/\.sql$/,'.json'),JSON.stringify(report,null,2));
    return report;
  } finally {
    if (temporary && /^naicgo_mysql_restore_test_[a-f0-9]{16}$/.test(temporary) && temporary!==database) await connection.query('DROP DATABASE IF EXISTS '+identifier(temporary));
    await connection.end();
  }
}
module.exports = { backupMySql, sourceOptions };

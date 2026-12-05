/** Copy MySQL without source writes. Resume only matching records; never overwrite conflicts. */
const fs = require('node:fs');
const path = require('node:path');
const { types } = require('pg');
require('../config/env');
const { createConnection } = require('../config/postgres');
const { schemaFile } = require('./initPostgres');
const { quoteIdentifier,tableSql,syncSequences } = require('../shared/utils/postgres-metadata');
const { backupMySql,sourceOptions } = require('../shared/utils/mysql-source-backup');
const { backupDatabase } = require('../shared/utils/backup');
const { digest,rowText,keyOf } = require('../shared/utils/migration-verification');

// Migration comparisons use exact decimal/int8 strings independently of API JSON parsers.
async function readTarget(connection,table) {
  const result = await connection.native.query({text:'SELECT * FROM '+quoteIdentifier(table),
    types:{ getTypeParser:(oid,format)=>[20,1700].includes(oid) ? value=>value : types.getTypeParser(oid,format) }});
  return result.rows;
}

async function readSource(source) {
  await source.query("SET time_zone='+08:00'");
  await source.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await source.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  const [tables] = await source.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
  if (!tables.length || tables.some(table=>table.engine!=='InnoDB')) throw new Error('Expected a nonempty transactional MySQL source database.');
  const snapshots=[];
  for (const {name} of tables) {
    quoteIdentifier(name);
    const [columns] = await source.query('SELECT COLUMN_NAME AS name,DATA_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',[name]);
    const [keys] = await source.query("SELECT COLUMN_NAME AS name FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME='PRIMARY' ORDER BY ORDINAL_POSITION",[name]);
    if (!keys.length) throw new Error('A primary key is required for verification: '+name);
    const [rows] = await source.query('SELECT * FROM `'+name+'`');
    snapshots.push({name,primaryKeys:keys.map(key=>key.name),columns:columns.map(column=>({name:column.name,
      json:column.type==='json' || /_json$/.test(column.name) || ['segments','operating_schedule'].includes(column.name),
      numeric:['tinyint','smallint','mediumint','int','bigint','decimal','float','double'].includes(column.type),
      temporal:['date','time','datetime','timestamp'].includes(column.type)})),rows});
  }
  return snapshots;
}

async function migrate({ apply = false } = {}) {
  const source = await require('mysql2/promise').createConnection(sourceOptions());
  let target;
  try {
    const snapshots=await readSource(source), counts=Object.fromEntries(snapshots.map(table=>[table.name,table.rows.length]));
    if (!apply) return {mode:'preview',tables:snapshots.length,rows:counts,source:'MySQL (read-only)',target:'PostgreSQL'};
    const sourceBackup=await backupMySql();
    target=await createConnection();
    await target.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try {
      await target.query("SELECT pg_advisory_xact_lock(hashtext('naicgo_mysql_migration'))");
      const [[{snapshot}]]=await target.query('SELECT pg_export_snapshot() AS snapshot');
      const targetBackup=backupDatabase('postgres-before-mysql-copy',{snapshot,requiredTables:[]});
      const existing=(await target.query(tableSql))[0];
      const isNew=!existing.length;
      if (isNew) {
        await target.query(fs.readFileSync(schemaFile,'utf8'));
        await target.query('DELETE FROM vehicle_types');
      }
      const tables=(await target.query(tableSql))[0].map(table=>table.TABLE_NAME).sort();
      if (JSON.stringify(tables)!==JSON.stringify(snapshots.map(table=>table.name).sort())) throw new Error('Source and target table inventories differ. Existing target data was preserved.');
      await target.query('LOCK TABLE '+tables.map(quoteIdentifier).join(',')+' IN SHARE ROW EXCLUSIVE MODE');
      await target.query('SET CONSTRAINTS ALL DEFERRED');
      const plans=[];
      for (const table of snapshots) {
        const [columns]=await target.query('SELECT column_name AS name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=?',[table.name]);
        if (JSON.stringify(columns.map(c=>c.name).sort())!==JSON.stringify(table.columns.map(c=>c.name).sort())) throw new Error('Source columns do not match PostgreSQL: '+table.name);
        const before=await readTarget(target,table.name);
        const byKey=new Map(before.map(row=>[keyOf(row,table),row]));
        const missing=[];
        for (const row of table.rows) {
          const found=byKey.get(keyOf(row,table));
          if (!found) missing.push(row);
          else if (rowText(found,table.columns)!==rowText(row,table.columns)) throw new Error('Conflicting existing PostgreSQL record in '+table.name+'. No records were overwritten.');
        }
        plans.push({table,before,missing});
      }
      const directory=path.resolve(__dirname,'../../../database/exports');fs.mkdirSync(directory,{recursive:true});
      const stamp=new Date().toISOString().replace(/[:.]/g,'-');
      const privateExport=path.join(directory,'mysql-before-postgres-'+stamp+'.json');
      fs.writeFileSync(privateExport,JSON.stringify(snapshots),{flag:'wx',mode:0o600});
      const comparison={},verifiedRows={};let inserted=0;
      for (const {table,before,missing} of plans) {
        const columnNames=table.columns.map(column=>quoteIdentifier(column.name));
        for (const row of missing) {
          const values=table.columns.map(column=>column.json && row[column.name]!==null && typeof row[column.name]!=='string' ? JSON.stringify(row[column.name]) : row[column.name]);
          await target.query('INSERT INTO '+quoteIdentifier(table.name)+' ('+columnNames.join(',')+') VALUES ('+columnNames.map(()=>'?').join(',')+')',values);
        }
        const after=await readTarget(target,table.name), byKey=new Map(after.map(row=>[keyOf(row,table),row]));
        const copied=table.rows.map(row=>byKey.get(keyOf(row,table)));
        if (copied.some(row=>!row) || digest(copied,table.columns)!==digest(table.rows,table.columns)) throw new Error('Record verification failed: '+table.name);
        for (const row of before) if (rowText(byKey.get(keyOf(row,table)),table.columns)!==rowText(row,table.columns)) throw new Error('An existing target record changed: '+table.name);
        comparison[table.name]={source:table.rows.length,targetBefore:before.length,targetAfter:after.length,matched:table.rows.length-missing.length,
          inserted:missing.length,preservedTargetOnly:after.length-table.rows.length,sha256:digest(copied,table.columns),verified:true};
        verifiedRows[table.name]=table.rows.length;inserted+=missing.length;
      }
      if (inserted || isNew) await syncSequences(async(sql,values)=>(await target.query(sql,values))[0]);
      await target.query('SET CONSTRAINTS ALL IMMEDIATE');
      const relationships=await require('../modules/transport/cleanup.service').checkRelationships(async(sql,values)=>(await target.query(sql,values))[0]);
      await target.commit();
      const report={mode:isNew?'copied':inserted?'resumed':'already_verified',tables:tables.length,inserted,verifiedRows,comparison,relationships,
        sourcePreserved:true,existingTargetPreserved:true,sourceBackup,targetBackup,privateExport};
      const reportFile=path.join(directory,'postgres-migration-'+stamp+'.json');
      fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
      return {...report,reportFile};
    } catch (error) { await target.rollback();throw error; }
  } finally { await source.rollback();await source.end();await target?.end(); }
}
module.exports={migrate,digest,readSource};
if(require.main===module)migrate({apply:process.argv.includes('--apply')}).then(report=>console.log(JSON.stringify(report,null,2)))
  .catch(error=>{console.error(error.code||error.message);process.exitCode=1;});

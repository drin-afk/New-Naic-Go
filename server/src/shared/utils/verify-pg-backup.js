const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createConnection } = require('../../config/postgres');
const { quoteIdentifier, tableSql } = require('./postgres-metadata');
const { backupDatabase } = require('./backup');
const { binary, processEnv } = require('./pg-tools');
const { checkRelationships } = require('../../modules/transport/cleanup.service');

async function verifyBackupRestore() {
  const name = 'naicgo_restore_test_' + crypto.randomBytes(8).toString('hex');
  if (!/^naicgo_restore_test_[a-f0-9]{16}$/.test(name)) throw new Error('Unsafe restore target.');
  const source = await createConnection(), admin = await createConnection({ database:'postgres' });
  let created = false, target;
  try {
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const [[{ snapshot }]] = await source.query('SELECT pg_export_snapshot() AS snapshot');
    const backup = backupDatabase('postgres-restore-verified',{snapshot});
    await admin.query('CREATE DATABASE '+quoteIdentifier(name)); created = true;
    const restore = spawnSync(binary('psql'),['-X','--no-password','--set=ON_ERROR_STOP=1','--single-transaction','--file='+backup.file],
      {env:processEnv(name),encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:4*1024*1024});
    if (restore.error || restore.status!==0) throw new Error('PostgreSQL isolated restore failed.');
    target = await createConnection({ database:name });
    const tables = (await source.query(tableSql))[0], restored = (await target.query(tableSql))[0];
    if (JSON.stringify(tables)!==JSON.stringify(restored)) throw new Error('Restored table inventory differs.');
    const hash = rows => crypto.createHash('sha256').update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest('hex');
    const checks = [];
    for (const { TABLE_NAME:table } of tables) {
      const sql = 'SELECT * FROM '+quoteIdentifier(table);
      const originalRows = (await source.query(sql))[0], restoredRows = (await target.query(sql))[0];
      if (originalRows.length!==restoredRows.length || hash(originalRows)!==hash(restoredRows)) throw new Error('Restored data differs: '+table);
      checks.push({table,rows:originalRows.length,sha256:hash(originalRows)});
    }
    const relationships = await checkRelationships(async(sql,values)=>(await target.query(sql,values))[0]);
    const report = { backup,tables:checks,relationships,passed:true };
    const reportFile = backup.file.replace(/\.sql$/,'.json');fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
    return {passed:true,restoredTables:checks.length,foreignKeyChecks:relationships.foreign_keys_checked,reportFile};
  } finally {
    await source.rollback(); await source.end(); await target?.end();
    if (created) {
      await admin.query('DROP DATABASE '+quoteIdentifier(name)+' WITH (FORCE)');
    }
    await admin.end();
  }
}
module.exports = { verifyBackupRestore };

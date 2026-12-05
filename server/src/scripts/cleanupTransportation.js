const fs = require('node:fs');
const path = require('node:path');
const { pool, query, transaction } = require('../config/db');
const { backupDatabase } = require('../shared/utils/backup');
const { cleanTransportation, inventory } = require('../modules/transport/cleanup.service');

async function runCleanup() {
  if (!process.argv.includes('--apply')) return { mode: 'preview', records: await inventory(query), instruction: 'Use --apply for a complete backup followed by transactional cleanup.' };
  const lock = await pool.getConnection();
  try {
    const [[{ acquired }]] = await lock.query("SELECT pg_try_advisory_lock(hashtext('naicgo-transport-cleanup')) AS acquired");
    if (!acquired) throw Error('Another transportation cleanup is running.');
    const backup = backupDatabase('before-transport-cleanup');
    const result = await transaction(async conn => {
      const execute = (sql, params = []) => query(sql, params, conn);
      await execute('SELECT id FROM terminal_import_mutex WHERE id=1 FOR UPDATE');
      return cleanTransportation(execute);
    });
    const report = { applied_at: new Date().toISOString(), backup, ...result };
    fs.writeFileSync(path.resolve(__dirname, '../../..', 'docs/transportation-data-cleanup-execution.json'), JSON.stringify(report, null, 2) + '\n');
    return report;
  } finally {
    await lock.query("SELECT pg_advisory_unlock(hashtext('naicgo-transport-cleanup'))");
    lock.release();
  }
}
if (require.main === module) runCleanup().then(r => console.log(JSON.stringify(r, null, 2))).catch(error => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
module.exports = { runCleanup };

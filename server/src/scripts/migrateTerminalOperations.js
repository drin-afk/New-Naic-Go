const fs = require('node:fs');
const path = require('node:path');
const migrationFile = path.resolve(__dirname, '../../../database/migrations/012_terminal_operations.sql');
async function migrateTerminalOperations(run) {
  await run(fs.readFileSync(migrationFile, 'utf8'));
  await run(fs.readFileSync(path.resolve(__dirname, '../../../database/migrations/013_automatic_bus_tracking.sql'), 'utf8'));
}
module.exports = { migrateTerminalOperations, migrationFile };
if (require.main === module) {
  const { query, transaction, pool } = require('../config/db');
  (async () => {
    const backup = require('../shared/utils/backup').backupDatabase('terminal-operations');
    const counts = () => query('SELECT (SELECT count(*) FROM users) users,(SELECT count(*) FROM terminals) terminals,(SELECT count(*) FROM routes) routes,(SELECT count(*) FROM fares) fares,(SELECT count(*) FROM vehicles) vehicles,(SELECT count(*) FROM vehicle_availability_reports) reports');
    const before = await counts();
    await transaction(conn => migrateTerminalOperations((sql,params) => query(sql,params,conn)));
    console.log(JSON.stringify({ backup, before, after: await counts(), message: 'Additive terminal operations migration applied.' }, null, 2));
  })().catch(e => { console.error(e.code || e.message); process.exitCode = 1; }).finally(() => pool.end());
}

const { query, pool } = require('../config/db');
const { backupDatabase } = require('../shared/utils/backup');

async function main() {
  const columns = await query('SHOW COLUMNS FROM routes');
  const pending = !columns.some(c => c.Field === 'bidirectional');
  console.log(JSON.stringify({ pending, apply: process.argv.includes('--apply'), default: 'Existing routes remain one-way. No service or fare is inferred.' }));
  if (pending && process.argv.includes('--apply')) {
    console.log('Backup:', backupDatabase('route-finder'));
    await query('ALTER TABLE routes ADD COLUMN bidirectional TINYINT(1) NOT NULL DEFAULT 0');
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());

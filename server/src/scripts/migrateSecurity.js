const fs = require('node:fs');
const path = require('node:path');

async function migrateSecurity(query) {
  const sql = fs.readFileSync(path.resolve(__dirname, '../../../database/migrations/010_security_remediation.sql'), 'utf8').replace(/^--.*$/gm, '');
  for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) {
    const add = statement.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+) /);
    if (add && (await require('../shared/utils/postgres-metadata').columns(query,add[1])).some(c => c.Field === add[2])) continue;
    await query(statement);
  }
}
module.exports = { migrateSecurity };
if (require.main === module) {
  const db = require('../config/db');
  (async () => {
    if (!process.argv.includes('--apply')) { console.log('Add session versions, address-bound tokens and revoked sessions. Run with --apply after testing.'); return; }
    const backup = require('../shared/utils/backup').backupDatabase('security-migration');
    await migrateSecurity(db.query);
    console.log(JSON.stringify({ applied: '010_security_remediation', backup }));
  })().catch(e => { console.error(e.code || e.message); process.exitCode = 1; }).finally(() => db.pool.end());
}

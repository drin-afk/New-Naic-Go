const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const postgres = require('../config/postgres');
const env = require('../config/env');
const { importResearch, validateDataset, matchExisting } = require('../modules/terminals/research-import.service');
const root = path.resolve(__dirname, '../../..');
const dataset = require('../../../database/research/naic-terminals.json');
const fingerprint = (rows) => crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');

async function main() {
  validateDataset(dataset);
  if (env.db.name !== 'naicgo_db' || !['127.0.0.1', 'localhost', '::1'].includes(env.db.host)) throw Error('This importer is restricted to the configured local naicgo_db.');
  const conn = await postgres.createConnection({ host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password,
    database: env.db.name, dateStrings: true, decimalNumbers: true, multipleStatements: false });
  let locked = false;
  try {
    const [lock] = await conn.query("SELECT pg_try_advisory_lock(hashtext('naicgo_terminal_research_import')) AS acquired");
    if (lock[0].acquired !== true) throw Error('Another research import is running.');
    locked = true;
    const [before] = await conn.query('SELECT * FROM terminals ORDER BY id');
    const [beforeTypes] = await conn.query('SELECT * FROM terminal_vehicle_types ORDER BY terminal_id,vehicle_type_id');
    const plan = dataset.terminals.map((item) => ({ key: item.key, name: item.name, action: item.possible_alias_of ? 'hold possible alias; no second physical record' : matchExisting(item, before) ? 'link evidence; preserve existing record' : 'create inactive unverified candidate' }));
    if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ mode: 'dry-run', existing_terminals: before.length, plan, operators: dataset.operators.map((o) => o.name) }, null, 2)); return; }
    const backup = require('../shared/utils/backup').backupDatabase('terminal-research').file;
    await conn.beginTransaction();
    try {
      const report = await importResearch(dataset, async (sql, params = []) => (await conn.query(sql, params))[0]);
      const [after] = await conn.query('SELECT * FROM terminals WHERE id IN (?) ORDER BY id', [before.map((row) => row.id).length ? before.map((row) => row.id) : [0]]);
      const [afterTypes] = await conn.query('SELECT * FROM terminal_vehicle_types WHERE terminal_id IN (?) ORDER BY terminal_id,vehicle_type_id', [before.map((row) => row.id).length ? before.map((row) => row.id) : [0]]);
      if (fingerprint(before) !== fingerprint(after) || fingerprint(beforeTypes) !== fingerprint(afterTypes)) throw Error('Existing terminal values or vehicle-type relationships changed; import rolled back.');
      const [summary] = await conn.query(`SELECT COUNT(*) AS physical_terminals,SUM((t.verification_status <> 'verified')::integer) AS unverified_terminals,
        SUM((t.latitude IS NOT NULL AND t.longitude IS NOT NULL)::integer) AS terminals_with_coordinates,
        SUM((p.publication_status='review')::integer) AS publication_reviews FROM terminals t JOIN terminal_research_profiles p ON p.terminal_id=t.id`);
      report.summary = summary[0]; report.existing_rows_unchanged = before.length; report.backup = backup;
      report.backup_sha256 = crypto.createHash('sha256').update(fs.readFileSync(backup)).digest('hex'); report.applied_at = new Date().toISOString();
      await conn.commit();
      const reportPath = backup.replace(/\.sql$/, '.json'); fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
      console.log(JSON.stringify({ ...report, report: reportPath }, null, 2));
    } catch (error) { await conn.rollback(); throw error; }
  } finally {
    if (locked) await conn.query("SELECT pg_advisory_unlock(hashtext('naicgo_terminal_research_import'))");
    await conn.end();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });

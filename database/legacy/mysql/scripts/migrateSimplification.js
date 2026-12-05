/** Additive, repeatable migration. A complete validated backup precedes any DDL. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { query, pool } = require('../config/db');
const env = require('../config/env');

async function main() {
  const tables = ['terminals', 'routes', 'fares', 'road_obstruction_reports'];
  const [tableRows, counts] = await Promise.all([query('SHOW TABLES'), query(`SELECT ${tables.map(t => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(',')}`)]);
  const plan = [];
  const userCols = await query('SHOW COLUMNS FROM users');
  if (userCols.find(c => c.Field === 'email').Null === 'NO') plan.push('ALTER TABLE users MODIFY email VARCHAR(190) NULL');
  for (const table of tables) {
    const columns = new Set((await query(`SHOW COLUMNS FROM ${table}`)).map(c => c.Field));
    for (const key of ['created_by', 'updated_by', 'published_by']) if (!columns.has(key)) {
      plan.push(`ALTER TABLE ${table} ADD COLUMN ${key} INT UNSIGNED NULL, ADD CONSTRAINT fk_${table}_${key} FOREIGN KEY (${key}) REFERENCES users(id) ON DELETE SET NULL`);
    }
    if (!columns.has('published_at')) plan.push(`ALTER TABLE ${table} ADD COLUMN published_at DATETIME NULL`);
  }
  const terminalCols = await query('SHOW COLUMNS FROM terminals');
  if (!terminalCols.some(c => c.Field === 'publication_state')) plan.push("ALTER TABLE terminals ADD COLUMN publication_state ENUM('draft','published','inactive') NULL");
  const typeCols = await query('SHOW COLUMNS FROM vehicle_types');
  if (!typeCols.some(c => c.Field === 'is_active')) plan.push('ALTER TABLE vehicle_types ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1');
  const fareCols = await query('SHOW COLUMNS FROM fares');
  if (!fareCols.find(c => c.Field === 'fare_type').Type.includes('distance')) plan.push("ALTER TABLE fares MODIFY fare_type ENUM('fixed','range','requires_confirmation','distance','minimum','stop_to_stop','special') NOT NULL");
  for (const [field, target] of [['fare_rule_id', 'fare_rules'], ['origin_stop_id', 'route_stops'], ['destination_stop_id', 'route_stops']]) {
    if (!fareCols.some(c => c.Field === field)) plan.push(`ALTER TABLE fares ADD COLUMN ${field} INT UNSIGNED NULL, ADD CONSTRAINT fk_fares_${field} FOREIGN KEY (${field}) REFERENCES ${target}(id) ON DELETE SET NULL`);
  }
  console.log(JSON.stringify({ changes: plan.length, counts: counts[0], apply: process.argv.includes('--apply') }));
  if (!process.argv.includes('--apply') || !plan.length) return;
  const dir = path.resolve(__dirname, '../../../database/backups'); fs.mkdirSync(dir, { recursive: true });
  const backup = path.join(dir, `before_simplification_${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
  const dump = process.env.MYSQLDUMP_PATH || (process.platform === 'win32' ? 'C:\\xampp\\mysql\\bin\\mysqldump.exe' : 'mysqldump');
  const result = spawnSync(dump, ['--host', env.db.host, '--port', String(env.db.port), '--user', env.db.user, '--single-transaction', '--quick', '--routines', '--triggers', '--hex-blob', `--result-file=${backup}`, env.db.name],
    { env: { ...process.env, MYSQL_PWD: env.db.password }, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (result.error || result.status !== 0) throw Error('Backup failed; no schema changes were applied.');
  const bytes = fs.readFileSync(backup); const sql = bytes.toString();
  if (!sql.includes('Dump completed on') || tableRows.some(row => !sql.includes(`CREATE TABLE \`${Object.values(row)[0]}\``))) throw Error('Backup incomplete; no schema changes were applied.');
  for (const statement of plan) await query(statement);
  const after = await query(`SELECT ${tables.map(t => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(',')}`);
  if (JSON.stringify(counts) !== JSON.stringify(after)) throw Error('Record counts changed; inspect the backup before proceeding.');
  const report = { backup, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), changes: plan.length, preservedCounts: after[0], existingVerification: 'unchanged' };
  fs.writeFileSync(backup.replace('.sql', '.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());

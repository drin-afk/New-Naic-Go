/** Back up the configured local naicgo_db before applying the additive terminal migration. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const mysql = require('mysql2/promise');
const env = require('../config/env');

const expectedColumns = {
  operating_schedule: 'ADD COLUMN operating_schedule JSON NULL AFTER operating_hours',
  verification_source: 'ADD COLUMN verification_source VARCHAR(500) NULL AFTER verified_at',
  verified_by: 'ADD COLUMN verified_by INT UNSIGNED NULL AFTER verification_source',
};
const fkClause = 'ADD CONSTRAINT fk_terminal_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL';
const root = path.resolve(__dirname, '../../..');
const fingerprint = (rows) => crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');

async function schema(connection) {
  const [columns] = await connection.query('SHOW COLUMNS FROM terminals');
  const expectedType = {
    operating_schedule: /^(json|longtext)$/i,
    verification_source: /^varchar\(500\)$/i,
    verified_by: /^int(?:\(\d+\))? unsigned$/i,
  };
  for (const column of columns.filter((item) => Object.hasOwn(expectedType, item.Field))) {
    if (!expectedType[column.Field].test(column.Type) || column.Null !== 'YES') {
      throw Error(`Unexpected definition for ${column.Field}; review the schema before proceeding.`);
    }
  }
  const [keys] = await connection.query(
    `SELECT k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME, r.DELETE_RULE
       FROM information_schema.KEY_COLUMN_USAGE k
       JOIN information_schema.REFERENTIAL_CONSTRAINTS r
         ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.TABLE_NAME = k.TABLE_NAME
      WHERE k.TABLE_SCHEMA = ? AND k.TABLE_NAME = 'terminals' AND k.CONSTRAINT_NAME = 'fk_terminal_verifier'`, [env.db.name]);
  if (keys.length && (keys.length !== 1 || keys[0].COLUMN_NAME !== 'verified_by' || keys[0].REFERENCED_TABLE_NAME !== 'users'
    || keys[0].REFERENCED_COLUMN_NAME !== 'id' || keys[0].DELETE_RULE !== 'SET NULL')) {
    throw Error('An incompatible fk_terminal_verifier constraint exists. No migration was attempted.');
  }
  return { columns, hasReviewerKey: keys.length === 1 };
}

async function main() {
  if (env.db.name !== 'naicgo_db' || !['localhost', '127.0.0.1', '::1'].includes(env.db.host)) {
    throw Error('This command only handles the configured local naicgo_db database.');
  }
  const connection = await mysql.createConnection({ host: env.db.host, port: env.db.port, user: env.db.user,
    password: env.db.password, database: env.db.name, dateStrings: true });
  try {
    const before = await schema(connection);
    const fields = new Set(before.columns.map((column) => column.Field));
    const clauses = Object.entries(expectedColumns).filter(([field]) => !fields.has(field)).map(([, clause]) => clause);
    if (!before.hasReviewerKey) clauses.push(fkClause);
    console.log(JSON.stringify({ database: env.db.name, missingColumns: Object.keys(expectedColumns).filter((field) => !fields.has(field)), needsReviewerConstraint: !before.hasReviewerKey }));
    if (!process.argv.includes('--apply')) {
      console.log('Read-only check completed. Use --apply to create a backup and apply missing schema changes.');
      return;
    }

    const backupDir = path.join(root, 'database/backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(backupDir, `naicgo_db_before_terminal_migration_${stamp}.sql`);
    const dump = process.env.MYSQLDUMP_PATH || 'C:\\xampp\\mysql\\bin\\mysqldump.exe';
    if (!fs.existsSync(dump)) throw Error('mysqldump was not found. Set MYSQLDUMP_PATH; no schema changes were made.');
    const result = spawnSync('rtk', ['proxy', dump, '--host', env.db.host, '--port', String(env.db.port), '--user', env.db.user,
      '--single-transaction', '--quick', '--routines', '--events', '--triggers', '--hex-blob', '--databases', env.db.name,
      `--result-file=${backup}`], { env: { ...process.env, MYSQL_PWD: env.db.password }, encoding: 'utf8', windowsHide: true, timeout: 120000 });
    if (result.error || result.status !== 0) throw Error('Database backup failed. No schema changes were made.');
    const dumpText = fs.readFileSync(backup, 'utf8');
    if (!dumpText.includes('CREATE TABLE `terminals`') || !dumpText.includes('Dump completed on')) throw Error('Backup validation failed. No schema changes were made.');
    const [tables] = await connection.query('SHOW TABLES');
    const tableNames = tables.map((table) => Object.values(table)[0]);
    if (tableNames.some((name) => !dumpText.includes(`CREATE TABLE \`${name}\``) && !dumpText.includes(`VIEW \`${name}\``))) {
      throw Error('Backup is missing a database table or view. No schema changes were made.');
    }
    const bytes = fs.statSync(backup).size;
    const backupSha256 = crypto.createHash('sha256').update(fs.readFileSync(backup)).digest('hex');
    console.log(JSON.stringify({ backup, bytes, backupSha256, backedUpTables: tableNames.length }));

    const existingFields = before.columns.map((column) => `\`${column.Field}\``).join(', ');
    const [existingRows] = await connection.query(`SELECT ${existingFields} FROM terminals ORDER BY id`);
    const beforeHash = fingerprint(existingRows);
    if (clauses.length) await connection.query(`ALTER TABLE terminals\n  ${clauses.join(',\n  ')}`);
    const after = await schema(connection);
    if (Object.keys(expectedColumns).some((field) => !after.columns.some((column) => column.Field === field)) || !after.hasReviewerKey) {
      throw Error('Post-migration schema verification failed. Keep the backup for recovery.');
    }
    const [afterRows] = await connection.query(`SELECT ${existingFields} FROM terminals ORDER BY id`);
    if (fingerprint(afterRows) !== beforeHash) throw Error('Terminal records changed during verification, possibly due to another active session. Keep the backup and review before continuing.');
    const report = { appliedAt: new Date().toISOString(), database: env.db.name, status: clauses.length ? 'applied' : 'already-applied',
      backup, backupSha256, backupBytes: bytes, backedUpTables: tableNames.length, preservedTerminalRecords: afterRows.length,
      columns: Object.keys(expectedColumns), reviewerForeignKey: 'verified', originalTerminalData: 'unchanged' };
    fs.writeFileSync(backup.replace(/\.sql$/, '.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  } finally { await connection.end(); }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });

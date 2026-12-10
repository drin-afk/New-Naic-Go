const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { initialize } = require('./initPostgres');
const { migrateTerminalOperations } = require('./migrateTerminalOperations');
const { quoteIdentifier, syncSequences, tableSql } = require('../shared/utils/postgres-metadata');
const { strongPassword, PASSWORD_MESSAGE } = require('../shared/validation/password');

const defaultSeedFile = path.resolve(__dirname, '../../../database/public-transport-seed.json');

/**
 * Idempotently load public transportation data when `terminals` is empty.
 * Leaves existing user/operational records untouched on subsequent restarts.
 */
async function seedPublicTransportData(connection, seedFile = defaultSeedFile) {
  if (!seedFile || !fs.existsSync(seedFile)) {
    return { seeded: false, counts: {} };
  }

  const [countRows] = await connection.query('SELECT COUNT(*)::int AS cnt FROM terminals');
  const existingCount = Number(countRows[0]?.cnt || 0);
  if (existingCount > 0) {
    console.log(`Public transportation data already present (${existingCount} terminals); skipping seed.`);
    return { seeded: false, counts: {} };
  }

  const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  const counts = {};

  await connection.beginTransaction();
  try {
    await connection.query('SET CONSTRAINTS ALL DEFERRED');
    for (const table of seed.tables || []) {
      const { name, columns, rows } = table;
      if (!rows || rows.length === 0) continue;

      const tableSqlName = quoteIdentifier(name);
      const colList = columns.map(quoteIdentifier).join(', ');
      const placeholders = columns.map(() => '?').join(', ');
      const insertSql = `INSERT INTO ${tableSqlName} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

      for (const row of rows) {
        await connection.query(insertSql, row);
      }
      counts[name] = rows.length;
    }

    await syncSequences((sql, params) => connection.query(sql, params).then(([r]) => r));
    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  }

  console.log(
    `Public transportation data seeded: ${counts.terminals || 0} terminals, ${counts.routes || 0} routes, ${counts.fares || 0} fares.`
  );
  return { seeded: true, counts };
}

/**
 * Idempotent Render startup bootstrap:
 * 1. Initializes the PostgreSQL schema if the target database is empty.
 * 2. Applies additive terminal-operations upgrades to existing installations.
 * 3. Seeds public transportation data if `terminals` is empty.
 * 4. Creates the initial administrator account if none exists and ADMIN_BOOTSTRAP_PASSWORD is set.
 */
async function bootstrap(connection, options = {}) {
  const initFn = options.initFn || initialize;
  const [tables] = await connection.query(tableSql);
  let schemaInitialized = false;

  if (tables.length === 0) {
    await initFn(connection);
    schemaInitialized = true;
    console.log('PostgreSQL schema initialized with reference vehicle types.');
  } else {
    console.log(`Database schema already initialized (${tables.length} tables).`);
  }

  // Upgrade existing databases before the updated API accepts operational reads.
  // Serialize concurrent boots; schema changes and their constraints are atomic.
  await connection.beginTransaction();
  try {
    await connection.query("SELECT pg_advisory_xact_lock(hashtext('naicgo:terminal-operations'))");
    await migrateTerminalOperations((sql, params) => connection.query(sql, params));
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  }

  const seedFile = options.seedFile === undefined ? defaultSeedFile : options.seedFile;
  const seedResult = await seedPublicTransportData(connection, seedFile);

  const password = options.password ?? process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!password) {
    return { schemaInitialized, transportSeeded: seedResult.seeded, adminCreated: false };
  }

  const [existingAdmins] = await connection.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (existingAdmins.length > 0) {
    console.log('Administrator account already exists; skipping bootstrap.');
    return { schemaInitialized, transportSeeded: seedResult.seeded, adminCreated: false };
  }

  const username = String(options.username ?? process.env.ADMIN_BOOTSTRAP_USERNAME ?? 'admin').trim();
  const email = String(options.email ?? process.env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@naicgo.local').trim().toLowerCase();
  const fullName = String(options.fullName ?? process.env.ADMIN_BOOTSTRAP_NAME ?? 'System Administrator').trim();

  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    throw new Error('ADMIN_BOOTSTRAP_USERNAME must be 3-40 letters, numbers, dots, dashes or underscores.');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('ADMIN_BOOTSTRAP_EMAIL must be a valid email address.');
  }
  if (fullName.length < 2) {
    throw new Error('ADMIN_BOOTSTRAP_NAME must be at least 2 characters.');
  }
  if (!strongPassword(password)) {
    throw new Error(PASSWORD_MESSAGE);
  }

  const hash = await bcrypt.hash(password, 12);
  const [inserted] = await connection.query(
    `INSERT INTO users (username, email, password_hash, full_name, role, status, email_verified_at, terms_accepted_at)
     VALUES (?, ?, ?, ?, 'admin', 'active', NOW(), NOW()) RETURNING id`,
    [username, email, hash, fullName]
  );
  const adminId = inserted.insertId ?? inserted.rows?.[0]?.id;
  await connection.query(
    "INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details) VALUES (?, 'admin.initialized', 'user', ?, ?)",
    [adminId, adminId, JSON.stringify({ via: 'render-bootstrap' })]
  );
  console.log(`Administrator "${username}" created.`);
  return { schemaInitialized, transportSeeded: seedResult.seeded, adminCreated: true };
}

module.exports = { bootstrap, seedPublicTransportData, defaultSeedFile };

if (require.main === module) {
  const { createConnection } = require('../config/postgres');
  (async () => {
    const connection = await createConnection();
    try {
      await bootstrap(connection);
    } finally {
      await connection.end();
    }
  })().catch((err) => {
    console.error(`Bootstrap failed: ${err.code || err.message}`);
    process.exitCode = 1;
  });
}

const bcrypt = require('bcrypt');
const { initialize } = require('./initPostgres');
const { tableSql } = require('../shared/utils/postgres-metadata');
const { strongPassword, PASSWORD_MESSAGE } = require('../shared/validation/password');

/**
 * Idempotent Render startup bootstrap:
 * 1. Initializes the 38-table PostgreSQL schema if the target database is empty.
 * 2. Creates the initial administrator account if none exists and ADMIN_BOOTSTRAP_PASSWORD is set.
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

  const password = options.password ?? process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!password) {
    return { schemaInitialized, adminCreated: false };
  }

  const [existingAdmins] = await connection.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (existingAdmins.length > 0) {
    console.log('Administrator account already exists; skipping bootstrap.');
    return { schemaInitialized, adminCreated: false };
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
  return { schemaInitialized, adminCreated: true };
}

module.exports = { bootstrap };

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

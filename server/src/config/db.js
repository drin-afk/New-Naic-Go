const { createPool } = require('./postgres');
const pool = createPool();

/**
 * Run a parameterized query and return rows.
 * The PostgreSQL adapter binds ? parameters as $1, $2, etc. on the wire.
 * SQL values are always separate from SQL text, including IN (?) lists.
 */
async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.query(sql, params);
  return rows;
}

/** Run fn(conn) inside a transaction; commits on success, rolls back on error. */
async function transaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    conn.release();
  }
}

async function ping() {
  await pool.query('SELECT 1');
}

module.exports = { pool, query, transaction, ping };

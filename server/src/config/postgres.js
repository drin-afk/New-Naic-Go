const { Pool, Client, types } = require('pg');

// Keep the existing API's municipal wall-clock strings and numeric JSON fields.
// NUMERIC values used by the fare engine have bounded precision in the schema.
for (const oid of [1082, 1114, 114, 3802]) types.setTypeParser(oid, value => value);
types.setTypeParser(1700, Number);
types.setTypeParser(20, value => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError('Database integer exceeds JavaScript safe precision.');
  return number;
});

function connectionOptions(overrides = {}) {
  const env = require('./env');
  return { host: env.db.host, port: env.db.port, user: env.db.user,
    password: env.db.password, database: env.db.name, ssl: env.db.ssl,
    options: '-c timezone=Asia/Manila', ...overrides };
}

function municipalTimestamp(value) {
  return new Date(value.getTime() + 8 * 3600000).toISOString().replace('T', ' ').replace('Z', '');
}

/** Bind existing positional ? parameters using PostgreSQL's wire protocol.
 * Quoted strings, identifiers, dollar-quoted bodies and comments are never binds.
 * Array parameters expand an IN (?) list; values never become SQL text.
 */
function bindQuery(sql, params = []) {
  let text = '', index = 0, mode = null;
  const values = [];
  const bind = value => { values.push(value instanceof Date ? municipalTimestamp(value) : value); return '$' + values.length; };
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i], next = sql[i + 1];
    if (mode) {
      if (mode === '--' && c === '\n') mode = null;
      else if (mode === '/*' && c === '*' && next === '/') { text += '*/'; i++; mode = null; continue; }
      else if (mode.startsWith('$') && sql.startsWith(mode, i)) { text += mode; i += mode.length - 1; mode = null; continue; }
      else if ((mode === "'" || mode === '"') && c === mode) {
        if (next === mode) { text += c + next; i++; continue; }
        mode = null;
      }
      text += c; continue;
    }
    if (c === '-' && next === '-') { mode = '--'; text += '--'; i++; continue; }
    if (c === '/' && next === '*') { mode = '/*'; text += '/*'; i++; continue; }
    if (c === "'" || c === '"') { mode = c; text += c; continue; }
    if (c === '$') { const tag = sql.slice(i).match(/^\$(?:[a-zA-Z_]\w*)?\$/); if (tag) { mode = tag[0]; text += mode; i += mode.length - 1; continue; } }
    if (c === '?') {
      if (index >= params.length) throw new Error('Missing SQL parameter.');
      const value = params[index++];
      if (Array.isArray(value)) {
        if (!/\bIN\s*\(\s*$/i.test(text)) throw new Error('Array parameters are supported only in IN (?) lists. Serialize JSON explicitly.');
        text += value.length ? value.map(bind).join(',') : 'NULL';
      } else text += bind(value);
    } else text += c;
  }
  if (index !== params.length) throw new Error('Unexpected SQL parameters.');
  return { text, values };
}

/** Retain the query helper's tuple/result contract while executing native PG SQL. */
function wrapClient(client, release) {
  let ended = false;
  let pending = Promise.resolve();
  const run = (sql, values) => {
    if (client instanceof Pool) return client.query(sql, values);
    const result = pending.then(() => client.query(sql,values));
    pending = result.catch(() => {});
    return result;
  };
  return {
    async query(sql, params = []) {
      const statement = bindQuery(sql, params);
      const result = await run(statement.text, statement.values);
      if (Array.isArray(result)) return [result.map(r => r.rows)];
      if (['INSERT', 'UPDATE', 'DELETE'].includes(result.command)) {
        return [{ insertId: result.rows[0]?.id ?? 0, affectedRows: result.rowCount, rows: result.rows }];
      }
      return [result.rows];
    },
    beginTransaction: () => run('BEGIN'),
    commit: () => run('COMMIT'),
    rollback: () => run('ROLLBACK'),
    release: release || (() => {}),
    end: () => { if (ended) return Promise.resolve(); ended = true; return client.end(); },
    native: client,
  };
}

async function createConnection(overrides = {}) {
  const client = new Client(connectionOptions(overrides));
  await client.connect();
  return wrapClient(client);
}

function createPool() {
  const native = new Pool({ ...connectionOptions(), max: 10, connectionTimeoutMillis: 15000, idleTimeoutMillis: 60000 });
  // Pool errors arrive outside a request. Do not log connection strings or passwords.
  native.on('error', error => console.error('[postgres]', error.code || 'connection-error'));
  const pool = wrapClient(native);
  pool.getConnection = async () => { const client = await native.connect(); return wrapClient(client, () => client.release()); };
  return pool;
}

module.exports = { createPool, createConnection, connectionOptions, bindQuery, municipalTimestamp };

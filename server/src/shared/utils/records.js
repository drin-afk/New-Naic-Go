const { query } = require('../../config/db');
const { ApiError } = require('./http');

/** Build "col = ?" pairs for whitelisted keys present in body. */
function pick(body, keys) {
  const cols = [];
  const vals = [];
  for (const k of keys) {
    if (body[k] !== undefined) {
      cols.push(`${k} = ?`);
      let v = body[k];
      if (v === '') v = null;
      if (typeof v === 'boolean') v = v ? 1 : 0;
      vals.push(v);
    }
  }
  return { cols, vals };
}

async function getOr404(table, id, label) {
  const [row] = await query(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  if (!row) throw ApiError.notFound(`${label} not found.`);
  return row;
}

// Assignment expressions come only from pick() and hard-coded server fields.
function insertSql(table, assignments) {
  if (!/^[a-z_]+$/.test(table) || !assignments.length) throw new Error('Invalid insert.');
  const parts = assignments.map(value => {
    const match = value.match(/^([a-z_]+)\s*=\s*(\?|NOW\(\))$/);
    if (!match) throw new Error('Invalid insert assignment.');
    return match;
  });
  return `INSERT INTO ${table} (${parts.map(m => m[1]).join(',')}) VALUES (${parts.map(m => m[2]).join(',')}) RETURNING id`;
}

module.exports = { pick, getOr404, insertSql };

const quoteIdentifier = value => {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error('Unsafe database identifier.');
  return '"' + value + '"';
};

const tableSql = `SELECT table_name AS "TABLE_NAME" FROM information_schema.tables
  WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name`;
const foreignKeySql = `SELECT child.relname AS "TABLE_NAME", ca.attname AS "COLUMN_NAME",
  parent.relname AS "REFERENCED_TABLE_NAME", pa.attname AS "REFERENCED_COLUMN_NAME"
  FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid
  JOIN pg_namespace ns ON ns.oid=child.relnamespace JOIN pg_class parent ON parent.oid=c.confrelid
  CROSS JOIN LATERAL unnest(c.conkey,c.confkey) AS keys(child_key,parent_key)
  JOIN pg_attribute ca ON ca.attrelid=child.oid AND ca.attnum=keys.child_key
  JOIN pg_attribute pa ON pa.attrelid=parent.oid AND pa.attnum=keys.parent_key
  WHERE c.contype='f' AND ns.nspname=current_schema()
  ORDER BY child.relname,ca.attname`;

async function columns(query, table) {
  quoteIdentifier(table);
  return query(`SELECT column_name AS "Field", is_nullable AS "Null", data_type AS "Type"
    FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=? ORDER BY ordinal_position`, [table]);
}

async function syncSequences(query) {
  const rows = await query(`SELECT table_name,column_name FROM information_schema.columns
    WHERE table_schema=current_schema() AND is_identity='YES' ORDER BY table_name`);
  for (const row of rows) {
    const table = quoteIdentifier(row.table_name), col = quoteIdentifier(row.column_name);
    await query(`SELECT setval(pg_get_serial_sequence(?,?), COALESCE(MAX(${col}),1), MAX(${col}) IS NOT NULL) FROM ${table}`, [row.table_name,row.column_name]);
  }
}

module.exports = { quoteIdentifier, tableSql, foreignKeySql, columns, syncSequences };

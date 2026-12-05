const fs = require('node:fs');
const path = require('node:path');
const { tableSql } = require('../shared/utils/postgres-metadata');

const schemaFile = path.resolve(__dirname, '../../../database/schema.sql');
async function initialize(connection) {
  const [tables] = await connection.query(tableSql);
  if (tables.length) throw new Error('Initialization requires an empty database. Existing tables were preserved.');
  await connection.beginTransaction();
  try {
    await connection.query(fs.readFileSync(schemaFile, 'utf8'));
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
}
module.exports = { initialize, schemaFile };
if (require.main === module) {
  const { createConnection } = require('../config/postgres');
  (async () => {
    const connection = await createConnection();
    try { await initialize(connection); console.log('PostgreSQL schema initialized with reference vehicle types.'); }
    finally { await connection.end(); }
  })().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
}

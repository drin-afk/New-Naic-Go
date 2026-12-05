const fs = require('node:fs');
const { createConnection } = require('../../src/config/postgres');
const { schemaFile } = require('../../src/scripts/initPostgres');
const { syncSequences } = require('../../src/shared/utils/postgres-metadata');

function testName(name) {
  if (!/^naicgo_[a-z_]*test_[a-f0-9]{12,16}$/.test(name)) throw new Error('Unsafe disposable database name.');
  return '"' + name + '"';
}

async function createDatabase(name, { schema = fs.readFileSync(schemaFile, 'utf8'), referenceData = false } = {}) {
  const quoted = testName(name);
  const admin = await createConnection({ database: 'postgres' });
  let connection, created = false;
  try {
    await admin.query('CREATE DATABASE ' + quoted); created = true;
    connection = await createConnection({ database: name });
    await connection.beginTransaction();
    await connection.query(schema);
    if (!referenceData) await connection.query('DELETE FROM vehicle_types');
    await connection.commit();
    const rawQuery = connection.query.bind(connection);
    // Fixtures intentionally insert explicit IDs, unlike normal application writes.
    // Advance only their own identity sequences to match the imported fixture IDs.
    connection.query = async (sql, params = []) => {
      const result = await rawQuery(sql, params);
      if (/^\s*INSERT INTO \w+\s*\([^)]*\bid\b/i.test(sql)) {
        await syncSequences(async (text, values) => (await rawQuery(text, values))[0]);
      }
      return result;
    };
    connection.dropTestDatabase = async () => {
      await connection.end();
      await admin.query('DROP DATABASE IF EXISTS ' + testName(name) + ' WITH (FORCE)');
      await admin.end();
    };
    return connection;
  } catch (error) {
    await connection?.end();
    if (created) await admin.query('DROP DATABASE ' + quoted + ' WITH (FORCE)');
    await admin.end(); throw error;
  }
}
const createTestPool = connection => ({
  query: connection.query.bind(connection),
  getConnection: async () => connection,
  end: async () => {},
});
module.exports = { createDatabase, createTestPool };

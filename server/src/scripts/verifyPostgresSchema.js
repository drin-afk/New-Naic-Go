const { tableSql, columns } = require('../shared/utils/postgres-metadata');
async function verifySchema(query) {
  const tables = await query(tableSql);
  if (tables.length !== 38) throw new Error('Expected the complete PostgreSQL schema. Use db:init on an empty database or db:migrate:mysql for existing MySQL records.');
  const expected = {
    users:['session_version'],vehicle_types:['is_active'],
    terminals:['association_name','publication_state','created_by','updated_by','published_by','published_at'],
    routes:['bidirectional','created_by','updated_by','published_by','published_at'],
    fares:['fare_rule_id','origin_stop_id','destination_stop_id'],
    route_paths:['needs_recalculation'],terminal_research_profiles:['identity_status'],
  };
  for (const [table, required] of Object.entries(expected)) {
    const fields = new Set((await columns(query,table)).map(c=>c.Field));
    if (required.some(name=>!fields.has(name))) throw new Error('Incomplete PostgreSQL table: '+table);
  }
  return { database:'PostgreSQL',tables:tables.length,pendingChanges:0,legacyMigrations:'included in the PostgreSQL baseline' };
}
async function main() {
  const db = require('../config/db');
  try { console.log(JSON.stringify(await verifySchema(db.query),null,2)); }
  finally { await db.pool.end(); }
}
module.exports = { verifySchema, main };
if (require.main === module) main().catch(error=>{console.error(error.code || error.message);process.exitCode=1;});

const { query, pool } = require('../config/db');

(async () => {
  console.log(JSON.stringify({
    terminals: await query('SELECT * FROM terminals ORDER BY id'),
    vehicleTypes: await query('SELECT * FROM vehicle_types'),
    terminalTypes: await query('SELECT * FROM terminal_vehicle_types'),
    tables: await query(require('../shared/utils/postgres-metadata').tableSql),
    columns: await require('../shared/utils/postgres-metadata').columns(query,'terminals'),
    counts: await query("SELECT 'routes' AS entity,COUNT(*) AS n FROM routes UNION ALL SELECT 'vehicles',COUNT(*) FROM vehicles UNION ALL SELECT 'assignments',COUNT(*) FROM vehicle_assignments"),
  }, null, 2));
})().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());

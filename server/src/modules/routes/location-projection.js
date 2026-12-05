const { query } = require('../../config/db');
const { publicRouteSql } = require('./route.service');
const { publicTerminalSql } = require('../terminals/terminal-policy');
// Deliberately excludes fares and potentially megabytes of road geometry.
async function locationRoutes() {
  const rows = await query(`SELECT r.id, r.destination_scope, vt.code AS vehicle_type,
    s.id AS stop_id, s.name, s.terminal_id, s.latitude, s.longitude,
    t.latitude AS terminal_latitude, t.longitude AS terminal_longitude
    FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id
    JOIN route_stops s ON s.route_id=r.id
    LEFT JOIN terminals t ON t.id=s.terminal_id AND ${publicTerminalSql('t')}
    WHERE ${publicRouteSql()} ORDER BY r.code, s.stop_order`);
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.id)) grouped.set(row.id,{ id:row.id, destination_scope:row.destination_scope,vehicle_type:row.vehicle_type,stops:[] });
    grouped.get(row.id).stops.push({ id:row.stop_id,name:row.name,terminal_id:row.terminal_id,latitude:row.latitude,longitude:row.longitude,terminal_latitude:row.terminal_latitude,terminal_longitude:row.terminal_longitude });
  }
  return [...grouped.values()];
}
module.exports = { locationRoutes };

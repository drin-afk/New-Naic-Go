const { publicRouteSql } = require('../routes/route.service');
const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');
const { publicTerminalSql } = require('../terminals/terminal-policy');

exports.vehicleTypes = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT vt.id, vt.code, vt.name, vt.description,
            (SELECT COUNT(*) FROM routes r WHERE r.vehicle_type_id = vt.id AND ${publicRouteSql()}) AS route_count,
            (SELECT COUNT(*) FROM terminal_vehicle_types tvt JOIN terminals t ON t.id = tvt.terminal_id
              WHERE tvt.vehicle_type_id = vt.id AND ${publicTerminalSql('t')}) AS terminal_count
       FROM vehicle_types vt WHERE vt.is_active=1 ORDER BY vt.id`
  );
  ok(res, rows);
});

/* ------------------------------- Terminals ------------------------------- */

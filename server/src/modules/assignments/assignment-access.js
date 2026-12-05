const { query } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
const { effectiveAssignmentSql, eligibleDriverSql } = require('./assignment-policy');

/** Vehicles this driver currently has an ACTIVE assignment for. */
async function assignedVehicleIds(driverId) {
  const rows = await query(`SELECT DISTINCT va.vehicle_id FROM vehicle_assignments va
    JOIN vehicles v ON v.id=va.vehicle_id AND v.status='active'
    JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.is_active=1
    WHERE va.driver_id=? AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()}`, [driverId]);
  return rows.map((r) => r.vehicle_id);
}

async function assertAssigned(driverId, vehicleId) {
  const ids = await assignedVehicleIds(driverId);
  if (!ids.includes(Number(vehicleId))) {
    // Same response whether the vehicle exists or not.
    throw ApiError.forbidden('This vehicle is not assigned to you.');
  }
}

const ASSIGNMENT_SQL = `
  SELECT va.id, va.start_date, va.end_date, va.is_active, va.notes, va.created_at,
         v.id AS vehicle_id, v.identifier AS vehicle_identifier, v.status AS vehicle_status, vt.code AS vehicle_type,
         r.id AS route_id, r.code AS route_code, r.name AS route_name, r.origin, r.destination,
         t.id AS terminal_id, t.name AS terminal_name
    FROM vehicle_assignments va
    JOIN vehicles v ON v.id = va.vehicle_id
    JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
    LEFT JOIN routes r ON r.id = va.route_id
    LEFT JOIN terminals t ON t.id = va.terminal_id
   WHERE va.driver_id = ?`;

module.exports = { assignedVehicleIds, assertAssigned, ASSIGNMENT_SQL };

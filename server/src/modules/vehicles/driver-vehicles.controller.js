const { query } = require('../../config/db');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');

const { assignedVehicleIds, assertAssigned, ASSIGNMENT_SQL } = require('../assignments/assignment-access');
const { effectiveAssignmentSql, eligibleDriverSql } = require('../assignments/assignment-policy');

exports.vehicles = asyncHandler(async (req, res) => {
  const ids = await assignedVehicleIds(req.user.id);
  if (!ids.length) return ok(res, []);
  const rows = await query(
    `SELECT v.id, v.identifier, v.description, v.capacity, v.color, v.status, v.is_demo, v.updated_at,
            vt.code AS vehicle_type, vt.name AS vehicle_type_name,
            (SELECT var.status FROM vehicle_availability_reports var WHERE var.vehicle_id = v.id ORDER BY var.id DESC LIMIT 1) AS latest_status,
            (SELECT var.reported_at FROM vehicle_availability_reports var WHERE var.vehicle_id = v.id ORDER BY var.id DESC LIMIT 1) AS latest_reported_at
       FROM vehicles v JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
      WHERE v.id IN (?) ORDER BY v.identifier`, [ids]);
  const assignments = await query(`${ASSIGNMENT_SQL} AND ${effectiveAssignmentSql()}`, [req.user.id]);
  ok(res, rows.map((v) => ({ ...v, is_demo: Boolean(v.is_demo), assignments: assignments.filter((a) => a.vehicle_id === v.id) })));
});

/** Drivers may edit only descriptive fields of vehicles assigned to them. Identifier/type/status are admin-only. */

exports.updateVehicle = asyncHandler(async (req, res) => {
  await assertAssigned(req.user.id, req.params.id);
  const fields = [];
  const params = [];
  for (const key of ['description', 'color', 'capacity']) {
    if (req.body[key] !== undefined) { fields.push(`${key} = ?`); params.push(req.body[key] === '' ? null : req.body[key]); }
  }
  if (!fields.length) throw ApiError.badRequest('Nothing to update.');
  const updated = await query(`UPDATE vehicles v SET ${fields.join(', ')} WHERE v.id = ? AND v.status='active'
    AND EXISTS (SELECT 1 FROM vehicle_assignments va JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.is_active=1
      WHERE va.vehicle_id=v.id AND va.driver_id=? AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()})`, [...params, req.params.id, req.user.id]);
  if (!updated.affectedRows) throw ApiError.forbidden('This vehicle is not currently assigned to you.');
  await audit(req, 'driver.vehicle_updated', 'vehicle', req.params.id, req.body);
  ok(res, { message: 'Vehicle information updated.' });
});

exports.reportAvailability = asyncHandler(async (req, res) => {
  const { vehicle_id } = req.body;
  let { status, terminal_id, note } = req.body;
  await assertAssigned(req.user.id, vehicle_id);
  if (req.body.operational_action) {
    status = req.body.operational_action === 'available' ? 'available' : 'unavailable';
    if (['on_trip','end_shift'].includes(req.body.operational_action)) {
      note = `${req.body.operational_action === 'on_trip' ? 'On Trip' : 'End of Shift'}${note ? ': '+note : ''}`.slice(0,255);
      terminal_id = null;
    }
  }
  if (terminal_id === undefined) {
    const [assignment] = await query(`SELECT va.terminal_id FROM vehicle_assignments va WHERE va.driver_id=? AND va.vehicle_id=? AND ${effectiveAssignmentSql()} ORDER BY va.id DESC LIMIT 1`,[req.user.id,vehicle_id]);
    terminal_id = assignment?.terminal_id || null;
  }
  const [v] = await query('SELECT status FROM vehicles WHERE id = ?', [vehicle_id]);
  if (v.status !== 'active') throw ApiError.badRequest('This vehicle is not active. Contact the administrator.');
  if (terminal_id && !(await query("SELECT id FROM terminals WHERE id = ? AND status = 'active'", [terminal_id])).length) {
    throw ApiError.badRequest('Selected terminal does not exist.');
  }
  const r = await query(
    `INSERT INTO vehicle_availability_reports (vehicle_id, driver_id, terminal_id, status, note)
     SELECT v.id, ?, ?, ?, ? FROM vehicles v JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.is_active=1
     WHERE v.id=? AND v.status='active' AND EXISTS (SELECT 1 FROM vehicle_assignments va
       WHERE va.vehicle_id=v.id AND va.driver_id=? AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()}) RETURNING id`,
    [req.user.id, terminal_id || null, status, note || null, vehicle_id, req.user.id]);
  if (!r.affectedRows) throw ApiError.forbidden('This vehicle is not currently assigned to you.');
  await audit(req, 'driver.availability_reported', 'vehicle', vehicle_id, { status, terminal_id: terminal_id || null });
  created(res, { id: r.insertId, message: 'Availability report saved. Commuters will see it as driver-reported information.' });
});

exports.availabilityHistory = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const [{ total }] = await query('SELECT COUNT(*) AS total FROM vehicle_availability_reports WHERE driver_id = ?', [req.user.id]);
  const rows = await query(
    `SELECT var.id, var.status, var.note, var.reported_at, v.identifier AS vehicle_identifier, t.name AS terminal_name
       FROM vehicle_availability_reports var JOIN vehicles v ON v.id = var.vehicle_id LEFT JOIN terminals t ON t.id = var.terminal_id
      WHERE var.driver_id = ? ORDER BY var.id DESC LIMIT ? OFFSET ?`, [req.user.id, pageSize, offset]);
  ok(res, rows, pageMeta(page, pageSize, total));
});

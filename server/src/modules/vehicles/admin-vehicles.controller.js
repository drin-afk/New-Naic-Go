const { insertSql } = require('../../shared/utils/records');
const { query } = require('../../config/db');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { effectiveAssignmentSql } = require('../assignments/assignment-policy');

const { pick, getOr404 } = require('../../shared/utils/records');

/* ================================ Vehicles =============================== */

const VEHICLE_FIELDS = ['identifier', 'vehicle_type_id', 'description', 'capacity', 'color', 'status'];

exports.listVehicles = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ['1=1'];
  const params = [];
  if (req.query.q) { where.push("v.identifier ILIKE ?"); params.push(likeTerm(req.query.q)); }
  if (req.query.status) { where.push('v.status = ?'); params.push(req.query.status); }
  if (req.query.type) { where.push('vt.code = ?'); params.push(req.query.type); }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM vehicles v JOIN vehicle_types vt ON vt.id = v.vehicle_type_id WHERE ${where.join(' AND ')}`, params);
  const rows = await query(
    `SELECT v.*, vt.code AS vehicle_type,
            (SELECT STRING_AGG(u.full_name::text, ', ') FROM vehicle_assignments va JOIN users u ON u.id = va.driver_id
              WHERE va.vehicle_id = v.id AND ${effectiveAssignmentSql()} AND u.status='active') AS drivers,
            (SELECT var.status FROM vehicle_availability_reports var WHERE var.vehicle_id = v.id ORDER BY var.id DESC LIMIT 1) AS latest_status,
            (SELECT var.reported_at FROM vehicle_availability_reports var WHERE var.vehicle_id = v.id ORDER BY var.id DESC LIMIT 1) AS latest_reported_at
       FROM vehicles v JOIN vehicle_types vt ON vt.id = v.vehicle_type_id
      WHERE ${where.join(' AND ')} ORDER BY v.identifier LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows.map((v) => ({ ...v, is_demo: Boolean(v.is_demo) })), pageMeta(page, pageSize, total));
});

exports.vehicleAvailabilityHistory = asyncHandler(async (req, res) => {
  await getOr404('vehicles', req.params.id, 'Vehicle');
  const rows = await query(
    `SELECT var.id, var.status, var.note, var.reported_at, u.full_name AS driver_name, t.name AS terminal_name
       FROM vehicle_availability_reports var JOIN users u ON u.id = var.driver_id LEFT JOIN terminals t ON t.id = var.terminal_id
      WHERE var.vehicle_id = ? ORDER BY var.id DESC LIMIT 100`, [req.params.id]);
  ok(res, rows);
});

exports.createVehicle = asyncHandler(async (req, res) => {
  const { cols, vals } = pick(req.body, VEHICLE_FIELDS);
  const r = await query(insertSql('vehicles', cols), vals);
  await audit(req, 'vehicle.created', 'vehicle', r.insertId, { identifier: req.body.identifier });
  created(res, { id: r.insertId });
});

exports.updateVehicle = asyncHandler(async (req, res) => {
  const before = await getOr404('vehicles', req.params.id, 'Vehicle');
  const { cols, vals } = pick(req.body, VEHICLE_FIELDS);
  if (cols.length) await query(`UPDATE vehicles SET ${cols.join(', ')} WHERE id = ?`, [...vals, before.id]);
  await audit(req, 'vehicle.updated', 'vehicle', before.id, { before: { identifier: before.identifier, status: before.status }, changes: req.body });
  ok(res, { id: before.id });
});

exports.setVehicleStatus = asyncHandler(async (req, res) => {
  const v = await getOr404('vehicles', req.params.id, 'Vehicle');
  const status = req.body.status;
  if (!['active', 'inactive', 'suspended', 'archived'].includes(status)) throw ApiError.badRequest('Invalid status.');
  await query('UPDATE vehicles SET status = ? WHERE id = ?', [status, v.id]);
  await audit(req, 'vehicle.status_changed', 'vehicle', v.id, { from: v.status, to: status });
  ok(res, { id: v.id, status });
});

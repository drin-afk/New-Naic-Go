const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');

const { notifyUser } = require('../../shared/utils/notify');

const { getOr404 } = require('../../shared/utils/records');
const { assignDriver } = require('./assignment.service');

/* =============================== Assignments ============================= */

exports.listAssignments = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 25);
  const where = ['1=1'];
  const params = [];
  if (req.query.active === 'true') where.push('va.is_active = 1');
  if (req.query.active === 'false') where.push('va.is_active = 0');
  if (req.query.driver_id) { where.push('va.driver_id = ?'); params.push(parseInt(req.query.driver_id, 10) || 0); }
  if (req.query.vehicle_id) { where.push('va.vehicle_id = ?'); params.push(parseInt(req.query.vehicle_id, 10) || 0); }
  if (req.query.q) { const l = likeTerm(req.query.q); where.push("(u.full_name ILIKE ? OR v.identifier ILIKE ? OR r.code ILIKE ?)"); params.push(l, l, l); }
  const base = `FROM vehicle_assignments va JOIN users u ON u.id = va.driver_id JOIN vehicles v ON v.id = va.vehicle_id
                LEFT JOIN routes r ON r.id = va.route_id LEFT JOIN terminals t ON t.id = va.terminal_id
                LEFT JOIN users a ON a.id = va.assigned_by WHERE ${where.join(' AND ')}`;
  const [{ total }] = await query(`SELECT COUNT(*) AS total ${base}`, params);
  const rows = await query(
    `SELECT va.*, u.full_name AS driver_name, v.identifier AS vehicle_identifier, r.code AS route_code, r.name AS route_name,
            t.name AS terminal_name, a.full_name AS assigned_by_name
       ${base} ORDER BY va.is_active DESC, va.start_date DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })), pageMeta(page, pageSize, total));
});

exports.createAssignment = asyncHandler(async (req, res) => {
  const { driver_id, vehicle_id, route_id, terminal_id } = req.body;
  const id=await transaction(async conn => {
    const assignmentId=await assignDriver(req.body,req.user.id,conn);
    await notifyUser(driver_id,'assignment','New assignment','Your vehicle assignment has been updated.','/driver/assignments',conn);
    return assignmentId;
  });
  await audit(req,'assignment.created','vehicle_assignment',id,{ driver_id,vehicle_id,route_id,terminal_id });
  created(res,{ id });
});

exports.endAssignment = asyncHandler(async (req, res) => {
  const a = await getOr404('vehicle_assignments', req.params.id, 'Assignment');
  if (!a.is_active) throw ApiError.badRequest('This assignment has already ended.');
  await query("UPDATE vehicle_assignments SET is_active = 0, end_date = COALESCE(end_date, CURRENT_DATE) WHERE id = ?", [a.id]);
  await audit(req, 'assignment.ended', 'vehicle_assignment', a.id, { driver_id: a.driver_id, vehicle_id: a.vehicle_id });
  ok(res, { id: a.id });
});

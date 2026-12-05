const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { notifyUser } = require('../../shared/utils/notify');
const { assignDriver } = require('../assignments/assignment.service');
const bcrypt = require('bcrypt');
const { created } = require('../../shared/utils/http');
const { effectiveAssignmentSql } = require('../assignments/assignment-policy');

exports.createDriver = asyncHandler(async (req,res) => {
  const b = req.body;
  const hash = await bcrypt.hash(b.password,12);
  const id = await transaction(async conn => {
    const [type] = await query('SELECT id FROM vehicle_types WHERE id=? AND is_active=1',[b.vehicle_type_id],conn);
    if (!type) throw ApiError.badRequest('Select an active transportation type.');
    const result = await query(`INSERT INTO users (full_name,username,email,password_hash,role,status) VALUES (?,?,?,?,'driver','active') RETURNING id`,[b.full_name,b.username,b.email || null,hash],conn);
    await query(`INSERT INTO driver_profiles (user_id,vehicle_type_id,contact_number,approval_status,reviewed_by,reviewed_at) VALUES (?,?,?,'approved',?,NOW())`,[result.insertId,b.vehicle_type_id,b.contact_number || null,req.user.id],conn);
    if (b.vehicle_id) await assignDriver({ ...b,driver_id:result.insertId },req.user.id,conn);
    else if (b.route_id || b.terminal_id) throw ApiError.badRequest('Select a vehicle when adding a route or terminal assignment.');
    await audit(req,'driver.created','user',result.insertId,{ username:b.username,vehicle_type_id:b.vehicle_type_id,vehicle_id:b.vehicle_id || null },conn);
    return result.insertId;
  });
  created(res,{ id,message:'Driver account created and approved by the administrator.' });
});

exports.updateDriver = asyncHandler(async (req,res) => {
  const b = req.body;
  await transaction(async conn => {
    const [driver] = await query("SELECT u.id,u.email,dp.vehicle_type_id FROM users u JOIN driver_profiles dp ON dp.user_id=u.id WHERE u.id=? AND u.role='driver' FOR UPDATE",[req.params.id],conn);
    if (!driver) throw ApiError.notFound('Driver not found.');
    if (!(await query('SELECT id FROM vehicle_types WHERE id=? AND is_active=1',[b.vehicle_type_id],conn)).length) throw ApiError.badRequest('Select an active transportation type.');
    if (driver.vehicle_type_id !== b.vehicle_type_id && (await query('SELECT id FROM vehicle_assignments WHERE driver_id=? AND is_active=1',[driver.id],conn)).length) throw ApiError.badRequest('End current vehicle assignments before changing transportation type.');
    if ((driver.email || null) !== (b.email || null)) {
      for (const table of ['email_verification_tokens','password_reset_tokens']) await query(`UPDATE ${table} SET used_at=NOW() WHERE user_id=? AND used_at IS NULL`, [driver.id], conn);
    }
    await query("UPDATE users SET full_name=?,email_verified_at=CASE WHEN email  IS NOT DISTINCT FROM  ? THEN email_verified_at ELSE NULL END,email=? WHERE id=?",[b.full_name,b.email || null,b.email || null,driver.id],conn);
    await query('UPDATE driver_profiles SET vehicle_type_id=?,contact_number=? WHERE user_id=?',[b.vehicle_type_id,b.contact_number || null,driver.id],conn);
    await audit(req,'driver.updated','user',driver.id,{ full_name:b.full_name,vehicle_type_id:b.vehicle_type_id },conn);
  });
  ok(res,{ id:Number(req.params.id) });
});

/* ================================ Drivers ================================ */

exports.listDrivers = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ["u.role = 'driver'"];
  const params = [];
  if (req.query.approval) { where.push('dp.approval_status = ?'); params.push(req.query.approval); }
  if (req.query.status) { where.push('u.status = ?'); params.push(req.query.status); }
  if (req.query.type) { where.push('vt.code = ?'); params.push(req.query.type); }
  if (req.query.q) { const l = likeTerm(req.query.q); where.push("(u.full_name ILIKE ? OR u.username ILIKE ? OR u.email ILIKE ? OR dp.association_name ILIKE ?)"); params.push(l, l, l, l); }
  const base = `FROM users u JOIN driver_profiles dp ON dp.user_id = u.id JOIN vehicle_types vt ON vt.id = dp.vehicle_type_id WHERE ${where.join(' AND ')}`;
  const [{ total }] = await query(`SELECT COUNT(*) AS total ${base}`, params);
  const rows = await query(
    `SELECT u.id, u.username, u.email, u.full_name, u.status, u.created_at, u.last_login_at,
            dp.contact_number, dp.vehicle_type_id, dp.operator_name, dp.association_name, dp.vehicle_details, dp.approval_status,
            dp.approval_reason, dp.reviewed_at, vt.code AS vehicle_type,
            (SELECT COUNT(*) FROM vehicle_assignments va WHERE va.driver_id = u.id AND ${effectiveAssignmentSql()}) AS active_assignments
       ${base} ORDER BY CASE dp.approval_status WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 WHEN 'rejected' THEN 3 ELSE 0 END, u.created_at DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]);
  ok(res, rows, pageMeta(page, pageSize, total));
});

async function loadDriver(id) {
  const [d] = await query(
    `SELECT u.id, u.full_name, u.status, dp.approval_status FROM users u JOIN driver_profiles dp ON dp.user_id = u.id
      WHERE u.id = ? AND u.role = 'driver'`, [id]);
  if (!d) throw ApiError.notFound('Driver not found.');
  return d;
}

exports.approveDriver = asyncHandler(async (req, res) => {
  const d = await loadDriver(req.params.id);
  if (d.approval_status === 'approved' && d.status === 'active') throw ApiError.badRequest('This driver is already approved.');
  await transaction(async (conn) => {
    await query("UPDATE users SET status = 'active' WHERE id = ?", [d.id], conn);
    await query(
      "UPDATE driver_profiles SET approval_status = 'approved', approval_reason = ?, reviewed_by = ?, reviewed_at = NOW() WHERE user_id = ?",
      [req.body.reason || null, req.user.id, d.id], conn);
    await notifyUser(d.id, 'driver_approved', 'Driver account approved',
      'Your NaicGo driver account was approved. You can now use the driver dashboard.', '/driver/dashboard', conn);
  });
  await audit(req, 'driver.approved', 'user', d.id, { reason: req.body.reason || null });
  ok(res, { id: d.id, approval_status: 'approved' });
});

exports.rejectDriver = asyncHandler(async (req, res) => {
  const d = await loadDriver(req.params.id);
  const reason = (req.body.reason || '').trim();
  if (!reason) throw new ApiError(422, 'A reason is required when rejecting an application.', [{ field: 'reason', message: 'Enter a reason.' }]);
  await transaction(async (conn) => {
    await query("UPDATE users SET status = 'rejected', session_version = session_version + 1 WHERE id = ?", [d.id], conn);
    await query(
      "UPDATE driver_profiles SET approval_status = 'rejected', approval_reason = ?, reviewed_by = ?, reviewed_at = NOW() WHERE user_id = ?",
      [reason, req.user.id, d.id], conn);
    await query("UPDATE vehicle_assignments SET is_active = 0, end_date = COALESCE(end_date, CURRENT_DATE) WHERE driver_id = ? AND is_active = 1", [d.id], conn);
    await notifyUser(d.id, 'driver_rejected', 'Driver application not approved', `Reason: ${reason}`, null, conn);
  });
  await audit(req, 'driver.rejected', 'user', d.id, { reason });
  ok(res, { id: d.id, approval_status: 'rejected' });
});

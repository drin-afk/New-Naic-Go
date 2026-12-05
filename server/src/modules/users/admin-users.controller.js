const { query } = require('../../config/db');
const { ApiError, asyncHandler, ok, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');

/* ================================= Users ================================= */

exports.listUsers = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 25);
  const where = ['1=1'];
  const params = [];
  if (req.query.role) { where.push('u.role = ?'); params.push(req.query.role); }
  if (req.query.status) { where.push('u.status = ?'); params.push(req.query.status); }
  if (req.query.q) { const l = likeTerm(req.query.q); where.push("(u.full_name ILIKE ? OR u.username ILIKE ? OR u.email ILIKE ?)"); params.push(l, l, l); }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM users u WHERE ${where.join(' AND ')}`, params);
  const rows = await query(
    `SELECT u.id, u.username, u.email, u.full_name, u.role, u.status, u.email_verified_at, u.last_login_at, u.created_at
       FROM users u WHERE ${where.join(' AND ')} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows, pageMeta(page, pageSize, total));
});

exports.setUserStatus = asyncHandler(async (req, res) => {
  const [u] = await query(
    'SELECT u.id, u.role, u.status, dp.approval_status FROM users u LEFT JOIN driver_profiles dp ON dp.user_id = u.id WHERE u.id = ?',
    [req.params.id]);
  if (!u) throw ApiError.notFound('User not found.');
  if (u.id === req.user.id) throw ApiError.badRequest('You cannot change the status of your own account.');
  if (u.role === 'admin') throw ApiError.forbidden('Administrator accounts are managed with the server-side admin script.');
  const { status, reason } = req.body;
  if (u.role === 'driver' && status === 'active' && u.approval_status !== 'approved') {
    throw ApiError.badRequest('Approve the driver application instead of activating the account directly.');
  }
  await query('UPDATE users SET status = ?, session_version = session_version + 1 WHERE id = ?', [status, u.id]);
  if (status !== 'active' && u.role === 'driver') {
    await query("UPDATE vehicle_assignments SET is_active = 0, end_date = COALESCE(end_date, CURRENT_DATE) WHERE driver_id = ? AND is_active = 1", [u.id]);
  }
  await audit(req, status === 'suspended' ? 'user.suspended' : status === 'active' ? 'user.activated' : 'user.deactivated',
    'user', u.id, { from: u.status, to: status, reason: reason || null });
  ok(res, { id: u.id, status });
});

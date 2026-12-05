const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, paginate, pageMeta } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { notifyUser } = require('../../shared/utils/notify');

/* ======================== Driver information updates ===================== */

exports.listUpdateRequests = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ['1=1'];
  const params = [];
  if (req.query.status) { where.push('r.status = ?'); params.push(req.query.status); }
  if (req.query.entity_type) { where.push('r.entity_type = ?'); params.push(req.query.entity_type); }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM driver_update_requests r WHERE ${where.join(' AND ')}`, params);
  const rows = await query(
    `SELECT r.*, d.full_name AS driver_name, rv.full_name AS reviewer_name
       FROM driver_update_requests r JOIN users d ON d.id = r.driver_id LEFT JOIN users rv ON rv.id = r.reviewer_id
      WHERE ${where.join(' AND ')}
      ORDER BY CASE r.status WHEN 'pending' THEN 1 WHEN 'correction_requested' THEN 2 WHEN 'approved' THEN 3 WHEN 'rejected' THEN 4 ELSE 0 END, r.created_at DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]);
  ok(res, rows, pageMeta(page, pageSize, total));
});

/**
 * Review a driver's proposed change. Approval records the decision; the administrator then applies
 * the verified change through the normal management screens (so every published value is entered
 * and audited by an administrator, never copied automatically from a driver's free text).
 */
exports.reviewUpdateRequest = asyncHandler(async (req, res) => {
  const [r] = await query('SELECT * FROM driver_update_requests WHERE id = ?', [req.params.id]);
  if (!r) throw ApiError.notFound('Update request not found.');
  if (['approved', 'rejected'].includes(r.status)) throw ApiError.badRequest('This request has already been decided.');
  const { status, review_notes } = req.body;
  if (status !== 'approved' && !review_notes) {
    throw new ApiError(422, 'Please explain the decision.', [{ field: 'review_notes', message: 'Notes are required for rejections and correction requests.' }]);
  }
  await transaction(async (conn) => {
    await query('UPDATE driver_update_requests SET status = ?, review_notes = ?, reviewer_id = ?, reviewed_at = NOW() WHERE id = ?',
      [status, review_notes || null, req.user.id, r.id], conn);
    const label = { approved: 'approved', rejected: 'rejected', correction_requested: 'returned for correction' }[status];
    await notifyUser(r.driver_id, 'update_request_decision', `Update request ${label}`,
      `Your request "${r.title}" was ${label}.${review_notes ? ' Notes: ' + review_notes : ''}`, '/driver/update-requests', conn);
  });
  await audit(req, 'update_request.reviewed', 'driver_update_request', r.id, { decision: status });
  ok(res, { id: r.id, status });
});

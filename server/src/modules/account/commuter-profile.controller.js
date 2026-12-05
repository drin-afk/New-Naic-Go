const { query, transaction } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');

/* ------------------------------- Profile -------------------------------- */

exports.getProfile = asyncHandler(async (req, res) => {
  const [p] = await query(
    `SELECT u.id, u.username, u.email, u.full_name, u.email_verified_at, u.created_at, u.last_login_at,
            cp.contact_number, cp.preferred_contact
       FROM users u LEFT JOIN commuter_profiles cp ON cp.user_id = u.id WHERE u.id = ?`, [req.user.id]);
  const [stats] = await query(
    `SELECT COUNT(*) AS total,
            SUM((status IN ('submitted','under_review','info_requested'))::integer) AS open,
            SUM((status IN ('resolved','closed','rejected'))::integer) AS closed
       FROM driver_reports WHERE commuter_id = ?`, [req.user.id]);
  ok(res, { ...p, email_verified: Boolean(p.email_verified_at), report_stats: { total: stats.total, open: Number(stats.open || 0), closed: Number(stats.closed || 0) } });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const { full_name, contact_number, preferred_contact } = req.body;
  await transaction(async (conn) => {
    if (full_name) await query('UPDATE users SET full_name = ? WHERE id = ?', [full_name, req.user.id], conn);
    await query(
      `INSERT INTO commuter_profiles (user_id, contact_number, preferred_contact) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET contact_number = EXCLUDED.contact_number, preferred_contact = EXCLUDED.preferred_contact`,
      [req.user.id, contact_number || null, preferred_contact || 'email'], conn);
  });
  ok(res, { message: 'Profile updated.' });
});

const { query, transaction } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');

exports.getProfile = asyncHandler(async (req, res) => {
  const [p] = await query(
    `SELECT u.id, u.username, u.email, u.full_name, u.status, u.email_verified_at, u.created_at,
            dp.contact_number, dp.operator_name, dp.association_name, dp.vehicle_details, dp.approval_status,
            dp.approval_reason, dp.reviewed_at, vt.code AS vehicle_type, vt.name AS vehicle_type_name
       FROM users u JOIN driver_profiles dp ON dp.user_id = u.id JOIN vehicle_types vt ON vt.id = dp.vehicle_type_id
      WHERE u.id = ?`, [req.user.id]);
  ok(res, { ...p, email_verified: Boolean(p.email_verified_at) });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const { full_name, contact_number, operator_name, association_name } = req.body;
  await transaction(async (conn) => {
    if (full_name) await query('UPDATE users SET full_name = ? WHERE id = ?', [full_name, req.user.id], conn);
    await query(
      'UPDATE driver_profiles SET contact_number = ?, operator_name = ?, association_name = ? WHERE user_id = ?',
      [contact_number || null, operator_name || null, association_name || null, req.user.id], conn);
  });
  await audit(req, 'driver.profile_updated', 'user', req.user.id);
  ok(res, { message: 'Profile updated.' });
});

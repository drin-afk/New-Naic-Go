const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');

const { ASSIGNMENT_SQL } = require('./assignment-access');
const { municipalDate } = require('../../shared/utils/publication');
const { effectiveAssignment } = require('./assignment-policy');

exports.assignments = asyncHandler(async (req, res) => {
  const rows = await query(`${ASSIGNMENT_SQL} ORDER BY va.is_active DESC, va.start_date DESC`, [req.user.id]);
  const today=municipalDate();
  ok(res, rows.map((r) => ({ ...r, is_active: Boolean(r.is_active),
    is_effective:effectiveAssignment(r,today) && r.vehicle_status==='active',
    assignment_state:!r.is_active?'Ended':r.start_date>today?'Upcoming':r.end_date && r.end_date<today?'Expired':'Current' })));
});

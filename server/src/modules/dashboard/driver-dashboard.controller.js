const env = require('../../config/env');
const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');

const { ASSIGNMENT_SQL } = require('../assignments/assignment-access');
const { effectiveAssignmentSql, eligibleDriverSql } = require('../assignments/assignment-policy');

exports.dashboard = asyncHandler(async (req, res) => {
  const [assignments, latest, [pending], [unread], recentDecisions] = await Promise.all([
    query(`${ASSIGNMENT_SQL} AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()} AND v.status='active' AND vt.is_active=1 ORDER BY va.start_date DESC,va.id DESC`, [req.user.id]),
    query(
      `SELECT var.id, var.vehicle_id, var.status, var.operational_state, var.note, var.reported_at, v.identifier AS vehicle_identifier,
              t.name AS terminal_name, TRUNC(EXTRACT(EPOCH FROM (NOW() - var.reported_at)) / 60)::integer AS minutes_ago, EXTRACT(EPOCH FROM (NOW()-var.last_seen_at)) AS seen_seconds
         FROM vehicle_availability_reports var
         JOIN vehicles v ON v.id = var.vehicle_id
         LEFT JOIN terminals t ON t.id = var.terminal_id
        WHERE var.driver_id = ? ORDER BY var.id DESC LIMIT 5`, [req.user.id]),
    query("SELECT COUNT(*) AS n FROM driver_update_requests WHERE driver_id = ? AND status = 'pending'", [req.user.id]),
    query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]),
    query(
      `SELECT id, title, status, review_notes, reviewed_at FROM driver_update_requests
        WHERE driver_id = ? AND status <> 'pending' ORDER BY reviewed_at DESC LIMIT 5`, [req.user.id]),
  ]);
  ok(res, {
    assignments,
    latest_reports: latest.map((r) => ({ ...r, is_fresh: r.minutes_ago>=0 && (r.seen_seconds==null?r.minutes_ago < env.availabilityFreshMinutes:r.seen_seconds>=0 && r.seen_seconds<150) })),
    pending_update_requests: pending.n,
    unread_notifications: unread.n,
    recent_decisions: recentDecisions,
    fresh_window_minutes: env.availabilityFreshMinutes,
  });
});

const env = require('../../config/env');
const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');

const { CATEGORY_LABELS } = require('../complaints/complaint.constants');

const STATUS_LABELS = {
  submitted: 'Submitted', under_review: 'Under Review', info_requested: 'Additional Information Requested',
  resolved: 'Resolved', closed: 'Closed', rejected: 'Rejected',
};

/* ============================ Dashboard metrics ========================== */

exports.dashboard = asyncHandler(async (req, res) => {
  const [[m], byStatus, byCategory, recentReports, pendingDrivers] = await Promise.all([
    query(`SELECT
      (SELECT COUNT(*) FROM terminals WHERE status <> 'archived') AS terminals,
      (SELECT COUNT(*) FROM routes WHERE status <> 'archived') AS routes,
      (SELECT COUNT(*) FROM users WHERE role = 'commuter') AS commuters,
      (SELECT COUNT(*) FROM users WHERE role = 'driver') AS drivers,
      (SELECT COUNT(*) FROM vehicles WHERE status <> 'archived') AS vehicles,
      (SELECT COUNT(*) FROM driver_profiles WHERE approval_status = 'pending') AS pending_drivers,
      (SELECT COUNT(*) FROM driver_update_requests WHERE status = 'pending') AS pending_updates,
      (SELECT COUNT(*) FROM vehicle_availability_reports WHERE reported_at >= (NOW() - (? * INTERVAL '1 minute'))) AS fresh_availability_reports,
      (SELECT COUNT(DISTINCT vehicle_id) FROM vehicle_availability_reports WHERE reported_at >= (NOW() - INTERVAL '24 hour')) AS vehicles_reported_24h,
      (SELECT COUNT(*) FROM driver_reports WHERE status IN ('submitted','under_review','info_requested')) AS pending_complaints,
      (SELECT COUNT(*) FROM road_obstruction_reports WHERE resolution_status = 'active') AS active_obstructions,
      (SELECT COUNT(*) FROM road_obstruction_reports WHERE verification_status = 'pending') AS pending_obstructions,
      (SELECT COUNT(*) FROM terminals WHERE is_demo = 1) + (SELECT COUNT(*) FROM routes WHERE is_demo = 1) AS demo_records`,
    [env.availabilityFreshMinutes]),
    query('SELECT status, COUNT(*) AS n FROM driver_reports GROUP BY status'),
    query('SELECT category, COUNT(*) AS n FROM driver_reports GROUP BY category ORDER BY n DESC'),
    query(`SELECT id, reference_no, category, status, created_at FROM driver_reports ORDER BY created_at DESC LIMIT 5`),
    query(`SELECT u.id, u.full_name, vt.code AS vehicle_type, u.created_at FROM users u JOIN driver_profiles dp ON dp.user_id = u.id
            JOIN vehicle_types vt ON vt.id = dp.vehicle_type_id WHERE dp.approval_status = 'pending' ORDER BY u.created_at LIMIT 5`),
  ]);
  ok(res, {
    metrics: m,
    complaints_by_status: byStatus.map((r) => ({ ...r, label: STATUS_LABELS[r.status] })),
    complaints_by_category: byCategory.map((r) => ({ ...r, label: CATEGORY_LABELS[r.category] })),
    recent_reports: recentReports.map((r) => ({ ...r, category_label: CATEGORY_LABELS[r.category] })),
    pending_drivers: pendingDrivers,
    fresh_window_minutes: env.availabilityFreshMinutes,
  });
});

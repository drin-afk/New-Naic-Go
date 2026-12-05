const { query } = require('../../config/db');
const { ApiError, asyncHandler, ok } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');

/* ========================= Reports, analytics, CSV ======================= */

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows) => {
  if (!rows.length) return 'No records\n';
  const cols = Object.keys(rows[0]);
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
};

const REPORTS = {
  terminals: {
    title: 'Terminals',
    sql: `SELECT t.id, t.name, t.barangay, t.address, t.latitude, t.longitude, t.status, t.verification_status, t.verified_at,
                 CASE WHEN t.is_demo <> 0 THEN 'yes' ELSE 'no' END AS demo_record, t.created_at, t.updated_at
            FROM terminals t WHERE t.created_at >= ? AND t.created_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY t.name`,
  },
  routes: {
    title: 'Routes',
    sql: `SELECT r.id, r.code, r.name, vt.name AS vehicle_type, r.origin, r.destination, r.distance_km, r.status,
                 r.verification_status, r.verified_at, CASE WHEN r.is_demo <> 0 THEN 'yes' ELSE 'no' END AS demo_record,
                 (SELECT COUNT(*) FROM route_stops s WHERE s.route_id = r.id) AS stops, r.updated_at
            FROM routes r JOIN vehicle_types vt ON vt.id = r.vehicle_type_id
           WHERE r.created_at >= ? AND r.created_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY r.code`,
  },
  categories: {
    title: 'Transportation categories',
    sql: `SELECT vt.name AS vehicle_type,
                 (SELECT COUNT(*) FROM routes r WHERE r.vehicle_type_id = vt.id AND r.status = 'active') AS active_routes,
                 (SELECT COUNT(*) FROM vehicles v WHERE v.vehicle_type_id = vt.id AND v.status = 'active') AS active_vehicles,
                 (SELECT COUNT(*) FROM driver_profiles dp WHERE dp.vehicle_type_id = vt.id AND dp.approval_status = 'approved') AS approved_drivers,
                 (SELECT COUNT(*) FROM driver_reports d WHERE d.vehicle_type_id = vt.id AND d.created_at >= ? AND d.created_at < (CAST(? AS timestamp) + INTERVAL '1 day')) AS complaints_in_period
            FROM vehicle_types vt ORDER BY vt.id`,
  },
  driver_registrations: {
    title: 'Driver registrations',
    sql: `SELECT u.id, u.full_name, u.username, vt.name AS vehicle_type, dp.association_name, dp.approval_status,
                 dp.approval_reason, u.status AS account_status, u.created_at AS registered_at, dp.reviewed_at
            FROM users u JOIN driver_profiles dp ON dp.user_id = u.id JOIN vehicle_types vt ON vt.id = dp.vehicle_type_id
           WHERE u.created_at >= ? AND u.created_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY u.created_at DESC`,
  },
  availability: {
    title: 'Vehicle availability submissions',
    sql: `SELECT var.id, v.identifier AS vehicle, vt.name AS vehicle_type, var.status, t.name AS terminal, var.note,
                 u.full_name AS reported_by, var.reported_at
            FROM vehicle_availability_reports var JOIN vehicles v ON v.id = var.vehicle_id
            JOIN vehicle_types vt ON vt.id = v.vehicle_type_id JOIN users u ON u.id = var.driver_id
            LEFT JOIN terminals t ON t.id = var.terminal_id
           WHERE var.reported_at >= ? AND var.reported_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY var.reported_at DESC`,
  },
  fare_changes: {
    title: 'Fare changes',
    sql: `SELECT f.id, r.code AS route, f.passenger_category, f.fare_type, f.amount_min, f.amount_max, f.effective_date,
                 CASE WHEN f.is_current <> 0 THEN 'current' ELSE 'historical' END AS state, f.verification_status, f.verified_at, f.source,
                 u.full_name AS entered_by, f.created_at, f.updated_at
            FROM fares f JOIN routes r ON r.id = f.route_id LEFT JOIN users u ON u.id = f.created_by
           WHERE f.updated_at >= ? AND f.updated_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY r.code, f.created_at DESC`,
  },
  complaints: {
    title: 'Passenger complaints (no personal data)',
    sql: `SELECT d.reference_no, vt.name AS vehicle_type, d.category, d.status, d.incident_date, r.code AS route,
                 t.name AS terminal, d.created_at AS submitted_at, d.updated_at AS last_update
            FROM driver_reports d JOIN vehicle_types vt ON vt.id = d.vehicle_type_id
            LEFT JOIN routes r ON r.id = d.route_id LEFT JOIN terminals t ON t.id = d.terminal_id
           WHERE d.created_at >= ? AND d.created_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY d.created_at DESC`,
  },
  obstructions: {
    title: 'Road obstruction reports',
    sql: `SELECT o.id, o.title, o.location_description, r.code AS affected_route, o.verification_status, o.resolution_status,
                 CASE WHEN o.is_published <> 0 THEN 'yes' ELSE 'no' END AS published, o.reported_at, o.updated_at
            FROM road_obstruction_reports o LEFT JOIN routes r ON r.id = o.affected_route_id
           WHERE o.reported_at >= ? AND o.reported_at < (CAST(? AS timestamp) + INTERVAL '1 day') ORDER BY o.reported_at DESC`,
  },
};

function dateRange(req) {
  const { calendarDate } = require('../../shared/validation/dates');
  const { municipalDate } = require('../../shared/utils/publication');
  const to = req.query.to === undefined ? municipalDate() : req.query.to;
  const from = req.query.from === undefined ? '2000-01-01' : req.query.from;
  const errors = ['from','to'].filter(key => !calendarDate(key === 'from' ? from : to)).map(field => ({ field, message:'Use a real calendar date (YYYY-MM-DD).' }));
  if (!errors.length && from > to) errors.push({ field:'to', message:'End date must be on or after start date.' });
  if (errors.length) throw ApiError.badRequest('Please correct the report date range.', errors);
  return { from, to };
}

exports.listReportTypes = asyncHandler(async (req, res) => {
  ok(res, Object.entries(REPORTS).map(([key, r]) => ({ key, title: r.title })));
});

exports.runReport = asyncHandler(async (req, res) => {
  const def = REPORTS[req.params.type];
  if (!def) throw ApiError.notFound('Unknown report.');
  const { from, to } = dateRange(req);
  const rows = await query(def.sql, [from, to]);
  if (req.query.format === 'csv') {
    await audit(req, 'report.exported', 'report', null, { type: req.params.type, from, to, rows: rows.length });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="naicgo-${req.params.type}-${from}-to-${to}.csv"`);
    return res.send('﻿' + `# NaicGo ${def.title} | ${from} to ${to} | Database records only - not independently verified real-world counts\n` + toCsv(rows));
  }
  ok(res, { title: def.title, from, to, rows, note: 'Counts reflect records stored in NaicGo, not independently verified real-world totals.' });
});

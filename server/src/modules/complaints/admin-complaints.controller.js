const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { notifyUser } = require('../../shared/utils/notify');
const evidence = require('../../shared/utils/evidence');
const { CATEGORY_LABELS } = require('./complaint.constants');

const STATUS_LABELS = {
  submitted: 'Submitted', under_review: 'Under Review', info_requested: 'Additional Information Requested',
  resolved: 'Resolved', closed: 'Closed', rejected: 'Rejected',
};
const TRANSITIONS = {
  submitted: ['under_review', 'info_requested', 'rejected', 'closed'],
  under_review: ['info_requested', 'resolved', 'rejected', 'closed'],
  info_requested: ['under_review', 'resolved', 'rejected', 'closed'],
  resolved: ['closed', 'under_review'],
  closed: ['under_review'],
  rejected: ['under_review'],
};

/* =========================== Passenger reports =========================== */

exports.listReports = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ['1=1'];
  const params = [];
  if (req.query.status) { where.push('d.status = ?'); params.push(req.query.status); }
  if (req.query.category) { where.push('d.category = ?'); params.push(req.query.category); }
  if (req.query.type) { where.push('vt.code = ?'); params.push(req.query.type); }
  if (req.query.assigned === 'me') { where.push('d.assigned_admin_id = ?'); params.push(req.user.id); }
  if (req.query.assigned === 'none') where.push('d.assigned_admin_id IS NULL');
  if (req.query.from) { where.push('d.created_at >= ?'); params.push(req.query.from); }
  if (req.query.to) { where.push("d.created_at < (CAST(? AS timestamp) + INTERVAL '1 day')"); params.push(req.query.to); }
  if (req.query.q) {
    const l = likeTerm(req.query.q);
    where.push("(d.reference_no ILIKE ? OR d.vehicle_identifier ILIKE ? OR d.driver_identifier ILIKE ? OR d.description ILIKE ?)");
    params.push(l, l, l, l);
  }
  const base = `FROM driver_reports d JOIN vehicle_types vt ON vt.id = d.vehicle_type_id
                LEFT JOIN routes r ON r.id = d.route_id LEFT JOIN terminals t ON t.id = d.terminal_id
                LEFT JOIN users a ON a.id = d.assigned_admin_id WHERE ${where.join(' AND ')}`;
  const [{ total }] = await query(`SELECT COUNT(*) AS total ${base}`, params);
  const rows = await query(
    `SELECT d.id, d.reference_no, d.incident_date, d.category, d.status, d.vehicle_identifier, d.created_at, d.updated_at,
            vt.code AS vehicle_type, r.code AS route_code, t.name AS terminal_name, a.full_name AS assigned_admin
       ${base} ORDER BY CASE d.status WHEN 'submitted' THEN 1 WHEN 'info_requested' THEN 2 WHEN 'under_review' THEN 3 WHEN 'resolved' THEN 4 WHEN 'rejected' THEN 5 WHEN 'closed' THEN 6 ELSE 0 END, d.created_at DESC
      LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows.map((r) => ({ ...r, category_label: CATEGORY_LABELS[r.category], status_label: STATUS_LABELS[r.status] })),
    pageMeta(page, pageSize, total));
});

async function loadReport(id) {
  const [d] = await query(
    `SELECT d.*, vt.code AS vehicle_type, r.code AS route_code, r.name AS route_name, t.name AS terminal_name,
            v.identifier AS linked_vehicle_identifier, dr.full_name AS linked_driver_name,
            c.full_name AS commuter_name, c.email AS commuter_email, cp.contact_number AS commuter_contact,
            a.full_name AS assigned_admin
       FROM driver_reports d
       JOIN vehicle_types vt ON vt.id = d.vehicle_type_id
       JOIN users c ON c.id = d.commuter_id
       LEFT JOIN commuter_profiles cp ON cp.user_id = c.id
       LEFT JOIN routes r ON r.id = d.route_id
       LEFT JOIN terminals t ON t.id = d.terminal_id
       LEFT JOIN vehicles v ON v.id = d.vehicle_id
       LEFT JOIN users dr ON dr.id = d.driver_id
       LEFT JOIN users a ON a.id = d.assigned_admin_id
      WHERE d.id = ?`, [id]);
  if (!d) throw ApiError.notFound('Report not found.');
  return d;
}

exports.getReport = asyncHandler(async (req, res) => {
  const d = await loadReport(req.params.id);
  const [history, files, related] = await Promise.all([
    query(`SELECT h.*, u.full_name AS actor_name, u.role AS actor_role FROM driver_report_history h
             LEFT JOIN users u ON u.id = h.actor_id WHERE h.report_id = ? ORDER BY h.created_at, h.id`, [d.id]),
    query('SELECT id, original_name, mime_type, size_bytes, created_at FROM driver_report_evidence WHERE report_id = ?', [d.id]),
    // Other reports mentioning the same vehicle — context for reviewers, not proof of wrongdoing.
    d.vehicle_identifier || d.vehicle_id
      ? query(`SELECT id, reference_no, category, status, created_at FROM driver_reports
                WHERE id <> ? AND ((CAST(? AS bigint) IS NOT NULL AND vehicle_id = ?) OR (CAST(? AS text) IS NOT NULL AND vehicle_identifier = ?))
                ORDER BY created_at DESC LIMIT 10`,
        [d.id, d.vehicle_id, d.vehicle_id, d.vehicle_identifier, d.vehicle_identifier])
      : Promise.resolve([]),
  ]);
  await audit(req, 'complaint.viewed', 'driver_report', d.id);
  ok(res, {
    ...d,
    category_label: CATEGORY_LABELS[d.category],
    status_label: STATUS_LABELS[d.status],
    allowed_transitions: TRANSITIONS[d.status],
    history,
    evidence: files,
    related_reports: related.map((r) => ({ ...r, category_label: CATEGORY_LABELS[r.category] })),
  });
});

exports.updateReport = asyncHandler(async (req, res) => {
  const d = await loadReport(req.params.id);
  const b = req.body;
  const sets = [];
  const vals = [];
  const historyRows = [];
  let notifyMsg = null;

  if (b.status && b.status !== d.status) {
    if (!TRANSITIONS[d.status].includes(b.status)) {
      throw ApiError.badRequest(`A report cannot move from "${STATUS_LABELS[d.status]}" to "${STATUS_LABELS[b.status]}".`);
    }
    if (b.status === 'rejected' && !b.rejection_reason) throw new ApiError(422, 'A documented reason is required to reject a report.', [{ field: 'rejection_reason', message: 'Enter the reason.' }]);
    if (b.status === 'resolved' && !(b.resolution_summary || d.resolution_summary)) throw new ApiError(422, 'Add a resolution summary before resolving.', [{ field: 'resolution_summary', message: 'Enter the outcome.' }]);
    if (b.status === 'info_requested' && !b.public_note) throw new ApiError(422, 'Tell the commuter what information is needed.', [{ field: 'public_note', message: 'Enter the request for the commuter.' }]);
    sets.push('status = ?'); vals.push(b.status);
    historyRows.push({ action: 'status_changed', from: d.status, to: b.status, note: b.public_note || (b.status === 'rejected' ? b.rejection_reason : null), internal: 0 });
    notifyMsg = `Your report ${d.reference_no} is now "${STATUS_LABELS[b.status]}".${b.public_note ? ' ' + b.public_note : ''}`;
  } else if (b.public_note) {
    historyRows.push({ action: 'update_to_commuter', note: b.public_note, internal: 0 });
    notifyMsg = `There is an update on your report ${d.reference_no}: ${b.public_note}`;
  }

  for (const key of ['resolution_summary', 'rejection_reason', 'driver_response']) {
    if (b[key] !== undefined && b[key] !== d[key]) { sets.push(`${key} = ?`); vals.push(b[key] || null); }
  }
  if (b.admin_notes) {
    // Private investigation notes are appended (never overwritten) to preserve the record.
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const appended = `${d.admin_notes ? d.admin_notes + '\n\n' : ''}[${stamp}] ${req.user.full_name}: ${b.admin_notes}`;
    sets.push('admin_notes = ?'); vals.push(appended);
    historyRows.push({ action: 'internal_note', note: b.admin_notes, internal: 1 });
  }
  if (b.driver_response !== undefined && b.driver_response !== d.driver_response && b.driver_response) {
    historyRows.push({ action: 'driver_response_recorded', note: 'Driver response recorded by administrator.', internal: 1 });
  }
  if (b.assigned_admin_id !== undefined && b.assigned_admin_id !== d.assigned_admin_id) {
    if (b.assigned_admin_id) {
      const [a] = await query("SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'", [b.assigned_admin_id]);
      if (!a) throw ApiError.badRequest('Assigned administrator not found.');
    }
    sets.push('assigned_admin_id = ?'); vals.push(b.assigned_admin_id || null);
    historyRows.push({ action: 'assigned', note: b.assigned_admin_id ? `Assigned to administrator #${b.assigned_admin_id}` : 'Unassigned', internal: 1 });
  }
  if (b.vehicle_id !== undefined && b.vehicle_id !== d.vehicle_id) {
    if (b.vehicle_id && !(await query('SELECT id FROM vehicles WHERE id = ?', [b.vehicle_id])).length) throw ApiError.badRequest('Vehicle not found.');
    sets.push('vehicle_id = ?'); vals.push(b.vehicle_id || null);
    historyRows.push({ action: 'vehicle_associated', note: b.vehicle_id ? `Associated with vehicle #${b.vehicle_id}` : 'Vehicle association removed', internal: 1 });
  }
  if (b.driver_id !== undefined && b.driver_id !== d.driver_id) {
    if (b.driver_id && !(await query("SELECT id FROM users WHERE id = ? AND role = 'driver'", [b.driver_id])).length) throw ApiError.badRequest('Driver not found.');
    sets.push('driver_id = ?'); vals.push(b.driver_id || null);
    historyRows.push({ action: 'driver_associated', note: b.driver_id ? `Associated with driver #${b.driver_id} (verified by administrator)` : 'Driver association removed', internal: 1 });
  }
  if (!sets.length && !historyRows.length) throw ApiError.badRequest('No changes to save.');

  await transaction(async (conn) => {
    if (sets.length) await query(`UPDATE driver_reports SET ${sets.join(', ')} WHERE id = ?`, [...vals, d.id], conn);
    for (const h of historyRows) {
      await query(
        `INSERT INTO driver_report_history (report_id, actor_id, action, from_status, to_status, note, is_internal)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`, [d.id, req.user.id, h.action, h.from || null, h.to || null, h.note || null, h.internal], conn);
    }
    if (notifyMsg) await notifyUser(d.commuter_id, 'report_update', 'Report update', notifyMsg, `/commuter/reports/${d.id}`, conn);
  });
  await audit(req, b.status && b.status !== d.status ? 'complaint.status_changed' : 'complaint.updated', 'driver_report', d.id,
    { from: d.status, to: b.status || d.status, fields: Object.keys(b).filter((k) => k !== 'admin_notes') });
  ok(res, { id: d.id });
});

exports.downloadEvidence = asyncHandler(async (req, res) => {
  const [row] = await query('SELECT * FROM driver_report_evidence WHERE id = ? AND report_id = ?', [req.params.fileId, req.params.id]);
  if (!row) throw ApiError.notFound('File not found.');
  await audit(req, 'complaint.evidence_viewed', 'driver_report', Number(req.params.id), { file_id: row.id });
  await evidence.send(res, row);
});

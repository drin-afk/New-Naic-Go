const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, created } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { notifyAdmins } = require('../../shared/utils/notify');

const { assertAssigned } = require('../assignments/assignment-access');

exports.createUpdateRequest = asyncHandler(async (req, res) => {
  const { entity_type, entity_id, title, proposed_changes, reason } = req.body;
  // For fare requests, entity_id identifies the ROUTE whose fare should change.
  const tables = { route: 'routes', fare: 'routes', terminal: 'terminals', vehicle: 'vehicles' };
  if (entity_id && tables[entity_type]) {
    const exists = await query(`SELECT id FROM ${tables[entity_type]} WHERE id = ?`, [entity_id]);
    if (!exists.length) throw ApiError.badRequest('The selected record does not exist.');
  }
  if (entity_type === 'vehicle' && entity_id) await assertAssigned(req.user.id, entity_id);
  const id = await transaction(async (conn) => {
    const r = await query(
      `INSERT INTO driver_update_requests (driver_id, entity_type, entity_id, title, proposed_changes, reason)
       VALUES (?, ?, ?, ?, ?, ?) RETURNING id`, [req.user.id, entity_type, entity_id || null, title, proposed_changes, reason || null], conn);
    await notifyAdmins('update_request', 'New information update request',
      `${req.user.full_name} proposed a ${entity_type} update: "${title}".`, '/admin/update-requests', conn);
    return r.insertId;
  });
  await audit(req, 'driver.update_request_submitted', 'driver_update_request', id, { entity_type, entity_id });
  created(res, { id, status: 'pending', message: 'Your update request was submitted for administrator review.' });
});

exports.listUpdateRequests = asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT id, entity_type, entity_id, title, proposed_changes, reason, status, review_notes, reviewed_at, created_at
       FROM driver_update_requests WHERE driver_id = ? ORDER BY created_at DESC LIMIT 100`, [req.user.id]);
  ok(res, rows);
});

/** Small option lists for driver forms (routes / terminals / fares for update requests). */

exports.options = asyncHandler(async (req, res) => {
  const [routes, terminals] = await Promise.all([
    query("SELECT id, code, name FROM routes WHERE status = 'active' ORDER BY code"),
    query("SELECT id, name FROM terminals WHERE status = 'active' ORDER BY name"),
  ]);
  ok(res, { routes, terminals });
});

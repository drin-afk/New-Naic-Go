const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { body, reqText, optText, optDate } = require('../../shared/validation/rules');
const { getOr404 } = require('../../shared/utils/records');
const identity = (name) => name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

exports.operatorValidators = [reqText('name', 'Operator name', 150, 3), optText('address', 255),
  optText('acronym', 60), optText('service_area', 500), optText('contact_info', 500),
  body('organization_type').optional().isIn(['operator','cooperative','toda']),
  body('status').optional().isIn(['active','inactive']), body('verification_status').optional().isIn(['unverified','verified']),
  optText('verification_source', 5000), optText('notes', 5000), optDate('verified_at'),
  body('source_url').optional({ values: 'falsy' }).isLength({ max: 1000 }).isURL({ protocols: ['http','https'], require_protocol: true }),
  body('vehicle_type_ids').optional().isArray({ max: 3 }), body('vehicle_type_ids.*').isInt({ min: 1 }).toInt()];

exports.listOperators = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ['1=1']; const params = [];
  if (req.query.q) { where.push("(o.name ILIKE ? OR o.address ILIKE ? OR o.acronym ILIKE ?)"); const q = likeTerm(req.query.q); params.push(q, q, q); }
  if (['active','inactive'].includes(req.query.status)) { where.push('o.status=?'); params.push(req.query.status); }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM transport_operators o WHERE ${where.join(' AND ')}`, params);
  const rows = await query(`SELECT o.*,
    (SELECT STRING_AGG(v.vehicle_type_id::text, ',') FROM operator_vehicle_types v WHERE v.operator_id=o.id) AS vehicle_type_ids,
    (SELECT STRING_AGG(t.name::text, '; ') FROM terminal_operators x JOIN terminals t ON t.id=x.terminal_id WHERE x.operator_id=o.id) AS terminal_names,
    (SELECT STRING_AGG(r.name::text, '; ') FROM routes r WHERE r.operator_id=o.id AND r.status <> 'archived') AS route_names
    FROM transport_operators o WHERE ${where.join(' AND ')} ORDER BY o.name LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows.map((row) => ({ ...row, vehicle_type_ids: row.vehicle_type_ids ? row.vehicle_type_ids.split(',').map(Number) : [] })), pageMeta(page, pageSize, total));
});

async function saveOperator(req, before) {
  const b = { ...before, ...req.body };
  const status = b.status || 'inactive'; const verification = b.verification_status || 'unverified';
  if (verification === 'verified' && (!b.verification_source || b.verification_source.trim().length < 3 || !b.verified_at || b.verified_at > new Date().toISOString().slice(0, 10))) {
    throw new ApiError(422, 'Verified operators need a documented source and valid verification date.');
  }
  const [duplicate] = await query('SELECT id FROM transport_operators WHERE identity_key=? AND id<>?', [identity(b.name), before?.id || 0]);
  if (duplicate) throw new ApiError(409, 'This transport operator already exists.');
  return transaction(async (conn) => {
    const fields = ['name','identity_key','address','status','verification_status','verification_source','source_url','notes','verified_at','verified_by','organization_type','acronym','service_area','contact_info'];
    const values = [b.name, identity(b.name), b.address || null, status, verification, b.verification_source || null, b.source_url || null, b.notes || null,
      verification === 'verified' ? b.verified_at : null, verification === 'verified' ? req.user.id : null, b.organization_type || 'operator', b.acronym || null, b.service_area || null, b.contact_info || null];
    let id = before?.id;
    if (id) await query(`UPDATE transport_operators SET ${fields.map((key) => `${key}=?`).join(',')} WHERE id=?`, [...values, id], conn);
    else id = (await query(`INSERT INTO transport_operators (${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')}) RETURNING id`, values, conn)).insertId;
    if (req.body.vehicle_type_ids) {
      const ids = [...new Set(req.body.vehicle_type_ids)];
      if (ids.length) {
        const types = await query("SELECT id FROM vehicle_types WHERE id IN (?) AND code IN ('bus','jeepney','tricycle')", [ids], conn);
        if (types.length !== ids.length) throw ApiError.badRequest('Unsupported vehicle category.');
      }
      await query('DELETE FROM operator_vehicle_types WHERE operator_id=?', [id], conn);
      for (const type of ids) await query('INSERT INTO operator_vehicle_types (operator_id,vehicle_type_id) VALUES (?,?)', [id, type], conn);
    }
    return id;
  });
}

exports.createOperator = asyncHandler(async (req, res) => {
  const id = await saveOperator(req, null); await audit(req, 'operator.created', 'transport_operator', id, { name: req.body.name }); created(res, { id });
});
exports.updateOperator = asyncHandler(async (req, res) => {
  const before = await getOr404('transport_operators', req.params.id, 'Operator');
  const id = await saveOperator(req, before); await audit(req, 'operator.updated', 'transport_operator', id, { name: req.body.name }); ok(res, { id });
});

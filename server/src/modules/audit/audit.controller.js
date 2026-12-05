const { query } = require('../../config/db');
const { asyncHandler, ok, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');

/* ================================ Audit logs ============================== */

exports.listAuditLogs = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 50, 200);
  const where = ['1=1'];
  const params = [];
  if (req.query.action) { where.push("l.action ILIKE ?"); params.push(likeTerm(req.query.action)); }
  if (req.query.entity_type) { where.push('l.entity_type = ?'); params.push(req.query.entity_type); }
  if (req.query.actor) { const l = likeTerm(req.query.actor); where.push("(u.full_name ILIKE ? OR u.username ILIKE ?)"); params.push(l, l); }
  if (req.query.from) { where.push('l.created_at >= ?'); params.push(req.query.from); }
  if (req.query.to) { where.push("l.created_at < (CAST(? AS timestamp) + INTERVAL '1 day')"); params.push(req.query.to); }
  const base = `FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_id WHERE ${where.join(' AND ')}`;
  const [{ total }] = await query(`SELECT COUNT(*) AS total ${base}`, params);
  const rows = await query(
    `SELECT l.id, l.action, l.entity_type, l.entity_id, l.details, l.ip_address, l.created_at,
            u.full_name AS actor_name, u.role AS actor_role
       ${base} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows, pageMeta(page, pageSize, total));
});

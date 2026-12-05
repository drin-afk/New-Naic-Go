const { insertSql } = require('../../shared/utils/records');
const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { PUBLICATION_FIELDS, publicationIntent, publicationMetadata } = require('../../shared/utils/publication');

/* ============================ Road obstructions ========================== */

const OBSTRUCTION_FIELDS = ['title', 'location_description', 'latitude', 'longitude', 'description', 'affected_route_id',
  'category', 'reported_at', 'starts_at', 'expires_at', 'verification_status', 'resolution_status', 'is_published', 'admin_notes', ...PUBLICATION_FIELDS];

exports.resolveObstruction = asyncHandler(async (req,res) => {
  const result=await query("UPDATE road_obstruction_reports SET resolution_status='resolved',updated_by=? WHERE id=?",[req.user.id,req.params.id]);
  if(!result.affectedRows)throw ApiError.notFound('Advisory not found.');
  await audit(req,'obstruction.resolved','road_obstruction',req.params.id);
  ok(res,{ id:Number(req.params.id),resolution_status:'resolved' });
});

function prepareAdvisory(body,before,userId) {
  const b = { ...body };
  const action = publicationIntent(body);
  if (action) { b.is_published=action==='publish'; b.verification_status=action==='publish'?'verified':'pending'; }
  Object.assign(b,publicationMetadata(before,userId,b.is_published===true));
  if ((b.latitude == null) !== (b.longitude == null)) throw ApiError.badRequest('Select a location on the map or leave both coordinates empty.');
  return b;
}

async function saveAlternative(b,conn) {
  if (!b.alternative_route_id) return;
  if (!b.affected_route_id || Number(b.affected_route_id) === Number(b.alternative_route_id)) throw ApiError.badRequest('Choose a different alternative route and its affected route.');
  const [alternative] = await query("SELECT id FROM routes WHERE id=? AND status='active' AND verification_status='verified'",[b.alternative_route_id],conn);
  if (!alternative) throw ApiError.badRequest('Select a published, confirmed alternative route.');
  await query("INSERT INTO route_alternatives (route_id,alternative_route_id) VALUES (?,?) ON CONFLICT DO NOTHING RETURNING id",[b.affected_route_id,b.alternative_route_id],conn);
}

function normalizeDateTime(val) {
  if (!val) return null;
  const s = String(val).trim();
  return s.includes('T') ? s.slice(0, 19).replace('T', ' ') : s;
}

function pickFields(b, keys) {
  const cols = []; const vals = [];
  for (const k of keys) if (b[k] !== undefined) { cols.push(`${k} = ?`); vals.push(typeof b[k] === 'boolean' ? (b[k] ? 1 : 0) : (b[k] === '' ? null : b[k])); }
  return { cols, vals };
}

exports.listObstructions = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ['1=1'];
  const params = [];
  if (req.query.verification) { where.push('o.verification_status = ?'); params.push(req.query.verification); }
  if (req.query.resolution) { where.push('o.resolution_status = ?'); params.push(req.query.resolution); }
  if (req.query.q) { const l = likeTerm(req.query.q); where.push("(o.title ILIKE ? OR o.location_description ILIKE ?)"); params.push(l, l); }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM road_obstruction_reports o WHERE ${where.join(' AND ')}`, params);
  const rows = await query(
    `SELECT o.*, r.code AS route_code, r.name AS route_name, u.full_name AS reviewed_by_name,
            (SELECT COUNT(*) FROM route_alternatives ra WHERE ra.route_id = o.affected_route_id) AS documented_alternatives
       FROM road_obstruction_reports o LEFT JOIN routes r ON r.id = o.affected_route_id LEFT JOIN users u ON u.id = o.reviewed_by
      WHERE ${where.join(' AND ')} ORDER BY CASE o.verification_status WHEN 'pending' THEN 1 WHEN 'verified' THEN 2 WHEN 'rejected' THEN 3 ELSE 0 END, o.reported_at DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]);
  ok(res, rows.map((o) => ({ ...o, is_published: Boolean(o.is_published), is_demo: Boolean(o.is_demo) })), pageMeta(page, pageSize, total));
});

function checkPublishable(b, current = {}) {
  const verification = b.verification_status ?? current.verification_status ?? 'pending';
  const published = b.is_published ?? Boolean(current.is_published);
  if (published && verification !== 'verified') throw ApiError.badRequest('Only verified obstruction reports can be published.');
  const startsAt = b.starts_at !== undefined ? b.starts_at : current.starts_at;
  const expiresAt = b.expires_at !== undefined ? b.expires_at : current.expires_at;
  if (startsAt && expiresAt && new Date(expiresAt) <= new Date(startsAt)) {
    throw ApiError.badRequest('Expiration date must be after the start date.');
  }
}

exports.createObstruction = asyncHandler(async (req, res) => {
  const b = prepareAdvisory(req.body,null,req.user.id);
  if (!b.reported_at) delete b.reported_at; // column default handled below
  if (b.reported_at) b.reported_at = normalizeDateTime(b.reported_at);
  if (b.starts_at !== undefined) b.starts_at = normalizeDateTime(b.starts_at);
  if (b.expires_at !== undefined) b.expires_at = normalizeDateTime(b.expires_at);
  checkPublishable(b);
  const { cols, vals } = pickFields(b, OBSTRUCTION_FIELDS);
  if (!b.reported_at) cols.push('reported_at = NOW()');
  cols.push('reported_by = ?', 'reviewed_by = ?'); vals.push(req.user.id, req.user.id);
  const r = await transaction(async conn => {
    const result = await query(insertSql('road_obstruction_reports', cols), vals,conn);
    await saveAlternative(b,conn); return result;
  });
  await audit(req, 'obstruction.created', 'road_obstruction', r.insertId, { title: b.title, category: b.category || 'other', published: b.is_published });
  created(res, { id: r.insertId });
});

exports.updateObstruction = asyncHandler(async (req, res) => {
  const [o] = await query('SELECT * FROM road_obstruction_reports WHERE id = ?', [req.params.id]);
  if (!o) throw ApiError.notFound('Obstruction report not found.');
  const b = prepareAdvisory(req.body,o,req.user.id);
  if (!b.reported_at) delete b.reported_at;
  if (b.reported_at) b.reported_at = normalizeDateTime(b.reported_at);
  if (b.starts_at !== undefined) b.starts_at = normalizeDateTime(b.starts_at);
  if (b.expires_at !== undefined) b.expires_at = normalizeDateTime(b.expires_at);
  if (b.verification_status === 'rejected') b.is_published = false;
  checkPublishable(b, o);
  const { cols, vals } = pickFields(b, OBSTRUCTION_FIELDS);
  cols.push('reviewed_by = ?'); vals.push(req.user.id);
  await transaction(async conn => {
    await query(`UPDATE road_obstruction_reports SET ${cols.join(', ')} WHERE id = ?`, [...vals, o.id],conn);
    await saveAlternative(b,conn);
  });
  await audit(req, 'obstruction.updated', 'road_obstruction', o.id,
    { before: { verification: o.verification_status, resolution: o.resolution_status, published: o.is_published }, changes: b });
  ok(res, { id: o.id });
});

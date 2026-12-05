const { insertSql } = require('../../shared/utils/records');
const { query, transaction } = require('../../config/db');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const routeService = require('../routes/route.service');

const { pick } = require('../../shared/utils/records');
const { PUBLICATION_FIELDS, publicationIntent, publicationMetadata, municipalDate } = require('../../shared/utils/publication');
const { calculateFare } = require('./fare-engine');
const { publicFareSql } = require('./fare-publication');

/* ================================= Fares ================================= */

const FARE_FIELDS = ['route_id', 'passenger_category', 'service_type', 'fare_type', 'amount_min', 'amount_max', 'effective_date',
  'source', 'verification_status', 'verified_at', 'is_current', 'notes', 'fare_rule_id', 'origin_stop_id', 'destination_stop_id', ...PUBLICATION_FIELDS];

function normalizeFare(b) {
  const out = { ...b };
  if (out.fare_type !== 'range') out.amount_max = out.amount_min;
  if (out.fare_type === 'requires_confirmation') {
    Object.assign(out, { amount_min: null, amount_max: null, is_current: false, verification_status: 'unverified' });
  }
  if (out.verification_status !== 'verified') out.verified_at = null;
  return out;
}

async function lockRoute(conn, id) {
  const [route] = await query('SELECT r.id,r.is_demo,r.status,r.verification_status,r.distance_km,vt.code FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id WHERE r.id=? FOR UPDATE', [id], conn);
  if (!route) throw ApiError.notFound('Route not found.');
  return route;
}

async function prepareFare(body, route, conn, before, userId, preview = false) {
  const b = normalizeFare({ passenger_category:'regular', service_type:'standard', verification_status:'unverified', is_current:false, ...before, ...body });
  delete b._rule;
  delete b._distanceMetres;
  // Hidden form controls must never retain a tariff from a different fare type.
  if (b.fare_type !== 'distance') b.fare_rule_id = null;
  const action = preview ? null : publicationIntent(body, false) || 'publish';
  b.effective_date = b.effective_date || municipalDate();
  if (action) {
    b.is_current = action === 'publish';
    b.verification_status = 'unverified';
    b.verified_at = null;
    if (action === 'publish' && (route.status !== 'active' || route.is_demo)) throw new ApiError(422, 'Publish and confirm the route before publishing an official fare.');
  }
  if (b.fare_type === 'requires_confirmation' && action === 'publish') throw new ApiError(422, 'Enter a confirmed fare before publishing.');
  if (b.fare_type === 'special') b.service_type = 'special';
  if (b.fare_type === 'stop_to_stop') {
    const stops = await query('SELECT id,name,stop_order FROM route_stops WHERE route_id=? ORDER BY stop_order', [route.id], conn);
    const origin = stops.find(s => s.id === Number(b.origin_stop_id));
    const destination = stops.find(s => s.id === Number(b.destination_stop_id));
    if (!origin || !destination || origin.stop_order >= destination.stop_order) throw new ApiError(422, 'Choose the boarding and drop-off stops in travel order.');
    const label=`${origin.name} → ${destination.name}`;
    if(!b.notes?.startsWith(label))b.notes = `${label}${b.notes ? ': '+b.notes : ''}`.slice(0,255);
  } else { b.origin_stop_id = null; b.destination_stop_id = null; }
  if (b.fare_type === 'distance' || b.fare_rule_id) {
    const [rule] = await query(`SELECT f.*,s.document_title,s.document_url,s.confidence,s.source_type FROM fare_rules f JOIN research_sources s ON s.id=f.source_id WHERE f.id=?`, [b.fare_rule_id || 0], conn);
    if (!rule || rule.verification_status !== 'verified' || rule.confidence !== 'official_primary' || !['fare_matrix','ordinance_fulltext'].includes(rule.source_type)
      || !rule.vehicle_class.includes(route.code) || (b.fare_type === 'distance' && rule.fare_type !== 'distance')) throw new ApiError(422, 'Select a verified official tariff for this transportation type.');
    const [path] = await query('SELECT approved,distance_km FROM route_paths WHERE route_id=?', [route.id], conn);
    if (b.fare_type === 'distance' && (!path?.approved || !Number.isFinite(Number(path.distance_km)))) throw new ApiError(422, 'Confirm the route on the map before calculating a distance fare.');
    const passenger = b.passenger_category === 'senior_pwd' ? 'senior' : b.passenger_category;
    let quote;
    try {
      quote = calculateFare(rule, Math.round(Number(path?.distance_km || 0)*1000), passenger, b.effective_date || municipalDate(),
        { originStopId:b.origin_stop_id, destinationStopId:b.destination_stop_id, serviceType:b.service_type });
      if (b.passenger_category === 'senior_pwd') {
        const pwd = calculateFare(rule, Math.round(Number(path?.distance_km || 0)*1000), 'pwd', b.effective_date || municipalDate(), { serviceType:b.service_type });
        if (pwd.amount !== quote.amount) throw Error('Senior and PWD fares differ in this tariff; use advanced fare rules for separate categories.');
      }
    } catch (e) { throw new ApiError(422, e.message); }
    b.amount_min = Number(quote.amount); b.amount_max = b.amount_min;
    if (!Number.isFinite(b.amount_min) || b.amount_min > 99999) throw new ApiError(422,'The calculated fare is outside the supported amount range. Review the official tariff.');
    b.source = (rule.document_url || rule.document_title).slice(0,255);
    b._rule = rule;
    b._distanceMetres = Math.round(Number(path?.distance_km || 0)*1000);
  } else if (!['requires_confirmation','range'].includes(b.fare_type) && (b.amount_min == null || b.amount_min === '')) throw new ApiError(422, 'Enter the confirmed fare amount.');
  if (!preview) Object.assign(b, publicationMetadata(before, userId, action === 'publish' || (!action && b.is_current)));
  return b;
}

exports.previewFare = asyncHandler(async (req,res) => {
  const route = await lockRoute(undefined, req.body.route_id);
  const b = await prepareFare(req.body, route, undefined, null, req.user.id, true);
  ok(res, { label:routeService.fareLabel(b), amount:b.amount_min, source:b.source, effective_date:b.effective_date, official:false,
    note:'Preview only. Publication requires an official source, effective date and administrator confirmation.' });
});

async function applyPublication(conn, route, fare, excludeId = 0) {
  if (fare.service_type !== 'standard' && route.code !== 'tricycle') throw ApiError.badRequest('Shared and special fares apply to tricycle routes.');
  const today = municipalDate();
  if (!fare.is_current) return;
  if (route.is_demo || route.status !== 'active' || fare.effective_date > today) {
    throw new ApiError(422, 'Only verified fares already in effect can be published.');
  }
  await query("UPDATE fares SET is_current = 0 WHERE route_id = ? AND passenger_category = ? AND service_type = ? AND origin_stop_id  IS NOT DISTINCT FROM  ? AND destination_stop_id  IS NOT DISTINCT FROM  ? AND is_current = 1 AND id <> ?",
    [route.id, fare.passenger_category, fare.service_type, fare.origin_stop_id || null, fare.destination_stop_id || null, excludeId], conn);
  await query("UPDATE route_fare_rules SET approved_by=NULL WHERE route_id=? AND service_type=? AND origin_stop_id  IS NOT DISTINCT FROM  ? AND destination_stop_id  IS NOT DISTINCT FROM  ?", [route.id,fare.service_type,fare.origin_stop_id || null,fare.destination_stop_id || null],conn);
  if (fare._rule) {
    await query(`INSERT INTO route_fare_rules (route_id,rule_id,origin_stop_id,destination_stop_id,service_type,applicability_evidence,approved_by,distance_metres,distance_evidence)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (route_id,rule_id) DO UPDATE SET approved_by=EXCLUDED.approved_by,distance_metres=EXCLUDED.distance_metres,applicability_evidence=EXCLUDED.applicability_evidence,distance_evidence=EXCLUDED.distance_evidence,service_type=EXCLUDED.service_type,origin_stop_id=EXCLUDED.origin_stop_id,destination_stop_id=EXCLUDED.destination_stop_id`,
      [route.id,fare.fare_rule_id,fare.origin_stop_id || null,fare.destination_stop_id || null,fare.service_type,`Municipal confirmation of tariff applicability: ${fare.source}`,fare.published_by,fare._distanceMetres,'Distance calculated from administrator-confirmed route geometry.'],conn);
  }
}

exports.listFares = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 25);
  const where = ['1=1'];
  const params = [];
  if (req.query.route_id) { where.push('f.route_id = ?'); params.push(parseInt(req.query.route_id, 10) || 0); }
  if (req.query.current === 'true') where.push('f.is_current = 1');
  if (req.query.current === 'false') where.push('f.is_current = 0');
  if (req.query.verification) { where.push('f.verification_status = ?'); params.push(req.query.verification); }
  if (req.query.q) { const l = likeTerm(req.query.q); where.push("(r.code ILIKE ? OR r.name ILIKE ?)"); params.push(l, l); }
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM fares f JOIN routes r ON r.id = f.route_id WHERE ${where.join(' AND ')}`, params);
  const rows = await query(
    `SELECT f.*, (${publicFareSql()}) AS public_ready, r.code AS route_code, r.name AS route_name, vt.code AS vehicle_type, u.full_name AS created_by_name,
            (f.verified_at IS NULL OR f.verified_at < (CURRENT_DATE - INTERVAL '6 month')) AS needs_reverification
       FROM fares f JOIN routes r ON r.id = f.route_id JOIN vehicle_types vt ON vt.id = r.vehicle_type_id
       LEFT JOIN users u ON u.id = f.created_by
      WHERE ${where.join(' AND ')}
      ORDER BY r.code, f.passenger_category, f.service_type, f.is_current DESC, f.effective_date DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows.map((f) => ({ ...f, is_current: Boolean(f.is_current), needs_reverification: Boolean(f.needs_reverification), label: routeService.fareLabel(f) })),
    pageMeta(page, pageSize, total));
});

exports.createFare = asyncHandler(async (req, res) => {
  let b;
  const id = await transaction(async (conn) => {
    const route = await lockRoute(conn, req.body.route_id);
    b = await prepareFare(req.body, route, conn, null, req.user.id);
    await applyPublication(conn, route, b);
    const { cols, vals } = pick(b, FARE_FIELDS);
    const r = await query(insertSql('fares', cols), vals, conn);
    return r.insertId;
  });
  await audit(req, 'fare.created', 'fare', id, { route_id: b.route_id, category: b.passenger_category, type: b.fare_type, min: b.amount_min, max: b.amount_max });
  created(res, { id });
});

exports.updateFare = asyncHandler(async (req, res) => {
  const { before, b } = await transaction(async (conn) => {
    const [record] = await query('SELECT route_id FROM fares WHERE id=?', [req.params.id], conn);
    if (!record) throw ApiError.notFound('Fare not found.');
    if (record.route_id !== req.body.route_id) throw new ApiError(422, 'The route of an existing fare cannot be changed.');
    const route = await lockRoute(conn, record.route_id);
    const [before] = await query('SELECT * FROM fares WHERE id=? FOR UPDATE', [req.params.id], conn);
    const b = await prepareFare(req.body, route, conn, before, req.user.id);
    await applyPublication(conn, route, b, before.id);
    const { cols, vals } = pick(b, FARE_FIELDS.filter((field) => field !== 'route_id'));
    await query(`UPDATE fares SET ${cols.join(', ')} WHERE id = ?`, [...vals, before.id], conn);
    return { before, b };
  });
  await audit(req, 'fare.updated', 'fare', before.id, {
    before: { type: before.fare_type, min: before.amount_min, max: before.amount_max, is_current: before.is_current },
    after: { type: b.fare_type, min: b.amount_min, max: b.amount_max, is_current: b.is_current },
  });
  ok(res, { id: before.id });
});

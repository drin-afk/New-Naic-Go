const { query } = require('../../config/db');
const { asyncHandler, ok, likeTerm } = require('../../shared/utils/http');
const routeService = require('../routes/route.service');

const { publicFareSql } = require('./fare-publication');

const TYPES = ['tricycle', 'jeepney', 'bus'];
const typeParam = (req) => (TYPES.includes(req.query.type) ? req.query.type : undefined);

exports.listFares = asyncHandler(async (req, res) => {
  const where = [routeService.publicRouteSql(), publicFareSql()];
  const params = [];
  const type = typeParam(req);
  if (type) { where.push('vt.code = ?'); params.push(type); }
  if (req.query.q) {
    where.push("(r.name ILIKE ? OR r.code ILIKE ? OR r.origin ILIKE ? OR r.destination ILIKE ?)");
    const l = likeTerm(req.query.q); params.push(l, l, l, l);
  }
  if (req.query.route_id) { where.push('r.id = ?'); params.push(parseInt(req.query.route_id, 10) || 0); }
  const rows = await query(
    `SELECT f.id, f.route_id, f.passenger_category, f.service_type, f.fare_type, f.amount_min, f.amount_max, f.effective_date,
            f.source, f.verification_status, f.verified_at, f.notes, f.updated_at,
            r.code AS route_code, r.name AS route_name, r.origin, r.destination, r.is_demo,
            vt.code AS vehicle_type, vt.name AS vehicle_type_name
       FROM fares f JOIN routes r ON r.id = f.route_id JOIN vehicle_types vt ON vt.id = r.vehicle_type_id
      WHERE ${where.join(' AND ')}
      ORDER BY vt.id, r.code, CASE f.passenger_category WHEN 'regular' THEN 1 WHEN 'student' THEN 2 WHEN 'senior_pwd' THEN 3 ELSE 0 END
      LIMIT 500`, params);
  ok(res, rows.map((f) => ({ ...f, is_demo: Boolean(f.is_demo), label: routeService.fareLabel(f) })));
});

/* ------------------------------ Availability ----------------------------- */

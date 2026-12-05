const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');
const routeService = require('../routes/route.service');

exports.listObstructions = asyncHandler(async (req, res) => {
  const includeResolved = req.query.include_resolved === 'true';
  const rows = await query(
    `SELECT o.id, o.title, o.location_description, o.latitude, o.longitude, o.description, o.affected_route_id,
            o.category, o.reported_at, o.starts_at, o.expires_at, o.verification_status, o.resolution_status, o.is_demo, o.updated_at,
            r.code AS route_code, r.name AS route_name
       FROM road_obstruction_reports o LEFT JOIN routes r ON r.id = o.affected_route_id AND ${routeService.publicRouteSql()}
      WHERE o.is_published = 1 AND o.is_demo = 0 AND o.verification_status = 'verified'
        AND (o.affected_route_id IS NULL OR r.id IS NOT NULL)
        AND (o.starts_at IS NULL OR o.starts_at <= NOW())
        ${includeResolved
          ? "AND ((o.resolution_status = 'active' AND (o.expires_at IS NULL OR o.expires_at > NOW())) OR o.updated_at >= (NOW() - INTERVAL '7 day'))"
          : "AND o.resolution_status = 'active' AND (o.expires_at IS NULL OR o.expires_at > NOW())"}
      ORDER BY o.resolution_status, o.reported_at DESC LIMIT 100`);
  const routeIds = [...new Set(rows.map((r) => r.affected_route_id).filter(Boolean))];
  const altMap = {};
  for (const id of routeIds) {
    const alts = await routeService.alternatives(id);
    altMap[id] = alts.map((a) => ({ id: a.id, code: a.code, name: a.name, vehicle_type: a.vehicle_type, fare_label: a.fare_label,
      terminals: a.terminals.map((t) => ({ id: t.id, name: t.name })), path:a.path?.approved?a.path:null,
      notes: a.alternative_notes, has_obstruction: a.obstructions.length > 0 }));
  }
  ok(res, rows.map((o) => ({ ...o, is_demo: Boolean(o.is_demo), alternatives: o.affected_route_id ? altMap[o.affected_route_id] || [] : [] })));
});

/* ---------------------------- Landing / helpers -------------------------- */

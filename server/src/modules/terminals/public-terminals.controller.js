const { query } = require('../../config/db');
const { ApiError, asyncHandler, ok, paginate, pageMeta, likeTerm } = require('../../shared/utils/http');
const routeService = require('../routes/route.service');
const busMonitor = require('../vehicles/bus-monitor.service');
const availability = require('../vehicles/availability.service');
const env = require('../../config/env');
const { publicTerminalSql } = require('./terminal-policy');
const { terminalConnections } = require('./terminal-connections.service');

async function publicOperators(ids, { todaOnly = false } = {}) {
  if (!ids.length) return [];
  return query(`SELECT x.terminal_id, o.name, o.acronym, o.organization_type, o.source_url, x.association_kind, x.verification_status,
      o.verification_status AS operator_verification_status
    FROM terminal_operators x JOIN transport_operators o ON o.id=x.operator_id
    WHERE x.terminal_id IN (?) ${todaOnly ? "AND o.organization_type='toda'" : ''}
      AND o.status='active' AND o.verification_status='verified'
      AND x.verification_status='verified' AND x.association_kind='confirmed_service' ORDER BY o.name`, [ids]);
}

const TYPES = ['tricycle', 'jeepney', 'bus'];
const typeParam = (req) => (TYPES.includes(req.query.type) ? req.query.type : undefined);
exports.terminalEvents = require('./terminal-events').subscribe;

exports.listTerminals = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 24);
  const where = [publicTerminalSql('t')];
  const params = [];
  if (req.query.q) {
    where.push(`(t.name ILIKE ? OR t.address ILIKE ? OR t.barangay ILIKE ? OR p.landmark ILIKE ? OR p.road_name ILIKE ?
      OR EXISTS (SELECT 1 FROM routes search_r WHERE ${routeService.publicRouteSql('search_r')} AND (search_r.destination ILIKE ? OR search_r.name ILIKE ?)
        AND (EXISTS (SELECT 1 FROM route_terminals search_rt WHERE search_rt.route_id=search_r.id AND search_rt.terminal_id=t.id)
          OR EXISTS (SELECT 1 FROM route_stops search_rs WHERE search_rs.route_id=search_r.id AND search_rs.terminal_id=t.id)))
      OR EXISTS (SELECT 1 FROM terminal_research_entries aliases WHERE aliases.terminal_id=t.id AND aliases.claimed_name ILIKE ?))`);
    const l = likeTerm(req.query.q); params.push(...Array(8).fill(l));
  }
  const type = typeParam(req);
  if (type) {
    where.push('EXISTS (SELECT 1 FROM terminal_vehicle_types x JOIN vehicle_types y ON y.id = x.vehicle_type_id WHERE x.terminal_id = t.id AND y.code = ? AND y.is_active=1)');
    params.push(type);
  }
  const sorts = { name: 't.name ASC', updated: 't.updated_at DESC', routes: 'route_count DESC, t.name ASC', verified: "(t.verification_status = 'verified') DESC, t.verified_at DESC, t.name ASC" };
  const order = sorts[req.query.sort] || sorts.name;
  const whereSql = where.join(' AND ');
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM terminals t LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id WHERE ${whereSql}`, params);
  const rows = await query(
    `SELECT t.id, t.name, t.address, t.barangay, t.latitude, t.longitude, t.operating_hours,t.association_name,t.status, t.verification_source,
            t.verification_status, t.verified_at, t.is_demo, t.updated_at,
            p.category,p.road_name,p.landmark,CASE WHEN t.publication_state='published' THEN 'map_supported' ELSE p.coordinate_status END AS coordinate_status,p.source_url,COALESCE(t.publication_state,p.publication_status) AS publication_status,
            (SELECT STRING_AGG(vt.code::text, ',' ORDER BY vt.id) FROM terminal_vehicle_types tvt
               JOIN vehicle_types vt ON vt.id = tvt.vehicle_type_id WHERE tvt.terminal_id = t.id AND vt.is_active=1) AS vehicle_types,
            (SELECT COUNT(DISTINCT r.id) FROM routes r
               WHERE ${routeService.publicRouteSql()} AND (EXISTS (SELECT 1 FROM route_terminals rt WHERE rt.route_id = r.id AND rt.terminal_id = t.id)
                  OR EXISTS (SELECT 1 FROM route_stops rs WHERE rs.route_id = r.id AND rs.terminal_id = t.id))) AS route_count
       FROM terminals t LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id WHERE ${whereSql} ORDER BY ${order}${req.query.map === '1' ? '' : ' LIMIT ? OFFSET ?'}`,
    req.query.map === '1' ? params : [...params, pageSize, offset]
  );
  const ids = rows.map((t) => t.id);
  const [{ routes:routeRows,publishedFares }, associations, summaries, buses] = await Promise.all([terminalConnections(ids), publicOperators(ids, { todaOnly: true }), availability.byTerminals(ids), busMonitor.byTerminals(rows.filter(t=>t.vehicle_types?.includes('bus')).map(t=>t.id))]);
  ok(res, rows.map((t) => ({ ...t, is_demo: Boolean(t.is_demo), vehicle_types: t.vehicle_types ? t.vehicle_types.split(',') : [],
    availability:summaries.get(t.id), bus_monitor:t.vehicle_types?.includes('bus')?buses.get(t.id):null,
    associations: associations.filter((association) => association.terminal_id === t.id).map(({ name, acronym, source_url }) => ({ name, acronym, source_url })),
    documented_routes: routeRows.filter((route) => route.terminal_id === t.id).map(({ terminal_id, ...route }) => route),
    published_fares:publishedFares.filter((fare) => fare.terminal_id === t.id),
    destinations: [...new Set(routeRows.filter((route) => route.terminal_id === t.id).map((route) => route.destination))],
  })),
    pageMeta(page, pageSize, total));
});

exports.getTerminal = asyncHandler(async (req, res) => {
  const [t] = await query(
    `SELECT t.id,t.name,t.address,t.barangay,t.latitude,t.longitude,t.description,t.operating_hours,t.contact_info,t.association_name,t.status,
            t.verification_status,t.verified_at,t.is_demo,t.updated_at,t.verification_source,
            p.category,p.road_name,p.landmark,CASE WHEN t.publication_state='published' THEN 'map_supported' ELSE p.coordinate_status END AS coordinate_status,p.source_url,COALESCE(t.publication_state,p.publication_status) AS publication_status
       FROM terminals t LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id WHERE t.id = ? AND ${publicTerminalSql('t')}`, [req.params.id]);
  if (!t) throw ApiError.notFound('Terminal not found.');
  const types = await query(
    'SELECT vt.code, vt.name FROM terminal_vehicle_types tvt JOIN vehicle_types vt ON vt.id = tvt.vehicle_type_id WHERE tvt.terminal_id = ? AND vt.is_active=1 ORDER BY vt.id',
    [t.id]);
  const routes = await routeService.loadRoutes({ terminalId: t.id });
  const avail = await availability.byRoutes(routes.map((r) => r.id));
  const destinations = [...new Set(routes.map((r) => r.destination))];
  const obstructions = await routeService.activeObstructions(routes.map((r) => r.id));
  const connections = await terminalConnections([t.id]);
  ok(res, {
    ...t,
    published_fares:connections.publishedFares,
    documented_routes:connections.routes,
    is_demo: Boolean(t.is_demo),
    geocoding_available:Boolean(process.env.GEOCODING_BASE_URL),
    walking_directions_available: Boolean(env.routing.apiKey || env.routing.valhallaBaseUrl),
    driving_directions_available: Boolean(env.routing.apiKey || env.routing.valhallaBaseUrl || env.routing.osrmBaseUrl),
    vehicle_types: types,
    operators: (await publicOperators([t.id])).map(({ terminal_id, ...operator }) => operator),
    routes: routes.map((r) => ({ ...r, availability: avail.get(r.id) })),
    destinations,
    availability: await availability.byTerminal(t.id),
    bus_monitor:types.some(v=>v.code==='bus')?(await busMonitor.byTerminals([t.id])).get(t.id):null,
    obstructions,
  });
});

/* -------------------------------- Routes -------------------------------- */

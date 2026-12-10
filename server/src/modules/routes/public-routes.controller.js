const { query } = require('../../config/db');
const { ApiError, asyncHandler, ok } = require('../../shared/utils/http');
const routeService = require('./route.service');
const availability = require('../vehicles/availability.service');

async function routeBusMonitors(routes) {
  const all=routes.flatMap(r=>[r,...(r.legs||[])]);
  const terminals=[...new Map(all.filter(r=>r.vehicle_type==='bus').flatMap(r=>r.terminals||[]).map(t=>[t.id,t])).values()];
  const monitors=await require('../vehicles/bus-monitor.service').byTerminals(terminals.map(t=>t.id));
  return route=>route.vehicle_type==='bus'?(route.terminals||[]).map(t=>({terminal_id:t.id,terminal_name:t.name,...monitors.get(t.id),routes:(monitors.get(t.id)?.routes||[]).filter(r=>r.route_id===route.id)})):[];
}
const TYPES = ['tricycle', 'jeepney', 'bus'];

function searchParams(values) {
  const parsed = { from: String(values.from || '').trim().slice(0,255), to: String(values.to || '').trim().slice(0,255),
    type: values.type || undefined, availableOnly: values.available === 'true' };
  if (parsed.type && !TYPES.includes(parsed.type)) throw ApiError.badRequest('Choose a supported transportation type.');
  const positiveId = key => {
    if (values[key] == null || values[key] === '') return undefined;
    if (!/^\d+$/.test(String(values[key])) || !Number.isSafeInteger(Number(values[key])) || Number(values[key]) < 1) throw ApiError.badRequest('Select a valid location.');
    return Number(values[key]);
  };
  parsed.terminalId = positiveId('terminal');
  if (values.maxFare != null && values.maxFare !== '') {
    parsed.maxFare = Number(values.maxFare);
    if (!Number.isFinite(parsed.maxFare) || parsed.maxFare < 0) throw ApiError.badRequest('Enter a valid maximum fare.');
  }
  for (const side of ['from','to']) {
    const point = { terminal_id: positiveId(side+'TerminalId'), stop_id: positiveId(side+'StopId') };
    const lat = values[side+'Lat'], lng = values[side+'Lng'];
    if ((lat != null && lat !== '') || (lng != null && lng !== '')) {
      const { usableCoordinates } = require('../terminals/terminal-policy');
      if (!usableCoordinates({latitude:lat,longitude:lng})) throw ApiError.badRequest('Choose valid location coordinates.');
      point.latitude = Number(lat); point.longitude = Number(lng);
    }
    parsed[side+'Location'] = point;
  }
  return parsed;
}
exports.searchRoutes = asyncHandler(async (req, res) => {
  const params = searchParams(req.query);
  const data = await routeService.search(params);
  const ids = [...new Set([...data.results.map(r=>r.id),...data.connections.flatMap(c=>c.legs.map(l=>l.id))])];
  const obstructions = await routeService.activeObstructions(ids);
  const busMonitors=await routeBusMonitors([...data.results,...data.connections.flatMap(c=>c.legs)]);
  const attach = r => ({ ...r, ...(r.legs?{legs:r.legs.map(attach)}:{}),bus_monitors:busMonitors(r), obstructions: obstructions.filter(o=>o.affected_route_id===r.id) });
  data.results = data.results.map(attach);
  data.connections = data.connections.map(c=>({...c,legs:c.legs.map(attach)}));
  ok(res, data, { count: data.results.length, query: { from:params.from,to:params.to,type:params.type || null } });
});

exports.journeyDirections = asyncHandler(async (req,res) => {
  if (!req.body.search || typeof req.body.search !== 'object' || Array.isArray(req.body.search)) throw ApiError.badRequest('Provide the selected journey search.');
  const data = await routeService.search(searchParams(req.body.search));
  const journeys = [...data.results,...data.connections];
  const selected = req.body.journey_id ? journeys.find(j=>j.journey_id===req.body.journey_id) : null;
  if (req.body.journey_id && !selected) throw ApiError.notFound('This journey has changed. Search again for current services.');
  if (!selected && (!data.resolved.from || !data.resolved.to)) throw ApiError.badRequest('Select locations with coordinates to generate directions.');
  ok(res, await require('./journey.service').directions(selected,data.resolved));
});

exports.getRoute = asyncHandler(async (req, res) => {
  const [route] = await routeService.loadRoutes({ ids: [req.params.id] });
  if (!route) throw ApiError.notFound('Route not found.');
  const [avail, obstructions, alternatives, fareHistory] = await Promise.all([
    availability.byRoutes([route.id]),
    routeService.activeObstructions([route.id]),
    routeService.alternatives(route.id),
    query(
      `SELECT id, passenger_category, service_type, fare_type, amount_min, amount_max, effective_date, verification_status, verified_at, is_current
         FROM fares WHERE route_id = ? AND verification_status<>'demo' AND fare_type <> 'requires_confirmation'
           AND amount_min IS NOT NULL AND effective_date <= CURRENT_DATE  ORDER BY effective_date DESC, id DESC LIMIT 20`, [route.id]),
  ]);
  ok(res, {
    ...route,
    availability: avail.get(route.id),
    bus_monitors:(await routeBusMonitors([route]))(route),
    obstructions,
    alternatives,
    fare_history: fareHistory.map((f) => ({ ...f, label: routeService.fareLabel(f), is_current: Boolean(f.is_current) })),
  });
});

exports.routeAlternatives = asyncHandler(async (req, res) => {
  const [route] = await routeService.loadRoutes({ ids: [req.params.id] });
  if (!route) throw ApiError.notFound('Route not found.');
  const obstructions = await routeService.activeObstructions([route.id]);
  const alternatives = await routeService.alternatives(route.id);
  ok(res, {
    route: { id: route.id, code: route.code, name: route.name },
    obstructions,
    alternatives,
    message: alternatives.length ? null : 'No verified alternative route has been documented for this route yet.',
  });
});

/* --------------------------------- Fares --------------------------------- */

exports.places = asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0,150);
  const routes = await require('./location-projection').locationRoutes();
  const places = await require('./journey.service').locations(routes);
  ok(res, require('./journey.service').searchLocations(places,q));
});

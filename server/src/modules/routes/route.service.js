const { query } = require('../../config/db');
const availability = require('../vehicles/availability.service');
const { publicTerminalSql } = require('../terminals/terminal-policy');

/**
 * Route data access + search.
 * The dataset for one municipality is small (tens to hundreds of routes), so routes and their
 * stops are loaded once per request and matched in JavaScript, which keeps the matching rules
 * (direction, stop order, transfers) readable and easy to verify for the research team.
 */

const norm = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\(demo[^)]*\)/g, ' ')
  .replace(/\bdemo\b/g, ' ')
  .replace(/[^a-z0-9ñ ]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** True if user text matches a place label (either contains the other, or all query words appear). */
function placeMatches(queryText, ...labels) {
  const q = norm(queryText);
  if (!q) return false;
  const words = q.split(' ').filter((w) => w.length > 1);
  return labels.some((label) => {
    const l = norm(label);
    if (!l) return false;
    if (l.includes(q) || (q.length >= 4 && q.includes(l))) return true;
    return words.length > 0 && words.every((w) => l.includes(w));
  });
}

const { publicFareSql } = require('../fares/fare-publication');

function publicRouteSql(alias = 'r') {
  if (!/^[a-z_]+$/.test(alias)) throw new Error('Invalid SQL alias');
  return `${alias}.status = 'active' AND ${alias}.is_demo = 0
    AND EXISTS (SELECT 1 FROM vehicle_types active_type WHERE active_type.id=${alias}.vehicle_type_id AND active_type.is_active=1)
    AND EXISTS (SELECT 1 FROM route_stops boarding JOIN terminals boarding_terminal ON boarding_terminal.id=boarding.terminal_id
      JOIN terminal_vehicle_types boarding_type ON boarding_type.terminal_id=boarding_terminal.id AND boarding_type.vehicle_type_id=${alias}.vehicle_type_id
      WHERE boarding.route_id=${alias}.id AND boarding.stop_order=(SELECT MIN(first_stop.stop_order) FROM route_stops first_stop WHERE first_stop.route_id=${alias}.id)
        AND boarding.is_boarding=1 AND ${publicTerminalSql('boarding_terminal')})
    AND EXISTS (SELECT 1 FROM route_stops dropoff WHERE dropoff.route_id=${alias}.id AND dropoff.is_dropoff=1
      AND dropoff.stop_order>1 AND dropoff.stop_order=(SELECT MAX(last_stop.stop_order) FROM route_stops last_stop WHERE last_stop.route_id=${alias}.id)
      AND dropoff.latitude BETWEEN -90 AND 90 AND dropoff.longitude BETWEEN -180 AND 180)`;
}

function fareLabel(f) {
  if (!f || f.fare_type === 'requires_confirmation') return 'Fare information unavailable.';
  if (f.fare_type !== 'range') return `₱${Number(f.amount_min).toFixed(2)}${f.fare_type === 'minimum' ? ' minimum' : f.fare_type === 'distance' ? ' · full route' : f.fare_type === 'stop_to_stop' ? ' · selected stops' : ''}`;
  return `₱${Number(f.amount_min).toFixed(2)} – ₱${Number(f.amount_max).toFixed(2)}`;
}

/** Load active routes (optionally filtered) with stops, terminals and current fares. */
async function loadRoutes({ type, terminalId, ids, includeInactive = false } = {}) {
  const where = [];
  const params = [];
  if (!includeInactive) where.push(publicRouteSql());
  if (type) { where.push('vt.code = ?'); params.push(type); }
  if (ids) { where.push('r.id IN (?)'); params.push(ids.length ? ids : [0]); }
  if (terminalId) {
    if (!includeInactive) {
      where.push(`EXISTS (SELECT 1 FROM terminals pt WHERE pt.id=? AND ${publicTerminalSql('pt')})`);
      params.push(terminalId);
    }
    where.push(`(EXISTS (SELECT 1 FROM route_terminals rt WHERE rt.route_id = r.id AND rt.terminal_id = ?)
               OR EXISTS (SELECT 1 FROM route_stops rs WHERE rs.route_id = r.id AND rs.terminal_id = ?))`);
    params.push(terminalId, terminalId);
  }
  const routes = await query(
    `SELECT r.id, r.code, r.name, r.origin, r.destination, r.distance_km, r.description, r.requires_transfer,
            r.transfer_notes, r.bidirectional, o.id AS operator_id, r.operating_hours, r.source_reference, r.destination_scope,
            o.name AS operator_name, o.acronym AS operator_acronym, o.verification_status AS operator_verification, r.status, r.verification_status, r.verified_at, r.is_demo, r.updated_at,
            vt.id AS vehicle_type_id, vt.code AS vehicle_type, vt.name AS vehicle_type_name
       FROM routes r JOIN vehicle_types vt ON vt.id = r.vehicle_type_id LEFT JOIN transport_operators o ON o.id=r.operator_id ${includeInactive ? '' : "AND o.status='active' AND o.verification_status='verified'"}
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY r.code`,
    params
  );
  if (!routes.length) return [];
  const routeIds = routes.map((r) => r.id);

  const [stops, terms, fares] = await Promise.all([
    query(
      `SELECT s.id, s.route_id, s.stop_order, s.name, ${includeInactive ? 's.terminal_id' : 't.id AS terminal_id'}, s.latitude, s.longitude, s.is_boarding, s.is_dropoff, s.notes,
              t.name AS terminal_name, t.address AS terminal_address, t.barangay AS terminal_barangay, p.landmark AS terminal_landmark,t.latitude AS terminal_latitude,t.longitude AS terminal_longitude,
              t.verification_status AS terminal_verification_status,p.coordinate_status AS terminal_coordinate_status,
              CASE WHEN ${includeInactive ? publicTerminalSql('t') : 't.id IS NOT NULL'} THEN 1 ELSE 0 END AS terminal_published
         FROM route_stops s LEFT JOIN terminals t ON t.id = s.terminal_id ${includeInactive ? '' : `AND ${publicTerminalSql('t')}`} LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id
        WHERE s.route_id IN (?) ORDER BY s.route_id, s.stop_order`, [routeIds]),
    query(
      `SELECT rt.route_id, rt.role, t.id, t.name, t.barangay, t.latitude, t.longitude, t.status, t.verification_status, t.is_demo
         FROM route_terminals rt JOIN terminals t ON t.id = rt.terminal_id
        WHERE rt.route_id IN (?) ${includeInactive ? '' : `AND ${publicTerminalSql('t')}`} ORDER BY CASE rt.role WHEN 'origin' THEN 1 WHEN 'intermediate' THEN 2 WHEN 'destination' THEN 3 ELSE 0 END, t.name`, [routeIds]),
    query(
      `SELECT f.id, f.route_id, f.passenger_category, f.service_type, f.fare_type, f.amount_min, f.amount_max, f.effective_date, f.source,
              f.verification_status, f.verified_at, f.notes, f.updated_at, f.origin_stop_id, f.destination_stop_id
         FROM fares f JOIN routes r ON r.id=f.route_id WHERE f.route_id IN (?) AND ${includeInactive ? 'f.is_current = 1' : publicFareSql()}
        ORDER BY CASE passenger_category WHEN 'regular' THEN 1 WHEN 'student' THEN 2 WHEN 'senior_pwd' THEN 3 ELSE 0 END`, [routeIds]),
  ]);

  const paths=await query('SELECT * FROM route_paths WHERE route_id IN (?)',[routeIds]);
  const byRoute = (rows) => rows.reduce((m, r) => ((m[r.route_id] ||= []).push(r), m), {});
  const s = byRoute(stops), t = byRoute(terms), f = byRoute(fares);
  return routes.map((r) => {
    const routeFares = (f[r.id] || []).map((x) => ({ ...x, label: fareLabel(x) }));
    const regular = routeFares.find((x) => x.passenger_category === 'regular' && x.service_type !== 'special'
      && (x.fare_type !== 'stop_to_stop' || (x.origin_stop_id===s[r.id]?.[0]?.id && x.destination_stop_id===s[r.id]?.at(-1)?.id))) || null;
    const lastUpdate = [r.updated_at, ...routeFares.map((x) => x.updated_at)].filter(Boolean).sort().pop();
    return {
      ...r,
      path: (()=>{const p=paths.find((p)=>p.route_id===r.id); if(!p) return null;
        const segments=require('./route-path.service').readSegments(p.segments);
        if (!segments) return includeInactive ? { needs_recalculation:true, segments:[], approved:false, warning:'Stored road geometry is invalid. Regenerate it; service records and stops are retained.' } : null;
        if (includeInactive) return { ...p, segments, approved: Boolean(p.approved) };
        if (p.needs_recalculation) return { needs_recalculation:true,segments:[],approved:false };
        if (!segments.length || !segments.every(s=>s.geometry)) return null;
        const timed=segments.length>0 && segments.every(s=>typeof s.duration_seconds==='number' && Number.isFinite(s.duration_seconds) && s.duration_seconds>=0 && s.duration_basis==='routing_estimate');
        return { approved: Boolean(p.approved), generated: !p.approved, distance_km: p.distance_km,duration_seconds:timed?segments.reduce((sum,s)=>sum+s.duration_seconds,0):null,duration_basis:timed?'routing_estimate':null,segments: segments.map(({ type, geometry, road_reviewed, transfer_terminal_id, transfer_terminal_name }) => (
          { type, geometry, road_reviewed, transfer_terminal_id, transfer_terminal_name }
        )) };})(),
      requires_transfer: Boolean(r.requires_transfer),
      bidirectional: Boolean(r.bidirectional),
      is_demo: Boolean(r.is_demo),
      stops: s[r.id] || [],
      terminals: t[r.id] || [],
      fares: routeFares,
      fare: regular,
      fare_label: fareLabel(regular),
      last_updated: lastUpdate,
    };
  });
}

/** Search the current database snapshot without depending on external routing. */
async function search({ from = '', to = '', fromLocation = {}, toLocation = {}, type, terminalId, maxFare, availableOnly } = {}) {
  const journey = require('./journey.service');
  const allRoutes = await loadRoutes();
  const allPlaces = await journey.locations(allRoutes);
  const inputs = { from: { name: from, ...fromLocation }, to: { name: to, ...toLocation } };
  const resolved = { from: journey.resolve(allPlaces, inputs.from), to: journey.resolve(allPlaces, inputs.to) };
  const avail = await availability.byRoutes(allRoutes.map(r => r.id));
  const routes = allRoutes.filter(r => !type || r.vehicle_type === type).map(r => ({ ...r, availability: avail.get(r.id) }));
  const matched = journey.plan(routes, inputs, resolved, { terminalId, maxFare, availableOnly });
  const nearby = allPlaces.filter(p => p.kind === 'terminal').map(p => ({ ...p,
    proximity_km: Math.min(journey.distance(resolved.from, p), journey.distance(resolved.to, p)) }))
    .filter(p => p.proximity_km <= 3).sort((a,b) => a.proximity_km-b.proximity_km).slice(0,6);
  const empty = !matched.results.length && !matched.connections.length;
  const suggestions = empty ? allRoutes.filter(r => r.stops.some(s =>
    [from,to].filter(Boolean).some(text => journey.matches(text,s.name)) || nearby.some(p => Number(p.terminal_id) === Number(s.terminal_id)))).slice(0,6) : [];
  const otherTypes = empty && type ? journey.plan(allRoutes.map(r=>({...r,availability:avail.get(r.id)})),inputs,resolved,{terminalId,maxFare,availableOnly}) : null;
  return { ...matched, resolved, nearby_terminals: nearby, suggestions,
    alternative_types_available: Boolean(otherTypes && (otherTypes.results.length || otherTypes.connections.length)) };
}

/** Published, verified, unresolved, and non-expired obstruction notices affecting the given routes. */
async function activeObstructions(routeIds) {
  if (!routeIds.length) return [];
  return query(
    `SELECT id, title, location_description, latitude, longitude, description, affected_route_id,
            category, reported_at, starts_at, expires_at,
            verification_status, resolution_status, is_demo, updated_at
       FROM road_obstruction_reports
      WHERE is_published = 1 AND is_demo = 0 AND verification_status = 'verified' AND resolution_status = 'active'
        AND (starts_at IS NULL OR starts_at <= NOW())
        AND (expires_at IS NULL OR expires_at > NOW())
        AND affected_route_id IN (?)
      ORDER BY reported_at DESC`,
    [routeIds]
  );
}

/** Documented alternatives for a route. */
async function alternatives(routeId) {
  const rows = await query('SELECT alternative_route_id, notes FROM route_alternatives WHERE route_id = ?', [routeId]);
  if (!rows.length) return [];
  const alts = await loadRoutes({ ids: rows.map((r) => r.alternative_route_id) });
  const avail = await availability.byRoutes(alts.map((a) => a.id));
  const obstr = await activeObstructions(alts.map((a) => a.id));
  return alts.map((a) => ({
    ...a,
    alternative_notes: rows.find((r) => r.alternative_route_id === a.id)?.notes || null,
    availability: avail.get(a.id),
    obstructions: obstr.filter((o) => o.affected_route_id === a.id),
  }));
}

module.exports = { loadRoutes, search, alternatives, activeObstructions, fareLabel, placeMatches, norm, publicRouteSql };

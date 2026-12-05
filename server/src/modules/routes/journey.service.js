const { query } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
const { publicTerminalSql, usableCoordinates } = require('../terminals/terminal-policy');
const { lineDistance } = require('./route-path.service');

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const matches = (text, label) => {
  const words = norm(text).split(' ').filter(Boolean), value = norm(label);
  return words.length > 0 && words.every(w => value.includes(w));
};
const distance = (a, b) => a && b && usableCoordinates(a) && usableCoordinates(b)
  ? lineDistance([[Number(a.longitude), Number(a.latitude)], [Number(b.longitude), Number(b.latitude)]]) : Infinity;
const stopLocation = s => ({ ...s, latitude: s.latitude ?? s.terminal_latitude, longitude: s.longitude ?? s.terminal_longitude });

async function locations(routes) {
  const terminals = await query(`SELECT t.id AS terminal_id,t.name,t.address,t.barangay,t.latitude,t.longitude,
    p.landmark,STRING_AGG(DISTINCT vt.code::text, ',' ORDER BY vt.code::text) AS vehicle_types
    FROM terminals t JOIN terminal_vehicle_types tv ON tv.terminal_id=t.id
    JOIN vehicle_types vt ON vt.id=tv.vehicle_type_id AND vt.is_active=1
    LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id
    WHERE ${publicTerminalSql('t')} GROUP BY t.id,p.landmark ORDER BY t.name`);
  return [...terminals.map(t => ({ ...t, kind: 'terminal', key: `terminal:${t.terminal_id}`, vehicle_types: t.vehicle_types.split(',') })),
    ...routes.flatMap(r => r.stops.map(s => ({ ...stopLocation(s), kind: 'stop', stop_id: s.id,
      key: `stop:${s.id}`, vehicle_types: [r.vehicle_type], location: r.destination_scope === 'outside_naic' ? 'Registered destination / stop' : 'Naic, Cavite' })))];
}

function searchLocations(all, q) {
  const seen = new Set();
  return all.filter(p => !q || matches(q, [p.name, p.barangay, p.address, p.landmark, p.location].filter(Boolean).join(' ')))
    .filter(p => { const key = p.terminal_id ? `terminal:${p.terminal_id}` : `${norm(p.name)}:${p.latitude}:${p.longitude}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((a, b) => Number(norm(b.name) === norm(q)) - Number(norm(a.name) === norm(q)))
    .slice(0, 25);
}

function resolve(all, input) {
  if (input.terminal_id) {
    const found = all.find(p => Number(p.terminal_id) === input.terminal_id && p.kind === 'terminal');
    if (!found) throw ApiError.badRequest('This terminal is unavailable. Select an active public terminal.');
    return found; // Client labels and coordinates never override the master terminal.
  }
  if (input.stop_id) {
    const found = all.find(p => p.stop_id === input.stop_id);
    if (!found) throw ApiError.badRequest('This stop is unavailable. Select another destination.');
    return found;
  }
  if (usableCoordinates(input)) return { ...input, name: input.name || 'Selected location', kind: 'location' };
  return all.find(p => norm(p.name) === norm(input.name)) || null;
}

function endpointMatches(input, resolved, stop, mode) {
  if (resolved) {
    if (resolved.terminal_id && Number(resolved.terminal_id) === Number(stop.terminal_id)) return true;
    if (resolved.stop_id && resolved.stop_id === stop.id) return true;
    // Walking access/egress is explicit, bounded and never establishes a ride.
    return distance(resolved, stopLocation(stop)) <= 1;
  }
  return matches(input.name, stop.name) || matches(input.name, stop.terminal_name)
    || matches(input.name, stop.terminal_barangay) || matches(input.name, stop.terminal_landmark)
    || (mode === 'from' && matches(input.name, stop.terminal_address));
}

function orientations(route) {
  const forward = { ...route, reverse: false };
  if (!route.bidirectional) return [forward];
  return [forward, { ...route, reverse: true, origin: route.destination, destination: route.origin,
    stops: [...route.stops].reverse().map(s => ({ ...s, is_boarding: s.is_dropoff, is_dropoff: s.is_boarding })) }];
}

function slicedPath(route, a, b) {
  const path = route.path;
  if (!path || path.needs_recalculation || !path.segments?.length) return null;
  const segments = route.reverse ? [...path.segments].reverse().map(s => ({ ...s, geometry: { ...s.geometry, coordinates: [...s.geometry.coordinates].reverse() } })) : path.segments;
  if (a.id === route.stops[0].id && b.id === route.stops.at(-1).id) return { ...path, segments };
  // Slice a single saved road trace at the selected stops, never connect them with a straight line.
  if (segments.length !== 1 || !usableCoordinates(stopLocation(a)) || !usableCoordinates(stopLocation(b))) return null;
  const coords = segments[0].geometry.coordinates;
  const nearest = stop => coords.reduce((best, c, i) => {
    const km = distance(stopLocation(stop), { latitude: c[1], longitude: c[0] });
    return km < best.km ? { i, km } : best;
  }, { i: -1, km: Infinity });
  const start = nearest(a), end = nearest(b);
  if (start.i >= end.i || start.km > .25 || end.km > .25) return null;
  const geometry = { type: 'LineString', coordinates: coords.slice(start.i, end.i + 1) };
  return { ...path, distance_km: lineDistance(geometry.coordinates), duration_seconds: null,
    segments: [{ ...segments[0], geometry }] };
}

function leg(route, a, b) {
  const partial = a.id !== route.stops[0].id || b.id !== route.stops.at(-1).id;
  const path = slicedPath(route, a, b);
  const scopedFare = !route.reverse && route.fares?.find(f=>f.passenger_category==='regular' && f.service_type!=='special'
    && f.fare_type==='stop_to_stop' && f.origin_stop_id===a.id && f.destination_stop_id===b.id);
  const fare = scopedFare || (partial || route.reverse ? null : route.fare);
  return { ...route, stops: route.stops.slice(route.stops.indexOf(a), route.stops.indexOf(b) + 1), path,
    distance_km: path?.distance_km ?? (partial ? null : route.distance_km),
    fare,
    fare_label: fare?.label || (partial || route.reverse ? 'Confirm the fare for these stops with the operator.' : route.fare_label),
    match: { kind: route.requires_transfer ? 'documented_transfer' : 'direct', boarding: a.terminal_name || a.name, dropoff: b.terminal_name || b.name,
      boarding_stop: stopLocation(a), dropoff_stop: stopLocation(b), reverse: route.reverse, partial } };
}

function walk(a, b) {
  const km = distance(a, b);
  return km > .03 && Number.isFinite(km) ? { kind: 'walking', from: a, to: b, proximity_km: km,
    label: 'Walk between locations; check pedestrian access' } : null;
}

/** Bounded breadth-first exploration: at most three registered rides, ranked by transfers then walking. */
function plan(routes, inputs, resolved, { terminalId, maxFare, availableOnly } = {}) {
  const all = routes.flatMap(orientations), journeys = [], seen = new Set();
  const hasFrom = Boolean(inputs.from.name || resolved.from), hasTo = Boolean(inputs.to.name || resolved.to);
  const permitted = legs => (!terminalId || legs.some(l => l.stops.some(s => Number(s.terminal_id) === terminalId)))
    && (!availableOnly || legs.every(l => l.availability?.available > 0))
    && (maxFare == null || (legs.every(l => l.fare?.amount_min != null) && legs.reduce((sum, l) => sum + Number(l.fare.amount_max ?? l.fare.amount_min), 0) <= maxFare));
  if (!hasFrom && !hasTo) return { results: routes.filter(r => permitted([r])), connections: [] };
  function add(legs, walks) {
    if (!permitted(legs)) return;
    const id = legs.map(l => `${l.id}:${l.match.boarding_stop.id}:${l.match.dropoff_stop.id}:${Number(l.reverse)}`).join('|');
    if (seen.has(id)) return;
    seen.add(id);
    const segments = [], startWalk = resolved.from && walk(resolved.from, legs[0].match.boarding_stop);
    if (startWalk) segments.push(startWalk);
    legs.forEach((l, i) => { if (i && walks[i - 1]) segments.push(walks[i - 1]); segments.push({ kind: 'ride', route_id: l.id, vehicle_type: l.vehicle_type, from: l.match.boarding_stop, to: l.match.dropoff_stop }); });
    const endWalk = resolved.to && walk(legs.at(-1).match.dropoff_stop, resolved.to);
    if (endWalk) segments.push(endWalk);
    journeys.push({ journey_id: id, kind: legs.length > 1 ? 'connection' : 'direct', legs, segments,
      transfer_count: legs.length - 1 + legs.reduce((count,l)=>count+(l.requires_transfer?Math.max(1,(l.path?.segments?.length || 1)-1):0),0), transfer_at: legs.slice(1).map(l => l.match.boarding).join(' → '),
      walking_km: segments.filter(s => s.kind === 'walking').reduce((sum, s) => sum + s.proximity_km, 0) });
  }
  let queue = [];
  if (!hasFrom && hasTo && !resolved.to) {
    for (const r of all) if (matches(inputs.to.name,r.name) && r.stops.length > 1)
      add([leg(r,r.stops[0],r.stops.at(-1))],[]);
  }
  for (const r of all) for (let i = 0; i < r.stops.length - 1; i++) {
    const a = r.stops[i];
    if (!a.is_boarding || (hasFrom && !endpointMatches(inputs.from, resolved.from, a, 'from'))) continue;
    if (!hasFrom && i !== 0) continue;
    queue.push({ r, i, legs: [], walks: [] });
  }
  let expanded = 0;
  while (queue.length && expanded++ < 12000) {
    const { r, i, legs, walks } = queue.shift(), a = r.stops[i];
    for (let j = i + 1; j < r.stops.length; j++) {
      const b = r.stops[j];
      if (!b.is_dropoff) continue;
      const nextLegs = [...legs, leg(r, a, b)];
      if ((!hasTo && j === r.stops.length - 1) || (hasTo && endpointMatches(inputs.to, resolved.to, b, 'to'))) add(nextLegs, walks);
      if (!hasFrom || !hasTo || nextLegs.length >= 3) continue;
      for (const next of all) {
        if (nextLegs.some(l => l.id === next.id)) continue;
        for (let k = 0; k < next.stops.length - 1; k++) {
          const c = next.stops[k];
          if (!c.is_boarding) continue;
          const sameTerminal = b.terminal_id && c.terminal_id && Number(b.terminal_id) === Number(c.terminal_id);
          const km = distance(stopLocation(b), stopLocation(c));
          // A shared label alone is insufficient evidence of a transfer location.
          if (!sameTerminal && km > .5) continue;
          queue.push({ r: next, i: k, legs: nextLegs, walks: [...walks, walk(stopLocation(b), stopLocation(c))] });
        }
      }
    }
  }
  journeys.sort((a, b) => a.transfer_count - b.transfer_count || a.walking_km - b.walking_km || a.journey_id.localeCompare(b.journey_id));
  // Keep the least-walking version of each ordered service combination.
  const combinations = new Set();
  const best = journeys.filter(j => {
    if (journeys.some(other => other.transfer_count < j.transfer_count && other.legs.every(l => j.legs.some(x => x.id === l.id && x.reverse === l.reverse)))) return false;
    const key = j.legs.map(l => `${l.id}:${Number(l.reverse)}`).join('|');
    if (combinations.has(key)) return false; combinations.add(key); return true;
  });
  return { results: best.filter(j => j.legs.length === 1).slice(0, 12).map(j => ({ ...j.legs[0], ...j, legs: undefined })),
    connections: best.filter(j => j.legs.length > 1).slice(0, 6) };
}

async function directions(journey, resolved) {
  const roadSegments = [], warnings = [], estimates = [];
  const legs = journey ? journey.legs || [journey] : [];
  const segments = journey?.segments || (resolved.from && resolved.to ? [{ kind: 'navigation', from: resolved.from, to: resolved.to }] : []);
  const { walkingDirections } = require('../terminals/directions.service');
  for (const segment of segments) {
    const ride = segment.kind === 'ride' && legs.find(l => l.id === segment.route_id);
    if (ride?.path?.segments?.length) {
      roadSegments.push(...ride.path.segments);
      estimates.push({ distance_metres: ride.path.distance_km * 1000, duration_seconds: ride.path.duration_seconds });
      continue;
    }
    if (!usableCoordinates(segment.from) || !usableCoordinates(segment.to)) { warnings.push('Directions need valid coordinates for both locations.'); continue; }
    try {
      let result;
      if (ride?.vehicle_type === 'tricycle') {
        const points = [segment.from,segment.to].map(p => [Number(p.longitude),Number(p.latitude)]);
        const env = require('../../config/env');
        const road = env.routing.valhallaBaseUrl ? await require('./tricycle-routing.service').suggestTricycle(points)
          : await require('./osrm.service').suggestOsrm(points,{transport:'tricycle'});
        result = { distance_metres: road.distance_km*1000, duration_seconds: road.duration_seconds,
          path: road.geometry.coordinates.map(([lng,lat])=>({lng,lat})) };
      } else result = await walkingDirections({ ...segment.from, profile: segment.kind === 'walking' ? 'walking' : 'driving' }, segment.to);
      roadSegments.push({ type: segment.kind === 'walking' ? 'walking' : ride?.vehicle_type || 'navigation', road_reviewed: false,
        geometry: { type: 'LineString', coordinates: result.path.map(p => [p.lng, p.lat]) } });
      estimates.push(result);
    } catch (error) { if (!(error instanceof ApiError)) throw error; warnings.push(error.message); }
  }
  return { roadSegments, warnings, suggested_navigation: !journey,
    label: journey ? 'Registered transportation with walking access. Generated road paths are navigation estimates.' : 'Suggested road navigation only — no registered public transportation service or fare is implied.',
    distance_km: !warnings.length && estimates.length === segments.length ? estimates.reduce((s, e) => s + e.distance_metres, 0) / 1000 : null,
    duration_seconds: !warnings.length && estimates.length === segments.length && estimates.every(e => e.duration_seconds != null) ? estimates.reduce((s, e) => s + e.duration_seconds, 0) : null };
}

module.exports = { locations, searchLocations, resolve, plan, directions, distance, matches, slicedPath };

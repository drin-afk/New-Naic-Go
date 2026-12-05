const env = require('../../config/env');
const { ApiError } = require('../../shared/utils/http');

const ROUTING_URLS = {
  walking: 'https://api.openrouteservice.org/v2/directions/foot-walking/geojson',
  driving: 'https://api.openrouteservice.org/v2/directions/driving-car/geojson',
};
const validPoint = (latitude, longitude) => latitude !== null && longitude !== null && latitude !== '' && longitude !== ''
  && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))
  && Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180;
const nonnegative = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

async function walkingDirections(start, terminal, {
  apiKey = env.routing.apiKey,
  valhallaBaseUrl = env.routing.valhallaBaseUrl,
  osrmBaseUrl = env.routing.osrmBaseUrl,
  fetchRoute = fetch,
} = {}) {
  const profile = start?.profile === 'driving' ? 'driving' : 'walking';
  const label = profile === 'driving' ? 'driving' : 'walking';
  if (!validPoint(start.latitude, start.longitude)) throw ApiError.badRequest('Select a valid starting location.');
  if (!validPoint(terminal.latitude, terminal.longitude) || Boolean(terminal.is_demo)) {
    throw ApiError.badRequest('Directions need a valid terminal location.');
  }
  if (!apiKey) {
    if (profile === 'driving') {
      if (valhallaBaseUrl) {
        try { return await valhallaDirections(start, terminal, fetchRoute, valhallaBaseUrl, 'driving'); }
        catch (err) {
          if (err.status === 422 || !osrmBaseUrl) throw err;
          return osrmDrivingDirections(start, terminal, fetchRoute, osrmBaseUrl);
        }
      }
      return osrmDrivingDirections(start, terminal, fetchRoute, osrmBaseUrl);
    }
    return valhallaDirections(start, terminal, fetchRoute, valhallaBaseUrl, 'walking');
  }
  let response;
  try {
    response = await fetchRoute(ROUTING_URLS[profile], {
      method: 'POST', headers: { Authorization: apiKey, 'Content-Type': 'application/json', Accept: 'application/geo+json' },
      body: JSON.stringify({ coordinates: [[Number(start.longitude), Number(start.latitude)], [Number(terminal.longitude), Number(terminal.latitude)]],
        instructions: true, instructions_format: 'text', language: 'en', units: 'm' }),
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    throw new ApiError(error.name === 'TimeoutError' || error.name === 'AbortError' ? 504 : 503,
      `The ${label}-route service could not respond. Try again or open external navigation.`);
  }
  if (!response.ok) {
    if ([400, 404, 413, 422].includes(response.status)) throw new ApiError(422, `No ${label} route was found for these locations. Try a nearby street or open external navigation.`);
    if (response.status === 429) throw new ApiError(503, `${profile === 'driving' ? 'Driving' : 'Walking'} directions have reached their usage limit. Please try later or open external navigation.`);
    throw new ApiError(503, `${profile === 'driving' ? 'Driving' : 'Walking'} directions are temporarily unavailable. You can open external navigation instead.`);
  }
  let feature;
  try { feature = (await response.json()).features?.[0]; } catch { /* Handled below without exposing provider details. */ }
  const coordinates = feature?.geometry?.coordinates;
  const summary = feature?.properties?.summary;
  if (feature?.geometry?.type !== 'LineString' || !Array.isArray(coordinates) || coordinates.length < 2
    || !coordinates.every((point) => Array.isArray(point) && typeof point[0] === 'number' && typeof point[1] === 'number' && validPoint(point[1], point[0]))
    || !nonnegative(summary?.distance) || !nonnegative(summary?.duration)) {
    throw new ApiError(502, `The ${label}-route service returned an invalid route. Please try again.`);
  }
  const segments = Array.isArray(feature.properties.segments) ? feature.properties.segments : [];
  const steps = segments.flatMap((segment) => Array.isArray(segment?.steps) ? segment.steps : [])
    .filter((step) => typeof step.instruction === 'string' && nonnegative(step.distance) && nonnegative(step.duration))
    .map((step) => ({ instruction: step.instruction.slice(0, 500), distance_metres: step.distance, duration_seconds: step.duration }));
  return {
    profile, distance_metres: summary.distance, duration_seconds: summary.duration,
    path: coordinates.map(([longitude, latitude]) => ({ lat: Number(latitude), lng: Number(longitude) })), steps,
    attribution: '© openrouteservice | © OpenStreetMap contributors',
    destination: { id: terminal.id, name: terminal.name, lat: Number(terminal.latitude), lng: Number(terminal.longitude) },
  };
}

module.exports = { walkingDirections };

async function valhallaDirections(start, terminal, fetchRoute, base, profile = 'walking') {
  const isDriving = profile === 'driving';
  const label = isDriving ? 'Driving' : 'Walking';
  if (!base) throw new ApiError(503, `${label} routing is unavailable. Retry later or open external navigation.`);
  const url = new URL(base + '/route');
  url.searchParams.set('json', JSON.stringify({
    locations: [start, terminal].map((p) => ({ lat: Number(p.latitude), lon: Number(p.longitude), radius: 200 })),
    costing: isDriving ? 'auto' : 'pedestrian',
    units: 'kilometers',
  }));
  const { ok, data } = await require('../routes/road-request.service').requestRoadJson(url, { fetchRoute, cacheResponse: false });
  const trip = data.trip;
  if (!ok || trip?.status !== 0) throw new ApiError(422, `No ${label.toLowerCase()} route reaches these locations. Adjust the starting point or open external navigation.`);
  if (!Array.isArray(trip.legs) || !trip.legs.length || !nonnegative(trip.summary?.length) || !nonnegative(trip.summary?.time)) throw new ApiError(502, `${label} provider returned invalid estimates.`);
  const coordinates = [], steps = [];
  for (const leg of trip.legs) {
    const points = require('../routes/tricycle-routing.service').decodeShape(leg.shape);
    if (points.length < 2 || !points.every((p) => validPoint(p[1], p[0]))) throw new ApiError(502, `${label} provider returned invalid geometry.`);
    if (coordinates.length && require('../routes/route-path.service').lineDistance([coordinates.at(-1), points[0]]) > 0.01) throw new ApiError(502, `Disconnected ${label.toLowerCase()} route withheld.`);
    coordinates.push(...(coordinates.length ? points.slice(1) : points));
    for (const step of leg.maneuvers || []) {
      if (typeof step.instruction === 'string' && nonnegative(step.length) && nonnegative(step.time)) {
        steps.push({ instruction: step.instruction.slice(0, 500), distance_metres: step.length * 1000, duration_seconds: step.time });
      }
    }
  }
  const { lineDistance } = require('../routes/route-path.service');
  if (lineDistance([[Number(start.longitude), Number(start.latitude)], coordinates[0]]) > 0.25 || lineDistance([[Number(terminal.longitude), Number(terminal.latitude)], coordinates.at(-1)]) > 0.25) {
    throw new ApiError(422, `The ${label.toLowerCase()} route does not reach the selected points. Adjust the start or retry.`);
  }
  return {
    profile, distance_metres: trip.summary.length * 1000, duration_seconds: trip.summary.time,
    path: coordinates.map(([lng, lat]) => ({ lat, lng })), steps,
    attribution: '© OpenStreetMap contributors | Valhalla',
    destination: { id: terminal.id, name: terminal.name, lat: Number(terminal.latitude), lng: Number(terminal.longitude) },
  };
}

async function osrmDrivingDirections(start, terminal, fetchRoute, base) {
  if (!base) throw new ApiError(503, 'Driving routing is unavailable. Retry later or open external navigation.');
  const waypoints = [[Number(start.longitude), Number(start.latitude)], [Number(terminal.longitude), Number(terminal.latitude)]];
  const suggestion = await require('../routes/osrm.service').suggestOsrm(waypoints, { baseUrl: base, fetchRoute, transport: 'bus' });
  return {
    profile: 'driving',
    distance_metres: suggestion.distance_km * 1000,
    duration_seconds: suggestion.duration_seconds,
    path: suggestion.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    steps: [],
    attribution: suggestion.attribution,
    destination: { id: terminal.id, name: terminal.name, lat: Number(terminal.latitude), lng: Number(terminal.longitude) },
  };
}

const { ApiError } = require('../../shared/utils/http');
const { usableCoordinates } = require('./terminal-policy');

const cache = new Map();
let queue = Promise.resolve(), lastRequest = 0, pending = 0;

// Explicit configuration is required: do not silently enroll a deployment in
// the public Nominatim service. Search is submitted, never autocomplete.
async function geocode(params, { baseUrl = process.env.GEOCODING_BASE_URL, fetchGeocode = fetch } = {}) {
  if (!baseUrl) throw new ApiError(503, 'Address lookup is not configured. Enter the address and select its location on the map.');
  const reverse = params.latitude != null;
  if (reverse && !usableCoordinates(params)) throw ApiError.badRequest('Choose a valid map location.');
  if (!reverse && (typeof params.q !== 'string' || params.q.trim().length < 3 || params.q.length > 150)) throw ApiError.badRequest('Enter at least three characters for the address.');
  const url = new URL(`${baseUrl.replace(/\/$/,'')}/${reverse ? 'reverse' : 'search'}`);
  url.searchParams.set('format','jsonv2'); url.searchParams.set('addressdetails','1');
  if (reverse) { url.searchParams.set('lat',String(params.latitude)); url.searchParams.set('lon',String(params.longitude)); }
  else { url.searchParams.set('q',params.q.trim()); url.searchParams.set('countrycodes','ph'); url.searchParams.set('limit','5'); }
  const key = url.toString(); const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data;
  if (pending >= 10) throw new ApiError(503, 'Address search is busy. Please try again shortly.');
  pending++;
  const job = queue.then(async () => {
    const cached = cache.get(key); if (cached && cached.expires > Date.now()) return cached.data;
    await new Promise(resolve => setTimeout(resolve,Math.max(0,1100-(Date.now()-lastRequest))));
    lastRequest = Date.now();
    let response;
    try { response = await fetchGeocode(url, { headers:{ 'User-Agent':process.env.GEOCODING_USER_AGENT || 'NaicGo municipal transportation guide', Accept:'application/json' }, signal:AbortSignal.timeout(8000) }); }
    catch { throw new ApiError(503, 'Address lookup could not respond. Your selected map pin is retained.'); }
    if (!response.ok) throw new ApiError(503, 'Address lookup is temporarily unavailable. Enter the address manually.');
    let raw; try { raw = await response.json(); } catch { throw new ApiError(502, 'Address lookup returned an unreadable result.'); }
    const data = (reverse ? [raw] : Array.isArray(raw) ? raw : []).filter(r => r && usableCoordinates({ latitude:r.lat, longitude:r.lon })).map(r => ({
      address:String(r.display_name || '').slice(0,255), latitude:Number(r.lat), longitude:Number(r.lon),
      road_name:String(r.address?.road || r.address?.pedestrian || r.address?.footway || '').slice(0,150),
      municipality:String(r.address?.municipality || r.address?.town || r.address?.city || '').slice(0,100),
      province:String(r.address?.state || r.address?.province || '').slice(0,100),
      landmark:String(r.name || r.address?.amenity || r.address?.building || '').slice(0,255),
      barangay:String(r.address?.suburb || r.address?.quarter || r.address?.village || '').slice(0,100),
      attribution:'© OpenStreetMap contributors',
    }));
    if (cache.size >= 300) cache.delete(cache.keys().next().value);
    cache.set(key,{ data, expires:Date.now()+86400000 }); return data;
  });
  queue = job.catch(() => {});
  try { return await job; } finally { pending--; }
}
module.exports = { geocode };

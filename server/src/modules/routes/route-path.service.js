const { ApiError } = require('../../shared/utils/http');
const env = require('../../config/env');
const point = (p) => Array.isArray(p) && p.length===2 && p.every((n) => typeof n==='number' && Number.isFinite(n)) && Math.abs(p[0])<=180 && Math.abs(p[1])<=90;
function lineDistance(coordinates) {
  let km=0;
  for(let i=1;i<coordinates.length;i++) {
    const [x,y]=coordinates[i-1], [a,b]=coordinates[i], rad=Math.PI/180;
    const h=Math.sin((b-y)*rad/2)**2+Math.cos(y*rad)*Math.cos(b*rad)*Math.sin((a-x)*rad/2)**2;
    km+=6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  return km;
}
function validatePath(input, verified=false) {
  if(!input || !Array.isArray(input.segments) || input.segments.length>12) throw ApiError.badRequest('Provide at most 12 route segments.');
  let distance=0;
  for(const s of input.segments) {
    if (!s || typeof s!=='object' || Array.isArray(s)) throw ApiError.badRequest('Each route segment must be an object.');
    if(s.duration_seconds != null && (typeof s.duration_seconds!=='number' || !Number.isFinite(s.duration_seconds) || s.duration_seconds<0 || s.duration_basis!=='routing_estimate')) throw ApiError.badRequest('Travel time must be a valid routing estimate.');
    if(!['bus','jeepney','tricycle'].includes(s.type)) throw ApiError.badRequest('Invalid segment transportation type.');
    if(!Array.isArray(s.waypoints) || s.waypoints.length>50 || !s.waypoints.every(point)) throw ApiError.badRequest('Invalid longitude/latitude waypoints.');
    if(s.geometry != null) {
      if(s.geometry.type!=='LineString' || !Array.isArray(s.geometry.coordinates) || s.geometry.coordinates.length<2 || s.geometry.coordinates.length>20000 || !s.geometry.coordinates.every(point)) throw ApiError.badRequest('Invalid GeoJSON LineString.');
      distance+=typeof s.distance_km==='number' && Number.isFinite(s.distance_km) && s.distance_km>=0?s.distance_km:lineDistance(s.geometry.coordinates);
    }
    if(verified && (!s.geometry || s.road_reviewed!==true)) throw ApiError.badRequest('Every segment needs a reviewed road trace before verification.');
  }
  if(verified && (!input.segments.length || typeof input.evidence_reference!=='string' || input.evidence_reference.trim().length<10 || input.evidence_reference.length>5000)) throw ApiError.badRequest('Verified routes require road geometry and supporting evidence.');
  if(verified && distance<.001)throw ApiError.badRequest('A published route needs a nonzero road distance.');
  for(let i=1;i<input.segments.length;i++) {
    if(verified && !Number.isInteger(input.segments[i].transfer_terminal_id)) throw ApiError.badRequest('Select the transfer terminal for each additional segment.');
    const a=input.segments[i-1].geometry?.coordinates.at(-1), b=input.segments[i].geometry?.coordinates[0];
    if(verified && a && b && lineDistance([a,b])>.25) throw ApiError.badRequest('Transfer segments must meet at the same boarding area (within 250 m).');
  }
  return { segments:input.segments,evidence_reference:String(input.evidence_reference||'').slice(0,5000),approved:verified,
    distance_km:input.segments.length && input.segments.every((s)=>s.geometry) ? Number(distance.toFixed(3)) : null };
}
// A damaged historical record is isolated without discarding its service/stops.
function readSegments(value) {
  try {
    const segments = typeof value==='string' ? JSON.parse(value) : value;
    if (!Array.isArray(segments) || segments.length>12) return null;
    for (const segment of segments) {
      if (!segment || typeof segment!=='object' || !['bus','jeepney','tricycle'].includes(segment.type)) return null;
      const g=segment.geometry;
      if (g!=null && (g.type!=='LineString' || !Array.isArray(g.coordinates) || g.coordinates.length<2 || g.coordinates.length>20000 || !g.coordinates.every(point))) return null;
      if (segment.waypoints!=null && (!Array.isArray(segment.waypoints) || segment.waypoints.length>50 || !segment.waypoints.every(point))) return null;
    }
    return segments;
  } catch { return null; }
}
async function suggestRoad(waypoints,{apiKey=env.routing.apiKey,fetchRoute=fetch,signal}={}) {
  if(!Array.isArray(waypoints)||waypoints.length<2||waypoints.length>50||!waypoints.every(point)) throw ApiError.badRequest('At least two valid road points are required.');
  if(!apiKey) throw new ApiError(503,'Road suggestions are not configured. Set the server OpenRouteService key or import a documented road trace.');
  let response;
  try { response=await fetchRoute('https://api.openrouteservice.org/v2/directions/driving-car/geojson',{method:'POST',headers:{Authorization:apiKey,'Content-Type':'application/json'},body:JSON.stringify({coordinates:waypoints}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000)}); }
  catch(error) { if(signal?.aborted)throw error;throw new ApiError(503,'Road routing could not respond. Your points are retained; no distance was estimated.'); }
  if(!response.ok) throw new ApiError(503,'No road suggestion is available. Review the points or provider configuration.');
  let geometry,summary; try { const feature=(await response.json()).features?.[0];geometry=feature?.geometry;summary=feature?.properties?.summary; } catch {}
  if(!Number.isFinite(summary?.distance) || summary.distance<0 || !Number.isFinite(summary?.duration) || summary.duration<0)throw new ApiError(502,'Provider returned incomplete road distance or duration.');
  const checked=validatePath({segments:[{type:'bus',waypoints,geometry}]});
  if(!geometry) throw new ApiError(502,'Provider returned no usable road geometry.');
  return {...checked,geometry,distance_km:Number.isFinite(summary?.distance)?summary.distance/1000:checked.distance_km,duration_seconds:Number.isFinite(summary?.duration)?summary.duration:null,duration_basis:Number.isFinite(summary?.duration)?'routing_estimate':null,warning:'Suggested driving path only; not an authorized public-transport route.',provider:'openrouteservice'};
}
module.exports={validatePath,suggestRoad,lineDistance,point,readSegments};

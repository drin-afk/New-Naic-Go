const { ApiError }=require('../../shared/utils/http');
const { point,validatePath,lineDistance }=require('./route-path.service');
const { requestRoadJson }=require('./road-request.service');

/** Bounded, serialized road suggestions. These never establish PUV service. */
async function suggestOsrm(waypoints,{ baseUrl=require('../../config/env').routing.osrmBaseUrl,fetchRoute=fetch,signal,transport='bus' }={}) {
  if(!baseUrl)throw new ApiError(503,'Automatic road routing is unavailable. Your pins are retained; contact the system administrator.');
  if(!['bus','jeepney','tricycle'].includes(transport))throw ApiError.badRequest('Choose bus, jeepney or tricycle.');
  signal?.throwIfAborted();
  if(!Array.isArray(waypoints) || waypoints.length<2 || waypoints.length>25 || !waypoints.every(point))throw ApiError.badRequest('Choose between two and twenty-five valid road points.');
  const url=new URL(`${baseUrl.replace(/\/$/,'')}/route/v1/driving/${waypoints.map(p=>p.join(',')).join(';')}`);
  url.search=new URLSearchParams({ overview:'full',geometries:'geojson',steps:'true',alternatives:'false',generate_hints:'false' }).toString();
  url.searchParams.set('radiuses',waypoints.map(()=>200).join(';'));
  if(transport==='tricycle')url.searchParams.set('exclude','motorway');
  const {ok,data}=await requestRoadJson(url,{fetchRoute,signal});
  if(['NoRoute','NoSegment'].includes(data.code))throw new ApiError(422,'No accessible road route reaches both pins. Move the pin closer to a passenger-accessible road.');
  if(!ok)throw new ApiError(503,transport==='tricycle'?'No road suggestion respecting the tricycle motorway exclusion is available. Review the pins or use a compatible routing provider.':'No road suggestion is available from the configured provider.');
    const route=data.routes?.[0];
    if(data.code!=='Ok' || !route?.geometry || !Number.isFinite(route.duration) || route.duration<0 || !Number.isFinite(route.distance) || route.distance<0)throw new ApiError(502,'The road service returned no usable route.');
    if(!Array.isArray(route.legs) || route.legs.some(leg=>!Array.isArray(leg.steps)))throw new ApiError(502,'The road service did not provide enough information to check road accessibility.');
    if(route.legs.some(leg=>leg.steps.some(step=>step.mode==='ferry')))throw new ApiError(422,'The proposed path uses a ferry and was withheld. Select a road-only alignment.');
    if(transport==='tricycle' && route.legs.some(leg=>leg.steps.some(step=>step.intersections?.some(i=>i.classes?.includes('motorway')))))throw new ApiError(422,'The provider returned a motorway despite the tricycle exclusion. The suggestion was withheld.');
    const checked=validatePath({ segments:[{ type:transport,waypoints,geometry:route.geometry,road_reviewed:false }] });
    const coords=route.geometry.coordinates;
    if(lineDistance([coords[0],waypoints[0]])>.25 || lineDistance([coords.at(-1),waypoints.at(-1)])>.25)throw new ApiError(422,'The road service could not reach the selected boarding or drop-off location.');
    const result={ ...checked,geometry:route.geometry,provider:'osrm',distance_km:route.distance/1000,duration_seconds:route.duration,duration_basis:'routing_estimate',
      warning:transport==='tricycle'?'Proposed driving path avoiding motorways. Confirm local tricycle restrictions and actual service roads before publication.':'Proposed driving path and travel time only. Check the actual transportation service before publication.',
      transport,excluded_road_classes:transport==='tricycle'?['motorway']:[],attribution:'© OpenStreetMap contributors | OSRM' };
    return result;
}
module.exports={ suggestOsrm };

const {ApiError}=require('../../shared/utils/http');
const {requestRoadJson}=require('./road-request.service');
const {point,validatePath,lineDistance}=require('./route-path.service');
function decodeShape(shape) {
  if(typeof shape!=='string' || shape.length>200000)throw new ApiError(502,'Invalid road shape.');
  let index=0,lat=0,lon=0;const coordinates=[];
  const delta=()=>{let value=0,shift=0,byte;do{if(index>=shape.length || shift>30)throw new ApiError(502,'Invalid road shape.');byte=shape.charCodeAt(index++)-63;if(byte<0 || byte>63)throw new ApiError(502,'Invalid road shape.');value|=(byte&31)<<shift;shift+=5;}while(byte>=32);return value&1?~(value>>1):value>>1;};
  while(index<shape.length){lat+=delta();lon+=delta();coordinates.push([lon/1e6,lat/1e6]);if(coordinates.length>20000)throw new ApiError(502,'Road shape is too large.');}
  return coordinates;
}
async function suggestTricycle(waypoints,{baseUrl=require('../../config/env').routing.valhallaBaseUrl,fetchRoute=fetch,signal}={}) {
  if(!baseUrl)throw new ApiError(503,'A restriction-aware tricycle routing provider is not configured. Your pins are retained.');
  if(!Array.isArray(waypoints) || waypoints.length<2 || waypoints.length>25 || !waypoints.every(point))throw ApiError.badRequest('Choose two valid pins, with at most 25 road points.');
  const url=new URL(baseUrl.replace(/\/$/,'')+'/route');
  url.searchParams.set('json',JSON.stringify({locations:waypoints.map(([lon,lat])=>({lat,lon,radius:200})),costing:'motor_scooter',
    costing_options:{motor_scooter:{use_highways:0,exclude_highways:true,exclude_tolls:true,exclude_ferries:true,use_ferry:0}},units:'kilometers'}));
  const {ok,data}=await requestRoadJson(url,{fetchRoute,signal});
  if(!ok || data.trip?.status!==0)throw new ApiError(422,'No accessible tricycle road suggestion reaches both pins. Adjust them or try again later.');
  const trip=data.trip;
  if(!trip.summary || !Array.isArray(trip.legs) || !trip.legs.length || !Number.isFinite(trip.summary.time) || trip.summary.time<0 || !Number.isFinite(trip.summary.length) || trip.summary.length<0)throw new ApiError(502,'The road provider returned an incomplete route.');
  if(['has_highway','has_ferry','has_toll'].some(flag=>trip.summary[flag]!==false))throw new ApiError(422,'A restricted highway, toll road or ferry could not be excluded. This tricycle suggestion was withheld.');
  const coordinates=[];
  for(const leg of trip.legs){const points=decodeShape(leg.shape);if(points.length<2)throw new ApiError(502,'The road provider returned an incomplete leg.');if(coordinates.length && lineDistance([coordinates.at(-1),points[0]])>.001)throw new ApiError(502,'Disconnected road legs were withheld.');coordinates.push(...(coordinates.length?points.slice(1):points));}
  const geometry={type:'LineString',coordinates},checked=validatePath({segments:[{type:'tricycle',waypoints,geometry,road_reviewed:false}]});
  if(lineDistance([coordinates[0],waypoints[0]])>.25 || lineDistance([coordinates.at(-1),waypoints.at(-1)])>.25)throw new ApiError(422,'The road provider could not reach the selected boarding or drop-off pin.');
  return {...checked,geometry,provider:'valhalla',transport:'tricycle',costing:'motor_scooter',distance_km:trip.summary.length,duration_seconds:trip.summary.time,duration_basis:'routing_estimate',
    warning:'Proposed road route using a small-motor-vehicle model with highway, toll-road and ferry exclusions. Confirm local tricycle restrictions and actual service roads.',attribution:'© OpenStreetMap contributors | Valhalla'};
}
module.exports={suggestTricycle,decodeShape};

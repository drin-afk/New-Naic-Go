const { asyncHandler,ok,ApiError } = require('../../shared/utils/http');
const { query } = require('../../config/db');
const env = require('../../config/env');
const { suggestRoad,point,lineDistance } = require('./route-path.service');
const { suggestOsrm } = require('./osrm.service');
const { suggestTricycle } = require('./tricycle-routing.service');
exports.previewRoad = asyncHandler(async(req,res)=>{
  const { waypoints,transport='bus' }=req.body;
  if(!['bus','jeepney','tricycle'].includes(transport) || !Array.isArray(waypoints) || waypoints.length<2 || waypoints.length>25 || !waypoints.every(point))throw ApiError.badRequest('Select a transportation type and two valid pins (maximum 25 road points).');
  if(waypoints.length===2 && lineDistance(waypoints)<.001)throw ApiError.badRequest('Place the origin and destination at different boarding and drop-off locations.');
  const controller=new AbortController();
  const cancel=()=>{if(!res.writableEnded)controller.abort();};
  req.once('aborted',cancel);res.once('close',cancel);
  try {
    // Confirmed service geometry takes priority over a generic driving path.
    if(waypoints.length===2 && req.body.use_verified!==false) {
      const rows=await query(`SELECT r.id,p.segments,p.distance_km,p.evidence_reference FROM route_paths p JOIN routes r ON r.id=p.route_id
        JOIN vehicle_types v ON v.id=r.vehicle_type_id WHERE p.approved=1 AND p.needs_recalculation=0 AND r.is_demo=0 AND r.status='active' AND v.code=?`,[transport]);
      for(const row of rows) {
        const segments=require('./route-path.service').readSegments(row.segments);
        if (!segments) continue;
        const s=segments.length===1?segments[0]:null,coords=s?.geometry?.coordinates;
        if(coords?.length>=2 && lineDistance([waypoints[0],coords[0]])<=.025 && lineDistance([waypoints.at(-1),coords.at(-1)])<=.025) {
          return ok(res,{geometry:s.geometry,distance_km:row.distance_km,duration_seconds:s.duration_seconds ?? null,duration_basis:s.duration_basis ?? null,
            provider:'verified_saved_route',source_route_id:row.id,evidence_reference:row.evidence_reference,approved:false,
            warning:'Existing verified service geometry reused. Review the boarding and drop-off pins before saving this route.'});
        }
      }
    }
    let result;
    if(transport==='tricycle' && env.routing.valhallaBaseUrl)result=await suggestTricycle(waypoints,{signal:controller.signal});
    else if(env.routing.osrmBaseUrl)result=await suggestOsrm(waypoints,{signal:controller.signal,transport});
    else if(transport==='tricycle')throw new ApiError(503,'A routing provider supporting motorway avoidance is required for tricycle suggestions. Your pins are retained.');
    else result=await suggestRoad(waypoints,{signal:controller.signal});
    if(!controller.signal.aborted)ok(res,result);
  }catch(error){if(!controller.signal.aborted){if(error instanceof ApiError)return res.status(error.status).json({success:false,message:error.message});throw error;}}
  finally{req.off('aborted',cancel);res.off('close',cancel);}
});

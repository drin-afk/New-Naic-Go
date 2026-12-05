const { asyncHandler, ok } = require('../../shared/utils/http');
const { geocode } = require('./geocoding.service');
const { query } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
exports.searchAddress = asyncHandler(async (req,res) => ok(res,await geocode({ q:req.query.q })));
exports.reverseAddress = asyncHandler(async (req,res) => ok(res,await geocode({ latitude:req.query.latitude, longitude:req.query.longitude })));
exports.destinations = asyncHandler(async(req,res)=>{
  const text=String(req.query.q || '').trim();
  if(text.length<3 || text.length>150)throw ApiError.badRequest('Enter three to 150 characters for the destination.');
  const term='%'+text+'%';
  const terminals=await query("SELECT id AS terminal_id,name,address,latitude,longitude FROM terminals WHERE is_demo=0 AND status<>'archived' AND latitude IS NOT NULL AND longitude IS NOT NULL AND (name ILIKE ? OR address ILIKE ?) ORDER BY name LIMIT 12",[term,term]);
  const stops=await query("SELECT DISTINCT s.name,s.latitude,s.longitude FROM route_stops s JOIN routes r ON r.id=s.route_id WHERE r.is_demo=0 AND r.status<>'archived' AND s.latitude IS NOT NULL AND s.longitude IS NOT NULL AND s.name ILIKE ? ORDER BY s.name LIMIT 12",[term]);
  let external=[],notice=null;
  if(process.env.GEOCODING_BASE_URL)try{external=(await geocode({q:text})).map(r=>({...r,name:r.address}));}catch(error){notice=error.message;}
  const seen=new Set();
  const results=[...terminals,...stops,...external].filter(r=>{const key=r.name+':'+r.latitude+','+r.longitude;if(seen.has(key))return false;seen.add(key);return true;});
  ok(res,{results,notice:notice || (!results.length?'No saved location found. Place the destination pin on the map.':null)});
});

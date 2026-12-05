const fs=require('fs'),{query,pool}=require('../server/src/config/db');
(async()=>{
 const rows=await query("SELECT id,name,latitude,longitude FROM terminals WHERE is_demo=0 AND status='active' AND latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY id");
 const {lineDistance}=require('../server/src/modules/routes/route-path.service');const a=rows[0],b=rows.find(t=>lineDistance([[a.longitude,a.latitude],[t.longitude,t.latitude]])>.3);
 const start={latitude:a.latitude,longitude:a.longitude},destination={id:b.id,name:b.name,latitude:b.latitude,longitude:b.longitude,is_demo:0};const report={origin:a.name,destination:b.name,checks:[]};
 for(const [kind,run] of [['driving',()=>require('../server/src/modules/routes/osrm.service').suggestOsrm([[a.longitude,a.latitude],[b.longitude,b.latitude]],{baseUrl:'https://router.project-osrm.org'})],['walking',()=>require('../server/src/modules/terminals/directions.service').walkingDirections(start,destination,{apiKey:'',valhallaBaseUrl:'https://valhalla1.openstreetmap.de'})]]){
  try{const r=await run();report.checks.push({kind,result:'pass',distance_km:r.distance_km ?? r.distance_metres/1000,duration_seconds:r.duration_seconds,geometry_points:r.geometry?.coordinates?.length ?? r.path?.length,provider:r.provider || r.attribution});}catch(e){report.checks.push({kind,result:'unavailable',message:e.message});}
 }
 fs.writeFileSync('docs/practical-live-routing.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await pool.end();
})().catch(e=>{console.error(e.message);pool.end();process.exitCode=1;});

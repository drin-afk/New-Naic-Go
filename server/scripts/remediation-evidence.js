const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const db=require('../src/config/db'),service=require('../src/modules/routes/route.service'),journey=require('../src/modules/routes/journey.service'),{locationRoutes}=require('../src/modules/routes/location-projection');
const output=path.resolve(__dirname,'../../docs/remediation/evidence');
async function main(){
  const result={timestamp:new Date().toISOString(),routeSearches:[],terminalReview:[],integrity:[],benchmarks:{}};
  const routes=await service.loadRoutes();
  for(const route of routes){
    const from=route.stops[0],to=route.stops.at(-1);
    const found=await service.search({from:route.origin,to:route.destination,fromLocation:{stop_id:from.id},toLocation:{stop_id:to.id}});
    const reverse=await service.search({from:route.destination,to:route.origin,fromLocation:{stop_id:to.id},toLocation:{stop_id:from.id}});
    result.routeSearches.push({id:route.id,code:route.code,searchable:found.results.some(r=>r.id===route.id)||found.connections.some(c=>c.legs.some(r=>r.id===route.id)),reverseMatches:reverse.results.some(r=>r.id===route.id&&r.match.reverse)===route.bidirectional,geometryVertices:route.path?.segments.reduce((n,s)=>n+(s.geometry?.coordinates.length||0),0)||0});
  }
  for(const id of [21,24,25,26,28,30]){
    const [terminal]=await db.query('SELECT id,name,verification_source FROM terminals WHERE id=?',[id]);
    const links=await db.query('SELECT route_id,role FROM route_terminals WHERE terminal_id=?',[id]);
    const stops=await db.query('SELECT id,route_id,stop_order,name FROM route_stops WHERE terminal_id=?',[id]);
    result.terminalReview.push({...terminal,links,stops,publicRoutes:routes.filter(r=>r.stops.some(s=>s.terminal_id===id)).map(r=>r.id),decision:'No new link created. Existing records do not establish a missing approved service.'});
  }
  result.route19=(await db.query('SELECT id,name,origin,destination,source_reference FROM routes WHERE id=19'))[0];
  result.route19.warning=require('../src/modules/routes/route-warnings').routeNameWarning(result.route19);
  const previous=JSON.parse(fs.readFileSync(path.join(output,'backup-restore.json'),'utf8'));
  for(const table of previous.tables){
    const rows=await db.query('SELECT * FROM `'+table.table+'`');
    for(const row of rows){if(table.table==='users')delete row.session_version;if(['email_verification_tokens','password_reset_tokens'].includes(table.table))delete row.target_email;}
    const hash=crypto.createHash('sha256').update(JSON.stringify(rows.map(r=>JSON.stringify(r)).sort())).digest('hex');
    result.integrity.push({table:table.table,rows:rows.length,unchanged:hash===table.sha256,authorizedTokenInvalidation:['email_verification_tokens','password_reset_tokens'].includes(table.table)});
  }
  const samples={before:[],after:[]};
  for(let i=0;i<30;i++)for(const label of (i%2?['after','before']:['before','after'])){
    const start=performance.now();const loaded=label==='before'?await service.loadRoutes():await locationRoutes();
    const found=journey.searchLocations(await journey.locations(loaded),'Naic');
    if(i>=5)samples[label].push(performance.now()-start);
    result.benchmarks[label]={dataAccessBytes:Buffer.byteLength(JSON.stringify(loaded)),suggestionCount:found.length};
  }
  for(const label of ['before','after']){const s=samples[label].sort((a,b)=>a-b);Object.assign(result.benchmarks[label],{samples:s.length,medianMs:s[Math.floor(s.length/2)],p95Ms:s[Math.ceil(s.length*.95)-1]});}
  result.benchmarks.conditions='Same process/pool, unchanged installed public dataset, alternating order, 5 warmup iterations then 25 samples each. Before=full route snapshot; after=focused projection. Local concurrent verification may influence absolute timings.';
  fs.writeFileSync(path.join(output,'transport-integrity-performance.json'),JSON.stringify(result,null,2));
  if(result.routeSearches.some(r=>!r.searchable||!r.reverseMatches)||result.integrity.some(t=>!t.unchanged&&!t.authorizedTokenInvalidation))throw Error('Transport/integrity regression');
  console.log(JSON.stringify({publicRoutes:routes.length,routeChecks:result.routeSearches.length*2,unchangedTables:result.integrity.filter(t=>t.unchanged).length,benchmarks:result.benchmarks},null,2));
}
main().catch(e=>{console.error(e.code || e.message);process.exitCode=1;}).finally(()=>db.pool.end());

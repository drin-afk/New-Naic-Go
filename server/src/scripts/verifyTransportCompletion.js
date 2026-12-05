const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const { query,pool }=require('../config/db');
const { completeTransportData }=require('../modules/transport/completion-runner.service');
const { loadDataset }=require('../modules/transport/completion-dataset');
const { isInNaic }=require('../modules/terminals/naic-boundary');
const { publicTerminalSql }=require('../modules/terminals/terminal-policy');
const { publicFareSql }=require('../modules/fares/fare-publication');
const parse=v=>typeof v==='string'?JSON.parse(v):v;
const root=path.resolve(__dirname,'../../..');
const counts=async()=>Object.fromEntries(await Promise.all(['terminals','routes','route_stops','route_terminals','route_paths','fares','research_sources','research_reviews','terminal_research_entries','route_research_candidates','transport_operators','operator_vehicle_types'].map(async t=>[t,(await query(`SELECT COUNT(*) AS n FROM ${t}`))[0].n])));
const protectedRows=async()=>({terminals:await query("SELECT * FROM terminals WHERE is_demo=0 AND (verification_status='verified' OR publication_state='published' OR updated_by IS NOT NULL) ORDER BY id"),routes:await query("SELECT * FROM routes WHERE is_demo=0 AND (verification_status='verified' OR updated_by IS NOT NULL) ORDER BY id"),paths:await query("SELECT p.* FROM route_paths p JOIN routes r ON r.id=p.route_id WHERE r.is_demo=0 AND (r.verification_status='verified' OR r.updated_by IS NOT NULL) ORDER BY p.route_id")});
(async()=>{
  const initial=await counts(),protectedBefore=await protectedRows();let firstReimport=null,secondReimport=null;
  if(process.argv.includes('--reimport')) {
    firstReimport=await completeTransportData({apply:true});const settled=await counts();
    secondReimport=await completeTransportData({apply:true});assert.deepEqual(await counts(),settled,'Repeated import must preserve table counts');
    assert.equal(secondReimport.terminals_added,0);assert.equal(secondReimport.routes_added,0);assert.deepEqual(await protectedRows(),protectedBefore,'Staff-owned records and paths must remain identical');
  }
  const terminals=await query(`SELECT t.*,CASE WHEN ${publicTerminalSql('t')} THEN 1 ELSE 0 END AS public_visible,(SELECT STRING_AGG(v.code::text, ',' ORDER BY v.code) FROM terminal_vehicle_types tv JOIN vehicle_types v ON v.id=tv.vehicle_type_id WHERE tv.terminal_id=t.id) AS transportation FROM terminals t ORDER BY t.id`);
  const routes=await query('SELECT r.*,v.code AS transportation,p.approved AS geometry_approved,p.segments AS geometry_segments FROM routes r JOIN vehicle_types v ON v.id=r.vehicle_type_id LEFT JOIN route_paths p ON p.route_id=r.id ORDER BY r.id');
  const stops=await query('SELECT * FROM route_stops ORDER BY route_id,stop_order');
  for(const r of routes) {r.stops=stops.filter(s=>s.route_id===r.id);r.geometry_segments=r.geometry_segments?parse(r.geometry_segments):[];r.geometry_summary=r.geometry_segments.map(s=>({provider:s.provider || 'administrator reviewed',points:s.geometry?.coordinates?.length || 0,road_reviewed:s.road_reviewed,duration_seconds:s.duration_seconds ?? null}));delete r.geometry_segments;}
  const realRoutes=routes.filter(r=>!r.is_demo),realTerminals=terminals.filter(t=>!t.is_demo);
  const invalidOrigins=realRoutes.filter(r=>r.status==='active' && r.verification_status==='verified').filter(r=>!r.stops[0]?.terminal_id || !isInNaic(r.stops[0].latitude,r.stops[0].longitude));
  assert.equal(invalidOrigins.length,0,'Every published real route must have a linked Naic origin');
  const relationships=await require('../modules/transport/cleanup.service').checkRelationships(query);
  const [{n:verifiedFares}]=await query(`SELECT COUNT(*) AS n FROM fares f JOIN routes r ON r.id=f.route_id WHERE r.is_demo=0 AND ${publicFareSql()}`);
  const d=loadDataset();
  const result={checked_at:new Date().toISOString(),initial_counts:initial,final_counts:await counts(),first_reimport:firstReimport,second_reimport:secondReimport,
    checks:{protected_records_identical:process.argv.includes('--reimport')?true:null,idempotent_reimport:process.argv.includes('--reimport')?true:null,invalid_published_naic_origins:invalidOrigins.length,foreign_key_relationships_checked:relationships.foreign_keys_checked,orphans:relationships.orphaned_references},
    totals:{terminals:terminals.length,real_terminals:realTerminals.length,demo_terminals:terminals.length-realTerminals.length,public_real_terminals:realTerminals.filter(t=>t.public_visible).length,
      routes:routes.length,real_routes:realRoutes.length,demo_routes:routes.length-realRoutes.length,real_routes_by_type:Object.fromEntries(['bus','jeepney','tricycle'].map(type=>[type,realRoutes.filter(r=>r.transportation===type).length])),
      verified_real_routes:realRoutes.filter(r=>r.verification_status==='verified').length,real_routes_requiring_verification:realRoutes.filter(r=>r.verification_status!=='verified').length,verified_real_fares:verifiedFares,
      real_routes_with_verified_geometry:realRoutes.filter(r=>r.geometry_approved && r.verification_status==='verified').length,
      real_routes_with_unapproved_mapped_geometry:realRoutes.filter(r=>!r.geometry_approved && r.geometry_summary.some(g=>g.provider==='openstreetmap')).length,
      real_routes_with_proposed_road_geometry:realRoutes.filter(r=>!r.geometry_approved && r.geometry_summary.some(g=>g.provider==='osrm')).length,
      source_terminal_nodes_researched:d.terminals.length,source_route_relations_researched:d.routes.length+d.held.length},terminals,routes,
    candidate_routes:await query('SELECT * FROM route_research_candidates ORDER BY research_key'),sources:await query('SELECT source_key,source_type,document_title,document_url,confidence,last_checked_at,retrieval_status,verification_notes FROM research_sources ORDER BY id'),
    remaining_research_targets:d.targets,held_relations:d.held};
  fs.writeFileSync(path.join(root,'docs/transportation-data-completion-inventory.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({totals:result.totals,checks:result.checks,final_counts:result.final_counts},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>pool.end());

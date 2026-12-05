/* Read-only verification of the actual configured local database and public API. */
process.env.NODE_ENV='test';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const request=require('supertest');
const {query,pool}=require('../config/db');
const {dataset,validateTerminals,snapshot}=require('../modules/terminals/coordinate-import.service');
const app=require('../app');
(async()=>{
  const state=await snapshot(query),validation=await validateTerminals(query);
  const publicResponse=await request(app).get('/api/terminals?map=1');assert.equal(publicResponse.status,200);
  const publicRecords=publicResponse.body.data;
  const ui=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../docs/terminal-publication-ui-results.json'),'utf8'));
  const renderedNames=ui.checks.find(check=>check.check==='Every imported physical pin has a rendered marker')?.names || [];
  const rows=[];
  for(const item of dataset.terminals){
    const entry=state.entries.find(row=>row.research_key===item.key);assert.ok(entry,item.name+' missing import evidence');
    const evidence=typeof entry.evidence_json==='string'?JSON.parse(entry.evidence_json):entry.evidence_json;
    assert.equal(evidence.latitude,item.latitude);assert.equal(evidence.longitude,item.longitude);assert.equal(evidence.coordinate_classification,item.coordinate_status);
    const terminal=state.terminals.find(row=>row.id===entry.terminal_id),profile=state.profiles.find(row=>row.terminal_id===entry.terminal_id);
    const alias=['possible_alias','held_for_review'].includes(entry.resolution);
    const publicRecord=publicRecords.find(row=>row.id===entry.terminal_id);
    const checked=validation.records.find(row=>row.id===entry.terminal_id);
    const api=await request(app).get('/api/terminals/'+entry.terminal_id);
    assert.equal(api.status,publicRecord?200:404);
    const rendered=terminal.latitude!=null && renderedNames.some(name=>name===terminal.name || name.startsWith(terminal.name+' ('));
    if(terminal.latitude!=null&&!alias)assert.ok(rendered,terminal.name+' missing browser marker');
    rows.push({name:item.name,id:entry.terminal_id,supplied_latitude:item.latitude,supplied_longitude:item.longitude,
      saved_latitude:alias?null:terminal.latitude,saved_longitude:alias?null:terminal.longitude,
      coordinate_classification:item.coordinate_status,publication_status:profile.publication_status,verification_status:terminal.verification_status,
      api_status:api.status,admin_marker:!alias&&rendered,public_marker:!alias&&Boolean(publicRecord),
      browser_marker_test:alias?'No separate marker by design':terminal.latitude==null?'No saved coordinate':rendered?'Passed on isolated copy of current transport data':'Not tested',
      result:alias?'Possible alias held; candidate coordinates preserved in evidence, not merged or pinned':publicRecord?'Published; API and browser marker tested':profile.publication_status==='unpublished'?'Explicitly unpublished; administrator decision preserved':checked.reasons.join('; '),
      missing_fields:checked.missing_fields});
  }
  const [firstRun]=await query("SELECT before_json FROM terminal_import_runs WHERE action IN ('import','audit_correction') ORDER BY (action='audit_correction') DESC,id LIMIT 1");
  const before=(typeof firstRun.before_json==='string'?JSON.parse(firstRun.before_json):firstRun.before_json).before;
  const verifiedBefore=before.terminals.filter(row=>row.verification_status==='verified');
  for(const terminal of verifiedBefore)assert.deepEqual(state.terminals.find(row=>row.id===terminal.id),terminal,'Verified terminal data changed');
  const stats={existing_before_import:before.terminals.length,total_terminals:state.terminals.length,
    supplied_coordinate_records:dataset.terminals.filter(row=>row.latitude!=null).length,
    admin_markers:state.terminals.filter(row=>row.latitude!=null&&row.longitude!=null).length,public_markers:publicRecords.length,
    approximate_saved_markers:state.profiles.filter(row=>row.coordinate_status==='approximate'&&state.terminals.some(terminal=>terminal.id===row.terminal_id&&terminal.latitude!=null)).length,
    published:publicRecords.length,unverified_all:state.terminals.filter(row=>row.verification_status!=='verified').length,
    unverified_public:publicRecords.filter(row=>row.verification_status!=='verified').length,missing_coordinates:validation.missing_coordinates,
    missing_barangays:state.terminals.filter(row=>!row.barangay).length,missing_operating_hours:state.terminals.filter(row=>!row.operating_hours).length,
    existing_verified_records_preserved:verifiedBefore.length,route_count:(await query('SELECT COUNT(*) AS n FROM routes'))[0].n,
    fare_count:(await query('SELECT COUNT(*) AS n FROM fares'))[0].n,
    route_paths:(await query('SELECT route_id,approved FROM route_paths')).length,
    route_terminal_links:await query('SELECT route_id,terminal_id,role FROM route_terminals ORDER BY route_id,terminal_id')};
  const result={verified_at:new Date().toISOString(),mode:'Read-only actual local database and public API; browser verification on a disposable transport-data copy',stats,records:rows,public_api:publicRecords,
    browser_checks_passed:ui.checks.filter(check=>check.result==='pass').length,browser_checks_failed:ui.checks.filter(check=>check.result==='fail').length};
  const target=path.resolve(__dirname,'../../../docs/terminal-publication-verification.json');fs.writeFileSync(target,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({report:target,stats,records:rows.map(row=>({name:row.name,id:row.id,admin_marker:row.admin_marker,public_marker:row.public_marker,result:row.result}))},null,2));
})().catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(()=>pool.end());

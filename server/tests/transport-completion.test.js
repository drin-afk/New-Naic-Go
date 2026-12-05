const { createDatabase }=require('./fixtures/postgres');
process.env.NODE_ENV='test';
const { test,before,after }=require('node:test');
const assert=require('node:assert/strict');
const postgres=require('../src/config/postgres');
const crypto=require('node:crypto');
const env=require('../src/config/env');
const { assembleWays,buildCandidates,validateDataset,alignmentIssues }=require('../src/modules/transport/completion-model');
const { importCompletion }=require('../src/modules/transport/completion-import.service');
const { suggestOsrm }=require('../src/modules/routes/osrm.service');
const name='naicgo_completion_test_'+crypto.randomBytes(6).toString('hex');let conn,created=false;
const execute=async(sql,params=[])=>(await conn.query(sql,params))[0];
const coordinates=[[120.766,14.3186],[120.768,14.3195],[120.771,14.3218]];
const terminal=(key,name,p)=>({ key,name,latitude:p[1],longitude:p[0],address:'Synthetic municipal test address',vehicle_type:'bus',category:'terminal_facility',source_url:'https://example.test/'+key,source_key:'fixture',notes:'Synthetic test evidence',checked_at:'2026-11-26' });
const dataset=()=>({ version:'synthetic-fixture',checked_at:'2026-11-26',sources:[{key:'fixture',type:'map_node',title:'Synthetic test source',url:'https://example.test/source',confidence:'single_map_listing'}],
  terminals:[terminal('first','Synthetic Alpha',coordinates[0]),terminal('last','Synthetic Beta',coordinates.at(-1))],routes:[{ key:'osm-relation-999',name:'Synthetic route',origin_key:'first',vehicle_type:'bus',destination:'Synthetic Beta',source_key:'fixture',source_url:'https://example.test/route',
    stops:[{name:'Synthetic Alpha',latitude:14.3186,longitude:120.766,is_boarding:true,is_dropoff:false},{name:'Synthetic Beta',latitude:14.3218,longitude:120.771,is_boarding:false,is_dropoff:true}],geometry:{type:'LineString',coordinates},geometry_kind:'mapped',distance_km:0.7,notes:'Synthetic transport fixture only',issues:[] }],held:[],targets:[],fares:[] });
before(async()=>{
  conn=await createDatabase(name,{referenceData:false});created=true;
  await execute("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
});
after(async()=>{if(conn){if(created){assert.match(name,/^naicgo_completion_test_[a-f0-9]{12}$/);await conn.dropTestDatabase();}await conn.end();}await require('../src/config/db').pool.end();});
test('OSM gaps are kept disconnected instead of being replaced by fictitious straight lines',()=>{
  const result=assembleWays({members:[{type:'way',geometry:[{lon:120.76,lat:14.31},{lon:120.77,lat:14.32}]},{type:'way',geometry:[{lon:120.80,lat:14.34},{lon:120.81,lat:14.35}]}]});
  assert.equal(result.geometry,null);assert.equal(result.parts.length,2);assert.match(result.issues[0],/gaps/);
});
test('a route tagged Naic but actually beginning in Trece cannot become a Naic-origin service',()=>{
  const snapshot={nodes:[{id:1,lat:14.28,lon:120.86,tags:{name:'Trece'}},{id:2,lat:14.3,lon:120.94,tags:{name:'Dasma'}}],relations:[{id:1,tags:{route:'bus',bus:'share_taxi',from:'Naic'},members:[{type:'node',ref:1,role:'stop'},{type:'node',ref:2,role:'stop'}]}]};
  const result=buildCandidates(snapshot);assert.equal(result.routes.length,0);assert.equal(result.held.length,1);assert.equal(result.held[0].vehicle_type,'jeepney');
});
test('dataset validation rejects outside-Naic terminals and routes before any write',()=>{
  const d=dataset();d.terminals[0].latitude=15;assert.throws(()=>validateDataset(d),/outside Naic/);
});
test('import creates linked drafts and unapproved mapped geometry, never fares, vehicle counts or verification',async()=>{
  const result=await importCompletion(dataset(),execute);assert.equal(result.terminals_added,2);assert.equal(result.routes_added,1);
  const rows=await execute('SELECT * FROM terminals');assert.ok(rows.every(t=>t.verification_status==='unverified' && t.publication_state==='draft'));
  const [path]=await execute('SELECT * FROM route_paths');assert.equal(path.approved,0);assert.equal(JSON.parse(path.segments)[0].road_reviewed,false);
  assert.deepEqual(await execute('SELECT * FROM fares'),[]);assert.equal(result.fare_placeholders_added,0);
  assert.equal((await execute('SELECT COUNT(*) AS n FROM vehicle_availability_reports'))[0].n,0);
});
test('reimport is idempotent for terminals, routes, stops, source entries, proposals and missing-fare records',async()=>{
  const counts=async()=>Promise.all(['terminals','routes','route_stops','research_reviews','research_sources','terminal_research_entries','fares'].map(async t=>(await execute(`SELECT COUNT(*) AS n FROM ${t}`))[0].n));
  const beforeCounts=await counts();const result=await importCompletion(dataset(),execute);assert.equal(result.terminals_added,0);assert.equal(result.routes_added,0);assert.deepEqual(await counts(),beforeCounts);
});
test('verified administrator pins and text are not overwritten by a matching later source',async()=>{
  await execute("UPDATE terminals SET verification_status='verified',address='Staff protected address' WHERE name='Synthetic Alpha'");
  const d=dataset();d.terminals[0].latitude+=0.0002;d.terminals[0].address='Different source address';d.terminals[0].barangay='Different barangay';
  await importCompletion(d,execute);const [row]=await execute("SELECT * FROM terminals WHERE name='Synthetic Alpha'");assert.equal(row.address,'Staff protected address');assert.equal(row.latitude,14.3186);assert.equal(row.barangay,null);
});
test('ambiguous research aliases preserve the existing identity and do not create a duplicate boarding facility',async()=>{
  const [existing]=await execute("SELECT id FROM terminals WHERE name='Synthetic Beta'");
  await execute("INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES ('held-alias',?,'Held station','possible_alias','{}')",[existing.id]);
  const d=dataset();d.terminals=[{...terminal('new-alias','Held station',coordinates.at(-1)),legacy_key:'held-alias'}];d.routes=[];
  const result=await importCompletion(d,execute);assert.equal(result.terminals_added,0);assert.equal(result.conflicts.length,1);
});
test('OSRM responses remain proposals with honest duration and credentials-free road geometry',async()=>{
  const result=await suggestOsrm([coordinates[0],coordinates.at(-1)],{baseUrl:'https://routing.example.test',fetchRoute:async url=>{assert.equal(url.searchParams.get('steps'),'true');return {ok:true,json:async()=>({code:'Ok',routes:[{geometry:{type:'LineString',coordinates},distance:850,duration:60.5,legs:[{steps:[{mode:'driving'}]}]}]})};}});
  assert.equal(result.approved,false);assert.equal(result.duration_seconds,60.5);assert.equal(result.provider,'osrm');
  await assert.rejects(suggestOsrm([coordinates[0],coordinates.at(-1)],{baseUrl:''}),/unavailable/);
});
test('ferry suggestions and stop orders inconsistent with a road trace are rejected or held',async()=>{
  await assert.rejects(suggestOsrm([coordinates[0],coordinates.at(-1)],{baseUrl:'https://ferry.example.test',fetchRoute:async()=>({ok:true,json:async()=>({code:'Ok',routes:[{geometry:{type:'LineString',coordinates},distance:850,duration:60,legs:[{steps:[{mode:'ferry'}]}]}]})})}),/ferry/);
  assert.match(alignmentIssues([{longitude:coordinates.at(-1)[0],latitude:coordinates.at(-1)[1]},{longitude:coordinates[0][0],latitude:coordinates[0][1]}],{coordinates})[0],/Stop order conflicts/);
});
test('an unsuccessful explicit source refresh retains the checked research bundle',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const file=path.resolve(__dirname,'../../database/research/transport-completion-osm.json');
  const beforeHash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const {refreshCompletion}=require('../src/modules/transport/completion-refresh.service');
  const archiveDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'naicgo-refresh-test-'));
  try { await assert.rejects(refreshCompletion({archiveDir,fetchSource:async()=>({ok:false,status:503})}),/last good evidence retained/); }
  finally { fs.unlinkSync(path.join(archiveDir,'last-refresh-failure.json'));fs.rmdirSync(archiveDir); }
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),beforeHash);
});

let reviews,fixtureReviewIds;
test('bulk review requires accuracy confirmation and rejects a changed record without writing',async()=>{
  const db=require('../src/config/db');
  db.query=async(sql,params=[],connection=conn)=>(await connection.query(sql,params))[0];
  db.transaction=async fn=>{await conn.beginTransaction();try{const result=await fn(conn);await conn.commit();return result;}catch(error){await conn.rollback();throw error;}};
  reviews=require('../src/modules/transport/completion-review.service');
  await execute("INSERT INTO users (id,username,password_hash,full_name,role,status) VALUES (1,'completion_test_admin','synthetic','Synthetic Administrator','admin','active') RETURNING id");
  const d=dataset();d.terminals.forEach((t,i)=>{t.key='approval-'+i;t.name='Approval '+i;});d.routes[0].key='osm-relation-1000';d.routes[0].origin_key='approval-0';d.routes[0].destination='Approval 1';d.routes[0].stops[0].name='Approval 0';d.routes[0].stops[1].name='Approval 1';
  await importCompletion(d,execute);
  const items=(await reviews.completionQueue(execute)).filter(i=>['completion:approval-0','completion:approval-1','completion:osm-relation-1000'].includes('completion:'+i.record.key));fixtureReviewIds=items.map(i=>i.id);
  const body={ids:fixtureReviewIds,action:'publish',revisions:Object.fromEntries(items.map(i=>[i.id,i.revision])),duplicates_confirmed:true};
  await assert.rejects(reviews.reviewCompletion(body,1),/Confirm/);
  const terminal=items.find(i=>i.kind==='terminal');await execute("UPDATE terminals SET description=?,status='active',verification_status='verified' WHERE id=?",['Concurrent municipal correction',terminal.entity_id]);
  await assert.rejects(reviews.reviewCompletion({...body,accuracy_confirmed:true},1),/changed/);
  assert.equal((await execute('SELECT publication_state FROM terminals WHERE id=?',[terminal.entity_id]))[0].publication_state,'draft');
});
test('explicit bulk publication publishes dependencies, reuses route gates and preserves stop identities',async()=>{
  const items=await reviews.completionQueue(execute,fixtureReviewIds);
  assert.ok(items.filter(i=>i.kind==='terminal').every(i=>!i.already_published),'Verified drafts are still unpublished until they pass the public policy');
  const route=items.find(i=>i.kind==='route');const before=await execute('SELECT id FROM route_stops WHERE route_id=? ORDER BY stop_order',[route.entity_id]);
  const result=await reviews.reviewCompletion({ ids:fixtureReviewIds,action:'publish',revisions:Object.fromEntries(items.map(i=>[i.id,i.revision])),accuracy_confirmed:true,duplicates_confirmed:true },1);
  assert.equal(result.published,3);
  assert.equal((await execute('SELECT approved FROM route_paths WHERE route_id=?',[route.entity_id]))[0].approved,1);
  assert.deepEqual(await execute('SELECT id FROM route_stops WHERE route_id=? ORDER BY stop_order',[route.entity_id]),before);
  assert.equal((await execute('SELECT published_by FROM routes WHERE id=?',[route.entity_id]))[0].published_by,1);
  assert.equal((await execute('SELECT COUNT(*) AS n FROM fares WHERE is_current=1'))[0].n,0);
});
test('a later route publication failure rolls back terminal publication in the same batch',async()=>{
  const items=await reviews.completionQueue(execute,fixtureReviewIds);const route=items.find(i=>i.kind==='route');const terminal=items.find(i=>i.kind==='terminal');
  await execute("UPDATE terminals SET publication_state='draft',status='inactive',verification_status='unverified' WHERE id=?",[terminal.entity_id]);
  await execute("UPDATE routes SET status='inactive',verification_status='unverified' WHERE id=?",[route.entity_id]);
  await execute('UPDATE route_stops SET longitude=121 WHERE route_id=? AND stop_order=2',[route.entity_id]);
  const current=await reviews.completionQueue(execute,[terminal.id,route.id]);
  await assert.rejects(reviews.reviewCompletion({ids:current.map(i=>i.id),action:'publish',revisions:Object.fromEntries(current.map(i=>[i.id,i.revision])),accuracy_confirmed:true,duplicates_confirmed:true},1),/endpoints/);
  assert.equal((await execute('SELECT publication_state FROM terminals WHERE id=?',[terminal.entity_id]))[0].publication_state,'draft');
});

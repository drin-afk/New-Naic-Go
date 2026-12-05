const crypto=require('node:crypto');
const { validateDataset,metres }=require('./completion-model');
const { normalizeName,duplicateCandidates }=require('../terminals/terminal.service');
const { isInNaic }=require('../terminals/naic-boundary');

const parse=value=>typeof value==='string'?JSON.parse(value):value;
const missing=value=>value==null || value==='';
const protectedRecord=row=>['verified','needs_review'].includes(row.verification_status) || row.publication_state==='published' || Boolean(row.updated_by);
const destinationKey=name=>/\bpitx\b/i.test(name)?'pitx':normalizeName(name);

async function importCompletion(dataset,execute,actorId=null) {
  validateDataset(dataset);
  const report={ terminals_researched:dataset.terminals.length,terminals_added:0,terminals_updated:0,routes_added:0,routes_updated:0,
    operators_added:0,fare_placeholders_added:0,verified_fares_imported:0,protected_records:[],conflicts:[],records:[] };
  const types=new Map((await execute('SELECT id,code FROM vehicle_types WHERE is_active=1')).map(t=>[t.code,t.id]));
  for(const item of [...dataset.terminals,...dataset.routes])if(!types.has(item.vehicle_type))throw Error(`Activate the supported ${item.vehicle_type} transportation type before importing its records.`);
  const terminals=await execute('SELECT * FROM terminals WHERE is_demo=0 ORDER BY id');
  const entries=await execute('SELECT research_key,terminal_id,claimed_name,resolution FROM terminal_research_entries');
  const resolved=new Map();
  const updatedTerminalIds=new Set();
  const sourceIds=new Map();
  for(const source of dataset.sources) {
    let [row]=await execute('SELECT id FROM research_sources WHERE source_key=?',[source.key]);
    if(!row) {
      const result=await execute(`INSERT INTO research_sources (source_key,source_type,document_title,document_url,organization,confidence,evidence_excerpt,verification_notes,last_checked_at,retrieval_status,content_hash)
        VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,[source.key,source.type,source.title,source.url,source.organization || null,source.confidence,source.finding || null,source.limitations || null,
        source.checked_at || null,source.retrieval_status || 'reviewed_in_browser',source.content_hash || null]);row={ id:result.insertId };
    }
    sourceIds.set(source.key,row.id);
    if(source.key.startsWith('completion-'))await execute('UPDATE research_sources SET document_title=?,document_url=?,evidence_excerpt=?,verification_notes=?,last_checked_at=?,content_hash=?,retrieval_status=? WHERE id=?',
      [source.title,source.url,source.finding || null,source.limitations || null,source.checked_at || null,source.content_hash || null,source.retrieval_status || 'retrieved',row.id]);
  }
  const review=async(type,item,entityId,issues=[])=> {
    const identity='completion:'+item.key;
    const [previous]=await execute('SELECT id,proposal_json FROM research_reviews WHERE identity_key=?',[identity]);
    const proposal={ kind:type,record:item,issues,checked_at:dataset.checked_at,dataset_version:dataset.version,
      source_urls:[item.source_url,...(item.source_urls || [])].filter(Boolean),notice:'Research/import does not confirm or publish a record.' };
    // A source refresh does not reopen a staff decision unless the evidence changed.
    const digest=p=>crypto.createHash('sha256').update(JSON.stringify({ record:p.record,issues:p.issues })).digest('hex');
    if(previous && digest(parse(previous.proposal_json))===digest(proposal))return;
    if(previous)await execute("UPDATE research_reviews SET proposal_json=?,entity_id=?,review_status='pending',reviewed_by=NULL,reviewed_at=NULL WHERE id=?",[JSON.stringify(proposal),entityId || null,previous.id]);
    else await execute(`INSERT INTO research_reviews (identity_key,entity_type,entity_id,source_id,confidence,proposal_json) VALUES (?,?,?,?,?,?) RETURNING id`,
      [identity,type,entityId || null,sourceIds.get(item.source_key) || null,item.confidence || 'map_or_directory',JSON.stringify(proposal)]);
  };

  for(const item of dataset.terminals) {
    const linked=entries.find(e=>[item.legacy_key,item.key].includes(e.research_key));
    let row=linked && terminals.find(t=>t.id===linked.terminal_id);
    let issues=[];
    if(linked && ['possible_alias','held_for_review'].includes(linked.resolution)) {
      issues.push('Existing research holds this physical identity for review; no record or location changed.');
      await review('terminal',item,row?.id,issues);report.conflicts.push({ key:item.key,issues });continue;
    }
    if(!row) {
      const names=[item.name,...(item.aliases || [])].map(normalizeName);
      const matches=terminals.filter(t=>names.includes(normalizeName(t.name)));
      if(matches.length>1){issues.push('More than one existing terminal matches this name.');await review('terminal',item,null,issues);report.conflicts.push({ key:item.key,issues });continue;}
      row=matches[0];
      // The BBS/Town Plaza and close station/platform identities are retained as
      // sourced aliases, not duplicated or silently relocated.
      if(!row)row=terminals.find(t=>t.latitude!=null && t.longitude!=null && metres([t.longitude,t.latitude],[item.longitude,item.latitude])<25
        && (normalizeName(t.address).includes(normalizeName(item.name)) || (item.category==='loading_point' && item.vehicle_type==='bus')));
    }
    if(row && row.latitude!=null && row.longitude!=null && metres([row.longitude,row.latitude],[item.longitude,item.latitude])>100) {
      issues.push('The existing pin conflicts with this source by more than 100 metres. Existing values were preserved.');
      await review('terminal',item,row.id,issues);report.conflicts.push({ key:item.key,issues });continue;
    }
    let action='unchanged';
    if(!row) {
      const nearby=duplicateCandidates(item,terminals);
      if(nearby.some(t=>t.exact_name)){await review('terminal',item,null,['Duplicate identity needs resolution.']);continue;}
      const result=await execute(`INSERT INTO terminals (name,address,barangay,latitude,longitude,operating_hours,description,status,verification_status,is_demo,publication_state,verification_source,created_by)
        VALUES (?,?,?,?,?,?,?,'inactive','unverified',0,'draft',?,?) RETURNING id`,[item.name,item.address,item.barangay || null,item.latitude,item.longitude,item.operating_hours || null,item.notes,item.source_url,actorId]);
      row={ id:result.insertId,name:item.name,address:item.address,description:item.notes,barangay:item.barangay || null,operating_hours:item.operating_hours || null,latitude:item.latitude,longitude:item.longitude,verification_status:'unverified' };
      terminals.push(row);report.terminals_added++;action='added as draft';
      await execute('INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,?)',[row.id,types.get(item.vehicle_type)]);
      await execute(`INSERT INTO terminal_research_profiles (terminal_id,category,municipality,jurisdiction_status,road_access,coordinate_status,publication_status,source_url,identity_status)
        VALUES (?,?,'Naic','documented_naic','needs_review','map_supported','draft',?,'distinct')`,[row.id,item.category,item.source_url]);
      if(nearby.length)issues.push('Nearby boarding points exist. Confirm whether this is a separate facility or a directional loading point.');
    } else if(protectedRecord(row)) {
      report.protected_records.push({ entity:'terminal',id:row.id });action='administrator record preserved';
    } else {
      const changes={};
      for(const key of ['barangay','operating_hours','description']) {
        const value=key==='description'?item.notes:item[key];if(missing(row[key]) && !missing(value))changes[key]=value;
      }
      if(missing(row.latitude) && missing(row.longitude)){changes.latitude=item.latitude;changes.longitude=item.longitude;}
      if(Object.keys(changes).length){await execute(`UPDATE terminals SET ${Object.keys(changes).map(k=>`${k}=?`).join(',')} WHERE id=?`,[...Object.values(changes),row.id]);Object.assign(row,changes);updatedTerminalIds.add(row.id);report.terminals_updated=updatedTerminalIds.size;action='missing fields completed';}
      await execute("INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,?) ON CONFLICT DO NOTHING",[row.id,types.get(item.vehicle_type)]);
    }
    resolved.set(item.key,row.id);
    if(!entries.some(e=>e.research_key===item.key)) {
      await execute('INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,?,?)',
        [item.key,row.id,item.name,normalizeName(row.name)===normalizeName(item.name)?'existing_match':'possible_alias',JSON.stringify(item)]);
    }
    await review('terminal',item,row.id,issues);
    report.records.push({ entity:'terminal',key:item.key,id:row.id,name:row.name,action });
  }

  const routes=await execute('SELECT * FROM routes WHERE is_demo=0 ORDER BY id');
  for(const item of dataset.routes) {
    const originPoint=item.stops[0];
    let originId=resolved.get(item.origin_key);
    if(!originId) {
      const nearby=terminals.filter(t=>t.latitude!=null && t.longitude!=null && isInNaic(t.latitude,t.longitude)
        && metres([t.longitude,t.latitude],[originPoint.longitude,originPoint.latitude])<100);
      const matching=[];
      for(const terminal of nearby)if((await execute('SELECT terminal_id FROM terminal_vehicle_types WHERE terminal_id=? AND vehicle_type_id=?',[terminal.id,types.get(item.vehicle_type)])).length)matching.push(terminal);
      matching.sort((a,b)=>metres([a.longitude,a.latitude],[originPoint.longitude,originPoint.latitude])-metres([b.longitude,b.latitude],[originPoint.longitude,originPoint.latitude]));
      if(matching.length)originId=matching[0].id;
    }
    if(!originId){const issues=['A documented, unambiguous Naic boarding terminal is required before this route can be imported.'];await review('route',item,null,issues);report.conflicts.push({ key:item.key,issues });continue;}
    const origin=terminals.find(t=>t.id===originId);
    const [candidate]=await execute('SELECT route_id FROM route_research_candidates WHERE research_key=?',[item.key]);
    let row=candidate?.route_id?routes.find(r=>r.id===candidate.route_id):routes.find(r=>r.vehicle_type_id===types.get(item.vehicle_type)
      && destinationKey(r.destination)===destinationKey(item.destination) && normalizeName(r.origin)===normalizeName(origin.name));
    let action='unchanged';
    if(!row) {
      let operatorId=null;
      if(item.operator) {
        let [operator]=await execute('SELECT id FROM transport_operators WHERE identity_key=?',[normalizeName(item.operator)]);
        if(!operator){const result=await execute(`INSERT INTO transport_operators (research_key,name,identity_key,source_url,verification_source,notes)
          VALUES (?,?,?,?,?,?) RETURNING id`,['completion-operator-'+crypto.createHash('sha256').update(normalizeName(item.operator)).digest('hex').slice(0,12),item.operator,normalizeName(item.operator),item.source_url,item.source_url,'Mapped operator name; current route assignment requires municipal/operator confirmation.']);operator={ id:result.insertId };report.operators_added++;}
        operatorId=operator.id;
        await execute("INSERT INTO operator_vehicle_types (operator_id,vehicle_type_id) VALUES (?,?) ON CONFLICT DO NOTHING",[operatorId,types.get(item.vehicle_type)]);
      }
      const code='NG-'+item.key.replace('osm-relation-','OSM-').toUpperCase();
      const result=await execute(`INSERT INTO routes (code,name,origin,destination,vehicle_type_id,operator_id,description,status,verification_status,is_demo,source_reference,destination_scope,created_by)
        VALUES (?,?,?,?,?,?,?,'inactive','unverified',0,?,?,?) RETURNING id`,[code,`${origin.name} → ${item.destination}`,origin.name,item.destination,types.get(item.vehicle_type),operatorId,item.notes,item.source_url,
        isInNaic(item.stops.at(-1).latitude,item.stops.at(-1).longitude)?'within_naic':'outside_naic',actorId]);
      row={ id:result.insertId,code,origin:origin.name,destination:item.destination,vehicle_type_id:types.get(item.vehicle_type),operator_id:operatorId,verification_status:'unverified' };routes.push(row);
      await execute('INSERT INTO route_terminals (route_id,terminal_id,role) VALUES (?,?,\'origin\')',[row.id,originId]);
      for(let i=0;i<item.stops.length;i++){const stop=item.stops[i];await execute(`INSERT INTO route_stops (route_id,stop_order,name,terminal_id,latitude,longitude,is_boarding,is_dropoff,notes) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`,
        [row.id,i+1,stop.name,i===0?originId:null,stop.latitude,stop.longitude,stop.is_boarding?1:0,stop.is_dropoff?1:0,'Mapped stop; current use awaits confirmation.']);}
      report.routes_added++;action='added as draft';
    }
    if(protectedRecord(row)) {report.protected_records.push({ entity:'route',id:row.id });action='administrator record preserved';}
    else if(item.geometry && !(await execute('SELECT route_id FROM route_paths WHERE route_id=?',[row.id])).length) {
      const segment={ type:item.vehicle_type,waypoints:[[originPoint.longitude,originPoint.latitude],[item.stops.at(-1).longitude,item.stops.at(-1).latitude]],geometry:item.geometry,road_reviewed:false,
        provider:item.geometry_kind==='proposed'?'osrm':'openstreetmap',source_url:item.source_url,duration_seconds:item.duration_seconds ?? null,duration_basis:item.duration_seconds!=null?'routing_estimate':null };
      require('../routes/route-path.service').validatePath({segments:[segment]});
      await execute('INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km) VALUES (?,?,?,0,?)',[row.id,JSON.stringify([segment]),item.source_url+'; unconfirmed service geometry. '+item.issues.join(' '),item.distance_km]);
      report.routes_updated++;action=action==='added as draft'?action:'missing geometry proposed';
    }
    if(row.operator_id && !protectedRecord(row))await execute("INSERT INTO operator_vehicle_types (operator_id,vehicle_type_id) VALUES (?,?) ON CONFLICT DO NOTHING",[row.operator_id,types.get(item.vehicle_type)]);
    if(!protectedRecord(row))for(let i=0;i<item.stops.length;i++) {
      const stop=item.stops[i],terminalId=resolved.get('osm-node-'+stop.osm_id);
      if(!terminalId || i===0)continue;
      await execute('UPDATE route_stops SET terminal_id=? WHERE route_id=? AND stop_order=? AND terminal_id IS NULL AND name=?',[terminalId,row.id,i+1,stop.name]);
      await execute("INSERT INTO route_terminals (route_id,terminal_id,role) VALUES (?,?,?) ON CONFLICT DO NOTHING",[row.id,terminalId,i===item.stops.length-1?'destination':'intermediate']);
    }
    await execute(`INSERT INTO route_research_candidates (research_key,route_id,origin_terminal_id,destination_name,vehicle_type_id,evidence_reference) VALUES (?,?,?,?,?,?)
      ON CONFLICT (research_key) DO UPDATE SET route_id=COALESCE(route_research_candidates.route_id,EXCLUDED.route_id)`,[item.key,row.id,originId,item.destination,types.get(item.vehicle_type),item.source_url]);
    // Missing fares are represented by the public empty state, never seeded rows.
    await review('route',item,row.id,item.issues);
    report.records.push({ entity:'route',key:item.key,id:row.id,name:row.code || item.name,action });
  }
  for(const item of dataset.held || [])await review('route',item,null,[item.reason]);
  for(const item of dataset.targets || [])await review('destination',item,null,[item.reason]);
  for(const item of dataset.fares || [])await review('fare',item,null,[item.reason]);
  return report;
}
module.exports={ importCompletion,protectedRecord,destinationKey };

const {query,pool}=require('../../config/db');const crypto=require('node:crypto');
const { publicFareSql } = require('../fares/fare-publication');
const sources=require('../../../../database/research/phase13-sources.json');
async function completeness(){
 const [counts]=await query(`SELECT
 (SELECT COUNT(*) FROM terminals) terminals,
 (SELECT COUNT(*) FROM terminals WHERE latitude IS NOT NULL AND longitude IS NOT NULL) terminals_with_coordinates,
 (SELECT COUNT(*) FROM terminals WHERE latitude IS NULL OR longitude IS NULL) terminals_missing_coordinates,
 (SELECT COUNT(*) FROM terminals WHERE verification_status='verified') verified_terminals,
 (SELECT COUNT(*) FROM terminals WHERE verification_status<>'verified') unverified_terminals,
 (SELECT COUNT(*) FROM routes) routes,
 (SELECT COUNT(*) FROM route_paths p JOIN routes r ON r.id=p.route_id WHERE p.approved=1 AND r.verification_status='verified') routes_with_geometry,
 (SELECT COUNT(*) FROM route_research_candidates WHERE destination_name IS NULL) routes_missing_destinations,
 (SELECT COUNT(DISTINCT f.route_id) FROM fares f JOIN routes r ON r.id=f.route_id WHERE r.is_demo=0 AND ${publicFareSql()}) routes_with_documented_fares,
 (SELECT COUNT(*) FROM fares) fare_records,
 (SELECT COUNT(*) FROM fare_rules WHERE effective_until<CURRENT_DATE OR last_reviewed_at IS NULL OR last_reviewed_at<(NOW() - INTERVAL '6 month')) outdated_or_unreviewed_matrices,
 (SELECT COUNT(*) FROM research_reviews WHERE review_status='pending') records_needing_review,
 (SELECT COUNT(*) FROM terminal_research_entries WHERE resolution='possible_alias') duplicate_candidates`);
 const routes=await query(`SELECT r.id,r.code,r.name,vt.code AS vehicle_type,r.verification_status,
 (SELECT STRING_AGG(f.source::text, '; ') FROM fares f WHERE f.route_id=r.id AND r.is_demo=0 AND f.passenger_category='regular' AND f.service_type<>'special' AND ${publicFareSql()}) AS official_source,
 (SELECT MIN(f.amount_min) FROM fares f WHERE f.route_id=r.id AND r.is_demo=0 AND f.passenger_category='regular' AND f.service_type<>'special' AND ${publicFareSql()}) AS fare,
 (SELECT MIN(f.effective_date) FROM fares f WHERE f.route_id=r.id AND r.is_demo=0 AND f.passenger_category='regular' AND f.service_type<>'special' AND ${publicFareSql()}) AS effective_date
 FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id`);
 const {calculateFare,tariffDate}=require('../fares/fare-engine');const date=tariffDate();
 const linked=await query(`SELECT f.*,x.route_id,x.distance_metres,s.document_title FROM route_fare_rules x
 JOIN fare_rules f ON f.id=x.rule_id JOIN research_sources s ON s.id=f.source_id JOIN routes r ON r.id=x.route_id
 WHERE x.approved_by IS NOT NULL AND r.status='active' AND r.verification_status='verified'
 AND f.verification_status='verified' AND f.effective_from<=? AND (f.effective_until IS NULL OR f.effective_until>=?)`,[date,date]);
 for(const route of routes){const applicable=linked.filter(f=>f.route_id===route.id);if(applicable.length!==1)continue;
  try{const f=applicable[0],quote=calculateFare(f,f.distance_metres,'regular',date);route.fare=quote.amount;route.official_source=f.document_title;route.effective_date=f.effective_from;route.fare_label=quote.label;}catch{/* Incomplete tariffs remain unavailable. */}
 }
 counts.routes_with_documented_fares=routes.filter(r=>r.fare!=null).length;
 counts.routes_missing_fares=counts.routes-counts.routes_with_documented_fares;
 return {counts,routes,sources:await query('SELECT * FROM research_sources ORDER BY id'),rules:await query('SELECT f.*,s.document_title,s.document_url FROM fare_rules f JOIN research_sources s ON s.id=f.source_id ORDER BY f.id')};
}
async function fetchWithPermittedRedirects(targetUrl, fetcher = fetch, { maxRedirects = 3, maxRetries = 1, timeoutMs = 12000 } = {}) {
 let current = new URL(targetUrl);
 for (let hop = 0; hop <= maxRedirects; hop++) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
   try {
    const res = await fetcher(current.href, {
     headers: { 'User-Agent': 'NaicGoResearch/1.0 (+local academic research)' },
     redirect: 'manual',
     signal: AbortSignal.timeout(timeoutMs),
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
     const loc = res.headers?.get?.('location');
     if (!loc || hop === maxRedirects) return { res, url: current };
     const next = new URL(loc, current);
     const baseDomain = (host) => host.split('.').slice(-2).join('.');
     const allowed = next.protocol === 'https:' && (
      next.hostname === current.hostname
      || next.hostname.endsWith('.' + current.hostname)
      || current.hostname.endsWith('.' + next.hostname)
      || baseDomain(next.hostname) === baseDomain(current.hostname)
     );
     if (!allowed) return { res, url: current };
     current = next;
     break;
    }
    if ([502, 503, 504].includes(res.status) && attempt < maxRetries) continue;
    return { res, url: current };
   } catch (e) {
    lastError = e;
    if (attempt === maxRetries) throw lastError;
   }
  }
 }
 throw new Error('Too many redirects.');
}
async function fetchSource(source,fetcher=fetch){
 const url=new URL(source.url);
 let robots,robotsUrl=url;
 try{const r=await fetchWithPermittedRedirects(url.origin+'/robots.txt',fetcher);robots=r.res;robotsUrl=r.url;}catch{return {status:'robots_unavailable',notes:'Robots policy could not be checked; source retrieval deferred.'};}
 if(robots.status!==404&&!robots.ok)return {status:'robots_unavailable',notes:`Robots policy HTTP ${robots.status}; retrieval deferred.`};
 if(robots.ok){const text=await robots.text();let applies=false;for(const raw of text.split(/\r?\n/)){const line=raw.split('#')[0].trim();if(/^user-agent:/i.test(line))applies=/\*|naicgoresearch/i.test(line);if(applies&&/^disallow:/i.test(line)){const path=line.split(':').slice(1).join(':').trim();if(path&&url.pathname.startsWith(path))return {status:'robots_disallowed',notes:'Retrieval withheld by robots policy.'};}}}
 let res;try{const docUrl=new URL(url.pathname+url.search,robotsUrl.origin);res=(await fetchWithPermittedRedirects(docUrl,fetcher)).res;}catch{return {status:'unavailable',notes:'Source timed out or could not connect.'};}
 if(!res.ok)return {status:`http_${res.status}`,notes:'No restrictions or rate limits were bypassed.'};
 const reader=res.body?.getReader?.();
 let buffer;
 if(reader){
  let bytes=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>2000000){await reader.cancel();return {status:'too_large',notes:'Source exceeds the 2 MB research fetch limit; document extraction requires a separately reviewed attachment.'};}chunks.push(Buffer.from(value));}
  buffer=Buffer.concat(chunks);
 } else {
  const text=await res.text();buffer=Buffer.from(text,'utf8');if(buffer.length>2000000)return {status:'too_large',notes:'Source exceeds the 2 MB research fetch limit; document extraction requires a separately reviewed attachment.'};
 }
 return {status:'retrieved',hash:crypto.createHash('sha256').update(buffer).digest('hex'),bytes:buffer,body:buffer.toString('utf8'),notes:res.headers?.get?.('content-type')?.includes('pdf')?'PDF archived; no unvalidated OCR fare extraction.':'Retrieved for targeted structured extraction.'};
}
async function runPipeline(runId,{fetcher=fetch}={}){
 const conn=await pool.getConnection();const report={sources_checked:0,sources_created:0,rules_created:0,proposals_created:0,existing_records_updated:0,errors:[],steps:[]};
 try{
  const [[lock]]=await conn.query("SELECT pg_try_advisory_lock(hashtext('naicgo_research_pipeline')) AS acquired");if(lock.acquired!==true)throw Error('Another research run is active.');
  // Holding the sole worker lock proves older running jobs no longer have a
  // live worker (for example after a development-server restart).
  await query("UPDATE research_runs SET status='interrupted',summary_json=jsonb_set(COALESCE(summary_json,'{}'::jsonb),'{interruption}',to_jsonb('Worker ended before completion; rerun research to resume source checks.'::text)) WHERE status='running' AND id<>?",[runId]);
  for(const source of sources){
   const before=await query('SELECT id,content_hash FROM research_sources WHERE source_key=?',[source.key]);
   await query(`INSERT INTO research_sources (source_key,source_type,document_title,document_url,organization,published_date,confidence,verification_notes,evidence_excerpt) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id`,[source.key,source.type,source.title,source.url,source.organization,source.published_date||null,source.confidence,source.notes,source.browsing_findings?JSON.stringify(source.browsing_findings):null]);
   if(!before.length)report.sources_created++;
   const [record]=await query('SELECT id FROM research_sources WHERE source_key=?',[source.key]);
   const missingClasses=source.key==='ltfrb-current-matrices'?['city_bus_ordinary','city_bus_air_conditioned','provincial_bus_ordinary','provincial_bus_regular_aircon','provincial_bus_deluxe','provincial_bus_super_deluxe','provincial_bus_luxury']:source.key==='naic-ordinance-19-2025'?['naic_tricycle']:[];
   for(const vehicle of missingClasses){const r=await query("INSERT INTO fare_rules (rule_key,source_id,vehicle_class,notes) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING id",[vehicle+'-research',record.id,vehicle,'Complete current official matrix/text and route applicability required. Amounts deliberately unknown.']);report.rules_created+=r.affectedRows;}
   let result;try{result=await fetchSource(source,fetcher);}catch(e){result={status:'unavailable',notes:e.message};}
   if(result.bytes){const fs=require('node:fs/promises'),path=require('node:path');const dir=path.join(__dirname,'../../../storage/research');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,result.hash+'.bin'),result.bytes);}
   if(before[0]?.content_hash&&result.hash&&before[0].content_hash!==result.hash)await query("INSERT INTO research_reviews (identity_key,entity_type,source_id,confidence,proposal_json) VALUES (?,'source_conflict',?,?,?) ON CONFLICT DO NOTHING RETURNING id",['source-changed:'+source.key+':'+result.hash.slice(0,16),record.id,source.confidence,JSON.stringify({previous_hash:before[0].content_hash,new_hash:result.hash,notes:'Source content changed. Compare archived versions before changing any verified transportation values.'})]);
   await query("UPDATE research_sources SET retrieval_status=?,last_checked_at=NOW(),retrieved_at=CASE WHEN ?='retrieved' THEN NOW() ELSE retrieved_at END,content_hash=COALESCE(?,content_hash),verification_notes=? WHERE id=?",[result.status,result.status,result.hash||null,source.notes+' '+result.notes,record.id]);
   report.sources_checked++;report.steps.push({source:source.key,status:result.status});if(result.status!=='retrieved')report.errors.push({source:source.key,status:result.status});
   if(source.browsing_findings){for(const [vehicle,amount] of Object.entries(source.browsing_findings)){
    const existing=await query('SELECT id FROM fare_rules WHERE rule_key=?',[vehicle+'-announcement-2026-09-28']);
    await query(`INSERT INTO fare_rules (rule_key,source_id,vehicle_class,base_fare,notes) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id`,[vehicle+'-announcement-2026-09-28',record.id,vehicle.replace('_minimum',''),amount,'Government-announced minimum only. Complete matrix, effective tariff provisions and route applicability are missing; cannot calculate or publish.']);if(!existing.length)report.rules_created++;
   }}
   const proposal={source:source.key,notes:source.notes,missing:source.type==='ordinance_register'?['full approved text','amounts','effective date','discount and special-trip provisions']:['current full tariff or location evidence','administrator review']};
   const inserted=await query("INSERT INTO research_reviews (identity_key,entity_type,source_id,confidence,proposal_json) VALUES (?,'source',?,?,?) ON CONFLICT DO NOTHING RETURNING id",['source:'+source.key,record.id,source.confidence,JSON.stringify(proposal)]);report.proposals_created+=inserted.affectedRows;
   if(source.terminal_research_key&&result.status==='retrieved'){try{
    const node=JSON.parse(result.body).elements?.[0];if(node?.type==='node'&&Number.isFinite(node.lat)&&Number.isFinite(node.lon)&&Math.abs(node.lat)<=90&&Math.abs(node.lon)<=180){const [entry]=await query('SELECT terminal_id FROM terminal_research_entries WHERE research_key=?',[source.terminal_research_key]);
     if(entry){const result=await query("INSERT INTO research_reviews (identity_key,entity_type,entity_id,source_id,confidence,proposal_json) VALUES (?,'terminal',?,?,?,?) ON CONFLICT DO NOTHING RETURNING id",['osm:'+source.key,entry.terminal_id,record.id,source.confidence,JSON.stringify({latitude:node.lat,longitude:node.lon,tags:node.tags,notes:'Map source only; compare address, Naic jurisdiction, road access and boarding point. Existing verified pins are never moved automatically.'})]);report.proposals_created+=result.affectedRows;}
    }
   }catch{report.errors.push({source:source.key,status:'invalid_map_json'});}}
   await query('UPDATE research_runs SET summary_json=? WHERE id=?',[JSON.stringify(report),runId]);
  }
  report.geometries_created=0;report.geometry_skipped=[];
  const routes=await query(`SELECT r.id,r.code,vt.code AS vehicle_type FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id
   WHERE r.verification_status='unverified' AND EXISTS (SELECT 1 FROM route_research_candidates c WHERE c.route_id=r.id)
   AND NOT EXISTS (SELECT 1 FROM route_paths p WHERE p.route_id=r.id)`);
  for(const route of routes){const stops=await query('SELECT latitude,longitude FROM route_stops WHERE route_id=? ORDER BY stop_order',[route.id]);const points=[stops[0],stops.at(-1)];
   if(points.some(p=>!p||p.latitude==null||p.longitude==null)){report.geometry_skipped.push({route:route.code,reason:'Confirmed endpoint coordinates missing'});continue;}
   const origin=await query('SELECT t.id FROM route_terminals rt JOIN terminals t ON t.id=rt.terminal_id WHERE rt.route_id=? AND rt.role=\'origin\' AND '+require('./terminal-policy').publicTerminalSql('t'),[route.id]);if(!origin.length){report.geometry_skipped.push({route:route.code,reason:'Origin terminal scope/publication review required'});continue;}
   try{const waypoints=points.map(p=>[p.longitude,p.latitude]);const suggestion=await require('../routes/route-path.service').suggestRoad(waypoints);await query("INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km) VALUES (?,?,?,0,?) ON CONFLICT DO NOTHING",[route.id,JSON.stringify([{type:route.vehicle_type,waypoints,geometry:suggestion.geometry,road_reviewed:false}]),'Automatically suggested driving geometry; authorization and exact service alignment require review.',suggestion.distance_km]);report.geometries_created++;}
   catch(e){report.geometry_skipped.push({route:route.code,reason:e.message});}
  }
  report.completeness=await completeness();await query("UPDATE research_runs SET status='complete',summary_json=? WHERE id=?",[JSON.stringify(report),runId]);
 }catch(error){report.errors.push({message:error.message});await query("UPDATE research_runs SET status='failed',summary_json=? WHERE id=?",[JSON.stringify(report),runId]);}
 finally{await conn.query("SELECT pg_advisory_unlock(hashtext('naicgo_research_pipeline'))");conn.release();}return report;
}
module.exports={completeness,fetchSource,runPipeline};

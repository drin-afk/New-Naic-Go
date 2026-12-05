const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const { query,transaction,pool }=require('../../config/db');
const { backupDatabase }=require('../../shared/utils/backup');
const { loadDataset }=require('./completion-dataset');
const { importCompletion }=require('./completion-import.service');
const { suggestOsrm }=require('../routes/osrm.service');
const { alignmentIssues }=require('./completion-model');
const { notifyTerminalChange }=require('../terminals/terminal-events');

async function completeTransportData({ actorId=null,runId=null,propose=true,apply=false }={}) {
  const dataset=loadDataset();
  if(!apply)return { mode:'preview',dataset_version:dataset.version,terminals:dataset.terminals.length,routes:dataset.routes.length,held:dataset.held.length,targets:dataset.targets.length };
  const lock=await pool.getConnection();let acquired=false;
  try {
    const [[state]]=await lock.query("SELECT pg_try_advisory_lock(hashtext('naicgo_transport_completion')) AS acquired");
    if(state.acquired!==true)throw Error('Another transportation completion run is active.');acquired=true;
    const backup=backupDatabase();
    const geometry={ proposed:[],unavailable:[] };
    if(propose)for(const route of dataset.routes.filter(r=>!r.geometry)) {
      const waypoints=[[route.stops[0].longitude,route.stops[0].latitude],[route.stops.at(-1).longitude,route.stops.at(-1).latitude]];
      const cacheKey=crypto.createHash('sha256').update(JSON.stringify(waypoints)).digest('hex');
      const dir=path.resolve(__dirname,'../../../storage/research/completion');fs.mkdirSync(dir,{ recursive:true });
      const file=path.join(dir,'road-'+cacheKey+'.json');
      try {
        let cached;try{cached=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
        const suggestion=cached && Date.now()-cached.checked_at<86400000?cached.suggestion:await suggestOsrm(waypoints,{ baseUrl:process.env.OSRM_BASE_URL || 'https://router.project-osrm.org' });
        if(!cached || Date.now()-cached.checked_at>=86400000)fs.writeFileSync(file,JSON.stringify({ checked_at:Date.now(),suggestion }));
        route.geometry=suggestion.geometry;route.distance_km=suggestion.distance_km;route.duration_seconds=suggestion.duration_seconds;route.geometry_kind='proposed';
        route.issues.push('Driving suggestion, not a confirmed transportation alignment. Intermediate stop order must be checked.');
        route.issues.push(...alignmentIssues(route.stops,route.geometry));
        geometry.proposed.push(route.key);
      }catch(error){geometry.unavailable.push({ key:route.key,reason:error.message });}
    }
    const result=await transaction(conn=>importCompletion(dataset,(sql,params)=>query(sql,params,conn),actorId));
    const summary={ ...result,backup,dataset_version:dataset.version,checked_at:dataset.checked_at,geometry,completed_at:new Date().toISOString() };
    if(runId)await query("UPDATE research_runs SET status='complete',summary_json=? WHERE id=?",[JSON.stringify(summary),runId]);
    notifyTerminalChange();return summary;
  } catch(error) {
    if(runId)await query("UPDATE research_runs SET status='failed',summary_json=? WHERE id=?",[JSON.stringify({ error:error.message }),runId]);
    throw error;
  } finally {if(acquired)await lock.query("SELECT pg_advisory_unlock(hashtext('naicgo_transport_completion'))");lock.release();}
}
module.exports={ completeTransportData };

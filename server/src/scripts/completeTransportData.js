const fs=require('node:fs');
const path=require('node:path');
const { pool,query }=require('../config/db');
const { completeTransportData }=require('../modules/transport/completion-runner.service');

(async()=>{
  const apply=process.argv.includes('--apply');
  if(process.argv.includes('--refresh'))console.error('OSM refresh:',JSON.stringify(await require('../modules/transport/completion-refresh.service').refreshCompletion()));
  const result=await completeTransportData({ apply,propose:!process.argv.includes('--no-routing') });
  if(apply) {
    const file=path.resolve(__dirname,'../../../docs/transportation-data-completion-execution.json');
    fs.writeFileSync(file,JSON.stringify(result,null,2)+'\n');
    await query("INSERT INTO audit_logs (action,entity_type,details) VALUES ('transport.completion_imported','research_run',?)",[JSON.stringify({ ...result,records:undefined,protected_records:undefined,conflicts:undefined }).slice(0,4000)]);
  }
  console.log(JSON.stringify(result,null,2));
})().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());

const fs=require('node:fs'),path=require('node:path');
async function migrateGeometryGuard(query){
  const constraints=await query("SELECT constraint_name FROM information_schema.table_constraints WHERE table_schema=current_schema() AND table_name='route_paths' AND constraint_name='chk_route_segment_objects'");
  if(constraints.length)return;
  await query(fs.readFileSync(path.resolve(__dirname,'../../../database/migrations/011_route_geometry_guard.sql'),'utf8'));
}
module.exports={migrateGeometryGuard};
if(require.main===module){const db=require('../config/db');(async()=>{if(!process.argv.includes('--apply')){console.log('Adds a non-destructive route segment shape constraint. Use --apply after isolated validation.');return;}const backup=require('../shared/utils/backup').backupDatabase('geometry-guard');await migrateGeometryGuard(db.query);console.log(JSON.stringify({applied:'011_route_geometry_guard',backup}));})().catch(e=>{console.error(e.code || e.message);process.exitCode=1;}).finally(()=>db.pool.end());}

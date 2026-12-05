const {query,pool}=require('../config/db');
const {backupDatabase}=require('../shared/utils/backup');
const fs=require('fs'),path=require('path');
async function main(){
 const plan=[];
 for(const [table,column,ddl] of [ ['terminals','association_name','VARCHAR(150) NULL'], ['route_paths','needs_recalculation','TINYINT(1) NOT NULL DEFAULT 0'] ]){
   const columns=await query('SHOW COLUMNS FROM '+table);
   if(!columns.some(c=>c.Field===column))plan.push('ALTER TABLE '+table+' ADD COLUMN '+column+' '+ddl);
 }
 const routeColumns=await query('SHOW COLUMNS FROM routes');
 if(routeColumns.find(c=>c.Field==='distance_km').Type!=='decimal(9,3)')plan.push('ALTER TABLE routes MODIFY distance_km DECIMAL(9,3) NULL');
 const counts=await query('SELECT (SELECT COUNT(*) FROM terminals) AS terminals,(SELECT COUNT(*) FROM routes) AS routes,(SELECT COUNT(*) FROM fares) AS fares');
 const ambiguous=await query("SELECT id,name,status,publication_state,verification_status FROM terminals WHERE is_demo=0 AND (latitude IS NULL OR longitude IS NULL OR (publication_state IS NULL AND verification_status<>'verified'))");
 const report={apply:process.argv.includes('--apply'),plan,counts:counts[0],retainedForReview:ambiguous};
 if(report.apply && plan.length){report.backup=backupDatabase('practical-transport');for(const sql of plan)await query(sql);}
 const target=path.resolve(__dirname,'../../../docs/practical-transport-migration.json');fs.writeFileSync(target,JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());

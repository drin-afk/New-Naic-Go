const fs=require('node:fs');const path=require('node:path');const {spawnSync}=require('node:child_process');
const {query,transaction,pool}=require('../config/db');const env=require('../config/env');
const candidates=[
 ['BUS-NAIC-PITX-001','naic-research-01','bus','PITX, Parañaque'],
 ['BUS-NAIC-TANZA-001','naic-research-02','bus','Tanza, Cavite'],
 ['JEEP-NAIC-TRECE-001','naic-research-06','jeepney','Trece Martires'],
 ['JEEP-NAIC-INDANG-001','naic-research-07','jeepney','Indang'],
 ['TRI-NC-001','naic-research-11','tricycle',null],['TRI-CN-001','naic-research-10','tricycle',null],
 ['TRI-CIUDAD-001','naic-research-09','tricycle',null],['TRI-GRAND-001','naic-research-08','tricycle',null],
];
(async()=>{
 if(!process.argv.includes('--apply')) {console.log(JSON.stringify({mode:'dry-run',candidates},null,2));return;}
 if(env.db.name!=='naicgo_db'||!['127.0.0.1','localhost','::1'].includes(env.db.host))throw Error('Local naicgo_db only.');
 const backup=require('../shared/utils/backup').backupDatabase('route-candidates');
 console.log(JSON.stringify({backup:backup.file}));
 const report=await transaction(async(conn)=>{
  let created=0, incomplete=0, skipped=0;
  for(const [code,key,type,destination] of candidates){
   if((await query('SELECT research_key FROM route_research_candidates WHERE research_key=?',[code],conn)).length){skipped++;continue;}
   const [entry]=await query('SELECT terminal_id FROM terminal_research_entries WHERE research_key=?',[key],conn);
   if(!entry?.terminal_id)throw Error('Missing origin research identity: '+key);
   const [terminal]=await query('SELECT * FROM terminals WHERE id=?',[entry.terminal_id],conn);
   const [vt]=await query('SELECT id FROM vehicle_types WHERE code=?',[type],conn);
   const evidence='User-supplied route research, 2026-11-14. Current authorized service, boarding point and road path require LGU/operator verification. No fare or schedule inferred.';
   let routeId=null;
   if(destination){
    const [existing]=await query('SELECT id,origin,destination FROM routes WHERE code=?',[code],conn);
    if(existing) {if(existing.origin!==terminal.name||existing.destination!==destination)throw Error('Route code conflict; manual review needed: '+code);routeId=existing.id;}
    else{
     const row=await query("INSERT INTO routes (code,name,origin,destination,vehicle_type_id,status,verification_status,description) VALUES (?,?,?,?,?,'inactive','unverified',?) RETURNING id",[code,terminal.name+' → '+destination,terminal.name,destination,vt.id,evidence],conn);
     routeId=row.insertId;created++;
     await query("INSERT INTO route_terminals (route_id,terminal_id,role) VALUES (?,?,'origin')",[routeId,terminal.id],conn);
     await query("INSERT INTO route_stops (route_id,stop_order,name,terminal_id,latitude,longitude) VALUES (?,1,?,?,?,?),(?,2,?,NULL,NULL,NULL) RETURNING id",[routeId,terminal.name,terminal.id,terminal.latitude,terminal.longitude,routeId,destination],conn);
    }
   } else incomplete++;
   await query('INSERT INTO route_research_candidates (research_key,route_id,origin_terminal_id,destination_name,vehicle_type_id,evidence_reference) VALUES (?,?,?,?,?,?)',[code,routeId,terminal.id,destination,vt.id,evidence],conn);
  }
  return {created_routes:created,incomplete_tricycle_candidates:incomplete,skipped,geometries_created:0};
 });console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());

// Disposable synthetic browser fixture. Never writes to the installed database.
process.env.NODE_ENV='test';process.env.OSRM_BASE_URL='';process.env.VALHALLA_BASE_URL='';process.env.SMTP_HOST='';
const uiPort=Number(process.env.NAICGO_E2E_UI_PORT||4188),apiPort=Number(process.env.NAICGO_E2E_API_PORT||5299);
if([uiPort,apiPort].some(port=>!Number.isInteger(port)||port<1024||port>65535))throw Error('Invalid isolated test ports');
process.env.CLIENT_ORIGIN='http://127.0.0.1:'+uiPort;
const crypto=require('node:crypto');const name='naicgo_api_test_'+crypto.randomBytes(8).toString('hex');process.env.PGDATABASE=name;
const fs=require('node:fs'),path=require('node:path'),postgres=require('../src/config/postgres'),bcrypt=require('bcrypt');
const env=require('../src/config/env'),db=require('../src/config/db');
let connection,server,created=false,closing=false;
async function close(){if(closing)return;closing=true;server?.closeAllConnections();await new Promise(resolve=>server?server.close(resolve):resolve());await db.pool.end();if(created){if(!/^naicgo_api_test_[a-f0-9]{16}$/.test(name))throw Error('Unsafe cleanup');await connection.dropTestDatabase();}await connection?.end();}
async function main(){
  connection=await require('../tests/fixtures/postgres').createDatabase(name,{referenceData:true});created=true;
  const record=apiPort===5299?'e2e-current.json':`e2e-current-${apiPort}.json`;
  fs.mkdirSync(path.resolve(__dirname,'../../docs/remediation/evidence'),{recursive:true});
  fs.writeFileSync(path.resolve(__dirname,'../../docs/remediation/evidence',record),JSON.stringify({name,createdAt:new Date().toISOString()}));
  const hash=await bcrypt.hash('SyntheticTest123!',10);
  for(const [id,role,status] of [[1,'admin','active'],[2,'commuter','active'],[3,'driver','active'],[4,'driver','pending']]){
    await db.query('INSERT INTO users (id,username,email,password_hash,full_name,role,status) VALUES (?,?,?,?,?,?,?)',[id,id===4?'e2e_pending':'e2e_'+role,`e2e_${id}@example.test`,hash,'Synthetic '+role,role,status]);
    if(role==='driver')await db.query('INSERT INTO driver_profiles (user_id,vehicle_type_id,approval_status) VALUES (?,1,?)',[id,status==='active'?'approved':'pending']);
    if(role==='commuter')await db.query('INSERT INTO commuter_profiles (user_id) VALUES (?)',[id]);
  }
  await require('../tests/fixtures/load-transport')(db.query);
  await db.query("INSERT INTO terminals (id,name,address,latitude,longitude,status,publication_state,published_by) VALUES (21,'Synthetic terminal without registered service','Synthetic fixture',14.34,120.77,'active','published',1)");await db.query('INSERT INTO terminal_vehicle_types VALUES (21,1)');
  await db.query('INSERT INTO vehicle_assignments (driver_id,vehicle_id,route_id,terminal_id,start_date,is_active,assigned_by) VALUES (3,1,3,1,?,1,1)',[require('../src/shared/utils/publication').municipalDate()]);
  await db.query("INSERT INTO driver_reports (reference_no,commuter_id,vehicle_type_id,category,incident_date,description,status) VALUES ('NG-SYNTHETIC-BROWSER',2,1,'overcharging','2026-01-01','Synthetic isolated browser complaint','submitted')");
  await db.query("INSERT INTO users(id,username,email,password_hash,full_name,role,status) VALUES (30,'e2e_bus_driver','e2e_bus@example.test',?,'Synthetic bus driver','driver','active')",[hash]);
  await db.query("INSERT INTO driver_profiles(user_id,vehicle_type_id,approval_status) VALUES (30,3,'approved')");
  await db.query('INSERT INTO vehicle_assignments(driver_id,vehicle_id,route_id,terminal_id,start_date,is_active,assigned_by) VALUES (30,5,5,3,?,1,1)',[require('../src/shared/utils/publication').municipalDate()]);
  await db.query('INSERT INTO terminal_personnel_permissions(terminal_id,user_id,can_manage_schedules,granted_by) VALUES (3,2,TRUE,1)');
  for(let day=1;day<=5;day++)for(const [status,minutes] of [['departed',day*1440+20],['arrived',day*1440]])await db.query("INSERT INTO bus_operation_events(vehicle_id,terminal_id,route_id,status,actor_id,request_id,occurred_at) VALUES (5,3,5,?,30,?,NOW()-(?*INTERVAL '1 minute'))",[status,crypto.randomUUID(),minutes]);
  await require('../src/shared/utils/postgres-metadata').syncSequences(db.query);
  // Keep only the application's pool connected while Playwright runs. Its global
  // teardown may remove this disposable database before stopping the web server.
  await connection.end();
  await db.warmPool();
  const app=require('../src/app');
  if(process.env.NAICGO_E2E_DEBUG_ERRORS==='true'){
    const layer=app._router.stack.find(item=>item.handle.name==='errorHandler'),handler=layer.handle;
    layer.handle=(error,req,res,next)=>{if(!error.status || error.status>=500)console.error('[isolated-e2e]',req.path,error.code||error.message,error.stack);handler(error,req,res,next);};
  }
  server=app.listen(apiPort,'127.0.0.1',()=>console.log('Disposable E2E API ready on '+apiPort));
}
process.once('SIGTERM',()=>close().then(()=>process.exit(0)));process.once('SIGINT',()=>close().then(()=>process.exit(0)));
main().catch(async error=>{console.error(error.code || error.message);await close();process.exitCode=1;});

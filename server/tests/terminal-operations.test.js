process.env.NODE_ENV='test';
const crypto=require('node:crypto');
const name='naicgo_api_test_'+crypto.randomBytes(8).toString('hex');
process.env.PGDATABASE=name;
const {test,before,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const request=require('supertest');
const {createDatabase}=require('./fixtures/postgres');
const db=require('../src/config/db'),env=require('../src/config/env');
const {signSession}=require('../src/shared/utils/tokens');
const app=require('../src/app');
const availability=require('../src/modules/vehicles/availability.service');
const busMonitor=require('../src/modules/vehicles/bus-monitor.service');
const send=(method,url,body,id=1)=>request(app)[method]('/api'+url).set('Cookie',env.cookieName+'='+signSession({id})).send(body);
let connection;
before(async()=>{
  connection=await createDatabase(name,{referenceData:true});
  for(const [id,role] of [[1,'admin'],[2,'driver'],[3,'driver'],[4,'driver'],[5,'commuter'],[6,'driver']]){
    await db.query('INSERT INTO users(id,username,email,password_hash,full_name,role,status) VALUES (?,?,?,?,?,?,?)',[id,'ops_'+id,'ops_'+id+'@example.test','unusable','Synthetic operations '+id,role,'active']);
    if(role==='driver')await db.query("INSERT INTO driver_profiles(user_id,vehicle_type_id,approval_status) VALUES (?,?,'approved')",[id,id===4?3:1]);
  }
  await require('./fixtures/load-transport')(db.query);
  await db.query("INSERT INTO vehicles(id,identifier,vehicle_type_id,status,is_demo) VALUES (2,'SYNTHETIC-TRIKE-2',1,'active',0),(3,'SYNTHETIC-BUS-1',3,'active',0),(4,'SYNTHETIC-BUS-2',3,'active',0) ON CONFLICT(id) DO UPDATE SET identifier=EXCLUDED.identifier,vehicle_type_id=EXCLUDED.vehicle_type_id,status='active',is_demo=0");
  await db.query('INSERT INTO terminal_vehicle_types(terminal_id,vehicle_type_id) VALUES (1,3) ON CONFLICT DO NOTHING');
  await db.query("INSERT INTO route_terminals(route_id,terminal_id,role) VALUES (5,1,'intermediate') ON CONFLICT DO NOTHING");
});
beforeEach(async()=>{
  for(const table of ['bus_operation_events','bus_operations','bus_schedules','terminal_personnel_permissions','terminal_availability_settings','vehicle_availability_reports','vehicle_assignments'])await db.query('DELETE FROM '+table);
  await db.query("UPDATE users SET status='active'");
  await db.query("UPDATE driver_profiles SET approval_status='approved'");
  await db.query(`INSERT INTO vehicle_assignments(driver_id,vehicle_id,terminal_id,route_id,start_date,is_active) VALUES
    (2,1,1,3,CURRENT_DATE,1),(3,2,1,3,CURRENT_DATE,1),(4,3,3,5,CURRENT_DATE,1)`);
});
after(async()=>{await db.pool.end();await connection?.dropTestDatabase();});
const driverBody=(vehicle=1,action='available')=>({vehicle_id:vehicle,status:['available','waiting','arrived'].includes(action)?'available':'unavailable',operational_action:action,request_id:crypto.randomUUID()});
const busBody=(status,revision=0,extra={})=>({terminal_id:3,route_id:5,vehicle_id:3,status,revision,request_id:crypto.randomUUID(),...extra});
async function bus(status,revision=0,extra={},id=4){const r=await send('post','/operations/buses',busBody(status,revision,extra),id);assert.equal(r.status,201,JSON.stringify(r.body));return r;}

test('registered verified drivers produce deduplicated counts and all availability colors',async()=>{
  assert.equal((await availability.byTerminal(1)).indicator,'gray');
  await Promise.all([send('post','/driver/availability',driverBody(1,'waiting'),2),send('post','/driver/availability',driverBody(2),3)]).then(rs=>rs.forEach(r=>assert.equal(r.status,201)));
  let a=await availability.byTerminal(1);assert.equal(a.available_drivers,2);assert.equal(a.ready_vehicles,2);assert.equal(a.indicator,'orange');
  await send('put','/admin/operations/settings/1',{fresh_minutes:15,limited_threshold:1,monitoring_enabled:true});
  assert.equal((await availability.byTerminal(1)).indicator,'green');
  await Promise.all([send('post','/driver/availability',driverBody(1,'on_trip'),2),send('post','/driver/availability',driverBody(2,'unavailable'),3)]);
  a=await availability.byTerminal(1);assert.equal(a.available,0);assert.equal(a.ready_vehicles,0);assert.equal(a.indicator,'red');
});
test('simultaneous retries create one history record; reused keys cannot change payload',async()=>{
  const body=driverBody();const rs=await Promise.all(Array.from({length:6},()=>send('post','/driver/availability',body,2)));
  rs.forEach(r=>assert.equal(r.status,201));assert.equal(new Set(rs.map(r=>r.body.data.id)).size,1);
  assert.equal((await db.query('SELECT count(*) n FROM vehicle_availability_reports'))[0].n,1);
  assert.equal((await send('post','/driver/availability',{...body,operational_action:'unavailable',status:'unavailable'},2)).status,409);
});
test('drivers cannot update other vehicles or terminals; pending/suspended drivers cannot report',async()=>{
  assert.equal((await send('post','/driver/availability',{...driverBody(),terminal_id:3},2)).status,403);
  assert.equal((await send('post','/driver/availability',driverBody(2),2)).status,403);
  await db.query("UPDATE driver_profiles SET approval_status='pending' WHERE user_id=2");assert.equal((await send('post','/driver/availability',driverBody(),2)).status,403);
  await db.query("UPDATE users SET status='suspended' WHERE id=3");assert.equal((await send('post','/driver/availability',driverBody(2),3)).status,401);
});
test('heartbeat expiry and stale estimates never revive inactive reports',async()=>{
  await send('post','/driver/availability',driverBody(),2);
  await db.query("UPDATE vehicle_availability_reports SET last_seen_at=NOW()-INTERVAL '151 seconds'");
  assert.equal((await availability.byTerminal(1)).indicator,'gray');
  await send('post','/driver/availability/heartbeat',{},2);
  assert.equal((await availability.byTerminal(1)).available,0);
  await send('post','/driver/availability',driverBody(1,'arrived'),2);
  assert.equal((await availability.byTerminal(1)).ready_vehicles,1);
  await db.query("UPDATE vehicle_availability_reports SET last_seen_at=NULL,reported_at=LOCALTIMESTAMP-INTERVAL '121 minutes'");
  assert.equal((await availability.byTerminal(1)).indicator,'gray');
});
test('returning/on-trip drivers are not ready until they confirm arrival',async()=>{
  for(const action of ['available','returning','on_trip','arrived']){
    assert.equal((await send('post','/driver/availability',driverBody(1,action),2)).status,201);
    assert.equal((await availability.byTerminal(1)).ready_vehicles,['available','arrived'].includes(action)?1:0);
  }
});
test('guest terminal search, map payload and details contain current counts without driver identity',async()=>{
  await send('post','/driver/availability',driverBody(),2);
  for(const endpoint of ['/terminals?q=Town','/terminals?map=1','/terminals/1']){
    const r=await request(app).get('/api'+endpoint);assert.equal(r.status,200,JSON.stringify(r.body));
    const terminal=Array.isArray(r.body.data)?r.body.data.find(t=>t.id===1):r.body.data;
    assert.equal(terminal.availability.available_drivers,1);assert.equal(terminal.availability.ready_vehicles,1);assert.equal(terminal.availability.by_type.tricycle.available_drivers,1);assert.equal(terminal.availability.by_type.bus.available_drivers,0);
    assert.ok(!('driver_id' in terminal.availability.vehicles[0]));assert.ok(terminal.availability.vehicles[0].expires_at);
  }
});
test('draft terminal operational reports and settings remain private even on a published route',async()=>{
  const [old]=await db.query('SELECT publication_state FROM terminals WHERE id=2');
  try{
    await db.query("UPDATE terminals SET publication_state='draft' WHERE id=2");
    await db.query('UPDATE vehicle_assignments SET terminal_id=2 WHERE vehicle_id=1');
    await send('put','/admin/operations/settings/2',{fresh_minutes:7,limited_threshold:5,monitoring_enabled:true});
    assert.equal((await send('post','/driver/availability',driverBody(),2)).status,201);
    const response=await request(app).get('/api/availability?terminal_id=2');
    assert.equal(response.status,200);assert.equal(response.body.data.available_drivers,0);assert.equal(response.body.data.vehicles.length,0);
    assert.equal(response.body.data.fresh_window_minutes,env.availabilityFreshMinutes);
    assert.equal((await availability.list()).available_drivers,0);
    assert.equal((await availability.byRoutes([3])).get(3).available_drivers,0);
  }finally{await db.query('UPDATE terminals SET publication_state=? WHERE id=2',[old.publication_state]);}
});

test('bus arrivals, boarding, ready and actual departures retain immutable event times',async()=>{
  await bus('arrived');await bus('boarding',1);await bus('ready',2);
  let m=(await busMonitor.byTerminals([3])).get(3);assert.equal(m.buses_at_terminal,1);assert.equal(m.routes[0].status,'Ready for Departure');
  const before=Date.now();await bus('departed',3);
  m=(await busMonitor.byTerminals([3])).get(3);assert.equal(m.buses_at_terminal,0);assert.ok(new Date(m.routes[0].last_departure_at).getTime()>=before-1000);
  assert.equal(m.routes[0].expected_arrival_at,null);assert.equal(m.routes[0].arrival_message,'Next arrival not yet available');
  const history=await send('get','/admin/operations/history');assert.equal(history.status,200);assert.equal(history.body.data.length,4);
  const time=history.body.data[0].occurred_at;
  await bus('incoming',4);assert.equal((await send('get','/admin/operations/history')).body.data.find(e=>e.status==='departed').occurred_at,time);
});
test('multiple registered buses count once each, including a bus delayed at the terminal',async()=>{
  await bus('arrived');await bus('delayed',1,{note:'Synthetic terminal delay'});
  await bus('arrived',0,{vehicle_id:4},1);
  assert.equal((await busMonitor.byTerminals([3])).get(3).buses_at_terminal,2);
});

test('unknown/past/unreliable ETA, delayed bus, and passed estimate are handled explicitly',async()=>{
  await bus('incoming');let r=(await busMonitor.byTerminals([3])).get(3).routes[0];assert.equal(r.waiting_minutes,null);assert.equal(r.status,'Incoming');
  await bus('awaiting_schedule',1);assert.equal((await busMonitor.byTerminals([3])).get(3).routes[0].status,'Awaiting Schedule');
  await bus('incoming',2);
  const future=new Date(Date.now()+15*60000).toISOString();
  assert.equal((await send('post','/operations/buses',busBody('incoming',3,{expected_arrival_at:future}),4)).status,400);
  assert.equal((await send('post','/operations/buses',busBody('incoming',1,{expected_arrival_at:'2020-01-01T10:00:00+08:00',estimate_source:'Synthetic test dispatcher'}),4)).status,400);
  await bus('delayed',3,{expected_arrival_at:future,estimate_source:'Synthetic test dispatcher'});
  r=(await busMonitor.byTerminals([3])).get(3).routes[0];assert.equal(r.status,'Delayed');assert.ok(r.waiting_minutes>=14&&r.waiting_minutes<=15);
  await db.query("UPDATE bus_operations SET expected_arrival_at=NOW()-INTERVAL '1 minute'");
  r=(await busMonitor.byTerminals([3])).get(3).routes[0];assert.equal(r.expected_arrival_at,null);assert.equal(r.waiting_minutes,null);assert.equal(r.estimate_passed,true);
});
test('bus retries and stale revisions prevent duplicate departures and conflicting writes',async()=>{
  assert.equal((await send('post','/operations/buses',busBody('departed'),4)).status,409);
  await bus('arrived');
  const body=busBody('departed',1);
  const responses=await Promise.all([send('post','/operations/buses',body,4),send('post','/operations/buses',body,4)]);
  responses.forEach(r=>assert.equal(r.status,201,JSON.stringify(r.body)));
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='departed'"))[0].n,1);
  assert.equal((await send('post','/operations/buses',busBody('incoming',1),4)).status,409);
});
test('personnel permissions are terminal-scoped, revocable, and schedule access is separate',async()=>{
  const body=busBody('arrived');
  assert.equal((await send('post','/operations/buses',body,5)).status,403);
  assert.equal((await request(app).post('/api/operations/buses').send(body)).status,401);
  assert.equal((await send('put','/admin/operations/personnel',{terminal_id:3,user_id:5,can_manage_schedules:false,enabled:true},5)).status,403);
  assert.equal((await send('put','/admin/operations/personnel',{terminal_id:3,user_id:5,can_manage_schedules:false,enabled:true})).status,200);
  await bus('arrived',0,{},5);
  assert.equal((await send('post','/operations/buses',busBody('incoming',1,{terminal_id:1}),5)).status,403);
  const schedule={terminal_id:3,route_id:5,scheduled_departure_at:new Date(Date.now()+3600000).toISOString(),source_reference:'Synthetic schedule fixture only'};
  assert.equal((await send('post','/operations/schedules',schedule,5)).status,403);
  await send('put','/admin/operations/personnel',{terminal_id:3,user_id:5,can_manage_schedules:true,enabled:true});
  assert.equal((await send('post','/operations/schedules',schedule,5)).status,201);
  await send('put','/admin/operations/personnel',{terminal_id:3,user_id:5,can_manage_schedules:false,enabled:false});
  assert.equal((await send('post','/operations/buses',busBody('boarding',1),5)).status,403);
});
test('sourced schedules support estimates, editing, cancellation and consumption on arrival',async()=>{
  const schedule={terminal_id:3,route_id:5,vehicle_id:3,scheduled_departure_at:new Date(Date.now()+3600000).toISOString(),expected_arrival_at:new Date(Date.now()+1800000).toISOString(),source_reference:'Synthetic published schedule'};
  const saved=await send('post','/operations/schedules',schedule);assert.equal(saved.status,201,JSON.stringify(saved.body));
  let m=(await busMonitor.byTerminals([3])).get(3);assert.ok(m.routes[0].expected_arrival_at);assert.equal(m.routes[0].estimate_kind,'schedule');
  await db.query("UPDATE bus_schedules SET expected_arrival_at=NOW()-INTERVAL '1 minute'");
  m=(await busMonitor.byTerminals([3])).get(3);assert.equal(m.routes[0].status,'Arrival unconfirmed');assert.equal(m.routes[0].expected_arrival_at,null);
  await bus('arrived');m=(await busMonitor.byTerminals([3])).get(3);assert.equal(m.routes[0].expected_arrival_at,null);
  const updated=await send('post','/operations/schedules',{...schedule,id:saved.body.data.id,is_active:false});assert.equal(updated.status,201);
  assert.equal((await db.query('SELECT is_active FROM bus_schedules WHERE id=?',[saved.body.data.id]))[0].is_active,false);
});
test('admin monitor includes unreported/inactive drivers and audit review; disabled monitoring is gray',async()=>{
  await send('post','/driver/availability',driverBody(),2);
  await db.query("UPDATE vehicle_availability_reports SET last_seen_at=NOW()-INTERVAL '151 seconds'");
  await send('post','/driver/availability',{...driverBody(),terminal_id:3},2);
  const m=await send('get','/admin/operations');assert.equal(m.status,200,JSON.stringify(m.body));
  assert.ok(Array.isArray(m.body.data.terminals[0].vehicle_types));
  assert.ok(m.body.data.drivers.some(d=>d.driver_status==='inactive'));assert.ok(m.body.data.drivers.some(d=>d.driver_status==='unreported'));
  assert.ok(m.body.data.review.some(e=>e.action==='driver.availability_denied'));
  assert.equal((await send('get','/admin/operations',undefined,5)).status,403);
  await send('put','/admin/operations/settings/1',{fresh_minutes:15,limited_threshold:2,monitoring_enabled:false});
  assert.equal((await availability.byTerminal(1)).indicator,'gray');
  await send('post','/driver/availability',driverBody(3),4);
  assert.equal((await availability.list()).available_drivers,1);
});
test('additive migration is repeatable and preserves every existing table row count',async()=>{
  const tables=(await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).map(t=>t.tablename);
  const counts=async()=>Promise.all(tables.map(t=>db.query('SELECT count(*) n FROM '+t).then(r=>r[0].n)));
  const before=await counts();await require('../src/scripts/migrateTerminalOperations').migrateTerminalOperations(db.query);assert.deepEqual(await counts(),before);
});
test('database interruptions return controlled 503 responses',async()=>{
  const original=db.pool.query;
  db.pool.query=async()=>{throw Object.assign(new Error('Synthetic offline database'),{code:'ECONNREFUSED'});};
  try{assert.equal((await request(app).get('/api/terminals/1')).status,503);assert.equal((await request(app).get('/api/health')).status,503);
    db.pool.query=async()=>{throw new Error('timeout exceeded when trying to connect');};
    assert.equal((await request(app).get('/api/terminals/1')).status,503);}
  finally{db.pool.query=original;}
});

async function driverBus(action){const response=await send('post','/driver/availability',driverBody(3,action),4);assert.equal(response.status,201,JSON.stringify(response.body));return response;}
test('four driver states automatically record bus cycles and never duplicate physical events',async()=>{
  const before=Date.now();await driverBus('available');
  let monitor=(await busMonitor.byTerminals([3])).get(3);assert.equal(monitor.buses_at_terminal,1);
  await Promise.all(Array.from({length:5},()=>driverBus('on_trip')));
  const [departure]=await db.query("SELECT occurred_at FROM bus_operation_events WHERE status='departed'");
  assert.ok(new Date(departure.occurred_at).getTime()>=before-1000);
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='departed'"))[0].n,1);
  monitor=(await busMonitor.byTerminals([3])).get(3);assert.equal(monitor.buses_at_terminal,0);assert.equal(monitor.routes[0].status,'Departed');
  await driverBus('returning');assert.equal((await busMonitor.byTerminals([3])).get(3).buses_at_terminal,0);
  await driverBus('available');await driverBus('available');
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='arrived'"))[0].n,2);
  assert.equal((await busMonitor.byTerminals([3])).get(3).buses_at_terminal,1);
  await driverBus('unavailable');assert.equal((await busMonitor.byTerminals([3])).get(3).buses_at_terminal,0);
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='departed'"))[0].n,1);
  assert.equal((await availability.byTerminal(3)).available_drivers,0);
  assert.equal(new Date((await db.query("SELECT occurred_at FROM bus_operation_events WHERE status='departed'"))[0].occurred_at).toISOString(),new Date(departure.occurred_at).toISOString());
});
test('unavailable and returning reports alone never invent departure or arrival times',async()=>{
  for(const state of ['unavailable','on_trip','returning','unavailable'])await driverBus(state);
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status IN ('departed','arrived')"))[0].n,0);
  await driverBus('available');await driverBus('unavailable');await driverBus('available');
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='arrived'"))[0].n,1);
  await db.query("UPDATE vehicle_availability_reports SET last_seen_at=NOW()-INTERVAL '151 seconds'");
  const route=(await busMonitor.byTerminals([3])).get(3).routes[0];assert.equal(route.buses_at_terminal,0);assert.ok(route.outdated);
});
test('automatic updates infer the registered bus assignment and roll back invalid routes',async()=>{
  await db.query('UPDATE vehicle_assignments SET route_id=3 WHERE vehicle_id=3');
  const response=await send('post','/driver/availability',driverBody(3),4);assert.equal(response.status,400);
  assert.equal((await db.query('SELECT count(*) n FROM vehicle_availability_reports'))[0].n,0);
  assert.equal((await db.query('SELECT count(*) n FROM bus_operation_events'))[0].n,0);
});
test('returning bus estimates use completed cycles and expire without recording fictional arrivals',async()=>{
  for(let day=1;day<=5;day++)for(const [status,minutes] of [['departed',day*1440+20],['arrived',day*1440]])await db.query("INSERT INTO bus_operation_events(vehicle_id,terminal_id,route_id,status,actor_id,request_id,occurred_at) VALUES (3,3,5,?,4,?,NOW()-(?*INTERVAL '1 minute'))",[status,crypto.randomUUID(),minutes]);
  await driverBus('available');await driverBus('on_trip');
  await db.query("UPDATE bus_operations SET departed_at=NOW()-INTERVAL '15 minutes'");
  await driverBus('returning');
  let route=(await busMonitor.byTerminals([3])).get(3).routes[0];assert.equal(route.estimate_kind,'historical_return');assert.ok(route.waiting_minutes>=4&&route.waiting_minutes<=5);assert.match(route.estimate_source,/5 recent completed trips/);
  const arrivals=(await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='arrived'"))[0].n;
  await db.query("UPDATE bus_operations SET departed_at=NOW()-INTERVAL '21 minutes'");
  route=(await busMonitor.byTerminals([3])).get(3).routes[0];assert.equal(route.expected_arrival_at,null);assert.equal(route.estimate_passed,true);
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='arrived'"))[0].n,arrivals);
});

test('automatic reporting uses the latest assignment without counting another assigned terminal on trip',async()=>{
  await db.query('INSERT INTO vehicle_assignments(driver_id,vehicle_id,terminal_id,route_id,start_date,is_active) VALUES (4,3,1,5,CURRENT_DATE,1)');
  await driverBus('available');assert.equal((await availability.byRoutes([5])).get(5).available_drivers,1);assert.equal((await availability.list({type:'bus'})).available_drivers,1);await driverBus('on_trip');
  assert.equal((await availability.byTerminal(1)).on_trip,1);assert.equal((await availability.byTerminal(3)).on_trip,0);
  const [event]=await db.query("SELECT * FROM bus_operation_events WHERE status='departed'");assert.equal(event.terminal_id,1);
});

test('an active driver heartbeat maintains a long shift without inventing another arrival',async()=>{
  await driverBus('available');await db.query("UPDATE vehicle_assignments SET start_date=CURRENT_DATE-1,created_at=LOCALTIMESTAMP-INTERVAL '4 hours' WHERE vehicle_id=3");await db.query("UPDATE vehicle_availability_reports SET reported_at=LOCALTIMESTAMP-INTERVAL '3 hours'");await db.query("UPDATE bus_operations SET updated_at=NOW()-INTERVAL '3 hours'");
  await send('post','/driver/availability/heartbeat',{},4);
  assert.equal((await availability.byTerminal(3)).available_drivers,1);assert.equal((await busMonitor.byTerminals([3])).get(3).available_buses,1);
  assert.equal((await db.query("SELECT count(*) n FROM bus_operation_events WHERE status='arrived'"))[0].n,1);
  await db.query("UPDATE vehicle_availability_reports SET last_seen_at=NOW()-INTERVAL '151 seconds'");
  assert.equal((await busMonitor.byTerminals([3])).get(3).available_buses,0);
});

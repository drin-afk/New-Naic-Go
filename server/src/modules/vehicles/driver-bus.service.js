const {randomUUID} = require('node:crypto');
const {ApiError} = require('../../shared/utils/http');
const {assertRoute} = require('./operations.service');
const canonical = action => ['available','waiting','arrived'].includes(action)?'available':action==='end_shift'?'unavailable':action;

/** Runs within the availability transaction, after locking its driver and vehicle. */
async function syncDriverBus(run,{assignment,driverId,action,previous,reportId,requestId}) {
  if (assignment.vehicle_type!=='bus') return;
  const {vehicle_id,terminal_id,route_id}=assignment;
  if (!terminal_id || !route_id) throw ApiError.badRequest('Your bus needs an assigned terminal and route. Contact the administrator.');
  await assertRoute(terminal_id,route_id,vehicle_id,run);
  const [terminal]=await run("SELECT t.id FROM terminals t JOIN terminal_vehicle_types tvt ON tvt.terminal_id=t.id JOIN vehicle_types vt ON vt.id=tvt.vehicle_type_id AND vt.code='bus' AND vt.is_active=1 WHERE t.id=? AND t.status='active' AND t.is_demo=0",[terminal_id]);
  if (!terminal) throw ApiError.badRequest('Your assigned bus terminal is not active. Contact the administrator.');
  const [old]=await run('SELECT * FROM bus_operations WHERE vehicle_id=?',[vehicle_id]);
  const here=old?.terminal_id===terminal_id && old?.route_id===route_id;
  const physicallyPresent=old?.arrived_at && !old?.departed_at && ['arrived','boarding','ready','delayed','unavailable'].includes(old.status);
  if (old && !here && physicallyPresent) throw ApiError.conflict('This bus is recorded at another terminal. Contact the administrator to check its assignment.');
  const state=canonical(action),before=previous?canonical(previous.operational_state || previous.status):null;
  let status=state,arrival=false,departure=false;
  if (state==='available') {
    arrival=!here || !physicallyPresent || ['on_trip','returning'].includes(before);
    status=arrival?'arrived':old.status==='boarding'?'boarding':'ready';
  } else if (state==='on_trip') {
    departure=before==='available';
    status=departure?'departed':here && before==='on_trip' && old.status==='departed'?'departed':'on_trip';
  }
  const same=here && before===state && (old.status===status || state==='available' && ['arrived','boarding','ready'].includes(old.status));
  if (same) {
    await run('UPDATE bus_operations SET driver_report_id=?,updated_at=NOW(),updated_by=? WHERE vehicle_id=?',[reportId,driverId,vehicle_id]);
    return {event:null};
  }
  await run('INSERT INTO bus_operations(vehicle_id,terminal_id,route_id,status,arrived_at,departed_at,updated_by,driver_report_id) '+
    'VALUES (?,?,?,?,CASE WHEN ? THEN NOW() ELSE NULL END,CASE WHEN ? THEN NOW() ELSE NULL END,?,?) '+
    'ON CONFLICT(vehicle_id) DO UPDATE SET terminal_id=EXCLUDED.terminal_id,route_id=EXCLUDED.route_id,status=EXCLUDED.status, '+
    'arrived_at=CASE WHEN ? THEN NOW() WHEN ? THEN NULL ELSE bus_operations.arrived_at END, '+
    'departed_at=CASE WHEN ? THEN NOW() WHEN ? OR ? THEN NULL ELSE bus_operations.departed_at END, '+
    'expected_arrival_at=NULL,estimate_source=NULL,note=NULL,driver_report_id=EXCLUDED.driver_report_id, '+
    'updated_by=EXCLUDED.updated_by,updated_at=NOW(),revision=bus_operations.revision+1',
    [vehicle_id,terminal_id,route_id,status,arrival,departure,driverId,reportId,arrival,!here,departure,arrival,!here]);
  const event=await run('INSERT INTO bus_operation_events(vehicle_id,terminal_id,route_id,status,actor_id,request_id) VALUES (?,?,?,?,?,?) RETURNING id',
    [vehicle_id,terminal_id,route_id,status,driverId,requestId || randomUUID()]);
  return {event:event.insertId,status};
}
module.exports={syncDriverBus,canonical};

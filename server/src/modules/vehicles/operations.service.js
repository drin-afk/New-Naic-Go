const {query,transaction} = require('../../config/db');
const {ApiError} = require('../../shared/utils/http');
const {effectiveAssignmentSql,eligibleDriverSql} = require('../assignments/assignment-policy');

async function assertAccess(user,terminalId,{vehicleId,routeId,schedule=false,run=query}={}) {
  const [terminal] = await run(`SELECT t.id FROM terminals t JOIN terminal_vehicle_types tvt ON tvt.terminal_id=t.id
    JOIN vehicle_types vt ON vt.id=tvt.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
    WHERE t.id=? AND t.status='active' AND t.is_demo=0`,[terminalId]);
  if (!terminal) throw ApiError.badRequest('Select an active bus terminal.');
  if (user.role==='admin' && user.status==='active') return;
  const [permission] = await run('SELECT * FROM terminal_personnel_permissions WHERE terminal_id=? AND user_id=? FOR SHARE',[terminalId,user.id]);
  if (permission && (!schedule || permission.can_manage_schedules)) return;
  if (!schedule && user.role==='driver' && user.status==='active' && user.approval_status==='approved' && vehicleId) {
    const rows = await run(`SELECT va.id FROM vehicle_assignments va
      JOIN vehicles v ON v.id=va.vehicle_id AND v.status='active' AND v.is_demo=0
      JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
      WHERE va.driver_id=? AND va.vehicle_id=? AND va.terminal_id=? AND va.route_id=?
        AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()} FOR SHARE OF va`,[user.id,vehicleId,terminalId,routeId]);
    if (rows.length) return;
  }
  throw ApiError.forbidden('You are not authorized to update this terminal or bus schedule.');
}
async function assertRoute(terminalId,routeId,vehicleId,run=query) {
  const rows = await run(`SELECT r.id FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
    WHERE r.id=? AND r.status='active' AND r.is_demo=0
      AND (EXISTS(SELECT 1 FROM route_terminals rt WHERE rt.route_id=r.id AND rt.terminal_id=?)
        OR EXISTS(SELECT 1 FROM route_stops rs WHERE rs.route_id=r.id AND rs.terminal_id=?))`,[routeId,terminalId,terminalId]);
  if (!rows.length) throw ApiError.badRequest('Select a bus route linked to this terminal.');
  if (vehicleId && !(await run(`SELECT v.id FROM vehicles v JOIN vehicle_types vt ON vt.id=v.vehicle_type_id
    WHERE v.id=? AND v.status='active' AND v.is_demo=0 AND vt.code='bus' AND vt.is_active=1`,[vehicleId])).length) throw ApiError.badRequest('Select an active registered bus.');
}
function validateEstimate(body) {
  if (body.expected_arrival_at) {
    const instant=new Date(body.expected_arrival_at).getTime();
    if (!Number.isFinite(instant) || instant<=Date.now() || instant>Date.now()+7*86400000) throw ApiError.badRequest('Arrival estimates must be in the future and within seven days.');
    if (!body.estimate_source?.trim() && !body.source_reference?.trim()) throw ApiError.badRequest('Provide the source for the arrival estimate.');
  }
}
async function updateBus(user,body) {
  const eta=['incoming','delayed'].includes(body.status)?body.expected_arrival_at || null:null;
  body={...body,expected_arrival_at:eta,estimate_source:eta?body.estimate_source || null:null};
  return transaction(async conn => {
    const run=(sql,params=[])=>query(sql,params,conn);
    // Locks serialize a bus across terminals; revisions reject stale forms.
    await run('SELECT id FROM vehicles WHERE id=? FOR UPDATE',[body.vehicle_id]);
    await assertAccess(user,body.terminal_id,{vehicleId:body.vehicle_id,routeId:body.route_id,run});
    await assertRoute(body.terminal_id,body.route_id,body.vehicle_id,run);
    const [replay]=await run('SELECT * FROM bus_operation_events WHERE actor_id=? AND request_id=?',[user.id,body.request_id]);
    if (replay) {
      if (replay.vehicle_id!==body.vehicle_id || replay.terminal_id!==body.terminal_id || replay.route_id!==body.route_id || replay.status!==body.status || (replay.expected_arrival_at?new Date(replay.expected_arrival_at).toISOString():null)!==(body.expected_arrival_at?new Date(body.expected_arrival_at).toISOString():null) || (replay.note||null)!==(body.note||null) || (replay.estimate_source||null)!==(body.estimate_source||null)) throw ApiError.conflict('This request already recorded a different event.');
      return {id:replay.id,duplicate:true};
    }
    validateEstimate(body);
    const [old]=await run('SELECT * FROM bus_operations WHERE vehicle_id=?',[body.vehicle_id]);
    if ((old?.revision || 0)!==body.revision) throw ApiError.conflict('This bus changed since you opened it. Refresh the terminal before saving.');
    if (old && old.terminal_id!==body.terminal_id) {
      if(old.status!=='departed')await assertAccess(user,old.terminal_id,{vehicleId:old.vehicle_id,routeId:old.route_id,run});
      if (['arrived','boarding','ready'].includes(old.status)) throw ApiError.conflict('Record departure from the current terminal first.');
    }
    if (['boarding','ready','departed'].includes(body.status) && (!old || old.terminal_id!==body.terminal_id || !['arrived','boarding','ready','delayed'].includes(old.status) || !old.arrived_at || old.departed_at)) throw ApiError.conflict('Record the bus arrival before boarding or departure.');
    if(body.status==='arrived' && old?.arrived_at && !old.departed_at && ['arrived','boarding','ready','delayed'].includes(old.status))throw ApiError.conflict('This bus is already at the terminal. Update its boarding or departure status.');
    const eta=['incoming','delayed'].includes(body.status)?body.expected_arrival_at || null:null;
    const arrived=body.status==='arrived';
    const departed=body.status==='departed';
    const newCycle=['incoming','awaiting_schedule'].includes(body.status) || (body.status==='delayed' && !!old?.departed_at);
    await run(`INSERT INTO bus_operations(vehicle_id,terminal_id,route_id,status,arrived_at,departed_at,expected_arrival_at,estimate_source,note,updated_by)
      VALUES (?,?,?,?,CASE WHEN ? THEN NOW() ELSE NULL END,CASE WHEN ? THEN NOW() ELSE NULL END,?,?,?,?)
      ON CONFLICT(vehicle_id) DO UPDATE SET terminal_id=EXCLUDED.terminal_id,route_id=EXCLUDED.route_id,status=EXCLUDED.status,
        arrived_at=CASE WHEN ? THEN NOW() WHEN ? THEN NULL ELSE bus_operations.arrived_at END,
        departed_at=CASE WHEN ? THEN NOW() WHEN ? OR ? THEN NULL ELSE bus_operations.departed_at END,
        expected_arrival_at=EXCLUDED.expected_arrival_at,estimate_source=EXCLUDED.estimate_source,note=EXCLUDED.note,
        driver_report_id=NULL,revision=bus_operations.revision+1,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
    [body.vehicle_id,body.terminal_id,body.route_id,body.status,arrived,departed,eta,eta?body.estimate_source:null,body.note||null,user.id,arrived,newCycle,departed,newCycle,arrived]);
    const event=await run(`INSERT INTO bus_operation_events(vehicle_id,terminal_id,route_id,status,expected_arrival_at,estimate_source,note,actor_id,request_id)
      VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`,[body.vehicle_id,body.terminal_id,body.route_id,body.status,eta,eta?body.estimate_source:null,body.note||null,user.id,body.request_id]);
    return {id:event.insertId,duplicate:false};
  });
}
async function saveSchedule(user,body) {
  return transaction(async conn => {
    const run=(sql,params=[])=>query(sql,params,conn);
    await assertAccess(user,body.terminal_id,{schedule:true,run});
    await assertRoute(body.terminal_id,body.route_id,body.vehicle_id,run);
    if (body.is_active!==false) {
      if (new Date(body.scheduled_departure_at).getTime()<=Date.now()) throw ApiError.badRequest('The scheduled departure must be in the future.');
      validateEstimate(body);
      if (body.expected_arrival_at && new Date(body.expected_arrival_at)>new Date(body.scheduled_departure_at)) throw ApiError.badRequest('Arrival must be before scheduled departure.');
    }
    if (body.id) {
      const [old]=await run('SELECT * FROM bus_schedules WHERE id=? FOR UPDATE',[body.id]);
      if (!old) throw ApiError.notFound('Schedule not found.');
      await assertAccess(user,old.terminal_id,{schedule:true,run});
      await run(`UPDATE bus_schedules SET terminal_id=?,route_id=?,vehicle_id=?,scheduled_departure_at=?,expected_arrival_at=?,source_reference=?,is_active=?,updated_by=?,updated_at=NOW() WHERE id=?`,
        [body.terminal_id,body.route_id,body.vehicle_id||null,body.scheduled_departure_at,body.expected_arrival_at||null,body.source_reference,body.is_active!==false,user.id,body.id]);
      return {id:body.id};
    }
    const r=await run(`INSERT INTO bus_schedules(terminal_id,route_id,vehicle_id,scheduled_departure_at,expected_arrival_at,source_reference,updated_by) VALUES (?,?,?,?,?,?,?) RETURNING id`,
      [body.terminal_id,body.route_id,body.vehicle_id||null,body.scheduled_departure_at,body.expected_arrival_at||null,body.source_reference,user.id]);
    return {id:r.insertId};
  });
}
module.exports = {assertAccess,assertRoute,updateBus,saveSchedule,validateEstimate};

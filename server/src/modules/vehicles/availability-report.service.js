const { query,transaction } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
const { effectiveAssignmentSql,eligibleDriverSql } = require('../assignments/assignment-policy');

async function report(userId, body) {
  const {vehicle_id,request_id} = body;
  const action = body.operational_action || (body.status==='available'?'available':'unavailable');
  const status = ['available','waiting','arrived'].includes(action)?'available':body.status==='temporarily_suspended'?'temporarily_suspended':'unavailable';
  return transaction(async conn => {
    const run = (sql,params=[]) => query(sql,params,conn);
    await run('SELECT id FROM users WHERE id=? FOR UPDATE',[userId]);
    await run('SELECT id FROM vehicles WHERE id=? FOR UPDATE',[vehicle_id]);
    const assignments = await run(`SELECT va.*,vt.code AS vehicle_type FROM vehicle_assignments va
      JOIN vehicles v ON v.id=va.vehicle_id AND v.status='active' AND v.is_demo=0
      JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.is_active=1
      WHERE va.driver_id=? AND va.vehicle_id=? AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()} ORDER BY va.start_date DESC,va.id DESC FOR SHARE OF va`,[userId,vehicle_id]);
    const assignment = body.terminal_id ? assignments.find(a=>a.terminal_id===Number(body.terminal_id)) : assignments[0];
    if (!assignment) throw ApiError.forbidden('This vehicle or terminal is not currently assigned to you.');
    const terminal_id = ['on_trip','returning','end_shift'].includes(action)?null:assignment.terminal_id;
    if (status==='available' && !terminal_id) throw ApiError.badRequest('An assigned terminal must be confirmed before reporting available.');
    if (terminal_id && !(await run("SELECT id FROM terminals WHERE id=? AND status='active'",[terminal_id])).length) throw ApiError.badRequest('Your assigned terminal is not active.');
    const note = ['on_trip','end_shift'].includes(action)?((action==='on_trip'?'On Trip':'End of Shift')+(body.note?': '+body.note:'')).slice(0,255):body.note || null;
    if (request_id) {
      const [previous] = await run('SELECT * FROM vehicle_availability_reports WHERE driver_id=? AND request_id=?',[userId,request_id]);
      if (previous) {
        if (previous.vehicle_id!==vehicle_id || previous.status!==status || previous.operational_state!==action || previous.terminal_id!==terminal_id || previous.note!==note) throw ApiError.conflict('This request was already used for a different update.');
        return {id:previous.id,duplicate:true,status,operational_state:action,terminal_id};
      }
    }
    if (status==='available') {
      const [other] = await run(`SELECT l.id FROM (SELECT DISTINCT ON (vehicle_id) * FROM vehicle_availability_reports ORDER BY vehicle_id,id DESC) l
        LEFT JOIN terminal_availability_settings other_settings ON other_settings.terminal_id=l.terminal_id
        WHERE l.driver_id=? AND l.vehicle_id<>? AND l.status='available' AND ((l.last_seen_at IS NULL AND l.reported_at>LOCALTIMESTAMP-(COALESCE(other_settings.fresh_minutes,?)*INTERVAL '1 minute'))
        OR l.last_seen_at>NOW()-INTERVAL '150 seconds') LIMIT 1`,[userId,vehicle_id,require('../../config/env').availabilityFreshMinutes]);
      if (other) throw ApiError.conflict('Set your other vehicle unavailable before making this vehicle available.');
    }
    const [latest] = await run('SELECT *, EXTRACT(EPOCH FROM (LOCALTIMESTAMP-reported_at)) AS age FROM vehicle_availability_reports WHERE vehicle_id=? ORDER BY id DESC LIMIT 1',[vehicle_id]);
    if (!request_id && latest && latest.driver_id===userId && latest.status===status && latest.operational_state===action && latest.terminal_id===terminal_id && latest.note===note && latest.age<5) return {id:latest.id,duplicate:true,status,operational_state:action,terminal_id};
    const r = await run(`INSERT INTO vehicle_availability_reports (vehicle_id,driver_id,terminal_id,status,note,operational_state,last_seen_at,request_id,assignment_id)
      VALUES (?,?,?,?,?,?,NOW(),?,?) RETURNING id`,[vehicle_id,userId,terminal_id,status,note,action,request_id || null,assignment.id]);
    const bus=await require('./driver-bus.service').syncDriverBus(run,{assignment,driverId:userId,action,previous:latest,reportId:r.insertId,requestId:request_id});
    return {id:r.insertId,duplicate:false,status,operational_state:action,terminal_id,bus_event:bus?.event || null};
  });
}
async function heartbeat(userId) {
  await query(`UPDATE vehicle_availability_reports l SET last_seen_at=NOW()
    WHERE l.driver_id=? AND l.last_seen_at>NOW()-INTERVAL '150 seconds'
      AND l.id=(SELECT MAX(newest.id) FROM vehicle_availability_reports newest WHERE newest.vehicle_id=l.vehicle_id)
      AND EXISTS (SELECT 1 FROM vehicle_assignments va JOIN vehicles v ON v.id=va.vehicle_id AND v.status='active'
        WHERE va.driver_id=l.driver_id AND va.vehicle_id=l.vehicle_id AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()})`,[userId]);
}
module.exports = {report,heartbeat};

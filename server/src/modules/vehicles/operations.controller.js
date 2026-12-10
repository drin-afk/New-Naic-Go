const {query,transaction} = require('../../config/db');
const {asyncHandler,ok,created,ApiError,paginate,pageMeta} = require('../../shared/utils/http');
const {audit} = require('../../shared/utils/audit');
const {effectiveAssignmentSql,eligibleDriverSql} = require('../assignments/assignment-policy');
const operations = require('./operations.service');
const availability = require('./availability.service');
const busMonitor = require('./bus-monitor.service');

exports.context = asyncHandler(async (req,res) => {
  const admin=req.user.role==='admin';
  const terminals=await query(`SELECT DISTINCT t.id,t.name,(p.user_id IS NOT NULL) AS is_personnel,COALESCE(p.can_manage_schedules,FALSE) AS can_manage_schedules
    FROM terminals t JOIN terminal_vehicle_types tvt ON tvt.terminal_id=t.id
    JOIN vehicle_types vt ON vt.id=tvt.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
    LEFT JOIN terminal_personnel_permissions p ON p.terminal_id=t.id AND p.user_id=?
    WHERE t.status='active' AND t.is_demo=0 ${admin?'':`AND (p.user_id IS NOT NULL OR EXISTS (SELECT 1 FROM vehicle_assignments va
      JOIN vehicles v ON v.id=va.vehicle_id AND v.status='active' AND v.is_demo=0
      WHERE va.terminal_id=t.id AND va.driver_id=? AND ${effectiveAssignmentSql()} AND ${eligibleDriverSql()}))`}
    ORDER BY t.name`,admin?[req.user.id]:[req.user.id,req.user.id]);
  const ids=terminals.map(t=>t.id);
  if(!ids.length) return ok(res,{terminals:[],routes:[],vehicles:[],buses:[],schedules:[],history:[]});
  const routes=await query(`SELECT DISTINCT r.id,r.name,r.destination,rt.terminal_id FROM routes r
    JOIN vehicle_types vt ON vt.id=r.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
    JOIN (SELECT route_id,terminal_id FROM route_terminals UNION SELECT route_id,terminal_id FROM route_stops WHERE terminal_id IS NOT NULL) rt ON rt.route_id=r.id
    WHERE r.status='active' AND r.is_demo=0 AND rt.terminal_id IN (?) ORDER BY r.name`,[ids]);
  const vehicles=await query(`SELECT DISTINCT v.id,v.identifier,va.terminal_id,va.route_id FROM vehicles v
    JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
    LEFT JOIN vehicle_assignments va ON va.vehicle_id=v.id AND ${effectiveAssignmentSql()}
    WHERE v.status='active' AND v.is_demo=0 ${admin?'':`AND (EXISTS (SELECT 1 FROM terminal_personnel_permissions p WHERE p.user_id=? AND p.terminal_id IN (?)) OR (va.driver_id=? AND ${eligibleDriverSql()}))`}`,
    admin?[]:[req.user.id,ids,req.user.id]);
  const buses=await query('SELECT * FROM bus_operations WHERE terminal_id IN (?) OR vehicle_id IN (?)',[ids,vehicles.map(v=>v.id)]);
  const schedules=await query(`SELECT s.*,r.destination FROM bus_schedules s JOIN routes r ON r.id=s.route_id
    WHERE s.terminal_id IN (?) AND (s.scheduled_departure_at>NOW()-INTERVAL '1 day') ORDER BY s.scheduled_departure_at LIMIT 200`,[ids]);
  const history=await query(`SELECT e.*,v.identifier,r.destination FROM bus_operation_events e JOIN vehicles v ON v.id=e.vehicle_id JOIN routes r ON r.id=e.route_id
    WHERE e.terminal_id IN (?) ORDER BY e.id DESC LIMIT 50`,[ids]);
  ok(res,{terminals:terminals.map(t=>({...t,is_personnel:admin||t.is_personnel,can_manage_schedules:admin||t.can_manage_schedules})),routes,vehicles,buses,schedules,history});
});
async function mutate(req,res,fn,action) {
  try { const result=await fn(req.user,req.body);await audit(req,action,'terminal',req.body.terminal_id,{...req.body,...result});created(res,result); }
  catch(error) { if(error.status===403||error.status===409) await audit(req,'terminal.operations_rejected','terminal',req.body.terminal_id,{reason:error.message,vehicle_id:req.body.vehicle_id,request_id:req.body.request_id});throw error; }
}
exports.updateBus=asyncHandler((req,res)=>mutate(req,res,operations.updateBus,'terminal.bus_updated'));
exports.saveSchedule=asyncHandler((req,res)=>mutate(req,res,operations.saveSchedule,'terminal.schedule_updated'));
exports.monitor=asyncHandler(async (req,res)=>{
  const terminals=await query("SELECT id,name,address,status,verification_status,(SELECT COALESCE(array_agg(vt.code::text ORDER BY vt.code),ARRAY[]::text[]) FROM terminal_vehicle_types tvt JOIN vehicle_types vt ON vt.id=tvt.vehicle_type_id WHERE tvt.terminal_id=terminals.id AND vt.is_active=1) AS vehicle_types,EXISTS(SELECT 1 FROM terminal_vehicle_types tvt JOIN vehicle_types vt ON vt.id=tvt.vehicle_type_id WHERE tvt.terminal_id=terminals.id AND vt.code='bus' AND vt.is_active=1) AS supports_bus FROM terminals WHERE is_demo=0 AND status<>'archived' ORDER BY name");
  const ids=terminals.map(t=>t.id);
  const [summaries,buses,rows,personnel,users,review]=await Promise.all([
    availability.byTerminals(ids,{admin:true}),busMonitor.byTerminals(ids),availability.assignedRows({admin:true}),
    query('SELECT p.*,u.full_name,u.role,u.status FROM terminal_personnel_permissions p JOIN users u ON u.id=p.user_id ORDER BY p.terminal_id,u.full_name'),
    query("SELECT id,full_name,role FROM users WHERE status='active' ORDER BY full_name LIMIT 1000"),
    query("SELECT a.id,a.actor_id,a.action,a.entity_id,a.details,a.created_at,u.full_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.action IN ('driver.availability_duplicate','driver.availability_denied','terminal.operations_rejected') ORDER BY a.id DESC LIMIT 100"),
  ]);
  const settings=await query('SELECT * FROM terminal_availability_settings');
  const drivers=rows.map(row=>{
    const s=availability.summarize([{...availability.shape(row),monitoring_enabled:true}],{...row,monitoring_enabled:true}),v=s.vehicles[0];
    return {...v,driver_name:row.driver_name,account_status:row.account_status,driver_status:!v.reported_at?'unreported':!v.is_fresh?'inactive':v.bus_away?'unavailable':v.status==='temporarily_suspended'?v.status:v.operational_state||v.status};
  });
  ok(res,{terminals:terminals.map(t=>({...t,availability:summaries.get(t.id),bus_monitor:t.supports_bus?buses.get(t.id):null,settings:settings.find(s=>s.terminal_id===t.id)})),drivers,personnel,users,review});
});
exports.history=asyncHandler(async(req,res)=>{
  const {page,pageSize,offset}=paginate(req,30);
  const params=[],filter=[];
  if(req.query.terminal_id){if(!/^[1-9]\d*$/.test(req.query.terminal_id))throw ApiError.badRequest('Invalid terminal.');filter.push('e.terminal_id=?');params.push(Number(req.query.terminal_id));}
  const where=filter.length?'WHERE '+filter.join(' AND '):'';
  const [{total}]=await query(`SELECT COUNT(*) AS total FROM bus_operation_events e ${where}`,params);
  const rows=await query(`SELECT e.*,v.identifier,r.destination,t.name AS terminal_name,u.full_name AS actor_name
    FROM bus_operation_events e JOIN vehicles v ON v.id=e.vehicle_id JOIN routes r ON r.id=e.route_id
    JOIN terminals t ON t.id=e.terminal_id JOIN users u ON u.id=e.actor_id ${where} ORDER BY e.id DESC LIMIT ? OFFSET ?`,[...params,pageSize,offset]);
  ok(res,rows,pageMeta(page,pageSize,total));
});
exports.permission=asyncHandler(async(req,res)=>{
  const {terminal_id,user_id,enabled,can_manage_schedules}=req.body;
  await transaction(async conn=>{
    const run=(sql,params=[])=>query(sql,params,conn);
    if(enabled)await operations.assertAccess(req.user,terminal_id,{run});
    if(!(await run("SELECT id FROM users WHERE id=?"+(enabled?" AND status='active'":'')+' FOR SHARE',[user_id])).length)throw ApiError.badRequest('Select an active account.');
    if(enabled) await run(`INSERT INTO terminal_personnel_permissions(terminal_id,user_id,can_manage_schedules,granted_by) VALUES (?,?,?,?)
      ON CONFLICT(terminal_id,user_id) DO UPDATE SET can_manage_schedules=EXCLUDED.can_manage_schedules,granted_by=EXCLUDED.granted_by,updated_at=NOW()`,[terminal_id,user_id,can_manage_schedules,req.user.id]);
    else await run('DELETE FROM terminal_personnel_permissions WHERE terminal_id=? AND user_id=?',[terminal_id,user_id]);
  });
  await audit(req,'terminal.personnel_updated','terminal',terminal_id,{user_id,enabled,can_manage_schedules});ok(res,{message:'Personnel permission updated.'});
});
exports.settings=asyncHandler(async(req,res)=>{
  if(!(await query('SELECT id FROM terminals WHERE id=?',[req.params.id])).length)throw ApiError.notFound('Terminal not found.');
  const {fresh_minutes,limited_threshold,monitoring_enabled}=req.body;
  await query(`INSERT INTO terminal_availability_settings(terminal_id,fresh_minutes,limited_threshold,monitoring_enabled,updated_by) VALUES (?,?,?,?,?)
    ON CONFLICT(terminal_id) DO UPDATE SET fresh_minutes=EXCLUDED.fresh_minutes,limited_threshold=EXCLUDED.limited_threshold,
      monitoring_enabled=EXCLUDED.monitoring_enabled,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,[req.params.id,fresh_minutes,limited_threshold,monitoring_enabled,req.user.id]);
  await audit(req,'terminal.availability_settings','terminal',req.params.id,req.body);ok(res,{message:'Settings updated.'});
});

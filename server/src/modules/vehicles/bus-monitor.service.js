const {query} = require('../../config/db');
const env = require('../../config/env');
const {publicTerminalSql} = require('../terminals/terminal-policy');
const labels = {arrived:'Arrived at Terminal',boarding:'Boarding Passengers',ready:'Ready for Departure',departed:'Departed',incoming:'Incoming',delayed:'Delayed',awaiting_schedule:'Awaiting Schedule',on_trip:'On Trip',returning:'Returning to Terminal',unavailable:'No Available Bus'};

function summarizeBuses(operations, schedules, departures, freshMinutes = env.availabilityFreshMinutes, enabled = true, now = Date.now(), destinations = []) {
  const items = operations.map(row => {
    const fresh = enabled && row.driver_fresh!==false && now-new Date(row.updated_at).getTime() >= 0 && (row.driver_report_id?row.driver_fresh:now-new Date(row.updated_at).getTime() < freshMinutes*60000);
    const expires=row.driver_expires_at?new Date(row.driver_expires_at).getTime():new Date(row.updated_at).getTime()+freshMinutes*60000;
    const estimate = row.expected_arrival_at && new Date(row.expected_arrival_at).getTime();
    const estimatePassed = !!estimate && estimate<=now;
    return {...row,is_fresh:fresh,expires_at:new Date(expires).toISOString(),at_terminal:['arrived','boarding','ready'].includes(row.status)||(row.status==='delayed'&&!!row.arrived_at&&!row.departed_at),estimate_passed:estimatePassed||row.estimate_passed,
      waiting_minutes:fresh && estimate>now?Math.ceil((estimate-now)/60000):null,
      status_label:!fresh?'Information outdated':estimatePassed && ['incoming','delayed'].includes(row.status)?'Arrival unconfirmed':labels[row.status]};
  });
  const routes = [...new Set([...items,...schedules,...departures,...destinations].map(r=>r.route_id))].map(routeId => {
    const buses = items.filter(b=>b.route_id===routeId);
    const scheduled = schedules.filter(s=>s.route_id===routeId && s.is_active && new Date(s.scheduled_departure_at).getTime()>now && (!s.vehicle_id || !operations.some(b=>b.vehicle_id===s.vehicle_id && new Date(b.updated_at)>=new Date(s.updated_at) && ['arrived','boarding','ready','departed'].includes(b.status))));
    const nextEstimates = [...buses.filter(b=>b.is_fresh && ['incoming','delayed','returning'].includes(b.status) && b.waiting_minutes!=null).map(b=>({...b,kind:b.estimate_kind || 'driver_or_personnel'})),
      ...scheduled.filter(s=>enabled && now-new Date(s.updated_at).getTime()<freshMinutes*60000 && new Date(s.expected_arrival_at).getTime()>now).map(s=>({...s,kind:'schedule',expires_at:new Date(new Date(s.updated_at).getTime()+freshMinutes*60000).toISOString()}))]
      .sort((a,b)=>new Date(a.expected_arrival_at)-new Date(b.expected_arrival_at));
    const next = nextEstimates[0];
    const current = buses.filter(b=>b.is_fresh && b.at_terminal);
    const departure = departures.find(d=>d.route_id===routeId);
    const status = current.some(b=>b.status==='boarding')?'Boarding Passengers':current.some(b=>b.status==='ready')?'Ready for Departure':current.some(b=>b.status==='delayed')?'Delayed':current.some(b=>b.status==='arrived')?'Available at Terminal':
      next?.status==='delayed'?'Delayed':next?'Incoming':(buses.some(b=>b.is_fresh && b.estimate_passed && (!b.arrived_at || b.departed_at)) || scheduled.some(s=>s.expected_arrival_at && new Date(s.expected_arrival_at).getTime()<=now))?'Arrival unconfirmed':
      buses.some(b=>b.is_fresh && b.status==='delayed')?'Delayed':buses.some(b=>b.is_fresh && b.status==='incoming')?'Incoming':
      (scheduled.length || buses.some(b=>b.is_fresh && b.status==='awaiting_schedule'))?'Awaiting Schedule':
      buses.some(b=>b.is_fresh && b.status==='returning')?'Returning to Terminal':buses.some(b=>b.is_fresh && b.status==='departed')?'Departed':buses.some(b=>b.is_fresh && b.status==='on_trip')?'On Trip':'No Available Bus';
    return {route_id:routeId,destination:(buses[0]||scheduled[0]||departure||destinations.find(d=>d.route_id===routeId))?.destination,
      buses_at_terminal:current.length,available_buses:current.filter(b=>b.status!=='delayed').length,status,expected_arrival_at:next?.expected_arrival_at || null,
      estimate_source:next?.estimate_source || next?.source_reference || null,estimate_kind:next?.kind || null,estimate_expires_at:next?.expires_at || null,
      waiting_minutes:next?Math.ceil((new Date(next.expected_arrival_at).getTime()-now)/60000):null,
      scheduled_departure_at:scheduled.sort((a,b)=>new Date(a.scheduled_departure_at)-new Date(b.scheduled_departure_at))[0]?.scheduled_departure_at || null,
      last_departure_at:departure?.occurred_at || null,
      arrival_message:next?'Estimated next arrival':'Next arrival not yet available',
      last_updated_at:[...buses,...scheduled].map(b=>b.updated_at).filter(Boolean).sort((a,b)=>new Date(a)-new Date(b)).at(-1) || null,
      estimate_passed:buses.some(b=>b.estimate_passed) || scheduled.some(s=>s.expected_arrival_at && new Date(s.expected_arrival_at).getTime()<=now),outdated:buses.some(b=>!b.is_fresh),buses};
  });
  return {buses_at_terminal:routes.reduce((n,r)=>n+r.buses_at_terminal,0),available_buses:routes.reduce((n,r)=>n+r.available_buses,0),routes,as_of:new Date(now).toISOString(),fresh_window_minutes:freshMinutes,monitoring_enabled:enabled};
}
async function byTerminals(ids) {
  if (!ids.length) return new Map();
  const publicRouteSql = require('../routes/route.service').publicRouteSql;
  const [operations,schedules,departures,destinations,settings,reports,samples] = await Promise.all([
    query(`SELECT bo.vehicle_id,bo.terminal_id,bo.route_id,bo.status,bo.arrived_at,bo.departed_at,bo.expected_arrival_at,
      bo.driver_report_id,bo.estimate_source,bo.updated_at,bo.revision,v.identifier,r.destination FROM bus_operations bo
      JOIN vehicles v ON v.id=bo.vehicle_id AND v.status='active' AND v.is_demo=0
      JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
      JOIN routes r ON r.id=bo.route_id AND ${publicRouteSql()}
      JOIN terminals t ON t.id=bo.terminal_id AND ${publicTerminalSql('t')}
      WHERE bo.terminal_id IN (?)`,[ids]),
    query(`SELECT s.id,s.terminal_id,s.route_id,s.vehicle_id,s.scheduled_departure_at,s.expected_arrival_at,s.source_reference,s.is_active,s.updated_at,r.destination
      FROM bus_schedules s JOIN routes r ON r.id=s.route_id AND ${publicRouteSql()}
      JOIN terminals t ON t.id=s.terminal_id AND ${publicTerminalSql('t')}
      WHERE s.terminal_id IN (?) AND s.is_active AND s.scheduled_departure_at>NOW()
        AND (s.vehicle_id IS NULL OR EXISTS (SELECT 1 FROM vehicles v WHERE v.id=s.vehicle_id AND v.status='active' AND v.is_demo=0))`,[ids]),
    query(`SELECT DISTINCT ON (e.terminal_id,e.route_id) e.terminal_id,e.route_id,e.occurred_at,r.destination
      FROM bus_operation_events e JOIN routes r ON r.id=e.route_id AND ${publicRouteSql()}
      JOIN terminals t ON t.id=e.terminal_id AND ${publicTerminalSql('t')}
      WHERE e.terminal_id IN (?) AND e.status='departed' ORDER BY e.terminal_id,e.route_id,e.occurred_at DESC,e.id DESC`,[ids]),
    query(`SELECT rt.terminal_id,r.id AS route_id,r.destination FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id AND vt.code='bus' AND vt.is_active=1
      JOIN (SELECT route_id,terminal_id FROM route_terminals UNION SELECT route_id,terminal_id FROM route_stops WHERE terminal_id IS NOT NULL) rt ON rt.route_id=r.id
      JOIN terminals t ON t.id=rt.terminal_id AND ${publicTerminalSql('t')}
      WHERE rt.terminal_id IN (?) AND ${publicRouteSql()}`,[ids]),
    query('SELECT * FROM terminal_availability_settings WHERE terminal_id IN (?)',[ids]),
    require('./terminal-availability.service').assignedRows({terminalIds:ids}),
    query(`SELECT a.vehicle_id,a.terminal_id,a.route_id,a.occurred_at AS arrived_at,d.occurred_at AS departed_at,
      EXTRACT(EPOCH FROM (a.occurred_at-d.occurred_at))/60 AS duration_minutes
      FROM bus_operation_events a
      JOIN terminals t ON t.id=a.terminal_id AND ${publicTerminalSql('t')}
      JOIN routes r ON r.id=a.route_id AND ${publicRouteSql()}
      JOIN LATERAL (SELECT e.id,e.occurred_at FROM bus_operation_events e WHERE e.vehicle_id=a.vehicle_id AND e.terminal_id=a.terminal_id AND e.route_id=a.route_id AND e.status='departed' AND (e.occurred_at,e.id)<(a.occurred_at,a.id) ORDER BY e.occurred_at DESC,e.id DESC LIMIT 1) d ON TRUE
      WHERE a.terminal_id IN (?) AND a.status='arrived' AND a.occurred_at>NOW()-INTERVAL '30 days'
      AND NOT EXISTS(SELECT 1 FROM bus_operation_events earlier WHERE earlier.vehicle_id=a.vehicle_id AND earlier.terminal_id=a.terminal_id AND earlier.route_id=a.route_id AND earlier.status='arrived' AND (earlier.occurred_at,earlier.id)>(d.occurred_at,d.id) AND (earlier.occurred_at,earlier.id)<(a.occurred_at,a.id))`,[ids]),
  ]);
  const now=Date.now();
  for(const bus of operations){
    if(bus.driver_report_id){
      const row=reports.find(r=>r.report_id===bus.driver_report_id && r.vehicle_id===bus.vehicle_id && r.assignment_terminal_id===bus.terminal_id && r.route_id===bus.route_id);
      const remaining=row?(row.seen_seconds==null?0:150-Number(row.seen_seconds)):0;
      bus.driver_fresh=remaining>0 && row.age_seconds>=0 && row.seen_seconds>=0;
      bus.driver_expires_at=new Date(now+Math.max(0,remaining)*1000).toISOString();
      const estimate=require('./arrival-estimate.service').estimateReturn(bus,samples,now);
      if(estimate)Object.assign(bus,estimate);
    }
  }
  return new Map(ids.map(id=>{const s=settings.find(s=>s.terminal_id===id);return [id,summarizeBuses(operations.filter(b=>b.terminal_id===id),schedules.filter(b=>b.terminal_id===id),departures.filter(b=>b.terminal_id===id),s?.fresh_minutes,s?.monitoring_enabled,now,destinations.filter(d=>d.terminal_id===id))];}));
}
module.exports = {byTerminals,summarizeBuses,labels};

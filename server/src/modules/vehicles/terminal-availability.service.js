const env = require('../../config/env');
const { query } = require('../../config/db');
const { publicTerminalSql } = require('../terminals/terminal-policy');
const { effectiveAssignmentSql, eligibleDriverSql } = require('../assignments/assignment-policy');
const publicRouteSql = () => require('../routes/route.service').publicRouteSql();
const LEASE_SECONDS = 150;

function summarize(items, settings = {}) {
  const freshMinutes = settings.fresh_minutes ?? env.availabilityFreshMinutes;
  const s = { available: 0, available_drivers: 0, ready_vehicles: 0, unavailable: 0, temporarily_suspended: 0,
    on_trip: 0, returning: 0, outdated: 0, unreported: 0, latest_report_at: null, vehicles: items, fresh_window_minutes: freshMinutes,
    limited_threshold: settings.limited_threshold ?? 2, monitoring_enabled: settings.monitoring_enabled !== false,
    as_of: new Date().toISOString(), lease_seconds: LEASE_SECONDS };
  const drivers = new Set(),onTrip = new Set(),returning = new Set();
  for (const v of items) {
    const windowMinutes=v.fresh_minutes ?? freshMinutes;
    v.is_fresh = v.driver_eligible!==false && s.monitoring_enabled && v.monitoring_enabled!==false && v.age_seconds != null && v.age_seconds >= 0 &&
      (v.seen_seconds == null ? v.age_seconds < windowMinutes*60 : v.seen_seconds >= 0 && v.seen_seconds < LEASE_SECONDS);
    v.expires_at=v.reported_at?new Date(Date.now()+Math.max(0,(v.seen_seconds==null?windowMinutes*60-v.age_seconds:LEASE_SECONDS-v.seen_seconds))*1000).toISOString():null;
    v.counted_available=false;
    if(v.is_fresh && v.operational_state==='on_trip')onTrip.add(v.driver_id);
    if(v.is_fresh && v.operational_state==='returning')returning.add(v.driver_id);
    if (!v.reported_at) s.unreported++;
    else if (!v.is_fresh) s.outdated++;
    else if (v.status === 'available' && !['on_trip','returning','end_shift'].includes(v.operational_state) && !v.bus_away) {
      s.available++;
      v.counted_available=true;
      drivers.add(v.driver_id);
      if (v.at_terminal) s.ready_vehicles++;
    } else if (v.status === 'temporarily_suspended') s.temporarily_suspended++;
    else s.unavailable++;
    if (v.reported_at && (!s.latest_report_at || v.reported_at > s.latest_report_at)) s.latest_report_at = v.reported_at;
  }
  s.available_drivers = drivers.size;
  s.on_trip=onTrip.size; s.returning=returning.size;
  s.indicator = !s.monitoring_enabled || !items.some(v => v.is_fresh) ? 'gray' :
    !s.available_drivers ? 'red' : s.available_drivers <= s.limited_threshold ? 'orange' : 'green';
  s.availability_status = ({gray:'Information unavailable or outdated',red:'No drivers available',orange:'Limited drivers available',green:'Drivers available'})[s.indicator];
  return s;
}

/** Latest report per vehicle, validated against its current approved assignment. */
async function assignedRows({ terminalIds, routeIds, type, admin = false } = {}) {
  const where = [effectiveAssignmentSql()];
  if(!admin)where.push(eligibleDriverSql());
  const params = [];
  if (!admin) where.push('(t.id IS NOT NULL OR (va.terminal_id IS NULL AND r.id IS NOT NULL))');
  if (terminalIds) { if (!terminalIds.length) return []; where.push('va.terminal_id IN (?)'); params.push(terminalIds); }
  if (routeIds) { if (!routeIds.length) return []; where.push('r.id IN (?)'); params.push(routeIds); }
  if (type) { where.push('vt.code=?'); params.push(type); }
  return query(`SELECT DISTINCT va.driver_id,va.vehicle_id,va.route_id,va.terminal_id AS assignment_terminal_id,
    v.identifier AS vehicle_identifier,du.full_name AS driver_name,du.status AS account_status,(${eligibleDriverSql()}) AS driver_eligible,vt.code AS vehicle_type,r.name AS route_name,r.code AS route_code,t.name AS terminal_name,
    l.id AS report_id,l.status,l.operational_state,l.reported_at,l.terminal_id AS report_terminal_id,
    EXTRACT(EPOCH FROM (LOCALTIMESTAMP-l.reported_at)) AS age_seconds,
    EXTRACT(EPOCH FROM (NOW()-l.last_seen_at)) AS seen_seconds,
    COALESCE(s.fresh_minutes,?) AS fresh_minutes,s.limited_threshold,s.monitoring_enabled,
    (bo.terminal_id<>va.terminal_id OR bo.status IN ('departed','incoming','delayed','awaiting_schedule','on_trip','returning','unavailable')) AS bus_away
    FROM vehicle_assignments va
    JOIN users du ON du.id=va.driver_id AND du.role='driver'
    JOIN vehicles v ON v.id=va.vehicle_id AND v.status='active' AND v.is_demo=0
    JOIN vehicle_types vt ON vt.id=v.vehicle_type_id AND vt.is_active=1
    LEFT JOIN routes r ON r.id=va.route_id AND ${publicRouteSql()}
    LEFT JOIN terminals t ON t.id=va.terminal_id ${admin ? '' : 'AND '+publicTerminalSql('t')}
    LEFT JOIN terminal_availability_settings s ON s.terminal_id=va.terminal_id
    LEFT JOIN bus_operations bo ON bo.vehicle_id=v.id
    LEFT JOIN LATERAL (SELECT report.* FROM vehicle_availability_reports report WHERE report.vehicle_id=v.id ORDER BY report.id DESC LIMIT 1) l
      ON l.driver_id=va.driver_id AND (l.assignment_id IS NULL OR l.assignment_id=va.id) AND l.reported_at>=va.created_at AND DATE(l.reported_at)>=va.start_date
      AND (l.terminal_id IS NULL OR l.terminal_id=va.terminal_id)
    WHERE ${where.join(' AND ')} ORDER BY va.vehicle_id`, [env.availabilityFreshMinutes,...params]);
}
function shape(r) {
  return { vehicle_id:r.vehicle_id,driver_id:r.driver_id,vehicle_identifier:r.vehicle_identifier,vehicle_type:r.vehicle_type,
    driver_eligible:r.driver_eligible,fresh_minutes:r.fresh_minutes,monitoring_enabled:r.monitoring_enabled,status:r.status,operational_state:r.operational_state,reported_at:r.reported_at,age_seconds:r.age_seconds,
    seen_seconds:r.seen_seconds,minutes_ago:r.age_seconds == null ? null : Math.floor(r.age_seconds/60),
    route_id:r.route_id,terminal_id:r.assignment_terminal_id,terminal_name:r.terminal_name,route_name:r.route_name,route_code:r.route_code,
    at_terminal:r.report_terminal_id === r.assignment_terminal_id && r.report_terminal_id != null,bus_away:!!r.bus_away };
}
function publicSummary(rows, settings) {
  const unique = new Map();
  for(const row of rows){
    const previous=unique.get(row.vehicle_id);
    if(!previous || row.reported_at && (!previous.reported_at || new Date(row.reported_at)>new Date(previous.reported_at)))unique.set(row.vehicle_id,shape(row));
  }
  const s = summarize([...unique.values()],settings);
  s.vehicles = s.vehicles.filter(v=>v.reported_at).map(({driver_id,seen_seconds,age_seconds,bus_away,...v})=>v);
  return s;
}
async function byTerminals(ids, options={}) {
  const rows = await assignedRows({terminalIds:ids,...options});
  const settings = ids.length ? await query(`SELECT s.* FROM terminal_availability_settings s JOIN terminals t ON t.id=s.terminal_id WHERE s.terminal_id IN (?) ${options.admin?'':'AND '+publicTerminalSql('t')}`,[ids]) : [];
  return new Map(ids.map(id=>{
    const terminalRows=rows.filter(r=>r.assignment_terminal_id===Number(id)),config=settings.find(s=>s.terminal_id===Number(id));
    const summary=publicSummary(terminalRows,config);
    summary.by_type=Object.fromEntries(['tricycle','jeepney','bus'].map(type=>[type,publicSummary(terminalRows.filter(r=>r.vehicle_type===type),config)]));
    return [Number(id),summary];
  }));
}
async function byTerminal(id) { return (await byTerminals([Number(id)])).get(Number(id)); }
async function byRoutes(ids) {
  const rows = await assignedRows({routeIds:ids});
  return new Map(ids.map(id=>[Number(id),publicSummary(rows.filter(r=>r.route_id===Number(id)))]));
}
async function list({routeId,terminalId,type} = {}) {
  if (terminalId) return byTerminal(terminalId);
  return publicSummary(await assignedRows({routeIds:routeId?[routeId]:undefined,type}));
}
module.exports = { byRoutes,byTerminal,byTerminals,list,assignedRows,summarize,shape,LEASE_SECONDS };

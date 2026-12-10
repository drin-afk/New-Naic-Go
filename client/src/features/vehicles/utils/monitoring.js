export const AVAILABILITY_COLORS = {green:'#166534',orange:'#9a3412',red:'#b91c1c',gray:'#64748b'};
export function availabilityView(a, now = Date.now()) {
  if (!a) return {indicator:'gray',label:'Information unavailable or outdated',drivers:0,ready:0};
  const vehicles=(a.vehicles || []).filter(v=>v.is_fresh && (!v.expires_at || new Date(v.expires_at).getTime()>now));
  const expired=(a.vehicles || []).some(v=>v.is_fresh && v.expires_at && new Date(v.expires_at).getTime()<=now);
  const available=vehicles.filter(v=>v.counted_available ?? (v.status==='available' && !['on_trip','returning','end_shift'].includes(v.operational_state)));
  const drivers=expired?Math.min(a.available_drivers ?? a.available,available.length):(a.available_drivers ?? a.available ?? 0);
  const ready=expired?available.filter(v=>v.at_terminal).length:(a.ready_vehicles ?? 0);
  const indicator=a.monitoring_enabled===false || (!vehicles.length && !(a.indicator && !expired && a.indicator!=='gray'))?'gray':
    !drivers?'red':drivers<=(a.limited_threshold ?? 2)?'orange':'green';
  return {indicator,drivers,ready,label:({gray:'Information unavailable or outdated',red:'No drivers available',orange:'Limited drivers available',green:'Drivers available'})[indicator]};
}
export function waitingLabel(eta, now=Date.now()) {
  if (!eta) return 'Next arrival not yet available';
  const remaining=new Date(eta).getTime()-now;
  if (!Number.isFinite(remaining)) return 'Next arrival not yet available';
  if (remaining<=0) return 'Estimate passed · awaiting arrival confirmation';
  return `About ${Math.ceil(remaining/60000)} min wait`;
}

export function departureAgo(value,now=Date.now()) {
  const age=now-new Date(value).getTime();
  if(!value || !Number.isFinite(age) || age<0)return null;
  const minutes=Math.floor(age/60000);
  if(minutes<1)return 'Departed just now';
  if(minutes<60)return 'Departed '+minutes+' minute'+(minutes===1?'':'s')+' ago';
  const hours=Math.floor(minutes/60);
  if(hours<24)return 'Departed '+hours+' hour'+(hours===1?'':'s')+' ago';
  const days=Math.floor(hours/24);return 'Departed '+days+' day'+(days===1?'':'s')+' ago';
}
export function busRouteView(route,monitor,now=Date.now(),online=true){
  const active=(route.buses || []).filter(bus=>bus.is_fresh && (!bus.expires_at || new Date(bus.expires_at).getTime()>now));
  const outdated=!online || monitor.monitoring_enabled===false || !route.last_updated_at || (!route.buses?.length && now-new Date(route.last_updated_at).getTime()>=monitor.fresh_window_minutes*60000) || (route.buses?.length>0 && !active.length && route.estimate_kind!=='schedule');
  const estimateExpired=route.estimate_expires_at && new Date(route.estimate_expires_at).getTime()<=now;
  const eta=!outdated && !estimateExpired?route.expected_arrival_at:null;
  const passed=eta && new Date(eta).getTime()<=now;
  const count=route.buses?.length?active.filter(bus=>bus.at_terminal && bus.status!=='delayed').length:route.buses?null:(route.available_buses ?? route.buses_at_terminal);
  const currentStatus=count===0 && ['Available at Terminal','Boarding Passengers','Ready for Departure'].includes(route.status)?(active.some(bus=>bus.status==='returning')?'Returning to Terminal':active.some(bus=>bus.status==='departed')?'Departed':active.some(bus=>bus.status==='on_trip')?'On Trip':'No Available Bus'):route.status;
  return {outdated,eta:passed?null:eta,count,status:outdated?'Information outdated':passed||route.estimate_passed&&!eta?'Arrival unconfirmed':currentStatus,passed:passed||route.estimate_passed};
}

const median = values => { const a=[...values].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2; };
/** Conservative return-cycle estimate; never guesses from route length or one trip. */
function estimateReturn(bus,samples,now=Date.now()) {
  if(bus.status!=='returning' || !bus.driver_fresh || !bus.departed_at)return null;
  const departure=new Date(bus.departed_at).getTime();
  if(!Number.isFinite(departure) || departure>now || now-departure>6*3600000)return null;
  const seen=new Set();
  const completed=samples.filter(s=>{
    const key=String(s.departed_at),at=new Date(s.arrived_at).getTime(),minutes=Number(s.duration_minutes);
    if(s.vehicle_id!==bus.vehicle_id || s.terminal_id!==bus.terminal_id || s.route_id!==bus.route_id || !Number.isFinite(minutes) || minutes<3 || minutes>360 || at>now || at<now-30*86400000 || seen.has(key))return false;
    seen.add(key);return true;
  }).sort((a,b)=>new Date(b.arrived_at)-new Date(a.arrived_at)).slice(0,20);
  if(completed.length<5 || new Date(completed[0].arrived_at).getTime()<now-7*86400000)return null;
  const durations=completed.map(s=>Number(s.duration_minutes)),typical=median(durations);
  if(durations.filter(value=>Math.abs(value-typical)<=typical*.25).length/completed.length<.8)return null;
  const sorted=[...durations].sort((a,b)=>a-b);
  if(sorted[Math.floor(sorted.length*.75)]-sorted[Math.floor(sorted.length*.25)]>typical*.3)return null;
  const expected=departure+typical*60000;
  if(expected<=now)return {estimate_passed:true};
  return {expected_arrival_at:new Date(expected).toISOString(),estimate_kind:'historical_return',estimate_source:'Estimate from '+completed.length+' recent completed trips',sample_count:completed.length};
}
module.exports={estimateReturn};

import {useOnline} from '@/shared/hooks/useOnline';
import {Badge} from '@/shared/components/ui/Badge';
import {useClock} from '@/shared/hooks/useClock';
import {formatDate} from '@/shared/utils/format';
import {waitingLabel,departureAgo,busRouteView} from '../utils/monitoring';
export function BusMonitor({monitor,compactSpacing=false}) {
  const now=useClock(),online=useOnline();
  const detailSpacing=compactSpacing?'mt-0.5':'mt-1';
  if(!monitor)return null;
  if(!monitor.routes?.length)return <div className={`${compactSpacing?'mt-1':'mt-2'} text-xs text-muted`}><p>Bus availability not yet available</p><p>Next arrival not yet available</p></div>;
  return <div className={compactSpacing?'mt-1 space-y-1':'mt-2 space-y-2'} aria-label="Bus arrival and departure information">{monitor.routes.map(route=>{
    const view=busRouteView(route,monitor,now,online),ago=departureAgo(route.last_departure_at,now);
    return <div key={route.route_id} className={`border-t border-black/10 ${compactSpacing?'pt-1':'pt-2'} text-xs`}>
      <div className={`flex flex-wrap items-center justify-between gap-x-2 ${compactSpacing?'gap-y-1':'gap-y-2'}`}><strong>{route.destination}</strong><Badge tone={view.outdated?'neutral':view.count>0?'success':view.status==='Delayed'?'warning':'neutral'}>{view.status}</Badge></div>
      <p className={`${detailSpacing} font-semibold`}>Available buses: {view.outdated || view.count==null?'Unknown':view.count}</p>
      <p className={detailSpacing}>Last bus departure: {route.last_departure_at?formatDate(route.last_departure_at,true)+' PHT':'No departure recorded'}</p>
      {ago && <p className="text-muted">{ago}</p>}
      <p className={detailSpacing}>{view.eta?'Estimated next arrival: '+formatDate(view.eta,true)+' PHT':'Next arrival not yet available'}</p>
      {view.eta && <p className="font-semibold">{waitingLabel(view.eta,now)}</p>}
      {view.passed && !view.outdated && <p className="text-muted">Estimate passed · awaiting arrival confirmation</p>}
      {!online && <p className={`${detailSpacing} text-muted`} role="status">You are offline. Live availability is unavailable.</p>}
    </div>;
  })}</div>;
}

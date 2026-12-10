import {useOnline} from '@/shared/hooks/useOnline';
import {Badge} from '@/shared/components/ui/Badge';
import {useClock} from '@/shared/hooks/useClock';
import {formatDate} from '@/shared/utils/format';
import {waitingLabel,departureAgo,busRouteView} from '../utils/monitoring';
export function BusMonitor({monitor}) {
  const now=useClock(),online=useOnline();
  if(!monitor)return null;
  if(!monitor.routes?.length)return <div className="mt-2 text-xs text-muted"><p>Bus availability not yet available</p><p>Next arrival not yet available</p></div>;
  return <div className="mt-2 space-y-2" aria-label="Bus arrival and departure information">{monitor.routes.map(route=>{
    const view=busRouteView(route,monitor,now,online),ago=departureAgo(route.last_departure_at,now);
    return <div key={route.route_id} className="border-t border-black/10 pt-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong>{route.destination}</strong><Badge tone={view.outdated?'neutral':view.count>0?'success':view.status==='Delayed'?'warning':'neutral'}>{view.status}</Badge></div>
      <p className="mt-1 font-semibold">Available buses: {view.outdated || view.count==null?'Unknown':view.count}</p>
      <p className="mt-1">Last bus departure: {route.last_departure_at?formatDate(route.last_departure_at,true)+' PHT':'No departure recorded'}</p>
      {ago && <p className="text-muted">{ago}</p>}
      <p className="mt-1">{view.eta?'Estimated next arrival: '+formatDate(view.eta,true)+' PHT':'Next arrival not yet available'}</p>
      {view.eta && <p className="font-semibold">{waitingLabel(view.eta,now)}</p>}
      {view.passed && !view.outdated && <p className="text-muted">Estimate passed · awaiting arrival confirmation</p>}
      {!online && <p className="mt-1 text-muted" role="status">You are offline. Live availability is unavailable.</p>}
    </div>;
  })}</div>;
}

import {useApi} from '@/shared/hooks/useApi';
import {fareText,titleCase} from '@/shared/utils/format';
import {TerminalAvailability} from './TerminalAvailability';

/** Route-map markers fetch a terminal only when opened. Directory pins reuse their snapshot. */
export function TerminalPopup({marker}) {
  const type=['tricycle','jeepney','bus'].includes(marker.vehicleType)?marker.vehicleType:undefined;
  const id=Number(marker.terminalId || String(marker.href || '').match(/^\/terminals\/([1-9]\d*)$/)?.[1]);
  const canLoad=Number.isSafeInteger(id) && id>0 && !marker.availability;
  const {data,loading,error,reload}=useApi(canLoad?`/terminals/${id}`:null,undefined,{skip:!canLoad});
  if(canLoad && loading && !data)return <p className="text-xs text-muted" role="status">Loading terminal information…</p>;
  if(canLoad && error)return <div className="text-xs text-muted"><p>Live terminal information is unavailable.</p><button type="button" className="btn-ghost btn-sm mt-1" onClick={reload}>Retry terminal information</button></div>;
  const terminal=data || {name:marker.title,availability:marker.availability,bus_monitor:marker.bus_monitor};
  const routes=(data?.routes || marker.routes || []).filter(route=>!type || !route.vehicle_type || route.vehicle_type===type);
  const fares=data?.published_fares || marker.fares || [];
  const routeFare=route=>{const published=fares.filter(fare=>fare.route_id===route.id && fare.passenger_category==='regular');return published.length?published.map(fare=>(fare.service_type!=='standard'?titleCase(fare.service_type)+': ':'')+fareText(fare)).join(' · '):fareText(route.fare);};
  return <div>
    {data && <><p className="mt-2 text-xs font-semibold">{data.name}</p><p className="mt-1 text-xs text-muted">{data.address}</p></>}
    {data && !type && <p className="mt-1 text-xs text-muted">Transportation: {data.vehicle_types.map(value=>typeof value==='string'?titleCase(value):value.name).join(' · ')}</p>}
    <TerminalAvailability terminal={terminal} transportType={type} compact/>
    {(data || marker.routes?.length>0) && <div className="mt-2 border-t pt-2 text-xs"><p className="font-semibold">Routes and fares</p>
      {routes.length?<ul className="mt-1 space-y-1">{routes.slice(0,3).map(route=><li key={route.id}>{route.name} · Regular fare: {routeFare(route)}</li>)}</ul>:<p className="mt-1 text-muted">No published routes for this transportation type.</p>}
      {routes.length>3 && <p className="mt-1 text-muted">{routes.length-3} more routes in terminal details.</p>}
    </div>}
  </div>;
}

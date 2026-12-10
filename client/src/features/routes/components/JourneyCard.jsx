import {BusMonitor} from '@/features/vehicles/components/BusMonitor';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import { AvailabilitySummary } from '@/features/vehicles/components/AvailabilitySummary';
import { fareText } from '@/shared/utils/format';

export function JourneyCard({ journey, selected, onSelect }) {
  const legs = journey.legs || [journey];
  return <article className={`card p-4 sm:p-5 ${selected?'ring-2 ring-brand':''}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg">{legs.length===1 ? legs[0].name : `${legs[0].match.boarding} → ${legs.at(-1).match.dropoff}`}</h2>
      <span className="rounded-full bg-warm px-3 py-1 text-xs font-bold">{journey.transfer_count || 0} transfer{journey.transfer_count===1?'':'s'}</span>
    </div>
    <ol className="mt-4 space-y-4 border-l-2 border-dashed border-maroon/20 pl-4">
      {(journey.segments || []).map((s,i)=>{
        const ride=s.kind==='ride' && legs.find(l=>l.id===s.route_id);
        return <li key={i} className="text-sm">
          {ride ? <>
            <div className="flex flex-wrap items-center gap-2"><VehicleTypeChip type={ride.vehicle_type}/><strong>{ride.name}</strong></div>
            <p className="mt-1">{ride.match.boarding} <ArrowRight className="inline h-3 w-3"/> {ride.match.dropoff}</p>
            <p className="mt-1 font-semibold text-maroon">{ride.fare ? fareText(ride.fare) : ride.fare_label}</p>
            <p className="mt-1 text-xs text-muted">Board at {ride.match.boarding}{ride.distance_km != null ? ` · ${Number(ride.distance_km).toFixed(1)} km`:''}{ride.path?.duration_seconds != null ? ` · ${Math.ceil(ride.path.duration_seconds/60)} min driving estimate`:''}{ride.reverse?' · Return direction':''}</p>
            {ride.requires_transfer && <p className="mt-1 text-xs text-muted">This registered service includes a transfer. {ride.transfer_notes || 'Confirm the interchange and each fare with the operator.'}</p>}
            {ride.match.partial && <p className="mt-1 text-xs text-muted">Fare for this portion requires confirmation; no fare was inferred from the full route.</p>}
            {ride.vehicle_type!=='bus' && <AvailabilitySummary availability={ride.availability} compact/>}{ride.bus_monitors?.map(m=><div key={m.terminal_id}><p className="mt-2 text-xs font-semibold">{m.terminal_name}</p><BusMonitor monitor={m} compact/></div>)}
            {ride.obstructions?.map(o=><p key={o.id} className="mt-1 text-xs text-red-700">Road notice: {o.title}</p>)}
            <Link to={`/routes/${ride.id}`} className="link mt-1 inline-block">View Route</Link>
          </> : <><p className="font-semibold">Walk: {s.from.name} → {s.to.name}</p><p className="text-xs text-muted">About {Math.round(s.proximity_km*1000)} m apart (proximity). Walking directions appear on the map when available.</p></>}
        </li>;
      })}
    </ol>
    <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
      <button type="button" className={selected?'btn-primary btn-sm':'btn-secondary btn-sm'} onClick={onSelect} aria-pressed={selected}>View journey map</button>
      <button type="button" className="btn-secondary btn-sm" onClick={onSelect}>Get Directions</button>
    </div>
  </article>;
}

import {BusMonitor} from '@/features/vehicles/components/BusMonitor';
import { AvailabilitySummary } from '@/features/vehicles/components/AvailabilitySummary';

import { Link } from 'react-router-dom';
import { ArrowRight, Construction, Shuffle } from 'lucide-react';

import { Badge } from '@/shared/components/ui/Badge';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import { fareText, formatDate } from '@/shared/utils/format';

export function RouteCard({ route, selected = false, onSelect, showStops = false }) {
  const r = route;
  return (
    <article className={`card p-4 transition hover:border-maroon/30 sm:p-5 ${selected ? 'border-maroon/40 ring-1 ring-maroon/15' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <VehicleTypeChip type={r.vehicle_type} />
            <span className="text-xs font-semibold text-muted">{r.code}</span>
            {r.match?.kind === 'direct' && <Badge tone="success">Direct</Badge>}
            {(r.requires_transfer || r.match?.kind === 'documented_transfer') && <Badge tone="warning"><Shuffle className="h-3 w-3" /> Transfer required</Badge>}

          </div>
          <h3 className="text-lg leading-snug">{r.name}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted">
            <span>{r.match?.boarding || r.origin}</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /><span>{r.match?.dropoff || r.destination}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium text-muted">Regular fare</p>
          <p className="text-lg font-extrabold text-maroon">{fareText(r.fare)}</p>
        </div>
      </div>

      {r.obstructions?.length > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-warning-50 px-3 py-2 text-xs text-warning-700">
          <Construction className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span><strong>Verified road notice:</strong> {r.obstructions[0].title}. <Link to={`/routes/${r.id}#alternatives`} className="font-semibold underline">See documented alternatives</Link></span>
        </div>
      )}

      {showStops && r.stops?.length > 0 && <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-maroon">Ordered stops ({r.stops.length})</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
          {r.stops.map((stop) => <li key={stop.id}>
            {stop.name}{stop.is_boarding && <span className="text-xs"> · Boarding</span>}{stop.is_dropoff && <span className="text-xs"> · Drop-off</span>}
          </li>)}
        </ol>
      </details>}

      <div className="mt-4 grid gap-3 border-t border-black/5 pt-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-2">
          {r.terminals?.length > 0 && (
            <p className="text-xs text-muted"><span className="font-semibold text-ink">Terminals:</span> {r.terminals.map((t) => t.name).join(' · ')}</p>
          )}
          <p className="text-xs text-muted">
            {r.path?.duration_seconds!=null && !r.path.needs_recalculation ? `${Math.ceil(r.path.duration_seconds/60)} min driving estimate · ` : ''}{r.stops?.length ? `${r.stops.length} documented stops` : 'No stops documented'}{r.distance_km ? ` · ${r.distance_km} km` : ''} · Updated {formatDate(r.last_updated)}
          </p>
          {r.vehicle_type!=='bus' && <AvailabilitySummary availability={r.availability} compact />}{r.bus_monitors?.map(m=><div key={m.terminal_id}><p className="mt-2 text-xs font-semibold">{m.terminal_name}</p><BusMonitor monitor={m} compact/></div>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {onSelect && <button type="button" className={selected ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={onSelect} aria-pressed={selected} aria-label={`Show ${r.code} on map`}>{selected ? 'On map' : 'Show on map'}</button>}
          {r.terminals?.find(t=>t.role==='origin') && <Link to={`/terminals/${r.terminals.find(t=>t.role==='origin').id}?directions=1#terminal-directions`} className="btn-primary btn-sm">Get Directions</Link>}
          <Link to={`/routes/${r.id}`} className="btn-secondary btn-sm">View Route <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
    </article>
  );
}

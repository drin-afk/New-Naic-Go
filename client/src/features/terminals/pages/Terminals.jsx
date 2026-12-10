import {TerminalAvailability} from '@/features/vehicles/components/TerminalAvailability';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, LayoutGrid, Map as MapIcon, Search } from 'lucide-react';
import { useApi } from '@/shared/hooks/useApi';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Loading } from '@/shared/components/ui/Loading';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { Pagination } from '@/shared/components/ui/Pagination';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import MapView from '@/shared/components/maps/MapView';
import { terminalMarker } from '../utils/terminalMarkers';
import { VEHICLE_TYPES, formatDate } from '@/shared/utils/format';

export default function Terminals() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [view, setView] = useState('grid');
  const [focusMarker, setFocusMarker] = useState(null);
  const dq = useDebounce(q, 300);
  const params = { q: dq || undefined, type: sp.get('type') || undefined, sort: sp.get('sort') || 'name', page: sp.get('page') || 1, map: view === 'map' ? '1' : undefined };
  const { data, meta, loading, error, reload } = useApi('/terminals', params);
  const set = (k, v) => { const n = Object.fromEntries(sp.entries()); if (v) n[k] = v; else delete n[k]; if (k !== 'page') delete n.page; setSp(n); };

  const markers = (data || []).map((t) => terminalMarker({...t,vehicle_types:sp.get('type')?[sp.get('type')]:t.vehicle_types}));
  const viewOnMap = (id) => { setFocusMarker({ id }); setView('map'); };

  return (
    <div className="container-page py-8">
      <PageHeader title="Terminal Directory" subtitle="Find tricycle, jeepney and bus boarding locations in Naic, Cavite." />
      <p className="mb-4 text-sm text-muted">Browse terminal locations, destinations and fares. Vehicle availability is driver-reported.</p>
      <div className="card mb-6 grid gap-3 p-4 xl:grid-cols-[1fr_180px_180px_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Search terminal, destination, landmark or barangay" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search terminals" />
        </div>
        <select className="input" value={sp.get('type') || ''} onChange={(e) => set('type', e.target.value)} aria-label="Filter by transportation type">
          <option value="">All transportation</option>
          {VEHICLE_TYPES.map((v) => <option key={v.code} value={v.code}>{v.name}</option>)}
        </select>
        <select className="input" value={sp.get('sort') || 'name'} onChange={(e) => set('sort', e.target.value)} aria-label="Sort terminals">
          <option value="name">Sort: Name (A–Z)</option>
          <option value="routes">Sort: Most routes</option>
          <option value="updated">Sort: Recently updated</option>

        </select>
        <div className="flex rounded-xl border border-black/10 p-1" role="group" aria-label="View">
          <button className={`btn-sm btn ${view === 'grid' ? 'bg-maroon text-white' : 'text-ink'}`} onClick={() => setView('grid')} aria-pressed={view === 'grid'}><LayoutGrid className="h-4 w-4" /> List</button>
          <button className={`btn-sm btn ${view === 'map' ? 'bg-maroon text-white' : 'text-ink'}`} onClick={() => setView('map')} aria-pressed={view === 'map'}><MapIcon className="h-4 w-4" /> Map</button>
        </div>
      </div>

      {loading && !data ? <Loading rows={3} /> : error ? <ErrorState error={error} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState icon={Building2} title="No terminals found">Try a different search term or remove the filter.</EmptyState>
      ) : view === 'map' ? (
        <div className="card p-3"><MapView markers={markers} focusMarker={focusMarker} height={520} /></div>
      ) : (
        <>
          <div className="grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((t) => (
              <article key={t.id} className="card flex flex-col p-4 transition hover:shadow-lift">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base"><Link className="hover:text-maroon" to={`/terminals/${t.id}`}>{t.name}</Link></h2>

                </div>
                <p className="mt-1 text-sm text-muted">{t.address}</p>
                {t.landmark && <p className="mt-1 text-xs text-muted">Landmark: {t.landmark}</p>}
                {t.road_name && <p className="mt-1 text-xs text-muted">Road: {t.road_name}</p>}
                {t.destinations?.length > 0 && <p className="mt-1 text-xs text-muted">Documented destinations: {t.destinations.slice(0,3).join(' · ')}</p>}
                {t.published_fares?.length>0 && <p className="mt-1 text-sm font-semibold text-maroon">{t.published_fares.map(f=>f.label).join(' · ')}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">{t.vehicle_types.map((v) => <VehicleTypeChip key={v} type={v} />)}</div>
                <TerminalAvailability terminal={t} transportType={sp.get('type')} compactSpacing/>
                <div className="mt-auto flex items-center justify-between pt-2 text-xs text-muted">
                  <span className="font-semibold text-maroon">{t.route_count} route{t.route_count === 1 ? '' : 's'}</span>
                  <span>{`Updated ${formatDate(t.updated_at)}`}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2"><button type="button" className="btn-secondary btn-sm" onClick={() => viewOnMap(t.id)} disabled={t.latitude == null || t.longitude == null}>View on Map</button><Link className="btn-primary btn-sm" to={`/terminals/${t.id}?directions=1#terminal-directions`}>Get Directions</Link></div>
              </article>
            ))}
          </div>
          <Pagination meta={meta} onPage={(p) => set('page', String(p))} />
        </>
      )}
    </div>
  );
}

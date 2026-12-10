import {TerminalAvailability} from '@/features/vehicles/components/TerminalAvailability';
import { Link, useParams } from 'react-router-dom';
import { Clock, MapPin, Navigation } from 'lucide-react';
import { useApi } from '@/shared/hooks/useApi';
import { ObstructionNotice } from '@/features/advisories/components/ObstructionNotice';
import { ReportDriverButton } from '@/features/complaints/components/ReportDriverButton';
import { RouteCard } from '@/features/routes/components/RouteCard';
import { Alert } from '@/shared/components/ui/Alert';
import { AvailabilityBadge } from '@/shared/components/ui/AvailabilityBadge';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Loading } from '@/shared/components/ui/Loading';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import TerminalDirections from '../components/TerminalDirections';
import { formatDate, timeAgo } from '@/shared/utils/format';

export default function TerminalDetail() {
  const { id } = useParams();
  const { data: t, loading, error, reload } = useApi(`/terminals/${id}`);
  if (loading) return <div className="container-page py-10"><Loading rows={4} /></div>;
  if (error) return <div className="container-page py-10"><ErrorState error={error} onRetry={error.status === 404 ? undefined : reload} /></div>;

  const hasCoords = t.latitude != null && t.longitude != null;

  return (
    <div className="container-page py-8">
      <PageHeader back={{ to: '/terminals', label: 'All terminals' }} title={t.name}
        subtitle={<span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" /> {t.address}</span>}
        actions={<ReportDriverButton context={{ terminal_id: t.id }} label="Report a Problem" />} />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {t.vehicle_types.map((v) => <VehicleTypeChip key={v.code} type={v.code} />)}

      </div>
      {t.is_demo && <Alert tone="warning" title="Demonstration terminal" className="mb-6">This terminal and its coordinates are fictional placeholders. Researchers must replace it with verified information.</Alert>}
      {t.obstructions.length > 0 && <div className="mb-6 space-y-3">{t.obstructions.map((o) => <ObstructionNotice key={o.id} notice={o} />)}</div>}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <TerminalDirections key={t.id} terminal={t} />
          <section>
            <h2 className="text-xl">Routes from this terminal</h2>
            {t.routes.length === 0 ? <div className="mt-3"><EmptyState title="No registered transportation service documented">This terminal has no linked public route in NaicGo. Nearby walking access may still be available; road directions do not establish a transportation service.</EmptyState></div> : (
              <div className="mt-3 space-y-4">{t.routes.map((r) => <RouteCard key={r.id} route={r} />)}</div>
            )}
          </section>
        </div>
        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="text-lg">Terminal information</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Barangay / area</dt><dd className="text-right font-semibold">{t.barangay || '—'}</dd></div>
              {t.landmark && <div className="flex justify-between gap-3"><dt className="text-muted">Nearby landmark</dt><dd className="text-right font-semibold">{t.landmark}</dd></div>}
              {t.road_name && <div className="flex justify-between gap-3"><dt className="text-muted">Main road / access</dt><dd className="text-right font-semibold">{t.road_name}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="flex items-center gap-1 text-muted"><Clock className="h-3.5 w-3.5" /> Hours</dt><dd className="text-right font-semibold">{t.operating_hours || 'Operating hours not documented.'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Coordinates</dt><dd className="text-right font-semibold">{hasCoords ? `${Number(t.latitude).toFixed(5)}, ${Number(t.longitude).toFixed(5)}` : 'Not available'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Last updated</dt><dd className="font-semibold">{formatDate(t.updated_at)}</dd></div>
            </dl>
            {t.association_name && <p className="mt-3 text-sm">Association: {t.association_name}</p>}
            {t.contact_info && <p className="mt-3 text-sm">Public contact: {t.contact_info}</p>}
            {t.description && <p className="mt-3 text-sm text-muted">{t.description}</p>}
            {hasCoords && (
              <a className="btn-primary mt-4 w-full" href="#terminal-directions">
                <Navigation className="h-4 w-4" /> Get directions
              </a>
            )}
          </section>
          {t.operators?.length > 0 && <section className="card p-5"><h2 className="text-lg">Documented operator associations</h2><ul className="mt-3 space-y-3 text-sm">{t.operators.map((operator) => <li key={operator.name}><p className="font-semibold">{operator.name}{operator.acronym ? ` (${operator.acronym})` : ''}</p><p className="text-xs text-muted">{operator.association_kind === 'documented_address' ? 'Registered address only; current service is not established.' : 'Terminal service association'}</p></li>)}</ul></section>}
          <section className="card p-5">
            <h2 className="text-lg">Known destinations</h2>
            {t.destinations.length === 0 ? <p className="mt-2 text-sm text-muted">None documented.</p> : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {t.destinations.map((d) => <li key={d}><Link to={`/routes?from=${encodeURIComponent(t.name)}&to=${encodeURIComponent(d)}`} className="inline-block rounded-full bg-maroon-50 px-3 py-1 text-xs font-semibold text-maroon hover:bg-maroon-100">{d}</Link></li>)}
              </ul>
            )}
          </section>
          <section className="card p-5"><h2 className="text-lg">Published fare information</h2>
            {t.published_fares?.length ? <ul className="mt-2 space-y-2 text-sm">{t.published_fares.map((fare) => <li key={fare.id}><strong>{fare.code}: {fare.label}</strong><p className="text-xs text-muted">Source: {fare.source}{fare.effective_date ? ` · Effective ${formatDate(fare.effective_date)}` : ''}</p></li>)}</ul> : <p className="mt-2 text-sm text-muted">Fare information unavailable.</p>}
          </section>
          <section className="card p-5">
            <h2 className="text-lg">Reported vehicle availability</h2>
            <p className="mb-3 text-xs text-muted">Driver-reported, not GPS tracking.</p>
            <TerminalAvailability terminal={t} />
            {t.availability.vehicles.length > 0 && (
              <ul className="mt-3 divide-y divide-black/5 text-sm">
                {t.availability.vehicles.map((v) => (
                  <li key={v.vehicle_id} className="flex items-center justify-between gap-2 py-2">
                    <span className="font-semibold">{v.vehicle_identifier}</span>
                    <span className="flex items-center gap-2"><AvailabilityBadge status={v.status==='available' && v.counted_available===false?'unavailable':v.status} fresh={v.is_fresh} /><span className="text-xs text-muted">{timeAgo(v.reported_at)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

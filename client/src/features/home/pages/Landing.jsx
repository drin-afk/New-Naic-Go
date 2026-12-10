import {TerminalAvailability} from '@/features/vehicles/components/TerminalAvailability';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, MapPin, Route, Search, Shuffle, Wallet } from 'lucide-react';
import { ReportDriverButton } from '@/features/complaints/components/ReportDriverButton';
import { PlaceInput } from '@/features/routes/components/PlaceInput';
import { RouteCard } from '@/features/routes/components/RouteCard';
import { RouteSearchForm } from '@/features/routes/components/RouteSearchForm';
import { terminalMarker } from '@/features/terminals/utils/terminalMarkers';
import MapView from '@/shared/components/maps/MapView';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Loading } from '@/shared/components/ui/Loading';
import { VehicleIcon } from '@/shared/components/ui/VehicleIcon';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import { useApi } from '@/shared/hooks/useApi';
import { PASSENGER_CATEGORIES, VEHICLE_TYPES, fareText, formatDate } from '@/shared/utils/format';

const PUBLIC_MAP = { map: '1', sort: 'name' };

function TerminalCard({ terminal, onLocate,transportType }) {
  return (
    <article className="card flex flex-col p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg"><Link className="hover:text-maroon" to={`/terminals/${terminal.id}`}>{terminal.name}</Link></h3>

      </div>
      <p className="mt-2 text-sm text-muted">{terminal.address}</p>
      {terminal.barangay && <p className="text-sm text-muted">Barangay {terminal.barangay}</p>}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {terminal.vehicle_types.map((type) => <VehicleTypeChip key={type} type={type} />)}
      </div>
      {terminal.destinations?.length > 0 && <p className="mt-3 text-xs text-muted">
        <strong>Destinations</strong> · {terminal.destinations.slice(0, 3).join(', ')}
      </p>}
      {terminal.published_fares?.length > 0 && <p className="mt-1.5 text-sm font-semibold text-maroon">
        {terminal.published_fares.slice(0, 2).map((f) => f.label).join(' · ')}
      </p>}
      {terminal.associations?.length > 0 && <p className="mt-3 text-sm">
        <strong>Association</strong> · {terminal.associations.map((association) => association.acronym
          ? `${association.name} (${association.acronym})` : association.name).join(' · ')}
      </p>}
      {terminal.operating_hours && <p className="mt-2 text-sm text-muted">{terminal.operating_hours}</p>}
      <TerminalAvailability terminal={terminal} transportType={transportType}/>
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        <button type="button" className="btn-secondary btn-sm" onClick={() => onLocate(terminal.id)} disabled={terminal.latitude == null || terminal.longitude == null}>
          <MapPin className="h-4 w-4" aria-hidden /> View on Map
        </button>
        <Link to={`/terminals/${terminal.id}?directions=1#terminal-directions`} className="btn-primary btn-sm">Get Directions</Link>
        <Link to={`/routes?terminal=${terminal.id}`} className="btn-ghost btn-sm">View Routes <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
    </article>
  );
}

function FareCard({ fare }) {
  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <VehicleTypeChip type={fare.vehicle_type} />
          <h3 className="mt-2 text-base"><Link className="hover:text-maroon" to={`/routes/${fare.route_id}`}>{fare.route_name}</Link></h3>
        </div>
        <p className="text-lg font-extrabold text-maroon">{fareText(fare)}</p>
      </div>
      <p className="mt-3 text-sm font-medium">
        {PASSENGER_CATEGORIES[fare.passenger_category]}
        {fare.service_type === 'shared' ? ' · Shared tricycle' : fare.service_type === 'special' ? ' · Special/private tricycle' : ''}
      </p>
      <p className="mt-1 text-xs text-muted">Effective {formatDate(fare.effective_date)}</p>
      {fare.source && <p className="mt-2 break-words text-xs text-muted">
        {/^(https?):\/\/[^\s]+$/i.test(fare.source)
          ? <a className="link" href={fare.source} target="_blank" rel="noreferrer">Fare source</a>
          : fare.source}
      </p>}
    </article>
  );
}

export default function Landing() {
  const [destination, setDestination] = useState('');
  const [routeQuery, setRouteQuery] = useState(null);
  const [transport, setTransport] = useState('');
  const [focusMarker, setFocusMarker] = useState(null);
  const terminals = useApi('/terminals', PUBLIC_MAP);
  const routes = useApi('/routes', routeQuery || {});
  const fares = useApi('/fares');
  const publicTerminals = terminals.data || [];
  const visibleTerminals = transport ? publicTerminals.filter((terminal) => terminal.vehicle_types.includes(transport)) : publicTerminals;
  const markers = visibleTerminals.map((terminal) => terminalMarker({...terminal,vehicle_types:transport?[transport]:terminal.vehicle_types}));
  const routeResults = (routes.data?.results || []).filter((route) => !route.is_demo);
  const routeConnections = (routes.data?.connections || []).filter((connection) => connection.legs.every((leg) => !leg.is_demo));
  const publishedFares = (fares.data || []).filter((fare) => !fare.is_demo);

  const viewPin = (id) => {
    setFocusMarker({ id });
    document.getElementById('terminal-map')?.scrollIntoView({ block: 'start' });
  };
  const findDestination = (event) => {
    event.preventDefault();
    setRouteQuery({ to: destination.trim() });
    document.getElementById('find')?.scrollIntoView({ block: 'start' });
  };

  return (
    <>
      <section className="border-b border-maroon/10 bg-gradient-to-br from-white via-white to-maroon-50">
        <div className="container-page grid items-center gap-8 py-8 lg:grid-cols-[1fr_1.1fr] lg:gap-10 lg:py-14">
          <div className="min-w-0">
            <h1 className="max-w-xl text-4xl leading-[1.08] text-ink sm:text-5xl xl:text-6xl">
              Navigate Naic, <span className="text-maroon">Travel Smarter with NaicGo</span>
            </h1>
            <p className="mt-4 max-w-lg leading-relaxed text-muted">
              Find public transportation terminals, routes, boarding locations, and fares for buses, jeepneys, and tricycles in Naic, Cavite.
            </p>
            <form className="mt-6 grid items-end gap-3 rounded-xl border border-maroon/10 bg-white p-4 shadow-card sm:grid-cols-[minmax(0,1fr)_auto]"
              role="search" aria-label="Search by destination" onSubmit={findDestination}>
              <PlaceInput label="Where are you headed?" value={destination} onChange={setDestination} placeholder="Destination or barangay" />
              <button type="submit" className="btn-primary"><Search className="h-4 w-4" aria-hidden /> Search</button>
            </form>
            <div className="mt-5 flex flex-wrap gap-2">
              <a className="btn-secondary" href="#explore-terminals">Explore Terminals</a>
              <a className="btn-ghost" href="#find">Find Routes <ArrowRight className="h-4 w-4" aria-hidden /></a>
            </div>
          </div>

          <section id="terminal-map" className="card scroll-mt-20 p-3 sm:p-4" aria-labelledby="terminal-map-heading">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 id="terminal-map-heading" className="text-lg">Terminal map</h2>
              {terminals.data && <span className="text-sm text-muted">{visibleTerminals.length} published {visibleTerminals.length === 1 ? 'location' : 'locations'}</span>}
            </div>
            {terminals.loading && !terminals.data ? <Loading label="Loading public terminal locations" rows={4} />
              : terminals.error ? <ErrorState error={terminals.error} onRetry={terminals.reload} />
              : <MapView leafletOnly focusMarker={focusMarker} markers={markers} height="clamp(285px, 42dvh, 460px)"
                emptyMessage={transport && publicTerminals.length ? 'No published pins for this transportation type.' : 'No terminal locations have been published yet.'} />}
            <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-200 pt-3" role="group" aria-label="Filter terminals by transportation">
              <button type="button" className={transport ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} aria-pressed={!transport} onClick={() => { setTransport(''); setFocusMarker(null); }}>All types</button>
              {VEHICLE_TYPES.map((type) => <button type="button" key={type.code} className={transport === type.code ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                aria-pressed={transport === type.code} onClick={() => { setTransport(type.code); setFocusMarker(null); }}>
                <VehicleIcon type={type.code} className="h-4 w-4" />{type.name}
              </button>)}
            </div>
          </section>
        </div>
      </section>

      <section id="explore-terminals" className="container-page scroll-mt-20 py-10 sm:py-12" aria-labelledby="explore-heading">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h2 id="explore-heading" className="text-2xl sm:text-3xl">Explore Terminals</h2>
          <Link className="btn-secondary" to={transport ? `/terminals?type=${transport}` : '/terminals'}>Terminal directory <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
        {terminals.loading && !terminals.data ? <Loading label="Loading public terminals" /> : terminals.error ? <ErrorState error={terminals.error} onRetry={terminals.reload} /> :
          visibleTerminals.length === 0 ? <EmptyState icon={Building2} title={publicTerminals.length ? 'No published terminals for this type' : 'No terminals published yet'}>
            {publicTerminals.length ? 'Choose another transportation type on the map.' : 'Locations appear here after they are approved for public display.'}
          </EmptyState> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleTerminals.map((terminal) => <TerminalCard key={terminal.id} terminal={terminal} transportType={transport} onLocate={viewPin} />)}
          </div>}
      </section>

      <section id="find" className="scroll-mt-20 border-y border-gray-200 bg-white py-10 sm:py-12" aria-labelledby="find-heading">
        <div className="container-page">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 id="find-heading" className="text-2xl sm:text-3xl">Find a Route</h2>
            <Link className="btn-secondary" to={`/routes${routeQuery ? '?' + new URLSearchParams(routeQuery) : ''}`}>Open Route Finder <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <div className="card mb-6 bg-warm p-4 sm:p-5"><RouteSearchForm compact initial={routeQuery || {}} onSearch={setRouteQuery} /></div>
          <div aria-live="polite" aria-busy={routes.loading}>
            {routes.loading ? <Loading label="Loading public routes" rows={2} /> : routes.error ? <ErrorState error={routes.error} onRetry={routes.reload} />
              : routeResults.length || routeConnections.length ? <>
                <div className="grid gap-4 lg:grid-cols-2">{(routeQuery ? routeResults : routeResults.slice(0, 4)).map((route) => <RouteCard key={route.id} route={route} showStops />)}</div>
                {routeConnections.map((connection) => <article className="mt-5" key={connection.legs.map((leg) => leg.id).join('-')}>
                  <h3 className="mb-3 flex items-center gap-2 text-base"><Shuffle className="h-4 w-4 text-maroon" aria-hidden /> Transfer at {connection.transfer_at}</h3>
                  <div className="grid gap-4 lg:grid-cols-2">{connection.legs.map((leg) => <RouteCard key={leg.id} route={leg} showStops />)}</div>
                </article>)}
              </> : <EmptyState icon={Route} title={routeQuery?.from || routeQuery?.to || routeQuery?.type ? 'No published route matches your search' : 'No routes published yet'}>
                {routeQuery?.from || routeQuery?.to || routeQuery?.type ? 'Try a different terminal, stop, or destination.' : 'Documented routes appear here after approval.'}
              </EmptyState>}
          </div>
        </div>
      </section>

      <section className="container-page py-10 sm:py-12" aria-labelledby="fares-heading">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h2 id="fares-heading" className="text-2xl sm:text-3xl">Transportation Fares</h2>
          <Link className="btn-secondary" to="/fares">Full fare guide <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
        {fares.loading && !fares.data ? <Loading label="Loading published fares" rows={2} /> : fares.error ? <ErrorState error={fares.error} onRetry={fares.reload} />
          : publishedFares.length === 0 ? <EmptyState icon={Wallet} title="No fares published yet">Regular and discounted fares appear here when a current fare is documented.</EmptyState>
          : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{publishedFares.slice(0, 6).map((fare) => <FareCard key={fare.id} fare={fare} />)}</div>}
      </section>

      <section className="border-y border-maroon/10 bg-maroon-50 py-10 sm:py-12" aria-labelledby="about-heading">
        <div className="container-page flex flex-wrap items-center justify-between gap-5">
          <div className="max-w-2xl">
            <h2 id="about-heading" className="text-2xl sm:text-3xl">About NaicGo</h2>
            <p className="mt-3 text-muted">NaicGo helps commuters in Naic, Cavite find boarding points, compare documented trips, and check current published fares. Everyone can browse the guide.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" to="/about">Learn about NaicGo</Link>
            <Link className="btn-ghost" to="/advisories">Road advisories</Link>
            <ReportDriverButton />
          </div>
        </div>
      </section>
    </>
  );
}

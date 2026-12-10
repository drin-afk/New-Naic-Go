import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Map as MapIcon, SearchX, SlidersHorizontal } from 'lucide-react';
import { useApi } from '@/shared/hooks/useApi';
import { RouteCard } from '@/features/routes/components/RouteCard';
import { JourneyCard } from '@/features/routes/components/JourneyCard';
import { RouteSearchForm } from '@/features/routes/components/RouteSearchForm';
import { useJourneyDirections } from '../hooks/useJourneyDirections';
import { routeMapData } from '../utils/routeMapData';
import { Alert } from '@/shared/components/ui/Alert';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Loading } from '@/shared/components/ui/Loading';
import MapView from '@/shared/components/maps/MapView';
import { VEHICLE_TYPES } from '@/shared/utils/format';

export default function RouteFinder() {
  const [sp,setSp]=useSearchParams(), params=Object.fromEntries(sp.entries());
  const [showFilters,setShowFilters]=useState(false), [showMap,setShowMap]=useState(false), [selectedId,setSelectedId]=useState(null);
  const {data,loading,error,reload}=useApi('/routes',params);
  const terminals=useApi('/terminals',{map:'1'});
  const update=patch=>{const next={...params,...patch};Object.keys(next).forEach(k=>{if(next[k]==='' || next[k]==null || next[k]===false)delete next[k];});setSp(next);};
  const journeys=useMemo(()=>[...(data?.results || []),...(data?.connections || [])],[data]);
  const selected=journeys.find(j=>(j.journey_id || String(j.id))===selectedId) || journeys[0];
  const canNavigate=Boolean(data?.resolved?.from && data?.resolved?.to);
  const boarding=selected?.stops?.[0], dropoff=selected?.stops?.at(-1);
  const navigationSearch=selected && !selected.journey_id && boarding && dropoff ? {...params,fromStopId:boarding.id,toStopId:dropoff.id}:params;
  const navigationId=selected?.journey_id || (boarding && dropoff ? `${selected.id}:${boarding.id}:${dropoff.id}:0`:undefined);
  const directions=useJourneyDirections(navigationSearch,navigationId,!loading && !error && Boolean(navigationId || canNavigate),data);
  const mapped=useMemo(()=>{
    const legs=selected?.legs || (selected?[selected]:[]);
    const parts=legs.map(routeMapData);
    const markers=parts.flatMap(p=>p.markers);
    for(const [side,kind] of [['from','origin'],['to','destination']]) {
      const p=data?.resolved?.[side];
      if(p?.latitude!=null && p?.longitude!=null)markers.push({id:`selected-${side}`,terminalId:p.terminal_id,lat:p.latitude,lng:p.longitude,title:p.name,kind,subtitle:kind==='origin'?'Selected starting point':'Selected destination'});
    }
    return {markers,path:[],roadSegments:directions.data?.roadSegments || parts.flatMap(p=>p.roadSegments)};
  },[selected,data,directions.data]);
  const select=j=>{setSelectedId(j.journey_id || String(j.id));setShowMap(true);};
  const clearSide=side=>update({[side]:'',[side+'TerminalId']:'',[side+'StopId']:'',[side+'Lat']:'',[side+'Lng']:''});
  const hasQuery=params.from || params.to || params.fromTerminalId || params.toTerminalId;

  return <div className="container-page py-8">
    <h1 className="text-3xl">Route Finder</h1>
    <p className="mt-1 text-muted">Find registered transportation, nearby boarding terminals and connecting journeys.</p>
    <div className="card mb-5 mt-6 p-4 sm:p-5">
      <RouteSearchForm compact initial={params} onSearch={q=>setSp(q)}/>
      <button className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-maroon" onClick={()=>setShowFilters(v=>!v)} aria-expanded={showFilters} aria-controls="route-filters"><SlidersHorizontal className="h-4 w-4"/>{showFilters?'Hide':'Show'} filters</button>
      <button className="btn-secondary ml-3 lg:hidden" onClick={()=>setShowMap(v=>!v)} aria-expanded={showMap} aria-controls="route-map-panel"><MapIcon className="h-4 w-4"/>{showMap?'Hide map':'Show map'}</button>
    </div>
    <aside id="route-filters" className={`${showFilters?'block':'hidden'} mb-5`} aria-label="Filters">
      <div className="card grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
        <fieldset><legend className="label">Transportation type</legend>{[{code:'',name:'All types'},...VEHICLE_TYPES].map(v=><label key={v.code} className="flex min-h-8 items-center gap-2 text-sm"><input type="radio" name="type" checked={(params.type || '')===v.code} onChange={()=>update({type:v.code})}/>{v.name}</label>)}</fieldset>
        <div><label htmlFor="f-terminal" className="label">Preferred terminal</label><select id="f-terminal" className="input" value={params.terminal || ''} onChange={e=>update({terminal:e.target.value})}><option value="">Any terminal</option>{(terminals.data || []).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>{terminals.error && <p className="text-xs text-red-700">Terminal list unavailable. <button type="button" onClick={terminals.reload}>Retry</button></p>}</div>
        <div><label htmlFor="f-fare" className="label">Maximum regular fare (₱)</label><input id="f-fare" type="number" min="0" className="input" value={params.maxFare || ''} placeholder="Any" onChange={e=>update({maxFare:e.target.value})}/><p className="mt-1 text-xs text-muted">Journeys with unconfirmed fares are hidden when a maximum is set.</p></div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={params.available==='true'} onChange={e=>update({available:e.target.checked?'true':''})}/>Only services with a recent available driver report</label>
        <button className="btn-ghost btn-sm" onClick={()=>setSp({})}>Clear filters and locations</button>
      </div>
    </aside>
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="min-w-0" aria-live="polite" aria-busy={loading}>
        {loading?<Loading rows={3}/>:error?<ErrorState error={error} onRetry={reload}/>:<>
          <p className="mb-4 text-sm text-muted"><strong className="text-ink">{journeys.length}</strong> registered transportation option{journeys.length===1?'':'s'}{params.from && <> from <strong>{params.from}</strong></>}{params.to && <> to <strong>{params.to}</strong></>}</p>
          <div className="space-y-4">{journeys.map(j=>j.journey_id?<JourneyCard key={j.journey_id} journey={j} selected={selected?.journey_id===j.journey_id} onSelect={()=>select(j)}/>:<RouteCard key={j.id} route={j} selected={selected?.id===j.id} onSelect={()=>select(j)}/>)}</div>
          {!journeys.length && <>
            <EmptyState icon={SearchX} title={hasQuery?'No registered transportation journey connects these locations':'No services match these filters'}>{hasQuery?'Explore nearby terminals and relevant services below. Suggested road navigation does not imply a registered jeepney, bus or tricycle service.':'Try removing filters to see all active services.'}</EmptyState>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link className="btn-secondary btn-sm" to="/terminals">Explore Nearby Terminals</Link>
              <button className="btn-secondary btn-sm" onClick={()=>clearSide('from')}>Change Starting Point</button>
              <button className="btn-secondary btn-sm" onClick={()=>clearSide('to')}>Change Destination</button>
              <button className="btn-secondary btn-sm" onClick={()=>update({type:'',terminal:'',maxFare:'',available:''})}>Show All Transportation Types</button>
              {canNavigate && <button className="btn-secondary btn-sm" onClick={()=>setShowMap(true)}>View Suggested Road Directions</button>}
              <button className="btn-secondary btn-sm" onClick={reload}>Try Again</button>
            </div>
            {data?.alternative_types_available && <Alert tone="info" title="Other transportation types can make this journey" className="mt-4">Choose Show All Transportation Types to view them.</Alert>}
          </>}
          {data?.nearby_terminals?.length>0 && <div className="card mt-5 p-4"><h2 className="text-lg">Nearby terminals</h2><ul className="mt-2 space-y-2">{data.nearby_terminals.map(t=><li key={t.terminal_id} className="text-sm"><Link className="link" to={`/terminals/${t.terminal_id}`}>{t.name}</Link><p className="text-xs text-muted">{t.vehicle_types.join(' · ')} · {Math.round(t.proximity_km*1000)} m from a selected location (proximity)</p></li>)}</ul></div>}
          {data?.suggestions?.length>0 && <div className="mt-5 space-y-4"><Alert tone="info" title="Relevant registered services">These services may cover part of your journey; they do not establish a complete connection.</Alert>{data.suggestions.map(r=><RouteCard key={r.id} route={r}/>)}</div>}
        </>}
        <p className="mt-6 text-xs text-muted">Confirm fares and transfers with the operator. Availability is driver-reported. Walking access and road travel times are estimates; waiting time is excluded.</p>
      </section>
      <aside id="route-map-panel" aria-label="Selected journey map" className={`${showMap?'block':'hidden'} order-first min-w-0 lg:sticky lg:top-24 lg:order-last lg:block`}>
        <div className="card p-3">
          <h2 className="mb-3 px-2 text-lg">{selected?'Journey map':canNavigate?'Suggested road navigation':'Explore Naic'}</h2>
          <MapView {...mapped} height="clamp(280px, 56dvh, 560px)"/>
          {directions.loading && <p role="status" className="mt-3 text-sm text-muted">Generating road-following directions… Registered services remain available.</p>}
          {directions.data && <div className="mt-3 text-sm"><p>{directions.data.label}</p>{directions.data.distance_km!=null && <p className="mt-1 font-semibold">{directions.data.distance_km.toFixed(1)} km{directions.data.duration_seconds!=null?` · ${Math.ceil(directions.data.duration_seconds/60)} min travel estimate`:''}</p>}</div>}
          {(directions.error || directions.data?.warnings?.length>0) && <div className="mt-3 rounded-xl bg-warm p-3 text-sm" role="alert"><p>{directions.error?.message || directions.data.warnings.join(' ')}</p><p className="mt-1">Registered transportation and saved map geometry are still shown.</p><button type="button" className="btn-secondary btn-sm mt-2" onClick={directions.retry}>Retry directions</button></div>}
        </div>
      </aside>
    </div>
  </div>;
}

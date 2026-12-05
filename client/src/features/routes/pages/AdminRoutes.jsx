import DeleteTransport from '@/shared/components/admin/DeleteTransport';
import { useEffect, useRef, useState } from 'react';
import { StatusChanger } from '@/shared/components/admin/StatusChanger';
import { Link, useSearchParams } from 'react-router-dom';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import { useForm } from '@/shared/hooks/useForm';
import { useToast } from '@/shared/context/ToastContext';
import ResourceManager, { FormFields } from '@/shared/components/admin/ResourceManager';
import { Alert } from '@/shared/components/ui/Alert';
import { Input } from '@/shared/components/ui/Input';
import { SearchSelect } from '@/shared/components/ui/SearchSelect';
import { Select } from '@/shared/components/ui/Select';
import { Loading } from '@/shared/components/ui/Loading';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Modal } from '@/shared/components/ui/Modal';
import { Badge } from '@/shared/components/ui/Badge';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import ResearchAutofill from '@/features/terminals/components/ResearchAutofill';
import { parseLocationInput } from '@/features/terminals/utils/locationInput';
import MapView from '@/shared/components/maps/MapView';
import { routeMapData } from '../utils/routeMapData';
import { routeDuration } from '../utils/routePresentation';
import RoutePathEditor from '../components/RoutePathEditor';

const blankStop=()=>({ name:'',terminal_id:'',latitude:'',longitude:'',is_boarding:true,is_dropoff:true });
const num=v=>v==='' || v==null ? null : Number(v);

function RouteEditor({ routeId, options, onClose, onSaved }) {
  const existing=useApi(routeId?`/admin/routes/${routeId}`:null,undefined,{ skip:!routeId });
  const loadedRoute=useRef(null);
  if(!loadedRoute.current && existing.data)loadedRoute.current=existing.data;
  // A live-data refresh must never unmount an open form or replace its edits.
  const r=loadedRoute.current;
  if(routeId && !r && existing.error)return <Modal open onClose={onClose} title="Edit route"><ErrorState error={existing.error} onRetry={existing.reload}/></Modal>;
  if(routeId && !r)return <Modal open onClose={onClose} title="Edit route"><Loading rows={3}/></Modal>;
  const initial={ name_warning:r?.name_warning,path_warning:r?.path?.warning,code:r?.code || '',name:r?.name || '',origin:r?.origin || '',destination:r?.destination || '',vehicle_type_id:r?.vehicle_type_id || '',
    description:r?.description || '',operator_id:r?.operator_id || '',operating_hours:r?.operating_hours || '',source_reference:r?.source_reference || '',
    bidirectional:Boolean(r?.bidirectional),requires_transfer:Boolean(r?.requires_transfer),transfer_notes:r?.transfer_notes || '',destination_scope:r?.destination_scope || 'needs_review',
    stops:r?.stops?.length>=2?r.stops.map(s=>({ ...s,terminal_id:s.terminal_id || '',latitude:s.latitude ?? s.terminal_latitude ?? '',longitude:s.longitude ?? s.terminal_longitude ?? '' })):[blankStop(),blankStop()],
    alternative_route_ids:r?.alternative_route_ids || [],fare:r?.fare?.amount_min ?? '',status:r?.status || 'active',path:r?.path?.needs_recalculation?{segments:[],evidence_reference:''}:r?.path || { segments:[],evidence_reference:'' },accuracy_confirmed:false };
  return <RouteForm {...{ initial,routeId,options,onClose,onSaved }}/>;
}

function RouteForm({ initial,routeId,options,onClose,onSaved }) {
  const form=useForm(initial), { values,setValues,errors,setErrors }=form;

  const toast=useToast(), saving=useRef(false);
  const [busy,setBusy]=useState(false), [error,setError]=useState(null);
  const [routingBusy,setRoutingBusy]=useState(false),[destinationResults,setDestinationResults]=useState([]),[destinationBusy,setDestinationBusy]=useState(false),[destinationMessage,setDestinationMessage]=useState('');
  const searchRequest=useRef(null);
  useEffect(()=>()=>searchRequest.current?.abort(),[]);
  const reviewChange=patch=>setValues(v=>({ ...v,...(typeof patch==='function'?patch(v):patch),accuracy_confirmed:false }));
  const transport=options.vehicleTypes.find(t=>String(t.id)===String(values.vehicle_type_id))?.code || 'bus';
  const endpoint=(key,label,terminal)=>reviewChange(v=> {
    const stops=v.stops.map(s=>({ ...s })), index=key==='origin'?0:stops.length-1;
    stops[index]={ ...stops[index],name:label,terminal_id:terminal?.id || '',latitude:terminal?.latitude ?? (stops[index].manual_pin?stops[index].latitude:''),longitude:terminal?.longitude ?? (stops[index].manual_pin?stops[index].longitude:''),manual_pin:terminal?false:Boolean(stops[index].manual_pin) };
    const next={ [key]:label,stops,origin_duplicates_confirmed:false };
    if(!v.name || v.name===v.origin+' – '+v.destination || v.name===v.origin+' → '+v.destination)next.name=(key==='origin'?label:v.origin)+' – '+(key==='destination'?label:v.destination);
    return next;
  });
  const changePin=(role,latitude,longitude)=>reviewChange(v=>({stops:v.stops.map((s,i)=>i===(role==='origin'?0:v.stops.length-1)?{...s,latitude,longitude,manual_pin:true,...(role==='destination'?{terminal_id:''}:{})}:s),origin_duplicates_confirmed:false}));
  const searchDestination=async()=>{
    const q=values.destination.trim();
    if(q.length<3)return;
    const parsed=parseLocationInput(q);
    if(parsed){changePin('destination',parsed.latitude,parsed.longitude);setDestinationResults([]);setDestinationMessage('Coordinates applied to the destination pin. Adjust the pin or destination label if needed.');return;}
    searchRequest.current?.abort();const controller=new AbortController();searchRequest.current=controller;setDestinationBusy(true);setDestinationMessage('');
    try{const response=await api.get('/admin/locations/destinations',{params:{q},signal:controller.signal});if(!controller.signal.aborted){setDestinationResults(response.data.data.results);setDestinationMessage(response.data.data.notice || 'Choose a saved location and review its pin.');}}
    catch(e){if(!controller.signal.aborted)setDestinationMessage(parseError(e).message);}
    finally{if(!controller.signal.aborted)setDestinationBusy(false);}
  };
  const close=()=> { if(saving.current)return;if(JSON.stringify(values)!==JSON.stringify(initial) && !window.confirm('Discard your unsaved route changes?'))return;onClose(); };
  const submit=async e=> {
    e.preventDefault();if(saving.current)return;
    const action=values.status==='active'?'publish':'inactive',local={};
    if(!values.name.trim())local.name='Enter a route name.';
    if(!values.vehicle_type_id)local.vehicle_type_id='Select a transportation type.';
    if(!values.stops[0].terminal_id && values.stops[0].name.trim().length<3)local.origin='Select a terminal or name the boarding location.';
    if(!values.stops.at(-1).name.trim())local.destination='Enter a destination.';
    if(Object.keys(local).length){setErrors(local);return;}
    saving.current=true;setBusy(true);setError(null);
    const stops=values.stops.filter(s=>s.name.trim()).map(s=>({ ...s,terminal_id:num(s.terminal_id),latitude:num(s.latitude),longitude:num(s.longitude),name:s.name.trim() }));
    const payload={ ...values,vehicle_type_id:num(values.vehicle_type_id),operator_id:num(values.operator_id),origin:stops[0].name,destination:stops.at(-1).name,stops,
      fare:values.fare===''?null:Number(values.fare),publication_action:action,source_reference:values.source_reference.trim() || null,alternative_route_ids:values.alternative_route_ids.map(Number),
      terminals:stops.flatMap((s,i)=>s.terminal_id?[{ terminal_id:s.terminal_id,role:i===0?'origin':i===stops.length-1?'destination':'intermediate' }]:[]) };
    if(!stops[0].terminal_id)payload.origin_location={address:values.origin_address || 'Map-selected boarding location, Naic, Cavite'};
    if(action==='publish')payload.origin_publication_action='publish';
    try { if(routeId)await api.put(`/admin/routes/${routeId}`,payload);else await api.post('/admin/routes',payload);toast.success('Route saved.');onSaved(); }
    catch(failure){const p=parseError(failure);setErrors(p.fieldErrors || {});setError(p.message);}
    finally{saving.current=false;setBusy(false);}
  };
  return <Modal open onClose={close} title={routeId?'Edit route':'Add route'} size="xl" footer={<>
    <button type="button" className="btn-ghost" onClick={close} disabled={busy}>Cancel</button>
    <button type="submit" form="route-form" className="btn-primary" value="publish" disabled={busy || routingBusy}>{busy?'Saving…':'Save Route'}</button>
  </>}><form id="route-form" onSubmit={submit} className="space-y-5">
    {error && <Alert tone="danger">{error}</Alert>}
    {initial.name_warning && <Alert tone="warning">{initial.name_warning}</Alert>}
    {initial.path_warning && <Alert tone="warning">{initial.path_warning}</Alert>}
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 font-bold">Basic Information</legend>
      <Select label="Transportation type" required value={values.vehicle_type_id} error={errors.vehicle_type_id} onChange={e=>reviewChange(v=>({ vehicle_type_id:e.target.value,origin:'',stops:v.stops.map((s,i)=>i===0?blankStop():s),path:{segments:[],evidence_reference:''} }))}><option value="">Select…</option>{options.vehicleTypes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</Select>
      <Input label="Route name" required maxLength={150} value={values.name} error={errors.name} onChange={e=>reviewChange({ name:e.target.value })}/>
      <SearchSelect label="Origin terminal" value={values.stops[0].terminal_id} error={errors.origin} required hint="Select an active terminal in Naic." options={options.terminals.filter(t=>t.public_visible && (!values.vehicle_type_id || String(t.vehicle_type_ids || '').split(',').includes(String(values.vehicle_type_id)))).map(t=>({ value:t.id,label:t.name }))} onChange={e=>{ const t=options.terminals.find(t=>String(t.id)===String(e.target.value));endpoint('origin',t?.name || '',t); }}/>
      <div className="space-y-2"><Input label="Destination terminal or location" required list="route-destinations" value={values.destination} maxLength={150} error={errors.destination} onChange={e=>{searchRequest.current?.abort();setDestinationResults([]);setDestinationBusy(false);endpoint('destination',e.target.value,options.terminals.find(t=>t.name===e.target.value));}}/><button type="button" className="btn-secondary" disabled={busy || destinationBusy || values.destination.trim().length<3} onClick={searchDestination}>{destinationBusy?'Searching…':'Search destination'}</button></div>
      <datalist id="route-destinations">{options.terminals.map(t=><option key={t.id} value={t.name}/>)}</datalist>
    </fieldset>
    {destinationResults.length>0 && <ul className="max-h-48 overflow-auto rounded-xl border">{destinationResults.map((r,i)=><li key={i}><button type="button" className="w-full p-3 text-left text-sm hover:bg-warm" onClick={()=>{endpoint('destination',r.name.slice(0,150),{...r,id:r.terminal_id || ''});setDestinationResults([]);}}>{r.name}{r.address && r.address!==r.name?' · '+r.address:''}</button></li>)}</ul>}
    {destinationMessage && <p className="text-sm text-muted" role="status">{destinationMessage}</p>}
    <div className="grid gap-3 sm:grid-cols-2"><Input label="Fare (optional, ₱)" type="number" min="0" max="99999" step="0.01" value={values.fare} onChange={e=>reviewChange({fare:e.target.value})}/><Select label="Operational status" value={values.status} onChange={e=>reviewChange({status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option></Select></div>
    <RoutePathEditor value={values.path} onChange={path=>reviewChange({ path })} terminals={options.terminals} transport={transport} requiresTransfer={values.requires_transfer} stops={values.stops} roadRoutingAvailable={options.road_routing_by_type?.[transport] ?? options.road_routing_available}
      disabled={busy} onPinChange={changePin} onGenerationState={setRoutingBusy}
      onUseTerminalLocation={()=>{const t=options.terminals.find(t=>String(t.id)===String(values.stops[0].terminal_id));if(t)changePin('origin',t.latitude,t.longitude);}}
      onReset={()=>reviewChange(v=>({stops:routeId?initial.stops:v.stops.map((s,i)=>i===0?{...s,latitude:options.terminals.find(t=>String(t.id)===String(s.terminal_id))?.latitude ?? '',longitude:options.terminals.find(t=>String(t.id)===String(s.terminal_id))?.longitude ?? ''}:{...s,latitude:'',longitude:''}),path:routeId?initial.path:{segments:[],evidence_reference:''}}))} />
    <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Additional Information and Intermediate Stops</summary><div className="mt-4 space-y-5">
      <FormFields form={form} fields={[
        { name:'operator_id',label:'Operator or association',type:'search',options:options.operators.map(o=>({ value:o.id,label:o.name })) },
        { name:'operating_hours',label:'Operating hours',maxLength:500 },{ name:'source_reference',label:'Supporting reference',type:'textarea',maxLength:1000,span:2 },
        { name:'description',label:'Description or remarks',type:'textarea',maxLength:3000,span:2 },
        { name:'requires_transfer',label:'Passengers change vehicles on this route',type:'checkbox' },
        { name:'transfer_notes',label:'Transfer instructions',maxLength:255,hidden:v=>!v.requires_transfer },
      ]}/>
      <fieldset><legend className="mb-2 font-semibold">Intermediate stops</legend><div className="space-y-3">{values.stops.slice(1,-1).map((stop,j)=>{const i=j+1;return <div key={i} className="rounded-xl border p-3"><div className="grid gap-2 sm:grid-cols-2"><Input label="Stop name" maxLength={150} value={stop.name} onChange={e=>reviewChange(v=>({ stops:v.stops.map((s,k)=>k===i?{ ...s,name:e.target.value }:s) }))}/><SearchSelect label="Terminal (optional)" value={stop.terminal_id} options={options.terminals.map(t=>({ value:t.id,label:t.name }))} onChange={e=>{const t=options.terminals.find(t=>String(t.id)===String(e.target.value));reviewChange(v=>({ stops:v.stops.map((s,k)=>k===i?{ ...s,terminal_id:t?.id || '',name:t?.name || s.name,latitude:t?.latitude ?? '',longitude:t?.longitude ?? '' }:s) }));}}/></div><div className="mt-2 flex gap-2"><button type="button" className="btn-secondary btn-sm" disabled={i===1} onClick={()=>reviewChange(v=>{const stops=[...v.stops];[stops[i-1],stops[i]]=[stops[i],stops[i-1]];return { stops };})}>Move up</button><button type="button" className="btn-ghost btn-sm" onClick={()=>reviewChange(v=>({ stops:v.stops.filter((_,k)=>k!==i) }))}>Remove stop</button></div></div>;})}</div><button type="button" className="btn-secondary mt-3" onClick={()=>reviewChange(v=>({ stops:[...v.stops.slice(0,-1),blankStop(),v.stops.at(-1)] }))}>Add intermediate stop</button></fieldset>
      <fieldset><legend className="font-semibold">Alternative routes</legend><div className="mt-3 max-h-40 space-y-2 overflow-auto">{options.routes.filter(r=>r.id!==routeId).map(r=><label key={r.id} className="flex gap-2 text-sm"><input type="checkbox" checked={values.alternative_route_ids.map(Number).includes(r.id)} onChange={e=>reviewChange(v=>({ alternative_route_ids:e.target.checked?[...v.alternative_route_ids,r.id]:v.alternative_route_ids.filter(id=>Number(id)!==r.id) }))}/>{r.name}</label>)}</div></fieldset>
    </div></details>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={Boolean(values.bidirectional)} onChange={e=>reviewChange({bidirectional:e.target.checked})}/>This registered service operates in both directions. Enable only when confirmed by the operator.</label><details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Advanced Research and Verification</summary><div className="mt-4"><p className="text-sm text-muted">Route code: {values.code || 'Generated automatically when saved'}</p><ResearchAutofill route values={values} setValues={setValues} record={routeId?{ id:routeId }:null}/></div></details>
  </form></Modal>;
}

function RoutePreviewModal({ routeId, onClose, onEdit }) {
  const res = useApi(`/admin/routes/${routeId}`);
  const r = res.data;
  const mapData = r ? routeMapData(r) : { markers: [], path: [], roadSegments: [] };
  const duration = r ? routeDuration(r.path) : null;
  return (
    <Modal open onClose={onClose} title={r ? `Preview: ${r.name}` : 'Route preview'} size="xl" footer={<>
      <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
      {r && <button type="button" className="btn-primary" onClick={() => { onClose(); onEdit(r.id); }}>Edit Route</button>}
    </>}>
      {res.loading ? <Loading rows={3} /> : res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : r && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <VehicleTypeChip type={r.vehicle_type} />
            <Badge tone={r.status === 'active' ? 'success' : 'neutral'}>{r.status === 'active' ? 'Active' : r.status}</Badge>
            {r.path?.needs_recalculation && <Badge tone="warning">Route path needs recalculation</Badge>}
          </div>
          <dl className="grid gap-3 rounded-xl bg-warm p-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Origin</dt><dd className="font-semibold">{r.origin}</dd></div>
            <div><dt className="text-muted">Destination</dt><dd className="font-semibold">{r.destination}</dd></div>
            <div><dt className="text-muted">Road distance</dt><dd className="font-semibold">{r.distance_km ? `${r.distance_km} km` : 'Not yet generated'}</dd></div>
            <div><dt className="text-muted">Estimated duration</dt><dd className="font-semibold">{duration != null ? `${duration} min · driving estimate` : 'Not available'}</dd></div>
            <div><dt className="text-muted">Published fare</dt><dd className="font-semibold">{r.fare_label || 'Fare information unavailable.'}</dd></div>
            <div><dt className="text-muted">Stops</dt><dd className="font-semibold">{r.stops?.length || 0}</dd></div>
          </dl>
          <MapView markers={mapData.markers} path={mapData.path} roadSegments={mapData.roadSegments} height={360} />
        </div>
      )}
    </Modal>
  );
}

function RegenerateRouteButton({ row, onDone }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async () => {
    setBusy(true);
    try {
      const detail = (await api.get(`/admin/routes/${row.id}`)).data.data;
      const stops = (detail.stops || []).map((s) => ({
        name: s.name,
        terminal_id: s.terminal_id || null,
        latitude: s.latitude ?? s.terminal_latitude ?? null,
        longitude: s.longitude ?? s.terminal_longitude ?? null,
        is_boarding: s.is_boarding !== 0,
        is_dropoff: s.is_dropoff !== 0,
        notes: s.notes || null,
      }));
      const waypoints = stops.filter((s) => s.latitude != null && s.longitude != null).map((s) => [Number(s.longitude), Number(s.latitude)]);
      if (waypoints.length < 2) throw new Error('Route needs valid origin and destination coordinates before regenerating.');
      const preview = (await api.post('/admin/routes/road-preview', { waypoints, transport: detail.vehicle_type }, { timeout: 45000 })).data.data;
      const payload = {
        code: detail.code,
        name: detail.name,
        origin: detail.origin,
        destination: detail.destination,
        vehicle_type_id: detail.vehicle_type_id,
        operator_id: detail.operator_id || null,
        operating_hours: detail.operating_hours || null,
        source_reference: detail.source_reference || null,
        description: detail.description || null,
        requires_transfer: Boolean(detail.requires_transfer),
        transfer_notes: detail.transfer_notes || null,
        status: detail.status,
        publication_action: detail.status === 'active' ? 'publish' : 'inactive',
        stops,
        alternative_route_ids: detail.alternative_route_ids || [],
        path: {
          evidence_reference: detail.path?.evidence_reference || preview.evidence_reference || '',
          segments: [{
            type: detail.vehicle_type,
            waypoints,
            geometry: preview.geometry,
            distance_km: preview.distance_km,
            duration_seconds: preview.duration_seconds ?? null,
            duration_basis: preview.duration_basis ?? null,
            provider: preview.provider,
            road_reviewed: false,
          }],
        },
      };
      await api.put(`/admin/routes/${row.id}`, payload);
      toast.success(`Regenerated road route for ${row.name}.`);
      onDone();
    } catch (e) {
      toast.error(parseError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={row.needs_recalculation ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={busy} onClick={run} title="Regenerate Route" aria-label={`Regenerate Route ${row.name}`}>
      {busy ? 'Regenerating…' : 'Regenerate'}
    </button>
  );
}

export default function AdminRoutes() {
  const opts=useApi('/admin/options'), [editing,setEditing]=useState(null), [previewing,setPreviewing]=useState(null), [version,setVersion]=useState(0), [params,setParams]=useSearchParams();
  const target=editing || (params.get('action')==='new'?'new':/^\d+$/.test(params.get('edit') || '')?Number(params.get('edit')):null);
  const editorOptions=useRef(null);
  if(!target)editorOptions.current=null;
  else if(!editorOptions.current && opts.data)editorOptions.current=opts.data;
  const close=()=>{setEditing(null);if(params.has('action') || params.has('edit')){const next=new URLSearchParams(params);next.delete('action');next.delete('edit');setParams(next,{ replace:true });}};
  return <>
    <ResourceManager key={version} title="Routes" subtitle="Choose the terminals, review the suggested road path, then save." endpoint="/admin/routes" entityName="route" canCreate={false} canEdit={false}
      searchPlaceholder="Search route, origin or destination" notice={<div className="mb-4 flex justify-end"><button className="btn-primary" disabled={!opts.data} onClick={()=>setEditing('new')}>Add route</button></div>}
      filters={[{ name:'type',label:'Transportation type',options:(opts.data?.vehicleTypes || []).map(t=>({ value:t.code,label:t.name })) },{ name:'status',label:'Status',options:[{ value:'active',label:'Active' },{ value:'inactive',label:'Inactive' }] }]}
      columns={[
        { key:'name',label:'Route',className:'min-w-[230px]',render:r=><div>{r.status==='active'?<Link className="link leading-snug" to={`/routes/${r.id}`}>{r.name}</Link>:<strong className="leading-snug">{r.name}</strong>}<p className="mt-0.5 text-xs text-muted">{r.code}</p>{r.name_warning && <p className="mt-1 text-xs text-warning-700">{r.name_warning}</p>}</div> },
        { key:'vehicle_type',label:'Transport',className:'whitespace-nowrap',render:r=><VehicleTypeChip type={r.vehicle_type}/> },
        { key:'origin',label:'Origin → Destination',className:'min-w-[200px]',render:r=><div className="text-xs leading-relaxed"><p className="font-medium text-ink">{r.origin}</p><p className="text-muted">→ {r.destination}</p></div> },
        { key:'stop_count',label:'Stops',className:'text-center whitespace-nowrap' },
        { key:'status',label:'Status',className:'whitespace-nowrap',render:r=><div className="flex flex-col items-start gap-1"><Badge tone={r.status==='active'?'success':'neutral'}>{r.status==='active'?'Active':'Inactive'}</Badge>{r.needs_recalculation && <Badge tone="warning">Recalculate route</Badge>}</div> },
      ]} rowActions={(row,reload)=><div className="flex min-w-[225px] max-w-[260px] flex-wrap items-center justify-end gap-1.5"><button className="btn-secondary btn-sm" disabled={!opts.data} onClick={()=>setEditing(row.id)}>Edit</button><button className="btn-secondary btn-sm" onClick={()=>setPreviewing(row.id)} title="Preview Route">Preview</button><RegenerateRouteButton row={row} onDone={reload}/><StatusChanger row={row} endpoint="/admin/routes" options={['active','inactive']} onDone={reload}/><DeleteTransport kind="routes" row={row} onDone={reload}/></div>}/>
    {previewing && <RoutePreviewModal routeId={previewing} onClose={()=>setPreviewing(null)} onEdit={id=>setEditing(id)}/>}
    {target && editorOptions.current && <RouteEditor key={target} routeId={target==='new'?null:target} options={editorOptions.current} onClose={close} onSaved={()=>{close();setVersion(v=>v+1);opts.reload();}}/>}
  </>;
}
function DeactivateRoute({ row,onDone }) {
  const [busy,setBusy]=useState(false),toast=useToast();
  return <button className="btn-ghost btn-sm" disabled={busy} onClick={async()=>{if(!window.confirm(`Make ${row.name} inactive?`))return;setBusy(true);try{await api.patch(`/admin/routes/${row.id}/status`,{ status:'inactive' });onDone();toast.success('Route made inactive.');}catch(e){toast.error(parseError(e).message);}finally{setBusy(false);}}}>Deactivate</button>;
}

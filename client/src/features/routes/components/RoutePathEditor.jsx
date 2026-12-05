import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { vehicleLeafletIcon } from '@/features/terminals/utils/vehicleIcons';
import 'leaflet/dist/leaflet.css';
import api, { parseError } from '@/shared/services/api';
import { hasCoordinates } from '@/features/terminals/utils/terminalForm';
import { geometryDistance } from '../utils/routeGeometry';
const colors={bus:'#800020',jeepney:'#2563eb',tricycle:'#c65d10'};
const pin=stop=>hasCoordinates(stop?.latitude,stop?.longitude)?[Number(stop.longitude),Number(stop.latitude)]:null;
const clean=segment=>({...segment,geometry:null,road_reviewed:false,distance_km:null,duration_seconds:null,duration_basis:null});
const signature=s=>JSON.stringify([s.type,s.waypoints]);

export default function RoutePathEditor({value,onChange,terminals,transport,requiresTransfer,stops,roadRoutingAvailable=true,disabled=false,onPinChange,onUseTerminalLocation,onReset,onGenerationState}) {
  const el=useRef(null),map=useRef(null),handlers=useRef({}),live=useRef(value),initialized=useRef(false),previousEndpoints=useRef(null),resetting=useRef(false);
  const endpointMarkers=useRef(new Map()),roadLayers=useRef(null),stopLayers=useRef(null),lastFitKey=useRef(null),didFit=useRef(false),manuallyPlaced=useRef(null);
  const [mode,setMode]=useState(null),[active,setActive]=useState(0),[nonce,setNonce]=useState(0),[status,setStatus]=useState('waiting'),[message,setMessage]=useState('');
  const [transferId,setTransferId]=useState('');
  live.current=value;
  const segments=value.segments || [],origin=stops[0],destination=stops.at(-1),a=pin(origin),b=pin(destination);
  const via=stops.slice(1,-1).map(pin).filter(Boolean);
  const endpointKey=JSON.stringify([a,b,transport,via]);
  const requestKey=JSON.stringify(segments.map(signature));
  const update=segments=>onChange({...live.current,approved:false,distance_km:null,segments});
  const selected=segments[active] || segments[0];
  const editSegment=patch=>update(segments.map((s,i)=>i===active?{...s,...patch}:s));

  // Opening a saved route never calls a routing service or replaces its trace.
  // New pins invalidate only the affected end leg(s), retaining saved transfers.
  useEffect(()=>{
    const first=!initialized.current;initialized.current=true;
    const previous=previousEndpoints.current;previousEndpoints.current=endpointKey;
    if(resetting.current){resetting.current=false;return;}
    if(first && live.current.segments.some(s=>s.geometry) && !value.needs_recalculation)return;
    if(previous===endpointKey)return;
    if(!a || !b){if(live.current.segments.length)update([]);return;}
    const old=live.current.segments;
    if(old.length<=1) {
      const s=old[0] || {type:transport,waypoints:[],transfer_terminal_id:null};
      update([{...clean(s),type:transport,waypoints:[a,...via,...(s.waypoints || []).slice(1,-1).filter(p=>!via.some(v=>v[0]===p[0] && v[1]===p[1])),b]}]);
    } else update(old.map((s,i)=>{
      const points=[...(s.waypoints?.length>=2?s.waypoints:[s.geometry?.coordinates[0],s.geometry?.coordinates.at(-1)])];
      if(i===0)points[0]=a;if(i===old.length-1)points[points.length-1]=b;
      return signature(s)!==signature({...s,type:i===0?transport:s.type,waypoints:points})?{...clean(s),type:i===0?transport:s.type,waypoints:points}:s;
    }));
  },[endpointKey]);
  useEffect(()=>{resetting.current=false;},[nonce]);

  useEffect(()=>{
    const controller=new AbortController();
    const pending=live.current.segments.map((s,i)=>({s,i})).filter(({s})=>!s.geometry && s.waypoints.length>=2);
    if(!a || !b || !pending.length){setStatus(segments.length && segments.every(s=>s.geometry)?'ready':'waiting');return ()=>controller.abort();}
    if(!roadRoutingAvailable){setStatus('unavailable');setMessage('Automatic routing is unavailable. Your pins are retained; contact the system administrator.');return ()=>controller.abort();}
    setStatus('generating');setMessage('Generating the suggested road route…');
    const timer=setTimeout(async()=>{
      const outcomes=await Promise.all(pending.map(async({s,i})=>{
        try {
          const response=await api.post('/admin/routes/road-preview',{waypoints:s.waypoints,transport:s.type},{signal:controller.signal,timeout:45000});
          if(controller.signal.aborted || signature(live.current.segments[i] || {})!==signature(s))return null;
          const r=response.data.data;
          const next=live.current.segments.map((current,j)=>j===i?{...current,geometry:r.geometry,distance_km:r.distance_km,duration_seconds:r.duration_seconds ?? null,duration_basis:r.duration_basis ?? null,
            provider:r.provider,source_route_id:r.source_route_id || null,road_reviewed:false}:current);
          onChange({...live.current,approved:false,distance_km:null,segments:next,evidence_reference:live.current.evidence_reference || r.evidence_reference || ''});
          live.current={...live.current,segments:next};
          return {warning:r.warning};
        }catch(error){return controller.signal.aborted?null:{error:parseError(error).message};}
      }));
      if(controller.signal.aborted)return;
      const failure=outcomes.find(r=>r?.error);
      setStatus(failure?'failed':'ready');setMessage(failure?.error || outcomes.find(r=>r?.warning)?.warning || 'Suggested road route ready for review.');
    },700);
    return()=>{clearTimeout(timer);controller.abort();};
  },[requestKey,nonce,roadRoutingAvailable,endpointKey]);
  useEffect(()=>{onGenerationState?.(status==='generating');},[status]);

  handlers.current={click:point=>{
    if(disabled)return;
    if(mode==='via' && selected){editSegment({...clean(selected),waypoints:[...selected.waypoints.slice(0,-1),point,selected.waypoints.at(-1)]});setMode(null);return;}
    const target=mode || (!a?'origin':!b?'destination':null);
    if(target){manuallyPlaced.current=JSON.stringify([target==='origin'?point:a,target==='destination'?point:b]);onPinChange(target,point[1],point[0]);setMode(null);}
  },drag:(role,point)=>{if(!disabled){const p=[point.lng,point.lat];manuallyPlaced.current=JSON.stringify([role==='origin'?p:a,role==='destination'?p:b]);onPinChange(role,point.lat,point.lng);}}};
  useEffect(()=>{
    const m=L.map(el.current,{zoomAnimation:false,markerZoomAnimation:false,fadeAnimation:false}).setView([14.3218,120.7718],14);map.current=m;
    roadLayers.current=L.layerGroup().addTo(m);stopLayers.current=L.layerGroup().addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(m);
    m.on('click',event=>handlers.current.click([event.latlng.lng,event.latlng.lat]));
    const observer=new ResizeObserver(()=>m.invalidateSize({pan:false}));observer.observe(el.current);
    return()=>{observer.disconnect();m.remove();map.current=null;endpointMarkers.current.clear();roadLayers.current=null;stopLayers.current=null;lastFitKey.current=null;didFit.current=false;};
  },[]);
  const pinKey=JSON.stringify([origin,destination,transport,disabled,terminals.map(t=>[t.id,t.address])]);
  useEffect(()=>{
    const m=map.current;if(!m)return;
    [[origin,'origin','#25845a'],[destination,'destination','#800020']].forEach(([stop,role,color])=>{
      const p=pin(stop);let marker=endpointMarkers.current.get(role);
      if(!p){if(marker){marker.remove();endpointMarkers.current.delete(role);}return;}
      const title=`${role==='origin'?'Origin':'Destination'}: ${stop.name || 'Selected location'}`;
      if(!marker){
        marker=L.marker([p[1],p[0]],{draggable:!disabled,zIndexOffset:role==='origin'?1100:1000,title,
          icon:vehicleLeafletIcon(L,transport)}).addTo(m);
        marker.bindTooltip(role==='origin'?'Origin':'Destination',{permanent:true,direction:role==='origin'?'top':'bottom',offset:role==='origin'?[0,-44]:[0,6]});
        marker.on('dragend',()=>handlers.current.drag(role,marker.getLatLng()));endpointMarkers.current.set(role,marker);
      }else if(!marker.getLatLng().equals([p[1],p[0]]))marker.setLatLng([p[1],p[0]]);
      marker.setIcon(vehicleLeafletIcon(L,transport));
      if(disabled)marker.dragging.disable();else marker.dragging.enable();
      marker.getElement()?.setAttribute('title',title);
      marker.getElement()?.setAttribute('aria-label',title);
      const info=document.createElement('div');
      for(const text of [`${role==='origin'?'Boarding':'Drop-off'}: ${stop.name || 'Selected location'}`,terminals.find(t=>String(t.id)===String(stop.terminal_id))?.address || stop.notes || 'Map-selected location',`Transportation: ${transport}`,`${p[1].toFixed(6)}, ${p[0].toFixed(6)}`]){const row=document.createElement('div');row.textContent=text;info.appendChild(row);}
      if(marker.getPopup())marker.setPopupContent(info);else marker.bindPopup(info,{autoPan:false});
    });
  },[pinKey]);
  const roadKey=JSON.stringify(segments.map(s=>[s.type,s.geometry,s.road_reviewed]));
  useEffect(()=>{
    const group=roadLayers.current;if(!group)return;group.clearLayers();
    segments.forEach(s=>{if(s.geometry?.coordinates?.length>=2)L.polyline(s.geometry.coordinates.map(([lng,lat])=>[lat,lng]),{color:colors[s.type],weight:5,dashArray:s.road_reviewed?undefined:'7 6'}).addTo(group);});
  },[roadKey]);
  const stopKey=JSON.stringify(stops.slice(1,-1));
  useEffect(()=>{
    const group=stopLayers.current;if(!group)return;group.clearLayers();
    stops.slice(1,-1).forEach(s=>{const p=pin(s);if(p)L.circleMarker([p[1],p[0]],{radius:5,color:'#64748b'}).bindTooltip(document.createTextNode(s.name)).addTo(group);});
  },[stopKey]);
  const extentKey=JSON.stringify([a,b,segments.map(s=>s.geometry?.coordinates)]);
  useEffect(()=>{
    const m=map.current;if(!m || lastFitKey.current===extentKey)return;lastFitKey.current=extentKey;
    const points=[a,b,...segments.flatMap(s=>s.geometry?.coordinates || [])].filter(Boolean);
    if(!points.length)return;
    const manual=manuallyPlaced.current===JSON.stringify([a,b]);
    if(manual && !segments.some(s=>s.geometry))return;
    const bounds=L.latLngBounds(points.map(([lng,lat])=>[lat,lng]));
    if(bounds.isValid() && !(m.getBounds().contains(bounds) && (didFit.current || manual))){m.fitBounds(bounds,{padding:[35,45],maxZoom:16,animate:false});didFit.current=true;}
  },[extentKey]);
  const distance=segments.length && segments.every(s=>s.geometry)?segments.reduce((sum,s)=>sum+(Number.isFinite(s.distance_km)?s.distance_km:geometryDistance(s.geometry)),0):null;
  const duration=segments.length && segments.every(s=>typeof s.duration_seconds==='number' && s.duration_basis==='routing_estimate')?segments.reduce((sum,s)=>sum+s.duration_seconds,0):null;
  const regenerate=()=>{if(!a || !b)return;update(segments.length?segments.map(clean):[{type:transport,waypoints:[a,b],geometry:null,road_reviewed:false}]);setNonce(n=>n+1);};
  return <section className="space-y-3" aria-label="Automatic route map">
    <h3 className="font-bold">Suggested road route</h3>
    <p className="text-sm text-muted">Select an origin and destination. NaicGo will automatically generate the suggested route along existing roads.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={mode==='origin'?'btn-primary':'btn-secondary'} disabled={disabled} onClick={()=>setMode('origin')}>Set Origin Pin</button>
      <button type="button" className={mode==='destination'?'btn-primary':'btn-secondary'} disabled={disabled} onClick={()=>setMode('destination')}>Set Destination Pin</button>
      <button type="button" className="btn-secondary" disabled={disabled || !pin(terminals.find(t=>String(t.id)===String(origin?.terminal_id)))} onClick={onUseTerminalLocation}>Use Terminal Location</button>
      <button type="button" className="btn-secondary" disabled={disabled || !a || !b || !roadRoutingAvailable} onClick={regenerate}>Regenerate Route</button>
      <button type="button" className="btn-ghost" disabled={disabled} onClick={()=>{resetting.current=true;onReset();setMode(null);setMessage('Pins reset. Review the boarding and drop-off locations.');setNonce(n=>n+1);}}>Reset Pins</button>
    </div>
    {mode && <p className="text-sm font-semibold text-maroon" role="status">Click the map to place the {mode==='via'?'road adjustment':mode} pin.</p>}
    <div ref={el} className="h-80 w-full rounded-xl border" role="region" aria-label="Route editor map: origin and destination pins"/>
    <p className="text-xs text-muted">Both pins use the selected vehicle icon. Select a pin to see its role. Drag either pin to adjust it. Dashed route: awaiting review.</p>
    <dl className="grid gap-3 rounded-xl bg-warm p-3 text-sm sm:grid-cols-2">
      <div><dt className="text-muted">Origin</dt><dd>{origin?.name || 'Select a boarding terminal or place the origin pin'}{!a && ' · location needed'}</dd></div>
      <div><dt className="text-muted">Destination</dt><dd>{destination?.name || 'Select a destination or place its pin'}{!b && ' · location needed'}</dd></div>
      <div><dt className="text-muted">Transportation</dt><dd className="capitalize">{transport}</dd></div>
      <div><dt className="text-muted">Total road distance</dt><dd>{distance!=null && distance>0?`${distance.toFixed(3)} km`:value.distance_km!=null && segments.every(s=>s.geometry)?`${value.distance_km} km`:'Awaiting road route'}</dd></div>
      <div><dt className="text-muted">Estimated driving time</dt><dd>{duration!=null?`${Math.max(1,Math.ceil(duration/60))} min · stops and traffic may add time`:'Not yet available'}</dd></div>
      <div><dt className="text-muted">Route generation status</dt><dd role="status" aria-live="polite">{status==='generating'?'Generating road route…':status==='ready'?'Road route ready for review':status==='failed'?'Route generation failed':status==='unavailable'?'Routing service unavailable':'Waiting for two valid pins'}</dd></div>
    </dl>
    {message && <p className="text-sm text-muted">{message}</p>}
    {transport==='tricycle' && <p className="text-sm text-amber-800">Tricycle suggestions request restricted-road avoidance. Confirm local access rules and the actual service roads before publishing.</p>}
    {segments.some(s=>s.geometry) && <label className="flex gap-2 rounded-xl border p-3 text-sm"><input type="checkbox" disabled={disabled || status==='generating' || segments.some(s=>!s.geometry)} checked={segments.every(s=>s.road_reviewed)} onChange={e=>update(segments.map(s=>({...s,road_reviewed:e.target.checked})))}/>Optional: Confirm this suggested road route, permitted roads and actual transportation service.</label>}
    <details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Advanced Route Adjustments</summary><div className="mt-3 space-y-3">
      <p className="text-sm text-muted">Use a road adjustment only when the service follows a different street. Saved multi-leg journeys retain all their geometry.</p>
      {segments.length>1 && <label className="label">Journey leg<select className="input" value={active} onChange={e=>setActive(Number(e.target.value))}>{segments.map((s,i)=><option key={i} value={i}>Leg {i+1} · {s.type}</option>)}</select></label>}
      <div className="flex flex-wrap gap-2"><button type="button" className="btn-secondary" disabled={disabled || !selected?.waypoints?.length} onClick={()=>setMode('via')}>Add road adjustment</button><button type="button" className="btn-secondary" disabled={disabled || !selected || selected.waypoints.length<3} onClick={()=>editSegment({...clean(selected),waypoints:[selected.waypoints[0],selected.waypoints.at(-1)]})}>Clear road adjustments</button></div>
      {requiresTransfer && <div className="space-y-2"><label className="label">New transfer boarding location<select className="input" value={transferId} onChange={e=>setTransferId(e.target.value)}><option value="">Choose a transfer terminal</option>{terminals.filter(t=>pin(t)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><button type="button" className="btn-secondary" disabled={disabled || !selected || !transferId} onClick={()=>{const t=terminals.find(t=>String(t.id)===transferId),p=pin(t);if(!p || !b)return;const last=segments.at(-1);update([...segments.slice(0,-1),{...clean(last),waypoints:[...last.waypoints.slice(0,-1),p]},{type:transport,waypoints:[p,b],geometry:null,road_reviewed:false,transfer_terminal_id:t.id}]);setActive(segments.length);setTransferId('');}}>Add transfer leg</button></div>}
      {segments.length>1 && selected && <><label className="label">Leg transportation<select className="input" value={selected.type} onChange={e=>editSegment({...clean(selected),type:e.target.value})}>{Object.keys(colors).map(t=><option key={t}>{t}</option>)}</select></label><label className="label">Transfer boarding terminal<select className="input" value={selected.transfer_terminal_id || ''} onChange={e=>{const t=terminals.find(t=>String(t.id)===e.target.value),p=pin(t);editSegment({...clean(selected),transfer_terminal_id:t?.id || null,waypoints:p?[p,selected.waypoints.at(-1)]:selected.waypoints});}}><option value="">Choose terminal</option>{terminals.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label></>}
      <label className="label">Supporting route reference<textarea className="input" maxLength={5000} value={value.evidence_reference || ''} onChange={e=>onChange({...value,evidence_reference:e.target.value})}/></label>
      {selected && <label className="label">Import documented road geometry (GeoJSON)<textarea className="input font-mono text-xs" rows={3} defaultValue="" onBlur={e=>{if(!e.target.value.trim())return;try{const g=JSON.parse(e.target.value);if(g.type!=='LineString' || !Array.isArray(g.coordinates) || g.coordinates.length<2 || g.coordinates.length>20000 || !g.coordinates.every(p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && Math.abs(p[0])<=180 && Math.abs(p[1])<=90))throw Error();editSegment({...selected,geometry:g,road_reviewed:false,distance_km:null,duration_seconds:null,duration_basis:null});e.target.value='';}catch{setMessage('Invalid road geometry. The saved route was retained.');}}}/></label>}
    </div></details>
  </section>;
}

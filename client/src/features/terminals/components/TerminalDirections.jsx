import { useEffect, useRef, useState } from 'react';
import { ExternalLink, LocateFixed } from 'lucide-react';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import { googleMapsDirectionsUrl } from '@/shared/components/maps/mapsLoader';
import { Alert } from '@/shared/components/ui/Alert';
import { Select } from '@/shared/components/ui/Select';
import { validLocation, walkingDistance, walkingTime } from '../utils/directions';
import AddressSearch from './AddressSearch';
import WalkingDirectionsMap from './WalkingDirectionsMap';
export default function TerminalDirections({terminal}) {
 const destination={lat:terminal.latitude,lng:terminal.longitude};
 const [profile,setProfile]=useState('walking');
 const [start,setStart]=useState({lat:'',lng:''}),[route,setRoute]=useState(null),[error,setError]=useState(''),[locating,setLocating]=useState(false),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
 const alive=useRef(false),locationRequest=useRef(0);
 const terminals=useApi('/terminals',{map:'1'});
 const choose=point=>{locationRequest.current++;setLocating(false);setStart(point);setRoute(null);setError('');};
 const locate=()=>{
  if(!navigator.geolocation){setError('Location access is unavailable. Search or select your starting point on the map.');return;}
  const id=++locationRequest.current;setLocating(true);setError('');
  navigator.geolocation.getCurrentPosition(position=>{if(alive.current && locationRequest.current===id)choose({lat:position.coords.latitude,lng:position.coords.longitude});},failure=>{
   if(alive.current && locationRequest.current===id){setLocating(false);setError(failure.code===1?'Location permission denied. Search, select a terminal or click the map to choose your starting point.':'Your location is unavailable. Select a starting point manually.');}
  },{enableHighAccuracy:true,timeout:10000,maximumAge:0});
 };
 useEffect(()=>{alive.current=true;if(new URLSearchParams(window.location.search).get('directions')==='1')locate();return()=>{alive.current=false;locationRequest.current++;};},[]);
 useEffect(()=>{
  const controller=new AbortController();setRoute(null);setError('');
  if(!validLocation(start) || !validLocation(destination))return()=>controller.abort();
  const timer=setTimeout(async()=>{
   setBusy(true);
   try{const response=await api.post(`/terminals/${terminal.id}/directions`,{latitude:Number(start.lat),longitude:Number(start.lng),profile,routing_consent:true},{signal:controller.signal,timeout:45000});if(!controller.signal.aborted)setRoute(response.data.data);}
   catch(e){if(!controller.signal.aborted)setError(parseError(e).message);}
   finally{if(!controller.signal.aborted)setBusy(false);}
  },400);
  return()=>{clearTimeout(timer);controller.abort();setBusy(false);};
 },[start.lat,start.lng,profile,terminal.id,terminal.latitude,terminal.longitude,retry]);
 const vehicleType=terminal.vehicle_types?.map(t=>typeof t==='string'?t:t.code)[0] || 'bus';
 const modeLabel=profile==='driving'?'driving':'walking';
 return <section id="terminal-directions" className="card scroll-mt-6 space-y-4 p-4 sm:p-5" aria-label="Directions to terminal">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h2 className="text-xl">Get Directions</h2>
   <div className="flex rounded-xl border border-black/10 p-1" role="group" aria-label="Travel mode">
    <button type="button" className={`btn-sm btn ${profile==='walking'?'bg-maroon text-white':'text-ink'}`} aria-pressed={profile==='walking'} onClick={()=>setProfile('walking')}>Walking</button>
    <button type="button" className={`btn-sm btn ${profile==='driving'?'bg-maroon text-white':'text-ink'}`} aria-pressed={profile==='driving'} onClick={()=>setProfile('driving')}>Vehicle / Driving</button>
   </div>
  </div>
  <p className="text-sm text-muted">Road-following {modeLabel} directions to {terminal.name}. Choose a starting point to calculate automatically. The selected starting point is sent to the routing provider.</p>
  <WalkingDirectionsMap destination={destination} start={start} path={route?.path || []} vehicleType={vehicleType} profile={profile} onChooseStart={choose}/>
  <button type="button" className="btn-primary" disabled={locating} onClick={locate}><LocateFixed className="h-4 w-4"/>{locating?'Finding your location…':'Use my current location'}</button>
  <AddressSearch publicMode geocodingAvailable={Boolean(terminal.geocoding_available)} onSelect={r=>choose({lat:r.latitude,lng:r.longitude})}/>
  <Select label="Start from an existing terminal" value="" onChange={e=>{const t=terminals.data?.find(t=>String(t.id)===e.target.value);if(t)choose({lat:t.latitude,lng:t.longitude});}}><option value="">Choose a terminal…</option>{(terminals.data || []).filter(t=>t.id!==terminal.id).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</Select>
  <p className="text-xs text-muted">You can also click the map or drag the green starting-point pin to adjust your start location.</p>
  {busy && <p role="status">Calculating {modeLabel} directions…</p>}
  {error && <Alert tone="warning">{error} <button type="button" className="link" onClick={()=>setRetry(n=>n+1)}>Retry directions</button></Alert>}
  {route && <div className="space-y-2 rounded-xl bg-warm p-4" aria-live="polite"><h3>{walkingDistance(route.distance_metres)} · About {walkingTime(route.duration_seconds)} {route.profile==='driving'?'driving':'walking'}</h3><p className="text-xs">{route.profile==='driving'?'Vehicle driving estimate from the routing service. Traffic and local stops may add time.':'Walking estimate from the routing service.'}</p>{route.steps?.length>0 && <ol className="list-decimal space-y-2 pl-5 text-sm">{route.steps.map((s,i)=><li key={i}>{s.instruction}</li>)}</ol>}<p className="text-xs">{route.attribution}</p></div>}
  <a className="btn-secondary" href={googleMapsDirectionsUrl(validLocation(start)?start:null,destination,profile)} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4"/>Open external navigation</a>
 </section>;
}

import {createRoot} from 'react-dom/client';
import {TerminalPopup} from '@/features/vehicles/components/TerminalPopup';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { NAIC_CENTER } from './mapsLoader';
import { TRANSPORT_COLORS, TRANSPORT_LABELS, vehicleLeafletIcon } from '@/features/terminals/utils/vehicleIcons';
const valid=p=>p && p.lat!=null && p.lng!=null && p.lat!=='' && p.lng!=='' && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && Math.abs(Number(p.lat))<=90 && Math.abs(Number(p.lng))<=180;
const ll=p=>L.latLng(Number(p.lat),Number(p.lng));
function infoNode(m) {
 const root=document.createElement('div');root.style.cssText='font-family:inherit;overflow-wrap:anywhere;line-height:1.35;color:#1f2937';
 const header=document.createElement('div');header.style.cssText='display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px';
 const title=document.createElement('strong');title.textContent=m.title || 'Location';title.style.cssText='font-size:13.5px;color:#111827';header.append(title);
 if(m.vehicleType && TRANSPORT_COLORS[m.vehicleType]){
  const badge=document.createElement('span');badge.textContent=TRANSPORT_LABELS[m.vehicleType] || m.vehicleType;
  badge.style.cssText=`flex-shrink:0;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;color:#ffffff;background:${TRANSPORT_COLORS[m.vehicleType]}`;
  header.append(badge);
 }
 root.append(header);
 for(const text of [m.address || m.barangay,m.landmark && 'Near '+m.landmark,!m.routes?.length && m.destinations?.length && 'Destinations: '+m.destinations.slice(0,3).join(', '),!m.routes?.length && m.fareText,m.operatingHours,m.kind!=='terminal' && m.subtitle].filter(Boolean)) {
  const row=document.createElement('p');row.textContent=text;row.style.cssText='margin:4px 0;font-size:12px;color:#4b5563';root.append(row);
 }
 if(m.kind==='terminal' || m.terminalId || /^\/terminals\/[1-9]\d*$/.test(m.href || '')){const live=document.createElement('div');live.dataset.liveAvailability='true';root.append(live);}
 if(m.href){const actions=document.createElement('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-top:10px';
  const details=document.createElement('a');details.href=m.href;details.textContent='View Details';
  details.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 10px;background:#ffffff;color:#800020;border:1.5px solid #800020;border-radius:8px;font-size:12px;font-weight:600;text-decoration:none';
  const dirs=document.createElement('a');dirs.href=m.href+'?directions=1#terminal-directions';dirs.textContent='Get Directions';
  dirs.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 10px;background:#800020;color:#ffffff;border:1.5px solid #800020;border-radius:8px;font-size:12px;font-weight:600;text-decoration:none';
  actions.append(details,dirs);root.append(actions);
 }
 return root;
}
// Compatibility props such as cluster/leafletOnly are deliberately ignored.
// Each terminal vehicle remains an individual marker at every zoom level.
export default function MapView({markers=[],path=[],roadSegments=[],height=380,zoom=14,className='',showLegend=true,focusMarker=null,emptyMessage}) {
 const el=useRef(null),map=useRef(null),layers=useRef(null),pins=useRef([]),viewBounds=useRef([]),geometryKey=useRef(null);
 const key=JSON.stringify([markers,path,roadSegments,zoom]);
 useEffect(()=>{
  const m=L.map(el.current,{maxZoom:19,scrollWheelZoom:false,zoomAnimation:false,markerZoomAnimation:false}).setView(NAIC_CENTER,zoom);map.current=m;
  layers.current=L.featureGroup().addTo(m);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(m);
  const observer=new ResizeObserver(()=>{
   m.invalidateSize({pan:false});
   // A mobile panel can be hidden when geometry arrives. Fit again after its
   // actual dimensions are known so neither selected endpoint is clipped.
   if(el.current.clientWidth>0 && el.current.clientHeight>0 && viewBounds.current.length>1)
    m.fitBounds(L.latLngBounds(viewBounds.current),{padding:[45,55],maxZoom:16,animate:false});
  });observer.observe(el.current);
  return()=>{observer.disconnect();m.remove();map.current=null;layers.current=null;pins.current=[];};
 },[]);
 useEffect(()=>{
  const m=map.current,g=layers.current;if(!m || !g)return;
  const opened=pins.current.find(p=>p.marker.isPopupOpen());
  const nextGeometry=JSON.stringify([markers.map(p=>[p.id,p.lat,p.lng,p.vehicleTypes]),path,roadSegments,zoom]);
  const geometryChanged=geometryKey.current!==nextGeometry;geometryKey.current=nextGeometry;
  g.clearLayers();pins.current=[];const bounds=[];
  for(const source of markers.filter(valid)) {
   const types=source.vehicleTypes?.length?source.vehicleTypes:[source.vehicleType];
   const allowed=types.filter(t=>TRANSPORT_COLORS[t]);
   if(source.kind==='terminal' && !allowed.length)continue;
   for(const type of allowed.length?allowed:[null]) {
    const data={...source,vehicleType:type},original=ll(source);
    const icon=type?vehicleLeafletIcon(L,type):L.divIcon({className:'',html:'<span style="display:block;width:16px;height:16px;background:#64748b;border:3px solid white;border-radius:50%"></span>',iconSize:[16,16],iconAnchor:[8,8]});
    const marker=L.marker(original,{icon,title:`${data.title || 'Location'}${type?' · '+type:''}`,keyboard:true,riseOnHover:true,zIndexOffset:1000}).addTo(g);
    marker.getElement()?.setAttribute('aria-label',`${data.title || 'Location'}${type?' · '+type:''}`);
    marker.bindPopup(infoNode(data),{maxWidth:Math.max(140,Math.min(260,el.current.clientWidth-64)),minWidth:140,maxHeight:Math.max(110,el.current.clientHeight-100),autoPanPadding:[24,28],keepInView:true});
    let liveRoot,liveObserver,liveFrame;
    marker.on('popupopen',event=>{const target=event.popup.getElement()?.querySelector('[data-live-availability]');if(target){liveRoot=createRoot(target);liveRoot.render(<TerminalPopup marker={data}/>);liveObserver=new ResizeObserver(()=>{cancelAnimationFrame(liveFrame);liveFrame=requestAnimationFrame(()=>{if(marker.isPopupOpen())event.popup.update();});});liveObserver.observe(target);}});
    const closeLive=()=>{liveObserver?.disconnect();cancelAnimationFrame(liveFrame);liveRoot?.unmount();liveRoot=null;};
    marker.on('popupclose',closeLive);marker.on('remove',closeLive);
    const label=document.createElement('span');label.textContent=data.title || '';marker.bindTooltip(label,{direction:'top',offset:[0,-40]});
    pins.current.push({marker,original,data});bounds.push(original);
   }
  }
  for(const segment of roadSegments)if(segment.geometry?.type==='LineString') {
   const points=segment.geometry.coordinates.map(([lng,lat])=>[lat,lng]);
   L.polyline(points,{color:segment.type==='walking'?'#64748b':TRANSPORT_COLORS[segment.type] || '#800020',weight:5,dashArray:segment.road_reviewed===false?'7 6':undefined}).addTo(g);bounds.push(...points);
  }
  // A supplied stop sequence is explicitly labelled; never called road directions.
  if(path.filter(valid).length>1){const points=path.filter(valid).map(ll);L.polyline(points,{color:'#800020',dashArray:'5 8',weight:3}).addTo(g);bounds.push(...points);}
  viewBounds.current=bounds;
  if(geometryChanged && el.current.clientWidth>0 && el.current.clientHeight>0){if(bounds.length>1)m.fitBounds(L.latLngBounds(bounds),{padding:[45,55],maxZoom:16,animate:false});else if(bounds[0])m.setView(bounds[0],zoom,{animate:false});}
  const legs=L.layerGroup().addTo(m);
  const separate=()=>{
   legs.clearLayers();const placed=[];
   for(const item of pins.current){const base=m.latLngToLayerPoint(item.original);let display=base,attempt=0;
    while(placed.some(p=>p.distanceTo(display)<44) && attempt<200){attempt++;const angle=attempt*2.39996,radius=48*Math.ceil(Math.sqrt(attempt)/2);display=base.add(L.point(Math.cos(angle)*radius,Math.sin(angle)*radius));}
    placed.push(display);item.marker.setLatLng(m.layerPointToLatLng(display));
    if(attempt)L.polyline([item.original,item.marker.getLatLng()],{color:'#64748b',weight:1,opacity:.65,interactive:false}).addTo(legs);
   }
  };
  separate();m.on('zoomend',separate);
  if(opened)pins.current.find(p=>p.data.id===opened.data.id && p.data.vehicleType===opened.data.vehicleType)?.marker.openPopup();
  return()=>{m.off('zoomend',separate);legs.remove();};
 },[key]);
 useEffect(()=>{if(!focusMarker)return;const item=pins.current.find(p=>String(p.data.id)===String(focusMarker.id));if(item){map.current.panTo(item.marker.getLatLng(),{animate:false});item.marker.openPopup();}},[focusMarker,key]);
 return <div className={className}><div className="relative isolate overflow-hidden rounded-2xl border border-black/5 bg-maroon-50"><div ref={el} style={{height}} className="w-full" role="region" aria-label="Interactive transportation map of Naic"/>{!markers.some(valid) && !roadSegments.length && <p className="pointer-events-none absolute right-3 top-3 rounded-lg bg-white/95 p-2 text-xs">{emptyMessage || 'No locations available.'}</p>}</div>
  {showLegend && <div className="mt-2 flex flex-wrap gap-4 text-xs">{Object.entries(TRANSPORT_COLORS).map(([type,color])=><span key={type} className="inline-flex items-center gap-1 capitalize"><span className="h-3 w-3 rounded-full" style={{background:color}}/>{type}</span>)}</div>}
  {roadSegments.some(s=>s.road_reviewed===false) && <p className="mt-2 text-xs text-muted">Suggested road path · actual public transportation service may follow different roads.</p>}
  {path.length>1 && <p className="mt-2 text-xs text-muted">Dashed stop sequence; road directions are unavailable.</p>}
 </div>;
}

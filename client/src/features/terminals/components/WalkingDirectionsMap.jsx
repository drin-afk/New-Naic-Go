import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { vehicleLeafletIcon } from '../utils/vehicleIcons';
import 'leaflet/dist/leaflet.css';
import { NAIC_CENTER } from '@/shared/components/maps/mapsLoader';
import { validLocation } from '../utils/directions';

const startPinIcon = () => L.divIcon({
  className: '',
  html: '<span style="display:block;width:18px;height:18px;background:#25845a;border:3px solid #ffffff;border-radius:50%;box-shadow:0 2px 5px rgba(0,0,0,0.35)"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

export default function WalkingDirectionsMap({ destination, start, path = [], vehicleType = 'bus', profile = 'walking', onChooseStart }) {
  const container = useRef(null);
  const map = useRef(null);
  const overlays = useRef(null);
  const choose = useRef(onChooseStart);
  choose.current = onChooseStart;

  useEffect(() => {
    const instance = L.map(container.current, { scrollWheelZoom: false }).setView(NAIC_CENTER, 14);
    map.current = instance;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instance);
    overlays.current = L.featureGroup().addTo(instance);
    instance.on('click', (event) => choose.current?.({ lat: event.latlng.lat.toFixed(7), lng: event.latlng.lng.toFixed(7) }));
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(container.current);
    return () => { resize.disconnect(); instance.remove(); map.current = null; overlays.current = null; };
  }, []);

  useEffect(() => {
    const group = overlays.current;
    if (!group || !map.current) return;
    const restoreStartFocus=group.getLayers().some(layer=>layer.options?.draggable && layer.getElement?.()===document.activeElement);
    group.clearLayers();
    if (validLocation(destination)) L.marker([Number(destination.lat), Number(destination.lng)], { icon: vehicleLeafletIcon(L, vehicleType), title:'Terminal destination', alt:'Terminal destination', interactive:false, keyboard:false, zIndexOffset: 1000 })
      .bindTooltip('Terminal destination', { permanent: true, direction: 'top', offset: [0, -44] }).addTo(group);
    if (validLocation(start)) {
      const startMarker = L.marker([Number(start.lat), Number(start.lng)], { icon: startPinIcon(), draggable: true, title:'Starting point: use arrow keys to adjust', keyboard:true, zIndexOffset: 900 })
        .bindTooltip('Starting point', { permanent: true, direction: 'bottom', offset: [0, 10] }).addTo(group);
      startMarker.on('dragend', () => {
        const pos = startMarker.getLatLng();
        choose.current?.({ lat: pos.lat.toFixed(7), lng: pos.lng.toFixed(7) });
      });
      const element=startMarker.getElement();
      element?.setAttribute('aria-label','Starting point: use arrow keys to adjust');
      if(restoreStartFocus)element?.focus({preventScroll:true});
      element?.addEventListener('keydown',event=>{
        const delta={ArrowUp:[.0001,0],ArrowDown:[-.0001,0],ArrowLeft:[0,-.0001],ArrowRight:[0,.0001]}[event.key];
        if(delta){event.preventDefault();event.stopPropagation();const p=startMarker.getLatLng();choose.current?.({lat:(p.lat+delta[0]).toFixed(7),lng:(p.lng+delta[1]).toFixed(7)});}
      });
    }
    if (path.length > 1) L.polyline(path.map((point) => [point.lat, point.lng]), {
      color: profile === 'driving' ? '#800020' : '#25845a',
      weight: 5,
      opacity: 0.9,
    }).addTo(group);
    if (group.getLayers().length > 1) map.current.fitBounds(group.getBounds(), { padding: [45, 45], maxZoom: 17 });
    else if (validLocation(destination)) map.current.setView([Number(destination.lat), Number(destination.lng)], 16);
  }, [destination.lat, destination.lng, start.lat, start.lng, path, vehicleType, profile]);

  return <div ref={container} className="h-80 w-full rounded-xl border border-black/10" role="region" aria-label="Directions map: click or drag the green pin to choose your starting point." />;
}

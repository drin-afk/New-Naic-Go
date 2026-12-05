import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { vehicleLeafletIcon } from '../utils/vehicleIcons';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin } from 'lucide-react';
import { NAIC_CENTER } from '@/shared/components/maps/mapsLoader';
import { hasCoordinates } from '../utils/terminalForm';

export default function TerminalLocationPicker({ latitude, longitude, onChange, disabled = false, vehicleType = 'bus', label = 'Pin the boarding location' }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const changeRef = useRef(onChange);
  const disabledRef = useRef(disabled);
  const active = useRef(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  changeRef.current = onChange;
  disabledRef.current = disabled;

  useEffect(() => {
    active.current = true;
    const map = L.map(container.current, { scrollWheelZoom: false }).setView(NAIC_CENTER, 14);
    mapRef.current = map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    const choose = (event) => {
      if (!disabledRef.current) {
        changeRef.current(event.latlng.lat.toFixed(7), event.latlng.lng.toFixed(7));
        setMessage('Pin selected. Check the boarding location before saving.');
      }
    };
    map.on('click', choose);
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(container.current);
    return () => {
      active.current = false;
      resize.disconnect(); map.remove(); mapRef.current = null; markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasCoordinates(latitude, longitude)) {
      markerRef.current?.remove(); markerRef.current = null;
      return;
    }
    const point = L.latLng(Number(latitude), Number(longitude));
    if (!markerRef.current) {
      const marker = L.marker(point, { icon: vehicleLeafletIcon(L,vehicleType), draggable: !disabled, title: 'Terminal location: drag to adjust', keyboard: true }).addTo(map);
      marker.on('dragend', () => {
        const position = marker.getLatLng();
        changeRef.current(position.lat.toFixed(7), position.lng.toFixed(7));
        setMessage('Pin moved. Coordinates updated.');
      });
      markerRef.current = marker;
    } else markerRef.current.setLatLng(point);
    markerRef.current.setIcon(vehicleLeafletIcon(L,vehicleType));
    if (disabled) markerRef.current.dragging.disable(); else markerRef.current.dragging.enable();
    if (!map.getBounds().contains(point)) map.panTo(point);
  }, [latitude, longitude, disabled, vehicleType]);

  const locate = () => {
    if (!navigator.geolocation) { setMessage('This browser does not support location sharing. Place the pin manually.'); return; }
    setLocating(true); setMessage('Waiting for permission to use your location…');
    navigator.geolocation.getCurrentPosition((position) => {
      if (!active.current) return;
      setLocating(false);
      if (disabledRef.current) return;
      const { latitude: lat, longitude: lng, accuracy } = position.coords;
      changeRef.current(lat.toFixed(7), lng.toFixed(7));
      mapRef.current?.setView([lat, lng], 17);
      setMessage(`Device location selected (approximately ±${Math.round(accuracy)} m). Adjust the pin to the actual boarding point.`);
    }, (error) => {
      if (!active.current) return;
      setLocating(false);
      setMessage(error.code === 1 ? 'Location permission was denied. You can still click the map or enter coordinates.' : 'Could not determine your location. Click the map or enter coordinates instead.');
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  };

  return (
    <section className="space-y-3" aria-label="Terminal location picker">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="flex items-center gap-2 text-base"><MapPin className="h-4 w-4" /> {label}</h3>
          <p className="mt-1 text-xs text-muted">Click the map, then drag the pin to adjust. The location is saved automatically with your record.</p></div>
        <button type="button" className="btn-secondary btn-sm" onClick={locate} disabled={disabled || locating}>
          <LocateFixed className="h-4 w-4" /> {locating ? 'Locating…' : 'Use my current location'}
        </button>
      </div>
      <div ref={container} className="h-72 w-full rounded-xl border border-black/10" role="region" aria-label="Map: click to select a terminal location. Coordinate fields are available below." />
      <p className="text-xs text-muted" role="status">{message || 'Click the map to choose the location. No pin is selected for you.'}</p>
      <p className="text-xs text-muted">Review the selected location before using Save Terminal.</p>
    </section>
  );
}

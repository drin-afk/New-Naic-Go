import { locationFromParams, locationParams } from '../utils/searchLocation';
import { PlaceInput } from './PlaceInput';
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownUp, Flag, Search } from 'lucide-react';

import { VEHICLE_TYPES } from '@/shared/utils/format';

export function RouteSearchForm({ initial = {}, compact = false, stacked = false, onSearch }) {
  const navigate = useNavigate();
  const typeId = useId();
  const [from, setFrom] = useState(locationFromParams(initial,'from'));
  const [to, setTo] = useState(locationFromParams(initial,'to'));
  const [type, setType] = useState(initial.type || '');
  useEffect(() => { setFrom(locationFromParams(initial,'from')); setTo(locationFromParams(initial,'to')); setType(initial.type || ''); }, [initial.from, initial.to, initial.type, initial.fromTerminalId, initial.toTerminalId, initial.fromStopId, initial.toStopId, initial.fromLat, initial.fromLng, initial.toLat, initial.toLng]);

  const submit = (e) => {
    e.preventDefault();
    const params = new URLSearchParams({ ...locationParams('from',from), ...locationParams('to',to) });
    if (type) params.set('type', type);
    if (onSearch) onSearch(Object.fromEntries(params));
    else navigate(`/routes?${params.toString()}`);
  };

  return (
    <form onSubmit={submit} className={`route-search ${stacked ? 'route-search-stacked' : ''}`} role="search" aria-label="Find transportation routes">
      <div className="search-origin"><PlaceInput label="Starting location" value={from.name} onChange={name=>setFrom({name})} onSelect={setFrom} currentLocation placeholder="Terminal, stop or barangay" /></div>
      <button type="button" className="search-swap icon-button border border-gray-200 text-maroon" aria-label="Swap starting location and destination" onClick={() => { setFrom(to); setTo(from); }}><ArrowDownUp className="h-4 w-4" aria-hidden /></button>
      <div className="search-destination"><PlaceInput label="Destination" value={to.name} onChange={name=>setTo({name})} onSelect={setTo} placeholder="Where do you want to go?" icon={Flag} /></div>
      <div className="search-type">
        <label htmlFor={typeId} className="label">Transportation</label>
        <select id={typeId} className="input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {VEHICLE_TYPES.map((v) => <option key={v.code} value={v.code}>{v.name}</option>)}
        </select>
      </div>
      <button type="submit" className="search-submit btn-primary px-5"><Search className="h-4 w-4" aria-hidden /> {compact ? 'Search routes' : 'Find Your Route'}</button>
    </form>
  );
}

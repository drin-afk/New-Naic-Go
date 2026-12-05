import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, LocateFixed } from 'lucide-react';
import api, { parseError } from '@/shared/services/api';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { subscribeTerminalData } from '@/shared/services/dataEvents';
import { savedLocations } from '@/shared/services/savedLocations';

export function PlaceInput({ label, value, onChange, onSelect, placeholder, icon: Icon = MapPin, dark = false, currentLocation = false }) {
  const id = useId(), listId = id+'-list';
  const q = useDebounce(value, 250);
  const [results, setResults] = useState(null), [open, setOpen] = useState(false), [active, setActive] = useState(-1);
  const options = results?.query === value ? results.items : [];
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const lookup = useRef(0), alive = useRef(true);
  useEffect(() => { alive.current=true; return () => { alive.current=false; }; }, []);
  useEffect(() => subscribeTerminalData(() => setRevision(v=>v+1)), []);
  useEffect(() => {
    const request = ++lookup.current, controller = new AbortController();
    setError(''); setResults(null); setActive(-1);
    savedLocations(q).then(r => { if (alive.current && !controller.signal.aborted && request===lookup.current) setResults({ query:q,items:r.data.data }); })
      .catch(e => { if (alive.current && !controller.signal.aborted && request===lookup.current) setError(parseError(e).message || 'Location search failed. Try again.'); });
    return () => controller.abort();
  }, [q,revision]);
  const choose = option => { onChange(option.name); onSelect?.(option); setOpen(false); setActive(-1); setError(''); };
  const externalSearch = async () => {
    const request=++lookup.current; setBusy(true); setError('');
    try {
      const r=await api.get('/locations/search',{params:{q:value}});
      if (alive.current && request===lookup.current) { setResults({ query:value,items:r.data.data.map((p,i)=>({...p,name:p.address,kind:'location',key:'address:'+i})) }); setOpen(true); }
    } catch(e) { if (alive.current && request===lookup.current) setError(parseError(e).message); }
    finally { if (alive.current) setBusy(false); }
  };
  const locate = () => {
    if (!navigator.geolocation) { setError('Location is unavailable on this device. Search for a location instead.'); return; }
    setBusy(true); setError('');
    navigator.geolocation.getCurrentPosition(p => { if (alive.current) { choose({name:'Current location',latitude:p.coords.latitude,longitude:p.coords.longitude,kind:'location'}); setBusy(false); } },
      () => { if (alive.current) { setBusy(false); setError('Location permission was denied or your position is unavailable. Search for a terminal or address.'); } }, {timeout:10000,maximumAge:60000});
  };
  return <div onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
    <label htmlFor={id} className={`label ${dark ? 'text-white/90' : ''}`}>{label}</label>
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
      <input id={id} role="combobox" aria-autocomplete="list" aria-controls={listId} aria-expanded={open && options.length>0}
        aria-activedescendant={open && active>=0 ? id+'-option-'+active : undefined} className="input pl-9" value={value}
        onFocus={()=>setOpen(true)} onChange={e=>{onChange(e.target.value);setOpen(true);setActive(-1);}}
        onKeyDown={e=>{if(e.key==='Escape')setOpen(false);if(e.key==='ArrowDown'){e.preventDefault();setOpen(true);setActive(n=>Math.min(n+1,options.length-1));}if(e.key==='ArrowUp'){e.preventDefault();setActive(n=>Math.max(0,n-1));}if(e.key==='Enter' && open && active>=0 && options[active]){e.preventDefault();choose(options[active]);}}}
        placeholder={placeholder} autoComplete="off" />
      {open && options.length>0 && <ul id={listId} role="listbox" className="absolute z-[1100] mt-1 max-h-64 w-full overflow-auto rounded-xl border bg-white p-1 text-ink shadow-xl">
        {options.map((o,i)=><li key={o.key || o.name} id={id+'-option-'+i} role="option" aria-selected={i===active}>
          <button type="button" tabIndex={-1} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(o)} className={`w-full rounded-lg px-3 py-2 text-left hover:bg-warm ${i===active?'bg-warm':''}`}>
            <span className="block text-sm font-semibold">{o.name}</span><span className="block text-xs text-muted">{o.vehicle_types?.join(' · ')}{o.barangay || o.address || o.location ? ' · '+(o.barangay || o.address || o.location):''}</span>
          </button>
        </li>)}
      </ul>}
    </div>
    <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
      {currentLocation && <button type="button" className="link min-h-8" disabled={busy} onClick={locate}><LocateFixed className="mr-1 inline h-3 w-3"/>Use current location</button>}
      {value.trim().length>=3 && <button type="button" className="link min-h-8" disabled={busy} onClick={externalSearch}>{busy?'Finding location…':'Search addresses / landmarks'}</button>}
    </div>
    {error && <p role="alert" className="mt-1 text-xs text-red-700">{error} <button type="button" className="link" onClick={()=>setRevision(v=>v+1)}>Retry saved locations</button></p>}
  </div>;
}

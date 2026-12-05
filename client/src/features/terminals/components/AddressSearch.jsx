import { parseLocationInput } from '../utils/locationInput';
import { useRef, useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { Input } from '@/shared/components/ui/Input';

export default function AddressSearch({ onSelect, geocodingAvailable = false, disabled = false, publicMode = false }) {
  const [query,setQuery] = useState(''), [results,setResults] = useState([]), [message,setMessage] = useState(''), [busy,setBusy] = useState(false);
  const request = useRef(0);
  const search = async () => {
    if (busy || query.trim().length < 3) return;
    const coordinates=parseLocationInput(query);
    if(coordinates){onSelect(coordinates);setResults([]);setMessage('Coordinates selected. Adjust the map pin if needed.');return;}
    if(/^https?:/i.test(query)){setMessage('This link has no usable coordinates. Open it and copy the place coordinates, or select the pin manually.');return;}
    const id=++request.current; setBusy(true);setMessage('');setResults([]);
    try {
      const saved = await api.get(publicMode?'/terminals':'/admin/terminals',{ params:{ q:query.trim(),pageSize:20 } });
      let matches = saved.data.data.filter(t => t.latitude != null && t.longitude != null).map(t => ({ ...t,address:t.address,label:t.name+' · '+t.address }));
      if (geocodingAvailable) {
        try { const external = await api.get(publicMode?'/locations/search':'/admin/locations/search',{ params:{ q:query.trim() } }); matches=[...matches,...external.data.data.map(t => ({ ...t,label:t.address }))]; }
        catch (error) { if (id===request.current) setMessage(parseError(error).message); }
      }
      if (id===request.current) { setResults(matches); if (!matches.length) setMessage('No saved location found. Enter the address and place the pin on the map.'); }
    } catch (error) { if (id===request.current) setMessage(parseError(error).message); }
    finally { if(id===request.current) setBusy(false); }
  };
  return <section className="space-y-2">
    <div className="flex items-end gap-2"><Input className="min-w-0 flex-1" label="Search terminal, address, coordinates or map URL" value={query} onChange={e => setQuery(e.target.value)} disabled={disabled || busy}
      onKeyDown={e => { if(e.key==='Enter') { e.preventDefault();search(); } }} placeholder="Terminal, landmark, latitude, longitude or map URL" />
      <button type="button" className="btn-secondary" onClick={search} disabled={disabled || busy || query.trim().length<3}>{busy?'Searching…':'Search'}</button></div>
    {results.length>0 && <ul className="max-h-40 overflow-auto rounded-xl border">{results.map((r,i) => <li key={i}><button type="button" className="w-full p-3 text-left text-sm hover:bg-warm" disabled={disabled} onClick={() => { onSelect(r);setResults([]);setMessage('Location selected. Adjust the pin to the actual boarding point.'); }}>{r.label}</button></li>)}</ul>}
    <p className="text-xs text-muted" role="status">{message || (geocodingAvailable?'Address suggestions: © OpenStreetMap contributors. Review the selected pin.':'Searches saved terminal addresses. You can also enter a new address and select its map location.')}</p>
  </section>;
}

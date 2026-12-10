import {useState} from 'react';
import {Link} from 'react-router-dom';
import {useApi} from '@/shared/hooks/useApi';
import {useDebounce} from '@/shared/hooks/useDebounce';
import {ErrorState} from '@/shared/components/ui/ErrorState';
import {TerminalAvailability} from './TerminalAvailability';
export function TerminalWatch() {
  const [search,setSearch]=useState('');
  const q=useDebounce(search,300);
  const {data,error,reload}=useApi('/terminals',{q,pageSize:6});
  return <section className="card mb-6 p-4 sm:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg">Check a terminal before travelling</h2><Link to="/terminals" className="link text-sm">All terminals and map</Link></div>
    <label className="label" htmlFor="watch-terminal">Search terminal or destination</label><input id="watch-terminal" className="input mb-3" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Terminal, destination or barangay"/>
    {error?<ErrorState error={error} onRetry={reload}/>:!data?<p className="text-sm text-muted">Loading terminals…</p>:!data.length?<p className="text-sm text-muted">No terminals match your search.</p>:<div className="grid gap-4 sm:grid-cols-2">{data.map(t=><article key={t.id} className="border-t pt-3"><Link className="link font-semibold" to={`/terminals/${t.id}`}>{t.name}</Link><p className="mt-1 text-xs text-muted">{t.address} · {t.vehicle_types.join(', ')}</p><TerminalAvailability terminal={t}/>{t.documented_routes?.map(r=><p key={r.id} className="mt-2 text-xs">{r.destination}</p>)}{t.published_fares?.map(f=><p key={f.id} className="mt-1 text-xs text-maroon">{f.destination}: {f.label}</p>)}</article>)}</div>}
  </section>;
}

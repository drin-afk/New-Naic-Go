import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import MapView from '@/shared/components/maps/MapView';
import { Loading } from '@/shared/components/ui/Loading';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { routeSources } from '@/features/routes/utils/routePresentation';

function Evidence({ item }) {
  const [open,setOpen]=useState(false);
  const r = item.record, t = item.current;
  const stops = item.stops.length ? item.stops : r.stops || [];
  const markers = item.kind === 'terminal' ? [{ lat:t?.latitude ?? r.latitude,lng:t?.longitude ?? r.longitude,title:t?.name || r.name,kind:'terminal',vehicleType:r.vehicle_type }]
    : stops.map((s,i) => ({ lat:s.latitude,lng:s.longitude,title:s.name,kind:i === 0 ? 'origin' : i === stops.length-1 ? 'destination' : 'stop',vehicleType:r.vehicle_type }));
  const segments = item.path?.segments || (r.geometry ? [{ type:r.vehicle_type,geometry:r.geometry,road_reviewed:false }] : []);
  const distance=item.path?.distance_km ?? r.distance_km;
  const duration=segments.length>0 && segments.every(s=>Number.isFinite(s.duration_seconds) && s.duration_seconds>=0)?segments.reduce((sum,s)=>sum+s.duration_seconds,0):null;
  return <details className="mt-3" onToggle={e=>setOpen(e.currentTarget.open)}><summary className="cursor-pointer font-semibold text-maroon">Inspect details, map and sources</summary><div className="mt-3 space-y-3">
    {open && markers.length > 0 && <MapView markers={markers} roadSegments={segments} height={280} />}
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div><dt className="text-muted">Transportation</dt><dd className="capitalize">{r.vehicle_type || 'Research target'}</dd></div>
      <div><dt className="text-muted">Evidence checked</dt><dd>{item.checked_at || 'Not recorded'}</dd></div>
      {(t?.address || r.address) && <div><dt className="text-muted">Location</dt><dd>{t?.address || r.address}</dd></div>}
      {(t?.operating_hours || r.operating_hours) && <div><dt className="text-muted">Source-reported hours · confirm before publishing</dt><dd>{t?.operating_hours || r.operating_hours}</dd></div>}
      {r.through_service && <div><dt className="text-muted">Classification</dt><dd>Naic boarding segment of a through service</dd></div>}
      {item.kind==='route' && <div><dt className="text-muted">Road-trace distance</dt><dd>{distance!=null ? `${distance} km` : 'Awaiting a usable road trace'}</dd></div>}
      {duration!=null && <div><dt className="text-muted">Driving-time estimate · public transportation may take longer</dt><dd>{Math.max(1,Math.ceil(duration/60))} minutes</dd></div>}
    </dl>
    {stops.length > 0 && <p className="text-sm">Mapped stop order: {stops.map(s => s.name).join(' → ')}</p>}
    {item.origin && !item.origin.published && <p className="text-sm text-amber-800">Publish the origin “{item.origin.name}” first, or select its terminal review in the same batch.</p>}
    {item.issues.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-amber-800">{item.issues.map((s,i) => <li key={i}>{s}</li>)}</ul>}
    {item.duplicates.length > 0 && <p className="text-sm text-amber-800">Nearby / similar records: {item.duplicates.map(d => `${d.name}${d.distance_metres != null ? ` (${d.distance_metres} m)` : ''}`).join('; ')}. Confirm whether these are distinct boarding points.</p>}
    <ul className="space-y-2 text-sm">{routeSources(item.sources.join(' ')).map((source,i) => <li key={source.url}><a href={source.url} className="link break-words" target="_blank" rel="noreferrer">Source {i+1} · {source.label}</a></li>)}</ul>
    {item.entity_id && <Link className="btn-secondary" to={`/admin/${item.kind === 'terminal' ? 'terminals' : 'routes'}?edit=${item.entity_id}`}>Correct in management form</Link>}
  </div></details>;
}

export default function CompletionReview() {
  const { data,loading,error,reload } = useApi('/admin/research/completion');
  const [selected,setSelected] = useState([]),[kind,setKind] = useState('all'),[status,setStatus] = useState('pending');
  const [confirmed,setConfirmed] = useState(false),[duplicates,setDuplicates] = useState(false),[busy,setBusy] = useState(false),[message,setMessage] = useState(''),[runId,setRunId] = useState(null);
  useEffect(() => {
    if (!runId) return undefined;
    const timer = setInterval(async () => {
      try { const response = await api.get(`/admin/research/runs/${runId}`);const run=response.data.data;
        if (run.status !== 'running') { setRunId(null);setMessage(run.status === 'complete' ? 'Import complete. Drafts and evidence are ready for review.' : run.summary?.error || 'Import failed. Existing records were preserved.');reload(); }
      } catch (e) { setRunId(null);setMessage(parseError(e).message); }
    },2000);
    return () => clearInterval(timer);
  },[runId,reload]);
  const visible = (data || []).filter(i => (kind === 'all' || i.kind === kind) && (status === 'all' || i.status === status));
  const chosen = (data || []).filter(i => selected.includes(i.id));
  const publishable = chosen.length > 0 && chosen.every(i => i.can_publish);
  const decide = async action => {
    setBusy(true);setMessage('');
    try { const response=await api.post('/admin/research/completion/review',{ ids:chosen.map(i => i.id),action,revisions:Object.fromEntries(chosen.map(i => [i.id,i.revision])),accuracy_confirmed:confirmed,duplicates_confirmed:duplicates });
      setMessage(`${response.data.data.reviewed} records reviewed; ${response.data.data.published} published.`);setSelected([]);setConfirmed(false);setDuplicates(false);reload();
    } catch (e) { setMessage(parseError(e).message); } finally { setBusy(false); }
  };
  const run = async () => { setBusy(true);try { const response=await api.post('/admin/research/completion/run');setRunId(response.data.data.id);setMessage('Backing up and importing the checked research bundle…'); } catch (e) { setMessage(parseError(e).message); } finally { setBusy(false); } };
  return <section className="space-y-4" aria-labelledby="completion-heading">
    <div className="card p-5"><h2 id="completion-heading" className="text-xl">Transportation data review</h2><p className="mt-2 text-sm text-muted">Inspect the researched location, stops and road trace together. Import fills missing data and creates drafts. Your explicit confirmation publishes selected records; reviewing evidence alone does not publish anything.</p>
      <div className="mt-4 flex flex-wrap gap-3"><button className="btn-primary" disabled={busy || Boolean(runId)} onClick={run}>{runId ? 'Importing…' : 'Import researched updates'}</button><button className="btn-secondary" disabled={busy} onClick={reload}>Refresh review list</button></div>
      <p className="mt-2 text-xs text-muted">Uses the checked research bundle. A full database backup precedes every import. Mapping evidence is separate from municipal verification and official fares.</p>
    </div>
    <div className="flex flex-wrap items-end gap-3"><label className="label">Record type<select aria-label="Record type" className="input" value={kind} onChange={e => setKind(e.target.value)}><option value="all">All types</option>{['terminal','route','destination','fare'].map(k => <option key={k} value={k}>{k}</option>)}</select></label><label className="label">Review status<select aria-label="Review status" className="input" value={status} onChange={e => setStatus(e.target.value)}>{['pending','reviewed','rejected','all'].map(k => <option key={k} value={k}>{k}</option>)}</select></label><button className="btn-secondary" onClick={() => setSelected([...new Set([...selected,...visible.filter(i => i.can_publish).map(i => i.id)])])}>Select eligible records</button><button className="btn-ghost" onClick={() => setSelected([])}>Clear selection</button></div>
    {loading ? <Loading rows={3}/> : error ? <ErrorState error={error} onRetry={reload}/> : <>
      <p className="text-sm text-muted">{visible.length} research items shown · {chosen.length} selected. Several source items may refer to the same physical facility.</p>
      {visible.map(item => <article key={item.id} className="card p-4"><label className="flex items-start gap-3"><input type="checkbox" className="mt-1" checked={selected.includes(item.id)} onChange={e => setSelected(e.target.checked ? [...selected,item.id] : selected.filter(id => id !== item.id))}/><span className="min-w-0"><span className="font-bold">{item.name}</span><span className="mt-1 block text-xs capitalize text-muted">{item.kind} · {item.status} · {item.already_published ? 'Currently published; administrator record preserved' : item.can_publish ? 'Eligible for explicit administrator confirmation' : 'Needs correction / evidence'}</span></span></label>
        {item.blocked_reason && <p className="mt-2 text-sm text-amber-800">{item.blocked_reason}</p>}<Evidence item={item}/></article>)}
      {visible.length === 0 && <p className="card p-5 text-muted">No records match these filters.</p>}
      <div className="card space-y-3 p-5"><p className="font-semibold">Review selected records</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>I reviewed the boarding locations, transportation service, stop order and road trace, and confirm the selected information is accurate for publication.</label>
        {chosen.some(i => i.duplicates.length) && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={duplicates} onChange={e => setDuplicates(e.target.checked)}/>I checked the nearby / similar terminal records and confirm the selected boarding points are distinct.</label>}
        <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={busy || !publishable || !confirmed || (chosen.some(i => i.duplicates.length) && !duplicates)} onClick={() => decide('publish')}>Publish selected</button><button className="btn-secondary" disabled={busy || !chosen.length} onClick={() => decide('reviewed')}>Mark evidence reviewed</button><button className="btn-ghost" disabled={busy || !chosen.length} onClick={() => decide('reject')}>Reject evidence</button></div>
        {!publishable && chosen.length > 0 && <p className="text-sm text-muted">The selection includes unresolved evidence. Correct those records before publication.</p>}
      </div>
    </>}
    {message && <p className="rounded-xl bg-warm p-4 text-sm" role="status">{message}</p>}
  </section>;
}

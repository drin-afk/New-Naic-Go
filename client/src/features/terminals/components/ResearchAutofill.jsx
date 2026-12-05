import { useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { Alert } from '@/shared/components/ui/Alert';

const blankStop = { name:'', terminal_id:'', latitude:'', longitude:'', is_boarding:true, is_dropoff:true };

function applyProposals(previous, candidate, proposals, route) {
  const values = { ...previous, verified_at:'', verification_status:'unverified' };
  const sources = new Set(proposals.map(({ evidence }) => evidence.url || evidence.title));
  if (route) {
    const stops = previous.stops.length >= 2 ? [...previous.stops] : [{ ...blankStop }, { ...blankStop }];
    for (const { key, value } of proposals) {
      if (key === 'origin_terminal') {
        values.origin = value.name;
        stops[0] = { ...blankStop, name:value.name, terminal_id:value.id, latitude:value.latitude ?? '', longitude:value.longitude ?? '' };
      } else if (key === 'destination') {
        values.destination = value;
        if (stops.at(-1).name !== value) stops[stops.length - 1] = { ...blankStop, name:value };
      } else values[key] = value;
    }
    values.stops = stops;
    values.name ||= stops[0].name && stops.at(-1).name ? stops[0].name + ' → ' + stops.at(-1).name : '';
    if (values.status === 'active') values.status = 'inactive';
    if (proposals.some(({ key }) => key === 'origin_terminal' || key === 'destination')) {
      values.path = { ...previous.path, segments:[], approved:false, distance_km:null };
    }
  } else {
    values.duplicates_confirmed = false;
    values.research = { ...previous.research, publication_status:'draft' };
    for (const { key, value } of proposals) {
      if (key === 'category') values.research.category = value;
      else if (key === 'coordinates') {
        [values.latitude, values.longitude] = value;
        values.research.coordinate_status = 'map_supported';
        values.research.jurisdiction_status = 'documented_naic';
      } else values[key] = value;
    }
    const evidenceUrl = proposals.find(({ evidence }) => evidence.url)?.evidence.url;
    if (evidenceUrl) values.research.source_url ||= evidenceUrl;
    values.research.admin_notes = [previous.research.admin_notes, ...candidate.limitations, ...sources].filter(Boolean).join('\n').slice(0, 5000);
  }
  return values;
}

function displayValue(value) {
  if (Array.isArray(value)) return value.join(', ');
  return typeof value === 'object' ? value.name : String(value).replaceAll('_', ' ');
}

function Proposal({ candidate, record, onApply }) {
  const [selection, setSelection] = useState([]);
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const duplicate = candidate.duplicate_id && Number(record?.id) !== Number(candidate.duplicate_id);
  const readOnly = duplicate || candidate.held || record?.verification_status === 'verified';
  return (
    <div className="space-y-2 rounded-lg bg-warm p-3 text-sm">
      <p className="font-semibold">{candidate.name}</p>
      {duplicate && <p>Existing record #{candidate.duplicate_id}. Open that record to review these fields.</p>}
      {candidate.held && <p className="font-semibold">Physical identity or service needs review.</p>}
      {candidate.limitations.map((note) => <p key={note}>{note}</p>)}
      <ul className="space-y-2">{candidate.proposals.map(({ key, label, value, evidence }) => (
        <li key={key}>
          <label className="flex items-start gap-2">
            {!readOnly && <input type="checkbox" checked={selection.includes(key)} className="mt-1"
              onChange={(event) => setSelection((items) => event.target.checked ? [...items, key] : items.filter((item) => item !== key))} />}
            <span><strong>{label}</strong> · <span className="whitespace-pre-line break-words">{displayValue(value)}</span></span>
          </label>
          <p className="text-xs text-muted">{evidence.url ? <a href={evidence.url} target="_blank" rel="noreferrer" className="link">{evidence.title}</a> : evidence.title}{evidence.researched_on && ` · ${evidence.researched_on}`}</p>
        </li>
      ))}</ul>
      {candidate.mapped_stops?.length > 0 && <details><summary>OpenStreetMap stop evidence ({candidate.mapped_stops.length})</summary>
        <ol className="list-decimal pl-5">{candidate.mapped_stops.map((stop) => <li key={stop.osm_id}>{stop.name} · {stop.latitude}, {stop.longitude} · {stop.role}</li>)}</ol>
      </details>}
      <p className="text-xs text-muted">Needs verification · {candidate.missing.join(' · ')}</p>
      <div className="flex flex-wrap gap-2">
        {!readOnly && <button type="button" className="btn-secondary btn-sm" disabled={!selection.length}
          onClick={() => { onApply(candidate.proposals.filter((item) => selection.includes(item.key))); setHidden(true); }}>Apply selected fields</button>}
        <button type="button" className="btn-ghost btn-sm" onClick={() => setHidden(true)}>Dismiss</button>
      </div>
    </div>
  );
}

export default function ResearchAutofill({ values, setValues, record, route = false }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const params = route ? { from:values.origin, to:values.destination } : { q:values.name };
  const searchable = route ? Boolean(params.from?.trim() || params.to?.trim()) : params.q?.trim().length >= 3;
  const search = async () => {
    setResult(null);
    setBusy(true);
    setError('');
    try {
      const response = await api.get(route ? '/admin/research/route-autofill' : '/admin/research/autofill', { params });
      setResult(response.data.data);
    } catch (err) {
      setError(parseError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-xl border p-3">
      <button type="button" className="btn-secondary" disabled={busy || !searchable} onClick={search}>{busy ? 'Searching evidence…' : 'Research & Autofill'}</button>
      <p className="text-xs text-muted">Search saved records and transportation sources. Select fields to apply, then edit or save the draft.</p>
      {error && <Alert tone="danger">{error}</Alert>}
      {result && <>
        {result.matches.length > 0 && <ul className="text-sm">{result.matches.map((item) => <li key={item.id}>
          Saved record #{item.id} · {item.name}
        </li>)}</ul>}
        {!result.matches.length && !result.candidates?.length && <p className="text-sm text-muted">No supported match. Information needs verification.</p>}
        {result.candidates?.map((candidate) => <Proposal key={candidate.key} candidate={candidate} record={record}
          onApply={(proposals) => setValues((previous) => applyProposals(previous, candidate, proposals, route))} />)}
      </>}
    </section>
  );
}

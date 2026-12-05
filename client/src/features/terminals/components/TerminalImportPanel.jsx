import { useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { invalidateTerminalData } from '@/shared/services/dataEvents';
import { useApi } from '@/shared/hooks/useApi';
import MapView from '@/shared/components/maps/MapView';
import { terminalMarker } from '../utils/terminalMarkers';
import { Alert } from '@/shared/components/ui/Alert';

export default function TerminalImportPanel({ vehicleTypes }) {
  const terminals = useApi('/admin/terminals', { map:'1' });
  const [busy,setBusy] = useState(false);
  const [result,setResult] = useState(null);
  const [error,setError] = useState(null);
  const [review,setReview] = useState(null);
  const [validation,setValidation] = useState(null);
  const operate = async (action) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const endpoints = { import:'/admin/terminals/import-research',validate:'/admin/terminals/validate-coordinates',publish:'/admin/terminals/publish-eligible',sync:'/admin/terminals/synchronize' };
      const response = await (action === 'validate' ? api.get(endpoints[action]) : api.post(endpoints[action]));
      setResult({ action,...response.data.data });
      const checked = ['validate','sync'].includes(action) ? response.data.data : (await api.get(endpoints.validate)).data.data;
      setValidation(checked);
      if (action === 'validate') invalidateTerminalData();
    } catch (failure) { setError(parseError(failure).message); }
    finally { setBusy(false); }
  };
  const inspect = async (kind) => {
    setReview(kind); setBusy(true); setError(null);
    try { setValidation((await api.get('/admin/terminals/validate-coordinates')).data.data); }
    catch (failure) { setError(parseError(failure).message); }
    finally { setBusy(false); }
  };
  const markers = (terminals.data || []).filter((row) => row.latitude != null && row.longitude != null).map((row) => terminalMarker(row,vehicleTypes));
  return <section className="card mb-6 space-y-4 p-4 sm:p-5" aria-labelledby="terminal-import-title">
    <h2 id="terminal-import-title" className="text-xl">Terminal Data Import &amp; Map Synchronization</h2>
    <p className="text-sm text-muted">Import the research dataset without replacing verified records. Publication requires supported coordinates, Naic and main-road evidence, known transport types, and resolved physical identity. Unknown operational status is labeled; inactive terminals remain hidden publicly. Bulk publication keeps verification unchanged and respects explicit unpublication.</p>
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary" disabled={busy} onClick={() => operate('import')}>Import Research Terminals</button>
      <button className="btn-secondary" disabled={busy} onClick={() => operate('validate')}>Validate Coordinates</button>
      <button className="btn-secondary" disabled={busy} onClick={() => operate('publish')}>Publish Eligible Terminals</button>
      <button className="btn-secondary" disabled={busy} onClick={() => operate('sync')}>Synchronize Map</button>
      <button className="btn-secondary" disabled={busy} onClick={() => inspect('missing')}>Review Missing Information</button>
      <button className="btn-secondary" disabled={busy} onClick={() => inspect('duplicates')}>Review Duplicate Terminals</button>
    </div>
    {busy && <p role="status">Processing terminal data…</p>}
    {error && <Alert tone="danger">{error}</Alert>}
    {result && <div role="status" className="rounded-xl bg-maroon-50 p-3 text-sm">
      {result.action === 'import' ? `Import complete: ${result.inserted} inserted, ${result.updated} updated, ${result.duplicates_skipped} duplicate / alias candidates held, ${result.unchanged} already processed. Audit run #${result.run_id}.`
        : result.action === 'publish' ? `Published ${result.published.length}; ${result.already_published.length} already published; ${result.excluded.length} excluded. Verification unchanged. Audit run #${result.run_id}.`
        : `${result.action === 'sync' ? 'Map synchronized' : 'Coordinates validated'}: ${result.total} records, ${result.eligible} publication-eligible, ${result.missing_coordinates} without coordinates.`}
    </div>}
    {validation && <details open={Boolean(review)}>
      <summary className="cursor-pointer font-semibold">{review === 'missing' ? 'Missing information' : review === 'duplicates' ? 'Possible duplicates and aliases — review before merging' : 'Publication validation results'}</summary>
      <ul className="mt-3 max-h-80 space-y-3 overflow-y-auto text-sm">
        {validation.records.filter((row) => review === 'missing' ? row.missing_fields.length : review === 'duplicates' ? row.duplicates.length : true).map((row) => <li key={row.id} className="border-t border-black/10 pt-2">
          <strong>#{row.id} {row.name}</strong> · {row.publication_status} · {row.verification_status}
          <p>{row.eligible ? 'Meets publication criteria' : row.reasons.join('; ')}</p>
          {row.geography && (
            <p className="text-xs text-muted">
              Boundary &amp; road check: {row.geography.inside_naic ? 'Inside Naic' : 'Outside Naic'} · Nearest road: {row.geography.nearest_main_road || 'N/A'} ({row.geography.road_distance_metres} m · {row.geography.frontage_assessment.replaceAll('_', ' ')})
            </p>
          )}
          {review === 'missing' && <p>Missing: {row.missing_fields.join(', ')}</p>}
          {review === 'duplicates' && row.duplicates.map((duplicate) => <p key={duplicate.id}>Possible match #{duplicate.id} {duplicate.name}: {duplicate.reasons.join('; ')}</p>)}
        </li>)}
        {review === 'duplicates' && validation.aliases.map((alias) => <li key={alias.research_key}><strong>{alias.claimed_name}</strong> → candidate #{alias.terminal_id}. {alias.evidence_json.notes}</li>)}
      </ul>
    </details>}
    <details open><summary className="cursor-pointer font-semibold">Admin terminal map ({markers.length} saved locations)</summary>
      <p className="my-2 text-xs text-muted">Includes unpublished research locations for administrator review. Possible aliases are evidence entries, not extra physical markers.</p>
      {terminals.error ? <Alert tone="danger">{terminals.error.message}</Alert> : <MapView markers={markers} height={380} />}
    </details>
  </section>;
}

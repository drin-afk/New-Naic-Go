import { useEffect, useState } from 'react';
import { useApi } from '@/shared/hooks/useApi';
import api, { parseError } from '@/shared/services/api';
import { Modal } from '@/shared/components/ui/Modal';

const labels = {
  terminals: 'Terminal records',
  terminals_with_coordinates: 'With coordinates',
  terminals_missing_coordinates: 'Missing coordinates',
  verified_terminals: 'Verified terminals',
  unverified_terminals: 'Unverified terminals',
  routes: 'Route records',
  routes_with_geometry: 'Validated geometries',
  routes_missing_destinations: 'Missing destinations',
  routes_with_documented_fares: 'Routes with verified fares',
  routes_missing_fares: 'Routes missing fares',
  outdated_or_unreviewed_matrices: 'Outdated / unreviewed matrices',
  records_needing_review: 'Research items needing review',
  duplicate_candidates: 'Potential duplicates',
};

const optional = (value) => (value === '' || value == null ? null : value);

function ResearchItem({ item, checked, onChange }) {
  const proposal = typeof item.proposal_json === 'string' ? JSON.parse(item.proposal_json) : item.proposal_json;
  return (
    <div className="border-t py-3 text-sm">
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={checked} onChange={onChange} />
        <span>
          {item.document_title || item.identity_key}
          <span className="block text-xs text-muted">{item.confidence} · {item.research_status}</span>
        </span>
      </label>
      <details className="mt-2">
        <summary className="cursor-pointer">Review proposed evidence</summary>
        {item.document_url && <a className="link break-all" href={item.document_url} target="_blank" rel="noreferrer">Source document</a>}
        <pre className="mt-2 whitespace-pre-wrap break-words rounded bg-warm p-2 text-xs">{JSON.stringify(proposal, null, 2)}</pre>
      </details>
    </div>
  );
}

function TariffEditor({ rule, sources, onClose, onSaved }) {
  const formula = typeof rule.formula_json === 'string' ? JSON.parse(rule.formula_json) : (rule.formula_json || {});
  const [v, set] = useState({
    ...rule,
    rounding: formula.rounding || '',
    discount_order: formula.discount_order || '',
    distance_rounding: formula.distance_rounding || '',
    special_trip_fare: formula.special_trip_fare != null ? String(formula.special_trip_fare) : '',
    stop_fares_text: formula.stop_fares ? JSON.stringify(formula.stop_fares, null, 2) : '',
    student: formula.discount_bps?.student != null ? String(formula.discount_bps.student / 100) : '',
    senior: formula.discount_bps?.senior != null ? String(formula.discount_bps.senior / 100) : '',
    pwd: formula.discount_bps?.pwd != null ? String(formula.discount_bps.pwd / 100) : '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ value: v[name] ?? '', onChange: (e) => set({ ...v, [name]: e.target.value }) });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const discounts = {};
      for (const k of ['student', 'senior', 'pwd']) {
        if (v[k] !== '') {
          if (!/^\d+(\.\d{1,2})?$/.test(v[k])) throw Error('Use a documented discount percentage.');
          const [a, b = ''] = v[k].split('.');
          discounts[k] = Number(a) * 100 + Number(b.padEnd(2, '0'));
        }
      }
      let parsedStopFares;
      if (v.stop_fares_text && v.stop_fares_text.trim()) {
        try {
          parsedStopFares = JSON.parse(v.stop_fares_text);
        } catch {
          throw Error('Stop-to-stop fare schedule must be valid JSON (e.g. {"1->2":"15.00"}).');
        }
      }
      const nextFormula = {
        rounding: v.rounding,
        discount_order: v.discount_order,
        distance_rounding: v.distance_rounding,
        discount_bps: discounts,
        ...(v.special_trip_fare ? { special_trip_fare: v.special_trip_fare } : {}),
        ...(parsedStopFares ? { stop_fares: parsedStopFares } : {}),
      };
      await api.put('/admin/research/rules/' + rule.id, {
        ...v,
        source_id: Number(v.source_id),
        base_fare: optional(v.base_fare),
        base_distance_km: optional(v.base_distance_km),
        additional_rate: optional(v.additional_rate),
        fixed_fare: optional(v.fixed_fare),
        rounding_increment: optional(v.rounding_increment),
        effective_from: v.effective_from || null,
        effective_until: v.effective_until || null,
        formula_json: nextFormula,
      });
      onSaved();
    } catch (err) {
      setError(err.response ? parseError(err).message : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="Review tariff evidence" onClose={busy ? undefined : onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">
          An announcement minimum is insufficient for verification. Select the complete official matrix, document each rule and confirm applicability separately for a route.
        </p>
        {error && <p role="alert" className="text-accent">{error}</p>}
        <label className="label">
          Source document
          <select className="input" {...field('source_id')}>
            {sources.map((s) => <option value={s.id} key={s.id}>{s.document_title} ({s.source_type})</option>)}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ['vehicle_class', 'Service classification'],
            ['base_fare', 'Base fare (PHP)'],
            ['base_distance_km', 'Base distance (km)'],
            ['additional_rate', 'Additional PHP per km'],
            ['fixed_fare', 'Fixed fare (PHP)'],
            ['special_trip_fare', 'Special-trip fare (PHP, optional)'],
            ['rounding_increment', 'Rounding increment (PHP)'],
            ['student', 'Student discount (%)'],
            ['senior', 'Senior discount (%)'],
            ['pwd', 'PWD discount (%)'],
          ].map(([k, label]) => (
            <label key={k} className="label">{label}<input className="input" {...field(k)} /></label>
          ))}
          <label className="label">
            Fare type
            <select className="input" {...field('fare_type')}>
              <option value="distance">Distance-based</option>
              <option value="fixed">Fixed / destination based</option>
            </select>
          </label>
          {['effective_from', 'effective_until'].map((k) => (
            <label key={k} className="label">
              {k === 'effective_from' ? 'Effective from' : 'Effective until (if replaced)'}
              <input type="date" className="input" {...field(k)} />
            </label>
          ))}
          <label className="label">Currency<input className="input" value="PHP" readOnly /></label>
          <label className="label">
            Rounding
            <select className="input" {...field('rounding')}>
              <option value="">Not documented</option>
              {['nearest_half_up', 'ceil', 'floor'].map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label className="label">
            Discount order
            <select className="input" {...field('discount_order')}>
              <option value="">Not documented</option>
              <option value="before_rounding">Before fare rounding</option>
              <option value="after_rounding">After regular fare rounding</option>
            </select>
          </label>
          <label className="label">
            Additional distance rounding
            <select className="input" {...field('distance_rounding')}>
              <option value="">Not documented</option>
              <option value="ceil_km">Each started kilometre</option>
              <option value="exact_metre">Exact documented metres</option>
            </select>
          </label>
          <label className="label">
            Verification
            <select className="input" {...field('verification_status')}>
              <option value="unverified">Unverified / needs review</option>
              <option value="verified">Verified complete official tariff</option>
              <option value="rejected">Rejected / needs correction</option>
            </select>
          </label>
        </div>
        <label className="label">
          Stop-to-stop / intermediate destination fare schedule JSON (optional)
          <textarea className="input font-mono text-xs" placeholder='{"1->2": "15.00", "to:Trece Martires": "35.00"}' {...field('stop_fares_text')} />
        </label>
        <label className="label">
          Provisions, conditions and review notes
          <textarea className="input" {...field('notes')} />
        </label>
        <button disabled={busy} className="btn-primary">Save tariff review</button>
      </form>
    </Modal>
  );
}

export default function ResearchPanel() {
  const data = useApi('/admin/research/completeness');
  const [filter, setFilter] = useState('pending');
  const queue = useApi('/admin/research/queue', { status: filter });
  const [selected, setSelected] = useState([]);
  const [run, setRun] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  // PDF Fare Matrix Extraction & OCR Review State
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfExtraction, setPdfExtraction] = useState(null);
  const [pdfDraft, setPdfDraft] = useState(null);
  const [pdfNotice, setPdfNotice] = useState('');

  const reload = () => { data.reload(); queue.reload(); };

  useEffect(() => {
    if (!run) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await api.get('/admin/research/runs/' + run);
        if (!alive) return;
        setProgress(r.data.data);
        if (r.data.data.status !== 'running') {
          setRun(null);
          reload();
        }
      } catch (e) {
        if (alive) {
          setError(parseError(e).message);
          setRun(null);
        }
      }
    };
    tick();
    const timer = setInterval(tick, 1500);
    return () => { alive = false; clearInterval(timer); };
  }, [run]);

  const start = async () => {
    setError('');
    try {
      const r = await api.post('/admin/research/run');
      setRun(r.data.data.id);
    } catch (e) {
      setError(parseError(e).message);
    }
  };

  const review = async (status) => {
    try {
      await api.post('/admin/research/review', { ids: selected, status });
      setSelected([]);
      reload();
    } catch (e) {
      setError(parseError(e).message);
    }
  };

  const register = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/research/sources', Object.fromEntries(new FormData(e.currentTarget)));
      e.target.reset();
      reload();
    } catch (e) {
      setError(parseError(e).message);
    }
  };

  const handlePdfUpload = async (e) => {
    e.preventDefault();
    setError('');
    setPdfNotice('');
    const formData = new FormData(e.currentTarget);
    const file = formData.get('pdf');
    if (!file || !file.size) {
      setError('Please choose an official PDF fare matrix or ordinance file.');
      return;
    }
    setPdfBusy(true);
    try {
      const r = await api.post('/admin/research/pdf-extract', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const ext = r.data.data;
      setPdfExtraction(ext);
      setPdfDraft({
        document_title: ext.original_name.replace(/\.pdf$/i, ''),
        document_url: '',
        organization: 'LTFRB / Sangguniang Bayan ng Naic',
        source_type: ext.candidates?.vehicle_class === 'naic_tricycle' ? 'ordinance_fulltext' : 'fare_matrix',
        vehicle_class: ext.candidates?.vehicle_class || 'traditional_jeepney',
        fare_type: ext.candidates?.fare_type || 'distance',
        base_fare: ext.candidates?.base_fare || '',
        base_distance_km: ext.candidates?.base_distance_km || '',
        additional_rate: ext.candidates?.additional_rate || '',
        fixed_fare: ext.candidates?.fixed_fare || '',
        rounding_increment: ext.candidates?.rounding_increment || '0.25',
        effective_from: ext.candidates?.effective_from || '',
        evidence_excerpt: ext.extracted_text || '',
        content_hash: ext.content_hash,
        extraction_method: ext.extraction_method,
        notes: `Extracted via ${ext.extraction_method} from ${ext.original_name} (SHA-256: ${ext.content_hash.slice(0, 16)}…). Pending administrator verification.`,
      });
    } catch (err) {
      setError(parseError(err).message);
    } finally {
      setPdfBusy(false);
    }
  };

  const savePdfDraftRule = async (e) => {
    e.preventDefault();
    if (!pdfDraft) return;
    setPdfBusy(true);
    setError('');
    try {
      const r = await api.post('/admin/research/pdf-draft-rule', pdfDraft);
      setPdfNotice(`Saved archived PDF source (#${r.data.data.source_id}) and draft tariff candidate (${r.data.data.rule_key}, status: unverified). Review and verify it in the tariff list before assigning to routes.`);
      setPdfExtraction(null);
      setPdfDraft(null);
      reload();
    } catch (err) {
      setError(parseError(err).message);
    } finally {
      setPdfBusy(false);
    }
  };

  const link = async (e) => {
    e.preventDefault();
    try {
      const b = Object.fromEntries(new FormData(e.currentTarget));
      const rule = data.data.rules.find((r) => r.id === Number(b.rule_id));
      await api.post('/admin/research/fare-links', {
        ...b,
        route_id: Number(b.route_id),
        rule_id: Number(b.rule_id),
        vehicle_class: rule?.vehicle_class,
        distance_metres: Number(b.distance_metres),
        service_type: b.service_type || 'standard',
      });
      e.target.reset();
      reload();
    } catch (e) {
      setError(parseError(e).message);
    }
  };

  return (
    <section className="card mb-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Transportation data completeness</h2>
        <button className="btn-primary" disabled={Boolean(run)} onClick={start}>
          {run ? 'Research in progress…' : 'Research & Fill Missing Data'}
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">
        Sources are retrieved with usage checks. Findings enter review; verified data, pins, fares and service authorization are never silently replaced.
      </p>
      {error && <p role="alert" className="mt-3 text-accent">{error}</p>}
      {pdfNotice && <p role="status" className="mt-3 rounded-lg bg-success/10 p-3 text-sm text-success">{pdfNotice}</p>}
      {data.error && <p className="mt-3 text-accent">{data.error.message}</p>}

      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries(labels).map(([k, label]) => (
          <div key={k} className="rounded-lg border p-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-xl font-bold">{data.data?.counts[k] ?? '—'}</dd>
          </div>
        ))}
      </dl>

      {progress && (
        <div role="status" className="mt-4 rounded-lg bg-warm p-3 text-sm">
          <p>
            Run #{progress.id}: {progress.status}. Sources checked: {progress.summary?.sources_checked || 0}; new tariff candidates: {progress.summary?.rules_created || 0}; new proposals: {progress.summary?.proposals_created || 0}.
          </p>
          {progress.summary?.steps?.map((s) => <p key={s.source}>{s.source}: {s.status}</p>)}
          {progress.summary?.errors?.length > 0 && (
            <p className="mt-2 text-warning-700">Some source operations were blocked or unavailable. Their limitations are retained for review.</p>
          )}
        </div>
      )}

      <details className="mt-5">
        <summary className="min-h-11 cursor-pointer font-semibold">Evidence sources and tariff candidates</summary>
        <ul className="mt-3 space-y-3 text-sm">
          {data.data?.sources.map((s) => (
            <li key={s.id}>
              {s.document_url ? (
                <a className="link" href={s.document_url} target="_blank" rel="noreferrer">{s.document_title}</a>
              ) : (
                <span className="font-semibold">{s.document_title}</span>
              )}
              <p>{s.retrieval_status} · {s.confidence}{s.extraction_method ? ` · ${s.extraction_method}` : ''}</p>
              <p className="text-xs text-muted">{s.verification_notes}</p>
            </li>
          ))}
        </ul>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {data.data?.rules.map((r) => (
            <div className="rounded-lg border p-3 text-sm" key={r.id}>
              <strong>{r.vehicle_class.replaceAll('_', ' ')}</strong>
              <p>
                {r.verification_status} · {r.base_fare ? `Documented candidate minimum PHP ${r.base_fare}; applicability unknown` : r.fixed_fare ? `Fixed PHP ${r.fixed_fare}` : 'Amounts not documented'}
              </p>
              <button className="btn-secondary mt-2" onClick={() => setEditing(r)}>Review tariff</button>
            </div>
          ))}
        </div>

        {/* 6.1 PDF Fare Matrix Extraction and OCR Review Workflow */}
        <div className="mt-5 space-y-3 rounded-lg border p-3">
          <h3>Upload official PDF fare matrix or ordinance (Text Extraction &amp; OCR Review)</h3>
          <p className="text-xs text-muted">
            Upload an official LTFRB fare matrix or Sangguniang Bayan ordinance PDF. The document is archived by SHA-256 hash, text/OCR extraction is performed, and detected fare fields are displayed for manual correction before saving as an unverified draft tariff rule.
          </p>
          <form onSubmit={handlePdfUpload} className="flex flex-wrap items-center gap-3">
            <input name="pdf" type="file" accept="application/pdf,.pdf" className="input max-w-md" aria-label="Official PDF document" required />
            <button disabled={pdfBusy} className="btn-secondary">
              {pdfBusy ? 'Extracting PDF…' : 'Extract PDF & Preview Candidates'}
            </button>
          </form>

          {pdfExtraction && pdfDraft && (
            <form onSubmit={savePdfDraftRule} className="mt-4 space-y-3 rounded-lg bg-warm p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>Reviewed PDF Extraction Preview ({pdfExtraction.original_name})</strong>
                <span className="text-xs text-muted">
                  Method: {pdfExtraction.extraction_method} · SHA-256: {pdfExtraction.content_hash.slice(0, 16)}…
                </span>
              </div>
              {pdfExtraction.requires_manual_transcription && (
                <p className="rounded bg-warning-50 p-2 text-xs text-warning-700">
                  Scanned image PDF detected ({pdfExtraction.embedded_images} embedded image stream(s)) and no local OCR text could be automatically extracted. Transcribe the exact provisions below before creating the draft rule.
                </p>
              )}
              {pdfExtraction.candidates?.table_rows?.length > 0 && (
                <div className="rounded border bg-white p-2 text-xs">
                  <p className="font-semibold">Detected fare table rows ({pdfExtraction.candidates.table_rows.length}):</p>
                  <ul className="mt-1 max-h-32 overflow-y-auto space-y-0.5 font-mono">
                    {pdfExtraction.candidates.table_rows.map((row, idx) => (
                      <li key={idx}>
                        {row.kind === 'distance_row'
                          ? `${row.distance_km} km → Regular PHP ${row.regular_fare}${row.discounted_fare ? ` / Discounted PHP ${row.discounted_fare}` : ''}`
                          : `${row.label} → PHP ${row.regular_fare}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="label">
                  Document title
                  <input className="input" value={pdfDraft.document_title} onChange={(e) => setPdfDraft({ ...pdfDraft, document_title: e.target.value })} required />
                </label>
                <label className="label">
                  Document type
                  <select className="input" value={pdfDraft.source_type} onChange={(e) => setPdfDraft({ ...pdfDraft, source_type: e.target.value })}>
                    <option value="fare_matrix">Complete fare matrix</option>
                    <option value="ordinance_fulltext">Full ordinance text</option>
                  </select>
                </label>
                <label className="label">
                  Issuing organization
                  <input className="input" value={pdfDraft.organization} onChange={(e) => setPdfDraft({ ...pdfDraft, organization: e.target.value })} />
                </label>
                <label className="label">
                  Official HTTPS URL (optional if local PDF)
                  <input type="url" className="input" placeholder="https://ltfrb.gov.ph/..." value={pdfDraft.document_url} onChange={(e) => setPdfDraft({ ...pdfDraft, document_url: e.target.value })} />
                </label>
                <label className="label">
                  Service classification
                  <input className="input" value={pdfDraft.vehicle_class} onChange={(e) => setPdfDraft({ ...pdfDraft, vehicle_class: e.target.value })} required />
                </label>
                <label className="label">
                  Fare type
                  <select className="input" value={pdfDraft.fare_type} onChange={(e) => setPdfDraft({ ...pdfDraft, fare_type: e.target.value })}>
                    <option value="distance">Distance-based</option>
                    <option value="fixed">Fixed</option>
                  </select>
                </label>
                <label className="label">
                  Candidate base fare (PHP)
                  <input className="input" value={pdfDraft.base_fare} onChange={(e) => setPdfDraft({ ...pdfDraft, base_fare: e.target.value })} />
                </label>
                <label className="label">
                  Candidate base distance (km)
                  <input className="input" value={pdfDraft.base_distance_km} onChange={(e) => setPdfDraft({ ...pdfDraft, base_distance_km: e.target.value })} />
                </label>
                <label className="label">
                  Candidate additional rate per km (PHP)
                  <input className="input" value={pdfDraft.additional_rate} onChange={(e) => setPdfDraft({ ...pdfDraft, additional_rate: e.target.value })} />
                </label>
                <label className="label">
                  Candidate effective date
                  <input type="date" className="input" value={pdfDraft.effective_from} onChange={(e) => setPdfDraft({ ...pdfDraft, effective_from: e.target.value })} />
                </label>
              </div>
              <label className="label">
                Extracted text / reviewed provisions excerpt (min 15 chars)
                <textarea className="input font-mono text-xs" rows={4} minLength={15} value={pdfDraft.evidence_excerpt} onChange={(e) => setPdfDraft({ ...pdfDraft, evidence_excerpt: e.target.value })} required />
              </label>
              <div className="flex flex-wrap gap-2">
                <button disabled={pdfBusy} className="btn-primary">Convert to Draft Tariff Rule (Unverified)</button>
                <button type="button" className="btn-ghost" onClick={() => { setPdfExtraction(null); setPdfDraft(null); }}>Cancel</button>
              </div>
            </form>
          )}
        </div>

        <form onSubmit={register} className="mt-5 space-y-3 rounded-lg border p-3">
          <h3>Register a reviewed official full document</h3>
          <input name="document_title" className="input" aria-label="Document title" placeholder="Document title" required />
          <input name="document_url" type="url" className="input" aria-label="Official document URL" placeholder="Official HTTPS document URL" required />
          <select name="source_type" className="input" aria-label="Document type">
            <option value="fare_matrix">Complete fare matrix</option>
            <option value="ordinance_fulltext">Full ordinance text</option>
          </select>
          <textarea name="evidence_excerpt" className="input" aria-label="Page and extraction evidence" placeholder="Page reference and exact provisions reviewed" minLength={20} required />
          <button className="btn-secondary">Register reviewed document</button>
        </form>

        <form onSubmit={link} className="mt-5 space-y-3 rounded-lg border p-3">
          <h3>Approve route-specific tariff applicability</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <select name="route_id" className="input" aria-label="Tariff route" required>
              <option value="">Select route</option>
              {data.data?.routes.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}
            </select>
            <select name="rule_id" className="input" aria-label="Verified tariff" required>
              <option value="">Select a verified tariff</option>
              {data.data?.rules.filter((r) => r.verification_status === 'verified').map((r) => <option key={r.id} value={r.id}>{r.vehicle_class}</option>)}
            </select>
            <input name="distance_metres" type="number" step="1" min="0" className="input" aria-label="Validated fare distance in metres" placeholder="Validated fare distance in metres" required />
            <select name="service_type" className="input" aria-label="Service type">
              <option value="standard">Standard service</option>
              <option value="shared">Shared tricycle ride</option>
              <option value="special">Special / private tricycle trip</option>
            </select>
          </div>
          <textarea name="distance_evidence" className="input" minLength={10} aria-label="Fare distance evidence" placeholder="Fare-distance evidence (not automatically the driving path distance)" required />
          <textarea name="applicability_evidence" className="input" minLength={20} aria-label="Route class applicability evidence" placeholder="Evidence this exact route/service class uses this tariff" required />
          <button className="btn-secondary">Approve documented applicability</button>
        </form>
      </details>

      <details className="mt-5">
        <summary className="min-h-11 cursor-pointer font-semibold">Research review queue</summary>
        <select className="input my-3 sm:w-60" aria-label="Research review status" value={filter} onChange={(e) => { setFilter(e.target.value); setSelected([]); }}>
          {['pending', 'reviewed', 'rejected'].map((s) => <option key={s}>{s}</option>)}
        </select>
        {queue.data?.map((q) => (
          <ResearchItem
            key={q.id}
            item={q}
            checked={selected.includes(q.id)}
            onChange={(e) => setSelected(e.target.checked ? [...selected, q.id].slice(0, 100) : selected.filter((id) => id !== q.id))}
          />
        ))}
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={!selected.length} onClick={() => review('reviewed')}>Mark evidence reviewed</button>
          <button className="btn-secondary" disabled={!selected.length} onClick={() => review('rejected')}>Reject selected evidence</button>
        </div>
        <p className="mt-2 text-xs text-muted">Bulk review does not verify a terminal or approve a fare.</p>
      </details>

      {editing && <TariffEditor rule={editing} sources={data.data.sources} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </section>
  );
}

import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchSelect } from '@/shared/components/ui/SearchSelect';
import PublicationConfirmation from './PublicationConfirmation';
import { usePublicationReview } from '@/shared/hooks/usePublicationReview';
import { Pencil, Plus, Search } from 'lucide-react';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useForm } from '@/shared/hooks/useForm';
import { useToast } from '@/shared/context/ToastContext';
import { Checkbox } from '@/shared/components/ui/Checkbox';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Input } from '@/shared/components/ui/Input';
import { Loading } from '@/shared/components/ui/Loading';
import { Modal } from '@/shared/components/ui/Modal';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { Pagination } from '@/shared/components/ui/Pagination';
import { Select } from '@/shared/components/ui/Select';
import { Spinner } from '@/shared/components/ui/Spinner';
import { Table } from '@/shared/components/ui/Table';
import { Textarea } from '@/shared/components/ui/Textarea';

/** Render a list of field definitions bound to a useForm() instance. */
export function FormFields({ fields, form }) {
  const { values, set, errors, setValues } = form;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.filter((f) => !f.hidden?.(values)).map((f) => {
        const change = f.reset ? (event) => setValues(v => ({ ...v,[f.name]:event.target.value,...Object.fromEntries(f.reset.map(key => [key,''])) })) : set(f.name);
        const common = { label: f.label, error: errors[f.name], required: f.required, disabled: f.disabled, hint: f.hint, className: f.span === 2 ? 'sm:col-span-2' : '' };
        if (f.type === 'search' || (f.type === 'select' && f.options.length > 8)) return <SearchSelect key={f.name} {...common} value={values[f.name] ?? ''} onChange={change} options={f.options} />;
        if (f.type === 'select') {
          return (
            <Select key={f.name} {...common} value={values[f.name] ?? ''} onChange={change}>
              {f.placeholder !== false && <option value="">{f.placeholder || 'Select…'}</option>}
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          );
        }
        if (f.type === 'textarea') return <Textarea key={f.name} {...common} value={values[f.name] ?? ''} onChange={set(f.name)} maxLength={f.maxLength} rows={f.rows || 3} />;
        if (f.type === 'checkbox') return <div key={f.name} className={`${common.className} self-end`}><Checkbox label={f.label} checked={Boolean(values[f.name])} onChange={set(f.name)} error={errors[f.name]} /></div>;
        if (f.type === 'multicheck') {
          const cur = values[f.name] || [];
          return (
            <fieldset key={f.name} className={common.className}>
              <legend className="label">{f.label}</legend>
              <div className="flex flex-wrap gap-3">
                {f.options.map((o) => (
                  <label key={o.value} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="rounded text-brand" checked={cur.includes(o.value)}
                      onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.checked ? [...cur, o.value] : cur.filter((x) => x !== o.value) }))} />
                    {o.label}
                  </label>
                ))}
              </div>
              {errors[f.name] && <p className="mt-1 text-xs text-accent">{errors[f.name]}</p>}
            </fieldset>
          );
        }
        return <Input key={f.name} {...common} type={f.type || 'text'} step={f.step} min={f.min} max={f.max} maxLength={f.maxLength} value={values[f.name] ?? ''} onChange={set(f.name)} placeholder={f.placeholder} />;
      })}
    </div>
  );
}

/** Convert '' to null and numeric strings to numbers for selected keys. */
export function cleanPayload(values, numeric = []) {
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === '') out[k] = null;
    else if (numeric.includes(k) && v !== null && v !== undefined) out[k] = Number(v);
    else out[k] = v;
  }
  return out;
}

function EditorModal({ title, fields, initial, onClose, onSubmit, renderFormDetails, publication }) {
  const form = useForm(initial);
  usePublicationReview(form.values,form.setValues);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const saving = useRef(false);
  const definitions = typeof fields === 'function' ? fields(form.values) : fields;
  const missingChoices = definitions.filter(f => f.required && !f.hidden?.(form.values)
    && (f.type === 'search' || (f.type === 'select' && f.options.length > 8))
    && !f.options.some(option => String(option.value) === String(form.values[f.name])));
  const close = () => {
    if (saving.current) return;
    if (JSON.stringify(form.values) !== JSON.stringify(initial) && !window.confirm('Discard your unsaved changes?')) return;
    onClose();
  };
  const submit = async (e) => {
    e.preventDefault();
    if (saving.current) return;
    if (e.nativeEvent.submitter?.value !== 'draft' && missingChoices.length) {
      setError('Choose a suggested value for each required search field.');
      return;
    }
    saving.current = true;
    setBusy(true); setError(null);
    try { await onSubmit({ ...form.values, ...(publication ? { publication_action:e.nativeEvent.submitter?.value || 'draft' } : {}) }); }
    catch (err) { const p = parseError(err); form.setErrors(p.fieldErrors || {}); setError(p.message); toast.error(p.message); }
    finally { saving.current = false; setBusy(false); }
  };
  return (
    <Modal open onClose={close} title={title} size="lg"
      footer={<><button className="btn-ghost" onClick={close} disabled={busy}>Cancel</button>
        {publication && <button className="btn-secondary" form="rm-form" value="draft" disabled={busy}>Save as Draft</button>}
        <button className="btn-primary" form="rm-form" value={publication ? 'publish' : 'save'} disabled={busy || missingChoices.length > 0 || (publication && !form.values.accuracy_confirmed)}>{busy && <Spinner className="h-4 w-4 text-white" />} {publication ? 'Save and Publish' : 'Save'}</button></>}>
      <form id="rm-form" onSubmit={submit} noValidate>
        {error && <p className="mb-4 rounded-lg bg-accent-50 px-3 py-2 text-sm text-brand-700" role="alert">{error}</p>}
        <fieldset disabled={busy}><legend className="mb-3 font-bold">Basic Information</legend><FormFields fields={definitions.filter(f => !f.additional && !f.advanced)} form={form} /></fieldset>
        {missingChoices.length > 0 && <p className="mt-3 text-sm text-slate-600">Choose a suggested value for: {missingChoices.map(f => f.label).join(', ')}.</p>}
        {renderFormDetails?.(form)}
        {definitions.some(f => f.additional) && <details className="my-5 rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Additional Information (optional)</summary><div className="mt-4"><FormFields fields={definitions.filter(f => f.additional)} form={form} /></div></details>}
        {definitions.some(f => f.advanced) && <details className="my-5 rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Advanced settings</summary><div className="mt-4"><FormFields fields={definitions.filter(f => f.advanced)} form={form} /></div></details>}
        {publication && <div className="mt-5"><PublicationConfirmation checked={form.values.accuracy_confirmed} onChange={v => form.setValues(x => ({ ...x,accuracy_confirmed:v }))} error={form.errors.accuracy_confirmed} disabled={busy} /></div>}
      </form>
    </Modal>
  );
}

export default function ResourceManager({
  title, subtitle, endpoint, columns, filters = [], searchPlaceholder = 'Search…', fields, emptyForm, toForm, toPayload = (v) => v,
  rowActions, canCreate = true, canEdit = true, createLabel = 'Add new', notice, entityName = 'record',
  renderEditor, renderFormDetails, publication = false,
}) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const dq = useDebounce(q, 300);
  const [filterValues, setFilterValues] = useState({});
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi(endpoint, { q: dq || undefined, page, ...filterValues });
  const [editing, setEditing] = useState(null); // null | 'new' | row
  const [searchParams,setSearchParams] = useSearchParams();
  // Dashboard quick actions open the existing editor rather than another screen.
  const allowCreate = typeof canCreate === 'function' ? canCreate(data || []) : canCreate;
  const quickCreate = searchParams.get('action') === 'new' && allowCreate;
  const editId=endpoint==='/admin/terminals' && canEdit && /^\d+$/.test(searchParams.get('edit') || '')?Number(searchParams.get('edit')):null;
  const linkedRecord=useApi(endpoint,{ map:'1' },{ skip:!editId });
  const target = editing || (quickCreate ? 'new' : editId ? linkedRecord.data?.find(row=>row.id===editId) : null);
  const closeEditor = () => { setEditing(null); if (quickCreate || editId) { const next=new URLSearchParams(searchParams);next.delete('action');next.delete('edit');setSearchParams(next,{ replace:true }); } };

  const save = async (values) => {
    const payload = toPayload(values);
    if (target === 'new') await api.post(endpoint, payload);
    else await api.put(`${endpoint}/${target.id}`, payload);
    toast.success(`${entityName[0].toUpperCase()}${entityName.slice(1)} saved.`);
    closeEditor();
    reload();
  };

  const allColumns = [...columns];
  if (canEdit || rowActions) {
    allColumns.push({
      key: '_actions', label: 'Actions', className: 'text-right w-[1%]',
      render: (row) => (
        <div className="flex min-w-[200px] flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          {rowActions?.(row, reload)}
          {canEdit && <button className="btn-secondary btn-sm" onClick={() => setEditing(row)} aria-label={`Edit ${entityName}`}><Pencil className="h-3.5 w-3.5" /> Edit</button>}
        </div>
      ),
    });
  }

  return (
    <div>
      <PageHeader title={title} subtitle={subtitle} actions={allowCreate && !loading && <button className="btn-primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> {createLabel}</button>} />
      {notice}
      {editId && linkedRecord.error && <ErrorState error={linkedRecord.error} onRetry={linkedRecord.reload}/>}
      <div className="card mb-4 flex flex-col gap-3 p-4 xl:flex-row xl:flex-wrap xl:items-center">
        <div className="relative flex-1 xl:basis-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder={searchPlaceholder} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search" />
        </div>
        {filters.map((f) => (
          <select key={f.name} className="input xl:w-48" value={filterValues[f.name] || ''} aria-label={f.label}
            onChange={(e) => { setFilterValues((x) => ({ ...x, [f.name]: e.target.value || undefined })); setPage(1); }}>
            <option value="">{f.label}: all</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ))}
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <>
          <div aria-busy={loading}><Table rows={data || []} columns={allColumns} label={title} /></div>
          <Pagination meta={meta} onPage={setPage} />
        </>
      )}
      {target && (renderEditor ? renderEditor({
        initial: target === 'new' ? emptyForm : toForm(target),
        record: target === 'new' ? null : target,
        onClose: closeEditor,
        onSubmit: save,
      }) : (
        <EditorModal
          title={target === 'new' ? `${createLabel}` : `Edit ${entityName}`}
          fields={fields}
          renderFormDetails={renderFormDetails}
          initial={target === 'new' ? emptyForm : toForm(target)}
          onClose={closeEditor}
          onSubmit={save}
          publication={publication}
        />
      ))}
    </div>
  );
}

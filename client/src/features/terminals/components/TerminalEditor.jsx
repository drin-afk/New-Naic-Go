import { useCallback, useId, useRef, useState } from 'react';
import { useApi } from '@/shared/hooks/useApi';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useForm } from '@/shared/hooks/useForm';

import api, { parseError } from '@/shared/services/api';
import { Modal } from '@/shared/components/ui/Modal';
import { Alert } from '@/shared/components/ui/Alert';
import { Input } from '@/shared/components/ui/Input';
import { Select } from '@/shared/components/ui/Select';
import { Textarea } from '@/shared/components/ui/Textarea';

import { OPERATING_DAYS, hasCoordinates } from '../utils/terminalForm';
import TerminalLocationPicker from './TerminalLocationPicker';
import AddressSearch from './AddressSearch';

export default function TerminalEditor({ initial, record, vehicleTypes, barangays, operators = [], geocodingAvailable = false, onClose, onSubmit }) {
  const { values,setValues,errors,setErrors } = useForm({ ...initial,accuracy_confirmed:false });

  const [busy,setBusy] = useState(false), [error,setError] = useState(null), [locationMessage,setLocationMessage] = useState('');
  const [detectedArea,setDetectedArea] = useState({ municipality:'Naic', province:'Cavite' });
  const saving = useRef(false), locationRequest=useRef(0);
  const formId=useId(), barangaysId=useId();
  const queryKey=JSON.stringify({ name:values.name.trim(), ...(hasCoordinates(values.latitude,values.longitude)?{ latitude:values.latitude,longitude:values.longitude }:{}), ...(record?{ exclude_id:record.id }:{}) });
  const debounced=useDebounce(queryKey,350);
  const canCheck=values.name.trim().length>=3 || hasCoordinates(values.latitude,values.longitude);
  const duplicates=useApi('/admin/terminals/duplicates',JSON.parse(debounced),{ skip:!canCheck });
  const checking=canCheck && (queryKey!==debounced || duplicates.loading);
  const matches=duplicates.data?.matches || [], exact=matches.some(m=>m.exact_name);
  const outside=!checking && duplicates.data?.inside_naic===false;
  const change=(name,value)=> { setValues(v=>({ ...v,[name]:value,accuracy_confirmed:false,...(['name','latitude','longitude'].includes(name)?{ duplicates_confirmed:false }:{}) }));setErrors(e=>({ ...e,[name]:undefined })); };
  const field=name=>({ value:values[name],error:errors[name],onChange:e=>change(name,e.target.value),disabled:busy });
  const selectLocation=useCallback(async (latitude,longitude,opts={})=> {
    const id=++locationRequest.current;
    setValues(v=>({ ...v,latitude,longitude,duplicates_confirmed:false,accuracy_confirmed:false }));
    setErrors(e=>({ ...e,latitude:undefined,longitude:undefined }));
    if (!geocodingAvailable || opts.skipReverse) return;
    setLocationMessage('Looking up location details for the selected pin…');
    try {
      const response=await api.get('/admin/locations/reverse',{ params:{ latitude,longitude } });
      if (id!==locationRequest.current || saving.current) return;
      const found=response.data.data[0];
      if(found) {
        setValues(v=>({ ...v,
          address:found.address || v.address || '',
          barangay:found.barangay || v.barangay || '',
          research:{ ...v.research, road_name:found.road_name || v.research?.road_name || '', landmark:found.landmark || v.research?.landmark || '' } }));
        setDetectedArea({ municipality:found.municipality || 'Naic', province:found.province || 'Cavite' });
      }
      setLocationMessage(found?'Location details populated automatically. Review below or drag the pin to fine-tune.':'No street address returned; you may enter details manually.');
    } catch(failure) { if(id===locationRequest.current)setLocationMessage(parseError(failure).message); }
  },[setValues,setErrors,geocodingAvailable]);
  const close=()=> { if(saving.current)return; if(JSON.stringify({ ...values,accuracy_confirmed:undefined })!==JSON.stringify({ ...initial,accuracy_confirmed:undefined }) && !window.confirm('Discard your unsaved terminal changes?'))return;onClose(); };
  const submit=async event=> {
    event.preventDefault(); if(saving.current || checking || exact || outside)return;
    const action=values.status==='active'?'publish':'inactive';
    const local={};
    if(!values.vehicle_type_ids.length)local.vehicle_type_ids='Select at least one transportation type.';
    if(action==='publish' && !hasCoordinates(values.latitude,values.longitude))local.latitude='Select the terminal location on the map.';
    if(matches.length && !values.duplicates_confirmed)local.duplicates_confirmed='Confirm this is a separate terminal.';
    if(Object.keys(local).length){setErrors(local);return;}
    saving.current=true;setBusy(true);setError(null);locationRequest.current++;
    try { await onSubmit({ ...values,publication_action:action }); }
    catch(failure){const p=parseError(failure);setErrors(p.fieldErrors);setError(p.message);if(p.status===409)duplicates.reload();}
    finally{saving.current=false;setBusy(false);}
  };
  const blocked=busy || checking || exact || outside;
  return <Modal open onClose={close} title={record?'Edit terminal':'Add terminal'} size="xl" footer={<>
    <button type="button" className="btn-ghost" onClick={close} disabled={busy}>Cancel</button>
    <button type="submit" form={formId} value="publish" className="btn-primary" disabled={blocked}>{busy?'Saving…':'Save Terminal'}</button>
  </>}>
    <form id={formId} onSubmit={submit} className="space-y-5">
      {error && <Alert tone="danger">{error}</Alert>}
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 font-bold">Basic Information</legend>
        <Input label="Terminal name" required minLength={3} maxLength={150} {...field('name')} />
        <Input label="Address or location (optional)" maxLength={255} {...field('address')} />
        <fieldset className="sm:col-span-2"><legend className="label">Transportation type *</legend><div className="flex flex-wrap gap-4">{vehicleTypes.map(t=><label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values.vehicle_type_ids.includes(t.id)} onChange={e=>change('vehicle_type_ids',e.target.checked?[...values.vehicle_type_ids,t.id]:values.vehicle_type_ids.filter(id=>id!==t.id))} />{t.name}</label>)}</div>{errors.vehicle_type_ids && <p role="alert" className="text-sm text-accent">{errors.vehicle_type_ids}</p>}</fieldset>
      </fieldset>
      <AddressSearch geocodingAvailable={geocodingAvailable} disabled={busy} onSelect={r=> {
        if(r.address || r.barangay || r.road_name || r.landmark) {
          setValues(v=>({ ...v, address:r.address || v.address, barangay:r.barangay || v.barangay,
            research:{ ...v.research, road_name:r.road_name || v.research?.road_name || '', landmark:r.landmark || v.research?.landmark || '' } }));
        }
        if(r.municipality || r.province) setDetectedArea({ municipality:r.municipality || 'Naic', province:r.province || 'Cavite' });
        selectLocation(r.latitude,r.longitude,{ skipReverse:Boolean(r.address && (r.barangay || r.road_name)) });
      }} />
      <TerminalLocationPicker vehicleType={vehicleTypes.find(t=>t.id===values.vehicle_type_ids[0])?.code || 'bus'} latitude={values.latitude} longitude={values.longitude} onChange={selectLocation} disabled={busy} />
      {locationMessage && <p role="status" className="text-xs text-muted">{locationMessage}</p>}
      {errors.latitude && <Alert tone="danger">{errors.latitude}</Alert>}
      {outside && <Alert tone="danger">Choose a terminal location inside Naic.</Alert>}
      <section className="rounded-xl border border-black/10 bg-warm/60 p-4" aria-label="Detected location details">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Location Details (auto-populated from pin, editable)</h3>
          <span className="text-xs text-muted">
            {hasCoordinates(values.latitude,values.longitude) ? `${Number(values.latitude).toFixed(6)}, ${Number(values.longitude).toFixed(6)} · ` : ''}
            {detectedArea.municipality || 'Naic'}, {detectedArea.province || 'Cavite'}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Barangay (optional)" list={barangaysId} maxLength={100} {...field('barangay')} /><datalist id={barangaysId}>{barangays.map(b=><option key={b} value={b}/>)}</datalist>
          <Input label="Road or street (optional)" maxLength={150} value={values.research?.road_name || ''} disabled={busy} onChange={e=>setValues(v=>({...v,research:{...v.research,road_name:e.target.value}}))}/>
          <Input label="Nearby landmark (optional)" maxLength={255} value={values.research?.landmark || ''} disabled={busy} onChange={e=>setValues(v=>({...v,research:{...v.research,landmark:e.target.value}}))}/>
        </div>
      </section>
      {duplicates.error && <Alert tone="warning">The duplicate check is unavailable. Saving will check again on the server. <button type="button" className="link" onClick={duplicates.reload}>Retry</button></Alert>}
      {!checking && matches.length>0 && <Alert tone={exact?'danger':'warning'} title={exact?'Terminal already exists':'Similar or nearby terminals'}><ul>{matches.map(m=><li key={m.id} className="mt-2 text-sm"><strong>{m.name}</strong> · {m.address}</li>)}</ul>{exact?<p>Edit the existing terminal instead.</p>:<label className="mt-3 flex gap-2 text-sm"><input type="checkbox" checked={values.duplicates_confirmed} onChange={e=>change('duplicates_confirmed',e.target.checked)} />I reviewed these records. This is a separate terminal.</label>}</Alert>}
      {errors.duplicates_confirmed && <p role="alert" className="text-sm text-accent">{errors.duplicates_confirmed}</p>}
      <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Additional Information (optional)</summary><div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Input label="Association name" maxLength={150} {...field('association_name')} />
        <Select label="Operational status" {...field('status')}><option value="active">Active</option><option value="inactive">Inactive</option></Select>
        <Input label="Public contact information" maxLength={500} {...field('contact_info')} />
        <Select label="Operating hours" {...field('hours_mode')}><option value="unknown">Add later</option><option value="text">Enter a description</option><option value="schedule">Set days and times</option></Select>
        {values.hours_mode==='text' && <Input label="Hours description" maxLength={120} {...field('operating_hours')} />}
        {values.hours_mode==='schedule' && <div className="space-y-3 sm:col-span-2"><div className="flex flex-wrap gap-3">{OPERATING_DAYS.map(([d,l])=><label key={d} className="flex gap-1 text-sm"><input type="checkbox" checked={values.days.includes(d)} onChange={e=>change('days',e.target.checked?[...values.days,d]:values.days.filter(x=>x!==d))}/>{l}</label>)}</div><label className="flex gap-2 text-sm"><input type="checkbox" checked={values.is_24_hours} onChange={e=>change('is_24_hours',e.target.checked)}/>Open 24 hours</label>{!values.is_24_hours && <div className="grid grid-cols-2 gap-3"><Input label="Opening time" type="time" {...field('opens')}/><Input label="Closing time" type="time" {...field('closes')}/></div>}{errors.operating_schedule && <p role="alert">{errors.operating_schedule}</p>}</div>}
        <Textarea label="Description or remarks" maxLength={3000} className="sm:col-span-2" {...field('description')} />
      </div></details>
      <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Coordinates (optional)</summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><Input label="Latitude" type="number" step="any" {...field('latitude')}/><Input label="Longitude" type="number" step="any" {...field('longitude')}/></div></details>
    </form>
  </Modal>;
}

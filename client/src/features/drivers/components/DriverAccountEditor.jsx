import { useRef, useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { useForm } from '@/shared/hooks/useForm';
import { useToast } from '@/shared/context/ToastContext';
import { Modal } from '@/shared/components/ui/Modal';
import { Input } from '@/shared/components/ui/Input';
import { Select } from '@/shared/components/ui/Select';
import { SearchSelect } from '@/shared/components/ui/SearchSelect';
import { Alert } from '@/shared/components/ui/Alert';
import { strongPassword, PASSWORD_HINT } from '@/features/auth/utils/registration';

export default function DriverAccountEditor({ driver,options,onClose,onSaved }) {
  const initial={ full_name:driver?.full_name || '',username:driver?.username || '',password:'',email:driver?.email || '',contact_number:driver?.contact_number || '',vehicle_type_id:driver?.vehicle_type_id || '',vehicle_id:'',route_id:'',terminal_id:'' };
  const { values,set,errors,setErrors,setValues }=useForm(initial),toast=useToast(),saving=useRef(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const type=options.vehicleTypes.find(t=>String(t.id)===String(values.vehicle_type_id))?.code;
  const close=()=>{if(saving.current)return;if(JSON.stringify(values)!==JSON.stringify(initial) && !window.confirm('Discard your unsaved driver details?'))return;onClose();};
  const submit=async e=> {
    e.preventDefault();if(saving.current)return;
    if(!driver && !strongPassword(values.password))return setErrors({password:PASSWORD_HINT});
    saving.current=true;setBusy(true);setError('');
    const payload={ ...values,vehicle_type_id:Number(values.vehicle_type_id),vehicle_id:values.vehicle_id?Number(values.vehicle_id):null,route_id:values.route_id?Number(values.route_id):null,terminal_id:values.terminal_id?Number(values.terminal_id):null };
    if(driver){delete payload.password;delete payload.username;}
    try{if(driver)await api.put(`/admin/drivers/${driver.id}`,payload);else await api.post('/admin/drivers',payload);toast.success(driver?'Driver updated.':'Driver account created and approved.');onSaved();}
    catch(e){const p=parseError(e);setErrors(p.fieldErrors || {});setError(p.message);}
    finally{saving.current=false;setBusy(false);}
  };
  return <Modal open onClose={close} title={driver?'Edit driver':'Add driver'} size="lg" footer={<><button type="button" className="btn-ghost" disabled={busy} onClick={close}>Cancel</button><button form="driver-account-form" className="btn-primary" disabled={busy}>{busy?'Saving…':driver?'Save driver':'Create driver'}</button></>}>
    <form id="driver-account-form" onSubmit={submit} className="space-y-5">
      {error && <Alert tone="danger">{error}</Alert>}
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 font-bold">Basic Information</legend>
        <Input label="Driver name" required value={values.full_name} onChange={set('full_name')} error={errors.full_name} maxLength={120}/>
        <Select label="Transportation type" required value={values.vehicle_type_id} error={errors.vehicle_type_id} onChange={e=>setValues(v=>({ ...v,vehicle_type_id:e.target.value,vehicle_id:'',route_id:'',terminal_id:'' }))}><option value="">Select…</option>{options.vehicleTypes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        {!driver && <><Input label="Username" required autoComplete="off" minLength={3} maxLength={40} value={values.username} onChange={set('username')} error={errors.username}/><Input label="Password" required type="password" autoComplete="new-password" minLength={8} value={values.password} onChange={set('password')} error={errors.password} hint={PASSWORD_HINT}/></>}
      </fieldset>
      {!driver && <fieldset disabled={busy} className="space-y-3"><legend className="mb-2 font-semibold">Assignment (optional)</legend><p className="text-sm text-muted">Assign a vehicle now, or add it later from Drivers → Assign vehicle.</p>
        <SearchSelect label="Vehicle" value={values.vehicle_id} onChange={set('vehicle_id')} options={options.vehicles.filter(v=>v.status==='active' && v.vehicle_type===type).map(v=>({ value:v.id,label:v.identifier }))}/>
        {values.vehicle_id && <div className="grid gap-3 sm:grid-cols-2"><SearchSelect label="Route (optional)" value={values.route_id} onChange={set('route_id')} options={options.routes.filter(r=>r.vehicle_type===type).map(r=>({ value:r.id,label:r.name }))}/><SearchSelect label="Terminal (optional)" value={values.terminal_id} onChange={set('terminal_id')} options={options.terminals.map(t=>({ value:t.id,label:t.name }))}/></div>}
      </fieldset>}
      <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Additional Information (optional)</summary><fieldset disabled={busy} className="mt-4 grid gap-4 sm:grid-cols-2"><Input label="Email address (optional)" type="email" value={values.email} onChange={set('email')} error={errors.email} hint="Used for password recovery if supplied."/><Input label="Contact number (optional)" value={values.contact_number} onChange={set('contact_number')} error={errors.contact_number} maxLength={20}/></fieldset></details>
      {!driver && <p className="text-sm text-muted">Your municipal administrator account is recorded as the creator and reviewer. Driver self-registration still requires administrator approval.</p>}
    </form>
  </Modal>;
}

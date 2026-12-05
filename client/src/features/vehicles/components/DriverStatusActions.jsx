import { useRef, useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { useToast } from '@/shared/context/ToastContext';
export default function DriverStatusActions({ vehicleId,onSaved }) {
  const toast=useToast(),saving=useRef(false),[busy,setBusy]=useState(false);
  return <div className="mt-3 grid grid-cols-2 gap-2">{[['available','Available'],['unavailable','Unavailable'],['on_trip','On Trip'],['end_shift','End of Shift']].map(([action,label])=><button type="button" key={action} className={action==='available'?'btn-primary':'btn-secondary'} disabled={busy} onClick={async()=> {
    if(saving.current)return;saving.current=true;setBusy(true);
    try{await api.post('/driver/availability',{ vehicle_id:vehicleId,status:action==='available'?'available':'unavailable',operational_action:action });toast.success(`${label} reported.`);onSaved?.();}
    catch(e){toast.error(parseError(e).message);}finally{saving.current=false;setBusy(false);}
  }}>{label}</button>)}</div>;
}

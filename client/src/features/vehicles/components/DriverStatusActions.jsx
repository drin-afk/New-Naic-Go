import {useRef,useState} from 'react';
import api,{parseError} from '@/shared/services/api';
import {useToast} from '@/shared/context/ToastContext';
const choices=[['available','Available at Terminal'],['on_trip','On Trip'],['returning','Returning to Terminal'],['unavailable','Unavailable']];
export default function DriverStatusActions({vehicleId,currentStatus,onSaved}) {
  const toast=useToast(),pending=useRef(null),saving=useRef(false),[busy,setBusy]=useState(false);
  const current=['waiting','arrived'].includes(currentStatus)?'available':currentStatus==='end_shift'?'unavailable':currentStatus;
  return <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Current driver status">{choices.map(([action,label])=><button type="button" key={action} className={current===action?'btn-primary':'btn-secondary'} aria-pressed={current===action} disabled={busy} onClick={async()=>{
    if(saving.current)return;saving.current=true;setBusy(true);
    const key=vehicleId+':'+action,request_id=pending.current?.key===key?pending.current.id:crypto.randomUUID();pending.current={key,id:request_id};
    try{await api.post('/driver/availability',{vehicle_id:vehicleId,request_id,status:action==='available'?'available':'unavailable',operational_action:action});pending.current=null;toast.success(label+' saved.');onSaved?.();}
    catch(error){toast.error(parseError(error).message);}finally{saving.current=false;setBusy(false);}
  }}>{label}</button>)}</div>;
}

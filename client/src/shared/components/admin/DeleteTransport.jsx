import { useState } from 'react';
import api,{parseError} from '@/shared/services/api';
import { useToast } from '@/shared/context/ToastContext';
export default function DeleteTransport({kind,row,onDone}){
 const [busy,setBusy]=useState(false),toast=useToast();
 return <button className="btn-ghost btn-sm text-red-700 hover:bg-red-50 hover:text-red-800" disabled={busy || row.status==='archived'} onClick={async()=>{
  if(!window.confirm(`Delete ${row.name}? It will be removed from public use. Historical records are retained.`))return;
  setBusy(true);try{await api.delete(`/admin/${kind}/${row.id}`);toast.success('Record deleted.');onDone();}catch(e){toast.error(parseError(e).message);}finally{setBusy(false);}
 }}>Delete</button>;
}

import { useRef, useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import { useToast } from '@/shared/context/ToastContext';
import ResourceManager, { cleanPayload } from '@/shared/components/admin/ResourceManager';
import { Alert } from '@/shared/components/ui/Alert';
import { Badge } from '@/shared/components/ui/Badge';
import TerminalLocationPicker from '@/features/terminals/components/TerminalLocationPicker';
import AddressSearch from '@/features/terminals/components/AddressSearch';
import { formatDate, todayISO } from '@/shared/utils/format';

const localInput=s=>s?String(s).replace(' ','T').slice(0,16):'';
function AdvisoryMap({ form,geocodingAvailable }) {
  const request=useRef(0),[message,setMessage]=useState('');
  const select=async(latitude,longitude)=> {
    const id=++request.current;form.setValues(v=>({ ...v,latitude,longitude }));
    if(!geocodingAvailable)return;
    try{const response=await api.get('/admin/locations/reverse',{ params:{ latitude,longitude } });if(id!==request.current)return;const found=response.data.data[0];if(found)form.setValues(v=>({ ...v,location_description:v.location_description || found.address }));}
    catch(e){if(id===request.current)setMessage(parseError(e).message);}
  };
  return <div className="mt-5 space-y-3"><AddressSearch geocodingAvailable={geocodingAvailable} onSelect={r=>{request.current++;form.setValues(v=>({ ...v,latitude:r.latitude,longitude:r.longitude,location_description:r.address }));}}/><TerminalLocationPicker latitude={form.values.latitude} longitude={form.values.longitude} onChange={select} label="Pin the affected location"/>{message && <p role="status" className="text-sm text-muted">{message}</p>}</div>;
}
function ResolveButton({ row,onDone }) {
  const [busy,setBusy]=useState(false),toast=useToast();
  if(row.resolution_status==='resolved')return null;
  return <button className="btn-secondary btn-sm" disabled={busy} onClick={async()=>{setBusy(true);try{await api.patch(`/admin/obstructions/${row.id}/resolve`);toast.success('Advisory marked as resolved.');onDone();}catch(e){toast.error(parseError(e).message);}finally{setBusy(false);}}}>Mark as Resolved</button>;
}
export default function AdminObstructions() {
  const opts=useApi('/admin/options');
  const routes=(opts.data?.routes || []).map(r=>({ value:r.id,label:r.name }));
  return <ResourceManager title="Road advisories" subtitle="Publish a notice, select its map location, and mark it resolved when the road is clear." endpoint="/admin/obstructions" entityName="advisory" createLabel="Publish advisory" publication
    notice={<Alert tone="info" className="mb-4">Published advisories appear on public maps and affected routes automatically. End dates and supporting documents are optional.</Alert>}
    filters={[{ name:'resolution',label:'Status',options:[{ value:'active',label:'Active' },{ value:'resolved',label:'Resolved' }] }]}
    columns={[
      { key:'title',label:'Advisory',render:o=><div><strong>{o.title}</strong><p className="text-xs text-muted">{o.location_description}</p></div> },
      { key:'route_name',label:'Affected route' },{ key:'starts_at',label:'Starts',render:o=>formatDate(o.starts_at || o.reported_at,true) },
      { key:'expires_at',label:'Expected end',render:o=>o.expires_at?formatDate(o.expires_at,true):'Until resolved' },
      { key:'status',label:'Status',render:o=><Badge tone={o.resolution_status==='resolved'?'neutral':o.is_published?'success':'warning'}>{o.resolution_status==='resolved'?'Resolved':o.is_published?'Published':'Draft'}</Badge> },
    ]} rowActions={(row,reload)=><ResolveButton row={row} onDone={reload}/>}
    fields={v=>[
      { name:'title',label:'Advisory title',required:true,maxLength:150,span:2 },{ name:'location_description',label:'Affected location',required:true,maxLength:255,span:2 },
      { name:'affected_route_id',label:'Affected route (optional)',type:'search',options:routes },{ name:'starts_at',label:'Start date and time',type:'datetime-local' },
      { name:'description',label:'Description',required:true,type:'textarea',maxLength:3000,span:2 },
      { name:'expires_at',label:'Expected end (optional)',type:'datetime-local',additional:true },
      { name:'alternative_route_id',label:'Alternative published route (optional)',type:'search',additional:true,options:(opts.data?.routes || []).filter(r=>r.status==='active' && String(r.id)!==String(v.affected_route_id)).map(r=>({ value:r.id,label:r.name })) },
      { name:'category',label:'Type of advisory',type:'select',additional:true,placeholder:false,options:[['road_work','Road work'],['flooding','Flooding'],['accident','Accident'],['event','Municipal event'],['closure','Road closure'],['other','Other']].map(([value,label])=>({ value,label })) },
      { name:'admin_notes',label:'Internal remarks',type:'textarea',maxLength:3000,additional:true,span:2 },
    ]}
    emptyForm={{ title:'',location_description:'',description:'',affected_route_id:'',alternative_route_id:'',latitude:'',longitude:'',category:'other',starts_at:todayISO()+'T00:00',expires_at:'',resolution_status:'active',admin_notes:'',accuracy_confirmed:false }}
    toForm={o=>({ ...o,latitude:o.latitude ?? '',longitude:o.longitude ?? '',affected_route_id:o.affected_route_id || '',alternative_route_id:'',starts_at:localInput(o.starts_at),expires_at:localInput(o.expires_at),admin_notes:o.admin_notes || '',accuracy_confirmed:false })}
    toPayload={v=>cleanPayload(v,['affected_route_id','alternative_route_id','latitude','longitude'])}
    renderFormDetails={form=><AdvisoryMap form={form} geocodingAvailable={opts.data?.geocoding_available}/>}
  />;
}

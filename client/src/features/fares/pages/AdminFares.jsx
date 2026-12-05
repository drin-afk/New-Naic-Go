import { useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import ResourceManager, { cleanPayload } from '@/shared/components/admin/ResourceManager';
import { Alert } from '@/shared/components/ui/Alert';
import { Badge } from '@/shared/components/ui/Badge';
import { FARE_TYPES, PASSENGER_CATEGORIES, formatDate, todayISO } from '@/shared/utils/format';

function FarePreview({ form,toPayload }) {
  const [preview,setPreview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const route=useApi(form.values.fare_type==='stop_to_stop' && form.values.route_id?`/admin/routes/${form.values.route_id}`:null,undefined,{ skip:form.values.fare_type!=='stop_to_stop' || !form.values.route_id });
  const { accuracy_confirmed,...previewValues }=toPayload(form.values);
  const key=JSON.stringify(previewValues);
  return <section className="mt-5 space-y-3 rounded-xl border p-4">
    {form.values.fare_type==='stop_to_stop' && <div className="grid gap-3 sm:grid-cols-2">{['origin_stop_id','destination_stop_id'].map((name,i)=><label key={name} className="label">{i?'Drop-off stop':'Boarding stop'}<select className="input" value={form.values[name] || ''} onChange={form.set(name)}><option value="">Select stop</option>{(route.data?.stops || []).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>)}</div>}
    {form.values.fare_type==='distance' && <p className="text-sm text-muted">The official tariff calculates the fare using the confirmed route distance. Discounts apply only when they are documented in that tariff.</p>}
    <button type="button" className="btn-secondary" disabled={busy || !form.values.route_id || !form.values.fare_type} onClick={async()=>{setBusy(true);setError('');try{const r=await api.post('/admin/fares/preview',toPayload(form.values));setPreview({ ...r.data.data,key });}catch(e){setError(parseError(e).message);}finally{setBusy(false);}}}>{busy?'Calculating…':'Preview fare'}</button>
    {error && <Alert tone="danger">{error}</Alert>}
    {preview?.key===key && <div aria-live="polite"><p className="text-lg font-bold text-maroon">{preview.label}</p><p className="text-sm">Effective {formatDate(preview.effective_date)}</p><p className="break-words text-xs text-muted">{preview.source || 'Source not provided.'}</p><p className="mt-1 text-xs text-muted">Preview only. Save records the amount for this route.</p></div>}
  </section>;
}

export default function AdminFares() {
  const opts=useApi('/admin/options'),o=opts.data || { routes:[],vehicleTypes:[],fareRules:[] };
  const toPayload=({ id,vehicle_type_id,...v })=>cleanPayload({ ...v,service_type:v.fare_type==='special'?'special':v.service_type },['route_id','amount_min','amount_max','fare_rule_id','origin_stop_id','destination_stop_id']);
  const routes=o.routes.map(r=>({ value:r.id,label:r.name }));
  return <ResourceManager title="Fares" subtitle="Enter a confirmed fare, review its preview, then save. A source is optional." endpoint="/admin/fares" entityName="fare" createLabel="Add fare"
    notice={<Alert tone="info" className="mb-4">Publishing replaces the previous fare for the same route, passenger category and service. Previous fares remain in history. No discounts or fare amounts are assumed.</Alert>}
    filters={[{ name:'route_id',label:'Route',options:routes },{ name:'current',label:'State',options:[{ value:'true',label:'Published' },{ value:'false',label:'Draft or historical' }] }]}
    columns={[
      { key:'route_name',label:'Route',className:'min-w-[200px]',render:f=><strong>{f.route_name}</strong> },{ key:'fare',label:'Fare',className:'whitespace-nowrap',render:f=><div className="font-semibold text-maroon">{f.label}<p className="text-xs font-normal text-muted">{FARE_TYPES[f.fare_type]}</p></div> },
      { key:'passenger_category',label:'Passenger',className:'whitespace-nowrap',render:f=>PASSENGER_CATEGORIES[f.passenger_category] },{ key:'effective_date',label:'Effective',className:'whitespace-nowrap',render:f=>formatDate(f.effective_date) },
      { key:'is_current',label:'Status',className:'whitespace-nowrap',render:f=><Badge tone={f.is_current && f.public_ready?'success':f.is_current?'warning':'neutral'}>{f.is_current?(f.public_ready?'Published':'Review needed'):f.verification_status==='unverified'?'Draft':'Historical'}</Badge> },
      { key:'source',label:'Official source',className:'min-w-[150px] max-w-[240px]',render:f=><span className="break-words text-xs">{f.source || 'Not provided'}</span> },
    ]}
    fields={v=> {
      const selected=o.routes.find(r=>String(r.id)===String(v.route_id));
      const type=o.vehicleTypes.find(t=>String(t.id)===String(v.vehicle_type_id))?.code;
      return [
        { name:'vehicle_type_id',label:'Transportation type',type:'select',required:true,options:o.vehicleTypes.map(t=>({ value:t.id,label:t.name })),disabled:Boolean(v.id),reset:['route_id','fare_rule_id','origin_stop_id','destination_stop_id'] },
        { name:'route_id',label:'Route',type:'search',required:true,disabled:Boolean(v.id),options:o.routes.filter(r=>!type || r.vehicle_type===type).map(r=>({ value:r.id,label:r.name })),reset:['fare_rule_id','origin_stop_id','destination_stop_id'] },
        { name:'fare_type',label:'Fare type',type:'select',required:true,options:Object.entries(FARE_TYPES).map(([value,label])=>({ value,label })) },
        { name:'amount_min',label:v.fare_type==='range'?'Minimum amount (₱)':'Fare amount (₱)',type:'number',min:0,step:'0.01',hidden:x=>['distance','requires_confirmation'].includes(x.fare_type) },
        { name:'amount_max',label:'Maximum amount (₱)',type:'number',min:0,step:'0.01',hidden:x=>x.fare_type!=='range' },
        { name:'fare_rule_id',label:'Verified official tariff',type:'search',required:v.fare_type==='distance',options:(o.fareRules || []).filter(r=>!selected || r.vehicle_class.includes(selected.vehicle_type)).map(r=>({ value:r.id,label:`${r.document_title} · ${r.vehicle_class} · ${r.effective_from}` })),hidden:x=>x.fare_type!=='distance',hint:'Tariffs are reviewed in Advanced Research and Verification. No unverified rate is used.' },
        { name:'effective_date',label:'Effective date',type:'date',required:true },{ name:'source',label:'Source or reference (optional)',maxLength:255,span:2,hint:'Optional source, such as a fare matrix or municipal order.' },
        { name:'passenger_category',label:'Passenger category',type:'select',placeholder:false,additional:true,options:Object.entries(PASSENGER_CATEGORIES).map(([value,label])=>({ value,label })),hint:'Enter only a documented category fare. Discounts are never assumed.' },
        { name:'service_type',label:'Tricycle service',type:'select',placeholder:false,additional:true,options:[{ value:'standard',label:'Ordinary service' },{ value:'shared',label:'Shared ride' },{ value:'special',label:'Special trip' }],hidden:()=>selected?.vehicle_type!=='tricycle' },
        { name:'notes',label:'Remarks',maxLength:255,span:2,additional:true },
      ];
    }}
    emptyForm={{ vehicle_type_id:'',route_id:'',passenger_category:'regular',service_type:'standard',fare_type:'fixed',amount_min:'',amount_max:'',fare_rule_id:'',origin_stop_id:'',destination_stop_id:'',effective_date:todayISO(),source:'',notes:'',accuracy_confirmed:false }}
    toForm={f=>({ ...f,vehicle_type_id:o.vehicleTypes.find(t=>t.code===f.vehicle_type)?.id || '',amount_min:f.amount_min ?? '',amount_max:f.amount_max ?? '',fare_rule_id:f.fare_rule_id || '',origin_stop_id:f.origin_stop_id || '',destination_stop_id:f.destination_stop_id || '',accuracy_confirmed:false })}
    toPayload={toPayload} renderFormDetails={form=><FarePreview form={form} toPayload={toPayload}/>}
  />;
}

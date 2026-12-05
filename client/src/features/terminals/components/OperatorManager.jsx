import ResourceManager from '@/shared/components/admin/ResourceManager';
import { Alert } from '@/shared/components/ui/Alert';
import { VerificationBadge } from '@/shared/components/ui/VerificationBadge';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';

export default function OperatorManager({ vehicleTypes }) {
  const fields = [
    { name:'name',label:'Operator / cooperative name',required:true,span:2,maxLength:150 },
    { name:'organization_type',label:'Organization type',type:'select',placeholder:false,options:[{value:'operator',label:'Operator'},{value:'cooperative',label:'Cooperative'},{value:'toda',label:'TODA'}] },
    { name:'acronym',label:'Official acronym',maxLength:60 },
    { name:'service_area',label:'Documented service area',maxLength:500,span:2 },
    { name:'contact_info',label:'Public contact information',maxLength:500 },
    { name:'address',label:'Documented registered address',span:2,maxLength:255 },
    { name:'vehicle_type_ids',label:'Documented vehicle categories (leave empty if unknown)',type:'multicheck',span:2,options:vehicleTypes.map((type) => ({ value:type.id,label:type.name })) },
    { name:'status',label:'Operational status',type:'select',placeholder:false,options:[{ value:'inactive',label:'Inactive / awaiting service confirmation' },{ value:'active',label:'Active — confirmed operating' }] },
    { name:'verification_status',label:'Verification',type:'select',placeholder:false,options:[{ value:'unverified',label:'Unverified' },{ value:'verified',label:'Verified with evidence' }] },
    { name:'verified_at',label:'Last verified date',type:'date' },
    { name:'source_url',label:'Source URL',type:'url',maxLength:1000 },
    { name:'verification_source',label:'Verification source / evidence reference',type:'textarea',span:2,maxLength:5000 },
    { name:'notes',label:'Research notes / missing information',type:'textarea',span:2,maxLength:5000 },
  ];
  const toForm = (operator = {}) => Object.fromEntries(fields.map((field) => [field.name,operator[field.name] ?? (field.name === 'vehicle_type_ids' ? [] : field.name === 'organization_type' ? 'operator' : field.name === 'status' ? 'inactive' : field.name === 'verification_status' ? 'unverified' : '')]));
  return <ResourceManager key="operators" title="Operators and TODAs" subtitle="Registered organizations and their documented terminal associations." endpoint="/admin/operators" entityName="operator" createLabel="Add operator" searchPlaceholder="Search cooperative name or address"
    notice={<Alert className="mb-4">An operator is an organization, not an additional terminal pin. A registered address does not establish a current route or boarding service. Link operators in the terminal editor with separate evidence.</Alert>}
    filters={[{ name:'status',label:'Status',options:[{ value:'active',label:'Active' },{ value:'inactive',label:'Inactive / needs confirmation' }] }]}
    columns={[
      { key:'name',label:'Operator',render:(o) => <div><p className="font-semibold">{o.name}{o.acronym ? ' (' + o.acronym + ')' : ''}</p><p className="text-xs text-muted">{o.address || 'Address not confirmed'}</p></div> },
      { key:'vehicle_type_ids',label:'Vehicle categories',render:(o) => <div className="flex flex-wrap gap-1">{o.vehicle_type_ids.length ? o.vehicle_type_ids.map((id) => <VehicleTypeChip key={id} type={vehicleTypes.find((t) => t.id===id)?.code} />) : 'Not confirmed'}</div> },
      { key:'terminal_names',label:'Associated terminal (documented address)',render:(o) => o.terminal_names || 'No terminal association confirmed' },
      { key:'route_names',label:'Linked routes',render:(o) => o.route_names || 'Awaiting route confirmation' },
      { key:'verification_status',label:'Verification',render:(o) => <VerificationBadge status={o.verification_status} /> },
      { key:'status',label:'Operational status' },
    ]} fields={fields} emptyForm={toForm()} toForm={toForm} toPayload={(values) => ({ ...values,verified_at:values.verified_at || null,source_url:values.source_url || null })} />;
}

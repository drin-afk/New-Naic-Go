import ResourceManager from '@/shared/components/admin/ResourceManager';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import { Badge } from '@/shared/components/ui/Badge';
import { useApi } from '@/shared/hooks/useApi';
export default function AdminTransportationTypes() {
  const types = useApi('/admin/transportation-types');
  const missing = ['Bus','Jeepney','Tricycle'].filter(name=>!types.data?.some(row=>row.code===name.toLowerCase()));
  return <ResourceManager title="Transportation types" subtitle="Manage the supported Bus, Jeepney and Tricycle categories. Deactivation preserves their records and assignments." endpoint="/admin/transportation-types" entityName="transportation type" createLabel="Restore missing category" searchPlaceholder="Search types" canCreate={!types.loading && !types.error && missing.length>0}
    columns={[{ key:'code',label:'Map icon',render:t=><VehicleTypeChip type={t.code}/> },{ key:'name',label:'Name' },{ key:'description',label:'Description' },{ key:'is_active',label:'Status',render:t=><Badge tone={t.is_active?'success':'neutral'}>{t.is_active?'Active':'Inactive'}</Badge> }]}
    fields={values=>[{ name:'name',label:'Name',required:true,maxLength:50,...(!values.id?{type:'select',options:missing.map(name=>({value:name,label:name}))}:{}),hint:'Supported categories: Bus, Jeepney or Tricycle.' },{ name:'description',label:'Description (optional)',maxLength:255 },{ name:'is_active',label:'Active for new records and public searches',type:'checkbox' }]}
    emptyForm={{ name:'',description:'',is_active:true }} toForm={t=>({ ...t,description:t.description || '',is_active:Boolean(t.is_active) })} />;
}

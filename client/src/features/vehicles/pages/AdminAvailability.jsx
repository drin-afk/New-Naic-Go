import { useApi } from '@/shared/hooks/useApi';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { Loading } from '@/shared/components/ui/Loading';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Table } from '@/shared/components/ui/Table';
import { AvailabilityBadge } from '@/shared/components/ui/AvailabilityBadge';
import { Alert } from '@/shared/components/ui/Alert';
import { formatDate } from '@/shared/utils/format';
export default function AdminAvailability() {
  const { data,loading,error,reload }=useApi('/availability');
  return <div><PageHeader title="Vehicle availability" subtitle="Latest driver-reported status for each vehicle."/>
    <Alert tone="info" className="mb-4">Availability is reported by drivers and timestamped automatically. It is not GPS tracking. Older reports are marked outdated.</Alert>
    {loading?<Loading/>:error?<ErrorState error={error} onRetry={reload}/>:<Table rows={data.vehicles} columns={[
      { key:'vehicle_identifier',label:'Vehicle' },{ key:'route_name',label:'Route' },{ key:'terminal_name',label:'Terminal' },
      { key:'status',label:'Reported status',render:v=><AvailabilityBadge status={v.status} fresh={v.is_fresh}/> },{ key:'note',label:'Driver note' },
      { key:'reported_at',label:'Reported',render:v=>formatDate(v.reported_at,true) },
    ]}/>}</div>;
}

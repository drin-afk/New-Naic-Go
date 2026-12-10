import DriverStatusActions from '@/features/vehicles/components/DriverStatusActions';
import {useDriverPresence} from '@/features/vehicles/hooks/useDriverPresence';
import { useState } from 'react';
import { CarFront, History, Pencil } from 'lucide-react';
import api, { parseError } from '@/shared/services/api';
import { useApi } from '@/shared/hooks/useApi';
import { useForm } from '@/shared/hooks/useForm';
import { useToast } from '@/shared/context/ToastContext';
import { AvailabilityBadge } from '@/shared/components/ui/AvailabilityBadge';
import { DemoBadge } from '@/shared/components/ui/DemoBadge';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { ErrorState } from '@/shared/components/ui/ErrorState';
import { Input } from '@/shared/components/ui/Input';
import { Loading } from '@/shared/components/ui/Loading';
import { Modal } from '@/shared/components/ui/Modal';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { Pagination } from '@/shared/components/ui/Pagination';
import { StatusBadge } from '@/shared/components/ui/StatusBadge';
import { Table } from '@/shared/components/ui/Table';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import { formatDate, timeAgo } from '@/shared/utils/format';

function EditModal({ vehicle, onClose, onSaved }) {
  const toast = useToast();
  const { values, set, errors, setErrors } = useForm({ description: vehicle.description || '', color: vehicle.color || '', capacity: vehicle.capacity || '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.patch(`/driver/vehicles/${vehicle.id}`, { ...values, capacity: values.capacity === '' ? null : Number(values.capacity) }); toast.success('Vehicle updated.'); onSaved(); }
    catch (err) { const p = parseError(err); setErrors(p.fieldErrors || {}); toast.error(p.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${vehicle.identifier}`} size="sm"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" form="veh-form" disabled={busy}>Save</button></>}>
      <form id="veh-form" onSubmit={submit} className="space-y-4">
        <p className="text-xs text-muted">The plate/body number, type and status are managed by the administrator. Submit an update request if they are wrong.</p>
        <Input label="Description" value={values.description} onChange={set('description')} error={errors.description} maxLength={255} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Color" value={values.color} onChange={set('color')} error={errors.color} maxLength={40} />
          <Input label="Passenger capacity" type="number" min="1" max="120" value={values.capacity} onChange={set('capacity')} error={errors.capacity} />
        </div>
      </form>
    </Modal>
  );
}

export default function DriverVehicles() {
  useDriverPresence();
  const { data, loading, error, reload } = useApi('/driver/vehicles');
  const [page, setPage] = useState(1);
  const history = useApi('/driver/availability', { page });
  const [editing, setEditing] = useState(null);

  return (
    <div>
      <PageHeader title="My vehicles" subtitle="Vehicles currently assigned to you by the administrator." />
      {loading ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : data.length === 0 ? (
        <EmptyState icon={CarFront} title="No vehicles assigned">Once an administrator assigns a vehicle to you, it will appear here.</EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((v) => (
            <div key={v.id} className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><VehicleTypeChip type={v.vehicle_type} /><StatusBadge status={v.status} /><DemoBadge show={v.is_demo} /></div>
                  <h2 className="mt-2 text-xl">{v.identifier}</h2>
                  <p className="text-sm text-muted">{[v.description, v.color, v.capacity && `${v.capacity} seats`].filter(Boolean).join(' · ') || 'No description'}</p>
                </div>
                <button className="btn-ghost btn-sm" onClick={() => setEditing(v)}><Pencil className="h-4 w-4" /> Edit</button>
              </div>
              <div className="mt-4 rounded-xl bg-warm p-3 text-sm">
                <p className="text-xs font-semibold uppercase text-muted">Latest report</p>
                {v.latest_status ? <p className="mt-1 flex flex-wrap items-center gap-2"><AvailabilityBadge status={v.latest_status} operationalState={v.latest_operational_state} /> <span className="text-xs text-muted">{timeAgo(v.latest_reported_at)}</span></p> : <p className="mt-1 text-muted">No reports yet</p>}
              </div>
              {v.assignments.map((a) => <p key={a.id} className="mt-2 text-xs text-muted">Route: {a.route_code || '—'} · Terminal: {a.terminal_name || '—'}</p>)}
              {v.status==='active' && <DriverStatusActions vehicleId={v.id} currentStatus={v.latest_operational_state || v.latest_status} onSaved={()=>{reload();history.reload();}}/>}
            </div>
          ))}
        </div>
      )}

      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 text-lg"><History className="h-5 w-5 text-brand" /> Availability history</h2>
        {history.loading ? <Loading rows={2} /> : history.error ? <ErrorState error={history.error} onRetry={history.reload} /> : (
          <>
            <Table rows={history.data} empty="No availability reports yet." columns={[
              { key: 'vehicle_identifier', label: 'Vehicle' },
              { key: 'status', label: 'Status', render: (r) => <AvailabilityBadge status={r.status} operationalState={r.operational_state} /> },
              { key: 'terminal_name', label: 'Terminal' },
              { key: 'note', label: 'Note' },
              { key: 'reported_at', label: 'Reported', render: (r) => formatDate(r.reported_at, true) },
            ]} />
            <Pagination meta={history.meta} onPage={setPage} />
          </>
        )}
      </section>

      {editing && <EditModal vehicle={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

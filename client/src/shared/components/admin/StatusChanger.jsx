import { useState } from 'react';

import api, { parseError } from '@/shared/services/api';

import { useToast } from '@/shared/context/ToastContext';

import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';

/** Small status changer used by several admin tables (with confirmation). */

export function StatusChanger({ row, endpoint, options, onDone, label = 'Status' }) {
  const toast = useToast();
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try { await api.patch(`${endpoint}/${row.id}/status`, { status: target }); toast.success('Status updated.'); setTarget(null); onDone(); }
    catch (e) { toast.error(parseError(e).message); } finally { setBusy(false); }
  };
  return (
    <>
      <select className="input w-auto min-w-[96px] py-1 text-xs" value="" onChange={(e) => e.target.value && setTarget(e.target.value)} aria-label={label}>
        <option value="">{label}…</option>
        {options.filter((o) => o !== row.status).map((o) => <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}
      </select>
      <ConfirmDialog open={Boolean(target)} title="Confirm status change" busy={busy} onCancel={() => setTarget(null)} onConfirm={confirm}
        tone={target === 'archived' || target === 'suspended' ? 'danger' : 'primary'}
        message={`Change status from "${row.status}" to "${target}"? This action is recorded in the audit log.`} confirmLabel="Change status" />
    </>
  );
}

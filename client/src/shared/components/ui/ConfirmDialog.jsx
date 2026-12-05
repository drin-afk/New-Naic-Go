import { Modal } from './Modal';
import { Spinner } from './Spinner';

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', tone = 'primary', busy, onConfirm, onCancel, children }) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm"
      footer={<>
        <button className="btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button className={tone === 'danger' ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>
          {busy && <Spinner className="h-4 w-4 text-white" />} {confirmLabel}
        </button>
      </>}>
      <p className="text-sm text-muted">{message}</p>
      {children && <div className="mt-4">{children}</div>}
    </Modal>
  );
}

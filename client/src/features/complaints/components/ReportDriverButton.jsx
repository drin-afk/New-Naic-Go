import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Flag, Users } from 'lucide-react';

import { useAuth } from '@/shared/context/AuthContext';

import { Modal } from '@/shared/components/ui/Modal';

export function ReportDriverButton({ context = {}, className = 'btn-secondary', label = 'Report a Driver' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const params = new URLSearchParams(Object.entries(context).filter(([, v]) => v != null && v !== ''));
  const target = `/commuter/reports/new${params.toString() ? `?${params}` : ''}`;

  const click = () => {
    if (user?.role === 'commuter') navigate(target);
    else setOpen(true);
  };

  return (
    <>
      <button type="button" className={className} onClick={click}><Flag className="h-4 w-4" aria-hidden /> {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Sign in to report a driver" size="sm">
        {user && user.role !== 'commuter' ? (
          <p className="text-sm text-muted">Passenger reports can only be submitted from a commuter account. Please log out and sign in with a commuter account.</p>
        ) : (
          <>
            <div className="mb-4 flex items-start gap-3 rounded-xl bg-maroon-50 p-3 text-sm text-maroon">
              <Users className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <p>To keep reports accountable and protect everyone involved, formal complaints require a free commuter account. Route searching stays open to everyone.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link to={`/login?redirect=${encodeURIComponent(target)}`} className="btn-primary flex-1">Log In</Link>
              <Link to={`/register?redirect=${encodeURIComponent(target)}`} className="btn-secondary flex-1">Create Account</Link>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

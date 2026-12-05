import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import AuthShell from '@/features/auth/components/AuthShell';
import { PASSWORD_HINT, strongPassword } from '@/features/auth/utils/registration';
import api, { parseError } from '@/shared/services/api';
import { useForm } from '@/shared/hooks/useForm';
import { useToast } from '@/shared/context/ToastContext';
import { Alert } from '@/shared/components/ui/Alert';
import { Input } from '@/shared/components/ui/Input';
import { Spinner } from '@/shared/components/ui/Spinner';

export function ResetPassword() {
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const navigate = useNavigate();
  const toast = useToast();
  const { values, set, errors, setErrors } = useForm({ password: '', confirm_password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (!strongPassword(values.password)) return setErrors({ password: PASSWORD_HINT });
    if (values.password !== values.confirm_password) return setErrors({ confirm_password: 'Passwords do not match.' });
    setBusy(true); setError(null);
    try {
      await api.post('/auth/reset-password', { token, ...values });
      toast.success('Password reset. Please log in.');
      navigate('/login', { replace: true });
    } catch (err) {
      const p = parseError(err); setErrors(p.fieldErrors || {}); setError(p.message);
    } finally { setBusy(false); }
  };
  return (
    <AuthShell title="Choose a new password">
      {!token ? <Alert tone="danger">This reset link is incomplete. Please request a new one.</Alert> : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert tone="danger">{error} {error.includes('expired') && <Link to="/forgot-password" className="link">Request a new link</Link>}</Alert>}
          <Input label="New password" type="password" value={values.password} onChange={set('password')} error={errors.password} hint={PASSWORD_HINT} autoComplete="new-password" required />
          <Input label="Confirm new password" type="password" value={values.confirm_password} onChange={set('confirm_password')} error={errors.confirm_password} autoComplete="new-password" required />
          <button className="btn-primary w-full py-3" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Reset password</button>
        </form>
      )}
    </AuthShell>
  );
}

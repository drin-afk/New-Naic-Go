import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import AuthShell from '@/features/auth/components/AuthShell';

import api, { parseError } from '@/shared/services/api';

import { Alert } from '@/shared/components/ui/Alert';
import { Input } from '@/shared/components/ui/Input';
import { Spinner } from '@/shared/components/ui/Spinner';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setDone(data.data.message);
    } catch (err) { setError(parseError(err).message); } finally { setBusy(false); }
  };
  return (
    <AuthShell title="Forgot your password?" subtitle="We'll email you a link to reset it.">
      {done ? (
        <div className="text-center">
          <MailCheck className="mx-auto h-10 w-10 text-success" />
          <p className="mt-3 text-sm text-muted">{done}</p>
          <Link to="/login" className="btn-secondary mt-5">Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert tone="danger">{error}</Alert>}
          <Input label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <button className="btn-primary w-full py-3" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Send reset link</button>
          <p className="text-center text-sm"><Link to="/login" className="link">Back to log in</Link></p>
        </form>
      )}
    </AuthShell>
  );
}

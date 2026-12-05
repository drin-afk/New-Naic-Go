import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import AuthShell from '@/features/auth/components/AuthShell';

import api, { parseError } from '@/shared/services/api';

import { Alert } from '@/shared/components/ui/Alert';
import { Spinner } from '@/shared/components/ui/Spinner';

export function VerifyEmail() {
  const [sp] = useSearchParams();
  const token = sp.get('token');
  const [state, setState] = useState({ loading: true });
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!token) { setState({ error: 'This verification link is incomplete.' }); return; }
    api.post('/auth/verify-email', { token })
      .then((r) => setState({ message: r.data.data.message }))
      .catch((e) => setState({ error: parseError(e).message }));
  }, [token]);
  return (
    <AuthShell title="Email verification">
      {state.loading ? <div className="flex justify-center"><Spinner className="h-8 w-8" /></div> : state.error ? <Alert tone="danger">{state.error}</Alert> : (
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
          <p className="mt-3 text-sm">{state.message}</p>
          <Link to="/login" className="btn-primary mt-5">Continue</Link>
        </div>
      )}
    </AuthShell>
  );
}

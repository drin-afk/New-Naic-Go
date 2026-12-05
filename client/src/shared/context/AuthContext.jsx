import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api from '@/shared/services/api';
import { refreshPublicTransport } from '@/shared/services/dataEvents';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const sessionRequest = useRef(0);
  const logoutInFlight = useRef(false);
  const toast = useToast();

  const refresh = useCallback(async () => {
    if (logoutInFlight.current) return null;
    const request = ++sessionRequest.current;
    try {
      const { data } = await api.get('/auth/me');
      if (request !== sessionRequest.current) return null;
      setUser(data.data.user);
      setUnread(data.data.unread_notifications || 0);
      return data.data.user;
    } catch {
      if (request === sessionRequest.current) { setUser(null); setUnread(0); }
      return null;
    } finally {
      if (request === sessionRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const login = async (identifier, password) => {
    const { data } = await api.post('/auth/login', { identifier, password });
    setUser(data.data.user);
    refresh();
    return data.data.user;
  };

  const register = async (kind, body) => {
    const { data } = await api.post(`/auth/register-${kind}`, body);
    sessionRequest.current++;
    setUser(data.data.user);
    setLoading(false);
    return data.data.user;
  };

  const logout = async () => {
    if (logoutInFlight.current) return false;
    logoutInFlight.current = true;
    setLoggingOut(true);
    try {
      await api.post('/auth/logout');
      sessionRequest.current++;
      setUser(null);
      setUnread(0);
      setLoading(false);
      refreshPublicTransport();
      return true;
    } catch {
      toast.error('Could not log out. Please try again.');
      return false;
    } finally {
      logoutInFlight.current = false;
      setLoggingOut(false);
    }
  };

  const value = useMemo(() => ({ user, loading, loggingOut, unread, setUnread, login, logout, register, refresh }), [user, loading, loggingOut, unread, refresh, toast]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Where each role lands after logging in. */
export function homeFor(user) {
  if (!user) return '/';
  if (user.role === 'admin') return '/admin/dashboard';
  if (user.role === 'driver') return user.approval_status === 'approved' && user.status === 'active' ? '/driver/dashboard' : '/driver/pending';
  return '/commuter/dashboard';
}

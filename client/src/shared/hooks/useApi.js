import { useCallback, useEffect, useRef, useState } from 'react';
import api, { parseError } from '@/shared/services/api';
import { subscribeTerminalData, usesTerminalData } from '@/shared/services/dataEvents';

/**
 * Fetch JSON from the NaicGo API.
 * Failed requests surface as `error` — they are NEVER replaced with placeholder data.
 */

export function useApi(url, params, { skip = false } = {}) {
  const [state, setState] = useState({ data: null, meta: null, loading: !skip, error: null });
  const key = JSON.stringify(params || {});
  const mounted = useRef(false);
  const requestId = useRef(0);
  // Set true on every mount (React StrictMode mounts, unmounts and re-mounts in development).
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = useCallback(async (options = {}) => {
    if (skip || !url) {
      setState((s) => ({ ...s, loading: false }));
      return;
    }
    const id = ++requestId.current; // ignore responses from older, superseded requests
    setState((s) => ({ ...s, loading: options.background === true ? !s.data : true, error: null }));
    try {
      const res = await api.get(url, { params: JSON.parse(key) });
      if (mounted.current && id === requestId.current) {
        setState({ data: res.data.data, meta: res.data.meta || null, loading: false, error: null });
      }
    } catch (err) {
      if (mounted.current && id === requestId.current) {
        setState({ data: null, meta: null, loading: false, error: parseError(err) });
      }
    }
  }, [url, key, skip]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (skip || !usesTerminalData(url)) return undefined;
    let queued = false;
    let timer;
    const refresh = () => {
      if (queued) return;
      queued = true;
      const previousRequest = requestId.current;
      timer = setTimeout(() => { queued = false; if (mounted.current && requestId.current === previousRequest) load({background:true}); }, 80);
    };
    const unsubscribe = subscribeTerminalData(refresh);
    // Refetch on returning from another app/device workflow; shared fallback snapshots cover expiry and interrupted event streams.
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); unsubscribe(); document.removeEventListener('visibilitychange', visible); };
  }, [load, url, skip]);
  return { ...state, reload: load };
}

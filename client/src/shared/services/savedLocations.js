import api from './api';
import { subscribeTerminalData } from './dataEvents';
const inFlight = new Map();
let revision = 0;
subscribeTerminalData(() => { revision++; inFlight.clear(); });
// Share simultaneous origin/destination lookups; resolved data is never cached.
export function savedLocations(q = '') {
  const key = JSON.stringify([revision,q]);
  if (!inFlight.has(key)) {
    const pending = api.get('/places', { params:{q} }).finally(() => {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    });
    inFlight.set(key,pending);
  }
  return inFlight.get(key);
}

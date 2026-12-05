const listeners = new Set();
let channel;
let source;
function deliver() { for (const listener of listeners) listener(); }
if (typeof BroadcastChannel !== 'undefined') {
  channel = new BroadcastChannel('naicgo-terminal-changes');
  channel.onmessage = deliver;
}
export function refreshPublicTransport() { deliver(); }
export function invalidateTerminalData() { deliver(); channel?.postMessage({ changed: 'terminals' }); }
export function subscribeTerminalData(listener) {
  listeners.add(listener);
  if (!source && typeof EventSource !== 'undefined') {
    source = new EventSource(`${import.meta.env.VITE_API_BASE_URL || '/api'}/terminals/events`,{ withCredentials:true });
    source.addEventListener('terminals',deliver);
    // EventSource reconnects after a dropped connection. Fetch the current
    // snapshot on reconnection, so changes during disconnection are not lost.
    let opened = false;
    source.addEventListener('ready',() => { if (opened) deliver(); opened = true; });
  }
  return () => { listeners.delete(listener); if (!listeners.size) { source?.close();source = null; } };
}
export function usesTerminalData(url = '') {
  return /\/(terminals|routes|fares|fare-quote|places|overview|vehicle-types|transportation-types|options|dashboard|research|road-obstructions|obstructions|availability|vehicles|assignments)(\/|$)/.test(url);
}

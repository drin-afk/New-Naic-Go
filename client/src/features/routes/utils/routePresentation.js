export function routeSources(reference) {
  const seen = new Set();
  return (String(reference || '').match(/https?:\/\/[^\s<>"']+/g) || []).flatMap(raw => {
    try { const url = new URL(raw.replace(/[;,)]+$/, ''));if (!['https:','http:'].includes(url.protocol) || seen.has(url.href)) return [];seen.add(url.href);return [{ url:url.href,label:url.hostname }]; } catch { return []; }
  });
}
export function routeClassification(route) {
  return `${route.requires_transfer ? 'Connecting route · transfer required' : 'Direct service'} · ${route.destination_scope === 'within_naic' ? 'Within Naic' : route.destination_scope === 'outside_naic' ? 'Destination outside Naic' : 'Destination area awaiting confirmation'}`;
}
export function routeDuration(path) {
  if ((!path || path.needs_recalculation) || path.duration_basis !== 'routing_estimate' || typeof path.duration_seconds !== 'number' || !Number.isFinite(path.duration_seconds) || path.duration_seconds < 0) return null;
  return Math.max(1,Math.ceil(path.duration_seconds/60));
}

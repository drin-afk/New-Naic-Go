const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function routeNameWarning(route) {
  const parts = String(route.name || '').split(/\s+[–—-]\s+/);
  if (parts.length!==2) return null;
  return normalize(parts[0])!==normalize(route.origin) || normalize(parts[1])!==normalize(route.destination)
    ? 'The route name differs from its saved endpoints. Confirm the service identity with municipal staff before changing either field.' : null;
}
module.exports = { routeNameWarning };

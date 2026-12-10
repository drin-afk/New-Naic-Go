// POST previews calculate a result without changing saved transport records.
export function isTransportMutation(method, url) {
  if(['GET','HEAD','OPTIONS'].includes(String(method || 'GET').toUpperCase()))return false;
  const path=String(url || '').split(/[?#]/,1)[0];
  if(['/admin/fares/preview','/admin/routes/road-preview'].includes(path))return false;
  return /^\/admin\/(terminals|routes|fares|operators|obstructions|transportation-types|vehicles|assignments|users|drivers)(\/|$)/.test(path) || path==='/driver/availability' || /^\/(operations|admin\/operations)(\/|$)/.test(path);
}

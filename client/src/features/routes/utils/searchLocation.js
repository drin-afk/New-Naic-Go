export function locationFromParams(params, side) {
  return { name: params[side] || '', terminal_id: params[side+'TerminalId'] || undefined, stop_id: params[side+'StopId'] || undefined,
    latitude: params[side+'Lat'], longitude: params[side+'Lng'] };
}
export function locationParams(side, location) {
  const out = {};
  if (location?.name?.trim()) out[side] = location.name.trim();
  if (location?.terminal_id) out[side+'TerminalId'] = String(location.terminal_id);
  else if (location?.stop_id) out[side+'StopId'] = String(location.stop_id);
  if (location?.latitude != null && location.latitude !== '' && location?.longitude != null && location.longitude !== '') {
    out[side+'Lat'] = String(location.latitude); out[side+'Lng'] = String(location.longitude);
  }
  return out;
}

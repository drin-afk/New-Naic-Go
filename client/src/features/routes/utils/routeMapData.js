import { hasCoordinates } from '../../terminals/utils/terminalForm.js';

export function routeMapData(route) {
  const stops = route?.stops || [];
  const markers = stops.flatMap((s, i) => {
    const own=hasCoordinates(s.latitude,s.longitude);
    const lat=own?s.latitude:s.terminal_latitude,lng=own?s.longitude:s.terminal_longitude;
    if(!hasCoordinates(lat,lng))return [];
    return [{
    id:`route-${route?.id || 'preview'}-stop-${s.id || i}`,terminalId:s.terminal_id && s.terminal_published?s.terminal_id:undefined,
    lat,lng,title:s.name,
    verificationStatus:s.terminal_verification_status,coordinateStatus:s.terminal_coordinate_status,
    vehicleType: route?.vehicle_type,
    kind: i === 0 ? 'origin' : i === stops.length - 1 ? 'destination' : s.terminal_id ? 'terminal' : 'stop',
    subtitle: `Stop ${s.stop_order}${s.terminal_name ? ' · Terminal' : ''}`,
    href: s.terminal_id && s.terminal_published ? `/terminals/${s.terminal_id}` : undefined,
  }];});
  if(route?.path && !route.path.needs_recalculation) route.path.segments.slice(1).forEach((s,i)=>{const p=s.geometry?.coordinates[0];if(p)markers.push({id:`route-${route.id}-transfer-${i}`,terminalId:s.transfer_terminal_id,lat:p[1],lng:p[0],kind:'terminal',vehicleType:s.type,title:'Transfer: '+(s.transfer_terminal_name||s.transfer_terminal_id),href:'/terminals/'+s.transfer_terminal_id});});
  return { markers, path: [], roadSegments:route?.path && !route.path.needs_recalculation ? route.path.segments || [] : [] };
}

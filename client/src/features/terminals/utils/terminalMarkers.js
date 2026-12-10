export function terminalMarker(t, vehicleTypes = []) {
 const types=(t.vehicle_types || t.vehicle_type_ids?.map(id=>vehicleTypes.find(type=>type.id===id)?.code) || []).map(type=>typeof type==='string'?type:type?.code).filter(type=>['bus','jeepney','tricycle'].includes(type));
 const profile=t.research || t;
 return {id:t.id,lat:t.latitude,lng:t.longitude,kind:'terminal',title:t.name,vehicleType:types[0],vehicleTypes:types,
  availability:t.availability,bus_monitor:t.bus_monitor,routes:t.documented_routes,fares:t.published_fares,
  address:t.address,barangay:t.barangay,landmark:profile.landmark,operatingHours:t.operating_hours || undefined,destinations:t.destinations,
  fareText:t.published_fares?.length?t.published_fares.map(f=>`${f.destination?f.destination+': ':''}${f.label}`).join('; '):undefined,
  href:!['inactive','archived'].includes(t.status)?`/terminals/${t.id}`:undefined};
}

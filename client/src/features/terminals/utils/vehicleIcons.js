export const TRANSPORT_COLORS = { tricycle: '#e87918', jeepney: '#2563eb', bus: '#800020' };
export const TRANSPORT_LABELS = { tricycle: 'Tricycle', jeepney: 'Jeepney', bus: 'Bus' };

// Side-view silhouettes:
// - tricycle: motorcycle front with handlebar + covered passenger sidecar cab + 3 wheels
// - jeepney: classic Philippine jeepney with front bonnet, flat roof overhang, side windows, rear opening
// - bus: tall passenger coach with panoramic windows and front entry
export const VEHICLE_SHAPES = {
  tricycle:
    '<path d="M4 17l3-6h3l2 5M6 11h3M12 10h14v10H12zM10 8h18M15 12h8v4h-8zM3 19h8"/><circle cx="6.5" cy="22" r="2.7"/><circle cx="15.5" cy="22" r="2.7"/><circle cx="25" cy="22" r="2.7"/>',
  jeepney:
    '<path d="M2 16h5l2-6h20v11H2zM8 9h22M11 12h4v4h-4zM17 12h4v4h-4zM23 12h4v4h-4zM2 18h4M9 19h15"/><circle cx="8" cy="22.5" r="2.8"/><circle cx="23.5" cy="22.5" r="2.8"/>',
  bus:
    '<rect x="3" y="7" width="26" height="14" rx="2.5"/><path d="M6 10h4.5v5.5H6zM12.5 10h4.5v5.5h-4.5zM19 10h4.5v5.5H19zM25.5 10h2v8.5h-2M4 18h19"/><circle cx="9" cy="22.5" r="2.8"/><circle cx="23" cy="22.5" r="2.8"/>',
};

export function vehiclePinMarkup(type) {
  const color = TRANSPORT_COLORS[type];
  if (!color) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="50" viewBox="0 0 42 50" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.32))"><path d="M21 1C10 1 1 9.5 1 20c0 13 20 29 20 29s20-16 20-29C41 9.5 32 1 21 1Z" fill="${color}" stroke="#ffffff" stroke-width="2.2"/><svg x="5" y="4" width="32" height="30" viewBox="0 0 32 30" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${VEHICLE_SHAPES[type]}</svg></svg>`;
}

export function vehicleLeafletIcon(L, type) {
  return L.divIcon({
    className: 'transport-map-pin',
    html: vehiclePinMarkup(type),
    iconSize: [42, 50],
    iconAnchor: [21, 49],
    popupAnchor: [0, -48],
  });
}

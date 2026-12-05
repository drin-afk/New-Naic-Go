// Leaflet/OpenStreetMap centre; this is not a terminal coordinate.
export const NAIC_CENTER = { lat: 14.3186, lng: 120.766 };

/** External Google Maps link (no API key needed) for directions between two coordinates. */
export function googleMapsDirectionsUrl(from, to, mode = 'transit') {
  if (!to) return null;
  const params = new URLSearchParams({ api: '1', destination: `${to.lat},${to.lng}`, travelmode: mode });
  if (from) params.set('origin', `${from.lat},${from.lng}`);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export const VEHICLE_TYPES = [
  { code: 'tricycle', name: 'Tricycle' },
  { code: 'jeepney', name: 'Jeepney' },
  { code: 'bus', name: 'Bus' },
];
export const vehicleName = (code) => VEHICLE_TYPES.find((v) => v.code === code)?.name || code || '—';

export const COMPLAINT_CATEGORIES = [
  { value: 'scam_fraud', label: 'Suspected scam or fraud' },
  { value: 'overcharging', label: 'Overcharging or fare dispute' },
  { value: 'misconduct_harassment', label: 'Driver misconduct or harassment' },
  { value: 'unsafe_driving', label: 'Unsafe driving' },
  { value: 'route_deviation', label: 'Failure to follow the documented route' },
  { value: 'discrimination', label: 'Discrimination or mistreatment' },
  { value: 'other', label: 'Other transportation-related concern' },
];
export const categoryLabel = (v) => COMPLAINT_CATEGORIES.find((c) => c.value === v)?.label || v;

export const REPORT_STATUSES = {
  submitted: { label: 'Submitted', tone: 'info' },
  under_review: { label: 'Under Review', tone: 'warning' },
  info_requested: { label: 'Additional Information Requested', tone: 'accent' },
  resolved: { label: 'Resolved', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export const AVAILABILITY = {
  available: { label: 'Available', tone: 'success' },
  unavailable: { label: 'Unavailable', tone: 'neutral' },
  temporarily_suspended: { label: 'Temporarily Suspended', tone: 'warning' },
};

export const PASSENGER_CATEGORIES = { regular: 'Regular', student: 'Student', senior_pwd: 'Senior / PWD' };
export const FARE_TYPES = { fixed:'Fixed fare',distance:'Distance-based fare',minimum:'Minimum fare',stop_to_stop:'Stop-to-stop fare',special:'Special-trip fare',range:'Fare range',requires_confirmation:'Save for confirmation' };

export const peso = (n) => (n === null || n === undefined || n === '' ? '—' : `₱${Number(n).toFixed(2)}`);

export function fareText(f) {
  if (!f) return 'Fare information unavailable.';
  if (f.label) return f.label;
  if (f.fare_type === 'requires_confirmation') return 'Fare information unavailable.';
  if (f.fare_type !== 'range') return `${peso(f.amount_min)}${f.fare_type==='minimum'?' minimum':''}`;
  return `${peso(f.amount_min)} – ${peso(f.amount_max)}`;
}

/** Legacy PostgreSQL timestamps are Asia/Manila wall time; new operations use ISO instants. */
export function parseDate(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const value=String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value+'T00:00:00+08:00');
  return new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)?value:value.replace(' ','T')+'+08:00');
}
export function formatDate(s,withTime=false) {
  const d=parseDate(s);
  if(!d || Number.isNaN(d.getTime()))return '—';
  return d.toLocaleString('en-PH',{timeZone:'Asia/Manila',year:'numeric',month:'short',day:'numeric',...(withTime?{hour:'numeric',minute:'2-digit'}:{})});
}

export function timeAgo(s) {
  const d = parseDate(s);
  if (!d) return '—';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs > 1 ? 's' : ''} ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`;
  return formatDate(s);
}

export const minutesLabel = (m) => (m == null ? '—' : m < 60 ? `${m} min` : `${Math.round(m / 60)} hr`);

export const titleCase = (s) => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const todayISO = (value = new Date()) => {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(value).map(part=>[part.type,part.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
};

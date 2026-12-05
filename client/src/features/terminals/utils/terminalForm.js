export const OPERATING_DAYS = [
  ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'],
  ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'],
];

function readSchedule(raw) {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return value && Array.isArray(value.days) ? value : null;
  } catch { return null; }
}

export function terminalForm(record = {}) {
  const schedule = readSchedule(record.operating_schedule);
  return {
    name: record.name || '', address: record.address || '', barangay: record.barangay || '',
    latitude: record.latitude ?? '', longitude: record.longitude ?? '',
    vehicle_type_ids: record.vehicle_type_ids || [], description: record.description || '', contact_info: record.contact_info || '',
    association_name:record.association_name || '', status: record.status === 'inactive' ? 'inactive' : 'active', verification_status: record.verification_status || 'unverified',
    verified_at: record.verified_at || '', verification_source: record.verification_source || '',
    hours_mode: schedule ? 'schedule' : record.operating_hours ? 'text' : 'unknown',
    operating_hours: record.operating_hours || '', days: schedule?.days || [],
    is_24_hours: schedule?.is_24_hours || false, opens: schedule?.opens || '', closes: schedule?.closes || '',
    duplicates_confirmed: false,
    research: { category: 'unknown', municipality: 'Naic', jurisdiction_status: 'needs_review', road_access: 'needs_review',
      road_name: '', landmark: '', plus_code: '', coordinate_status: 'unconfirmed', publication_status: 'draft', identity_status: 'distinct',
      scope_evidence: '', source_url: '', route_claim: '', admin_notes: '', ...Object.fromEntries(Object.entries(record.research || {}).map(([key, value]) => [key, value ?? ''])) },
    operator_links: (record.operator_links || []).map((link) => ({ operator_id: link.operator_id, association_kind: link.association_kind,
      verification_status: link.verification_status, evidence_reference: link.evidence_reference })),
  };
}

const coordinate = (value) => value === '' || value === null ? null : Number(value);
export function terminalPayload(values) {
  return {
    association_name:values.association_name?.trim() || null, name: values.name.trim(), address: values.address.trim(), barangay: values.barangay.trim() || null,
    latitude: coordinate(values.latitude), longitude: coordinate(values.longitude),
    description: values.description.trim() || null, contact_info: values.contact_info.trim() || null, status: values.status,
    vehicle_type_ids: values.vehicle_type_ids, verification_status: values.verification_status,
    verified_at: values.verification_status === 'verified' ? values.verified_at || null : null,
    verification_source: values.verification_source.trim() || null,
    operating_hours: values.hours_mode === 'text' ? values.operating_hours.trim() || null : null,
    operating_schedule: values.hours_mode === 'schedule' ? {
      days: values.days, is_24_hours: values.is_24_hours,
      opens: values.is_24_hours ? null : values.opens, closes: values.is_24_hours ? null : values.closes,
    } : null,
    duplicates_confirmed: values.duplicates_confirmed,
    ...(values.publication_action ? { publication_action:values.publication_action,accuracy_confirmed:values.accuracy_confirmed } : {}),
    research: Object.fromEntries(Object.entries(values.research || {}).filter(([key]) => !['terminal_id', 'updated_by', 'updated_at'].includes(key))
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() || null : value])),
    operator_links: values.operator_links || [],
  };
}

export function hasCoordinates(latitude, longitude) {
  return latitude !== '' && latitude != null && longitude !== '' && longitude != null
    && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))
    && Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180;
}

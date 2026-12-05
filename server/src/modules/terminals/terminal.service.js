const { query } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const NEARBY_METRES = 100;
const normalizeName = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const hasCoordinate = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const fieldError = (field, message) => new ApiError(422, message, [{ field, message }]);

function distanceMetres(a, b) {
  if (![a.latitude, a.longitude, b.latitude, b.longitude].every(hasCoordinate)) return null;
  const rad = (degrees) => Number(degrees) * Math.PI / 180;
  const lat = rad(b.latitude) - rad(a.latitude);
  const lng = rad(b.longitude) - rad(a.longitude);
  const h = Math.sin(lat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(lng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function duplicateCandidates(candidate, records, excludeId) {
  const name = normalizeName(candidate.name);
  const tokens = new Set(name.split(' ').filter((word) => word.length > 2 && word !== 'terminal'));
  return records.filter((row) => Number(row.id) !== Number(excludeId)).flatMap((row) => {
    const other = normalizeName(row.name);
    const exactName = Boolean(name && name === other);
    const otherTokens = new Set(other.split(' ').filter((word) => word.length > 2 && word !== 'terminal'));
    const shared = [...tokens].filter((word) => otherTokens.has(word)).length;
    const union = new Set([...tokens, ...otherTokens]).size;
    const similarName = !exactName && shared >= 2 && shared / union >= 0.6;
    const distance = distanceMetres(candidate, row);
    const nearby = distance !== null && distance <= NEARBY_METRES;
    if (!exactName && !similarName && !nearby) return [];
    return [{ id: row.id, name: row.name, address: row.address, status: row.status, exact_name: exactName,
      reasons: [exactName ? 'Same terminal name' : similarName ? 'Similar terminal name' : null,
        nearby ? `Within ${NEARBY_METRES} metres of this pin` : null].filter(Boolean),
      distance_metres: distance === null ? null : Math.round(distance) }];
  }).sort((a, b) => Number(b.exact_name) - Number(a.exact_name) || (a.distance_metres ?? Infinity) - (b.distance_metres ?? Infinity));
}

async function findDuplicates(candidate, excludeId) {
  const records = await query('SELECT id, name, address, status, latitude, longitude FROM terminals');
  const entries = await query('SELECT terminal_id,claimed_name,resolution,evidence_json FROM terminal_research_entries');
  const aliases = entries.filter((entry) => entry.resolution !== 'possible_alias').flatMap((entry) => {
    const record = records.find((row) => row.id === entry.terminal_id);
    if (!record) return [];
    const evidence = typeof entry.evidence_json === 'string' ? JSON.parse(entry.evidence_json) : entry.evidence_json;
    return [entry.claimed_name, ...(evidence?.aliases || [])].map((name) => ({ ...record, name }));
  });
  const matches = duplicateCandidates(candidate, [...records, ...aliases], excludeId);
  for (const entry of entries.filter((row) => row.resolution === 'possible_alias' && normalizeName(row.claimed_name) === normalizeName(candidate.name))) {
    const record = records.find((row) => row.id === entry.terminal_id && row.id !== Number(excludeId));
    if (record) matches.push({ ...record, exact_name:false, distance_metres:null, reasons:['Research holds this name as a possible alias of the same complex. Confirm physical identity before creating a separate record.'] });
  }
  const unique = new Map();
  for (const match of matches) if (!unique.has(match.id) || match.exact_name) unique.set(match.id, { ...match, name:records.find((row) => row.id === match.id)?.name || match.name });
  return [...unique.values()];
}

async function assertDuplicateReview(body, excludeId) {
  const duplicates = await findDuplicates(body, excludeId);
  if (duplicates.some((row) => row.exact_name)) throw new ApiError(409, 'A terminal with this name already exists. Edit that record instead.', [{ field: 'name', message: 'This terminal name already exists.' }]);
  if (duplicates.length && body.duplicates_confirmed !== true) {
    throw new ApiError(409, 'Review the similar or nearby terminals and confirm this is a separate terminal.', [{ field: 'duplicates_confirmed', message: 'Review possible duplicates before saving.' }]);
  }
}

function normalizeSchedule(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw fieldError('operating_schedule', 'Choose valid operating days and times.');
  if (!Array.isArray(value.days) || !value.days.length || value.days.some((day) => !DAYS.includes(day))) {
    throw fieldError('operating_schedule', 'Select at least one operating day.');
  }
  const days = DAYS.filter((day) => value.days.includes(day));
  if (typeof value.is_24_hours !== 'boolean') throw fieldError('operating_schedule', 'Choose whether the terminal operates 24 hours.');
  if (value.is_24_hours) return { days, is_24_hours: true, opens: null, closes: null };
  const validTime = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  if (!validTime(value.opens) || !validTime(value.closes) || value.opens === value.closes) {
    throw fieldError('operating_schedule', 'Enter opening and closing times, or select 24 hours.');
  }
  return { days, is_24_hours: false, opens: value.opens, closes: value.closes };
}

function scheduleLabel(schedule) {
  const days = schedule.days.map((day) => day[0].toUpperCase() + day.slice(1)).join(', ');
  const hours = schedule.is_24_hours ? '24 hours' : `${schedule.opens}–${schedule.closes}${schedule.closes < schedule.opens ? ' (next day)' : ''}`;
  return `${days}: ${hours}`;
}

function terminalChanges(body, before, userId) {
  const changes = { ...body };
  const latitude = body.latitude !== undefined ? body.latitude : before?.latitude;
  const longitude = body.longitude !== undefined ? body.longitude : before?.longitude;
  if (hasCoordinate(latitude) !== hasCoordinate(longitude)) throw fieldError('latitude', 'Provide both latitude and longitude, or leave both empty.');
  if (body.operating_schedule !== undefined) {
    const schedule = normalizeSchedule(body.operating_schedule);
    changes.operating_schedule = schedule ? JSON.stringify(schedule) : null;
    if (schedule) changes.operating_hours = scheduleLabel(schedule);
  }
  // Compatibility metadata is retained; it never gates municipal saves.
  changes.verification_status = body.verification_status || before?.verification_status || 'unverified';
  changes.verified_by = changes.verification_status==='verified' ? userId : null;
  changes.verified_at = changes.verification_status==='verified' ? body.verified_at || before?.verified_at || null : null;
  changes.is_demo = 0;
  return changes;
}

module.exports = { NEARBY_METRES, normalizeName, duplicateCandidates, distanceMetres, findDuplicates, assertDuplicateReview,
  normalizeSchedule, scheduleLabel, terminalChanges };

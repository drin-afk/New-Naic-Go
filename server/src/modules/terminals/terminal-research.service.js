const { query } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
const { assertPublication, publicationStatus, publicationIssues } = require('./terminal-policy');
const { terminalConnections } = require('./terminal-connections.service');

const PROFILE_FIELDS = ['category', 'municipality', 'jurisdiction_status', 'road_access', 'road_name', 'landmark', 'plus_code',
  'coordinate_status', 'publication_status', 'scope_evidence', 'source_url', 'route_claim', 'admin_notes', 'identity_status'];
const ENUMS = {
  category: ['terminal_facility', 'loading_point', 'unknown'], jurisdiction_status: ['documented_naic', 'needs_review', 'outside_naic'],
  road_access: ['direct_main_road', 'accessible_main_road', 'out_of_scope', 'needs_review'],
  coordinate_status: ['unconfirmed', 'map_supported', 'field_confirmed', 'approximate'], publication_status: ['draft', 'published', 'unpublished'],
  identity_status: ['distinct', 'needs_review'],
};

function profileChanges(input, terminal, before, userId) {
  const profile = { category: 'unknown', municipality: 'Naic', jurisdiction_status: 'needs_review', road_access: 'needs_review',
    coordinate_status: 'unconfirmed', publication_status: 'draft', identity_status: 'distinct', ...before };
  for (const key of PROFILE_FIELDS) if (Object.hasOwn(input, key)) profile[key] = input[key];
  profile.publication_status = publicationStatus(profile.publication_status);
  for (const [key, options] of Object.entries(ENUMS)) if (!options.includes(profile[key])) throw ApiError.badRequest(`Invalid ${key}.`);
  if (profile.municipality !== 'Naic') throw ApiError.badRequest('Only terminals in Naic are supported. Use outside_naic and withhold the record if research proves it is outside Naic.');
  for (const key of ['scope_evidence', 'route_claim', 'admin_notes']) if (profile[key] != null && (typeof profile[key] !== 'string' || profile[key].length > 5000)) throw ApiError.badRequest(`Invalid ${key}.`);
  if (profile.source_url && !/^https?:\/\/[^\s]+$/i.test(profile.source_url)) throw ApiError.badRequest('Use an HTTP or HTTPS source URL.');
  assertPublication(terminal, profile);
  return { ...profile, updated_by: userId };
}

async function saveProfile(id, input, terminal, userId, conn) {
  const [before] = await query('SELECT * FROM terminal_research_profiles WHERE terminal_id = ?', [id], conn);
  const profile = profileChanges(input, terminal, before, userId);
  if (profile.publication_status === 'published') {
    const types = await query('SELECT vehicle_type_id FROM terminal_vehicle_types WHERE terminal_id = ?', [id], conn);
    if (!types.length) throw new ApiError(422, 'Select at least one documented vehicle type before publication.');
  }
  const fields = [...PROFILE_FIELDS, 'updated_by'];
  await query(`INSERT INTO terminal_research_profiles (terminal_id,${fields.join(',')}) VALUES (${['?', ...fields.map(() => '?')].join(',')})
    ON CONFLICT (terminal_id) DO UPDATE SET ${fields.map((key) => `${key}=EXCLUDED.${key}`).join(',')}`, [id, ...fields.map((key) => profile[key] ?? null)], conn);
}

async function saveOperatorLinks(id, links, conn) {
  if (!Array.isArray(links)) throw ApiError.badRequest('Invalid operator associations.');
  for (const link of links) {
    if (!Number.isInteger(link.operator_id) || !['documented_address', 'confirmed_service'].includes(link.association_kind)
      || !['unverified', 'verified'].includes(link.verification_status) || typeof link.evidence_reference !== 'string' || link.evidence_reference.trim().length < 3 || link.evidence_reference.length > 5000) {
      throw ApiError.badRequest('Each operator association needs a valid operator, relationship type, verification and evidence.');
    }
    const [operator] = await query('SELECT id,status,verification_status FROM transport_operators WHERE id = ?', [link.operator_id], conn);
    if (!operator) throw ApiError.badRequest('Operator not found.');
    if (link.association_kind === 'confirmed_service' && link.verification_status === 'verified'
      && (operator.status !== 'active' || operator.verification_status !== 'verified')) throw ApiError.badRequest('Confirm the operator is active and verified before verifying its current terminal service.');
  }
  await query('DELETE FROM terminal_operators WHERE terminal_id = ?', [id], conn);
  for (const link of new Map(links.map((link) => [link.operator_id, link])).values()) {
    await query('INSERT INTO terminal_operators (terminal_id,operator_id,association_kind,verification_status,evidence_reference) VALUES (?,?,?,?,?)',
      [id, link.operator_id, link.association_kind, link.verification_status, link.evidence_reference.trim()], conn);
  }
}

async function assertVehicleTypes(ids) {
  if (!Array.isArray(ids) || !ids.length) return;
  const unique = [...new Set(ids)];
  const types = await query("SELECT id FROM vehicle_types WHERE id IN (?) AND is_active = 1 AND code IN ('bus','jeepney','tricycle')", [unique]);
  if (types.length !== unique.length) throw ApiError.badRequest('Select an active transportation type.');
}

async function enrichTerminals(rows) {
  if (!rows.length) return rows;
  const ids = rows.map((row) => row.id);
  const [profiles, entries, links,connections] = await Promise.all([
    query('SELECT * FROM terminal_research_profiles WHERE terminal_id IN (?)', [ids]),
    query('SELECT * FROM terminal_research_entries WHERE terminal_id IN (?) ORDER BY research_key', [ids]),
    query(`SELECT x.*,o.name AS operator_name,o.status AS operator_status,o.verification_status AS operator_verification_status
      FROM terminal_operators x JOIN transport_operators o ON o.id=x.operator_id WHERE x.terminal_id IN (?)`, [ids]),
    terminalConnections(ids),
  ]);
  return rows.map((row) => ({ ...row, publication_issues: publicationIssues(row, profiles.find((p) => p.terminal_id === row.id)), research: profiles.find((p) => p.terminal_id === row.id) || null,
    documented_routes:connections.routes.filter((route) => route.terminal_id === row.id),
    published_fares:connections.publishedFares.filter((fare) => fare.terminal_id === row.id),
    research_entries: entries.filter((p) => p.terminal_id === row.id).map((p) => ({ ...p, evidence_json: typeof p.evidence_json === 'string' ? JSON.parse(p.evidence_json) : p.evidence_json })),
    operator_links: links.filter((p) => p.terminal_id === row.id),
  }));
}

module.exports = { PROFILE_FIELDS, profileChanges, saveProfile, saveOperatorLinks, enrichTerminals, assertVehicleTypes };

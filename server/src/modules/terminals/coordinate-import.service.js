const dataset = require('../../../../database/research/terminal-coordinates.json');
const { normalizeName, distanceMetres, duplicateCandidates } = require('./terminal.service');
const { inNaicArea, publicationIssues } = require('./terminal-policy');
const { checkMainRoadProximity } = require('./naic-boundary');

const parse = (value) => typeof value === 'string' ? JSON.parse(value) : value;
function validateCoordinatesDataset(input = dataset) {
  const keys = new Set();
  for (const item of input.terminals) {
    if (keys.has(item.key) || !item.name || !item.address) throw Error('Invalid or duplicate research identity.');
    keys.add(item.key);
    if ((item.latitude != null || item.longitude != null) && !inNaicArea(item)) throw Error(`Invalid Naic-area coordinate pair: ${item.name}`);
    if (!item.sources?.length || item.sources.some((key) => !input.sources[key])) throw Error(`Missing evidence: ${item.name}`);
    if (item.vehicle_types.some((code) => !['bus','jeepney','tricycle'].includes(code))) throw Error('Unsupported vehicle type.');
  }
}

async function snapshot(execute) {
  return { terminals: await execute('SELECT * FROM terminals ORDER BY id'),
    profiles: await execute('SELECT * FROM terminal_research_profiles ORDER BY terminal_id'),
    types: await execute('SELECT * FROM terminal_vehicle_types ORDER BY terminal_id,vehicle_type_id'),
    entries: await execute('SELECT * FROM terminal_research_entries ORDER BY research_key') };
}

async function logRun(execute, action, userId, before, report) {
  const after = await snapshot(execute);
  const result = await execute("INSERT INTO terminal_import_runs (dataset_version,action,administrator_id,report_json,before_json) VALUES (?,?,?,?,?) RETURNING id",
    [dataset.version, action, userId ?? null, JSON.stringify(report), JSON.stringify({ before, after })]);
  report.run_id = result.insertId;
  return report;
}

async function importCoordinates(execute, userId = null) {
  validateCoordinatesDataset();
  const before = await snapshot(execute);
  const rows = structuredClone(before.terminals);
  const types = await execute('SELECT id,code FROM vehicle_types');
  const typeIds = new Map(types.map((row) => [row.code, row.id]));
  if (['bus','jeepney','tricycle'].some((code) => !typeIds.has(code))) throw Error('Existing vehicle types are incomplete.');
  const report = { dataset_version: dataset.version, existing_records: rows.length, inserted: 0, updated: 0, duplicates_skipped: 0, unchanged: 0, records: [] };
  const ordered = [...dataset.terminals.filter((item) => !item.possible_alias_of), ...dataset.terminals.filter((item) => item.possible_alias_of)];
  for (const item of ordered) {
    const oldEntry = before.entries.find((entry) => entry.research_key === item.key);
    if (oldEntry) {
      report.unchanged++; if (oldEntry.resolution === 'possible_alias') report.duplicates_skipped++;
      report.records.push({ name: item.name, id: oldEntry.terminal_id, action: 'unchanged', supplied_latitude:item.latitude, supplied_longitude:item.longitude, alias:oldEntry.resolution === 'possible_alias' }); continue;
    }
    const evidence = JSON.stringify({ ...item, dataset_version:dataset.version, coordinate_classification:item.coordinate_status,
      source_references:item.sources.map((key) => ({ key, ...dataset.sources[key] })) });
    if (item.possible_alias_of) {
      const [parent] = await execute('SELECT terminal_id FROM terminal_research_entries WHERE research_key = ?', [item.possible_alias_of]);
      const parentRow = rows.find((row) => row.id === parent?.terminal_id) || rows.find((row) => normalizeName(row.name) === normalizeName('Naic Grand Central Terminal'));
      if (!parentRow) throw Error('Grand Central candidate must exist before recording possible aliases.');
      await execute("INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,'possible_alias',?)", [item.key,parentRow.id,item.name,evidence]);
      report.duplicates_skipped++;
      report.records.push({ name:item.name,id:parentRow.id,action:'possible alias held; coordinate retained as evidence only',alias:true,supplied_latitude:item.latitude,supplied_longitude:item.longitude }); continue;
    }
    const legacy = before.entries.find((entry) => entry.research_key === item.legacy_key && entry.resolution !== 'possible_alias');
    const names = [item.name,...(item.aliases || [])].map(normalizeName);
    const matches = rows.filter((row) => row.id === legacy?.terminal_id || names.includes(normalizeName(row.name)));
    if (matches.length > 1 || (matches[0] && distanceMetres(item,matches[0]) > 100)) {
      report.records.push({ name:item.name,id:null,action:'identity conflict held for review',supplied_latitude:item.latitude,supplied_longitude:item.longitude }); continue;
    }
    let terminal = matches[0];
    let created = false;
    if (!terminal) {
      // A new nearby research name is held, rather than creating another facility.
      const nearby = duplicateCandidates(item, rows);
      if (nearby.length) {
        await execute("INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,'held_for_review',?)", [item.key,nearby[0].id,item.name,evidence]);
        report.duplicates_skipped++; report.records.push({ name:item.name,id:nearby[0].id,action:'nearby candidate held for identity review' }); continue;
      }
      const inserted = await execute("INSERT INTO terminals (name,address,barangay,latitude,longitude,description,status,verification_status,verification_source,is_demo) VALUES (?,?,?,?,?,?,'unknown','unverified',?,0) RETURNING id",
        [item.name,item.address,item.barangay,item.latitude,item.longitude,item.notes,item.sources.map((key) => dataset.sources[key].title).join('; ').slice(0,500)]);
      terminal = { id:inserted.insertId,name:item.name,address:item.address,barangay:item.barangay,latitude:item.latitude,longitude:item.longitude,status:'unknown',verification_status:'unverified',is_demo:0 };
      rows.push(terminal); report.inserted++; created = true;
      for (const code of item.vehicle_types) await execute('INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,?)', [terminal.id,typeIds.get(code)]);
    }
    const changes = {};
    const protectedRecord = terminal.verification_status === 'verified';
    let addedTypes = false;
    if (!created && !protectedRecord) {
      for (const field of ['barangay','latitude','longitude']) if (terminal[field] == null && item[field] != null) changes[field] = item[field];
      // Convert only untouched candidates created inactive by the old importer.
      // A later explicit deactivation must survive every import.
      if (legacy?.resolution === 'canonical' && terminal.status === 'inactive' && terminal.updated_at === terminal.created_at) changes.status = 'unknown';
      if (Object.keys(changes).length) {
        await execute(`UPDATE terminals SET ${Object.keys(changes).map((field) => `${field}=?`).join(',')} WHERE id=?`, [...Object.values(changes),terminal.id]);
        Object.assign(terminal,changes);
      }
      if (!before.types.some((type) => type.terminal_id === terminal.id)) {
        for (const code of item.vehicle_types) await execute('INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,?)',[terminal.id,typeIds.get(code)]);
        addedTypes = Boolean(item.vehicle_types.length);
      }
    }
    let [profile] = await execute('SELECT * FROM terminal_research_profiles WHERE terminal_id = ?', [terminal.id]);
    const additions = {};
    const pinMatches = item.latitude != null && distanceMetres(item,terminal) != null && distanceMetres(item,terminal) <= 10;
    if (!profile) {
      await execute("INSERT INTO terminal_research_profiles (terminal_id,category,municipality,jurisdiction_status,road_access,coordinate_status,publication_status,identity_status) VALUES (?,?,'Naic',?,?,'unconfirmed','draft',?)",
        [terminal.id,item.category,item.jurisdiction_status,item.road_access,item.identity_status || 'distinct']);
      [profile] = await execute('SELECT * FROM terminal_research_profiles WHERE terminal_id = ?', [terminal.id]);
    }
    // New research can fill missing provenance, never replace a field-confirmed
    // classification or an administrator's later scope correction.
    if (profile.coordinate_status === 'unconfirmed' && pinMatches) additions.coordinate_status = item.coordinate_status;
    if (profile.publication_status !== 'published') {
      if (profile.road_access === 'needs_review' && item.road_access !== 'needs_review') additions.road_access = item.road_access;
      if (profile.jurisdiction_status === 'needs_review' && item.jurisdiction_status === 'documented_naic') additions.jurisdiction_status = item.jurisdiction_status;
      if (item.identity_status === 'needs_review') additions.identity_status = 'needs_review';
    }
    for (const field of ['road_name','landmark','plus_code','route_claim']) if (!profile[field] && item[field]) additions[field] = item[field];
    if (!profile.source_url) additions.source_url = item.sources.map((key) => dataset.sources[key].url).find(Boolean) || null;
    if (!profile.scope_evidence || profile.scope_evidence.includes('Research assessment only.')) additions.scope_evidence = `${item.notes} Sources: ${item.sources.map((key) => dataset.sources[key].title).join('; ')}.`;
    if (Object.keys(additions).length) await execute(`UPDATE terminal_research_profiles SET ${Object.keys(additions).map((field) => `${field}=?`).join(',')} WHERE terminal_id=?`, [...Object.values(additions),terminal.id]);
    await execute('INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,?,?)', [item.key,terminal.id,item.name,created ? 'canonical' : 'existing_match',evidence]);
    if (!created && (Object.keys(changes).length || Object.keys(additions).length || addedTypes)) report.updated++;
    report.records.push({ name:item.name,id:terminal.id,action:created ? 'inserted unverified' : protectedRecord ? 'verified record preserved; research evidence linked' : 'existing record completed',
      supplied_latitude:item.latitude,supplied_longitude:item.longitude,saved_latitude:terminal.latitude,saved_longitude:terminal.longitude,verification_status:terminal.verification_status });
  }
  return logRun(execute,'import',userId,before,report);
}

async function validateTerminals(execute) {
  const state = await snapshot(execute);
  const records = state.terminals.map((terminal) => {
    const profile = state.profiles.find((p) => p.terminal_id === terminal.id);
    const reasons = publicationIssues(terminal,profile);
    if (!state.types.some((type) => type.terminal_id === terminal.id)) reasons.push('Supported vehicle type not documented');
    const geography = (terminal.latitude != null && terminal.longitude != null)
      ? checkMainRoadProximity(terminal.latitude, terminal.longitude)
      : null;
    return { id:terminal.id,name:terminal.name,latitude:terminal.latitude,longitude:terminal.longitude,status:terminal.status,
      verification_status:terminal.verification_status,publication_status:profile?.publication_status || 'draft',coordinate_status:profile?.coordinate_status || 'unconfirmed',
      eligible:!reasons.length,reasons,missing_fields:['barangay','operating_hours','latitude','longitude'].filter((field) => terminal[field] == null),
      duplicates:duplicateCandidates(terminal,state.terminals,terminal.id),
      geography };
  });
  return { records,total:records.length,eligible:records.filter((row) => row.eligible).length,
    published:records.filter((row) => row.publication_status === 'published' && row.eligible).length,
    missing_coordinates:records.filter((row) => row.latitude == null || row.longitude == null).length,
    aliases:state.entries.filter((entry) => ['possible_alias','held_for_review'].includes(entry.resolution)).map((entry) => ({ ...entry,evidence_json:parse(entry.evidence_json) })) };
}

async function publishEligible(execute,userId = null,ids) {
  if (ids !== undefined && (!Array.isArray(ids) || !ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1))) throw Error('Select valid terminal IDs.');
  const before = await snapshot(execute);
  const validation = await validateTerminals(execute);
  const report = { published:[],already_published:[],excluded:[] };
  for (const row of validation.records.filter((record) => !ids || ids.includes(record.id))) {
    // Bulk actions never undo an explicit unpublication; use the editor to republish.
    if (!row.eligible || row.publication_status === 'unpublished') { report.excluded.push({ id:row.id,name:row.name,reasons:row.publication_status === 'unpublished' ? ['Explicitly unpublished; administrator editor required'] : row.reasons }); continue; }
    if (row.publication_status === 'published') { report.already_published.push(row.id); continue; }
    await execute("UPDATE terminal_research_profiles SET publication_status='published',updated_by=? WHERE terminal_id=?", [userId,row.id]);
    report.published.push(row.id);
  }
  return logRun(execute,'publish',userId,before,report);
}

module.exports = { dataset, validateCoordinatesDataset, importCoordinates, validateTerminals, publishEligible, snapshot };

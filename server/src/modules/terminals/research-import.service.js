const { normalizeName, distanceMetres } = require('./terminal.service');

function matchExisting(item, rows) {
  const aliases = [item.name, ...(item.aliases || [])].map(normalizeName);
  const matches = rows.filter((row) => aliases.includes(normalizeName(row.name)));
  if (matches.length > 1) throw Error(`Ambiguous terminal identity: ${item.name}. Review before importing.`);
  if (!matches.length) return null;
  const distance = distanceMetres(item, matches[0]);
  // A name alone never silently resolves conflicting physical locations.
  if (distance !== null && distance > 100) throw Error(`Terminal name matches a conflicting pin: ${item.name}. Review before importing.`);
  return matches[0];
}

function validateDataset(dataset) {
  const keys = new Set();
  for (const item of [...dataset.terminals, ...dataset.operators]) {
    if (keys.has(item.key)) throw Error(`Duplicate research key: ${item.key}`);
    keys.add(item.key);
    if (!item.name || !item.address || item.vehicle_types.some((v) => !['bus', 'jeepney', 'tricycle'].includes(v))) throw Error('Invalid research record.');
    if (!item.sources?.length || item.sources.some((key) => !dataset.sources[key])) throw Error(`Missing source for ${item.name}`);
    if (item.latitude != null || item.longitude != null) {
      if (!Number.isFinite(item.latitude) || !Number.isFinite(item.longitude) || Math.abs(item.latitude) > 90 || Math.abs(item.longitude) > 180) throw Error('Invalid research coordinate pair.');
    }
  }
  for (const item of dataset.terminals) if (item.possible_alias_of && !dataset.terminals.some((other) => other.key === item.possible_alias_of && !other.possible_alias_of)) throw Error('Invalid possible-alias reference.');
  for (const item of dataset.operators) if (item.terminal_key && !dataset.terminals.some((other) => other.key === item.terminal_key && !other.possible_alias_of)) throw Error('Invalid operator terminal reference.');
}

async function importResearch(dataset, execute, { preservePriorPublication = true } = {}) {
  validateDataset(dataset);
  const rows = await execute('SELECT * FROM terminals ORDER BY id');
  const types = await execute('SELECT id,code FROM vehicle_types');
  const typeIds = new Map(types.map((t) => [t.code, t.id]));
  if (['bus', 'jeepney', 'tricycle'].some((code) => !typeIds.has(code))) throw Error('Existing vehicle categories are incomplete; no new category will be created.');
  const resolved = new Map();
  const report = { version: dataset.version, new_terminals: 0, new_operators: 0, existing_matches: 0, possible_aliases_held: 0, skipped_entries: 0, new_operator_associations: 0, terminals: [] };
  const evidence = (item) => JSON.stringify({ ...item, dataset_version: dataset.version, reviewed_on: dataset.reviewed_on,
    source_references: item.sources.map((key) => ({ key, ...dataset.sources[key] })) });
  const sourceText = (item) => item.sources.map((key) => dataset.sources[key].title).join('; ');
  const sourceUrl = (item) => item.sources.map((key) => dataset.sources[key].url).find(Boolean) || null;
  for (const item of dataset.terminals.filter((t) => !t.possible_alias_of)) {
    const [entry] = await execute('SELECT terminal_id FROM terminal_research_entries WHERE research_key = ?', [item.key]);
    if (entry) {
      if (!entry.terminal_id) throw Error(`Research identity ${item.key} lost its terminal; manual resolution is required.`);
      resolved.set(item.key, entry.terminal_id); report.skipped_entries++;
      report.terminals.push({ research_key: item.key, id: entry.terminal_id, name: item.name, action: 'unchanged' }); continue;
    }
    const existing = matchExisting(item, rows);
    let id = existing?.id;
    if (!existing) {
      const result = await execute(`INSERT INTO terminals (name,address,barangay,latitude,longitude,description,status,verification_status,verification_source,is_demo)
        VALUES (?,?,?,?,?,?,'inactive','unverified',?,0) RETURNING id`, [item.name, item.address, item.barangay ?? null, item.latitude ?? null, item.longitude ?? null, item.notes, sourceText(item).slice(0, 500)]);
      id = result.insertId; report.new_terminals++;
      for (const code of item.vehicle_types) await execute('INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,?)', [id, typeIds.get(code)]);
      rows.push({ ...item, id, verification_status: 'unverified' });
    } else report.existing_matches++;
    resolved.set(item.key, id);
    const existingProfile = await execute('SELECT terminal_id FROM terminal_research_profiles WHERE terminal_id = ?', [id]);
    if (!existingProfile.length) {
      // Preserve an already-published, staff-verified existing terminal only when
      // independent road/location evidence supports the main-road scope.
      const preservePublication = preservePriorPublication && existing?.status === 'active' && existing.verification_status === 'verified' && !existing.is_demo
        && item.jurisdiction_status === 'documented_naic' && item.road_access === 'direct_main_road' && item.coordinate_status === 'map_supported';
      await execute(`INSERT INTO terminal_research_profiles
        (terminal_id,category,municipality,jurisdiction_status,road_access,road_name,landmark,plus_code,coordinate_status,publication_status,scope_evidence,source_url,route_claim,admin_notes)
        VALUES (?,?,'Naic',?,?,?,?,?,?,?,?,?,?,?)`, [id, item.category, item.jurisdiction_status, item.road_access, item.road_name ?? null, item.landmark ?? null,
        item.plus_code ?? null, item.coordinate_status, preservePublication ? 'published' : 'draft',
        `${sourceText(item)}. ${preservePublication ? 'Existing staff-verified public record retained; map source documents Naic and Antero Soriano Highway. No verification values changed.' : 'Research assessment only. Administrator must confirm Naic jurisdiction, physical identity and main-road access before publication.'}`,
        sourceUrl(item), item.route_claim ?? null, item.notes]);
    }
    await execute('INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,?,?)',
      [item.key, id, item.name, existing ? 'existing_match' : 'canonical', evidence(item)]);
    report.terminals.push({ research_key: item.key, id, name: existing?.name || item.name, vehicle_types: item.vehicle_types, action: existing ? 'existing preserved' : 'created unverified candidate' });
  }
  for (const item of dataset.terminals.filter((t) => t.possible_alias_of)) {
    const [entry] = await execute('SELECT terminal_id FROM terminal_research_entries WHERE research_key = ?', [item.key]);
    if (entry) { report.skipped_entries++; continue; }
    await execute('INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,?,?)',
      [item.key, resolved.get(item.possible_alias_of), item.name, 'possible_alias', evidence(item)]);
    report.possible_aliases_held++;
  }
  for (const item of dataset.operators) {
    let [operator] = await execute('SELECT id FROM transport_operators WHERE research_key = ? OR identity_key = ?', [item.key, normalizeName(item.name)]);
    if (operator) { report.skipped_entries++; continue; }
    const result = await execute(`INSERT INTO transport_operators (research_key,name,identity_key,address,verification_source,source_url,notes,evidence_json)
      VALUES (?,?,?,?,?,?,?,?) RETURNING id`, [item.key, item.name, normalizeName(item.name), item.address, sourceText(item), sourceUrl(item), item.notes, evidence(item)]);
    operator = { id: result.insertId }; report.new_operators++;
    for (const code of item.vehicle_types) await execute('INSERT INTO operator_vehicle_types (operator_id,vehicle_type_id) VALUES (?,?)', [operator.id, typeIds.get(code)]);
    if (item.terminal_key) {
      await execute(`INSERT INTO terminal_operators (terminal_id,operator_id,association_kind,verification_status,evidence_reference) VALUES (?,?,?,'unverified',?)`,
        [resolved.get(item.terminal_key), operator.id, item.association_kind, `${sourceText(item)}. Registered address only; current terminal service is unverified.`]);
      report.new_operator_associations++;
    }
  }
  return report;
}

module.exports = { matchExisting, validateDataset, importResearch };

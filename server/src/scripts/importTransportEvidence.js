const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pool, query, transaction } = require('../config/db');
const env = require('../config/env');
const { importResearch } = require('../modules/terminals/research-import.service');
const { normalizeName, duplicateCandidates } = require('../modules/terminals/terminal.service');
const { isInNaic } = require('../modules/terminals/naic-boundary');
const { validatePath } = require('../modules/routes/route-path.service');
const legacy = require('../../../database/research/naic-terminals.json');
const dataset = require('../../../database/research/naic-transport-evidence.json');
const mappedRoute = require('../../../database/research/naic-pitx-osm-route.json');

const root = path.resolve(__dirname, '../../..');
const provenance = (entry) => ({
  ...entry, reviewed_on: dataset.reviewed_on, dataset_version: dataset.version,
  source_references: entry.sources.map((key) => ({ key, ...dataset.sources[key] })),
});
const sourceList = (entry) => entry.sources.map((key) => dataset.sources[key].url).join('\n');

async function backup() { return require('../shared/utils/backup').backupDatabase('transport-evidence').file; }

async function importSupplement(execute) {
  const types = new Map((await execute('SELECT code,id FROM vehicle_types')).map((type) => [type.code, type.id]));
  const terminalId = async (key) => key && (await execute('SELECT terminal_id FROM terminal_research_entries WHERE research_key=?', [key]))[0]?.terminal_id;
  const report = { terminals: [], operators: [], routes: [], fares: 0, draft_paths: 0, incomplete_tricycle_routes: 0, sources: 0 };
  const terminals = await execute('SELECT * FROM terminals');
  for (const item of dataset.terminals) {
    if (await terminalId(item.key)) continue;
    if (item.latitude != null && !isInNaic(item.latitude, item.longitude)) throw Error('Mapped point is outside Naic: ' + item.name);
    let id = await terminalId(item.possible_alias_of || item.legacy_key);
    let decision = item.possible_alias_of ? 'possible_alias' : 'existing_match';
    if (!id) {
      const existing = duplicateCandidates(item, terminals).find((candidate) => candidate.exact_name || (candidate.distance_metres ?? Infinity) <= 100);
      if (existing) {
        id = existing.id;
        decision = 'held_for_review';
      } else {
        const inserted = await execute(`INSERT INTO terminals (name,address,barangay,latitude,longitude,status,description,verification_status,verification_source)
          VALUES (?,?,?,?,?,'unknown',?,'unverified',?) RETURNING id`, [item.name, item.address, item.barangay ?? null, item.latitude, item.longitude, item.notes, dataset.sources[item.sources[0]].title]);
        id = inserted.insertId;
        decision = 'canonical';
        terminals.push({ ...item, id });
        for (const type of item.vehicle_types) await execute('INSERT INTO terminal_vehicle_types VALUES (?,?)', [id, types.get(type)]);
        await execute(`INSERT INTO terminal_research_profiles (terminal_id,category,jurisdiction_status,road_access,coordinate_status,publication_status,scope_evidence,source_url)
          VALUES (?,?,?,?,?,'draft',?,?)`, [id, item.category, item.jurisdiction_status, item.road_access,
          item.coordinate_status, item.notes, dataset.sources[item.sources[0]].url]);
      }
    }
    await execute('INSERT INTO terminal_research_entries (research_key,terminal_id,claimed_name,resolution,evidence_json) VALUES (?,?,?,?,?)',
      [item.key,id,item.name,decision,JSON.stringify(provenance(item))]);
    report.terminals.push({ name: item.name, id, decision });
  }

  const operatorIds = new Map();
  for (const item of dataset.operators) {
    const [existing] = await execute('SELECT id FROM transport_operators WHERE research_key=? OR identity_key=?', [item.key, normalizeName(item.name)]);
    if (existing) { operatorIds.set(item.key, existing.id); continue; }
    const added = await execute(`INSERT INTO transport_operators (research_key,name,identity_key,organization_type,source_url,verification_source,notes,evidence_json)
      VALUES (?,?,?,?,?,?,?,?) RETURNING id`, [item.key,item.name,normalizeName(item.name),item.organization_type,dataset.sources[item.sources[0]].url,
      dataset.sources[item.sources[0]].title,item.notes,JSON.stringify(provenance(item))]);
    operatorIds.set(item.key, added.insertId);
    for (const type of item.vehicle_types) await execute('INSERT INTO operator_vehicle_types VALUES (?,?)', [added.insertId,types.get(type)]);
    if (item.terminal_key) await execute(`INSERT INTO terminal_operators (terminal_id,operator_id,association_kind,verification_status,evidence_reference)
      VALUES (?,?,'confirmed_service','unverified',?)`, [await terminalId(item.terminal_key),added.insertId,sourceList(item)]);
    report.operators.push(item.name);
  }

  for (const item of dataset.routes) {
    const originId = await terminalId(item.origin_key);
    const evidence = item.notes + '\n' + sourceList(item);
    const [candidate] = await execute('SELECT route_id FROM route_research_candidates WHERE research_key=?', [item.key]);
    const [origin] = terminals.filter((terminal) => terminal.id === originId);
    if (candidate || !origin) continue;
    const [existing] = await execute(`SELECT r.id FROM routes r LEFT JOIN route_terminals rt ON rt.route_id=r.id AND rt.role='origin'
      WHERE r.code=? OR (rt.terminal_id=? AND r.vehicle_type_id=? AND r.destination=?) LIMIT 1`, [item.key,originId,types.get(item.vehicle_type),item.destination]);
    let id = existing?.id ?? null;
    if (!id && item.import_route) {
      const added = await execute(`INSERT INTO routes (code,name,origin,destination,vehicle_type_id,status,verification_status,operator_id,destination_scope,source_reference,description)
        VALUES (?,?,?,?,?,'inactive','unverified',?,'outside_naic',?,?) RETURNING id`, [item.key,origin.name + ' → ' + item.destination,origin.name,item.destination,
        types.get(item.vehicle_type),operatorIds.get(item.operator_key) ?? null,sourceList(item),item.notes]);
      id = added.insertId;
      await execute("INSERT INTO route_terminals (route_id,terminal_id,role) VALUES (?,?,'origin')", [id,originId]);
      const endpoint = item.key === 'BUS-NAIC-PITX-001' ? mappedRoute.stops.at(-1) : null;
      await execute(`INSERT INTO route_stops (route_id,stop_order,name,terminal_id,latitude,longitude,is_boarding,is_dropoff,notes)
        VALUES (?,1,?,?,?,?,1,0,?), (?,2,?,NULL,?,?,0,1,?) RETURNING id`, [id,origin.name,originId,origin.latitude,origin.longitude,
        'Review exact boarding area.',id,item.destination,endpoint?.latitude ?? null,endpoint?.longitude ?? null,'Review exact drop-off area.']);
      await execute(`INSERT INTO fares (route_id,passenger_category,service_type,fare_type,amount_min,amount_max,is_current,verification_status,source,notes)
        VALUES (?,'regular','standard','requires_confirmation',NULL,NULL,0,'unverified',?,'Route-specific approved fare and effective date pending.') RETURNING id`, [id,dataset.sources.ltfrb.url]);
      report.fares++;
      report.routes.push(item.key);
      if (endpoint) {
        const geometry = mappedRoute.geometry;
        const draft = validatePath({ segments:[{ type:'bus', waypoints:[geometry.coordinates[0],geometry.coordinates.at(-1)],geometry,road_reviewed:false }],
          evidence_reference:mappedRoute.source + '\n' + mappedRoute.limitations });
        await execute('INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km) VALUES (?,?,?,0,?)',
          [id,JSON.stringify(draft.segments),draft.evidence_reference,draft.distance_km]);
        report.draft_paths++;
      }
    }
    await execute('INSERT INTO route_research_candidates (research_key,route_id,origin_terminal_id,destination_name,vehicle_type_id,evidence_reference) VALUES (?,?,?,?,?,?)',
      [item.key,id,originId,item.destination,types.get(item.vehicle_type),evidence]);
  }
  for (const key of ['naic-research-08','naic-research-09','naic-research-10','naic-research-11','osm-10982697505','osm-10982699705','naic-hvr-terminal']) {
    const id = await terminalId(key);
    const item = [...legacy.terminals, ...dataset.terminals].find((terminal) => terminal.key === key);
    if (!id || !item) continue;
    const references = (legacy.terminals.includes(item) ? legacy : dataset).sources;
    const evidence = 'Tricycle loading point reported. Authorized service area, association, destinations and current trips need confirmation.\n' +
      item.sources.map((source) => references[source].url).filter(Boolean).join('\n');
    const result = await execute(`INSERT INTO route_research_candidates
      (research_key,origin_terminal_id,vehicle_type_id,evidence_reference) VALUES (?,?,?,?) ON CONFLICT DO NOTHING`, ['tricycle-review-' + key,id,types.get('tricycle'),evidence]);
    report.incomplete_tricycle_routes += result.affectedRows === 1 ? 1 : 0;
  }
  for (const [key, entry] of Object.entries(dataset.sources)) {
    const sourceKey = ({ ordinance:'naic-ordinance-19-2025', ltfrb:'ltfrb-current-matrices' })[key] || 'transport-' + key;
    const official = ['ordinance_register','fare_index','regulator','registry'].includes(entry.kind);
    const result = await execute(`INSERT INTO research_sources (source_key,source_type,document_title,document_url,document_reference,
      confidence,retrieval_status,verification_notes) VALUES (?,?,?,?,?,?,'identified',?) ON CONFLICT DO NOTHING RETURNING id`, [sourceKey,entry.kind,entry.title,entry.url,
      'Checked for catalog dated ' + dataset.reviewed_on,official ? 'official_primary' : entry.kind,
      key === 'ordinance' ? 'Register entry only. Full approved fare matrix and effective date unavailable.' : 'Review catalog claim and operation limits before verification.']);
    report.sources += result.affectedRows;
  }
  return report;
}

async function main() {
  if (env.isProd || env.db.name !== 'naicgo_db' || !['localhost','127.0.0.1','::1'].includes(env.db.host)) throw Error('Use the local development naicgo_db.');
  if (!process.argv.includes('--apply')) {
    console.log(JSON.stringify({ mode:'dry-run', dataset:dataset.version, candidate_terminals:dataset.terminals.map((item) => item.name),
      candidate_routes:dataset.routes.filter((item) => item.import_route).map((item) => item.key) }, null, 2));
    return;
  }
  const file = await backup();
  await require('./verifyPostgresSchema').verifySchema(query);
  const report = await transaction(async (conn) => {
    const execute = (sql, params) => query(sql,params,conn);
    await execute("INSERT INTO terminal_import_mutex (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id=terminal_import_mutex.id");
    const original = await importResearch(legacy, execute, { preservePriorPublication: false });
    const supplement = await importSupplement(execute);
    await execute(`INSERT INTO audit_logs (action,entity_type,details)
      VALUES ('transport.research_import','transport_research',?) RETURNING id`, [JSON.stringify({ dataset:dataset.version, report:supplement })]);
    return { legacy:original, supplement };
  });
  console.log(JSON.stringify({ backup:file, ...report }, null, 2));
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
module.exports = { importSupplement };

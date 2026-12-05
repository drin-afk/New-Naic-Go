const crypto = require('node:crypto');
const review = require('../../../../database/research/transport-cleanup-review.json');
const { publicTerminalSql } = require('../terminals/terminal-policy');
const { publicRouteSql } = require('../routes/route.service');
const { publicFareSql } = require('../fares/fare-publication');

const identifier = value => {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value)) throw Error('Unsafe database identifier');
  return '"' + value + '"';
};
const digest = rows => crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');

async function snapshot(execute) {
  const tables = await execute(require('../../shared/utils/postgres-metadata').tableSql);
  const data = {};
  for (const table of tables) {
    data[table.TABLE_NAME] = await execute('SELECT * FROM ' + identifier(table.TABLE_NAME) + ' ORDER BY 1');
  }
  return data;
}

// Validate every actual FK, including relationships added after this script.
async function checkRelationships(execute) {
  const keys = await execute(require('../../shared/utils/postgres-metadata').foreignKeySql);
  for (const key of keys) {
    const [{ n }] = await execute(`SELECT COUNT(*) AS n FROM ${identifier(key.TABLE_NAME)} child
      LEFT JOIN ${identifier(key.REFERENCED_TABLE_NAME)} parent ON child.${identifier(key.COLUMN_NAME)}=parent.${identifier(key.REFERENCED_COLUMN_NAME)}
      WHERE child.${identifier(key.COLUMN_NAME)} IS NOT NULL AND parent.${identifier(key.REFERENCED_COLUMN_NAME)} IS NULL`);
    if (n) throw Error('Orphaned references: ' + key.TABLE_NAME + '.' + key.COLUMN_NAME);
  }
  return { foreign_keys_checked: keys.length, orphaned_references: 0 };
}

async function inventory(execute) {
  const [terminals, routes, fares, pendingTerminals, pendingRoutes] = await Promise.all([
    execute(`SELECT t.id,t.name,t.latitude,t.longitude FROM terminals t WHERE ${publicTerminalSql('t')} ORDER BY t.id`),
    execute(`SELECT r.id,r.code,vt.code AS vehicle_type FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id WHERE ${publicRouteSql()} ORDER BY r.id`),
    execute(`SELECT f.id FROM fares f JOIN routes r ON r.id=f.route_id WHERE ${publicRouteSql()} AND ${publicFareSql()}`),
    execute(`SELECT t.id,t.name,p.admin_notes FROM terminals t LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id WHERE NOT COALESCE((${publicTerminalSql('t')}),false) ORDER BY t.id`),
    execute(`SELECT r.id,r.code,r.source_reference FROM routes r WHERE NOT COALESCE((${publicRouteSql()}),false) ORDER BY r.id`),
  ]);
  return { verified_public_terminals: terminals, verified_public_routes: routes, verified_public_fares: fares,
    pending_terminals: pendingTerminals, pending_routes: pendingRoutes };
}

/** Caller must wrap this entire function in one transaction. No DDL or FK disabling. */
async function cleanTransportation(execute, { applyReview = true } = {}) {
  const before = await snapshot(execute);
  const removed = {};
  const remove = async (table, condition, params = []) => {
    const rows = await execute(`SELECT * FROM ${identifier(table)} WHERE ${condition}`, params);
    if (rows.length) await execute(`DELETE FROM ${identifier(table)} WHERE ${condition}`, params);
    removed[table] = rows.length;
    return rows;
  };
  const demoTerminals = before.terminals.filter(t => t.is_demo || t.verification_status === 'demo').map(t => t.id);
  const demoRoutes = before.routes.filter(r => r.is_demo || r.verification_status === 'demo').map(r => r.id);
  const demoVehicles = before.vehicles.filter(v => v.is_demo).map(v => v.id);
  // Genuine records referencing a removed object survive as private records.
  if (demoTerminals.length) {
    await execute(`UPDATE routes r SET status='inactive',verification_status='unverified' FROM route_terminals rt
      WHERE rt.route_id=r.id AND rt.terminal_id IN (?) AND rt.role='origin' AND r.is_demo=0`, [demoTerminals]);
    await remove('route_research_candidates', 'origin_terminal_id IN (?)', [demoTerminals]);
    await remove('terminal_research_entries', 'terminal_id IN (?)', [demoTerminals]);
  }
  await remove('road_obstruction_reports', 'is_demo=1');
  // Exact seeded markers identify fictional workflow submissions; real reports/accounts remain.
  await remove('driver_reports', "reference_no LIKE 'NG-DEMO-%' AND description LIKE 'DEMONSTRATION REPORT ONLY:%'");
  await remove('driver_update_requests', "title LIKE 'DEMO:%' AND reason LIKE 'Demonstration driver update request%'");
  await remove('vehicle_availability_reports', 'vehicle_id IN (?) OR note LIKE \'Demo %\' OR terminal_id IN (?)', [demoVehicles.length ? demoVehicles : [0], demoTerminals.length ? demoTerminals : [0]]);
  await remove('vehicle_assignments', 'vehicle_id IN (?) OR notes=\'Demo assignment\'', [demoVehicles.length ? demoVehicles : [0]]);
  await remove('vehicles', 'is_demo=1');
  await remove('fares', 'verification_status=\'demo\' OR route_id IN (?)', [demoRoutes.length ? demoRoutes : [0]]);
  // A null-amount requires_confirmation row carries no fare evidence. Absence has the same UI meaning.
  const placeholders = await remove('fares', "fare_type='requires_confirmation' AND amount_min IS NULL AND amount_max IS NULL");
  removed.empty_fare_placeholders = placeholders.length;
  removed.fares = before.fares.filter(f => f.verification_status === 'demo' || demoRoutes.includes(f.route_id)).length;
  await remove('routes', 'is_demo=1 OR verification_status=\'demo\'');
  await remove('terminals', 'is_demo=1 OR verification_status=\'demo\'');
  // Organization names alone never prove fiction. Only explicitly reviewed
  // research identities may be deleted; unresolved organizations stay private.
  const fakeOperators = before.transport_operators.filter(o => (review.confirmed_invalid_operator_keys || []).includes(o.research_key));
  await remove('transport_operators', 'id IN (?)', [fakeOperators.length ? fakeOperators.map(o => o.id) : [0]]);
  await execute("UPDATE driver_profiles SET association_name=NULL WHERE association_name='Demo Drivers Association'");

  // Remove only byte-for-byte duplicate evidence/amount/identity rows; conflicting
  // fares and nearby terminals require a human identity decision, not name matching.
  const duplicates = await execute(`SELECT f.id FROM fares f JOIN fares kept ON kept.id<f.id AND kept.route_id=f.route_id
    AND kept.passenger_category=f.passenger_category AND kept.service_type=f.service_type AND kept.fare_type=f.fare_type
    AND kept.amount_min IS NOT DISTINCT FROM f.amount_min AND kept.amount_max IS NOT DISTINCT FROM f.amount_max AND kept.effective_date IS NOT DISTINCT FROM f.effective_date
    AND kept.source IS NOT DISTINCT FROM f.source AND kept.verification_status=f.verification_status AND kept.verified_at IS NOT DISTINCT FROM f.verified_at
    AND kept.is_current=f.is_current AND kept.fare_rule_id IS NOT DISTINCT FROM f.fare_rule_id
    AND kept.origin_stop_id IS NOT DISTINCT FROM f.origin_stop_id AND kept.destination_stop_id IS NOT DISTINCT FROM f.destination_stop_id AND kept.notes IS NOT DISTINCT FROM f.notes`);
  if (duplicates.length) await execute('DELETE FROM fares WHERE id IN (?)', [[...new Set(duplicates.map(f => f.id))]]);
  removed.duplicate_fares = new Set(duplicates.map(f => f.id)).size;

  if (applyReview) {
    for (const item of review.terminal_holds) {
      const [terminal] = await execute('SELECT * FROM terminals WHERE name=?', [item.name]);
      if (!terminal || (await execute('SELECT id FROM research_reviews WHERE identity_key=?', ['cleanup:terminal:' + terminal.id])).length) continue;
      const fields = ["publication_state='draft'", "verification_status='needs_review'", 'verified_at=NULL', 'verified_by=NULL'];
      if (item.clear_coordinates) fields.push('latitude=NULL', 'longitude=NULL');
      if (item.clear_hours) fields.push('operating_hours=NULL', 'operating_schedule=NULL');
      if (item.name === 'Naic Grand Central Terminal') fields.push("barangay='Ibayo Silangan'", 'description=NULL', "address='Naic Public Market, Ibayo Silangan, Naic, Cavite'");
      await execute(`UPDATE terminals SET ${fields.join(',')} WHERE id=?`, [terminal.id]);
      await execute(`UPDATE terminal_research_profiles SET publication_status='draft',coordinate_status=?,admin_notes=? WHERE terminal_id=?`,
        [item.clear_coordinates ? 'unconfirmed' : 'map_supported', item.reason, terminal.id]);
      if (item.clear_coordinates) await execute('UPDATE route_stops SET latitude=NULL,longitude=NULL WHERE terminal_id=?', [terminal.id]);
      await execute(`INSERT INTO research_reviews (identity_key,entity_type,entity_id,confidence,proposal_json) VALUES (?,'terminal',?,'needs_confirmation',?) RETURNING id`,
        ['cleanup:terminal:' + terminal.id, terminal.id, JSON.stringify({ issues: [item.reason], checked_at: review.reviewed_on })]);
    }
    for (const item of review.verified_terminals) {
      const [terminal] = await execute('SELECT * FROM terminals WHERE name=?', [item.name]);
      if (!terminal) continue; // This is a cleanup, never a seed.
      if ((await execute('SELECT id FROM research_reviews WHERE identity_key=?', ['cleanup:terminal:' + terminal.id])).length) continue;
      if (Number(terminal.latitude) !== item.latitude || Number(terminal.longitude) !== item.longitude) throw Error('Reviewed terminal pin changed: ' + item.name);
      await execute(`UPDATE terminals SET verification_status='verified',verified_at=?,verification_source=?,operating_hours=NULL,operating_schedule=NULL WHERE id=?`,
        [review.reviewed_on, item.source, terminal.id]);
      await execute(`UPDATE terminal_research_profiles SET publication_status='published',coordinate_status='map_supported',identity_status='distinct',scope_evidence=?,source_url=? WHERE terminal_id=?`,
        [item.finding, item.corroboration, terminal.id]);
      await execute(`INSERT INTO research_reviews (identity_key,entity_type,entity_id,confidence,proposal_json,review_status) VALUES (?,'terminal',?,'map_supported',?,'reviewed') RETURNING id`,
        ['cleanup:terminal:' + terminal.id, terminal.id, JSON.stringify({ issues: [], source_urls: [item.source, item.corroboration], checked_at: review.reviewed_on })]);
    }
    for (const item of review.route_holds) {
      const [route] = await execute('SELECT id FROM routes WHERE code=?', [item.code]);
      if (!route) continue;
      if ((await execute('SELECT id FROM research_reviews WHERE identity_key=?', ['cleanup:' + item.code])).length) continue;
      await execute("UPDATE routes SET status='inactive',verification_status='unverified',verified_at=NULL,distance_km=NULL WHERE id=?", [route.id]);
      await execute('UPDATE route_paths SET approved=0,reviewed_by=NULL WHERE route_id=?', [route.id]);
      await execute('UPDATE route_fare_rules SET approved_by=NULL WHERE route_id=?', [route.id]);
      await execute(`INSERT INTO research_reviews (identity_key,entity_type,entity_id,confidence,proposal_json)
        VALUES (?,'route',?,'needs_confirmation',?) ON CONFLICT (identity_key) DO UPDATE SET proposal_json=EXCLUDED.proposal_json RETURNING id`,
        ['cleanup:' + item.code, route.id, JSON.stringify({ issues: [item.reason], source_urls: item.sources || [], checked_at: review.reviewed_on })]);
    }
  }
  const after = await snapshot(execute);
  for (const table of ['users','commuter_profiles','audit_logs','vehicle_types','research_sources','fare_rules','password_reset_tokens','email_verification_tokens']) {
    if (digest(before[table]) !== digest(after[table])) throw Error('Protected data changed: ' + table);
  }
  if (before.driver_profiles.length !== after.driver_profiles.length) throw Error('Driver profiles must be preserved');
  const relationships = await checkRelationships(execute);
  return { removed, cascaded: Object.fromEntries(Object.keys(before).filter(t => before[t].length !== after[t].length).map(t => [t, before[t].length - after[t].length])),
    protected_accounts: after.users.length, relationships, retained: await inventory(execute) };
}

module.exports = { cleanTransportation, checkRelationships, inventory };

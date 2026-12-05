const fs = require('node:fs');
const path = require('node:path');

// Feature tests need published synthetic records. This helper cannot target the
// application database; cleanup tests separately cover rejection of demo flags.
module.exports = async function loadTransportFixture(execute) {
  const [{ name }] = await execute('SELECT current_database() AS name');
  if (!/^naicgo_(api|eval)_test_[a-f0-9]{16}$/.test(name)) throw Error('Transport fixtures require a disposable API/evaluation test database.');
  const sql = fs.readFileSync(path.join(__dirname, 'transport.sql'), 'utf8').replace(/^--.*$/gm, '');
  for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await execute(statement);
  await execute("UPDATE terminals SET is_demo=0,verification_status='verified',verified_at=CURRENT_DATE,verification_source='Synthetic isolated test evidence'");
  await execute(`INSERT INTO terminal_research_profiles (terminal_id,category,jurisdiction_status,road_access,coordinate_status,publication_status,scope_evidence,source_url)
    SELECT id,'terminal_facility','documented_naic','direct_main_road','map_supported','published','Synthetic isolated test location evidence','https://example.test/fixture' FROM terminals`);
  await execute("UPDATE routes SET is_demo=0,verification_status='verified',verified_at=CURRENT_DATE,source_reference='Synthetic isolated test service evidence'");
  await execute("UPDATE vehicles SET is_demo=0");
  await execute("UPDATE road_obstruction_reports SET is_demo=0");
  await execute("UPDATE fares SET verification_status='verified',verified_at=CURRENT_DATE,source='Synthetic isolated test fare evidence' WHERE fare_type<>'requires_confirmation'");
  await execute("UPDATE fares SET verification_status='unverified',is_current=0 WHERE fare_type='requires_confirmation'");
  for (const route of await execute('SELECT r.id,vt.code FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id')) {
    const stops = await execute('SELECT longitude,latitude FROM route_stops WHERE route_id=? ORDER BY stop_order', [route.id]);
    const coordinates = stops.map(s => [s.longitude,s.latitude]);
    await execute(`INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km) VALUES (?,?,?,1,1)`,
      [route.id,JSON.stringify([{ type: route.code, geometry: { type:'LineString', coordinates }, waypoints:[coordinates[0],coordinates.at(-1)],road_reviewed:true }]),'Synthetic isolated test alignment']);
  }
};

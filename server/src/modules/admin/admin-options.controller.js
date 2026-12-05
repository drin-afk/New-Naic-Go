const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');
const { publicTerminalSql } = require('../terminals/terminal-policy');

/* ================================ Options ================================ */

exports.options = asyncHandler(async (req, res) => {
  const [vehicleTypes, terminals, routes, vehicles, drivers, admins, barangays, operators] = await Promise.all([
    query('SELECT id, code, name, is_active FROM vehicle_types WHERE is_active=1 ORDER BY id'),
    query(`SELECT t.id,t.name,t.address,t.status,t.latitude,t.longitude,t.verification_status,t.is_demo,CASE WHEN ${publicTerminalSql('t')} THEN 1 ELSE 0 END AS public_visible,
      (SELECT STRING_AGG(vehicle_type_id::text, ',') FROM terminal_vehicle_types WHERE terminal_id=t.id) AS vehicle_type_ids FROM terminals t WHERE t.status <> 'archived' ORDER BY t.name`),
    query("SELECT r.id, r.code, r.name, r.status, vt.code AS vehicle_type FROM routes r JOIN vehicle_types vt ON vt.id = r.vehicle_type_id WHERE r.status <> 'archived' ORDER BY r.code"),
    query("SELECT v.id, v.identifier, v.status, vt.code AS vehicle_type FROM vehicles v JOIN vehicle_types vt ON vt.id = v.vehicle_type_id WHERE v.status <> 'archived' ORDER BY v.identifier"),
    query(`SELECT u.id, u.full_name, u.username, vt.code AS vehicle_type FROM users u JOIN driver_profiles dp ON dp.user_id = u.id
            JOIN vehicle_types vt ON vt.id = dp.vehicle_type_id WHERE u.role = 'driver' AND u.status = 'active' AND dp.approval_status = 'approved' ORDER BY u.full_name`),
    query("SELECT id, full_name FROM users WHERE role = 'admin' AND status = 'active' ORDER BY full_name"),
    query("SELECT DISTINCT TRIM(barangay) AS name FROM terminals WHERE barangay IS NOT NULL AND TRIM(barangay) <> '' AND verification_status <> 'demo' ORDER BY name"),
    query('SELECT id,name,status,verification_status FROM transport_operators ORDER BY name'),
  ]);
  const incompleteRouteCandidates=await query("SELECT c.research_key,t.name AS origin_name,c.destination_name,c.evidence_reference FROM route_research_candidates c JOIN terminals t ON t.id=c.origin_terminal_id WHERE c.route_id IS NULL");
  const env = require('../../config/env');
  const fareRules = await query(`SELECT f.id,f.vehicle_class,f.fare_type,f.effective_from,f.effective_until,s.document_title FROM fare_rules f JOIN research_sources s ON s.id=f.source_id WHERE f.verification_status='verified' AND s.confidence='official_primary' AND s.source_type IN ('fare_matrix','ordinance_fulltext') ORDER BY f.effective_from DESC`);
  ok(res, { incompleteRouteCandidates, vehicleTypes, terminals, routes, vehicles, drivers, admins, fareRules, barangays: barangays.map((row) => row.name), operators,
    road_routing_available: Boolean(env.routing.osrmBaseUrl || env.routing.apiKey || env.routing.valhallaBaseUrl),
    road_routing_by_type:{bus:Boolean(env.routing.osrmBaseUrl || env.routing.apiKey),jeepney:Boolean(env.routing.osrmBaseUrl || env.routing.apiKey),tricycle:Boolean(env.routing.valhallaBaseUrl || env.routing.osrmBaseUrl)},
    road_routing_provider:env.routing.osrmBaseUrl?'osrm':env.routing.apiKey?'openrouteservice':null, geocoding_available:Boolean(process.env.GEOCODING_BASE_URL) });
});

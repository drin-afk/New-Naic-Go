# NaicGo transportation data completion

Research and implementation date: **26 November 2026, Asia/Manila**.

The existing React, Express, MySQL and Leaflet application was extended and its operational database populated. New source evidence remains separate from municipal confirmation. No new record was automatically published, no fare amount was inferred, and existing administrator-owned records were preserved.

## Actual results

Counts below exclude demonstration records unless explicitly stated. The machine-readable inventory is [docs/transportation-data-completion-inventory.json](docs/transportation-data-completion-inventory.json).

| Measure | Result |
| --- | ---: |
| Existing and new real terminal/location records reviewed | 16 |
| Named Naic OSM source points researched in this pass | 12 |
| OSM route relations researched | 7 |
| New physical loading-area records added | 2 |
| Existing terminal records enriched | 3 |
| New route drafts added | 2 |
| Real bus route records after import | 4 |
| Real jeepney route records after import | 2 |
| Real tricycle route records with documented endpoints | 0 |
| Existing verified real routes retained | 1 |
| Real route records requiring verification | 5 |
| Verified current real fares | 0 |
| Real routes with existing approved map geometry | 1 |
| Real routes with unapproved OSM service geometry | 1 |
| Real routes with proposed OSRM road geometry | 1 |
| Additional route geometry held in research only | Alabang; alternative PITX evidence |
| Automatically published terminals/routes/fares | 0 |

The 12 source points include opposite-direction platforms and possible aliases; they are not 12 distinct newly discovered terminals. They refer to nine possible existing/new facility identities. The review queue retains those distinctions.

Before the first import: **19 terminals, 10 routes, 12 fare rows**. After completion: **21 terminals, 12 routes, 14 fare rows**. The latter include **5 demonstration terminals and 6 demonstration routes**, excluded from the real-service totals above. The two additional fare rows have no amount, are not current, and explicitly require confirmation. Five real terminals currently pass the existing public directory policy; this count is separate from municipal verification.

The first execution's raw `terminals_updated: 5` counter included two just-created records processed again through opposite-platform evidence. The correct number of pre-existing facilities enriched is **three: IDs 28, 29 and 30**. The importer now initializes complete in-memory records and counts unique updated IDs. The original execution evidence is preserved in [first execution](docs/transportation-data-completion-first-execution.json), alongside [second execution](docs/transportation-data-completion-second-execution.json) and the final repeated-import verification in the inventory.

## Research method and limits

Existing frontend/backend modules, API contracts, schema, transportation types, terminal/operator aliases, routes/stops, fares, approval rules, vehicle reports and database relationships were inspected. The source/import check covers 339 application source files and 1,435 local imports. Existing commuter, driver, assignment, advisory and fare workflows were retained.

Research combined government and operator material, terminal guides, local directories and actual OSM API/Overpass responses. The normalized checked snapshot is [transport-completion-osm.json](database/research/transport-completion-osm.json); curated findings and explicit gaps are in [transport-completion-sources.json](database/research/transport-completion-sources.json). Source URLs, retrieval/check dates, confidence and limitations are stored in `research_sources` and per-record review proposals. OSM mapper usernames/UIDs are excluded from the normalized bundle.

Broad Overpass requests encountered HTTP 502/timeouts. Successful bounded queries and relation/member-node retrievals supplied the imported evidence. LTFRB document/fare endpoints also denied direct retrieval. These limitations are retained; this report does not claim a complete municipal census, current franchise register, or an exhaustive list of every barangay service.

An OSM edit date is not a field-verification date. Source hours are not guaranteed departures, an operator's office address does not establish a terminal entrance, and a through-service corridor does not prove direct service to every location in that municipality.

## Categorized terminal and boarding-area inventory

Coordinates below are stored values, not a claim that every pin has been field-surveyed. All new pins are inside the mapped Naic municipal polygon. Approximate/held existing locations retain their existing classifications.

| Category | ID | Facility / loading area | Completion result or remaining gap |
| --- | ---: | --- | --- |
| Bus | 19 | Saulog Transit — Naic Terminal | Existing mapped pin retained; related administrator-confirmed PITX route preserved. Current terminal profile remains independently unverified. |
| Bus | 20 | Naic Baby Bus Terminal | Existing candidate retained. Exact boarding pin and standalone service assignment unresolved. |
| Bus loading point | 32 | Hillsview | **Added draft** at 14.3406334, 120.791221. Opposite platform evidence grouped with this record; distinguish it from nearby HVR tricycle loading. |
| Bus loading point | 33 | Timalan | **Added draft** at 14.3329134, 120.7832837. Opposite-direction source point retained as evidence without moving the saved pin. |
| Bus / jeepney | 1 | Naic Grand Central Terminal | Protected existing record retained. OSM Naic Transport Terminal remains a possible alias with a conflicting pin; existing demo-like address/barangay text needs municipal correction. Hidden by the current directory policy. |
| Jeepney | 21 | Naic Jeepney Terminal | Existing mapped location and Trece destination evidence retained. Do not assume it is identical to the separately named Naic–Trece bay. |
| Jeepney | 22 | Naic–Trece Jeepney Terminal | Existing candidate retained. Street-directory evidence does not supply a trustworthy exact entrance pin. |
| Jeepney | 23 | Naic–Indang Jeepney Terminal | Existing approximate pin retained; exact boarding entrance and service path require confirmation. |
| Tricycle | 6 | Naic Town Plaza / BBS TODA area | Administrator-confirmed record preserved. BBS map point retained as identity evidence rather than another physical terminal. |
| Tricycle | 24 | Naic Grand Central Terminal Extension — Tricycle Terminal | Existing approximate candidate retained; authorized service area and precise entrance unresolved. |
| Tricycle | 25 | Ciudad Tricycle Terminal (GASEBO) | Existing municipal publication and pin preserved. No destinations or fares invented. |
| Tricycle | 26 | CN TODA Terminal | Existing municipal publication and pin preserved. Kept separate from NC TODA. |
| Tricycle | 27 | NC TODA — BDO Naic | Separate existing identity retained; exact loading pin remains unconfirmed. |
| Tricycle | 28 | Pasinaya Homes North Tricycle Terminal | **Enriched** missing barangay and source-reported hours. OSM says Timalan Balsahan and Mo–Su 04:00–23:00; both remain unverified. |
| Tricycle | 29 | Pasinaya Homes West Tricycle Terminal | **Enriched** missing barangay from OSM: Timalan Balsahan. Existing pin preserved. |
| Tricycle | 30 | HVR Tricycle Terminal | **Enriched** with mapped pin 14.3402185, 120.7915955. Roadside access, association and service destinations still need confirmation. |

The new/updated locations derive from [Hillsview](https://www.openstreetmap.org/node/11377445569), [Timalan](https://www.openstreetmap.org/node/14070110416), [HVR](https://www.openstreetmap.org/node/13126377836), [Pasinaya North](https://www.openstreetmap.org/node/10982697505) and [Pasinaya West](https://www.openstreetmap.org/node/10982699705). Nearby platforms are not independent terminal facilities merely because they have separate map IDs.

The [PRA planning document](https://www.pea.gov.ph/wp-content/uploads/2024/04/PRA_5-Year_Social_Development_and_Management_Program_d.pdf) corroborates Grand Central/public-market activity in Ibayo Silangan, but does not resolve a current entrance coordinate. The protected Grand Central pin was therefore not relocated. Existing association/operator records remain separate from physical terminals, including cooperative registered addresses and Four Wheelers without an invented terminal.

Demonstration-only terminals retained separately: IDs **2, 3, 4, 5 and 31** (Public Market Area, Highway Junction, Coastal Barangay, School Zone and Town Proper fixtures). Their coordinates and related route/fare fixtures are not research findings.

## Categorized routes and geometry decisions

| Type | Record | Status and evidence outcome |
| --- | --- | --- |
| Bus | 11 · Saulog Naic Terminal → PITX, Parañaque | Existing active, verified route and approved 34.505 km path preserved byte-for-byte during repeated imports. Source comparisons do not supersede its administrator decision. |
| Bus | 14 · Naic Baby Bus Terminal → Tanza | Existing inactive/unverified candidate retained. Missing origin pin, exact standalone service and road trace remain unresolved. |
| Bus | 15 · Hillsview → Naic Junction | **Added inactive draft**, three named stops via Timalan, with 86-point connected mapped road trace. Represents a Naic boarding segment of a through service. Two source relations resolve to the same route record. |
| Bus | 16 · Hillsview → Zapote Terminal | **Added inactive draft**, with mapped intermediate stops including Tanza, Tejero, CEPZA/Gahak and SM City Bacoor. Stored OSRM driving proposal is not approved service geometry. A Timalan stop is about 1,149 m from that proposal, so simplified publication is blocked pending correction. |
| Jeepney | 12 · Naic–Trece Jeepney Terminal → Trece Martires | Existing inactive candidate preserved. Needs origin bay confirmation and complete directional stops/path. |
| Jeepney | 13 · Naic–Indang Jeepney Terminal → Indang | Existing inactive candidate preserved. Approximate origin is not sufficient to fabricate a path or exact drop-off. |
| Tricycle | No confirmed endpoint-to-endpoint route records | Eight real tricycle locations are retained; their service zones, trip destinations and applicable shared/special tariffs require TODA/municipal evidence. No fictional routes were created. |

Relation-level decisions:

| OSM relation | Decision |
| --- | --- |
| [9203459](https://www.openstreetmap.org/relation/9203459) | Extracted only the mapped Hillsview → Timalan → Naic Junction segment. Named retrieved stops do not establish a complete Naic → Ternate trip. |
| [9353212](https://www.openstreetmap.org/relation/9353212) | Same local origin/destination/mode; associated with route 15 rather than duplicated. |
| [17649802](https://www.openstreetmap.org/relation/17649802) | Naic boarding segment toward Zapote imported as route 16. Its raw ways have a 105 m gap; no straight-line bridge was inserted. Proposed road trace and stop conflict remain visible to administrators. |
| [9353211](https://www.openstreetmap.org/relation/9353211) | Incomplete alternative PITX evidence has two gaps, largest 31,667 m, and a different mapped operator. Proposal is retained separately; existing approved route 11 is unchanged. |
| [9298950](https://www.openstreetmap.org/relation/9298950) | Naic → Vista Terminal Exchange/Alabang has a connected 1,607-point mapped road trace and 41 named stops. Operational import is held because Naic Transport Terminal identity conflicts with an existing protected pin. Available in source review. |
| [9064136](https://www.openstreetmap.org/relation/9064136) | Tagged from Naic, but recorded first stops/road trace begin in Trece. Held; no false Naic origin inserted. `bus=share_taxi` classified as jeepney. |
| [10101721](https://www.openstreetmap.org/relation/10101721) | Inbound Alabang → Naic evidence lacks a complete named Naic-origin segment. Held; no reverse-direction service inferred. |

Bicycle relations and historic railway data were excluded. Unnamed stop nodes were not given invented facility names. Road-way gaps are never closed with synthetic lines. Unapproved paths appear dashed only in administrator review; commuter maps receive approved service geometry only. Vehicle markers keep maroon for bus, blue for jeepney and orange for tricycle, with OSM attribution and automatic bounds.

## Destination research outcomes

| Target | Supported finding / remaining work |
| --- | --- |
| Naic barangays | Hillsview, Timalan and Naic Junction have mapped boarding evidence. Other barangay/TODA zones need local records. |
| Tanza | On the documented PITX corridor; do not infer a separate Baby Bus origin-to-Tanza service. |
| Trece Martires | Jeepney corridor corroborated; exact bay and current vehicle/service class need confirmation. |
| General Trias | Specific corridor stops differ from city-wide destination access. Tejero and Governor’s Drive evidence must stay distinct. |
| Maragondon / Ternate | Broader through-service evidence exists; retrieved named Naic-side stops do not establish complete directional drop-offs. |
| Rosario | CEPZA/Tejero map evidence needs boarding and alignment confirmation; no city-wide direct-route assumption. |
| Noveleta | Current retrieved evidence does not justify a new direct service. Verify both legs and a transfer point before publishing a connection. |
| Kawit | Gahak/Centennial corridor evidence is distinct from the separate Aguinaldo Shrine/Cavite City corridor. |
| Imus | Direct Naic-origin service not established; connecting journey remains research only. |
| Bacoor / SM City Bacoor / Zapote | Mapped through-service segment retained as draft; alignment/stop conflict prevents automatic publication. |
| PITX | Existing administrator-confirmed direct service retained. |
| Alabang | Complete mapped service evidence retained; origin identity still held. |
| Dasmariñas | DN relation has an unsupported Naic start. Other mapped corridor stops do not establish a new standalone direct route. |
| Cavite City | Historical regulator corridor evidence, with current bay/operator/path still unconfirmed. |
| Indang | Existing corridor candidate retained; exact current alignment and boarding entrance need review. |

The [official PITX access guide](https://pitx.ph/passengers-guide/transport/how-to-get-to-pitx/) supports corridor distinctions. The [Genesis/Saulog route directory](https://www.genesistransportserviceinc.com/) supports Naic/PITX service, while the [PITX gate guide](https://pitx.ph/passengers-guide/transport/) is terminal information rather than a Naic departure timetable. The [Naic–Trece directory](https://www.cybo.com/PH-biz/naic-trece-martires-v-v-jeepney) is secondary evidence; a [modern-service return announcement](https://caviteconnect.com/?p=2121) does not supply a definitive operating start date. The [LTFRB 2024 route-list PDF](https://ltfrb.gov.ph/wp-content/uploads/2024/05/RESO-053-S-2024-1.pdf) was indexed but direct retrieval returned 403, so it is treated as historical/indexed evidence only.

The existing route finder still builds connections only from documented legs sharing a documented transfer stop. No target was converted into a route simply because a road connects the locations.

## Fare research and availability

No complete current route-specific official fare matrix was retrieved for these real routes. [LTFRB fare rates](https://ltfrb.gov.ph/fare-rates/) and fare-guide retrieval returned 403. The [PIA/LTFRB matrix reminder](https://pia.gov.ph/news/ltfrb-reminds-puv-operators-drivers-to-display-updated-fare-matrix/) is an announcement, not a complete applicable tariff. Old OSM charge tags were retained as source evidence and excluded from price calculation.

The [Naic ordinance register](https://sbnaic.com/ordinances?page=1) identifies Ordinance 2025-19 concerning tricycle rates. The retrieved register does not supply the signed tariff, full amounts, zones, discount rules or effective-date provisions. No minimum, student, senior/PWD, shared or special-trip amount was invented.

The existing verified-fare workflow remains available in the review page’s advanced section: register/upload a complete official matrix, inspect extracted candidate amounts, verify its classification and formula, approve exact route/service applicability, then publish through the normal fare preview/publication controls. This supports verified fare import once a sufficient document is supplied; the current bundle contains only three explicitly unresolved fare research proposals.

Vehicle availability remains based on real driver assignment/report rows and timestamps. The importer creates no vehicles or availability reports. Unknown availability is distinct from zero available vehicles and from stale reports.

## Implemented import and review workflow

1. `npm run research:complete --prefix server` previews the checked research bundle. `-- --apply` obtains a database lock, validates a full SQL backup, then imports transactionally.
2. Optional `--refresh` performs bounded, serialized discovery using Overpass and OSM member-node APIs. Failed retrieval/validation retains the previous good snapshot and records the failure. Previous snapshots are archived under ignored storage. Curated official-document evidence remains a separately reviewed source file.
3. Stable OSM identities, existing research keys, normalized names, proximity and origin/destination/mode detect duplicates. Ambiguous aliases and conflicting pins are held. The importer fills missing fields on unprotected records and preserves verified, published or subsequently edited administrator records.
4. Routes receive terminal/type/operator/stops/source relationships automatically. Geometry source, review status and any duration are stored in existing `route_paths.segments` JSON. Existing approved paths are not replaced.
5. OSRM suggestions are serialized at least 1.1 seconds apart, bounded in queue/cache size and cached to disk for 24 hours. Ferry steps, invalid coordinates and unreachable endpoints are rejected. Stop order/alignment mismatches are flagged and block simplified publication. See the [OSRM demo policy](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server); use a self-hosted endpoint for production. No paid API or new dependency was introduced.
6. **Admin → Data Review** combines map preview, current values, source dates, stop sequence, duplicate warnings, origin dependencies and correction links. Eligible selections publish with one explicit accuracy confirmation and an additional nearby-identity acknowledgement where required. Evidence-only, conflicted or unsupported items cannot publish.
7. Revision digests reject approvals based on stale evidence/current records. A transaction publishes terminal dependencies before invoking normal route approval gates. Failure rolls back the entire batch. Source review alone never publishes operational data. Multiple source items for one entity count as one published entity.
8. Public route detail now shows direct/connecting classification, destination scope, operating-hours/fare/geometry fallbacks and approved driving-time estimates when available. Sources sit in a collapsible section; unused alternatives are hidden. Driver availability is unchanged.

No municipal approval was impersonated during this work. New operational records remain inactive, unverified drafts until an authorized administrator reviews them.

## Database, backups and evidence

No schema migration or additional table was needed: **37 tables, 85 foreign keys** remain. Data changes use `terminals`, terminal/type/source-entry profiles, `routes`, `route_stops`, `route_terminals`, `route_paths`, operator/type links, research sources/reviews/candidates, missing-fare rows and audit/run records. Legitimate existing records were not deleted. CN and NC TODA remain separate.

Backups precede each actual import. Initial independently restore-verified backup: `database/backups/naicgo_verified_backup_2026-11-26T05-23-27-887Z.sql`, SHA-256 `2db65904ee21455ffc1b6d9ff0c6325587408b0ee2516bd8b39a2587b93b827b`, 287 rows.

First import backup: `database/backups/transport-completion-2026-11-26T05-36-18-246Z.sql`, SHA-256 `65f8ffa8621fda4ec72e669be322b12fe193199d9a3ce0e92cf776e61e0de6ca`. Later backups and digests are recorded in the execution/inventory JSON.

Final independent restore verification: `database/backups/naicgo_verified_backup_2026-11-26T05-53-33-381Z.sql`, **644,281 bytes**, SHA-256 `f4d897c050ed58219df46e3e8de860985fc16a49950f0a258b7db0ea1a851467`. Restoring into a disposable database matched all **417 rows** and table-content hashes, with **zero orphan references**. See [backup/restore results](docs/backup-restore-verification.json). Operational data was not overwritten during restoration testing.

## Modified and added files

| Area | Files |
| --- | --- |
| Checked research data | `database/research/transport-completion-osm.json`, `transport-completion-sources.json` |
| Discovery, model and import | `server/src/modules/transport/completion-model.js`, `completion-dataset.js`, `completion-refresh.service.js`, `completion-import.service.js`, `completion-runner.service.js` |
| Review API and backup utility | `server/src/modules/transport/completion-review.service.js`, `completion.controller.js`, `server/src/routes/admin.routes.js`, `server/src/shared/utils/backup.js` |
| Road suggestions and publication | `server/src/modules/routes/osrm.service.js`, `route-path.controller.js`, `route-path.service.js`, `route.service.js`, `admin-routes.controller.js`, `server/src/modules/admin/admin-options.controller.js` |
| Commands/configuration | `server/src/scripts/completeTransportData.js`, `verifyTransportCompletion.js`, `server/package.json`, `server/.env.example` |
| Review and correction UI | `client/src/features/terminals/components/CompletionReview.jsx`, `client/src/features/terminals/pages/AdminResearch.jsx`, `client/src/shared/components/admin/ResourceManager.jsx`, `client/src/features/routes/pages/AdminRoutes.jsx`, `client/src/shared/layouts/DashboardLayout.jsx` |
| Route details/maps | `client/src/features/routes/pages/RouteDetail.jsx`, `client/src/features/routes/utils/routePresentation.js`, `client/src/features/routes/components/RoutePathEditor.jsx`, `client/src/shared/components/maps/MapView.jsx` |
| Tests and documentation | `server/tests/transport-completion.test.js`, `server/tests/fixtures/api-routes.json`, `client/tests/frontend.test.mjs`, `scripts/check-transport-completion-ui.cjs`, README, API/setup documentation and the execution/inventory/UI JSON reports |

The working tree also contains extensive pre-existing project changes. They were preserved; this report does not attribute every staged/untracked file to this completion pass.

## Testing results

| Check | Result |
| --- | --- |
| Full backend `npm test` | **133 passed**, zero failures |
| Completion-specific integration/regression tests after final importer validation changes | **13 passed**, zero failures |
| Frontend lint | 179 JS/JSX modules compiled, zero errors |
| Frontend unit tests | **11 passed**, zero failures |
| Production Vite build | Passed |
| Structure/import/backend syntax check | Passed |
| Browser workflows | **18 checks passed**, zero application errors; widths 320, 390, 768 and 1440 px |
| Actual database repeated imports | No duplicate terminals, routes, stops, paths, source proposals, operators or fare placeholders |
| Staff record/path preservation | Protected rows identical before/after repeated imports |
| Published real route origins | Zero missing/outside-Naic origins |
| Database foreign keys | 85 checked, zero orphans |
| Independent SQL backup/restore | 37 tables, 417 rows/content hashes matched |

Browser tests use synthetic fixtures in an isolated disposable schema and an ephemeral API listener. They verify guest/non-admin denial, blocked unresolved targets, dashed proposals, one-confirmation terminal/route publication, source collapse, explicit travel-time labels, hidden empty alternatives, correction links and responsive layouts. No persistent test API was started on port 5000. Screenshots and the browser result JSON identify synthetic fixtures explicitly.

Remaining municipal work: resolve Grand Central/Naic Transport Terminal and BBS/Naic Junction aliases; confirm exact Baby Bus, Naic–Trece and NC TODA entrances; distinguish directional Hillsview/Timalan loading points; review Zapote stop alignment; confirm current operators/service classes, Naic departure schedules and barangay/TODA service zones; obtain complete current LTFRB matrices and the signed tricycle ordinance. Unknowns remain visible instead of being filled with fictional service or fare data.

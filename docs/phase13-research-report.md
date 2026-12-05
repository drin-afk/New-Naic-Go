# NaicGo Phase 13: implementation and executed research report

Report date: 14 November 2026. Scope: the existing NaicGo repository and local `naicgo_db`. No new application, framework, mapping provider or runtime package was introduced.

## Result and limits

Implemented and executed a repeatable source-check pipeline, research audit/review queue, completeness dashboard, source-backed record lookup, official tariff review and applicability workflow, and exact-decimal fare calculations. Existing terminals, operators, routes, verified pins, driver functions and publication controls are retained.

The research does **not** establish a complete current Naic fare matrix or additional exact boarding points. The system therefore publishes no newly calculated fare, invented coordinate or inferred service authorization. The report distinguishes implemented capability, actual imported evidence and information that remains unavailable.

## Existing-system analysis

The frontend uses React 18, Vite, Tailwind, React Router, Axios and Lucide. The backend uses Express and MySQL/MariaDB with mysql2 parameterized operations, role guards, validation and audit logs. The current display uses Leaflet/OpenStreetMap; OSRM and Valhalla provide road proposals (superseding the original Google-capable implementation). The existing OpenRouteService integration provides separately labelled walking/driving suggestions; its road distance is not an approved fare distance.

Inspected terminal/route CRUD, Add Terminal and Add Route forms, validators, terminal publication policy, ordered stops, route-terminal links, transport operators, fare history, driver/vehicle assignment and availability, public route search/transfers, migrations, seed data and environment configuration. No credentials are included in this report.

Before this phase there were 10 terminals, three transport operators, four inactive/unverified route candidates, four additional tricycle research entries without destination information, no approved geometries and no fare records. Existing research distinguishes operators from physical facilities, NC from CN TODA, and the unresolved Grand Terminal alias.

The initial read-only analysis artifact recorded two coordinate pairs. By the first actual execution snapshot there were three coordinate pairs and two verified terminals following administrator edits. Phase 13 did not create that extra pin or verification. The execution baseline below uses the first run's snapshot to avoid attributing administrator work to the importer.

## Database before and after

| Measure | Before first run | Final captured inventory |
| --- | ---: | ---: |
| Physical terminal records | 10 | 10 |
| Transport operator records | 3 | 3 |
| Route records | 4 | 4 |
| Additional incomplete tricycle research entries | 4 | 4 |
| Terminals with stored coordinate pairs | 3 | 3 |
| Terminals missing coordinate pairs | 7 | 7 |
| Verified terminal records | 2 | 2 |
| Unverified terminal records | 8 | 8 |
| Approved route geometries | 0 | 0 |
| Existing `fares` rows / routes with publishable fares | 0 / 0 | 0 / 0 |
| Phase 13 source records | 0 | 7 |
| Phase 13 tariff research candidates | 0 | 10 |
| Pending evidence review items | 0 | 10 |
| Unresolved potential terminal alias | 1 | 1 |

**New terminals, operators, routes, approved fares and pipeline-generated geometries in this phase: zero each.** The first run created seven sources, ten incomplete/unverified tariff candidates and seven source review proposals. Later source-content hash changes created three additional review items. A hash change records changed document bytes; it is not proof that a transportation fact changed. No existing transport record was updated by the research worker.

Reruns reused all existing identities and created zero duplicate terminal/operator/route/tariff/source records. The existing Grand Terminal possible alias remains held instead of creating a second physical terminal. Earlier terminal imports and their counts are documented separately in `terminal-research-import.md`; they are not counted again as Phase 13 additions.

Execution evidence:

- `data-completeness-before-phase13.json`: initial analysis snapshot.
- `phase13-execution-first.json`: first real run, including before counts and created-source/rule totals.
- `phase13-execution.json`: repeat CLI execution with per-source limitations and geometry skip reasons.
- `phase13-final-inventory.json`: final read-only inventory, route-path flags and all six job states.
- `phase13-ui-results.json`: final browser results; run 6 completed seven source checks.

Runs 1, 2, 4 and 6 completed their checks. Two development/test workers ended early; runs 3 and 5 are explicitly marked interrupted. A worker holding the single advisory lock identifies abandoned earlier jobs; an interrupted job is never counted as completed research.

## Actual source research

| Source | Research result | Automated retrieval result |
| --- | --- | --- |
| Naic ordinance register | Identifies Ordinance 19, Series 2025 concerning new tricycle rates; full rate provisions were not available for that entry | Register HTML retrieved and archived |
| LTFRB current fare guide | Current complete matrix, service classification and fare rules remain missing | Robots request returned HTTP 403; document fetch deferred |
| Presidential Communications Office, 28 September 2026 | Government announcement reports traditional/modern jeepney minimum amounts; insufficient for a complete route tariff | Direct document request returned HTTP 403 |
| Philippine Information Agency, 28 September 2026 | Corroborates adjustment and the requirement to display the correct updated matrix | Robots request returned HTTP 403; document fetch deferred |
| OSM Saulog node 2097822503 | Existing map reference retained; no new boarding verification | Robots response HTTP 301; automatic retrieval deferred |
| OSM Naic Jeepney node 8528036518 | Existing map reference retained; no new boarding verification | Robots response HTTP 301; automatic retrieval deferred |
| OTC October 2022 cooperative list | Historic registered-address evidence remains distinct from current operating authorization | Robots request returned HTTP 403; document fetch deferred |

The [official Naic ordinance register](https://sbnaic.com/ordinances?page=1) identifies the tricycle ordinance but does not establish its fare provisions. The [PCO announcement](https://pco.gov.ph/news_releases/palace-govt-balances-transport-support-commuter-welfare-amid-fare-hike-and-rising-fuel-prices/) and [PIA reminder](https://pia.gov.ph/news/ltfrb-reminds-puv-operators-drivers-to-display-updated-fare-matrix/) support the September adjustment. Browsing findings were curated into provenance; they are explicitly distinguished from the backend fetch failures. No full current [LTFRB matrix](https://ltfrb.gov.ph/fare-guide/) was successfully extracted.

The two announced jeepney minima are retained solely as **unverified announcement candidates**, with unknown base distance, increments, rounding, discounts, effective tariff provisions and Naic route applicability. Their source type cannot satisfy tariff verification. They are not commuter fares. Older published matrices were not substituted for current rates. No other municipality's tricycle tariff was imported.

The pipeline uses seven configured URLs rather than an unrestricted web crawler. It checks robots policy, uses public unauthenticated requests with timeouts and a 2 MB body limit, records failures, and does not bypass restrictions. Successful response bytes are archived under `server/storage/research/<sha256>.bin`. PDF responses can be archived, but PDF table extraction/OCR has not been implemented or represented as successful. The ordinance listing's title is not parsed into invented rate provisions.

## Terminal inventory and geography

| Existing terminal | Supported types | Coordinate / review position |
| --- | --- | --- |
| Saulog | Bus | Existing staff-verified, map-supported pin; approved main-road publication retained |
| Naic Baby Bus Terminal | Bus | No coordinates; physical identity, service and road scope pending |
| Naic Grand Central Terminal | Bus, Jeepney | No exact boarding pin; complex/entrance review pending |
| Naic Jeepney Terminal | Jeepney | Existing map-supported pair; unverified boarding and road-access scope |
| Naic–Trece Jeepney Terminal | Jeepney | No coordinates; possible bay within Grand Central |
| Naic–Indang Jeepney Terminal | Jeepney | No coordinates; loading-point identity pending |
| Naic Grand Central Terminal Extension — Tricycle Terminal | Tricycle | No coordinates; entrance/TODA pending |
| Ciudad Tricycle Terminal (GASEBO) | Tricycle | No coordinates; conflicting road references retained |
| CN TODA Terminal | Tricycle | No coordinates; Naic location and association identity pending |
| NC TODA — BDO Naic | Tricycle | Administrator-added, field-confirmed coordinate metadata retained; publication still under review |

Three terminals have coordinate pairs; that count does not mean three independently field-verified boarding points. Existing metadata labels two as map-supported and one as field-confirmed. The pipeline confirmed zero additional boarding points and added zero markers. Seven records still lack pins, eight terminal records are unverified, and the verified NC record still requires separate publication review.

No Plus Code, barangay centroid or nearby landmark was converted into an exact boarding coordinate. No out-of-Naic terminal was added. Terminal publication still requires the existing evidence-backed Naic/main-road policy; there is no newly introduced authoritative municipality-boundary dataset or automated frontage test.

Marker colors now use maroon for buses, blue for jeepneys and orange for tricycles through the existing map component; mixed terminals keep the existing shared-terminal treatment. An existing unapproved draft path for route 4 was preserved. It is not counted as an approved or pipeline-generated geometry.

## Fare position for every stored route

| Route | Type | Regular fare / formula | Discounted fare | Applicable official source / effective date | Verification |
| --- | --- | --- | --- | --- | --- |
| Saulog → PITX, Parañaque (`BUS-NAIC-PITX-001`) | Bus; exact class unknown | Unavailable | Unavailable | None established / null | Unverified corridor |
| Naic Baby Bus Terminal → Tanza, Cavite (`BUS-NAIC-TANZA-001`) | Bus/minibus; exact class unknown | Unavailable | Unavailable | None established / null | Unverified corridor |
| Naic–Trece Jeepney Terminal → Trece Martires (`JEEP-NAIC-TRECE-001`) | Jeepney; traditional/modern unknown | Unavailable | Unavailable | None established / null | Unverified corridor |
| Naic–Indang Jeepney Terminal → Indang (`JEEP-NAIC-INDANG-001`) | Jeepney; traditional/modern unknown | Unavailable | Unavailable | None established / null | Unverified corridor |

No fares were attached automatically to these corridors. Four incomplete tricycle research entries remain research entries rather than fabricated destination routes. The ten tariff candidates cover Naic tricycle, traditional and modern jeepney, city ordinary/air-conditioned bus, and provincial ordinary/regular air-conditioned/deluxe/super-deluxe/luxury bus. Empty amounts and unknown dates remain null.

The implemented fare engine supports fixed route/destination amounts and distance formulas, exact metre or started-kilometre rules, explicit rounding and order of discounts, and individually documented regular/student/senior/PWD eligibility. It uses BigInt rational arithmetic and SQL DECIMAL amounts. No default price or discount percentage is assumed. Synthetic prices exist only in tests.

Publishing a calculated quote requires a complete verified full-document tariff, a staff-approved exact route/service-class link, validated fare-distance evidence, an active verified route, and a current effective period in Asia/Manila. Editing the tariff or route clears applicability approval while retaining its evidence. Ambiguous overlapping tariffs, expired rules, missing classifications and undocumented discounts produce no quote. A journey total is withheld if any requested segment is unavailable. Available outputs retain source, dates, regular/selected amounts and computation metadata and are labelled “Calculated from official fare matrix.”

Special-trip/TODA-specific passenger conditions and stop-pair/operator-specific automatic selection remain dependent on full governing provisions. Nullable relationship fields exist, but the current approval UI quotes a documented whole-route class/distance. It does not infer special-trip entitlements, automatically select a TODA tariff, or calculate a stop-specific fare from unspecified conditions. Existing manually encoded fare CRUD remains available.

## Implementation

Migration `004_research_pipeline.sql` was applied. It adds `research_sources`, `fare_rules`, `route_fare_rules`, `research_runs` and `research_reviews`, with foreign keys and unique source/rule/review identities and the queue index. Existing transport tables were preserved. Current fresh-install SQL includes the same definitions. The explicit `.down.sql` removes only these Phase 13 tables and has not been executed; archive the evidence and roll back application integration before using it.

CLI execution first uses the existing importer to create a validated full local SQL backup. The first Phase 13 backup is `database/backups/naicgo_before_research_2026-11-14T05-01-17-486Z.sql`; subsequent CLI runs created further backups. Backups are Git-ignored and contain application data. A backup was validated as a completed dump, but no destructive restoration was performed.

Created in this phase:

- `database/migrations/004_research_pipeline.sql` and `004_research_pipeline.down.sql`.
- `database/research/phase13-sources.json`.
- `server/src/modules/terminals/research-pipeline.service.js` and `research-pipeline.controller.js`.
- `server/src/modules/fares/fare-engine.js`.
- `server/src/scripts/runResearchPipeline.js`.
- `client/src/features/terminals/components/ResearchPanel.jsx` and `ResearchAutofill.jsx`.
- `client/src/features/fares/OfficialFareQuote.jsx`.
- `server/tests/fare-engine.test.js`, `scripts/check-phase13-ui.cjs` and the report/execution/inventory/UI JSON artifacts listed above.

Modified in this phase, alongside preserved earlier work:

- `.gitignore`, `README.md`, `database/naicgo_db.sql`, `server/package.json`.
- `server/src/routes/admin.routes.js`, `server/src/routes/public.routes.js`.
- `server/src/modules/routes/admin-routes.controller.js` for fare-applicability reapproval after route edits.
- `server/tests/research.test.js`, `server/tests/fixtures/api-routes.json`.
- `client/src/features/dashboard/pages/AdminDashboard.jsx`.
- `client/src/features/terminals/components/TerminalEditor.jsx`.
- `client/src/features/routes/pages/AdminRoutes.jsx`, `RouteDetail.jsx`.
- `client/src/shared/components/maps/MapView.jsx`, `client/src/shared/utils/format.js`.
- `docs/api-documentation.md`, `docs/setup-guide.md`.

New APIs: administrator GET completeness, POST run, GET runs/:id, GET queue, POST review, GET autofill, GET route-autofill, POST sources, PUT rules/:id and POST fare-links under `/api/admin/research`; public GET `/api/fare-quote`. Request requirements are in `api-documentation.md`.

The dashboard provides actual progress/errors, counts, source links, tariff review, document registration, route applicability, review-status filtering and bulk evidence review. Bulk evidence review does not verify a terminal or tariff. Add Terminal/Route research lookup currently searches stored source-backed records/corridors, shows existing IDs and missing information, and prevents duplicate creation. Applying suggestions is restricted to missing fields in the same unverified record; it does not perform a new general online search or fill unknown fields from unsupported material. New route construction and reviewed road suggestions continue through the existing route editor.

Automatic geometry generation is conditional on known endpoint coordinates, an approved origin, no existing path, and an available existing provider. Generated driving traces remain unapproved. Actual execution generated none because sufficient approved endpoints were unavailable; existing paths were preserved. Independent inbound paths cannot be inferred without corresponding service evidence.

## Validation

| Check | Result |
| --- | --- |
| Production React build | Passed, 1,752 modules |
| Source/import/backend syntax check | Passed: 210 source files and 887 local imports |
| Focused fare-engine and research/API tests | 24 passed |
| Full backend suite | 76 passed, 3 failed, 79 total |
| Phase 13 browser checks | 33 passed across 320, 360, 375, 390, 430, 768, 1024 and 1440 px; no runtime errors |
| Browser research action | Database-confirmed run 6 complete with seven sources checked |
| Reimport | No duplicate transport/source/tariff identities; existing verified records retained |
| Whitespace/diff check | Passed with Windows CRLF-aware configuration |

Tests cover exact-decimal arithmetic, rounding below one centavo, fixed and distance fares, discounts without stacking, expiry/incomplete-rule rejection, robots/HTTP failures, tariff authority checks, route applicability, edit-triggered reapproval, invalid dates/precision/JSON, body-ID spoof prevention, terminal/operator relationships, unknown pins, publication policy and duplicate import behavior. Fare-approval integration tests use a uniquely named disposable database that is removed afterward; no synthetic tariff is inserted in the application database. Browser checks create and remove a temporary administrator and inspect forms without saving transport changes.

The three full-suite failures predate Phase 13 and expect absent seeded demo route/vehicle identities: `DEMO-J01`, `DEMO-T01` and `DEMO-JEEP-001`. They affect direction/obstruction/assigned-vehicle test scenarios. No demo fixtures were inserted into the real inventory to mask them. Run these legacy scenarios in a separately configured seeded test database. Other authentication, role, driver approval, complaint and availability-validation regressions pass; the missing-fixture failures limit what this run proves about those three workflows.

## Remaining evidence to obtain

| Gap | Why still missing | Obtain from |
| --- | --- | --- |
| Full Ordinance 19, Series 2025, effective date and later amendments | Public register entry lacks accessible full provisions | Naic Sangguniang Bayan secretariat / municipal records office |
| Tricycle regular, special-trip, destination, TODA and discount matrices | Cannot derive legal amounts from an ordinance title | Naic franchising/TRU office and authorized TODA tariff postings |
| Current traditional/modern jeepney and bus matrices, rounding and discounts | Official document retrieval restricted; announcements are incomplete | LTFRB official records/regional office and issued operator matrices |
| Exact Naic service subclass, operator authorization and fare distance for each corridor | Corridor names and registered addresses do not establish applicability | LTFRB authorization plus operator route/fare documents |
| Seven missing terminal pins and current entrances/bays | No sufficiently precise corroborated boarding evidence | Naic terminal management/LGU GIS or documented field survey |
| Grand Terminal alias, Trece/Indang bay identities, Ciudad road conflict | Conflicting/unresolved physical-location references | Naic market/terminal administration and LGU planning office |
| CN vs NC legal identities and scope/publication approval | Similar abbreviations do not establish one organization | Naic TODA/franchising registry and separate association representatives |
| Exact outside-Naic drop-off points, stops and authorized traces | Names alone do not establish coordinates or service alignment | Official route plans and operator-confirmed boarding/drop-off evidence |
| Operating hours, schedules, transfers and current service availability | No authoritative current records were located | Terminal/operator publications; actual authenticated driver updates |

Research can be rerun from the dashboard after migration, or with `rtk proxy npm run research:transport --prefix server -- --apply`. The latter backs up and repeats prerequisite imports. Complete documents can then be registered and reviewed through the dashboard; fares remain unavailable until both tariff evidence and exact applicability are approved.

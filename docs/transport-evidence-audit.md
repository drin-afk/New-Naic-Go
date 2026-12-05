# NaicGo transportation audit and research inventory

Research and local database snapshot dated 18 November 2026, Philippine time. The scope is service originating at a documented or proposed boarding point in Naic. External destinations are stored as route endpoints. The inventory covers the records located in the consulted sources and the existing workspace research. A current municipal terminal list, route permit list, and TODA register were unavailable.

## Project audit

| Area inspected | Finding and change |
| --- | --- |
| Client entry points, `client/src/main.jsx`, `client/src/app/App.jsx`, Vite configuration, shared admin components | The active app loads feature pages from `client/src/features`. Older top-level pages remain in the workspace. This work updates the active pages and reuses the existing modal, data fetcher, and Leaflet editor. |
| Terminal editor, map, directions, research profiles, imports, and duplicate validation | The original geographic guard was a wide rectangle. Terminal writes and public eligibility now check the municipal polygon. Administrators can review per-field provenance and record public contacts. Public walking directions use a separately field-confirmed boarding pin. |
| Route editor, route API, geometry editor, public route search, and stop tables | The endpoint text and stop list could disagree. Endpoints now use the same stop records, stop insertion preserves the terminal endpoints, and the server checks duplicate records and the selected origin. Public search applies boarding and drop-off permissions. A route draft cannot be activated, and public maps draw only an approved road trace. |
| Fare editor, fare API, commuter Fare Guide, fare engine, and link approvals | An unverified current fare could replace a verified fare. Publication now requires a dated source and an effective, verified fare. The write locks the route, keeps history, and scopes the replacement by passenger category and tricycle service. The official distance-based quoting system remains separate and applies only approved route-specific rules. |
| Operator administration and linked public details | Existing operator and terminal join tables support organizations without duplicate terminal records. The directory now records organization type, acronym, service area, contacts, sources, and associated routes. The terminal page distinguishes a documented owner/association from a confirmed service. |
| Regional data, `database/naicgo_db.sql`, migrations 001–006, `database/research`, configuration, validators, and tests | The development schema was present and its transportation tables were empty before this run. Migration 006 adds nullable evidence fields and a route-operator relationship. Research imports preserve existing rows and use stable research identities. The fictional `seed.sql` was excluded from the application database. |

## Terminal inventory

All 13 records below are unverified candidates. A coordinate pair is a source-supported map point. A dash means the field remains null. Barangay is null except for Grand Central, recorded as Ibayo Silangan. The research records include source links, reported addresses, dates, and unresolved claims.

| Candidate | Mode in draft | Stored latitude, longitude | Evidence or unresolved claim |
| --- | --- | --- | --- |
| Saulog Transit – Naic Terminal | Bus | 14.3217800, 120.7718400 | OSM node 2097822503 has 14.3217824, 120.7718384. Genesis confirms the Naic–PITX corridor. The existing research coordinates were preserved. |
| Naic Jeepney Terminal | Jeepney | 14.3218600, 120.7706000 | OSM node 8528036518 references Trece Martires in its description and uses generic bus-station tags. Exact current service and relation to the separately listed Trece bay need review. |
| Naic Grand Central Terminal | Jeepney, bus | — | PRA places the complex at Naic Public Market, Ibayo Silangan. Exact bays and current operation need confirmation. |
| Naic Grand Central Terminal Extension | Tricycle | — | Directory listing on Naic Market Road. Distinct boarding area, TODA, and exact pin await confirmation. |
| Naic–Trece Jeepney Terminal | Jeepney | — | Local directory reports 228 Sabang Road. Cooperative address and Trece corridor are documented separately. |
| Naic–Indang Jeepney Terminal | Jeepney | — | Naic market-area bay and the Indang-side jeepney listing are separate claims. Field-confirm the bay. |
| Naic Baby Bus Terminal | Bus | — | Earlier location report on Antero Soriano Highway. The 2005 JICA Naic–Zapote survey does not establish current operation or physical identity. |
| Ciudad Tricycle Terminal (GASEBO) | Tricycle | — | User research and directory road names conflict. |
| CN TODA Terminal | Tricycle | — | Earlier community label. Legal organization and exact boarding area await TRU confirmation. |
| NC TODA near BDO Naic | Tricycle | — | Separate from CN. Exact boarding area and legal association await TRU confirmation. |
| Pasinaya Homes North Tricycle Terminal | Tricycle | 14.3245180, 120.8011608 | OSM node 10982697505. The crowd-sourced hours tag was retained as a research note only. |
| Pasinaya Homes West Tricycle Terminal | Tricycle | 14.3227821, 120.8027145 | OSM node 10982699705 differs from the requested pin by about 136 m. Both claims were retained in evidence. |
| HVR Tricycle Terminal | Tricycle | — | Waze and BusMaps name the location. A Plus Code is retained as a location reference. |

For both Pasinaya points, the OSM address tag says Timalan Balsahan and Mapcarta says Sabang. The municipal polygon contains both points. Barangay and precise boarding areas remain open. The boundary is sourced from OpenStreetMap relation 1491193 and is a map-based aid for municipal scope.

Naic Grand Terminal and OSM node 9565571885, Naic Transport Terminal at 14.3209478, 120.7681044, remain review evidence attached to the Grand Central complex. The latter is tagged as a stop position. The import created no additional physical records for those names. MMG TODA and the secondary-map BBS TODA mention remain research leads with insufficient location or identity evidence for insertion.

Sources for the map and terminal claims are recorded in [the current catalog](../database/research/naic-transport-evidence.json) and [the earlier catalog](../database/research/naic-terminals.json). The [PRA social development report](https://www.pea.gov.ph/wp-content/uploads/2025/03/PRA-5-Year-Social-Development-and-Management-Program.pdf) supports the Grand Central complex. [Naic OSM municipal boundary](https://www.openstreetmap.org/relation/1491193)

## Operator and TODA directory

| Organization or claim | Documented basis | Current verification |
| --- | --- | --- |
| Saulog Transit Inc. | Genesis lists the operator and Naic–PITX corridor. | Draft organization and terminal-service link. Exact bay, operator-specific limits, and route approval pending. |
| Naic Trece Alliance Transport Service Cooperative | OTC register lists Grand Central, Ibayo Silangan as registered address. | Registered-address link only. |
| Naic Cavite Jeepney Transport Service Cooperative | OTC register lists Grand Central, Ibayo Silangan as registered address. | Registered-address link only. |
| Four Wheelers Transport Service Cooperative | OTC register lists Ibayo Silangan. | Mode, exact base, and service unknown. |
| Naic Poblacion TODA Association Inc. | Historical SEC filing-compliance index, registration reference CN200906308. | Historical identity lead. Current standing, TRU recognition, acronym, service area, and active terminals unknown. |
| CN, NC, MMG, BBS and subdivision-associated services | Provisional labels or locational reports. | No legal name expansions, authorized areas, or operator links inferred. |

Sources for registered identities and the operator corridor. [OTC October 2022 list](https://otc.gov.ph/wp-content/uploads/2022/11/TC-List-as-of-October-2022.pdf) · [SEC historical filing list](https://www.sec.gov.ph/wp-content/uploads/2019/12/2016Suspension_2009RegisteredCorporations.pdf) · [Genesis operator directory](https://www.genesistransportserviceinc.com/)

## Routes, ordered stops, and fares

| Corridor | Saved or held status | Evidence and missing information |
| --- | --- | --- |
| Saulog Naic → PITX, Parañaque | Inactive draft. Two ordered endpoints. | Genesis and PITX document the corridor. The PITX endpoint is outside Naic. The road trace and mapped stops require comparison against current operator authorization. |
| Naic–Trece terminal → Trece Martires | Inactive draft. Two ordered endpoints. | OSM destination tag and historic OTC address corroborate part of the corridor. Exact Naic bay, sequence of intermediate stops, flags, and destination coordinates remain unconfirmed. |
| Naic–Indang terminal → Indang | Inactive draft. Two ordered endpoints. | The Indang-side facility is listed in a directory. Complete stop list, current authorization, and precise terminals remain unconfirmed. |
| Naic Baby Bus → Tanza, Route 58 toward Alabang, and Dasmariñas corridor | Three review entries without operational route records. | Secondary and historical sources support further review. Current service from a specific Naic bay remains open. |
| Cavite City–Naic PUJ | Catalog only. | LTFRB Resolution 053 lists the corridor. A Naic boarding point and current operation were unavailable. |
| Seven tricycle stands or terminals | Review entries without invented destinations. | Grand Central Extension, Ciudad, CN, NC, Pasinaya North, Pasinaya West, and HVR. An authorized service area, route, and terminal association are pending. |

The [mapped road evidence](../database/research/naic-pitx-osm-route.json) contains 18 stop or platform members with names, coordinates, roles, and original relation order, plus 918 road vertices from connected OSM ways. Relation 9353211 version 102 is marked incomplete and names One Cavite Transport Operators, Inc. A secondary feed lists additional names and orders Timalan and Hillsview differently. These discrepancies remain visible in research. The mapped intermediate stops were kept out of the operational stop list and the trace was saved with approval off. [OSM route relation](https://www.openstreetmap.org/relation/9353211) · [BusMaps sequence](https://busmaps.com/en/philippines/public_transit-line-28-4244433761-2850522177) · [PITX access guide](https://pitx.ph/passengers-guide/transport/how-to-get-to-pitx/) · [LTFRB Resolution 053](https://ltfrb.gov.ph/wp-content/uploads/2024/05/RESO-053-S-2024-1.pdf)

The municipal register identifies Ordinance No. 19, Series of 2025 as approved. Its listed entry supplied no full text, effective date or fare matrix. The 2022 LTFRB provincial ordinary bus table does not establish current prices or applicability to these services. None of the sources established a complete route-specific passenger price. The three saved routes each have a Requires confirmation fare draft with null amounts. Regular, student, senior/PWD, and shared/special tricycle rates remain open. [Municipal ordinance register](https://sbnaic.com/ordinances?page=1) · [LTFRB fare guide](https://ltfrb.gov.ph/fare-guide/) · [Archived provincial bus matrix](https://ltfrb.gov.ph/wp-content/uploads/2024/11/PUB-Provincial-Ordinary.pdf)

## Migration and import

- Fresh installations can import `database/naicgo_db.sql`. Existing installations with migrations 001–005 can apply [migration 006](../database/legacy/mysql/migrations/006_transport_evidence.sql) through the import command or their MariaDB client.
- From `server/`, run `npm run import:transport-evidence` for a dry run. `npm run import:transport-evidence -- --apply` backs up the configured local `naicgo_db`, applies the migration, and imports the catalog and earlier terminal research. It saves draft evidence and logs the import. Backups are ignored by Git.
- The live local snapshot after import contained 13 terminal records, 4 mapped pins, 5 operator records, 3 route drafts, 6 endpoint rows, 10 route research entries without a route record, 1 draft trace, 3 fare confirmation drafts and 21 source register entries. No terminal, route, fare or association received new verification.
- Research previews read saved records first. Terminal preview can recheck known OSM nodes and flag changed coordinates. The PITX route preview attempts to recheck the listed public sources. Failure leaves the dated catalog visible. Administrators can apply individual supported fields, dismiss the proposal, or edit the draft.

## Code and data touched

- Client terminals under `client/src/features/terminals/` include `TerminalEditor.jsx`, `ResearchAutofill.jsx`, `OperatorManager.jsx`, `TerminalDirections.jsx`, `AdminTerminals.jsx`, `TerminalDetail.jsx`, and `terminalForm.js`.
- Client routes and fares include `AdminRoutes.jsx`, `RoutePathEditor.jsx`, `routeMapData.js`, `RouteDetail.jsx`, `AdminFares.jsx`, `FareGuide.jsx`, and the shared `ResourceManager.jsx`.
- Server terminals under `server/src/modules/terminals/` include `admin-terminals.controller.js`, `public-terminals.controller.js`, `operators.controller.js`, `terminal.validators.js`, `terminal-policy.js`, `terminal-research.service.js`, `terminal-connections.service.js`, `directions.controller.js`, `research-import.service.js`, `research-pipeline.controller.js`, `research-pipeline.service.js`, `research-suggestions.js`, and `naic-boundary.js`.
- Server routes and fares include `admin-routes.controller.js`, `public-routes.controller.js`, `route.service.js`, `route.validators.js`, `admin-fares.controller.js`, `public-fares.controller.js`, `fare.validators.js`, and `fare-publication.js`. The changes also touch `admin-options.controller.js`, `public-overview.controller.js`, and `public-transport.controller.js`.
- Database and tools include `006_transport_evidence.sql`, `naicgo_db.sql`, `naic-boundary.geojson`, `naic-transport-evidence.json`, `naic-pitx-osm-route.json`, `importTransportEvidence.js`, and the server package command.
- Tests updated in `research.test.js` and `directions.test.js`.

## Validation and outstanding evidence

| Check | Result |
| --- | --- |
| Full backend suite | 87 passed, including out-of-boundary coordinates and fare publication, replacement and service-type history. |
| React production build and structural checks | Build succeeded. Source import checks and server syntax checks passed. |
| Fresh database schema | Applied successfully in an isolated MariaDB database. |
| Local migration and import rerun | Successful. No duplicate terminals, organizations, routes, stop rows, fare records or sources added by the rerun. |
| Browser smoke test | Add Terminal geography and West pin conflict, Operators and TODAs, route endpoint and stop editing, route evidence, and Add Fare confirmation passed. The public terminal, route, and fare pages passed an overflow check at 390 px. |

The first import attempt used an incorrect audit column. The transaction rolled back, and the corrected import succeeded. Some integration fixtures initially assumed terminal IDs and queried the development database through a cached module. The fixtures now use the disposable database and locate the expected terminal by its research identity.

The open evidence items are the signed Ordinance 2025-19 and matrix, current TRU associations and authorized service areas, LTFRB route-specific fare applicability, exact boarding and drop-off points, complete ordered stops, operator-specific schedules and documented contact information. The full production dataset remains pending these sources.

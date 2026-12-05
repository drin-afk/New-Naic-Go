# NaicGo transportation data cleanup

Executed **26 November 2026, 5:58 PM Asia/Manila**, against the configured local MySQL database, `naicgo_db`.

Confirmed fictional transportation data was permanently deleted from the working database after a full backup. Potentially legitimate records were preserved for review. Two sourced terminal locations remain public. No existing route met all service, boarding-point and route-geometry requirements together, so the six retained routes are private. No verified current route-specific fare was established; the public fare guide has an empty state rather than invented prices.

## Executed counts

| Record category | Before | Removed | Retained | Public after cleanup |
|---|---:|---:|---:|---:|
| Terminals | 21 | **5 demo** | **16** | **2** |
| Routes | 12 | **6 demo** | **6** | **0** |
| Fares | 14 | **9 demo**, 5 empty confirmation placeholders | **0** | **0** |
| Duplicate records confirmed and removed | — | **0** | — | — |
| Bus routes | 5 | 1 demo | **4 pending complete verification** | **0** |
| Jeepney routes | 4 | 2 demo | **2 pending complete verification** | **0** |
| Tricycle routes | 3 | 3 demo | **0** | **0** |
| Verified fares | 0 | 0 | **0** | **0** |
| Vehicles | 5 | **5 demo** | 0 | 0 |
| Vehicle assignments | 4 | **4 demo** | 0 | 0 |
| Availability reports | 9 | **9 demo** | 0 | 0 |
| Road notices | 1 | **1 demo** | 0 | 0 |
| Fictional passenger complaints | 1 | **1 confirmed seeded complaint** | 0 | Private module |
| Fictional driver update requests | 1 | **1 confirmed seeded request** | 0 | Private module |

The retained terminal total includes **2 verified mapped facilities and 14 legitimate or potentially legitimate private candidates**. The retained route total includes a source-supported Naic–PITX service whose saved alignment is unresolved, plus five further service/map candidates. These totals must not be presented as six fully verified public routes.

Additional dependent deletions: 18 fictional route stops, 13 terminal-to-route links, 2 fictional alternative-route links, 8 demo terminal/type links, and the fictional complaint's single history event. Four real-candidate route geometries remain private; two previously approved traces were withdrawn from public use. No route geometry was invented or substituted during cleanup.

All **5 existing accounts**, all 3 driver profiles, the commuter profile, account credentials/statuses, 39 historical audit entries, vehicle-type reference configuration, 56 research sources and 10 private tariff research rules were preserved. The seeded `Demo Drivers Association` profile value was cleared without deleting driver accounts. The six sourced operator/cooperative/TODA candidate records remain private; no organization was classified as fictional merely from an unfamiliar name.

## Backup and transaction safety

- Exact pre-deletion backup: `C:\projects\naicgo\database\backups\before-transport-cleanup-2026-11-26T09-58-05-343Z.sql`.
- Size: **658,527 bytes**.
- SHA-256: `1d8039c1119b2a9620e1f8dec0c404cd792158b67ac898066d70f1163f324100`.
- This exact file was restored into a disposable verification database after cleanup. **37 tables, 427 original rows and all 85 foreign keys passed**; every restored table matched the pre-cleanup inspection snapshot exactly. The temporary restore database was dropped. See [backup verification](docs/transportation-data-cleanup-backup-verification.json).
- A separate complete preflight backup/restore also passed before deletion; see [preflight evidence](docs/backup-restore-verification.json).
- Cleanup used one InnoDB transaction, an advisory cleanup lock and the research-import mutex. Foreign-key checks remained enabled. Any failure rolls back the transaction. Real historical submissions referencing a deleted fictional selection retain their contents with the nullable selection reference detached.
- All 85 actual foreign keys were checked after cleanup: **zero orphan references**. No schema tables or accounts were dropped.
- Backup SQL and the private inspection snapshot are under the ignored `database/backups/` directory. They are recovery artifacts and are never imported by startup, build, restart or deployment.

## Classification and evidence

### Verified mapped terminal locations, publicly retained

| ID | Terminal | Mode | Latitude | Longitude | Sources and limits |
|---|---|---|---:|---:|---|
| 19 | Saulog Transit — Naic Terminal | Bus | 14.3217800 | 120.7718400 | [OSM node 2097822503](https://www.openstreetmap.org/node/2097822503), corroborated by [Mapcarta](https://mapcarta.com/N2097822503). Named station on Antero Soriano Highway. Facility-level map support; no claim of a field-surveyed boarding bay, current timetable or fare. |
| 21 | Naic Jeepney Terminal | Jeepney | 14.3218600 | 120.7706000 | [OSM node 8528036518](https://www.openstreetmap.org/node/8528036518), corroborated by [Mapcarta](https://mapcarta.com/N8528036518). Named station near Naic Municipal Hall. Specific routes, operator assignments and operating hours remain unconfirmed. |

OSM could not be rendered directly by the browsing tool; matching OSM-derived directory pages and the existing checked research bundle corroborated these facility coordinates. Verification is limited to the named mapped facility and location. No field survey was performed. Existing source notes about unresolved barangay or service details remain available for administrators.

### Private records requiring municipal/operator verification

| Terminal ID(s) | Retained record(s) | Required verification/action |
|---|---|---|
| 1 | Naic Grand Central Terminal | Real complex supported by the [PRA report](https://www.pea.gov.ph/wp-content/uploads/2024/04/PRA_5-Year_Social_Development_and_Management_Program_d.pdf) and [OTC master list](https://otc.gov.ph/wp-content/uploads/2023/08/TC-Masterlist-as-of-July-2023-PDF.pdf). Row had reused Demo Terminal A coordinates, barangay, description and hours. Those placeholder values were cleared, legitimate complex identity retained, and the supported Public Market/Ibayo Silangan address recorded. Confirm the entrance, exact boarding bays, supported modes and possible aliases. |
| 6 | Naic Town Plaza | [Mapped square](https://mapcarta.com/W879491985) is real. Loading-area authorization and schedule are unestablished. The retired reconciliation script had inserted an unsupported field-confirmed claim. Withdrawn from publication; unsourced hours cleared. |
| 20 | Naic Baby Bus Terminal | Exact source pin was explicitly unknown in the research bundle. Nearby station identity and service need review. Existing pin cleared; record retained. |
| 22 | Naic–Trece Jeepney Terminal | Confirm whether this is a separate station or a bay within Grand Central, precise coordinates, current service and operator. |
| 23 | Naic–Indang Jeepney Terminal | Plus Code center cleared from operational coordinates. Confirm boarding bay identity and destination endpoint. |
| 24 | Grand Central Extension — Tricycle Terminal | Plus Code center cleared. Confirm distinct physical extension, boarding pin and association. |
| 25 | Ciudad Tricycle Terminal (GASEBO) | Directory names support a candidate; road-name conflict and precise boarding location remain unresolved. Approximate Plus Code coordinate cleared; identity retained. |
| 26, 27 | CN TODA Terminal; NC TODA — BDO Naic | Keep separate identities. Confirm legal/municipal recognition, service area and actual boarding points. CN's Plus Code center cleared. |
| 28, 29 | Pasinaya Homes North and West Tricycle Terminals | Named mapped facilities corroborated by [North](https://mapcarta.com/N10982697505) and [West](https://mapcarta.com/N10982699705) directory pages. Current service/TODA, exact boarding access and conflicting barangay claims remain pending. North's mapped schedule remains private research information. |
| 30 | HVR Tricycle Terminal | Resolve physical identity, exact boarding coordinate, association and current service. |
| 32, 33 | Hillsview; Timalan | Map-supported loading-point candidates; current designated boarding arrangements and associated services await confirmation. |

| Route ID | Code | Retained evidence and unresolved requirement |
|---|---|---|
| 11 | BUS-NAIC-PITX-001 | [Genesis's official directory](https://www.genesistransportserviceinc.com/) advertises Saulog Naic–PITX; [PITX's guide](https://pitx.ph/passengers-guide/transport/how-to-get-to-pitx/) corroborates the corridor. Saved [OSM relation 9353211](https://www.openstreetmap.org/relation/9353211) is marked incomplete and has an operator mismatch. Preserve the service record and endpoint evidence; obtain a matching, complete actual service alignment. Existing geometry approval withdrawn. |
| 12 | JEEP-NAIC-TRECE-001 | Cooperative registration supports an organization/address, not an exact current Naic–Trece route. Confirm boarding bay, service, drop-off coordinate and geometry. |
| 13 | JEEP-NAIC-INDANG-001 | Existing local directory supports a service candidate. Confirm station identity, both endpoints, current service and geometry. |
| 14 | BUS-NAIC-TANZA-001 | User-supplied service claim with unresolved boarding identity. Saved OSRM trace establishes a driving path only. Both route and geometry approval withdrawn; preserve privately for review. |
| 15 | NG-OSM-9203459 | Mapped Hillsview–Naic Junction candidate. Confirm current service, boarding point and actual alignment. |
| 16 | NG-OSM-17649802 | Mapped Hillsview–Zapote candidate. Source ways have a gap and saved OSRM trace is a proposal. Confirm service, stop order and permitted alignment. |

No named destination or route was removed simply because online verification was unavailable. Possible aliases were held instead of merged or deleted. No current tricycle route could be established from existing records.

### Fares

All nine explicitly marked demo fares were deleted. Five null-amount `requires_confirmation` rows were also removed because they contain no fare evidence. Their route records remain. No existing official, current, route-specific fare was found; the [LTFRB fare guide](https://ltfrb.gov.ph/fare-guide/) returned HTTP 403 during this review. Previously collected announcement minima and incomplete matrices remain private research and are not published or used to fabricate fares. No fare was declared superseded without supporting evidence.

Routes without a verified fare display exactly: **“Fare awaiting official confirmation.”** The same message is used on route cards/details, terminal fare sections, map popups, fare quotes and the empty fare guide.

## Application changes

- Removed transportation inserts from `database/seed.sql`; fresh schemas retain the three necessary vehicle-type reference rows only.
- Removed npm commands `seed:operational` and `seed:demo-users`. Their old script paths now fail before connecting to MySQL, including direct execution. The large operational reconciliation generator was removed, including its invented terminal profiles, demo complaints, assignments and fresh vehicle reports.
- Research completion no longer creates null-amount fare rows. Records held for review are protected from source imports overwriting their operational fields.
- Public routes require non-demo verified service evidence, a dated review, a public Naic boarding terminal supporting the mode, endpoint coordinates and approved sourced geometry. Public terminal results require verified information. Demo values are rejected by administrator terminal/route/fare validators.
- Public fare lists and quotes reject demo records and unsupported/unapproved route data. Operator names/associations stay private until verified. Availability excludes demo vehicles and conceals unpublished route/terminal references. Published road notices and their counts follow matching visibility gates.
- Homepage, directory, category counts, search, autocomplete and detail APIs use the same public policies. Administrators retain access to private candidates and dynamically calculated database counts.
- Legacy public screens and backend transport entry points forward to the canonical implementations, preventing old demo-publication exceptions from remaining as alternate paths.
- Leaflet/OpenStreetMap remains in use. No paid map service was added. Generic road proposals remain private until an explicit service/geometry review.
- Fictional datasets exist only in isolated test fixtures or intercepted browser tests, with a disposable-schema guard. They are not application seeds or fallback API data.

## Validation

| Check | Result |
|---|---|
| `npm test --prefix server` | **155/155 passed**, including API authorization, publication, maps, fare evidence, search, administrator CRUD, account workflows, migrations, research imports and cleanup. |
| `node --test server/tests/transport-cleanup.test.js` | **6/6 passed**, including complete rollback, exact duplicate fares, genuine historical-report/account preservation, private candidate retention, rerun idempotence and disabled generators. Repeated after final cleanup-policy changes. |
| `npm run verify:build --prefix client` | **Passed**: lint compiled 181 source modules, verified 913 local imports; **12/12 tests** passed; production build succeeded. |
| `node scripts/check-structure.cjs` | **Passed**: 351 source files and 1,451 local imports; backend syntax valid. |
| `node scripts/check-transport-completion-ui.cjs` | **18 browser checks passed**, no browser/API errors. Includes isolated route publication, saved route map, solid/dashed geometry, source disclosure, fare empty state, admin corrections and 320/390/768/1440px layouts. |
| `node scripts/check-transport-cleanup-ui.cjs` | **23 cleaned-database page checks passed**, no browser/API errors. Homepage, terminal directory and both public details, Leaflet/OSM attribution, route search empty state, fares, categories, advisories, commuter/driver/admin dashboards and admin management/review. Mobile/desktop directory screenshots inspected. |
| `node server/src/scripts/verifyTransportCleanup.js` | **Passed**: two independent starts on port 5068, dynamic public counts of 2 terminals/0 routes/0 fares, private route 404s, filters, empty search, admin reads and zero orphan references. Full database row hash unchanged across starts/requests. |
| Exact deletion backup restoration | **Passed**: 37 tables, 427 rows, all 85 FKs, exact row parity. |
| Runtime transportation data scan | **Passed**: no demo/fictional/placeholder markers in terminals, routes, stops, fares, vehicles, assignments, availability, operators, road notices or driver association fields. |
| `git diff --check` | **Passed**. Existing unrelated working-tree changes were preserved. |

The actual working database contains **zero flagged demo transportation records**, zero orphan FK references, zero fabricated availability reports and no public unverified routes or numeric fares. Actual route map service alignment remains pending municipal/operator evidence; the isolated browser lifecycle test demonstrates map functionality without misrepresenting the retained real-world routes as approved.

**Preview process limitation:** Automatic approval review blocked the requested restart of the already-running API process on port 5000. No process was stopped. Independent fresh-process restart verification passed, and browser tests used the updated application code with the cleaned database. The existing preview API needs a manual restart to load the changed code. No external deployment was performed.

## Modified files

Files changed for this cleanup, excluding pre-existing unrelated changes:

- `README.md`, `START_HERE.md`, `docs/setup-guide.md`, `docs/testing-checklist.md`.
- `database/schema.sql`, `database/naicgo_db.sql`, `database/seed.sql`, `database/research/transport-cleanup-review.json`.
- `server/package.json`.
- `server/src/scripts/cleanupTransportation.js`, `verifyTransportCleanup.js`, `seedDemoUsers.js`, `seedOperationalAndDemoData.js`.
- `server/src/modules/transport/cleanup.service.js`, `completion-import.service.js`.
- `server/src/modules/routes/route.service.js`, `public-routes.controller.js`, `admin-routes.controller.js`, `route.validators.js`.
- `server/src/modules/terminals/terminal-policy.js`, `naic-boundary.js`, `public-terminals.controller.js`, `terminal.validators.js`, `research-pipeline.controller.js`.
- `server/src/modules/fares/fare-publication.js`, `admin-fares.controller.js`, `fare.validators.js`.
- `server/src/modules/vehicles/availability.service.js`, `server/src/modules/advisories/public-advisories.controller.js`, `server/src/modules/dashboard/public-overview.controller.js`.
- `server/src/controllers/public.controller.js`, `adminTransport.controller.js`; `server/src/services/route.service.js`, `availability.service.js`.
- `client/src/shared/utils/format.js`, `client/src/utils/format.js`, `client/src/shared/components/maps/MapView.jsx`.
- `client/src/features/fares/OfficialFareQuote.jsx`, `pages/FareGuide.jsx`; `client/src/features/terminals/utils/terminalMarkers.js`, `pages/TerminalDetail.jsx`; `client/src/features/home/pages/InfoPage.jsx`.
- All ten compatibility screens under `client/src/pages/public/` now forward to their existing feature implementations.
- `server/tests/api.test.js`, `evaluation.test.js`, `research.test.js`, `transport-completion.test.js`, `transport-cleanup.test.js`, `fixtures/transport.sql`, `fixtures/load-transport.js`; `client/tests/frontend.test.mjs`.
- `scripts/check-transport-cleanup-ui.cjs`.
- `transportation-data-cleanup-report.md`; `docs/transportation-data-cleanup-execution.json`, `transportation-data-cleanup-verification.json`, `transportation-data-cleanup-backup-verification.json`, `transportation-data-cleanup-ui-results.json`; refreshed `docs/backup-restore-verification.json` and `docs/transportation-data-completion-ui-results.json`.

Execution details: [cleanup counts and backup](docs/transportation-data-cleanup-execution.json), [startup/API verification](docs/transportation-data-cleanup-verification.json), [cleaned-data browser checks](docs/transportation-data-cleanup-ui-results.json), [exact backup restore check](docs/transportation-data-cleanup-backup-verification.json).

The cleanup does not assert municipal certification. Publishing the remaining candidates requires the specific boarding-location, service, operator, route-alignment and official fare evidence listed above.

# Naic terminal research integration

Implemented in the existing React 18/Vite/Tailwind frontend and Express/MySQL backend on 14 November 2026. Google Maps and the existing Leaflet/OpenStreetMap fallback, role guards, routes, fares, assignments, availability and complaint workflows remain in place. No new runtime dependencies were added.

## Analysis and import results

Before this change, the local database had one terminal, **Saulog**, linked to the existing Bus category, and no routes, vehicles or assignments. The terminal was already verified by staff. The existing Add Terminal modal already supported nullable coordinates, a draggable map pin, device geolocation with permission, operating schedules, source references and duplicate warnings. Missing capabilities were a research/provenance registry, main-road publication review, operator records and explicit operator-to-terminal associations.

The supplied Saulog point was within a few metres of the existing record. Import matched its known alias and location, retained the existing terminal ID, and did not change any existing terminal column or vehicle-type relationship. A transaction compared the original records before committing. Later administrator edits are preserved too: reimport never rewrites existing terminal records, profiles, evidence or operators.

| Result at initial import completion | Count |
| --- | ---: |
| New unverified terminal candidates | 9 |
| Existing terminal reused | 1 |
| Physical terminal records after import | 10 |
| New transport-operator records | 3 |
| Documented-address associations to Grand Central | 2 |
| Confirmed duplicate creation avoided: existing Saulog | 1 |
| Potential duplicate withheld: Grand Terminal / Grand Central | 1 |
| Terminals with source-supported coordinate pairs | 2 |
| Terminals with unknown coordinates, retained as null | 8 |
| Newly imported terminals labelled Verified | 0 |
| New terminal candidates requiring verification/publication review | 9 |
| Unverified operator records requiring review | 3 |

Thus **12 new records need manual verification**. In addition, the possible Grand Terminal alias and the conflicting Saulog barangay claims require research resolution. The existing Saulog record retains its prior verification; this import did not perform or assert a new field survey. Source-supported coordinates are not a guarantee of a confirmed boarding entrance.

On the second actual import run, **0 terminals, 0 operators and 0 associations were added**, all 14 research inputs were skipped, and all ten terminal rows and their original vehicle-type associations were unchanged.

## Terminal inventory

All new candidates start **Inactive / Unverified / Review required**. Inactive is the existing system's staging state here; it is not a claim that the facility has closed. Unknown operating hours, schedules, barangays and coordinates remain null. Minibuses use the existing Bus category, with the original uncertainty preserved in the evidence.

| Research entry | Terminal / treatment | Vehicle types | Coordinate treatment | Scope assessment |
| --- | --- | --- | --- | --- |
| 1 | Saulog Transit — Naic Terminal, linked to existing **Saulog**, ID 1 | Bus | Existing saved pin retained; supplied OSM reference cross-checked | Direct main-road source evidence; existing verified publication retained |
| 2 | Naic Baby Bus Terminal | Bus | Null | Exact Naic location and main-road frontage require review |
| 3 | Naic Grand Central Terminal | Bus, Jeepney | Null | Reported Governor's Drive access / Naic Public Market; exact entrance and current services require review |
| 4 | Naic Grand Terminal: possible alias held under Grand Central's evidence | Bus, Jeepney claimed | Null; supplied plus code retained only as evidence | Identity unresolved; no second physical terminal or pin |
| 5 | Naic Jeepney Terminal | Jeepney | 14.32186, 120.77060, source-supported and unverified | Main-road access, transport type and boarding activity need review |
| 6 | Naic–Trece Jeepney Terminal | Jeepney | Null | Reported 228 Sabang Road; possible bay within Grand Central needs review |
| 7 | Naic–Indang Jeepney Terminal | Jeepney | Null | Provisional boarding-point classification; physical identity/access require review |
| 8 | Naic Grand Central Terminal Extension — Tricycle Terminal | Tricycle | Null | Reported Naic Market Road access; distinct boarding area needs confirmation |
| 9 | Ciudad Tricycle Terminal (GASEBO) | Tricycle | Null | Road-name conflict; main-road access not approved |
| 10 | CN TODA Terminal | Tricycle | Null | Naic location, association identity and main-road access need review |
| 11 | NC TODA — BDO Naic | Tricycle | Null | User-reported boarding point; association, location and access need review |

CN and NC remain separate research identities. None of the short plus codes was decoded, geocoded, or converted into an approximate terminal pin. No terminal from another municipality was imported as a confirmed or publicly approved location. Candidates whose Naic jurisdiction cannot yet be established are explicitly marked `needs_review` and withheld from commuters.

## Operators and source assessment

- **Naic Trece Alliance Transport Service Cooperative:** Jeepney category supplied by the research, unverified. CDA and historic OTC indexed records document an address at Grand Central. Its association is stored as **documented_address / unverified**, not a confirmed current service. OTC 2023's spelling “Tree” is retained as a source conflict.
- **Naic Cavite Jeepney Transport Service Cooperative:** Jeepney category supplied by the research, unverified. Historic OTC records document the same Grand Central address. It shares that terminal record through a second documented-address association.
- **Four Wheelers Transport Service Cooperative:** registered address in Ibayo Silangan, Naic; vehicle category remains empty and there is **no terminal association**, boarding pin or invented route.

Evidence references include:

- [OSM Saulog node 2097822503](https://www.openstreetmap.org/node/2097822503), cross-checked against the [OSM-derived Mapcarta record](https://mapcarta.com/N2097822503).
- [OSM Naic Jeepney node 8528036518](https://www.openstreetmap.org/node/8528036518), cross-checked against the [OSM-derived Mapcarta record](https://mapcarta.com/N8528036518).
- [CDA 2024 cooperative data, published 2025](https://cda.gov.ph/wp-content/uploads/2025/08/For-posting_2024-data.pdf).
- [OTC October 2022 cooperative list](https://otc.gov.ph/wp-content/uploads/2022/11/TC-List-as-of-October-2022.pdf) and [July 2023 master list](https://otc.gov.ph/wp-content/uploads/2023/08/TC-Masterlist-as-of-July-2023-PDF.pdf).
- [PRA social development report](https://www.pea.gov.ph/wp-content/uploads/2026/03/PRA-Social-Development-and-Management-Program-.pdf), whose indexed extract places Grand Central at Naic Public Market, Ibayo Silangan.
- [Naic transport directory listings](https://www.cybo.com/PH/naic/buses-and-trains/), retained as secondary and unverified physical-location evidence.
- [Waze Ciudad terminal listing](https://www.waze.com/live-map/directions/ph/calabarzon/naic/ciudad-tricycle-terminal-%28gasebo%29?to=place.ChIJFb5shtsrljMRyXxzZn0kD9U), which conflicts with the supplied road name.

The direct OSM API returned HTTP 429. Some government PDFs returned HTTP 403 or exceeded the browsing reader's size limit; the retrieved indexed extracts, access limitations and source dates are recorded in the dataset rather than described as full-document verification. Registry addresses are historic evidence and do not establish present-day routes, operating hours or authorized boarding bays.

The Grand Terminal/Grand Central identity could not be established conclusively from the retrieved sources. The safe decision was to hold entry 4 as a **possible alias**, not declare it a confirmed merge or create a potentially duplicate physical facility. The secondary directory's `8QC9+C9G` also differs from the supplied `8QC9+C9J`; both claims are preserved.

## Database and import process

Migration **`database/migrations/002_terminal_research.sql`** adds five tables:

1. `terminal_research_profiles`: category, Naic-jurisdiction assessment, road access, road/landmark/plus-code references, coordinate evidence, publication decision, research route claims and administrator notes.
2. `terminal_research_entries`: immutable source-keyed evidence for all 11 terminal research entries, including the possible alias.
3. `transport_operators`: separate operator identities, sources, notes, operational/verification status and optional staff verification.
4. `operator_vehicle_types`: normalized supported categories, allowing unknown categories to remain empty.
5. `terminal_operators`: many-to-many associations with explicit documented-address versus confirmed-service semantics, separate verification and evidence.

Existing `terminals`, `terminal_vehicle_types`, route, vehicle, driver, fare and availability relationships are reused. No existing terminal column is removed or overwritten. Primary/unique keys protect research identities and normalized operator identities; reverse-association and publication/scope indexes support filtering; foreign keys preserve relationships. The initial schema includes the additive table definitions for fresh installations as well.

From the repository root:

```powershell
rtk proxy node server/src/scripts/inspectTerminals.js
rtk proxy node server/src/scripts/importTerminalResearch.js
rtk proxy node server/src/scripts/importTerminalResearch.js --apply
```

Equivalent server npm command: `rtk npm run import:terminal-research -- --apply`.

The default import is a read-only plan. `--apply` is restricted to the configured local `naicgo_db`, obtains an advisory lock, writes and validates a full mysqldump backup before creating tables, applies the additive migration, then imports parameterized values in a transaction. A conflict between a known terminal identity and a distant saved pin aborts the import for review. Reruns do not reset administrator edits or restore removed associations automatically. Research keys whose linked terminal was deleted require manual resolution instead of silent recreation.

Backups and JSON import reports are in the ignored `database/backups/` directory. Initial backup: `naicgo_before_research_2026-11-14T03-32-57-256Z.sql`; idempotency-run backup: `naicgo_before_research_2026-11-14T03-41-56-008Z.sql`. Backups may contain private account data and should stay outside version control.

## Publication and administration

The public directory, terminal detail, landing featured/count queries, transport-category terminal counts, terminal autocomplete and walking-direction endpoints share a publication predicate. A public terminal must be active, verified, non-demo, explicitly approved, documented inside Naic, categorized as a facility/loading point, have documented direct/accessible main-road scope, usable coordinates and a coordinate-evidence state other than unconfirmed.

Administrator approval also validates a meaningful scope-evidence reference. Neither an active flag nor a map pin alone publishes a candidate. Existing Saulog's already-active staff-verified publication was retained only because the matched map source supports Naic/Antero Soriano Highway; research conflicts are still attached for review. This preservation did not change its saved verification values.

Terminal management now includes:

- Bus/Jeepney/Tricycle, missing-location, verification, status and publication filters.
- Search across terminal names/aliases, TODA names, linked cooperative names, landmarks, roads, documented research destinations, addresses and barangays.
- Visible vehicle categories, “Location not confirmed” warnings, publication state and possible-alias warnings.
- Editable scope/category/source fields, source limitations and unresolved evidence, retained map repositioning and geolocation.
- A Transport operators tab with operator creation/editing, unknown-category support and documented terminal associations.
- Operator checkboxes in terminal editing, each with relationship type, verification and evidence. A verified current-service association requires an active verified operator.

Commuters see approved locations, real documented destinations/routes and existing fare/driver-reported availability details. No research route claim is converted into a route, fare, schedule or live availability count. Public marker popups show known transport types, terminal verification, documented routes/destinations and a detail link. Administrator notes and raw research payloads are not exposed through public terminal responses.

## Files created or modified for this integration

This list excludes unrelated changes already present before this request.

**Created**

- `database/migrations/002_terminal_research.sql`
- `database/research/naic-terminals.json`
- `server/src/modules/terminals/terminal-policy.js`
- `server/src/modules/terminals/terminal-research.service.js`
- `server/src/modules/terminals/research-import.service.js`
- `server/src/modules/terminals/operators.controller.js`
- `server/src/scripts/importTerminalResearch.js`
- `server/src/scripts/inspectTerminals.js`
- `server/tests/research.test.js`
- `client/src/features/terminals/components/TerminalResearchFields.jsx`
- `client/src/features/terminals/components/OperatorManager.jsx`
- `scripts/check-terminal-research-ui.cjs`
- `docs/terminal-research-import.md`

**Modified**

- `database/naicgo_db.sql`
- `server/package.json`, `server/src/routes/admin.routes.js`
- `server/src/modules/terminals/admin-terminals.controller.js`, `public-terminals.controller.js`, `terminal.service.js`, `terminal.validators.js`, `directions.controller.js`
- `server/src/modules/admin/admin-options.controller.js`
- `server/src/modules/dashboard/public-overview.controller.js`
- `server/src/modules/transport/public-transport.controller.js`
- `server/src/modules/routes/public-routes.controller.js`
- `server/tests/fixtures/api-routes.json`, `server/tests/terminals.test.js`, `server/tests/directions.test.js`
- `client/src/features/terminals/pages/AdminTerminals.jsx`, `Terminals.jsx`, `TerminalDetail.jsx`
- `client/src/features/terminals/components/TerminalEditor.jsx`
- `client/src/features/terminals/utils/terminalForm.js`
- `client/src/shared/components/maps/MapView.jsx`
- `client/src/shared/components/admin/ResourceManager.jsx`
- `client/src/shared/components/ui/Badge.jsx`
- `client/src/shared/components/ui/VehicleTypeChip.jsx`
- `README.md`, `docs/api-documentation.md`, `docs/setup-guide.md`

## Verification results

- Production Vite build: **passed**.
- Source/import/backend syntax check: **passed**.
- Focused research, terminal, directions and access suites: **43/43 passed**.
- Full server suite: **61/64 passed**. The three pre-existing failures expect absent `DEMO-J01`, `DEMO-T01` or `DEMO-JEEP-001` records. No fabricated transportation data was inserted into the application database to satisfy those tests.
- Research tests exercised the real importer, repeat migration/import, API search/type filters, nullable pins/hours, preserved verified data, shared operator associations, hidden candidates, explicit publication, pin-move invalidation, documented route/destination/fare relationships and authorization. These tests create a uniquely named disposable database and drop only that database afterward.
- Existing browser regression script: **376 checks passed**, no page runtime errors; commuter, driver and admin pages at 320, 360, 375, 390, 430, 768, 1024 and 1440px.
- Research browser script: **64 checks passed**, no page runtime errors, across those same widths. Verified candidate visibility in admin, vehicle filters, empty coordinate fields and absence of markers for unknown pins, existing Saulog marker, held alias/source details, the two Grand Central operator checkboxes, Four Wheelers' unassigned status and the approved-only commuter directory. Terminal/operator edit forms were cancelled, not saved.
- Actual normal preview API was checked with the new publication fields present. The existing `node --watch` development server loaded the changes without replacing the architecture.

Browser artifacts are written to the OS temporary `naicgo-terminal-research-ui` directory (or `UI_ARTIFACT_DIR`). The optional browser tool is installed outside the project; no Playwright runtime dependency was added. No lint/type-check scripts exist in the existing frontend package, so none is claimed. External Google/ORS successful routing, real device GPS and a formal screen-reader audit were not exercised.

## Information still required from the Naic LGU / terminal personnel

1. Official list of authorized terminals/loading points inside Naic, barangay boundaries and road classifications or a geospatial jurisdiction source. No approximate rectangle is treated as a municipal boundary.
2. Grand Central versus Grand Terminal identity, authorized entrances and boarding-bay plans; whether Naic–Trece, Naic–Indang and the tricycle extension are separate facilities or bays in the same complex.
3. Exact field-surveyed boarding coordinates for all eight unpinned physical candidates; the two map-supported points need actual boarding-entrance confirmation where not already documented by staff.
4. Saulog's barangay discrepancy and current operator-specific Naic–PITX service; the Baby Bus facility's identity, active status, scope and current Tanza/EPZA service.
5. Correct Ciudad terminal road name, municipality/barangay location and main-road access, resolving Juanito R. Remulla Sr. Road versus Governor's Drive.
6. Legal identities, permits and actual boarding locations of **CN TODA** and **NC TODA**, keeping them separate unless documentary evidence proves otherwise.
7. Current operator accreditations, vehicle categories, terminal agreements and authorized routes for the three cooperatives; Four Wheelers' actual boarding point is unknown.
8. Operating days/hours, official fare matrices, effective dates and authorized sources. Availability requires actual driver/terminal reports; no departure times or vehicle counts were inferred.

Until those gaps are resolved, the new candidates remain available for administrator research and do not become misleading public terminal pins.

# NaicGo terminal import, publication and map verification

Completed locally on 16 November 2026 (Asia/Singapore). The existing React/Vite, Express/MySQL, Google Maps/Leaflet architecture and maroon/white interface were retained. The already-running backend on port 5000 was checked directly: health is OK and its terminal API returns IDs 4 and 1 with Published status. The existing frontend was started at http://localhost:5173 for review.

## Actual outcome

| Measure | Result |
| --- | ---: |
| Existing physical terminal records before import | 10 |
| New physical terminals | 1: Naic Tricycles Terminal, ID 11 |
| Existing records completed or linked to additional evidence | 9 |
| Possible duplicate names held without another physical record | 2 |
| Physical terminal records after import | 11 |
| Supplied coordinate records processed | 9 of 9 |
| Admin map markers rendered | 8 |
| Public map markers rendered | 2 |
| Saved approximate-location markers on admin map | 5 |
| Published approximate-location markers | 0 currently; supported and browser-tested with an isolated fixture |
| Unverified information records | 8 |
| Published records with Unverified information | 1 |
| Existing Verified records preserved unchanged | 3 |
| Physical records lacking coordinates | 3 |
| Missing barangays | 8 |
| Missing operating hours | 10 |
| Existing routes retained | 4, IDs 1–4 |
| Existing route geometry records retained | 1 |
| Existing legacy fare records | 0 |

Publication was not forced for every coordinate. Nine physical records remain excluded: missing location/scope evidence, unresolved identity, explicit unpublication, or inactive operation. Six saved admin markers are currently excluded from the public map. Approximation alone is not a publication ban: sufficiently evidenced, distinct locations can be published with an approximate marker and warning.

## Root causes and fixes

1. `server/src/modules/terminals/terminal-policy.js` required `verification_status='verified'` as well as publication approval. It now applies an independent publication policy. Published Unverified records can appear without a fabricated verification decision.
2. Public queries also required a separate research profile with jurisdiction, road scope and coordinate evidence. `admin-terminals.controller.js` previously created that profile only when the request included research fields. Creation now always persists a draft profile in the same transaction, and validation explains publication exclusions.
3. The editor reset publication to review and coordinate evidence to unconfirmed when location details changed. A verification decision did not restore those independent fields. Location editing now retains the publication workflow, downgrades field-confirmed location evidence when the point changes, and resets information verification when appropriate. Invalid publication attempts return field errors; unsupported points remain excluded.
4. `useApi.js` fetched on mount/parameter changes and reloaded only the local resource list. Independent mounted maps/options/searches could stay stale. Successful terminal/route mutations now invalidate relevant consumers, with BroadcastChannel support and server-sent change events for independent browser sessions. Reconnection and returning to the page refresh the current snapshot. There is no terminal-data polling loop.
5. The commuter map used the current list page, so locations beyond the page limit could be absent. Map requests now load the complete filtered collection independently of list pagination.
6. Browser testing reproduced a Leaflet `_leaflet_pos` animation error while maps were replaced during updates. Leaflet now retains its map instance, replaces marker layers, stops obsolete animations, and cleans up resize observers and layers.

Database coordinate storage was already nullable DECIMAL, and mysql2 already returned numeric decimals. The inspected environment was local development (`127.0.0.1`, `naicgo_db`), not a remote production database. The investigation did not find an uncommitted-save or latitude/longitude reversal in the inspected records.

## Status model and publication criteria

- Operational: Active, Inactive, Unknown. Existing Archived records remain supported.
- Publication: Draft, Published, Unpublished. Migration normalizes legacy review/approved/withheld values; the API accepts those aliases for older callers.
- Information verification: Unverified, Verified, Needs Review. Existing demonstration records remain excluded publicly.
- Coordinate evidence: unconfirmed, map-supported, field-confirmed, approximate Plus Code center.
- Physical identity: distinct or needs review.

Publication requires a usable coordinate pair, evidence of Naic jurisdiction and main-road access, a terminal/loading-point classification, a documented transport type, a source reference, and resolved physical identity. Inactive/archived and demonstration records are excluded. A coarse geographic envelope catches obviously invalid/swapped/outside-area pins; it is not presented as proof of municipal jurisdiction. Unknown operation is explicitly labeled and does not mean confirmed active service. Explicit Unpublished decisions are respected by the bulk publisher.

Verification still needs an explicit authenticated administrator, source reference, and valid verification date. Imports never create verification dates or impersonate the existing administrator. Existing staff-verified terminal values, including prior schedules, were preserved rather than adopted as newly researched facts.

## All nine supplied coordinate records

| Terminal | ID / evidence association | Saved physical coordinates | Classification | Admin / public marker | Result |
| --- | --- | --- | --- | --- | --- |
| Saulog Transit – Naic Terminal | 1, existing name Saulog | 14.321773, 120.771820 | Mapped location | Yes / Yes | Existing Verified pin preserved. Supplied 14.321780, 120.771840 retained in evidence rather than overwriting staff data. |
| Naic Jeepney Terminal | 4 | 14.321860, 120.770600 | Mapped location | Yes / Yes | Published; information remains Unverified and boarding location pending confirmation. |
| Naic Transport Terminal Stop | Evidence associated with 3 | No separate physical pin | Reported mapped stop, unconfirmed | No / No | Supplied 14.320950, 120.768100 retained in evidence. Possible Grand-complex loading point; independent feature/source identity not established. |
| Naic Grand Terminal | Evidence associated with 3 | No separate physical pin | Approximate Plus Code center | No / No | Supplied 14.321063, 120.768453 retained in evidence. Possible Grand Central alias; no asserted merge or duplicate marker. |
| Naic–Indang Jeepney Terminal | 6 | 14.321113, 120.768266 | Approximate Plus Code center | Yes / No | Main-road access and physical identity need review; may be a Grand-complex bay. |
| Naic Grand Central Terminal Extension | 7 | 14.320288, 120.767516 | Approximate Plus Code center | Yes / No | Main-road access needs review. Existing tricycle record reused. |
| Ciudad Tricycle Terminal (GASEBO) | 8 | 14.306163, 120.803953 | Approximate Plus Code center | Yes / No | Existing explicit unpublication preserved. Prior Verified information and schedule remain unchanged; the pin is labeled approximate. |
| CN TODA Terminal | 9 | 14.321838, 120.806953 | Approximate Plus Code center | Yes / No | Municipality and main-road evidence need review. CN was not equated with NC. |
| Naic Tricycles Terminal | 11 | 14.319013, 120.763703 | Approximate Plus Code center | Yes / No | New Unverified record; main-road evidence needs review. |

The eighth admin marker is the pre-existing NC TODA record, ID 10, at 14.321782, 120.7715064. Its staff-entered coordinates and verification were preserved; it remains inactive and unpublished.

## Other researched candidates

- Naic–Trece Martires: existing ID 5 reused. The public directory corroborates 228 Sabang Road. An independently established exact boarding coordinate was not obtained; coordinates remain null.
- Naic Baby Bus: existing ID 2 reused. The reported highway location was retained; no exact boarding coordinate was established, so coordinates remain null.
- Grand Central: existing ID 3 reused. Official PRA material supports the Public Market / Ibayo Silangan complex address. Alias identity and exact boarding location remain unresolved; coordinates remain null.
- NC TODA: existing ID 10 reused. No new exact coordinate was established; the importer preserved the existing staff-entered point instead of borrowing BDO's location.

Searches included public mapping/directory records and attempted OSM API access. No rate limit was bypassed and no nearby establishment was promoted to an exact boarding point.

## Research and fare sources

- [Saulog OSM-derived mapped point](https://mapcarta.com/N2097822503) and [Naic Jeepney mapped point](https://mapcarta.com/N8528036518): match the supplied mapped coordinates, with boarding-point limitations.
- [Sabang Road transport directory](https://busmaps.com/en/philippines/city/Naic-1698548/public_transportation-street-Sabang-Road_126410700551443): supports the assessment that the mapped Jeepney terminal lies on secondary road 403. This secondary mapping assessment does not verify current operations.
- [Naic terminal directory](https://www.cybo.com/PH/naic/buses-and-trains/) and [Naic–Trece address listing](https://www.cybo.com/PH-biz/naic-trece-martires-v-v-jeepney): location research only; directory schedules were not imported.
- [PRA social development report](https://www.pea.gov.ph/wp-content/uploads/2024/04/PRA_5-Year_Social_Development_and_Management_Program_d.pdf): supports the Grand Central complex address and historical transport function, not an exact boarding pin.
- [Sangguniang Bayan ordinance register](https://sbnaic.com/ordinances?page=1): identifies Ordinance 2025-19 concerning Naic tricycle rates, but the inspected entry supplies no full rate provisions or effective date. No amount was inferred.
- [LTFRB fare guide](https://ltfrb.gov.ph/fare-guide/): inaccessible through the browsing reader. Official older [provincial ordinary bus matrix](https://ltfrb.gov.ph/wp-content/uploads/2024/11/PUB-Provincial-Ordinary.pdf) and other indexed matrices do not establish current applicability to each imported terminal/route. No fare was attached without that evidence.

The current working database has no legacy `fares` rows. Existing tariff research and route links were retained. Terminal popups/details show “Official fare not yet available.” when no documented published fare is linked, and “Operating hours not documented.” when hours are missing. The existing fare engine and route-specific approval process remain in place.

## Working admin controls

`Terminal Data Import & Map Synchronization` is above Terminal Management:

| Control | Actual operation |
| --- | --- |
| Import Research Terminals | Transactional, serialized import of the versioned dataset, preserving verified data and an audit entry |
| Validate Coordinates | Numeric/geographic/source/scope/identity/type checks and explicit exclusion reasons |
| Publish Eligible Terminals | Administrator-only bulk publication; retains verification and respects explicit unpublication |
| Synchronize Map | API validation/snapshot plus event-driven refresh of terminal consumers |
| Review Missing Information | Queries and displays missing barangays, hours and coordinates |
| Review Duplicate Terminals | Displays nearby/similar records and held alias evidence; no automatic physical merge |

Markers use maroon bus, blue jeepney, orange tricycle, and combined-transport styling. Verified/unverified borders and approximate-location indicators are distinct. Popups include location, status, verification, routes, fare availability, hours and documented landmarks. Overlapping pins provide a terminal chooser. Approximate pins cannot obtain exact walking directions.

## Database execution and preservation

Executed successfully against local development:

```text
rtk node src/scripts/migrateTerminalPublication.js --apply
rtk node src/scripts/importTerminalCoordinates.js --apply --publish
rtk node src/scripts/correctTerminalImportAudit.js --apply
rtk node src/scripts/verifyTerminalPublication.js
```

Migration: `database/migrations/005_terminal_publication.sql`. Extended terminal status enums, coordinate classification, publication status and physical-identity review. Added `terminal_import_runs` and `terminal_import_mutex`. The migration and importer created full SQL backups before changes. Import and publication are transactional; a mutex row serializes independent concurrent imports.

Data writes: 1 terminal inserted; 9 existing terminal/profile records completed or linked to evidence; 13 source entries inserted; 1 newly created terminal/type association. No existing route, stop, geometry, fare, driver or vehicle assignment was deleted or replaced. Existing route origins remain 1→1, 2→2, 3→5, 4→6. Candidate route notes did not create official services or endpoints.

Audit runs 1 and 2 record import and bulk publication. A final check found that the original new importer shared its working array with its before-state snapshot. This was corrected with an immutable copy and regression coverage. Run 3 appends an audit correction recovered from the real pre-import SQL backup; the original audit entry was retained. No terminal data was changed by the correction. All three pre-existing Verified terminal rows match the recovered backup exactly.

Failed imports roll back automatically, as tested. Committed operations have before/after audit snapshots and full SQL backups for controlled recovery. Automatic rollback of a committed run after later staff edits is not exposed, to avoid erasing those edits. No production reset or remote deployment was performed. No database operation remained blocked.

## Validation performed

| Test | Result and scope |
| --- | --- |
| Add Terminal and Save | Passed through real administrator login/form, API and SQL in a disposable database |
| Approve / Publish | Passed while retaining Unverified status and null verification date |
| Marker rendering | All 8 saved admin locations and both public locations rendered on a copy of current transport data |
| Imported details | Every saved imported marker opened the corresponding popup |
| Coordinate update | Persisted and moved the already-open commuter marker through server events |
| Unpublish | Removed the already-open public marker; bulk publication did not reverse the decision |
| Deactivate | Removed the public marker without browser reload |
| Route association | Imported terminal options are present; existing relationships, IDs and geometry preserved |
| Duplicate prevention | Repeat imports create no additional terminals; simultaneous imports serialized across independent DB connections |
| Transaction failure | Rolled back import; before-state unchanged |
| Browser refresh | All saved admin markers, published imported markers and changed lifecycle coordinates persisted |
| Independent commuter session | Received publication/move/unpublication events without sharing administrator authentication |
| Nearby/overlapping terminals | Combined marker exposed a terminal chooser |
| Responsive layout | Passed at 320, 390, 768 and 1440 pixels, admin and commuter |
| Browser exceptions | 0 in final run |
| Automated tests | 85 passed, 0 failed |
| Production build | Passed |
| Diff whitespace checks | Passed |

Browser tests exercised the configured Leaflet/OpenStreetMap fallback in Edge. Google Maps code was retained and builds successfully, but its external keyed branch was not independently exercised. Physical boarding-point accuracy and actual service operation are not established by rendering tests. The browser workflow used an isolated administrator and a disposable copy of transport data; synthetic test terminals were not written into the working database.

## Main files changed for this task

| Area | Files |
| --- | --- |
| Policy, persistence and import | `terminal-policy.js`, `terminal.service.js` (existing verification behavior reused), `terminal-research.service.js`, `terminal.validators.js`, `admin-terminals.controller.js`, `coordinate-import.service.js`, `coordinate-import.controller.js`, `research-import.service.js`, `terminal-connections.service.js` |
| Public API and routing | `public-terminals.controller.js`, `directions.controller.js`, `terminal-events.js`, `routes/admin.routes.js`, `routes/public.routes.js`, `app.js`, `modules/routes/route.service.js` |
| Client state and maps | `shared/services/api.js`, `shared/services/dataEvents.js`, `shared/hooks/useApi.js`, `shared/components/maps/MapView.jsx`, `features/routes/utils/routeMapData.js` |
| Terminal UI | `AdminTerminals.jsx`, `Terminals.jsx`, `TerminalDetail.jsx`, `TerminalImportPanel.jsx`, `TerminalEditor.jsx`, `TerminalResearchFields.jsx`, `TerminalDirections.jsx`, `ResearchAutofill.jsx`, `terminalForm.js`, `terminalMarkers.js`, `VerificationBadge.jsx` |
| Schema and data | `database/naicgo_db.sql`, `database/migrations/005_terminal_publication.sql`, `database/research/terminal-coordinates.json` |
| Commands and tests | `server/package.json`, `migrateTerminalPublication.js`, `importTerminalCoordinates.js`, `correctTerminalImportAudit.js`, `verifyTerminalPublication.js`, `tests/terminals.test.js`, `tests/research.test.js`, `tests/api.test.js`, `tests/directions.test.js`, `tests/fixtures/api-routes.json`, `scripts/check-terminal-publication-ui.cjs` |

The workspace already contained substantial uncommitted work before this task. Those changes were preserved; no reset, cleanup of user changes, or commit was performed.

Machine-readable evidence: `docs/terminal-coordinate-execution.json`, `docs/terminal-publication-verification.json`, `docs/terminal-publication-ui-results.json`. Screenshots are under `database/backups/terminal-publication-ui/`.

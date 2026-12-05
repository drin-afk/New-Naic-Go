# NaicGo system simplification report

Implemented and verified on 26 November 2026 (Asia/Manila).

## Outcome

Municipal administrators can create and publish terminals, routes, fares and road advisories from one form. Basic Information is visible first; optional details, research evidence and technical map controls are collapsed. Driver accounts can be created with an optional vehicle/route/terminal assignment in the same transaction. Drivers have Available, Unavailable, On Trip and End of Shift actions.

The existing React/Express/MySQL application, branding, role permissions, research records, complaint privacy and fare engine are retained. No real transportation records were added, verified or published during this work. Browser and integration scenarios use disposable databases with clearly synthetic records.

## System review

The review covered the active `client/src/features`, `client/src/shared`, `client/src/app`, `server/src/modules`, route and middleware trees; initial schemas and additive migrations; scripts, documentation and test contracts. Older `client/src/pages`, controllers, hooks and components include compatibility exports into the feature/module structure. These were retained to avoid breaking existing imports; a second application was not introduced.

| Area | Finding and resulting behavior |
| --- | --- |
| Administrator dashboard/navigation | Research tools dominated daily operations. Added five direct creation links, grouped transportation, user management, monitoring and system administration, and moved the full research panel to its own protected page. |
| Terminal records/research | Publication required technical scope classifications, coordinate status, evidence text and manual review dates. Ordinary publication now uses one explicit municipal confirmation; stored research assessments remain separate and unchanged. |
| Routes, ordered stops, geometry and alternatives | Names, coordinates, terminal associations, codes, status and review dates overlapped. Endpoints now populate from terminal records, associations are derived on the server, identifiers and distances are generated, and confirmation/publication happens in the editor. |
| Fares and official tariff engine | The daily form exposed verification flags and only fixed/range/unknown fares. Added fixed, distance, minimum, stop-to-stop and special-trip options, a server preview and direct publication with source/date checks. Existing research tariff tools remain available for formal rule review. |
| Transportation/vehicle types | No simple category maintenance page existed. Added one page over the existing `vehicle_types` table, including activation/deactivation and automatic existing icons. The research scope remains Bus, Jeepney and Tricycle. |
| Driver/user/vehicle management | Administrators could review registrations but could not create a driver with an assignment. Added account creation and profile editing; optional email/contact details; linked, searchable assignment controls; atomic assignment validation. Existing commuter/admin account controls remain. |
| Assignments | Related record IDs were selected from long menus, and assignment validation was split across workflows. Introduced a shared transaction-aware service, type compatibility checks, duplicate assignment checks and date ordering. Driver rows link directly to a prefilled assignment form. |
| Driver dashboard/availability | Reporting required navigating away and selecting stored details repeatedly. Added four direct actions with automatic assignment context and timestamps. On Trip and End of Shift are stored as unavailable with a descriptive note. |
| Commuter/guest access | Public route, terminal, fare, availability and advisory access already worked without an account. Retained it, including hidden secondary route filters, private optional account-based complaints, and honest empty/error states. |
| Interactive maps/walking directions | Retained Leaflet/OSM markers, clusters, legends and walking-route safeguards. Leaflet is the default; Google is not required. Drawing and draggable road points provide a fallback when routing is unavailable. |
| Road advisories/alternatives | The ordinary form exposed separate verification and publication controls and manual geographic fields. Added a map picker, direct publishing, optional end dates/alternative route selection, and Mark as Resolved. Confirmed alternative road traces appear on the advisory map. |
| Driver reports/update requests/complaints | Existing approval, rejection, correction requests, private evidence, timelines, notifications and role checks were appropriate. These remain; operational simplification does not automatically apply unreviewed driver free text. |
| Authentication/security | Retained database-backed roles/status, HTTP-only cookies, password hashing, origin checks, rate limits, parameterized queries and private evidence access. New endpoints use the existing active administrator gate. |
| Public synchronization | Existing change events covered terminals/routes/fares but omitted advisories and availability. Expanded events and client invalidation so open public pages receive successful operational changes. Preview requests do not emit mutation events. |
| Database/setup | Preserved all records and tables, added nullable provenance fields/foreign keys, and brought both fresh-install schema files into agreement with the complete research and operational structure. |

## Fields and forms

No historical columns or evidence were removed. “Removed” below means removed from the ordinary visible form or from required manual input.

| Record | Required ordinary information | Optional / supplied later | Automatic or moved out of the daily form |
| --- | --- | --- | --- |
| Terminal | Name, address/location, transportation type; map pin and accuracy confirmation to publish | Barangay, hours, contact, description/remarks, supporting reference, operator/research details | Numeric ID, coordinates from pin, boundary/duplicate checks, creator/editor/publisher, dates; technical classifications and coordinates are advanced |
| Route | Name, transportation type, origin terminal and destination; reviewed road geometry and accuracy confirmation to publish | Intermediate stops, hours, operator/association, description, references, transfer instructions and alternatives | Unique code, linked terminal names/coordinates, route-terminal associations, destination scope, confirmed road distance, reviewer/date |
| Fare | Route/transportation, fare type, amount or verified tariff, effective date; source and confirmation to publish | Passenger category, applicable tricycle service and remarks | Review date/actor; distance calculation and documented discounts through the existing exact-decimal engine; previous current fare becomes history |
| Driver | Name, username/password on creation, transportation type | Email, contact number, vehicle and assignment | Account role, municipal approval/reviewer, assignment date and IDs; no repeated driver self-approval request |
| Advisory | Title, location description, description; confirmation to publish | Affected route, map pin, end date, category, alternative published route, internal notes | Coordinates, report timestamp, municipal verification/publisher and resolved action |

Incomplete terminal/route drafts can retain unknown geographic values without becoming public. Ordinary forms never require document uploads, raw GeoJSON or coordinate arrays. Historical evidence, source links, structured operating schedules, manual advanced geometry import, and research tools remain available.

Official fare publication still requires a source, effective date and administrator confirmation. Distance fares require an already verified official tariff and confirmed route geometry; no percentage discount, rate, amount or road path is invented. Stop-to-stop fares validate both stops and their travel order. Minimum fares are labelled as minimums, rather than represented as an exact journey price.

## Before and after

| Task | Before | After |
| --- | --- | --- |
| Publish a terminal | Enter technical classifications, pin/coordinates, evidence and verification/date information, then satisfy separate research publication controls | Enter basic details, select a pin, review duplicate warnings, confirm accuracy, Save and Publish |
| Publish a route | Re-enter endpoints and stop coordinates, manage code/status/date, approve geometry and save through technical controls | Select type and endpoints, generate or draw the path, confirm its road trace, Save and Publish |
| Publish a fare | Select verification, enter review date, configure current status and source separately | Enter confirmed fare/source/effective date, Preview fare, confirm and Save and Publish |
| Create a driver assignment | Driver self-registration, administrator approval, then a separate assignment record | Administrator creates an approved account and optional assignment together; self-registered drivers still require review |
| Report driver availability | Open vehicle management and reselect operational details | Press an action on the dashboard; vehicle/assignment context and timestamp are automatic |
| Issue an advisory | Enter coordinates and manage review/publication flags; later edit the record to resolve | Enter notice details, optionally place a pin/select an alternative, publish, then Mark as Resolved |

## Publication, accountability and data accuracy

- New municipal terminal records use nullable `publication_state` with Draft, Published and Inactive. Existing records retain `NULL`, preserving the established research publication policy rather than silently converting them.
- Municipal publication explicitly confirms the administrator's knowledge. It does **not** fabricate field-survey dates, main-road proximity evidence, source URLs, research classifications or official fare documents. Missing optional supporting references use a clearly identified municipal confirmation for terminal/route review.
- Research entries and profiles remain stored. Explicit disputed identity, outside-Naic findings and out-of-scope access still block terminal publication until resolved. Similar/nearby records require acknowledgement; normalized exact duplicates are rejected.
- Published routes require reviewed geometry, confirmed endpoints, a published compatible origin terminal and valid transfers. Suggested/drawn but unreviewed geometry stays nonofficial. Distance is calculated along the confirmed trace.
- Fares retain their effective date, source and authenticated reviewer. Calculated distance uses the path's metre precision. A new publication invalidates superseded tariff applicability for the same context; manual fixed fares can be quoted from their confirmed published record. Expired/unverified distance tariffs cannot provide official quotes or leave stale calculated amounts publicly visible. Stop-to-stop fares are hidden if their linked stops no longer exist, and the administrator sees Review needed.
- Creator, last editor, publisher and publication timestamp are stored on terminals, routes, fares and advisories; original database creation/modification timestamps remain automatic. User-supplied actor IDs are overridden. Existing actors that were not recorded historically remain unknown rather than being guessed.
- Fare and assignment history, research evidence, complaints, audit trails and all existing tables are preserved.

## Backend/API/database changes

Existing record endpoints now accept `publication_action: draft | publish | inactive` and `accuracy_confirmed`. Publishing requires boolean confirmation; geography, source, fare and geometry checks still run on the server. The daily UI uses the same create/update endpoints rather than creating another approval API.

New protected endpoints:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET / POST | `/api/admin/transportation-types` | List/create supported categories |
| PUT | `/api/admin/transportation-types/:id` | Rename, describe, activate or deactivate a category |
| GET | `/api/admin/locations/search` | Explicitly submitted address search through a configured geocoder |
| GET | `/api/admin/locations/reverse` | Address/barangay suggestion for a selected location |
| POST | `/api/admin/fares/preview` | Read-only calculation/preview |
| POST | `/api/admin/drivers` | Create an approved driver and optional assignment atomically |
| PUT | `/api/admin/drivers/:id` | Edit essential driver/profile details |
| PATCH | `/api/admin/obstructions/:id/resolve` | Resolve a notice |

`database/migrations/008_municipal_simplification.sql` documents the additive DDL. Existing installations should use:

```powershell
npm run migrate:simplification --prefix server
npm run migrate:simplification --prefix server -- --apply
```

The runner checks columns, creates and validates a complete SQL backup before any change, adds only missing fields/constraints, and checks original record counts. It can be rerun after an interrupted migration. Initial schema imports are for fresh installations only.

Applied additions: provenance columns; terminal publication state; transportation activation; the additional fare types; fare rule/stop relationships; nullable user email for administrator-created drivers. Foreign keys retain referential integrity. No existing verification flags were bulk-updated.

The initial backup/restore check passed for 37 tables, 71 foreign keys and 284 rows. After migration, backup/restore again passed for 37 tables, 85 foreign keys and the same 284 rows, with exact restored row hashes and no orphan references. Operational totals remain 19 terminals, 10 routes, 12 fares and one advisory.

Backups are local and excluded from Git:

- `database/backups/before_simplification_2026-11-26T04-12-31-520Z.sql`
- `database/backups/before_simplification_2026-11-26T04-26-46-324Z.sql`
- Post-change restore verification: `database/backups/naicgo_verified_backup_2026-11-26T04-43-01-811Z.sql`

See [backup/restore verification](backup-restore-verification.json).

## Files modified

Changes were made in the active feature/module implementation. Existing compatibility exports were kept.

- Frontend administration: `client/src/shared/components/admin/ResourceManager.jsx`, new `PublicationConfirmation.jsx`, new `shared/components/ui/SearchSelect.jsx`, new `shared/hooks/usePublicationReview.js`, `shared/layouts/DashboardLayout.jsx`, `app/App.jsx`.
- Terminal workflow: `features/terminals/components/TerminalEditor.jsx`, new `AddressSearch.jsx`, `TerminalLocationPicker.jsx`, `features/terminals/pages/AdminTerminals.jsx`, new `AdminResearch.jsx`, and `features/terminals/utils/terminalForm.js`.
- Routes/fares/advisories: `features/routes/pages/AdminRoutes.jsx`, `features/routes/components/RoutePathEditor.jsx`, `features/fares/pages/AdminFares.jsx`, `features/fares/OfficialFareQuote.jsx`, `features/advisories/pages/AdminObstructions.jsx`, `features/advisories/pages/Advisories.jsx`, `shared/utils/format.js`.
- Driver/user operations: new `features/drivers/components/DriverAccountEditor.jsx`, `features/drivers/pages/AdminDrivers.jsx`, `features/assignments/pages/AdminAssignments.jsx`, `features/dashboard/pages/AdminDashboard.jsx`, `DriverDashboard.jsx`, `features/vehicles/pages/DriverVehicles.jsx`, new `features/vehicles/components/DriverStatusActions.jsx`, new `features/vehicles/pages/AdminAvailability.jsx`, new `features/transport/pages/AdminTransportationTypes.jsx`, `features/users/pages/AdminUsers.jsx`, `features/account/pages/AccountSecurity.jsx`.
- Maps/synchronization: `shared/components/maps/MapView.jsx`, `shared/services/api.js`, `shared/services/dataEvents.js`.
- Server workflows: new `server/src/shared/utils/publication.js`; `modules/terminals/admin-terminals.controller.js`, `terminal-policy.js`, `terminal.validators.js`, `terminal-research.service.js`, `public-terminals.controller.js`, `terminal-events.js`, `research-pipeline.controller.js`; new `geocoding.service.js` and `geocoding.controller.js`.
- Server routes/fares/advisories: `modules/routes/admin-routes.controller.js`, `route.validators.js`, `route.service.js`; `modules/fares/admin-fares.controller.js`, `fare.validators.js`, `fare-publication.js`; `modules/advisories/admin-advisories.controller.js`, `public-advisories.controller.js`, `obstruction.validators.js`.
- Server people/types/assignments: `modules/drivers/admin-drivers.controller.js`, new `driver-account.validators.js`; `modules/assignments/admin-assignments.controller.js`, new `assignment.service.js`; `modules/vehicles/driver-vehicles.controller.js`, `availability.validators.js`, `availability.service.js`; `modules/auth/auth.controller.js`; new `modules/transport/admin-types.controller.js`, `public-transport.controller.js`; `modules/admin/admin-options.controller.js`, `modules/dashboard/public-overview.controller.js`, `routes/admin.routes.js`.
- Database/setup: `database/schema.sql`, `database/naicgo_db.sql`, new migration `008_municipal_simplification.sql`, new `server/src/scripts/migrateSimplification.js`, `server/package.json`, `server/.env.example`.
- Validation/documentation: new `server/tests/simplification.test.js`, `geocoding.test.js`, `fresh-schema.test.js`; `server/tests/fixtures/api-routes.json`, `client/tests/frontend.test.mjs`; new `scripts/check-simplification-ui.cjs`, `docs/system-simplification-ui-results.json`, this report, README and API/setup guidance.

## Testing results

The final machine-readable summary is [system-simplification-verification.json](system-simplification-verification.json).

| Check | Result |
| --- | --- |
| Original baseline backend suite | 100/100 passed after starting the stopped local MySQL service |
| Extended backend suite | 120/120 passed; no failures, cancellations or skipped tests |
| Frontend suite | 10/10 passed, retaining existing checks and extending expected fare options/formatting |
| Frontend lint and production build | Passed; every source module compiled and local imports resolved |
| Source/structure checks | 325 source files and 1,377 local imports checked; backend syntax passed |
| Browser workflows/responsiveness | 48 checks passed, no browser exceptions; evidence in [UI results](system-simplification-ui-results.json) |
| Database backup/restore | Passed before and after migration; exact content parity and foreign keys verified |
| Migration rerun | Zero pending changes; original record totals unchanged |
| Fresh schema | Both initial schema files import successfully into a disposable database with all 37 tables and new foreign keys |

Browser checks exercised real API-backed creation/publication of terminals, manual route drawing/review, fare preview/publication, driver creation with assignment, advisory publication/resolution and driver On Trip reporting. Five editors plus landing/terminal/route/fare/advisory guest pages were checked at 320, 390, 768 and 1440 pixels. Open guest advisories received publication and resolution without a page reload. Mobile and desktop screenshots were inspected visually.

All new database scenarios use uniquely named disposable databases. Foreign keys are real in the new municipal/fresh-schema/browser tests. No security checks or existing backend test assertions were removed. The API catalogue was extended for new endpoints, the fare-options assertion was extended, and the drawing-button text assertion follows the simplified label. Older one-off browser audit scripts target previous labels/layouts and were not claimed as passing; the new browser workflow suite exercises the current daily interface.

## External configuration and remaining limitations

- **Address lookup:** configure `GEOCODING_BASE_URL` with a Nominatim-compatible service and an identifying `GEOCODING_USER_AGENT`. The default is blank: saved-address search, typed addresses and manual map selection work without an external geocoder. Reverse lookup fills empty address/barangay fields and does not overwrite an administrator's text.
- If deliberately using the public Nominatim service, the deployment owner must follow its [usage policy](https://operations.osmfoundation.org/policies/nominatim/): at most one request per second across the application, identification, attribution and caching; no autocomplete or periodic/bulk searches. Requests here are submitted explicitly or triggered by the user's map selection, cached and serialized with at least 1.1 seconds between requests. The in-memory queue/cache cover one API process; multiple instances need shared coordination or a suitable self-hosted/contracted provider.
- **Routing/walking:** `OPENROUTESERVICE_API_KEY` remains server-only. The existing provider suggests driving paths and walking directions; it cannot establish authorized transportation service. Manual map drawing remains usable without its key or when requests fail. No Google key/billing is required.
- **Official tariff setup:** legal tariff terms, service classification, discounts and rounding still need reviewed official evidence in Advanced Research and Verification. The daily distance-fare form selects a verified tariff; it never creates legal rules from guessed defaults. Geometry length is used only after the administrator confirms its route applicability.
- **Category scope:** Bus, Jeepney and Tricycle share one management table/page. Duplicate categories are rejected. Adding unrelated transportation classes requires a separate scope decision and corresponding marker/routing/research support.
- **Assignments:** the existing vehicle-assignment model links a driver to a vehicle, optionally to a route/terminal. An administrator can create an unassigned account and assign it later; a terminal-only assignment without a vehicle is not a separate new model.
- **Evidence/uploads:** existing private complaint/PDF evidence storage remains unchanged. Terminal photographs and general terminal-document uploads were not added; optional text/source references are available, with existing research evidence retained.
- **Alternatives:** advisories select an existing confirmed route; a new alternative can be drawn and confirmed in Routes first. Unreviewed advisory sketches are never displayed as official detours.
- **Administrator provisioning:** the existing server-side administrator creation script remains the provisioning mechanism. The new account form creates drivers only and cannot escalate roles.
- **Synchronization:** current SSE/BroadcastChannel updates cover this API process and browser clients. Horizontally scaled deployments would need shared event delivery. Availability remains timestamped and driver-reported, with no GPS tracking or guaranteed vehicle presence.
- **Unsaved work:** failed submissions retain form data and closing a modified form asks before discarding. Sensitive driver credentials are not written to browser storage; browser-crash recovery was not introduced.

To repeat current browser checks, install Playwright outside the application dependency tree or set `PLAYWRIGHT_MODULE`, start Vite at the configured `UI_BASE_URL`, leave port 5000 available, and run `node scripts/check-simplification-ui.cjs`. The script creates its own temporary API/database and removes them afterward; screenshots/results default to the system temporary directory.

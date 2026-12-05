# NaicGo practical transportation refactor

Development report — 26 November 2026 (Asia/Manila).

## Problems and dependency audit

The active application lives in `client/src/features`, `client/src/shared` and `server/src/modules`. The older `pages`, `controllers`, `components` and `services` paths largely re-export these implementations. The existing stack was retained: React 18, Vite, Tailwind, Express, mysql2/MySQL, and Leaflet/OpenStreetMap.

| Area reviewed | Dependencies and findings |
|---|---|
| Application entry, dashboards and access | React protected routes, server role/status middleware, JWT cookies, driver approval and assignment checks. These protections remain in place. |
| Terminal management | Terminal editor → payload normalizer → validator/controller → terminal/research profiles and vehicle-type links. Mandatory address, publication confirmation and evidence-dependent visibility contradicted the requested workflow. |
| Public directory, homepage and transport filters | Shared terminal visibility SQL drives counts, searches, dropdown eligibility and directions. Research verification, jurisdiction evidence, road classifications and source fields were blocking otherwise usable records. |
| Route management and search | Stops and terminal links, route_paths, route service and fare queries share route visibility. Publication required evidence, reviewed geometry and verified origins; generated paths were hidden from commuters. |
| Fares | Route-linked fare records, history, terminal connections, fare directory and fare-quote endpoint. Normal numeric fares were blocked by source/date/verification requirements. Advanced mathematical tariff calculations remain distinct from entered fares. |
| Maps and directions | Shared MapView used numbered clusters, mixed markers, verification borders and crowded popups. Walking directions required field-confirmed pins and an optional key even though a compatible routing provider already existed. |
| Geocoding and coordinate persistence | Existing submitted Nominatim-compatible searches, rate queue, cache, boundary checks and seven-decimal coordinates were reused. URL/coordinate paste and richer reverse-location fields were missing. |
| Driver and commuter modules | Accounts, complaints/evidence, notifications, vehicles, availability, assignments, update requests, advisories, analytics and audit logs depend on transport IDs. Their role checks and workflows remain intact and are exercised by the existing suite. |
| Seeds, imports and research | Demo generation was already disabled. Fixtures remain confined to disposable test databases. Existing research tools and evidence are retained as optional advanced tools; uncertain records are not deleted or automatically endorsed. |

## Completed improvements

- Terminal registration requires a name, supported vehicle type and exact map pin. Address, barangay, road, landmark, operating hours, association and notes are optional. Naic/Cavite are supplied for in-scope locations; operational status defaults to Active.
- Save Terminal publishes an active administrator-managed record immediately. No accuracy checkbox, evidence upload, source URL, confidence classification, field survey or separate publication approval is needed.
- Terminal and route edits retain authenticated actor metadata, coordinate validation, duplicate checks, foreign keys and audit history. Optional legacy verification fields do not block normal saves or directions.
- Location input accepts latitude/longitude, explicit Google Maps place/query/camera coordinates and OpenStreetMap marker/map coordinates. Actual Google place coordinates take priority over camera coordinates. Reversed/out-of-range pairs and malformed links are rejected; shortened links need to be opened and their coordinates copied.
- Map clicks and draggable pins preserve seven-decimal selected coordinates. Reverse lookup fills available address, barangay, road and landmark details without replacing the selected pin. Manual selection remains available when lookup is unconfigured or unavailable.
- All public terminal maps use separate orange Philippine tricycle, blue Philippine jeepney and maroon bus SVG markers. Multitype terminals display individual icons. Numbered clustering and its package/CSS were removed.
- Nearby icons separate in screen space and reconnect to their original locations with thin display-only lines. The database coordinates are unchanged. Map instances, marker layers, observers and event listeners are cleaned up on navigation.
- Popups contain commuter information and View Details/Get Directions actions. Verification badges, confidence, publication status, internal classifications and raw coordinates are removed from popups.
- Get Directions can request device location and automatically calculate a pedestrian road route. Denied/unavailable location access supports map selection, submitted address/coordinate searches and existing terminal starting points. Provider failures offer retry and external navigation. Location requests never manufacture an origin.
- Existing OSRM driving proposals, restriction-aware tricycle proposals and optional OpenRouteService integration were retained. Valhalla pedestrian routing now also supplies walking directions without an API key. Walking and driving modes are explicitly labelled.
- Route forms suggest names, copy linked terminal coordinates, accept a pinned external destination, automatically generate two-pin geometry and keep both vehicle markers visible. Optional intermediate stops and road corrections remain available. Save Route needs no evidence or operator-confirmation checkbox.
- Generated paths are public suggestions; optional operator confirmation remains separately represented. The system does not claim a suggested driving path is an official service alignment.
- Optional route fare entry writes to the existing fares table in the route transaction. Fare changes appear through the same route, terminal, directory and search sources. Previous fares remain in history. No invented discounts, amounts or schedules are added.
- Moving a terminal updates linked stop coordinates, flags affected geometry for recalculation, clears outdated route distances and invalidates distance-tariff applicability. Outdated paths and travel times are suppressed publicly until regenerated.
- Terminal and route status controls support activation/deactivation. Delete safely archives rather than erasing history. Active dependencies and vehicle assignments are protected by server-side checks.
- Browser QA also found and fixed a crash when terminal records arrived before transportation options.

## Database changes and preservation

`009_practical_transport.sql` and the repeatable `migratePracticalTransport.js` add:

1. `terminals.association_name VARCHAR(150) NULL`.
2. `route_paths.needs_recalculation TINYINT(1) NOT NULL DEFAULT 0`.
3. Wider route distance precision: `routes.distance_km DECIMAL(9,3) NULL`.

The migration was applied locally in two backed-up steps. The fresh-install schema files were updated identically. No tables were reset and no existing transportation record was deleted. Local counts remained **16 terminals, 6 routes, 0 fares**. Both terminal and route inventories contained **zero explicitly marked demo records**.

Validated pre-change backups are in the ignored `database/backups/` directory:

- `practical-transport-2026-11-26T11-32-14-700Z.sql` — 708,792 bytes; SHA-256 `c8dd51b7933c085935a79dc6ea4b78510567fdc01b2ed5ea7921c399d2a7ff5c`.
- `practical-transport-2026-11-26T11-42-23-080Z.sql` — 708,987 bytes; SHA-256 `9796ee6b657d6966060e70a7895dfc97c8d4c36e845d7f83a2fba33d41749988`.

A complete backup/restore verification also passed against a disposable database: **37 tables, 85 foreign keys, 366 rows**, matching counts and row content, with no orphaned references. See `backup-restore-verification.json` and `practical-transport-migration.json`.

Four existing records remain candidates for staff review because of missing coordinates or unresolved legacy visibility/status: Naic Grand Central Terminal, CN TODA Terminal, Pasinaya Homes West Tricycle Terminal and HVR Tricycle Terminal. They were preserved without fabricated evidence. Existing private drafts were not silently republished by the migration; an administrator can edit and save a valid record through the normal workflow.

## API changes

Existing administrator authentication and active-role middleware protect all mutations.

| Endpoint | Current behavior |
|---|---|
| `POST/PUT /api/admin/terminals[/:id]` | Name, supported `vehicle_type_ids`, valid Naic `latitude`/`longitude`; address optional. New saves default to public/Active. Optional explicit draft/inactive compatibility actions remain supported. |
| `POST/PUT /api/admin/routes[/:id]` | Name, `vehicle_type_id`, ordered origin/destination stops. A terminal stop uses `terminal_id`; a destination location uses name and coordinates. Geometry can be generated automatically; evidence/verification is optional. Optional `fare` writes a regular fixed fare atomically. |
| `POST /api/admin/routes/road-preview` | Road geometry, provider distance/duration, labelled suggestion and provider attribution. Missing service estimates are not substituted with fabricated values. |
| `POST /api/terminals/:id/directions` | Valid public terminal coordinates support directions without research verification. Starting coordinates and routing consent are validated; responses use `Cache-Control: no-store`. |
| `GET /api/locations/search` | Public submitted address lookup through the configured geocoder; saved-terminal search remains available independently. |
| `DELETE /api/admin/terminals/:id` | Dependency-checked soft deletion with history retained. |
| `DELETE /api/admin/routes/:id` | Assignment-checked soft deletion with history retained. |
| Public terminal/route/fare queries | Shared usability rules replace research-verification gates. Generated geometry includes `generated`; stale geometry returns `needs_recalculation` with no outdated trace. |

## Verification

Final results: **163/163 backend tests passed; 14/14 frontend tests passed; frontend lint and production build passed; 47/47 browser acceptance checks passed with zero runtime errors**. Source/import verification passed across 356 source files and 1,464 local imports.

Final automated results are recorded in `practical-transport-verification.json` and browser results in `practical-ui/results.json`. Browser fixtures are explicitly synthetic and exist only in a disposable database, which is removed afterward. No test transportation records are inserted into the operational database.

The acceptance harness covers minimal saves for all three types, map clicks and dragging with exact persisted coordinates, two visible route pins, fare creation, overlapping multitype markers, transportation filters, repeated zooming through maximum zoom, compact popups, denied and granted geolocation, manual terminal starting points, routing outages, responsive layouts at 320/390/768/1440 pixels, and browser runtime errors. Screenshots in `practical-ui/` are test fixtures, not evidence of real transportation services.

Live provider smoke checks used existing **Naic Town Plaza → Naic Baby Bus Terminal** coordinates. OSRM returned 23 geometry points, 0.8667 km and 56.6 seconds driving; Valhalla returned 23 geometry points, 0.868 km and 615.691 seconds walking. These are provider estimates from that request, not published route services or fare evidence. See `practical-live-routing.json`.

## Environment, limits and running

Keep database credentials and a strong `JWT_SECRET` in `server/.env`. Set `CLIENT_ORIGIN` for the actual frontend. All in-app maps use Leaflet/OpenStreetMap; no Google API key is required.

- `OSRM_BASE_URL`: compatible driving router.
- `VALHALLA_BASE_URL`: pedestrian routing and restriction-aware tricycle suggestions.
- `OPENROUTESERVICE_API_KEY`: optional alternative, server-only.
- `GEOCODING_BASE_URL`: Nominatim-compatible service for address and reverse lookup. It remains deliberately unconfigured unless the operator chooses a service. Saved-terminal search, coordinate/URL paste and manual map pins work without it.
- `GEOCODING_USER_AGENT` and `ROUTING_CLIENT_ID`: identify the deployment; configure a real contact where required.

External requests are serialized, bounded, timed out and cached where appropriate. Searches are submitted rather than public-Nominatim autocomplete. Public routing demos have an application allowance and no guaranteed availability. Production should configure dedicated routing/geocoding endpoints; multiple processes need a shared limiter/cache appropriate to the provider agreement. The [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) requires at most one request per second across an application, identification, caching and attribution, and prohibits autocomplete. The [OSRM API documentation](https://project-osrm.org/docs/v5.24.0/api/) defines longitude/latitude ordering and profile-specific routing behavior.

Routing depends on current OpenStreetMap road coverage and provider availability. A small-motor-vehicle model cannot certify all local tricycle access rules; generated paths remain suggestions. HTTPS or localhost is needed for browser geolocation. Unknown fares and schedules remain unavailable. Legacy research candidates still need staff to identify the actual boarding location; this refactor does not invent one.

For this existing installation, from the project root:

```powershell
npm.cmd install --prefix server
npm.cmd install --prefix client
npm.cmd run migrate:practical-transport --prefix server -- --apply
npm.cmd run dev --prefix server
# In a second terminal:
npm.cmd run dev --prefix client
```

Open the Vite address printed in the terminal (normally `http://localhost:5173`); the API defaults to port 5000. The migration creates a validated backup before any missing DDL and is safe to repeat. Older installations must first have migrations 001–008; fresh installations use the updated initial schema once. Do not reimport it over a live database.

Checks:

```powershell
npm.cmd test --prefix server
npm.cmd run verify:build --prefix client
npm.cmd run test:backup-restore --prefix server
```

Browser harness: `node scripts/check-practical-ui.cjs` with a running frontend at `UI_BASE_URL` (defaults to port 5174 for this verification run). It uses the existing Playwright installation under the temporary `naicgo-ui-check` tool directory and headless Edge; this tooling prerequisite is separate from application runtime dependencies. Live smoke check: `node scripts/check-live-practical-routing.cjs`.

## Files created and modified

The file manifest in `practical-transport-files.json` lists every implementation, schema, test and documentation file touched for this request. Main areas:

- Terminal and route policies, validators, controllers and shared publication utilities.
- Terminal/route/fare linkage, public queries, direction services and provider metric validation.
- Terminal editor, route editor, shared maps, custom vehicle icons, coordinate/URL parser and public commuter pages.
- Safe deletion UI, status actions, API fixture, integration tests and browser acceptance harness.
- Both initial schema files, migration 009, repeatable migration command, package lock/dependency cleanup, environment examples and setup/API documentation.

Existing unrelated workspace edits were retained. No commit, deployment or database reset was performed.

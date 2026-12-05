# NaicGo — Complete Terminal, Route, and Mapping System Refactoring Report

Date: 2026-11-26

---

## 1. Identified Problems

During the full-stack audit of the frontend (`client/`), backend (`server/`), and MariaDB/MySQL database (`naicgo_db`), the following remaining defects and friction points were identified after the earlier practical-transport simplification (`009_practical_transport.sql`):

1. **Automatic Reverse Geocoding & Address Search Disabled in Local Environment**:
   - `GEOCODING_BASE_URL` was omitted from `server/.env`, causing `geocoding_available` to evaluate to `false` across `/api/admin/options` and `/api/terminals/:id`.
   - Clicking or dragging the interactive map pin in `TerminalEditor` could not auto-populate road/street name, barangay, municipality, province, or nearby landmark.
   - `TerminalEditor` overwrote existing `barangay`, `road_name`, and `landmark` with empty strings when reverse geocoding returned partial fields, and hid those auto-populated location fields inside a collapsed `<details>` block.
2. **Walking-Only Terminal Directions Without Travel-Mode Distinction**:
   - `TerminalDirections` and `directions.service.js` only supported a single pedestrian profile and lacked a vehicle/driving option or OSRM fallback for driving directions.
   - The starting-point marker in `WalkingDirectionsMap` was a non-draggable circle marker.
3. **Map Marker Silhouettes and Popup Presentation**:
   - `MapView.jsx` displayed raw lowercase vehicle strings (`tricycle`, `jeepney`, `bus`) as plain text instead of color-coded badges, and rendered both `View Details` and `Get Directions` with identical solid maroon styling.
   - Vehicle pin SVG silhouettes lacked drop shadow contrast against bright OpenStreetMap tiles.
4. **Admin Route Management Gaps**:
   - `Preview Route` in `AdminRoutes.jsx` opened the full edit form identically to `Edit`.
   - There was no row-level **Regenerate Route** action, and `GET /api/admin/routes` did not expose `route_paths.needs_recalculation` to highlight routes whose linked terminal pin moved.
   - The Destination search field in `RouteForm` did not directly parse pasted coordinates or Google Maps / OpenStreetMap URLs.
   - Origin and destination vehicle pins in `RoutePathEditor.jsx` lacked permanent role tooltips (`Origin` / `Destination`).
5. **Public Commuter UI & Search Polish**:
   - `TransportCategory.jsx` retained an empty leftover `Verified` column header and empty `<td>` cell in the Fares table.
   - `RouteDetail.jsx` rendered a stray trailing ` · ` in fare metadata and displayed `<OfficialFareQuote>` ("Fare information unavailable.") directly above actual published route fares.
   - `Landing.jsx` terminal cards omitted destinations and published fares; `Terminals.jsx` `View on Map` navigated away instead of switching to the directory's interactive map focused on that terminal.
   - Route search (`route.service.js`) did not match against `terminals.address`, so searching by municipality (`Naic`, `Cavite`) could miss routes whose stop names omitted the municipality name.

---

## 2. Completed Improvements

1. **Enabled Nominatim Geocoding & Improved Location Picker UX**:
   - Configured `GEOCODING_BASE_URL` and `GEOCODING_USER_AGENT` in `server/.env` (keeping `geocoding.service.js` strict when unconfigured in tests).
   - Updated `TerminalEditor.jsx` to show a visible **Location Details (auto-populated from pin, editable)** panel immediately beneath the interactive map picker displaying coordinates, editable Barangay, Road/Street, Nearby Landmark, and Municipality/Province (`Naic, Cavite`), preserving non-empty fields on partial reverse geocoding and immediately applying metadata from search selections.
2. **Added Walking & Driving Direction Profiles with Draggable Start Pin**:
   - Extended `directions.validators.js`, `directions.service.js`, and `public-terminals.controller.js` to support `profile: 'walking' | 'driving'` (default `'walking'`), routing walking through OpenRouteService `foot-walking` → Valhalla `pedestrian`, and driving through OpenRouteService `driving-car` → Valhalla `auto` → OSRM `driving`.
   - Added a **Walking / Vehicle / Driving** mode toggle to `TerminalDirections.jsx`, synchronized the external Google Maps navigation link mode, and upgraded `WalkingDirectionsMap.jsx` with a draggable green starting-point pin and distinct polyline styling (`#25845a` walking, `#800020` driving).
3. **Refined Vehicle Map Markers & Compact Commuter Popups**:
   - Updated `vehicleIcons.js` with refined Philippine tricycle (orange `#e87918`), jeepney (blue `#2563eb`), and bus (maroon `#800020`) pin silhouettes with drop shadows and exported `TRANSPORT_LABELS`.
   - Updated `MapView.jsx` popups with a clean header row, color-coded transportation pill badge, compact detail lines, secondary outlined `View Details` button, and primary maroon `Get Directions` button. Individual vehicle pins remain visible at every zoom level with zero numbered marker clustering.
4. **Completed Admin Route Management Actions & Map Clarity**:
   - Exposed `needs_recalculation` in `GET /api/admin/routes` (`admin-routes.controller.js`).
   - Added a dedicated `RoutePreviewModal` in `AdminRoutes.jsx` displaying the interactive route map, stops, distance, duration, and fare without opening the edit modal.
   - Added a row-level **Regenerate Route** button (`RegenerateRouteButton`) and a `Recalculate route` warning badge for routes flagged after a terminal pin move.
   - Enabled coordinate and Google Maps / OSM URL pasting in `RouteForm`'s Destination search (`parseLocationInput`), added permanent `Origin` and `Destination` tooltips in `RoutePathEditor.jsx`, and explicitly labeled the road-route confirmation checkbox as optional.
5. **Polished Public Commuter Views & Municipality Route Search**:
   - Updated `route.service.js` to include `t.address AS terminal_address` in route stops and match against `terminal_address` in `locate()`, enabling municipality-level searches (e.g., `from=Naic`).
   - Removed the leftover `Verified` column from `TransportCategory.jsx`.
   - Fixed the stray ` · ` separator in `RouteDetail.jsx` and placed `<OfficialFareQuote>` in a collapsible tariff calculator when published fares already exist.
   - Added destination and fare summaries to `Landing.jsx` terminal cards and wired `Terminals.jsx` `View on Map` to focus the selected terminal directly on the directory's interactive map.

---

## 3. Files Created and Modified

### Modified Files
- `server/.env` — Configured `GEOCODING_BASE_URL`, `GEOCODING_USER_AGENT`, and `ROUTING_CLIENT_ID` alongside existing OSRM and Valhalla endpoints.
- `server/src/modules/terminals/directions.validators.js` — Added optional `profile` (`walking` | `driving`) validation.
- `server/src/modules/terminals/directions.service.js` — Added `driving` travel profile support (ORS `driving-car`, Valhalla `auto`, OSRM driving fallback) alongside pedestrian `walking` routing.
- `server/src/modules/terminals/public-terminals.controller.js` — Added `driving_directions_available` to terminal detail responses.
- `server/src/modules/routes/admin-routes.controller.js` — Added `needs_recalculation` to `GET /api/admin/routes`.
- `server/src/modules/routes/route.service.js` — Included `terminal_address` in route stop lookup and search matching.
- `client/src/features/terminals/utils/vehicleIcons.js` — Refined SVG silhouettes, added drop shadow and `TRANSPORT_LABELS`.
- `client/src/shared/components/maps/MapView.jsx` — Upgraded popup header, colored vehicle badge, and secondary/primary action buttons.
- `client/src/features/terminals/components/TerminalEditor.jsx` — Added visible auto-populated Location Details panel, non-destructive partial reverse geocoding, and search metadata pass-through.
- `client/src/features/terminals/components/TerminalDirections.jsx` — Added Walking / Vehicle / Driving profile switcher and mode-aware labels/links.
- `client/src/features/terminals/components/WalkingDirectionsMap.jsx` — Made starting-point pin draggable and added profile-aware route color.
- `client/src/features/routes/components/RoutePathEditor.jsx` — Added permanent `Origin` / `Destination` marker tooltips and labeled confirmation checkbox as optional.
- `client/src/features/routes/pages/AdminRoutes.jsx` — Added `RoutePreviewModal`, `RegenerateRouteButton`, `Recalculate route` badge, and destination URL/coordinate paste parsing.
- `client/src/features/transport/pages/TransportCategory.jsx` — Removed leftover empty `Verified` table column.
- `client/src/features/routes/pages/RouteDetail.jsx` — Fixed trailing separator and folded tariff quote under a collapsible disclosure when published fares exist.
- `client/src/features/home/pages/Landing.jsx` — Added destination and fare info to `TerminalCard`.
- `client/src/features/terminals/pages/Terminals.jsx` — Wired `View on Map` to switch directly to the map focused on the selected terminal.
- `server/tests/directions.test.js` — Added tests for driving profile routing, OSRM driving fallback, and invalid profile rejection.
- `server/tests/practical-transport.test.js` — Added tests for `needs_recalculation` in `GET /api/admin/routes` and municipality route search (`from=Naic`).
- `client/tests/frontend.test.mjs` — Added tests for vehicle pin markup/labels, directions profile toggle, and admin route preview/regeneration UI.

### Created Files
- `docs/refactoring-report.md` — This final development report.

---

## 4. Unnecessary Features Removed

- Removed the leftover empty `Verified` column from the public `TransportCategory` fares table.
- Removed the redundant contradictory `"Fare information unavailable."` tariff quote block from displaying directly above valid published fares on `RouteDetail` (folded into an optional stop-to-stop/discount calculator).
- Removed the requirement to open a collapsed `<details>` panel just to inspect or edit auto-populated Barangay, Road/Street, and Nearby Landmark fields after dropping a terminal pin.
- Confirmed that mandatory verification documents, supporting URLs, publication approval gates, numbered marker clustering, and demo/placeholder transport records (`0` demo rows in `terminals`, `routes`, and `road_obstruction_reports`) remain absent from operational workflows.

---

## 5. Database Migrations Performed

- Verified that all migrations `001` through `009_practical_transport.sql` are already applied on `naicgo_db` (37 tables, 85 foreign keys, 415 rows).
- No destructive schema changes or data deletions were required.
- Verified UTF-8 integrity across all 16 terminals and 6 routes (valid `utf8mb4` encoding; zero demo records).
- Executed full automated backup and clean-schema restore verification:
  - Backup file: `database/backups/naicgo_verified_backup_2026-11-26T13-28-57-828Z.sql` (722,679 bytes, SHA-256 `77936b11bcdad401f1866cda09aedc1ed80a8a08db61990cfb99d05d481cbac8`, 37 tables, 85 foreign keys, 415 rows verified).

---

## 6. Mapping and Routing Improvements

- **Individual Vehicle Markers**: Recognizable custom SVG pins for Tricycle (`#e87918` orange), Jeepney (`#2563eb` blue), and Bus (`#800020` maroon) with spiral screen-space separation (`separate()`) and zero numbered clusters.
- **Compact Popups**: Color-coded vehicle badge, concise address/landmark/destination/fare details, and distinct `View Details` + `Get Directions` buttons that stay within mobile and desktop viewports.
- **Interactive Location Picker**: Supports terminal/address/landmark search (saved + Nominatim), coordinate paste (`lat, lng`), Google Maps URL paste (prioritizing `!3d`/`!4d` place coordinates over camera `@lat,lng`), OpenStreetMap URL paste (`mlat`/`mlon`), click-to-place, draggable marker, and automatic reverse population of road, barangay, landmark, municipality, and province without drifting saved pin coordinates.
- **Automatic Road Directions & Route Generation**:
  - Terminal directions support both **Walking** (ORS `foot-walking` / Valhalla `pedestrian`) and **Vehicle / Driving** (ORS `driving-car` / Valhalla `auto` / OSRM `driving`) with turn-by-turn steps, draggable start pin, and external navigation fallback.
  - Admin routes automatically generate road-following geometry from Origin and Destination pins (Valhalla `motor_scooter` with highway/toll/ferry exclusions for tricycles; OSRM driving for jeepneys and buses), flag `needs_recalculation` when a linked terminal moves, and provide one-click **Preview Route** and **Regenerate Route** actions.

---

## 7. API Changes

No Express route paths, HTTP methods, mount orders, or controller handler names were added or removed (`server/tests/structure.test.js` matches `server/tests/fixtures/api-routes.json` 100%). Backwards-compatible payload enhancements:

- `POST /api/terminals/:id/directions`:
  - Accepts optional `profile` (`'walking'` | `'driving'`, defaults to `'walking'`).
  - Returns `profile`, `distance_metres`, `duration_seconds`, `path`, `steps`, `attribution`, and `destination`.
- `GET /api/terminals/:id`:
  - Now includes `driving_directions_available` alongside `walking_directions_available` and `geocoding_available`.
- `GET /api/admin/routes`:
  - Each route object now includes boolean `needs_recalculation` derived from `route_paths.needs_recalculation`.
- `GET /api/routes`:
  - `from` and `to` search now also match `terminals.address`, enabling municipality-level searches (e.g., `from=Naic`).

---

## 8. Test Results

All automated checks were executed directly against the updated codebase and live `naicgo_db`:

| Suite | Command | Result |
| --- | --- | --- |
| Structure & import check | `node scripts/check-structure.cjs` | **PASS** — 356 source files, 1,469 local imports, backend syntax OK |
| Frontend lint | `cd client; npm.cmd run lint` | **PASS** — 184 JS/JSX modules, 913 local imports, 0 errors |
| Frontend unit tests | `cd client; npm.cmd test` | **PASS** — 15/15 tests passing |
| Frontend production build | `cd client; npm.cmd run build` | **PASS** — 1,770 modules built in 28.70s |
| Backend automated test suite | `cd server; npm.cmd test` | **PASS** — 164/164 tests passing (0 failed, 0 skipped) |
| Database backup & restore | `cd server; npm.cmd run test:backup-restore` | **PASS** — 37 tables, 85 foreign keys, 415 rows verified |
| Live API smoke probe | `GET /api/health`, `/api/terminals?map=1`, `/api/terminals/1`, `/api/routes?from=Naic`, `/api/fares` | **PASS** — all HTTP 200; 13 published terminals, 6 routes matched for Naic, 5 published fares, `geocoding_available: true`, `walking_directions_available: true`, `driving_directions_available: true` |

---

## 9. Remaining Limitations

1. **Three Legacy Non-Published Terminals in `naicgo_db`**:
   - ID 26 `CN TODA Terminal` (`status='active'`, `publication_state='draft'`, `latitude=NULL`, `longitude=NULL`) — lacks verified map coordinates, so it remains hidden from the public map until an administrator places its pin.
   - ID 29 `Pasinaya Homes West Tricycle Terminal` (`status='unknown'`, `publication_state=NULL`) and ID 33 `Timalan` (`status='inactive'`, `publication_state='draft'`) — preserved intact without fabricating publication status or deleting records.
2. **Public Routing & Geocoding Demo Servers**:
   - Local development uses public OpenStreetMap/Nominatim, OSRM (`router.project-osrm.org`), and Valhalla (`valhalla1.openstreetmap.de`) endpoints, which are rate-limited and have no production SLA. Production deployments should configure dedicated/self-hosted instances or an `OPENROUTESERVICE_API_KEY`.
3. **Shortened Google Maps Links**:
   - Shortened `maps.app.goo.gl` URLs do not contain raw coordinates in the URL string and require opening the link to copy the full URL or coordinates (deliberately not followed automatically to avoid SSRF risks).
4. **SMTP Email Delivery**:
   - `SMTP_HOST` is blank in local `server/.env`, so verification and password-reset links log to the development server console until SMTP credentials are supplied.

---

## 10. Required Environment Configuration

### Backend (`server/.env`)
```env
NODE_ENV=development
PORT=5000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=naicgo_db
DB_USER=root
DB_PASSWORD=
JWT_SECRET=<generate-long-random-secret>
JWT_EXPIRES_IN=8h
CLIENT_ORIGIN=http://localhost:5173
OSRM_BASE_URL=https://router.project-osrm.org
VALHALLA_BASE_URL=https://valhalla1.openstreetmap.de
ROUTING_CLIENT_ID=naicgo-local-development
GEOCODING_BASE_URL=https://nominatim.openstreetmap.org
GEOCODING_USER_AGENT="NaicGo municipal transportation guide (naicgo-local)"
# Optional:
OPENROUTESERVICE_API_KEY=
SMTP_HOST=
```

### Frontend (`client/.env`)
```env
VITE_API_BASE_URL=http://localhost:5000/api
```
*(No paid Google Maps API key is required; OpenStreetMap + Leaflet is the primary map engine.)*

---

## 11. Instructions for Running the Updated System

1. **Ensure MySQL / MariaDB is running** (e.g., via XAMPP) with `naicgo_db` available on `127.0.0.1:3306`.
2. **Start the backend API server**:
   ```powershell
   cd c:\projects\naicgo\server
   npm run dev
   ```
   The API listens on `http://localhost:5000` (health check: `http://localhost:5000/api/health`).
3. **Start the frontend web application** (in a second terminal):
   ```powershell
   cd c:\projects\naicgo\client
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.
4. **Run automated verification suites anytime**:
   ```powershell
   cd c:\projects\naicgo
   node scripts/check-structure.cjs
   cd server; npm test; npm run test:backup-restore
   cd ..\client; npm run lint; npm test; npm run build
   ```

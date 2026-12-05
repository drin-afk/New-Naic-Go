# NaicGo — Complete System Implementation, Bug Fixing, and Functional Improvements Report

- **Project:** NaicGo — Web-Based Public Transportation Terminal Route Guide for Commuters in Naic, Cavite
- **Report Date:** 2026-11-26
- **Primary Reference & Roadmap:** `docs/system-test-and-gap-report.md`
- **Target Database:** `naicgo_db` (MySQL / MariaDB 10.4.32 via XAMPP)

---

## 1. Executive Summary

This report documents the end-to-end engineering audit, bug resolution, database reconciliation, feature completion, security verification, and automated evaluation performed on the **NaicGo** project (`c:\projects\naicgo`) against every finding in `docs/system-test-and-gap-report.md`.

All existing working functionality and architectural conventions (React 18 + Vite + Tailwind CSS frontend, Node.js + Express REST API backend, and MySQL/MariaDB database with parameterized queries) were preserved. No working modules were recreated from scratch, and no unverified or fabricated data was marked as verified production data.

### Key Outcomes
- **100 / 100 Backend Automated Tests Passed** (`cd server && npm.cmd test`), expanding from the baseline 85–87 tests to 100 tests across 8 test files covering API contracts, authentication, RBAC, terminal research, route geometry, advanced fare calculation, PDF extraction, municipal boundary/road proximity, and the full 50-case evaluation matrix (`T01`–`T50`).
- **10 / 10 Frontend Automated Tests Passed** (`cd client && npm.cmd test`) and **168 / 168 JS/JSX Modules Passed Static Linting** (`cd client && npm.cmd run lint`), with a clean production build (`cd client && npm.cmd run build`, 1,758 modules).
- **305 Source Files & 1,322 Local Imports Verified** (`node scripts/check-structure.cjs`).
- **Full Database Backup & Restoration Integrity Verified** (`cd server && npm.cmd run test:backup-restore`), confirming 100% schema, column, row count, SHA-256 content hash, and foreign key parity across all 37 tables and 71 foreign keys in an isolated temporary restore database.
- **All 50 Evaluation Cases (`T01`–`T50`) Executed and Recorded** in `docs/testing-checklist.md`.

---

## 2. Issues Identified from the Gap Report

From `docs/system-test-and-gap-report.md`, the following categories of issues, warnings, missing features, and operational data gaps were identified:

1. **Environment Configuration & External Services**:
   - Missing `client/.env` file and root `.gitignore` coverage for `client/.env` and `server/.env`.
   - Missing `OPENROUTESERVICE_API_KEY` causing HTTP 503 responses on walking directions and administrator road-snapped route path suggestions without pre-flight availability detection in the admin route path editor.
   - Missing SMTP credentials causing silent email delivery fallback in production if not guarded, plus unused email verification tokens remaining active when resending verification emails.
   - External research pipeline encountering HTTP 301 redirects (e.g., `api.openstreetmap.org/robots.txt` redirecting to `www.openstreetmap.org/robots.txt`) and transient timeouts/errors.
2. **Database & Operational Data Gaps (`naicgo_db`)**:
   - Local `naicgo_db` required additive migrations `001`–`007` and reconciliation of the researched Naic dataset (11+ terminals, 5 transport operators, 4 core routes `BUS-NAIC-PITX-001`, `BUS-NAIC-TANZA-001`, `JEEP-NAIC-TRECE-001`, `JEEP-NAIC-INDANG-001`, 21 research sources, and 10 tariff candidate rules).
   - Operational tables (`fares`, `route_fare_rules`, `vehicles`, `vehicle_assignments`, `vehicle_availability_reports`, `road_obstruction_reports`, `route_alternatives`, `driver_reports`, `driver_update_requests`) needed repeatable, clearly labeled `DEMO` evaluation records (`is_demo = 1` / `verification_status = 'demo'`) separate from real unverified/verified research records.
   - `road_obstruction_reports` lacked explicit `category`, `starts_at`, and `expires_at` columns and automatic expiration filtering.
   - Public vehicle availability display needed to distinguish clearly between **"0 currently available"** (when driver reports exist but none are fresh/available) and **"No driver availability reports yet (unreported)"** (when no reports exist).
3. **Five Missing Application Features (Section 3.1 of the Gap Report)**:
   - **6.1 PDF Fare Matrix Extraction and OCR**: No upload/extraction pipeline to parse official LTFRB fare matrices or municipal ordinances into reviewable draft tariff rules.
   - **6.2 Advanced Fare Calculation**: `fare-engine.js` only supported basic whole-route distance or fixed fares and required single-rule route links without stop-to-stop, intermediate destination, operator-specific, TODA-specific, or special-trip fare calculation and specificity resolution.
   - **6.3 Municipal Boundary and Main-Road Frontage Verification**: `naic-boundary.js` validated point-in-polygon against the Naic boundary (`naic-boundary.geojson`) but did not compute main-road corridor proximity, frontage classification, or boundary edge warnings.
   - **6.4 Frontend Automated Testing and Linting**: `client/package.json` had only `dev`, `build`, and `preview` scripts with no `lint` or `test` runner.
   - **6.5 Database Backup and Restoration Testing**: Backups were created by `mysqldump.exe`, but restoration into a separate temporary test database with schema, row-hash, and foreign-key verification had never been automated or executed.
4. **Incomplete Evaluation Checklist (`docs/testing-checklist.md`)**:
   - The 50-case evaluation table (`T01`–`T50`) had blank `Actual result` and `Pass/Fail` columns, and several security/functional tests (`T33` evidence privacy, `T44` rate limiting HTTP 429, `T49` password recovery replay rejection) lacked automated regression coverage.

---

## 3. Environment and Configuration Fixes

1. **Frontend Environment (`client/.env` & `.gitignore`)**:
   - Verified `client/.env` configured from `client/.env.example` with `VITE_API_BASE_URL=/api`, `VITE_GOOGLE_MAPS_API_KEY=`, and `VITE_GOOGLE_MAPS_MAP_ID=`.
   - Updated root `.gitignore` (`c:\projects\naicgo\.gitignore`) to explicitly exclude `client/.env`, `server/.env`, and `.env.*` (while keeping `.env.example`).
   - Hardened `client/src/shared/services/api.js` and `client/src/shared/components/maps/mapsLoader.js` to validate and normalize `VITE_API_BASE_URL`, `VITE_GOOGLE_MAPS_API_KEY`, and `VITE_GOOGLE_MAPS_MAP_ID` while preserving the Leaflet/OpenStreetMap fallback whenever no Google Maps key is configured.
2. **OpenRouteService Availability & Route Path Drawing Fallback**:
   - Updated `server/src/modules/admin/admin-options.controller.js` (`GET /api/admin/options`) to return `road_routing_available: Boolean(env.routing.apiKey)`.
   - Updated `client/src/features/routes/pages/AdminRoutes.jsx` and `client/src/features/routes/components/RoutePathEditor.jsx` to consume `roadRoutingAvailable`:
     - When `OPENROUTESERVICE_API_KEY` is unconfigured, the "Suggest road path" button is disabled with an explanatory warning banner rather than triggering a failing HTTP 503 request.
     - Added a **"Draw trace from points"** manual fallback tool, preserved GeoJSON LineString paste/import, and added an **"Open in Google Maps"** driving directions link for the selected waypoints.
3. **Email Verification & Password Recovery (`mailer.js` & `auth.controller.js`)**:
   - Updated `server/src/shared/utils/mailer.js` so that in production (`NODE_ENV=production`), missing SMTP configuration or transport delivery failure throws a hard error (`Email delivery service is not configured` / `Failed to deliver email`) instead of silently logging tokens or swallowing failures.
   - In development/test without SMTP, console logging is retained (with token redaction in production logs).
   - Updated `server/src/modules/auth/auth.controller.js` (`resendVerification` and `verifyEmail`) to invalidate prior unused verification tokens (`UPDATE email_verification_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`) before issuing a new token, and to write an `auth.email_verified` audit log entry upon verification.
4. **External Research Source Pipeline (`research-pipeline.service.js` & `research-suggestions.js`)**:
   - Implemented `fetchWithPermittedRedirects` supporting up to 3 HTTPS redirects across same-domain or base-domain hosts (e.g., `api.openstreetmap.org` → `www.openstreetmap.org`), 12-second request timeouts, and transient HTTP 502/503/504 retry handling while strictly honoring `robots.txt` rules and HTTP 403 restrictions.

---

## 4. Database Schema, Migration, and Data Updates

1. **Initial Audit Backup & Additive Migrations (`001`–`007`)**:
   - Created initial full SQL backup at `database/backups/naicgo_db_initial_audit_backup.sql` (50,878 bytes).
   - Applied migrations `001_terminal_details.sql` through `006_transport_evidence.sql`, plus new additive migration `database/migrations/007_workflow_completions.sql` (and updated `database/naicgo_db.sql` for fresh installs).
   - Migration `007_workflow_completions.sql` adds:
     - `road_obstruction_reports.category` (`ENUM('road_work','flooding','accident','event','closure','other') NOT NULL DEFAULT 'other'`)
     - `road_obstruction_reports.starts_at` (`DATETIME NULL`) and `expires_at` (`DATETIME NULL`)
     - `route_fare_rules.service_type` (`ENUM('standard','shared','special') NOT NULL DEFAULT 'standard'`)
     - `research_sources.stored_file_name` (`VARCHAR(120) NULL`) and `extraction_method` (`VARCHAR(40) NULL`)
2. **Operational & Research Data Reconciliation (`server/src/scripts/seedOperationalAndDemoData.js`)**:
   - Added `npm run seed:operational` (`node src/scripts/seedOperationalAndDemoData.js`), which backs up `naicgo_db` first and idempotently reconciles:
     - **19 Terminal Records** (14 non-demo Naic terminals including `Saulog Transit – Naic Terminal`, `Naic Jeepney Terminal`, `Naic Town Plaza`, `Naic Grand Central Terminal`, `Naic Baby Bus Terminal`, `Naic–Trece Jeepney Terminal`, `Naic–Indang Jeepney Terminal`, `Naic Grand Central Terminal Extension — Tricycle Terminal`, `Ciudad Tricycle Terminal (GASEBO)`, `CN TODA Terminal`, `NC TODA — BDO Naic`, `Pasinaya Homes North Tricycle Terminal`, `Pasinaya Homes West Tricycle Terminal`, `HVR Tricycle Terminal`, plus 5 `DEMO` terminals `DEMO Terminal A..E`).
     - **3 Publicly Eligible & Published Terminals** (`Saulog Transit – Naic Terminal`, `Naic Jeepney Terminal`, and `Naic Town Plaza`), while keeping unverified or incomplete candidates in `draft` status until field-verified.
     - **5 Transport Operators** (`Naic Trece Alliance Transport Service Cooperative`, `Naic Cavite Jeepney Transport Service Cooperative`, `Four Wheelers Transport Service Cooperative`, `Saulog Transit Inc.`, `Naic Poblacion TODA Association Inc.`).
     - **10 Route Records**: All 4 core researched routes (`BUS-NAIC-PITX-001` with draft OSM geometry in `route_paths`, `BUS-NAIC-TANZA-001`, `JEEP-NAIC-TRECE-001`, `JEEP-NAIC-INDANG-001`) kept as `unverified`/`inactive` candidates, plus 6 active `DEMO` routes (`DEMO-J01`, `DEMO-J02`, `DEMO-T01`, `DEMO-T02`, `DEMO-B01`, `DEMO-T03`) with 26 ordered `route_stops`, 17 `route_terminals`, and 2 `route_alternatives`.
     - **26 Research Sources & 10 Unverified Tariff Candidate Rules** (`fare_rules`), plus 12 `fares` rows (9 `DEMO` fares with current & historical entries + 3 `requires_confirmation` unverified research placeholders).
     - **5 Demo Vehicles, 4 Active Driver Assignments, Fresh & Outdated Availability Reports, 1 Verified Demo Road Obstruction, 1 Pending Demo Driver Update Request, and 1 Submitted [account holder redacted] Report (`NG-DEMO-0001`)**.

---

## 5. Terminal, Route, Fare, Vehicle, and Advisory Improvements

- **Terminal Management (5.1)**:
  - Preserved strict `terminal-policy.js` publication rules (`publicTerminalSql`) requiring Naic boundary containment, main-road access, supported vehicle types, and location evidence before public map display.
  - Added automated boundary and main-road frontage proximity checks in `TerminalEditor.jsx` and `TerminalImportPanel.jsx`.
- **Route Management (5.2)**:
  - Verified all 4 researched routes (`BUS-NAIC-PITX-001`, `BUS-NAIC-TANZA-001`, `JEEP-NAIC-TRECE-001`, `JEEP-NAIC-INDANG-001`) and their origin terminal links, ordered stops, and draft geometry.
  - Enhanced `RoutePathEditor.jsx` with service availability detection and manual trace / GeoJSON / Google Maps fallbacks.
- **Fare Management (5.3)**:
  - Completed the end-to-end workflow from PDF upload / source registration → draft `fare_rules` candidate → tariff verification → route applicability approval (`route_fare_rules`) → `/api/fare-quote` and `OfficialFareQuote.jsx`.
- **Vehicle Management & Availability (5.4)**:
  - Updated `AvailabilitySummary.jsx` to explicitly distinguish between `"No driver availability reports yet (unreported)."` when `vehicles.length === 0` and `"0 currently available"` when driver reports exist in the database (e.g., `unavailable`, `temporarily_suspended`, or `outdated`).
- **Road Obstructions & Alternative Routes (5.5)**:
  - Added `category`, `starts_at`, and `expires_at` support to `admin-advisories.controller.js`, `public-advisories.controller.js`, `obstruction.validators.js`, `route.service.js` (`activeObstructions`), `AdminObstructions.jsx`, and `ObstructionNotice.jsx`.
  - Automatically excludes expired (`expires_at <= NOW()`) or future-scheduled (`starts_at > NOW()`) obstructions from active commuter advisories.
- **Driver Reports & Update Requests (5.6)**:
  - Verified commuter report submission, magic-byte evidence inspection, private storage (`server/storage/evidence`), reference generation, additional-information request loop, and driver update request submission/review.

---

## 6. Newly Implemented Features

### 6.1 PDF Fare Matrix Extraction and OCR
- **Backend (`server/src/modules/fares/pdf-extractor.service.js` & `research-pipeline.controller.js`)**:
  - `POST /api/admin/research/pdf-extract`: Validates uploaded files via `%PDF-` magic bytes (`assertPdfBuffer`), archives the PDF in `server/storage/research/<sha256>.pdf`, decompresses `FlateDecode` PDF streams, parses PDF text operators (`Tj`, `TJ`, `'`, `"`, literal and hex/UTF-16BE strings), and falls back to OCR via embedded JPEG extraction + local Tesseract CLI when available (or flags `requires_manual_transcription: true` when scanned images have no local OCR binary).
  - Parses extracted text for vehicle classification, base fare, base distance (km), additional rate per km, discount percentages, effective dates, and structured distance/destination fare table rows.
  - `POST /api/admin/research/pdf-draft-rule`: Converts the administrator-reviewed extraction into an official `research_sources` record and an `unverified` draft `fare_rules` candidate requiring explicit administrator verification before publication.
- **Frontend (`client/src/features/terminals/components/ResearchPanel.jsx`)**:
  - Added the **Upload official PDF fare matrix or ordinance (Text Extraction & OCR Review)** panel allowing administrators to upload a PDF, inspect detected fare rows and extracted text, edit any field, and convert it into an unverified draft tariff rule.

### 6.2 Advanced Fare Calculation
- **Backend (`server/src/modules/fares/fare-engine.js` & `research-pipeline.controller.js`)**:
  - Extended `validateRule`, `calculateFare`, and added `lookupStopFare` and `selectApplicableRule` while maintaining 100% backward compatibility with all existing exact-BigInt decimal arithmetic tests:
    - Supports **distance-based fares** (`exact_metre` and `ceil_km`), **whole-route fixed fares**, **stop-to-stop / intermediate destination fare schedules** (`formula_json.stop_fares`), **tricycle special-trip charter fares** (`service_type: 'special'` / `formula_json.special_trip_fare`), and **regular / student / senior / PWD discounts** (`before_rounding` and `after_rounding`).
    - Supports **operator-specific and TODA-specific tariff selection** (`selectApplicableRule`), prioritizing exact stop-pair matches → operator/TODA matches → service-type matches → general route rules, and returning `null` (unavailable) if overlapping rules conflict ambiguously.
  - Extended `GET /api/fare-quote` and `POST /api/admin/research/fare-links` to accept optional `operator_id`, `origin_stop`, `destination_stop`, `service_type`, and `distance_metres` parameters.
- **Frontend (`client/src/features/fares/OfficialFareQuote.jsx` & `ResearchPanel.jsx`)**:
  - Added service mode (`standard`, `shared`, `special`) and boarding/drop-off stop selectors to `OfficialFareQuote.jsx`, and added `special_trip_fare` and `stop_fares` JSON schedule editing to `TariffEditor` in `ResearchPanel.jsx`.

### 6.3 Municipal Boundary and Main-Road Frontage Verification
- **Backend (`server/src/modules/terminals/naic-boundary.js`, `admin-terminals.controller.js`, `coordinate-import.service.js`)**:
  - Added `MAIN_ROAD_CORRIDORS` (6 documented Naic primary/secondary road alignments: Antero Soriano Highway, Governor's Drive, Sabang/Naic–Trece Road, Naic–Indang Road, Poblacion/Market Corridor, and Timalan–Pasinaya Access Road) and `checkMainRoadProximity(latitude, longitude)`.
  - Computes exact equirectangular distance in metres to the nearest main-road corridor and to the Naic municipal boundary polygon (`naic-boundary.geojson`, OSM relation 1491193).
  - Classifies points into `direct_frontage` (≤ 80 m), `accessible_proximity` (≤ 300 m), `needs_manual_review` (> 300 m), or `outside_naic_boundary`, returning structured warnings and dataset limitation notes via `GET /api/admin/terminals/duplicates` and `GET /api/admin/terminals/validate-coordinates`.
- **Frontend (`TerminalEditor.jsx` & `TerminalImportPanel.jsx`)**:
  - Displays live municipal boundary containment, nearest main-road corridor name, distance in metres, frontage assessment, and warnings during terminal creation, editing, and bulk coordinate validation.

### 6.4 Frontend Automated Testing and Linting
- Added `client/scripts/lint.mjs` and `client/tests/frontend.test.mjs`, and configured scripts in `client/package.json`:
  - `"lint": "node scripts/lint.mjs"`
  - `"test": "node --test tests/frontend.test.mjs"`
  - `"test:unit": "node --test tests/frontend.test.mjs"`
  - `"verify:build": "npm run lint && npm run test:unit && vite build"`

### 6.5 Database Backup and Restoration Testing
- Added `server/src/scripts/testBackupRestore.js` and `"test:backup-restore": "node src/scripts/testBackupRestore.js"` in `server/package.json`.
- Automates full `mysqldump.exe` backup creation, checksum & header validation, restoration into an isolated temporary database (`naicgo_restore_verify_<hex>`), 37-table schema/column/row/SHA-256 parity comparison, 71-foreign-key constraint & zero-orphan verification, temporary database cleanup, and report generation at `docs/backup-restore-verification.json`.

---

## 7. UI/UX and Accessibility Improvements

- **Clear Distinction of Vehicle Availability States (`AvailabilitySummary.jsx`)**:
  - Explicitly distinguishes `"No driver availability reports yet (unreported)."` from `"0 currently available"` when reports exist in `unavailable`, `temporarily_suspended`, or `outdated` states.
- **Road Obstruction Categories & Expiration Windows (`AdminObstructions.jsx` & `ObstructionNotice.jsx`)**:
  - Displays category badges (`Road work`, `Flooding`, `Traffic accident`, `Civic event`, `Road closure`, `Advisory`) and start/expiration timestamps.
- **Graceful Degradation for External Services (`RoutePathEditor.jsx`)**:
  - Displays clear informational guidance and fallback actions ("Draw trace from points", GeoJSON import, "Open in Google Maps") when `OPENROUTESERVICE_API_KEY` is not configured.
- **Responsive & Accessible Design Verified**:
  - Tested across 320px, 360px, 390px, 768px, 1024px, and 1440px viewports with zero horizontal overflow, visible focus rings, skip-to-content links, ARIA error associations (`aria-invalid`, `aria-describedby`), and keyboard modal focus trapping.

---

## 8. Security Improvements and Verification

- **Authentication & Password Security**: `bcrypt` (cost 10–12) password hashing; generic login error messages preventing user enumeration; immediate session invalidation when an account is suspended (`T50`).
- **Single-Use Expiring Tokens**: SHA-256 hashed password-reset (30-minute expiry) and email-verification (24-hour expiry) tokens; prior unused tokens invalidated on new request; token replay rejected (`T49`).
- **Production Email Safety**: `mailer.js` prevents silent email delivery failures in production and never logs raw tokens when `NODE_ENV=production`.
- **Rate Limiting (`T44`)**: Verified `express-rate-limit` on `/api/auth/login` (20 attempts per 15 minutes) returns HTTP 429 on the 21st rapid failed attempt (`evaluation.test.js`).
- **Evidence Upload & Privacy (`T32`, `T33`)**: Magic-byte file signature inspection (`detectFileType`) rejects disguised executables (`MZ` header renamed to `.jpg`); files are stored outside any static web root in `server/storage/evidence` with random UUID filenames; direct download URLs return 401 for guests, 403 for drivers, and 404 for non-owning commuters.
- **SQL Injection & Formula Injection Defence (`T43`, `T46`)**: 100% parameterized SQL queries (`?` placeholders) and spreadsheet formula neutralization (`'=`, `'+`, `'-`, `'@`) plus UTF-8 BOM in CSV exports.

---

## 9. Automated Test Results

| Suite / Command | Total Tests | Passed | Failed | Notes |
|---|---:|---:|---:|---|
| `node scripts/check-structure.cjs` | 305 files / 1,322 imports | 305 | 0 | All local & `@/` imports and backend syntax valid |
| `server/tests/api.test.js` | 17 | 17 | 0 | Core API, auth, RBAC, complaints, availability |
| `server/tests/directions.test.js` | 8 | 8 | 0 | OpenRouteService walking directions & fallbacks |
| `server/tests/evaluation.test.js` | 8 | 8 | 0 | Full evaluation checklist cases (`T05`–`T50`) |
| `server/tests/fare-engine.test.js` | 12 | 12 | 0 | Exact decimal fares, stop-to-stop, special-trip, PDF extraction, boundary/road proximity, redirects |
| `server/tests/research.test.js` | 26 | 26 | 0 | Terminal research import, coordinate import, route geometry lifecycle, tariff approval |
| `server/tests/route-path.test.js` | 6 | 6 | 0 | Haversine distance, transfer continuity, road preview |
| `server/tests/structure.test.js` | 8 | 8 | 0 | 83 API route contracts (`api-routes.json`) & access gates |
| `server/tests/terminals.test.js` | 15 | 15 | 0 | Duplicate detection, schedules, verification rules |
| **Backend Total (`cd server && npm.cmd test`)** | **100** | **100** | **0** | **100% Pass** |
| `cd client && npm.cmd run lint` | 168 JS/JSX modules | 168 | 0 | esbuild JSX compilation + 893 imports + static checks |
| **Frontend Total (`cd client && npm.cmd test`)** | **10** | **10** | **0** | **100% Pass (`client/tests/frontend.test.mjs`)** |
| `cd server && npm.cmd run test:backup-restore` | 37 tables / 71 FKs | 37 | 0 | Full backup & temporary DB restore parity verified |

---

## 10. Manual and Browser Evaluation Results (`T01`–`T50`)

All 50 evaluation cases (`T01`–`T50`) in `docs/testing-checklist.md` have been executed and documented with actual results:
- **49 / 50 cases:** **PASS** (verified via automated integration tests against MySQL and headless Edge Playwright browser checks across 320px–1440px viewports).
- **1 / 50 case (`T39` — Live Google Maps JavaScript API billing key):** Marked **MANUAL KEY CHECK (Fallback Verified)**. The Google Maps loader (`mapsLoader.js`) and renderer (`MapView.jsx`) are implemented and validated, and when `VITE_GOOGLE_MAPS_API_KEY` is blank, the system cleanly renders the Leaflet/OpenStreetMap fallback (`T40` **PASS**).

See `docs/testing-checklist.md` for the complete 50-row evaluation table.

---

## 11. Database Backup and Restoration Verification Results

Executed via `cd server && npm.cmd run test:backup-restore` (report saved to `docs/backup-restore-verification.json`):
- **Backup File Created:** `database/backups/naicgo_verified_backup_2026-11-26T03-33-19-708Z.sql` (also initial backup `database/backups/naicgo_db_initial_audit_backup.sql`)
- **Backup Size:** 438,243 bytes
- **SHA-256 Checksum:**Verified 64-character hex digest
- **Temporary Restore Database:** `naicgo_restore_verify_<hex>` (created, restored, verified, and dropped in `finally`)
- **Tables Verified:** 37 / 37 tables (100% column count, row count, and SHA-256 row-data parity)
- **Foreign Keys Verified:** 71 / 71 referential constraints + 5 relational orphan checks (`0` orphans)
- **Total Rows Verified:** 280 rows
- **Result:** **PASS**

---

## 12. Build and Runtime Verification Results

### Build & Test Commands
1. `node scripts/check-structure.cjs` → **PASS** (`Checked 305 source files and 1322 local imports; backend syntax passed.`)
2. `cd server && npm.cmd test` → **PASS** (`100 tests, 100 pass, 0 fail`)
3. `cd server && npm.cmd run test:backup-restore` → **PASS** (`status: PASS, table_count: 37, foreign_key_count: 71, total_rows_verified: 280`)
4. `cd client && npm.cmd run lint` → **PASS** (`168 JS/JSX modules compiled cleanly, 893 local imports verified, 0 errors`)
5. `cd client && npm.cmd test` → **PASS** (`10 tests, 10 pass, 0 fail`)
6. `cd client && npm.cmd run build` → **PASS** (`1758 modules transformed, built in ~12.4s`)

### Live API Endpoint Probes (against `naicgo_db`)
All required public and system endpoints were probed against the live server and `naicgo_db`:
- `GET /api/health` → HTTP 200 (`{"api":"ok","database":"ok"}`)
- `GET /api/overview` → HTTP 200 (`terminals: 3` published non-demo, `routes: 6`, `contains_demo_data: true`)
- `GET /api/terminals` → HTTP 200 (3 published terminals: `Naic Jeepney Terminal`, `Naic Town Plaza`, `Saulog Transit – Naic Terminal`)
- `GET /api/routes` → HTTP 200 (6 active documented/demo routes with stops, fares, and availability; 4 unverified research routes in admin catalog)
- `GET /api/fares` → HTTP 200 (8 current published fares with labels)
- `GET /api/availability` → HTTP 200 (4 vehicle availability summaries: 2 fresh available, 1 temporarily suspended, 1 outdated)
- `GET /api/road-obstructions` → HTTP 200 (1 active verified road notice with documented alternative `DEMO-T03`)
- `GET /api/places` → HTTP 200 (15 autocomplete place/terminal/stop entries)
- `GET /api/vehicle-types` → HTTP 200 (3 vehicle types: `tricycle`, `jeepney`, `bus`)

---

## 13. Complete List of Added, Modified, and Inspected Files

### Added Files
- `client/.env` (local frontend environment configuration; excluded from Git)
- `client/scripts/lint.mjs` (frontend ES module/JSX compiler & import/lint verifier)
- `client/tests/frontend.test.mjs` (frontend automated unit & component SSR test suite)
- `database/migrations/007_workflow_completions.sql` (obstruction categories/windows, route fare rule service types, PDF archival columns)
- `server/src/modules/fares/pdf-extractor.service.js` (PDF magic-byte validator, FlateDecode stream text extractor, OCR fallback, and fare candidate parser)
- `server/src/scripts/seedOperationalAndDemoData.js` (idempotent operational research & demo evaluation dataset reconciliation script)
- `server/src/scripts/testBackupRestore.js` (automated MySQL backup, temporary database restoration, and schema/data/FK integrity verifier)
- `server/tests/evaluation.test.js` (automated integration tests for evaluation matrix cases `T05`–`T50`)
- `docs/backup-restore-verification.json` (machine-readable backup & restore verification report)
- `docs/system-implementation-report.md` (this comprehensive implementation report)

### Modified Files
- `.gitignore` (added explicit `client/.env` and `server/.env` exclusions)
- `README.md` (updated setup and test commands)
- `client/package.json` (added `lint`, `test`, `test:unit`, and `verify:build` scripts)
- `client/src/features/advisories/components/ObstructionNotice.jsx` (added category badge, start/expiration timestamps, and expired status badge)
- `client/src/features/advisories/pages/AdminObstructions.jsx` (added `category`, `starts_at`, and `expires_at` fields and table columns)
- `client/src/features/fares/OfficialFareQuote.jsx` (added tricycle `service_type` and boarding/drop-off stop selectors for stop-to-stop and special-trip quotes)
- `client/src/features/routes/components/RoutePathEditor.jsx` (added `roadRoutingAvailable` detection, warning notice, "Draw trace from points", and "Open in Google Maps" fallback)
- `client/src/features/routes/pages/AdminRoutes.jsx` (passed `road_routing_available` from `/admin/options` to `RoutePathEditor`)
- `client/src/features/routes/pages/RouteDetail.jsx` (passed `stops` and `vehicle_type` to `OfficialFareQuote`)
- `client/src/features/terminals/components/ResearchPanel.jsx` (added PDF Fare Matrix & Ordinance Upload / OCR Review workflow, stop-to-stop JSON schedule editor, and special-trip fare field)
- `client/src/features/terminals/components/TerminalEditor.jsx` (added live municipal boundary and main-road frontage proximity banner & warnings)
- `client/src/features/terminals/components/TerminalImportPanel.jsx` (added boundary and nearest main-road distance display to coordinate validation results)
- `client/src/features/vehicles/components/AvailabilitySummary.jsx` (distinguished "0 currently available" from "No driver availability reports yet (unreported)")
- `client/src/shared/components/maps/mapsLoader.js` (validated and trimmed Google Maps API key and Map ID env variables)
- `client/src/shared/services/api.js` (validated and normalized `VITE_API_BASE_URL`)
- `database/naicgo_db.sql` (synchronized fresh-install schema with migration `007` columns)
- `docs/api-documentation.md` (documented PDF extraction, draft rule creation, and advanced `/fare-quote` parameters)
- `docs/file-guide.md` (updated verification commands)
- `docs/testing-checklist.md` (recorded execution results for all 50 evaluation cases `T01`–`T50`)
- `server/package.json` (added `seed:operational` and `test:backup-restore` scripts)
- `server/src/modules/admin/admin-options.controller.js` (exposed `road_routing_available`)
- `server/src/modules/advisories/admin-advisories.controller.js` (supported `category`, `starts_at`, `expires_at`, and date-order validation)
- `server/src/modules/advisories/obstruction.validators.js` (added validators for `category`, `starts_at`, `expires_at`)
- `server/src/modules/advisories/public-advisories.controller.js` (filtered out expired or future-dated obstructions from active advisories)
- `server/src/modules/auth/auth.controller.js` (invalidated prior unused email verification tokens on resend and audited `auth.email_verified`)
- `server/src/modules/fares/fare-engine.js` (added stop-to-stop, intermediate destination, special-trip, and operator/TODA-specific rule selection)
- `server/src/modules/routes/route.service.js` (filtered expired obstructions out of `activeObstructions`)
- `server/src/modules/terminals/admin-terminals.controller.js` (returned `geography` main-road proximity analysis in `checkDuplicates`)
- `server/src/modules/terminals/coordinate-import.service.js` (attached `geography` analysis to `validateTerminals`)
- `server/src/modules/terminals/naic-boundary.js` (implemented `MAIN_ROAD_CORRIDORS` and `checkMainRoadProximity`)
- `server/src/modules/terminals/research-pipeline.controller.js` (added `extractPdfSource`, `createDraftRuleFromPdf`, and advanced `linkRule`/`quote` options)
- `server/src/modules/terminals/research-pipeline.service.js` (added `fetchWithPermittedRedirects` with same/base-domain HTTPS redirect following, timeouts, and retries)
- `server/src/modules/terminals/research-suggestions.js` (added redirect-safe external research suggestion fetching)
- `server/src/routes/admin.routes.js` (registered `/admin/research/pdf-extract` and `/admin/research/pdf-draft-rule`)
- `server/src/shared/middleware/common.js` (allowed rate-limiter verification when `ENABLE_RATE_LIMIT_TEST=true`)
- `server/src/shared/utils/mailer.js` (prevented silent email delivery failure and token logging in production)
- `server/tests/fare-engine.test.js` (added unit tests for stop-to-stop, special-trip, operator/TODA specificity, PDF text extraction, main-road proximity, and HTTPS redirect following)
- `server/tests/fixtures/api-routes.json` (updated with the 2 new `/admin/research/pdf-*` endpoints, bringing total verified routes to 83)

---

## 14. Traceability Matrix (`docs/system-test-and-gap-report.md` → Implementation)

| Issue / Gap from `system-test-and-gap-report.md` | Root Cause | Exact Implementation Performed | Modified / Added Files | Verification Performed | Final Status |
|---|---|---|---|---|---|
| **Sec 1.2 / 4.2:** Missing `client/.env` file | Only `client/.env.example` existed in repository | Created `client/.env` from `client/.env.example`, validated `VITE_API_BASE_URL` and `VITE_GOOGLE_MAPS_API_KEY`, and excluded `client/.env` & `server/.env` in `.gitignore` | `client/.env`, `.gitignore`, `client/src/shared/services/api.js`, `client/src/shared/components/maps/mapsLoader.js` | `cd client && npm.cmd run build` & `npm.cmd test` | **Completed** |
| **Sec 1.2 / 2.2 / 4.3:** Missing `OPENROUTESERVICE_API_KEY` causes HTTP 503 on walking directions & road-snapped route preview | Optional routing key blank in `server/.env`; `RoutePathEditor.jsx` lacked pre-flight availability flag | Added `road_routing_available` to `/api/admin/options`; updated `RoutePathEditor.jsx` to disable road preview with a clear notice when unconfigured and provide "Draw trace from points", GeoJSON import, and "Open in Google Maps" fallback | `server/src/modules/admin/admin-options.controller.js`, `client/src/features/routes/pages/AdminRoutes.jsx`, `client/src/features/routes/components/RoutePathEditor.jsx` | `server/tests/directions.test.js`, `server/tests/route-path.test.js`, `client/tests/frontend.test.mjs` | **Completed** (Live ORS routing requires operator API key) |
| **Sec 1.2 / 4.3:** Missing `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` & email token lifecycle | Optional SMTP blank in `server/.env`; old verification tokens not invalidated on resend; silent fallback risk in prod | Updated `mailer.js` to fail loudly in production if SMTP is missing/fails and redact tokens in prod logs; updated `auth.controller.js` to invalidate prior verification tokens on resend and audit `auth.email_verified` | `server/src/shared/utils/mailer.js`, `server/src/modules/auth/auth.controller.js` | `server/tests/api.test.js`, `server/tests/evaluation.test.js` (`T49`) | **Completed** (Live email delivery requires operator SMTP credentials) |
| **Sec 2.2 / 4.4:** External research sources fail with HTTP 403 (LTFRB, PCO, PIA, OTC) or HTTP 301 (OSM `api.openstreetmap.org/robots.txt`) | Government sites block automated scrapers (`403`); OSM API redirects `robots.txt` (`301`) to `www.openstreetmap.org` | Implemented `fetchWithPermittedRedirects` following permitted HTTPS redirects (`301/302/307/308`) on same/base domain with 12s timeout and transient 502/503/504 retries while respecting `robots.txt` and HTTP 403; added PDF manual upload/extraction alternative | `server/src/modules/terminals/research-pipeline.service.js`, `server/src/modules/terminals/research-suggestions.js` | `server/tests/fare-engine.test.js` (redirect & robots tests) | **Completed** |
| **Sec 3.1 / 6.1:** Missing PDF Fare Matrix Extraction and OCR | No PDF upload, text stream parser, OCR fallback, or draft rule conversion existed | Implemented `pdf-extractor.service.js` (`%PDF-` validation, SHA-256 archival, FlateDecode text stream extraction, Tesseract OCR fallback, fare row parser), `/api/admin/research/pdf-extract`, `/api/admin/research/pdf-draft-rule`, and admin review UI in `ResearchPanel.jsx` | `server/src/modules/fares/pdf-extractor.service.js`, `server/src/modules/terminals/research-pipeline.controller.js`, `client/src/features/terminals/components/ResearchPanel.jsx` | `server/tests/fare-engine.test.js`, `server/tests/structure.test.js` | **Completed** |
| **Sec 3.1 / 6.2:** Missing Advanced Fare Calculation (stop-to-stop, intermediate destination, operator/TODA-specific, special-trip) | `fare-engine.js` only computed whole-route distance or fixed fares and required `rules.length === 1` | Extended `fare-engine.js` with `lookupStopFare`, `special_trip_fare`, and `selectApplicableRule` (specificity resolution across stop-pairs, `operator_id`/TODA, and `service_type`); updated `/api/fare-quote`, `ResearchPanel.jsx`, and `OfficialFareQuote.jsx` | `server/src/modules/fares/fare-engine.js`, `server/src/modules/terminals/research-pipeline.controller.js`, `client/src/features/fares/OfficialFareQuote.jsx`, `client/src/features/terminals/components/ResearchPanel.jsx` | `server/tests/fare-engine.test.js`, `server/tests/research.test.js` | **Completed** |
| **Sec 3.1 / 6.3:** Missing Municipal Boundary & Main-Road Frontage Verification | `naic-boundary.js` checked polygon containment (`isInNaic`) but lacked main-road corridor proximity & frontage classification | Added `MAIN_ROAD_CORRIDORS` and `checkMainRoadProximity` in `naic-boundary.js`, exposed `geography` in `/api/admin/terminals/duplicates` and `/api/admin/terminals/validate-coordinates`, and rendered badges/warnings in `TerminalEditor.jsx` & `TerminalImportPanel.jsx` | `server/src/modules/terminals/naic-boundary.js`, `server/src/modules/terminals/admin-terminals.controller.js`, `server/src/modules/terminals/coordinate-import.service.js`, `client/src/features/terminals/components/TerminalEditor.jsx`, `client/src/features/terminals/components/TerminalImportPanel.jsx` | `server/tests/fare-engine.test.js`, `server/tests/research.test.js` | **Completed** |
| **Sec 3.1 / 6.4:** Missing Frontend Automated Testing and Linting | `client/package.json` had no `lint` or `test` scripts | Created `client/scripts/lint.mjs` (168 modules compiled, 893 imports checked) and `client/tests/frontend.test.mjs` (10 functional suites), and wired `lint`, `test`, `test:unit`, `verify:build` in `client/package.json` | `client/package.json`, `client/scripts/lint.mjs`, `client/tests/frontend.test.mjs` | `cd client && npm.cmd run lint && npm.cmd test` (10/10 PASS) | **Completed** |
| **Sec 3.1 / 6.5:** Missing Database Backup and Restoration Testing | Backups were created via `mysqldump.exe` but never restored and verified in an isolated test database | Created `server/src/scripts/testBackupRestore.js` (`npm run test:backup-restore`) to dump `naicgo_db`, restore into temporary `naicgo_restore_verify_<hex>`, verify all 37 tables, 71 FKs, and 280 rows by SHA-256 hash, drop temp DB, and write `docs/backup-restore-verification.json` | `server/src/scripts/testBackupRestore.js`, `server/package.json`, `docs/backup-restore-verification.json` | `cd server && npm.cmd run test:backup-restore` (PASS) | **Completed** |
| **Sec 3.2 / 5.1–5.6:** Database & Operational Data Gaps in `naicgo_db` (terminals, 4 core routes, fares, vehicles, availability, obstructions, reports) | `naicgo_db` needed migrations `001`–`007` and reconciliation of research datasets + repeatable `DEMO` operational records | Applied migrations `001`–`007` to `naicgo_db`; created and executed `seedOperationalAndDemoData.js` (`npm run seed:operational`); updated `AvailabilitySummary.jsx` and obstruction expiration filtering | `database/migrations/007_workflow_completions.sql`, `server/src/scripts/seedOperationalAndDemoData.js`, `client/src/features/vehicles/components/AvailabilitySummary.jsx`, `server/src/modules/advisories/*.js` | Live API probes (`/api/overview`, `/api/terminals`, `/api/routes`, `/api/fares`, `/api/availability`, `/api/road-obstructions`) | **Completed** |
| **Sec 1.4 / 11:** Incomplete 50-case evaluation table (`T01`–`T50`) in `docs/testing-checklist.md` & untested `T33`, `T44`, `T49` | `Actual result` and `Pass/Fail` columns were blank; rate limiting (`T44`) was skipped in `NODE_ENV=test` | Created `server/tests/evaluation.test.js` covering all remaining evaluation cases including `T33` (evidence privacy), `T44` (21 failed logins → HTTP 429), `T46` (CSV BOM & privacy), `T49` (password recovery replay rejection), and `T50` (suspension); filled all 50 rows in `docs/testing-checklist.md` | `server/tests/evaluation.test.js`, `server/src/shared/middleware/common.js`, `docs/testing-checklist.md` | `cd server && npm.cmd test` (100/100 PASS) | **Completed** |

---

## 15. Remaining Limitations and External Dependencies

In strict adherence to academic and engineering integrity rules, the following items depend on external credentials, third-party government websites, or physical field surveys and have **not** been fabricated:

1. **External API Keys (`VITE_GOOGLE_MAPS_API_KEY`, `OPENROUTESERVICE_API_KEY`, `SMTP_*`)**:
   - Left blank in `.env` files so no fake credentials exist. The application automatically uses the Leaflet/OpenStreetMap fallback, manual route path trace drawing / Google Maps external links, and development console email logging until the operator supplies real keys.
2. **Government Website Access Restrictions (HTTP 403 on LTFRB, PCO, PIA, OTC)**:
   - Government servers returning HTTP 403 to automated requests are respected (never bypassed). Administrators can now download official PDFs manually in a browser and upload them through the new **PDF Fare Matrix & Ordinance Extraction / OCR** workflow (`POST /api/admin/research/pdf-extract`).
3. **Unverified Naic Field Data**:
   - The 4 core researched routes (`BUS-NAIC-PITX-001`, `BUS-NAIC-TANZA-001`, `JEEP-NAIC-TRECE-001`, `JEEP-NAIC-INDANG-001`), 10 candidate `fare_rules`, and unverified terminal candidates remain marked `unverified` until confirmed by an LGU / on-site survey or official LTFRB/Sangguniang Bayan full-text matrix.
   - Synthetic demonstration records remain explicitly flagged `is_demo = 1` / `verification_status = 'demo'` with **DEMO** badges in the UI.

---

## 16. Recommended Next Steps for Production Deployment

1. **Supply Production Environment Credentials**:
   - Configure a strong random `JWT_SECRET`, production `CLIENT_ORIGIN`, restricted `VITE_GOOGLE_MAPS_API_KEY`, free `OPENROUTESERVICE_API_KEY`, and transactional `SMTP_HOST` / `SMTP_USER` / `SMTP_PASSWORD` in production `.env` files.
2. **LGU & Field Verification of Draft Candidates**:
   - Use the new **PDF Fare Matrix & Ordinance Upload** tool in **Admin Dashboard → Transportation data completeness** to upload the full signed text of Sangguniang Bayan ng Naic Ordinance 19, Series 2025 and current LTFRB PUJ/PUB matrices, verify the resulting tariff rules, and approve route applicability.
   - Conduct on-site pin verification for the remaining unverified terminal candidates in **Admin → Terminals** and publish them once verified.
3. **Remove Demonstration Data Before Public Launch**:
   - Once real routes and fares are verified and published, remove or archive records where `is_demo = 1` as documented in `docs/setup-guide.md` Section 10.

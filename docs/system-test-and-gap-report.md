# NaicGo System Test Results, Errors, and Missing Functionality Report

**Date:** 24 November 2026

**Scope:** Automated test suites, source structure verification, frontend production build, live MySQL database audit, environment configuration audit, and functional gap analysis against [docs/testing-checklist.md](testing-checklist.md) and [README.md](../README.md).

---

## 1. Automated Test & Build Results

All automated checks passed with **0 code-level test failures**:

| Check | Command | Result | Details |
|---|---|---|---|
| **Source Structure & Syntax** | `node scripts/check-structure.cjs` | **PASS** | Checked 221 source files and 933 local imports; backend syntax passed. |
| **Backend Automated Tests** | `cd server && npm.cmd test` | **PASS** | **85 / 85 tests passed** across 7 test files (`api.test.js`, `directions.test.js`, `fare-engine.test.js`, `research.test.js`, `route-path.test.js`, `structure.test.js`, `terminals.test.js`) in 24.45s. |
| **Frontend Production Build** | `cd client && npm.cmd run build` | **PASS** | Vite built 1,755 modules into `client/dist/` in 19.71s with no compile errors. |
| **Live Database & API Probe** | `GET /api/health`, `/api/overview`, `/api/terminals`, `/api/routes`, `/api/fares`, `/api/availability`, `/api/road-obstructions`, `/api/places`, `/api/vehicle-types` | **PASS** | API responded `200 OK` and MySQL connection is healthy (`database: ok`). |

---

## 2. Errors, Warnings, and Runtime Limitations Found

Even though automated tests pass (using mocked external providers and test fixtures), the **live local environment** currently has the following configuration errors and runtime limitations:

### 2.1 Configuration & External Service Errors
1. **Missing `client/.env` file**
   - `client/.env` does not exist in the workspace (only `client/.env.example` exists).
   - **Impact:** `VITE_GOOGLE_MAPS_API_KEY` is unset, so the app falls back to Leaflet/OpenStreetMap instead of Google Maps. `VITE_API_BASE_URL` relies on the default fallback rather than explicit config.
2. **Walking Directions & Road-Assisted Route Drawing Disabled (`503 Service Unavailable`)**
   - `OPENROUTESERVICE_API_KEY` in `server/.env` is **empty**.
   - **Impact:** Calling `POST /api/terminals/:id/directions` returns HTTP `503` (*"Walking directions are not enabled yet. You can open Google Maps instead."*), and road-snapped route path suggestions in `AdminRoutes` cannot contact OpenRouteService.
3. **Email Delivery Not Configured (Console-Only Fallback)**
   - `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASSWORD` in `server/.env` are **empty**.
   - **Impact:** Verification emails and password-reset links are never delivered to real inboxes; they are only printed to the server terminal (`[DEV EMAIL — SMTP not configured]`). In production mode, emails are silently dropped with a warning.
4. **External Research Sources Blocked (HTTP 403 / 301)**
   - As documented in [docs/phase13-research-report.md](phase13-research-report.md), automated scraping/fetching for LTFRB, PCO, PIA, OTC, and OSM nodes is blocked or deferred (`HTTP 403` / `HTTP 301` on `robots.txt` or document fetches).
   - **Impact:** The research pipeline cannot automatically retrieve updated official fare matrices from LTFRB or full ordinance text from Sangguniang Bayan.

### 2.2 Live Database Data Gaps (Empty / Incomplete Operational Records)
Running live queries against `naicgo_db` shows that several core user-facing pages currently return **empty states** because real operational data has not been populated or verified yet:

| Table / Feature | Current Count | Impact on Website |
|---|---:|---|
| `fares` (published legacy fares) | **0** | Public **Fare Guide** (`/fares`) shows no published fares (`"Official fare not yet available."`). |
| `route_fare_rules` (approved official tariff links) | **0** | **Official Fare Quote** engine cannot publish calculated fares for any of the 4 routes (all 10 `fare_rules` remain unverified candidates). |
| `vehicles` | **0** | No vehicles exist to display on route/terminal pages. |
| `vehicle_assignments` | **0** | Drivers have no assigned vehicles. |
| `vehicle_availability_reports` | **0** | Public availability shows `0 available` across all routes and terminals. |
| `road_obstruction_reports` | **0** | Public **Advisories** (`/advisories`) page has no active notices. |
| `route_alternatives` | **0** | No alternative routes are linked for obstructed corridors. |
| `driver_reports` & `driver_update_requests` | **0 / 0** | No commuter complaints or driver update requests in the database. |
| `terminals` | **11 total** | Only **2 of 11** are published on the public map (`Saulog` and `Naic Jeepney Terminal`). **3** lack coordinates, **8** lack barangay names, **10** lack operating hours, and **7** remain unverified. |
| `routes` | **4 total** | All 4 routes (`BUS-NAIC-PITX-001`, `BUS-NAIC-TANZA-001`, `JEEP-NAIC-TRECE-001`, `JEEP-NAIC-INDANG-001`) are marked `verification_status = 'unverified'`. Only **1** unapproved draft `route_paths` geometry exists (`0` approved geometries). |

---

## 3. Missing Functionality & Incomplete System Features

### 3.1 Missing or Incomplete Application Features
1. **PDF Fare Matrix Extraction / OCR**
   - The research pipeline can archive PDF bytes under `server/storage/research/`, but PDF table extraction and OCR are **not implemented**. Official LTFRB PDFs and municipal tricycle ordinances must be manually transcribed by an administrator.
2. **Stop-Pair, Operator-Specific, and Special-Trip Fare Calculation**
   - While `fare-engine.js` supports distance and fixed-fare math, the current admin approval UI only quotes whole-route class/distance fares. It does **not** automatically select TODA-specific tariffs, compute stop-to-stop intermediate fares, or handle special-trip passenger entitlements.
3. **Automated Municipal Boundary & Main-Road Frontage Verification**
   - Terminal publication relies on a coarse geographic bounding box and manual admin review; there is no authoritative Naic municipal polygon dataset or automated main-road frontage validation.
4. **Frontend Automated Testing & Linting**
   - `client/package.json` has **no ESLint/lint script** and **no frontend unit/component test suite** (e.g., Vitest + React Testing Library). UI verification currently depends on ad-hoc Node/Playwright check scripts in `scripts/` and manual testing.
5. **Automated Database Backup Restoration Testing**
   - Backups are generated before migrations and research runs, but automated restore verification has not been implemented or tested.

### 3.2 Documented Scope Limitations (By Design, Not Implemented)
Per [README.md](../README.md), the following are explicitly outside the current system's capabilities:
- Real-time GPS vehicle tracking (availability is driver-reported and time-windowed, not GPS).
- Live traffic monitoring or guaranteed arrival times (ETAs).
- Automatic road-closure detection (obstructions are manually entered and verified by admins).
- Guaranteed live vehicle counts.
- Routes outside Naic, Cavite.

### 3.3 Untested Manual Evaluation Cases (`docs/testing-checklist.md`)
Out of the **50 full-system evaluation cases (T01–T50)** in [docs/testing-checklist.md](testing-checklist.md):
- **23 cases** have automated backend coverage (`[A]`), which passed in `server/tests/api.test.js`.
- **27 manual/browser cases** remain unrecorded in the checklist table (blank *Actual result* / *Pass/Fail*), including:
  - Physical-device geolocation accuracy & permission prompts for walking directions.
  - Live Google Maps integration (T39) with a restricted API key.
  - Responsive layout checks across 360px / 768px / 1280px (T47) and Lighthouse accessibility audit (T48).
  - Rate limiting (21 rapid failed logins -> HTTP 429, T44).
  - End-to-end password recovery flow (T49), evidence privacy via direct URLs (T33), CSV export verification in Excel (T46), and full manual CRUD flows against MySQL with real records.

---

## 4. Recommended Next Steps to Make the System Fully Operational

1. **Create `client/.env`** from `client/.env.example` and optionally add a restricted `VITE_GOOGLE_MAPS_API_KEY`.
2. **Configure `server/.env`** with:
   - `OPENROUTESERVICE_API_KEY` (free tier) to enable live walking directions and road-assisted route path drawing.
   - SMTP credentials (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`) if real email verification/password resets are needed.
3. **Populate & Verify Core Data** (or import `database/seed.sql` + `npm run seed:demo-users` for demo evaluation):
   - Verify and publish remaining Naic terminals with coordinates, barangays, and operating hours.
   - Approve route geometries and link official fares/tariffs so the Fare Guide and Route Finder display complete fare information.
   - Add vehicles, driver assignments, and sample advisories if demonstrating driver/commuter workflows.
4. **Complete Manual Checklist (T01–T50)** in [docs/testing-checklist.md](testing-checklist.md) and record actual results for evaluation.

# Simplified terminal monitoring and automatic bus tracking

NaicGo retains its existing React, Express, PostgreSQL and OpenStreetMap architecture. The existing dashboards and terminal/map/route screens now use a compact monitoring workflow. No separate monitoring pages were added.

## Interface changes

Drivers have four compact status buttons: **Available at Terminal**, **On Trip**, **Returning to Terminal**, and **Unavailable**. The server identifies their registered vehicle type and current assignment. The dashboard and vehicle screen share the same control; the terminal selector, optional operational note, separate arrival/departure form, ETA fields, schedule controls and extra status choices have been removed. Vehicle profile editing, assignments, account verification and unrelated working features remain.

The admin availability page is now **Terminal monitoring**, with compact terminal cards showing transportation types, current availability, drivers on trip, latest departure and next arrival estimate. Terminal settings/personnel controls, report freshness/threshold inputs, monitoring and schedule checkboxes, account selection, permission buttons, separate event history, duplicate/rejection review and the manual bus operations panel are removed from this interface. Existing permissions, settings, audits and historical records remain in PostgreSQL and behind the existing protected APIs. New terminals work with internal defaults; normal monitoring requires no per-terminal setup.

Commuters and guests see available drivers, status and last update for tricycles/jeepneys, or destination, available buses, last departure, elapsed departure time, estimated next arrival and waiting time for buses. Internal sources/settings and operational forms are not shown. Routes and fares remain in their existing screens and map popups.

## Automatic transitions and accuracy

An approved driver’s availability update locks the user and vehicle and saves both the availability report and bus change in one transaction. New reports reference the assignment actually used, preventing another assigned terminal from inheriting an on-trip report. Current bus records reference their driver report so revocation, reassignment and disconnection affect bus counts as well as driver counts.

| Driver change | Automatic result |
| --- | --- |
| First confirmation of Available at Terminal | Records confirmed arrival and makes the bus available |
| Available at Terminal → On Trip | Records actual departure using the PostgreSQL server clock and removes the bus from availability |
| On Trip / Returning to Terminal → Available at Terminal | Records confirmed arrival and restores availability |
| Returning to Terminal | Marks returning; calculates a next-arrival estimate only when reliable inputs exist |
| Unavailable | Removes availability without inventing a departure |
| Repeated status, including retries with a new request UUID | Renews presence without duplicate arrival/departure events |

Re-enabling an unavailable bus that never departed does not invent another arrival. An On Trip report without a preceding available state does not invent a departure time. Registered active vehicles, approved active drivers, effective assignments and terminal/route validation remain mandatory. Request UUIDs, vehicle locks and existing revisions protect retries and concurrent writes. History is retained.

## Estimated next arrivals

A connected returning bus with a confirmed departure can receive a calculated estimate from its own completed departure-to-arrival cycles for the same terminal and route. The estimator uses up to 20 recent valid cycles within 30 days, requires at least five and at least one completed within seven days, and uses the median duration. At least 80% must fall within 25% of that median, and the interquartile spread must be at most 30%. Impossible durations and duplicate departure samples are excluded.

Existing authorized, sourced schedules with an explicit arrival estimate remain usable. A scheduled departure alone is never treated as an arrival. Previously entered sourced estimates are retained internally for compatibility. Calculated results are labeled **Estimated next arrival** and are computed from existing records without paid APIs or GPS services.

Insufficient, inconsistent, stale or mismatched history displays **Next arrival not yet available**. A passed estimate is not moved forward, counted as an arrival or stored as a fictional event. It remains unconfirmed until a driver reports arrival. Delayed buses are excluded from available-bus counts; physical terminal counts remain separately available in the API.

## Synchronization and time

The existing shared Server-Sent Events connection refreshes public, commuter, driver, admin and map views after successful writes. One shared 30-second snapshot fallback per visible online tab covers reconnects, expiry and multiple API processes. Browser countdowns, departure ages and presence expiry use the existing shared clock without per-second API requests. Open map selections are preserved.

A visible driver dashboard/vehicle screen sends a heartbeat every 60 seconds. Its current status remains valid during a connected shift, without requiring periodic manual reconfirmation or additional arrival records. The 150-second presence lease expires on disconnection/inactivity; a heartbeat cannot revive an already expired lease. Legacy observations without a connection lease and staff-entered bus data retain the internal freshness window (default 120 minutes). The limited-count default is two drivers and monitoring is enabled by default.

Operational instants use PostgreSQL TIMESTAMPTZ and the server clock. Displays consistently use Asia/Manila (PHT), including devices configured for another timezone. Offline/stale views identify unavailable information, preserve actual departure history and recover automatically after connectivity returns.

## Database changes

`database/migrations/013_automatic_bus_tracking.sql` extends the existing structures. It adds nullable assignment and driver-report foreign keys, broadens current/event status constraints for On Trip/Returning/Unavailable, and adds a vehicle/terminal/route history index for completed-cycle calculations. It creates no new tables and rewrites no existing records. The earlier migration 012 and its five tables are retained. Both baseline schema files include the upgrade.

The existing Node runner, `npm run migrate:operations --prefix server`, now applies 012 and 013 transactionally after a PostgreSQL dump backup. At application, counts were unchanged: **9 users, 17 terminals, 10 routes, 9 fares, 2 vehicles and 15 availability reports**. No examples or synthetic bus records were inserted into the installed database. Tests use guarded disposable databases only.

## API changes

| Endpoint | Access and purpose |
| --- | --- |
| `GET /api/terminals`, `GET /api/terminals/:id` | Public; adds availability and bus-monitor summaries to existing responses |
| `GET /api/routes`, `GET /api/routes/:id` | Public; adds terminal-specific bus monitors alongside existing route availability |
| `GET /api/availability` | Public; verified current assignment summaries, without driver identities or private notes |
| `GET /api/terminals/events` | Existing public SSE stream, extended to operational writes |
| `POST /api/driver/availability` | Existing approved-driver endpoint; four driver states, automatic assignment resolution, atomic bus events and optional idempotency UUID |
| `POST /api/driver/availability/heartbeat` | Approved driver; renews only a still-live latest report for an eligible assignment |
| `GET /api/operations/context` | Active session; permitted bus terminals, routes, registered buses, schedules and recent events |
| `POST /api/operations/buses` | Assigned bus driver or terminal personnel/admin; validated event, required revision and UUID |
| `POST /api/operations/schedules` | Admin or terminal grant with schedule permission; creates/edits/cancels retained schedules |
| `GET /api/admin/operations` | Admin; terminal summaries and on-trip counts; existing internal review data remains protected |
| `GET /api/admin/operations/history` | Admin; paginated event history, optional `terminal_id` filter |
| `PUT /api/admin/operations/personnel` | Admin; grant, update or revoke terminal-specific permission |
| `PUT /api/admin/operations/settings/:id` | Admin; freshness, limited threshold and monitoring switch |

Bus event bodies use `terminal_id`, `vehicle_id`, `route_id`, `status`, `revision`, `request_id`, optional `expected_arrival_at`, `estimate_source` and `note`. Datetimes in write requests require a timezone. These legacy operational endpoints remain available to authorized integrations; the driver interface does not ask for any timestamps. Schedule bodies include an optional existing `id`, `scheduled_departure_at`, optional `expected_arrival_at`, `source_reference` and optional `is_active:false` for cancellation.

## Development without Python

There are no application Python scripts or Python-based migrations, tests or processing tasks. The former optional design-artifact generator is replaced by `design-artifacts/naicgo-canva/build_design.cjs`; it validates the retained editable HTML and can rebuild its manifests with `--write`. Existing artwork remains intact.

The `bcrypt` dependency is now an npm alias for the pure JavaScript `bcryptjs` package. Existing `require('bcrypt')` imports and password hashes remain compatible, with the same hashing cost and input-length safeguards. This removes the native `node-gyp-build` compilation fallback. [The bcryptjs project documents compatibility with native bcrypt and its JavaScript implementation](https://github.com/dcodeIO/bcrypt.js).

Run `npm run check:no-python --prefix server` to check source files, npm scripts and dependency locks. `node scripts/verify-install-no-python.cjs` performs normal clean server/client npm installs in temporary directories outside the project watcher with Windows Store aliases removed from PATH and the Python installation path deliberately unavailable, then checks password hashing and frontend compilation. Neither check locates or invokes Python. `Python-2.0` in dependency license metadata refers to a license, not a Python runtime requirement.

## Deployment

Use the repository’s supported Node.js version (24.22.1+ in 24.x or 26.12.1+ in 26.x). Apply the additive upgrade on each other deployed database, restart the API, and deploy the rebuilt client through the existing host:

```powershell
npm ci --prefix server
npm ci --prefix client
npm run check:no-python --prefix server
npm run migrate:operations --prefix server
npm run lint --prefix server
npm test --prefix server
npm run verify:build --prefix client
npm start --prefix server
```

The migration is already applied locally. The repository’s existing Render bootstrap now applies the additive operations upgrades under a transaction/advisory lock before the API starts, while retaining its existing public-data and initial-admin safeguards. Other hosts can use the migration command above. Publish `client/dist`; retain the existing /api proxy, cookie/origin configuration, SPA fallback and unbuffered SSE responses. The existing PostgreSQL pg_dump tool is needed for migration backups. No Python, new paid service, Redis or hosting change is required.

## Verification

| Check | Result |
| --- | --- |
| Affected backend regression rerun | 38/38 passed |
| Final terminal-operations and arrival-estimator suites | 27/27 passed; overlapping coverage with the regression rerun |
| Admin transportation-type API contract after browser-found serialization fix | 1/1 passed |
| Broader API, municipal workflow and event checks | 42 passed in the broader run; its two affected failures were corrected and verified in the subsequent reruns above |
| Frontend lint, static checks, unit tests and production build | Passed; 19/19 tests, 196 modules, 952 imports, 1788 build modules |
| Final Chromium browser run | 7/7 passed, including live guest/map updates, four-status automatic bus events and return countdowns, read-only admin monitoring, offline recovery, and 390/768/1440px layouts |
| Mobile accessibility | No WCAG 2 A/AA or WCAG 2.1 AA violations on tested screens |
| Installed-data comparison against the pre-refactor backup | All 553 original rows across 43 tables unchanged |
| No-Python source/dependency guard | Passed; no dependencies were added by this refactor |
| Backend ESLint and Git whitespace check | Passed |

Test databases contain explicitly synthetic fixtures and are isolated from the installed database. The production data comparison checks typed values and row counts against the dump taken before this refactor. Counts from overlapping test runs are not additive.

## Modified files

| Area | Files |
| --- | --- |
| Database | `database/migrations/013_automatic_bus_tracking.sql`, both baseline schemas, migration README, `server/src/scripts/migrateTerminalOperations.js` |
| Automatic events | `server/src/modules/vehicles/driver-bus.service.js`, `availability-report.service.js`, `terminal-availability.service.js`, `operations.service.js` |
| Arrival estimates | `server/src/modules/vehicles/arrival-estimate.service.js`, `bus-monitor.service.js` |
| Integration | Driver vehicle/dashboard controllers, operations controller |
| Driver controls | `DriverStatusActions.jsx`, `DriverDashboard.jsx`, `DriverVehicles.jsx`, `AvailabilityBadge.jsx` |
| Admin/commuter | `AdminAvailability.jsx`, `CommuterDashboard.jsx`; removed redundant `BusOperationsPanel.jsx` |
| Public summaries | `AvailabilitySummary.jsx`, `BusMonitor.jsx`, `TerminalAvailability.jsx`, `monitoring.js`, route cards/detail and journey cards |
| Tests | Backend estimator/operations suites, assignment fixture cleanup, frontend tests, terminal-operations and existing driver browser flows, isolated E2E fixture |

## Remaining limitations

Arrival/departure times are driver-confirmed status update times, not GPS detections. A driver who forgets to change status cannot be physically detected. The presence lease requires the driver workspace to remain visible/connected. Historical predictions require sufficient consistent trips and may be unavailable initially; they remain estimates and do not account for live traffic. Schedules remain dated records. Multiple API processes synchronize through the 30-second snapshot fallback when an immediate SSE notification is processed by another instance.

Pre-existing workspace changes, application records, authentication, verification, terminal approval, routes, fares and map functionality are retained.

# NaicGo public landing page and guest access

## Diagnosis

The local MariaDB snapshot contained 13 terminals, all with `publication_status='draft'`. Ten were operationally inactive and three had unknown operational status. The three route records were inactive and unverified. The three fare records were unverified confirmation entries with no current fare.

The administrator directory reads the draft inventory. The guest directory uses `publicTerminalSql`, which requires a published research profile, eligible operational status, Naic location evidence, and a supported vehicle type. The guest requests to `/api/overview`, `/api/terminals?map=1`, `/api/routes`, and `/api/fares` returned HTTP 200 and empty public collections. The difference in visibility came from publication status.

The original landing page also took its cards from the six-record featured section of `/overview` and its pins from a capped terminal list. That design could omit approved records even after publication. Session inspection found a separate race. A pending `/auth/me` response could write old session state after logout, and the navigation callback was skipped when the logout request failed.

## Changes

- The landing page takes terminal cards and Leaflet pins from the same complete `GET /api/terminals?map=1&sort=verified` response. A type filter affects both views. The map clusters nearby pins at lower zooms, and **View on Map** opens the selected terminal. Cards link to details, location evidence, and the terminal's route results.
- Destination search and the origin/destination planner use `GET /api/places` and `GET /api/routes`. Results show boarding, drop-off, ordered stops, transfers and current regular fare when available. Fare cards and the Fare Guide show published passenger fares, source, and effective date. Loading, empty, and retry states are distinct in each section.
- The existing public terminal query adds a projection of active verified TODAs whose terminal-service link is itself verified. Public route responses exclude administrative path-review fields and direct references to unpublished terminal records. Route-detail stop data remains available.
- Successful terminal, route, fare and operator changes invalidate relevant public queries through the existing update channel. Refreshing the page also fetches the current database state.
- Logout clears the server-issued HTTP-only cookie and local account state, invalidates in-flight session reads, and replaces the current location with Home. If the request fails, the session state stays available and the user receives a retry message. Private API responses use `Cache-Control: no-store`. Public browsing endpoints remain outside the authentication guard.

Marker grouping is implemented with the existing Leaflet map and its clustering plugin. [Leaflet.markercluster documentation](https://github.com/Leaflet/Leaflet.markercluster)

## Files changed

| Area | Files |
| --- | --- |
| Landing and linked public views | `client/src/features/home/pages/Landing.jsx`, `client/src/features/routes/components/RouteCard.jsx`, `client/src/features/routes/pages/RouteFinder.jsx`, `client/src/features/fares/pages/FareGuide.jsx`, `client/src/features/terminals/utils/terminalMarkers.js` |
| Maps and navigation | `client/src/shared/components/maps/MapView.jsx`, `client/src/shared/styles/index.css`, `client/src/shared/layouts/PublicLayout.jsx`, `client/src/shared/layouts/DashboardLayout.jsx`, `client/package.json`, `client/package-lock.json` |
| Session and refresh | `client/src/shared/context/AuthContext.jsx`, `client/src/shared/services/api.js`, `client/src/shared/services/dataEvents.js`, `server/src/modules/auth/auth.controller.js`, `server/src/shared/middleware/auth.js` |
| Public API and SQL | `server/src/modules/terminals/public-terminals.controller.js`, `server/src/modules/terminals/terminal-events.js`, `server/src/modules/routes/route.service.js` |
| Verification | `scripts/check-public-landing.cjs`, `docs/public-landing-audit.md` |

The live database still needs document-backed administrator approval for terminal candidates, and separately approved route and fare entries, before the landing page can display them. This implementation required no schema migration. Browser fixtures use a disposable database.

## Verification

- All 87 backend tests passed. The production build and source import and syntax checks passed.
- The browser test exercised the production build in Edge. It confirmed direct guest visits and refresh, the empty-published-data state, a terminal created and approved through the admin API, a labeled published unverified terminal, and a hidden draft. It also checked verified TODA details and public API requests with an invalid session cookie.
- Browser checks passed for type filters, clustered pins, focused map popups, origin and destination search, ordered stops, fare source and price, terminal route links, request failure and retry, successful sign-in to the commuter dashboard, a recoverable logout failure, and successful logout followed by Home and refresh. Private APIs and dashboard access were denied to the guest.
- Navigation and layout passed checks at 320, 390, and 768 px. Desktop and mobile screenshots were inspected with the isolated fixture data.

The browser check is reproducible with `node scripts/check-public-landing.cjs` while the UI is running. It uses Playwright, with `PLAYWRIGHT_MODULE` available for pointing to an existing installation and `UI_BASE_URL` for testing a different preview port.

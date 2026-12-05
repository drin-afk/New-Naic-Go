# NaicGo UI/UX audit and redesign

## Audit before implementation

The existing application is React 18/Vite with React Router, Tailwind, Lucide and Axios. Express/MySQL provides public transportation information and cookie-based authentication. Google Maps is the primary mapping provider; Leaflet/OpenStreetMap already supplies a fallback. No replacement application, database migration or additional paid API is needed.

The route inventory covers public discovery, route and terminal details, transportation categories, fares, advisories, information and authentication; commuter profiles and private complaints; driver vehicles, availability, assignments and update requests; and admin transportation, people, reports, analytics and audit management. Shared layouts, ResourceManager, Table, Modal and form fields offer the largest opportunity for consistent improvements.

| Finding | Effect | Implementation priority |
| --- | --- | --- |
| Seven primary navigation links plus account actions | Navigation collapses early and obscures the main tasks | Short primary navigation; retain secondary destinations in an accessible menu/footer |
| Hero decoration precedes the search form | First-time commuters must scroll past promotion to plan a trip | Put labelled search directly alongside the interactive map |
| Filters, map and results stack within the results column | Hard to compare a route with its geography | Two-column results/map workspace and an expandable map on phones |
| Warm reds, dense badges and inconsistent spacing | Weak hierarchy and an inconsistent transport identity | Shared maroon, neutral and semantic tokens with restrained surfaces |
| Small buttons, pagination and map controls | Difficult operation on lower-resolution phones | Comfortable touch targets, wrapping toolbars and responsive grids |
| Fixed-width filter grids inside a sidebar layout | Content can crowd or overflow at tablet/laptop widths | Container-aware grids and locally scrolling data tables |
| Modal lacks focus trapping; effect depends on unstable callbacks | Keyboard focus can escape or reset during editing | Stable dialog lifecycle, focus containment and restoration |
| Error/hint text lacks field associations | Assistive technology misses guidance and validation | Connect controls to messages with aria-describedby |
| Clickable table rows only support pointer input | Report detail navigation is unavailable by keyboard | Keyboard activation and labelled table scroll regions |
| Map recreation on marker changes and incomplete coordinate validation | Unnecessary work and misleading pins for null coordinates | Validate coordinates, observe map resizing and retain existing providers |
| Eager page imports | All role-specific screens load for guests | Lazy-load route screens behind a shared loading boundary |

Existing strengths to retain: guest route access, database-backed fare and availability information, demo and verification labels, explicit source/accuracy notices, server validation, success toasts, report reference numbers, role guards, admin filters and pagination. Current uncommitted terminal editor and directions work must be preserved.

## Verification

Browser tests with fixture API responses are interface tests only; they do not establish that authentication, MySQL, Google directions or other external services work in the deployment.

## Implemented redesign

- Shared tokens now use primary maroon `#800020`, dark maroon `#5C1025`, white, `#F8F9FA`, `#202124`, `#64748B` and light neutral borders. Surface shadows, corner radii, spacing and typography are consistent across public, authentication and account pages.
- The landing hero uses the requested headline and subtitle, with route search in the first section alongside the existing interactive map. Existing transport categories, terminals, fare information, safety information and accuracy labels remain database-backed.
- Primary navigation now emphasizes Home, Find Routes, Terminals and About. All transportation categories, fares and road advisories remain accessible through Travel information and existing links. Mobile navigation scrolls within the available viewport and closes with Escape.
- Search includes unique field identifiers, existing place suggestions and a labelled swap button. Blank searches still browse routes; no new search constraints or APIs were introduced.
- Route Finder has a side-by-side route/map workspace from 1024px, with map selection buttons and matching selected-card states. On smaller screens, the map expands independently from the results. Existing transfers, suggestions, fare filters, availability filters and route detail links are preserved.
- Maps retain Google Maps and the existing Leaflet fallback. Both render distinct bus, jeepney and tricycle terminal symbols when a single transport type is known. Leaflet markers support keyboard activation. Coordinate checks reject missing/out-of-range values; ResizeObserver keeps maps usable when panels resize or become visible. Empty-coordinate notices leave zoom controls clear.
- Commuter search precedes report statistics. Driver pages prioritize availability and show existing assignment, vehicle and report information. Admin pages share a neutral sidebar, clear active states, compact statistic cards, wrapping filters and locally scrolling tables. All existing management capabilities and permissions remain intact.
- Controls use 44px minimum primary touch targets, 16px form text and wrapping layouts. Filter grids wait until sufficient width is available; pagination wraps rather than widening the page. Fixed two-column driver edit fields become single-column on phones. Long status badges wrap within their containers; success text uses a darker green with a checked 5.80:1 contrast ratio against its pale green surface.
- Shared dialogs contain keyboard focus, close on Escape, restore focus and avoid resetting the active field when typing. Form hints/errors are associated with inputs, selects, textareas and checkboxes; validation focuses the first invalid control. Report table rows support Enter and Space. Password visibility has a full touch target and space inside the input.
- Route screens load on demand. Navigation remains present while page content loads. The main JavaScript bundle fell from approximately 660.24 kB (191.42 kB gzip) to 270.12 kB (88.85 kB gzip); route and map chunks load separately. This is a bundle-size measurement, not a measured network speed improvement.

No backend source, schema or authentication changes were made for this redesign. Existing uncommitted terminal/directions changes were retained. No runtime dependencies or transportation records were added.

## Files changed for this redesign

Paths are relative to the repository root. This list deliberately excludes unrelated changes that were present before the redesign.

| Area | Files |
| --- | --- |
| Branding and tokens | `client/index.html`, `client/public/favicon.svg`, `client/tailwind.config.js`, `client/src/shared/styles/index.css`, `client/src/shared/components/Logo.jsx` |
| Routing and layouts | `client/src/app/App.jsx`, `client/src/shared/layouts/PublicLayout.jsx`, `client/src/shared/layouts/DashboardLayout.jsx` |
| Public discovery | `client/src/features/home/pages/Landing.jsx`, `client/src/features/routes/components/RouteSearchForm.jsx`, `client/src/features/routes/components/RouteCard.jsx`, `client/src/features/routes/pages/RouteFinder.jsx`, `client/src/features/routes/utils/routeMapData.js`, `client/src/features/terminals/pages/Terminals.jsx`, `client/src/shared/components/maps/MapView.jsx` |
| Account and role screens | `client/src/features/auth/components/AuthShell.jsx`, `client/src/features/auth/pages/Login.jsx`, `client/src/features/dashboard/pages/CommuterDashboard.jsx`, `client/src/features/dashboard/pages/DriverDashboard.jsx`, `client/src/features/dashboard/pages/AdminDashboard.jsx`, `client/src/features/vehicles/pages/DriverVehicles.jsx`, `client/src/features/users/pages/AdminUsers.jsx`, `client/src/features/analytics/pages/AdminAnalytics.jsx` |
| Shared controls and behavior | `client/src/shared/components/admin/ResourceManager.jsx`, `client/src/shared/components/ui/Badge.jsx`, `Checkbox.jsx`, `Field.jsx`, `Input.jsx`, `Select.jsx`, `Textarea.jsx`, `Modal.jsx`, `Table.jsx`, `Pagination.jsx`, `StatCard.jsx` (all under the same UI directory); `client/src/shared/hooks/useForm.js`, `client/src/shared/hooks/useDialogFocus.js` (new) |
| Audit and verification | `docs/ui-ux-redesign.md`, `scripts/check-ui.cjs` (new), `scripts/check-ui-states.cjs` (new) |

## Test results

- `cd client; npm run build`: passed. No oversized-chunk warning remains.
- `node scripts/check-structure.cjs`: passed; 188 source files, 805 local imports, backend syntax checks.
- `cd server; npm test`: **46 passed, 3 failed** out of 49. The failing cases expect absent seed records: directional route `DEMO-J01`, obstructed route `DEMO-T01`, and assigned vehicle `DEMO-JEEP-001`. The database was not reseeded or replaced to make tests pass. Passing tests include real database health, guest terminal access, route type/empty results, registration, login permissions, complaint privacy, driver approval, logout, terminal validation and walking-directions service checks.
- No lint or type-check scripts are configured in the existing frontend package. The production build and structure/import checks were executed instead; no claim of ESLint or TypeScript validation is made.
- Live-data browser checks: **376 checks passed**, covering 46 existing public/role screens at **320, 360, 375, 390, 430, 768, 1024 and 1440px**, plus interactions. Checks verify no horizontal document overflow, no primary form cropping, actual API-backed pages, guest search and swap, expandable maps, mobile navigation, real login/logout for all three roles, report validation, and terminal editor focus containment. Temporary role accounts are deleted after the check.
- Browser-only state checks: **41 checks passed**, including populated route results/details, selected map routes, keyboard marker popups, empty/error/loading states, driver vehicle cards, availability dialogs and submission payloads at every requested width. Fixtures are explicitly test/demo data intercepted in the browser; they are never stored or shipped as transportation data.
- Both completed browser runs recorded **zero page runtime errors**.

The browser scripts use an optional external Playwright installation and Microsoft Edge. Set `PLAYWRIGHT_MODULE` to its module path and `UI_BASE_URL` to the running Vite origin when needed. The live-data script starts the unchanged API in its existing test mode to avoid rate limiting repeated viewport checks. Screenshots and JSON reports are written to `UI_ARTIFACT_DIR` or the OS temporary `naicgo-ui-artifacts` directory.

## Remaining limitations

- The local database currently has one terminal and no published routes or fares. Live route/fare/transfer and assigned-driver availability behavior therefore cannot be established from that database. The corresponding populated UI was verified with isolated browser fixtures; existing backend tests requiring absent demo records still fail.
- The OpenStreetMap fallback and its actual terminal marker were checked. Google Maps JavaScript/Directions and walking-route provider success against a deployed key were not exercised. Existing walking-route service tests use provider mocks.
- No production deployment, production account testing, real mobile hardware test, automated contrast audit or full screen-reader audit was performed. Browser checks use desktop Edge at representative mobile viewport sizes.
- Existing Contact copy still asks the research team to supply its official contact details. No contact information, transport availability, fares, travel times or statistics were invented.

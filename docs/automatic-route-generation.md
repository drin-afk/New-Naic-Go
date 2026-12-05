# Automatic route generation — 26 November 2026

The Admin Routes editor now follows **select/place origin → select/place destination → automatic road suggestion → review → draft/publish**. The existing React, Express, MySQL and Leaflet implementation was modified; no paid service, map API key, new package or schema migration was introduced.

## Causes found

- Some real terminals, including Naic Baby Bus and Naic–Trece, have no reliable saved coordinates. The previous form did not offer an origin-pin placement control.
- Selecting or naming endpoints cleared coordinates. Numbered waypoint markers could cover the origin circle, and map bounds were fitted only once. Per-route coordinates were also overwritten by terminal master coordinates on save and in public marker projection.
- The active environment contained neither an OSRM URL nor an OpenRouteService key. The optional OSRM integration therefore stayed disabled while the form directed users toward mandatory manual tracing.

## Changes

The default editor has five controls: **Set Origin Pin, Set Destination Pin, Use Terminal Location, Regenerate Route and Reset Pins**. Origin pins are green, destinations maroon; both are draggable and have name/location/transport popups. Bounds include both pins and all stored/generated road geometry. There are no default segment buttons, numbered waypoint markers, drawing instructions or Use Drawn Route button.

Terminal selection restores saved coordinates automatically. Missing coordinates can be supplied on the map. Named manual boarding points are created/reused atomically with draft routes; explicit confirmed publication can publish the reviewed boarding location in the same transaction. Existing terminal pins are not silently relocated. A per-route boarding adjustment must still match the selected published Naic boarding area within the existing 250 m limit. Disputed identities remain subject to Terminal Management review.

Destination lookup searches saved real terminal and route-stop coordinates, including external destinations. A configured geocoder is queried only after an explicit submitted search. New names/coordinates are never guessed from an address.

Both pins trigger routing after a 700 ms debounce. Marker changes cancel obsolete browser/server requests; stale results cannot replace the latest path. Provider calls are serialized at least 1.1 seconds apart, cached for 24 hours (200 successful responses), bounded to eight pending jobs, and capped at 60 external public-demo calls/hour/process. Identifying User-Agent and X-Client-Id headers are supplied. Timeout, malformed response, unreachable/restricted road, ferry and provider failure states retain the pins and supply actionable messages without drawing a substitute line.

Verified matching service geometry is preferred over generic driving suggestions. Opening any saved route restores its geometry without requesting a provider. Multi-leg saved routes remain compatible; exceptional via-road and transfer adjustments are in the collapsed **Advanced Route Adjustments** section. Intermediate passenger stops remain in a separate collapsed information section.

## Routing configuration and road restrictions

The active local development environment now has OSRM and Valhalla URLs. Bus/jeepney use OSRM. The public OSRM service returned HTTP 400, `Exclude flag combination is not supported`, for motorway avoidance. It could not reliably provide the required restricted-road option for tricycles.

Tricycle proposals therefore use Valhalla's `motor_scooter` model with highway, toll and ferry exclusions. Responses must explicitly report no highway, toll or ferry; unsupported/incomplete/restricted responses are withheld. This costing model is a conservative small-motor-vehicle approximation; municipal administrators must still check tricycle-specific local permissions and the actual service alignment. See [OSRM API](https://project-osrm.org/docs/v5.24.0/api/), [Valhalla costing/exclusions](https://valhalla.github.io/valhalla/api/route/api-reference/), and their [OSRM](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) / [Valhalla](https://valhalla.github.io/valhalla/start/introduction/) demo usage guidance.

Production has no implicit demo default. Configure dedicated endpoints in `OSRM_BASE_URL` and `VALHALLA_BASE_URL`, with a deployment-specific `ROUTING_CLIENT_ID`. For multiple application processes use shared rate limiting or a common routing gateway. Before public end-user use of a provider's demo service follow its notification guidance; this task configured and tested local development only.

## Persistence and approval

Route-specific endpoint pairs remain in `route_stops`; terminal/type associations stay in their existing tables. Complete geometry, measured road distance, provider, review status and optional routing duration remain in `route_paths` and its existing segment JSON. Drafts retain their proposed paths and time estimates. Published commuter pages load stored geometry/time instead of querying a routing engine.

Publication still requires valid coordinates, a linked published Naic origin supporting the selected type, meaningful road geometry, review of every segment, source/municipal confirmation and an explicit accuracy decision. Zero-distance traces cannot publish. A normal route needs two pins, with no three-waypoint requirement. All generated suggestions remain unapproved until review. Road distance is measured along the trace; travel time is labelled a routing estimate rather than a transport timetable.

## Validation

- Full backend suite: **145 tests** (including 12 automatic-routing integration tests).
- Frontend: **12 tests**, lint and production build.
- Existing workflow browser regression: **48 checks**, including terminal/route/fare publication, driver assignment/status and guest advisory updates at mobile/desktop sizes.
- Automatic editor browser workflow: **19 checks passed**, zero application errors: manual and saved-terminal origins, saved missing-coordinate terminal, all mode colors, two-pin generation, save/reopen, publication, commuter restoration, cancellation, failure recovery, unsaved-edit retention, stable marker position, legacy Saulog/PITX geometry, and 320/390/768/1440 px layouts. Uses a disposable copy of real transportation records plus labelled synthetic fixtures.
- Live provider smoke test with saved Saulog/Hillsview coordinates: OSRM bus/jeepney **94 points, 3.053 km, 175.1 s**; restricted-road Valhalla tricycle **95 points, 3.053 km, 468.65 s**. These are driving suggestions, not confirmation of a public transportation service or schedule. See [live results](automatic-route-generation-smoke.json).
- The browser also renders an actual OSRM road response for the saved Saulog/Hillsview pin pair. Synthetic fixture geometry is used only for deterministic interaction/outage tests; it is never imported into operational records.

API/browser tests use temporary schemas and ephemeral API ports. The actual transportation records and approved routes were not edited to perform these tests, and port 5000 was not occupied by another test server. The running API returned healthy API/database status and the existing approved Saulog/PITX route returned its stored 918-point trace. See [browser results](automatic-route-generation-ui-results.json), [existing workflow results](automatic-route-generation-regression-results.json), and [final verification](automatic-route-generation-verification.json).

## Principal files

- `client/src/features/routes/components/RoutePathEditor.jsx` and `pages/AdminRoutes.jsx`
- `client/src/features/routes/utils/routeMapData.js`, `routeGeometry.js`
- `client/src/shared/components/maps/MapView.jsx`
- `server/src/modules/routes/route-path.controller.js`, `route-path.service.js`, `osrm.service.js`, `road-request.service.js`, `tricycle-routing.service.js`, `route-boarding.service.js`, `admin-routes.controller.js`, `route.validators.js`
- `server/src/modules/admin/admin-options.controller.js`, `server/src/modules/terminals/geocoding.controller.js`, `server/src/routes/admin.routes.js`, `server/src/config/env.js`, server environment/example
- `server/tests/automatic-routing.test.js`, API contract fixture, frontend tests, browser regression scripts and setup/API documentation

## Pin blink/reset correction

A user-reported reset was reproduced after a road-preview request: the unsaved route name returned to the saved Saulog/PITX name. Both the Axios interceptor and server event middleware incorrectly classified `POST /admin/routes/road-preview` as a saved transport mutation. The resulting background refresh briefly replaced the edit form with a loading modal, unmounting its state. The map additionally removed/recreated endpoint markers and refitted its bounds on every route update.

Road/fare previews are now excluded from mutation notifications on both sides. The open editor holds its initially loaded route/options until it closes, so later data refreshes cannot discard unsaved edits. Endpoint markers persist and move in place; road overlays update independently. Manual pin placement keeps the current viewport, with bounds adjusted only when necessary to show a road trace outside it. Map animations are disabled during these automatic updates.

The original failing browser case now passes after waiting beyond the refresh interval, and after a separate background data notification. It also checks that the same map/marker DOM instances remain connected. A manual two-pin case verifies the origin's screen position remains unchanged after generation. Four notification unit tests plus 16 existing municipal integration tests passed (**20 backend regressions**); all **12 frontend tests**, lint, production build and **19 route-editor browser checks** passed. Saved transport changes continue to notify public views.

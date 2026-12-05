# Terminal, route and road-map integration

Implemented in the existing NaicGo React/Vite/Tailwind and Express/MySQL project. The existing terminal IDs, operator registry, authentication, fares, assignments, driver reports, route search and alternatives are retained.

## Database and imports

Migration `003_route_paths.sql` adds `route_paths` and `route_research_candidates`. No existing columns or verified terminal records were replaced. `route_paths` stores per-segment GeoJSON LineStrings, transport types, ordered waypoints, transfer terminal IDs, explicit road-review flags, evidence, approval, calculated distance and reviewer. Geometry remains separate from terminal coordinates.

The ten terminal records from the previous research integration were reused. Saulog and Naic Jeepney Terminal retain their existing source-supported coordinate pairs; the other eight candidates have no inferred pin. The importer never decodes their short plus codes or changes verified terminal values. CN TODA and NC TODA remain separate.

Four inactive/unverified routes were imported with origin terminal IDs and ordered origin/destination stops:

| Application identifier | Origin | Destination |
| --- | --- | --- |
| BUS-NAIC-PITX-001 | Existing Saulog record | PITX, Parañaque |
| BUS-NAIC-TANZA-001 | Naic Baby Bus Terminal | Tanza, Cavite |
| JEEP-NAIC-TRECE-001 | Naic–Trece Jeepney Terminal | Trece Martires |
| JEEP-NAIC-INDANG-001 | Naic–Indang Jeepney Terminal | Indang |

Four additional research entries—TRI-NC-001, TRI-CN-001, TRI-CIUDAD-001 and TRI-GRAND-001—have **null destinations and no route ID**, and appear in the admin Routes page's incomplete-research panel. They cannot masquerade as complete services. The existing route table requires a destination, so incomplete tricycle coverage is stored separately until documented.

These identifiers are application codes, not LTFRB route codes. Other new routes can leave the code blank to receive a unique transport-prefixed UUID-based code, protected by the existing database unique index.

Run from the repository root:

```powershell
rtk proxy node server/src/scripts/importRouteCandidates.js
rtk proxy node server/src/scripts/importRouteCandidates.js --apply
```

The first command prints the plan. Applying runs the existing backed-up terminal reconciliation first, validates its success, applies the additive migration and imports candidates transactionally. It is restricted to the configured local `naicgo_db`. A real second run added **zero routes**, skipped all eight existing research identities, and created **zero geometries**. Full database backups are in ignored `database/backups/`; the first route-import backup is `naicgo_before_research_2026-11-14T04-34-16-116Z.sql`.

## Routing and map behavior

The administrator's route map reuses Leaflet/OpenStreetMap. The server-only road-suggestion endpoint uses the existing `OPENROUTESERVICE_API_KEY` and the OpenRouteService `driving-car/geojson` endpoint. No public demonstration routing server is used and no key reaches the browser. The [provider's documentation](https://github.com/GIScience/openrouteservice/blob/main/docs/api-reference/endpoints/directions/requests-and-return-types.md) describes GeoJSON LineString responses; a driving suggestion does not establish an authorized PUV path.

The editor supports adding map waypoints, dragging, reordering and deleting them, requesting a fresh road suggestion, importing/replacing a documented GeoJSON LineString, restoring the saved geometry, and multiple transfer segments. Editing points invalidates the old suggestion; a failed provider request leaves no invented distance. Imported coordinates are validated before preview. Bus segments are maroon, jeepneys blue and tricycles orange.

Distance is recomputed along the saved geometry's vertices, never directly between origin/destination. The approved Distance field stays empty until approval; provider suggestions show their provisional trace distance separately. Manually imported traces are recomputed on save. The backend ignores submitted route distances in favor of the reviewed geometry calculation.

Verification requires an explicitly selected date, meaningful evidence, strictly checked road-review flags and valid geometry for every segment. It also checks saved endpoint coordinates against the trace, an approved Naic origin terminal, verified transfer terminals and continuity at transfers. Generic driving directions never mark a route verified automatically. For a validated origin that is not already a terminal, first register it as an evidenced Naic loading point and approve its location/scope; verified routes currently require that origin ID.

Commuter route maps use persisted geometry only when both its approval and route verification are valid. Draft traces are omitted from public responses. Existing stop diagrams remain dashed and labelled as straight stop sequences, not road paths. The previous on-demand Google driving overlay is no longer requested on commuter route-detail/finder maps. Approved transfer locations receive labelled markers. Existing route results, terminal details, fares and driver-reported availability remain database-backed.

## Manual workflow

1. **Add a terminal:** open Terminals → Add terminal. Search saved addresses/landmarks, or place the exact boarding pin on the existing map. Saved-address search only reuses documented coordinates; it does not guess coordinates for a new address. Enter source evidence and leave unknown fields empty. Save as Unverified.
2. **Verify the terminal:** confirm Naic jurisdiction, main-road scope, actual boarding location, category and supported services. Record the verification date/source and approve directory publication explicitly. A map pin alone is insufficient.
3. **Create a route:** open Routes → Add route. Select transportation, search the existing origin terminal and enter a documented destination/endpoint, including an external municipality where appropriate. Origin selection copies its recorded coordinates without inventing a destination pin. Review/edit the suggested name; leave the code empty for an application identifier if desired. Existing route code/name/origin/destination/status/date/transfer fields are preserved.
4. **Draw/review the road path:** add a segment; use known stop coordinates, then add confirmed road points or endpoint coordinates. Request a suggested road path, or import a documented GeoJSON LineString. Drag/reorder/delete waypoints and recalculate as needed. Inspect the full road trace against field/operator evidence. JSON replacement permits exact manual geometry corrections.
5. **Transfers:** enable the transfer checkbox, add segments, select each segment's transportation and transfer terminal, and make the traces meet at verified transfer points. Record transfer notes and the supporting service evidence.
6. **Save/reopen:** save as Unverified while incomplete. The trace, waypoints, segment types and evidence reload on reopening. Restore saved geometry discards unsaved map changes. Drafts default to inactive and remain absent from default commuter search.
7. **Publish:** once the geometry/endpoints and authorized service are confirmed, check each segment's review box, attach evidence, explicitly choose Verified and enter a review date. Set Active to make the route searchable. Reopen to see the calculated approved road distance. Any geometry edit resets the frontend verification selection and requires a fresh review.

Incomplete tricycle entries intentionally do not generate guessed service areas. Obtain authorized coverage and endpoints from the LGU/TODA before creating their complete route records; the research panel remains a reference rather than automatically filling destinations.

## Files

Created: `database/migrations/003_route_paths.sql`, `server/src/modules/routes/route-path.service.js`, `route-path.controller.js` in the same directory, `server/src/scripts/importRouteCandidates.js`, `client/src/features/routes/components/RoutePathEditor.jsx`, `server/tests/route-path.test.js`, `scripts/check-route-editor-ui.cjs`, and this report.

Modified: `database/naicgo_db.sql`; `server/src/routes/admin.routes.js`; route `admin-routes.controller.js`, `route.validators.js`, `route.service.js`; `server/src/modules/admin/admin-options.controller.js`; `server/tests/fixtures/api-routes.json`, `server/tests/research.test.js`; client `AdminRoutes.jsx`, `RouteFinder.jsx`, `RouteDetail.jsx`, `routeMapData.js`, `MapView.jsx`, and `TerminalEditor.jsx`. Earlier terminal-research files and unrelated redesign work remain intact.

## Tests and remaining limitations

- Production build and source/import/backend syntax checks passed.
- The focused research/geometry tests passed **22/22**, including draft create/save/reload, unique generated code, explicit approval/reviewer identity, computed distance, published geometry, invalid coordinates, missing provider configuration, provider-request isolation and transfer validation.
- The complete server suite retains the three pre-existing missing-fixture failures (`DEMO-J01`, `DEMO-T01`, `DEMO-JEEP-001`); those fixtures were not invented in the application database. Existing authentication, role gates, commuter complaints, driver approval and logout tests passed.
- **24 browser checks passed** at 320, 360, 375, 390, 430, 768, 1024 and 1440px, covering modal fit, map point editing, GeoJSON preview and restore controls, with zero page runtime errors. Terminal edits were not saved by these browser checks.
- **No production service geometries were created.** Real destination boarding pins, intermediate road points, transfer details, franchise/route authorization and evidence still require LGU/operator/field confirmation. Live OpenRouteService success was not exercised; provider responses were tested with an isolated mock. Missing credentials produce a useful unavailable state rather than a straight-line fallback.
- Coordinates in manually imported traces require human road-network/service review; the software can validate structure, continuity and endpoint alignment but cannot prove franchise authorization. No real mobile GPS, Google Maps success-path, official fare matrix or current departure schedule was verified in this work.

Use this report with `docs/terminal-research-import.md` for the earlier terminal/operator inventory, source references, coordinate limitations and LGU follow-up checklist.

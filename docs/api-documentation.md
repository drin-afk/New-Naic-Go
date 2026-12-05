> Current transport workflow: see [practical transportation report](practical-transport-report.md). Normal terminal and route saves publish active records without accuracy_confirmed or evidence. POST /admin/terminals requires name, vehicle_type_ids and a valid Naic latitude/longitude pair; address is optional. POST /admin/routes requires name, vehicle_type_id and origin/destination stops. A stop can reference terminal_id or provide name and coordinates. The origin is an existing Naic terminal. Optional fare saves a regular fixed fare atomically. Generated geometry is publicly available with generated=true; needs_recalculation=true suppresses outdated geometry. GET /locations/search supports public submitted address searches. DELETE /admin/terminals/:id and DELETE /admin/routes/:id safely archive records with dependency checks. Existing auth and role gates remain unchanged.

# NaicGo REST API

Base URL (development): `http://localhost:5000/api` — the React app calls it as `/api` through the Vite proxy.

## Conventions

- **Authentication:** `POST /auth/login` sets an HTTP-only, `SameSite=Lax` cookie `naicgo_session` (JWT, default 8 h). Browsers send it automatically; JavaScript cannot read it. `Secure` is enabled in production.
- **Authorization:** role and account status are re-read from MySQL on every request — never taken from the client.
- **Success:** `{ "success": true, "data": …, "meta": { page, pageSize, total, totalPages } }` (`meta` only on paginated lists)
- **Errors:** `{ "success": false, "message": "…", "errors": [{ "field": "email", "message": "…" }] }`
- **Pagination:** `?page=1&pageSize=20` (max 100–200 depending on endpoint)
- **Status codes:** 200 OK · 201 Created · 400 Bad request · 401 Not authenticated · 403 Forbidden · 404 Not found (also returned for other users' private records) · 409 Conflict/duplicate · 413 Too large · 422 Validation failed · 429 Rate limited · 503 Database unavailable
- **Rate limits:** 1000 req/15 min per IP overall; auth 20/15 min; password reset 5/h; complaints 5/h.
- **CSRF defence:** state-changing requests with an `Origin` header must come from `CLIENT_ORIGIN`.

---

## Health

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | — | API + database status |

## Authentication `/auth`

| Method | Path | Auth | Body | Notes |
|---|---|---|---|---|
| POST | `/auth/register-commuter` | — | `full_name, username, email, password, confirm_password, accept_terms, contact_number?` | Creates active commuter, logs in, sends verification link |
| POST | `/auth/register-driver` | — | above + `vehicle_type (tricycle\|jeepney\|bus), operator_name?, association_name?, vehicle_details?` | Creates **pending** driver; admins notified |
| POST | `/auth/login` | — | `identifier` (username or email), `password` | Generic error for unknown user / wrong password |
| POST | `/auth/logout` | — | — | Clears cookie |
| GET | `/auth/me` | any | — | Current user + unread notification count |
| POST | `/auth/forgot-password` | — | `email` | Always same response; 30-min single-use token |
| POST | `/auth/reset-password` | — | `token, password, confirm_password` | |
| POST | `/auth/verify-email` | — | `token` | 24-hour token |
| POST | `/auth/resend-verification` | any | — | |
| PATCH | `/auth/password` | any | `current_password, new_password, confirm_password` | |

Password rule: ≥ 8 characters with uppercase, lowercase and a number.

## Public transportation (no login)

| Method | Path | Query | Description |
|---|---|---|---|
| GET | `/overview` | — | Landing counts, featured terminals, popular destinations, `contains_demo_data` |
| GET | `/places` | `q` | Autocomplete of terminal/stop/origin/destination names |
| GET | `/vehicle-types` | — | Tricycle, jeepney, bus with route/terminal counts |
| GET | `/terminals` | `q, type, sort (name\|routes\|updated\|verified), page, pageSize` | Active terminals |
| GET | `/terminals/:id` | — | Terminal + vehicle types, routes (with availability), destinations, availability, active notices |
| GET | `/routes` | `from, to, type, terminal, maxFare, available=true` | **Route finder.** Returns `{ results, connections, suggestions }` |
| GET | `/routes/:id` | — | Route + ordered stops, terminals, current fares, fare history, availability, notices, documented alternatives |
| GET | `/routes/:id/alternatives` | — | Active verified obstructions + documented alternatives |
| GET | `/fares` | `type, q, route_id` | Current published fares |
| GET | `/availability` | `route_id, terminal_id, type` | Latest driver report per vehicle with `is_fresh` |
| GET | `/road-obstructions` | `include_resolved=true` | Published, verified notices with documented alternatives |

### Route finder logic

- A route matches when `from` matches its origin or a documented stop/terminal **before** the stop matching `to` (direction-aware).
- `connections` combine two documented routes only where they share a documented stop or the same terminal; they are labelled as requiring a transfer.
- `suggestions` (only when nothing matches) list documented routes touching either place.
- Nothing is invented: no data → empty arrays.
- Each result's `availability` = `{ available, unavailable, temporarily_suspended, outdated, latest_report_at, vehicles[] }`. Reports older than `AVAILABILITY_FRESH_MINUTES` count as `outdated`.

Example:

```
GET /api/routes?from=Town%20Proper&to=Highway%20Junction&type=jeepney
```

```json
{
  "success": true,
  "data": {
    "results": [{
      "id": 1, "code": "DEMO-J01", "name": "Town Proper – Highway Junction (Jeepney)",
      "vehicle_type": "jeepney", "is_demo": true, "verification_status": "demo",
      "match": { "kind": "direct", "boarding": "DEMO Terminal A – Town Proper", "dropoff": "DEMO Terminal C – Highway Junction" },
      "fare": { "fare_type": "range", "amount_min": 14, "amount_max": 20, "label": "₱14.00 – ₱20.00" },
      "stops": [ … ], "terminals": [ … ], "availability": { "available": 1, "outdated": 0, … }, "obstructions": []
    }],
    "connections": [], "suggestions": []
  },
  "meta": { "count": 1, "query": { "from": "Town Proper", "to": "Highway Junction", "type": "jeepney", "terminal": null } }
}
```

## Notifications (any logged-in user)

| Method | Path | Description |
|---|---|---|
| GET | `/notifications?unread=true&page=` | Own notifications (`meta.unread`) |
| PATCH | `/notifications/:id/read` | Mark own notification read |
| POST | `/notifications/read-all` | Mark all read |

## Commuter `/commuter` (role: commuter, active)

| Method | Path | Body / Query | Description |
|---|---|---|---|
| GET | `/commuter/profile` | — | Profile + report counts |
| PATCH | `/commuter/profile` | `full_name?, contact_number?, preferred_contact?` | |
| GET | `/commuter/reports` | `status, page` | **Own** reports only |
| POST | `/commuter/reports` | `multipart/form-data`: `vehicle_type*, category*, incident_date*, description* (20–3000), incident_time?, vehicle_identifier?, driver_identifier?, route_id?, terminal_id?, vehicle_id?, preferred_contact?, contact_detail?, evidence[]` (≤ 3 files, ≤ 5 MB, JPG/PNG/WEBP/PDF) | Returns `{ id, reference_no: "NG-YYYYMMDD-XXXXXX", status: "submitted" }` |
| GET | `/commuter/reports/:id` | — | Own report, public history (no internal notes), own evidence list |
| POST | `/commuter/reports/:id/responses` | `multipart`: `message`, `evidence[]?` | Adds info; `info_requested → under_review` |
| GET | `/commuter/reports/:id/evidence/:fileId` | — | Own evidence file |

Complaint categories: `scam_fraud, overcharging, misconduct_harassment, unsafe_driving, route_deviation, discrimination, other`.
Statuses: `submitted, under_review, info_requested, resolved, closed, rejected`.

Ownership is enforced in SQL (`WHERE id = ? AND commuter_id = ?`); requests for other users' reports return **404**. `admin_notes`, `driver_id`, `driver_response` and the assigned admin are never returned to commuters. A duplicate (same commuter, date, category, vehicle, route within 24 h) returns **409** with the existing reference.

## Driver `/driver` (role: driver)

| Method | Path | Requires approval | Description |
|---|---|---|---|
| GET | `/driver/profile` | No | Profile and approval state |
| PATCH | `/driver/profile` | No | `full_name?, contact_number?, operator_name?, association_name?` |
| GET | `/driver/dashboard` | Yes | Assignments, latest reports, pending requests, recent decisions |
| GET | `/driver/assignments` | Yes | Active + past assignments |
| GET | `/driver/vehicles` | Yes | Vehicles with an active assignment to this driver |
| PATCH | `/driver/vehicles/:id` | Yes | `description?, color?, capacity?` — only assigned vehicles |
| GET | `/driver/availability` | Yes | Own availability history |
| POST | `/driver/availability` | Yes | `vehicle_id, status (available\|unavailable\|temporarily_suspended), terminal_id?, note?` |
| GET | `/driver/update-requests` | Yes | Own requests |
| POST | `/driver/update-requests` | Yes | `entity_type (route\|fare\|terminal\|vehicle\|other), entity_id?, title, proposed_changes, reason?` (for `fare`, `entity_id` is the route) |
| GET | `/driver/options` | Yes | Active routes/terminals for forms |

Drivers never receive complaint data.

## Administrator `/admin` (role: admin)

All write actions are recorded in `audit_logs`.

| Area | Endpoints |
|---|---|
| Dashboard | `GET /admin/dashboard`, `GET /admin/options` |
| Terminals | `GET /admin/terminals?q&status&verification`, `POST /admin/terminals`, `PUT /admin/terminals/:id`, `PATCH /admin/terminals/:id/status {status: active\|inactive\|archived}` |
| Routes | `GET /admin/routes?q&type&status`, `GET /admin/routes/:id`, `POST /admin/routes`, `PUT /admin/routes/:id`, `PATCH /admin/routes/:id/status` — body includes `stops[] {name, terminal_id?, latitude?, longitude?, is_boarding, is_dropoff}`, `terminals[] {terminal_id, role}`, `alternative_route_ids[]` (replaced in one transaction) |
| Fares | `GET /admin/fares?route_id&current&verification&q`, `POST /admin/fares` (new current fare moves previous to history), `PUT /admin/fares/:id` |
| Vehicles | `GET /admin/vehicles`, `POST /admin/vehicles`, `PUT /admin/vehicles/:id`, `PATCH /admin/vehicles/:id/status`, `GET /admin/vehicles/:id/availability` |
| Assignments | `GET /admin/assignments?active&driver_id&vehicle_id&q`, `POST /admin/assignments`, `PATCH /admin/assignments/:id/end` |
| Drivers | `GET /admin/drivers?approval&status&type&q`, `POST /admin/drivers/:id/approve {reason?}`, `POST /admin/drivers/:id/reject {reason}` |
| Users | `GET /admin/users?role&status&q`, `PATCH /admin/users/:id/status {status: active\|suspended\|inactive, reason?}` (not for admins or self) |
| Update requests | `GET /admin/update-requests?status&entity_type`, `PATCH /admin/update-requests/:id {status: approved\|rejected\|correction_requested, review_notes}` |
| Passenger reports | `GET /admin/reports?status&category&type&assigned(me\|none)&from&to&q`, `GET /admin/reports/:id`, `PATCH /admin/reports/:id`, `GET /admin/reports/:id/evidence/:fileId` |
| Obstructions | `GET /admin/obstructions?verification&resolution&q`, `POST /admin/obstructions`, `PUT /admin/obstructions/:id` (only `verified` can be published) |
| Analytics | `GET /admin/analytics` (list), `GET /admin/analytics/:type?from&to&format=csv` — types: `terminals, routes, categories, driver_registrations, availability, fare_changes, complaints, obstructions` |
| Audit logs | `GET /admin/audit-logs?action&entity_type&actor&from&to` |

### `PATCH /admin/reports/:id`

```json
{
  "status": "info_requested",
  "public_note": "Please upload a photo of the receipt.",
  "admin_notes": "Called terminal dispatcher; awaiting log.",
  "assigned_admin_id": 1,
  "vehicle_id": 3,
  "driver_id": null,
  "driver_response": "Driver states the fare included a special trip.",
  "resolution_summary": "…",
  "rejection_reason": "…"
}
```

Allowed transitions: submitted → under_review / info_requested / rejected / closed · under_review → info_requested / resolved / rejected / closed · info_requested → under_review / resolved / rejected / closed · resolved → closed / under_review · closed → under_review · rejected → under_review.
Rules: `rejected` needs `rejection_reason`; `resolved` needs `resolution_summary`; `info_requested` needs `public_note`. Private notes are appended with author/time, never overwritten.

## Security summary

bcrypt (cost 12) password hashes · JWT in HTTP-only cookie · server-side RBAC and ownership checks · express-validator on every input · parameterized SQL only (`?` placeholders) · Helmet headers · CORS restricted to `CLIENT_ORIGIN` · Origin check on writes · rate limiting · evidence validated by magic bytes, renamed to random UUIDs, stored outside any static folder with `0600` permissions and served only through authorized endpoints with `nosniff` and a sandbox CSP · CSV exports neutralise formula injection · audit logs strip any key resembling a password/token/secret.
## Enhanced terminal administration

Administrator authentication and an active account are required.

- `GET /api/admin/terminals/duplicates?name=...&latitude=...&longitude=...&exclude_id=...` returns `{ matches, nearby_metres: 100 }` in the normal `data` envelope. Coordinates and `exclude_id` are optional. Each match includes its ID, name, address, status, reasons, distance in metres (or null), and `exact_name`. Editing excludes the supplied terminal ID. Results include archived records so administrators can review an existing terminal instead of creating it again.
- `POST /api/admin/terminals` and `PUT /api/admin/terminals/:id` accept `duplicates_confirmed: true` after reviewing non-exact matches. Exact normalized-name matches always return 409. Unacknowledged similar/nearby matches return 409. Validation errors return 422 with field errors.
- Coordinates must be supplied as a pair or both omitted/null. Verified records require both coordinates, `verification_source` (3–500 characters), and a `verified_at` date no later than today in the Philippines. `verified_by` is server-controlled. Non-verified records clear their verification date and reviewer.
- `operating_schedule` can be null or `{ days: ['mon', 'tue'], is_24_hours: false, opens: '06:00', closes: '18:00' }`. Day codes are `mon` through `sun`. At least one day is required for a structured schedule. When `is_24_hours` is true, times are stored as null. Otherwise distinct, valid `HH:MM` times are required; closing earlier than opening means the following day. The backend generates the public `operating_hours` label. Passing a null schedule and a custom `operating_hours` description preserves legacy/custom hours.
- `GET /api/admin/terminals` includes `operating_schedule`, `verification_source`, `verified_by`, and `verified_by_name`. `GET /api/admin/options` also includes the `barangays` suggestion array from non-demo terminal records.

For an existing database, apply `database/migrations/001_terminal_details.sql` once before using these fields. Current fresh-install SQL already includes them.

## Walking directions

`GET /terminals/:id` includes `walking_directions_available`, a boolean indicating whether the server routing key is configured. The key itself is never returned.

`POST /terminals/:id/directions` is public (no login required), with 20 requests/hour/IP and the usual origin checks. Body: `{ "latitude": 14.31, "longitude": 120.76, "routing_consent": true }`. Latitude/longitude identify the starting point; the destination is loaded from the active terminal record, so callers cannot supply an arbitrary routing endpoint or destination. Invalid consent/coordinates return 422, a missing terminal returns 404, and unverified/demo/missing-coordinate destinations return 400.

Success `data` contains `profile: "walking"`, `distance_metres`, `duration_seconds`, `path: [{lat,lng}, ...]`, `steps: [{instruction,distance_metres,duration_seconds}, ...]`, attribution, and destination metadata. Responses use `Cache-Control: no-store`. Starting coordinates are not stored or audit-logged. The server forwards them to openrouteservice only for the requested calculation; the route is not a guaranteed arrival time or a documented jeepney/bus/tricycle route.

Set `OPENROUTESERVICE_API_KEY` in server `.env` to enable routing. Missing configuration returns 503; a provider no-route response returns 422; unavailable/quota-limited providers return 503; invalid provider geometry/estimates return 502; network timeouts return 504. Provider credentials and raw error payloads are never returned to the client. The external Google Maps link remains available independently of this endpoint.
# Terminal research and operator registry

The main-road directory now requires active, staff-verified, non-demo terminal data and an approved `terminal_research_profiles` row with documented Naic jurisdiction, direct/accessible main-road scope and usable source-supported/field-confirmed coordinates. The same policy applies to public terminal details, overview/counts, terminal autocomplete and walking directions. Unpublished terminal detail/directions requests return 404.

Admin `/api/admin/terminals` additionally supports `type=bus|jeepney|tricycle`, `location=missing`, and `publication=review|approved|withheld`. Search includes aliases, cooperative associations, TODA names, landmarks and research destinations. Each admin result includes `research`, immutable `research_entries` and `operator_links`.

Terminal create/update accepts optional `research` and `operator_links` objects. Scope publication is independent of operational/verification status and requires evidence. Each association contains `operator_id`, `association_kind` (`documented_address` or `confirmed_service`), `verification_status` and `evidence_reference`.

Administrator-only operator endpoints:

| Method | Endpoint | Behavior |
| --- | --- | --- |
| GET | `/api/admin/operators` | Paginated operator list; `q`, `status`, `page` and `pageSize` filters |
| POST | `/api/admin/operators` | Create a normalized, duplicate-checked operator identity |
| PUT | `/api/admin/operators/:id` | Edit permitted operator fields and category links |

Operator fields include name, documented address, active/inactive state, unverified/verified state, source reference/URL, optional verification date, notes and existing `vehicle_type_ids`. Unknown supported categories stay empty. Operators never automatically create terminal pins. Admin options now include `operators`.

Public terminal list responses include category, road, landmark, coordinate evidence, source URL, documented route summaries and destinations. Search can match documented route destinations. Public detail also returns explicitly labelled operator associations, existing route/fare data and driver-reported availability; internal research notes are not public.

## Source research and official fare formulas

All `/admin/research` endpoints require an active administrator. They use the existing authentication, origin checks and parameterized database access.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/admin/research/completeness` | Live counts, route fare coverage, evidence sources and tariff candidates |
| POST | `/admin/research/run` | Starts a real source-check job; returns its ID |
| GET | `/admin/research/runs/:id` | Running/complete/failed/interrupted state and per-source results |
| GET | `/admin/research/queue?status=pending` | Evidence proposals; also accepts reviewed/rejected |
| POST | `/admin/research/review` | `{ids:[],status:"reviewed"}` or rejected; at most 100 items; does not approve transportation data |
| GET | `/admin/research/autofill?q=` | Existing terminal matches, source references, vehicle categories and operator associations |
| GET | `/admin/research/route-autofill?from=&to=` | Existing documented/research corridor matches, including inactive candidates |
| POST | `/admin/research/sources` | Registers staff-reviewed complete official fare matrix/ordinance evidence |
| POST | `/admin/research/pdf-extract` | Uploads an official PDF fare matrix/ordinance (`multipart/form-data`, field `pdf`), archives it by SHA-256, extracts text / runs OCR fallback, and returns parsed candidate fare fields & rows |
| POST | `/admin/research/pdf-draft-rule` | Saves an administrator-reviewed PDF extraction as a registered `research_sources` record and an `unverified` draft `fare_rules` candidate |
| PUT | `/admin/research/rules/:id` | Reviews an existing tariff candidate (including optional `special_trip_fare` and `stop_fares` schedule in `formula_json`) and invalidates its previous route approvals |
| POST | `/admin/research/fare-links` | Explicitly approves exact route/service-class applicability (`operator_id`, `origin_stop_id`, `destination_stop_id`, `service_type`) and documented fare distance |
| GET | `/fare-quote?routes=1,2&passenger=student` | Public quote for up to 12 ordered segments; supports `regular/student/senior/pwd` plus optional `operator_id`, `origin_stop`, `destination_stop`, and `service_type` (`standard`, `shared`, `special`) |

Source registration requires `document_title`, an official HTTPS `document_url` (`*.gov.ph` or `sbnaic.com`), `source_type` (`fare_matrix` or `ordinance_fulltext`) and a 20–5000 character `evidence_excerpt` containing reviewed provisions/page references. Registration records administrator review; it does not fetch or automatically verify that document.

Tariff review accepts `source_id`, `vehicle_class`, `fare_type` (distance/fixed), PHP `base_fare`, `base_distance_km`, `additional_rate`, `fixed_fare`, `rounding_increment`, effective dates, verification and notes. Supply monetary decimal strings: at most two decimal places for fares/rounding, three for base kilometres and four for additional per-kilometre rates. Unknown values are null. `formula_json` records `rounding` (nearest_half_up/ceil/floor), `discount_order` (before_rounding/after_rounding), `distance_rounding` (exact_metre/ceil_km), and `discount_bps` with individually documented passenger percentages in basis points. Omitted passenger discounts cannot produce discounted quotes. No default discount percentage is assumed.

Applicability body: `route_id`, `rule_id`, exact matching `vehicle_class`, `applicability_evidence` (at least 20 characters), integer `distance_metres`, and `distance_evidence` (at least 10 characters). Driving-path length is not automatically a fare distance. Editing a tariff or route clears its links' `approved_by` while retaining their evidence; reapprove them after reviewing the new terms.

Calculated quotes require an active verified route and exactly one currently effective, verified, explicitly approved rule. Tariff dates use Asia/Manila. Overlapping current tariffs with ambiguous applicability, incomplete rules and missing discounts return an unavailable calculated amount. An expired tariff does not mask a distinct current one. When no tariff is selected, a unique confirmed published fixed/special/stop-to-stop fare can supply the exact matching passenger/service/stop-pair quote. Unverified or expired distance tariffs never fall back to a stored calculated amount. A journey total remains null if any segment is unavailable.

## Simplified municipal management

See [the implementation report](system-simplification-report.md) for full field requirements and migration results. Existing terminal/route/fare/advisory create/update endpoints accept `publication_action` (`draft`, `publish`, `inactive`) and `accuracy_confirmed` (boolean). Publishing requires explicit confirmation. Actor identities and review dates come from the authenticated administrator/server; clients cannot choose them. Legacy research endpoints and their independent evidence checks remain available.

New administrator endpoints, all behind authentication, administrator role and active-account checks:

| Method | Endpoint | Body/query |
| --- | --- | --- |
| GET/POST | `/admin/transportation-types` | Create with `name`, optional `description`, `is_active`; codes follow the supported category |
| PUT | `/admin/transportation-types/:id` | `name`, optional `description`, `is_active`; existing relationships are preserved |
| GET | `/admin/locations/search?q=...` | Submitted search, minimum three characters; requires a configured geocoder |
| GET | `/admin/locations/reverse?latitude=...&longitude=...` | User-selected point; returns suggested address/barangay |
| POST | `/admin/fares/preview` | Ordinary fare body; returns amount/label/source/date without storing or publishing |
| POST | `/admin/drivers` | `full_name`, `username`, `password`, `vehicle_type_id`; optional email/contact and `vehicle_id`, `route_id`, `terminal_id` |
| PUT | `/admin/drivers/:id` | `full_name`, `vehicle_type_id`, optional email/contact; changing email resets its verification |
| PATCH | `/admin/obstructions/:id/resolve` | Resolves the notice and records the editor |

Supported daily fare types: `fixed`, `distance`, `minimum`, `stop_to_stop`, `special`, plus retained `range`/`requires_confirmation`. Distance fares require a verified official `fare_rule_id`; stop-to-stop fares require ordered `origin_stop_id` and `destination_stop_id` belonging to the route. Published fares require a source and an effective date not in the future. Publication replaces the current fare for its exact passenger/service/stop-pair context and retains history.

Drivers can optionally supply `operational_action` (`available`, `unavailable`, `on_trip`, `end_shift`) to `POST /driver/availability` together with the existing `vehicle_id`/`status` contract. On Trip and End of Shift map to `unavailable` with a descriptive note. Omitted terminal context is derived from the active assignment; explicit null means the driver is not reporting presence at a terminal.

The existing public terminal event stream also invalidates routes, fares, advisories, type lists and availability after successful relevant writes. Fare previews do not generate publication events.

## Transportation completion review

All endpoints below require an authenticated, active administrator. Paths are relative to `/api`.

| Method | Endpoint | Contract |
| --- | --- | --- |
| GET | `/admin/research/completion` | Normalized source proposals, current records, source dates, map/stops, origin dependencies, duplicate warnings, eligibility and a `revision` digest |
| POST | `/admin/research/completion/run` | Returns 202 with research run ID. Backs up before importing the checked bundle and generating bounded road proposals. Poll the existing `/admin/research/runs/:id` endpoint. |
| POST | `/admin/research/completion/review` | `{ids:[...],action:'publish'|'reviewed'|'reject',revisions:{'id':'digest'},accuracy_confirmed:true,duplicates_confirmed:true}`; 1–100 unique IDs. Confirmation is required for publication, duplicate acknowledgement when applicable. |

Changed evidence/current records return 409 and require a fresh review. Publication is atomic, processes terminal dependencies first and uses normal route publication gates. Unresolved identities, unsupported evidence targets and conflicting stop orders cannot bulk publish. Reviewing or rejecting evidence leaves operational records unchanged. Several source proposals for one facility count as one published facility. Actor and review dates are server-controlled.

`POST /admin/routes/road-preview` accepts `{waypoints:[[longitude,latitude],...],transport:'bus'|'jeepney'|'tricycle',use_verified:true}` with 2–25 valid road points. It reuses nearby matching verified single-leg service geometry first, then requests configured OSRM for bus/jeepney or restriction-aware Valhalla for tricycle. Responses include `geometry`, measured `distance_km`, optional `duration_seconds`, `duration_basis:'routing_estimate'`, `provider`, `warning`, and `approved:false`. A self-hosted OSRM tricycle provider may replace Valhalla when configured without Valhalla. HTTP 422 indicates unreachable/restricted routing; 503 indicates provider availability/allowance. Known routing failures return actionable messages and no geometry. Client disconnects cancel queued/in-flight requests. Public route detail exposes travel time only from an approved path, explicitly labelled a driving estimate.

`GET /admin/locations/destinations?q=...` searches saved real terminals and documented route stops with coordinates, plus a configured submitted geocoder. It returns `{results:[{name,address,latitude,longitude,terminal_id?}],notice}`. This supports saved destinations outside Naic without inventing coordinates or requiring a public geocoder.

Route stops now preserve supplied paired per-route coordinates, falling back to terminal coordinates only when omitted. Editing a boarding pin does not relocate an existing terminal master pin. Publication retains the existing Naic/linked-terminal/type/250-metre boarding-area/evidence/road-review/accuracy gates. A named manually pinned Naic boarding location can be saved atomically with the route by supplying `origin_location:{address?}` and, where needed, `origin_duplicates_confirmed:true`. `origin_publication_action:'publish'` together with ordinary confirmed route publication explicitly authorizes publication of a draft boarding location and filling a missing master pin. Identity disputes and unsupported transportation types remain blocked. Any route validation failure rolls back the entire operation. No schema migration is required.

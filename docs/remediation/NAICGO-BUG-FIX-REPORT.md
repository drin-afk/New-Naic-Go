# NaicGo bug fix report

Date: November 28, 2026 (Asia/Manila). Reference: the original full-system audit and its unchanged supporting artifacts.

## Executive summary

Implemented the actionable security, operational, API, map, UI and performance fixes in the existing stack. 20 findings are FIXED AND VERIFIED; three retain external/data-confirmation work, and the added CI workflow awaits remote execution. No push or deployment occurred.

Final unique automated cases: **613/613 passed, 0 failed**. See the regression report for scope and earlier corrected test attempts. The old audit's 1,164 heterogeneous assertions are not being relabeled as this run's test count.

## Preservation and recovery

- The initial Git tree had only the untracked original audit report and audit-artifacts directory. Both are retained. The tracked source checkpoint is archived under ignored database/backups/source-checkpoint.zip; baseline tests ran from its expanded copy.
- A validated SQL checkpoint preceded application edits. An independent 37-table restore passed 85 foreign-key checks before migration. A post-migration 38-table restore also passed. Dumps remain ignored/private; evidence records counts and hashes, not row contents or credentials.
- Both additive migrations were tested on disposable databases before local application. Existing user IDs, passwords, transportation IDs, coordinates, stops, fares, relationships, assignments, complaints, evidence and historical records were preserved. Old unbound verification links were intentionally invalidated.
- Final normalized comparisons preserve 36 original tables byte-for-byte in the comparison; the sole authorized original-row difference is verification-token consumption. The added columns/revocation table are documented. All nine installed public routes remain searchable with their original directional behavior.

## Root causes and changes

The main causes were stateless JWT acceptance without revocation, reset-token reads outside the mutation transaction, bcrypt length rules that ignored bytes, user-only email token binding, assignment checks based solely on is_active, availability joins that ignored reporting-driver eligibility, unguarded geometry parsing, permissive numeric/date parsing, hidden request failures, contrast/marker semantics, old dependency versions and suggestion overfetching.

| Bug ID | Severity | Original Issue | Implemented Fix | Test Evidence | Final Status |
|---|---|---|---|---|---|
| NG-001 | HIGH | Sessions survive logout, password change and password reset | Unique JWT IDs, DB logout revocations, credential versions and revocation on credential/account-state changes; all devices reauthenticate after a password change. | security-remediation.test.js; cross-engine registration/password/replay browser flow | FIXED AND VERIFIED |
| NG-002 | HIGH | A password-reset token succeeds twice under concurrency | User-first row locks and locked unused/expiry/address checks consume recovery tokens in the password/session transaction. | Concurrent independent connections yield 200/400; forced write failure rolls back consumption/version | FIXED AND VERIFIED |
| NG-003 | MEDIUM | Long passwords authenticate with a different suffix after byte 72 | Reject NUL and input over 72 UTF-8 bytes before bcrypt; retain hashes and document legacy recovery. | API vectors and matching frontend/backend Unicode boundary tests | FIXED AND VERIFIED |
| NG-004 | MEDIUM | Registration accepts passwords that login refuses | Shared creation policy across registration, recovery, change, driver creation and admin CLI; matching browser hints/checks. | Creation/login boundary vectors, frontend policy parity and browser account flow | FIXED AND VERIFIED |
| NG-005 | HIGH | Future and expired assignments grant current driver permissions | Central Manila-date eligibility, inclusive boundaries, disjoint assignment intervals and authorization predicates inside operational writes. History distinguishes current/upcoming/expired/ended. | operations-remediation.test.js; assignment create/end and driver reporting browser flow | FIXED AND VERIFIED |
| NG-006 | MEDIUM | An old email-verification link verifies a replacement address | Bind links to target_email, lock user/token mutations, invalidate verification/recovery links when an administrator changes email. | Old-address, expired/used/unbound token tests and actual admin-email-change API regression | FIXED AND VERIFIED |
| NG-007 | MEDIUM | Suspended-driver reports remain public terminal availability | Require effective assignment, current approved driver, matching vehicle type/reporting driver and report-after-assignment timing in every public summary; broadcast eligibility changes. | Suspension, rejection, replacement and history tests; terminal-event regression | FIXED AND VERIFIED |
| NG-008 | HIGH | One malformed stored path breaks the complete route-search response | Validate writes/imports, defensively parse saved segments, isolate damaged traces, warn administrators and enforce bounded object arrays in DB. | Malformed legacy JSON shapes, [null] CHECK rejection, healthy search and admin warning tests | FIXED AND VERIFIED |
| NG-009 | MEDIUM | Extreme pagination creates an SQL parse error and HTTP 500 | Reject malformed/unsafe pagination and excessive pages/sizes/offsets before SQL; shared canonical utility also serves legacy imports. | Boundary matrix across seven paginated APIs | FIXED AND VERIFIED |
| NG-010 | MEDIUM | Analytics accepts impossible dates and can return misleading empty reports | Strict calendar round-trip, leap-year and range validation; Manila defaults and field errors for JSON/CSV. | Impossible dates, reversed ranges, empty values and valid leap-day report tests | FIXED AND VERIFIED |
| NG-011 | MEDIUM | Successful login responses lack explicit no-store protection | Router-wide no-store covers authentication success, validation failures and unauthorized responses; protected responses retain no-store. | Auth response-header regression across login/register/recovery/verification/logout/session | FIXED AND VERIFIED |
| NG-012 | HIGH | The backend installs a Nodemailer version with high-severity advisories | Nodemailer upgraded to 10.6.1 with lockfile; bounded SMTP timeouts/TLS and sanitized error metadata. | Zero npm advisories; isolated real SMTP protocol composition/recipient/acceptance/refusal tests | FIXED AND VERIFIED |
| NG-013 | HIGH | Frontend tooling and router dependencies have unresolved advisories | Vite 6.4.6, plugin-react 4.7.0 and React Router DOM 7.18.7; compatible esbuild updated through Vite. | Zero npm advisories, unit/lint/build and Chromium/Firefox/WebKit navigation | FIXED AND VERIFIED |
| NG-014 | MEDIUM | Repeated text contrast failures affect public pages | Darker semantic muted text and higher footer text opacity preserve the maroon identity. | 52 automated WCAG A/AA scans in the 364-case production responsive sweep | FIXED AND VERIFIED |
| NG-015 | MEDIUM | The terminal directions marker lacks an accessible button name | Meaningful names on generated interactive markers; destination-only marker loses button semantics; starting marker supports arrow keys with focus restoration. | Axe terminal scan; keyboard marker regeneration in Chromium/Firefox/WebKit | FIXED AND VERIFIED |
| NG-016 | MEDIUM | The contact page still exposes an instruction to replace placeholder content | Replace developer placeholder with an honest unpublished-support-contact state and existing report/update links. | Contact-page production browser assertion; no invented address or phone number | FIXED AND VERIFIED |
| NG-017 | HIGH | Email verification and account recovery have no configured delivery service | Document SMTP, require production transport TLS, bound timeouts, redact sensitive logs and report unavailable resend honestly. | Local SMTP success/failure fixtures pass; actual mailbox receipt BLOCKED without credentials/sender approval | PARTIALLY FIXED |
| NG-018 | MEDIUM | Fare calculator hides service errors as unavailable fare data | Separate loading, quote, missing-data, invalid-request, network and server-failure UI; retry reloads the quote without substituting fares. | Injected 400/422/500/503/network failures, empty data, successful retry and entered-fare browser CRUD | FIXED AND VERIFIED |
| NG-019 | MEDIUM | Six public terminals have no linked public route service | Show no-registered-service message while retaining directions/walking. IDs 21,24,25,26,28,30 have neither route-terminal nor stop links. No authoritative missing link was found. | Installed relationship inventory; synthetic unlinked-terminal browser case; nine existing routes remain searchable | PARTIALLY FIXED |
| NG-020 | LOW | Add transportation type has no successful supported option in the installed catalog | Hide creation when all supported codes exist; offer only missing supported categories for restoration; preserve edit/activation and uniqueness. | API duplicate/unsupported/edit checks and production browser creation-action absence | FIXED AND VERIFIED |
| NG-021 | LOW | Unused legacy Google Maps implementations and setup wording contradict current mapping | Replace unused Google-capable map with shared Leaflet compatibility export, remove JS API loader/config, update setup/architecture prose. Legacy security imports now share maintained implementations too. | Import/syntax/semantic checks, original API contract tests, production map/navigation checks | FIXED AND VERIFIED |
| NG-022 | ENHANCEMENT | Autocomplete repeatedly loads the complete route/geometry snapshot | Focused public location projection excludes fare/path snapshots; simultaneous same-query requests share in-flight work. No persistent stale suggestion cache. | Saved-ID/coordinate/publication parity; browser request deduplication; alternating local timings | FIXED AND VERIFIED |
| NG-023 | ENHANCEMENT | Quality gates do not cover semantic linting, types or a committed browser CI pipeline | Semantic lint, selected accessibility rules, pinned Playwright/axe, API regressions, production-browser tests and SHA-pinned CI actions. | Local gates run; workflow authored but remote GitHub execution not verified because no push was authorized | IMPLEMENTED BUT NOT FULLY VERIFIED |
| NG-024 | LOW | A saved route’s display name disagrees with its endpoint fields | Warn administrators about endpoint-looking names inconsistent with saved endpoints; retain route 19 unchanged. | Warning regression and installed route-19 inspection; municipal identity confirmation still required | PARTIALLY FIXED |

## Additional hardening and discovered issues

Operational writes now recheck authorization in the SQL mutation, closing the check/write window. Driver eligibility changes also invalidate open public views. Legacy import paths no longer retain separate insecure authentication/mail/password-policy implementations.

The host Node 24.18.1 predates the official October security release. A checksum-verified portable Node 24.22.1 was used for final verification; production now enforces a supported patched runtime and CI pins it. The host-wide installation was left unchanged. See [Node's security advisory](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases). This runtime requirement is separate from npm's zero-advisory package result.

## Before and after

| Measure | Before | After |
|---|---|---|
| Existing backend baseline | 177 passed | Existing cases retained; 202 total passed |
| Frontend unit cases | 16 passed | 17 passed |
| Logout/password replay | Accepted old cookies | HTTP 401 after revocation |
| Concurrent reset | 200/200 | Exactly 200/400 |
| Dependency audit | Backend 1 high; frontend 4 affected packages in original audit | Both current trees report zero advisories |
| Location data loaded | 113369 bytes | 7029 bytes |
| Local paired location median / p95 | 50.59 / 67.13 ms | 34.82 / 37.80 ms |
| Public saved routes | 9 | 9; all endpoint/direction checks pass |

The paired measurements use the same public dataset/process/pool, alternating old/full and new/lean paths after warmup. They are not production capacity guarantees. An earlier busier run measured 133/82 ms medians; the saved final run is the table above.

## Remaining issues

Real SMTP receipt and approved sender credentials, production TLS/proxy verification, official support details, terminal/service/tariff approval, and route 19's intended identity require external input. Physical-device/screen-reader, long-duration, distributed and complete historical-migration testing remain limited as listed in the regression report. No fictional link, fare, reverse service or contact was created. Official fare applicability is not inferred from road distance.

See NAICGO-CHANGELOG.md for the exact file inventory and OPERATIONS.md for migration, recovery, session and deployment procedures.

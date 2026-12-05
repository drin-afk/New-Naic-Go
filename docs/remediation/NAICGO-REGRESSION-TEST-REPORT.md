# NaicGo regression test report

Date: November 28, 2026 (Asia/Manila).

## Final automated results

| Suite | Executed | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|
| Backend unit/API/integration | 202 | 202 | 0 | 0 |
| Frontend unit | 17 | 17 | 0 | 0 |
| Production-build browser cases (unique) | 394 | 394 | 0 | 0 |
| Total | 613 | 613 | 0 | 0 |

Browser cases comprise the 381-case main sweep and 13 unique final-flow cases. The main sweep includes 364 page/viewport combinations (52 pages × seven widths), 52 axe WCAG A/AA scans within those cases, targeted error/retry/dialog checks and cross-engine navigation checks. Final flows add supported administrator create/edit/archive/resolve/end actions, driver reporting, registration/password/replay, marker keyboard focus and bounded load. Firefox/WebKit receive selected navigation/account/keyboard coverage, not the entire 364-case matrix.

Final corrected results are counted once per case. Earlier implementation/test attempts did fail: a stale-report fixture predated its assignment, initial browser tests did not open the tariff calculator, a search button had a different label, an initial synthetic coordinate lay outside Naic, a terminal test incorrectly expected an unsupported admin GET-by-ID endpoint, and a login assertion omitted the legitimate redirect back to the profile. Assertions were corrected to the actual documented contracts and rerun; security/geometry/geography controls were not weakened. Raw attempt logs remain available. The historical audit's original 39 failures map to the security, input, geometry, category-action, fare-state, contrast, marker and dependency regressions in REMEDIATION-TRACKER.md; the full old 1,164-assertion ledger is retained, not overwritten or falsely claimed as re-executed identically.

## Security and database evidence

- Revoked logout/change/reset cookies return 401; another unrevoked device survives logout. Invalid/expired/legacy cookies and suspended accounts fail authentication.
- Concurrent reset requests use independent pool connections: exactly one succeeds. A forced password-update failure leaves token and account version unchanged.
- ASCII/Unicode byte boundaries, NUL, old-address/expired/used/unbound links, administrator email changes, private/role gates, CSRF, SQLi/XSS/evidence controls and headers are covered by new and retained API suites.
- Isolated local SMTP protocol fixtures exercise composition, exact envelope recipients, successful acceptance, refusal and redacted logging. Actual mailbox delivery is BLOCKED.
- Future/expired/inactive assignments cannot edit/report. Current inclusive Manila-day boundaries work. Suspended/unapproved/replaced drivers do not contribute to public summaries; history is retained.
- Legacy damaged geometry cannot break healthy searches; current DB writes reject null segment elements. Migration repeatability, fresh schemas, foreign keys, pre/post backups and restores pass. No shared database restart was performed.
- Both final npm audits report zero vulnerabilities. Production runtime policy and checksum evidence are separate from npm auditing.

## Frontend, production build and accessibility

Semantic lint and selected JSX accessibility rules pass; existing JSX compilation/import checks remain. Both original and final Vite production builds passed. Production browser tests use the built bundle with an isolated synthetic API/database; they do not write fictional data to the installed database.

Widths: 360, 390, 768, 1024, 1280, 1440 and 1920 px. Public, commuter, driver and administrator pages pass geometry checks. Axe reports zero violations for the selected WCAG tags across the 52 scanned pages. Keyboard marker focus and names are tested after regeneration. Automated scans do not certify a complete screen-reader workflow or physical Android/iOS behavior.

## Performance and external routing

Focused location projection preserves stable IDs, coordinates, ordering and publication rules. Final paired local medians are 50.59 ms before and 34.82 ms after; data loaded falls from 113369 to 7029 bytes. Identical simultaneous browser requests are deduplicated. A short 100-request, concurrency-10 synthetic read smoke completes without errors; see load-smoke.json for latency. No agreed production SLO, saturation test or long-duration stability result is claimed.

Live OSRM, Valhalla tricycle and Valhalla walking checks returned valid geometry and estimates. Provider outage/invalid-response/cancellation paths retain pins and saved geometry without fabricated road traces. Database connection errors and forced transaction failures have controlled error/rollback evidence from retained/new tests.

## Blocked and not tested

| Scenario | Status | Required evidence/input |
|---|---|---|
| Actual email inbox/spam delivery | BLOCKED | Approved SMTP credentials and sender; receiving mailbox |
| Real deployed TLS/proxy/cookies/headers | BLOCKED | Target domain, hosting and proxy access |
| All official terminal coordinates | BLOCKED | Municipal/on-site survey or sign-off |
| Service authorization/directions and six missing terminal links | BLOCKED | Municipal/operator records |
| Official fare applicability | BLOCKED | Approved matrices and route-specific applicability |
| Route 19 identity correction | BLOCKED | Municipal/operator confirmation |
| Physical Android/iOS | NOT TESTED | Devices and touch/geolocation exercises |
| Complete screen-reader workflow | NOT TESTED | Assistive-technology user/session |
| Production concurrency/capacity and long soak | NOT TESTED | Agreed workload/SLO and sustained environment |
| Shared MySQL service restart | NOT TESTED | Isolated restart infrastructure/window; live shared service not stopped |
| Every historical migration path | NOT TESTED | Supported prior-schema matrix/backups |
| Full live research/import source campaign | NOT TESTED | External source availability/review; isolated import tests passed |
| Cross-device/multiple backend processes | NOT TESTED | Distributed environment/shared event transport |
| Remote GitHub CI execution | NOT TESTED | User-controlled push/PR; workflow is present locally only |

## Evidence index

Logs are generated local artifacts (ignored by Git); JSON summaries and repository tests provide reproducible evidence. After the final explicit +08:00 SQL-clock change and migration-fixture stabilization, all 21 affected security/operations cases passed again (municipal-clock-regression.log); these overlap the unique backend count rather than adding duplicate cases. No fixture passwords represent real users.

- baseline-server.log / baseline-client.log: 177/16 preserved baseline.
- server-regression.log / client-unit.log: final 202/17 node:test results on the verified runtime.
- browser-full-results.json / browser-regression.log: complete 381-case sweep.
- browser-final-results.json, optional browser-final-rerun-results.json, browser-final-flows.log and browser-terminal-rerun.log: final workflow cases and corrected test-contract rerun.
- backup-restore.json / backup-restore-post.json: 37/38-table restores and FK scans.
- transport-integrity-performance.json: unchanged records, nine saved services, six-terminal inventory, route 19 and paired timings.
- server-audit-after.json / client-audit-after.json: final registry advisory responses.
- live-routing.json / load-smoke.json / runtime.json: provider, bounded load and runtime checksum evidence.
- client-lint.log / server-lint.log / build-final.log: static/build verification.
- final-summary.json and remediation tracker: machine-readable final counts/statuses.

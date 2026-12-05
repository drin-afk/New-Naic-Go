const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const dir=__dirname,root=path.resolve(dir,'../..'),ev=path.join(dir,'evidence');
const json=name=>JSON.parse(fs.readFileSync(path.join(ev,name),'utf8'));
const log=name=>fs.readFileSync(path.join(ev,name),'utf8');
const write=(name,text)=>fs.writeFileSync(path.join(dir,name),text.trim()+'\n');
const countNode=name=>{const s=log(name),read=key=>Number(s.match(new RegExp('ℹ '+key+' (\\d+)'))?.[1]);return {total:read('tests'),passed:read('pass'),failed:read('fail'),skipped:read('skipped')};};
function browserCases(data){const out=[];function walk(suite){for(const spec of suite.specs||[])for(const test of spec.tests||[])out.push({key:spec.file+'|'+test.projectName+'|'+spec.title,title:spec.title,project:test.projectName,passed:test.results.at(-1)?.status==='passed',skipped:test.results.at(-1)?.status==='skipped'});for(const child of suite.suites||[])walk(child);}for(const s of data.suites||[])walk(s);return out;}
const backend=countNode('server-regression.log'),frontend=countNode('client-unit.log');
const full=browserCases(json('browser-full-results.json'));
const final=new Map(browserCases(json('browser-final-results.json')).map(t=>[t.key,t]));
if(fs.existsSync(path.join(ev,'browser-final-rerun-results.json')))for(const t of browserCases(json('browser-final-rerun-results.json')))final.set(t.key,t);
const browsers=[...full,...final.values()];
const browser={total:browsers.length,passed:browsers.filter(t=>t.passed).length,failed:browsers.filter(t=>!t.passed&&!t.skipped).length,skipped:browsers.filter(t=>t.skipped).length};
if(backend.failed || frontend.failed || browser.failed || backend.skipped || frontend.skipped || browser.skipped)throw Error('Final verification still contains failed/skipped cases; review evidence before generating completion reports.');
const transport=json('transport-integrity-performance.json'),before=transport.benchmarks.before,after=transport.benchmarks.after;
const audits={server:json('server-audit-after.json').metadata.vulnerabilities,client:json('client-audit-after.json').metadata.vulnerabilities};
const fixes={
  'NG-001':['Unique JWT IDs, DB logout revocations, credential versions and revocation on credential/account-state changes; all devices reauthenticate after a password change.','security-remediation.test.js; cross-engine registration/password/replay browser flow'],
  'NG-002':['User-first row locks and locked unused/expiry/address checks consume recovery tokens in the password/session transaction.','Concurrent independent connections yield 200/400; forced write failure rolls back consumption/version'],
  'NG-003':['Reject NUL and input over 72 UTF-8 bytes before bcrypt; retain hashes and document legacy recovery.','API vectors and matching frontend/backend Unicode boundary tests'],
  'NG-004':['Shared creation policy across registration, recovery, change, driver creation and admin CLI; matching browser hints/checks.','Creation/login boundary vectors, frontend policy parity and browser account flow'],
  'NG-005':['Central Manila-date eligibility, inclusive boundaries, disjoint assignment intervals and authorization predicates inside operational writes. History distinguishes current/upcoming/expired/ended.','operations-remediation.test.js; assignment create/end and driver reporting browser flow'],
  'NG-006':['Bind links to target_email, lock user/token mutations, invalidate verification/recovery links when an administrator changes email.','Old-address, expired/used/unbound token tests and actual admin-email-change API regression'],
  'NG-007':['Require effective assignment, current approved driver, matching vehicle type/reporting driver and report-after-assignment timing in every public summary; broadcast eligibility changes.','Suspension, rejection, replacement and history tests; terminal-event regression'],
  'NG-008':['Validate writes/imports, defensively parse saved segments, isolate damaged traces, warn administrators and enforce bounded object arrays in DB.','Malformed legacy JSON shapes, [null] CHECK rejection, healthy search and admin warning tests'],
  'NG-009':['Reject malformed/unsafe pagination and excessive pages/sizes/offsets before SQL; shared canonical utility also serves legacy imports.','Boundary matrix across seven paginated APIs'],
  'NG-010':['Strict calendar round-trip, leap-year and range validation; Manila defaults and field errors for JSON/CSV.','Impossible dates, reversed ranges, empty values and valid leap-day report tests'],
  'NG-011':['Router-wide no-store covers authentication success, validation failures and unauthorized responses; protected responses retain no-store.','Auth response-header regression across login/register/recovery/verification/logout/session'],
  'NG-012':['Nodemailer upgraded to 10.6.1 with lockfile; bounded SMTP timeouts/TLS and sanitized error metadata.','Zero npm advisories; isolated real SMTP protocol composition/recipient/acceptance/refusal tests'],
  'NG-013':['Vite 6.4.6, plugin-react 4.7.0 and React Router DOM 7.18.7; compatible esbuild updated through Vite.','Zero npm advisories, unit/lint/build and Chromium/Firefox/WebKit navigation'],
  'NG-014':['Darker semantic muted text and higher footer text opacity preserve the maroon identity.','52 automated WCAG A/AA scans in the 364-case production responsive sweep'],
  'NG-015':['Meaningful names on generated interactive markers; destination-only marker loses button semantics; starting marker supports arrow keys with focus restoration.','Axe terminal scan; keyboard marker regeneration in Chromium/Firefox/WebKit'],
  'NG-016':['Replace developer placeholder with an honest unpublished-support-contact state and existing report/update links.','Contact-page production browser assertion; no invented address or phone number'],
  'NG-017':['Document SMTP, require production transport TLS, bound timeouts, redact sensitive logs and report unavailable resend honestly.','Local SMTP success/failure fixtures pass; actual mailbox receipt BLOCKED without credentials/sender approval'],
  'NG-018':['Separate loading, quote, missing-data, invalid-request, network and server-failure UI; retry reloads the quote without substituting fares.','Injected 400/422/500/503/network failures, empty data, successful retry and entered-fare browser CRUD'],
  'NG-019':['Show no-registered-service message while retaining directions/walking. IDs 21,24,25,26,28,30 have neither route-terminal nor stop links. No authoritative missing link was found.','Installed relationship inventory; synthetic unlinked-terminal browser case; nine existing routes remain searchable'],
  'NG-020':['Hide creation when all supported codes exist; offer only missing supported categories for restoration; preserve edit/activation and uniqueness.','API duplicate/unsupported/edit checks and production browser creation-action absence'],
  'NG-021':['Replace unused Google-capable map with shared Leaflet compatibility export, remove JS API loader/config, update setup/architecture prose. Legacy security imports now share maintained implementations too.','Import/syntax/semantic checks, original API contract tests, production map/navigation checks'],
  'NG-022':['Focused public location projection excludes fare/path snapshots; simultaneous same-query requests share in-flight work. No persistent stale suggestion cache.','Saved-ID/coordinate/publication parity; browser request deduplication; alternating local timings'],
  'NG-023':['Semantic lint, selected accessibility rules, pinned Playwright/axe, API regressions, production-browser tests and SHA-pinned CI actions.','Local gates run; workflow authored but remote GitHub execution not verified because no push was authorized'],
  'NG-024':['Warn administrators about endpoint-looking names inconsistent with saved endpoints; retain route 19 unchanged.','Warning regression and installed route-19 inspection; municipal identity confirmation still required'],
};
const original=JSON.parse(fs.readFileSync(path.join(root,'audit-artifacts/findings.json'),'utf8'));
const status=id=>['NG-017','NG-019','NG-024'].includes(id)?'PARTIALLY FIXED':id==='NG-023'?'IMPLEMENTED BUT NOT FULLY VERIFIED':'FIXED AND VERIFIED';
const tracker='| Bug ID | Severity | Original Issue | Implemented Fix | Test Evidence | Final Status |\n|---|---|---|---|---|---|\n'+original.map(f=>`| ${f.id} | ${f.severity} | ${f.title} | ${fixes[f.id][0]} | ${fixes[f.id][1]} | ${status(f.id)} |`).join('\n');
write('REMEDIATION-TRACKER.md','# NaicGo remediation tracker — November 28, 2026\n\n'+tracker);
const counts={backend,frontend,browser,total:backend.total+frontend.total+browser.total,passed:backend.passed+frontend.passed+browser.passed,failed:backend.failed+frontend.failed+browser.failed};
fs.writeFileSync(path.join(ev,'final-summary.json'),JSON.stringify({date:'2026-11-28',runtime:json('runtime.json'),counts,audits,findings:original.map(f=>({id:f.id,severity:f.severity,status:status(f.id)})),publicRoutes:transport.routeSearches.length,benchmarks:transport.benchmarks},null,2));
write('NAICGO-BUG-FIX-REPORT.md',`
# NaicGo bug fix report

Date: November 28, 2026 (Asia/Manila). Reference: the original full-system audit and its unchanged supporting artifacts.

## Executive summary

Implemented the actionable security, operational, API, map, UI and performance fixes in the existing stack. ${original.filter(f=>status(f.id)==='FIXED AND VERIFIED').length} findings are FIXED AND VERIFIED; three retain external/data-confirmation work, and the added CI workflow awaits remote execution. No push or deployment occurred.

Final unique automated cases: **${counts.passed}/${counts.total} passed, ${counts.failed} failed**. See the regression report for scope and earlier corrected test attempts. The old audit's 1,164 heterogeneous assertions are not being relabeled as this run's test count.

## Preservation and recovery

- The initial Git tree had only the untracked original audit report and audit-artifacts directory. Both are retained. The tracked source checkpoint is archived under ignored database/backups/source-checkpoint.zip; baseline tests ran from its expanded copy.
- A validated SQL checkpoint preceded application edits. An independent 37-table restore passed 85 foreign-key checks before migration. A post-migration 38-table restore also passed. Dumps remain ignored/private; evidence records counts and hashes, not row contents or credentials.
- Both additive migrations were tested on disposable databases before local application. Existing user IDs, passwords, transportation IDs, coordinates, stops, fares, relationships, assignments, complaints, evidence and historical records were preserved. Old unbound verification links were intentionally invalidated.
- Final normalized comparisons preserve 36 original tables byte-for-byte in the comparison; the sole authorized original-row difference is verification-token consumption. The added columns/revocation table are documented. All nine installed public routes remain searchable with their original directional behavior.

## Root causes and changes

The main causes were stateless JWT acceptance without revocation, reset-token reads outside the mutation transaction, bcrypt length rules that ignored bytes, user-only email token binding, assignment checks based solely on is_active, availability joins that ignored reporting-driver eligibility, unguarded geometry parsing, permissive numeric/date parsing, hidden request failures, contrast/marker semantics, old dependency versions and suggestion overfetching.

${tracker}

## Additional hardening and discovered issues

Operational writes now recheck authorization in the SQL mutation, closing the check/write window. Driver eligibility changes also invalidate open public views. Legacy import paths no longer retain separate insecure authentication/mail/password-policy implementations.

The host Node 24.18.1 predates the official October security release. A checksum-verified portable Node 24.22.1 was used for final verification; production now enforces a supported patched runtime and CI pins it. The host-wide installation was left unchanged. See [Node's security advisory](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases). This runtime requirement is separate from npm's zero-advisory package result.

## Before and after

| Measure | Before | After |
|---|---|---|
| Existing backend baseline | 177 passed | Existing cases retained; ${backend.total} total passed |
| Frontend unit cases | 16 passed | ${frontend.total} passed |
| Logout/password replay | Accepted old cookies | HTTP 401 after revocation |
| Concurrent reset | 200/200 | Exactly 200/400 |
| Dependency audit | Backend 1 high; frontend 4 affected packages in original audit | Both current trees report zero advisories |
| Location data loaded | ${before.dataAccessBytes} bytes | ${after.dataAccessBytes} bytes |
| Local paired location median / p95 | ${before.medianMs.toFixed(2)} / ${before.p95Ms.toFixed(2)} ms | ${after.medianMs.toFixed(2)} / ${after.p95Ms.toFixed(2)} ms |
| Public saved routes | 9 | 9; all endpoint/direction checks pass |

The paired measurements use the same public dataset/process/pool, alternating old/full and new/lean paths after warmup. They are not production capacity guarantees. An earlier busier run measured 133/82 ms medians; the saved final run is the table above.

## Remaining issues

Real SMTP receipt and approved sender credentials, production TLS/proxy verification, official support details, terminal/service/tariff approval, and route 19's intended identity require external input. Physical-device/screen-reader, long-duration, distributed and complete historical-migration testing remain limited as listed in the regression report. No fictional link, fare, reverse service or contact was created. Official fare applicability is not inferred from road distance.

See NAICGO-CHANGELOG.md for the exact file inventory and OPERATIONS.md for migration, recovery, session and deployment procedures.
`);
write('NAICGO-REGRESSION-TEST-REPORT.md',`
# NaicGo regression test report

Date: November 28, 2026 (Asia/Manila).

## Final automated results

| Suite | Executed | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|
| Backend unit/API/integration | ${backend.total} | ${backend.passed} | ${backend.failed} | ${backend.skipped} |
| Frontend unit | ${frontend.total} | ${frontend.passed} | ${frontend.failed} | ${frontend.skipped} |
| Production-build browser cases (unique) | ${browser.total} | ${browser.passed} | ${browser.failed} | ${browser.skipped} |
| Total | ${counts.total} | ${counts.passed} | ${counts.failed} | 0 |

Browser cases comprise the 381-case main sweep and ${final.size} unique final-flow cases. The main sweep includes 364 page/viewport combinations (52 pages × seven widths), 52 axe WCAG A/AA scans within those cases, targeted error/retry/dialog checks and cross-engine navigation checks. Final flows add supported administrator create/edit/archive/resolve/end actions, driver reporting, registration/password/replay, marker keyboard focus and bounded load. Firefox/WebKit receive selected navigation/account/keyboard coverage, not the entire 364-case matrix.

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

Focused location projection preserves stable IDs, coordinates, ordering and publication rules. Final paired local medians are ${before.medianMs.toFixed(2)} ms before and ${after.medianMs.toFixed(2)} ms after; data loaded falls from ${before.dataAccessBytes} to ${after.dataAccessBytes} bytes. Identical simultaneous browser requests are deduplicated. A short 100-request, concurrency-10 synthetic read smoke completes without errors; see load-smoke.json for latency. No agreed production SLO, saturation test or long-duration stability result is claimed.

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
- server-regression.log / client-unit.log: final ${backend.total}/${frontend.total} node:test results on the verified runtime.
- browser-full-results.json / browser-regression.log: complete 381-case sweep.
- browser-final-results.json, optional browser-final-rerun-results.json, browser-final-flows.log and browser-terminal-rerun.log: final workflow cases and corrected test-contract rerun.
- backup-restore.json / backup-restore-post.json: 37/38-table restores and FK scans.
- transport-integrity-performance.json: unchanged records, nine saved services, six-terminal inventory, route 19 and paired timings.
- server-audit-after.json / client-audit-after.json: final registry advisory responses.
- live-routing.json / load-smoke.json / runtime.json: provider, bounded load and runtime checksum evidence.
- client-lint.log / server-lint.log / build-final.log: static/build verification.
- final-summary.json and remediation tracker: machine-readable final counts/statuses.
`);
const rubric=[['Frontend functionality',[2,2,2,2,1],'Navigation/account/fare states pass; full exhaustive CRUD combinations remain partial.'],['Backend functionality',[2,2,2,2,2],'Retained API/CRUD/access tests plus input and corrupt-path regressions.'],['Database integrity',[2,2,2,2,1],'FKs, record comparisons, restores and schemas pass; DB geometry guard is structural, detailed validation is application-side.'],['Authentication and authorization',[2,2,2,2,2],'Registration/storage, gates, revocation, reset exclusivity and byte boundaries pass.'],['Maps and routing (software scope)',[2,2,2,1,2],'Saved/live/directional software and markers pass; real service coverage still needs evidence.'],['UI/UX quality',[2,2,2,1,1],'Navigation, dialogs and contrast pass; full assistive operation and official support data remain partial.'],['Mobile responsiveness (geometry only)',[2,2,2,2,2],'All seven widths, four roles and production dialogs; no device certification.'],['Security',[2,2,2,2,2],'Privacy/role, exercised injection/CSRF, dependency and session/recovery scopes pass.'],['Performance (local measured subset)',[2,2,2,null,null],'Small-dataset requests/assets/projection measured; production load and soak unassessed.'],['Maintainability',[2,2,2,2,1],'Syntax/build/modularity/compatibility cleanup pass; remote CI execution unverified.']];
const scored=rubric.map(([name,points,note])=>({name,points,note,score:Math.round(points.reduce((n,p)=>n+(p||0),0)/(2*points.filter(p=>p!==null).length)*100)}));
const score=Math.round(scored.reduce((n,r)=>n+r.score,0)/scored.length);
write('NAICGO-PRODUCTION-READINESS.md',`
# NaicGo production readiness

Date: November 28, 2026 (Asia/Manila).

**Verdict: NOT CLEARED FOR PRODUCTION.** The locally verified implementation resolves the actionable software defects, but real SMTP delivery, deployed TLS/proxy behavior and authoritative transportation/fare/contact requirements remain external release requirements. No deployment was attempted.

| Area | Assessment |
|---|---|
| Security | Revocation/reset/password/account checks verified; zero current npm advisories. Patched runtime is enforced in production. Host-wide Node remains unchanged; use the pinned supported runtime when deploying. |
| Database | Additive migrations applied locally after isolated tests/backups; 38-table restore passes. Historical records retained. Full historical upgrade matrix and shared restart not certified. |
| Frontend/backend | ${counts.total} unique automated cases pass, plus lint/build and data/provider evidence. Installed data and synthetic write fixtures are separated. |
| Mapping/routing | Leaflet/OpenStreetMap retained; OSRM/Valhalla live checks pass. Nine existing services remain searchable. Road routing never establishes permission to operate. |
| Email | Locally tested transport/composition/error handling; real receiving mailbox and sender approval BLOCKED. |
| Performance | Location overfetching reduced and a short concurrent read smoke passes. Production capacity and long-term resource stability are not established. |
| CI | Reproducible local workflow authored with pinned actions/tooling and disposable MariaDB. Remote GitHub execution not performed. |

## Comparable audit rubric

Use the previous audit's five-slot rubric: 2=satisfactory in exercised scope, 1=partial, 0=failed/missing; null slots are excluded. Category score = earned / (2 × assessed slots) × 100, rounded. Overall is the equal-weight mean of ten category scores. Only comparable local evidence is reassessed; this is not an uptime or readiness probability.

| Category | Score | Rubric slots | Scope |
|---|---:|---|---|
${scored.map(r=>`| ${r.name} | ${r.score} | ${r.points.map(p=>p===null?'N/T':p).join(', ')} | ${r.note} |`).join('\n')}
| Overall local reliability assessment | ${score} | Mean of ten assessed scores | Previously 75; external release blockers override this number. |

The score excludes actual deployment, physical coordinate accuracy, route legality, production capacity and complete assistive-technology operation. SMTP fixture success is not mailbox receipt. Higher local test coverage does not authorize publication of missing service/fare data.

## Remaining deployment requirements

Follow OPERATIONS.md: use a current patched supported Node release, protected environment/backup/upload storage, least-privilege DB account, same-origin HTTPS frontend/API, exact allowed origin, a trusted proxy configuration, SSE forwarding, approved SMTP sender and correctly configured routing endpoints. Recheck package/runtime advisories at release. Verify real mailbox receipt, backup restore, cookie/header behavior and failure handling through the deployed stack before release.

Municipal/operator review must resolve terminal IDs 21/24/25/26/28/30 when evidence exists, confirm route 19's name/endpoints, validate field coordinates and approve official fare applicability. Until then, preserve the honest missing-data states. Official support contact details must be supplied; none were invented.
`);
const modified=cp.execFileSync('git',['diff','--name-only'],{cwd:root,encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/).filter(Boolean);
const untracked=cp.execFileSync('git',['ls-files','--others','--exclude-standard'],{cwd:root,encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/).filter(p=>p&&!p.startsWith('audit-artifacts/')&&p!=='NAICGO_FULL_SYSTEM_AUDIT_REPORT.md'&&!p.startsWith('docs/remediation/evidence/'));
const lines=files=>files.map(p=>'- '+p).join('\n');
write('NAICGO-CHANGELOG.md',`
# NaicGo remediation changelog

Date: November 28, 2026 (Asia/Manila). No commit, push or deployment was performed.

## Security and database

Added versioned migrations 010/011, secure session revocation/version policies, transactional/address-bound one-time links, byte-aware passwords, effective assignments, filtered public reports, strict pagination/calendar dates and geometry isolation/guards. Existing records/IDs are retained; unbound legacy links deliberately expire. A patched runtime floor and verified portable test runtime were added without replacing the system installation.

## UI, maps and performance

Improved contrast, marker names/keyboard focus, honest contact/service states, fare failures/retry, category creation availability and route-name warnings. Replaced the unreachable Google-capable map with a Leaflet compatibility export and removed the Google JS loader. Existing external navigation links do not require an API key and are retained. Location suggestions now use a focused projection and in-flight deduplication, preserving IDs/publication rules.

## Dependencies and verification

- Nodemailer: 7.x → 10.6.1.
- React Router DOM: 6.x → 7.18.7 (declarative routing retained).
- Vite: 5.x → 6.4.6; plugin-react → 4.7.0; compatible esbuild updated by Vite.
- Added exact Playwright 1.65.1 and axe Playwright 4.14.1, semantic/accessibility lint tooling and SHA-pinned GitHub Actions.
- Lockfiles updated and verified. Both final dependency audits contain zero advisories. ESLint 9's deprecation/peer-compatibility limitation is documented in OPERATIONS.md.

## Files modified

${lines(modified)}

## Files created

${lines(untracked)}

Generated JSON evidence and screenshots are under docs/remediation/evidence; private SQL/source recovery checkpoints and the portable runtime are ignored. Test fixture databases are disposable and cleaned separately.

## Files removed

No application file path was deleted. Legacy full implementations at the map and selected authentication/security utility import paths were replaced by compatibility exports after import-graph review, avoiding multiple diverging implementations while preserving import paths.
`);
console.log(JSON.stringify({counts,score,statuses:original.reduce((m,f)=>(m[status(f.id)]=(m[status(f.id)]||0)+1,m),{})},null,2));

# Remediation operations — November 28, 2026

Use a patched supported Node runtime: `.node-version` pins 24.22.1. The project also permits patched 26.x releases starting at 26.12.1. Production startup rejects older runtimes. The system installation was not replaced; the local verification runtime is under ignored `.tools/` and its official download checksum is recorded in `evidence/runtime.json`. Review later security updates before deploying. See the [official Node security release](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases).

Run write verification with a test-only database account allowed to create/drop disposable schemas. Keep the production application account least-privilege; do not grant it broad schema privileges to run tests. SQL connection clocks are explicitly +08:00 for consistent Manila boundaries.

## Existing installation

Do not import the fresh-install schema into an existing database. Preserve `server/.env`, private uploads and backups. Stop application writes while applying migrations during a maintenance window; do not serve a mixture of old and new authentication code.

```powershell
cd C:\projects\naicgo\server
npm ci
npm run migrate:security -- --apply
npm run migrate:geometry -- --apply
npm test
cd ..\client
npm ci
npm run verify:build
npm run test:e2e:all
```

Both migration commands take and validate an ignored SQL backup before writing. Migration 010 adds credential versions, address-bound tokens and revoked-session records; old unbound links and old JWTs deliberately stop working. Migration 011 adds a bounded segment-object-array CHECK without rewriting saved geometry. Its detailed coordinate/GeoJSON checks remain in the application. An invalid historical path must be reviewed and regenerated; do not delete transportation records to force the migration through.

The JavaScript migration runners inspect existing columns/constraints and can be rerun. Use these runners for MySQL/MariaDB compatibility; raw ALTER statements are the versioned change specification and are not independently idempotent. DDL auto-commits on these databases. A failed later DDL statement requires correcting the cause and rerunning, not assuming a transaction rolled back earlier DDL.

Migration 010 is tested from the prior complete schema, including a repeat application. Migration 011 is exercised on fresh and deliberately damaged disposable schemas. The full matrix of every historical schema remains untested.

## Session and password policy

- Every new JWT has a cryptographically random session ID and an account credential version. Server validation checks signature, algorithm, issuer, expiry, required claims, the current account state/version and revocations.
- Logout revokes only that session through its signed expiry. Changing or recovering a password increments the account version, invalidates reset links and requires every device to log in again. Suspensions/deactivations increment the version too.
- Registration, recovery, password changes, administrator-created drivers and the admin CLI require at least eight characters, uppercase, lowercase and a number; input must fit 72 UTF-8 bytes and contain no NUL. Login permits existing weaker passwords within the same byte ceiling. No new hash silently truncates a password.
- Existing bcrypt hashes are retained. An old password over 72 bytes requires recovery to a supported password; its original length cannot be recovered from its hash. If a legacy account has no email, staff must establish and enter an approved recovery address before self-service recovery. Never infer an address or truncate a supplied password.
- Unused revocation rows whose `expires_at <= NOW()` may be removed by a documented maintenance job. They contain random IDs, not session cookies. Retain unexpired revocations.

## SMTP

Configure an existing approved municipal/institutional SMTP service in `server/.env`; no provider account, subscription or sender identity was invented. Use its documented host, account/app password and approved sender:

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=
```

Use port 465 with `SMTP_SECURE=true` only when the service specifies implicit TLS. Production STARTTLS connections require TLS; certificate verification is retained. Timeouts are bounded. Keep credentials server-side. Do not log message bodies, links, tokens, addresses or SMTP authentication details. Missing configuration and failures produce sanitized operational events. Authenticated resend reports unavailable delivery honestly; password-recovery responses continue to protect account enumeration.

The local SMTP fixture verifies message composition, envelope recipients, server acceptance, refusal and log redaction. It proves no delivery to a real mailbox. Real inbox/spam-folder receipt and sender approval remain BLOCKED until approved credentials are supplied.

## Production configuration

- Serve the built `client/dist` and `/api` on the same HTTPS origin. Configure the actual public origin in `CLIENT_ORIGIN`, a random `JWT_SECRET`, least-privilege database credentials, approved routing endpoints, SMTP and protected upload/backup storage. Do not reuse XAMPP root credentials in production.
- Enable `TRUST_PROXY=true` only behind exactly the trusted proxy hop supported by the application. Prevent direct public access to Express and the database. Verify Secure/HttpOnly/SameSite cookies and origin rejection through the deployed proxy.
- Preserve security headers. Configure SPA fallback to `index.html` for frontend routes and proxy `/api` separately. Use `Cache-Control: no-store` on account responses. Static fingerprinted assets can be cached independently.
- Preserve `/api/terminals/events`: disable proxy buffering and permit its heartbeat/connection lifetime. Events and BroadcastChannel cover a single backend process and local browser tabs; multiple backend processes need a shared event transport or a verified deployment strategy. No distributed synchronization claim is made.
- Log a path without query strings for account-link pages; redact cookies and authorization headers. Protect private report/evidence downloads and never publish database dumps.
- Keep Leaflet/OpenStreetMap attribution. OSRM/Valhalla produce road proposals, not proof of a permitted public service. Public demonstration endpoints have no production SLA. Configure suitable free/self-hosted or existing approved services, respect their policies and retain honest failure states.
- Verify backup retention, recovery permissions and restoration in the target hosting environment. Pre/post local restore evidence does not substitute for a deployed recovery exercise.

## Verification and CI

Backend and frontend lint now include semantic checks; frontend rules also check selected accessibility semantics. The existing JSX/import compiler remains. Unit/API tests use disposable schemas for writes. Committed Playwright/axe tooling exercises the actual production build. On Windows Chromium uses installed Edge; Linux CI installs Chromium, Firefox and WebKit.

The CI workflow initializes an empty isolated MariaDB service and runs lint, tests, build, audits and browser checks. Installed-record read-only tests explicitly skip when the corresponding real records are absent in CI; they are exercised against the local installed records separately. GitHub execution itself remains unverified because nothing was pushed. ESLint 9 is pinned for compatibility with the current React/accessibility plugins; npm reports no advisory for this tooling, but the registry marks its line deprecated. Review a supported lint/plugin combination when available.

Read `NAICGO-REGRESSION-TEST-REPORT.md` for exact evidence and remaining limitations. No push or deployment was performed.

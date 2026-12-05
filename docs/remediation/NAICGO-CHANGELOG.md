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

- .gitignore
- START_HERE.md
- client/package-lock.json
- client/package.json
- client/src/components/maps/MapView.jsx
- client/src/components/maps/mapsLoader.js
- client/src/features/account/pages/AccountSecurity.jsx
- client/src/features/assignments/pages/DriverAssignments.jsx
- client/src/features/auth/pages/Login.jsx
- client/src/features/auth/pages/ResetPassword.jsx
- client/src/features/auth/utils/registration.js
- client/src/features/drivers/components/DriverAccountEditor.jsx
- client/src/features/fares/OfficialFareQuote.jsx
- client/src/features/home/pages/InfoPage.jsx
- client/src/features/routes/components/PlaceInput.jsx
- client/src/features/routes/components/RoutePathEditor.jsx
- client/src/features/routes/pages/AdminRoutes.jsx
- client/src/features/terminals/components/WalkingDirectionsMap.jsx
- client/src/features/terminals/pages/TerminalDetail.jsx
- client/src/features/transport/pages/AdminTransportationTypes.jsx
- client/src/shared/components/admin/ResourceManager.jsx
- client/src/shared/components/maps/MapView.jsx
- client/src/shared/components/maps/mapsLoader.js
- client/src/shared/layouts/PublicLayout.jsx
- client/src/shared/services/transportInvalidation.js
- client/tailwind.config.js
- client/tests/frontend.test.mjs
- client/vite.config.js
- database/naicgo_db.sql
- database/schema.sql
- docs/phase13-research-report.md
- server/.env.example
- server/package-lock.json
- server/package.json
- server/src/config/db.js
- server/src/config/env.js
- server/src/controllers/auth.controller.js
- server/src/middleware/auth.js
- server/src/middleware/common.js
- server/src/modules/analytics/analytics.controller.js
- server/src/modules/assignments/assignment-access.js
- server/src/modules/assignments/assignment.service.js
- server/src/modules/assignments/driver-assignments.controller.js
- server/src/modules/auth/auth.controller.js
- server/src/modules/auth/auth.validators.js
- server/src/modules/dashboard/driver-dashboard.controller.js
- server/src/modules/drivers/admin-drivers.controller.js
- server/src/modules/drivers/driver-account.validators.js
- server/src/modules/fares/pdf-extractor.service.js
- server/src/modules/routes/admin-routes.controller.js
- server/src/modules/routes/public-routes.controller.js
- server/src/modules/routes/route-path.controller.js
- server/src/modules/routes/route-path.service.js
- server/src/modules/routes/route.service.js
- server/src/modules/terminals/terminal-events.js
- server/src/modules/transport/completion-import.service.js
- server/src/modules/users/admin-users.controller.js
- server/src/modules/vehicles/admin-vehicles.controller.js
- server/src/modules/vehicles/availability.service.js
- server/src/modules/vehicles/driver-vehicles.controller.js
- server/src/routes/auth.routes.js
- server/src/scripts/createAdmin.js
- server/src/shared/middleware/auth.js
- server/src/shared/middleware/common.js
- server/src/shared/utils/http.js
- server/src/shared/utils/mailer.js
- server/src/shared/utils/tokens.js
- server/src/shared/validation/rules.js
- server/src/utils/http.js
- server/src/utils/mailer.js
- server/src/utils/tokens.js
- server/src/validators/index.js
- server/tests/evaluation.test.js
- server/tests/fresh-schema.test.js
- server/tests/terminal-events.test.js

## Files created

- .github/workflows/verify.yml
- .node-version
- client/e2e/cleanup.js
- client/e2e/final-flows.spec.js
- client/e2e/remediation.spec.js
- client/eslint.config.js
- client/playwright.config.js
- client/src/shared/services/savedLocations.js
- database/migrations/010_security_remediation.sql
- database/migrations/011_route_geometry_guard.sql
- docs/remediation/NAICGO-BUG-FIX-REPORT.md
- docs/remediation/NAICGO-CHANGELOG.md
- docs/remediation/NAICGO-PRODUCTION-READINESS.md
- docs/remediation/NAICGO-REGRESSION-TEST-REPORT.md
- docs/remediation/OPERATIONS.md
- docs/remediation/REMEDIATION-TRACKER.md
- docs/remediation/generate-reports.cjs
- server/eslint.config.js
- server/scripts/check-syntax.js
- server/scripts/e2e-server.js
- server/scripts/init-ci-schema.js
- server/scripts/remediation-evidence.js
- server/src/config/runtime.js
- server/src/modules/assignments/assignment-policy.js
- server/src/modules/routes/location-projection.js
- server/src/modules/routes/route-warnings.js
- server/src/scripts/migrateGeometryGuard.js
- server/src/scripts/migrateSecurity.js
- server/src/scripts/verifyRemediationBackup.js
- server/src/shared/validation/dates.js
- server/src/shared/validation/password.js
- server/tests/mailer-remediation.test.js
- server/tests/operations-remediation.test.js
- server/tests/security-remediation.test.js

Generated JSON evidence and screenshots are under docs/remediation/evidence; private SQL/source recovery checkpoints and the portable runtime are ignored. Test fixture databases are disposable and cleaned separately.

## Files removed

No application file path was deleted. Legacy full implementations at the map and selected authentication/security utility import paths were replaced by compatibility exports after import-graph review, avoiding multiple diverging implementations while preserving import paths.

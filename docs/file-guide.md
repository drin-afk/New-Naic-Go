# Find a feature

The source is organized by feature. Look for the same feature name in these two places:

- **Website:** `client/src/features/<feature>/`
- **Backend:** `server/src/modules/<feature>/`

For example, changing route search means opening `client/src/features/routes/` for its screen or `server/src/modules/routes/` for its rules.

## Feature directory

| Folder name | What belongs here | Example files |
|---|---|---|
| `auth/` | Login, registration, password recovery, and email verification | Login.jsx; auth.controller.js |
| `routes/` | Route finder, route details, route administration, and matching rules | RouteFinder.jsx; route.service.js |
| `terminals/` | Terminal directory, details, and administration | Terminals.jsx; admin-terminals.controller.js |
| `fares/` | Fare guide, fare editing, and fare validation | FareGuide.jsx; admin-fares.controller.js |
| `transport/` | Transport-category pages and vehicle-type listing | TransportCategory.jsx; public-transport.controller.js |
| `vehicles/` | Vehicle administration, driver vehicles, and availability | DriverVehicles.jsx; availability.service.js |
| `assignments/` | Driver/vehicle assignments and assignment access checks | AdminAssignments.jsx; assignment-access.js |
| `drivers/` | Driver approval and rejection | AdminDrivers.jsx; admin-drivers.controller.js |
| `users/` | Account administration and suspension | AdminUsers.jsx; admin-users.controller.js |
| `update-requests/` | Driver correction requests and administrator reviews | DriverUpdateRequests.jsx; admin-update-requests.controller.js |
| `complaints/` | Private passenger complaints, evidence, and review timelines | ReportNew.jsx; admin-complaints.controller.js |
| `advisories/` | Road obstruction notices and advisory administration | Advisories.jsx; admin-advisories.controller.js |
| `analytics/` | Management reports and CSV exports | AdminAnalytics.jsx; analytics.controller.js |
| `audit/` | Audit-log browsing | AdminAuditLogs.jsx; audit.controller.js |
| `dashboard/` | Commuter, driver, administrator dashboards, and public overview | AdminDashboard.jsx; admin-dashboard.controller.js |
| `account/` | Profiles and account-security screens | CommuterProfile.jsx; commuter-profile.controller.js |
| `notifications/` | User notifications | Notifications.jsx; notification.controller.js |
| `home/` (website only) | Landing, About, Contact, Privacy, Terms, and Not Found pages | Landing.jsx; InfoPage.jsx |
| `admin/` (backend only) | Shared administrator form-option lists | admin-options.controller.js |

## Inside a feature

Website feature folders use only the subfolders they need:

`pages/` contains screens, `components/` contains reusable pieces of that feature, and `utils/` contains pure helpers. The screen filename identifies its audience: `AdminRoutes.jsx` is the administrator's route screen, while `RouteFinder.jsx` is public.

Backend feature folders contain `*.controller.js` for API behavior, `*.validators.js` for field checks, and `*.service.js` for reusable business rules. Public, driver, commuter, and administrator controllers have explicit names.

## Shared files and entry points

| Location | Purpose |
|---|---|
| `client/src/main.jsx` | Starts React |
| `client/src/app/App.jsx` | All website URLs |
| `client/src/app/ProtectedRoute.jsx` | Website access gates |
| `client/src/shared/components/ui/` | One named file per shared component, such as Input.jsx or Modal.jsx |
| `client/src/shared/components/admin/` | Reusable administration table/form and status changer |
| `client/src/shared/components/maps/` | Map display and map loading |
| `client/src/shared/hooks/` | Separate useApi.js, useForm.js, and useDebounce.js |
| `client/src/shared/context/` | Authentication and toast state |
| `client/src/shared/layouts/` | Public and dashboard navigation |
| `client/src/shared/services/api.js` | Website connection to the API |
| `client/src/shared/styles/index.css` | Shared styles; colors also live in client/tailwind.config.js |
| `server/src/server.js` | Starts the backend |
| `server/src/app.js` | Express configuration |
| `server/src/routes/` | API URLs grouped into auth, public, commuter, driver, admin, and notifications |
| `server/src/config/` | Environment settings and MySQL pool |
| `server/src/shared/middleware/` | Permissions, uploads, error handling, and rate limits |
| `server/src/shared/validation/` | Reusable validation helpers and small rule-set indexes |
| `server/src/shared/utils/` | Audit writing, emails, tokens, notifications, and evidence storage |
| `server/src/scripts/` | Create an administrator or demonstration users |
| `server/tests/` | Database integration tests and database-free refactor regressions |
| `database/` | Initial schema and optional demonstration records |
| `agent/` | Engineering reference document; not runtime code |

## Reading imports

In frontend files, `@/` means `client/src/`. For example:

`import { useApi } from '@/shared/hooks/useApi';`

VS Code understands this alias through `client/jsconfig.json`. Use **Ctrl+P** to find a filename or **Ctrl+Shift+F** to search a feature. Generated `node_modules` and `dist` folders are hidden from Explorer through the workspace settings.

## Verify a change

From the project root, run `node scripts/check-structure.cjs` to check local imports and backend syntax. From `client/`, run `npm.cmd run lint`, `npm.cmd test`, and `npm.cmd run build`. From `server/`, run `npm.cmd test` (which includes `test:structure`, `fare-engine.test.js`, `api.test.js`, `research.test.js`, and `evaluation.test.js`) and `npm.cmd run test:backup-restore` to verify full SQL backup and restoration into an isolated temporary database.

Keep secrets in local `.env` files. Do not edit generated dependencies or builds. `database/naicgo_db.sql` creates the database and tables for a fresh installation; it does not delete existing databases. Complaint evidence in `server/storage/evidence/` is private.

For startup instructions, see [START_HERE.md](../START_HERE.md).

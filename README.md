# NaicGo

**New to this project? Open [START_HERE.md](START_HERE.md).** It explains first-time setup and how to open the live preview.

For live terminal availability, automatic bus arrivals/departures, Python-free development and deployment, see [terminal operations](docs/terminal-operations.md).

Looking for a file to edit? Use the [file and folder guide](docs/file-guide.md).

For the current terminal, route, mapping and fare workflows, see the [practical transportation development report](docs/practical-transport-report.md). Terminal registration requires a name, transportation type and map pin. Routes use an origin terminal and destination; road suggestions and optional fares are connected automatically. Active administrator saves are immediately public. Research tools remain optional.

For the researched Naic main-road terminal dataset, operator registry, safe import command and verification results, see [terminal research integration](docs/terminal-research-import.md). New candidates remain unpublished until scope and terminal evidence are reviewed.

For the executed source-research workflow, completeness dashboard, official tariff approval and exact-decimal fare engine, see the [Phase 13 implementation and research report](docs/phase13-research-report.md). Run `rtk proxy npm run research:transport --prefix server -- --apply` to back up the local database and repeat the workflow. Current research candidates do not establish publishable route fares.

**Development of a Web-Based Public Transportation Terminal Route Guide for Commuters in Naic, Cavite**

NaicGo centralizes information about public transportation terminals, documented routes, destinations, fares, driver-reported vehicle availability and registered drivers in Naic, Cavite. It supports four user experiences:

| Experience | What they can do |
|---|---|
| **Guest commuter** | Search routes, browse terminals, fares, transport categories, road advisories and maps — no account needed |
| **Registered commuter** | Everything a guest can do, plus submit private driver complaints with evidence, receive reference numbers, track status and get notifications |
| **Registered driver** | After administrator approval: view assignments and vehicles, report availability (Available / Unavailable / Temporarily Suspended), edit permitted vehicle details, submit information update requests |
| **Administrator** | Manage terminals, routes (ordered stops, terminals, alternatives), fares (with history), vehicles, assignments, obstruction notices; approve drivers; review update requests and passenger reports; analytics with CSV export; audit logs |

## Technology

- **Frontend:** React 18 + Vite, Tailwind CSS, React Router, Axios, custom Philippine vehicle icons, Leaflet/OpenStreetMap
- **Backend:** Node.js + Express REST API, bcrypt, JWT in HTTP-only cookies, express-validator, Helmet, express-rate-limit, CORS, Multer
- **Database:** PostgreSQL 18 (`naicgo_db`), node-postgres (`pg`) with bound parameters.

## Project structure

```text
Naic_Go/
  START_HERE.md             Setup and daily preview
  client/
    src/
      app/                  Website URLs and route guards
      features/             Screens and components grouped by feature
      shared/               Reusable UI, hooks, layouts, and utilities
      main.jsx              React entry point
  server/
    src/
      modules/              Controllers, validators, and services by feature
      routes/               API URLs grouped by access role
      shared/               Middleware, validation helpers, and utilities
      config/               Environment and database configuration
      scripts/              Administrator setup and transportation cleanup
      app.js                Express configuration
      server.js             API entry point
    storage/evidence/       Private complaint attachments
    tests/                  Integration and refactor regression tests
  database/                 Initial schema and reviewed research evidence
  docs/                     File guide, setup, API, and testing reference
  scripts/                  Source import and syntax verification
  agent/                    Engineering reference document
```

Frontend features and backend modules use matching names such as `routes`, `terminals`, `fares`, and `complaints`. See [the file guide](docs/file-guide.md) for exact file locations.

## Quick start (Windows)

Install the Node.js version in `.node-version` and PostgreSQL 18. Configure the `PG*` variables in `server/.env` using `server/.env.example`.

**Existing MySQL installation:** follow [the PostgreSQL migration guide](docs/postgresql-migration.md). The migration copies and verifies all records into an empty PostgreSQL database and preserves the MySQL source. Keep the existing `DB_*` settings until the copy is verified.

**Fresh installation:** create an empty PostgreSQL database named `naicgo_db`, then run from the project folder:

```powershell
npm.cmd install --prefix server
npm.cmd run db:init --prefix server
npm.cmd run create-admin --prefix server
npm.cmd run dev --prefix server
# In another terminal, after configuring client/.env:
npm.cmd install --prefix client
npm.cmd run dev --prefix client
```

Open http://localhost:5173 (API: http://localhost:5000). PostgreSQL must be running. XAMPP is only needed temporarily to read an existing MySQL installation during migration.

See [the setup guide](docs/setup-guide.md) for configuration, tests, and PostgreSQL backups. Historical reports may describe the previous MySQL installation; its schema and upgrade history are preserved under `database/legacy/mysql/`.

## Data integrity

- Demo transportation seeds and generation commands are disabled. Public terminals require active status, public visibility, valid Naic coordinates and a supported vehicle type. Administrator saves require no evidence or verification approval. Existing private research candidates retain their visibility.
- Vehicle availability is **driver-reported**, timestamped and marked *outdated* after `AVAILABILITY_FRESH_MINUTES`. It is not GPS tracking.
- Commuter route maps show saved road geometry and label generated suggestions separately from operator-confirmed paths. Moving a terminal flags connected geometry for recalculation and removes outdated public traces.
- Failed API calls show error states — the UI never substitutes placeholder data.

## Scope and limitations

Terminals and route origins are in Naic, Cavite; documented destinations may be inside or outside the municipality. Supported transportation types are tricycle, jeepney and bus. Availability comes from actual driver reports. Automatically generated paths are suggestions; no exact official service alignment is claimed.

## Transportation data completion

Open **Admin → Data Review** to inspect researched terminals, linked routes, maps, evidence gaps and source dates together. Import researched updates makes a database backup and fills missing fields while preserving staff-owned records. Eligible records publish only after an administrator confirms their accuracy. Nearby boarding points require a separate identity acknowledgement.

```powershell
npm run research:complete --prefix server
npm run research:complete --prefix server -- --apply
# Optional explicit OSM refresh, then backed-up import:
npm run research:complete --prefix server -- --refresh --apply
node server/src/scripts/verifyTransportCompletion.js --reimport
```

The first command previews the checked bundle. `--no-routing` skips road proposals. Development uses bounded OSRM suggestions for bus/jeepney and Valhalla road exclusions for tricycles. Configure dedicated `OSRM_BASE_URL` and `VALHALLA_BASE_URL` endpoints for production. Generated driving paths and durations are labelled as suggestions, and do not require a separate publication approval. No paid map API is required.

See [the data completion report](transportation-data-completion-report.md) for actual imported counts, source limitations, verification results and the official fare documents still needed. Research bundles import private candidates and never recreate demonstration records.

## Automatic route maps

**Admin → Routes** now uses two draggable pins. Select a saved boarding terminal or name and pin a boarding location, then select/search the destination or place its pin. Routing starts automatically, with road distance and estimated driving time. Optional road adjustments and saved transfer legs are under **Advanced Route Adjustments**. There is no mandatory road drawing, waypoint entry, evidence submission or verification approval.

Review the suggested service alignment and permitted roads before saving. Operator confirmation is optional. Saved geometry and endpoint coordinates restore on reopening and on commuter pages without another routing request. See [the automatic routing implementation and verification notes](docs/automatic-route-generation.md).

## Transportation cleanup

See [the executed cleanup report](transportation-data-cleanup-report.md) for the backup, removals, retained records, evidence limits and validation. `npm run cleanup:transport --prefix server` previews inventory; add `-- --apply` to back up the database and clean confirmed fictional records in one transaction. This command does not seed data.

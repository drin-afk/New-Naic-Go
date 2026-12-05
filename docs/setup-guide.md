# NaicGo Windows setup

Use PostgreSQL 18 and the patched Node.js version in .node-version. The backend uses node-postgres with bound SQL values, a PostgreSQL connection pool, and the Asia/Manila database timezone.

## Existing installation

If you have MySQL records, follow [the migration guide](postgresql-migration.md). Do not initialize over an existing database. The original MySQL database remains available for recovery.

## Create a fresh database

Install PostgreSQL and remember the password chosen for the postgres account. Ensure its Windows service is running. From the project folder:

```powershell
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
& "$pgBin\createdb.exe" -h 127.0.0.1 -p 5432 -U postgres -W naicgo_db
```

Enter the PostgreSQL password at the hidden prompt. If that database already exists, inspect it in pgAdmin; use an empty database with another name rather than deleting existing data.

Copy server/.env.example to server/.env only for a new installation. Set:

```dotenv
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=naicgo_db
PGUSER=postgres
PGPASSWORD=your-local-postgres-password
PGSSL=false
CLIENT_ORIGIN=http://localhost:5173
```

Also replace JWT_SECRET with a long random value. Generate one with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Keep credentials in server/.env, which is excluded from Git. Use PGSSL=true for a provider requiring TLS; certificate verification stays enabled. PGSSL_CA_FILE can point to a provider CA certificate when necessary.

Initialize the empty database and create an administrator:

```powershell
npm.cmd install --prefix server
npm.cmd run db:init --prefix server
npm.cmd run create-admin --prefix server
```

The initializer creates 38 tables, indexes, foreign keys, checks, identity sequences, timestamp triggers, and the three vehicle-type reference records. It refuses a nonempty database. No transportation demo records are seeded. The administrator password is entered at a hidden prompt.

## Run the backend and frontend

```powershell
npm.cmd run dev --prefix server
```

The backend should report a PostgreSQL connection on port 5432. Open http://localhost:5000/api/health and check that both api and database are ok.

In another terminal, copy client/.env.example to client/.env if needed, keep VITE_API_BASE_URL=/api, and run:

```powershell
npm.cmd install --prefix client
npm.cmd run dev --prefix client
```

Open http://localhost:5173. Vite proxies /api to Express so session cookies stay on the same origin.

## Maps, files, and email

Leaflet/OpenStreetMap displays saved terminals and routes. No Google Maps key is required. Development routing uses the configured OSRM and Valhalla endpoints; production needs suitable dedicated endpoints. OPENROUTESERVICE_API_KEY is optional and stays on the server. External geocoding requires GEOCODING_BASE_URL and GEOCODING_USER_AGENT; blank configuration keeps saved-address search and manual map pins available.

Private complaint attachments remain in server/storage/evidence, outside the public website. A database backup contains their metadata; separately back up the evidence directory. PostgreSQL migration does not move or expose those files.

SMTP_* and MAIL_FROM configure verification and password-reset email. Without SMTP, email delivery is unavailable. REQUIRE_EMAIL_VERIFICATION controls whether verification is required for complaint submission.

## Verification and backups

```powershell
npm.cmd run lint --prefix server
npm.cmd test --prefix server
npm.cmd run verify:build --prefix client
npm.cmd run test:e2e --prefix client -- --project=chromium
npm.cmd run test:backup-restore --prefix server
```

Integration and browser tests create and remove randomly named PostgreSQL databases; the configured test account needs CREATEDB permission. They do not overwrite the installed database. Browser checks need a supported Playwright browser; Windows Chromium checks use Microsoft Edge.

Backups use pg_dump. The restore verification restores into an isolated database, compares every table's rows, checks foreign-key relationships, and removes only that temporary database. Backups and reports are stored in database/backups, excluded from Git. The PostgreSQL installer paths are detected on Windows; PG_DUMP_PATH and PSQL_PATH can override them.

Historical migrate:terminals, migrate:terminal-publication, migrate:simplification, migrate:practical-transport, and migrate:route-finder commands now verify the PostgreSQL baseline, which includes those upgrades. Historical MySQL SQL files are under database/legacy/mysql and must not be applied to PostgreSQL.

## Troubleshooting

| Symptom | Check |
|---|---|
| Connection refused | Start PostgreSQL and check PGHOST/PGPORT |
| Password authentication failed | Correct PGUSER/PGPASSWORD in server/.env |
| Database does not exist | Create the database named by PGDATABASE |
| Relation does not exist | Complete db:init for a fresh database or the MySQL migration |
| Initialization refuses existing tables | Use an empty target; preserve the existing database |
| Login origin error | Keep the website on 5173 and CLIENT_ORIGIN consistent |
| npm.ps1 blocked | Use npm.cmd in PowerShell |
| Backup command unavailable | Install PostgreSQL command-line tools or set their explicit paths |

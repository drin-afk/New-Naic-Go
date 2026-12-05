# Start here: NaicGo

NaicGo runs locally with three parts:

| Part | Location | Purpose |
|---|---|---|
| Website | client/ | React pages and maps |
| Backend | server/ | Login, permissions, searches, and saved records |
| Database | Local PostgreSQL 18 | Accounts, terminals, routes, fares, and private reports |

## Existing MySQL records

Use [the PostgreSQL migration guide](docs/postgresql-migration.md). Keep your existing server/.env and DB_* settings; add PG* settings for PostgreSQL. Do not copy .env.example over your existing settings. The migration needs an empty target and leaves MySQL intact.

## First-time installation

1. Install the Node.js version in .node-version and PostgreSQL 18.
2. Create an empty PostgreSQL database named naicgo_db.
3. Copy server/.env.example to server/.env only if you do not already have that file. Set PGUSER, PGPASSWORD, PGDATABASE, and a long random JWT_SECRET.
4. Run from C:/projects/naicgo:

```powershell
npm.cmd install --prefix server
npm.cmd run db:init --prefix server
npm.cmd run create-admin --prefix server
npm.cmd install --prefix client
```

Copy client/.env.example to client/.env if needed. Keep VITE_API_BASE_URL=/api.

## Open the local website

Ensure the PostgreSQL Windows service is running. In two PowerShell terminals:

```powershell
cd C:\projects\naicgo
npm.cmd run dev --prefix server
```

```powershell
cd C:\projects\naicgo
npm.cmd run dev --prefix client
```

Open http://localhost:5173. Check the backend at http://localhost:5000/api/health. Keep both terminals open.

The database uses port 5432, the API uses 5000, and Vite uses 5173. Keep CLIENT_ORIGIN=http://localhost:5173. If Vite chooses another port, close the other preview and restart on 5173.

## Useful references

- [Setup and troubleshooting](docs/setup-guide.md)
- [Move existing MySQL records to PostgreSQL](docs/postgresql-migration.md)
- [File and feature guide](docs/file-guide.md)
- [API documentation](docs/api-documentation.md)

VS Code Live Server cannot run the backend. Use the Vite address above, or open it through VS Code's Simple Browser.

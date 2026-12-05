# Move NaicGo from MySQL to local PostgreSQL

The application now uses PostgreSQL 18. Its 38-table schema is in database/schema.sql and database/naicgo_db.sql; those two files are identical. Existing MySQL SQL files are preserved under database/legacy/mysql.

## Prepare the target

1. Keep the existing MySQL database and server/.env. Do not replace .env with .env.example.
2. Start MySQL so its existing records can be read. Install/start PostgreSQL 18.
3. Create an empty PostgreSQL database named naicgo_db through pgAdmin or createdb. The same name can exist independently in the two database engines.
4. Add the following to server/.env, using your PostgreSQL password:

```dotenv
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=naicgo_db
PGUSER=postgres
PGPASSWORD=your-postgres-password
PGSSL=false
```

Keep the old DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD values. Only the one-time migration reads them as the MySQL source. The running application reads PG* settings.

Stop application writes while doing the final copy, so no new MySQL changes arrive after its consistent snapshot. Leave the database services running.

## Preview and copy

Run from the project folder:

```powershell
npm.cmd install --prefix server
npm.cmd run db:migrate:mysql --prefix server
npm.cmd run db:migrate:mysql --prefix server -- --apply
```

The first migration command previews table counts without writing to either database. With --apply, the command:

1. Reads a consistent, read-only MySQL snapshot and saves a private recovery export under database/exports.
2. Backs up the target. Existing matching records are retained, missing records can be resumed, and conflicting primary-key records abort without overwriting anything.
3. Creates the schema for an empty target, or checks an existing complete schema, and copies missing records in one target transaction.
4. Compares every table's columns, row count, and normalized record digest, including JSON, credentials, IDs, and dates.
5. Advances identity sequences and checks all foreign keys before committing.

Failure rolls back target changes; the MySQL source is never changed. A copied result includes verified counts for every table. The export contains private account and report data and is excluded from Git. Do not run db:init before copying: the migration initializes its own empty target.

The migration's mysql2 dependency is development-only. Install with development dependencies for this command; normal PostgreSQL production runtime needs only pg.

## Verify and start

```powershell
npm.cmd run test:backup-restore --prefix server
npm.cmd run dev --prefix server
# In another terminal:
npm.cmd run dev --prefix client
```

Check http://localhost:5000/api/health, log in with an existing account, and check terminals, routes, fares, and private reports. Existing password hashes are copied unchanged. After the final copy and verification, PostgreSQL handles normal operation; XAMPP is no longer needed for NaicGo.

Existing complaint files remain in server/storage/evidence and keep their existing metadata. Back up that directory separately from the database. Do not delete the original MySQL database until you have confirmed the PostgreSQL installation and recovery backups.

## Database behavior retained

SQL sessions use Asia/Manila; dates and timestamps retain municipal wall-clock strings. Generated IDs, transaction rollback, nullable fields, nonnegative ID checks, enum-like value checks, foreign keys, JSON route segment checks, and updated_at triggers remain enforced. Account identifiers remain case insensitive. Query parameters are sent separately from SQL, including expanded IN lists.

The application no longer executes MySQL date functions, INSERT IGNORE, ON DUPLICATE KEY UPDATE, MySQL advisory locks, or MySQL system-catalog queries. PostgreSQL implements these operations directly. Map boundary queries use PostgreSQL's built-in geometric types, without requiring PostGIS.

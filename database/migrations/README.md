# PostgreSQL migrations

The active PostgreSQL baseline is [../schema.sql](../schema.sql), mirrored by [../naicgo_db.sql](../naicgo_db.sql). Initialize an empty database with `npm run db:init --prefix server`, or copy existing MySQL records with `npm run db:migrate:mysql --prefix server -- --apply`.

Migrations 010 and 011 are additive PostgreSQL upgrades for security fields and route segment validation. Their runners recognize already-applied changes. The current baseline includes both.

Earlier MySQL upgrades are preserved under [../legacy/mysql/migrations](../legacy/mysql/migrations). Do not run those SQL files on PostgreSQL. See [the migration guide](../../docs/postgresql-migration.md).

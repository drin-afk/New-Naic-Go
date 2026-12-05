# Historical MySQL implementation

These files document the previous MySQL/MariaDB schema and upgrade scripts. They are preserved for reference and source-data recovery. They are not PostgreSQL migrations and must not be run against the new database.

The active schema is ../../schema.sql. Follow ../../../docs/postgresql-migration.md to copy an existing MySQL installation into PostgreSQL. Runtime uses pg; mysql2 is retained only as a development dependency for the read-only migration command.

-- Archive evidence first. This explicit rollback removes only Phase 13 tables,
-- never terminals, routes, fares, users or previous migrations.
DROP TABLE IF EXISTS research_reviews;
DROP TABLE IF EXISTS research_runs;
DROP TABLE IF EXISTS route_fare_rules;
DROP TABLE IF EXISTS fare_rules;
DROP TABLE IF EXISTS research_sources;

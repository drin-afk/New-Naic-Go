-- Municipal administration simplification. Existing rows retain verification and publication.
-- Existing databases: prefer npm run migrate:simplification --prefix server -- --apply,
-- which creates and validates a full backup and applies only missing changes.

ALTER TABLE users MODIFY email VARCHAR(190) NULL;
ALTER TABLE vehicle_types ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE terminals ADD COLUMN publication_state ENUM('draft','published','inactive') NULL;
ALTER TABLE fares MODIFY fare_type ENUM('fixed','range','requires_confirmation','distance','minimum','stop_to_stop','special') NOT NULL;
ALTER TABLE terminals ADD COLUMN created_by INT UNSIGNED NULL, ADD CONSTRAINT fk_terminals_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE terminals ADD COLUMN updated_by INT UNSIGNED NULL, ADD CONSTRAINT fk_terminals_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE terminals ADD COLUMN published_by INT UNSIGNED NULL, ADD CONSTRAINT fk_terminals_published_by FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE terminals ADD COLUMN published_at DATETIME NULL;
ALTER TABLE routes ADD COLUMN created_by INT UNSIGNED NULL, ADD CONSTRAINT fk_routes_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE routes ADD COLUMN updated_by INT UNSIGNED NULL, ADD CONSTRAINT fk_routes_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE routes ADD COLUMN published_by INT UNSIGNED NULL, ADD CONSTRAINT fk_routes_published_by FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE routes ADD COLUMN published_at DATETIME NULL;
ALTER TABLE fares ADD COLUMN updated_by INT UNSIGNED NULL, ADD CONSTRAINT fk_fares_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE fares ADD COLUMN published_by INT UNSIGNED NULL, ADD CONSTRAINT fk_fares_published_by FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE fares ADD COLUMN published_at DATETIME NULL;
ALTER TABLE road_obstruction_reports ADD COLUMN created_by INT UNSIGNED NULL, ADD CONSTRAINT fk_road_obstruction_reports_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE road_obstruction_reports ADD COLUMN updated_by INT UNSIGNED NULL, ADD CONSTRAINT fk_road_obstruction_reports_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE road_obstruction_reports ADD COLUMN published_by INT UNSIGNED NULL, ADD CONSTRAINT fk_road_obstruction_reports_published_by FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE road_obstruction_reports ADD COLUMN published_at DATETIME NULL;
ALTER TABLE fares ADD COLUMN fare_rule_id INT UNSIGNED NULL, ADD CONSTRAINT fk_fares_fare_rule_id FOREIGN KEY (fare_rule_id) REFERENCES fare_rules(id) ON DELETE SET NULL;
ALTER TABLE fares ADD COLUMN origin_stop_id INT UNSIGNED NULL, ADD CONSTRAINT fk_fares_origin_stop_id FOREIGN KEY (origin_stop_id) REFERENCES route_stops(id) ON DELETE SET NULL;
ALTER TABLE fares ADD COLUMN destination_stop_id INT UNSIGNED NULL, ADD CONSTRAINT fk_fares_destination_stop_id FOREIGN KEY (destination_stop_id) REFERENCES route_stops(id) ON DELETE SET NULL;

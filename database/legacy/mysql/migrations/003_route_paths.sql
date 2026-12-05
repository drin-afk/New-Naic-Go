CREATE TABLE IF NOT EXISTS route_paths (
 route_id INT UNSIGNED PRIMARY KEY,
 segments JSON NOT NULL,
 evidence_reference TEXT NULL,
 approved TINYINT(1) NOT NULL DEFAULT 0,
 distance_km DECIMAL(9,3) NULL,
 reviewed_by INT UNSIGNED NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
 FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS route_research_candidates (
 research_key VARCHAR(100) PRIMARY KEY,
 route_id INT UNSIGNED NULL,
 origin_terminal_id INT UNSIGNED NOT NULL,
 destination_name VARCHAR(150) NULL,
 vehicle_type_id TINYINT UNSIGNED NOT NULL,
 evidence_reference TEXT NOT NULL,
 FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE SET NULL,
 FOREIGN KEY (origin_terminal_id) REFERENCES terminals(id),
 FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id)
) ENGINE=InnoDB;

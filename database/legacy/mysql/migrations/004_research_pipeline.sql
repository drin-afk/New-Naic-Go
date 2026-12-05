CREATE TABLE IF NOT EXISTS research_sources (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, source_key VARCHAR(100) NOT NULL UNIQUE,
 source_type VARCHAR(40) NOT NULL, document_title VARCHAR(255) NOT NULL, document_url VARCHAR(1000) NULL,
 organization VARCHAR(150) NULL, published_date DATE NULL, retrieved_at DATETIME NULL,
 document_reference VARCHAR(255) NULL, evidence_excerpt TEXT NULL, verification_notes TEXT NULL,
 confidence VARCHAR(50) NOT NULL, retrieval_status VARCHAR(50) NOT NULL DEFAULT 'identified',
 content_hash CHAR(64) NULL, last_checked_at DATETIME NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS fare_rules (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, rule_key VARCHAR(100) NOT NULL UNIQUE,
 source_id INT UNSIGNED NOT NULL, vehicle_class VARCHAR(80) NOT NULL,
 fare_type ENUM('distance','fixed') NOT NULL DEFAULT 'distance', currency CHAR(3) NOT NULL DEFAULT 'PHP',
 base_fare DECIMAL(12,2) NULL, base_distance_km DECIMAL(10,3) NULL, additional_rate DECIMAL(12,4) NULL,
 fixed_fare DECIMAL(12,2) NULL, rounding_increment DECIMAL(10,2) NULL,
 formula_json JSON NULL, effective_from DATE NULL, effective_until DATE NULL,
 verification_status ENUM('unverified','verified','rejected') NOT NULL DEFAULT 'unverified',
 reviewed_by INT UNSIGNED NULL, last_reviewed_at DATETIME NULL,
 notes TEXT NULL,
 FOREIGN KEY(source_id) REFERENCES research_sources(id), FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS route_fare_rules (
 route_id INT UNSIGNED NOT NULL, rule_id INT UNSIGNED NOT NULL,
 operator_id INT UNSIGNED NULL, origin_stop_id INT UNSIGNED NULL, destination_stop_id INT UNSIGNED NULL,
 applicability_evidence TEXT NOT NULL, approved_by INT UNSIGNED NULL,
 distance_metres INT UNSIGNED NULL, distance_evidence TEXT NULL,
 PRIMARY KEY(route_id,rule_id),
 FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
 FOREIGN KEY(rule_id) REFERENCES fare_rules(id), FOREIGN KEY(operator_id) REFERENCES transport_operators(id),
 FOREIGN KEY(origin_stop_id) REFERENCES route_stops(id), FOREIGN KEY(destination_stop_id) REFERENCES route_stops(id),
 FOREIGN KEY(approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS research_runs (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, executed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 status VARCHAR(30) NOT NULL, actor_id INT UNSIGNED NULL, summary_json JSON NULL,
 FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS research_reviews (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, identity_key VARCHAR(150) NOT NULL UNIQUE,
 entity_type VARCHAR(30) NOT NULL, entity_id INT UNSIGNED NULL, source_id INT UNSIGNED NULL,
 research_status VARCHAR(30) NOT NULL DEFAULT 'needs_review', confidence VARCHAR(50) NOT NULL,
 proposal_json JSON NOT NULL, review_status ENUM('pending','reviewed','rejected') NOT NULL DEFAULT 'pending',
 reviewed_by INT UNSIGNED NULL, reviewed_at DATETIME NULL,
 FOREIGN KEY(source_id) REFERENCES research_sources(id), FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
 KEY idx_research_queue(review_status,entity_type)
) ENGINE=InnoDB;

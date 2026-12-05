-- Additive research/provenance and operator registry. No terminal data is altered.
CREATE TABLE IF NOT EXISTS terminal_research_profiles (
  terminal_id INT UNSIGNED PRIMARY KEY,
  category ENUM('terminal_facility','loading_point','unknown') NOT NULL DEFAULT 'unknown',
  municipality VARCHAR(100) NOT NULL DEFAULT 'Naic',
  jurisdiction_status ENUM('documented_naic','needs_review','outside_naic') NOT NULL DEFAULT 'needs_review',
  road_access ENUM('direct_main_road','accessible_main_road','out_of_scope','needs_review') NOT NULL DEFAULT 'needs_review',
  road_name VARCHAR(150) NULL,
  landmark VARCHAR(255) NULL,
  plus_code VARCHAR(30) NULL,
  coordinate_status ENUM('unconfirmed','map_supported','field_confirmed') NOT NULL DEFAULT 'unconfirmed',
  publication_status ENUM('review','approved','withheld') NOT NULL DEFAULT 'review',
  scope_evidence TEXT NULL,
  source_url VARCHAR(1000) NULL,
  route_claim TEXT NULL,
  admin_notes TEXT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_terminal_publication_scope (publication_status, jurisdiction_status, road_access),
  CONSTRAINT fk_research_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
  CONSTRAINT fk_research_reviewer FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS terminal_research_entries (
  research_key VARCHAR(100) PRIMARY KEY,
  terminal_id INT UNSIGNED NULL,
  claimed_name VARCHAR(150) NOT NULL,
  resolution ENUM('canonical','existing_match','possible_alias','held_for_review') NOT NULL,
  evidence_json JSON NOT NULL,
  imported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_research_terminal (terminal_id),
  CONSTRAINT fk_entry_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transport_operators (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  research_key VARCHAR(100) NULL,
  name VARCHAR(150) NOT NULL,
  identity_key VARCHAR(180) NOT NULL,
  address VARCHAR(255) NULL,
  municipality VARCHAR(100) NOT NULL DEFAULT 'Naic',
  status ENUM('active','inactive') NOT NULL DEFAULT 'inactive',
  verification_status ENUM('unverified','verified') NOT NULL DEFAULT 'unverified',
  verification_source TEXT NULL,
  source_url VARCHAR(1000) NULL,
  verified_at DATE NULL,
  verified_by INT UNSIGNED NULL,
  notes TEXT NULL,
  evidence_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_operator_research (research_key),
  UNIQUE KEY uq_operator_identity (identity_key),
  CONSTRAINT fk_operator_reviewer FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS operator_vehicle_types (
  operator_id INT UNSIGNED NOT NULL,
  vehicle_type_id TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (operator_id, vehicle_type_id),
  CONSTRAINT fk_ovt_operator FOREIGN KEY (operator_id) REFERENCES transport_operators(id) ON DELETE CASCADE,
  CONSTRAINT fk_ovt_type FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS terminal_operators (
  terminal_id INT UNSIGNED NOT NULL,
  operator_id INT UNSIGNED NOT NULL,
  association_kind ENUM('documented_address','confirmed_service') NOT NULL DEFAULT 'documented_address',
  verification_status ENUM('unverified','verified') NOT NULL DEFAULT 'unverified',
  evidence_reference TEXT NOT NULL,
  PRIMARY KEY (terminal_id, operator_id),
  KEY idx_terminal_operator_reverse (operator_id),
  CONSTRAINT fk_to_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
  CONSTRAINT fk_to_operator FOREIGN KEY (operator_id) REFERENCES transport_operators(id) ON DELETE CASCADE
) ENGINE=InnoDB;

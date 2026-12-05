-- Run with migrateTerminalPublication.js. Additive enums keep legacy clients compatible.
ALTER TABLE terminals
  MODIFY status ENUM('active','inactive','archived','unknown') NOT NULL DEFAULT 'active',
  MODIFY verification_status ENUM('verified','unverified','demo','needs_review') NOT NULL DEFAULT 'unverified';
ALTER TABLE terminal_research_profiles
  MODIFY coordinate_status ENUM('unconfirmed','map_supported','field_confirmed','approximate') NOT NULL DEFAULT 'unconfirmed',
  MODIFY publication_status ENUM('draft','published','unpublished','review','approved','withheld') NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS identity_status ENUM('distinct','needs_review') NOT NULL DEFAULT 'distinct';
CREATE TABLE IF NOT EXISTS terminal_import_runs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dataset_version VARCHAR(100) NOT NULL,
  action VARCHAR(30) NOT NULL,
  administrator_id INT UNSIGNED NULL,
  report_json JSON NOT NULL,
  before_json JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_terminal_import_admin FOREIGN KEY (administrator_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS terminal_import_mutex (id TINYINT UNSIGNED PRIMARY KEY) ENGINE=InnoDB;
UPDATE terminal_research_profiles SET publication_status = CASE publication_status
  WHEN 'review' THEN 'draft' WHEN 'approved' THEN 'published' WHEN 'withheld' THEN 'unpublished' ELSE publication_status END
WHERE publication_status IN ('review','approved','withheld');

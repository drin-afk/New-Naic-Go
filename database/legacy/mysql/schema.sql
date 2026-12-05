-- =====================================================================
-- NaicGo: Web-Based Public Transportation Terminal Route Guide
-- MySQL / MariaDB schema (XAMPP compatible: MariaDB 10.4+ / MySQL 8+)
-- Fresh installation: mysql -u root -p < database/naicgo_db.sql
-- phpMyAdmin: open Import and select this file; no database selection needed.
-- Creates naicgo_db, its 38 tables, and the three supported vehicle types.
-- This is a schema/reference-data file, not a backup of live project records.
-- No existing database or tables are dropped. Use only for a fresh installation.
-- No transportation demo records are seeded. Import sourced candidates as private drafts.
-- Create your administrator separately with: cd server && npm run create-admin
-- =====================================================================

CREATE DATABASE IF NOT EXISTS naicgo_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE naicgo_db;

-- ---------------------------------------------------------------------
-- 1. users
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username         VARCHAR(40)  NOT NULL,
  email            VARCHAR(190) NOT NULL,
  password_hash    VARCHAR(100) NOT NULL,
  session_version  INT UNSIGNED NOT NULL DEFAULT 0,
  full_name        VARCHAR(120) NOT NULL,
  role             ENUM('commuter','driver','admin') NOT NULL,
  status           ENUM('active','pending','suspended','rejected','inactive') NOT NULL DEFAULT 'active',
  email_verified_at DATETIME NULL,
  terms_accepted_at DATETIME NULL,
  last_login_at    DATETIME NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, status)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. vehicle_types (created early: referenced by profiles)
-- ---------------------------------------------------------------------
CREATE TABLE vehicle_types (
  id          TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(20) NOT NULL,
  name        VARCHAR(50) NOT NULL,
  description VARCHAR(255) NULL,
  UNIQUE KEY uq_vehicle_types_code (code)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. commuter_profiles
-- ---------------------------------------------------------------------
CREATE TABLE commuter_profiles (
  user_id           INT UNSIGNED PRIMARY KEY,
  contact_number    VARCHAR(20) NULL,
  preferred_contact ENUM('email','phone','none') NOT NULL DEFAULT 'email',
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. driver_profiles
-- ---------------------------------------------------------------------
CREATE TABLE driver_profiles (
  user_id          INT UNSIGNED PRIMARY KEY,
  contact_number   VARCHAR(20) NULL,
  vehicle_type_id  TINYINT UNSIGNED NOT NULL,
  operator_name    VARCHAR(120) NULL,
  association_name VARCHAR(120) NULL,
  vehicle_details  VARCHAR(255) NULL,
  approval_status  ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  approval_reason  VARCHAR(255) NULL,
  reviewed_by      INT UNSIGNED NULL,
  reviewed_at      DATETIME NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_dp_approval (approval_status),
  CONSTRAINT fk_dp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_dp_vtype FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id),
  CONSTRAINT fk_dp_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. terminals
-- ---------------------------------------------------------------------
CREATE TABLE terminals (
  association_name VARCHAR(150) NULL,
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name                VARCHAR(150) NOT NULL,
  address             VARCHAR(255) NOT NULL,
  barangay            VARCHAR(100) NULL,
  latitude            DECIMAL(10,7) NULL,
  longitude           DECIMAL(10,7) NULL,
  description         TEXT NULL,
  operating_hours     VARCHAR(120) NULL,
  contact_info         VARCHAR(500) NULL,
  operating_schedule  JSON NULL,
  status              ENUM('active','inactive','archived','unknown') NOT NULL DEFAULT 'active',
  verification_status ENUM('verified','unverified','demo','needs_review') NOT NULL DEFAULT 'unverified',
  verified_at         DATE NULL,
  verification_source VARCHAR(500) NULL,
  verified_by         INT UNSIGNED NULL,
  is_demo             TINYINT(1) NOT NULL DEFAULT 0,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_terminals_name (name),
  KEY idx_terminals_status (status),
  CONSTRAINT fk_terminal_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_terminal_lat CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  CONSTRAINT chk_terminal_lng CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180))
) ENGINE=InnoDB;

-- Supported vehicle types per terminal (many-to-many)
CREATE TABLE terminal_vehicle_types (
  terminal_id     INT UNSIGNED NOT NULL,
  vehicle_type_id TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (terminal_id, vehicle_type_id),
  CONSTRAINT fk_tvt_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE,
  CONSTRAINT fk_tvt_vtype FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. routes
-- ---------------------------------------------------------------------
CREATE TABLE routes (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code                VARCHAR(30)  NOT NULL,
  name                VARCHAR(150) NOT NULL,
  origin              VARCHAR(150) NOT NULL,
  destination         VARCHAR(150) NOT NULL,
  vehicle_type_id     TINYINT UNSIGNED NOT NULL,
  distance_km         DECIMAL(9,3) NULL,
  description         TEXT NULL,
  bidirectional       TINYINT(1) NOT NULL DEFAULT 0,
  requires_transfer   TINYINT(1) NOT NULL DEFAULT 0,
  transfer_notes       VARCHAR(255) NULL,
  operator_id          INT UNSIGNED NULL,
  operating_hours      VARCHAR(500) NULL,
  source_reference     VARCHAR(1000) NULL,
  destination_scope    ENUM('within_naic','outside_naic','needs_review') NOT NULL DEFAULT 'needs_review',
  status              ENUM('active','inactive','suspended','archived') NOT NULL DEFAULT 'active',
  verification_status ENUM('verified','unverified','demo') NOT NULL DEFAULT 'unverified',
  verified_at         DATE NULL,
  is_demo             TINYINT(1) NOT NULL DEFAULT 0,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_routes_code (code),
  KEY idx_routes_type_status (vehicle_type_id, status),
  KEY idx_routes_origin (origin),
  KEY idx_routes_destination (destination),
  CONSTRAINT fk_routes_vtype FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. route_stops (ordered)
-- ---------------------------------------------------------------------
CREATE TABLE route_stops (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  route_id     INT UNSIGNED NOT NULL,
  stop_order   SMALLINT UNSIGNED NOT NULL,
  name         VARCHAR(150) NOT NULL,
  terminal_id  INT UNSIGNED NULL,
  latitude     DECIMAL(10,7) NULL,
  longitude    DECIMAL(10,7) NULL,
  is_boarding  TINYINT(1) NOT NULL DEFAULT 1,
  is_dropoff   TINYINT(1) NOT NULL DEFAULT 1,
  notes        VARCHAR(255) NULL,
  UNIQUE KEY uq_route_stop_order (route_id, stop_order),
  KEY idx_route_stops_name (name),
  CONSTRAINT fk_rs_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
  CONSTRAINT fk_rs_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. route_terminals
-- ---------------------------------------------------------------------
CREATE TABLE route_terminals (
  route_id    INT UNSIGNED NOT NULL,
  terminal_id INT UNSIGNED NOT NULL,
  role        ENUM('origin','destination','intermediate') NOT NULL DEFAULT 'intermediate',
  PRIMARY KEY (route_id, terminal_id),
  KEY idx_rt_terminal (terminal_id),
  CONSTRAINT fk_rt_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
  CONSTRAINT fk_rt_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. fares (history preserved; is_current marks the published one)
-- ---------------------------------------------------------------------
CREATE TABLE fares (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  route_id            INT UNSIGNED NOT NULL,
  passenger_category  ENUM('regular','student','senior_pwd') NOT NULL DEFAULT 'regular',
  service_type        ENUM('standard','shared','special') NOT NULL DEFAULT 'standard',
  fare_type           ENUM('fixed','range','requires_confirmation') NOT NULL,
  amount_min          DECIMAL(8,2) NULL,
  amount_max          DECIMAL(8,2) NULL,
  effective_date      DATE NULL,
  source              VARCHAR(255) NULL,
  verification_status ENUM('verified','unverified','demo') NOT NULL DEFAULT 'unverified',
  verified_at         DATE NULL,
  is_current          TINYINT(1) NOT NULL DEFAULT 1,
  notes               VARCHAR(255) NULL,
  created_by          INT UNSIGNED NULL,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fares_route_current (route_id, is_current),
  KEY idx_fares_current_service (route_id, passenger_category, service_type, is_current),
  CONSTRAINT fk_fares_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
  CONSTRAINT fk_fares_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_fare_amounts CHECK (
    (amount_min IS NULL OR amount_min >= 0) AND
    (amount_max IS NULL OR amount_max >= 0) AND
    (amount_min IS NULL OR amount_max IS NULL OR amount_max >= amount_min))
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. vehicles
-- ---------------------------------------------------------------------
CREATE TABLE vehicles (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  identifier      VARCHAR(40) NOT NULL COMMENT 'Plate number or body number',
  vehicle_type_id TINYINT UNSIGNED NOT NULL,
  description     VARCHAR(255) NULL,
  capacity        SMALLINT UNSIGNED NULL,
  color           VARCHAR(40) NULL,
  status          ENUM('active','inactive','suspended','archived') NOT NULL DEFAULT 'active',
  is_demo         TINYINT(1) NOT NULL DEFAULT 0,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vehicles_identifier (identifier),
  KEY idx_vehicles_type_status (vehicle_type_id, status),
  CONSTRAINT fk_vehicles_vtype FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 11. vehicle_assignments (history retained via is_active/end_date)
-- ---------------------------------------------------------------------
CREATE TABLE vehicle_assignments (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  driver_id   INT UNSIGNED NOT NULL,
  vehicle_id  INT UNSIGNED NOT NULL,
  route_id    INT UNSIGNED NULL,
  terminal_id INT UNSIGNED NULL,
  start_date  DATE NOT NULL,
  end_date    DATE NULL,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  assigned_by INT UNSIGNED NULL,
  notes       VARCHAR(255) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_va_driver_active (driver_id, is_active),
  KEY idx_va_vehicle_active (vehicle_id, is_active),
  KEY idx_va_route (route_id),
  CONSTRAINT fk_va_driver FOREIGN KEY (driver_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_va_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
  CONSTRAINT fk_va_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE SET NULL,
  CONSTRAINT fk_va_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE SET NULL,
  CONSTRAINT fk_va_assigner FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 12. vehicle_availability_reports (driver-reported, NOT GPS)
-- ---------------------------------------------------------------------
CREATE TABLE vehicle_availability_reports (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  vehicle_id  INT UNSIGNED NOT NULL,
  driver_id   INT UNSIGNED NOT NULL,
  terminal_id INT UNSIGNED NULL,
  status      ENUM('available','unavailable','temporarily_suspended') NOT NULL,
  note        VARCHAR(255) NULL,
  reported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_var_vehicle_time (vehicle_id, reported_at),
  KEY idx_var_time (reported_at),
  CONSTRAINT fk_var_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
  CONSTRAINT fk_var_driver FOREIGN KEY (driver_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_var_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 13. driver_update_requests
-- ---------------------------------------------------------------------
CREATE TABLE driver_update_requests (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  driver_id        INT UNSIGNED NOT NULL,
  entity_type      ENUM('route','fare','terminal','vehicle','other') NOT NULL,
  entity_id        INT UNSIGNED NULL,
  title            VARCHAR(150) NOT NULL,
  proposed_changes TEXT NOT NULL,
  reason           VARCHAR(500) NULL,
  status           ENUM('pending','approved','rejected','correction_requested') NOT NULL DEFAULT 'pending',
  reviewer_id      INT UNSIGNED NULL,
  review_notes     VARCHAR(500) NULL,
  reviewed_at      DATETIME NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_dur_status (status),
  KEY idx_dur_driver (driver_id),
  CONSTRAINT fk_dur_driver FOREIGN KEY (driver_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_dur_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 14. road_obstruction_reports
-- ---------------------------------------------------------------------
CREATE TABLE road_obstruction_reports (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title               VARCHAR(150) NOT NULL,
  location_description VARCHAR(255) NOT NULL,
  latitude            DECIMAL(10,7) NULL,
  longitude           DECIMAL(10,7) NULL,
  description         TEXT NOT NULL,
  affected_route_id   INT UNSIGNED NULL,
  category            ENUM('road_work','flooding','accident','event','closure','other') NOT NULL DEFAULT 'other',
  reported_by         INT UNSIGNED NULL,
  reported_at         DATETIME NOT NULL,
  starts_at           DATETIME NULL,
  expires_at          DATETIME NULL,
  verification_status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  resolution_status   ENUM('active','resolved') NOT NULL DEFAULT 'active',
  is_published        TINYINT(1) NOT NULL DEFAULT 0,
  admin_notes         TEXT NULL,
  reviewed_by         INT UNSIGNED NULL,
  is_demo             TINYINT(1) NOT NULL DEFAULT 0,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_ror_public (is_published, verification_status, resolution_status),
  KEY idx_ror_route (affected_route_id),
  CONSTRAINT fk_ror_route FOREIGN KEY (affected_route_id) REFERENCES routes(id) ON DELETE SET NULL,
  CONSTRAINT fk_ror_reporter FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_ror_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 15. route_alternatives (documented)
-- ---------------------------------------------------------------------
CREATE TABLE route_alternatives (
  id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  route_id             INT UNSIGNED NOT NULL,
  alternative_route_id INT UNSIGNED NOT NULL,
  notes                VARCHAR(255) NULL,
  created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_route_alt (route_id, alternative_route_id),
  CONSTRAINT fk_ra_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
  CONSTRAINT fk_ra_alt FOREIGN KEY (alternative_route_id) REFERENCES routes(id) ON DELETE CASCADE,
  CONSTRAINT chk_ra_not_self CHECK (route_id <> alternative_route_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 16. driver_reports (passenger complaints — PRIVATE)
-- ---------------------------------------------------------------------
CREATE TABLE driver_reports (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no       VARCHAR(24) NOT NULL,
  commuter_id        INT UNSIGNED NOT NULL,
  vehicle_type_id    TINYINT UNSIGNED NOT NULL,
  vehicle_identifier VARCHAR(60) NULL COMMENT 'As typed by commuter (plate/body no.)',
  driver_identifier  VARCHAR(120) NULL COMMENT 'Driver name/description as typed by commuter',
  vehicle_id         INT UNSIGNED NULL COMMENT 'Association established by admin or page context',
  driver_id          INT UNSIGNED NULL COMMENT 'Association established by admin only',
  route_id           INT UNSIGNED NULL,
  terminal_id        INT UNSIGNED NULL,
  incident_date      DATE NOT NULL,
  incident_time      TIME NULL,
  category           ENUM('scam_fraud','overcharging','misconduct_harassment','unsafe_driving',
                          'route_deviation','discrimination','other') NOT NULL,
  description        TEXT NOT NULL,
  preferred_contact  ENUM('email','phone','none') NOT NULL DEFAULT 'email',
  contact_detail     VARCHAR(120) NULL,
  status             ENUM('submitted','under_review','info_requested','resolved','closed','rejected')
                     NOT NULL DEFAULT 'submitted',
  assigned_admin_id  INT UNSIGNED NULL,
  admin_notes        TEXT NULL COMMENT 'PRIVATE: never returned to commuters or drivers',
  driver_response    TEXT NULL COMMENT 'Driver side, recorded by admin',
  resolution_summary TEXT NULL,
  rejection_reason   VARCHAR(500) NULL,
  created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_driver_reports_ref (reference_no),
  KEY idx_dr_commuter (commuter_id),
  KEY idx_dr_status (status),
  KEY idx_dr_category (category),
  KEY idx_dr_created (created_at),
  CONSTRAINT fk_dr_commuter FOREIGN KEY (commuter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_dr_vtype FOREIGN KEY (vehicle_type_id) REFERENCES vehicle_types(id),
  CONSTRAINT fk_dr_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
  CONSTRAINT fk_dr_driver FOREIGN KEY (driver_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_dr_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE SET NULL,
  CONSTRAINT fk_dr_terminal FOREIGN KEY (terminal_id) REFERENCES terminals(id) ON DELETE SET NULL,
  CONSTRAINT fk_dr_admin FOREIGN KEY (assigned_admin_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Complaint evidence files (stored outside the web root, served only to authorized users)
CREATE TABLE driver_report_evidence (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_id     INT UNSIGNED NOT NULL,
  stored_name   VARCHAR(80) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type     VARCHAR(60) NOT NULL,
  size_bytes    INT UNSIGNED NOT NULL,
  uploaded_by   INT UNSIGNED NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_evidence_stored (stored_name),
  CONSTRAINT fk_ev_report FOREIGN KEY (report_id) REFERENCES driver_reports(id) ON DELETE CASCADE,
  CONSTRAINT fk_ev_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 17. driver_report_history
-- ---------------------------------------------------------------------
CREATE TABLE driver_report_history (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  report_id   INT UNSIGNED NOT NULL,
  actor_id    INT UNSIGNED NULL,
  action      VARCHAR(60) NOT NULL,
  from_status VARCHAR(30) NULL,
  to_status   VARCHAR(30) NULL,
  note        TEXT NULL,
  is_internal TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = admin-only entry',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_drh_report (report_id, created_at),
  CONSTRAINT fk_drh_report FOREIGN KEY (report_id) REFERENCES driver_reports(id) ON DELETE CASCADE,
  CONSTRAINT fk_drh_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 18. notifications
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  type       VARCHAR(40) NOT NULL,
  title      VARCHAR(150) NOT NULL,
  message    VARCHAR(500) NOT NULL,
  link       VARCHAR(255) NULL,
  read_at    DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notif_user (user_id, read_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 19. audit_logs (no passwords/tokens stored)
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id    INT UNSIGNED NULL,
  action      VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NULL,
  entity_id   INT UNSIGNED NULL,
  details     TEXT NULL,
  ip_address  VARCHAR(45) NULL,
  user_agent  VARCHAR(255) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_action (action),
  KEY idx_audit_entity (entity_type, entity_id),
  KEY idx_audit_created (created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 20. password_reset_tokens (only SHA-256 hashes stored)
-- ---------------------------------------------------------------------
CREATE TABLE password_reset_tokens (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  target_email VARCHAR(190) NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_prt_hash (token_hash),
  KEY idx_prt_user (user_id),
  CONSTRAINT fk_prt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 21. email_verification_tokens
-- ---------------------------------------------------------------------
CREATE TABLE email_verification_tokens (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  target_email VARCHAR(190) NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_evt_hash (token_hash),
  KEY idx_evt_user (user_id),
  CONSTRAINT fk_evt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Reference data (not demo data): supported vehicle categories
INSERT INTO vehicle_types (code, name, description) VALUES
 ('tricycle', 'Tricycle', 'Short-distance motorized tricycle service'),
 ('jeepney',  'Jeepney',  'Fixed-route public utility jeepney'),
 ('bus',      'Bus',      'Public utility bus service');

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
  coordinate_status ENUM('unconfirmed','map_supported','field_confirmed','approximate') NOT NULL DEFAULT 'unconfirmed',
  publication_status ENUM('draft','published','unpublished','review','approved','withheld') NOT NULL DEFAULT 'draft',
  identity_status ENUM('distinct','needs_review') NOT NULL DEFAULT 'distinct',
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
  organization_type ENUM('operator','cooperative','toda') NOT NULL DEFAULT 'operator',
  acronym VARCHAR(60) NULL,
  service_area VARCHAR(500) NULL,
  contact_info VARCHAR(500) NULL,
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

ALTER TABLE routes ADD CONSTRAINT fk_routes_operator FOREIGN KEY (operator_id) REFERENCES transport_operators(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS route_paths (
 needs_recalculation TINYINT(1) NOT NULL DEFAULT 0,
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

CREATE TABLE IF NOT EXISTS research_sources (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, source_key VARCHAR(100) NOT NULL UNIQUE,
 source_type VARCHAR(40) NOT NULL, document_title VARCHAR(255) NOT NULL, document_url VARCHAR(1000) NULL,
 organization VARCHAR(150) NULL, published_date DATE NULL, retrieved_at DATETIME NULL,
 document_reference VARCHAR(255) NULL, evidence_excerpt TEXT NULL, verification_notes TEXT NULL,
 confidence VARCHAR(50) NOT NULL, retrieval_status VARCHAR(50) NOT NULL DEFAULT 'identified',
 content_hash CHAR(64) NULL, stored_file_name VARCHAR(120) NULL, extraction_method VARCHAR(40) NULL, last_checked_at DATETIME NULL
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
 service_type ENUM('standard','shared','special') NOT NULL DEFAULT 'standard',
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

-- Revoked JWTs are retained until their signed expiry.
CREATE TABLE revoked_sessions (
 session_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 expires_at DATETIME NOT NULL,
 KEY idx_revoked_expiry (expires_at)
) ENGINE=InnoDB;

-- New writes must contain a bounded array of segment objects. Detailed GeoJSON validation remains in the application.
ALTER TABLE route_paths ADD CONSTRAINT chk_route_segment_objects CHECK (
  JSON_TYPE(segments) = 'ARRAY'
  AND JSON_LENGTH(segments) <= 12
  AND (JSON_LENGTH(segments) <= 0 OR JSON_TYPE(JSON_EXTRACT(segments, '$[0]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 1 OR JSON_TYPE(JSON_EXTRACT(segments, '$[1]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 2 OR JSON_TYPE(JSON_EXTRACT(segments, '$[2]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 3 OR JSON_TYPE(JSON_EXTRACT(segments, '$[3]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 4 OR JSON_TYPE(JSON_EXTRACT(segments, '$[4]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 5 OR JSON_TYPE(JSON_EXTRACT(segments, '$[5]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 6 OR JSON_TYPE(JSON_EXTRACT(segments, '$[6]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 7 OR JSON_TYPE(JSON_EXTRACT(segments, '$[7]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 8 OR JSON_TYPE(JSON_EXTRACT(segments, '$[8]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 9 OR JSON_TYPE(JSON_EXTRACT(segments, '$[9]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 10 OR JSON_TYPE(JSON_EXTRACT(segments, '$[10]')) = 'OBJECT')
  AND (JSON_LENGTH(segments) <= 11 OR JSON_TYPE(JSON_EXTRACT(segments, '$[11]')) = 'OBJECT')
);

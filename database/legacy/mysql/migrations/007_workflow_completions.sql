-- =====================================================================
-- Migration 007: Workflow Completions (Road Obstruction Windows & Categories,
-- Advanced Fare Rules & Applicability, and PDF Source Archival Metadata)
-- =====================================================================

ALTER TABLE road_obstruction_reports
  ADD COLUMN IF NOT EXISTS category ENUM('road_work','flooding','accident','event','closure','other') NOT NULL DEFAULT 'other' AFTER affected_route_id,
  ADD COLUMN IF NOT EXISTS starts_at DATETIME NULL AFTER reported_at,
  ADD COLUMN IF NOT EXISTS expires_at DATETIME NULL AFTER starts_at;

ALTER TABLE route_fare_rules
  ADD COLUMN IF NOT EXISTS service_type ENUM('standard','shared','special') NOT NULL DEFAULT 'standard' AFTER destination_stop_id;

ALTER TABLE research_sources
  ADD COLUMN IF NOT EXISTS stored_file_name VARCHAR(120) NULL AFTER content_hash,
  ADD COLUMN IF NOT EXISTS extraction_method VARCHAR(40) NULL AFTER stored_file_name;

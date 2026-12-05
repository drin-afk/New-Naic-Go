ALTER TABLE terminals ADD COLUMN IF NOT EXISTS contact_info VARCHAR(500) NULL;

ALTER TABLE transport_operators
  ADD COLUMN IF NOT EXISTS organization_type ENUM('operator','cooperative','toda') NOT NULL DEFAULT 'operator',
  ADD COLUMN IF NOT EXISTS acronym VARCHAR(60) NULL,
  ADD COLUMN IF NOT EXISTS service_area VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS contact_info VARCHAR(500) NULL;

ALTER TABLE routes
  ADD COLUMN IF NOT EXISTS operator_id INT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS operating_hours VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS source_reference VARCHAR(1000) NULL,
  ADD COLUMN IF NOT EXISTS destination_scope ENUM('within_naic','outside_naic','needs_review') NOT NULL DEFAULT 'needs_review',
  ADD FOREIGN KEY IF NOT EXISTS fk_routes_operator (operator_id) REFERENCES transport_operators(id) ON DELETE SET NULL;

ALTER TABLE fares
  ADD COLUMN IF NOT EXISTS service_type ENUM('standard','shared','special') NOT NULL DEFAULT 'standard',
  ADD INDEX IF NOT EXISTS idx_fares_current_service (route_id, passenger_category, service_type, is_current);

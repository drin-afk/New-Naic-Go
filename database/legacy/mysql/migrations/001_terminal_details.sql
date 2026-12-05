-- Existing installations only. Back up naicgo_db first, select it in phpMyAdmin,
-- then import this file ONCE. Fresh installs already include these columns.
-- Existing terminal records are preserved. No verification evidence is invented.
ALTER TABLE terminals
  ADD COLUMN operating_schedule JSON NULL AFTER operating_hours,
  ADD COLUMN verification_source VARCHAR(500) NULL AFTER verified_at,
  ADD COLUMN verified_by INT UNSIGNED NULL AFTER verification_source,
  ADD CONSTRAINT fk_terminal_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL;

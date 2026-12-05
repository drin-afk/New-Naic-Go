-- Additive migration. Existing records and IDs are retained.
-- Legacy JWTs without a session ID/version deliberately stop authenticating.
ALTER TABLE users ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE email_verification_tokens ADD COLUMN target_email VARCHAR(190) NULL;
ALTER TABLE password_reset_tokens ADD COLUMN target_email VARCHAR(190) NULL;
-- Old unbound links cannot establish ownership of an address or reset credentials.
UPDATE email_verification_tokens SET used_at=NOW() WHERE used_at IS NULL AND target_email IS NULL;
UPDATE password_reset_tokens SET used_at=NOW() WHERE used_at IS NULL AND target_email IS NULL;
CREATE TABLE IF NOT EXISTS revoked_sessions (
  session_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  expires_at DATETIME NOT NULL,
  KEY idx_revoked_expiry (expires_at)
) ENGINE=InnoDB;

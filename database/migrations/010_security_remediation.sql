-- PostgreSQL additive migration for an older PostgreSQL installation.
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version BIGINT NOT NULL DEFAULT 0 CHECK (session_version >= 0);
ALTER TABLE email_verification_tokens ADD COLUMN IF NOT EXISTS target_email VARCHAR(190) NULL;
ALTER TABLE password_reset_tokens ADD COLUMN IF NOT EXISTS target_email VARCHAR(190) NULL;
UPDATE email_verification_tokens SET used_at=NOW() WHERE used_at IS NULL AND target_email IS NULL;
UPDATE password_reset_tokens SET used_at=NOW() WHERE used_at IS NULL AND target_email IS NULL;
CREATE TABLE IF NOT EXISTS revoked_sessions (session_id CHAR(64) PRIMARY KEY, expires_at TIMESTAMP NOT NULL);
CREATE INDEX IF NOT EXISTS idx_revoked_expiry ON revoked_sessions (expires_at);

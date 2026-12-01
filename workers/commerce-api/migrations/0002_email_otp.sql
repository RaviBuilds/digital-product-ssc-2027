-- Phase 2A: email OTP verification support. Additive only; 0001_init.sql is untouched.
--
-- email_verifications (from 0001) already holds: otp_hash, attempts, max_attempts, expires_at,
-- verified_at, consumed_at, request_ip_hash. Two things were missing:
--   * invalidated_at: marks an OTP superseded by a newer one, or expired/locked. It is separate from
--     consumed_at, which must only mean "used by a created order".
--   * verification_token_hash: lets the backend (Phase 2B order creation) check server-side that an email
--     was verified, without trusting any frontend flag. Only a hash of the random token is stored.

ALTER TABLE email_verifications ADD COLUMN invalidated_at TEXT;
ALTER TABLE email_verifications ADD COLUMN verification_token_hash TEXT;

CREATE UNIQUE INDEX idx_email_verifications_token
  ON email_verifications (verification_token_hash)
  WHERE verification_token_hash IS NOT NULL;

-- Fixed-window style rate limiting that the Worker enforces itself.
-- key_hash is an HMAC of the email or IP, never the raw value.
CREATE TABLE rate_limit_events (
  id          TEXT PRIMARY KEY,
  bucket      TEXT NOT NULL,
  key_hash    TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_rate_limit_lookup ON rate_limit_events (bucket, key_hash, created_at);
CREATE INDEX idx_rate_limit_created ON rate_limit_events (created_at);

-- Production hardening: durable sign-in lockout lookups.
-- The login route queries failed attempts by account email and by IP address
-- over a rolling 15-minute window, so both access paths are indexed.

CREATE INDEX IF NOT EXISTS login_history_email_created_idx
  ON login_history (lower(email), created_at DESC);

CREATE INDEX IF NOT EXISTS login_history_ip_created_idx
  ON login_history (ip, created_at DESC);

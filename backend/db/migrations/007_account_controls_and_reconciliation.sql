-- 19xbet365 - Responsible-play runtime session tracking + QR event reconciliation.
-- Idempotent migration.

ALTER TABLE responsible_limits
  ADD COLUMN IF NOT EXISTS last_reality_check_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS qr_payment_events_status_idx
  ON qr_payment_events (status, received_at DESC);

CREATE INDEX IF NOT EXISTS qr_payment_events_deposit_idx
  ON qr_payment_events (deposit_id);

CREATE INDEX IF NOT EXISTS sessions_active_account_idx
  ON sessions (account_id, expires_at DESC)
  WHERE revoked_at IS NULL;

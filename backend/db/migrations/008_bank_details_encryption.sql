-- 19xbet365 - Encrypted bank payout details at rest + reconciliation audit support.
-- Idempotent migration.

ALTER TABLE withdrawal_requests
  ADD COLUMN IF NOT EXISTS bank_details_encrypted TEXT;

-- Existing rows are backfilled lazily by the application on first read/admin view
-- when the encryption key is configured; new rows never store plaintext account
-- numbers, IFSC codes, UPI IDs or holder names in the legacy columns.
CREATE INDEX IF NOT EXISTS withdrawal_requests_reviewed_by_idx
  ON withdrawal_requests (reviewed_by, reviewed_at DESC);

-- 19xbet365 - Internal QR token deposits and bank withdrawals with 3x wagering.
-- Idempotent migration. Existing financial history is preserved.

-- ---------------------------------------------------------------------------
-- 1. QR deposit orders
-- ---------------------------------------------------------------------------

ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS qr_payload TEXT;
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS qr_image_data TEXT;
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS qr_expires_at TIMESTAMPTZ;
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS utr TEXT;
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS utr_submitted_at TIMESTAMPTZ;
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS payment_currency TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2);
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS credited_amount NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE deposit_requests ADD COLUMN IF NOT EXISTS verification_source TEXT;

ALTER TABLE deposit_requests DROP CONSTRAINT IF EXISTS deposit_requests_status_check;
ALTER TABLE deposit_requests ADD CONSTRAINT deposit_requests_status_check
  CHECK (status IN ('pending','approved','rejected','cancelled','expired'));

DROP INDEX IF EXISTS deposit_requests_utr_unique_idx;
CREATE UNIQUE INDEX deposit_requests_utr_unique_idx
  ON deposit_requests (upper(btrim(utr)))
  WHERE utr IS NOT NULL AND status IN ('pending','approved');

CREATE INDEX IF NOT EXISTS deposit_requests_pending_idx
  ON deposit_requests (account_id, created_at DESC)
  WHERE status = 'pending';

-- Signed QR payment notifications (bank/UPI relay or payment verification
-- service). Every callback is stored so retries are idempotent and disputed
-- payments can be reconciled against the bank statement.
CREATE TABLE IF NOT EXISTS qr_payment_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_event_id TEXT NOT NULL UNIQUE,
  reference         TEXT NOT NULL,
  utr               TEXT NOT NULL,
  amount            NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency          TEXT NOT NULL DEFAULT 'INR',
  status            TEXT NOT NULL CHECK (status IN ('processed','rejected')),
  reason            TEXT,
  deposit_id        UUID REFERENCES deposit_requests(id) ON DELETE SET NULL,
  payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qr_payment_events_reference_idx
  ON qr_payment_events (upper(btrim(reference)), received_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS qr_payment_events_processed_utr_idx
  ON qr_payment_events (upper(btrim(utr)))
  WHERE status = 'processed';

-- ---------------------------------------------------------------------------
-- 2. Bank withdrawal details and wagering snapshot
-- ---------------------------------------------------------------------------

ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS bank_account_holder TEXT;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS bank_name TEXT;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS bank_account_number TEXT;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS bank_ifsc TEXT;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS wagering_required NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS wagering_completed NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS deposit_total NUMERIC(14,2) NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- 3. Retire the old deposit bonus configuration
-- ---------------------------------------------------------------------------

DELETE FROM platform_settings WHERE key = 'depositBonusTiers';

-- ---------------------------------------------------------------------------
-- 4. New operator settings (idempotent inserts)
-- ---------------------------------------------------------------------------

INSERT INTO platform_settings (key, value, description) VALUES
  ('depositUpiId', '"19xbet365@upi"', 'UPI ID encoded into each generated deposit QR'),
  ('depositPayeeName', '"19xbet365"', 'Payee name encoded into each generated deposit QR'),
  ('depositQrExpiryMinutes', '20', 'Minutes before an unpaid deposit QR is shown as expired'),
  ('withdrawalWagerMultiplier', '3', 'Times the total deposited amount that must be wagered before a bank withdrawal')
ON CONFLICT (key) DO NOTHING;

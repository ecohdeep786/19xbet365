-- 19xbet365 - Real TOTP two-factor authentication and login challenges.
-- Idempotent migration.

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS totp_secret_encrypted TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS totp_recovery_hashes JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS totp_confirmed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS two_factor_challenges (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS two_factor_challenges_account_idx ON two_factor_challenges (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS two_factor_challenges_expiry_idx ON two_factor_challenges (expires_at);

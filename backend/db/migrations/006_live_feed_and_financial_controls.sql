-- 19xbet365 - Real live sports feed (ESPN) + financial control hardening.
-- Idempotent migration.

ALTER TABLE matches ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'seed';
ALTER TABLE matches ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS status_detail TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS feed_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS feed_updated_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS matches_source_external_uidx
  ON matches (source, external_id);
CREATE INDEX IF NOT EXISTS matches_source_status_idx
  ON matches (source, status, start_time);

-- Token adjustments are a Master Admin financial control only.
UPDATE roles
SET permissions = permissions - 'credits.adjust'
WHERE code <> 'master_admin' AND permissions ? 'credits.adjust';

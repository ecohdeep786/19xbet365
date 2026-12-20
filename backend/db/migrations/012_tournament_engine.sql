-- 19xbet365 - Real tournament standings and automatic prize-pool settlement.
-- Idempotent migration.

ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ;
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS prize_paid_total NUMERIC(14,2) NOT NULL DEFAULT 0;

-- Refresh legacy seeded tournament windows that are already in the past so
-- live tournaments can be entered and settled on the new engine.
UPDATE tournaments
SET starts_at = now() - interval '2 days', ends_at = now() + interval '5 days', status = 'live'
WHERE id = 't1' AND ends_at < now();

UPDATE tournaments
SET starts_at = now() + interval '2 days', ends_at = now() + interval '7 days', status = 'upcoming'
WHERE id = 't2' AND ends_at < now();

UPDATE tournaments
SET starts_at = now() - interval '3 days', ends_at = now() + interval '10 days', status = 'live'
WHERE id = 't3' AND ends_at < now();

UPDATE tournaments
SET starts_at = now() - interval '1 day', ends_at = now() + interval '12 days', status = 'live'
WHERE id = 't4' AND ends_at < now();

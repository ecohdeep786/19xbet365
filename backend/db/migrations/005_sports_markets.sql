-- 19xbet365 - Multi-market football selections (double chance, totals, BTTS).
-- Existing 1X2 selections default to market = '1x2' and remain valid.

ALTER TABLE bet_selections ADD COLUMN IF NOT EXISTS market TEXT NOT NULL DEFAULT '1x2';

-- Selection and market validation lives in the server-side sportsbook engine.
-- Migration 010 widens the schema to Sportsbook 2.0 markets; the narrow checks
-- added by early builds are removed here so seeds and upgrades stay compatible.
ALTER TABLE bet_selections DROP CONSTRAINT IF EXISTS bet_selections_selection_check;
ALTER TABLE bet_selections DROP CONSTRAINT IF EXISTS bet_selections_market_check;

CREATE INDEX IF NOT EXISTS bet_selections_market_idx
  ON bet_selections (match_id, market, result);

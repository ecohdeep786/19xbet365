-- 19xbet365 - Multi-market football selections (double chance, totals, BTTS).
-- Existing 1X2 selections default to market = '1x2' and remain valid.

ALTER TABLE bet_selections ADD COLUMN IF NOT EXISTS market TEXT NOT NULL DEFAULT '1x2';

ALTER TABLE bet_selections DROP CONSTRAINT IF EXISTS bet_selections_selection_check;
ALTER TABLE bet_selections ADD CONSTRAINT bet_selections_selection_check
  CHECK (selection IN ('home','draw','away','1x','12','x2','over25','under25','btts_yes','btts_no'));

ALTER TABLE bet_selections DROP CONSTRAINT IF EXISTS bet_selections_market_check;
ALTER TABLE bet_selections ADD CONSTRAINT bet_selections_market_check
  CHECK (market IN ('1x2','double_chance','totals_2.5','btts'));

CREATE INDEX IF NOT EXISTS bet_selections_market_idx
  ON bet_selections (match_id, market, result);

-- 19xbet365 - Sportsbook 2.0: expanded markets, system bets and cash out.
-- Idempotent migration.

-- Selections are validated by the server-side sportsbook engine. Dropping the
-- narrow CHECK constraints lets new market families (DNB, totals lines, team
-- totals, odd/even, correct score) be stored without rewriting history.
ALTER TABLE bet_selections DROP CONSTRAINT IF EXISTS bet_selections_selection_check;
ALTER TABLE bet_selections DROP CONSTRAINT IF EXISTS bet_selections_market_check;

-- System bets are stored as individual combination tickets with their
-- system size and total leg count. Cash-out settles an open ticket early.
ALTER TABLE bets DROP CONSTRAINT IF EXISTS bets_type_check;
ALTER TABLE bets ADD CONSTRAINT bets_type_check CHECK (type IN ('single','acca','system'));
ALTER TABLE bets ADD COLUMN IF NOT EXISTS system_size INTEGER;
ALTER TABLE bets ADD COLUMN IF NOT EXISTS system_legs INTEGER;
ALTER TABLE bets ADD COLUMN IF NOT EXISTS cashout_value NUMERIC(14,2);
ALTER TABLE bets ADD COLUMN IF NOT EXISTS cashout_at TIMESTAMPTZ;

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN (
    'opening_balance','welcome_bonus','game_stake','game_win','bet_stake','bet_win','bet_refund','bet_cashout',
    'admin_credit','admin_debit','referral_reward','promo_credit','bonus_expiry','deposit','deposit_bonus',
    'fantasy_entry','fantasy_win','fantasy_refund','withdrawal_request','withdrawal_paid','withdrawal_refund'
  ));

CREATE INDEX IF NOT EXISTS bets_account_status_idx ON bets (account_id, status, placed_at DESC);

-- Kabaddi is a core India-facing sportsbook vertical in the reference product.
INSERT INTO sports (slug, name, icon, event_count)
VALUES ('kabaddi', 'Kabaddi', 'kabaddi', 0)
ON CONFLICT (slug) DO NOTHING;

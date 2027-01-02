# Live audit evidence — 2 January 2027

Captured by `scripts/live-user-audit.mjs` during a real-user run of the production build (dark theme, no KYC/wagering gates).

- `report.json` — machine-readable results: **60/60** checks passed, zero console and page errors.
- `01-home-visitor.jpeg` — public home with dark theme and active-sport quick strip.
- `02-new-player-dashboard.jpeg` — new player after registration (₹0.00 empty wallet, deposit-first guidance).
- `03-deposit-required-gate.jpeg` — game play blocked until the first deposit.
- `04-deposit-qr.jpeg` — generated payment QR from the admin collection QR.
- `05-deposit-verifying.jpeg` — UTR submitted, payment awaiting verification.
- `06-deposit-credited.jpeg` — wallet credited 1:1 after verification (no bonus).
- `07-withdraw-ready.jpeg` — Withdraw page opens the bank form immediately (no KYC or wagering step).
- `08-admin-deposit-verify-modal.jpeg` — Master Admin deposit verification modal (UTR + received amount).
- `09-admin-deposit-credited.jpeg` — admin deposits queue after credit.
- `10-admin-withdrawals-review.jpeg` — bank withdrawals review queue with masked bank details.
- `11-dice-played.jpeg` — settled Dice Roll round and balance change.
- `12-sports-bet.jpeg` — 1X2 selection placed from the bet slip.
- `12a-sports-markets.jpeg` — expanded football extra markets.
- `12b-blackjack.jpeg` — Blackjack table UI with Hit/Stand/Double/Split controls.
- `13-withdraw-ready.jpeg` — withdrawal request form ready with no wagering progress panel.
- `14-withdraw-pending.jpeg` — pending withdrawal with masked player bank details.
- `15-player-wallet.jpeg` — INR wallet ledger.
- `16-responsible.jpeg` — responsible-play tools.
- `17-mobile-deposit.jpeg` — 390×844 deposit page, no horizontal overflow.
- `18-mobile-withdraw.jpeg` — 390×844 withdraw page, no horizontal overflow.
- `19-admin-withdrawal-review.jpeg` — admin withdrawal review with masked bank details and audited reveal.
- `20-admin-withdrawal-pay-modal.jpeg` — admin mark-paid modal with bank payment reference.
- `21-admin-withdrawal-paid.jpeg` — admin queue after payout.
- `22-player-withdraw-paid.jpeg` — player paid history with bank reference.
- `23-player-wallet-final.jpeg` — reconciled wallet after payout.
- `24-mobile-drawer.jpeg` — 390×844 mobile navigation drawer.
- `25-mobile-markets.jpeg` — 390×844 football extra-market slip (retained capture).
- `26-mobile-blackjack.jpeg` — 390×844 Blackjack layout (retained capture).

The audit creates a temporary player, deposit and withdrawal; the local QA database can be reseeded afterwards. Screenshots preserve the evidence.

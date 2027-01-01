# Visual evidence

`capture/product/` contains **73 screenshots** of the 19xbet365 production build, captured by `scripts/capture-screenshots.mjs` in headless Edge at:

- **1440 × 900** desktop for public, fantasy, player, game, compliance and admin views;
- **390 × 844** mobile for home, sports, casino, fantasy, game, wallet, deposit, login and admin views.

The set includes fantasy cricket, identity verification, withdrawals, Master Admin revenue/risk, fantasy operations, KYC review and deposit review.

The script authenticates through the real API, uses a clean reseeded demo state, and captures live API data. Run it from the repository root while the Express server is running:

```bash
node scripts/capture-screenshots.mjs
```

The reference research captures used during the visual study are retained only in the local working environment and are excluded from this public repository because they contain third-party website artwork. See `docs/VISUAL_COMPARISON_REPORT.md` for the comparison notes.

## Dark theme evidence

- `capture/apple-dark/e2e/` — 21 screenshots from the final dark-theme end-to-end journey, plus `e2e-report.json` (**54/54** checks, zero console/page errors).
- `capture/apple-dark/audit-report.json` — route sweep of 76 destinations for light-surface leakage, low-contrast text and horizontal overflow (**0 errors**).
- See `capture/apple-dark/README.md` and `docs/APPLE_DARK_RELEASE_2027-01-01.md`.

## Focused evidence

- `capture/live-audit-2026-11-25/` — full real-user money-flow audit (**63/63** checks, `report.json`, `latest-run.log` + 28 screenshots): empty-wallet gate, generated payment QR, UTR verification, auto-credit, admin verification modal, KYC approval, Dice Roll, 1X2 + expanded football extra markets, Blackjack Hit/Stand/Double/Split, 3× wagering unlocked, bank withdrawal form, pending/paid history, wallet ledger, responsible play, mobile deposit/withdraw, admin full bank details review, payout modal, audit trail, mobile drawer and mobile markets/blackjack.
- `capture/platform-controls/` — platform-controls audit (**63/63** checks): admin deposit reconciliation across tabs, system health, profile privacy, reality-check modal, results tab separation.
- `capture/qr-upload-journey/` — admin uploads collection QR → player generates deposit QR → UTR submitted → admin verifies → wallet credited → game settled → INR ledger (**20/20** checks).
- `capture/compliance-audit/` — KYC approval, 3× wagering unlocked withdrawal, full bank-detail admin review, bank payment reference and paid player history.
- `capture/firebase-audit/` — Firebase player sign-in, email-verification banner, deposit gate and registration evidence.
- `capture/fantasy-audit/` — fantasy lobby, lineup builder, entry and admin fantasy operations (including contest creation modal).
- `capture/sportsbook-v2/` — Sportsbook 2.0 UI QA (**25/25** checks): expanded football markets, upcoming/live match centre, system bet slip, cash-out confirm/cashed-out history, mobile home and mobile markets.
- `capture/all-games-play/` — full browser playthrough of **59/59** playable games (`report.json`, final state).
- `capture/card-games/` — Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down and mobile layouts (**14/14** checks).
- `capture/two-factor/` — Security setup QR, recovery codes, login challenge (**10/10** checks).
- `capture/a11y-audit/` — accessibility smoke report (29 routes, zero findings).
- `capture/categories/` — Bingo, Poker, TV Games, Lotto, Toto, Scratch Cards, Hunting & Fishing, Other Games, Quick Play, Results and Statistics pages.
- `capture/live-feed/` — live scores, cricket match centre, commentary and squads.
- `capture/live-2027-01-01/` — production evidence for the dark-first release (Cloud Run revision `xbet365-00015-nnd`): `production-browser-audit.mjs` **25/25** checks, zero console/page errors, zero mobile overflow, with 11 desktop/mobile screenshots (`production-browser-report.json`).
- `capture/live-2026-12-19/` and `capture/live-2026-12-20/` — earlier live Cloud Run deployment evidence (https://xbet365-yf3vte6pka-uc.a.run.app).

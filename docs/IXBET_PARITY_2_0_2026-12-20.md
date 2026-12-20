# 19xbet365 — 1xBet Product Study & Parity 2.0 Release

**Date:** 20 December 2026  
**Reference reviewed:** public India-facing 1xBet pages (`https://1xbet.com/en`, fetched read-only on 20 Dec 2026) plus the earlier reference notes in `docs/REFERENCE_PRODUCT_ANALYSIS.md`, `docs/1XBET_NAV_COVERAGE.md` and `docs/PRODUCT_PARITY_MATRIX.md`.  
**Implementation:** original 19xbet365 code, artwork, copy and math. No 1xBet code, logo, game assets, copy or provider sessions were copied, scraped, bypassed or reused.

---

## 1. What the public reference audit showed

The public 1xBet India homepage and navigation were inspected read-only. Key product patterns observed:

1. **Two-row dense sportsbook shell** with Top Events, Cricket, Sports, Live, 1xGames, Slots, Live Casino, More menu (Quick Play, Esports, Promotions, Bingo, Toto, Results, Statistics, Poker, TV Games, Virtual sports, Other games, Hunting & Fishing, Scratch Cards, Lotto), search, language selector, balance, bet slip.
2. **India-focused sports mix** — Cricket, Football, Tennis, Kabaddi, Horse Racing highlighted, plus live score strips for in-progress cricket.
3. **Many markets per fixture** — 1X2, Double Chance, Draw No Bet, alternative totals lines, Both Teams To Score, team totals, odd/even, Correct Score and more; live prices move with the match state.
4. **Multiple bet types** — single, accumulator, multiple singles and system bets (e.g. 2/3, 3/4) where each combination is settled as its own ticket.
5. **Cash out** on open bets, with the offer moving live and settling immediately on confirmation.
6. **Dedicated event pages** with a scoreboard, all markets and in-play tracker/timeline.
7. **India-popular instant/card games** — Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down, alongside crash/mines/plinko/slots/live-casino-style RNG tables.
8. **Promotions and tournaments** backed by leaderboards, plus account security including authenticator-app 2FA.
9. **Dense game shortcuts and a mobile bottom bar** for Sports / Live / Casino / Bet slip / Account.

### Honest scope boundary

1xBet runs hundreds of third-party provider slots, live-dealer studios, licensed sports data feeds, dozens of local payment methods and regulated real-money licensing. Those cannot be copied or honestly claimed without contracts, certification and legal approval. This release closes the **product design and functional parity** gaps that can be implemented as original 19xbet365 features while keeping every simulated/house product clearly labelled.

---

## 2. What was implemented in Parity 2.0

### 2.1 Sportsbook 2.0 (backend + frontend)

| Area | Implementation |
| --- | --- |
| Sports coverage | Added **Kabaddi** (6 house events) plus extra football (12), cricket (4), basketball (4) and tennis (4) events. Catalogue now has **13 sports and 72 house events** (plus real ESPN live feed kept separate, information-only with no odds). |
| Market engine | `backend/src/services/sportsOdds.js` rewritten to derive all markets from stored 1X2 odds + fixture seed + live score/clock. **Football: 10 market families / 37 selections** — 1X2, Double Chance, Draw No Bet, Total Goals 1.5/2.5/3.5, Both Teams To Score, Team Total Goals 1.5, Total Goals Odd/Even, Correct Score (15 options including “Any other”). Other 3-way sports: 1X2, Double Chance, Draw No Bet, sport-specific Total (Points/Runs/Games/Maps/Sets/Rounds). 2-way sports: 1X2 + Total. |
| Live pricing | Live 1X2 prices are adjusted from normalised pre-match probabilities using current score difference and elapsed time; totals/BTTS/team totals/Correct Score are derived from a live Poisson/normal model. Impossible live outcomes and already-decided markets are hidden (e.g. Under 1.5 when two goals are already scored). Live clock/progress is computed dynamically and the frontend refreshes the board every 15 seconds. |
| Settlement | `sportsbook.js` settles every new market. Void legs (for example Draw No Bet on a draw) are handled correctly: a single DNB refunds; an accumulator with one void leg removes that leg and pays `stake × remaining winning odds` instead of voiding the whole ticket. |
| Bet types | `POST /api/bets` now supports `single`, `acca` (accumulator), `singles` (**multiple singles**, one ticket per selection) and `system` with `systemSize` (e.g. 2/3, 3/4 — one ticket per combination, capped at 30 combinations). Stake is per ticket; total stake, maximum return and multi-ticket settlement are exact and ledger-reconciled. `bets` migration `010` adds `system_size`, `system_legs`. |
| Cash out | New `sportsCashout.js` prices eligible open tickets from the same live probability model with a 10% early-settlement margin and a 98% cap. `GET /api/bets/:id/cashout` returns a quote; `POST /api/bets/:id/cashout` locks the bet, credits the wallet immediately with a `bet_cashout` ledger entry, marks `cashed_out`, notifies, audits and cannot double-settle or be settled again by the worker. `GET /api/player/bets` includes `cashOut` quotes for open bets. |
| Match centre | New API `GET /api/matches/:id` returns the enhanced match plus deterministic 19X tracker stats, form, head-to-head and timeline (`sportsMatchCentre.js`). New page **`/event/:id`** shows scoreboard, live progress, all market groups, tracker, stats, timeline and bet-slip rail; upcoming events explicitly show no fabricated timeline. It polls every 12s. Match rows link to it and expose an expanded market panel. |
| Tournaments | Real leaderboard computation + automatic top-five prize settlement (see 2.3). |

### 2.2 59 playable 19X Originals (+4 India-popular games)

Added four original server-RNG games to `shared/catalog.json`, `backend/src/services/gameEngine.js`, `frontend/src/pages/game/CardGames.tsx` and `frontend/src/styles/card-games.css`:

| Game | Category | Rules | RTP / Max win |
| --- | --- | --- | --- |
| **Andar Bahar** | Live Casino (in-house RNG table) | Joker card rank sets the target; single 52-card deck dealt alternately to Andar/Bahar until a rank match. Andar 1.87x, Bahar 1.99x (calibrated by simulation of the finite deck). | 96.5% / 1.99x |
| **Teen Patti** | Live Casino (in-house RNG table) | Player vs dealer, three cards each, standard ranking (Trail > Pure sequence > Sequence > Colour > Pair > High card); exact tie returns stake. | 96.5% / 1.93x |
| **Dragon Tiger** | Live Casino (in-house RNG table) | One card each; higher card wins, equal ranks = Tie. Dragon/Tiger 2.09x, Tie 12.55x. | 96.5% / 12.55x |
| **7 Up 7 Down** | Dice | Two dice; total 8–12 pays 2.31x, 2–6 pays 2.31x, exact 7 pays 5.79x. | 96.38% / 5.79x |

Catalogue is now **59 playable titles**. Copy that referenced “55” was updated (`Home`, `Casino`, `Auth`, `Help`, ticker, providers help article, docs). Card table visuals include playing cards, joker/sequence display, dice pips and responsive mobile layouts.

### 2.3 Real tournament standings and automatic prize settlement

New `backend/src/services/tournaments.js` plus migration `012_tournament_engine.sql`:

- Leaderboards are **computed from settled game rounds** inside each tournament window (`best payout / bet` multiplier, ties broken by entries/earliest settlement) or from winning sports bets for the Sports Predictor pool. Seeded fake leaderboard names were removed from seed/bootstrap output; empty tournaments show an honest “No qualifying rounds yet” state.
- `hydrateTournaments()` powers `/api/bootstrap`, `/api/tournaments` and the Home/Tournaments UI.
- When a tournament’s `ends_at` passes, `settleDueTournaments()` runs via `/api/bootstrap` (lazy serverless-safe) and `/api/internal/maintenance` (every 2 minutes). It locks the row, computes final standings, pays the top five **40% / 25% / 15% / 12% / 8%** (normalised for fewer qualifiers) with `promo_credit` ledger entries, inserts notifications, writes an immutable `tournament.settled` audit event, stores `prize_paid_total`/`settled_at`, and is idempotent on repeat runs.
- Promotion copy was corrected to only advertise implemented features: **Instant UPI Deposits**, **Crash Orbit: Altitude Week** (real tournament), **System Bet Builder**, **Cash Out Control**, **Mines Vault: Deep Run** (real tournament), **Bring a Friend** (existing referral reward). Removed the unimplemented “10% top-up on net losses” and “double prediction points” claims.

### 2.4 Real TOTP two-factor authentication

New `backend/src/lib/totp.js`, migration `011_account_totp_2fa.sql`, auth endpoints and Security/Login UI:

- Authenticator-app TOTP (RFC 6238 compatible, SHA-1, 6 digits, 30-second period, ±1 step window).
- Setup returns an `otpauth://` URI and server-rendered QR data URL; secret is AES-256-GCM encrypted at rest (existing `BANK_DETAILS_ENCRYPTION_KEY` envelope crypto) and never returned again.
- Enable requires a valid code and returns **8 one-time recovery codes**, stored only as SHA-256 hashes.
- Sign-in (both local password and Firebase flows) returns a short-lived hashed challenge token instead of a session when 2FA is enabled. `POST /api/auth/2fa/verify` accepts the current TOTP code or a recovery code (consumed on use), limits attempts to 5 per challenge and 30/min/IP, creates the session only after success and audits the method.
- `POST /api/auth/2fa/disable` requires a valid authenticator or recovery code and clears the secret/hashes and pending challenges.
- New Security page card walks through setup (QR + manual key), shows recovery codes once, shows Enabled/Off state, and disables with code confirmation. Login page adds the branded code step. Works for players and staff accounts.

### 2.5 Design, navigation and mobile upgrades

- **Homepage hero carousel** with three original slides (19X Originals, Sportsbook 2.0, Cricket/Kabaddi/all-in-one), previous/next buttons, three indicator tabs, auto-rotation every 9 seconds, pauses on hover/focus and respects `prefers-reduced-motion`.
- **Quick Play strip** on the homepage with 8 popular playable games and original artwork.
- **Expanded “More” mega menu** and Kabaddi shortcut in Sports menu; ticker game count is dynamic.
- **Mobile bottom navigation** (Sports, Live, Casino, Bet slip with count badge, Account/Sign in) visible at ≤900px, with safe-area padding and no horizontal overflow.
- **Bet slip redesign**: tabs for Bet slip / My open bets, accumulator/multiple singles/system selector, system-size chips with combination counts, per-bet stake, total stake and max return, cash-out offers and inline confirmation in “My open bets”.
- **My bets redesign**: real cash-out offer per open ticket, inline confirm, cascaded tab, cashed-out status styling, rows for all new selection markets, auto-refresh and live updates.
- **Match centre and card tables** responsive at 320–2560 widths.

---

## 3. Automated verification (local, fresh seed)

| Suite | Result |
| --- | --- |
| Frontend build (`tsc --noEmit && vite build`) | Pass — initial JS ~320 KB / **96.96 KB gzip** |
| `game-math-audit.mjs` | Pass — 45 calibrated rule engines + **14 dedicated originals = 59 playable** |
| `api-smoke`, `game-smoke`, `all-games-smoke`, `special-games-smoke`, `blackjack-smoke`, `security-smoke`, `risk-smoke` | Pass |
| `sportsbook-v2-smoke.mjs` | **42/42** — Kabaddi, 10 football market groups, 15 Correct Score options, live odds movement, match centre endpoint, validation, 2/3 system tickets, multiple singles, DNB void/refund, acca void-leg repricing, Correct Score settlement, cash-out quote/settle/repeat rejection/live value rise/ledger `bet_cashout`, system & singles settlement, final ledger reconciliation |
| `sports-markets-smoke`, `settlement-smoke`, `fixture-rollover-smoke`, `fantasy-smoke`, `account-lifecycle-smoke`, `referral-smoke`, `deposit-smoke` | Pass |
| `tournaments-smoke.mjs` | **11/11** — computed leaderboards, automatic settlement, top-five payout math, ledger/notification/audit, repeat-run idempotency |
| `two-factor-smoke.mjs` | **22/22** — encrypted setup, QR/otpauth, wrong code rejection, enable + 8 hashed recovery codes, login challenge without session, TOTP verify, recovery-code single use, disable + cleanup, audit trail |
| `all-games-play-ui-qa.mjs` | **59/59** games played and settled end-to-end via browser UI, wallet reconciled, 0 console errors |
| `sportsbook-v2-ui-qa.mjs` | **25/25** — hero carousel, quick game links, expanded markets, match centre upcoming/live, system bet placement via UI, cash-out inline confirm, cashed-out tab, open-bets drawer tab, mobile bottom nav, zero overflow/console errors |
| `two-factor-ui-qa.mjs` | **10/10** — Security setup QR/codes/enabled, login challenge + wrong code + correct code, disable, password-only login restored |
| `card-games-ui-qa.mjs` | **14/14** — Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down UI play/settle/reconcile + mobile overflow |
| `a11y-smoke.mjs` | **28–29 routes clean** (29 when the live ESPN match centre is present), extra-market labels unique (`23` buttons checked) |
| `live-user-audit.mjs` | **63/63** full player/admin journey |
| `platform-controls-smoke.mjs` | **63/63** |
| `qr-upload-journey-smoke.mjs` | **20/20** |
| `compliance-ui-audit.mjs`, `categories-ui-smoke.mjs`, `nav-ui-smoke.mjs`, `all-games-ui-smoke.mjs`, `firebase-smoke.mjs` | Pass |
| `live-feed-smoke.mjs` | **29/29** |
| `responsive-game-audit.mjs` | **258/258 checks**, 59 games, 0 failures/console errors |
| `backend/db/audit.js` (`audit:db`) | Pass — reconciliation, immutability, **11 versioned migrations** (`002`–`012`) |
| `npm audit --omit=dev` (backend + frontend) | **0 vulnerabilities** |

Screenshots/evidence:

- `capture/sportsbook-v2/` — home carousel, expanded markets, upcoming/live match centre, system bet slip, cash-out confirm/cashed-out history, mobile home bottom nav, mobile match centre, `report.json`.
- `capture/card-games/` — Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down and mobile Teen Patti, `report.json`.
- `capture/two-factor/` — Security setup QR, recovery codes, login challenge, `report.json`.

---

## 4. Deployment status

- Commit `c5df891` pushed to `main`; GitHub Actions CI run **`50639678998`** passed verify (build, dependency audit, game-math audit, migrations `002`–`012` applied twice on empty DB, seed, API/game/sportsbook-v2/tournaments/two-factor/referral/deposit/fantasy/account-lifecycle smokes, DB audit) and image build.
- Cloud Build image `us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest` built (ID `c837e12c-ee57-41d1-93af-173b53a9fc5c`); bootstrap execution `xbet365-bootstrap-7r5bb` applied migrations `010_sportsbook_v2.sql`, `011_account_totp_2fa.sql`, `012_tournament_engine.sql` and synced the 59-game catalogue, promotions, help articles, legal content and settings descriptions.
- Cloud Run revision **`xbet365-00013-sbs`** is serving 100% of traffic at https://xbet365-yf3vte6pka-uc.a.run.app with existing env/secrets (including `BANK_DETAILS_ENCRYPTION_KEY`, now also encrypting TOTP secrets).
- Live verified: production smoke **17/17** (59 games, 13 sports incl. Kabaddi, 72 events, 10 football market groups, match centre API, 4 computed tournaments, audit chain intact), production browser audit **25/25** (hero carousel/quick games, Kabaddi + football market panel, match centre, live ESPN feed/cricket match centre, admin QR/settings/revenue/reconciliation, mobile bottom nav, zero overflow/console errors; `capture/live-2026-12-20/`), `live-feed-smoke.mjs` **29/29**. Live settings remain `depositUpiId=""`, `depositQrImageData=""`, `licenseStatus="Play responsibly · 18+"` — collection QR is intentionally blank until the operator uploads the legal entity's real QR. Real-money licensing/legal/KYC/relay prerequisites remain external.

---

## 5. Remaining honest gaps after Parity 2.0

| Gap | Why it remains | What is needed |
| --- | --- | --- |
| 1xBet-scale sports data and odds | 1xBet uses licensed sportsbook feeds; our 19X Sports events are house-priced and real ESPN live scores are information-only (no odds). | Licensed sports data/odds provider contract, real-feed pricing/settlement, live streaming rights. |
| Third-party/certified casino providers | 1xBet shows hundreds of provider slots/live-dealer tables; copying them would infringe IP and require certification. | Provider contracts, game session adapters, certification and responsible-gaming review. |
| Languages/localisation | Interface is English; reference offers Hindi and many other languages. | Full translation catalogue, locale persistence, number/date/currency formatting QA, RTL support if added. |
| Payment methods | We support admin-uploaded UPI QR + manual verification/approval; reference lists cards, wallets, crypto, NetBanking and automated payouts. | Merchant/PSP contracts, signed bank/UPI relay, automated payout rails, reconciliation. |
| KYC/AML provider and document vault | Manual KYC submission/review only; no document upload/vault/liveness/sanctions screening. | Approved KYC/AML vendor, encrypted document storage, screening and geo rules. |
| Transactional email/SMS | Firebase handles player verification/reset; staff email/SMS/2FA recovery not provisioned (authenticator 2FA is now implemented). | Email/SMS provider and templates. |
| Licensing/legal sign-off | No gambling licence claimed; house events and original RNG games are labelled honestly. | Jurisdiction licence, legal review, AML/terms/privacy, independent RTP/RNG audit. |
| Infrastructure hardening | Cloud SQL zonal, max instances 1, no PITR drill, monitoring/paging, staging, custom domain or external pen test. | Production SRE work and penetration test. |
| Full bonus/wagering engine | Deposit bonuses intentionally removed; implemented promotions are deposits information, referrals, real tournaments and feature campaigns (System Bet Builder / Cash Out Control). | Compliance-approved bonus engine with separate bonus wallet and wagering tracking if the operator wants deposit match/cashback offers. |

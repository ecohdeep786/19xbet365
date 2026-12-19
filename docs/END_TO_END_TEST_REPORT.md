# End-to-End Test Report

**Date:** 19 December 2026
**Environment:** production Vite build served by Express; PostgreSQL 16 `astra_play` for the QA-seeded suite and a freshly bootstrapped `astra_play_prodtest` database for production-mode checks (`NODE_ENV=production`, CSP/HSTS class headers, local HTTPS/cookie overrides for the HTTP rehearsal); headless Edge 1440×900 and 390×844 for evidence capture; in-app browser for interactive checks.

## Automated smoke tests

| Script | Result | Evidence |
| --- | --- | --- |
| `scripts/api-smoke.mjs` | Passed: health, bootstrap, login, overview, transactions, activity, dice, Mines start, admin overview/network/accounts/audit/security/system | console output |
| `scripts/firebase-smoke.mjs` | Passed: real Firebase identity → server session, empty starting wallet (0 balance), idempotent re-login, unverified deposit gate, takeover protection, invalid-token rejection | console output |
| `scripts/firebase-ui-smoke.mjs` | Passed: Firebase sign-in, verification banner, deposit gate, session restoration after server logout, Firebase registration, seeded password login | `capture/firebase-audit/` |
| `scripts/all-games-smoke.mjs` | Passed: **55/55 catalogue games** played through the API and settled; zero failures; wallet reconciled | console output |
| `scripts/all-games-ui-smoke.mjs` | Passed: **55/55 game pages** loaded with no provider gate; representative sample played across every game family, including multi-step blackjack and video poker; zero console/page errors | console output |
| `scripts/special-games-smoke.mjs` | Passed: bingo tickets/draws, WheelBet colour consistency, elemental payouts, Toto results, Lotto draws, reef/hunt targets, scratch cards and video-poker hold/draw state | console output |
| `scripts/categories-ui-smoke.mjs` | Passed: every new category page, Results and Statistics loaded without overflow or console errors | `capture/categories/` |
| `scripts/nav-ui-smoke.mjs` | Passed: 1xGames mega-menu, More menu and mobile drawer expose Bingo, Poker, TV Games, Lotto, Toto, Scratch, Hunting & Fishing, Other Games, Quick Play, Results and Statistics | `capture/categories/nav-*.jpeg` |
| `scripts/blackjack-smoke.mjs` | Passed: deal, hit, stand, dealer draws to 17, settled-hand replay rejected, stale hand refunded, **double down**, **split (two hands played to settlement)**, and deterministic engine checks for natural 3:2, split-hand even money, dealer blackjack vs split 21, push, all-bust, split aces availability, max four hands and double-after-split | console output |
| `backend/db/audit.js` (`npm run db:audit`) | Passed: 30/30 accounts balanced, no duplicate ledger references, required tables/triggers present, direct mutation of transactions/settled rounds/settled bets/deposit amounts rejected, odds and responsible-play history populated | console output |
| `backend/db/migrate.js` (`npm run db:migrate`) | Passed: versioned migration applied and recorded in `schema_migrations` | console output |
| `scripts/responsive-game-audit.mjs` | Passed: **225 checks** across all 55 game pages plus 23 public/lobby/account routes (including deposit, withdraw, wallet) at 320, 390, 768, 1440 and 2560; zero horizontal overflow, zero console errors | console output |
| `scripts/game-smoke.mjs` | Passed: original 11 originals settled; Crash cash-out and Mines bust paths; final balance reconciled | console output |
| `scripts/security-smoke.mjs` | Passed: anonymous/player/agent/master auth and scope boundaries, unknown-game 404, invalid-stake 400, real-money lock | console output |
| `scripts/settlement-smoke.mjs` | Passed across both settlement branches: two singles and a two-fold accumulator settled from generated final scores; winning/losing payouts and wallet balance reconciled | console output |
| `scripts/sports-markets-smoke.mjs` | Passed: football `markets` exposed via `/api/matches` (Double Chance 1X/12/X2, Total Goals 2.5 Over/Under, BTTS Yes/No); placed singles for every new market plus a mixed accumulator; rejected extra markets on non-football fixtures and unknown selections without debiting; settled through the demo worker; every selection result, bet status, payout and final balance reconciled | console output |
| `scripts/fixture-rollover-smoke.mjs` | Passed: with the demo board drained (0 open fixtures), the maintenance cycle recycles 12 finished fixtures without open bets or active fantasy contests into 4 live + 8 future-upcoming fixtures and records 12 audit events | console output |
| `scripts/deposit-smoke.mjs` | Passed **41/41**: empty starting wallet + deposit-first play block; QR config, generated PNG and UPI payload with exact amount/reference; UTR submission; bad/missing signature; amount mismatch; HMAC webhook idempotent credit (1:1, no bonus); duplicate UTR rejection; cancellation; admin manual verification requiring UTR and received amount; rejection; disabled-mode block; KYC submission/approval; 3× wagering gate; IFSC/account-confirm validation; bank withdrawal request; admin sees full bank details + wagering snapshot; approve + mark paid; masked player history; ledger reconciliation | console output |
| `scripts/risk-smoke.mjs` | Passed: Master/Admin revenue access, Player denial, sports stake cap and payout cap enforcement | console output |
| `scripts/fantasy-smoke.mjs` | Passed: salary-cap entry, score upload, settlement, rank and prize credit | console output |
| `scripts/fantasy-ui-audit.mjs` | Passed: fantasy lobby, lineup builder, captain/vice selection, entry and balance debit | `capture/fantasy-audit/` |
| `scripts/compliance-ui-audit.mjs` | Passed: QR deposit + webhook credit, limbo turnover, KYC approval UI, 3× requirement display, full bank-detail form, withdrawal request, admin full bank details review, approve + bank payment reference, player paid history | `capture/compliance-audit/` |
| `scripts/referral-smoke.mjs` | Passed: new player starts at 0; QR deposit credited (admin verified); first dice round rewards both accounts 1,000 tokens; referrer shows `rewarded` | console output |
| `scripts/production-smoke.mjs` | Passed **14/14** against the production-mode server on a freshly bootstrapped database: health/readyz, storefront HTML, CSP, frame/fingerprint headers, 55-game bootstrap, cross-origin 403, Master Admin sign-in, control-room API, intact audit chain, QR deposit/3× withdrawal settings, QR verification queue reachable | console output |
| `backend/db/bootstrap.js` | Passed on an empty database: base schema + migrations `002`/`003`, one environment-provisioned Master Admin, 55 games, 42 fixtures, 12 sports; second run preserved existing accounts; zero demo players. `db:seed` refuses `NODE_ENV=production` | console output |
| Production configuration guard | Passed: production validation rejected loopback `DATABASE_URL`, non-HTTPS `APP_ORIGIN` and disabled secure cookies with actionable errors | console output |
| Production-mode CSP UI check | Passed: home, Master Admin login/control room, game page, legal page and register page loaded under the enforced CSP with zero console/page errors | console output |
| `scripts/fail-closed-smoke.mjs` | Passed **5/5** with `/api/**` blocked: home shows the outage state (no local catalogue), offline sign-in is refused with a network error, no account navigation, deep-linked game fails closed | console output |
| `scripts/game-math-audit.mjs` | Passed: **45 calibrated engine definitions + 10 dedicated originals = 55 playable titles**; catalogue RTP/max-win matches `shared/game-rules.json`; every engine settles 80 sampled rounds with finite non-negative multipliers, valid summaries and win/loss variation | console output |
| Game engine v2 (19 Dec 2026) | Passed: `calibrate-games.mjs` resolved all 45 rule-driven definitions (slot paytables solved analytically to 95.5–96.4% RTP; virtual match odds calibrated from 70k simulations per market; Sic Bo 31 calibrated bets; roulette 37 pockets/inside+outside; eight-deck baccarat with pair side bets; Hold'em showdown; 3×3 and 4×4 bingo; 3 scratch cards; Keno/Limbo/Tower; Toto 15; Lotto 6/36; 2 fishing titles). `all-games-ui-smoke` loaded all **55/55** pages with zero console errors; Playwright preview captured 23 representative v2 game pages at 1440 and 390 with zero horizontal overflow and zero errors | console output, `capture/product/` |
| `scripts/capture-screenshots.mjs` | Passed: product captures across 1440×900 and 390×844, player and Master Admin sessions | `capture/product/` |
| Frontend `tsc --noEmit && vite build` | Passed | Vite production build, 1,679 modules; **~186 KB gzip initial JS** (includes the configurable slot/virtual/table/instant engines), Firebase split into lazy chunks |
| Playwright real-user journey (`live-user-audit.mjs`) | Passed **62/62** | New-player registration with empty wallet and deposit-first gate; 26 public/category/legal routes; internal QR generation with PNG + amount/reference; UTR submission; signed webhook auto-verification and balance auto-update; second QR order; KYC submission; Master Admin deposit approval modal (UTR + received amount) and KYC approval; Dice Roll; 1X2 sports bet + expanded football extra markets (Double Chance slip + bet placed); Blackjack table UI with Hit/Stand/Double/Split controls and settled hand; 120-round Limbo turnover to 3×; withdraw page wagering unlock; full bank-detail form; withdrawal request with masked history; wallet ledger; all account subpages; responsible limit; support ticket; mobile overflow on deposit/withdraw/wallet; admin full bank details + wagering snapshot; approve + mark paid with bank reference; audit trail; admin settings/command centre; player paid history; mobile drawer; zero console/page errors | `capture/live-audit-2026-11-25/report.json` |
| Lighthouse desktop audit | Passed | 100 accessibility / 100 best practices / 100 SEO on home, sports, fantasy, login, withdraw and deposit; earlier runs covered casino, account, wallet, support, promotions, tournaments, help, game detail, register and admin |
| Contrast pass | Passed | Muted ink `#52718a`, action green `#557d1d`, footer `#a9c4dd`; zero color-contrast failures on audited pages |

The QA database was reseeded after this verification pass, so local handoff starts from a clean **22,500.00 coins** player balance with seeded history. Smoke-run balances above are historical test output; final screenshots show the clean reseeded state. Production deploys a separate database initialised by `bootstrap.js`; it contains no QA accounts or seeded balances.

### Production hardening verification (19 Dec 2026)

- `scripts/production-smoke.mjs`: **12/12** on `astra_play_prodtest` and **12/12** on the live Cloud Run deployment.
- `scripts/fail-closed-smoke.mjs`: **5/5**.
- `backend/db/bootstrap.js` fresh-database and idempotency: passed; the same script ran as the Cloud Run `xbet365-bootstrap` job against Cloud SQL and created the production Master Admin.
- Database audit after final QA seed: passed (`npm run db:audit`).
- Full regression on the API-authoritative build: api-smoke, game-smoke, all-games-smoke (**55/55**), all-games-ui-smoke (**55/55** pages), special-games, blackjack, categories, nav, responsive (**205 checks**), security, risk, settlement, deposit, fantasy, live-user audit (**27/27**) and Firebase API + UI smokes — all passed with zero console/page errors on the audited flows.
- GitHub Actions CI: run for `a744a5b` — **verify job passed** (fresh PostgreSQL, migrations from empty DB, seed, API/game/security/financial flows, audit) and **image job passed** (Docker build + non-root layout check).
- Live deployment verification (19 Dec 2026): `https://xbet365-yf3vte6pka-uc.a.run.app` — Cloud Run revision `xbet365-00004-9ch`, Cloud SQL PostgreSQL 16, Secret Manager, Cloud Scheduler `/api/internal/maintenance` returning 200. Production smoke **12/12**, CSP/HSTS headers present, cross-origin POST rejected **403**, Firebase Authorized domains updated. Headless Edge pass over live home, Master Admin sign-in, control room, game page and legal page: **zero console errors and zero failed requests**.
- Live deployment refreshed with game engine v2 (Cloud Run revision `xbet365-00005-kkb`, 19 Dec 2026): production smoke **12/12**; `GET /api/games` returns rules for all 18 slots and the live browser pass loaded `nova-fruits`, `neon-fortune`, `virtual-football`, `astra-roulette-live`, `sicbo-nova`, `bingo-neon`, `scratch-gold` and `tower-climb` with zero console errors, zero failed requests and zero overflow. The `xbet365-bootstrap` job was re-run to sync the updated catalogue metadata into Cloud SQL.
- Internal QR money-flow release (19 Dec 2026): migration `004` applied; `deposit-smoke.mjs` **41/41**, `live-user-audit.mjs` **62/62**, `compliance-ui-audit.mjs` pass, `referral-smoke.mjs` pass, `responsive-game-audit.mjs` **225 checks** pass, `capture-screenshots.mjs` regenerated **73** product screenshots incl. generated QR, and `db:audit` pass after the final seed. GitHub Actions CI run #6 for commit `a304d86` passed verify + Docker image jobs. Cloud Build image built and deployed; `xbet365-bootstrap` job applied migration `004`; Secret Manager `xbet-qr-webhook-secret` mounted as `QR_PAYMENT_WEBHOOK_SECRET`; live settings updated to `depositMode=qr`, `withdrawalWagerMultiplier=3`, `depositUpiId=19xbet365@upi` (operator must replace with the legal entity's real collection UPI ID). Cloud Run revision **`xbet365-00006-rx9`** verified with `production-smoke.mjs` **14/14** (including QR settings + verification queue), unsigned webhook `401 invalid_signature`, and a live browser pass over QR generation/cancel, Withdraw, Admin QR review, KYC/withdrawals and Configuration with zero console errors, zero failed requests and zero overflow (`capture/live-2026-12-19/live-*.jpeg`).
- Blackjack rules + multi-market sportsbook release (19 Dec 2026): migration `005_sports_markets.sql` adds `bet_selections.market` and expanded selection codes. `blackjack-smoke.mjs` passes with double/split/unit checks; `sports-markets-smoke.mjs` passes; `all-games-smoke.mjs` **55/55**; `all-games-ui-smoke.mjs` **55/55** loaded + 21 sampled games played; `live-user-audit.mjs` **62/62** including extra-market slip/bet and blackjack table UI; `responsive-game-audit.mjs` **225 checks**; full API/game/special/security/risk/settlement/deposit/fantasy/referral/fail-closed/game-math suite and DB audit pass. GitHub Actions CI and the live Cloud Run deploy for this release are recorded below.
- Fixture board rollover fix (20 Dec 2026): live inspection found every seeded football fixture had finished and the maintenance worker had no way to create new events. Added `replenishDemoFixtures` to the settlement cycle (12-fixture threshold, 4 live + 8 upcoming, skips matches with open bets or active fantasy contests, audited) and `fixture-rollover-smoke.mjs` passes. Cloud Run revision **`xbet365-00009-9kk`** (migration `005`, CI run #11 for `3edbe30` green) verified with production smoke **14/14**, live `GET /api/matches` football markets for Double Chance/Total Goals 2.5/BTTS, updated Blackjack features/how-to, maintenance endpoint rollover, and a live browser pass at 1440/390 with expanded markets, updated Blackjack rules/How-to-play, zero console errors and zero overflow (`capture/live-2026-12-19/live-sports-markets-*.jpeg`, `live-blackjack-1440.jpeg`).
- `docker compose up` was not run locally (no Docker daemon in this workspace); the Compose file passed `docker compose config` and the same image was built and deployed on Cloud Run.

## Real-browser journeys

> **Note (19 Dec 2026):** the money-flow upgrade replaced the earlier sandbox deposit/bonus journey with internal QR deposits, 3× wagering, full bank details and Master Admin approved bank withdrawals. The current browser journey is `scripts/live-user-audit.mjs` (**62/62**, evidence in `capture/live-audit-2026-11-25/`). The earlier narrative below is kept as historical evidence for the initial foundation.

### 1. Unauthenticated visitor

- Opened home; hero, sports quick strip, live feed, originals, casino split, promos, tournaments, trust band and footer render.
- Navigated Sports via the header mega-menu; filters/search visible.
- Added a 1X2 selection; bet slip drawer opened with selection, stake, total odds and potential return.
- Attempted placement while unauthenticated: sign-in prompt, no fake success.
- Opened casino, instant, game, promotions, tournaments, help and legal pages. No console errors.
- Verified the 404 fallback exists.

### 2. New registration

- Opened `/register`, filled display name, email, password and confirm, accepted age consent.
- Server created a player with **10,500 coins** welcome allocation; session cookie set.
- Redirected to the account dashboard with 10,500 balance, one welcome transaction, Level 1, 0 rounds.
- Firebase registration was separately tested through the real UI: Firebase identity creation, backend player creation, verification banner and cleanup.
- Password validation rejects short/weak/mismatched input in both UI and server.

### 3. Existing player

- Logged in as `player@19xbet365.test` / `19X#2026` (seeded password path).
- Firebase email/password sign-in verified separately: account creation, welcome allocation, verification banner, deposit gate and session restoration after the server session ended.
- Dashboard stats, wallet ledger, bets, game activity, notifications, security, referrals and responsible-play pages loaded.
- Placed a cricket 1X2 bet at 1.28 odds; balance deducted; bet appeared in My Bets with correct stake/odds/return; toast confirmed server response.
- Tested Dice Roll: server returned a valid roll, balance deducted, round recorded.
- Tested Crash Orbit: launch, live multiplier, cash-out and bust paths, balance and history updated.
- Tested Mines grid, Wheel of 19X, Plinko and all engines through the smoke script.
- Played a multi-step Blackjack Azure hand: deal, hit, stand, dealer draw and settlement; confirmed the hole card stays hidden while the hand is open.
- Confirmed all 55 catalogue games load and play with no provider-required gate; RNG tables are labelled as 19X Originals, not live dealer feeds.
- Confirmed settled rounds and wallet ledger entries remain immutable.
- Placed two opposing singles and a two-fold accumulator, forced demo fixtures to their simulated finish, and verified selection results, bet statuses, payouts, wallet credits and audit events.
- Confirmed the settlement-event handler filters by account and raises a settlement toast in an open player session; the worker emits `bet.settled` on the same WebSocket channel.

### 4. Wallet/account states

- Wallet balance renders on one line at desktop and mobile; Add coins opens the sandbox deposit flow, while live withdrawal remains disabled with explanation.
- Empty states shown for new accounts (rounds/bets/notifications).
- Activity page has round filters and expandable record details.
- Responsive QA found and fixed 320px wallet filter overflow and the mobile support-card ordering defect.

### 5. Support and help

- Support page lists seeded tickets and thread; message order keeps the player question before the staff reply.
- Help centre displays 10 articles, category chips, search, article detail and related links.
- Static legal pages load server content via `/api/content/:slug`.

### 6. Referral flow

- Registered a referred test player with a real referral code.
- Player received 10,500; first dice round awarded 1,000 to both accounts and set the referral to `rewarded`.
- Wallet response returned the final referee balance including the reward.

### 7. Master Admin

- Logged in as `admin@19xbet365.test`.
- Dashboard metrics, role composition, live chart, alerts, audit events and chain tip render.
- Accounts search returned the demo player; credit adjustment `+250` with reason completed, ledger updated, toast confirmed.
- Roles page permission matrix and fixed Master Admin role render.
- Content page lists 8 pages and 6 promotions; settings shows the real-money control hard-locked.
- Support desk, transfers, security, audit and system health render with real API data.
- Audit tamper attempts via SQL were rejected.
- Delegated agent test: 9-account scope, only agent/player roles, no master or other admin; roles/transfers denied.

### 8. Evidence capture

- `scripts/capture-screenshots.mjs` logs in through the real API, sets viewport metrics through DevTools, captures desktop player pages, mobile pages, signed-out auth pages and the Master Admin control room.
- All 42 captures loaded real API data; interactive spot checks of the captured routes showed no console errors. New captures cover slots, virtuals, keno, blackjack, roulette and Airball on desktop, plus blackjack and roulette on mobile.
- Demo identity and support addresses were cleaned from the legacy `astraplay.io` domain to `19xbet365.test` in seed, UI shortcuts, existing rows and documentation.

## Defects found and fixed

| Defect | Fix | Verification |
| --- | --- | --- |
| Tournament page crash for `gameId: null` | Null-safe qualifying game label and CTA route | Page loads; no console errors |
| Recent-game rail rendered full-width | Renamed game-page side rail class | Rail returns to horizontal 180px cards |
| Bet placement `potential_return` mismatch | Typed API response and fallback field | Bet placed; toast correct |
| 401 stale UI after session/DB reset | Global unauthorized event clears auth state | Session expiry path |
| Long coin balance wrapping | Nowrap + flex constraints | Desktop screenshot |
| Header overflow at 320/390 | Hide search at `≤480` and avatar at `≤380` | QA harness no overflow |
| Live spotlight 2-up at 320 | 1 column at `≤520` | QA harness no overflow |
| Wallet filters overflow | Internal segmented scroll | QA harness no overflow |
| Support email capitalization | Removed broad title-case rule | Admin support screenshot |
| Duplicate legal kicker | Category de-duplication | Terms page |
| Audit chain race risk | Advisory xact lock around append | Code + trigger evidence |
| Referral reward server response stale | Return referee balance from reward service | Referral smoke test |
| Mobile account support card appeared before content | Corrected the responsive selector | `capture/product/wallet-390.jpeg` |
| Search result quotes contained replacement characters | Replaced with proper closing quotes | Search empty and summary states |
| Legacy “A” boot splash and dark browser chrome colour | 19 brand mark and deep-blue `theme-color` | `frontend/index.html`, rebuilt output |
| Demo emails exposed the old Astra domain | Changed seed and existing rows to `19xbet365.test` | Login demo shortcuts + docs |
| Reused generic sport icons (swords for cricket/MMA, dots for tennis/baseball) | Added a 17-mark original `SportIcon` set with a neutral fallback | Sports rail, league headers and live spotlight visual pass |
| Fixtures lacked team or provider identity marks | Added deterministic `TeamBadge` club initials and `ProviderMark` catalogue monograms | Sports list and casino card visual pass |
| Category nav and casino filters were text-only | Added 13–17px category chips/icons to desktop nav, mega menus, mobile drawer and casino filters | Header and casino screenshots |
| Settlement wrote match outcomes into the selection-result check constraint | Mapped fixture outcome to per-selection `won`/`lost` | `settlement-smoke.mjs` all checks pass |
| Bet placement could race a fixture finishing between validation and insert | Lock fixtures `FOR UPDATE` in stable order before account debit | Transactional code review + settlement test |
| No client feedback when a bet settled in the open session | WebSocket `bet.settled` event filtered by account, settlement toast and notification refresh | Player session event-handler check |
| Game pages blocked play with old "coin balance too low" copy instead of a deposit instruction | Updated client-side pre-checks in dedicated/instant/blackjack/crash/mines/special game components plus API wallet/game/fantasy messages to direct players to the QR deposit flow | `live-user-audit` deposit-first gate check; `deposit-smoke` |
| Admin deposit auto-verification callout became light-on-light and unreadable after new green style | Replaced with dark-theme translucent green border/background in `money-v2.css` | Admin deposit review screenshot pass |
| Approval modal amount lacked thousands formatting | Formatted the received amount with `en-IN` locale in the modal summary | `live-user-audit` modal prefill check |
| Mobile withdraw page overflowed 31px once a withdrawal history table existed | Constrained `.account-page-stack` and `.account-panel` grid columns to `minmax(0, 1fr)` with `min-width: 0`, so the horizontal-scroll table wraps inside the panel | 390px mobile withdraw/wallet/deposit overflow checks; responsive audit |
| New deposit QR expired state was not visible before payment UTR submission | Computed UI stage from `qr_expires_at`, added live countdown, expired messaging, new-QR generation and preserved late-payment verification for pending orders | Browser journey + API tests |
| Referral smoke expected welcome coins and self-listing of referral | Updated smoke to fund the empty player via QR deposit and verify the reward on the referrer's referral list | `referral-smoke.mjs` pass |
| New player empty wallet had no contextual guidance on dashboard/wallet/game gate | Added deposit-first callouts on Overview and Wallet, deposit CTA in list, and updated sign-in/register/promo/legal copy | Screenshots and browser audit |
| Blackjack ace valuation capped aces at 10 (`Math.min(10, 11)`), making natural 21 impossible and soft totals wrong | Rewrote `blackjackTotal` to count aces as 11 then reduce by 10 while over 21 | Deterministic natural blackjack/split/push/bust unit checks in `blackjack-smoke.mjs` |
| Blackjack settlement re-normalised the pre-action DB state, dropping the final hit/double/split card from outcomes | Pass the mutated in-transaction state into settlement | Double/split API payout and balance assertions |
| Sportsbook could not offer markets beyond 1X2 | Added migration `005`, derived football odds service, market-aware bet placement/settlement and expandable "More markets" UI | `sports-markets-smoke.mjs`, `live-user-audit.mjs` |

## Not covered end-to-end

- Real certified provider game session or live-dealer feed (no contract/certification). All current catalogue games are original 19X RNG products.
- Blackjack double/split decisions and multiplayer poker (current blackjack is hit/stand; Hold'em is player-vs-dealer).
- Live real-money collection and withdrawals (sandbox deposit/review is covered; live activation remains gated).
- Email/SMS delivery or verification (no provider).
- Native app / real touch-device gestures.
- Full WCAG screen-reader audit.
- Multi-market sports settlement, live-market suspension and cash-out. The 1X2 demo settlement worker is covered by `settlement-smoke.mjs`.

These are recorded in `KNOWN_LIMITATIONS.md` and `PRODUCTION_READINESS.md`.

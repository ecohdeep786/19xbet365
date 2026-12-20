# 19xbet365 — Real-User QA & Production Readiness Report

**Date:** 20 December 2026
**QA modes:** In-app browser real-user walkthrough, local production build (`http://127.0.0.1:4000`), automated QA suites, and live Cloud Run deployment (`https://xbet365-yf3vte6pka-uc.a.run.app`)
**Commit / live revision:** `35999fa` / `xbet365-00009-9kk`
**Report status:** Honest go/no-go review against a Google/Apple-grade public real-money product bar.
**Follow-up:** See [`PRODUCTION_QA_REWORK_2026-12-20.md`](PRODUCTION_QA_REWORK_2026-12-20.md) for the subsequent P0/P1 rework, real ESPN live sports/cricket feed release, dependency patching, new test suites and live revision `xbet365-00010-xxx`. The original findings above are preserved as the historical baseline; real-money launch still requires the external legal/payment/KYC/infrastructure items listed in the addendum.

---

## 1. Executive verdict

**Functionally: strong. Production-grade for real money: not yet ready.**

19xbet365 is now a complete, visually polished, server-authoritative **token gaming platform with a working internal QR deposit → 3× wagering → KYC → bank withdrawal flow**, 55 playable originals, football multi-market betting, Blackjack with double/split, a full Master Admin control room and a real deployed cloud stack. The real-user journey works end to end and the automated regression suite is green.

It is **not yet a Google/Apple-grade real-money production product** because of:

1. **Real payment operations are not connected** — the collection UPI ID is still the placeholder `19xbet365@upi`, there is no real bank/UPI verification relay, and payout is manual.
2. **Legal / licensing / KYC / AML** remain incomplete (KYC is metadata-only without document uploads or provider checks; no licence or counsel-reviewed legal policies).
3. **Financial controls are not yet institutional-grade** — branch admins/sub-admins/agents currently have `credits.adjust` ability; payouts are single-person Master Admin approval; no staff MFA; bank account numbers are stored plaintext; no dual control.
4. **Several admin controls are misleading / not wired** — `maintenanceMode`, `registrationsEnabled`, `maxGameStake`, `session_limit_minutes`, `reality_check_minutes` and `auditRetentionDays` are editable/displayed but not enforced server-side.
5. **Stale “sandbox / coins only / no real-money withdrawals” copy remains** in Admin Revenue, Admin System health, `/api/bootstrap` announcements and `/api/responsible`, contradicting the live token money flow.
6. **Production resilience is thin** — single-zone `db-f1-micro` Cloud SQL without verified PITR, Cloud Run `max-instances=1` / `min-instances=0`, in-memory rate limiting, no observability/alerting/Sentry/uptime monitors found, no custom domain, no staging/pre-prod, no load or penetration test.
7. **Dependencies need patching** — `npm audit` reports 1 high in backend and 6 high + 1 moderate in frontend.
8. **UX/polish inconsistencies** — mixed “coins” vs “tokens” terminology across the product, misleading sports event counts (1,568 events vs 7 fixtures), finished fixtures mixed into the default sports list, duplicate screen-reader labels on extra markets, and a couple of API robustness gaps.

### Scorecard (subjective, for prioritisation)

| Area | Score | Summary |
| --- | --- | --- |
| Core functionality | 8.5 / 10 | Money flow, 55 games, sports markets, admin, fantasy, support all work |
| Visual design & responsiveness | 8 / 10 | Strong 1xBet-style design, 225 responsive checks pass; terminology/copy and a few states need polish |
| Backend/DB engineering | 8 / 10 | Transactional wallet, append-only ledger, immutable settled records, migrations + audit pass |
| Security engineering | 6.5 / 10 | CSP/HSTS/origin guard, scrypt, lockout, RBAC, audit chain; missing MFA, distributed rate limit, dependency patches, financial segregation |
| Reliability / operations | 4 / 10 | Single-node/single-zone defaults, no monitoring/alerting/PITR verification, manual ops |
| Compliance / real-money readiness | 2 / 10 | No licence/KYC provider/real bank relay/legal sign-off; placeholder UPI ID |
| Performance / frontend architecture | 6 / 10 | Self-hosted fonts and light image use, but ~193 KB gzip JS initial bundle, no route-level lazy loading, HashRouter, no Core Web Vitals gate |
| Accessibility | 6 / 10 | Semantic HTML/labels mostly present; no WCAG 2.2 AA audit or automated axe gate; one duplicated aria label found |
| Test automation maturity | 7 / 10 | Extensive smoke/E2E scripts and real browser audit; no unit-test framework/coverage, browser suites not in CI, no load/fault tests |

---

## 2. What was tested

### 2.1 In-app browser real-user walkthrough

Performed in the OpenCode in-app browser against the local production build:

- Visitor home page, live board, navigation, no console errors.
- Registration as a brand-new player (`board.qa…@19xbet365.test`) → landed on player dashboard with **0.00 balance** and “Deposit first to start playing”.
- **Deposit:** opened Add tokens → generated a payment QR for ₹500 → QR image rendered → submitted UTR `428855129777` → order moved to **Verifying payment**; Deposit page polled the order.
- **Admin:** signed in as Master Admin in the control room → Deposit review → saw order `19X-2VJ7RVBE`, player, UTR and amount → opened **Verify & credit** modal (UTR and received amount prefilled) → confirmed → order credited.
- **Player:** re-signed in → balance credited **500.00**, deposit history shows **TOKENS CREDITED**, UTR and order reference.
- **Blackjack Azure:** dealt a hand from the table UI; 4♣ upcard showed, hole card hidden; hand 4♥ A♣ = 15; Hit / Stand / Double enabled, Split correctly disabled for non-pair; stood → hand settled with correct message and balance update (500 → 550).
- **Sportsbook:** expanded **More markets** on a live football fixture → Double Chance (1X 1.36, 12 1.31, X2 1.59), Total Goals 2.5 (Over 1.77, Under 2.00), Both Teams To Score (Yes 1.85, No 1.91) rendered.
- **Withdraw:** wagering panel showed deposited 500, required 1,500 (3×), wagered 50, remaining 1,450, KYC not started; withdrawal form correctly locked.
- **Admin pages:** Command centre, Revenue & risk, Accounts, KYC & bank withdrawals, Configuration, Audit trail, System health loaded with **zero console errors** and **zero horizontal overflow**.
- **Performance trace on home reload:** 3.08 s trace window, 4,167 events, **3 long tasks >50 ms**, **124 ms total blocking time**, max task **137 ms**, raster work ~1.16 s. (No LCP/INP/CLS numbers recorded; the in-app browser does not bundle Lighthouse.)

### 2.2 Automated QA results (latest local run)

| Suite | Result |
| --- | --- |
| Frontend build (`tsc --noEmit && vite build`) | Pass — 1,682 modules; initial JS 758.87 KB / **193.25 KB gzip**, CSS 306.07 KB / 54.20 KB gzip |
| `game-math-audit.mjs` | Pass — 45 rule-driven engines + 10 dedicated originals = 55, metadata parity, 80 sampled settlements/engine |
| `api-smoke.mjs` | Pass |
| `game-smoke.mjs` | Pass |
| `all-games-smoke.mjs` | Pass — **55/55** games played and settled via API |
| `all-games-ui-smoke.mjs` | Pass — **55/55** game pages loaded, 21 sampled games played, zero errors |
| `blackjack-smoke.mjs` | Pass — deal/hit/stand, double, split, engine unit checks (natural 3:2, split 21 even money, dealer BJ, push, bust, max 4 hands, split aces, DAS), stale refunds |
| `sports-markets-smoke.mjs` | Pass — Double Chance, Totals 2.5, BTTS singles + mixed accumulator, invalid-market rejection, settlement & balance reconciliation |
| `fixture-rollover-smoke.mjs` | Pass — drained board refilled with 12 open fixtures (4 live + 8 upcoming), protected open-bet/active-contest matches skipped, audited |
| `settlement-smoke.mjs` | Pass |
| `deposit-smoke.mjs` | Pass — **41/41** checks (QR generation, UTR, HMAC webhook reject/idempotency/amount mismatch, admin verify, rejection, disabled mode, KYC, 3× wagering, bank details, approve/paid, ledger) |
| `fantasy-smoke.mjs` | Pass |
| `referral-smoke.mjs` | Pass |
| `risk-smoke.mjs` | Pass |
| `security-smoke.mjs` | Pass — anonymous/player/agent/master boundaries, real-money lock, invalid game/stake, suspended login |
| `fail-closed-smoke.mjs` | Pass — UI fails closed when API unavailable |
| `firebase-smoke.mjs` | Pass — Firebase exchange, empty starting wallet, unverified deposit block, takeover protection, invalid token |
| `firebase-ui-smoke.mjs` | Pass — Firebase player sign-in/registration, verification gate, session restoration (passes after rate-limit window restart) |
| `categories-ui-smoke.mjs` / `nav-ui-smoke.mjs` | Pass |
| `responsive-game-audit.mjs` | Pass — **225 checks** (55 games × 2 widths + 23 routes × 5 widths: 320/390/768/1440/2560), zero overflow, zero console errors |
| `live-user-audit.mjs` | Pass — **62/62** checks including full QR → admin approval → credit → games → extra market bet → Blackjack UI → 3× wagering → KYC → bank withdrawal → admin payout → paid history, every public/account/admin section, zero console/page errors |
| `compliance-ui-audit.mjs` | Pass |
| `fantasy-ui-audit.mjs` | Pass |
| `backend/db/audit.js` (`audit:db`) | Pass — wallet reconciliation, immutable settled records, append-only transactions/audit, required triggers/tables |
| Production smoke (`production-smoke.mjs` vs live) | Pass — **14/14** (health/readiness, CSP/HSTS/frame headers, fingerprint hidden, 55-game bootstrap, origin 403, Master Admin login, control-room API, audit chain, QR/3× settings, QR verification queue) |
| GitHub Actions CI | Pass — final run #12 for `35999fa`; verify job (math audit, migrations, seed, API/game/security/financial flows incl. QR, sports markets, rollover, DB audit) + Docker image job |
| `npm audit --omit=dev` | **Findings:** backend 1 high; frontend 6 high + 1 moderate (details in §5) |

**Known QA-environment note:** repeating many Firebase/browser tests quickly from one IP can hit the in-memory `/api` rate limiter (e.g. Firebase endpoint 120/min → HTTP 429); restarting the server clears it. This confirms rate limiting works, but also highlights the single-process limitation.

### 2.3 Live Cloud Run configuration observed

| Component | Observed |
| --- | --- |
| Service | Cloud Run `xbet365`, `us-central1`, latest revision `xbet365-00009-9kk` |
| Scaling | concurrency 80, `maxScale=1`, no warm minimum observed (`minScale` unset/0) |
| Database | Cloud SQL PostgreSQL `astra-play-db`, `db-f1-micro`, **ZONAL**, 10 GB, backups enabled 03:00, **PITR not shown/enabled in describe output** |
| Scheduler | `xbet365-maintenance` every 2 min, ENABLED |
| Secrets | `xbet-admin-password`, `xbet-database-url`, `xbet-internal-task-token`, `xbet-qr-webhook-secret` |
| Custom domain | None mapped (Cloud Run hostname only) |
| Live settings | `depositMode=qr`, `depositUpiId=19xbet365@upi` (**placeholder**), `withdrawalWagerMultiplier=3`, webhook secret mounted (unsigned webhook → 401) |

---

## 3. What is done and working

### 3.1 Player product

- Public website with bookmaker design: home, sports, live, virtuals, casino, live casino, slots, instant, bingo, poker, TV games, lotto, toto, scratch cards, hunting/fishing, quick play, promotions, tournaments, results, statistics, search, help, legal/static pages.
- Email/password player accounts (Firebase for real players, local QA accounts for seeded tests only); no social sign-in.
- Empty starting wallet + deposit-first gate with clear call to action.
- **Internal QR deposits:** unique order reference, UPI intent QR PNG, countdown, UTR submission, auto-verification via signed HMAC webhook, Master Admin verify-credit modal with UTR + received amount, cancel/reject, 1:1 token credit, ledger/notification/audit, polling UI.
- **Wagering:** live progress panel; server-enforced 3× total verified deposit turnover across settled game rounds, settled sports bets and settled fantasy entries.
- **KYC:** metadata submission, pending/approved/rejected states, Master Admin review.
- **Bank withdrawals:** full bank details (holder, bank, account number + confirm, IFSC, optional UPI), client/server validation, wallet debit on request, Master Admin sees full details + wagering snapshot, approve/reject-refund/mark-paid with bank reference, masked player history, cancellation refunds.
- **55 playable games:** 18 distinct slots with calibrated paytables, 3 race + 3 match virtual sports, roulette/sicbo/baccarat/Hold'em/wheels, Keno/Limbo/Tower, 3 scratch cards, 2 bingo variants, WheelBet/War of Elements, Toto 15, Lotto 6/36, 2 fishing/hunting games, 10 dedicated originals (Crash Orbit, Airball, Mines Vault, Plinko, Dice, Coinflip, Hi-Lo, Lucky Ten, Blackjack, Video Poker).
- **Blackjack Azure:** 6-deck shoe, hit, stand, double down, split up to 4 hands, split aces get one card, double after split, dealer stands soft 17, blackjack 3:2 on original hand only.
- **Sportsbook:** 12 sports, 42 seeded fixtures, 1X2 plus football Double Chance / Total Goals 2.5 / Both Teams To Score; expandable market UI; bet slip persistence; singles/accumulators; demo settlement worker + fixture board replenishment.
- Fantasy cricket contests; referrals (token rewards following 3× rule); notifications; support tickets; responsible-play settings UI; help/legal content.
- Mobile-responsive layouts (225 checked combinations, zero overflow at 320–2560 px).

### 3.2 Admin and controls

- Six roles (`master_admin`, `admin`, `sub_admin`, `agent`, `player`) with server-side permission checks and scoped network queries.
- Master Admin control room: command centre, revenue & risk, hierarchy, accounts & access, roles/permissions, game catalogue, fantasy contests, content & promotions, credit activity, QR deposit review, KYC & withdrawals, support desk, transfers, security centre, audit trail, configuration, system health.
- Hash-chained append-only audit events with DB trigger protection and chain verification.
- Master-only staff credential issuance; Admin cannot open settings, deposits, compliance, roles, staff, etc.
- Game catalogue copy/RTP metadata controls (outcomes cannot be edited).
- Platform settings for branding, deposit QR details, withdrawal limits/wagering multiplier, KYC requirement, stake/payout caps, deposit mode.
- Maintenance job on Cloud Scheduler drives demo fixture settlement/fantasy refresh and fixture rollover.

### 3.3 Engineering and infrastructure

- PostgreSQL system of record with idempotent migrations `002`–`005`, append-only wallet transactions, unique business-reference idempotency, immutable settled rounds/bets, balance reconciliation view, audit chain.
- Production bootstrap seeds schema/catalogue/settings/one Master Admin only; development seed refused in production.
- Production fail-fast config validation (DB URL, HTTPS origin, secure cookies, loopback DB refusal).
- Strict CSP, HSTS, clickjacking protection, hidden `X-Powered-By`, origin allow-list CSRF protection, HttpOnly/SameSite/Secure cookies, scrypt password hashing, durable login lockout.
- Multi-stage non-root Docker image, Compose stack with bundled PostgreSQL and optional Caddy TLS profile, GitHub Actions CI (verify + image build), Cloud Build image, Cloud Run, Cloud SQL, Secret Manager, Cloud Scheduler.
- External provider integrations intentionally not claimed; title is clearly labelled 19X Originals/server RNG.

---

## 4. Real-user QA findings — what needs rework

Severity: **P0 = must fix before accepting real money/public launch**, **P1 = high priority for a polished production product**, **P2 = quality/scale improvement**.

### P0 — real-money and institutional readiness blockers

| # | Finding | Evidence | Required rework |
| --- | --- | --- | --- |
| P0-1 | **Placeholder collection UPI ID is live** (`depositUpiId=19xbet365@upi`) and no real bank/UPI verification relay is connected. Signed webhook is implemented but only a contract; without a relay every payment is manual. | Live `GET /api/deposits/config`; app browser QR shows `UPI ID 19xbet365@upi`. | Set the legal entity's real collection UPI ID in Master Admin → Configuration (`depositUpiId`, `depositPayeeName`); contract and test the bank/UPI notification relay with real signed callbacks; document manual fallback SOP; never use a personal QR. |
| P0-2 | **Legal/licensing/KYC/AML incomplete.** No gambling licence, counsel-reviewed terms/privacy, AML/KYC provider, sanctions/PEP screening or geo/age eligibility. KYC currently stores metadata only — no document upload, liveness or verification provider. | KYC form/document reference only; legal docs marked guidance; `realMoneyEnabled` locked. | Legal sign-off for operating jurisdictions; licensed KYC/AML provider; encrypted document upload/vault; sanctions/PEP/SoF checks; transaction monitoring; responsible-gaming compliance; tax reporting. |
| P0-3 | **Financial privilege / segregation of duties.** Role permissions give `credits.adjust` to `admin`, `sub_admin` and `agent` (up to ±100,000 tokens per adjustment), not just Master Admin; payouts are approved and marked paid by a single Master Admin with no maker-checker/dual control; no staff MFA/SSO/IP allowlist. | `backend/db/bootstrap.js` role permissions; `admin.js /accounts/:id/credits`; no MFA code; admin approval routes single-actor. | Restrict token minting/adjustments to Master Admin or require maker-checker + reason + daily caps + anomaly alerts; dual approval for bank payouts/refunds; staff TOTP/WebAuthn MFA + recovery codes; optional SSO/IP allowlist; admin session/timeout hardening. |
| P0-4 | **Bank details stored plaintext and shown unmasked in Master Admin.** `withdrawal_requests.bank_account_number`, `bank_ifsc`, holder, bank, UPI are plain columns; admin list exposes full account number. | Migration `004`; Admin Compliance screenshot; API `serializeAdminWithdrawal`. | Encrypt bank fields with KMS/envelope encryption or tokenization; mask by default with explicit “reveal” (audited with reason); data-retention/anonymisation policy; access review; privacy impact assessment (DPDP/GDPR). |
| P0-5 | **No staff/player 2FA or account recovery email/SMS provider.** Staff rely on passwords only; no transactional email/SMS; Firebase email templates/API key restrictions/App Check remain manual. | `KNOWN_LIMITATIONS` items 15–16; Firebase config fallback keys; docs. | Implement TOTP/WebAuthn MFA; integrate transactional email/SMS; configure Firebase email templates, API key restrictions, App Check and authorized domains; test password reset end-to-end. |
| P0-6 | **Production resilience/DR/monitoring insufficient for real money.** Cloud Run max instances=1, Cloud SQL `db-f1-micro` ZONAL, PITR not enabled/observed, no Redis/distributed rate limit/WS pubsub, no monitoring/alerting/Sentry/uptime checks found, no custom domain/TLS cert, no staging/pre-prod, no load or external penetration test. | gcloud describe outputs; architecture docs; `common.js` in-memory limiter. | Enable Cloud SQL HA + PITR/backup restore drill; staging environment; Cloud Monitoring uptime checks + alert policies + centralized logs/Sentry; Cloud Armor/WAF; Redis/Upstash for rate limits/WS fan-out; custom domain; load/soak tests; external pen test; DR/incident runbooks. |
| P0-7 | **Dependency vulnerabilities.** Backend: 1 high (`websocket-driver` via `firebase-admin → @firebase/database-compat → faye-websocket`; fix available). Frontend: 6 high + 1 moderate (`@grpc/grpc-js` via `firebase/@firebase/firestore`, `firebase` direct high; `react-router-dom` v6 moderate open-redirect advisory; React Router fix requires v7.18.8 major upgrade). | `npm audit --omit=dev` JSON (backend 1 high; frontend 6 high + 1 moderate). | Remove unused Firebase Database/Firestore surface (or upgrade `firebase-admin`/`firebase`; consider modular `firebase/app` + `firebase/auth` only); upgrade React Router v7 and retest all routes; add `npm audit`/Dependabot blocking high+critical in CI. |
| P0-8 | **RTP / game fairness not independently certified.** 45 calibrated rule sets are model/simulation targets, not certified lab results; Blackjack metadata still states 95.7% target RTP although the completed double/split/3:2 rules normally imply a much higher optimal RTP. | `shared/catalog.json` Blackjack RTP 95.7; `GAME_CATALOGUE.md` “not certified”. | Re-derive/simulate RTP for Blackjack with final rules and update metadata; commission independent RNG/RTP certification if operating real-money casino; publish rule/odds/RTP audit; statistically test RNG; clarify demo vs certified status in UI. |

### P1 — high-priority product, UX, security and correctness rework

| # | Finding | Evidence | Required rework |
| --- | --- | --- | --- |
| P1-1 | **Admin controls that do nothing.** `maintenanceMode`, `registrationsEnabled`, `maxGameStake`, `auditRetentionDays`, `responsibleGaming` are seeded/editable in Configuration but are not read or enforced anywhere in backend/frontend. Games hardcode 5,000 max stake. | Code search: only Settings UI/seed/bootstrap references; `games.js` hardcodes 5000; no auth/maintenance enforcement. | Wire every setting to real server-side enforcement or remove it from UI; add tests for maintenance mode blocking play/bets/deposits, registration toggle, game stake caps, retention job; never show a control that does nothing. |
| P1-2 | **Stale “sandbox / coins only / no real-money withdrawals” copy in live admin and public APIs.** Admin Revenue: “Coin values are shown; live cash is not collected while payments are sandboxed”, “Real money is locked — Deposits are sandbox/manual-review only”. Admin System: “Real-money rails: disabled”, “Payments DISABLED”, “Real-money deposits Disabled”, “Withdrawals Disabled”, “Coins Enabled”, “No configuration can enable real-money wagering in this foundation”. `/api/bootstrap` announcement says “19xbet365 uses non-redeemable coins. No real-money wagering, deposits, or withdrawals are enabled.” `/api/responsible` repeats the same. Header/admin shows “COIN PLATFORM”. | App browser snapshots of Admin Revenue & System health; `public.js` lines 106/277; screenshots in `capture/live-audit-2026-11-25/`. | Replace all stale copy with accurate token/QR/bank-withdrawal wording plus legal caveat; audit all admin/public strings via search; add copy regression snapshots/tests. |
| P1-3 | **Mixed “coins” vs “tokens” terminology everywhere.** Header chip `EN · COINS`, “Coin balance”, balances formatted “x coins”, “coin bet slip”, “coin promotions”, “coin wallet”, register checkbox “coin promotions”, admin “coin adjustment”, footer “1 token = ₹1”, new pages use tokens. `vc()` globally appends “coins”. | App browser screenshots/text on Home, Register, Dashboard, Deposit, Withdraw, Blackjack, Sports, Admin. | Choose one canonical unit (e.g. “tokens”) and align UI, API docs, notifications, help, admin and tests; only keep 1 token = ₹1 explanatory copy. |
| P1-4 | **Misleading/stale sports counts and list ordering.** Home/sidebar shows Football **1,568 events** (catalog `sports.event_count`) while Sports page shows Football **7** and **42 fixtures showing**; finished (`FT · settled`) matches are interleaved above live/upcoming fixtures in the default “All” view. | Home screenshot (`1568 events`); Sports screenshot (`42 fixtures showing`, `Football 7`, FT rows); `public.js` uses `event_count`, Sports filter defaults `all`. | Use actual open/total fixture counts from DB; separate Live/Upcoming default from Results or add “Hide finished” default; add pagination/virtualisation for large boards. |
| P1-5 | **API robustness: invalid UUID route params return 500.** `/api/deposits/undefined` returned HTTP 500 `{"error":"22P02","message":"Something went wrong."}`; an order id not belonging to the session returns 404 (fine), but malformed ids are not validated across `/:id` routes. | App browser network/console error (`/api/deposits/undefined` 500); code `deposits.js` passes `req.params.id` straight to UUID query. | Validate UUID/id params globally or per route with 400/404; add tests for malformed/foreign IDs across deposits, withdrawals, games, admin resources; never surface DB SQLSTATE codes. |
| P1-6 | **Cross-tab/session & polling UX gap.** Signing in as another account in a second tab replaces the shared cookie; the first tab keeps stale UI, and deposit polling silently retries a now-foreign order (404s) without redirecting or refreshing. Polling also doesn't refresh on tab visibility change. | App browser multi-tab QA: admin login in tab 2 caused player tab `/api/deposits/:id` 404 loop; no auth state sync. | Broadcast auth/session changes across tabs (BroadcastChannel/localStorage event/WS); on 401/403 or account mismatch clear auth and redirect; refresh pending deposit on `visibilitychange`/`focus`; surface polling failures gracefully. |
| P1-7 | **Deposit reconciliation visibility gap.** `qr_payment_events` stores processed/rejected callbacks (amount mismatch, duplicate UTR, unknown reference) but there is no admin API/UI to view or reconcile rejected/mismatched payment notifications; admins only see pending orders. | Code search: `qr_payment_events` only in `deposits.js` service/webhook; no admin route. | Add Master-only “QR payment events / reconciliation” view with filters, matched order link, failure reason, retry/manual-credit path, CSV export; alert on rejected callbacks. |
| P1-8 | **Responsible-gaming tools partially cosmetic.** `session_limit_minutes` and `reality_check_minutes` are stored and displayed only; no server-side session expiry or reality-check modal enforcement. Self-exclusion/cool-off/daily limit are enforced in wallet paths (some game actions call `checkDailyLimit`), but there is no dedicated runtime session-limit enforcement. | `wallet.js` checks only daily limit/cool-off/self-exclusion; frontend only displays session/reality values. | Enforce session length/reality checks at API/session and UI layers; test all wager endpoints including blackjack double/split and sports/fantasy; audit for regulatory requirements (deposit/withdrawal limits, time-out, self-exclusion registry). |
| P1-9 | **No account lifecycle / data rights flows.** No self-service account deletion/data export/email change; no player notification of security events by email; no privacy request workflow. | No routes/pages for deletion/export/email change. | Implement data export/delete/retention workflows, email change with re-verification, privacy request handling, audit logging, legal retention exceptions. |
| P1-10 | **No email/SMS delivery, live chat or support SLA.** Support tickets only; no notification email when deposit verified/rejected or withdrawal approved/paid; staff forgot-password requires manual support; live chat absent. | Docs/KNOWN_LIMITATIONS; support UI only. | Integrate transactional email/SMS (verification, deposit/withdrawal status, security alerts), support SLA/notification, optional chat provider. |
| P1-11 | **Frontend performance/architecture.** Initial JS bundle 758.87 KB (193.25 KB gzip), CSS 306 KB (54.2 KB gzip); all routes/games imported eagerly; home trace showed 3 long tasks (124 ms blocking, max 137 ms) and ~1.16 s raster; HashRouter limits SEO/deep-link cleanliness; no PWA/service worker/offline. | Build output; browser performance trace; `main.tsx` HashRouter. | Route-level lazy loading/suspense for 55 game pages/admin; split CSS; tree-shake icons; optimize hero SVG/raster work; evaluate BrowserRouter + server rewrites/SSR/prerender for SEO; add Core Web Vitals budget and CI check; optional PWA/native strategy. |
| P1-12 | **Accessibility not yet proven at WCAG 2.2 AA.** No automated axe-core/Playwright a11y gate; in-app browser lacks Lighthouse; earlier docs report Lighthouse 100 accessibility but it was not re-verified now. Found duplicate screen-reader label on BTTS buttons (“Both Teams To Score - Both Teams To Score - Yes odds”). “Last verified Today” on game facts appears static. Touch targets on compact odds buttons should be reviewed for 44px. | App browser snapshot of extra markets; `MatchRow.tsx` aria-label composition; `GamePage` facts. | Add axe-core checks for all key routes/states in CI; manual keyboard/screen-reader pass; fix duplicate aria labels; replace static “Last verified” with real audit date or remove; check contrast/focus/touch targets/reduced motion. |
| P1-13 | **QA automation gaps for a production team.** No unit-test framework/coverage reports; browser E2E tests not in CI; Firebase tests hit the real project; no load/soak/fault-injection tests; no backup-restore drill; no staging; no SAST/DAST; no contract tests; no test for admin controls/toggles. | CI workflow only runs API/CLI smokes + Docker build; package scripts are node scripts. | Add unit/integration test runner with coverage targets; Playwright E2E in CI against Docker+Postgres; Firebase emulator or dedicated test project; add axe, SAST, dependency/secret scanning, k6 load test, chaos/fault tests, migration rollback/restore test. |
| P1-14 | **`qr_payment_events`/payment security hardening.** Single webhook secret with no key-ID/dual-secret rotation; payload has no timestamp/nonce window (idempotency via event ID + UTR only); no alerting; raw payload stored; no explicit replay-window docs. | `verifyWebhookSignature`/`processQrPaymentWebhook`; Secret Manager single secret. | Support dual-secret rotation with key IDs and timestamp tolerance; rate-limit/alert on invalid signatures; document rotation runbook; monitor mismatch/duplicate events; consider PSP-grade signature standard. |
| P1-15 | **Outdated environment templates/docs.** `backend/.env.example` and `.env.production.example` still describe sandbox/manual_review `PAYMENTS_LIVE_ENABLED` gate, no `QR_PAYMENT_WEBHOOK_SECRET`, no `DEPOSIT_UPI_ID`/`DEPOSIT_PAYEE_NAME`/QR expiry, and legacy “coin-only” wording. | Read of both env examples. | Refresh templates with new QR/bank flow variables, secrets, production checklist and remove stale activation wording; add config validation checks for new env vars. |

### P2 — polish / scale / “Google & Apple-grade” experience work

| # | Opportunity | Notes |
| --- | --- | --- |
| P2-1 | **Real-data product completeness** | Sports fixtures, odds, settlement, scores and fantasy player data are simulated; all 55 games are in-house RNG originals. For a real sportsbook/casino, integrate licensed sports data feeds, live market suspension, cash-out, team totals/correct score and certified provider games; otherwise keep the product clearly branded as 19X Originals/demo sports rather than implying real sports. |
| P2-2 | **Support/ops tooling** | Build a real ops runbook: stuck QR payments, late payments, duplicate/mismatched webhooks, failed payouts, KYC escalation, chargeback/fraud, daily bank reconciliation, incident response, status page, on-call rotations, SLIs/SLOs. |
| P2-3 | **Admin finance tooling** | Accounting/tax exports, revenue by period, bank statement import/reconciliation, deposit/withdrawal search/export, adjustment reversal workflow, maker-checker queues, immutable export logs. |
| P2-4 | **Observability** | Structured JSON logs with request IDs, OpenTelemetry traces, Sentry error tracking, dashboards (GGR, deposit success rate, webhook failure rate, payout SLA, audit chain health, DB latency), alerts to Slack/PagerDuty/email, synthetic uptime checks. |
| P2-5 | **Security hardening** | Cloud Armor/WAF, DDoS, bot mitigation, per-route rate limits, Redis distributed limiter, stricter CSP (remove `'unsafe-inline'` styles when possible), CSRF tokens for defense-in-depth, secret rotation, separate DB app role with least privilege, private VPC egress, image signing/SBOM, least-privilege IAM, audit log export to immutable storage. |
| P2-6 | **Internationalisation & accessibility** | Language/currency selector (currently fixed `EN · COINS` display), translation catalogues, RTL support, locale formatting for INR/other currencies, date/time localisation, WCAG 2.2 AA full audit. |
| P2-7 | **Native/mobile excellence** | PWA install/push/offline shell or native wrapper, safe-area/large-font testing, real iOS Safari/Android Chrome/Firefox testing, device farm coverage, gesture QA; if App Store/Play Store listing, privacy manifests, account deletion in-app, review guidelines. |
| P2-8 | **Content/brand polish** | Remove leftover demo phrasing in copy and metadata; consistent “19X token” brand; fix “FREE TO PLAY”/coin wording in older docs and game descriptions; review promotional terms, legal links, footer claims, cookie consent (if analytics introduced) and consent management. |
| P2-9 | **Performance budgets** | Target <120–150 KB gzip initial JS for public routes, LCP <2.5 s/INP <200 ms/CLS <0.1 on mid-tier mobile, route-level code splitting, font subsetting/preload, icon tree-shaking, lazy images/animations, CDN caching. |
| P2-10 | **Scalability** | Raise Cloud Run max instances with Redis-backed sessions/rate limits/WS broadcast, connection pooling for Postgres, read replicas, caching public bootstrap/catalogue, background jobs as Cloud Tasks/PubSub instead of in-process timers, multi-region DR plan. |

---

## 5. Dependency audit details

`npm audit --omit=dev` on 20 Dec 2026:

- **backend — 1 high (transitive):** `websocket-driver@0.8.0` via `firebase-admin@14.5.1 → @firebase/database-compat@2.1.7 → @firebase/database@1.1.5 → faye-websocket@0.11.4`. Advisory: memory exhaustion via buffered fragmented frames / data after socket close. `fixAvailable: true`.
- **frontend — 6 high, 1 moderate:**
  - `@grpc/grpc-js@1.9.16` (high) via `firebase@13.4.0 → @firebase/firestore@4.20.0`; `@firebase/firestore` and `@firebase/firestore-compat` high; `firebase` direct high; `fixAvailable: true`. Firestore is not used by the product (only Firebase Auth/app are imported), so avoiding the meta-package/removing Firestore exposure is feasible.
  - `react-router@6.x` / `react-router-dom@6.30.6` moderate open-redirect/bypass advisory; fix available only by upgrading `react-router-dom` to `7.18.8` (semver-major), requiring regression testing of HashRouter routes, `useNavigate`, links and modals.
  - `websocket-driver` high also appears transitively in frontend dependency tree.

**Required:** apply safe transitive upgrades/fixes, evaluate React Router v7 or a mitigated alternative, remove unused Firebase modules, and add a CI dependency-audit gate that fails on high/critical advisories.

---

## 6. Google/Apple-grade production readiness checklist

Use this as the rework reminder list. Checked items are done; unchecked are required before calling the product production-ready for real money.

### Product & experience
- [x] Distinct visual language, self-hosted fonts, responsive 320–2560, no overflow on audited routes.
- [x] Complete player journey and admin control room; 55 playable original games; QR deposit → wagering → KYC → bank withdrawal flow works end to end.
- [ ] Single canonical currency terminology (“token”) across every screen, notification, admin page, API doc and test.
- [ ] Remove stale sandbox/coin-only/no-real-money copy from admin, public APIs and help content.
- [ ] Fix sports counts, finished-fixture mixing and static “Last verified” copy.
- [ ] Real sports feed/provider games or explicit demo-mode separation; certified RTP/RNG audit.
- [ ] Real KYC document upload/provider, email/SMS notifications, support SLA/live chat, account deletion/export, localization.
- [ ] WCAG 2.2 AA audit + automated axe gate; real-device iOS/Android/Safari/Firefox QA.

### Security & financial controls
- [ ] Real collection UPI ID, bank/UPI notification relay, signed webhook rotation, reconciliation UI for all QR events.
- [ ] Master-only or maker-checker token adjustments; dual approval for bank payouts; staff MFA/SSO/IP allowlist.
- [ ] Encrypt/tokenize bank details; mask admin view with audited reveal; secrets rotation; least-privilege DB role.
- [ ] Patch dependency advisories (backend 1 high; frontend 6 high + 1 moderate); add SAST/dependency/secret scanning.
- [ ] Enforce maintenance mode, registration toggle, game stake cap, session/reality checks, retention policy.
- [ ] External penetration test and DAST before real-money launch.

### Reliability & scale
- [ ] Cloud SQL HA/PITR + verified restore drill; staging/pre-prod environment; custom domain + managed TLS.
- [ ] Observability: structured logs, request IDs, metrics, dashboards, Sentry, uptime checks, alerting, audit-chain monitor.
- [ ] Redis/distributed rate limiting + WebSocket pub/sub; raise Cloud Run max instances; load/soak/chaos tests.
- [ ] Blue/green or canary deploys, rollback runbook, incident response/on-call, status page.
- [ ] Dependency/route lazy-loading + Core Web Vitals budgets + CI Lighthouse/WebPageTest check.

### Compliance & legal
- [ ] Gaming licence/legal sign-off for target jurisdictions; counsel-reviewed T&C/privacy/cookie/AML/responsible-gaming policies.
- [ ] Age verification/geo-blocking; KYC/AML/sanctions/PEP/source-of-funds monitoring; transaction reporting; tax/accounting exports.
- [ ] Bank reconciliation SOP, chargeback/fraud handling, complaints/ADR process, record retention/immutability.
- [ ] RTP/RNG certification and responsible-gaming compliance review.

---

## 7. Recommended sequenced plan

1. **Stop-ship fixes before any real money (1–2 weeks):**
   - Replace placeholder `depositUpiId` and wire real bank/UPI verification relay (or freeze live collection until it exists).
   - Rewrite stale admin/public copy; standardize “token” terminology.
   - Wire or remove dead admin controls (`maintenanceMode`, `registrationsEnabled`, `maxGameStake`, responsible session/reality checks, retention).
   - Restrict `credits.adjust` to Master/maker-checker; add dual-control/audit for payouts; add staff MFA.
   - Encrypt/mask bank details; validate UUID params; harden cross-tab session sync/polling.
   - Patch dependencies (drop Firestore/unused Firebase surface, upgrade React Router, fix websocket-driver).
2. **Production hardening (2–4 weeks):**
   - Legal/KYC/AML provider and document flows; real bank relay + reconciliation UI + mismatch alerts.
   - Cloud SQL HA/PITR + restore drill; staging; Cloud Monitoring/Sentry/alerting; custom domain; Cloud Armor/WAF; Redis rate limiting.
   - Add Playwright E2E + axe + dependency audit + k6 load tests to CI; external pen test.
   - Route-level code splitting, bundle budget, Core Web Vitals optimization; accessibility audit/fixes.
3. **Google/Apple-grade scale (ongoing):**
   - Real sports data/markets/cash-out and certified provider games if claiming full sportsbook/casino; or keep clear 19X Originals/demo positioning.
   - Observability SLOs, canary releases, DR/multi-region, localization, PWA/native strategy, fraud/AML automation, accounting/tax reporting, support tooling.

---

## 8. Final QA sign-off

- **Local real-user QA:** Pass (62/62 automated browser journey + manual in-app browser walkthrough; issues above recorded).
- **Local regression suites:** Pass (all listed backend/UI/DB/math/Firebase smokes and responsive 225 checks).
- **Live deployment QA:** Pass for implemented scope — production smoke 14/14, live browser passes for money flow, sports extra markets and Blackjack, zero console errors/overflow, unsigned webhook 401, fixture rollover verified.
- **Real-money production readiness:** **NO-GO** until P0 items and the pre-launch checklist above are completed and signed off by legal/compliance, security and operations. The product is suitable as a **closed beta / demo token release** today; it needs the P0/P1 rework to meet a Google/Apple-grade public real-money bar.

*Report prepared from actual in-app browser QA, local automated suites, live Cloud Run verification and source/infrastructure inspection on 20 December 2026.*

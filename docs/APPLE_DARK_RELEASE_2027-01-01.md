# Apple-Inspired Dark-First Release

**Date:** 1 January 2027 (QA runs 27 December 2026 – 1 January 2027)  
**Scope:** public storefront, auth, deposit, games, Sportsbook 2.0, fantasy, account, withdrawal, admin console and mobile  
**Status:** implemented, locally verified and deployed to production (`xbet365-00015-nnd`; see §5). **Superseded in part:** the 2 January 2027 release (`xbet365-00017-x8l`, `docs/NO_KYC_WHATSAPP_SUPPORT_2027-01-02.md`) removed the player KYC/email-verification gates and 3× wagering requirement, added WhatsApp support and cleaned copy. The dark-first visual system, Sportsbook board work and reliability fixes below remain current; earlier test counts and flow descriptions are a historical snapshot.

---

## 1. What changed

### 1.1 Dark-first, Apple-inspired visual system

The whole player and staff product now uses an OLED-black, graphite-glass, hairline-bordered design system instead of exposing the legacy light bookmaker canvas.

| Layer | Implementation |
| --- | --- |
| Theme override | `frontend/src/styles/apple-dark.css` (PART 1–11), imported **last** in `frontend/src/main.tsx` so it supersedes `bookmaker.css` and legacy teal accents without rewriting the upstream sheets |
| Core palette | canvas `#000000`, soft `#0b0b0d`, surfaces `#121214` / `#1a1a1d` / `#242428`, glass `rgba(24,24,27,0.78)`, hairline `rgba(255,255,255,0.085)`, ink `#f5f5f7`, muted `#98989f`, blue `#0a84ff`, green `#30d158`, red `#ff453a`, amber `#ff9f0a`, violet `#bf5af2` |
| Typography | System SF-first stack (`-apple-system`, `SF Pro Display/Text`, `Inter`, `Segoe UI Variable`, `Roboto` fallback) with tighter display tracking; Roboto font check in `capture-screenshots.mjs` still passes |
| Shell & mobile | Black browser theme-color and `color-scheme: dark` in `frontend/index.html`; compact mobile account hero (≤760px); full-screen mobile bet-slip stacking (`.drawer-backdrop` z-index 190, `.bet-slip` 195); toasts above the mobile bottom navigation; game pages compacted so primary controls are visible without deep scrolling |
| Physical game faces | Cards, dice, slot symbols, playing pieces and QR content intentionally remain light/legible on their physical surfaces; `.qr-frame img` keeps a white background and padding so the payment QR always scans |
| Admin console | `.admin-app` graphite overrides keep staff operations dense and distinct in the same dark system |
| Shimmer / loading | Dark skeletons for Match Centre hero, account route transitions, deposit page, static pages and game rail |

### 1.2 Usability, copy and interaction polish

- **Home quick-sport strip** now renders only sports with live or upcoming events (`activeSports`), so every chip leads to a populated board instead of a dead "0 events" link. With the steady 15-fixture board it shows Football, Table Tennis, Tennis, Basketball, Esports, Cricket and Kabaddi.
- **Referrals** reward column now renders `₹1,000.00` via the shared INR formatter instead of legacy "1,000 coins" copy. User-facing currency strings are INR everywhere; remaining "coin" strings are brand or game-symbol names only.
- **Deposit flow**: after generating a QR the payment panel scrolls into view if off-screen; the submit button reads "Generate new QR" while an awaiting-payment order is active and "Get payment QR" otherwise; step copy matches the actual order of actions; "New deposit" resets scroll to the top; the loading state is a dark hero + card skeleton.
- **Static/legal pages** render accurate fallback headings immediately while CMS content loads; **Match Centre** and account routes use realistic dark skeletons instead of blank flashes.
- **Plinko** renders bucket labels cleanly across low/medium/high risk tables.
- **Crash Orbit / Airball Crash safety**: launch and cash-out actions are keyed so React replaces the button on phase change, and launch is locked for 700ms after settlement. A tap intended as "Cash out" that races a bust can no longer start and fund an unintended new round. Verified by the 59/59 game UI playthrough.

### 1.3 Sportsbook board, fantasy lifecycle and reliability

- **Sport-floor replenisher** (`backend/src/services/sportsbook.js`): when the live or upcoming pool runs short, finished fixtures with no open bets and no active fantasy contest are rolled into a fresh cycle preserving sport coverage. Steady-state board: **15 open fixtures = 4 live + 11 upcoming**; upcoming floors are football 6, kabaddi 1, basketball 1, tennis 2, cricket 1; live floor is football 1. Remaining slots rotate evenly across sports instead of one sport dominating.
- **Fantasy lifecycle** (`ensureDemoFantasyContest` in `backend/src/services/fantasy.js`): stale `open`/`locked`/`live` contests on finished fixtures with no confirmed entries are cancelled and audited; when no contest is active, an eligible house cricket fixture with full two-team player pools is scheduled (or a finished fixture is recycled), creating **19X T20 Showdown** (₹100 entry, ₹9,000 prize pool, tiers 4000/2000/1200/200/40, 10% rake) with prize tiers and audit events.
- **Settlement cycle ordering**: `runDemoSettlementCycle` ensures the fantasy contest **before** replenishing the board, and excludes fixtures that finished in the current cycle (`justFinished`) from both fantasy rolling and board replenishment for one cycle, so settled results remain visible in Results/History and bet settlement stays consistent.
- **Audit-chain lock scope**: settlement collects audit events in memory and flushes them with `appendAudit` at the end of the transaction, so the transaction-scoped advisory lock (`pg_advisory_xact_lock`) is held only during final inserts rather than the whole settlement cycle.
- **Settings cache** (`backend/src/lib/settings.js`): 1500ms TTL cache with in-flight promise de-duplication and immediate `invalidatePlatformSettingsCache()` after admin settings PATCH, avoiding repeated `platform_settings` pool bursts from polling pages while still applying admin changes instantly.
- **DB pool hardening** (`backend/src/db.js`): `keepAlive: true`, `PG_IDLE_TIMEOUT_MS` default 60000, `PG_CONNECT_TIMEOUT_MS` default 30000.

---

## 2. Final verification (current code)

All browser suites run against the production build (`npm run build --prefix frontend`, which runs `tsc --noEmit && vite build`) served by the Express app with the QA PostgreSQL database. Browser checks use headless Edge at 1440×900/1440×950 desktop and 390×844 mobile; every journey asserts zero console errors, zero page errors and zero horizontal overflow.

| Suite | Result | Evidence / notes |
| --- | --- | --- |
| `scripts/_dark-e2e.mjs` | **54/54** | Full dark-mode journey: registration, deposit QR, admin verify, slot play, sports bet, wagering unlock, KYC, withdrawal paid, wallet ledger, mobile views. `capture/apple-dark/e2e/` (21 screenshots + `e2e-report.json`) |
| `scripts/_dark-audit.mjs` | **0 errors** | 76 destination records across public, game, account, admin, live and event pages: no light-surface leakage, no overflow, contrast report generated. `capture/apple-dark/audit-report.json` |
| `scripts/capture-screenshots.mjs` | Pass | 73 product screenshots at 1440×900 and 390×844; production stylesheet and Roboto checks pass. `capture/product/` |
| `scripts/live-user-audit.mjs` | **63/63** | Empty-wallet gate → QR deposit → admin verify → KYC → Dice Roll → sports bet + extra markets → Blackjack → 3× wagering → withdraw → admin paid → wallet, responsible play, mobile. `capture/live-audit-2026-11-25/` |
| `scripts/platform-controls-smoke.mjs` | **63/63** | Admin reconciliation across tabs, system health, profile privacy, reality-check modal, results-tab separation. `capture/platform-controls/` |
| `scripts/qr-upload-journey-smoke.mjs` | **20/20** | Admin uploads collection QR → player QR → UTR → verify → credit → Dice Roll settlement → wallet ledger. `capture/qr-upload-journey/` |
| `scripts/compliance-ui-audit.mjs` | Pass | KYC approval, 3× wagering unlock, bank withdrawal, admin reveal/mark-paid and player history; zero console errors. `capture/compliance-audit/` |
| `scripts/firebase-ui-smoke.mjs` | Pass | Firebase sign-in, verification banner, deposit gate, registration. `capture/firebase-audit/` |
| `scripts/fixture-rollover-smoke.mjs` | **10/10** | Drained board rolled to 15 open fixtures (4 live + 10 upcoming added to 1 remaining upcoming); football/two-way/cricket floors, fantasy contest ready, future start times, protected matches, audit events all verified |
| `scripts/fantasy-smoke.mjs`, `scripts/fantasy-ui-audit.mjs` | Pass | Auto-scheduled 19X T20 Showdown entry (₹100), lineup builder, score upload, settlement, rank 1 / ₹4,000 payout, admin contest creation. `capture/fantasy-audit/` |
| `scripts/sportsbook-v2-smoke.mjs` | **42/42** | 13 sports, 72 house events, markets, system bets, cash out, match centre |
| `scripts/sportsbook-v2-ui-qa.mjs` | **25/25** | Upcoming football extra markets, match centre, system bet slip, cash-out flow, mobile layouts. `capture/sportsbook-v2/` |
| `scripts/all-games-play-ui-qa.mjs` | **59/59** | Every playable game loaded, staked and settled through the real browser UI; zero console errors (includes CrashGame launch-lock flow). `capture/all-games-play/` |
| `scripts/all-games-ui-smoke.mjs` | Pass | 59/59 game pages loaded, 21 sampled played across families, no errors |
| `scripts/card-games-ui-qa.mjs` | **14/14** | Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down UI play. `capture/card-games/` |
| `scripts/two-factor-ui-qa.mjs` | **10/10** | TOTP setup QR, recovery codes, login challenge. `capture/two-factor/` |
| `scripts/a11y-smoke.mjs` | Pass | 29 routes, 0 findings. `capture/a11y-audit/` |
| `scripts/nav-ui-smoke.mjs`, `scripts/deposit-smoke.mjs` | Pass | Navigation menus/drawer; deposit/QR/webhook/KYC/withdrawal flow (**41/41**) |
| Backend/API suites | Pass | `api-smoke`, `account-lifecycle-smoke`, `security-smoke`, `fail-closed-smoke`, `risk-smoke`, `referral-smoke`, `live-feed-smoke` (29/29), `tournaments-smoke`, `two-factor-smoke`, `game-smoke`, `blackjack-smoke`, `special-games-smoke`, `all-games-smoke` (59/59), `game-math-audit`, `settlement-smoke`, `fantasy-smoke`, `fixture-rollover-smoke`, `test-qr` |
| Frontend build | Pass | `tsc --noEmit && vite build` — `✓ built` |

### Steady-state board verified after final rollover

`GET /api/bootstrap` + `GET /api/matches` immediately after `fixture-rollover-smoke.mjs`:

- Open fixtures: **15** — 4 live (cricket, table tennis, esports, football) + 11 upcoming (football 6, tennis 2, cricket 1, kabaddi 1, basketball 1).
- Open fantasy contest: **19X T20 Showdown** (`open`) on an eligible cricket fixture.

---

## 3. Evidence layout

- `capture/apple-dark/` — dark theme end-to-end screenshots/report and route audit report (curated; intermediate probe captures removed).
- `capture/product/` — 73 production-build screenshots across desktop and mobile.
- `capture/live-audit-2026-11-25/` — 63/63 real-user money-flow screenshots and report.
- `capture/platform-controls/`, `capture/qr-upload-journey/`, `capture/compliance-audit/`, `capture/fantasy-audit/`, `capture/sportsbook-v2/`, `capture/card-games/`, `capture/two-factor/`, `capture/all-games-play/`, `capture/a11y-audit/`, `capture/categories/`, `capture/firebase-audit/`, `capture/live-feed/` — focused suite evidence.
- `capture/README.md` indexes the evidence; `capture/live-audit-2026-11-25/README.md` and `capture/apple-dark/README.md` describe their runs.

---

## 4. Honest boundaries (unchanged)

This release changes presentation, usability and reliability; it does not create a gambling licence or payment-rail certification. Remaining external/operator prerequisites before real-money launch:

- Real legal-entity collection UPI/QR uploaded in Master Admin → Configuration (the live collection QR is intentionally blank until supplied).
- Signed bank/UPI payment notification relay and automated payout rails (manual UPI QR + UTR + admin verification is implemented; HMAC webhook endpoint exists).
- Jurisdiction gambling licence and legal/AML/terms sign-off; KYC document upload/vault/liveness/sanctions screening provider.
- Mandatory staff MFA/dual payout control and staff email/SMS provider; Cloud SQL HA/PITR drills, monitoring/paging, staging, custom domain and external penetration test.
- Independent RTP/RNG certification; licensed real sports odds/streaming/data feed (ESPN scores are information-only with no odds; 19X Sports house events are clearly labelled simulated/house events); third-party/live-dealer provider contracts if those product categories are claimed.
- Multi-language/localisation and a full compliance-approved bonus/cashback/loyalty wagering engine remain intentionally out of scope.

---

## 5. Deployment status

**Live URL:** https://xbet365-yf3vte6pka-uc.a.run.app (`xbet365`, `us-central1`, project `xbet365-ab8fb`)

| Item | Result |
| --- | --- |
| Commit | `99bc5ad` — CI run `53159878233` **success** (includes `ws` 8.23.4 dependency-audit fix and the shared house cricket fantasy player pool in `bootstrap`) |
| Cloud Build | `8b8f0ab4-79b3-4e40-bdf4-096567725e50` SUCCESS — image `us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest`, digest `sha256:f63774b4070e602aa98ea09c4136411c4e84f85ebe12073ab0a503af7c859dd6` |
| Bootstrap job | `xbet365-bootstrap-9x7kb` SUCCESS — seeded the 22 house cricket fantasy players (existing accounts preserved) so **19X T20 Showdown** auto-schedules in production |
| Cloud Run revision | `xbet365-00015-nnd` serving **100%** traffic; `max-instances=1`, `min-instances=0`, `PG_POOL_MAX=6` to protect the `db-f1-micro` connection budget during rollout |
| Health | `/api/health` 200 (DB latency ~9 ms); dark theme stylesheet with `#f5f5f7` / `#0b0b0d` tokens, `theme-color #000000`; 59 games / 13 sports |

Live verification against the deployed revision:

- **`scripts/production-smoke.mjs` — 17/17 PASS:** CSP, HSTS, clickjacking, hidden fingerprint, bootstrap (59 games), Sportsbook 2.0 (13 sports / 72 events / Kabaddi), match centre, 4 computed tournaments, cross-origin rejection, Master Admin sign-in/control room, audit chain (500 checked / 0 broken), QR deposit mode + 3× wagering, QR verification queue.
- **`scripts/production-browser-audit.mjs` — 25/25 PASS:** 1440×950 desktop and 390×844 mobile Edge with zero console/page errors and zero horizontal overflow. Confirms real ESPN live feed, cricket match centre + scorecard, home live band/hero carousel/quick games, Sportsbook counts/Results/Kabaddi markets, match centre, Admin System/Deposits/Revenue/Settings (collection QR upload control, no placeholder UPI), mobile bottom navigation. Evidence: `capture/live-2027-01-01/` (`production-browser-report.json` + 11 screenshots).
- **Board and fantasy recovery:** production carried a legacy backlog of 11 live / 5 upcoming fixtures and zero fantasy contests after rollout. One-time normalization backdated six legacy live fixtures (no open bets, no active fantasy contests) past their 90-minute window; the normal maintenance cycle then finished them, and the sport-floor replenisher restored the steady-state board: **15 open = 4 live + 11 upcoming**, upcoming floors football 6, tennis 2, cricket 1, kabaddi 1, basketball 1. **19X T20 Showdown** is `open` on an upcoming cricket fixture (Kolkata Tigers vs Punjab Panthers, lock 16:37 UTC, ₹100 entry).
- **Dependency audit:** `npm audit --omit=dev --audit-level=high` reports **0 vulnerabilities** for both backend and frontend.
- No `severity>=ERROR` Cloud Run log entries after the revision rollout.

The remaining external/operator prerequisites in §4 are unchanged and still required before real-money launch.

# 19xbet365 - QA Rework Addendum & Live Feed Release

**Date:** 20 December 2026
**Follows:** `docs/PRODUCTION_QA_REPORT_2026-12-20.md`
**Live revision:** `xbet365-00013-sbs` (Cloud Run `xbet365`, `us-central1`, project `xbet365-ab8fb`; earlier releases in sections 1–5 were `xbet365-00011-zhj` and `xbet365-00012-ttd`)
**URL:** https://xbet365-yf3vte6pka-uc.a.run.app

This addendum records the P0/P1 code-level rework, the real live sports feed and cricket match centre release, the new automated checks, and the live deployment QA. It keeps the earlier report's honest verdict: the product is substantially stronger and the code-level blockers are largely closed, but licensed **real-money** operations remain **NO-GO** until the external legal, payment, KYC/AML, MFA/email and resilience items are completed.

---

## 1. What shipped in this release

### 1.1 Real live sports feed + real cricket match centre

- **Server-side ESPN public feed sync** (`backend/src/services/liveFeed.js`, migration `006`):
  - Real cricket header/scoreboard sync across active leagues (scores, formats, venues, toss/status detail, innings breakdown).
  - Real football and NBA scoreboards (scores, live clocks/periods, venues).
  - Stored in `matches` with `source='espn'`, `external_id`, `status_detail`, `feed_meta`, `feed_updated_at`, `is_demo=false`; unique `(source, external_id)` index.
  - Syncs on startup, every 90 seconds via worker, on the Cloud Scheduler maintenance cycle, and lazily on `GET /api/live` (throttled to at most one upstream sweep per 90s, 15s timeout with one retry, stale-safe). Upstream errors never fabricate scores; the last snapshot is served with `stale=true`.
  - Real-feed matches are excluded from demo settlement, demo fixture rollover, sportsbook bootstrap, `/api/matches` default results, fantasy eligible matches and public fixture statistics. `POST /api/bets` explicitly rejects real-feed matches (`400 real_feed_not_priceable`).
  - Attribution (`Live sports data provided by ESPN`) is shown on the live page, cards and match centre. No hotlinked team logos (original TeamBadge initials/colour fields). No betting odds are displayed or accepted for real-feed matches.
- **Public APIs:**
  - `GET /api/live` - source/attribution/freshness + synced matches (`liveCount`, `total`, `stale`, `updatedAt`, `lastSync`).
  - `GET /api/live/matches/:id` - match header + for cricket, live scorecard, innings breakdown, run rate, playing XI/full squads, current batters/bowler, ball-by-ball commentary, match notes/toss. Graceful `detailError` if ESPN detail is unavailable.
  - `GET /api/matches?source=espn|all` (default remains simulated fixtures only).
- **Frontend (`LiveFeed.tsx`, `live.css`, `/live` and `/live/:id`):**
  - Live sport page with real live/upcoming/results filters, sport chips (All/Cricket/Football/Basketball), real-feed badge, source attribution, stale warning, manual refresh and 20s auto-refresh.
  - Cricket match centre with scoreboard header, live status line, venue/format/toss, tabs for **Ball-by-ball commentary**, **Scorecard** (innings table with R/A, wickets, overs, run rate, 4s/6s, extras, target) and **Squads & XI**, plus "At the crease"/"Last ball" panel, match notes and "About this feed".
  - Clearly separated **Simulated in-play fixtures** section with a plain-language notice that those house-generated events are not real sports matches and are the only ones priced.
  - Home page now has a **Real live sport - ESPN feed** band (live cards linking to the match centre) with loading/fallback states.
  - Mobile and desktop responsive checks pass with zero horizontal overflow.

### 1.2 QA P0 rework status

| # | Finding | Status in this release | Evidence / remaining work |
| --- | --- | --- | --- |
| P0-1 | Placeholder collection UPI + no bank/UPI relay | **External blocker remains** | Live still uses `depositUpiId=19xbet365@upi`; manual Master Admin UTR/amount verification works; signed webhook is implemented and hardened. Operator must set a real legal-entity UPI ID and connect a signed relay before collecting real money. |
| P0-2 | Licensing / KYC / AML provider | **External blocker remains; copy corrected** | Profile copy now accurately states KYC is required for withdrawals and that document uploads/third-party KYC are not connected. No licence, sanctions/PEP screening or document vault exists yet. |
| P0-3 | Financial privilege / segregation | **Code-level fixed; dual control & staff MFA remain** | Migration `006` removes `credits.adjust` from admin/sub-admin/agent roles; seed + production bootstrap roles updated; `POST /api/admin/accounts/:id/credits` now requires Master Admin (`requireMaster`) and the UI adjustment card is Master-only. Branch admin 403s verified for credit list, credit posting and QR events. Bank payouts are still single-actor and staff MFA is not implemented. |
| P0-4 | Bank details plaintext / unmasked in admin | **Fixed in code + live** | New withdrawal requests store bank details only in AES-256-GCM `bank_details_encrypted`; legacy plaintext columns are null for new rows and lazily encrypted/scrubbed on admin read. Production requires `BANK_DETAILS_ENCRYPTION_KEY` (new Secret Manager secret `xbet-bank-encryption-key`). Admin list masks account number and UPI by default; `POST /api/admin/compliance/withdrawals/:id/reveal-bank` requires a reason and appends an immutable audit event; Mark paid requires an audited reveal in the UI. Player history is masked. |
| P0-5 | No 2FA / email/SMS provider | **Still external/not implemented** | Email change now supports local password re-auth and Firebase verified-email propagation (`POST /api/auth/change-email`, Firebase sync in `/auth/firebase`). TOTP/WebAuthn, transactional email/SMS delivery remain open. |
| P0-6 | Resilience/DR/monitoring | **Still external/ops** | Unchanged: single-zone `db-f1-micro`, maxScale 1, no verified PITR restore drill, no Sentry/alerting/uptime/custom domain/staging/pen test. |
| P0-7 | Dependency vulnerabilities | **Fixed** | `npm audit --omit=dev` now reports **0 vulnerabilities** in backend and frontend (`firebase-admin` transitive `websocket-driver` patched; `firebase` transitive Firestore/grpc patched; `react-router-dom` upgraded 6.30.6 -> **7.18.8** and all route/browser regression suites re-run). CI now runs `npm audit --omit=dev --audit-level=high` for both apps. |
| P0-8 | RTP / RNG certification | **Still external** | No independent certification; Blackjack metadata still requires re-derivation/review before claiming certified RTP. |

### 1.3 QA P1 rework status

| # | Finding | Status in this release | Details |
| --- | --- | --- | --- |
| P1-1 | Dead admin controls | **Fixed** | `maintenanceMode` blocks gameplay/bet/fantasy/deposit/withdrawal writes with `503 maintenance_mode`, leaves sign-in, read-only browsing, staff controls and signed webhook available, and exposes a public `maintenanceMode` flag + banner. `registrationsEnabled=false` blocks legacy register and new Firebase account creation (`403 registrations_disabled`); existing Firebase sign-in still works. `maxGameStake` is enforced in all game start/play routes and in wallet `debitStake`/`ensureCanWager` (dynamic 5-token minimum, validated 5-1,000,000 cap in settings). `responsibleGaming` is hard-locked `enabled`. `auditRetentionDays` (365-3,650) drives operational retention pruning (login history, raw webhook payloads after window, expired sessions) while the audit ledger remains immutable; status is shown in Admin System. |
| P1-2 | Stale sandbox/coins-only copy | **Fixed in touched surfaces** | Admin Revenue, Admin System, Admin Credits, `/api/bootstrap` announcements, `/api/responsible`, Profile, Responsible Gaming, Help hero and startup logs updated. Remaining historical docs archived under `docs/` still reference earlier milestones. |
| P1-3 | Mixed coins/tokens terminology | **Fixed** | `vc()` outputs tokens; header `EN - TOKENS`, token balance labels, account/admin/game/sports copy, backend notifications/errors, promotions/tournaments and `shared/catalog.json` help/game copy updated. Remaining `coin` strings are brand/artwork names only (Coinflip game/Coin Flip, slot symbols, Coins icon imports). |
| P1-4 | Sports counts / finished fixtures mixed in | **Fixed** | Bootstrap sport counts now count non-finished simulated fixtures by sport (no 1,568 stale counts). Sports sidebar counts use the same open-fixture set. Default "All" excludes finished fixtures; new **Results** tab shows finished fixtures. Verified in production browser QA. |
| P1-5 | Invalid UUID params return 500 SQLSTATE | **Fixed** | Global error handler maps `22P02` -> `400 invalid_identifier`, `23505` -> `409 conflict`, `23503` -> `400 invalid_reference`, `23514` -> `400 invalid_value`; 500s never expose SQLSTATE or raw error codes. Verified on deposits/support/withdrawal paths. |
| P1-6 | Cross-tab session + polling gap | **Fixed** | `AuthContext` synchronizes login/logout/session changes via `BroadcastChannel` + storage fallback and reconciles on focus/visibility; 401/403 clears stale user state. Deposit polling handles 404/403 gracefully (stops polling, reloads orders, explains), polls immediately on visibility/focus, and reports prolonged failures. Multi-tab browser test verifies tab 1 switches to the account signed in on tab 2. |
| P1-7 | QR event reconciliation gap | **Fixed** | Master-only `GET /api/admin/deposits/events?status=&limit=` plus **Webhook reconciliation log** panel in Admin Deposits with All/Processed/Rejected filters, failure reason, linked order/player, CSV export and summary counts. Rejected callback (`not_found`) verified end-to-end. |
| P1-8 | Responsible tools cosmetic | **Fixed** | Runtime session-limit enforcement revokes sessions and returns `401 session_limit_reached`; reality-check anchors (`last_reality_check_at`) block wagers/deposits/withdrawals with `403 reality_check_due` until `POST /api/player/reality-check`. New `GET /api/player/session-status`, `SessionGuard` modal (Continue playing / End session), and fixed `GET /api/player/responsible`. Daily limit/cool-off/self-exclusion continue to apply to all wallet debits including Blackjack double/split and sports/fantasy. |
| P1-9 | No account lifecycle / data rights | **Fixed (self-service export, email change, closure)** | `GET /api/player/export` returns a structured JSON data export (profile, ledger, rounds, bets, deposits, masked withdrawals, fantasy, notifications, limits, referrals, KYC metadata, support tickets, own audit trail) with download UI. `POST /api/auth/change-email` (password re-auth for local/staff accounts; Firebase verified-email propagation on next secure sign-in; UI guides re-auth + verification link). `POST /api/player/close` closes zero-balance accounts with no open obligations, revokes sessions, blocks sign-in and retains financial records for legal/audit purposes; Profile UI has a typed-confirmation modal. Hard erasure/retention exceptions remain a compliance policy item. |
| P1-10 | No email/SMS/live chat | **Still external** | No transactional email/SMS provider or live chat integration. |
| P1-11 | Frontend bundle/performance | **Substantially fixed** | Route-level `React.lazy` + Suspense for all public, game, account and admin pages. Initial JS reduced from ~759 KB / 193 KB gzip to **~305 KB / 93 KB gzip** (largest lazy chunks: GamePage ~136 KB, shared vendor ~208-305 KB); CSS ~326 KB / 57 KB gzip. HashRouter and no PWA/offline remain. |
| P1-12 | Accessibility polish | **Fixed key issues + smoke gate** | Duplicate BTTS/market screen-reader label prefix removed; static `Last verified Today` replaced; CopyButton icon-only label fixed; all admin settings inputs labelled; touch targets enlarged under `pointer: coarse`; reduced-motion media query added. New `scripts/a11y-smoke.mjs` audits 26 routes for unnamed buttons/links, unlabeled inputs, missing image alts, duplicate ids and extra-market label duplication: **26/26 clean**. Full WCAG 2.2 AA audit / axe-core dependency remains recommended. |
| P1-13 | QA automation gaps | **Partially fixed** | New suites: `live-feed-smoke.mjs` (29 checks API+UI+responsive+home), `platform-controls-smoke.mjs` (63 checks API+DB+browser controls, reconciliation, reality-check modal, profile privacy, cross-tab sync, sports results), `account-lifecycle-smoke.mjs` (23 API checks), `a11y-smoke.mjs` (26 routes), `production-browser-audit.mjs` (18 live read-only checks). CI adds the dependency-audit gate and `account-lifecycle-smoke`; browser suites still are not run inside GitHub Actions, and unit-test framework/coverage/load/chaos/backup-restore/external pen test remain open. |
| P1-14 | Webhook security hardening | **Fixed** | Signature verification now accepts timestamped requests (`x-19x-timestamp` + HMAC of `${timestamp}.${rawBody}`, or combined `t=<unix>,v1=<hex>`), enforces a replay window (default 300s, `QR_PAYMENT_WEBHOOK_TOLERANCE_SECONDS`), and supports dual-secret rotation via `QR_PAYMENT_WEBHOOK_SECRET_PREVIOUS`. Legacy raw-body HMAC remains accepted for existing relays and is reported as legacy. Stale/invalid timestamps return `401 stale_timestamp`/`invalid_timestamp`. Alerting on rejected callbacks is available through the reconciliation log; external paging/monitoring is still ops work. |
| P1-15 | Outdated env templates | **Fixed** | `backend/.env.example` and `.env.production.example` rewritten for QR deposits, webhook secret(s)/tolerance, `BANK_DETAILS_ENCRYPTION_KEY`, live feed controls, withdrawals and maintenance token, with stale coin/sandbox wording removed. |

---

## 2. Automated verification (local)

| Suite | Result |
| --- | --- |
| Frontend build (`tsc --noEmit && vite build`) | Pass - 1,686 modules; initial JS ~305 KB / **93.33 KB gzip**; CSS ~326 KB / **57.45 KB gzip** |
| `game-math-audit.mjs` | Pass |
| `api-smoke.mjs` / `game-smoke.mjs` / `special-games-smoke.mjs` | Pass |
| `all-games-smoke.mjs` | Pass - **55/55** games played and settled |
| `blackjack-smoke.mjs` | Pass - multi-hand double/split/rules/unit checks |
| `sports-markets-smoke.mjs` | Pass - 1X2 + Double Chance + Totals 2.5 + BTTS, invalid selection rejection, settlement & balance reconciliation (updated to ignore real-feed ESPN matches) |
| `fixture-rollover-smoke.mjs` | Pass |
| `settlement-smoke.mjs` / `fantasy-smoke.mjs` / `referral-smoke.mjs` / `risk-smoke.mjs` | Pass |
| `deposit-smoke.mjs` | Pass - QR generation, webhook signature/idempotency/mismatch, manual verify, KYC, 3x wagering, encrypted withdrawal storage, masked admin list, audited bank reveal, approve/paid, masked player history |
| `account-lifecycle-smoke.mjs` | Pass - **23/23** (export, email change protections, closure blockers/confirm/revocation, timestamped & combined webhook signatures, stale timestamp rejection) |
| `platform-controls-smoke.mjs` | Pass - **63/63** (maintenance, registration toggle, max stake, locked controls, invalid UUIDs, branch-admin privilege denial, reality-check gate + modal, session limit, QR reconciliation, profile export/close modal, cross-tab sync, sports counts/Results separation) |
| `live-feed-smoke.mjs` | Pass - **29/29** (real feed API, ESPN attribution, no odds on real matches, cricket scorecard/commentary/XI, 404 unknown match, live page, simulated separation, match centre tabs, mobile overflow, home band) |
| `a11y-smoke.mjs` | Pass - **26/26** routes clean; extra-market screen-reader labels unique |
| `live-user-audit.mjs` | Pass - **63/63** full player/admin journey including updated audited bank reveal flow |
| `compliance-ui-audit.mjs` / `fantasy-ui-audit.mjs` | Pass |
| `all-games-ui-smoke.mjs` / `categories-ui-smoke.mjs` / `nav-ui-smoke.mjs` | Pass |
| `responsive-game-audit.mjs` | Pass - **225 checks** |
| `firebase-smoke.mjs` / `firebase-ui-smoke.mjs` | Pass (Firebase UI suite needs a clean process to avoid the in-memory `/api/auth/firebase` 120/min rate-limit window; documented QA-environment note remains) |
| `fail-closed-smoke.mjs` | Pass - 5/5 |
| `backend/db/audit.js` (`audit:db`) | Pass - reconciliation, immutability, migrations count |
| `npm audit --omit=dev` (backend + frontend) | **0 vulnerabilities** |
| `production-smoke.mjs` vs live | Pass - **14/14** |
| `live-feed-smoke.mjs` vs live | Pass - **29/29** (58 real matches, 27 live, zero console errors) |
| `production-browser-audit.mjs` vs live | Pass - **18/18** (live page, real cricket match centre/scorecard, home live band, token terminology, sports counts/Results, admin system/deposits/settings, mobile overflow 0, zero console errors) |
| GitHub Actions CI (commit `b0a4a3f`) | Pass - run `50602004264` (verify job: dependency audit, frontend build, migrations, seed, API/game/security/settlement/sports-markets/rollover/deposit/fantasy/account-lifecycle suites, DB audit; production image build job) |

Live smoke screenshots: `capture/live-2026-12-20/` (`live-sports-1440.jpeg`, `live-cricket-match-centre-1440.jpeg`, `live-cricket-scorecard-1440.jpeg`, `home-live-band-1440.jpeg`, `sports-board-1440.jpeg`, `admin-system-1440.jpeg`, `admin-deposits-reconciliation-1440.jpeg`, `admin-settings-1440.jpeg`, `live-sports-390.jpeg`, `live-cricket-match-centre-390.jpeg`, `production-browser-report.json`).

---

## 3. Live deployment facts

- Cloud Build image `us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest` built successfully; Cloud Run revision **`xbet365-00011-zhj`** serves 100% traffic (revision 10 introduced the release; revision 11 tightened live-feed sync throttling/timeouts after observing transient ESPN timeouts under overlapping sync triggers).
- Bootstrap job `xbet365-bootstrap` updated to `DEPOSIT_MODE=qr` and executed (`xbet365-bootstrap-qmwxc`): applied migrations `006_live_feed_and_financial_controls.sql`, `007_account_controls_and_reconciliation.sql`, `008_bank_details_encryption.sql`, synced catalogue/content copy and refreshed setting descriptions while preserving operator values.
- New Secret Manager secret **`xbet-bank-encryption-key`** created and granted `roles/secretmanager.secretAccessor` to `xbet365-run@xbet365-ab8fb.iam.gserviceaccount.com`; mounted as `BANK_DETAILS_ENCRYPTION_KEY` on the Cloud Run service.
- Production live feed verified at `GET /api/live` after the rev 11 throttle/timeout hardening: 58 matches tracked, 28 live, fresh (`stale=false`), counts 34 cricket / 29 soccer / 4 basketball source events, zero sync errors; `POST /api/internal/maintenance` returned `retention.days=2555` and live sync `ok=true` with no errors.
- Admin System live shows live sports feed, QR token deposits, bank withdrawals and licensed real-money rails as "not configured"; audit chain intact; webhook reconciliation log present; no stale "real money disabled / foundation / coins only" copy in touched pages.

---

## 4. Updated production verdict

| Area | Status |
| --- | --- |
| Token product / closed beta / internal QR + manual review | **GO for supervised token use** with explicit disclosure that `depositUpiId` is still a placeholder and payments are manually verified. |
| Real live sports information (scores/scorecards/commentary) | **Live**, attributed to ESPN, separated from simulated betting, stale-safe. Review ESPN public API terms/commercial usage and availability before relying on it as a licensed data product. |
| Real-money licensed operation | **NO-GO** until external P0 items are closed: real collection UPI + signed bank/UPI relay + reconciliation, licence/legal sign-off, KYC/AML provider & document vault, staff MFA + dual control for payouts, transactional email/SMS, independent RTP/RNG certification, Cloud SQL HA/PITR restore drill + monitoring/alerting/custom domain/staging, external penetration test and load/fault testing. |

The code-level P0/P1 items in the original report (financial privilege restriction, encrypted/masked bank details with audited reveal, webhook hardening, dependency patching, enforceable admin/responsible controls, invalid-id handling, cross-tab session sync, QR reconciliation UI, account export/email/closure flows, route-level code splitting, terminology/copy, a11y fixes, env templates) are addressed and tested. Items that require external providers, legal sign-off, infrastructure changes or a larger test programme are listed above and remain open.

---

## 5. Follow-up release: admin-uploaded collection QR + INR real-money presentation

This release supersedes the earlier token/placeholder-QR state described in section 1. It implements the operator-uploaded payment QR flow end-to-end and converts player-facing money wording to INR (₹).

### 5.1 Admin payment QR upload

- **Migration `009_admin_payment_qr_upload.sql`** inserts the `depositQrImageData` setting and updates the `depositUpiId` / `depositQrImageUrl` descriptions. Seed and production bootstrap defaults now ship with `depositUpiId=""` and `depositQrImageData=""` — no placeholder UPI ID is published.
- **Admin Configuration UI (`frontend/src/pages/admin/Settings.tsx`)**: new **Deposit QR & payment collection** group. Master Admin uploads a PNG/JPG/WebP QR image (client resizes to max 720px and compresses to a data URL ≤700,000 chars), sees a live preview, can Remove, and presses Save. The group also keeps optional `depositUpiId`, `depositPayeeName`, `depositQrImageUrl`, expiry and instructions. Legacy `realMoneyEnabled` / `thirdPartyIntegrations` flags are hidden from the form.
- **Backend validation (`backend/src/routes/admin.js`)**: `PATCH /api/admin/settings/:key` accepts `depositQrImageData` only as an empty string or `data:image/(png|jpeg|webp);base64,...` under 900,000 chars; the audit summary records the action/change without the base64 payload. Express JSON body limit raised to `1mb` (`backend/src/index.js`).
- **Deposit order priority (`backend/src/services/deposits.js`)**: uploaded `depositQrImageData` → `depositQrImageUrl` → dynamic UPI QR from `depositUpiId` / `depositPayeeName`. If none is configured, `POST /api/deposits` fails closed with `503 qr_not_configured`. `GET /api/deposits/config` now returns `currency:"INR"`, `qrImageData`, `hasUploadedQr` and `tokenRate:"INR"`.
- **Player Deposit page (`frontend/src/pages/account/Deposit.tsx`)**: shows the uploaded collection QR on every order (verified pixel-identical to the admin upload), shows Payee/Amount/Reference, hides the UPI ID row when an uploaded QR is active, and shows a clear collection-not-ready notice when the operator has not yet published a QR. Button renamed **Get payment QR**.
- **Admin Deposit review (`frontend/src/pages/admin/Deposits.tsx`)**: banner confirms when an uploaded collection QR is active or warns when no QR/UPI is published.

### 5.2 INR (₹) wallet and real-money presentation

- `vc()` (`frontend/src/lib/format.ts`) now formats balances as INR (`₹1,234.50`, compact `₹50k`); header/balance labels, account pages, game pages, sports/bet slip, promotions, admin pages and notifications were converted from token/coin wording to INR/₹/wallet wording.
- `shared/catalog.json` promotion, help-article and game copy, `backend/db/content.js` legal/public pages and seeded setting descriptions were rewritten for INR and the uploaded-QR flow; the help article slug `coins` is retained for URL stability with the title "How your INR wallet works".
- Remaining `coin` strings are brand/artwork only (Coinflip/Coin Flip, slot symbol names, Coins icon imports). Real ESPN live scores remain information-only with no odds; 19X Sports house events and 19X Originals RNG games are described accurately without fake-money/demo/illustrative player-facing headlines.
- Honest disclosures remain: the product does not claim a gambling licence, certified RTP, live-dealer feeds or automated bank payouts; the shipped collection QR is blank until the operator uploads the real one.

### 5.3 Verification after this release (local)

| Suite | Result |
| --- | --- |
| Frontend build (`tsc --noEmit && vite build`) | Pass - initial JS ~305 KB / **93.31 KB gzip** |
| `qr-upload-journey-smoke.mjs` | **20/20** - real browser admin upload → preview/save/persist → fresh player registration → uploaded QR shown on Deposit → UTR submit → admin verify & credit → live wallet credit `₹500.00` → Dice Roll settled → wallet/ledger match; screenshots `capture/qr-upload-journey/` |
| `all-games-play-ui-qa.mjs` | **55/55** games played and settled end-to-end via browser UI with wallet reconciliation and zero console errors; report `capture/all-games-play/report.json` |
| `live-user-audit.mjs` | **63/63** full player/admin browser journey using uploaded QR + INR copy |
| `platform-controls-smoke.mjs` | **63/63** |
| `deposit-smoke.mjs` / `compliance-ui-audit.mjs` | Pass - admin-uploaded QR precedence, UTR/webhook verification, KYC, 3× wagering, masked bank details + audited reveal, approve/paid |
| `a11y-smoke.mjs` | **26/26** routes clean |
| `live-feed-smoke.mjs` | **29/29** |
| `api-smoke`, `game-smoke`, `all-games-smoke`, `special-games-smoke`, `settlement-smoke`, `sports-markets-smoke`, `fixture-rollover-smoke`, `fantasy-smoke`, `referral-smoke` (now uploads collection QR), `risk-smoke`, `security-smoke`, `account-lifecycle-smoke`, `game-math-audit` | Pass |
| `backend/db/audit.js` (`audit:db`) | Pass - reconciliation, immutability, **8 versioned migrations** (`002`–`009`) |
| `scripts/test-qr.mjs` | Generates a real scannable collection QR PNG data URL for test uploads (`ensureCollectionQr(base)` used by deposit/UI/API suites) |

### 5.4 Live deployment status

- Commit `fc68e19` pushed to `main`; GitHub Actions CI run `50607566502` passed (verify + production image build). Cloud Build image `us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest` built (ID `f213a624-9d1f-43b9-8ed5-3a8ce8d3e779`).
- Bootstrap job execution `xbet365-bootstrap-5cpqb` completed successfully: applied migration `009_admin_payment_qr_upload.sql` and synced the updated INR/QR catalogue, promotions, help articles, legal content and setting descriptions while preserving operator settings.
- Cloud Run revision **`xbet365-00012-ttd`** deployed and serving 100% of traffic at https://xbet365-yf3vte6pka-uc.a.run.app with the existing environment and Secret Manager mounts (`xbet-database-url`, `xbet-internal-task-token`, `xbet-qr-webhook-secret`, `xbet-bank-encryption-key`).
- Live settings were updated through the audited Master Admin API: `depositUpiId` cleared from the old placeholder `19xbet365@upi` to `""`, `depositQrImageData=""`, `licenseStatus="Play responsibly · 18+"`, `depositInstructions` updated to collection-QR + UTR + INR verification wording. No test QR was uploaded to live; the operator must upload the legal entity's real collection QR in **Configuration → Deposit QR & payment collection** before accepting payments. The Deposit page shows the collection-not-ready notice and Admin → Deposits warns until then.
- Verified live after deployment:
  - `production-smoke.mjs`: **14/14** (CSP/HSTS, health/readiness, bootstrap 55 games, origin rejection, Master Admin sign-in, audit chain intact 286 events, QR deposit mode `collection=awaiting admin QR upload wager=3`, webhook configured, verification queue reachable).
  - `production-browser-audit.mjs`: **20/20** (live page 58 ESPN matches, cricket match centre/scorecard, home live band, accurate sports counts/Results, Admin System INR posture + live feed service, Admin Deposits webhook reconciliation log, Admin Revenue INR/QR copy without token wording, Admin Settings enforceable controls + **collection QR upload control present**, zero console errors, zero mobile overflow; screenshots/report in `capture/live-2026-12-20/`).
  - `live-feed-smoke.mjs` vs live: **29/29** (ESPN feed fresh, match centre tabs, mobile overflow 0, home live band, zero console errors).
  - Unsigned `POST /api/deposits/qr/webhook` remains rejected `401 invalid_signature`; public `/api/deposits/config` requires a player session.
- The earlier P0-1 blocker is now narrowed: the upload workflow is implemented, deployed and verified, but a real legal-entity collection QR, a signed bank/UPI relay and licensing/KYC/AML/legal sign-off remain required before accepting real funds.


---

## 6. Parity 2.0 follow-up release — Sportsbook 2.0, 59 originals, tournaments, TOTP 2FA

Public 1xBet India pages were reviewed read-only on 20 Dec 2026 and the closable design/function parity gaps were implemented as original 19X work; full details and the remaining honest external gaps are in `docs/IXBET_PARITY_2_0_2026-12-20.md`.

### 6.1 Shipped

- **Sportsbook 2.0**: 13 sports / 72 house events incl. Kabaddi; football 10 market families / 37 selections (1X2, Double Chance, Draw No Bet, Total Goals 1.5/2.5/3.5, BTTS, Team Totals 1.5, Odd/Even, Correct Score 15); 3-way sports 1X2/DC/DNB/Total; 2-way sports 1X2/Total. Live prices move with score/clock, impossible outcomes are hidden, board refreshes every 15s. Bet types: single, accumulator, multiple singles, system (2/3, 3/4 …, max 30 combinations). DNB void legs refund singles and are dropped from accumulators with remaining odds paid. Cash out quotes (10% margin, 98% cap) + immediate `bet_cashout` settlement and double-settle guards. New `/event/:id` match centre with full markets, 19X tracker stats/form/H2H/timeline (honest empty timeline for upcoming events).
- **59 playable originals**: Andar Bahar, Teen Patti, Dragon Tiger and 7 Up 7 Down added with original server RNG engines, calibrated payouts, responsive card/dice tables and full UI play/settlement tests.
- **Real tournament engine**: standings computed from settled qualifying rounds/bets in the tournament window; finished tournaments automatically pay the top five 40/25/15/12/8% (normalised) via idempotent `promo_credit` ledger entries + notifications + `tournament.settled` audits. Promotion copy corrected to only advertise implemented features (removed unimplemented 10% net-loss and prediction-points claims; added System Bet Builder and Cash Out Control).
- **TOTP 2FA**: RFC6238 authenticator setup with QR/secret (AES-256-GCM encrypted at rest), 8 single-use hashed recovery codes, 10-minute hashed login challenges, 5 attempts, login step for local and Firebase accounts, disable flow, audit events and Security/Login UI.
- **UX**: three-slide homepage hero carousel, 8-game quick strip, expanded More menu, mobile bottom navigation, redesigned bet slip (tabs, modes, open-bets cash out) and My bets cash-out UI.
- **DB**: migrations `010_sportsbook_v2.sql`, `011_account_totp_2fa.sql`, `012_tournament_engine.sql`; schema/legacy constraint cleanup so seed/reseed and new markets coexist; seed/bootstrap relative tournament windows.

### 6.2 Verification (local + live)

- Local: frontend build pass (initial JS ~320 KB / 96.97 KB gzip); `game-math-audit` pass (45 rule + 14 dedicated = 59); `sportsbook-v2-smoke` **42/42**; `sportsbook-v2-ui-qa` **25/25**; `all-games-play-ui-qa` **59/59**; `card-games-ui-qa` **14/14**; `tournaments-smoke` **11/11**; `two-factor-smoke` **22/22**; `two-factor-ui-qa` **10/10**; `live-user-audit` **63/63**; `platform-controls-smoke` **63/63**; `qr-upload-journey-smoke` **20/20**; `a11y-smoke` **28–29 routes clean**; `responsive-game-audit` **258/258**; `live-feed-smoke` **29/29**; `firebase-smoke` pass; `audit:db` pass (11 migrations); npm audit 0 vulnerabilities.
- Deployment: commit `c5df891` pushed; CI run `50639678998` green; Cloud Build `c837e12c-ee57-41d1-93af-173b53a9fc5c`; bootstrap execution `xbet365-bootstrap-7r5bb` applied migrations `010`–`012` and synced catalogue/content; Cloud Run revision **`xbet365-00013-sbs`** serving 100%.
- Live verified: production smoke **17/17** (59 games, 13 sports, Kabaddi, 72 events, football 10 market groups, match centre API, 4 computed tournaments, audit chain intact 381 events, QR awaiting admin upload), production browser audit **25/25** (carousel/quick games, football markets panel, match centre, live ESPN feed/cricket match centre, admin QR/settings/revenue/reconciliation, mobile bottom nav, zero overflow/console errors; `capture/live-2026-12-20/match-centre-1440.jpeg`), `live-feed-smoke.mjs` **29/29**; live settings confirmed `depositUpiId=""`, `depositQrImageData=""`, `licenseStatus="Play responsibly · 18+"`.

### 6.3 Remaining external gaps

Licensed sports odds/streaming and provider games, certified third-party/live-dealer content, full translation/localisation, real collection QR upload by the operator, signed bank/UPI relay, KYC/AML provider/document vault, email/SMS, licensing/legal sign-off, HA/PITR/monitoring/custom domain/pen test and independent RTP certification remain external/operator prerequisites. See `docs/IXBET_PARITY_2_0_2026-12-20.md` section 5.

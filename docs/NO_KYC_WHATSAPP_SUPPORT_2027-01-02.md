# No-KYC Withdrawals, WhatsApp Support and Copy Cleanup

**Date:** 2 January 2027

**Scope:** auth, deposits, withdrawals, admin compliance, support/help, legal/content copy, catalog promotions/help articles

**Status:** implemented, locally verified and deployed to production (`xbet365-00017-x8l`; see §5)

---

## 1. What changed

### 1.1 Removed user KYC and email-verification gates

- **Withdrawals:** admin approval is now the only payment gate. `GET /api/withdrawals/config` returns `{ enabled, min, max, canRequest }`; the 3× wagering requirement and KYC status are gone from the API, UI and admin review. The Withdraw page opens the bank form immediately for signed-in players; balance is still debited on request and refunded on rejection/cancel.
- **Deposits:** the `emailVerified === false` checks were removed from deposit creation, UTR submission and QR webhook/approval paths.
- **Auth:** email-verification blocks were removed from password and Firebase sign-in, registration no longer sends a verification email, and the `/account/verification` route/banner/nav were deleted. `emailVerified` is no longer returned in account payloads.
- **Admin compliance:** `/api/admin/compliance/kyc` and all KYC review routes/UI removed. `/admin/compliance` is now **Bank withdrawals** only: masked bank details by default, audited reveal, approve, reject/refund, mark paid with bank reference.
- **Retired settings:** `kycRequired` and `withdrawalWagerMultiplier` are hidden from admin settings, public bootstrap and `/api/settings/public`. Bootstrap/seed keep them in the database for history but neutralize existing production values to `false` and `0`.
- **Deleted API:** `/api/verification` no longer exists (returns 404).
- **Security guard retained:** `/api/auth/firebase` does not auto-link a Firebase identity to an existing local account unless the Firebase ID token has `email_verified === true`; otherwise it returns `409 account_exists_use_password` so an unverified Firebase account cannot take over an existing player. New Firebase sign-ups and already-linked players are unaffected.

### 1.2 Direct WhatsApp support

- New platform setting `supportWhatsapp` (env `SUPPORT_WHATSAPP`, digits only including country code, 8–15 digits). Master Admin can edit it in **Admin → Settings → Platform identity**; non-master staff receive 403 and invalid numbers are rejected with 400. Input is normalized to digits.
- Shared helper `frontend/src/lib/support.ts` builds `https://wa.me/<digits>?text=<encoded default message>` with `target="_blank" rel="noreferrer"`.
- When configured, the Support page, Help page, account support card, site footer and signed-in account menu show a direct **Chat on WhatsApp** link.
- `/support` is publicly reachable. Guests see direct contact options plus a sign-in/create-account card for tickets; ticket list, thread, new-ticket form and replies work for signed-in players.
- When `supportWhatsapp` is blank, every surface falls back cleanly to the configured `supportEmail` (`mailto:`), with copy that does not claim WhatsApp is available.

### 1.3 Copy and content cleanup

- Rewrote user-facing copy across home, auth, promotions, static/legal pages (terms, privacy, responsible gaming, bonus terms, cookies, AML, affiliates, about), help centre, account, admin console, game/sports/fantasy/search/not-found pages and empty states to plain product wording.
- Removed marketing/verification filler ("Play beyond", "Master Admin verification" payout claims, 3× wagering/KYC instructions) and regenerated/patched promotion terms and help articles in `shared/catalog.json` and `frontend/src/data/catalog.json`.
- Legal pages now state that bank withdrawals are reviewed and paid after admin approval and that no identity-document step is required to request one. Operator licensing/AML obligations remain documented in deployment/readiness docs.

---

## 2. Local verification

All checks ran against the final code (`81e903a`) on the local QA database with the production frontend build (`tsc --noEmit && vite build`).

| Suite | Result | Notes |
| --- | --- | --- |
| Dependency audit | **0 vulnerabilities** | `npm audit --omit=dev --audit-level=high` backend + frontend |
| Frontend build | Pass | `npm run build --prefix frontend` |
| `scripts/game-math-audit.mjs` | Pass | all game engines/rules |
| CI smoke suites | Pass | `api-smoke`, `game-smoke`, `all-games-smoke`, `blackjack-smoke`, `special-games-smoke`, `security-smoke` |
| CI financial suites | Pass | `settlement`, `sports-markets`, `fixture-rollover`, `sportsbook-v2`, `tournaments`, `two-factor`, `referral`, `deposit`, `fantasy`, `account-lifecycle` with reseeds |
| `npm run audit:db --prefix backend` | Pass | wallet reconciliation, duplicate refs, triggers, migrations |
| `scripts/_dark-e2e.mjs` | **51/51** | registration → QR deposit → admin verify → slot play → sports bet → immediate bank withdrawal (no KYC/wagering) → admin paid → wallet; mobile dark checks; zero errors. `capture/apple-dark/e2e/` |
| `scripts/_dark-audit.mjs` | **0 errors** | 76 routes include `/support`; no light-surface leakage, no overflow. `capture/apple-dark/audit-report.json` |
| `scripts/a11y-smoke.mjs` | **28/28 routes clean** | no unnamed controls, missing alt, duplicate IDs; zero console errors. `capture/a11y-audit/report.json` |
| `scripts/compliance-ui-audit.mjs` | Pass | QR webhook credit → withdraw form opens without KYC/wagering → admin masked/reveal/approve/mark-paid → player paid history; zero console errors. `capture/compliance-audit/` |
| `scripts/live-user-audit.mjs` | **60/60** | full player journey without KYC/wagering plus public/account/admin sections; zero console/page errors. `capture/live-audit-2026-11-25/` |
| WhatsApp support feature check | **17/17** | guest fallback, master-only update, invalid number rejection, normalization, wa.me link with encoded message, Help/footer/mobile visibility, admin settings field, retired keys hidden, account payload without `emailVerified` |
| `scripts/deposit-smoke.mjs`, `scripts/security-smoke.mjs` | Pass | `/api/verification` 404, `/api/admin/compliance/kyc` 404, immediate withdrawal, masked/revealed bank details, role boundaries |

---

## 3. Production verification

Live URL: https://xbet365-yf3vte6pka-uc.a.run.app

- **`scripts/production-smoke.mjs` — 19/19 PASS:** health/readyz, storefront/CSP/HSTS/clickjacking/fingerprint, 59 games, Sportsbook 2.0 (13 sports / 72 events / Kabaddi), match centre, public bootstrap omits retired KYC/wagering settings, 4 computed tournaments, cross-origin rejection, Master Admin sign-in/control room, audit chain (500 checked / 0 broken), QR deposit mode with admin-approval withdrawals + retired admin keys absent, support contacts configured (`whatsapp=fallback email=support@19xbet365.com`), QR verification queue reachable.
- **`scripts/production-browser-audit.mjs` — 26/26 PASS:** 1440×950 desktop and 390×844 mobile Edge with zero console/page errors and zero horizontal overflow. Includes live ESPN feed, cricket match centre/scorecard, home live band/hero carousel/quick games, Sportsbook counts/Kabaddi markets, match centre, public `/support` page with direct-contact CTA and guest ticket prompt, admin System/Deposits/Revenue/Settings (collection QR control, no placeholder UPI, `supportWhatsapp` field, retired wager key absent), mobile overflow checks. Evidence: `capture/live-2027-01-02/` (`production-browser-report.json` + 13 screenshots).
- **Public API check:** `/api/bootstrap` settings contain no `kycRequired`/`withdrawalWagerMultiplier` keys; `/api/verification` returns 404; legal/AML content endpoints contain no KYC/3×/Master Admin verification copy; promotions/help articles are updated.
- **Live support number:** `supportWhatsapp` is currently empty in production, so Support/Help show the email fallback `support@19xbet365.com`. Enter the operator's WhatsApp number in Admin → Settings (`supportWhatsapp`) or set `SUPPORT_WHATSAPP` (digits with country code) to enable the direct `wa.me` link. No number was invented.

---

## 4. Honest boundaries

- KYC removal applies to the product's user payment gating only. Jurisdiction-specific gambling licensing, AML/sanctions screening, tax and legal review remain operator responsibilities; do not treat this release as legal advice or as a licence to operate.
- Real collection QR upload, signed bank/UPI notification relay, mandatory staff MFA/dual payout control, transactional email/SMS for staff, Cloud SQL HA/PITR/monitoring, independent RTP certification, licensed real sports odds/streaming and third-party/live-dealer providers remain external prerequisites.
- Legacy `account_verifications` and `kyc_documents` tables and `accounts.email_verified` column remain in the schema for history only; they are not read for gating and no KYC routes or screens exist.

---

## 5. Deployment status

| Item | Result |
| --- | --- |
| Commits | `efe680e` (feature) + `81e903a` (hide retired settings from public bootstrap) — CI run `53275798781` **success** (run `53275089868` green for `efe680e`) |
| Cloud Build | `ddfaadd3-da23-4637-8cc1-7e6d805fc722` SUCCESS — image `us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest`, digest `sha256:4dfc2ffb973db2b83250907d8ef588d7aa664cd786a1142c19fdf3d03a6326e1` |
| Bootstrap job | `xbet365-bootstrap-6bsdp` SUCCESS — neutralized `kycRequired=false` / `withdrawalWagerMultiplier=0`, added `supportWhatsapp=""`, refreshed legal/AML/help content and promotion/help copy (existing accounts preserved) |
| Cloud Run revision | `xbet365-00017-x8l` serving **100%** traffic; `max-instances=1`, `min-instances=0`, `PG_POOL_MAX=6`; same secrets `DATABASE_URL`, `INTERNAL_TASK_TOKEN`, `QR_PAYMENT_WEBHOOK_SECRET`, `BANK_DETAILS_ENCRYPTION_KEY`; `SUPPORT_WHATSAPP` not set (admin-setting/email fallback active) |
| Health | `/api/health` 200 (DB latency ~6 ms); 59 games / 13 sports / 72 events |
| Evidence | `capture/live-2027-01-02/`; local captures updated under `capture/apple-dark/`, `capture/live-audit-2026-11-25/`, `capture/compliance-audit/`, `capture/a11y-audit/` |

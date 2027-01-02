# Deployment and Go-Live Guide

This guide takes 19xbet365 from the repository to a public, single-region production deployment. The application ships as one Docker image: the Express API serves both `/api` and the built React SPA from the same origin.

> **Commercial position:** the deployable product implements the inward UPI QR deposit → play → Master Admin-approved bank withdrawal flow with an **INR (₹) wallet**. There is no player KYC step, email-verification gate or wagering requirement; admin approval is the only payment gate. Direct WhatsApp support is configurable (`supportWhatsapp` / `SUPPORT_WHATSAPP`) with email fallback. Licensed real-money operation still requires an operator-owned collection account/QR, a signed bank/UPI verification relay, jurisdiction licensing and legal/AML sign-off, and the remaining external prerequisites in [Production Readiness](PRODUCTION_READINESS.md). The shipped defaults intentionally contain no collection QR or UPI ID. See [Payments and Bonuses](PAYMENTS_AND_BONUSES.md).

## 1. What you need

| Item | Notes |
| --- | --- |
| Linux host | 2 vCPU / 2 GB RAM is enough for a small launch. Docker Engine 24+ with Compose v2. |
| Domain + DNS | Point an `A`/`AAAA` record (for example `play.example.com`) at the host. |
| TLS | Use the optional Caddy profile for automatic Let's Encrypt certificates, or terminate TLS at your cloud load balancer. |
| PostgreSQL 16 | Bundled as a compose service. For managed databases (Neon, RDS, Cloud SQL, DigitalOcean) set `DATABASE_URL` and remove/ignore the `db` service. Managed providers should require TLS (`?sslmode=require` or `DATABASE_SSL=verify`). |
| Firebase project | The player identity provider `xbet365-ab8fb` (or your own project via `VITE_FIREBASE_*` build args and `FIREBASE_PROJECT_ID`). Email/password only. |
| Secrets | Bootstrap admin password, database password, support email. Store them in your secret manager. |

## 2. Firebase console setup (required for player sign-up)

The SPA already contains the public Firebase web configuration for project `xbet365-ab8fb`. Before public traffic:

1. **Authentication → Sign-in method:** enable **Email/Password** only. Do not enable Google/social providers.
2. **Authentication → Settings → Authorized domains:** add the production hostname (for example `play.example.com`). Password-reset action links use this domain.
3. **Templates:** customise the password-reset email with the 19xbet365 brand and the production sender. The product does not send verification emails or require email verification for deposits, withdrawals or play.
4. **App Check / API key restrictions:** restrict the web API key to your production domains and enable App Check when you are ready to enforce it.
5. Staff accounts are created by Master Admin inside the control room with one-time passwords; they do not use Firebase.

Player sign-up, sign-in and password reset use Firebase Authentication. PostgreSQL remains the authority for balances, bets, rounds, payments and audit. Firestore is not used for money. `/api/auth/firebase` only auto-links an existing local account when the Firebase ID token has `email_verified === true`; otherwise it returns `409 account_exists_use_password`.

## 3. Configure the environment

```bash
cp .env.production.example .env.production
```

Edit `.env.production` and replace every placeholder. Minimum required values:

```dotenv
APP_ORIGIN=https://play.example.com
SITE_ADDRESS=play.example.com
POSTGRES_PASSWORD=<long random password>
BOOTSTRAP_ADMIN_EMAIL=owner@your-domain.example
BOOTSTRAP_ADMIN_PASSWORD=<unique password, 12+ characters with letters and digits>
SUPPORT_EMAIL=support@your-domain.example
SUPPORT_WHATSAPP=
```

Notes:

- `SUPPORT_WHATSAPP` is optional: international format digits including country code (8–15 digits, for example `919876543210`). Leave it blank to show email support only. Master Admin can also set the value later in **Admin → Settings → Platform identity** (`supportWhatsapp`). When set, Support/Help/account/footer surfaces show a direct `wa.me` link; otherwise they show the configured support email.

- `APP_ORIGIN` is required in production and must be `https://`. It powers the CSRF/origin allow-list.
- `TRUST_PROXY=1` matches one reverse proxy (Caddy or a cloud load balancer) in front of the app. If you expose the app port directly to the internet without a proxy, set `TRUST_PROXY=false` so clients cannot spoof `X-Forwarded-For` and evade IP limits.
- `BOOTSTRAP_ADMIN_PASSWORD` is only consumed while the `accounts` table is empty. After first boot you may remove it from `.env.production`; the bootstrap step is idempotent and never resets an existing admin.
- Compose builds `DATABASE_URL` from the `POSTGRES_*` values. URL-encode special characters in the password, or set an explicit `DATABASE_URL` in the compose override.
- Keep `PAYMENTS_LIVE_ENABLED=false` unless licensing, KYC/AML and legal sign-off are complete. Configure `QR_PAYMENT_WEBHOOK_SECRET` for signed QR verification, then sign in as Master Admin → **Configuration → Deposit QR & payment collection** and upload the legal entity's real collection QR image (`depositQrImageData`). Optionally set `DEPOSIT_UPI_ID` / `DEPOSIT_PAYEE_NAME` only if you want dynamic amount UPI QRs instead of an uploaded QR. Until a QR is uploaded the deposit page shows a collection-not-ready notice and Admin → Deposits warns that no QR is published.

Generate strong secrets:

```bash
openssl rand -base64 32   # database password
openssl rand -base64 24   # bootstrap admin password (also add digits)
```

## 4. Launch

With the bundled database and automatic HTTPS via Caddy:

```bash
docker compose --profile tls up -d --build
```

Or, when TLS is terminated by your cloud load balancer / reverse proxy:

```bash
docker compose up -d --build
```

What happens on first start:

1. `db` starts PostgreSQL 16 on a private network with a persistent volume.
2. `bootstrap` runs `db/bootstrap.js`: it creates the base schema and applies all versioned migrations, installs roles, the 59-game catalogue, 72 house sports events (13 sports incl. Kabaddi), promotions, tournaments, settings and content pages, and creates one **Master Admin** from `BOOTSTRAP_ADMIN_*`. No demo players or fixed QA passwords are created.
3. `app` starts only after bootstrap succeeds and serves the SPA and `/api` on `${APP_PORT}`.
4. `caddy` (TLS profile) obtains a certificate for `SITE_ADDRESS` and proxies HTTPS to `app:4000`.

Verify:

```bash
# Google Cloud Run reserves /healthz at its front end; /readyz and /api/health work everywhere.
curl -fsS https://play.example.com/readyz
curl -fsS https://play.example.com/api/health

SMOKE_BASE_URL=https://play.example.com \
SMOKE_ADMIN_EMAIL=owner@your-domain.example \
SMOKE_ADMIN_PASSWORD='<bootstrap password>' \
node scripts/production-smoke.mjs
```

The production smoke checks CSP/HSTS headers, health and readiness, the storefront bundle, cross-origin rejection, Master Admin sign-in, the control room API and the audit chain.

## 5. After first boot

1. Sign in at `https://play.example.com/#/login` with the bootstrap Master Admin.
2. Open **Admin → Configuration → Deposit QR & payment collection** and upload the legal entity's real UPI collection QR image (PNG/JPG/WebP), preview it and press Save. Review the other settings (support email, support WhatsApp number, limits, deposit mode) and **Admin → System** (audit chain, database, integrations).
3. Create staff through **Admin → Roles / Accounts → staff invitation**. Admin and Agent roles are scoped to their own branch; only Master Admin can issue staff credentials, change roles, review deposits/bank withdrawals, or edit platform settings.
4. Test a real player journey with a fresh email address: register → add money via QR deposit → play a game → place a sports bet → request a bank withdrawal → approve/pay it as Master Admin → check wallet/activity.
5. Confirm Firebase password-reset emails arrive from your production domain.

## 6. Updates and rollbacks

```bash
git pull --ff-only
docker compose build
docker compose up -d
```

- `bootstrap` runs on every deploy. Schema changes are additive versioned migrations in `backend/db/migrations/` and are serialized with a PostgreSQL advisory lock.
- Rolling back the image is safe only when the previous version tolerates the newer schema. Database migrations are forward-only; take a backup before deploying.
- Never publish `db:5432` to the internet. It is private to the compose network.

## 7. Backups and recovery

Run a nightly `pg_dump` and store it encrypted off-host. For example, as a host cron job:

```bash
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-xbet}" -d "${POSTGRES_DB:-astra_play}" -Fc \
  | gzip > /var/backups/19xbet365-$(date +%F).dump.gz
```

Restore drill (on a staging database first):

```bash
gunzip -c /var/backups/19xbet365-YYYY-MM-DD.dump.gz \
  | docker compose exec -T db pg_restore -U xbet -d astra_play --clean --if-exists
```

After a restore, run `docker compose run --rm app node db/audit.js` to confirm wallet reconciliation and the audit hash chain. Schedule `db/audit.js` (or the SQL equivalent) hourly and alert on any `pass: false`.

For managed PostgreSQL, enable automated backups and point-in-time recovery instead.

## 8. Security operations

Built in:

- Strict Content-Security-Policy on the SPA in production, HSTS (outside local rehearsal), `X-Content-Type-Options`, `Referrer-Policy`, frame-ancestor protection and hidden `X-Powered-By`.
- Origin validation on every state-changing `/api` request, in addition to `SameSite=Lax` HttpOnly session cookies. Production cookies are `Secure`.
- Durable sign-in lockout in PostgreSQL (8 failures per account or 50 per IP in 15 minutes), plus in-memory request rate limits.
- Append-only, hash-chained audit log and immutable settled rounds enforced by database triggers.
- Production refuses a loopback `DATABASE_URL` and non-HTTPS `APP_ORIGIN`, and the config validator fails fast with an explicit list of problems.
- `NODE_ENV=production` refuses to run the demo seed (`backend/db/seed.js`) and disables legacy password registration; player registration goes through Firebase.

Operational checklist:

- [ ] `PAYMENTS_LIVE_ENABLED=false` unless licensing, legal/AML and payment-rail sign-off are complete (the internal QR flow is controlled separately by `depositMode`; the signed verification relay uses `QR_PAYMENT_WEBHOOK_SECRET`).
- [ ] Upload the legal entity's real collection QR image in Master Admin → Configuration → Deposit QR & payment collection (`depositQrImageData`), or configure a legal-entity `depositUpiId` / `depositPayeeName` for dynamic QRs; never use a personal QR. Shipping defaults are blank.
- [ ] Store `QR_PAYMENT_WEBHOOK_SECRET` in Secret Manager and configure the bank/UPI notification relay to POST signed callbacks to `/api/deposits/qr/webhook`. Without a relay, Master Admin verifies every UTR + received amount in Deposit review.
- [ ] Bank payouts are manual transfers: Master Admin reviews masked bank details (reveal is audited), approves, transfers from the operator bank account and records the bank/UPI reference in **Admin → Bank withdrawals**. Admin approval is the only withdrawal gate; operator-side AML/sanctions checks are still required by law where applicable.
- [ ] Set `SUPPORT_WHATSAPP` / Admin `supportWhatsapp` to the operator's WhatsApp support number in international format (digits only) if direct WhatsApp support should be shown; otherwise verify the email fallback (`SUPPORT_EMAIL`).
- [ ] Secrets only in `.env.production` / secret manager; `.env*` is git-ignored.
- [ ] Database port not exposed; when using Caddy close port 4000 at the host firewall (Caddy reaches `app:4000` on the private compose network); backups encrypted and restore tested.
- [ ] Uptime monitor on `/readyz` and `/api/health`; alert on 5xx, 401/403 spikes and audit-chain failures.
- [ ] Log aggregation and alerting for `[api]` errors.
- [ ] Firebase production domain added and templates tested.
- [ ] Incident/withdrawal policy, responsible-gaming contacts and complaint handling reviewed for your jurisdiction.
- [ ] Independent penetration test and accessibility audit before material traffic.

Single-container rate limiting is in-process. For multi-replica deployments, put a shared limiter at the edge (WAF/CDN rate rules) or add Redis-backed limits before scaling horizontally.

## 9. Local production rehearsal

To validate the production image/config on a workstation without a public domain, use explicit override flags. They exist for rehearsal only:

```bash
NODE_ENV=production \
DATABASE_URL=postgres://postgres@127.0.0.1:5433/astra_play \
APP_ORIGIN=http://127.0.0.1:4000 \
SESSION_COOKIE_SECURE=false \
ALLOW_LOOPBACK_DATABASE=true \
ALLOW_LOCAL_ORIGIN=true \
ALLOW_INSECURE_COOKIE=true \
node --env-file-if-exists=.env backend/src/index.js
```

The server logs a prominent warning when any override is active. Never set these flags on the public deployment. `docs/` and the test scripts use local addresses for development only; the shipped application and container default to production rules.

## 10. Google Cloud Run reference deployment

The production deployment created on 19 December 2026 runs in Google Cloud project `xbet365-ab8fb` (us-central1):

| Component | Setting |
| --- | --- |
| Service | Cloud Run `xbet365` (latest revision `xbet365-00017-x8l`), URL **https://xbet365-yf3vte6pka-uc.a.run.app** (Cloud Run alias: `xbet365-1079337385097.us-central1.run.app`) |
| Image | `us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest` built by Cloud Build from this repository's `Dockerfile` |
| Database | Cloud SQL PostgreSQL 16 `astra-play-db` (`db-f1-micro`, Enterprise edition, 10 GB SSD, zonal, backups 03:00 UTC, 7 retained); database `astra_play`, user `xbet` |
| Secret Manager | `xbet-database-url` (socket DSN `postgres://xbet:***@localhost/astra_play?host=/cloudsql/xbet365-ab8fb:us-central1:astra-play-db`), `xbet-admin-password`, `xbet-internal-task-token`, `xbet-qr-webhook-secret` (HMAC secret for `POST /api/deposits/qr/webhook`, injected as `QR_PAYMENT_WEBHOOK_SECRET`), `xbet-bank-encryption-key` (AES-256-GCM key material for bank payout details and TOTP 2FA secrets at rest, injected as `BANK_DETAILS_ENCRYPTION_KEY`, required in production) |
| Runtime SA | `xbet365-run@xbet365-ab8fb.iam.gserviceaccount.com` with `roles/cloudsql.client`, `roles/secretmanager.secretAccessor` on those secrets, plus logging/metrics writers |
| Bootstrap | Cloud Run job `xbet365-bootstrap` (same image, `node db/bootstrap.js`) created the schema, migrations `002`-`012`, catalogue and Master Admin `admin@19xbet365.com`; job is idempotent, updates catalogue/content copy, preserves operator-configured setting values and adds/retires platform settings (`supportWhatsapp` added; `kycRequired=false`, `withdrawalWagerMultiplier=0` neutralized for history) |
| Scheduler | Cloud Scheduler `xbet365-maintenance`, every 2 minutes, POSTs `/api/internal/maintenance` with the `x-internal-task-token` header to settle simulated fixtures and refresh fantasy states |
| Firebase | Cloud Run hostnames added to Firebase Authentication → Authorized domains |
| Billing | Linked to billing account `01D320-7266D7-96E5A9`; Cloud SQL and Cloud Run charges apply |
| Domain restriction | `constraints/iam.allowedPolicyMemberDomains` has a project-level override (`allowAll`) so the Cloud Run service can grant `allUsers` invoker; remove/replace with a narrower policy if your organisation requires it |

Operational notes:

- No-KYC + WhatsApp support + copy cleanup release (2 Jan 2027): Cloud Run revision **`xbet365-00017-x8l`** serves commit `81e903a` (CI run `53275798781` green; Cloud Build `ddfaadd3-da23-4637-8cc1-7e6d805fc722`; bootstrap job `xbet365-bootstrap-6bsdp`). Removed player KYC/email-verification gates, the `/api/verification` and admin KYC routes/screens, and the 3× wagering requirement; Master Admin approval is the only withdrawal gate. Added `supportWhatsapp` (`SUPPORT_WHATSAPP`, master-only setting, validated 8–15 digits, `wa.me` links, email fallback) and rewrote user-facing copy across public, account, legal and admin screens. Public bootstrap and `/api/settings/public` omit retired `kycRequired` / `withdrawalWagerMultiplier` keys; bootstrap neutralized stored values (`false` / `0`). Production env unchanged except `SUPPORT_WHATSAPP` is not set (email fallback active; set it in Admin → Settings or via env). Verified live: production smoke **19/19**, production browser audit **26/26** (zero console/page errors, zero mobile overflow; `capture/live-2027-01-02/`). Full notes and local QA: `docs/NO_KYC_WHATSAPP_SUPPORT_2027-01-02.md`.
- Dark-first Apple-inspired release (1 Jan 2027): Cloud Run revision **`xbet365-00015-nnd`** serves the redesigned OLED-black storefront, games, Sportsbook 2.0, account, withdrawal and admin console from commit `99bc5ad` (CI run `53159878233` green; Cloud Build `8b8f0ab4-79b3-4e40-bdf4-096567725e50`; bootstrap job `xbet365-bootstrap-9x7kb` seeded the 22 house cricket fantasy players). `ws` was upgraded to 8.23.4, clearing the high-severity dependency advisory (backend/frontend `npm audit --omit=dev --audit-level=high` = 0). Production env adds `PG_POOL_MAX=6` to protect the `db-f1-micro` connection budget during single-instance rollouts. Legacy board backlog was normalized to **15 open = 4 live + 11 upcoming** with sport floors and **19X T20 Showdown** open on an upcoming cricket fixture. The 1 Jan 2027 flow (KYC/3× wagering) was superseded by the 2 Jan 2027 release above; visual system and board work remain. Verified live at that release: production smoke **17/17**, `production-browser-audit.mjs` **25/25** (`capture/live-2027-01-01/`). Full notes: `docs/APPLE_DARK_RELEASE_2027-01-01.md`.
- Sportsbook 2.0 + 59 originals + real tournaments + TOTP 2FA release (20 Dec 2026): Cloud Run revision **`xbet365-00013-sbs`** runs migrations `010_sportsbook_v2.sql`, `011_account_totp_2fa.sql` and `012_tournament_engine.sql` (applied by bootstrap execution `xbet365-bootstrap-7r5bb`, Cloud Build `c837e12c-ee57-41d1-93af-173b53a9fc5c`, CI run `50639678998` green). Adds 13 sports / 72 house events incl. Kabaddi; football 10 market families / 37 selections + multi-sport 1X2/DC/DNB/Total with live moving prices and hidden impossible live outcomes; single/accumulator/multiple-singles/system bets with void-leg repricing; live cash-out quotes + `bet_cashout` settlement; `/event/:id` match centre with 19X tracker/timeline; 59 playable originals (Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down); real tournament leaderboards with automatic top-five prize settlement; TOTP authenticator 2FA (encrypted secrets, hashed recovery codes, login challenges for local + Firebase flows); homepage hero carousel, quick-game strip, expanded mega menu and mobile bottom navigation. Verified live: production smoke **17/17** (59 games, 13 sports, Kabaddi, 10 market groups, match centre API, computed tournaments, audit chain intact), production browser audit **25/25** (hero carousel/quick games, football market panel, match centre, admin QR upload control, zero console errors/mobile overflow), `live-feed-smoke.mjs` **29/29**; local: `sportsbook-v2-smoke.mjs` **42/42**, `sportsbook-v2-ui-qa.mjs` **25/25**, `all-games-play-ui-qa.mjs` **59/59**, `card-games-ui-qa.mjs` **14/14**, `tournaments-smoke.mjs` **11/11**, `two-factor-smoke.mjs` **22/22**, `two-factor-ui-qa.mjs` **10/10**, `live-user-audit.mjs` **63/63**, `platform-controls-smoke.mjs` **63/63**, `qr-upload-journey-smoke.mjs` **20/20**, `a11y-smoke.mjs` **28–29/28–29** clean, `responsive-game-audit.mjs` **258/258**, `audit:db` pass (11 migrations), npm audit 0 vulnerabilities. Live settings verified: `depositUpiId=""`, `depositQrImageData=""`, `licenseStatus="Play responsibly · 18+"` (collection QR intentionally blank awaiting operator upload).
- Admin collection QR upload + INR wallet presentation release (20 Dec 2026): Cloud Run revision **`xbet365-00012-ttd`** runs migration `009_admin_payment_qr_upload.sql` (applied by bootstrap execution `xbet365-bootstrap-5cpqb`). Master Admin → **Configuration → Deposit QR & payment collection** uploads the real collection QR image (`depositQrImageData`, PNG/JPG/WebP preview/save, audited); every deposit order displays that uploaded QR, with `depositQrImageUrl` and dynamic `depositUpiId` QRs as fallbacks; missing configuration fails closed (`503 qr_not_configured`). Wallet presentation is now INR (₹) across player, game and admin surfaces; remaining `coin` strings are brand/artwork names only. Live settings were cleaned through the audited admin API: `depositUpiId=""`, `depositQrImageData=""`, `licenseStatus="Play responsibly · 18+"`, updated `depositInstructions`; the live collection QR is intentionally blank until the operator uploads the legal entity's real QR. Verified live: production smoke **14/14** (collection awaiting admin QR upload, webhook on), `production-browser-audit.mjs` **20/20** (incl. admin QR upload control), `live-feed-smoke.mjs` **29/29**; local: `qr-upload-journey-smoke.mjs` **20/20** (admin upload → player QR → UTR → verify → wallet `₹500` → Dice Roll settled; screenshots `capture/qr-upload-journey/`), `all-games-play-ui-qa.mjs` **55/55** games played and settled via browser UI (`capture/all-games-play/report.json`), `live-user-audit.mjs` **63/63**, `platform-controls-smoke.mjs` **63/63**, `a11y-smoke.mjs` **26/26**.
- Live feed, cricket match centre and QA rework release (20 Dec 2026): Cloud Run revision **`xbet365-00011-zhj`** runs migrations `006_live_feed_and_financial_controls.sql`, `007_account_controls_and_reconciliation.sql` and `008_bank_details_encryption.sql`; the bootstrap job `xbet365-bootstrap-qmwxc` applied them and synced catalogue/content copy (job env `DEPOSIT_MODE=qr`). Secret Manager `xbet-bank-encryption-key` is mounted as `BANK_DETAILS_ENCRYPTION_KEY`. Real live sports/cricket scores, scorecards, squads and ball-by-ball commentary are synced server-side from the ESPN public feed into `matches` (`source='espn'`, `is_demo=false`) and shown on `/live` and `/live/:id`; real-feed matches are excluded from demo betting/settlement/fantasy and carry no odds. Admin controls for maintenance mode, registrations, max game stake, responsible session/reality checks and retention are enforced server-side; token adjustments require Master Admin; bank details are encrypted at rest, masked by default and revealed only with an audited reason; dependency audits report 0 vulnerabilities. Revision `xbet365-00011-zhj` additionally throttles lazy `GET /api/live` upstream syncs to at most one sweep per 90s with a 15s timeout and one retry so worker/scheduler/request triggers do not stack; verified live: production smoke **14/14**, `live-feed-smoke.mjs` **29/29**, `production-browser-audit.mjs` **18/18**, internal maintenance retention/live sync healthy with zero sync errors (see `capture/live-2026-12-20/`). Full rework status is in `docs/PRODUCTION_QA_REWORK_2026-12-20.md`.
- Cloud Run reserves `/healthz` at the front end (it returns Google's 404 before reaching the app). Use `/readyz` or `/api/health` for health checks on Cloud Run; the container `HEALTHCHECK` remains `/healthz` for Docker/Compose hosts.
- The settlement worker runs every 60 seconds while a Cloud Run instance is active. `GET /api/bootstrap` also runs a throttled settlement cycle, and the scheduler job covers idle periods, so simulated fixtures progress without dedicated always-on instances.
- `--min-instances=0 --max-instances=1` keeps costs bounded for the initial launch. Raise `max-instances` before a large campaign; size the Cloud SQL tier and connection limits accordingly.
- A custom domain can be mapped later with `gcloud run domain-mappings create --service xbet365 --domain play.example.com --region us-central1`, followed by updating `APP_ORIGIN`, adding the domain to Firebase Authorized domains, and redeploying.
- To publish a new build: `gcloud builds submit --tag us-central1-docker.pkg.dev/xbet365-ab8fb/xbet365/app:latest .` then repeat the `gcloud run deploy` command (or use `gcloud run deploy xbet365 --source .`). Re-run the `xbet365-bootstrap` job after schema migrations. The Cloud Run deploy must include `--set-secrets=DATABASE_URL=xbet-database-url:latest,INTERNAL_TASK_TOKEN=xbet-internal-task-token:latest,QR_PAYMENT_WEBHOOK_SECRET=xbet-qr-webhook-secret:latest,BANK_DETAILS_ENCRYPTION_KEY=xbet-bank-encryption-key:latest`. Latest deploy env: `NODE_ENV=production,HOST=0.0.0.0,APP_ORIGIN=https://xbet365-yf3vte6pka-uc.a.run.app,SUPPORT_EMAIL=support@19xbet365.com,FIREBASE_PROJECT_ID=xbet365-ab8fb,PAYMENTS_LIVE_ENABLED=false,DEPOSIT_MODE=qr,WITHDRAWALS_ENABLED=true,TRUST_PROXY=1,DEMO_SETTLEMENT_INTERVAL_MS=60000,LIVE_FEED_SYNC_MS=90000,PG_POOL_MAX=6` (optionally `SUPPORT_WHATSAPP=<digits>`).
- Signed QR webhook test on a deployment (never leaves data): an unsigned POST to `/api/deposits/qr/webhook` must return `401 invalid_signature`; an unsigned request when the secret is not configured returns `503 verification_not_configured`.
- Internal QR flow settings are edited in Master Admin → Configuration: `depositMode=qr`, `depositQrImageData` (uploaded collection QR — preferred), optional `depositUpiId`, `depositPayeeName`, `depositQrImageUrl`, `depositQrExpiryMinutes`, `depositInstructions`, `supportWhatsapp`. When `depositQrImageData` is set, every deposit order displays that uploaded QR; when it is blank and no UPI ID/QR URL is set, order creation fails closed with `qr_not_configured`. `kycRequired` and `withdrawalWagerMultiplier` are retired settings: hidden from admin/public settings and no longer gate withdrawals.
- The bootstrap admin password is generated once and stored in Secret Manager; retrieve it with `gcloud secrets versions access latest --secret=xbet-admin-password --project=xbet365-ab8fb`. Change it from Account → Security after first sign-in.
- Blackjack + multi-market sportsbook release (20 Dec 2026): Cloud Run revision **`xbet365-00009-9kk`** runs migration `005_sports_markets.sql`; Blackjack Azure supports hit, stand, double down and split (up to 4 hands, split aces one card, natural 3:2); football fixtures expose Double Chance, Total Goals 2.5 and BTTS with derived demo odds and market-aware settlement; the settlement worker replenishes the demo board to 12 open fixtures (4 live + 8 upcoming) when it runs low. GitHub Actions CI run #11 for `3edbe30` passed (verify includes `sports-markets-smoke.mjs` and `fixture-rollover-smoke.mjs`; image build passed); production smoke **14/14**; live browser pass verified expanded football markets at 1440/390, updated Blackjack rules/How-to-play and zero console errors/overflow (`capture/live-2026-12-19/live-sports-markets-*.jpeg`, `live-blackjack-1440.jpeg`).
- Internal QR money-flow release (19 Dec 2026): Cloud Run revision **`xbet365-00006-rx9`** runs migration `004`; Secret Manager `xbet-qr-webhook-secret` is mounted as `QR_PAYMENT_WEBHOOK_SECRET`; the `xbet365-bootstrap` job applied migration `004` and synced the content/catalogue copy. Live settings were updated to `depositMode=qr`, `depositInstructions` (QR + UTR verification text), `licenseStatus=Operator-configured QR token platform`; `depositUpiId=19xbet365@upi`, `depositPayeeName=19xbet365`, `depositQrExpiryMinutes=20`, `withdrawalWagerMultiplier=3` are active. **Replace `depositUpiId` with the legal entity's real collection UPI ID in Master Admin → Configuration before accepting live payments.** Verified live: production smoke **14/14**, unsigned webhook `401 invalid_signature`, browser QR generation/cancel, Deposit/Withdraw mobile overflow 0, Admin QR deposit review with auto-verification indicator, KYC & withdrawals page, and Configuration QR/wagering fields.

## 11. Known external dependencies

These cannot be completed by code alone and remain required for a real-money licence:

- Jurisdiction-specific gambling licence and legal review of terms/privacy/responsible-gaming content; AML/sanctions/source-of-funds obligations remain the operator's responsibility even though the product has no player KYC gate.
- PSP merchant account with signed webhooks, payout rails and reconciliation.
- An operator-owned collection account/QR and signed bank/UPI notification relay.
- Certified game-provider contracts if third-party/live-dealer content is claimed; the current 59 titles are 19X Originals.
- Real live scores/commentary use the ESPN public API with attribution and are information-only (no betting odds); commercial reliance/terms review and a licensed real-time betting odds/data feed are still required for a real-money sportsbook. External notification relay, legal licensing, staff MFA/dual control, monitoring/DR and independent RTP certification remain open.
- Transactional email/SMS for non-Firebase (staff) recovery flows and 2FA provisioning.

The product today implements the complete inward UPI QR deposit → play → Master Admin-approved bank withdrawal journey in INR, with an admin-uploaded collection QR and honest player-facing disclosures. Player KYC/email-verification gates and the 3× wagering requirement were removed on 2 January 2027; admin approval is the only payment gate. Do not accept real funds until the operator uploads the legal entity's own collection QR, connects a signed payment relay and completes the compliance checklist in [Production Readiness](PRODUCTION_READINESS.md).

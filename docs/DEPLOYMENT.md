# Deployment and Go-Live Guide

This guide takes 19xbet365 from the repository to a public, single-region production deployment. The application ships as one Docker image: the Express API serves both `/api` and the built React SPA from the same origin.

> **Commercial position:** the deployable product is a **coin-only entertainment platform**. Real-money deposits, withdrawals and wagering remain hard-gated. Enabling them requires licensing, KYC/AML, a merchant/PSP account, reconciliation and legal sign-off. See [Payments and Bonuses](PAYMENTS_AND_BONUSES.md) and [Production Readiness](PRODUCTION_READINESS.md).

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
2. **Authentication → Settings → Authorized domains:** add the production hostname (for example `play.example.com`). Verification and reset action links use this domain.
3. **Templates:** customise the verification and password-reset emails with the 19xbet365 brand and the production sender.
4. **App Check / API key restrictions:** restrict the web API key to your production domains and enable App Check when you are ready to enforce it.
5. Staff accounts are created by Master Admin inside the control room with one-time passwords; they do not use Firebase.

Player sign-up, sign-in, email verification and password reset use Firebase Authentication. PostgreSQL remains the authority for balances, bets, rounds, payments and audit. Firestore is not used for money.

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
```

Notes:

- `APP_ORIGIN` is required in production and must be `https://`. It powers the CSRF/origin allow-list.
- `TRUST_PROXY=1` matches one reverse proxy (Caddy or a cloud load balancer) in front of the app. If you expose the app port directly to the internet without a proxy, set `TRUST_PROXY=false` so clients cannot spoof `X-Forwarded-For` and evade IP limits.
- `BOOTSTRAP_ADMIN_PASSWORD` is only consumed while the `accounts` table is empty. After first boot you may remove it from `.env.production`; the bootstrap step is idempotent and never resets an existing admin.
- Compose builds `DATABASE_URL` from the `POSTGRES_*` values. URL-encode special characters in the password, or set an explicit `DATABASE_URL` in the compose override.
- Keep `PAYMENTS_LIVE_ENABLED=false` for a coin-only launch.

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
2. `bootstrap` runs `db/bootstrap.js`: it creates the base schema and applies all versioned migrations, installs roles, the 55-game catalogue, 42 simulated fixtures, promotions, tournaments, settings and content pages, and creates one **Master Admin** from `BOOTSTRAP_ADMIN_*`. No demo players or fixed QA passwords are created.
3. `app` starts only after bootstrap succeeds and serves the SPA and `/api` on `${APP_PORT}`.
4. `caddy` (TLS profile) obtains a certificate for `SITE_ADDRESS` and proxies HTTPS to `app:4000`.

Verify:

```bash
curl -fsS https://play.example.com/healthz
curl -fsS https://play.example.com/readyz

SMOKE_BASE_URL=https://play.example.com \
SMOKE_ADMIN_EMAIL=owner@your-domain.example \
SMOKE_ADMIN_PASSWORD='<bootstrap password>' \
node scripts/production-smoke.mjs
```

The production smoke checks CSP/HSTS headers, health and readiness, the storefront bundle, cross-origin rejection, Master Admin sign-in, the control room API and the audit chain.

## 5. After first boot

1. Sign in at `https://play.example.com/#/login` with the bootstrap Master Admin.
2. Review **Admin → Settings** (support email, limits, deposit mode) and **Admin → System** (audit chain, database, integrations).
3. Create staff through **Admin → Roles / Accounts → staff invitation**. Admin and Agent roles are scoped to their own branch; only Master Admin can issue staff credentials, change roles, review deposits/KYC/withdrawals, or edit platform settings.
4. Test a real player journey with a fresh email address: register → verify email → play a game → place a sports bet → check wallet/activity.
5. Confirm Firebase verification and reset emails arrive from your production domain.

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

- [ ] `PAYMENTS_LIVE_ENABLED=false` unless licensing, KYC/AML, PSP and legal sign-off are complete.
- [ ] Secrets only in `.env.production` / secret manager; `.env*` is git-ignored.
- [ ] Database port not exposed; when using Caddy close port 4000 at the host firewall (Caddy reaches `app:4000` on the private compose network); backups encrypted and restore tested.
- [ ] Uptime monitor on `/healthz` and `/readyz`; alert on 5xx, 401/403 spikes and audit-chain failures.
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

## 10. Known external dependencies

These cannot be completed by code alone and remain required for a real-money licence:

- Jurisdiction-specific gambling licence and legal review of terms/privacy/responsible-gaming content.
- PSP merchant account with signed webhooks, payout rails and reconciliation.
- KYC/AML provider with document encryption, liveness, sanctions/PEP screening and geo eligibility.
- Certified game-provider contracts if third-party/live-dealer content is claimed; the current 55 titles are 19X Originals.
- Authorised live sports data feed for multi-market/live sportsbook expansion.
- Transactional email/SMS for non-Firebase (staff) recovery flows and 2FA provisioning.

The public product today is a fully working coin platform. Do not enable real money until the compliance checklist in [Production Readiness](PRODUCTION_READINESS.md) is signed off.

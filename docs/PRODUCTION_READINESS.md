# Production Readiness

**Status: LIVE on Google Cloud Run (revision `xbet365-00017-x8l`, 2 Jan 2027) at https://xbet365-yf3vte6pka-uc.a.run.app with an INR (₹) wallet, admin-uploaded UPI collection QR, 1:1 verified deposit credit and Master Admin approved bank withdrawals (no player KYC/email-verification gate or 3× wagering requirement), configurable WhatsApp/email support, dark-first UI — plus Sportsbook 2.0 (multi-market, system bets, cash out, match centre), 59 playable originals, real tournaments and TOTP 2FA.**
The product flow is implemented end-to-end and tested in API and browser QA. Operators remain responsible for licensing, AML/sanctions, tax and payment compliance in the jurisdictions they serve; the shipped collection QR is intentionally blank until the operator uploads the legal entity's real QR in **Configuration → Deposit QR & payment collection**, and no card/PSP checkout or automated bank payout API is connected. Direct WhatsApp support is configured via `supportWhatsapp` / `SUPPORT_WHATSAPP`; when blank, support surfaces show the configured email. The deployment runbook is in [`DEPLOYMENT.md`](DEPLOYMENT.md); money-flow details are in [`PAYMENTS_AND_BONUSES.md`](PAYMENTS_AND_BONUSES.md) and the 2 Jan 2027 release notes are in [`NO_KYC_WHATSAPP_SUPPORT_2027-01-02.md`](NO_KYC_WHATSAPP_SUPPORT_2027-01-02.md).

## Acceptance checklist

| Criterion | Status | Evidence / note |
| --- | --- | --- |
| Reference sections documented | PASS | `REFERENCE_PRODUCT_ANALYSIS.md` |
| Approved product sections implemented | PARTIAL | Public, player, games, support, admin, Sportsbook 2.0, tournaments and 2FA complete in code; licensed third-party provider/live-dealer/streaming, localisation and real-money rails remain external |
| Supplied font used consistently | PASS | local Roboto + Roboto Condensed, `fonts.css`, theme tokens |
| Design system consistent | PASS | dark-first `apple-dark.css` theme plus shared tokens/components; `_dark-audit.mjs` 0 errors |
| Enabled buttons function | PASS | tested journeys; provider/locked controls clear |
| Device layouts tested | PASS (widths) | 320–2560, 0 overflow; physical devices not tested |
| Game interfaces function | PASS | 59 server-authoritative 19X Originals. 45 rule-driven engines calibrated in `shared/game-rules.json` (18 distinct slots, 3 race + 3 match virtual sports, 7 tables/wheels, 6 instant/scratch, 2 bingo, 2 TV, Toto, Lotto, 2 fishing) + 14 dedicated originals (incl. Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down); `game-math-audit`, 59/59 API and 59/59 browser playthrough (`all-games-play-ui-qa.mjs`), 258-check responsive audit, `card-games-ui-qa.mjs` 14/14 |
| 19X Sports settlement + Sportsbook 2.0 | PASS | 13 sports / 72 house events incl. Kabaddi. Football 10 market families / 37 selections (1X2, Double Chance, DNB, Totals 1.5/2.5/3.5, BTTS, Team Totals, Odd/Even, Correct Score 15), multi-sport 1X2/DC/DNB/Total. Live prices move with score/clock and impossible outcomes are hidden. Single, accumulator, multiple singles and 2/3… system tickets; DNB void-leg repricing; live cash-out quotes with `bet_cashout` ledger settlement and double-settle protection; `/event/:id` match centre with 19X tracker stats/timeline. Verified by `sportsbook-v2-smoke.mjs` **42/42**, `sportsbook-v2-ui-qa.mjs` **25/25**, `settlement-smoke.mjs`, `sports-markets-smoke.mjs`, `fixture-rollover-smoke.mjs` |
| Internal QR deposit flow | PASS | Master Admin uploads the real collection QR image (`depositQrImageData`, PNG/JPG/WebP preview/save, audited); every deposit order shows the uploaded QR; fallback UPI ID / QR URL / dynamic QR; UTR submission, HMAC-signed auto-verification webhook (idempotent, amount/UTR checks) and Master Admin UTR + received-amount verification; 1:1 INR credit, ledger/notification/audit; new accounts start empty; no email-verification gate; `deposit-smoke.mjs` pass, `qr-upload-journey-smoke.mjs` **pass** (admin upload → player QR → UTR → verify → wallet → game), `live-user-audit.mjs` **60/60** |
| Fantasy contests | PASS (sandbox) | Salary-cap lineup builder, transactional entries, scoring, settlement, cancel/refund, admin controls; `fantasy-smoke.mjs` |
| KYC flow | REMOVED | Player KYC screens, gates and `/api/verification` / `/api/admin/compliance/kyc*` routes removed on 2 Jan 2027 (404). Legacy tables/columns remain for history only; operator-side AML/sanctions obligations remain external. |
| Withdrawal flow | PASS (bank transfer, admin approval only) | No KYC, email-verification or wagering gate. Full bank details (holder, bank, account number + confirmation, IFSC, optional UPI), wallet debit on request, Master Admin sees masked details with audited reveal, approve/reject refund/mark paid with bank reference; player history masked; `deposit-smoke.mjs`, `live-user-audit.mjs`, `compliance-ui-audit.mjs` |
| Support and contact | PASS | Public `/support` with direct WhatsApp link (`wa.me`, encoded message) when `supportWhatsapp` / `SUPPORT_WHATSAPP` is configured, email fallback otherwise; master-only validated setting (8–15 digits, invalid 400, non-master 403); signed-in ticket list/thread/reply; Help, account, menu and footer links; feature check **17/17** |
| Player workflows E2E | PASS | registration, login, bet, wallet, games, support/help |
| Master Admin workflows | PASS | dashboard, revenue/risk, accounts, credit, roles, content, settings, support, transfers, audit, health |
| Scoped Admin revenue access | PASS | `/admin/revenue` scoped to actor branch; 403 for players |
| Sports risk caps | PASS | Master-only `maxSportsStake`/`maxSportsPayout`; server-enforced and audited; `risk-smoke.mjs` |
| Delegated Admin workflows | PASS | scope/permission tests in `security-smoke.mjs` |
| Network isolation | PASS | agent sees 9 accounts, no master/other admin |
| Database integrity | PASS | append-only wallet ledger, unique business references, immutable settled records, cycle/lineup/prize checks, `wallet_reconciliation`; `db:audit` |
| Auth/authorization | PASS | existing session/RBAC plus server-verified Firebase identity exchange; unverified Firebase email gets `409 account_exists_use_password` instead of linking to an existing account; **TOTP authenticator 2FA** (encrypted secret, QR setup, 8 hashed single-use recovery codes, hashed 10-minute login challenge, 5 attempts, local + Firebase challenge flow, disable flow, audits) verified by `two-factor-smoke.mjs` **22/22** and `two-factor-ui-qa.mjs` **10/10** |
| Firebase player identity | PASS | email/password sign-up/sign-in, server session exchange, session restoration, empty starting wallet (deposit-first prompt), no verification banner/email gate, `emailVerified` omitted from account payloads; `firebase-smoke.mjs` / `firebase-ui-smoke.mjs` |
| Security tests | PASS with findings | `SECURITY_TEST_REPORT.md` |
| Production build | PASS | `tsc --noEmit && vite build`; dependency audit 0 vulnerabilities (backend/frontend) |
| Performance | PARTIAL | ~320 KB / **96.96 KB gzip** initial JS with route-level lazy loading; Firebase loaded lazily; no load test; illustrated SVG covers add no image payloads |
| Critical defects | NONE KNOWN | recent bug fixes covered in E2E report |
| Restricted functionality disabled | PASS | money locked; no certified provider session claimed |
| No local/demo runtime fallback | PASS | demo/preview bundle removed; SPA fails closed; API requires `DATABASE_URL`; production refuses loopback DB, non-HTTPS origin and insecure cookies |
| Production configuration guardrails | PASS | `backend/src/config.js` fail-fast validation; production-mode server boot and smoke passed 12/12 |
| Security headers and transport | PASS | strict CSP, HSTS (non-rehearsal), frame protection, referrer policy, hidden `X-Powered-By`; `scripts/production-smoke.mjs` |
| CSRF/origin protection | PASS | origin allow-list on every state-changing `/api` request + SameSite cookies + HTTPS-only production origins |
| Durable sign-in protection | PASS | PostgreSQL-backed lockout (8/account, 50/IP per 15 min) + in-memory request limits |
| Production bootstrap | PASS | idempotent `db/bootstrap.js`; schema + migrations + catalogue + one Master Admin; no demo players or fixed passwords; demo seed refused when `NODE_ENV=production` |
| Production image and CI | PASS (authored) | multi-stage non-root Dockerfile, compose + Caddy TLS profile, GitHub Actions API/flows/audit pipeline. Docker build not executed in this workspace (no daemon); run `docker compose up --build` on the host |
| Live hosting | LIVE | Google Cloud Run `xbet365` (us-central1, latest revision `xbet365-00017-x8l`; migrations `002`–`012`) + Cloud SQL PostgreSQL 16 + Secret Manager (`xbet-database-url`, `xbet-admin-password`, `xbet-internal-task-token`, `xbet-qr-webhook-secret`, `xbet-bank-encryption-key`); production smoke **19/19**, production browser audit **26/26** (ESPN live feed/cricket match centre, hero carousel/quick games, Kabaddi + Sportsbook 2.0 football markets, match centre, public `/support` contact page, Admin collection QR upload control, `supportWhatsapp` setting, retired wager key hidden, INR/QR copy, reconciliation log, mobile bottom nav, zero console errors/overflow; `capture/live-2027-01-02/`); live collection QR is blank awaiting operator upload of the legal entity's real QR; support WhatsApp is blank so email fallback is active |
| Live Firebase configuration | PARTIAL | Cloud Run hostnames added to Firebase Authorized domains; email templates/API key restrictions/App Check still to verify in Firebase console |
| Live scheduled maintenance | LIVE | Cloud Scheduler `*/2 * * * *` → `/api/internal/maintenance` (200 in Cloud Run logs); lazy settlement fallback on `/api/bootstrap` |
| CI/CD pipeline | GREEN | GitHub Actions run **`53275798781`** for commit `81e903a` passed verify (frontend build, dependency audit 0 high/critical, game-math-audit for 59 games, migrations `002`–`012` on empty DB applied twice, seed, API/game/special/security/settlement/sports-markets/rollover/sportsbook-v2/tournaments/two-factor/referral/deposit/fantasy/account-lifecycle smokes, DB audit) and production image build; Cloud Build `ddfaadd3-da23-4637-8cc1-7e6d805fc722`, bootstrap execution `xbet365-bootstrap-6bsdp` neutralized retired KYC/wager settings and refreshed content/promotions, Cloud Run revision `xbet365-00017-x8l` deployed |
| Legal/licensing satisfied | FAIL / BLOCKED | no licence; operator must upload real collection QR and complete AML/sanctions/payment/legal prerequisites before accepting real funds (the product itself has no player KYC gate) |

## Go/no-go by capability

| Capability | Decision |
| --- | --- |
| Public launch (admin-uploaded UPI QR deposits + INR wallet + admin-approved bank withdrawals) | **GO** in code; operator must upload the real collection QR (`depositQrImageData`) or set a legal-entity `depositUpiId`, configure the `QR_PAYMENT_WEBHOOK_SECRET` relay, and complete licensing/AML/legal review |
| Player account + INR wallet | **GO** (with deploy-time TLS and security checklist) |
| Firebase player authentication | **GO** for player identity; PostgreSQL remains the wallet authority. Add authorized domains and App Check before public traffic. No email-verification gate; unverified tokens cannot link to existing local accounts. |
| 19X Originals | **GO** for demo; all 59 catalogue titles playable; independent certification not done |
| 19X Sports book (markets, systems, cash out, match centre) | **GO** for house events; results are server-generated by the 19X model and labelled as 19X Sports; real-feed odds/streaming remain provider-blocked |
| Internal QR deposits (signed auto-verification + Master Admin verification) | **GO** in product; upload the entity's own collection QR (or set a legal-entity `depositUpiId`) before accepting funds; reconcile `qr_payment_events` daily |
| Fantasy contests | **GO** for sandbox coins; **NO-GO** for paid contests until legal review, real player data and scoring provider |
| Manual KYC review | **REMOVED** from the product on 2 Jan 2027; operator-side AML/sanctions checks remain a legal prerequisite outside the app |
| Tournaments (real standings + automatic top-five prize settlement) | **GO** in product; verified `tournaments-smoke.mjs` **11/11**; idempotent ledger/notification/audit payout when `ends_at` passes |
| Bank withdrawals (Master Admin approval + manual bank transfer) | **GO** in product; Master Admin must transfer from the operator bank account and record the bank/UPI reference. No player KYC, email-verification or wagering gate; admin approval is the only payment gate |
| Support (WhatsApp/email + tickets) | **GO**; public `/support`, direct `wa.me` links when `supportWhatsapp` is set, email fallback when blank, signed-in ticket threads |
| Provider/live dealer | **NO-GO** until contracts/certification/session adapter; not claimed |
| Sports market expansion | **GO (house events)** for 13 sports, football 10 market families/37 selections, other-sport 1X2/DC/DNB/Total, single/acca/multiple singles/system bets, live price movement, match centre and cash out; **NO-GO** for real-feed pricing/streaming until a licensed sportsbook data contract exists |
| Regulated real-money operation | **NO-GO** until jurisdiction licensing, operator-side AML/sanctions procedures, legal sign-off, bank/UPI relay contract and reconciliation SOP are complete |
| Production internet exposure | **CONDITIONAL** — TLS, CSP, CSRF, distributed rate limit, backups, monitoring, external pen test first |

## Required before production exposure

Done in code (verified by production-mode smoke):

- [x] Strict CSP, HSTS (outside local rehearsal), frame/referrer protections and hidden server fingerprint.
- [x] Origin allow-list on state-changing API requests; secure, HttpOnly, SameSite session cookies in production.
- [x] Production config validation: required `DATABASE_URL`, refusal of loopback DB/non-HTTPS origin/insecure cookie defaults.
- [x] Durable PostgreSQL-backed sign-in lockout and in-memory request rate limits.
- [x] Production bootstrap with one environment-provisioned Master Admin; development seed refused in production; legacy registration disabled.
- [x] No local/demo/preview browser fallback; API-only SPA.
- [x] Container image, Compose stack with bundled PostgreSQL and optional Caddy TLS, CI pipeline, deployment runbook.

Still required before real public traffic (operational / external):

1. **Hosting:** deploy the image to a reachable host with domain + TLS (see `DEPLOYMENT.md`); configure managed PostgreSQL, backups/PITR and a restore drill.
2. **Central secrets and restricted DB role:** move `.env.production` into a secret manager; do not run the app as the database superuser/owner where a managed provider allows a least-privilege role.
3. **Firebase console:** add the production hostname to Authorized domains, customise the password-reset template, restrict the web API key and enable App Check.
4. **Email/SMS provider:** transactional delivery for staff password recovery and future 2FA; players use Firebase emails.
5. **MFA optional hardening:** TOTP authenticator 2FA is implemented for players/staff (optional self-service); enforce mandatory 2FA policy for staff and add WebAuthn/passkeys or SMS fallback if required by policy.
6. **Monitoring:** uptime checks on `/readyz` and `/api/health` (Cloud Run reserves `/healthz`), log aggregation, error tracking, audit-chain alerting and wallet reconciliation alerts.
7. **Load/performance test** and bundle budget; shared edge rate limiting/Redis if running multiple replicas.
8. **Independent WCAG 2.2 AA audit** and external penetration test before material traffic.
9. **Legal review** of terms, privacy, responsible-gaming and jurisdiction eligibility.
10. **Real-money activation only after:** legal/licensing sign-off, a bank/UPI notification relay wired to the signed `/api/deposits/qr/webhook` (or a documented Master Admin statement-verification SOP), reconciliation, operator-side AML/sanctions procedures and tax review. Keep `PAYMENTS_LIVE_ENABLED=false` until those are signed off. Configure `SUPPORT_WHATSAPP` if WhatsApp support should be shown.
11. **Licensed odds/streaming feed:** our multi-market engine prices 19X house events; a licensed sports data/odds and streaming contract is required before claiming real-feed betting parity.
12. **Provider adapter/certification and localisation:** certified third-party/live-dealer contracts plus translation catalogues/locale persistence if those parts of the reference are claimed.

> The production image was built by GitHub Actions (Docker job, green) and by Google Cloud Build, then deployed to Cloud Run. `docker compose up` itself was not executed in this workspace because no local Docker daemon was available; the Compose file was validated with `docker compose config` and the image/deployment was exercised on Cloud Run instead.

## Metrics and SLO recommendations

- API p95 latency `< 250 ms` for read routes, `< 600 ms` for transactional play routes.
- Error rate `< 0.5%` excluding validation.
- Availability target `99.9%` for public/API.
- Zero unauthorized cross-scope data returned; alert on repeated 401/403 spikes.
- Audit chain verification every hour; alarm on broken links.
- Wallet reconciliation job must confirm ledger sums vs account balances.

## Sign-off

- Product engineering: implemented foundation.
- QA: manual + smoke + responsive/security evidence in docs.
- Security: unresolved medium findings documented above.
- Legal/licensing: not approved for real-money operations.
- Provider integrations: not configured.

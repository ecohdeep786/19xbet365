# API Specification

Base URL: same-origin `/api` (in production, `https://<your-domain>/api`). Dev only: the Vite proxy points at the API target configured by `VITE_API_PROXY_TARGET`.
Authentication: HttpOnly, SameSite=Lax cookie `xbet_session` (Secure in production), established by login/Firebase exchange.
CSRF: state-changing requests carrying an `Origin`/`Referer` must match `APP_ORIGIN` or the serving host; a mismatch returns `403 origin_not_allowed`.
Content type: `application/json` except static assets.
Errors: `{ "error": "code", "message": "human-readable" }`.

Root health probes (outside `/api`, not rate limited): `GET /healthz` → `{status:"ok"}` (self-hosted/container liveness; note Google Cloud Run reserves `/healthz` at its front end), `GET /readyz` → `{status:"ready",db}` or `503`, and `GET /api/health` → `{status:"ok",db,uptime,version}` (works on every target, including Cloud Run).

## Public

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | none | DB latency, server time, version |
| GET | `/bootstrap` | optional | sports (open simulated fixture counts), simulated matches, games, promotions, tournaments, settings, `maintenanceMode`, `registrationsEnabled`, help articles, announcements |
| GET | `/matches?sport=&live=&status=&search=&source=` | none | simulated fixture catalogue by default; `source=espn` returns real live-feed matches (no odds); `source=all` returns both |
| GET | `/live` | none | real live sports feed (ESPN): `source`, `attribution`, `updatedAt`, `stale`, `available`, `total`, `liveCount`, `lastSync`, `matches[]` with `feed` metadata; syncs lazily if stale, never fabricates scores |
| GET | `/live/matches/:id` | none | real-feed match header + for cricket: `detail` with innings scorecard, run rate, playing XI/full squads, current batters/bowler, ball-by-ball `commentary`, toss/notes; `detailError` when ESPN detail is unavailable |
| GET | `/games?category=&search=` | none | game catalogue |
| GET | `/games/:id` | none | one game |
| GET | `/promotions` | none | active promotions |
| GET | `/tournaments` | none | tournament list |
| GET | `/content/:slug` | none | published legal/help content |
| GET | `/settings/public` | none | non-secret settings |
| GET | `/responsible` | none | responsible-play statement |

## Auth

| Method | Path | Auth | Body / effect |
| --- | --- | --- | --- |
| POST | `/auth/register` | none | `{email,password,displayName,username?,referralCode?,marketingOptIn}`; development/QA only — returns `403 registration_via_firebase_required` when legacy registration is disabled (production default). Creates player with an empty token wallet (`0` balance) + session. |
| POST | `/auth/login` | none | `{email,password}` for local/staff accounts; session cookie. Firebase player accounts return `200 {user:null,requiresFirebase:true}` so the client continues with secure sign-in (no failed-password record). Failed attempts are locked after 8 per account or 50 per IP in 15 minutes (`429 login_rate_limited`). |
| POST | `/auth/firebase` | none | `{idToken,displayName?,referralCode?,marketingOptIn?}`; verifies Firebase ID token, creates/links a player and issues the server session |
| POST | `/auth/logout` | session | revokes current session |
| GET | `/auth/me` | optional | current user or null |
| POST | `/auth/forgot-password` | none | `{email}`; for Firebase players the secure reset is handled client-side; local accounts record a support-assisted reset request (no staff mail provider) |
| POST | `/auth/change-password` | session | `{currentPassword,newPassword}`; revokes other sessions |
| GET | `/auth/sessions` | session | active sessions |
| DELETE | `/auth/sessions/:id` | session | revoke own session |
| PATCH | `/auth/profile` | session | `{displayName,country,phone?,marketingOptIn?}` |
| POST | `/auth/change-email` | session | `{newEmail,currentPassword}` for local/staff accounts (password verification, uniqueness); Firebase accounts are rejected with `409 firebase_email_change_required` and update through verified Firebase identity propagation on next secure sign-in |

## Player

| Method | Path | Description |
| --- | --- | --- |
| GET | `/player/overview` | balance, stats, recent transactions/rounds, limits |
| GET | `/player/transactions?limit=&offset=&type=` | wallet ledger |
| GET | `/player/bets?status=` | sports bets with selections |
| GET | `/player/rounds?limit=&game=` | game rounds |
| GET | `/player/notifications` | notifications |
| POST | `/player/notifications/:id/read` | mark one read |
| POST | `/player/notifications/read-all` | mark all read |
| GET/POST/DELETE | `/player/favorites...` | saved games |
| GET | `/player/recent` | recently played, camel-cased |
| GET/PATCH | `/player/responsible` | limits, session/reality-check settings and self-exclusion (enforced server-side) |
| GET | `/player/session-status` | current session elapsed/session limit/reality-check due state |
| POST | `/player/reality-check` | confirm scheduled reality check; clears `403 reality_check_due` wager gate |
| GET | `/player/export` | download structured JSON copy of own account data (bank details masked) |
| POST | `/player/close` | `{confirm:"CLOSE MY ACCOUNT"}`; closes account when balance is zero and no open bets/rounds/deposits/withdrawals/fantasy entries exist; revokes sessions, retains financial ledger/audit |
| GET | `/player/referrals` | code and referred players |
| GET | `/player/support` | own tickets |
| POST | `/player/support` | `{subject,category,body}` |
| GET | `/player/support/:id` | ticket + public messages |
| POST | `/player/support/:id/messages` | reply |

## Deposits (internal QR)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/deposits/config` | session | `mode`, `upiId`, `payeeName`, `qrImageUrl`, `qrImageData` (admin-uploaded collection QR data URL), `hasUploadedQr`, `currency` (`INR`), `instructions`, `min`, `max`, `expiryMinutes`, `webhookConfigured`, `tokenRate` (legacy field name, value `INR`; 1:1 credit) |
| GET | `/deposits` | session | own deposit orders with `stage` (`awaiting_payment`, `verifying`, `credited`, `expired`, `rejected`, `cancelled`), QR, UTR and credited amount |
| GET | `/deposits/:id` | session | one own order (used for 3-second polling while pending) |
| POST | `/deposits` | session | `{amount}`; generates a unique `19X-XXXXXXXX` reference and expiry. Payment QR priority: admin-uploaded `depositQrImageData` → `depositQrImageUrl` → dynamic PNG QR built from `depositUpiId`/`depositPayeeName` with `qr_payload` (`upi://pay?...`). Fails closed with `503 qr_not_configured` if no QR image and no UPI ID are configured; returns order |
| POST | `/deposits/:id/utr` | session | `{utr}`; attach payment UTR (6–40 letters/digits, unique across pending/approved orders); moves stage to `verifying` |
| POST | `/deposits/:id/cancel` | session | cancel own pending order before UTR submission |
| POST | `/deposits/qr/webhook` | HMAC signature | signed QR payment notification; recommended `x-19x-timestamp` + `x-19x-signature: sha256=<hex HMAC-SHA256 of `${timestamp}.${rawBody}`>` or combined `t=<unix>,v1=<hex>` within `QR_PAYMENT_WEBHOOK_TOLERANCE_SECONDS` (default 300s); legacy raw-body HMAC accepted; current and `QR_PAYMENT_WEBHOOK_SECRET_PREVIOUS` secrets accepted for rotation. Body `{eventId,reference,utr,amount,currency:"INR"}`; idempotent, credits matching order 1:1; failures return `400`/`401` (`invalid_signature`, `stale_timestamp`)/`404`/`409`/`422`/`503` and are stored in `qr_payment_events` |
| GET | `/admin/deposits/events?status=&limit=` | Master Admin | QR webhook reconciliation log (`processed`/`rejected` events with reason, linked order/player, summary counts) |
| GET | `/admin/deposits?status=` | Master Admin | review queue with player identity, stage, QR/UTR, `verification.webhookConfigured` and QR config |
| POST | `/admin/deposits/:id/approve` | Master Admin | `{utr?, paidAmount?, note?}`; verifies and credits the received amount 1:1; requires a UTR; notify + audit |
| POST | `/admin/deposits/:id/reject` | Master Admin | `{reason}`; reject pending order, notify, audit |

`depositMode` accepts `qr`, `manual_review`, `sandbox` (all enable the internal QR flow; sandbox shows a test-mode notice) or `disabled`. Master Admin uploads the collection QR image in **Configuration → Deposit QR & payment collection** (`platform_settings.depositQrImageData`, PNG/JPG/WebP data URL, validated by `PATCH /api/admin/settings/depositQrImageData`, audited without base64 payload). When an uploaded QR exists, every deposit order uses it as `qr_image_data`; optional `depositUpiId` / `depositPayeeName` then only build the informational `qr_payload`. Without an uploaded QR, `depositQrImageUrl` or a dynamic UPI QR from `depositUpiId` / `depositPayeeName` is used; blank shipping defaults mean a fresh deployment has no collection QR until the operator uploads one. There is no deposit bonus; the verified paid amount is credited 1:1 in INR. See `docs/PAYMENTS_AND_BONUSES.md`.

## KYC, wagering and bank withdrawals

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/verification` | session | own KYC status |
| POST | `/verification` | session | `{legalName,dateOfBirth,country,address,documentType,documentReference}`; submits/re-submits pending KYC |
| GET | `/withdrawals/config` | session | `enabled`, `min`, `max`, `kycRequired`, `kycStatus`, `wagerMultiplier`, `wagering {deposited,required,wagered,remaining,hasDeposit,eligible}`, `canRequest` |
| GET | `/withdrawals` | session | own withdrawal history with masked bank account |
| POST | `/withdrawals` | session | `{amount,accountHolderName,bankName,accountNumber,confirmAccountNumber,ifscCode,upiId?}`; requires verified deposit, KYC approved (if required), wagering `>= multiplier × deposited`, balance, no open request; debits balance immediately; stores full bank details + wagering snapshot |
| POST | `/withdrawals/:id/cancel` | session | cancel own pending request and refund the debited INR amount to the wallet |
| GET | `/admin/compliance/kyc` | Master Admin | KYC review queue |
| POST | `/admin/compliance/kyc/:id/approve` | Master Admin | approve KYC |
| POST | `/admin/compliance/kyc/:id/reject` | Master Admin | `{reason}`; reject KYC |
| GET | `/admin/compliance/withdrawals` | Master Admin | masked bank details by default (account number and UPI masked), wagering snapshot and status for all requests |
| POST | `/admin/compliance/withdrawals/:id/reveal-bank` | Master Admin | `{reason}` (min 4 chars); returns full decrypted bank details after appending immutable audit event `withdrawal.bank_details_revealed` |
| POST | `/admin/compliance/withdrawals/:id/approve` | Master Admin | `pending → approved` |
| POST | `/admin/compliance/withdrawals/:id/reject` | Master Admin | `{reason}`; refund the debited INR amount and reject from pending/approved |
| POST | `/admin/compliance/withdrawals/:id/paid` | Master Admin | `{paymentReference}`; `approved → paid` with bank reference |

Withdrawal errors: `403 deposit_required`, `403 wagering_required`, `403 kyc_required`, `400 invalid_ifsc`, `400 account_number_mismatch`, `409 withdrawal_pending`.

## Sports

| Method | Path | Description |
| --- | --- | --- |
| GET | `/matches` | Simulated fixture list with `odds` (1X2) and, for football, derived demo `markets` (`doubleChance {1x,12,x2}`, `totals {line:2.5,over,under}`, `btts {yes,no}`); real ESPN matches excluded unless `source=espn\|all` |
| POST | `/bets` | `{selections:[{matchId,selection}],stake,mode}`; single/accumulator, transactional wallet debit, locks and validates fixtures/odds, records notification |
| GET | `/bets/labels` | Legacy 1X2 label map |

Real-feed ESPN matches (`source="espn"`) have null odds and reject bet placement with `400 real_feed_not_priceable`. Selection codes: `home` / `draw` / `away` (market `1x2`), `1x` / `12` / `x2` (market `double_chance`), `over25` / `under25` (market `totals_2.5`), `btts_yes` / `btts_no` (market `btts`). Extra football markets are derived deterministically from the fixture's 1X2 odds and fixture id (simulated demo prices); non-football fixtures reject them with `400 invalid_selection`. Each selection stores its `market` and market-labelled `selection_label`; settlement evaluates each market from the final score (Double Chance from the 1X2 result, Total Goals 2.5 from total goals, BTTS from both teams scoring).

### Demo settlement

There is no public settlement endpoint. A background worker in `backend/src/services/sportsbook.js` runs at startup and every `DEMO_SETTLEMENT_INTERVAL_MS` (default 60s):

1. Replenishes the demo board when fewer than 12 fixtures are upcoming/live: finished fixtures with no open bets and no active fantasy contest are rescheduled as 4 live + 8 upcoming fixtures (audited as `sportsbook.fixture_rescheduled`).
2. Starts upcoming demo fixtures whose start time has passed.
3. Finishes live demo fixtures after `DEMO_MATCH_MINUTES` (default 90) with server-generated final scores.
4. Writes `result_home` / `result_away`, evaluates each pending selection by market (1X2, Double Chance, Total Goals 2.5, BTTS), and settles singles/accumulators once every selection is decided.
5. Credits winning or voided bets through the locked wallet ledger, inserts a notification and appends audit events.
6. Emits `bet.settled` over `/ws` for the owning account.

Set `DEMO_SETTLEMENT=off` to disable the worker. Live-market suspension, cash-out and real-feed settlement are not implemented; the 1X2, Double Chance, Total Goals 2.5 and BTTS demo markets settle from the simulated final score.

## Games

| Method | Path | Description |
| --- | --- | --- |
| GET | `/games/:gameId/activity` | top wins/stats |
| POST | `/games/:gameId/play` | instant play `{stake,params,clientSeed?}` |
| POST | `/games/blackjack-azure/start` | `{stake}`; deals a six-deck hand, returns `hands[]`, `activeHand`, upcard, `balance` and `actions {canHit,canStand,canDouble,canSplit}` |
| POST | `/games/blackjack-azure/:roundId/hit` | draw to active hand; auto-stands on 21, busts at >21, advances split hands or settles |
| POST | `/games/blackjack-azure/:roundId/stand` | stand active hand; advances split hands or settles all hands |
| POST | `/games/blackjack-azure/:roundId/double` | double active two-card hand (extra stake debited, one card drawn, hand finished); settles if last hand |
| POST | `/games/blackjack-azure/:roundId/split` | split an equal-value pair (extra stake debited; up to 4 hands; split aces get one card each and stand) |
| POST | `/games/crash-orbit/start` | `{stake,autoCashout?}`; returns round ID/hash/start |
| POST | `/games/airball-crash/start` | same crash contract with the Airball theme |
| GET | `/games/crash-orbit/:roundId/status` | current multiplier/settlement |
| GET | `/games/airball-crash/:roundId/status` | current multiplier/settlement |
| POST | `/games/crash-orbit/:roundId/cashout` | manual cash-out |
| POST | `/games/airball-crash/:roundId/cashout` | manual cash-out |
| POST | `/games/mines-vault/start` | `{stake,mines}` |
| POST | `/games/mines-vault/:roundId/reveal` | `{tile}` 0–24 |
| POST | `/games/mines-vault/:roundId/cashout` | cash out revealed safe tiles |
| GET | `/games/mines-vault/:roundId/state` | resume/review state |
| POST | `/games/blackjack-azure/start` | `{stake}`; deals two player cards and the dealer upcard; full shoe stays server-side |
| POST | `/games/blackjack-azure/:roundId/hit` | draw one card; settles immediately on bust |
| POST | `/games/blackjack-azure/:roundId/stand` | dealer draws to 17 and the hand settles |
| POST | `/games/video-poker-deluxe/start` | `{stake}`; deals five cards from a server-side 52-card shoe |
| POST | `/games/video-poker-deluxe/:roundId/draw` | `{held:[0-4]}`; replaces non-held cards and settles the paytable |
| GET | `/statistics` | public catalogue, fixture and settled-round totals |
| GET | `/matches?status=finished` | public finished fixtures for the Results page |

All 55 catalogue IDs are playable 19X Originals; there is no `provider_required` gate in the current catalogue. Validation rejects unknown games, invalid stakes, insufficient balance, restricted accounts, and responsible limits. Multi-step endpoints reject actions on a settled round with `409 round_settled`.

## Admin

All admin routes pass `requireStaff`; most also require a named permission.

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/admin/overview` | reports.view.scope | scoped dashboard |
| GET | `/admin/network` | reports.view.scope | recursive tree |
| GET | `/admin/accounts` | network.view.scope | filter/search/paginate |
| POST | `/admin/accounts/:id/suspend` | accounts.suspend | reason required; sessions revoked |
| POST | `/admin/accounts/:id/restore` | accounts.restore | restore account |
| POST | `/admin/accounts/:id/credits` | Master Admin only | player-only wallet adjustment (INR) with reason (also `credits.adjust` is removed from non-master roles by migration 006) |
| POST | `/admin/accounts/:id/role` | Master | role change |
| POST | `/admin/accounts/:id/revoke-sessions` | security.view | revoke sessions |
| POST | `/admin/staff` | network.manage | invite/create staff or player, temporary credentials |
| GET | `/admin/invitations` | network.manage | invitations in scope |
| POST | `/admin/invitations/:id/revoke` | network.manage | revoke pending invitation |
| GET | `/admin/roles` | roles.manage | role list + permission catalogue |
| PATCH | `/admin/roles/:code/permissions` | Master | update role permissions |
| GET/PATCH | `/admin/games` | games.view/manage | catalogue metadata |
| GET/PATCH | `/admin/content` | content/promotions | pages/promotions |
| GET | `/admin/credits` | credits.adjust | adjustment summary/ledger/series |
| GET | `/admin/support` | support.view | scoped tickets |
| GET | `/admin/support/:id` | support.view | ticket + messages |
| PATCH | `/admin/support/:id` | support.manage | status/priority/assign |
| POST | `/admin/support/:id/messages` | support.manage | reply/internal note |
| GET/POST | `/admin/transfers` | transfers.approve | list/request |
| POST | `/admin/transfers/:id/approve` | transfers.approve | apply parent move |
| POST | `/admin/transfers/:id/reject` | transfers.approve | close request |
| GET | `/admin/security` | security.view | failed logins, sessions, suspensions, chain |
| GET | `/admin/audit` | audit.view.scope | paginated immutable events |
| GET | `/admin/settings` | settings.manage | settings |
| PATCH | `/admin/settings/:key` | Master | validated update: booleans must be boolean; `maxGameStake` 5-1,000,000; `auditRetentionDays` 365-3,650; `responsibleGaming` locked `enabled`; `realMoneyEnabled` locked `false` |
| GET | `/admin/system` | system.view | health/integrations/rails + `controlPlane` (maintenance/registrations/max stake/retention/responsible) + `retention` status |
| POST | `/admin/notifications` | notifications.broadcast | scoped broadcast |

## Status codes

- `200` OK, `201` created.
- `400` validation / invalid stake / closed market / `invalid_identifier` for malformed UUID params.
- `401` authentication required.
- `403` account restricted / permission denied / out of scope / self action / rank violation / `reality_check_due` / `registrations_disabled`.
- `503` `maintenance_mode` (gameplay/bet/deposit/withdrawal writes paused) or `verification_not_configured`.
- `404` not found.
- `409` already settled/resolved or provider required.
- `429` rate limited.
- `500` server error (logs private detail server-side only).

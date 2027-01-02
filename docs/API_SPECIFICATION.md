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
| GET | `/bootstrap` | optional | sports (open fixture counts), 19X Sports matches with effective live odds and market groups, 59 games, promotions, hydrated tournaments (computed leaderboards/participants), settings, `maintenanceMode`, `registrationsEnabled`, help articles, announcements; also runs throttled settlement + due-tournament payout |
| GET | `/matches?sport=&live=&status=&search=&source=` | none | 19X Sports fixture catalogue by default (13 sports incl. Kabaddi) with `odds`, live `minute`/`progress` and `markets.groups`; `source=espn` returns real live-feed matches (no odds); `source=all` returns both |
| GET | `/matches/:id` | none | match centre payload `{match, centre}` for a 19X Sports event: all markets, deterministic tracker `stats`, `form`, `headToHead`, `timeline`, `venue`, `round`, `progress`; ESPN ids return `centre: null` |
| GET | `/live` | none | real live sports feed (ESPN): `source`, `attribution`, `updatedAt`, `stale`, `available`, `total`, `liveCount`, `lastSync`, `matches[]` with `feed` metadata; syncs lazily if stale, never fabricates scores |
| GET | `/live/matches/:id` | none | real-feed match header + for cricket: `detail` with innings scorecard, run rate, playing XI/full squads, current batters/bowler, ball-by-ball `commentary`, toss/notes; `detailError` when ESPN detail is unavailable |
| GET | `/games?category=&search=` | none | game catalogue |
| GET | `/games/:id` | none | one game |
| GET | `/promotions` | none | active promotions |
| GET | `/tournaments` | none | tournaments with real computed `leaderboard`, `participants`, derived/status, `prizePaidTotal` and `settledAt` |
| GET | `/content/:slug` | none | published legal/help content |
| GET | `/settings/public` | none | non-secret settings |
| GET | `/responsible` | none | responsible-play statement |

## Auth

| Method | Path | Auth | Body / effect |
| --- | --- | --- | --- |
| POST | `/auth/register` | none | `{email,password,displayName,username?,referralCode?,marketingOptIn}`; development/QA only — returns `403 registration_via_firebase_required` when legacy registration is disabled (production default). Creates player with an empty token wallet (`0` balance) + session. |
| POST | `/auth/login` | none | `{email,password}` for local/staff accounts; session cookie. Firebase player accounts return `200 {user:null,requiresFirebase:true}`. Accounts with 2FA enabled return `{user:null,requiresTwoFactor:true,challengeToken}` and no session. Failed attempts are locked after 8 per account or 50 per IP in 15 minutes (`429 login_rate_limited`). |
| POST | `/auth/firebase` | none | `{idToken,displayName?,referralCode?,marketingOptIn?}`; verifies Firebase ID token, creates/links a player and issues the server session. Linking an existing local account requires `email_verified === true` in the token; otherwise returns `409 account_exists_use_password`. Accounts with 2FA enabled return `{requiresTwoFactor:true,challengeToken}` with no session. |
| POST | `/auth/2fa/verify` | challenge token | `{challengeToken,code}`; validates a 6-digit TOTP code or single-use recovery code (max 5 attempts per 10-minute challenge, rate-limited), consumes challenge/recovery code, creates session, audits method |
| POST | `/auth/2fa/setup` | session | Generates TOTP secret, `otpauthUri` and QR `qrDataUrl`; stores secret encrypted; fails `409 two_factor_already_enabled` when already enabled |
| POST | `/auth/2fa/enable` | session | `{code}`; verifies current TOTP code, enables 2FA, returns 8 recovery codes once (stored as SHA-256 hashes) and updated user |
| POST | `/auth/2fa/disable` | session | `{code}` (TOTP or recovery code); clears secret/recovery hashes/challenges, disables 2FA, audits |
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
| GET | `/player/bets?status=` | sports bets with selections, system metadata (`system_size`, `system_legs`), numeric amounts and live `cashOut` quote (`{available,value,potentialReturn,probability,reason?}`) for open tickets; status filter supports `open`, `won`, `lost`, `void`, `cashed_out` |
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

## Bank withdrawals (admin approval only)

Player KYC, email-verification gates and the wagering requirement were removed on 2 January 2027. `/api/verification` and `/api/admin/compliance/kyc*` no longer exist (404). Master Admin approval is the only payment gate.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/withdrawals/config` | session | `enabled`, `min`, `max`, `canRequest` (no KYC or wagering fields) |
| GET | `/withdrawals` | session | own withdrawal history with masked bank account |
| POST | `/withdrawals` | session | `{amount,accountHolderName,bankName,accountNumber,confirmAccountNumber,ifscCode,upiId?}`; requires balance within withdrawal limits and no open request; debits balance immediately; stores encrypted bank details and masked destination |
| POST | `/withdrawals/:id/cancel` | session | cancel own pending request and refund the debited INR amount to the wallet |
| GET | `/admin/compliance/withdrawals` | Master Admin | masked bank details by default (account number and UPI masked) and status for all requests |
| POST | `/admin/compliance/withdrawals/:id/reveal-bank` | Master Admin | `{reason}` (min 4 chars); returns full decrypted bank details after appending immutable audit event `withdrawal.bank_details_revealed` |
| POST | `/admin/compliance/withdrawals/:id/approve` | Master Admin | `pending → approved` |
| POST | `/admin/compliance/withdrawals/:id/reject` | Master Admin | `{reason}`; refund the debited INR amount and reject from pending/approved |
| POST | `/admin/compliance/withdrawals/:id/paid` | Master Admin | `{paymentReference}`; `approved → paid` with bank reference |

Withdrawal errors: `400 invalid_ifsc`, `400 account_number_mismatch`, `400 invalid_amount`, `409 withdrawal_pending`. Retired `kycRequired` / `withdrawalWagerMultiplier` settings are hidden from `GET/PATCH /admin/settings` and omitted from public bootstrap/settings responses. `/support` is public; support ticket APIs require a signed-in player and `supportWhatsapp` is editable by Master Admin only (8–15 digits; invalid values return 400).

## Sports (Sportsbook 2.0)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/matches` | 19X Sports board with 1X2 `odds` and derived `markets` (`doubleChance`, `drawNoBet`, `totalsLines`, `totals`, `btts`, `oddEven`, `teamTotals`, `correctScore`, `total`, and generic `groups[]`). Live events return adjusted prices, dynamic `minute` and `progress`; impossible live outcomes/groups are hidden. Real ESPN matches are excluded unless `source=espn\|all` |
| GET | `/matches/:id` | Match centre `{match, centre}`: tracker stats/form/head-to-head/timeline and all market groups |
| POST | `/bets` | `{selections:[{matchId,selection}],stake,mode,systemSize?}`. `mode`: `single` (default for 1 selection), `acca` (default for 2+; 2–20 selections), `singles` (multiple separate single tickets, stake per selection) or `system` with `systemSize` 2..n-1 and at most 30 combination tickets. Length of `bets[]` equals ticket count; response includes `bet` (first ticket), `bets[]`, `balance`, `totalStake`, `totalPotentialReturn`. Each ticket is a row in `bets` with `type` `single`/`acca`/`system` and optional `system_size`/`system_legs`; wallet debits are per ticket |
| GET | `/bets/:id/cashout` | Session; own ticket; returns `{betId,status,available,value,potentialReturn?,probability?,reason?}` using the live probability model (10% margin, max 98% of potential return) |
| POST | `/bets/:id/cashout` | Session; locks and closes an open eligible ticket (`status='cashed_out'`, `payout`, `cashout_value`, `cashout_at`, `settled_at`), credits wallet with `bet_cashout` ledger entry, notifies, audits and broadcasts `bet.settled` (`status:'cashed_out'`); returns `409 bet_not_open` on repeat or settled tickets, `422 cashout_unavailable` when no offer exists |
| GET | `/bets/labels` | Legacy 1X2 label map |

**Selection codes / markets:**

- `1x2`: `home`, `draw`, `away`
- `double_chance`: `1x`, `12`, `x2` (3-way sports only)
- `draw_no_bet`: `dnb_home`, `dnb_away` (3-way sports only; void on a draw)
- `totals_1.5`, `totals_2.5`, `totals_3.5` (football): `over15`/`under15`, `over25`/`under25`, `over35`/`under35`
- `btts`: `btts_yes`, `btts_no` (football)
- `team_totals_1.5`: `home_over15`, `home_under15`, `away_over15`, `away_under15` (football)
- `odd_even`: `odd`, `even` (football)
- `correct_score`: `cs_0_0`, `cs_1_0`, `cs_2_0`, `cs_2_1`, `cs_3_0`, `cs_3_1`, `cs_3_2`, `cs_0_1`, `cs_0_2`, `cs_1_2`, `cs_0_3`, `cs_1_3`, `cs_2_2`, `cs_3_3`, `cs_other` (football)
- `total`: `total_over`, `total_under` (non-football 3-way/2-way sports, sport-specific line: Points/Runs/Games/Maps/Sets/Rounds)
- Real-feed ESPN matches (`source="espn"`) have null odds and reject bet placement with `400 real_feed_not_priceable`.
- Invalid/closed/incompatible selections return `400 invalid_selection` / `market_closed`; invalid system configurations return `400 invalid_system` / `system_too_large`; max stake/payout, duplicate match and daily/responsible limits are enforced transactionally.

### 19X Sports settlement

There is no public settlement endpoint. A background worker in `backend/src/services/sportsbook.js` runs at startup and every `DEMO_SETTLEMENT_INTERVAL_MS` (default 60s), plus a throttled lazy cycle on `/api/bootstrap` and `/api/matches` for serverless hosts:

1. Replenishes the house board when fewer than 12 fixtures are upcoming/live: finished fixtures with no open bets and no active fantasy contest are rescheduled as 4 live + 8 upcoming fixtures (audited as `sportsbook.fixture_rescheduled`).
2. Starts upcoming 19X Sports events whose start time has passed.
3. Finishes live events after `DEMO_MATCH_MINUTES` (default 90) with server-generated final scores across 13 sports (incl. Kabaddi).
4. Evaluates every pending selection by market; a void leg (DNB draw) is removed from an accumulator and the ticket pays `stake × remaining winning odds`; a single void leg refunds stake; all-void tickets are `void` with stake returned.
5. Credits winning/voided tickets through the locked wallet ledger, inserts notifications and appends audit events. Cash-out settles open tickets early via `bet_cashout`; settled/cashed-out tickets are immutable and skipped by later settlement cycles.
6. Emits `bet.settled` over `/ws` for the owning account.

Set `DEMO_SETTLEMENT=off` to disable the worker. 19X Sports events are house events; real ESPN scores remain information-only and are never settled or priced.

### Tournaments

Tournament standings are computed from settled qualifying rounds (or winning sports bets for the Sports Predictor pool) inside each tournament window. `/api/bootstrap` and `/api/internal/maintenance` call `settleDueTournaments()`: finished tournaments pay the top five on the final leaderboard (40/25/15/12/8%, normalised if fewer) via idempotent `promo_credit` ledger entries with notifications and immutable `tournament.settled` audit events.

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

All 59 catalogue IDs are playable 19X Originals (45 rule-engine titles + 14 dedicated originals, including Andar Bahar, Teen Patti, Dragon Tiger and 7 Up 7 Down); there is no `provider_required` gate in the current catalogue. Validation rejects unknown games, invalid stakes, insufficient balance, restricted accounts, and responsible limits. Multi-step endpoints reject actions on a settled round with `409 round_settled`.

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

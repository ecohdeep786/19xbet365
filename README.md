# 19xbet365

19xbet365 is an independent gaming and sports platform with an INR (₹) wallet. It includes a sportsbook, casino lobby, RNG tables, virtual sports, 59 playable 19X Originals, a multi-market sportsbook with cash out and system bets, player accounts, referral rewards, real tournaments, TOTP two-factor authentication, support, legal pages, and a protected Master Admin control room.

**Money flow:** the wallet is held in INR and verified UPI QR payments are credited 1:1. Master Admin uploads the real payment collection QR image (PNG/JPG/WebP) in **Configuration → Deposit QR & payment collection**; the player opens **Account → Add money**, chooses an amount, sees that uploaded QR, pays the exact amount with any UPI app and submits the UTR. A signed QR payment notification (`POST /api/deposits/qr/webhook`, HMAC-SHA256 with `QR_PAYMENT_WEBHOOK_SECRET`) credits matching orders automatically and idempotently; Master Admin can also verify the UTR and received amount from the collection account statement in **Deposit review**. New accounts start with an empty wallet, so a player must deposit before playing. Bank withdrawals need full bank account details (account holder name, bank name, account number, IFSC and optional UPI ID) and Master Admin approval; there is no player KYC step, email-verification gate or wagering requirement. The amount is debited on request and paid to the registered bank account with a recorded bank reference. Bank payout details are encrypted at rest (AES-256-GCM) and masked for staff by default with an audited reveal. Direct WhatsApp support is shown when `supportWhatsapp` (or `SUPPORT_WHATSAPP`) is configured; otherwise support pages show the configured support email. Real live sports scores, cricket scorecards/squads and ball-by-ball commentary are synced server-side from the ESPN public feed and shown on `/live` and `/live/:id` with attribution, clearly separated from 19X Sports house events (real-feed matches carry no odds). Every catalogue title is an original 19X server-RNG game; no certified third-party provider or live-dealer session is connected. Operators remain responsible for licensing, AML/sanctions, tax and payment compliance in the jurisdictions they serve.

The application is API-authoritative: it never falls back to local demo data, simulated browser logins or loopback services. When the API is unreachable the UI fails closed with an error state. The deployable image and production bootstrap are described in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Design system

The public product uses a dark-first system: OLED-black and graphite-glass surfaces, hairline borders, blue/green/amber accents and self-hosted **Roboto** / **Roboto Condensed** fallbacks, with tabular numerals for odds and balances. The final theme layer is `frontend/src/styles/apple-dark.css`; physical game faces and QR frames remain light so cards, dice and payment codes stay legible. All artwork, glyphs, illustrations and wording remain original 19xbet365 assets. Font licences are included in `frontend/public/fonts/`.

## Repository layout

```text
19xbet365/
├── backend/                 # Express API, PostgreSQL schema + seed, game engine, WebSocket
│   ├── db/
│   │   ├── schema.sql
│   │   └── seed.js
│   └── src/
│       ├── lib/             # crypto, audit chain, hierarchy scope, serializers
│       ├── middleware/      # sessions, RBAC, rate limits, error handling
│       ├── routes/          # auth, public, player, bets, games, admin
│       ├── services/        # server-authoritative game engine, wallet ledger
│       ├── db.js
│       ├── ws.js
│       └── index.js
├── frontend/                # React 18 + TypeScript + Vite SPA
│   ├── public/
│   └── src/
│       ├── components/
│       ├── pages/           # public, account, game, and admin workspaces
│       ├── state/           # auth, bootstrap/data, bet slip, toasts
│       ├── lib/             # API client, demo fallback, formatting
│       └── styles/          # tokens, pages, game surfaces, control room
├── shared/catalog.json      # sports, fixtures, game catalogue, promos, tournaments, help
├── scripts/                 # capture tooling, catalogue generator and smoke tests
├── capture/                 # reference research and product screenshots
└── docs/                    # architecture, design, parity, test and readiness handoff
```

The two applications are connected through the `/api` surface. In development Vite proxies `/api` and `/ws` to the backend. In production the Express server serves `frontend/dist` and the API from the same origin.

## Stack

- **Frontend:** React 18, TypeScript, Vite, React Router 7 (HashRouter), route-level lazy loading, Lucide controls, self-hosted Roboto/Roboto Condensed, original sport glyphs, club/provider monograms and hand-built CSS/SVG artwork.
- **Backend:** Node.js ESM, Express, `pg`, `ws`, `helmet`, `compression`, `cookie-parser`.
- **Database:** PostgreSQL 16 (`DATABASE_URL` is required; there is no built-in local fallback).
- **Auth:** Firebase Authentication (email/password only) for player identities, verified server-side; PostgreSQL sessions and RBAC; scrypt password hashes for staff and admin-created local accounts; durable per-account/IP sign-in lockout.
- **Realtime:** WebSocket channel at `/ws` broadcasting bet/game/admin activity.
- **Audit:** append-only, hash-chained `audit_events`; database trigger rejects UPDATE/DELETE.
- **Game integrity:** server-generated outcomes; settled rounds protected by an immutability trigger.

## Quick start

### 1. Environment and PostgreSQL

`DATABASE_URL` is required in every environment. Create a PostgreSQL 16 database and copy the backend template:

```bash
cp backend/.env.example backend/.env
```

Set `DATABASE_URL` in `backend/.env` (for example `postgresql://USER:PASSWORD@DB_HOST:5432/astra_play`). Production refuses a loopback database host unless `ALLOW_LOOPBACK_DATABASE=true` is set deliberately for a rehearsal. Optional simulated-fixture settlement controls are `DEMO_MATCH_MINUTES` (default `90`), `DEMO_SETTLEMENT_INTERVAL_MS` (default `60000`) and `DEMO_SETTLEMENT=off`.

### 2. Backend (local development)

```bash
cd backend
npm install
npm run migrate      # initialises a fresh database and applies versioned migrations
npm run seed         # development/QA fixtures only; refused when NODE_ENV=production
npm start
```

The API listens on `HOST:PORT` (default `0.0.0.0:4000`) and serves the built frontend from `frontend/dist` when present.

For a clean **production** database, use the idempotent bootstrap instead of the seed:

```bash
NODE_ENV=production npm run bootstrap   # requires BOOTSTRAP_ADMIN_EMAIL + BOOTSTRAP_ADMIN_PASSWORD
```

It installs the schema, migrations, roles, reference catalogue and settings, and creates exactly one Master Admin. It never creates demo players or fixed QA passwords.

### 3. Frontend

```bash
cd frontend
npm install
npm run build
```

For local UI development:

```bash
npm run dev
```

Vite proxies `/api` and `/ws` to `VITE_API_PROXY_TARGET` (default `http://localhost:4000`).

### 4. Production deployment

The repository ships a production Docker image, a Compose stack with PostgreSQL and optional automatic HTTPS through Caddy, and a production smoke test. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the full runbook.

**Live reference deployment (2 Jan 2027):** https://xbet365-yf3vte6pka-uc.a.run.app — Google Cloud Run `xbet365` (us-central1, revision **`xbet365-00017-x8l`**) with Cloud SQL PostgreSQL 16, Secret Manager, Cloud Build image and a 2-minute Cloud Scheduler maintenance job. The current release removes player KYC/email-verification gates and the 3× wagering requirement (admin approval is the only payment gate), adds configurable direct WhatsApp support with email fallback, and rewrites user-facing copy across the product. It keeps the dark-first UI, ESPN live sports feed/cricket match centre, admin-uploaded collection QR, INR wallet, **Sportsbook 2.0** (13 sports incl. Kabaddi, 10 football market families / 37 selections, multiple singles + system bets, live moving prices, early cash out, `/event/:id` match centre), **59 playable originals**, real computed tournament leaderboards with automatic top-five prize settlement and TOTP authenticator 2FA. Live QA passed production smoke **19/19** and production browser audit **26/26** with zero console errors or mobile overflow; evidence is in `capture/live-2027-01-02/` and `docs/NO_KYC_WHATSAPP_SUPPORT_2027-01-02.md`. The live collection QR (`depositQrImageData`) and `depositUpiId` remain blank: sign in as Master Admin, upload the legal entity's real collection QR in **Configuration → Deposit QR & payment collection**, and connect a signed bank/UPI notification relay before accepting real payments. Enter the support WhatsApp number in **Admin → Settings** (`supportWhatsapp`) or set `SUPPORT_WHATSAPP` to enable the `wa.me` link; until then Support/Help show the email fallback.

```bash
cp .env.production.example .env.production
# edit APP_ORIGIN, SITE_ADDRESS, POSTGRES_PASSWORD, BOOTSTRAP_ADMIN_* ...
docker compose --profile tls up -d --build

SMOKE_BASE_URL=https://play.example.com \
SMOKE_ADMIN_EMAIL=owner@your-domain.example \
SMOKE_ADMIN_PASSWORD='<bootstrap password>' \
node scripts/production-smoke.mjs
```

Production hard-fails at startup if `DATABASE_URL` is missing or points at a loopback host, if `APP_ORIGIN` is missing or not HTTPS, or if secure cookies are disabled. The container serves strict CSP/HSTS headers, validates request origins on state-changing calls, and refuses the development seed.

### 5. Root convenience scripts

```bash
npm run install:all
npm run db:bootstrap
npm run db:seed
npm run db:migrate
npm run db:audit
npm run dev:api
npm run dev:web
npm run build
npm start
```

### 6. Firebase Authentication

Player email/password authentication uses Firebase project `xbet365-ab8fb`. Only email/password is enabled; social sign-in is not exposed. The frontend loads the Firebase SDK only when a secure identity flow starts; public pages keep their original bundle profile.

- Backend: set `FIREBASE_PROJECT_ID` (default `xbet365-ab8fb`). `FIREBASE_SERVICE_ACCOUNT_JSON` is optional and only needed for token-revocation checks or future Admin SDK writes.
- Frontend: copy `frontend/.env.example` values into your environment. The provided Firebase web identifiers are public, not server secrets.
- Firebase console: keep Email/Password enabled, add every production domain under **Authentication → Authorized domains**, and configure the password-reset email template. The product no longer sends verification emails or blocks accounts on email verification.
- Staff and admin-created local accounts continue to use issued passwords. `/api/auth/firebase` will not auto-link an existing local account unless the Firebase ID token has `email_verified === true`; unverified attempts receive `409 account_exists_use_password` and the player is asked to sign in with their existing password or contact support.
- In production, the legacy local registration endpoint is disabled; new players use Firebase email/password sign-up. Staff sign in with local passwords issued by Master Admin.

See [`docs/FIREBASE_AUTH_AND_DATA.md`](docs/FIREBASE_AUTH_AND_DATA.md) for the full identity flow, security model and production checklist.

## Development and QA access

These accounts exist **only** in the development/QA seed (`npm run db:seed`). The production bootstrap creates one Master Admin from environment variables and no demo players. All QA-seeded accounts use the password **`19X#2026`**.

| Role | Email | Notes |
| --- | --- | --- |
| Player | `player@19xbet365.test` | Alex Rowan, populated history |
| Master Admin | `admin@19xbet365.test` | Nadia Voss, entire network |
| Admin | `admin.mercer@19xbet365.test` | Kai Mercer branch |
| Admin | `admin.chen@19xbet365.test` | Ivy Chen branch |
| Sub-admin | `owen.blake@19xbet365.test` | Mercer delegated branch |
| Sub-admin | `priya.nair@19xbet365.test` | Chen delegated branch |
| Agent | `luca.moretti@19xbet365.test` | Moretti player network |
| Agent | `mira.haddad@19xbet365.test` | Haddad player network |
| Agent | `jonas.weber@19xbet365.test` | Weber player network |

New registrations start with an **empty INR wallet**; they must add money through the UPI QR deposit before playing. A referral relationship rewards both accounts with ₹1,000 after the referred player completes their first qualifying game round. Bank withdrawals require Master Admin approval only.

Deposits run through **Account → Add money**. Master Admin uploads the real collection QR image in **Configuration → Deposit QR & payment collection** (`depositQrImageData`); the player chooses an amount, the server creates an order with a unique `19X-XXXXXXXX` reference and expiry (`depositQrExpiryMinutes`, default 20 minutes), and the Deposit page displays the uploaded QR to scan/pay with any UPI app, then submit the UTR. If no QR image is uploaded, an optional `depositQrImageUrl` or a dynamic UPI QR built from `depositUpiId` / `depositPayeeName` is used; with none configured, order creation fails closed until the operator publishes a QR. If `QR_PAYMENT_WEBHOOK_SECRET` is set, the signed payment notification matches the order reference, checks the amount and UTR uniqueness, and credits the wallet automatically; the Deposit page polls and updates. Otherwise Master Admin opens **Control room → Deposit review**, confirms the UTR and received amount against the bank/UPI statement, and verifies & credits the order. Admin Deposits warns when no collection QR is published. See `docs/PAYMENTS_AND_BONUSES.md`.

Fantasy cricket runs through **Fantasy**. Players build an 11-player salary-cap lineup (100 credits, 1 WK / 4 BAT / 3 AR / 3 BOWL, maximum 7 from one team), choose a captain and vice-captain, and enter with INR from their wallet. Entries lock five minutes before the match. Admins create, score, settle and refund contests from **Admin → Fantasy contests**. Current player pools and scores are seeded demonstration data; a licensed player-stat feed is required before paid contests.

Bank withdrawals run through **Account → Withdraw**. There is no player KYC step, email-verification block or wagering requirement. The player submits the amount and full bank details (account holder name, bank name, account number + confirmation, IFSC and optional UPI ID). The request debits the wallet immediately; Master Admin sees masked bank details with an audited reveal in **Admin → Bank withdrawals**, approves, and marks the bank transfer paid with the bank/UPI reference. Rejection or cancellation refunds the debited INR amount.

Support is available at `/support` without signing in. When `supportWhatsapp` is configured (Master Admin → **Settings → Platform identity**, or `SUPPORT_WHATSAPP`), the Support/Help pages, account area, menu and footer show a direct **Chat on WhatsApp** link (`https://wa.me/<number>?text=...`). When it is blank, those surfaces show the configured support email instead. Signed-in players can also open and reply to support tickets; guests are prompted to sign in to create a ticket while still seeing direct contact options.

## Sportsbook 2.0, tournaments and account security

- **13 sports and 72 house events**, including Kabaddi, cricket, football, tennis, basketball, esports, ice hockey, volleyball, table tennis, badminton, MMA, baseball and horse racing. Real ESPN cricket/football/NBA scores remain separate, information-only and never carry odds.
- **Deep markets engine** (`backend/src/services/sportsOdds.js`): football has 10 market families / 37 selections — 1X2, Double Chance, Draw No Bet, Total Goals 1.5/2.5/3.5, Both Teams To Score, Team Total Goals 1.5, Odd/Even and Correct Score (15 options). Other 3-way sports expose 1X2, Double Chance, Draw No Bet and a sport-specific Total; 2-way sports expose 1X2 + Total. Live prices move with score and clock; impossible live outcomes are hidden.
- **Bet types** in the bet slip: single, accumulator, **multiple singles** and **system bets** (2/3, 2/4, 3/4 … capped at 30 combinations), each combination settled as its own ticket. Void legs (DNB draw) are removed from accumulators and remaining odds are paid.
- **Cash out**: eligible open tickets show a live offer in **My bets** and the bet slip **My open bets** tab. Confirming closes the ticket immediately, credits the INR wallet with a `bet_cashout` ledger entry, notifies and audits; repeat settlement is blocked.
- **Match centre** at `/event/:id`: scoreboard, live progress, every market, 19X tracker stats, form, head-to-head and timeline, with 12s refresh; upcoming events do not fabricate a timeline.
- **Real tournaments**: standings are computed from settled qualifying rounds inside each tournament window. When a tournament ends, the top five are paid automatically (40/25/15/12/8%, normalised if fewer) with ledger, notification and audit records. Promotion copy only advertises implemented features (deposits info, referrals, tournaments, System Bet Builder, Cash Out Control).
- **Authenticator 2FA**: Security page setup with QR/manual key, AES-256-GCM encrypted secret, 8 single-use hashed recovery codes, login challenge for local and Firebase sign-ins, attempt limits, disable flow and audit trail.
- **Frontend**: three-slide homepage hero carousel, quick-game strip, expanded mega menu, mobile bottom navigation (Sports / Live / Casino / Bet slip / Account), redesigned bet slip and My bets.

## What is playable

All **59 catalogue titles** are playable 19X Originals. Outcomes are generated on the server from cryptographically secure random values; settled rounds are immutable and recorded in player activity. There are no provider-required placeholder titles in the lobby.

| Family | Titles | Engine |
| --- | --- | --- |
| Originals | Crash Orbit, Airball, Mines Vault, Plinko Drop, Dice Roll, Coinflip, Hi-Lo, Lucky Ten, Blackjack Azure, Video Poker Deluxe | Dedicated multi-step/random engines with 90–99% target RTP |
| Slots | 18 titles from Nova Fruits to Phoenix Fire | 18 distinct rule-driven slots: 3–5 reels, 5–25 paylines, themed symbols, wilds, scatters, 5–10 free spins at 2x–3x; RTP 95.5–96.4% |
| Virtuals | Velocity Derby, Speed Derby, Greyhound Sprint, Virtual Football, Virtual Basketball, Virtual Tennis | 3 calibrated 6/8-runner races plus 3 match engines with 3 fixtures each and real markets (football 1X2, basketball/tennis moneyline); scorelines, quarters, sets and goal timelines |
| Instant | Keno Blitz, Limbo Velocity, Tower Climb | Server draw, target multiplier and floor-climb engines with dedicated tickets and paytables |
| Tables | 19X Roulette, Baccarat Royale, Speed Baccarat, Sic Bo Nova, Texas Hold'em Prime, Wheel of 19X, Dream Wheel | Roulette (37 pockets, inside/outside), 8-deck baccarat with pair side bets, 31-bet Sic Bo, player-vs-dealer Hold'em, 24-segment wheels |
| Indian card games | Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down | Finite 52-card deck / two-dice engines with calibrated payouts (RTP 96.38–96.5%); part of the in-house RNG Live Casino & Dice categories |
| Crash | Crash Orbit, Airball | Multiplier curve with manual and auto cash-out |
| Bingo | Bingo Bonanza, Neon Bingo | 3×3 / 4×4 cards, 12 / 20 calls, line and full-house prizes |
| Poker | Video Poker Deluxe, Texas Hold'em Prime | Five-card hold/draw and player-vs-dealer Hold'em |
| TV Games | WheelBet, War of Elements | 37-pocket colour/number wheel and four-force elemental draw |
| Toto | Toto 15 | 15 virtual fixtures, 1/X/2 picks, 6–15 correct prize tiers |
| Lotto | Lotto 6/36 | Six-number draw with tiered prizes |
| Scratch | Scratch Gold, Scratch Lucky, Scratch Nova | Nine-cell scratch cards with per-title prize symbols and paytables |
| Hunting & Fishing | Reef Hunter, Shadow Hunt | Six-target catch games with calibrated payouts |

Every slot, virtual match, table, bingo, scratch and instant rule is generated by `scripts/calibrate-games.mjs` into `shared/game-rules.json`; the API serves the same rules the backend executes, so each page renders its own paytable, betting board and result view. The full engine, RTP and prize reference is in [`docs/GAME_CATALOGUE.md`](docs/GAME_CATALOGUE.md).

The live-casino titles (including Andar Bahar, Teen Patti and Dragon Tiger) are RNG tables built in-house, **not live-dealer feeds**. Blackjack Azure supports hit, stand, double down and split (up to 4 hands; split aces receive one card each; natural blackjack pays 3:2; dealer stands on soft 17). Target RTP and max-win labels on each game page match the implemented engine maths.

## Admin capabilities

- Global/scoped analytics from `parent_id` hierarchy, with no client-supplied scope trusted.
- Account search, suspension/restoration, session revocation, Master-only wallet adjustments, and Master-only role changes.
- **Master-only staff credential issuance** with a one-time email/password handoff. Admins can manage scoped accounts and the game catalogue, but cannot create staff logins, change roles, open settings, review deposits or access other Master-only controls.
- Game catalogue visibility/featured controls; outcomes and RTP are not editable.
- Fantasy contest creation, player scoring, settlement, cancellation/refunds and entry review.
- Revenue and risk dashboard: sports/games/fantasy GGR, open exposure, deposits, withdrawals, bonuses and active players.
- Master-only bank withdrawal review (masked details, audited reveal, approve, reject/refund and mark-paid states). KYC review screens/routes were removed.
- Content pages, promotions, support tickets, transfer approvals, security events, audit chain verification, settings, and system health.
- Master Admin account is protected from suspension, demotion, and deletion through the API.
- All privileged actions append to the hash-chained audit trail with before/after state.

## Explicit limitations

- **QR collection and bank payout operations.** Master Admin uploads the real collection QR image (`depositQrImageData`) in Configuration; if no image is uploaded, the platform can generate a dynamic UPI QR from a configured collection UPI ID. Verified UPI QR payments are credited 1:1 in INR (signed payment notification webhook or Master Admin UTR/amount verification). The signed webhook represents the operator's bank/UPI notification relay; no Razorpay-style hosted checkout is used. Bank withdrawals are manual: after Master Admin approval, the Master Admin transfers the funds from the operator bank account and records the reference. Automated bank payout APIs are not implemented. Operators must complete licensing, AML/sanctions, payment reconciliation, tax and legal reviews before collecting real funds; never use a personal QR for real collection.
- **No player KYC gate in the product.** KYC screens, routes and gates were removed and admin approval is the only payment check. Jurisdiction-specific AML/sanctions screening, source-of-funds checks, record retention and eligibility rules remain the operator's legal responsibility and are not implemented in-app.
- **Simulated fantasy data.** Player pools, salaries and scoring lines are seeded simulated data. Paid contests require an authorized player-stat feed and jurisdiction-specific fantasy rules.
- **Single-entry player ledger.** The wallet is append-only and reconciled, but an operator-side double-entry treasury journal, multi-currency wallets and PSP reconciliation are still required for regulated real-money scale. See `docs/DATABASE_DESIGN_V2.md`.
- **Firebase identity, PostgreSQL ledger.** Firebase Authentication is the player identity provider; PostgreSQL remains the authoritative ledger for balances, bets, rounds, deposits, withdrawals and audit. Legacy `account_verifications` / `kyc_documents` tables and `accounts.email_verified` remain for history only and are not used for gating. Firestore is intentionally not used for money. See `docs/FIREBASE_AUTH_AND_DATA.md`.
- **No certified third-party provider games.** All 59 catalogue titles are original 19X RNG games. Certified 1xBet/provider parity, live-dealer feeds and independently tested game maths require provider contracts and certification; none are connected.
- **Table rules.** Blackjack supports hit, stand, double down and split (up to four hands; split aces get one card each; blackjack pays 3:2). Baccarat uses standard third-card rules with a 1.95x banker payout instead of commission. Hold'em is a player-vs-dealer RNG table, not a multiplayer poker room.
- **19X Sports events and settlement.** 19X Sports fixtures and odds are server-generated house events and are kept separate from the real ESPN live scores feed (which carries no odds). A server-side worker starts upcoming events, finishes live events after a configured period, and settles all supported football and multi-sport markets with generated final scores; cash out is offered on eligible open tickets using the live probability model. When fewer than 12 events remain open, finished events with no open bets or active fantasy contests are rolled into a fresh cycle (4 live + 8 upcoming) so the board stays populated. Real licensed sportsbook odds, live streaming and real-feed betting are still external provider integrations.
- **INR wallet.** Verified UPI QR deposits are credited 1:1 in INR. Bank withdrawals are available through the Master Admin approval workflow; there is no player KYC gate, wagering requirement, card, wallet or PSP checkout integration.
- **Two-factor authentication.** TOTP authenticator-app 2FA is implemented for player and staff accounts (encrypted secrets, hashed single-use recovery codes, login challenges, audit trail). WebAuthn/passkeys, SMS fallback and mandatory 2FA policy enforcement are not configured; transactional email/SMS providers remain external.
- **No local or browser-preview fallback.** The SPA and API fail closed when the service is unreachable. Demo data, simulated local outcomes and local login shortcuts are not included in the production bundle.
- **No image assets from third parties.** All artwork is CSS/SVG built for this project.

## Verification

Smoke tests live in `scripts/`:

```bash
node scripts/api-smoke.mjs
node scripts/firebase-smoke.mjs
node scripts/firebase-ui-smoke.mjs
node scripts/all-games-smoke.mjs
node scripts/all-games-ui-smoke.mjs
node scripts/special-games-smoke.mjs
node scripts/categories-ui-smoke.mjs
node scripts/nav-ui-smoke.mjs
node scripts/blackjack-smoke.mjs
node scripts/sports-markets-smoke.mjs
node scripts/sportsbook-v2-smoke.mjs
node scripts/sportsbook-v2-ui-qa.mjs
node scripts/card-games-ui-qa.mjs
node scripts/tournaments-smoke.mjs
node scripts/two-factor-smoke.mjs
node scripts/two-factor-ui-qa.mjs
node scripts/fixture-rollover-smoke.mjs
node scripts/responsive-game-audit.mjs
node scripts/game-smoke.mjs
node scripts/security-smoke.mjs
node scripts/settlement-smoke.mjs
node scripts/deposit-smoke.mjs
node scripts/qr-upload-journey-smoke.mjs
node scripts/all-games-play-ui-qa.mjs
node scripts/fantasy-smoke.mjs
node scripts/fail-closed-smoke.mjs
node scripts/game-math-audit.mjs
```

Game rules are generated from `scripts/game-definitions.mjs` by `npm run catalog:calibrate` into `shared/game-rules.json`, then merged into the catalogue with `npm run catalog:build`. The math audit checks that all 45 rule-driven engines plus 14 dedicated originals cover the 59 playable games, that RTP/max-win metadata matches the rules, and that every engine settles real win/loss outcomes.

For a deployed environment, run the header/auth/database/smoke check against the public origin:

```bash
SMOKE_BASE_URL=https://play.example.com \
SMOKE_ADMIN_EMAIL=owner@your-domain.example \
SMOKE_ADMIN_PASSWORD='<bootstrap password>' \
node scripts/production-smoke.mjs
```

`api-smoke.mjs` exercises public bootstrap, login, player overview, wallet, game activity, dice, Mines start/cash-out, admin overview, network, accounts, audit, security, and system health. `firebase-smoke.mjs` creates a real Firebase test identity, exchanges its ID token for a server session, verifies the empty starting wallet, re-login idempotency, existing-account takeover protection (including the unverified-email link guard) and invalid-token rejection; `firebase-ui-smoke.mjs` covers browser sign-in, registration and session restoration. `all-games-smoke.mjs` plays all 59 catalogue games through the API and verifies settlement for each; `all-games-ui-smoke.mjs` loads every game page and plays a representative sample across every game family, including multi-step blackjack and video poker; `special-games-smoke.mjs` verifies bingo cards, Toto 15 picks/results, Lotto draws, WheelBet colours, elemental picks, reef/hunt targets and video-poker hold/draw state; `categories-ui-smoke.mjs` loads every game-category, Results and Statistics page; `blackjack-smoke.mjs` checks deal, hit, stand, double down, split, natural 3:2 payout, split-hand even money, push/bust outcomes, max four hands, split-aces behaviour, stale-hand refunds and double-settle rejection; `sports-markets-smoke.mjs` places Double Chance, Total Goals 2.5, BTTS and mixed accumulator bets on football fixtures, rejects extra markets on non-football fixtures, runs the settlement worker, and verifies every selection result, payout and balance; `sportsbook-v2-smoke.mjs` adds Kabaddi, all 10 football market groups, live odds movement, match centre API, 2/3 systems, multiple singles, DNB void/refund, acca void-leg repricing, Correct Score, cash-out quote/settle/repeat rejection/live value rise, ledger checks and 42 checks total; `tournaments-smoke.mjs` verifies real leaderboard computation and automatic prize settlement/idempotency; `two-factor-smoke.mjs` verifies encrypted TOTP setup, QR/otpauth, enable, hashed recovery codes, login challenge, single-use recovery, disable and audit; `card-games-ui-qa.mjs` plays all four new Indian card/dice games and checks mobile overflow; `responsive-game-audit.mjs` checks all 59 game pages (258 checks incl. match centre/promotions/tournaments/account), the main lobby routes and the account money pages at five widths for horizontal overflow and console errors. `game-smoke.mjs` covers the original 11 titles; `security-smoke.mjs` verifies anonymous/player/agent/master boundaries, removed KYC/verification routes returning 404, the real-money lock, invalid-game/stake responses, and suspended login. `settlement-smoke.mjs` places singles and a two-fold accumulator, forces simulated fixtures to completion, and verifies selection results, payouts and wallet balances. `deposit-smoke.mjs` exercises the complete money flow: empty starting wallet and deposit-first gate, generated UPI QR payload/image/reference, UTR submission, HMAC webhook rejection/amount mismatch/idempotency/credit, duplicate-UTR protection, admin manual approval with UTR + received amount, rejection, disabled mode, immediate bank withdrawal without KYC/wagering, bank-detail validation, admin masked details + audited reveal, approve/mark-paid, masked player history and ledger reconciliation. `live-user-audit.mjs` runs the full browser journey as a new player (deposit QR → submit UTR → auto-credit → manual admin credit → play → bank withdrawal → admin approval/payout → paid history) plus every public/category/account/admin section (60 checks). `sportsbook-v2-ui-qa.mjs` covers carousel, expanded markets, match centre, system bet placement, cash-out UI, drawer tabs and mobile bottom nav (25 checks). `two-factor-ui-qa.mjs` covers Security setup/recovery/login challenge/disable (10 checks). `compliance-ui-audit.mjs` repeats the bank withdrawal admin review (QR credit → immediate withdrawal form → admin masked/reveal/approve/mark-paid → player paid history). `fantasy-smoke.mjs` covers lineup entry, scoring and settlement. `referral-smoke.mjs` registers a referred player, funds via QR deposit, completes a first round, and verifies the INR reward flow. `qr-upload-journey-smoke.mjs` drives the real Admin Settings QR upload → player Deposit page → UTR → admin verification → wallet credit → Dice Roll settlement journey, and `all-games-play-ui-qa.mjs` plays every one of the 59 catalogue games end-to-end through the browser UI and reconciles each settled round with the wallet balance and INR ledger. `fail-closed-smoke.mjs` blocks `/api/**` in the browser and confirms the UI shows outage states instead of local data or simulated logins.

The settlement worker runs every 60 seconds by default and is controlled by `DEMO_MATCH_MINUTES` (default 90), `DEMO_SETTLEMENT_INTERVAL_MS` (default 60000) and `DEMO_SETTLEMENT=off` in `backend/.env`.

Final desktop Lighthouse audits returned **100 accessibility / 100 best practices / 100 SEO** on the public, player and control-room pages listed in `docs/UI_UX_AUDIT.md`. A Playwright/Edge real-user journey passed registration, bet placement, Dice Roll, wallet, bet history, support, mobile dialog keyboard behaviour, player login and Master Admin access.

## Documentation

The complete handoff set is indexed in [`docs/README.md`](docs/README.md), including:

- reference analysis and product parity matrix;
- design system, component and route inventories;
- game catalogue and admin/database architecture;
- 1xBet navigation coverage for sports, casino, bingo, poker, TV games, Toto, Lotto, scratch cards and fishing;
- database design v2 with ERD, invariants, migrations and reconciliation;
- API specification;
- deployment and go-live runbook (`docs/DEPLOYMENT.md`);
- UI/UX audit, responsive, visual, end-to-end and security test reports;
- known limitations, production readiness and the 19xbet365 handoff.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data model, API map, hierarchy rules, and integrity model. See [`docs/REFERENCE_PRODUCT_ANALYSIS.md`](docs/REFERENCE_PRODUCT_ANALYSIS.md) for the full reference research notes. Screenshots can be regenerated with `node scripts/capture-screenshots.mjs` while the production server is running.

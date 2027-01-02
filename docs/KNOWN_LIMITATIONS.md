# Known Limitations

**Last updated:** 2 January 2027

19xbet365 is a production-oriented INR gaming platform, not a licensed real-money operator. The following are intentionally incomplete or require operator authorization.

## Legal / financial

1. **Internal QR money flow is live in code.** Deposits generate a unique UPI QR and credit INR 1:1 after a signed webhook or Master Admin UTR/amount verification; new players start empty. Bank withdrawals require full bank details and Master Admin approval with a recorded bank reference. There is no player KYC step, email-verification gate or wagering requirement; admin approval is the only payment gate. Automated bank payout APIs, card/PSP checkout and cash commissions are not implemented, and `realMoneyEnabled` remains hard-locked server-side. See `PAYMENTS_AND_BONUSES.md`.
2. **No licence, bank/UPI notification relay contract or integrated AML/sanctions provider.** The live deployment has blank `depositQrImageData` / `depositUpiId` until the operator uploads the legal entity's collection QR. The operator must connect a signed bank/UPI notification relay to `/api/deposits/qr/webhook`, and complete jurisdiction licensing, operator-side AML/sanctions checks, transaction monitoring, responsible-gaming approvals, payout reconciliation and external testing before collecting real funds. Bank payout details are encrypted at rest (`BANK_DETAILS_ENCRYPTION_KEY`) and masked in admin views by default with an audited reveal; a KMS-backed rotation/re-encryption runbook is still required.
3. **No deposit bonuses.** The paid amount is credited 1:1; referral rewards are INR wallet credits and follow the same admin-approval-only withdrawal flow.
4. **Affiliate commissions disabled.** Referral rewards never grant staff access.
5. **Legal pages are guidance documents** and require jurisdiction-specific legal review.

## Product / functional

6. **Sportsbook covers 13 sports / 72 house events.** Football has 10 market families / 37 selections; other sports expose 1X2, Double Chance, Draw No Bet and sport-specific totals. Live prices move with score and clock. Real licensed sportsbook odds, streaming and real-feed betting are not connected.
7. **Sports settlement remains demo-only for betting; real live scores are information-only.** Real cricket/football/basketball scores, cricket scorecards/squads and ball-by-ball commentary are synced server-side from the ESPN public feed and shown on `/live` and `/live/:id` with attribution. Those real-feed matches carry no odds and are excluded from bets, fantasy, demo settlement and fixture rollover. House events settle using generated final scores. Commercial reliance on the ESPN public API requires a terms/availability review.
8. **All 59 catalogue games are 19X Originals, not certified third-party provider games.** Every title is playable with server-side RNG. Certified provider parity, live-dealer video feeds and independently certified game maths require provider contracts and certification; none are connected.
9. **Table rules.** Blackjack Azure supports hit, stand, double down on any first two cards and split up to four hands (split aces receive one card each and stand; double after split allowed; dealer stands on soft 17; blackjack pays 3:2 on the original hand only). Baccarat uses standard third-card rules with a 1.95x banker payout instead of commission; Hold'em is player-vs-dealer, not a multiplayer poker room. These tables are RNG products, not live-dealer feeds.
10. **Language selection is not implemented.** Content is English-only; translation catalogues and locale persistence are required.
11. **Save/load bet slip is not implemented.** Current slip is in-memory; refreshing clears it.
12. **Firebase Authentication is the player identity provider; PostgreSQL is the ledger.** Firestore is not used for balances, bets, rounds, deposits, withdrawals or audit. There is no email-verification gate, and `emailVerified` is omitted from account payloads; `/api/auth/firebase` still refuses to auto-link an existing local account unless the Firebase token has `email_verified === true` (`409 account_exists_use_password`). Firebase App Check and console-level API-key restrictions still need production configuration.
13. **The wallet is a single-entry player ledger with reconciliation.** An operator-side double-entry treasury journal, multi-currency wallets and PSP reconciliation are required for a regulated real-money deployment.
14. **Registration is email/password only.** Social sign-in, SMS/phone authentication and staff Firebase linking are not implemented by design. Firebase email/password is the only player identity method.
15. **Legacy seeded-account password reset is manual.** Firebase player accounts receive secure reset links; seeded demo/staff accounts use the notification/support path. No transactional email delivery for legacy accounts.
16. **Two-factor authentication is implemented as optional TOTP.** Security page setup with QR/manual key, AES-256-GCM encrypted secret, hashed single-use recovery codes, login challenges and audits exist. Mandatory staff 2FA policy, WebAuthn/passkeys, SMS fallback and maker-checker dual payout approval are not implemented.
17. **No player KYC workflow.** KYC screens and routes were removed on 2 January 2027; legacy `account_verifications` / `kyc_documents` tables remain for history only. Operator-side identity, sanctions/PEP screening and record-retention obligations are not implemented in-app. Self-service account closure is implemented (zero balance, no open obligations, sessions revoked) with data export and email change.
18. **Game art is CSS/SVG**, not licensed provider artwork; this is deliberate to avoid unauthorized assets.
19. **Support is WhatsApp/email plus signed-in tickets.** Direct WhatsApp support appears when `supportWhatsapp` / `SUPPORT_WHATSAPP` is configured; otherwise Support/Help show the support email. There is no live-chat provider.
20. **No automated promo engine.** Promotions communicate terms but do not pay automatically.
21. **Fantasy cricket uses seeded player data.** Player pools, salaries and scoring are demonstration data; a licensed player-stat feed is required before paid contests.
22. **Tournament standings are computed from settled qualifying rounds** with automatic top-five prize settlement; external tournament data feeds are not connected.

## Technical / operational

23. **HashRouter** keeps static deep links working but is not ideal for SEO. A production web deployment should consider BrowserRouter plus server rewrites.
24. **Single-process rate limiting** (in-memory). Use Redis for multi-instance deployments.
25. **Origin allow-list CSRF defence, no per-form CSRF tokens.** State-changing API requests are checked against `APP_ORIGIN`/same origin and cookies are SameSite=Lax, Secure and HttpOnly in production.
26. **CSP is enforced in production** via Helmet (scripts self-hosted, styles allow inline style attributes required by React, Firebase identity endpoints allowed). Review the policy whenever new third-party scripts or media are introduced.
27. **No automated visual regression service.** Browser QA uses Playwright smoke/audit scripts and controlled screenshots; route-level lazy loading keeps the initial JS bundle small. Browser E2E suites, load/chaos tests and an external penetration test are not yet part of CI.
28. **No real-device touch/landscape QA.** The responsive harness covers widths, not physical gestures.
29. **No full WCAG audit** with screen readers; automated accessibility checks (28 clean routes, 0 findings) cover unnamed controls, missing alt, duplicate IDs and console errors.
30. **No external penetration test.**
31. **No PITR/backup automation** in the repo; recommendations are documented.
32. **No image generation/stock assets** were used; artwork is hand-built CSS/SVG.
33. **Development seed data is created by `backend/db/seed.js` and refused in production.** Production uses `backend/db/bootstrap.js` (one Master Admin from environment variables, reference catalogue only). There is no admin data-reset UI.

## External dependencies

- PostgreSQL 16 reachable through `DATABASE_URL`. There is no implicit local database; production refuses a loopback host.
- Operator-owned UPI collection QR and signed bank/UPI notification relay.
- Jurisdiction gambling licence, legal review and operator-side AML/sanctions procedures.
- Licensed sports odds/streaming data, third-party/live-dealer providers, independent RTP certification, monitoring/PITR and staff/transactional messaging providers.

## Acceptance position

The public, player, game-engine, support, account, RBAC, admin, audit and responsive foundations are implemented and tested, and all 59 catalogue games are playable 19X Originals. The 2 January 2027 release removed player KYC/email-verification gates and the 3× wagering requirement, added configurable WhatsApp support and cleaned user-facing copy. Real-money licensing, operator-side AML/sanctions, certified provider parity and automated payouts remain external or explicitly disabled. These blockers must stay visible in any production review.

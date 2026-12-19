# Known Limitations

19xbet365 is a production-oriented token platform, not a licensed real-money operator. The following are intentionally incomplete or require external authorization.

## Legal / financial

1. **Internal QR money flow is live in code.** Deposits generate a unique UPI QR and credit tokens 1:1 after signed webhook or Master Admin UTR/amount verification; new players start empty; bank withdrawals require KYC, 3× wagering of total verified deposits, full bank details and Master Admin approval with a recorded bank reference. Automated bank payout APIs, card/PSP checkout and cash commissions are not implemented, and `realMoneyEnabled` remains hard-locked server-side. See `PAYMENTS_AND_BONUSES.md`.
2. **No licence, bank/UPI notification relay contract or KYC/AML provider.** The operator must replace the default `depositUpiId` with the legal entity's collection UPI ID, connect a signed bank/UPI notification relay to `/api/deposits/qr/webhook` (or document manual UTR verification), and complete jurisdiction licensing, KYC/sanctions checks, transaction monitoring, responsible-gaming approvals, payout reconciliation and external testing before collecting real funds.
3. **No deposit bonuses.** The paid amount is credited 1:1; referral awards are tokens and follow the same 3× wagering rule before bank withdrawal.
4. **Affiliate commissions disabled.** Referral rewards are tokens only and never grant staff access.
5. **Legal pages are guidance documents** and require jurisdiction-specific legal review.

## Product / functional

6. **Sportsbook covers 1X2 plus football extra markets.** Football fixtures expose Double Chance (1X/12/X2), Total Goals 2.5 (Over/Under) and Both Teams To Score (Yes/No) in addition to 1X2, with derived demo prices. Other sports support 1X2 only; team totals, correct score, live market suspension and cash-out are not implemented.
7. **Sports settlement is demo-only.** A server-side worker starts upcoming fixtures, finishes live fixtures after a simulated duration, settles 1X2 singles/accumulators plus football Double Chance, Total Goals 2.5 and BTTS selections with generated final scores, and rolls finished fixtures with no open bets or active fantasy contests into a fresh 12-fixture cycle when the board runs low. There is no real sports feed or live-market suspension; results are demonstration data and are recorded in the audit trail.
8. **All 55 catalogue games are 19X Originals, not certified third-party provider games.** Every title is playable with server-side RNG. Certified provider parity, live-dealer video feeds and independently certified game maths require provider contracts and certification; none are connected.
9. **Table rules.** Blackjack Azure supports hit, stand, double down on any first two cards and split up to four hands (split aces receive one card each and stand; double after split allowed; dealer stands on soft 17; blackjack pays 3:2 on the original hand only). Baccarat uses standard third-card rules with a 1.95x banker payout instead of commission; Hold'em is player-vs-dealer, not a multiplayer poker room. These tables are RNG products, not live-dealer feeds.
10. **Language selection is not implemented.** Content is English-only; translation catalogues and locale persistence are required.
11. **Save/load bet slip is not implemented.** Current slip is in-memory; refreshing clears it.
12. **Firebase Authentication is the player identity provider; PostgreSQL is the ledger.** Firestore is not used for balances, bets, rounds, deposits, withdrawals or audit. Moving money to Firestore would create split-brain and reconciliation risk. Email verification is required before deposits/withdrawals; Firebase App Check and console-level API-key restrictions still need production configuration.
13. **The wallet is a single-entry player ledger with reconciliation.** An operator-side double-entry treasury journal, multi-currency wallets and PSP reconciliation are required for a regulated real-money deployment.
14. **Registration is email/password only.** Social sign-in, SMS/phone authentication and staff Firebase linking are not implemented by design. Firebase email/password is the only player identity method.
15. **Legacy seeded-account password reset is manual.** Firebase player accounts receive secure reset links; seeded demo/staff accounts use the existing notification/support path. No transactional email delivery for legacy accounts.
16. **Two-factor authentication is not implemented.** The earlier preference-only toggle was removed so no non-functional security control is shown. Staff and local accounts rely on long unique passwords, HttpOnly/Secure session cookies and durable per-account/IP lockout. TOTP/WebAuthn and transactional email should be added before requiring 2FA.
17. **KYC is a manual workflow.** Document metadata is submitted and reviewed by Master Admin; there is no integrated identity provider, sanctions/PEP screening, liveness check, or encrypted document-vault service.
18. **Game art is CSS/SVG**, not licensed provider artwork; this is deliberate to avoid unauthorized assets.
19. **No live chat provider.** Support is ticket/thread based.
20. **No automated promo engine.** Promotions communicate terms but do not pay automatically.
21. **No automated tournament qualification.** Standings are seeded demo data.

## Technical / operational

20. **HashRouter** keeps static preview deep links working but is not ideal for SEO. A production web deployment should consider BrowserRouter plus server rewrites.
21. **Single-process rate limiting** (in-memory). Use Redis for multi-instance deployments.
22. **Origin allow-list CSRF defence, no per-form CSRF tokens.** State-changing API requests are checked against `APP_ORIGIN`/same origin and cookies are SameSite=Lax, Secure and HttpOnly in production. A per-session CSRF token can be added if the API is ever exposed cross-origin.
23. **CSP is enforced in production** via Helmet (scripts self-hosted, styles allow inline style attributes required by React, Firebase identity endpoints allowed). Review the policy whenever new third-party scripts or media are introduced.
24. **No automated visual regression suite** (Percy/Chromatic). Browser QA was manual plus controlled iframe measurement.
25. **No real-device touch/landscape QA.** The responsive harness covers widths, not physical gestures.
26. **No full WCAG audit** with screen readers; skip links, focus rings, labels, and reduced motion are implemented.
27. **No external penetration test.**
28. **No PITR/backup automation** in the repo; recommendations are documented.
29. **No image generation/stock assets** were used; artwork is hand-built CSS/SVG. Some promotional compositions are intentionally simpler than a licensed art team would deliver.
30. **Development seed data is created by `backend/db/seed.js` and refused in production.** Production uses `backend/db/bootstrap.js` (one Master Admin from environment variables, reference catalogue only). There is no admin data-reset UI.

## External dependencies

- PostgreSQL 16 reachable through `DATABASE_URL`. There is no implicit local database; production refuses a loopback host.
- No npm on PATH in the build environment; commands used `tools/package/bin/npm-cli.js`.
- Image-generation tool unavailable (insufficient balance), so no generated raster assets.
- Reference login/account/wallet/ticket pages were gated; no restricted access was bypassed.

## Acceptance position

The public, player, game-engine, support, account, RBAC, admin, audit, and responsive foundations are implemented and tested, and all 55 catalogue games are playable 19X Originals. Real-money activation, certified provider parity, integrated KYC/AML and automated payouts remain external or explicitly disabled. These blockers must stay visible in any production review.

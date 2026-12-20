# Product Parity Matrix

**Last updated:** 20 December 2026 (Parity 2.0 section at the bottom supersedes earlier rows marked incomplete below)  
**Reference:** 1xBet public product (`1xlite-12669.pro/en`, and public `1xbet.com/en` navigation reviewed read-only on 20 Dec 2026)  
**Product:** 19xbet365 (`frontend/`, `backend/`, `shared/`)

Statuses: **Complete**, **Improved**, **Functionally incomplete**, **Integration required**, **Legal/restricted**, **Not verified**.

| Area | Reference behaviour | 19X implementation | Status | Evidence / next action |
| --- | --- | --- | --- | --- |
| Global header | Utility row, sport/casino tabs, auth actions, language/currency | Brand header, mega menus, search, notifications, balance, account menu, bet slip | Complete | `Layout.tsx`, screenshots in `capture/product/home-1440.jpeg` |
| Language selection | Country/currency/language selector | Not implemented; all content is English | Functionally incomplete | Needs translation catalogue and locale persistence |
| Global footer | Legal, help, partners, payment marks | Brand, play/account/platform/legal columns, coin-play notice | Complete | `Layout.tsx` |
| Homepage | Carousel, shortcuts, sports table, promotions, right rail | Orbit hero, quick sports, live feed, originals, casino split, promos, tournament, trust | Improved | Static hero instead of carousel; original brand direction |
| Sports sidebar | Dense sports list, counts, A–Z categories | Sticky sports filter, icons, counts, mobile drawer | Complete | `Sports.tsx`, `.sports-sidebar` |
| Sports filters | League/sport/market chips, search, status | Search, all/live/upcoming, sport filters, mobile drawer | Improved | Additional markets not fabricated |
| Odds markets | 1X2, double chance, totals, BTTS, team wins | 1X2 everywhere; football fixtures add Double Chance (1X/12/X2), Total Goals 2.5 (Over/Under) and BTTS (Yes/No) with derived demo prices | Improved | `bet_selections.market`, `sportsOdds.js`, expandable "More markets" UI; simulated settlement (`sports-markets-smoke.mjs`). Team totals, correct score, cash-out and live suspension remain future work |
| Live sports | Top live tiles, live table, stream flags | Live spotlight cards, live league table, score/minute, odds | Improved | `LiveSpotlight` added; no fake streams |
| Persistent bet slip | Right rail with save/load, favourite tip | Header trigger + drawer + sports rail + auto-save/restore (24 Nov 2026) | Implemented | `BetSlipContext.tsx`; restore is a convenience only — placement remains server-authoritative |
| Bet placement | Transactional stake/selection handling | Transactional server placement, wallet debit, potential return | Complete | `bets.js`; browser tested |
| Casino lobby | 5-column tiles, categories, search/sort, provider badges | 55 titles, filter chips, search, sort, favourites, playable badges | Complete | `Casino.tsx` |
| Slots lobby | Provider slot catalogue | 18 original 19X three-reel slots | Complete (19X engine) | No provider sessions |
| 1xGames / instant | Demo games, category tabs, max win labels | 55 playable originals, filters, max win, server rounds | Complete | `GAME_CATALOGUE.md` |
| Bingo | Bingo rooms with tickets and draws | Two 3×3 quick-bingo originals with line/full-house prizes | Complete | `bingo-bonanza`, `bingo-neon` |
| Poker | Multiplayer poker lobby | Video Poker Deluxe hold/draw and Hold'em Prime | Complete (RNG) | No multiplayer poker room |
| TV Games | Studio-style wheel/keno/table games | WheelBet, War of Elements, Keno and RNG tables | Complete (RNG) | Not live-dealer |
| Toto | 15-fixture pool | Toto 15 with 1/X/2 picks and tiered prizes | Complete (simulated) | Server-generated results |
| Lotto | Lottery draw games | Lotto 6/36 with tiered prizes | Complete | Server-generated draw |
| Scratch cards | Scratch-card catalogue | Three 9-cell 19X scratch cards | Complete | `scratch-gold`, `scratch-lucky`, `scratch-nova` |
| Hunting & Fishing | Fish/hunt shooting games | Reef Hunter and Shadow Hunt | Complete | Six-target RNG games |
| Other / Quick Play | Crash/arcade and fast games | Crash, Airball, Mines, Plinko and quick-play lobby | Complete | Category pages |
| Results / Statistics | Results archive and stats | Finished fixtures, catalogue counts and settled-round stats | Complete | `/results`, `/statistics` |
| Live casino | Hero carousel, filter chips, dealer cards | Seven in-house RNG tables with full play flows | Complete (RNG) | Not a live-dealer feed; certified provider still optional |
| Virtual sports | Simulated sport products | Six simulated 19X events with calibrated odds | Complete | No fabricated live feed |
| Registration | Phone/email/social, bonus choice, SMS | Email registration, referral, welcome allocation, age consent | Improved | No SMS/social/email verification |
| Login | Login form, recovery | Session login, rate limiting, demo access, recovery request | Complete | Email delivery absent; request goes to notifications |
| Password recovery | Email reset link | Account notification request; manual support verification | Functionally incomplete | Requires mail provider/token page |
| 2FA | Authenticator/SMS | Preference stored + notification | Functionally incomplete | No authenticator provisioning |
| Player dashboard | Wallet, bets, bonuses, history | Overview, balance, open bets, rounds, notifications, limits | Complete | `Overview.tsx` |
| Profile | Personal details, verification | Editable display/country/phone/marketing; protected email/username; KYC submission | Complete | Manual KYC record; provider document upload not integrated |
| Wallet | Deposit/withdraw/history | Coin ledger, filters, Add coins and withdrawal request entry points | Improved | Deposit/manual withdrawal review sandbox-ready; no automated payout |
| Deposit / QR review | Payment QR, amount, bonus tier, review | QR configuration, player request/UTR, Master review, percentage bonus, ledger/audit notifications | Complete (sandbox) | Live collection gated by `PAYMENTS_LIVE_ENABLED` and compliance |
| Withdrawal | Cash-out to player | UPI/bank request, KYC gate, Master approve/reject/mark-paid | Complete (manual) | Automated payment execution and reconciliation still required |
| Fantasy | Daily fantasy contests | Cricket salary-cap lineup, entries, scores, leaderboard, prizes, cancel/refund | Complete (sandbox) | Real player-stat feed required for paid contests |
| Bet history | Open/settled tickets | Open/won/lost/void cards with selections, settlement time and payout | Complete | No cash-out; 1X2 demo settlement is automatic |
| Game activity | Round history | Server rounds, outcomes, references, details | Complete | `Activity.tsx` |
| Notifications | All/unread/security | Notification centre, read/all, security tags | Complete | Global read updates currently affect global records |
| Security | Sessions, password, 2FA | Sessions, revoke, password, 2FA preference | Improved | Auth challenge not yet provisioned |
| Referrals | Referral links, rewards | Code, share, pending/rewarded, 1,000 coins each after first round | Complete | `referrals.js`; tested with smoke script |
| Support | Chat/tickets/FAQ | Ticket list, create, thread, reply; help centre | Complete | No live chat provider |
| Responsible gaming | Limits, self-exclusion, help | Daily/session limits, reality check, cool-off, self-exclusion | Complete | Limits apply to virtual credits |
| Help centre | Category/search/articles | 10 seeded articles, search, category filter, detail | Complete | Content from `shared/catalog.json` |
| Legal pages | Terms, privacy, AML, etc. | Terms, privacy, cookies, AML, bonus, affiliates, responsible | Complete | Not legal advice |
| Promotions | Deposit/cashback/free bet campaigns | Coin campaigns with terms, no cash value | Improved | Automated promo payout engine absent |
| Tournaments | Live leaderboards | Seeded tournament cards/standings, qualifiers linked | Complete | Automated qualification worker absent |
| Master Admin dashboard | Global analytics/network | Metrics, series, alerts, audit chain, export | Complete | `admin/Dashboard.tsx` |
| Revenue & risk | GGR/NGR, exposure, product mix | Sports/game GGR, open exposure, deposits, bonus cost, active players | Complete | `admin/Revenue.tsx`; scoped; `risk-smoke.mjs` |
| Risk limits | Stake/payout caps | Master-only `maxSportsStake` / `maxSportsPayout`, server-enforced and audited | Complete | Settings group + API enforcement |
| Delegated admin | Scoped admin dashboard | Same dashboard with server-derived scope | Complete | `getScopedAccountIds` |
| Admin account management | Restrictions, credits, roles | Search, suspend/restore, credit, role, revoke sessions | Complete | Tested 200 response and ledger update |
| Staff credentials | Invite/admin accounts | Master-only issuance, one-time login ID/password, copy handoff, revoke | Complete | Password shown once; admins cannot create staff logins |
| Network visualization | Hierarchy tree | Recursive tree with role and balance | Complete | Scope verified via API |
| Transfers | Request/approve network moves | Request/approve/reject workflow | Complete | Tested UI; server scope checks |
| Game catalogue admin | Visibility/featured | Status, featured, copy controls | Complete | Outcomes/RTP not editable |
| Content admin | CMS/promotions | Page and promotion editing, audit | Complete | Promotions are coin-funded only |
| Fantasy | Daily fantasy sports | Cricket salary-cap contests, lineup builder, entries, scoring, leaderboard, settlement, cancel/refund | Complete (sandbox) | Real player data/scoring provider still required |
| KYC | Identity verification | Submission, manual Master review, withdrawal gate | Complete (manual) | Provider/encrypted documents not integrated |
| Withdrawals | Withdrawal methods | UPI/bank request, KYC gate, approve/reject/mark-paid, ledger/audit | Complete (manual) | No automated payout execution |
| Credit admin | Manual adjustments | Player-only adjustment, reason, audit event | Complete | Browser test recorded 250 coins |
| Support admin | Assign/status/reply/internal | Status, priority, assignment, public/internal replies | Complete | Browser tested |
| Security centre | Sessions, failed logins, suspension | Events, chain status, revoke sessions | Complete | No forced password reset |
| Audit trail | Immutable history | Hash chain, paginated view, export, trigger | Complete | SQL tamper tests rejected |
| Configuration | Platform settings | Master-only settings, real-money lock | Complete | Real-money enable rejected |
| System health | API/DB/engine/status | Live health, memory, DB size, services, counts | Complete | No external provider health |
| Responsive | Desktop/tablet/mobile | Tested 320–2560 for overflow; mobile layouts | Complete | `RESPONSIVE_TEST_REPORT.md` |
| Accessibility | Keyboard, focus, labels | Skip link, focus rings, aria labels, reduced motion | Improved | Full WCAG audit still recommended |
| Real-money operation | Licensed wagering | Disabled and hard-locked | Legal/restricted | Requires licence/KYC/payments |
| Provider games | Certified integrations | All 55 titles are original 19X RNG games | Provider parity not connected | Requires provider contracts/session adapter |
| Sports settlement | Live results/settlement | Server demo worker finishes fixtures and settles 1X2 singles/accas with notifications and audit events | Improved | `backend/src/services/sportsbook.js`, `scripts/settlement-smoke.mjs`; no real feed or multi-market engine |

## Priority work remaining

1. Team totals/correct-score markets, live suspension and cash-out (requires multi-market pricing and real-feed integration).
2. Email/phone verification and password-reset delivery.
3. Automated promotion/tournament settlement engine.
4. Provider adapter contract and certified game sessions.
5. Translation catalogues and locale selector.
6. WCAG automation and screen-reader pass.
7. Real-money rails only after licensing and legal approval.

---

## Parity 2.0 update — 20 December 2026

See `docs/IXBET_PARITY_2_0_2026-12-20.md` for the detailed public-reference audit and implementation notes. Current status of previously open rows:

| Area | Reference behaviour | 19X implementation now | Status |
| --- | --- | --- | --- |
| Sports coverage | Cricket, football, tennis, Kabaddi, horse racing, many leagues | 13 sports, 72 house events including Kabaddi; live ESPN scores/cricket match centre kept information-only with no odds | **Complete (house events)**; licensed real-feed odds remain provider-blocked |
| Odds markets | 1X2, Double Chance, DNB, totals lines, BTTS, team totals, odd/even, Correct Score | Football 10 market families / 37 selections; other 3-way sports 1X2 + DC + DNB + Total; 2-way sports 1X2 + Total; live prices move with score/clock and hide impossible outcomes | **Complete (19X model)** |
| Bet types | Single, accumulator, multiple singles, system (2/3, 3/4…) | All four implemented; per-ticket stake/payout semantics; void-leg repricing for DNB draws; transactional wallet debits | **Complete** |
| Cash out | Early settlement on open bets with live offer | Live probability-model quotes (10% margin, 98% cap), `GET/POST /api/bets/:id/cashout`, wallet `bet_cashout` ledger, audits, UI in My bets + bet slip drawer, double-settle protection | **Complete** |
| Event pages | Match page with all markets, stats/timeline | `/event/:id` match centre with scoreboard, live progress, all market groups, 19X tracker stats/form/H2H/timeline; honest empty timeline for upcoming events | **Complete (house events)** |
| Live bid refresh | Real-time score/odds updates | Dynamic live clock/progress/prices; board refreshes every 15s; match centre every 12s; real ESPN live feed remains separate | **Complete (house events)** |
| Casino / card games | Slots, live casino, Indian card favourites | 59 playable 19X Originals, adding Andar Bahar, Teen Patti, Dragon Tiger, 7 Up 7 Down with server RNG, calibrated payouts and responsive tables | **Complete (19X originals)**; certified provider/live-dealer content remains external |
| Tournaments | Leaderboards and prize pools | Real standings computed from settled rounds; automatic top-five settlement on end with ledger/notifications/audit; empty state when no qualifying rounds | **Complete (automatic payout)** |
| Promotions | Deposit/bonus/cashback/promo codes | Promotions now only advertise implemented features: UPI deposits info, real tournaments, System Bet Builder, Cash Out Control, referral reward. Deposit-match/cashback/promo-code engine not built (compliance decision) | **Improved / honest scope** |
| 2FA | Authenticator / SMS | Real TOTP authenticator 2FA with QR setup, encrypted secret, hashed recovery codes, login challenge for local + Firebase sign-ins, disable flow, audits | **Complete (TOTP)**; SMS/WebAuthn optional |
| Homepage / navigation | Carousel, shortcuts, dense nav, mobile bottom nav | 3-slide hero carousel, 8-game quick strip, expanded More menu, mobile bottom bar, dynamic 59-game counts | **Improved** |
| Language selection | Multi-language incl. Hindi | Still English-only | **Functionally incomplete** — needs full translation catalogue + locale persistence |
| Real licensed operation | Licensed sportsbook, PSPs, KYC/AML, streaming | External blockers unchanged: licence/legal, real collection QR upload by operator, signed payment relay, KYC/AML provider/document vault, email/SMS, HA/PITR/monitoring/pen test, independent RTP certification, licensed odds/streaming/provider contracts | **External / NO-GO for licensed real-money** |

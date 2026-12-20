# Game Catalogue

Catalogue source: `shared/catalog.json`; database seed: `backend/db/seed.js`; production bootstrap: `backend/db/bootstrap.js`; catalogue builder: `scripts/build-catalog.mjs`.

All **59** catalogue titles are playable 19X Originals across 20 categories (including Indian card/dice favourites Andar Bahar, Teen Patti, Dragon Tiger and 7 Up 7 Down). Every title has a server-authoritative engine, a stake and bet-selection flow, a cryptographically random win/loss result, immediate settlement to the INR wallet and an immutable round record.

## Engine architecture

- `scripts/game-definitions.mjs` holds the raw rules for **45 calibrated titles** (18 slots, 6 virtuals, 7 table/wheel titles, 6 instant/scratch titles, 2 bingo, 2 TV, Toto, Lotto and 2 fishing titles).
- `scripts/calibrate-games.mjs` resolves those definitions into `shared/game-rules.json`:
  - slot paytables are solved **analytically** (exact expected line value × paylines × exact scatter/free-spin probability) so each title lands on its target RTP; slot payouts are not guessed or tuned by hand;
  - virtual-match odds are calibrated from Monte Carlo simulations of the match engine (70,000 simulated fixtures per market);
  - bingo line prizes, scratch payouts and the remaining engines are computed/verified against their published RTP.
- The backend executes `shared/game-rules.json` through `backend/src/services/games/*` (`slotMath`, `virtualMath`, `tables`, `instants`). The frontend receives the same rules payload from `GET /api/games` and renders each game's controls, paytables, betting board and result view from it.
- The remaining **14 dedicated originals** keep their own engines/routes: Crash Orbit, Airball, Mines Vault, Plinko Drop, Dice Roll, Coinflip, Hi-Lo, Lucky Ten, Blackjack Azure, Video Poker Deluxe, Andar Bahar, Teen Patti, Dragon Tiger and 7 Up 7 Down.

To regenerate after editing definitions: `node scripts/calibrate-games.mjs && node scripts/build-catalog.mjs`.

## Originals with dedicated engines (14)

| ID | Name | Category | Engine | Max win | Target RTP |
| --- | --- | --- | --- | --- | --- |
| `crash-orbit` | Crash Orbit | Crash | Server crash point; manual/auto cash-out | 1,000x | 98.0% |
| `airball-crash` | Airball | Crash | Server crash point; second crash theme | 1,000x | 98.0% |
| `mines-vault` | Mines Vault | Mines | 25-tile hidden-mine board; combinatorial multiplier | 2,231x at 3 mines | 97.0% |
| `plinko-drop` | Plinko Drop | Plinko | 8/10/12-row path × low/medium/high tables | 170x | 99.0% |
| `dice-roll` | Dice Roll | Dice | Roll 0–100, over/under with chosen target | 49.5x | 99.0% |
| `coin-flip` | Coinflip | Coinflip | Cryptographic heads/tails | 1.96x | 98.0% |
| `hi-lo` | Hi-Lo | Cards | Two-card draw; higher/lower, ties lose | 12x | 97.0% |
| `lucky-ten` | Lucky Ten | Lucky | Pick a digit 0–9; server draw | 9x | 90.0% |
| `blackjack-azure` | Blackjack Azure | Live Casino | Six-deck shoe; deal / hit / stand / double down / split (up to 4 hands; split aces get one card); blackjack 3:2; dealer stands on soft 17 | 2.5x | 95.7% (not certified) |
| `video-poker-deluxe` | Video Poker Deluxe | Poker | Five-card Jacks or Better; hold/draw; 9/6 paytable; server shoe | 250x | 98.0% |
| `andar-bahar` | Andar Bahar | Live Casino (RNG table) | Joker rank target; single 52-card shuffled deck dealt alternately to Andar/Bahar; first rank match wins; pays 1.87x / 1.99x | 1.99x | 96.5% |
| `teen-patti` | Teen Patti | Live Casino (RNG table) | Player vs dealer, three cards each from one 52-card deck; Trail > Pure sequence > Sequence > Colour > Pair > High card; tie returns stake; pays 1.93x | 1.93x | 96.5% |
| `dragon-tiger` | Dragon Tiger | Live Casino (RNG table) | One card each; higher card wins, equal rank = Tie; Dragon/Tiger 2.09x, Tie 12.55x | 12.55x | 96.5% |
| `seven-up-down` | 7 Up 7 Down | Dice | Two server dice; total 8–12 pays 2.31x, 2–6 pays 2.31x, exact 7 pays 5.79x | 5.79x | 96.38% |

## Slots (18)

Every slot has its own reel count, payline map, weighted symbol set, paytable, wild symbol and (where present) scatter/free-spin feature. Grid wins pay from the leftmost reel; wilds substitute for regular symbols; scatter symbols never pay a line but trigger free spins; free-spin wins are multiplied and added to the base spin.

| ID | Name | Grid | Paylines | Feature | Target RTP | Max win |
| --- | --- | --- | --- | --- | --- | --- |
| `nova-fruits` | Nova Fruits | 3×3 | 5 | — | 96.02% | 351x |
| `neon-fortune` | Neon Fortune | 5×3 | 10 | 8 FS @ 2x (3+ scatter) | 95.86% | 15,016x |
| `starlight-lines` | Starlight Lines | 5×3 | 25 | 10 FS @ 2x (3+ scatter) | 96.09% | 21,105x |
| `golden-nova` | Golden Nova | 5×3 | 15 | 8 FS @ 2x (3+ scatter) | 95.81% | 14,668x |
| `mystic-temple` | Mystic Temple | 5×3 | 20 | 8 FS @ 2x (3+ scatter) | 96.23% | 14,858x |
| `sakura-fortune` | Sakura Fortune | 4×3 | 12 | 10 FS @ 2x (3+ scatter) | 95.96% | 7,091x |
| `cyber-heist` | Cyber Heist | 5×3 | 20 | 8 FS @ 2x (3+ scatter) | 95.66% | 16,126x |
| `dragons-vault` | Dragon's Vault | 5×3 | 15 | 6 FS @ 3x (3+ scatter) | 96.26% | 8,872x |
| `frost-queen` | Frost Queen | 5×3 | 20 | 8 FS @ 2x (3+ scatter) | 96.36% | 12,719x |
| `cairo-nights` | Cairo Nights | 5×3 | 10 | 5 FS @ 2x (3+ scatter) | 95.82% | 9,884x |
| `jungle-spirit` | Jungle Spirit | 4×3 | 12 | 7 FS @ 2x (3+ scatter) | 96.13% | 4,390x |
| `aztec-eclipse` | Aztec Eclipse | 5×3 | 25 | 6 FS @ 2x (3+ scatter) | 96.28% | 8,947x |
| `neon-reels` | Neon Reels | 3×3 | 5 | — | 95.95% | 270x |
| `gilded-crown` | Gilded Crown | 5×3 | 15 | 10 FS @ 2x (3+ scatter) | 96.23% | 12,348x |
| `titans-gate` | Titan's Gate | 5×3 | 20 | 8 FS @ 3x (3+ scatter) | 95.50% | 14,555x |
| `lucky-lanterns` | Lucky Lanterns | 4×3 | 12 | 6 FS @ 2x (3+ scatter) | 96.16% | 4,125x |
| `crystal-cavern` | Crystal Cavern | 5×3 | 10 | 5 FS @ 2x (3+ scatter) | 96.28% | 9,551x |
| `phoenix-fire` | Phoenix Fire | 5×3 | 20 | 8 FS @ 2x (3+ scatter) | 95.83% | 12,655x |

## Virtual sports (6)

- **Racing (3):** Velocity Derby (6 horses), Speed Derby (8 lanes) and Greyhound Sprint (6 dogs). Pick a runner; the server draws the finishing order from weights derived from the calibrated odds. Every runner's odds return the published RTP. Includes a visual race replay and official finishing order.
- **Matches (3):** Virtual Football League, Virtual Basketball and Virtual Tennis Open. Each has **three fixtures per round** and real match markets — football 1X2 (home/draw/away), basketball and tennis moneyline (home/away). The player chooses a fixture and a selection.
  - Football simulates 90 minutes with a half-time score, full-time goals and a goal-minute timeline.
  - Basketball simulates four quarters plus overtime if tied.
  - Tennis simulates best-of-three sets with tiebreaks.
  - Odds are calibrated from simulated outcome probabilities (70k fixtures per market) to ~95.5% RTP.

| ID | Format | Markets | Target RTP | Max win |
| --- | --- | --- | --- | --- |
| `velocity-derby` | 6-runner race | Win | 96.23% | 25x |
| `speed-derby` | 8-lane race | Win | 95.47% | 32x |
| `greyhound-sprint` | 6-runner sprint | Win | 96.23% | 25x |
| `virtual-football` | 3 fixtures, match simulation | Home / Draw / Away | 95.44% | 4.61x |
| `virtual-basketball` | 3 fixtures, quarter simulation | Home / Away | 95.46% | 2.31x |
| `virtual-tennis` | 3 fixtures, best-of-three sets | Home / Away | 95.48% | 4.39x |

## RNG tables (7)

| ID | Name | Engine / markets | Max win | Target RTP |
| --- | --- | --- | --- | --- |
| `astra-roulette-live` | 19X Roulette | Single-zero European wheel (0–36). Red/black/odd/even/low/high 2x, dozens/columns 3x, straight numbers 0–36 pay 36x. | 36x | 97.3% |
| `baccarat-royale` | Baccarat Royale | Eight-deck shoe, standard third-card rules. Player 2x, Banker 1.95x, Tie 9x; Player Pair and Banker Pair 12x. Ties push Player/Banker. | 12x | 98.85% |
| `speed-baccarat` | Speed Baccarat | Same eight-deck engine with the faster table presentation. | 12x | 98.85% |
| `sicbo-nova` | Sic Bo Nova | Three dice, 31 bets: big/small/odd/even 2x, totals 4–17 with individual calibrated odds, Any Triple, specific triples and singles. Big/small/odd/even lose on any triple. | 208x | 96.53% |
| `holdem-prime` | Texas Hold'em Prime | Player versus dealer from a shuffled deck; shared five-card board; best seven-card hand wins. Win pays 1.95x; tie pushes. | 1.95x | 97.39% |
| `dream-wheel-live` | Dream Wheel | 24-segment RNG game-show wheel with a 10x top segment. | 10x | 96.25% |
| `wheel-of-astra` | Wheel of 19X | Original 24-segment multiplier wheel (0x–5x). | 5x | 97.92% |

Blackjack is a multi-step table under **Originals** above. These are **RNG tables, not live-dealer feeds**. Hold'em is a player-vs-dealer table, not a multiplayer poker room. Baccarat does not charge banker commission because the banker payout is already 1.95x.

## Instant games and scratch cards

| ID | Name | Engine | Max win | Target RTP |
| --- | --- | --- | --- | --- |
| `keno-blitz` | Keno Blitz | Pick 3 of 10; 3 drawn. 3/2/1 matches pay 25x / 2.5x / 0.6x. Includes quick pick. | 25x | 96.08% |
| `limbo-velocity` | Limbo Velocity | Choose a target from 1.2x to 100x; server draws `0.99/(1-u)`; hit the target to win it. | 100x | 99.0% |
| `tower-climb` | Tower Climb | Choose 1–5 floors; 72% survival per floor; payout = 0.97 / 0.72^floors. | 5.01x | 97.0% |
| `scratch-nova` | Scratch Nova | Nine-cell card; best matching trio of Star / 7 / Gem pays. | 64.92x | 95.51% |
| `scratch-gold` | Scratch Gold | Nine-cell card; best matching trio of Gold Bar / Crown / Gold Coin pays. | 101x | 95.19% |
| `scratch-lucky` | Scratch Lucky | Nine-cell card; best matching trio of Clover / Star / Coin pays. | 45.39x | 95.79% |

Scratch cards support cell-by-cell reveal and "Reveal all"; the card and payout are settled immediately by the server when the card is bought.

## Bingo (2)

| ID | Card | Draw | Prizes | Target RTP |
| --- | --- | --- | --- | --- |
| `bingo-bonanza` | 3×3 from 1–30 | 12 calls | 1 line 1.91x, 2 lines 5.1x, 3+ lines 5.1x, full house 5,000x | 96.41% |
| `bingo-neon` | 4×4 from 1–40 | 20 calls | 1 line 1.67x, 2 lines 3.48x, 3+ lines 8.36x, full house 2,500x | 96.11% |

Rows, columns and both diagonals count as lines.

## TV Games (2)

| ID | Name | Engine | Max win | Target RTP |
| --- | --- | --- | --- | --- |
| `tv-wheelbet` | WheelBet | 37-pocket colour/number wheel. Red/black 2x, zero 36x, exact number (0–36) 36x. | 36x | 97.3% |
| `war-of-elements` | War of Elements | Fire 1.8x, Water 3.5x, Earth 7x, Air 25x; winning force drawn from 1/payout weights. | 25x | 97.64% |

## Toto 15 and Lotto 6/36

| ID | Engine | Prize structure | Max win | Target RTP |
| --- | --- | --- | --- | --- |
| `toto-fifteen` | 15 virtual fixtures, 1/X/2 each, server-generated results. | 6→1x, 7→1.5x, 8→2.5x, 9→5x, 10→12x, 11→35x, 12→150x, 13→800x, 14→5,000x, 15→120,000x | 120,000x | 81.99% |
| `lotto-636` | Pick 6 of 36; server draws 6. | 2→1.5x, 3→5x, 4→50x, 5→1,000x, 6→50,000x | 50,000x | 81.06% |

Toto uses its own 15-fixture virtual pool embedded in the game rules, so the Toto board does not depend on the sportsbook fixture lifecycle.

## Hunting & Fishing (2)

| ID | Engine | Targets (payouts) | Max win | Target RTP |
| --- | --- | --- | --- | --- |
| `reef-hunter` | Pick one of six reef targets; server selects the catch from 1/payout weights. | Sardine 2x, Clownfish 4x, Sea Turtle 7x, Manta Ray 12x, Reef Shark 25x, Golden Marlin 50x | 50x | 96.51% |
| `shadow-hunt` | Same calibrated catch engine with a woodland theme. | Rabbit 2x, Fox 4x, Boar 7x, Stag 12x, Wolf 25x, Golden Eagle 50x | 50x | 96.51% |

## Engine and integrity guarantees

- Outcomes are generated in `backend/src/services/gameEngine.js` or `backend/src/services/games/*`; they are never supplied by the browser.
- Stakes are debited under an account row lock before a round starts; payouts are credited transactionally with settlement.
- Slot grids, free-spin sequences, virtual match scorelines, table cards/dice/wheels, lottery draws and catches are generated per round from `crypto` randomness.
- `GET /api/player/rounds` exposes recorded outcome summaries, while full blackjack/video-poker shoes remain server-side.
- The `settled_rounds_immutable` database trigger blocks changes to settled or void rounds.
- Crash, Mines, Blackjack and Video Poker abandoned rounds are voided and the stake refunded when a new round starts.
- Multi-step games reject a second action on a settled round with `409 round_settled`.

## Target RTP

The UI labels the RTP field **Target RTP** because these are simulation parameters, not certified return figures. Slot RTPs are exact analytic values for the published paytables; virtual-match, baccarat and hold'em values are estimates from the simulation-calibrated engines. Independent certification is not claimed.

## Test evidence

- `scripts/calibrate-games.mjs`: resolves all 45 rule-driven engines and prints the RTP/max-win table used above.
- `scripts/game-math-audit.mjs`: verifies coverage (45 rule engines + 14 dedicated = 59), catalogue metadata parity and 80 settled samples per engine with real win/loss variation.
- `scripts/all-games-smoke.mjs`: plays all **59/59** catalogue games through the API; every round settles and the wallet reconciles.
- `scripts/all-games-ui-smoke.mjs`: loads **59/59** game pages with no provider gate and plays a representative sample from every engine family.
- `scripts/responsive-game-audit.mjs`: 258 checks across all 59 game pages, match centre, promotions, tournaments, account routes and lobby routes at five widths; zero overflow and zero console errors.
- `scripts/special-games-smoke.mjs`, `scripts/blackjack-smoke.mjs`, `scripts/game-smoke.mjs` and the Playwright game preview capture cover the multi-step and special-game flows.

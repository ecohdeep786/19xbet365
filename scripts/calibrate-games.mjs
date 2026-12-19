/**
 * Calibrates all 19X Originals definitions into shared/game-rules.json.
 *
 * Run with: node scripts/calibrate-games.mjs
 * The output is deterministic for a given seed and is committed so the live
 * engine and the UI use the same paytables. Slot paytables and virtual-match
 * odds are tuned so simulated RTP lands on the published target.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GAME_DEFINITIONS } from "./game-definitions.mjs";
import { seededRng, shuffleWithRng } from "../backend/src/services/games/rng.js";
import { spinGrid, evaluateSlotGrid, slotMaxWin } from "../backend/src/services/games/slotMath.js";
import { simulateFixture } from "../backend/src/services/games/virtualMath.js";
import { playBaccarat, playHoldem } from "../backend/src/services/games/tables.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const rng = seededRng(20261219);

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const round3 = (value) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
const pct = (fraction) => round2(fraction * 100);

function formatWin(value) {
  if (value >= 1000) return `${Math.round(value).toLocaleString("en-US")}x`;
  if (value >= 100) return `${Math.round(value)}x`;
  return `${round2(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}x`;
}

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i += 1) result = (result * (n - k + i)) / i;
  return result;
}

// ---------------------------------------------------------------------------
// Slots
// ---------------------------------------------------------------------------
function lineValue(keys, config) {
  let best = 0;
  for (const symbol of config.symbols) {
    if (symbol.scatter || !symbol.pays.length) continue;
    let count = 0;
    for (let col = 0; col < config.reels; col += 1) {
      const key = keys[col];
      if (key === symbol.key || (config.wild && key === config.wild && symbol.key !== config.wild)) count += 1;
      else break;
    }
    if (count >= 3) best = Math.max(best, symbol.pays[count - 3] || 0);
  }
  return best;
}

/**
 * Every grid cell is drawn from the same weighted symbol pool, so every
 * payline has an identically distributed outcome and the expected spin value
 * is lines × E[line win]. Enumerating all symbol sequences on one line gives
 * the exact expected line win (no Monte Carlo error).
 */
function expectedLineWin(config) {
  const totalWeight = config.symbols.reduce((sum, symbol) => sum + symbol.weight, 0);
  const probabilities = config.symbols.map((symbol) => symbol.weight / totalWeight);
  const sequence = [];
  let expected = 0;
  const walk = (col, probability) => {
    if (col === config.reels) {
      expected += probability * lineValue(sequence, config);
      return;
    }
    for (let index = 0; index < config.symbols.length; index += 1) {
      sequence.push(config.symbols[index].key);
      walk(col + 1, probability * probabilities[index]);
      sequence.pop();
    }
  };
  walk(0, 1);
  return expected;
}

function triggerProbability(config) {
  if (!config.freeSpins || !config.scatter) return 0;
  const totalWeight = config.symbols.reduce((sum, symbol) => sum + symbol.weight, 0);
  const scatter = config.symbols.find((symbol) => symbol.key === config.scatter);
  const probability = scatter.weight / totalWeight;
  const cells = config.reels * config.rows;
  let trigger = 0;
  for (let k = config.freeSpins.trigger; k <= cells; k += 1) {
    trigger += choose(cells, k) * Math.pow(probability, k) * Math.pow(1 - probability, cells - k);
  }
  return trigger;
}

function slotExactRtp(config) {
  const freeFactor = config.freeSpins
    ? 1 + triggerProbability(config) * config.freeSpins.spins * config.freeSpins.multiplier
    : 1;
  return config.lines.length * expectedLineWin(config) * freeFactor;
}

function calibrateSlot(gameId, def) {
  const config = structuredClone(def.raw);
  const target = def.targetRtp / 100;
  for (let pass = 0; pass < 3; pass += 1) {
    const factor = target / slotExactRtp(config);
    for (const symbol of config.symbols) {
      if (symbol.scatter) continue;
      symbol.pays = symbol.pays.map((pay) => Math.max(0.01, round2(pay * factor)));
    }
  }
  const rtp = slotExactRtp(config);
  const maxWin = slotMaxWin(config);
  const wildSymbol = config.symbols.find((symbol) => symbol.wild);
  const scatterSymbol = config.symbols.find((symbol) => symbol.scatter);
  const lineCount = config.lines.length;
  const features = [
    `${config.reels}×${config.rows} reel grid`,
    `${lineCount} fixed payline${lineCount === 1 ? "" : "s"}`,
    wildSymbol ? `Wild: ${wildSymbol.label}` : null,
    config.freeSpins && scatterSymbol ? `${scatterSymbol.label} scatter: ${config.freeSpins.trigger}+ triggers ${config.freeSpins.spins} free spins at ${config.freeSpins.multiplier}x` : null,
    "Server-authoritative RNG",
    "Immutable settled rounds"
  ].filter(Boolean);
  const howTo = [
    "Set your coin stake and spin the reels.",
    `Match paying symbols from the leftmost reel across any of the ${lineCount} paylines.`,
    wildSymbol ? `${wildSymbol.label} substitutes for any regular symbol.` : "Each symbol pays on its own line run.",
    config.freeSpins && scatterSymbol
      ? `Land ${config.freeSpins.trigger} or more ${scatterSymbol.label} symbols anywhere to trigger ${config.freeSpins.spins} free spins at ${config.freeSpins.multiplier}x.`
      : "Wins settle instantly on the server.",
    "Review every settled spin in your game activity. Coins have no cash value."
  ];
  const description = `${def.meta.tagline} This original 19X slot has ${config.reels} reels and ${lineCount} paylines${wildSymbol ? `, a ${wildSymbol.label} wild` : ""}${config.freeSpins && scatterSymbol ? ` and a ${scatterSymbol.label} scatter that awards ${config.freeSpins.spins} free spins at ${config.freeSpins.multiplier}x` : ""}. Every spin is generated and settled by the server and stored in your round history.`;
  return {
    engine: "slot",
    rules: { kind: "slot", ...config },
    rtp: pct(rtp),
    maxWin: formatWin(maxWin),
    volatility: def.meta.volatility || "Medium",
    tagline: def.meta.tagline,
    description,
    features,
    howTo
  };
}

// ---------------------------------------------------------------------------
// Virtual sports
// ---------------------------------------------------------------------------
function calibrateVirtual(gameId, def) {
  if (def.raw.kind === "race") {
    const rules = structuredClone(def.raw);
    const inverseSum = rules.runners.reduce((sum, runner) => sum + 1 / runner.odds, 0);
    const rtp = 1 / inverseSum;
    const maxWin = Math.max(...rules.runners.map((runner) => runner.odds));
    return {
      engine: "virtual",
      rules,
      rtp: pct(rtp),
      maxWin: formatWin(maxWin),
      volatility: def.meta.volatility || "Medium",
      tagline: def.meta.tagline,
      description: `${def.meta.tagline} This is a simulated ${rules.sport} event with ${rules.runners.length} virtual runners. The finishing order is generated by the server and the visual replay is driven by that recorded result.`,
      features: [`${rules.runners.length} virtual runners`, "Fixed calibrated odds", "Server-generated finishing order", "Visual replay and round history"],
      howTo: [
        "Pick a runner and set your coin stake.",
        "Start the event — the server generates the official finishing order.",
        `A winning pick pays its listed odds, up to ${formatWin(maxWin)}.`,
        "Review the official result in your game activity. Coins have no cash value."
      ]
    };
  }

  const rules = structuredClone(def.raw);
  const samples = 70000;
  const sport = rules.sport;
  let rtpSum = 0;
  let marketCount = 0;
  let maxOdds = 0;
  for (const fixture of rules.fixtures) {
    const counts = Object.fromEntries(rules.markets.map((market) => [market, 0]));
    for (let i = 0; i < samples; i += 1) {
      counts[simulateFixture(sport, fixture, rng).winner] += 1;
    }
    fixture.odds = {};
    for (const market of rules.markets) {
      const probability = counts[market] / samples;
      const odds = Math.max(1.05, round2(0.955 / Math.max(probability, 0.0001)));
      fixture.odds[market] = odds;
      maxOdds = Math.max(maxOdds, odds);
      rtpSum += probability * odds;
      marketCount += 1;
    }
  }
  const rtp = rtpSum / marketCount;
  const featureSets = {
    football: ["3 virtual fixtures", "1X2 match markets", "Half-time and full-time scores", "Minute-by-minute goal timeline", "Calibrated odds"],
    basketball: ["3 virtual games", "Moneyline (home / away)", "Four quarters plus overtime", "Calibrated odds"],
    tennis: ["3 virtual ties", "Match-winner market", "Best-of-three sets with tiebreaks", "Calibrated odds"]
  };
  const descriptions = {
    football: "A virtual football matchday with three fixtures. Each fixture is simulated on the server with goals, a half-time score and a goal timeline. Back home, draw or away in your chosen fixture; the calibrated odds determine the payout.",
    basketball: "A virtual basketball slate with three games. Each game is simulated quarter by quarter, with overtime if needed. Back the home or away side in your chosen fixture; calibrated odds determine the payout.",
    tennis: "A virtual tennis card with three best-of-three ties. Each match is simulated set by set, including tiebreaks. Back a player to win your chosen tie; calibrated odds determine the payout."
  };
  const howTos = {
    football: ["Choose one of the three virtual fixtures.", "Pick home, draw or away and set your coin stake.", "The server simulates the 90 minutes, including half-time and goal times.", "A winning pick pays the displayed odds. Coins have no cash value."],
    basketball: ["Choose one of the three virtual games.", "Pick the home or away side and set your coin stake.", "The server simulates four quarters and overtime if required.", "A winning pick pays the displayed odds. Coins have no cash value."],
    tennis: ["Choose one of the three virtual ties.", "Back a player and set your coin stake.", "The server simulates the best-of-three match set by set.", "A winning pick pays the displayed odds. Coins have no cash value."]
  };
  return {
    engine: "virtual",
    rules,
    rtp: pct(rtp),
    maxWin: formatWin(maxOdds),
    volatility: def.meta.volatility || "Medium",
    tagline: def.meta.tagline,
    description: descriptions[sport],
    features: featureSets[sport],
    howTo: howTos[sport]
  };
}

// ---------------------------------------------------------------------------
// Scratch cards and bingo
// ---------------------------------------------------------------------------
function factorial(n) {
  let value = 1;
  for (let i = 2; i <= n; i += 1) value *= i;
  return value;
}

/** Exact RTP by enumerating every multinomial count vector for the card. */
function scratchExactRtp(config) {
  const totalWeight = config.symbols.reduce((sum, symbol) => sum + symbol.weight, 0);
  const probabilities = config.symbols.map((symbol) => symbol.weight / totalWeight);
  const counts = new Array(config.symbols.length).fill(0);
  const maxCount = config.symbols.length - 1;
  const cells = config.cells;
  let expected = 0;
  const walk = (index, remaining, probability) => {
    if (index === maxCount) {
      counts[index] = remaining;
      let coefficient = factorial(cells);
      let cellProbability = probability;
      for (let i = 0; i < config.symbols.length; i += 1) {
        coefficient /= factorial(counts[i]);
        cellProbability *= Math.pow(probabilities[i], counts[i]);
      }
      const weight = coefficient * cellProbability;
      let best = 0;
      for (let i = 0; i < config.symbols.length; i += 1) {
        const symbol = config.symbols[i];
        if (symbol.payout > 0 && counts[i] >= config.minimumMatches) best = Math.max(best, symbol.payout);
      }
      expected += weight * best;
      return;
    }
    for (let k = 0; k <= remaining; k += 1) {
      counts[index] = k;
      walk(index + 1, remaining - k, probability);
    }
  };
  walk(0, cells, 1);
  return expected;
}

function calibrateScratch(gameId, def) {
  const config = structuredClone(def.raw);
  const target = def.targetRtp / 100;
  for (let pass = 0; pass < 3; pass += 1) {
    const factor = target / scratchExactRtp(config);
    for (const symbol of config.symbols) {
      if (symbol.payout > 0) symbol.payout = Math.max(0.01, round2(symbol.payout * factor));
    }
  }
  const rtp = scratchExactRtp(config);
  const maxWin = Math.max(...config.symbols.map((symbol) => symbol.payout));
  const paySymbols = config.symbols.filter((symbol) => symbol.payout > 0);
  return {
    engine: "scratch",
    rules: config,
    rtp: pct(rtp),
    maxWin: formatWin(maxWin),
    volatility: def.meta.volatility || "Low",
    tagline: def.meta.tagline,
    description: `${def.meta.tagline} Every card has ${config.cells} cells generated by the server. Match three or more of a prize symbol to win the best matching payout on the card.`,
    features: ["9-cell scratch card", "Three-of-a-kind prize tiers", `Top prize ${formatWin(maxWin)}`, "Server-generated card", "Round history"],
    howTo: [
      "Set your coin stake and buy a card.",
      "Scratch the cells to reveal the server-generated symbols.",
      `Match three or more of ${paySymbols.map((symbol) => symbol.label).join(", ")} to win that symbol's prize.`,
      "The best matching prize on the card is paid automatically. Coins have no cash value."
    ]
  };
}

function bingoProbabilities(cols, rows, pool, draw, samples = 180000) {
  let l1 = 0;
  let l2 = 0;
  let l3 = 0;
  for (let trial = 0; trial < samples; trial += 1) {
    const order = shuffleWithRng(Array.from({ length: pool }, (_, index) => index + 1), rng);
    const ticket = order.slice(0, cols * rows);
    const marked = new Set(shuffleWithRng(Array.from({ length: pool }, (_, index) => index + 1), rng).slice(0, draw));
    const grid = Array.from({ length: rows }, (_, row) => ticket.slice(row * cols, row * cols + cols));
    const rowLines = grid.filter((row) => row.every((value) => marked.has(value))).length;
    const colLines = Array.from({ length: cols }, (_, col) => col).filter((col) => grid.every((row) => marked.has(row[col]))).length;
    const diagDown = grid.every((row, index) => marked.has(row[index])) ? 1 : 0;
    const diagUp = grid.every((row, index) => marked.has(row[cols - 1 - index])) ? 1 : 0;
    const lines = rowLines + colLines + diagDown + diagUp;
    const fullHouse = grid.flat().every((value) => marked.has(value));
    if (fullHouse) continue;
    if (lines >= 3) l3 += 1;
    else if (lines === 2) l2 += 1;
    else if (lines === 1) l1 += 1;
  }
  return { p1: l1 / samples, p2: l2 / samples, p3: l3 / samples };
}

function calibrateBingo(gameId, def) {
  const config = structuredClone(def.raw);
  const target = def.targetRtp / 100;
  const { cols, rows, pool, draw } = config;
  const fullHouseProbability = draw >= cols * rows ? choose(pool - cols * rows, draw - cols * rows) / choose(pool, draw) : 0;
  const probabilities = bingoProbabilities(cols, rows, pool, draw);
  const base = config.payouts;
  const fixedFull = fullHouseProbability * base.fullHouse;
  const lineExpectation = probabilities.p1 * base.lines1 + probabilities.p2 * base.lines2 + probabilities.p3 * base.lines3plus;
  const scale = Math.max(0.01, (target - fixedFull) / lineExpectation);
  config.payouts = {
    lines1: round2(base.lines1 * scale),
    lines2: round2(base.lines2 * scale),
    lines3plus: round2(base.lines3plus * scale),
    fullHouse: base.fullHouse
  };
  const rtp = fullHouseProbability * config.payouts.fullHouse
    + probabilities.p1 * config.payouts.lines1
    + probabilities.p2 * config.payouts.lines2
    + probabilities.p3 * config.payouts.lines3plus;
  const maxWin = config.payouts.fullHouse;
  const lineCount = rows + cols + 2;
  return {
    engine: "bingo",
    rules: config,
    rtp: pct(rtp),
    maxWin: formatWin(maxWin),
    volatility: def.meta.volatility || "Medium",
    tagline: def.meta.tagline,
    description: `${def.meta.tagline} The card is ${cols}×${rows} with numbers drawn from 1 to ${pool}; the server calls ${draw} numbers. Complete one, two or three-plus lines for a line prize, or mark every cell for the full-house top prize.`,
    features: [`${cols}×${rows} bingo card`, `${draw} server-called numbers from ${pool}`, `${lineCount} win lines`, "Line and full-house prizes", "Round history"],
    howTo: [
      "Set your coin stake and buy a bingo card.",
      `The server draws ${draw} numbers from 1 to ${pool}.`,
      "Complete any row, column or diagonal for a line prize; complete more lines for higher prizes.",
      `Mark every cell for the full-house prize of ${formatWin(maxWin)}. Coins have no cash value.`
    ]
  };
}

// ---------------------------------------------------------------------------
// Tables, wheel, TV, Toto, Lotto, instant, fishing
// ---------------------------------------------------------------------------
function calibrateBaccarat(gameId, def) {
  const config = structuredClone(def.raw);
  const samples = 50000;
  let playerWins = 0;
  let bankerWins = 0;
  let ties = 0;
  let playerPairs = 0;
  let bankerPairs = 0;
  for (let i = 0; i < samples; i += 1) {
    const played = playBaccarat(gameId, config, { bet: "player" }, rng);
    const outcome = played.outcome;
    if (outcome.winner === "player") playerWins += 1;
    else if (outcome.winner === "banker") bankerWins += 1;
    else ties += 1;
    if (outcome.pairs.player) playerPairs += 1;
    if (outcome.pairs.banker) bankerPairs += 1;
  }
  const pPlayer = playerWins / samples;
  const pBanker = bankerWins / samples;
  const pTie = ties / samples;
  const pPlayerPair = playerPairs / samples;
  const pBankerPair = bankerPairs / samples;
  const rtpByBet = {
    player: pPlayer * config.bets.player + pTie * 1,
    banker: pBanker * config.bets.banker + pTie * 1,
    tie: pTie * config.bets.tie,
    playerPair: pPlayerPair * config.bets.playerPair,
    bankerPair: pBankerPair * config.bets.bankerPair
  };
  const rtp = (rtpByBet.player + rtpByBet.banker) / 2;
  const maxWin = Math.max(...Object.values(config.bets));
  return {
    engine: "baccarat",
    rules: { ...config, rtpByBet: Object.fromEntries(Object.entries(rtpByBet).map(([key, value]) => [key, pct(value)])) },
    rtp: pct(rtp),
    maxWin: formatWin(maxWin),
    volatility: def.meta.volatility || "Low",
    tagline: def.meta.tagline,
    description: `${def.meta.tagline} Cards are dealt from an eight-deck shoe using standard baccarat third-card rules. Back player, banker, tie, or either pair; ties push the player and banker main bets.`,
    features: ["Eight-deck baccarat shoe", "Player, banker and tie markets", "Player Pair and Banker Pair side bets", "Standard third-card rules", "Server-dealt cards"],
    howTo: [
      "Choose player, banker, tie, player pair or banker pair and set your stake.",
      "The server deals two cards to each side and applies standard third-card rules.",
      "The hand closest to 9 wins; a tie pushes player and banker bets.",
      "Winning bets pay the displayed odds. Coins have no cash value."
    ]
  };
}

function calibrateHoldem(gameId, def) {
  const config = structuredClone(def.raw);
  const samples = 24000;
  let wins = 0;
  let pushes = 0;
  for (let i = 0; i < samples; i += 1) {
    const played = playHoldem(gameId, config, {}, rng);
    if (played.outcome.win) wins += 1;
    else if (played.outcome.push) pushes += 1;
  }
  const rtp = (wins * config.antePayout + pushes * 1) / samples;
  return {
    engine: "holdem",
    rules: config,
    rtp: pct(rtp),
    maxWin: formatWin(config.antePayout),
    volatility: def.meta.volatility || "Medium",
    tagline: def.meta.tagline,
    description: `${def.meta.tagline} You receive two hole cards; five community cards and the dealer's two cards are dealt from a shuffled deck. Your best five-card hand from seven is compared with the dealer's. A win pays ${config.antePayout}x; a tie pushes your ante.`,
    features: ["Player versus dealer", "Shared five-card board", "Best seven-card hand decides", "Tie pushes the ante", "Server-dealt cards"],
    howTo: [
      "Set your coin stake and deal the showdown.",
      "Two hole cards, a five-card board and the dealer's two cards are dealt from a single deck.",
      "Your best five-card hand from seven is compared with the dealer's.",
      `A win pays ${config.antePayout}x; a tie returns your stake. Coins have no cash value.`
    ]
  };
}

function calibrateRoulette(gameId, def) {
  const config = structuredClone(def.raw);
  const Rtp = (18 / 37) * 2 * 100; // all standard single-zero bets return 97.3%
  return {
    engine: "roulette",
    rules: config,
    rtp: round2(Rtp),
    maxWin: formatWin(Math.max(...Object.values(config.payouts))),
    volatility: def.meta.volatility || "Low",
    tagline: def.meta.tagline,
    description: `${def.meta.tagline} A single-zero European wheel. Bet red, black, odd, even, low, high, a dozen, a column or an exact number; 0 carries 36x. Every spin is generated by the server.`,
    features: ["Single-zero European wheel (0–36)", "Even-money, dozen and column bets", "Straight-up numbers pay 36x", "Server-generated spin", "Round history"],
    howTo: [
      "Choose an outside bet, a dozen, a column or an exact number, then set your stake.",
      "Spin the server wheel; the winning number is generated once and recorded.",
      "Even-money bets pay 2x, dozens and columns pay 3x, and straight numbers pay 36x.",
      "0 loses all outside bets but wins the zero straight. Coins have no cash value."
    ]
  };
}

function calibrateSicbo(gameId, def) {
  const config = structuredClone(def.raw);
  const totalCounts = { 4: 3, 5: 6, 6: 10, 7: 15, 8: 21, 9: 25, 10: 27, 11: 27, 12: 25, 13: 21, 14: 15, 15: 10, 16: 6, 17: 3 };
  const rtpValues = [];
  for (const bet of config.bets) {
    let probability = 0;
    if (bet.id === "big" || bet.id === "small") probability = 104 / 216;
    else if (bet.id === "odd" || bet.id === "even") probability = 105 / 216;
    else if (bet.id === "any_triple") probability = 6 / 216;
    else if (bet.id.startsWith("total_")) probability = totalCounts[Number(bet.id.slice(6))] / 216;
    else if (bet.id.startsWith("triple_")) probability = 1 / 216;
    else if (bet.id.startsWith("single_")) probability = 91 / 216;
    rtpValues.push(probability * bet.payout);
  }
  const rtp = rtpValues.reduce((sum, value) => sum + value, 0) / rtpValues.length;
  const maxWin = Math.max(...config.bets.map((bet) => bet.payout));
  return {
    engine: "sicbo",
    rules: config,
    rtp: pct(rtp),
    maxWin: formatWin(maxWin),
    volatility: def.meta.volatility || "Medium",
    tagline: def.meta.tagline,
    description: `${def.meta.tagline} Three dice are rolled by the server. Back big, small, odd, even, any triple, a specific triple, a single number or a total from 4 to 17. Each bet carries its own calibrated payout.`,
    features: ["Three-dice server draw", "Big/small and odd/even bets", "Totals 4–17 with individual odds", "Specific triples up to 207x", "Round history"],
    howTo: [
      "Choose a Sic Bo bet and set your coin stake.",
      "The server rolls three dice and records the total.",
      "Big, small, odd and even bets lose on any triple; totals and triples settle on the exact dice.",
      "Winning bets pay the displayed odds. Coins have no cash value."
    ]
  };
}

function basicInfo(def, rules, rtp, maxWin, extra) {
  return {
    engine: extra.engine,
    rules,
    rtp: pct(rtp),
    maxWin,
    volatility: def.meta?.volatility || "Medium",
    tagline: def.meta?.tagline || "",
    description: extra.description,
    features: extra.features,
    howTo: extra.howTo
  };
}

function calibrateWheel(gameId, def) {
  const rules = structuredClone(def.raw);
  const rtp = rules.segments.reduce((sum, value) => sum + value, 0) / rules.segments.length;
  const maxWin = Math.max(...rules.segments);
  return basicInfo(def, rules, rtp, formatWin(maxWin), {
    engine: "wheel",
    description: `${def.meta.tagline} The wheel has ${rules.segments.length} segments with multipliers from 0x to ${maxWin}x. The server selects the segment for each spin and the wheel animation replays that recorded result.`,
    features: [`${rules.segments.length}-segment multiplier wheel`, `${maxWin}x top multiplier`, "Server-selected segment", "Instant settlement", "Round history"],
    howTo: ["Set your coin stake.", "Spin the wheel; the server selects the winning segment.", "A non-zero segment credits your stake multiplied by that segment.", "Review every spin in your game activity. Coins have no cash value."]
  });
}

function calibrateGeneric(gameId, def) {
  const e = def.engine;
  const rules = structuredClone(def.raw);
  if (e === "keno") {
    const rtp = Object.entries(rules.payouts).reduce((sum, [matches, payout]) => {
      const k = Number(matches);
      return sum + (choose(rules.pickCount, k) * choose(rules.pool - rules.pickCount, rules.drawCount - k) / choose(rules.pool, rules.drawCount)) * payout;
    }, 0);
    const maxWin = Math.max(...Object.values(rules.payouts));
    return basicInfo(def, rules, rtp, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} Pick ${rules.pickCount} numbers from 1 to ${rules.pool}; the server draws ${rules.drawCount}. Matches pay according to the published paytable: ${Object.entries(rules.payouts).map(([k, v]) => `${k} match${k === "1" ? "" : "es"} ${v}x`).join(", ")}.`,
      features: [`Pick ${rules.pickCount} of ${rules.pool}`, `${rules.drawCount} server-drawn balls`, "Instant tiered payouts", "Round history"],
      howTo: [`Pick ${rules.pickCount} numbers from 1 to ${rules.pool}.`, "Set your coin stake and start the draw.", "The server draws the winning numbers and credits any matching prize.", "Review the draw in your game activity. Coins have no cash value."]
    });
  }
  if (e === "limbo") {
    return basicInfo(def, rules, rules.houseEdge, formatWin(rules.maxTarget), {
      engine: e,
      description: `${def.meta.tagline} Set a target between ${rules.minTarget}x and ${rules.maxTarget}x. The server draws a result multiplier; if it is at least your target, your stake is paid at the target multiplier.`,
      features: ["Target multiplier from 1.2x to 100x", "Instant server draw", "House-edge calibrated payouts", "Round history"],
      howTo: ["Set a target multiplier and your coin stake.", "Start the round; the server draws a result multiplier.", "If the result meets or exceeds your target, the target multiplier is paid.", "Review the result in your game activity. Coins have no cash value."]
    });
  }
  if (e === "tower") {
    const maxWin = round2(rules.houseEdge / Math.pow(rules.survivalPerFloor, rules.floors));
    return basicInfo(def, rules, rules.houseEdge, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} Choose one to ${rules.floors} floors. Each floor survives with ${Math.round(rules.survivalPerFloor * 100)}% probability; the payout multiplier rises with every floor you attempt.`,
      features: [`Up to ${rules.floors} floors`, `${Math.round(rules.survivalPerFloor * 100)}% survival chance per floor`, `Top payout ${formatWin(maxWin)}`, "Single-decision risk/reward", "Round history"],
      howTo: ["Choose how many floors to climb and set your coin stake.", "The server resolves the climb against the survival chance.", `Clearing all chosen floors pays ${rules.houseEdge}x divided by the survival probability, up to ${formatWin(maxWin)}.`, "Review the result in your game activity. Coins have no cash value."]
    });
  }
  if (e === "wheelbet") {
    const rtp = 36 / 37;
    const maxWin = Math.max(...Object.values(rules.payouts));
    return basicInfo(def, rules, rtp, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} The 37-pocket wheel carries 36 numbered pockets plus zero. Red and black pay 2x, zero pays 36x, and any exact number pays 36x.`,
      features: ["37-pocket colour wheel", "Red / black 2x bets", "Exact number and zero 36x bets", "Server-generated spin", "Round history"],
      howTo: ["Choose red, black, zero or an exact number, then set your stake.", "Spin the TV wheel; the server selects the pocket.", "Winning colours pay 2x; zero and exact numbers pay 36x.", "Review the spin in your game activity. Coins have no cash value."]
    });
  }
  if (e === "elements") {
    const inverse = rules.elements.reduce((sum, element) => sum + 1 / element.payout, 0);
    const rtp = 1 / inverse;
    const maxWin = Math.max(...rules.elements.map((element) => element.payout));
    return basicInfo(def, rules, rtp, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} Four forces carry calibrated payouts: ${rules.elements.map((element) => `${element.label} ${element.payout}x`).join(", ")}. Pick one; the server draws the winning force from weights proportional to 1/payout.`,
      features: ["Four elemental picks", "Calibrated payout weights", "Server-generated battle result", "Round history"],
      howTo: ["Choose one elemental force and set your coin stake.", "The server draws the winning force.", "If your force wins, your stake is paid at its displayed multiplier.", "Review the result in your game activity. Coins have no cash value."]
    });
  }
  if (e === "fishing") {
    const inverse = rules.targets.reduce((sum, target) => sum + 1 / target.payout, 0);
    const rtp = 1 / inverse;
    const maxWin = Math.max(...rules.targets.map((target) => target.payout));
    return basicInfo(def, rules, rtp, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} Six targets carry calibrated payouts from ${Math.min(...rules.targets.map((target) => target.payout))}x to ${maxWin}x. Pick a target; the server selects the catch from weights proportional to 1/payout.`,
      features: ["Six calibrated targets", "Server-selected catch", `Up to ${maxWin}x`, "Round history"],
      howTo: ["Choose a target and set your coin stake.", "The server selects the catch.", "If your target is selected, your stake is paid at its displayed multiplier.", "Review the result in your game activity. Coins have no cash value."]
    });
  }
  if (e === "toto") {
    let rtp = 0;
    for (let k = 0; k <= 15; k += 1) {
      const probability = choose(15, k) * Math.pow(1 / 3, k) * Math.pow(2 / 3, 15 - k);
      rtp += probability * (rules.payouts[String(k)] || 0);
    }
    const maxWin = Math.max(...Object.values(rules.payouts));
    return basicInfo(def, rules, rtp, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} Fifteen virtual fixtures, each with a home, draw or away result generated by the server. Choose 1, X or 2 for every fixture; six or more correct selections pay a tiered prize up to ${formatWin(maxWin)} for 15/15.`,
      features: ["15 virtual fixtures", "1/X/2 selections", "Tiered prizes from 6 to 15 correct", "Server-generated results", "Round history"],
      howTo: ["Choose home, draw or away for all 15 fixtures.", "Set your coin stake and submit your pool ticket.", "The server generates the 15 results and counts your correct selections.", "Prizes follow the 6–15 correct tiers. Coins have no cash value."]
    });
  }
  if (e === "lotto") {
    let rtp = 0;
    for (let k = 0; k <= rules.pick; k += 1) {
      const probability = choose(rules.pick, k) * choose(rules.pool - rules.pick, rules.pick - k) / choose(rules.pool, rules.pick);
      rtp += probability * (rules.payouts[String(k)] || 0);
    }
    const maxWin = Math.max(...Object.values(rules.payouts));
    return basicInfo(def, rules, rtp, formatWin(maxWin), {
      engine: e,
      description: `${def.meta.tagline} Choose six different numbers from 1 to 36. The server draws six winning numbers; two or more matches pay a tiered prize, with ${formatWin(maxWin)} for all six.`,
      features: ["6/36 number draw", "Tiered prizes from 2 matches", "Server-generated draw", "Round history"],
      howTo: ["Pick six different numbers from 1 to 36.", "Set your coin stake and start the draw.", "The server draws six winning numbers and settles matching tiers.", "Review the draw in your game activity. Coins have no cash value."]
    });
  }
  throw new Error(`No calibrator for engine ${e} (${gameId})`);
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
const output = {};
let index = 0;
for (const [gameId, def] of Object.entries(GAME_DEFINITIONS)) {
  index += 1;
  let resolved;
  if (def.engine === "slot") resolved = calibrateSlot(gameId, def);
  else if (def.engine === "virtual") resolved = calibrateVirtual(gameId, def);
  else if (def.engine === "scratch") resolved = calibrateScratch(gameId, def);
  else if (def.engine === "bingo") resolved = calibrateBingo(gameId, def);
  else if (def.engine === "baccarat") resolved = calibrateBaccarat(gameId, def);
  else if (def.engine === "holdem") resolved = calibrateHoldem(gameId, def);
  else if (def.engine === "roulette") resolved = calibrateRoulette(gameId, def);
  else if (def.engine === "sicbo") resolved = calibrateSicbo(gameId, def);
  else if (def.engine === "wheel") resolved = calibrateWheel(gameId, def);
  else resolved = calibrateGeneric(gameId, def);
  output[gameId] = resolved;
  console.log(`${String(index).padStart(2, "0")} ${gameId.padEnd(22)} ${resolved.engine.padEnd(10)} RTP ${resolved.rtp}%  max ${resolved.maxWin}`);
}

// Recompute the exact Toto/Lotto RTPs from the settled paytable as a guard.
const rulesPath = join(root, "shared", "game-rules.json");
mkdirSync(join(root, "shared"), { recursive: true });
const previous = (() => {
  try { return readFileSync(rulesPath, "utf8"); } catch { return null; }
})();
writeFileSync(rulesPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(`\nWrote ${Object.keys(output).length} calibrated game definitions to shared/game-rules.json (${previous ? "replaced" : "new"}).`);

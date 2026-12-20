/**
 * 19X Sports pricing and settlement engine (Sportsbook 2.0).
 *
 * The seeded sportsbook stores 1X2 odds. Every other market is derived
 * deterministically from those odds, the fixture id and (for live events) the
 * current score and elapsed time. The same model powers the public board, bet
 * placement quotes, match-centre probabilities, cash-out offers and final
 * settlement, so all surfaces agree without storing a second odds table.
 *
 * All events are 19X Sports house events (is_demo = true). Real ESPN feed
 * matches never pass through this module for pricing.
 */

export const MARKET_LABELS = {
  "1x2": "1X2",
  double_chance: "Double Chance",
  draw_no_bet: "Draw No Bet",
  "totals_1.5": "Total Goals 1.5",
  "totals_2.5": "Total Goals 2.5",
  "totals_3.5": "Total Goals 3.5",
  btts: "Both Teams To Score",
  odd_even: "Total Goals Odd/Even",
  "team_totals_1.5": "Team Total Goals 1.5",
  correct_score: "Correct Score",
  total: "Total"
};

const CORRECT_SCORES = [
  ["cs_0_0", "0-0", 0, 0],
  ["cs_1_0", "1-0", 1, 0],
  ["cs_2_0", "2-0", 2, 0],
  ["cs_2_1", "2-1", 2, 1],
  ["cs_3_0", "3-0", 3, 0],
  ["cs_3_1", "3-1", 3, 1],
  ["cs_3_2", "3-2", 3, 2],
  ["cs_0_1", "0-1", 0, 1],
  ["cs_0_2", "0-2", 0, 2],
  ["cs_1_2", "1-2", 1, 2],
  ["cs_0_3", "0-3", 0, 3],
  ["cs_1_3", "1-3", 1, 3],
  ["cs_2_2", "2-2", 2, 2],
  ["cs_3_3", "3-3", 3, 3]
];

export const SELECTION_META = (() => {
  const meta = {
    home: { market: "1x2", name: "Home", short: "1" },
    draw: { market: "1x2", name: "Draw", short: "X" },
    away: { market: "1x2", name: "Away", short: "2" },
    "1x": { market: "double_chance", name: "Home or Draw", short: "1X" },
    "12": { market: "double_chance", name: "Home or Away", short: "12" },
    x2: { market: "double_chance", name: "Draw or Away", short: "X2" },
    dnb_home: { market: "draw_no_bet", name: "Home (Draw No Bet)", short: "Home DNB" },
    dnb_away: { market: "draw_no_bet", name: "Away (Draw No Bet)", short: "Away DNB" },
    over15: { market: "totals_1.5", name: "Over 1.5 Goals", short: "O 1.5", line: 1.5 },
    under15: { market: "totals_1.5", name: "Under 1.5 Goals", short: "U 1.5", line: 1.5 },
    over25: { market: "totals_2.5", name: "Over 2.5 Goals", short: "O 2.5", line: 2.5 },
    under25: { market: "totals_2.5", name: "Under 2.5 Goals", short: "U 2.5", line: 2.5 },
    over35: { market: "totals_3.5", name: "Over 3.5 Goals", short: "O 3.5", line: 3.5 },
    under35: { market: "totals_3.5", name: "Under 3.5 Goals", short: "U 3.5", line: 3.5 },
    btts_yes: { market: "btts", name: "Both Teams to Score - Yes", short: "BTTS Yes" },
    btts_no: { market: "btts", name: "Both Teams to Score - No", short: "BTTS No" },
    odd: { market: "odd_even", name: "Odd Total Goals", short: "Odd" },
    even: { market: "odd_even", name: "Even Total Goals", short: "Even" },
    home_over15: { market: "team_totals_1.5", name: "Home Team Over 1.5 Goals", short: "Home O 1.5" },
    home_under15: { market: "team_totals_1.5", name: "Home Team Under 1.5 Goals", short: "Home U 1.5" },
    away_over15: { market: "team_totals_1.5", name: "Away Team Over 1.5 Goals", short: "Away O 1.5" },
    away_under15: { market: "team_totals_1.5", name: "Away Team Under 1.5 Goals", short: "Away U 1.5" },
    cs_other: { market: "correct_score", name: "Any other score", short: "Other" },
    total_over: { market: "total", name: "Over", short: "Over" },
    total_under: { market: "total", name: "Under", short: "Under" }
  };
  for (const [selection, label] of CORRECT_SCORES) {
    meta[selection] = { market: "correct_score", name: label, short: label };
  }
  meta.cs_other.name = "Any other score";
  return meta;
})();

export const SELECTION_CODES = Object.keys(SELECTION_META);

export const SPORT_CONFIGS = {
  football: { duration: 90, diffScale: 0.95, expectedTotal: 2.8, sigma: 1.7, totalUnit: "Goals", primaryLine: 2.5, football: true },
  basketball: { duration: 48, diffScale: 0.055, expectedTotal: 184, sigma: 20, totalUnit: "Points", primaryLine: 185.5 },
  cricket: { duration: 90, diffScale: 0.011, expectedTotal: 315, sigma: 62, totalUnit: "Runs", primaryLine: 310.5 },
  tennis: { duration: 90, diffScale: 0.75, expectedTotal: 4.1, sigma: 1.45, totalUnit: "Games", primaryLine: 3.5 },
  esports: { duration: 90, diffScale: 0.75, expectedTotal: 3.7, sigma: 1.5, totalUnit: "Maps", primaryLine: 3.5 },
  "ice-hockey": { duration: 60, diffScale: 0.8, expectedTotal: 5.8, sigma: 2.2, totalUnit: "Goals", primaryLine: 5.5 },
  volleyball: { duration: 90, diffScale: 0.75, expectedTotal: 4.2, sigma: 1.4, totalUnit: "Sets", primaryLine: 4.5 },
  "table-tennis": { duration: 90, diffScale: 0.75, expectedTotal: 4.2, sigma: 1.4, totalUnit: "Sets", primaryLine: 4.5 },
  badminton: { duration: 90, diffScale: 0.75, expectedTotal: 3.4, sigma: 1.3, totalUnit: "Games", primaryLine: 3.5 },
  mma: { duration: 90, diffScale: 0.7, expectedTotal: 2.2, sigma: 1.1, totalUnit: "Rounds", primaryLine: 2.5 },
  baseball: { duration: 90, diffScale: 0.14, expectedTotal: 8.8, sigma: 3.4, totalUnit: "Runs", primaryLine: 8.5 },
  kabaddi: { duration: 90, diffScale: 0.09, expectedTotal: 66, sigma: 11, totalUnit: "Points", primaryLine: 65.5 },
  "horse-racing": { duration: 90, diffScale: 0.6, expectedTotal: 10, sigma: 5, totalUnit: "Points", primaryLine: 10.5, noTotals: true }
};

const DEFAULT_CONFIG = { duration: 90, diffScale: 0.8, expectedTotal: 4, sigma: 1.8, totalUnit: "Points", primaryLine: 3.5 };
const PAYOUT_FACTOR = 0.94;

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function pick(row, snake, camel) {
  return row?.[snake] !== undefined ? row[snake] : row?.[camel];
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function price(probability) {
  const probabilitySafe = clamp(Number(probability), 0.004, 0.995);
  return round2(clamp(PAYOUT_FACTOR / probabilitySafe, 1.01, 250));
}

function fixtureSeed(id) {
  let hash = 2166136261;
  for (const char of String(id || "19x")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function settlementDurationMinutes() {
  const value = Number(process.env.DEMO_MATCH_MINUTES || 90);
  return Number.isFinite(value) && value >= 5 ? value : 90;
}

function parseMinute(value) {
  if (!value) return null;
  const match = String(value).match(/\d+/);
  return match ? Number(match[0]) : null;
}

function scoreNumber(value) {
  if (value === null || value === undefined) return 0;
  const match = String(value).match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function elapsedMinutes(row) {
  const duration = settlementDurationMinutes();
  if (row.status === "finished") return duration;
  if (row.status !== "live") return 0;
  const start = Date.parse(pick(row, "start_time", "startTime") || "");
  if (Number.isFinite(start)) {
    const diff = (Date.now() - start) / 60000;
    if (diff >= 0) return clamp(diff, 0, duration);
  }
  const minute = parseMinute(row.minute);
  return minute == null ? 0 : clamp(minute, 0, duration);
}

function sportConfig(sport) {
  return SPORT_CONFIGS[String(sport || "")] || DEFAULT_CONFIG;
}

function baseProbabilities(row) {
  const home = toNumber(pick(row, "odds_home", "oddsHome"));
  const away = toNumber(pick(row, "odds_away", "oddsAway"));
  if (!(home > 1 && away > 1)) return null;
  const drawRaw = pick(row, "odds_draw", "oddsDraw");
  const draw = toNumber(drawRaw);
  const hasDraw = draw !== null && draw > 1;
  const rawHome = 1 / home;
  const rawDraw = hasDraw ? 1 / draw : 0;
  const rawAway = 1 / away;
  const total = rawHome + rawDraw + rawAway;
  return {
    h: rawHome / total,
    d: rawDraw / total,
    a: rawAway / total,
    hasDraw,
    stored: { h: home, d: hasDraw ? draw : null, a: away }
  };
}

function softmaxThree(home, draw, away) {
  const max = Math.max(home, draw, away);
  const eh = Math.exp(home - max);
  const ed = Math.exp(draw - max);
  const ea = Math.exp(away - max);
  const total = eh + ed + ea;
  return { h: eh / total, d: ed / total, a: ea / total };
}

function poissonPmf(k, lambda) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i += 1) logP -= Math.log(i);
  return Math.exp(logP);
}

function normalCdf(z) {
  // Abramowitz & Stegun approximation of the standard normal CDF.
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

export function liveElapsedFraction(row) {
  const duration = settlementDurationMinutes();
  if (row.status === "finished") return 1;
  if (row.status !== "live") return 0;
  return clamp(elapsedMinutes(row) / duration, 0, 1);
}

export function liveClock(row) {
  if (row.status !== "live") return row.minute || null;
  const cfg = sportConfig(row.sport);
  const fraction = liveElapsedFraction(row);
  const displayDuration = cfg.duration || 90;
  const elapsed = Math.max(1, Math.round(fraction * displayDuration));
  if (row.sport === "basketball") {
    const quarter = Math.min(4, Math.floor(elapsed / 12) + 1);
    return `Q${quarter} · ${Math.min(elapsed, 48)}'`;
  }
  if (row.sport === "ice-hockey") {
    const period = Math.min(3, Math.floor(elapsed / 20) + 1);
    return `P${period} · ${Math.min(elapsed, 60)}'`;
  }
  if (row.sport === "cricket") {
    return `${Math.min(20, Math.round(fraction * 20 * 10) / 10)} ov`;
  }
  return `${Math.min(displayDuration, elapsed)}'`;
}

function modelFor(row) {
  const base = baseProbabilities(row);
  if (!base) return null;
  const cfg = sportConfig(row.sport);
  const duration = settlementDurationMinutes();
  const live = row.status === "live";
  const finished = row.status === "finished";
  const elapsed = elapsedMinutes(row);
  const t = finished ? 1 : live ? clamp(elapsed / duration, 0, 0.99) : 0;
  let homeScore = scoreNumber(pick(row, "score_home", "scoreHome"));
  let awayScore = scoreNumber(pick(row, "score_away", "scoreAway"));
  if (finished) {
    const rh = toNumber(pick(row, "result_home", "resultHome"));
    const ra = toNumber(pick(row, "result_away", "resultAway"));
    if (rh !== null) homeScore = rh;
    if (ra !== null) awayScore = ra;
  }
  let probs = { h: base.h, d: base.d, a: base.a };
  if (live) {
    const diff = homeScore - awayScore;
    const shift = clamp(diff * cfg.diffScale * (0.55 + 1.55 * t), -4.5, 4.5);
    if (base.hasDraw) {
      const drawBoost = 0.85 * t * Math.exp(-Math.abs(diff) * 1.1);
      probs = softmaxThree(
        Math.log(Math.max(base.h, 1e-6)) + shift - drawBoost * 0.4,
        Math.log(Math.max(base.d, 1e-6)) + drawBoost,
        Math.log(Math.max(base.a, 1e-6)) - shift - drawBoost * 0.4
      );
    } else {
      const home = base.h * Math.exp(shift);
      const away = base.a * Math.exp(-shift);
      const total = home + away;
      probs = { h: home / total, d: 0, a: away / total };
    }
  }
  // Effective live 1X2 odds preserve the stored margin while reflecting play.
  const odds = { ...base.stored };
  if (live) {
    odds.h = round2(clamp(base.stored.h * (base.h / Math.max(probs.h, 0.02)), 1.05, 60));
    odds.a = round2(clamp(base.stored.a * (base.a / Math.max(probs.a, 0.02)), 1.05, 60));
    if (base.hasDraw && base.stored.d) {
      odds.d = round2(clamp(base.stored.d * (base.d / Math.max(probs.d, 0.02)), 1.05, 60));
    }
  }
  const seed = fixtureSeed(pick(row, "id", "id") || `${pick(row, "home_team", "homeTeam")}-${pick(row, "away_team", "awayTeam")}`);
  const baseExpectedTotal = Math.max(0.5, cfg.expectedTotal * (1 + (((seed % 9) - 4) * 0.014)));
  const remaining = finished ? 0 : Math.max(0, 1 - t);
  const expectedTotal = homeScore + awayScore + baseExpectedTotal * remaining;
  return {
    row, base, probs, odds, hasDraw: base.hasDraw, live, finished,
    duration, elapsed, t, remaining, homeScore, awayScore,
    seed, cfg, baseExpectedTotal, expectedTotal
  };
}

function expectedTotalRemaining(model) {
  return Math.max(0, model.baseExpectedTotal * model.remaining);
}

function footballDistribution(model) {
  const cfg = model.cfg;
  const share = clamp(0.5 + (model.probs.h - model.probs.a) * 0.3 + 0.04, 0.28, 0.72);
  const remaining = expectedTotalRemaining(model);
  const lambdaHome = remaining * share;
  const lambdaAway = remaining * (1 - share);
  const maxExtra = remaining <= 0 ? 0 : Math.min(10, Math.max(6, Math.ceil(Math.max(lambdaHome, lambdaAway) + 4 * Math.sqrt(Math.max(lambdaHome, lambdaAway) + 1))));
  const grid = [];
  let sum = 0;
  for (let eh = 0; eh <= maxExtra; eh += 1) {
    const ph = poissonPmf(eh, lambdaHome);
    for (let ea = 0; ea <= maxExtra; ea += 1) {
      const probability = ph * poissonPmf(ea, lambdaAway);
      if (probability <= 0) continue;
      const score = { h: model.homeScore + eh, a: model.awayScore + ea, p: probability };
      grid.push(score);
      sum += probability;
    }
  }
  if (sum <= 0) return [{ h: model.homeScore, a: model.awayScore, p: 1 }];
  for (const item of grid) item.p /= sum;
  return grid;
}

function totalOverProbability(model, line) {
  if (model.cfg.football) {
    const grid = footballDistribution(model);
    return clamp(grid.reduce((sum, cell) => sum + (cell.h + cell.a > line ? cell.p : 0), 0), 0.001, 0.999);
  }
  if (model.finished || model.remaining <= 0) {
    return model.homeScore + model.awayScore > line ? 0.995 : 0.005;
  }
  const sigma = Math.max(0.35, model.cfg.sigma * Math.sqrt(model.remaining));
  const over = 1 - normalCdf((line - model.expectedTotal) / sigma);
  return clamp(over, 0.01, 0.99);
}

function bttsProbability(model) {
  const grid = footballDistribution(model);
  return clamp(grid.reduce((sum, cell) => sum + (cell.h > 0 && cell.a > 0 ? cell.p : 0), 0), 0.005, 0.995);
}

function oddProbability(model) {
  const grid = footballDistribution(model);
  return clamp(grid.reduce((sum, cell) => sum + ((cell.h + cell.a) % 2 === 1 ? cell.p : 0), 0), 0.01, 0.99);
}

function teamOverProbability(model, side) {
  const grid = footballDistribution(model);
  return clamp(grid.reduce((sum, cell) => sum + ((side === "home" ? cell.h : cell.a) > 1.5 ? cell.p : 0), 0), 0.005, 0.995);
}

function correctScoreProbabilities(model) {
  const grid = footballDistribution(model);
  const map = new Map();
  let listedTotal = 0;
  for (const [selection, , h, a] of CORRECT_SCORES) {
    const probability = grid.reduce((sum, cell) => sum + (cell.h === h && cell.a === a ? cell.p : 0), 0);
    map.set(selection, probability);
    listedTotal += probability;
  }
  map.set("cs_other", clamp(1 - listedTotal, 0, 1));
  return map;
}

function totalMarketLabel(row, model) {
  const cfg = sportConfig(row.sport);
  return `Total ${cfg.totalUnit} ${cfg.primaryLine}`;
}

export function buildMarkets(row) {
  const model = modelFor(row);
  if (!model) return null;
  const { probs, hasDraw, odds, cfg } = model;
  const markets = {
    doubleChance: hasDraw ? {
      "1x": price(probs.h + probs.d),
      "12": price(probs.h + probs.a),
      x2: price(probs.d + probs.a)
    } : null,
    drawNoBet: hasDraw ? {
      home: price(probs.h / Math.max(probs.h + probs.a, 1e-6)),
      away: price(probs.a / Math.max(probs.h + probs.a, 1e-6))
    } : null,
    totals: null,
    totalsLines: [],
    btts: null,
    oddEven: null,
    teamTotals: null,
    correctScore: null,
    total: null,
    groups: []
  };

  const homeName = pick(row, "home_team", "homeTeam") || "Home";
  const awayName = pick(row, "away_team", "awayTeam") || "Away";

  markets.groups.push({
    key: "1x2",
    label: "1X2",
    selections: [
      { selection: "home", label: homeName, short: "1", odds: odds.h },
      ...(hasDraw ? [{ selection: "draw", label: "Draw", short: "X", odds: odds.d }] : []),
      { selection: "away", label: awayName, short: "2", odds: odds.a }
    ]
  });

  if (hasDraw) {
    markets.groups.push({
      key: "double_chance",
      label: "Double Chance",
      selections: [
        { selection: "1x", label: `${homeName} or Draw`, short: "1X", odds: markets.doubleChance["1x"] },
        { selection: "12", label: `${homeName} or ${awayName}`, short: "12", odds: markets.doubleChance["12"] },
        { selection: "x2", label: `Draw or ${awayName}`, short: "X2", odds: markets.doubleChance.x2 }
      ]
    });
    markets.groups.push({
      key: "draw_no_bet",
      label: "Draw No Bet",
      selections: [
        { selection: "dnb_home", label: homeName, short: `${homeName} DNB`, odds: markets.drawNoBet.home },
        { selection: "dnb_away", label: awayName, short: `${awayName} DNB`, odds: markets.drawNoBet.away }
      ]
    });
  }

  if (cfg.football) {
    const liveTotal = model.homeScore + model.awayScore;
    const totalsLines = [1.5, 2.5, 3.5].map((line) => {
      const overProb = totalOverProbability(model, line);
      return { line, over: price(overProb), under: price(1 - overProb) };
    });
    const lineConfig = [
      { line: 1.5, overCode: "over15", underCode: "under15", key: "totals_1.5" },
      { line: 2.5, overCode: "over25", underCode: "under25", key: "totals_2.5" },
      { line: 3.5, overCode: "over35", underCode: "under35", key: "totals_3.5" }
    ];
    const visibleLineConfig = lineConfig.filter((config) => !(model.live && liveTotal > config.line));
    markets.totalsLines = visibleLineConfig.map((config) => totalsLines.find((item) => item.line === config.line));
    const primaryPricing = totalsLines.find((item) => item.line === 2.5) || markets.totalsLines[0];
    markets.totals = primaryPricing ? { line: primaryPricing.line, over: primaryPricing.over, under: primaryPricing.under } : null;
    for (const config of visibleLineConfig) {
      const pricing = totalsLines.find((item) => item.line === config.line);
      markets.groups.push({
        key: config.key,
        label: MARKET_LABELS[config.key],
        selections: [
          { selection: config.overCode, label: `Over ${config.line}`, short: `O ${config.line}`, odds: pricing.over },
          { selection: config.underCode, label: `Under ${config.line}`, short: `U ${config.line}`, odds: pricing.under }
        ]
      });
    }
    const bothScored = model.homeScore > 0 && model.awayScore > 0;
    if (!(model.live && bothScored)) {
      const bttsYes = price(bttsProbability(model));
      markets.btts = { yes: bttsYes, no: price(1 - bttsProbability(model)) };
      markets.groups.push({
        key: "btts",
        label: "Both Teams To Score",
        selections: [
          { selection: "btts_yes", label: "Yes", short: "Yes", odds: markets.btts.yes },
          { selection: "btts_no", label: "No", short: "No", odds: markets.btts.no }
        ]
      });
    }
    const homeOver = price(teamOverProbability(model, "home"));
    const awayOver = price(teamOverProbability(model, "away"));
    markets.teamTotals = {
      line: 1.5,
      home: { over: homeOver, under: price(1 - teamOverProbability(model, "home")) },
      away: { over: awayOver, under: price(1 - teamOverProbability(model, "away")) }
    };
    const teamTotalsSelections = [];
    if (!(model.live && model.homeScore >= 2)) {
      teamTotalsSelections.push(
        { selection: "home_over15", label: `${homeName} Over 1.5`, short: "Home O 1.5", odds: markets.teamTotals.home.over },
        { selection: "home_under15", label: `${homeName} Under 1.5`, short: "Home U 1.5", odds: markets.teamTotals.home.under }
      );
    }
    if (!(model.live && model.awayScore >= 2)) {
      teamTotalsSelections.push(
        { selection: "away_over15", label: `${awayName} Over 1.5`, short: "Away O 1.5", odds: markets.teamTotals.away.over },
        { selection: "away_under15", label: `${awayName} Under 1.5`, short: "Away U 1.5", odds: markets.teamTotals.away.under }
      );
    }
    if (teamTotalsSelections.length >= 2) {
      markets.groups.push({
        key: "team_totals_1.5",
        label: "Team Total Goals 1.5",
        selections: teamTotalsSelections
      });
    }
    const oddProb = oddProbability(model);
    markets.oddEven = { odd: price(oddProb), even: price(1 - oddProb) };
    markets.groups.push({
      key: "odd_even",
      label: "Total Goals Odd/Even",
      selections: [
        { selection: "odd", label: "Odd", short: "Odd", odds: markets.oddEven.odd },
        { selection: "even", label: "Even", short: "Even", odds: markets.oddEven.even }
      ]
    });
    const scores = correctScoreProbabilities(model);
    const allScores = [...CORRECT_SCORES.map(([selection, label]) => ({ selection, label, odds: price(scores.get(selection)) })),
      { selection: "cs_other", label: "Any other", odds: price(scores.get("cs_other")) }];
    const visibleScores = model.live ? allScores.filter((item) => {
      if (item.selection === "cs_other") return true;
      const parsed = item.selection.match(/^cs_(\d+)_(\d+)$/);
      if (!parsed) return true;
      return Number(parsed[1]) >= model.homeScore && Number(parsed[2]) >= model.awayScore;
    }) : allScores;
    if (visibleScores.length >= 2) {
      markets.correctScore = visibleScores;
      markets.groups.push({
        key: "correct_score",
        label: "Correct Score",
        selections: markets.correctScore.map((item) => ({ selection: item.selection, label: item.label, short: item.label, odds: item.odds }))
      });
    }
  } else if (!cfg.noTotals) {
    const line = cfg.primaryLine;
    if (!(model.live && model.homeScore + model.awayScore > line)) {
      const overProb = totalOverProbability(model, line);
      markets.total = { line, over: price(overProb), under: price(1 - overProb) };
      markets.groups.push({
        key: "total",
        label: totalMarketLabel(row, model),
        selections: [
          { selection: "total_over", label: `Over ${line}`, short: `O ${line}`, odds: markets.total.over },
          { selection: "total_under", label: `Under ${line}`, short: `U ${line}`, odds: markets.total.under }
        ]
      });
    }
  }
  return markets;
}

// Backwards-compatible export used by older callers.
export function footballMarkets(row) {
  return row && row.sport === "football" ? buildMarkets(row) : null;
}

function selectionMetaName(match, selection, meta) {
  const home = pick(match, "home_team", "homeTeam") || "Home";
  const away = pick(match, "away_team", "awayTeam") || "Away";
  if (selection === "home") return home;
  if (selection === "away") return away;
  if (selection === "draw") return "Draw";
  if (selection === "dnb_home") return home;
  if (selection === "dnb_away") return away;
  if (selection === "home_over15") return `${home} Over 1.5`;
  if (selection === "home_under15") return `${home} Under 1.5`;
  if (selection === "away_over15") return `${away} Over 1.5`;
  if (selection === "away_under15") return `${away} Under 1.5`;
  return meta.name;
}

export function getSelectionQuote(match, rawSelection) {
  const selection = String(rawSelection || "");
  const meta = SELECTION_META[selection];
  if (!meta) return null;
  const markets = buildMarkets(match);
  if (!markets) return null;
  let group = null;
  let entry = null;
  for (const candidate of markets.groups) {
    const found = candidate.selections.find((item) => item.selection === selection);
    if (found) {
      group = candidate;
      entry = found;
      break;
    }
  }
  if (!group || !entry || !Number.isFinite(Number(entry.odds))) return null;
  const home = pick(match, "home_team", "homeTeam") || "Home";
  const away = pick(match, "away_team", "awayTeam") || "Away";
  const matchLabel = `${home} vs ${away}`;
  const marketLabel = meta.market === "total" ? group.label : MARKET_LABELS[meta.market];
  const name = selectionMetaName(match, selection, meta);
  const selectionLabel = meta.market === "1x2"
    ? `${matchLabel} \u00b7 ${name}`
    : meta.market === "total"
      ? `${matchLabel} \u00b7 ${marketLabel}: ${entry.label}`
      : `${matchLabel} \u00b7 ${marketLabel}: ${name}`;
  return {
    selection,
    market: meta.market,
    marketLabel,
    name,
    odds: Number(entry.odds),
    selectionLabel
  };
}

function finalOutcome(match) {
  const home = toNumber(pick(match, "result_home", "resultHome"));
  const away = toNumber(pick(match, "result_away", "resultAway"));
  if (home === null || away === null) throw new Error("Fixture result is not available for settlement.");
  return { home, away, outcome: home > away ? "home" : home < away ? "away" : "draw" };
}

function resolveTotalSelection(total, line, overSelected) {
  const over = total > line;
  return over === overSelected ? "won" : "lost";
}

export function resolveSelectionResult(match, market, selection) {
  const { home, away, outcome } = finalOutcome(match);
  const meta = SELECTION_META[String(selection)];
  const resolvedMarket = market || meta?.market;
  if (resolvedMarket === "1x2") return selection === outcome ? "won" : "lost";
  if (resolvedMarket === "double_chance") {
    const won = (selection === "1x" && outcome !== "away")
      || (selection === "12" && outcome !== "draw")
      || (selection === "x2" && outcome !== "home");
    return won ? "won" : "lost";
  }
  if (resolvedMarket === "draw_no_bet") {
    if (outcome === "draw") return "void";
    return (selection === "dnb_home" && outcome === "home") || (selection === "dnb_away" && outcome === "away") ? "won" : "lost";
  }
  if (resolvedMarket === "totals_1.5" || resolvedMarket === "totals_2.5" || resolvedMarket === "totals_3.5") {
    const line = resolvedMarket === "totals_1.5" ? 1.5 : resolvedMarket === "totals_2.5" ? 2.5 : 3.5;
    const overSelected = selection.startsWith("over") || meta?.name?.startsWith("Over");
    return resolveTotalSelection(home + away, line, overSelected);
  }
  if (resolvedMarket === "btts") {
    const bothScored = home > 0 && away > 0;
    const won = (selection === "btts_yes" && bothScored) || (selection === "btts_no" && !bothScored);
    return won ? "won" : "lost";
  }
  if (resolvedMarket === "odd_even") {
    const odd = (home + away) % 2 === 1;
    return (selection === "odd" && odd) || (selection === "even" && !odd) ? "won" : "lost";
  }
  if (resolvedMarket === "team_totals_1.5") {
    const isHome = selection.startsWith("home_");
    const overSelected = selection.includes("_over");
    const teamGoals = isHome ? home : away;
    return resolveTotalSelection(teamGoals, 1.5, overSelected);
  }
  if (resolvedMarket === "correct_score") {
    if (selection === "cs_other") {
      const listed = CORRECT_SCORES.some(([, , h, a]) => h === home && a === away);
      return listed ? "lost" : "won";
    }
    const matchCode = selection.match(/^cs_(\d+)_(\d+)$/);
    if (!matchCode) return "lost";
    return Number(matchCode[1]) === home && Number(matchCode[2]) === away ? "won" : "lost";
  }
  if (resolvedMarket === "total") {
    const cfg = sportConfig(match.sport);
    const overSelected = selection === "total_over" || (meta?.name || "").startsWith("Over");
    return resolveTotalSelection(home + away, cfg.primaryLine, overSelected);
  }
  throw new Error(`Unsupported market: ${resolvedMarket}`);
}

/**
 * True (margin-free) win probability for cash-out and live pricing helpers.
 * Returns null when the selection is not offered for this fixture.
 */
export function selectionWinProbability(match, selection) {
  const meta = SELECTION_META[String(selection)];
  if (!meta) return null;
  const model = modelFor(match);
  if (!model) return null;
  const { probs, hasDraw } = model;
  const clampProb = (value) => clamp(value, 0.0001, 0.9999);
  if (meta.market === "1x2") {
    if (selection === "draw" && !hasDraw) return null;
    return clampProb(selection === "home" ? probs.h : selection === "draw" ? probs.d : probs.a);
  }
  if (meta.market === "double_chance") {
    if (!hasDraw) return null;
    if (selection === "1x") return clampProb(probs.h + probs.d);
    if (selection === "12") return clampProb(probs.h + probs.a);
    return clampProb(probs.d + probs.a);
  }
  if (meta.market === "draw_no_bet") {
    if (!hasDraw) return null;
    const base = Math.max(probs.h + probs.a, 1e-6);
    return clampProb((selection === "dnb_home" ? probs.h : probs.a) / base);
  }
  if (meta.market === "totals_1.5" || meta.market === "totals_2.5" || meta.market === "totals_3.5") {
    if (model.cfg.football !== true) return null;
    const line = meta.line;
    const over = totalOverProbability(model, line);
    const isOver = selection.startsWith("over");
    return clampProb(isOver ? over : 1 - over);
  }
  if (meta.market === "btts") {
    if (!model.cfg.football) return null;
    const yes = bttsProbability(model);
    return clampProb(selection === "btts_yes" ? yes : 1 - yes);
  }
  if (meta.market === "odd_even") {
    if (!model.cfg.football) return null;
    const odd = oddProbability(model);
    return clampProb(selection === "odd" ? odd : 1 - odd);
  }
  if (meta.market === "team_totals_1.5") {
    if (!model.cfg.football) return null;
    const side = selection.startsWith("home_") ? "home" : "away";
    const over = teamOverProbability(model, side);
    return clampProb(selection.includes("_over") ? over : 1 - over);
  }
  if (meta.market === "correct_score") {
    if (!model.cfg.football) return null;
    return clampProb(correctScoreProbabilities(model).get(selection) || 0);
  }
  if (meta.market === "total") {
    if (model.cfg.noTotals || model.cfg.football) return null;
    const over = totalOverProbability(model, model.cfg.primaryLine);
    return clampProb(selection === "total_over" ? over : 1 - over);
  }
  return null;
}

/** Current probability snapshot for a match, exported for cash-out helpers. */
export function matchProbabilitySnapshot(row) {
  const model = modelFor(row);
  if (!model) return null;
  return { probs: model.probs, live: model.live, finished: model.finished, t: model.t };
}

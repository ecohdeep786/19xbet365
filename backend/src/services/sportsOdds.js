/**
 * Demo football market derivation.
 *
 * The seeded sportsbook stores 1X2 odds only. For football fixtures we derive
 * the additional demo markets deterministically from those odds (double
 * chance) and a stable fixture hash (totals 2.5 and both-teams-to-score) so
 * the public board, bet placement and settlement all agree without storing a
 * second odds table. These are simulated prices, clearly labelled as demo.
 */

export const MARKET_LABELS = {
  "1x2": "1X2",
  double_chance: "Double Chance",
  "totals_2.5": "Total Goals 2.5",
  btts: "Both Teams To Score"
};

export const SELECTION_META = {
  home: { market: "1x2", name: "Home" },
  draw: { market: "1x2", name: "Draw" },
  away: { market: "1x2", name: "Away" },
  "1x": { market: "double_chance", name: "Home or Draw" },
  "12": { market: "double_chance", name: "Home or Away" },
  x2: { market: "double_chance", name: "Draw or Away" },
  over25: { market: "totals_2.5", name: "Over 2.5 Goals" },
  under25: { market: "totals_2.5", name: "Under 2.5 Goals" },
  btts_yes: { market: "btts", name: "Both Teams to Score - Yes" },
  btts_no: { market: "btts", name: "Both Teams to Score - No" }
};

const DEMO_PAYOUT = 0.94; // roughly 6.4% book margin on derived demo markets

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function price(probability) {
  return Math.max(1.05, Math.round((DEMO_PAYOUT / Math.max(0.02, probability)) * 100) / 100);
}

function fixtureSeed(id) {
  let hash = 2166136261;
  for (const char of String(id || "19x")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function footballMarkets(row) {
  if (!row || row.sport !== "football") return null;
  const home = Number(row.odds_home);
  const draw = Number(row.odds_draw);
  const away = Number(row.odds_away);
  if (![home, draw, away].every((value) => Number.isFinite(value) && value > 1)) return null;
  const rawHome = 1 / home;
  const rawDraw = 1 / draw;
  const rawAway = 1 / away;
  const total = rawHome + rawDraw + rawAway;
  const h = rawHome / total;
  const d = rawDraw / total;
  const a = rawAway / total;
  const doubleChance = {
    "1x": price(h + d),
    "12": price(h + a),
    "x2": price(d + a)
  };
  const seed = fixtureSeed(row.id || `${row.home_team}-${row.away_team}`);
  const favourite = Math.max(h, a);
  const overProbability = clamp(0.49 + (((seed % 11) - 5) * 0.012) + (0.5 - favourite) * 0.18, 0.4, 0.65);
  const bttsProbability = clamp(0.5 + ((((seed >>> 4) % 11) - 5) * 0.012) - (favourite - 0.5) * 0.22, 0.38, 0.63);
  return {
    doubleChance,
    totals: {
      line: 2.5,
      over: price(overProbability),
      under: price(1 - overProbability)
    },
    btts: {
      yes: price(bttsProbability),
      no: price(1 - bttsProbability)
    }
  };
}

export function getSelectionQuote(match, rawSelection) {
  const selection = String(rawSelection || "");
  const meta = SELECTION_META[selection];
  if (!meta) return null;
  const matchLabel = `${match.home_team} vs ${match.away_team}`;
  if (meta.market === "1x2") {
    const odds = selection === "home" ? match.odds_home : selection === "draw" ? match.odds_draw : match.odds_away;
    if (odds == null || !Number.isFinite(Number(odds))) return null;
    return {
      selection,
      market: "1x2",
      marketLabel: MARKET_LABELS["1x2"],
      name: selection === "home" ? match.home_team : selection === "away" ? match.away_team : "Draw",
      odds: Number(odds),
      selectionLabel: `${matchLabel} \u00b7 ${selection === "home" ? match.home_team : selection === "away" ? match.away_team : "Draw"}`
    };
  }
  const markets = footballMarkets(match);
  if (!markets) return null;
  let odds = null;
  if (meta.market === "double_chance") odds = markets.doubleChance[selection];
  else if (meta.market === "totals_2.5") odds = selection === "over25" ? markets.totals.over : markets.totals.under;
  else if (meta.market === "btts") odds = selection === "btts_yes" ? markets.btts.yes : markets.btts.no;
  if (odds == null || !Number.isFinite(Number(odds))) return null;
  return {
    selection,
    market: meta.market,
    marketLabel: MARKET_LABELS[meta.market],
    name: meta.name,
    odds: Number(odds),
    selectionLabel: `${matchLabel} \u00b7 ${MARKET_LABELS[meta.market]}: ${meta.name}`
  };
}

/**
 * Evaluate a pending market selection against a finished fixture.
 * Returns "won" or "lost". All supported demo markets are two-outcome
 * after the final whistle (no push on the 2.5 line).
 */
export function resolveSelectionResult(match, market, selection) {
  const home = Number(match.result_home);
  const away = Number(match.result_away);
  if (!Number.isFinite(home) || !Number.isFinite(away)) {
    throw new Error("Fixture result is not available for settlement.");
  }
  const outcome = home > away ? "home" : home < away ? "away" : "draw";
  if (market === "1x2") {
    return selection === outcome ? "won" : "lost";
  }
  if (market === "double_chance") {
    const won = (selection === "1x" && outcome !== "away")
      || (selection === "12" && outcome !== "draw")
      || (selection === "x2" && outcome !== "home");
    return won ? "won" : "lost";
  }
  if (market === "totals_2.5") {
    const totalGoals = home + away;
    const won = (selection === "over25" && totalGoals > 2.5) || (selection === "under25" && totalGoals < 2.5);
    return won ? "won" : "lost";
  }
  if (market === "btts") {
    const bothScored = home > 0 && away > 0;
    const won = (selection === "btts_yes" && bothScored) || (selection === "btts_no" && !bothScored);
    return won ? "won" : "lost";
  }
  throw new Error(`Unsupported market: ${market}`);
}

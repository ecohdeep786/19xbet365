import { pickWeightedIndex, shuffleWithRng } from "./rng.js";

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function invalid(message, code) {
  return Object.assign(new Error(message), { status: 400, code });
}

// ---------------------------------------------------------------------------
// Keno Blitz
// ---------------------------------------------------------------------------
export function playKeno(gameId, config, params, rng) {
  const picks = Array.isArray(params.picks)
    ? [...new Set(params.picks.map(Number).filter((number) => Number.isInteger(number) && number >= 1 && number <= config.pool))]
    : [];
  if (picks.length !== config.pickCount) throw invalid(`Pick ${config.pickCount} numbers from 1 to ${config.pool}.`, "invalid_picks");
  const draw = shuffleWithRng(Array.from({ length: config.pool }, (_, index) => index + 1), rng).slice(0, config.drawCount);
  const matches = picks.filter((number) => draw.includes(number)).length;
  const multiplier = Number(config.payouts[String(matches)] || 0);
  return {
    win: multiplier > 0,
    multiplier,
    outcome: { game: gameId, kind: "keno", picks, draw, matches, multiplier, win: multiplier > 0 },
    summary: `${matches} of ${picks.length} numbers matched — ${multiplier > 0 ? `${multiplier.toFixed(2)}x` : "no win"}`
  };
}

// ---------------------------------------------------------------------------
// Limbo Velocity
// ---------------------------------------------------------------------------
export function playLimbo(gameId, config, params, rng) {
  const rawTarget = Number(params.target ?? 2);
  const target = Math.min(config.maxTarget, Math.max(config.minTarget, Number.isFinite(rawTarget) ? round2(rawTarget) : 2));
  const u = rng.float();
  const result = Math.min(1000, Math.max(1, round2(config.houseEdge / Math.max(0.000001, 1 - u))));
  const win = result >= target;
  const multiplier = win ? target : 0;
  return {
    win,
    multiplier,
    outcome: { game: gameId, kind: "limbo", target, result, multiplier, win },
    summary: `Limbo at ${result.toFixed(2)}x — ${win ? `target ${target.toFixed(2)}x beaten` : `target ${target.toFixed(2)}x missed`}`
  };
}

// ---------------------------------------------------------------------------
// Tower Climb (choose floors, single risk/reward decision)
// ---------------------------------------------------------------------------
export function playTower(gameId, config, params, rng) {
  const steps = Math.min(config.floors, Math.max(1, Number(params.steps ?? 3) || 3));
  const chance = Math.pow(config.survivalPerFloor, steps);
  const win = rng.float() < chance;
  const potential = round2(config.houseEdge / chance);
  const failedFloor = win ? null : rng.int(1, steps);
  return {
    win,
    multiplier: win ? potential : 0,
    outcome: {
      game: gameId, kind: "tower", steps, floors: config.floors,
      chance: round2(chance), potential, failedFloor,
      multiplier: win ? potential : 0, win
    },
    summary: win
      ? `Tower cleared — ${steps} floor${steps === 1 ? "" : "s"} at ${potential.toFixed(2)}x`
      : `Tower collapsed on floor ${failedFloor} of ${steps}`
  };
}

// ---------------------------------------------------------------------------
// Scratch cards
// ---------------------------------------------------------------------------
export function playScratch(gameId, config, params, rng) {
  const weights = config.symbols.map((symbol) => symbol.weight);
  const symbols = Array.from({ length: config.cells }, () => config.symbols[pickWeightedIndex(weights, rng)]);
  const counts = {};
  for (const symbol of symbols) counts[symbol.key] = (counts[symbol.key] || 0) + 1;
  let best = null;
  for (const symbol of config.symbols) {
    if (symbol.payout > 0 && (counts[symbol.key] || 0) >= config.minimumMatches) {
      if (!best || symbol.payout > best.payout) best = { key: symbol.key, label: symbol.label, payout: symbol.payout };
    }
  }
  const multiplier = best ? best.payout : 0;
  const win = multiplier > 0;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "scratch", cells: config.cells,
      symbols: symbols.map((symbol) => symbol.key),
      counts, match: best?.key || null, matchLabel: best?.label || null,
      multiplier, win
    },
    summary: !best
      ? "No matching trio"
      : best.payout === 1
        ? `Three ${best.label} symbols — stake returned`
        : `Three ${best.label} symbols — ${best.payout}x`
  };
}

import { pickWeightedIndex, round3, round4 } from "./rng.js";

function symbolWeights(config) {
  return config.symbols.map((symbol) => symbol.weight);
}

export function spinGrid(config, rng) {
  const weights = symbolWeights(config);
  const grid = Array.from({ length: config.rows }, () => Array(config.reels).fill(null));
  for (let col = 0; col < config.reels; col += 1) {
    for (let row = 0; row < config.rows; row += 1) {
      grid[row][col] = config.symbols[pickWeightedIndex(weights, rng)].key;
    }
  }
  return grid;
}

/**
 * Evaluate all configured paylines on a grid. Wild substitutes for regular
 * symbols; scatter symbols never pay a line (they trigger free spins).
 */
export function evaluateSlotGrid(grid, config) {
  const wild = config.wild;
  const scatter = config.scatter;
  const candidates = config.symbols.filter((symbol) => !symbol.scatter && symbol.pays.length);
  const wins = [];
  const winCells = new Set();
  let lineTotal = 0;

  for (let lineIndex = 0; lineIndex < config.lines.length; lineIndex += 1) {
    const rows = config.lines[lineIndex];
    let best = null;
    for (const symbol of candidates) {
      let count = 0;
      for (let col = 0; col < config.reels; col += 1) {
        const cell = grid[rows[col]][col];
        if (cell === symbol.key || (wild && cell === wild && symbol.key !== wild)) count += 1;
        else break;
      }
      if (count >= 3) {
        const pay = symbol.pays[count - 3];
        if (pay > 0 && (!best || pay > best.payout)) {
          best = { line: lineIndex + 1, symbol: symbol.key, label: symbol.label, count, payout: pay, rows };
        }
      }
    }
    if (best) {
      lineTotal += best.payout;
      wins.push(best);
      for (let col = 0; col < best.count; col += 1) winCells.add(`${best.rows[col]}-${col}`);
    }
  }

  let scatterCount = 0;
  if (scatter) {
    for (const row of grid) for (const cell of row) if (cell === scatter) scatterCount += 1;
  }

  return { lineWins: wins, lineTotal: round3(lineTotal), scatterCount, winCells: [...winCells] };
}

function runSpin(config, rng, type, multiplier = 1) {
  const grid = spinGrid(config, rng);
  const evaluated = evaluateSlotGrid(grid, config);
  const win = round3(evaluated.lineTotal * multiplier);
  return {
    type,
    grid,
    lines: evaluated.lineWins,
    lineTotal: evaluated.lineTotal,
    scatterCount: evaluated.scatterCount,
    multiplier,
    win,
    winCells: evaluated.winCells
  };
}

export function playSlotRound(config, rng) {
  const base = runSpin(config, rng, "base");
  let total = base.win;
  const spins = [base];
  let freeSpins = null;

  if (config.freeSpins && base.scatterCount >= config.freeSpins.trigger) {
    const multiplier = config.freeSpins.multiplier;
    const bonus = [];
    for (let index = 0; index < config.freeSpins.spins; index += 1) {
      const spin = runSpin(config, rng, "free", multiplier);
      total += spin.win;
      bonus.push({ ...spin, index: index + 1 });
    }
    spins.push(...bonus);
    freeSpins = {
      triggered: true,
      count: bonus.length,
      multiplier,
      totalWin: round3(bonus.reduce((sum, spin) => sum + spin.win, 0))
    };
  }

  const last = spins[spins.length - 1];
  const multiplier = round4(total);
  return {
    multiplier,
    win: multiplier > 0,
    outcome: {
      kind: "slot",
      reels: config.reels,
      rows: config.rows,
      grid: last.grid,
      lines: last.lines,
      winCells: last.winCells,
      lineCount: config.lines.length,
      baseWin: base.win,
      baseGrid: base.grid,
      baseLines: base.lines,
      freeSpins,
      spins,
      multiplier,
      win: multiplier > 0
    },
    summary: freeSpins
      ? `${freeSpins.count} free spins at ${freeSpins.multiplier}x — total ${multiplier.toFixed(2)}x`
      : multiplier > 0
        ? `${last.lines.length} winning line${last.lines.length === 1 ? "" : "s"} — ${multiplier.toFixed(2)}x`
        : "No winning line this spin"
  };
}

/** Theoretical maximum for display metadata: every line hits the top symbol. */
export function slotMaxWin(config) {
  let maxPay = 0;
  for (const symbol of config.symbols) {
    if (symbol.scatter || !symbol.pays.length) continue;
    maxPay = Math.max(maxPay, symbol.pays[symbol.pays.length - 1]);
  }
  const freeFactor = config.freeSpins ? 1 + config.freeSpins.spins * config.freeSpins.multiplier : 1;
  return Math.round(config.lines.length * maxPay * freeFactor * 100) / 100;
}

export function playSlot(gameId, config, rng) {
  const result = playSlotRound(config, rng);
  return {
    win: result.win,
    multiplier: result.multiplier,
    outcome: { game: gameId, ...result.outcome },
    summary: result.summary
  };
}

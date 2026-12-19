import { pickWeightedIndex, shuffleWithRng } from "./rng.js";
import { bestSeven, compareScores, makeShoe } from "./pokerEval.js";

function invalid(message, code = "invalid_bet") {
  return Object.assign(new Error(message), { status: 400, code });
}

// ---------------------------------------------------------------------------
// Roulette (European single-zero)
// ---------------------------------------------------------------------------
export function playRoulette(gameId, config, params, rng) {
  const reds = new Set(config.reds);
  const number = rng.int(0, 36);
  const color = number === 0 ? "green" : reds.has(number) ? "red" : "black";
  const bet = String(params.bet || "red");
  let win = false;
  let payout = 0;
  let label = bet;

  if (["red", "black", "odd", "even", "low", "high"].includes(bet)) {
    label = bet[0].toUpperCase() + bet.slice(1);
    payout = config.payouts[bet];
    win = number !== 0 && (
      (bet === "red" && color === "red") ||
      (bet === "black" && color === "black") ||
      (bet === "odd" && number % 2 === 1) ||
      (bet === "even" && number % 2 === 0) ||
      (bet === "low" && number <= 18) ||
      (bet === "high" && number >= 19)
    );
  } else if (/^dozen[1-3]$/.test(bet)) {
    const dozen = Number(bet.slice(-1));
    label = `${dozen}${dozen === 1 ? "st" : dozen === 2 ? "nd" : "rd"} dozen`;
    payout = config.payouts.dozen;
    win = number >= (dozen - 1) * 12 + 1 && number <= dozen * 12;
  } else if (/^column[1-3]$/.test(bet)) {
    const column = Number(bet.slice(-1));
    label = `Column ${column}`;
    payout = config.payouts.column;
    win = number > 0 && ((number - 1) % 3) + 1 === column;
  } else if (/^straight:\d{1,2}$/.test(bet)) {
    const pick = Number(bet.split(":")[1]);
    if (pick < 0 || pick > 36) throw invalid("Choose a roulette number from 0 to 36.");
    label = `Number ${pick}`;
    payout = config.payouts.straight;
    win = number === pick;
  } else {
    throw invalid("Choose a valid roulette bet.");
  }

  const multiplier = win ? payout : 0;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "roulette", number, color, bet, betLabel: label,
      payout, multiplier, win, reds: config.reds
    },
    summary: `Roulette ${number} ${color} — ${win ? `${label} paid ${payout}x` : `${label} did not win`}`
  };
}

// ---------------------------------------------------------------------------
// Sic Bo
// ---------------------------------------------------------------------------
export function playSicBo(gameId, config, params, rng) {
  const dice = [rng.int(1, 6), rng.int(1, 6), rng.int(1, 6)];
  const total = dice[0] + dice[1] + dice[2];
  const triple = dice[0] === dice[1] && dice[1] === dice[2];
  const bet = String(params.bet || "big");
  const option = config.bets.find((item) => item.id === bet);
  if (!option) throw invalid("Choose a valid Sic Bo bet.");
  let win = false;
  if (option.id === "big") win = !triple && total >= 11;
  else if (option.id === "small") win = !triple && total <= 10;
  else if (option.id === "odd") win = !triple && total % 2 === 1;
  else if (option.id === "even") win = !triple && total % 2 === 0;
  else if (option.id === "any_triple") win = triple;
  else if (option.id.startsWith("total_")) win = total === Number(option.id.slice(6));
  else if (option.id.startsWith("triple_")) win = triple && dice[0] === Number(option.id.slice(7));
  else if (option.id.startsWith("single_")) win = dice.includes(Number(option.id.slice(7)));
  const multiplier = win ? option.payout : 0;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "sicbo", dice, total, triple, bet: option.id, betLabel: option.label,
      payout: option.payout, multiplier, win
    },
    summary: `Sic Bo ${dice.join("+")} = ${total} — ${win ? `${option.label} paid ${option.payout}x` : triple ? "triple, bet loses" : `${option.label} did not win`}`
  };
}

// ---------------------------------------------------------------------------
// Baccarat
// ---------------------------------------------------------------------------
function baccaratTotal(cards) {
  return cards.reduce((sum, card) => sum + (card.rank === 14 ? 1 : card.rank >= 10 ? 0 : card.rank), 0) % 10;
}
function baccaratValue(card) {
  return card.rank === 14 ? 1 : card.rank >= 10 ? 0 : card.rank;
}

export function playBaccarat(gameId, config, params, rng) {
  const shoe = makeShoe(config.decks || 8, rng);
  const draw = () => shoe.pop();
  const player = [draw(), draw()];
  const banker = [draw(), draw()];
  let playerTotal = baccaratTotal(player);
  let bankerTotal = baccaratTotal(banker);
  if (playerTotal < 8 && bankerTotal < 8) {
    let playerThird = null;
    if (playerTotal <= 5) {
      playerThird = draw();
      player.push(playerThird);
      playerTotal = baccaratTotal(player);
    }
    let bankerDraws = false;
    if (!playerThird) {
      bankerDraws = bankerTotal <= 5;
    } else {
      const third = baccaratValue(playerThird);
      if (bankerTotal <= 2) bankerDraws = true;
      else if (bankerTotal === 3) bankerDraws = third !== 8;
      else if (bankerTotal === 4) bankerDraws = third >= 2 && third <= 7;
      else if (bankerTotal === 5) bankerDraws = third >= 4 && third <= 7;
      else if (bankerTotal === 6) bankerDraws = third === 6 || third === 7;
    }
    if (bankerDraws) {
      banker.push(draw());
      bankerTotal = baccaratTotal(banker);
    }
  }
  const winner = playerTotal === bankerTotal ? "tie" : playerTotal > bankerTotal ? "player" : "banker";
  const pairs = { player: player[0].rank === player[1].rank, banker: banker[0].rank === banker[1].rank };
  const bet = Object.prototype.hasOwnProperty.call(config.bets, params.bet) ? params.bet : "player";
  let win = false;
  let push = false;
  let multiplier = 0;
  if (bet === "player" || bet === "banker") {
    if (winner === "tie") { push = true; multiplier = 1; }
    else if (winner === bet) { win = true; multiplier = config.bets[bet]; }
  } else if (bet === "tie") {
    win = winner === "tie"; multiplier = win ? config.bets.tie : 0;
  } else if (bet === "playerPair") {
    win = pairs.player; multiplier = win ? config.bets.playerPair : 0;
  } else if (bet === "bankerPair") {
    win = pairs.banker; multiplier = win ? config.bets.bankerPair : 0;
  }
  const labels = { player: "Player", banker: "Banker", tie: "Tie", playerPair: "Player Pair", bankerPair: "Banker Pair" };
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "baccarat", bet, betLabel: labels[bet], player, banker, playerTotal, bankerTotal,
      winner, pairs, multiplier, win, push
    },
    summary: `Player ${playerTotal} · Banker ${bankerTotal} — ${push ? "tie, stake pushed" : win ? `${labels[bet]} paid ${multiplier}x` : winner === "tie" ? "tie" : `${labels[winner]} won`}`
  };
}

// ---------------------------------------------------------------------------
// Texas Hold'em Prime (player vs dealer)
// ---------------------------------------------------------------------------
export function playHoldem(gameId, config, params, rng) {
  const shoe = makeShoe(1, rng);
  const player = [shoe.pop(), shoe.pop()];
  const dealer = [shoe.pop(), shoe.pop()];
  const board = [shoe.pop(), shoe.pop(), shoe.pop(), shoe.pop(), shoe.pop()];
  const playerBest = bestSeven([...player, ...board]);
  const dealerBest = bestSeven([...dealer, ...board]);
  const comparison = compareScores(playerBest.score, dealerBest.score);
  const multiplier = comparison > 0 ? config.antePayout : comparison === 0 ? 1 : 0;
  const win = comparison > 0;
  const push = comparison === 0;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "holdem", player, dealer, board,
      playerHand: playerBest.label, dealerHand: dealerBest.label,
      result: win ? "win" : push ? "push" : "loss", multiplier, win, push
    },
    summary: `${playerBest.label} vs ${dealerBest.label} — ${win ? `win ${multiplier}x` : push ? "push, stake returned" : "dealer wins"}`
  };
}

// ---------------------------------------------------------------------------
// Multiplier wheel (Wheel of 19X / Dream Wheel)
// ---------------------------------------------------------------------------
export function playWheel(gameId, config, params, rng) {
  const segments = config.segments;
  const index = rng.int(0, segments.length - 1);
  const multiplier = segments[index];
  const win = multiplier > 0;
  return {
    win,
    multiplier,
    outcome: { game: gameId, kind: "wheel", index, segments, segmentCount: segments.length, multiplier, win },
    summary: `Wheel stopped at ${Number(multiplier).toFixed(2)}x`
  };
}

// ---------------------------------------------------------------------------
// TV WheelBet (37-pocket wheel)
// ---------------------------------------------------------------------------
export function playWheelBet(gameId, config, params, rng) {
  const reds = new Set(config.reds);
  const number = rng.int(0, 36);
  const color = number === 0 ? "green" : reds.has(number) ? "red" : "black";
  const betType = String(params.bet || "red");
  let win = false;
  let payout = 0;
  let betLabel = "";
  let chosenNumber = null;
  if (betType === "red" || betType === "black") {
    win = number !== 0 && color === betType;
    payout = config.payouts[betType];
    betLabel = betType[0].toUpperCase() + betType.slice(1);
  } else if (betType === "green") {
    win = number === 0;
    payout = config.payouts.green;
    betLabel = "Zero";
  } else if (betType === "number") {
    chosenNumber = Number(params.number);
    if (!Number.isInteger(chosenNumber) || chosenNumber < 0 || chosenNumber > 36) {
      throw invalid("Choose a wheel number from 0 to 36.");
    }
    win = number === chosenNumber;
    payout = config.payouts.straight;
    betLabel = `Number ${chosenNumber}`;
  } else {
    throw invalid("Choose red, black, zero or a wheel number.");
  }
  const multiplier = win ? payout : 0;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "wheelbet", bet: betType, betLabel, chosenNumber, number, color,
      payout, multiplier, win, reds: config.reds
    },
    summary: `Wheel ${number} ${color} — ${win ? `${betLabel} paid ${payout}x` : `${betLabel} did not win`}`
  };
}

// ---------------------------------------------------------------------------
// War of Elements
// ---------------------------------------------------------------------------
export function playElements(gameId, config, params, rng) {
  const elements = config.elements;
  const pick = Math.min(elements.length - 1, Math.max(0, Number(params.element ?? 0) || 0));
  const winner = pickWeightedIndex(elements.map((element) => 1 / element.payout), rng);
  const win = winner === pick;
  const multiplier = win ? elements[pick].payout : 0;
  return {
    win,
    multiplier,
    outcome: { game: gameId, kind: "elements", pick, winner, elements, multiplier, win },
    summary: `${elements[winner].label} won — ${win ? `${multiplier.toFixed(2)}x` : "no win"}`
  };
}

// ---------------------------------------------------------------------------
// Reef Hunter / Shadow Hunt
// ---------------------------------------------------------------------------
export function playFishing(gameId, config, params, rng) {
  const targets = config.targets;
  const pick = Math.min(targets.length - 1, Math.max(0, Number(params.target ?? 0) || 0));
  const winner = pickWeightedIndex(targets.map((target) => 1 / target.payout), rng);
  const win = winner === pick;
  const multiplier = win ? targets[pick].payout : 0;
  return {
    win,
    multiplier,
    outcome: { game: gameId, kind: "fishing", pick, winner, targets, multiplier, win },
    summary: `${targets[winner].label} ${gameId === "shadow-hunt" ? "spotted" : "caught"} — ${win ? `${multiplier}x` : "no catch"}`
  };
}

// ---------------------------------------------------------------------------
// Bingo
// ---------------------------------------------------------------------------
export function playBingo(gameId, config, params, rng) {
  const { cols, rows, pool, draw, payouts } = config;
  const ticket = shuffleWithRng(Array.from({ length: pool }, (_, index) => index + 1), rng).slice(0, cols * rows);
  const grid = Array.from({ length: rows }, (_, row) => ticket.slice(row * cols, row * cols + cols));
  const drawn = shuffleWithRng(Array.from({ length: pool }, (_, index) => index + 1), rng).slice(0, draw);
  const marked = new Set(drawn);
  const rowLines = grid.filter((row) => row.every((number) => marked.has(number))).length;
  const colLines = Array.from({ length: cols }, (_, col) => col).filter((col) => grid.every((row) => marked.has(row[col]))).length;
  const diagDown = grid.every((row, index) => marked.has(row[index])) ? 1 : 0;
  const diagUp = grid.every((row, index) => marked.has(row[cols - 1 - index])) ? 1 : 0;
  const lines = rowLines + colLines + diagDown + diagUp;
  const fullHouse = grid.flat().every((number) => marked.has(number));
  const multiplier = fullHouse
    ? payouts.fullHouse
    : lines >= 3
      ? (payouts.lines3plus ?? payouts.lines2)
      : lines === 2
        ? payouts.lines2
        : lines === 1
          ? payouts.lines1
          : 0;
  const win = multiplier > 0;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId, kind: "bingo", cols, rows, pool, drawCount: draw, draw: drawn, grid,
      lines, fullHouse, multiplier, win,
      lineRows: rowLines, lineCols: colLines, lineDiagonals: diagDown + diagUp
    },
    summary: fullHouse ? "Full house!" : lines > 0 ? `${lines} bingo line${lines === 1 ? "" : "s"} — ${multiplier}x` : "No completed line"
  };
}

// ---------------------------------------------------------------------------
// Toto 15
// ---------------------------------------------------------------------------
export function playToto(gameId, config, params, rng) {
  const fixtureCount = config.fixtures.length;
  const picks = Array.isArray(params.picks) ? params.picks.map(Number) : [];
  if (picks.length !== fixtureCount || picks.some((pick) => ![0, 1, 2].includes(pick))) {
    throw Object.assign(new Error(`Choose home, draw or away for all ${fixtureCount} fixtures.`), { status: 400, code: "invalid_toto_picks" });
  }
  const results = Array.from({ length: fixtureCount }, () => rng.int(0, 2));
  const correct = picks.reduce((total, pick, index) => total + (pick === results[index] ? 1 : 0), 0);
  const multiplier = Number(config.payouts[String(correct)] || 0);
  return {
    win: multiplier > 0,
    multiplier,
    outcome: { game: gameId, kind: "toto", picks, results, correct, multiplier, win: multiplier > 0 },
    summary: `${correct} of ${fixtureCount} correct — ${multiplier > 0 ? `${multiplier.toFixed(2)}x` : "no prize"}`
  };
}

// ---------------------------------------------------------------------------
// Lotto 6/36
// ---------------------------------------------------------------------------
export function playLotto(gameId, config, params, rng) {
  const picks = Array.isArray(params.picks)
    ? [...new Set(params.picks.map(Number).filter((number) => Number.isInteger(number) && number >= 1 && number <= config.pool))]
    : [];
  if (picks.length !== config.pick) throw Object.assign(new Error(`Pick ${config.pick} different numbers from 1 to ${config.pool}.`), { status: 400, code: "invalid_lotto_picks" });
  const draw = shuffleWithRng(Array.from({ length: config.pool }, (_, index) => index + 1), rng).slice(0, config.pick);
  const matches = picks.filter((number) => draw.includes(number)).length;
  const multiplier = Number(config.payouts[String(matches)] || 0);
  return {
    win: multiplier > 0,
    multiplier,
    outcome: { game: gameId, kind: "lotto", picks, draw, matches, multiplier, win: multiplier > 0 },
    summary: `${matches} of ${config.pick} matched — ${multiplier > 0 ? `${multiplier}x` : "no prize"}`
  };
}



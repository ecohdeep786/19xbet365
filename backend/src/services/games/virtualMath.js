import { pickWeightedIndex, shuffleWithRng } from "./rng.js";

function poisson(lambda, rng, cap = 7) {
  const limit = Math.exp(-lambda);
  let k = 0;
  let product = 1;
  do {
    k += 1;
    product *= rng.float();
  } while (product > limit);
  return Math.min(k - 1, cap);
}

function gaussian(rng) {
  const u = Math.max(1e-9, rng.float());
  const v = rng.float();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function simulateFootball(fixture, rng) {
  const homeStrength = Number(fixture.home.strength) || 1;
  const awayStrength = Number(fixture.away.strength) || 1;
  const homeLambda = Math.min(3.4, Math.max(0.2, 1.38 * (homeStrength / awayStrength)));
  const awayLambda = Math.min(3.0, Math.max(0.18, 1.06 * (awayStrength / homeStrength)));
  const homeGoals = poisson(homeLambda, rng);
  const awayGoals = poisson(awayLambda, rng);
  const events = [];
  for (let i = 0; i < homeGoals; i += 1) events.push({ minute: rng.int(1, 90), team: "home" });
  for (let i = 0; i < awayGoals; i += 1) events.push({ minute: rng.int(1, 90), team: "away" });
  events.sort((a, b) => a.minute - b.minute);
  const halfTime = {
    home: events.filter((event) => event.team === "home" && event.minute <= 45).length,
    away: events.filter((event) => event.team === "away" && event.minute <= 45).length
  };
  const winner = homeGoals === awayGoals ? "draw" : homeGoals > awayGoals ? "home" : "away";
  return {
    homeGoals, awayGoals, halfTime, events, winner,
    score: `${homeGoals}-${awayGoals}`,
    minutes: 90
  };
}

export function simulateBasketball(fixture, rng) {
  const homeStrength = Number(fixture.home.strength) || 1;
  const awayStrength = Number(fixture.away.strength) || 1;
  const diff = homeStrength - awayStrength;
  const homeMean = 101 + 16 * diff;
  const awayMean = 101 - 16 * diff;
  const quarters = [];
  let homePoints = 0;
  let awayPoints = 0;
  for (let quarter = 1; quarter <= 4; quarter += 1) {
    const homeQuarter = Math.max(8, Math.round(homeMean / 4 + gaussian(rng) * 6.2));
    const awayQuarter = Math.max(8, Math.round(awayMean / 4 + gaussian(rng) * 6.2));
    quarters.push({ quarter, home: homeQuarter, away: awayQuarter });
    homePoints += homeQuarter;
    awayPoints += awayQuarter;
  }
  let overtime = 0;
  while (homePoints === awayPoints && overtime < 4) {
    overtime += 1;
    let homeOvertime = Math.max(2, Math.round(9 + gaussian(rng) * 3));
    let awayOvertime = Math.max(2, Math.round(9 + gaussian(rng) * 3));
    if (homeOvertime === awayOvertime) homeOvertime += rng.int(0, 1) === 0 ? 1 : -1;
    quarters.push({ quarter: `OT${overtime}`, home: homeOvertime, away: awayOvertime, overtime: true });
    homePoints += homeOvertime;
    awayPoints += awayOvertime;
  }
  const winner = homePoints > awayPoints ? "home" : "away";
  return {
    quarters, homePoints, awayPoints, winner,
    score: `${homePoints}-${awayPoints}`
  };
}

function simulateTennisSet(homeGameChance, rng) {
  let home = 0;
  let away = 0;
  let tiebreak = false;
  while (true) {
    if (rng.float() < homeGameChance) home += 1;
    else away += 1;
    if (home === 6 && away === 6) {
      tiebreak = true;
      if (rng.float() < homeGameChance) home += 1;
      else away += 1;
      break;
    }
    if ((home >= 6 || away >= 6) && Math.abs(home - away) >= 2) break;
  }
  return { home, away, tiebreak, winner: home > away ? "home" : "away" };
}

export function simulateTennis(fixture, rng) {
  const homeStrength = Number(fixture.home.strength) || 1;
  const awayStrength = Number(fixture.away.strength) || 1;
  const homeGameChance = Math.min(0.78, Math.max(0.22, (homeStrength / (homeStrength + awayStrength)) * 1.02));
  const sets = [];
  const setsWon = { home: 0, away: 0 };
  while (setsWon.home < 2 && setsWon.away < 2) {
    const set = simulateTennisSet(homeGameChance, rng);
    sets.push(set);
    setsWon[set.winner] += 1;
  }
  const winner = setsWon.home > setsWon.away ? "home" : "away";
  return {
    sets: sets.map(({ home, away, tiebreak }) => ({ home, away, tiebreak })),
    setsWon, winner,
    score: `${setsWon.home}-${setsWon.away}`
  };
}

export function simulateFixture(sport, fixture, rng) {
  if (sport === "football") return simulateFootball(fixture, rng);
  if (sport === "basketball") return simulateBasketball(fixture, rng);
  if (sport === "tennis") return simulateTennis(fixture, rng);
  throw new Error(`Unsupported virtual sport: ${sport}`);
}

/** Payout outcome for a single virtual match fixture (used by calibration too). */
export function resolveVirtualMatch(sport, fixture, bet, rng) {
  const result = simulateFixture(sport, fixture, rng);
  const win = result.winner === bet;
  return { win, result };
}

function playRace(gameId, config, params, rng) {
  const runners = config.runners;
  const runnerIndex = Math.min(runners.length - 1, Math.max(0, Number(params.runner ?? 0) || 0));
  const weights = runners.map((runner) => 1 / runner.odds);
  const winner = pickWeightedIndex(weights, rng);
  const others = runners.map((_, index) => index).filter((index) => index !== winner);
  const finishOrder = [winner, ...shuffleWithRng(others, rng)];
  const chosen = runnerIndex;
  const win = winner === chosen;
  const multiplier = win ? runners[chosen].odds : 0;
  const winnerName = runners[winner].name;
  const chosenPlace = finishOrder.indexOf(chosen) + 1;
  return {
    win,
    multiplier,
    outcome: {
      game: gameId,
      kind: "race",
      sport: config.sport,
      eventName: config.eventName,
      runners,
      chosen,
      winner,
      finishOrder,
      multiplier,
      win
    },
    summary: win
      ? `${winnerName} won — your pick paid ${multiplier.toFixed(2)}x`
      : `${winnerName} won — your pick finished ${chosenPlace} of ${runners.length}`
  };
}

function playMatch(gameId, config, params, rng) {
  const fixtures = config.fixtures;
  const fixtureIndex = Math.min(fixtures.length - 1, Math.max(0, Number(params.fixture ?? 0) || 0));
  const markets = config.markets;
  const bet = markets.includes(params.bet) ? params.bet : markets[0];
  const results = fixtures.map((fixture) => ({ fixture, result: simulateFixture(config.sport, fixture, rng) }));
  const selected = results[fixtureIndex];
  const odds = selected.fixture.odds || {};
  const win = selected.result.winner === bet;
  const multiplier = win ? Number(odds[bet] || 0) : 0;
  const homeName = selected.fixture.home.name;
  const awayName = selected.fixture.away.name;
  const selectionLabel = bet === "home" ? homeName : bet === "away" ? awayName : "Draw";
  let summary;
  if (config.sport === "football") {
    summary = `${homeName} ${selected.result.homeGoals}-${selected.result.awayGoals} ${awayName} — ${win ? `your ${selectionLabel} bet won ${multiplier.toFixed(2)}x` : `${selectionLabel} did not land`}`;
  } else if (config.sport === "basketball") {
    summary = `${homeName} ${selected.result.homePoints}-${selected.result.awayPoints} ${awayName} — ${win ? `${selectionLabel} won ${multiplier.toFixed(2)}x` : `${selectionLabel} did not win`}`;
  } else {
    summary = `${homeName} ${selected.result.setsWon.home}-${selected.result.setsWon.away} ${awayName} — ${win ? `${selectionLabel} won ${multiplier.toFixed(2)}x` : `${selectionLabel} did not win`}`;
  }
  return {
    win,
    multiplier,
    outcome: {
      game: gameId,
      kind: "match",
      sport: config.sport,
      fixtureIndex,
      fixture: selected.fixture,
      bet,
      selectionLabel,
      odds,
      result: selected.result,
      results: results.map((entry) => ({
        id: entry.fixture.id,
        home: entry.fixture.home.name,
        away: entry.fixture.away.name,
        score: entry.result.score,
        winner: entry.result.winner
      })),
      multiplier,
      win
    },
    summary
  };
}

export function playVirtual(gameId, config, params, rng) {
  if (config.kind === "race") return playRace(gameId, config, params, rng);
  if (config.kind === "match") return playMatch(gameId, config, params, rng);
  throw Object.assign(new Error("Virtual event configuration is invalid."), { status: 500, code: "invalid_game_rule" });
}

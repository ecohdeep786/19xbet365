import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL("../backend/.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
const { query, pool } = await import("../backend/src/db.js");
const { runDemoSettlementCycle } = await import("../backend/src/services/sportsbook.js");

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
let cookie = "";
async function request(path, options = {}, expected = 200) {
  const res = await fetch(base + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) }
  });
  for (const item of res.headers.getSetCookie?.() || []) cookie = item.split(";")[0];
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (Array.isArray(expected) ? !expected.includes(res.status) : res.status !== expected) {
    throw new Error(`${path}: expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

try {
  const login = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "player@19xbet365.test", password: "19X#2026" })
  });
  const balanceBefore = Number(login.user.balance);

  // Use two football fixtures and make them upcoming so bets can be placed.
  const football = (await query(
    `SELECT m.id, m.home_team, m.away_team FROM matches m
     WHERE m.sport = 'football' AND m.source <> 'espn'
       AND NOT EXISTS (
         SELECT 1 FROM bet_selections bs JOIN bets b ON b.id = bs.bet_id
         WHERE bs.match_id = m.id AND b.status = 'open'
       )
     ORDER BY m.id LIMIT 2`
  )).rows;
  if (football.length < 2) throw new Error("Two football fixtures are required for the multi-market test.");
  const [matchA, matchB] = football;
  await query(
    `UPDATE matches SET status = 'upcoming', start_time = now() + interval '1 hour', result_home = NULL, result_away = NULL, settled_at = NULL
     WHERE id = ANY($1::text[])`,
    [[matchA.id, matchB.id]]
  );

  const publicMatches = (await request("/api/matches")).matches;
  const pubA = publicMatches.find((match) => match.id === matchA.id);
  const pubB = publicMatches.find((match) => match.id === matchB.id);
  const publicChecks = {
    footballMarketsExposed: Boolean(pubA?.markets?.doubleChance && pubA.markets.totals && pubA.markets.btts && pubB?.markets),
    doubleChanceOddsValid: ["1x", "12", "x2"].every((key) => Number(pubA.markets.doubleChance[key]) > 1),
    totalsOddsValid: pubA.markets.totals.line === 2.5 && pubA.markets.totals.over > 1 && pubA.markets.totals.under > 1,
    bttsOddsValid: pubA.markets.btts.yes > 1 && pubA.markets.btts.no > 1
  };

  const singleBets = [
    { key: "dc1x", matchId: matchA.id, selection: "1x", stake: 100, market: "double_chance" },
    { key: "dc12", matchId: matchA.id, selection: "12", stake: 50, market: "double_chance" },
    { key: "dcx2", matchId: matchB.id, selection: "x2", stake: 50, market: "double_chance" },
    { key: "over", matchId: matchA.id, selection: "over25", stake: 50, market: "totals_2.5" },
    { key: "under", matchId: matchB.id, selection: "under25", stake: 50, market: "totals_2.5" },
    { key: "bttsYes", matchId: matchB.id, selection: "btts_yes", stake: 50, market: "btts" },
    { key: "bttsNo", matchId: matchA.id, selection: "btts_no", stake: 50, market: "btts" }
  ];
  const placed = {};
  for (const bet of singleBets) {
    const response = await request("/api/bets", {
      method: "POST",
      body: JSON.stringify({ selections: [{ matchId: bet.matchId, selection: bet.selection }], stake: bet.stake })
    }, 201);
    const selection = response.bet.selections[0];
    if (selection.market !== bet.market) throw new Error(`${bet.key}: expected market ${bet.market}, got ${selection.market}`);
    if (!selection.selectionLabel || !/Double Chance|Total Goals 2\.5|Both Teams To Score/.test(selection.selectionLabel)) {
      throw new Error(`${bet.key}: selection label missing market name: ${selection.selectionLabel}`);
    }
    placed[bet.key] = { ...bet, betId: response.bet.id, potentialReturn: Number(response.bet.potentialReturn), odds: Number(selection.odds) };
  }
  const accaSelections = [
    { matchId: matchA.id, selection: "x2" },
    { matchId: matchB.id, selection: "btts_yes" }
  ];
  const accaResponse = await request("/api/bets", {
    method: "POST",
    body: JSON.stringify({ selections: accaSelections, stake: 100 })
  }, 201);
  const accaBet = { betId: accaResponse.bet.id, stake: 100, potentialReturn: Number(accaResponse.bet.potentialReturn), selections: accaSelections };

  // Invalid selections/market combinations are rejected without a debit.
  const nonFootball = (await query("SELECT id FROM matches WHERE sport <> 'football' AND source <> 'espn' AND status <> 'finished' LIMIT 1")).rows[0];
  const balanceAfterPlacement = (await request("/api/player/overview")).user.balance;
  const badMarket = await request("/api/bets", {
    method: "POST",
    body: JSON.stringify({ selections: [{ matchId: nonFootball.id, selection: "over25" }], stake: 10 })
  }, 400);
  const badSelection = await request("/api/bets", {
    method: "POST",
    body: JSON.stringify({ selections: [{ matchId: matchA.id, selection: "nonsense" }], stake: 10 })
  }, 400);
  const balanceAfterRejected = (await request("/api/player/overview")).user.balance;
  const validationChecks = {
    rejectsExtraMarketOnNonFootball: badMarket.error === "invalid_selection",
    rejectsUnknownSelection: badSelection.error === "invalid_selection",
    rejectedBetsDoNotDebit: Number(balanceAfterRejected) === Number(balanceAfterPlacement)
  };

  // Force both football fixtures to finish through the demo settlement worker.
  await query(
    "UPDATE matches SET status = 'live', start_time = now() - interval '2 hours' WHERE id = ANY($1::text[])",
    [[matchA.id, matchB.id]]
  );
  const cycle = await runDemoSettlementCycle();
  const finished = (await query("SELECT * FROM matches WHERE id = ANY($1::text[])", [[matchA.id, matchB.id]])).rows;
  const matchRow = Object.fromEntries(finished.map((row) => [row.id, row]));
  const allBetIds = [...Object.values(placed).map((bet) => bet.betId), accaBet.betId];
  const betRows = (await query("SELECT * FROM bets WHERE id = ANY($1::uuid[])", [allBetIds])).rows;
  const selectionRows = (await query("SELECT * FROM bet_selections WHERE bet_id = ANY($1::uuid[])", [allBetIds])).rows;
  const account = (await query("SELECT balance FROM accounts WHERE email = 'player@19xbet365.test'")).rows[0];

  const expectedSelectionResult = (match, market, selection) => {
    const home = Number(match.result_home);
    const away = Number(match.result_away);
    const outcome = home > away ? "home" : home < away ? "away" : "draw";
    if (market === "1x2") return selection === outcome ? "won" : "lost";
    if (market === "double_chance") {
      const won = (selection === "1x" && outcome !== "away") || (selection === "12" && outcome !== "draw") || (selection === "x2" && outcome !== "home");
      return won ? "won" : "lost";
    }
    if (market === "totals_2.5") {
      const total = home + away;
      const won = (selection === "over25" && total > 2.5) || (selection === "under25" && total < 2.5);
      return won ? "won" : "lost";
    }
    if (market === "btts") {
      const both = home > 0 && away > 0;
      const won = (selection === "btts_yes" && both) || (selection === "btts_no" && !both);
      return won ? "won" : "lost";
    }
    throw new Error(`Unknown market ${market}`);
  };

  const selectionChecks = {};
  let expectedPayouts = 0;
  for (const [key, bet] of Object.entries(placed)) {
    const row = selectionRows.find((item) => item.bet_id === bet.betId);
    const expected = expectedSelectionResult(matchRow[bet.matchId], bet.market, bet.selection);
    selectionChecks[`${key}SelectionSettled`] = row?.result === expected;
    const betRow = betRows.find((item) => item.id === bet.betId);
    selectionChecks[`${key}BetSettled`] = betRow?.status === (expected === "won" ? "won" : "lost");
    selectionChecks[`${key}PayoutCorrect`] = Math.abs(Number(betRow?.payout) - (expected === "won" ? bet.potentialReturn : 0)) < 0.01;
    if (expected === "won") expectedPayouts += bet.potentialReturn;
  }
  const accaRows = selectionRows.filter((item) => item.bet_id === accaBet.betId);
  const accaExpectations = accaBet.selections.map((item) => expectedSelectionResult(
    matchRow[item.matchId],
    item.selection === "x2" ? "double_chance" : "btts",
    item.selection
  ));
  const accaWon = accaExpectations.every((result) => result === "won");
  const accaRow = betRows.find((item) => item.id === accaBet.betId);
  selectionChecks.accaSelectionsSettled = accaRows.length === 2 && accaRows.every((row) => row.result === expectedSelectionResult(
    matchRow[row.match_id], row.market, row.selection
  ));
  selectionChecks.accaStatusCorrect = accaRow?.status === (accaWon ? "won" : "lost");
  selectionChecks.accaPayoutCorrect = Math.abs(Number(accaRow?.payout) - (accaWon ? accaBet.potentialReturn : 0)) < 0.01;
  if (accaWon) expectedPayouts += accaBet.potentialReturn;

  const totalStakes = Object.values(placed).reduce((sum, bet) => sum + bet.stake, 0) + accaBet.stake;
  const expectedBalance = round2(balanceBefore - totalStakes + expectedPayouts);
  const ledgerChecks = {
    fixturesFinished: finished.every((row) => row.status === "finished" && row.result_home != null && row.result_away != null),
    balanceReconciled: Math.abs(Number(account.balance) - expectedBalance) < 0.01
  };

  const checks = { ...publicChecks, ...validationChecks, ...selectionChecks, ...ledgerChecks };
  console.log(JSON.stringify({
    fixtures: finished.map((row) => ({ id: row.id, teams: `${row.home_team} vs ${row.away_team}`, score: `${row.result_home}-${row.result_away}`, markets: pubA.id === row.id ? pubA.markets : pubB.markets })),
    balanceBefore,
    totalStakes,
    expectedPayouts: round2(expectedPayouts),
    balanceAfter: Number(account.balance),
    cycle: { started: cycle.started, finished: cycle.finished, betsSettled: cycle.settled.length },
    checks,
    pass: Object.values(checks).every(Boolean)
  }, null, 2));
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
} finally {
  await pool.end();
}

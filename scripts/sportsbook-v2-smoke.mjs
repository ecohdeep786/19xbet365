import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL("../backend/.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
const { query, withTransaction, pool } = await import("../backend/src/db.js");
const { runDemoSettlementCycle, settleBetsForMatch } = await import("../backend/src/services/sportsbook.js");

const BASE = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
let cookie = "";
async function request(path, options = {}, expected = 200) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(options.headers || {}) }
  });
  for (const item of res.headers.getSetCookie?.() || []) cookie = item.split(";")[0];
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (Array.isArray(expected) ? !expected.includes(res.status) : res.status !== expected) {
    throw new Error(`${path}: expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
  }
  return { status: res.status, data };
}
const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const checks = {};
const check = (name, pass, detail = "") => {
  checks[name] = Boolean(pass);
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 160)}` : ""}`);
};

let cookie2 = "";
async function requestAs(email, path, options = {}, expected = 200) {
  let localCookie = cookie2;
  const res = await fetch(BASE + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(localCookie ? { Cookie: localCookie } : {}), ...(options.headers || {}) }
  });
  for (const item of res.headers.getSetCookie?.() || []) localCookie = item.split(";")[0];
  cookie2 = localCookie;
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (Array.isArray(expected) ? !expected.includes(res.status) : res.status !== expected) {
    throw new Error(`${path}: expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
  }
  return { status: res.status, data };
}

try {
  const login = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "player@19xbet365.test", password: "19X#2026" }) }, 200);
  const startBalance = Number(login.data.user.balance);

  // -------------------------------------------------------------------------
  // 1. Public board: Kabaddi, market groups, moving live prices and match centre.
  // -------------------------------------------------------------------------
  const bootstrap = (await request("/api/bootstrap")).data;
  check("bootstrap includes Kabaddi and 13 sports", bootstrap.sports.some((sport) => sport.slug === "kabaddi") && bootstrap.sports.length >= 13, bootstrap.sports.map((sport) => sport.slug).join(","));
  check("catalogue exposes Kabaddi fixtures", bootstrap.matches.some((match) => match.sport === "kabaddi" && match.id.startsWith("m04")));

  const publicMatches = (await request("/api/matches")).data.matches;
  const upcomingFootball = publicMatches.find((match) => match.sport === "football" && match.status === "upcoming");
  const liveFootball = publicMatches.find((match) => match.sport === "football" && match.status === "live");
  const upcomingKabaddi = publicMatches.find((match) => match.sport === "kabaddi" && match.status === "upcoming");
  const upcomingBasketball = publicMatches.find((match) => match.sport === "basketball" && match.status === "upcoming");
  const footballGroups = upcomingFootball?.markets?.groups || [];
  check("football exposes expanded market groups", ["1x2", "double_chance", "draw_no_bet", "totals_1.5", "totals_2.5", "totals_3.5", "btts", "team_totals_1.5", "odd_even", "correct_score"].every((key) => footballGroups.some((group) => group.key === key)), footballGroups.map((group) => group.key).join(","));
  check("correct score market has 15 selections", (footballGroups.find((group) => group.key === "correct_score")?.selections?.length || 0) === 15);
  check("all football odds are valid prices", footballGroups.every((group) => group.selections.every((selection) => Number(selection.odds) > 1)));
  check("Kabaddi exposes 1X2, double chance, DNB and total", upcomingKabaddi?.markets?.groups?.some((group) => group.key === "1x2") && upcomingKabaddi.markets.groups.some((group) => group.key === "double_chance") && upcomingKabaddi.markets.groups.some((group) => group.key === "draw_no_bet") && upcomingKabaddi.markets.groups.some((group) => group.key === "total"), upcomingKabaddi?.markets?.groups?.map((g) => g.key).join(","));
  check("basketball exposes 1X2 and Total Points", upcomingBasketball?.markets?.groups?.some((group) => group.key === "1x2") && upcomingBasketball.markets.groups.some((group) => group.key === "total" && /Points/.test(group.label)), upcomingBasketball?.markets?.groups?.map((g) => `${g.key}:${g.label}`).join(","));
  check("live football shows moving 1X2 prices and progress", liveFootball && liveFootball.minute && typeof liveFootball.progress === "number" && /'/.test(liveFootball.minute), `${liveFootball?.minute} ${liveFootball?.progress}% ${JSON.stringify(liveFootball?.odds)}`);
  const storedLive = (await query("SELECT odds_home, odds_draw, odds_away, score_home, score_away FROM matches WHERE id = $1", [liveFootball.id])).rows[0];
  const liveMoved = Math.abs(Number(storedLive.odds_home) - Number(liveFootball.odds.home)) > 0.001 || Math.abs(Number(storedLive.odds_draw) - Number(liveFootball.odds.draw)) > 0.001 || Math.abs(Number(storedLive.odds_away) - Number(liveFootball.odds.away)) > 0.001;
  check("live prices differ from stored pre-match prices", liveMoved, `${storedLive.odds_home}/${storedLive.odds_draw}/${storedLive.odds_away} -> ${liveFootball.odds.home}/${liveFootball.odds.draw}/${liveFootball.odds.away}`);

  const detailUpcoming = (await request(`/api/matches/${upcomingFootball.id}`)).data;
  check("match centre endpoint returns markets and tracker for upcoming event", detailUpcoming.match.id === upcomingFootball.id && detailUpcoming.centre?.stats?.length >= 4 && detailUpcoming.centre?.venue && detailUpcoming.match.markets.groups.length >= 8);
  check("upcoming match centre has no fabricated timeline", Array.isArray(detailUpcoming.centre.timeline) && detailUpcoming.centre.timeline.length === 0);
  const liveDetail = (await request(`/api/matches/${liveFootball.id}`)).data;
  check("live match centre returns timeline and stats", liveDetail.centre?.timeline?.length > 0 && liveDetail.centre?.stats?.length >= 4 && liveDetail.centre?.progress > 0, `${liveDetail.centre?.timeline?.length} events`);
  await request("/api/matches/does-not-exist", {}, 404);

  // -------------------------------------------------------------------------
  // 2. Prepare clean upcoming fixtures for placement, system and settlement tests.
  // -------------------------------------------------------------------------
  const available = (await query(
    `SELECT m.* FROM matches m
     WHERE m.status = 'upcoming' AND m.is_demo AND m.source <> 'espn'
       AND NOT EXISTS (
         SELECT 1 FROM bet_selections bs JOIN bets b ON b.id = bs.bet_id
         WHERE bs.match_id = m.id AND b.status = 'open'
       )
     ORDER BY m.id`
  )).rows;
  const bySport = (sport) => available.filter((row) => row.sport === sport);
  const football = bySport("football");
  const kabaddi = bySport("kabaddi");
  if (football.length < 5 || kabaddi.length < 1) throw new Error(`Need at least 5 upcoming football and 1 kabaddi fixture; have ${football.length}/${kabaddi.length}`);
  const [sysA, sysB, singleA, singleB, cashA, cashB] = football;
  const sysC = kabaddi[0];
  const fixtureIds = [sysA.id, sysB.id, sysC.id, singleA.id, singleB.id, cashA.id, cashB.id];
  await query(
    `UPDATE matches SET status = 'upcoming', start_time = now() + interval '2 hours', score_home = NULL, score_away = NULL,
       result_home = NULL, result_away = NULL, settled_at = NULL WHERE id = ANY($1::text[])`,
    [fixtureIds]
  );

  // -------------------------------------------------------------------------
  // 3. Validation and system / multiple singles placement.
  // -------------------------------------------------------------------------
  const badSelection = await request("/api/bets", { method: "POST", body: JSON.stringify({ selections: [{ matchId: sysA.id, selection: "nonsense" }], stake: 10 }) }, 400);
  check("unknown selection rejected", badSelection.data.error === "invalid_selection");
  const badNonFootball = await request("/api/bets", { method: "POST", body: JSON.stringify({ selections: [{ matchId: sysC.id, selection: "over25" }], stake: 10 }) }, 400);
  check("football-only market rejected on Kabaddi", badNonFootball.data.error === "invalid_selection");
  const badSystem = await request("/api/bets", { method: "POST", body: JSON.stringify({ mode: "system", systemSize: 4, stake: 10, selections: [{ matchId: sysA.id, selection: "home" }, { matchId: sysB.id, selection: "home" }, { matchId: sysC.id, selection: "home" }] }) }, 400);
  check("invalid system size rejected", badSystem.data.error === "invalid_system");

  const systemRes = await request("/api/bets", {
    method: "POST",
    body: JSON.stringify({
      mode: "system", systemSize: 2, stake: 50,
      selections: [
        { matchId: sysA.id, selection: "over15" },
        { matchId: sysB.id, selection: "btts_yes" },
        { matchId: sysC.id, selection: "total_over" }
      ]
    })
  }, 201);
  check("2/3 system creates three combination tickets", systemRes.data.bets?.length === 3 && systemRes.data.bets.every((bet) => bet.type === "system" && bet.systemSize === 2 && bet.systemLegs === 3 && bet.selections.length === 2), `bets=${systemRes.data.bets?.length} totalStake=${systemRes.data.totalStake}`);
  check("system total stake is stake x combinations", Math.abs(systemRes.data.totalStake - 150) < 0.01 && Math.abs(systemRes.data.totalPotentialReturn - round2(systemRes.data.bets.reduce((sum, bet) => sum + bet.potentialReturn, 0))) < 0.01, `${systemRes.data.totalStake} / ${systemRes.data.totalPotentialReturn}`);
  const systemRows = (await query("SELECT id, type, system_size, system_legs, stake, status FROM bets WHERE id = ANY($1::uuid[])", [systemRes.data.bets.map((bet) => bet.id)])).rows;
  check("system tickets persisted with metadata", systemRows.length === 3 && systemRows.every((row) => row.type === "system" && row.system_size === 2 && row.system_legs === 3 && row.status === "open"));

  const singlesRes = await request("/api/bets", {
    method: "POST",
    body: JSON.stringify({ mode: "singles", stake: 25, selections: [{ matchId: sysA.id, selection: "over35" }, { matchId: sysB.id, selection: "odd" }] })
  }, 201);
  check("multiple singles creates separate single bets", singlesRes.data.bets?.length === 2 && singlesRes.data.bets.every((bet) => bet.type === "single" && bet.selections.length === 1) && Math.abs(singlesRes.data.totalStake - 50) < 0.01, `bets=${singlesRes.data.bets?.length} stake=${singlesRes.data.totalStake}`);

  const dnbSingleRes = await request("/api/bets", { method: "POST", body: JSON.stringify({ mode: "single", stake: 60, selections: [{ matchId: singleA.id, selection: "dnb_home" }] }) }, 201);
  check("DNB selection label is clean", dnbSingleRes.data.bet.selections[0].market === "draw_no_bet" && dnbSingleRes.data.bet.selections[0].selectionLabel === `${singleA.home_team} vs ${singleA.away_team} · Draw No Bet: ${singleA.home_team}`, dnbSingleRes.data.bet.selections[0].selectionLabel);
  const csCheck = await request("/api/bets", { method: "POST", body: JSON.stringify({ mode: "single", stake: 20, selections: [{ matchId: singleB.id, selection: "cs_2_1" }] }) }, 201);
  check("correct score label is clean", csCheck.data.bet.selections[0].selectionLabel === `${singleB.home_team} vs ${singleB.away_team} · Correct Score: 2-1`, csCheck.data.bet.selections[0].selectionLabel);
  const dnbAccaRes = await request("/api/bets", {
    method: "POST",
    body: JSON.stringify({ mode: "acca", stake: 100, selections: [{ matchId: singleA.id, selection: "dnb_home" }, { matchId: singleB.id, selection: "home" }] })
  }, 201);
  const dnbAccaOdds = round2(dnbAccaRes.data.bet.selections.reduce((product, item) => product * item.odds, 1));
  check("DNB acca placed", dnbAccaRes.data.bet.type === "acca" && dnbAccaRes.data.bet.selections.length === 2);

  // -------------------------------------------------------------------------
  // 4. Void-leg settlement: DNB single refunds on a draw, acca drops the void leg.
  // -------------------------------------------------------------------------
  await query("UPDATE matches SET status = 'finished', score_home = '1', score_away = '1', result_home = 1, result_away = 1, settled_at = now() WHERE id = $1", [singleA.id]);
  await query("UPDATE matches SET status = 'finished', score_home = '2', score_away = '1', result_home = 2, result_away = 1, settled_at = now() WHERE id = $1", [singleB.id]);
  const [singleARow, singleBRow] = await Promise.all([
    query("SELECT * FROM matches WHERE id = $1", [singleA.id]),
    query("SELECT * FROM matches WHERE id = $1", [singleB.id])
  ]);
  await withTransaction(async (client) => {
    await settleBetsForMatch(client, singleARow.rows[0]);
    await settleBetsForMatch(client, singleBRow.rows[0]);
  });
  const dnbSingleFinal = (await query("SELECT * FROM bets WHERE id = $1", [dnbSingleRes.data.bet.id])).rows[0];
  check("DNB single voids and refunds on a draw", dnbSingleFinal.status === "void" && Math.abs(Number(dnbSingleFinal.payout) - 60) < 0.01, `${dnbSingleFinal.status} ${dnbSingleFinal.payout}`);
  const dnbAccaFinal = (await query("SELECT * FROM bets WHERE id = $1", [dnbAccaRes.data.bet.id])).rows[0];
  const expectedAccaPayout = round2(100 * Number(dnbAccaRes.data.bet.selections.find((item) => item.matchId === singleB.id).odds));
  check("DNB void leg is removed from an accumulator price", dnbAccaFinal.status === "won" && Math.abs(Number(dnbAccaFinal.payout) - expectedAccaPayout) < 0.01, `${dnbAccaFinal.status} ${dnbAccaFinal.payout} expected ${expectedAccaPayout}`);
  const csFinal = (await query("SELECT * FROM bets WHERE id = $1", [csCheck.data.bet.id])).rows[0];
  check("correct score 2-1 settles as won", csFinal.status === "won" && Math.abs(Number(csFinal.payout) - Number(csCheck.data.bet.potentialReturn)) < 0.01);

  // -------------------------------------------------------------------------
  // 5. Cash out: quote, settle early, reject repeat, live value rises when leading.
  // -------------------------------------------------------------------------
  const upfrontSingle = await request("/api/bets", { method: "POST", body: JSON.stringify({ mode: "single", stake: 100, selections: [{ matchId: cashA.id, selection: "home" }] }) }, 201);
  const betList = (await request("/api/player/bets")).data.bets;
  const openCashBet = betList.find((bet) => bet.id === upfrontSingle.data.bet.id);
  check("player bets API includes cash-out quote on open bets", openCashBet?.cashOut?.available === true && openCashBet.cashOut.value > 0 && openCashBet.cashOut.value < openCashBet.potential_return, JSON.stringify(openCashBet?.cashOut));
  const quoteEndpoint = (await request(`/api/bets/${upfrontSingle.data.bet.id}/cashout`)).data;
  check("cash-out quote endpoint agrees", quoteEndpoint.available === true && quoteEndpoint.value === openCashBet.cashOut.value, `${quoteEndpoint.value}`);
  const cashoutRes = (await request(`/api/bets/${upfrontSingle.data.bet.id}/cashout`, { method: "POST", body: "{}" })).data;
  const cashedRow = (await query("SELECT status, payout, cashout_value, cashout_at FROM bets WHERE id = $1", [upfrontSingle.data.bet.id])).rows[0];
  check("cash out credits wallet and settles ticket", cashoutRes.status === "cashed_out" && Math.abs(cashoutRes.payout - quoteEndpoint.value) < 0.01 && cashedRow.status === "cashed_out" && Math.abs(Number(cashedRow.cashout_value) - quoteEndpoint.value) < 0.01 && Boolean(cashedRow.cashout_at));
  const cashoutLedger = (await query("SELECT type, amount, reference_id FROM transactions WHERE account_id = (SELECT id FROM accounts WHERE email = 'player@19xbet365.test') AND type = 'bet_cashout' AND reference_id = $1", [upfrontSingle.data.bet.id])).rows;
  check("cash-out writes a bet_cashout ledger entry", cashoutLedger.length === 1 && Math.abs(Number(cashoutLedger[0].amount) - quoteEndpoint.value) < 0.01);
  const repeatCashout = await request(`/api/bets/${upfrontSingle.data.bet.id}/cashout`, { method: "POST", body: "{}" }, 409);
  check("repeat cash-out rejected", repeatCashout.data.error === "bet_not_open");
  const settledList = (await request("/api/player/bets?status=cashed_out")).data.bets;
  check("cashed-out filter returns ticket", settledList.some((bet) => bet.id === upfrontSingle.data.bet.id));

  const liveBet = await request("/api/bets", { method: "POST", body: JSON.stringify({ mode: "single", stake: 100, selections: [{ matchId: cashB.id, selection: "home" }] }) }, 201);
  const quoteBefore = (await request(`/api/bets/${liveBet.data.bet.id}/cashout`)).data;
  await query("UPDATE matches SET status = 'live', start_time = now() - interval '25 minutes', score_home = '3', score_away = '0', minute = $2 WHERE id = $1", [cashB.id, "55'"]);
  const quoteLive = (await request(`/api/bets/${liveBet.data.bet.id}/cashout`)).data;
  check("live cash-out value rises when the selection leads", quoteLive.available === true && quoteLive.value > quoteBefore.value, `${quoteBefore.value} -> ${quoteLive.value}`);
  const liveCashout = await request(`/api/bets/${liveBet.data.bet.id}/cashout`, { method: "POST", body: "{}" }, 200);
  check("live cash out settles", liveCashout.data.status === "cashed_out" && liveCashout.data.payout === quoteLive.value);

  // A cashed-out ticket is ignored by the settlement worker later.
  await query("UPDATE matches SET status = 'finished', score_home = '2', score_away = '0', result_home = 2, result_away = 0, settled_at = now() WHERE id = $1", [cashA.id]);
  const cashARow = (await query("SELECT * FROM matches WHERE id = $1", [cashA.id])).rows[0];
  await withTransaction(async (client) => { await settleBetsForMatch(client, cashARow); });
  const cashedAfter = (await query("SELECT status, payout FROM bets WHERE id = $1", [upfrontSingle.data.bet.id])).rows[0];
  check("cashed-out ticket is not re-settled later", cashedAfter.status === "cashed_out" && Math.abs(Number(cashedAfter.payout) - quoteEndpoint.value) < 0.01);

  // -------------------------------------------------------------------------
  // 6. System and multiple singles settle correctly against random final scores.
  // -------------------------------------------------------------------------
  const systemSelectionRows = (await query("SELECT bet_id, match_id, market, selection, odds FROM bet_selections WHERE bet_id = ANY($1::uuid[])", [systemRes.data.bets.map((bet) => bet.id)])).rows;
  const singlesSelectionRows = (await query("SELECT bet_id, match_id, market, selection, odds FROM bet_selections WHERE bet_id = ANY($1::uuid[])", [singlesRes.data.bets.map((bet) => bet.id)])).rows;
  // runDemoSettlementCycle finishes only matches that are live for longer than DEMO_MATCH_MINUTES.
  await query("UPDATE matches SET status = 'live', start_time = now() - interval '2 hours' WHERE id = ANY($1::text[])", [[sysA.id, sysB.id, sysC.id]]);
  await runDemoSettlementCycle();
  const systemFinalRows = (await query("SELECT * FROM bets WHERE id = ANY($1::uuid[])", [systemRes.data.bets.map((bet) => bet.id)])).rows;
  const singlesFinalRows = (await query("SELECT * FROM bets WHERE id = ANY($1::uuid[])", [singlesRes.data.bets.map((bet) => bet.id)])).rows;
  const systemAllSettled = systemFinalRows.every((row) => row.status === "won" || row.status === "lost");
  check("all system tickets settle", systemAllSettled && systemFinalRows.length === systemRes.data.bets.length, systemFinalRows.map((row) => row.status).join(","));
  const selectedResultMap = new Map((await query("SELECT bet_id, match_id, selection, result FROM bet_selections WHERE bet_id = ANY($1::uuid[])", [[...systemFinalRows.map((row) => row.id), ...singlesFinalRows.map((row) => row.id)]])).rows.map((row) => [`${row.bet_id}|${row.match_id}|${row.selection}`, row.result]));
  const systemPayoutCorrect = systemFinalRows.every((row) => {
    const legs = systemSelectionRows.filter((selection) => selection.bet_id === row.id);
    const won = legs.every((leg) => selectedResultMap.get(`${row.id}|${leg.match_id}|${leg.selection}`) === "won");
    const expected = won ? Number(row.potential_return) : 0;
    return row.status === (won ? "won" : "lost") && Math.abs(Number(row.payout) - expected) < 0.01;
  });
  check("system combination status and payout match selection results", systemPayoutCorrect);
  const singlesPayoutCorrect = singlesFinalRows.every((row) => {
    const leg = singlesSelectionRows.find((selection) => selection.bet_id === row.id);
    const result = selectedResultMap.get(`${row.id}|${leg.match_id}|${leg.selection}`);
    const won = result === "won";
    const expected = won ? Number(row.potential_return) : 0;
    return row.status === (won ? "won" : "lost") && Math.abs(Number(row.payout) - expected) < 0.01;
  });
  check("multiple singles settle independently", singlesPayoutCorrect, singlesFinalRows.map((row) => row.status).join(","));

  // -------------------------------------------------------------------------
  // 7. Ledger reconciliation across every action in this test.
  // -------------------------------------------------------------------------
  const totalBetStake = (await query(
    `SELECT COALESCE(SUM(amount),0) AS stakes FROM transactions
     WHERE account_id = (SELECT id FROM accounts WHERE email = 'player@19xbet365.test')
       AND type = 'bet_stake' AND reference_id = ANY($1::text[])`,
    [[...systemRes.data.bets, ...singlesRes.data.bets, dnbSingleRes.data.bet, csCheck.data.bet, dnbAccaRes.data.bet, upfrontSingle.data.bet, liveBet.data.bet].map((bet) => bet.id)]
  )).rows[0].stakes;
  const expectedSpent = [50, 50, 50, 25, 25, 60, 20, 100, 100, 100].reduce((sum, value) => sum + value, 0);
  check("wallet debits equal total stakes across singles, systems and cash-out tickets", Math.abs(Math.abs(Number(totalBetStake)) - expectedSpent) < 0.01, `${totalBetStake} vs ${expectedSpent}`);

  const finalBetList = (await request("/api/player/bets")).data.bets;
  check("final bet list serializes numbers and cash-out fields", finalBetList.every((bet) => typeof bet.stake === "number" && typeof bet.potential_return === "number" && typeof bet.total_odds === "number") && finalBetList.filter((bet) => bet.status === "cashed_out").length >= 2);

  const overview = (await request("/api/player/overview")).data;
  const ledgerSum = Number((await query("SELECT COALESCE(SUM(amount),0) AS total FROM transactions WHERE account_id = (SELECT id FROM accounts WHERE email = 'player@19xbet365.test')")).rows[0].total);
  check("account balance matches the full transaction ledger", Math.abs(Number(overview.user.balance) - round2(ledgerSum)) < 0.01, `${overview.user.balance} vs ${ledgerSum}`);
  check("overview includes cashed-out bets in settled count", overview.stats.settledBets >= 6, overview.stats.settledBets);
  check("starting balance was reduced by net stakes/payouts consistently", Number(overview.user.balance) !== startBalance, `${startBalance} -> ${overview.user.balance}`);

  const failed = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => name);
  console.log(JSON.stringify({ total: Object.keys(checks).length, passed: Object.keys(checks).length - failed.length, failed, pass: failed.length === 0 }, null, 2));
  if (failed.length) process.exitCode = 1;
} finally {
  await pool.end();
}

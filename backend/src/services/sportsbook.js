import { withTransaction } from "../db.js";
import { appendAudit } from "../lib/audit.js";
import { randomInt } from "../lib/crypto.js";
import { lockAccount, creditWin, walletTransaction } from "./wallet.js";
import { round2 } from "./gameEngine.js";
import { resolveSelectionResult } from "./sportsOdds.js";
import { ensureDemoFantasyContest } from "./fantasy.js";
import { broadcast } from "../ws.js";

const DEMO_DURATION_MINUTES = Math.max(5, Number(process.env.DEMO_MATCH_MINUTES || 90));
const SETTLEMENT_INTERVAL_MS = Math.max(10_000, Number(process.env.DEMO_SETTLEMENT_INTERVAL_MS || 60_000));

const SCORE_RANGES = {
  football: [0, 4],
  "table-tennis": [0, 4],
  tennis: [0, 3],
  "ice-hockey": [0, 6],
  basketball: [72, 118],
  esports: [0, 3],
  "horse-racing": [1, 12],
  volleyball: [0, 3],
  cricket: [90, 220],
  mma: [0, 3],
  baseball: [0, 12],
  badminton: [0, 3],
  "aussie-rules": [40, 120],
  handball: [18, 36],
  darts: [0, 3],
  snooker: [0, 5],
  kabaddi: [24, 45]
};

function finalScore(sport) {
  const [min, max] = SCORE_RANGES[sport] || [0, 5];
  return [randomInt(min, max), randomInt(min, max)];
}

function outcomeFor(home, away) {
  if (home > away) return "home";
  if (home < away) return "away";
  return "draw";
}

function scoreLabel(sport, score) {
  if (sport === "cricket") return `${score}/${randomInt(0, 9)}`;
  return String(score);
}

export async function settleBetsForMatch(client, match, audits = null) {
  const recordAudit = async (event) => {
    if (audits) audits.push(event);
    else await appendAudit(client, event);
  };
  const outcome = outcomeFor(match.result_home, match.result_away);
  const pendingSelections = await client.query(
    "SELECT id, market, selection FROM bet_selections WHERE match_id = $1 AND result = 'pending'",
    [match.id]
  );
  for (const selection of pendingSelections.rows) {
    const result = resolveSelectionResult(match, selection.market, selection.selection);
    await client.query("UPDATE bet_selections SET result = $1 WHERE id = $2", [result, selection.id]);
  }

  const candidates = await client.query(
    `SELECT b.* FROM bets b
     WHERE b.status = 'open'
       AND EXISTS (SELECT 1 FROM bet_selections bs WHERE bs.bet_id = b.id AND bs.match_id = $1)
     FOR UPDATE`,
    [match.id]
  );

  const settled = [];
  for (const bet of candidates.rows) {
    const selections = await client.query(
      "SELECT result, odds FROM bet_selections WHERE bet_id = $1",
      [bet.id]
    );
    if (selections.rows.some((row) => row.result === "pending")) continue;

    // Void legs (for example a Draw No Bet selection on a drawn fixture) are
    // removed from the accumulator price rather than voiding the whole ticket.
    const active = selections.rows.filter((row) => row.result !== "void");
    const hasLost = active.some((row) => row.result === "lost");
    let status;
    let payout;
    if (hasLost) {
      status = "lost";
      payout = 0;
    } else if (active.length === 0) {
      status = "void";
      payout = round2(Number(bet.stake));
    } else if (active.length < selections.rows.length) {
      const effectiveOdds = active.reduce((product, row) => product * Number(row.odds), 1);
      status = "won";
      payout = round2(Number(bet.stake) * effectiveOdds);
    } else {
      status = "won";
      payout = round2(Number(bet.potential_return));
    }
    await client.query(
      "UPDATE bets SET status = $1, payout = $2, settled_at = now() WHERE id = $3",
      [status, payout, bet.id]
    );

    let balance = null;
    if (payout > 0) {
      if (status === "void") {
        const account = await lockAccount(client, bet.account_id);
        balance = round2(Number(account.balance) + payout);
        await client.query("UPDATE accounts SET balance = $1, updated_at = now() WHERE id = $2", [balance, bet.account_id]);
        await walletTransaction(client, {
          accountId: bet.account_id,
          type: "bet_refund",
          amount: payout,
          balanceAfter: balance,
          description: "Sports bet voided · stake returned",
          referenceType: "sports_bet",
          referenceId: bet.id
        });
      } else {
        const credited = await creditWin(client, bet.account_id, payout, "Sports bet settled · win", "sports_bet", bet.id);
        balance = credited.balance;
      }
    }

    const title = status === "won" ? "Sports bet won" : status === "void" ? "Sports bet voided" : "Sports bet settled";
    const body = status === "won"
      ? `Your ${bet.type === "acca" ? "accumulator" : "single"} returned ₹${payout.toFixed(2)}.`
      : status === "void"
        ? `Your ${bet.type === "acca" ? "accumulator" : "single"} was voided and ₹${payout.toFixed(2)} was returned.`
        : `Your ${bet.type === "acca" ? "accumulator" : "single"} did not win.`;
    await client.query(
      `INSERT INTO notifications (account_id, title, body, type, link)
       VALUES ($1,$2,$3,'game','/account/bets')`,
      [bet.account_id, title, body]
    );

    await recordAudit({
      action: "sportsbook.bet_settled",
      entityType: "bet",
      entityId: bet.id,
      summary: `${title} · ₹${payout.toFixed(2)} · fixture ${match.id}`,
      after: { status, payout, outcome, matchId: match.id },
      ip: "19x-sportsbook-worker"
    });

    settled.push({ betId: bet.id, accountId: bet.account_id, status, payout, balance });
  }
  return settled;
}

const MIN_OPEN_DEMO_FIXTURES = 12;
const TARGET_LIVE_DEMO_FIXTURES = 4;
const TARGET_UPCOMING_DEMO_FIXTURES = 11;
const MAX_OPEN_DEMO_FIXTURES = 16;
// Guarantee the sportsboard always offers a usable pre-match slate: at least
// six clean football fixtures, Kabaddi, basketball, two two-way tennis
// fixtures and one cricket fixture for fantasy. The remaining slots rotate by
// variety.
const LIVE_SPORT_FLOOR = { football: 1 };
const UPCOMING_SPORT_FLOOR = { football: 6, kabaddi: 1, basketball: 1, tennis: 2, cricket: 1 };

/**
 * Keep the simulated sportsbook board alive with both live action and a
 * pre-match schedule. When either pool runs short, roll finished fixtures
 * with no open bets and no active fantasy contest into a fresh cycle,
 * preserving sport coverage instead of resurfacing one sport at random.
 */
async function replenishDemoFixtures(client, audits = null, excludeIds = []) {
  const recordAudit = async (event) => {
    if (audits) audits.push(event);
    else await appendAudit(client, event);
  };
  const stats = await client.query(
    `SELECT status, sport, COUNT(*)::int AS count
     FROM matches
     WHERE is_demo AND status IN ('live','upcoming')
     GROUP BY status, sport`
  );
  const liveBySport = {};
  const upcomingBySport = {};
  let live = 0;
  let upcoming = 0;
  for (const row of stats.rows) {
    if (row.status === "live") { liveBySport[row.sport] = row.count; live += row.count; }
    else { upcomingBySport[row.sport] = row.count; upcoming += row.count; }
  }
  const openCount = live + upcoming;
  const floorSum = (floors, counts) => Object.entries(floors).reduce((sum, [sport, floor]) => sum + Math.max(0, floor - (counts[sport] || 0)), 0);
  let liveNeeded = Math.max(TARGET_LIVE_DEMO_FIXTURES - live, floorSum(LIVE_SPORT_FLOOR, liveBySport), 0);
  let upcomingNeeded = Math.max(TARGET_UPCOMING_DEMO_FIXTURES - upcoming, floorSum(UPCOMING_SPORT_FLOOR, upcomingBySport), 0);
  const totalNeeded = Math.max(0, MIN_OPEN_DEMO_FIXTURES - openCount);
  if (liveNeeded + upcomingNeeded < totalNeeded) {
    upcomingNeeded += totalNeeded - (liveNeeded + upcomingNeeded);
  }
  const room = Math.max(0, MAX_OPEN_DEMO_FIXTURES - openCount);
  if (liveNeeded + upcomingNeeded > room) {
    upcomingNeeded = Math.min(upcomingNeeded, room);
    liveNeeded = Math.min(liveNeeded, room - upcomingNeeded);
  }
  if (!liveNeeded && !upcomingNeeded) {
    return { rescheduled: 0, open: openCount, live, upcoming, liveAdded: 0, upcomingAdded: 0 };
  }

  const sports = Object.keys(SCORE_RANGES);
  const slots = [];
  const planSlots = (status, count, floors, counts) => {
    let remaining = count;
    for (const [sport, floor] of Object.entries(floors)) {
      const deficit = Math.min(remaining, Math.max(0, floor - (counts[sport] || 0)));
      for (let i = 0; i < deficit; i += 1) {
        slots.push({ status, sport });
        counts[sport] = (counts[sport] || 0) + 1;
      }
      remaining -= deficit;
    }
    while (remaining > 0) {
      const sport = [...sports].sort((a, b) => ((counts[a] || 0) - (counts[b] || 0)) || a.localeCompare(b))[0];
      slots.push({ status, sport });
      counts[sport] = (counts[sport] || 0) + 1;
      remaining -= 1;
    }
  };
  planSlots("live", liveNeeded, LIVE_SPORT_FLOOR, liveBySport);
  planSlots("upcoming", upcomingNeeded, UPCOMING_SPORT_FLOOR, upcomingBySport);

  const candidates = await client.query(
    `SELECT m.id, m.sport FROM matches m
     WHERE m.is_demo AND m.status = 'finished'
       AND NOT EXISTS (
         SELECT 1 FROM bet_selections bs JOIN bets b ON b.id = bs.bet_id
         WHERE bs.match_id = m.id AND b.status = 'open'
       )
       AND NOT EXISTS (
         SELECT 1 FROM fantasy_contests fc
         WHERE fc.match_id = m.id AND fc.status NOT IN ('settled','cancelled')
       )
       AND NOT (m.id = ANY($1::text[]))
     ORDER BY m.start_time ASC NULLS FIRST, m.id ASC
     LIMIT 80`,
    [excludeIds]
  );
  const used = new Set();
  let liveAdded = 0;
  let upcomingAdded = 0;
  for (const slot of slots) {
    let pick = candidates.rows.find((row) => !used.has(row.id) && row.sport === slot.sport);
    if (!pick) pick = candidates.rows.find((row) => !used.has(row.id));
    if (!pick) break;
    used.add(pick.id);
    const makeLive = slot.status === "live";
    const offsetMinutes = makeLive ? -(2 + liveAdded * 4) : 18 + upcomingAdded * 12;
    const minute = makeLive ? `${15 + liveAdded * 20} min` : null;
    await client.query(
      `UPDATE matches
       SET status = $1, minute = $2, start_time = now() + ($3 * interval '1 minute'),
           score_home = NULL, score_away = NULL, result_home = NULL, result_away = NULL,
           settled_at = NULL, updated_at = now()
       WHERE id = $4`,
      [makeLive ? "live" : "upcoming", minute, offsetMinutes, pick.id]
    );
    await recordAudit({
      action: "sportsbook.fixture_rescheduled",
      entityType: "match",
      entityId: pick.id,
      summary: `Rolled 19X Sports event into a new ${makeLive ? "live" : "upcoming"} cycle`,
      after: { status: makeLive ? "live" : "upcoming", sport: pick.sport, startOffsetMinutes: offsetMinutes },
      ip: "19x-sportsbook-worker"
    });
    if (makeLive) liveAdded += 1;
    else upcomingAdded += 1;
  }
  const added = liveAdded + upcomingAdded;
  return {
    rescheduled: added,
    open: openCount + added,
    live,
    upcoming,
    liveAdded,
    upcomingAdded
  };
}

export async function runDemoSettlementCycle() {
  return withTransaction(async (client) => {
    const audits = [];
    const started = await client.query(
      `UPDATE matches
       SET status = 'live', minute = COALESCE(minute, '1 min')
       WHERE status = 'upcoming' AND is_demo AND start_time <= now()
       RETURNING id`
    );

    const due = await client.query(
      `SELECT * FROM matches
       WHERE status = 'live' AND is_demo
         AND start_time <= now() - ($1 * interval '1 minute')
       ORDER BY start_time ASC
       FOR UPDATE SKIP LOCKED`,
      [DEMO_DURATION_MINUTES]
    );

    const settlements = [];
    const finishedMatches = [];
    for (const match of due.rows) {
      let [home, away] = finalScore(match.sport);
      if (home === away && match.odds_draw == null) {
        if (randomInt(0, 1) === 0) home += 1;
        else away += 1;
      }
      await client.query(
        `UPDATE matches
         SET status = 'finished', minute = NULL, score_home = $1, score_away = $2,
             result_home = $3, result_away = $4, settled_at = now()
         WHERE id = $5`,
        [scoreLabel(match.sport, home), scoreLabel(match.sport, away), home, away, match.id]
      );
      const updated = { ...match, result_home: home, result_away: away };
      const bets = await settleBetsForMatch(client, updated, audits);
      settlements.push(...bets);
      finishedMatches.push({ id: match.id, home, away, outcome: outcomeFor(home, away), bets: bets.length });
      audits.push({
        action: "sportsbook.fixture_settled",
        entityType: "match",
        entityId: match.id,
        summary: `19X Sports event settled ${home}–${away} (${outcomeFor(home, away)}) · ${bets.length} bet${bets.length === 1 ? "" : "s"}`,
        after: { home, away, outcome: outcomeFor(home, away), bets: bets.length },
        ip: "19x-sportsbook-worker"
      });
    }

    // Ensure an open fantasy fixture before topping up the board so the
    // replenisher counts it and the slate keeps its 4 live / 11 upcoming shape.
    // Fixtures that finished this cycle stay in Results for one cycle first.
    const justFinished = finishedMatches.map((item) => item.id);
    const fantasy = await ensureDemoFantasyContest(client, audits, justFinished);
    // Top up the board after status changes so fixtures that just kicked off
    // or finished free their slot in the same cycle. Newly finished fixtures
    // are held back for one cycle so their result stays visible briefly.
    const rollover = await replenishDemoFixtures(client, audits, justFinished);
    // Append the audit trail at the very end so the transaction-scoped audit
    // chain lock is held only for the inserts, never for the whole settlement.
    for (const event of audits) await appendAudit(client, event);

    return {
      started: started.rowCount,
      finished: finishedMatches.length,
      matches: finishedMatches,
      settled: settlements,
      rollover,
      fantasy
    };
  }).then((result) => {
    for (const bet of result.settled) {
      broadcast({ type: "bet.settled", accountId: bet.accountId, betId: bet.betId, status: bet.status, payout: bet.payout });
    }
    return result;
  });
}

let workerRunning = false;
let lastLazyRun = 0;

/**
 * Run one settlement cycle when due. Used by read routes on serverless hosts
 * where process timers are suspended between requests, so the board still
 * starts/finishes simulated fixtures when a visitor arrives. Throttled so a
 * burst of page loads cannot run concurrent cycles.
 */
export async function runSettlementCycleIfDue(minIntervalMs = 20_000) {
  if (process.env.DEMO_SETTLEMENT === "off") return null;
  const now = Date.now();
  if (workerRunning || now - lastLazyRun < minIntervalMs) return null;
  lastLazyRun = now;
  workerRunning = true;
  try {
    return await runDemoSettlementCycle();
  } finally {
    workerRunning = false;
  }
}

export function startDemoSettlementWorker() {
  if (process.env.DEMO_SETTLEMENT === "off") return null;
  const run = () => {
    if (workerRunning) return;
    workerRunning = true;
    runDemoSettlementCycle()
      .then((result) => {
        if (result.finished || result.started || result.settled.length || result.rollover?.rescheduled || result.fantasy?.created) {
          const fantasyNote = result.fantasy?.created ? ", fantasy contest scheduled" : result.fantasy?.cancelled ? `, ${result.fantasy.cancelled} stale fantasy contest(s) closed` : "";
          console.log(`[sportsbook] settlement: ${result.finished} fixture(s) finished, ${result.settled.length} bet(s) settled${result.rollover?.rescheduled ? `, ${result.rollover.rescheduled} fixture(s) rolled` : ""}${fantasyNote}`);
        }
      })
      .catch((error) => console.error("[sportsbook] settlement failed", error.message))
      .finally(() => { workerRunning = false; });
  };
  const initial = setTimeout(run, 3000);
  initial.unref();
  const timer = setInterval(run, SETTLEMENT_INTERVAL_MS);
  timer.unref();
  return timer;
}

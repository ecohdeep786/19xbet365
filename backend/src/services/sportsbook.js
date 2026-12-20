import { withTransaction } from "../db.js";
import { appendAudit } from "../lib/audit.js";
import { randomInt } from "../lib/crypto.js";
import { lockAccount, creditWin, walletTransaction } from "./wallet.js";
import { round2 } from "./gameEngine.js";
import { resolveSelectionResult } from "./sportsOdds.js";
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

export async function settleBetsForMatch(client, match) {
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

    await appendAudit(client, {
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

/**
 * Keep the simulated sportsbook board alive: once fewer than 12 demo
 * fixtures remain upcoming/live, roll finished fixtures with no open bets and
 * no active fantasy contest into a fresh cycle (four live, the rest upcoming).
 */
async function replenishDemoFixtures(client) {
  const open = await client.query(
    "SELECT COUNT(*)::int AS count FROM matches WHERE is_demo AND status IN ('upcoming','live')"
  );
  const openCount = open.rows[0].count;
  if (openCount >= MIN_OPEN_DEMO_FIXTURES) return { rescheduled: 0, open: openCount };
  const needed = MIN_OPEN_DEMO_FIXTURES - openCount;
  const candidates = await client.query(
    `SELECT m.id FROM matches m
     WHERE m.is_demo AND m.status = 'finished'
       AND NOT EXISTS (
         SELECT 1 FROM bet_selections bs JOIN bets b ON b.id = bs.bet_id
         WHERE bs.match_id = m.id AND b.status = 'open'
       )
       AND NOT EXISTS (
         SELECT 1 FROM fantasy_contests fc
         WHERE fc.match_id = m.id AND fc.status NOT IN ('settled','cancelled')
       )
     ORDER BY m.start_time ASC NULLS FIRST, m.id ASC
     LIMIT $1`,
    [needed]
  );
  let index = 0;
  for (const row of candidates.rows) {
    const live = index < 4;
    const offsetMinutes = live ? -(1 + index) : 20 + (index - 4) * 15;
    await client.query(
      `UPDATE matches
       SET status = $1, minute = $2, start_time = now() + ($3 * interval '1 minute'),
           score_home = NULL, score_away = NULL, result_home = NULL, result_away = NULL,
           settled_at = NULL, updated_at = now()
       WHERE id = $4`,
      [live ? "live" : "upcoming", live ? `${1 + index * 5} min` : null, offsetMinutes, row.id]
    );
    await appendAudit(client, {
      action: "sportsbook.fixture_rescheduled",
      entityType: "match",
      entityId: row.id,
      summary: `Rolled 19X Sports event into a new ${live ? "live" : "upcoming"} cycle`,
      after: { status: live ? "live" : "upcoming", startOffsetMinutes: offsetMinutes },
      ip: "19x-sportsbook-worker"
    });
    index += 1;
  }
  return { rescheduled: index, open: openCount + index };
}

export async function runDemoSettlementCycle() {
  return withTransaction(async (client) => {
    const rollover = await replenishDemoFixtures(client);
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
      const bets = await settleBetsForMatch(client, updated);
      settlements.push(...bets);
      finishedMatches.push({ id: match.id, home, away, outcome: outcomeFor(home, away), bets: bets.length });
      await appendAudit(client, {
        action: "sportsbook.fixture_settled",
        entityType: "match",
        entityId: match.id,
        summary: `19X Sports event settled ${home}–${away} (${outcomeFor(home, away)}) · ${bets.length} bet${bets.length === 1 ? "" : "s"}`,
        after: { home, away, outcome: outcomeFor(home, away), bets: bets.length },
        ip: "19x-sportsbook-worker"
      });
    }

    return {
      started: started.rowCount,
      finished: finishedMatches.length,
      matches: finishedMatches,
      settled: settlements,
      rollover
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
        if (result.finished || result.started || result.settled.length) {
          console.log(`[sportsbook] settlement: ${result.finished} fixture(s) finished, ${result.settled.length} bet(s) settled`);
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

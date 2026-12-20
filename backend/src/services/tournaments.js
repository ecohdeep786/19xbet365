import { query, withTransaction } from "../db.js";
import { appendAudit } from "../lib/audit.js";
import { round2 } from "./gameEngine.js";
import { creditWin } from "./wallet.js";
import { broadcast } from "../ws.js";

const PRIZE_SHARES = [0.4, 0.25, 0.15, 0.12, 0.08];

function serializeTournament(row, standings) {
  const now = Date.now();
  const starts = new Date(row.starts_at).getTime();
  const ends = new Date(row.ends_at).getTime();
  const status = row.status === "finished" || ends <= now
    ? "finished"
    : now < starts
      ? "upcoming"
      : "live";
  return {
    id: row.id,
    name: row.name,
    gameId: row.game_id,
    prizePool: Number(row.prize_pool),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status,
    participants: standings ? standings.participants : Number(row.participants || 0),
    leaderboard: standings ? standings.leaderboard : (Array.isArray(row.leaderboard) ? row.leaderboard : []),
    prizePaidTotal: Number(row.prize_paid_total || 0),
    settledAt: row.settled_at || null,
    winners: standings ? standings.winners.map((winner) => ({ player: winner.display_name, score: winner.score })) : []
  };
}

export async function computeTournamentStandings(tournament, runner = { query }) {
  const startsAt = tournament.starts_at;
  const endsAt = tournament.ends_at;
  if (tournament.game_id) {
    const rows = await runner.query(
      `SELECT a.id AS account_id, a.display_name,
              COUNT(*)::int AS entries,
              MAX(CASE WHEN gr.bet > 0 THEN gr.payout::numeric / gr.bet ELSE 0 END) AS best
       FROM game_rounds gr JOIN accounts a ON a.id = gr.account_id
       WHERE gr.game_id = $1 AND gr.status = 'settled'
         AND gr.created_at >= $2 AND gr.created_at <= $3
       GROUP BY a.id, a.display_name
       HAVING MAX(CASE WHEN gr.bet > 0 THEN gr.payout::numeric / gr.bet ELSE 0 END) > 0
       ORDER BY best DESC, entries DESC, MIN(gr.created_at) ASC
       LIMIT 10`,
      [tournament.game_id, startsAt, endsAt]
    );
    const participants = await runner.query(
      `SELECT COUNT(DISTINCT gr.account_id)::int AS count
       FROM game_rounds gr
       WHERE gr.game_id = $1 AND gr.status = 'settled'
         AND gr.created_at >= $2 AND gr.created_at <= $3`,
      [tournament.game_id, startsAt, endsAt]
    );
    const winners = rows.rows.map((row) => ({
      account_id: row.account_id,
      display_name: row.display_name,
      entries: Number(row.entries),
      score: round2(Number(row.best || 0))
    }));
    return {
      participants: Number(participants.rows[0]?.count || 0),
      leaderboard: winners.map((winner) => [winner.display_name, winner.score]),
      winners
    };
  }
  // Sports predictor style pool: best winning odds across settled sports bets.
  const rows = await runner.query(
    `SELECT a.id AS account_id, a.display_name,
            COUNT(*)::int AS entries,
            MAX(b.total_odds) AS best
     FROM bets b JOIN accounts a ON a.id = b.account_id
     WHERE b.status = 'won' AND b.settled_at >= $1 AND b.settled_at <= $2
     GROUP BY a.id, a.display_name
     ORDER BY best DESC, entries DESC, MIN(b.settled_at) ASC
     LIMIT 10`,
    [startsAt, endsAt]
  );
  const participants = await runner.query(
    `SELECT COUNT(DISTINCT b.account_id)::int AS count
     FROM bets b
     WHERE b.status IN ('won','lost','void','cashed_out') AND b.settled_at >= $1 AND b.settled_at <= $2`,
    [startsAt, endsAt]
  );
  const winners = rows.rows.map((row) => ({
    account_id: row.account_id,
    display_name: row.display_name,
    entries: Number(row.entries),
    score: round2(Number(row.best || 0))
  }));
  return {
    participants: Number(participants.rows[0]?.count || 0),
    leaderboard: winners.map((winner) => [winner.display_name, winner.score]),
    winners
  };
}

export async function hydrateTournaments(runner = { query }) {
  const rows = await runner.query("SELECT * FROM tournaments ORDER BY starts_at ASC");
  const hydrated = [];
  for (const row of rows.rows) {
    let standings = null;
    try {
      standings = await computeTournamentStandings(row, runner);
    } catch {
      standings = null;
    }
    hydrated.push(serializeTournament(row, standings));
  }
  return hydrated;
}

export async function settleDueTournaments() {
  return withTransaction(async (client) => {
    const due = await client.query(
      `SELECT * FROM tournaments
       WHERE status IN ('live','upcoming') AND ends_at <= now()
       ORDER BY ends_at ASC
       FOR UPDATE SKIP LOCKED`
    );
    const settled = [];
    for (const tournament of due.rows) {
      const standings = await computeTournamentStandings(tournament, client);
      const prizePool = round2(Number(tournament.prize_pool || 0));
      const paidWinners = standings.winners.slice(0, PRIZE_SHARES.length);
      const totalShare = PRIZE_SHARES.slice(0, Math.max(1, paidWinners.length)).reduce((sum, share) => sum + share, 0);
      let paidTotal = 0;
      for (const [index, winner] of paidWinners.entries()) {
        const amount = round2((prizePool * PRIZE_SHARES[index]) / totalShare);
        if (amount <= 0) continue;
        const already = await client.query(
          "SELECT 1 FROM transactions WHERE account_id = $1 AND reference_type = 'tournament' AND reference_id = $2 AND type = 'promo_credit' LIMIT 1",
          [winner.account_id, tournament.id]
        );
        if (already.rows[0]) continue;
        await creditWin(
          client,
          winner.account_id,
          amount,
          `Tournament prize · ${tournament.name} · #${index + 1}`,
          "tournament",
          tournament.id,
          "promo_credit"
        );
        await client.query(
          `INSERT INTO notifications (account_id, title, body, type, link)
           VALUES ($1,$2,$3,'promo','/tournaments')`,
          [winner.account_id, "Tournament prize credited", `You finished #${index + 1} in ${tournament.name} and received ₹${amount.toFixed(2)} in your wallet.`]
        );
        paidTotal = round2(paidTotal + amount);
      }
      await client.query(
        `UPDATE tournaments
         SET status = 'finished', participants = $1, leaderboard = $2::jsonb,
             prize_paid_total = $3, settled_at = now()
         WHERE id = $4`,
        [standings.participants, JSON.stringify(standings.leaderboard), paidTotal, tournament.id]
      );
      await appendAudit(client, {
        action: "tournament.settled",
        entityType: "tournament",
        entityId: tournament.id,
        summary: `${tournament.name} finished · ${standings.participants} participants · ₹${paidTotal.toFixed(2)} paid to ${paidWinners.length} winner(s)`,
        after: {
          status: "finished",
          participants: standings.participants,
          prizePool,
          paidTotal,
          winners: paidWinners.map((winner, index) => ({ accountId: winner.account_id, rank: index + 1, score: winner.score }))
        },
        ip: "19x-tournament-worker"
      });
      settled.push({ id: tournament.id, name: tournament.name, participants: standings.participants, paidTotal, winners: paidWinners.length });
    }
    return settled;
  }).then((settled) => {
    for (const item of settled) broadcast({ type: "tournament.settled", tournamentId: item.id, paidTotal: item.paidTotal });
    return settled;
  });
}

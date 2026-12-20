import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL("../backend/.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
const { query, pool } = await import("../backend/src/db.js");

const BASE = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4000";
const checks = {};
const check = (name, pass, detail = "") => {
  checks[name] = Boolean(pass);
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 180)}` : ""}`);
};
async function getJson(path) {
  const res = await fetch(BASE + path);
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const tournamentId = `qa-tournament-${Date.now()}`;
const qaGameId = `qa-game-${Date.now()}`;
const roundId = crypto.randomUUID();
let account = null;
let insertedRound = false;
let insertedTournament = false;
let insertedGame = false;

try {
  const accountRow = (await query("SELECT id, email, display_name, balance, xp FROM accounts WHERE email = 'theo.martin@example.com'")).rows[0];
  if (!accountRow) throw new Error("Seeded QA account missing");
  account = accountRow;
  const startBalance = Number(account.balance);
  const startXp = Number(account.xp);

  // Real leaderboard hydration for seeded live tournaments.
  const seeded = (await getJson("/api/tournaments")).tournaments;
  check("public tournaments endpoint returns hydrated leaderboards", seeded.length >= 4 && seeded.every((item) => Array.isArray(item.leaderboard) && typeof item.participants === "number"), seeded.map((item) => `${item.id}:${item.participants}`).join(","));
  const bootstrapBefore = await getJson("/api/bootstrap");
  check("bootstrap embeds computed tournament standings", Array.isArray(bootstrapBefore.tournaments) && bootstrapBefore.tournaments.every((item) => Array.isArray(item.leaderboard) && item.leaderboard.every((row) => Array.isArray(row) && row.length === 2)));
  check("seeded promotion copy describes real features", bootstrapBefore.promotions.some((promo) => promo.title === "System Bet Builder") && bootstrapBefore.promotions.some((promo) => promo.title === "Cash Out Control") && bootstrapBefore.promotions.every((promo) => !/10% token/i.test(promo.description || "")));

  // Use a temporary QA-only game/tournament so parallel or earlier test rounds
  // can never change the expected leaderboard.
  await query(
    `INSERT INTO games (id, name, category, provider, playable, integration_status, rtp, volatility, tagline, description, theme, features, how_to, featured, players, max_win, sort_order, status)
     VALUES ($1, 'QA Tournament Game', 'dice', '19X Originals', true, 'playable_demo', 96.5, 'Medium', 'QA', 'QA', '{}'::jsonb, '[]'::jsonb, '[]'::jsonb, false, 0, '5x', 999, 'hidden')`,
    [qaGameId]
  );
  insertedGame = true;
  await query(
    `INSERT INTO tournaments (id, name, game_id, prize_pool, starts_at, ends_at, status, participants, leaderboard)
     VALUES ($1, 'QA Tournament', $2, 1000, now() - interval '1 hour', now() + interval '1 hour', 'live', 0, '[]'::jsonb)`,
    [tournamentId, qaGameId]
  );
  insertedTournament = true;
  await query(
    `INSERT INTO game_rounds (id, account_id, game_id, bet, payout, status, outcome, state, server_seed_hash, settled_at, created_at)
     VALUES ($1, $2, $3, 10, 50, 'settled', '{"gameName":"QA Tournament Game","multiplier":5,"win":true}'::jsonb, '{}'::jsonb, 'qa', now(), now())`,
    [roundId, account.id, qaGameId]
  );
  insertedRound = true;

  const livePayload = await getJson("/api/bootstrap");
  const liveQa = livePayload.tournaments.find((item) => item.id === tournamentId);
  check("tournament leaderboard is computed from settled rounds", liveQa?.status === "live" && liveQa.participants === 1 && liveQa.leaderboard[0]?.[0] === "Theo Martin" && Math.abs(liveQa.leaderboard[0][1] - 5) < 0.01, JSON.stringify(liveQa?.leaderboard));

  // End the tournament and verify automatic payout through bootstrap maintenance.
  await query("UPDATE tournaments SET ends_at = now() WHERE id = $1", [tournamentId]);
  const settledPayload = await getJson("/api/bootstrap");
  const finishedQa = settledPayload.tournaments.find((item) => item.id === tournamentId);
  check("finished tournament is settled automatically", finishedQa?.status === "finished" && Math.abs(Number(finishedQa.prizePaidTotal) - 1000) < 0.01 && Boolean(finishedQa.settledAt), JSON.stringify({ status: finishedQa?.status, paid: finishedQa?.prizePaidTotal }));
  const dbTournament = (await query("SELECT status, participants, prize_paid_total, settled_at, leaderboard FROM tournaments WHERE id = $1", [tournamentId])).rows[0];
  check("tournament row records final standings and paid total", dbTournament.status === "finished" && dbTournament.participants === 1 && Math.abs(Number(dbTournament.prize_paid_total) - 1000) < 0.01 && Boolean(dbTournament.settled_at) && dbTournament.leaderboard[0]?.[0] === "Theo Martin");
  const prizeTx = (await query("SELECT type, amount, description FROM transactions WHERE account_id = $1 AND reference_type = 'tournament' AND reference_id = $2", [account.id, tournamentId])).rows;
  check("single winner receives the normalised prize pool", prizeTx.length === 1 && prizeTx[0].type === "promo_credit" && Math.abs(Number(prizeTx[0].amount) - 1000) < 0.01, JSON.stringify(prizeTx));
  const afterSettle = (await query("SELECT balance, xp FROM accounts WHERE id = $1", [account.id])).rows[0];
  check("winner wallet balance and XP are credited", Math.abs(Number(afterSettle.balance) - (startBalance + 1000)) < 0.01 && Number(afterSettle.xp) > startXp, `${startBalance} -> ${afterSettle.balance}`);
  const notifications = (await query("SELECT title, body FROM notifications WHERE account_id = $1 AND title = 'Tournament prize credited' AND body LIKE '%QA Tournament%'", [account.id])).rows;
  check("winner receives a prize notification", notifications.length === 1);
  const audit = (await query("SELECT summary FROM audit_events WHERE action = 'tournament.settled' AND entity_id = $1", [tournamentId])).rows;
  check("tournament settlement is audited", audit.length === 1 && /1 winner/.test(audit[0].summary), audit[0]?.summary);

  await getJson("/api/bootstrap");
  const duplicateTx = (await query("SELECT COUNT(*)::int AS count FROM transactions WHERE account_id = $1 AND reference_type = 'tournament' AND reference_id = $2", [account.id, tournamentId])).rows[0].count;
  const afterSecond = (await query("SELECT balance FROM accounts WHERE id = $1", [account.id])).rows[0];
  check("repeat settlement does not pay twice", duplicateTx === 1 && Math.abs(Number(afterSecond.balance) - (startBalance + 1000)) < 0.01);

  const failed = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => name);
  console.log(JSON.stringify({ total: Object.keys(checks).length, passed: Object.keys(checks).length - failed.length, failed, pass: failed.length === 0 }, null, 2));
  if (failed.length) process.exitCode = 1;
} finally {
  if (account) {
    if (insertedRound) await query("DELETE FROM game_rounds WHERE id = $1", [roundId]).catch(() => null);
    if (insertedTournament) {
      await query("DELETE FROM transactions WHERE account_id = $1 AND reference_type = 'tournament' AND reference_id = $2", [account.id, tournamentId]).catch(() => null);
      await query("DELETE FROM notifications WHERE account_id = $1 AND body LIKE '%QA Tournament%'", [account.id]).catch(() => null);
      await query("DELETE FROM tournaments WHERE id = $1", [tournamentId]).catch(() => null);
      await query("UPDATE accounts SET balance = $1, xp = $2 WHERE id = $3", [account.balance, account.xp, account.id]).catch(() => null);
      if (insertedGame) await query("DELETE FROM games WHERE id = $1", [qaGameId]).catch(() => null);
    }
  }
  await pool.end();
}

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (!process.env.DATABASE_URL) {
  const envFile = fileURLToPath(new URL("../backend/.env", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
const { query, pool } = await import("../backend/src/db.js");
const { runDemoSettlementCycle } = await import("../backend/src/services/sportsbook.js");

try {
  // Simulate a drained board: every demo fixture has finished. Matches with
  // open bets or active fantasy contests must not be recycled.
  const auditsBefore = (await query(
    "SELECT COUNT(*)::int AS count FROM audit_events WHERE action = 'sportsbook.fixture_rescheduled'"
  )).rows[0].count;
  await query("UPDATE matches SET status = 'finished', minute = NULL, settled_at = COALESCE(settled_at, now()) WHERE is_demo");
  const before = (await query("SELECT COUNT(*)::int AS count FROM matches WHERE is_demo AND status IN ('upcoming','live')")).rows[0].count;
  const cycle = await runDemoSettlementCycle();
  const afterRows = (await query(
    `SELECT id, sport, status, start_time FROM matches WHERE is_demo AND status IN ('upcoming','live') ORDER BY start_time ASC`
  )).rows;
  const upcomingRows = afterRows.filter((row) => row.status === "upcoming");
  const upcoming = upcomingRows.length;
  const live = afterRows.filter((row) => row.status === "live").length;
  const upcomingBySport = upcomingRows.reduce((counts, row) => ({ ...counts, [row.sport]: (counts[row.sport] || 0) + 1 }), {});
  const upcomingTwoWay = (upcomingBySport.basketball || 0) + (upcomingBySport.tennis || 0);

  const openBetMatches = await query(
    `SELECT DISTINCT bs.match_id FROM bet_selections bs JOIN bets b ON b.id = bs.bet_id WHERE b.status = 'open'`
  );
  const activeContestMatches = await query(
    `SELECT DISTINCT fc.match_id
     FROM fantasy_contests fc
     JOIN fantasy_entries fe ON fe.contest_id = fc.id AND fe.status = 'confirmed'
     WHERE fc.status NOT IN ('settled','cancelled')`
  );
  const protectedIds = new Set([
    ...openBetMatches.rows.map((row) => row.match_id),
    ...activeContestMatches.rows.map((row) => row.match_id)
  ]);
  const recycledProtected = afterRows.filter((row) => protectedIds.has(row.id)).map((row) => row.id);
  const fantasyReady = (await query(
    `SELECT COUNT(*)::int AS count
     FROM fantasy_contests fc JOIN matches m ON m.id = fc.match_id
     WHERE fc.status = 'open' AND m.status = 'upcoming'`
  )).rows[0].count;
  const futureUpcoming = await query(
    `SELECT COUNT(*)::int AS count FROM matches WHERE is_demo AND status = 'upcoming' AND start_time > now() + interval '10 minutes'`
  );
  const audits = await query(
    "SELECT COUNT(*)::int AS count FROM audit_events WHERE action = 'sportsbook.fixture_rescheduled'"
  );
  const rescheduled = afterRows.length;

  const checks = {
    boardWasDrained: before < 12,
    rolloverFilledBoard: afterRows.length === 15 && cycle.rollover?.rescheduled === 14,
    hasLiveAndUpcomingFixtures: live === 4 && upcoming === 11,
    upcomingFootballFloor: (upcomingBySport.football || 0) >= 5 && (upcomingBySport.kabaddi || 0) >= 1,
    upcomingTwoWayFloor: upcomingTwoWay >= 3,
    upcomingCricketFloor: (upcomingBySport.cricket || 0) >= 1,
    fantasyContestReady: fantasyReady >= 1,
    upcomingFixturesStartInFuture: futureUpcoming.rows[0].count === 11,
    protectedMatchesNotRecycled: recycledProtected.length === 0,
    rolloverAudited: audits.rows[0].count - auditsBefore === (cycle.rollover?.rescheduled || 0) + (cycle.fantasy?.created ? 1 : 0)
  };
  const pass = Object.values(checks).every(Boolean);
  console.log(JSON.stringify({ before, after: { total: afterRows.length, live, upcoming, upcomingBySport, upcomingTwoWay }, cycle: cycle.rollover, checks, pass }, null, 2));
  if (!pass) process.exitCode = 1;
} finally {
  await pool.end();
}

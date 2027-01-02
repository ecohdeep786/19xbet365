import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { health, query } from "../db.js";
import { loadSession, requireAuth } from "../middleware/auth.js";
import { runDemoSettlementCycle, runSettlementCycleIfDue } from "../services/sportsbook.js";
import { refreshFantasyStatuses } from "../services/fantasy.js";
import { getGameRule } from "../services/games/rules.js";
import { buildMarkets, liveClock, liveElapsedFraction } from "../services/sportsOdds.js";
import { buildMatchCentre } from "../services/sportsMatchCentre.js";
import { ensureLiveFeedFresh, getLiveFeedMeta, getLiveMatchDetail, listLiveFeedMatches, syncLiveFeed } from "../services/liveFeed.js";
import { enforceOperationalRetention } from "../services/retention.js";
import { hydrateTournaments, settleDueTournaments } from "../services/tournaments.js";
import { settingBool } from "../lib/settings.js";

const router = express.Router();
const __dirname = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "shared", "catalog.json"), "utf8"));

const gameMapper = (row) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  provider: row.provider,
  playable: row.playable,
  integrationStatus: row.integration_status,
  rtp: row.rtp == null ? null : Number(row.rtp),
  volatility: row.volatility,
  tagline: row.tagline,
  description: row.description,
  theme: row.theme,
  features: row.features,
  howTo: row.how_to,
  badge: row.badge,
  featured: row.featured,
  players: row.players,
  maxWin: row.max_win,
  sortOrder: row.sort_order,
  status: row.status,
  engine: getGameRule(row.id)?.engine || null,
  rules: getGameRule(row.id)?.rules || null
});

const matchMapper = (row) => {
  const isHouseEvent = row.source !== "espn";
  const markets = isHouseEvent ? buildMarkets(row) : null;
  let odds = {
    home: row.odds_home == null ? null : Number(row.odds_home),
    draw: row.odds_draw == null ? null : Number(row.odds_draw),
    away: row.odds_away == null ? null : Number(row.odds_away)
  };
  if (isHouseEvent && markets) {
    const oneX2 = markets.groups?.find((group) => group.key === "1x2");
    if (oneX2) {
      odds = {
        home: oneX2.selections.find((item) => item.selection === "home")?.odds ?? odds.home,
        draw: oneX2.selections.find((item) => item.selection === "draw")?.odds ?? null,
        away: oneX2.selections.find((item) => item.selection === "away")?.odds ?? odds.away
      };
    }
  }
  return {
    id: row.id,
    sport: row.sport,
    league: row.league,
    homeTeam: row.home_team,
    awayTeam: row.away_team,
    startTime: row.start_time,
    status: row.status,
    minute: isHouseEvent && row.status === "live" ? liveClock(row) : row.minute,
    progress: isHouseEvent ? Math.round(liveElapsedFraction(row) * 100) : null,
    scoreHome: row.score_home,
    scoreAway: row.score_away,
    resultHome: row.result_home,
    resultAway: row.result_away,
    odds,
    markets,
    source: row.source || "seed",
    statusDetail: row.status_detail || null,
    feed: row.feed_meta && Object.keys(row.feed_meta).length ? row.feed_meta : null,
    feedUpdatedAt: row.feed_updated_at || null,
    featured: row.featured,
    demo: row.is_demo
  };
};

export async function buildBootstrap() {
  const [sports, matches, games, promotions, settings, tournaments] = await Promise.all([
    query("SELECT * FROM sports WHERE active = true ORDER BY event_count DESC"),
    query("SELECT * FROM matches WHERE source <> 'espn' ORDER BY featured DESC, start_time ASC LIMIT 120"),
    query("SELECT * FROM games WHERE status <> 'hidden' ORDER BY sort_order ASC"),
    query("SELECT * FROM promotions WHERE active = true ORDER BY sort_order ASC"),
    query("SELECT key, value FROM platform_settings WHERE key NOT IN ('kycRequired', 'withdrawalWagerMultiplier')"),
    hydrateTournaments()
  ]);
  const settingsMap = Object.fromEntries(settings.rows.map((row) => [row.key, row.value]));
  const openFixtureCounts = new Map();
  for (const match of matches.rows) {
    if (match.status === "finished") continue;
    openFixtureCounts.set(match.sport, (openFixtureCounts.get(match.sport) || 0) + 1);
  }
  return {
    serverTime: new Date().toISOString(),
    sports: sports.rows.map((row) => ({ slug: row.slug, name: row.name, icon: row.icon, count: openFixtureCounts.get(row.slug) ?? 0 })),
    matches: matches.rows.map(matchMapper),
    games: games.rows.map(gameMapper),
    promotions: promotions.rows.map((row) => ({
      id: row.id,
      title: row.title,
      kicker: row.kicker,
      description: row.description,
      type: row.type,
      badge: row.badge,
      theme: row.theme,
      endsAt: row.ends_at,
      cta: row.cta,
      terms: row.terms,
      prize: row.prize
    })),
    tournaments,
    settings: settingsMap,
    maintenanceMode: settingBool(settingsMap.maintenanceMode, false),
    registrationsEnabled: settingBool(settingsMap.registrationsEnabled, true),
    helpArticles: catalog.helpArticles || [],
    announcements: [
      { type: "info", title: "UPI QR deposits", body: "Payments are credited to your wallet in INR after a UPI QR payment is verified. Bank withdrawals are paid after admin approval." },
      { type: "integrity", title: "Server-recorded rounds", body: "Every playable 19X Original round is generated and recorded on the server. Real live sports scores come from ESPN and are kept separate from 19X Sports events." }
    ]
  };
}

router.get("/bootstrap", async (req, res, next) => {
  try {
    // Keep simulated fixtures moving on serverless hosts where background
    // timers do not run between requests. Throttled; failures never block boot.
    await runSettlementCycleIfDue().catch((error) => console.error("[sportsbook] lazy settlement failed", error.message));
    await settleDueTournaments().catch((error) => console.error("[tournaments] settlement failed", error.message));
    res.json(await buildBootstrap());
  } catch (error) {
    next(error);
  }
});

router.get("/health", async (req, res, next) => {
  try {
    const db = await health();
    res.json({ status: "ok", db, uptime: process.uptime(), version: "1.0.0" });
  } catch (error) {
    next(error);
  }
});

/**
 * Scheduled maintenance trigger for serverless hosts where background timers
 * are suspended between requests. Disabled unless INTERNAL_TASK_TOKEN is set;
 * callers must present the matching `x-internal-task-token` header.
 */
router.post("/internal/maintenance", async (req, res, next) => {
  const expected = process.env.INTERNAL_TASK_TOKEN || "";
  if (!expected) {
    return res.status(404).json({ error: "not_found", message: "That API route does not exist." });
  }
  const provided = String(req.headers["x-internal-task-token"] || "");
  const valid = provided.length === expected.length
    && timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!valid) {
    return res.status(403).json({ error: "forbidden", message: "Invalid internal task token." });
  }
  try {
    const sports = await runDemoSettlementCycle();
    await refreshFantasyStatuses();
    const tournaments = await settleDueTournaments().catch((error) => ({ error: error.message }));
    const retention = await enforceOperationalRetention().catch((error) => ({ error: error.message }));
    const live = await syncLiveFeed().catch((error) => ({ ok: false, errors: [error.message] }));
    return res.json({
      ok: true,
      sports: { started: sports.started, finished: sports.finished, settled: sports.settled.length },
      tournaments,
      retention,
      live: live ? { ok: live.ok, at: live.at, counts: live.counts, errors: live.errors } : null
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/statistics", async (req, res, next) => {
  try {
    const [games, categories, sports, fixtures, rounds] = await Promise.all([
      query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE playable)::int AS playable, COALESCE(SUM(players),0)::int AS players FROM games WHERE status <> 'hidden'"),
      query("SELECT category, COUNT(*)::int AS count FROM games WHERE status <> 'hidden' GROUP BY category ORDER BY count DESC"),
      query("SELECT COUNT(*)::int AS total FROM sports WHERE active"),
      query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'finished')::int AS finished FROM matches WHERE source <> 'espn'"),
      query("SELECT COUNT(*)::int AS settled, COALESCE(SUM(bet),0)::numeric(14,2) AS wagered, COALESCE(SUM(payout),0)::numeric(14,2) AS paid FROM game_rounds WHERE status = 'settled'")
    ]);
    res.json({
      games: games.rows[0],
      categories: categories.rows,
      sports: sports.rows[0].total,
      fixtures: fixtures.rows[0],
      rounds: rounds.rows[0]
    });
  } catch (error) {
    next(error);
  }
});

router.get("/matches", async (req, res, next) => {
  try {
    await runSettlementCycleIfDue(15000).catch(() => null);
    const conditions = [];
    const params = [];
    if (req.query.source === "espn") conditions.push("source = 'espn'");
    else if (req.query.source !== "all") conditions.push("source <> 'espn'");
    if (req.query.sport) { params.push(req.query.sport); conditions.push(`sport = $${params.length}`); }
    if (req.query.live === "true") conditions.push("status = 'live'");
    if (["upcoming", "live", "finished", "suspended"].includes(String(req.query.status || ""))) {
      params.push(req.query.status);
      conditions.push(`status = $${params.length}`);
    }
    if (req.query.search) {
      params.push(`%${String(req.query.search).slice(0, 60)}%`);
      conditions.push(`(home_team ILIKE $${params.length} OR away_team ILIKE $${params.length} OR league ILIKE $${params.length})`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 200));
    const result = await query(`SELECT * FROM matches ${where} ORDER BY featured DESC, start_time ASC LIMIT ${limit}`, params);
    res.json({ matches: result.rows.map(matchMapper) });
  } catch (error) {
    next(error);
  }
});

router.get("/matches/:id", async (req, res, next) => {
  try {
    const result = await query("SELECT * FROM matches WHERE id = $1", [req.params.id]);
    const row = result.rows[0];
    if (!row) throw Object.assign(new Error("Match not found."), { status: 404, code: "not_found" });
    const match = matchMapper(row);
    const centre = row.source === "espn" ? null : buildMatchCentre(row);
    res.json({ match, centre });
  } catch (error) {
    next(error);
  }
});

/**
 * Real live sports feed (ESPN). Server-side sync only; no fabricated scores.
 * When the upstream feed is unreachable the last snapshot is returned with
 * stale=true so the UI can show a clear retry state.
 */
router.get("/live", async (req, res, next) => {
  try {
    await ensureLiveFeedFresh(30_000);
    const [rows, meta] = await Promise.all([listLiveFeedMatches(), getLiveFeedMeta()]);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...meta, matches: rows.map(matchMapper) });
  } catch (error) {
    next(error);
  }
});

router.get("/live/matches/:id", async (req, res, next) => {
  try {
    const result = await getLiveMatchDetail(req.params.id);
    if (!result) throw Object.assign(new Error("Live match not found."), { status: 404, code: "not_found" });
    res.setHeader("Cache-Control", "no-store");
    res.json({ match: matchMapper(result.row), detail: result.detail, detailError: result.detailError || null });
  } catch (error) {
    next(error);
  }
});

router.get("/games", async (req, res, next) => {
  try {
    const conditions = ["status <> 'hidden'"];
    const params = [];
    if (req.query.category && req.query.category !== "all") {
      params.push(req.query.category);
      conditions.push(`category = $${params.length}`);
    }
    if (req.query.search) {
      params.push(`%${String(req.query.search).slice(0, 60)}%`);
      conditions.push(`(name ILIKE $${params.length} OR provider ILIKE $${params.length})`);
    }
    const result = await query(`SELECT * FROM games WHERE ${conditions.join(" AND ")} ORDER BY sort_order ASC`, params);
    res.json({ games: result.rows.map(gameMapper) });
  } catch (error) {
    next(error);
  }
});

router.get("/games/:id", async (req, res, next) => {
  try {
    const result = await query("SELECT * FROM games WHERE id = $1", [req.params.id]);
    if (!result.rows[0]) throw Object.assign(new Error("Game not found."), { status: 404, code: "not_found" });
    res.json({ game: gameMapper(result.rows[0]) });
  } catch (error) {
    next(error);
  }
});

router.get("/promotions", async (req, res, next) => {
  try {
    const result = await query("SELECT * FROM promotions WHERE active = true ORDER BY sort_order ASC");
    res.json({ promotions: result.rows });
  } catch (error) {
    next(error);
  }
});

router.get("/tournaments", async (req, res, next) => {
  try {
    res.json({ tournaments: await hydrateTournaments() });
  } catch (error) {
    next(error);
  }
});

router.get("/content/:slug", async (req, res, next) => {
  try {
    const result = await query(
      "SELECT slug, title, category, body, status, updated_at FROM content_pages WHERE slug = $1 AND status = 'published'",
      [req.params.slug]
    );
    if (!result.rows[0]) throw Object.assign(new Error("Content page not found."), { status: 404, code: "not_found" });
    res.json({ page: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.get("/settings/public", async (req, res, next) => {
  try {
    const result = await query("SELECT key, value FROM platform_settings WHERE key NOT LIKE '%secret%' AND key NOT IN ('kycRequired', 'withdrawalWagerMultiplier')");
    res.json({ settings: Object.fromEntries(result.rows.map((row) => [row.key, row.value])) });
  } catch (error) {
    next(error);
  }
});

router.get("/responsible", async (req, res) => {
  res.json({
    headline: "19xbet365 is an INR wallet gaming platform.",
    points: [
      "Payments are credited to your wallet in INR from verified UPI QR deposits; bank withdrawals are paid after admin approval.",
      "Players must be 18 or older to create an account.",
      "Daily limits, cool-offs and self-exclusion are enforced by the server; session reminders and reality checks are available in your account.",
      "If play stops feeling like entertainment, take a break and contact support."
    ]
  });
});

export default router;

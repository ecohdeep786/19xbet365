/**
 * Real live sports feed — ESPN public scoreboard API.
 *
 * The feed is server-side only (no external browser calls, no hotlinked
 * images, no fake live data): real fixtures, teams, scores, statuses and, for
 * cricket, real scorecards + ball-by-ball commentary fetched on demand.
 * When the upstream feed is temporarily unreachable the last synced snapshot
 * is kept and clearly reported as stale by the API.
 */
import { query, withTransaction } from "../db.js";

const ESPN_HEADER_CRICKET = "https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=cricket";
const ESPN_SCOREBOARD = (sport, league) => `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard`;
const ESPN_CRICKET_SCOREBOARD = (leagueId, ymd) => `https://site.api.espn.com/apis/site/v2/sports/cricket/${encodeURIComponent(leagueId)}/scoreboard?dates=${ymd}`;
const ESPN_CRICKET_SUMMARY = (leagueId, eventId) => `https://site.api.espn.com/apis/site/v2/sports/cricket/${encodeURIComponent(leagueId)}/summary?event=${encodeURIComponent(eventId)}`;
const ESPN_CRICKET_PLAYBYPLAY = (leagueId, eventId, page = 1) => `https://site.api.espn.com/apis/site/v2/sports/cricket/${encodeURIComponent(leagueId)}/playbyplay?event=${encodeURIComponent(eventId)}&page=${page}`;

const SOCCER_LEAGUES = ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "uefa.champions"];
const BASKETBALL_LEAGUES = ["nba"];
const SYNC_MIN_INTERVAL_MS = Math.max(60_000, Number(process.env.LIVE_FEED_SYNC_MS || 90_000));
const SYNC_TIMEOUT_MS = 15_000;
const DETAIL_TTL_MS = 12_000;
const FEED_MAX_AGE_MS = 180_000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ESPN_HEADERS = {
  "User-Agent": UA,
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.espn.com/"
};

let syncInFlight = null;
let lastSyncAt = 0;
let lastSyncResult = { ok: false, at: null, counts: {}, errors: [] };
const detailCache = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, attempt = 0) {
  let response;
  try {
    response = await fetch(url, {
      headers: ESPN_HEADERS,
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS)
    });
  } catch (error) {
    if (attempt < 1) {
      await sleep(700);
      return fetchJson(url, attempt + 1);
    }
    throw error;
  }
  if (!response.ok) {
    if ((response.status === 403 || response.status === 429 || response.status >= 500) && attempt < 1) {
      await sleep(1200);
      return fetchJson(url, attempt + 1);
    }
    throw new Error(`ESPN ${response.status} for ${url}`);
  }
  return response.json();
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current], current);
    }
  });
  await Promise.all(runners);
  return results;
}

function ymdFromDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return date.toISOString().slice(0, 10).replaceAll("-", "");
}

function espnStateToStatus(state) {
  if (state === "in") return "live";
  if (state === "post") return "finished";
  return "upcoming";
}

function teamName(team) {
  return String(team?.displayName || team?.name || team?.shortDisplayName || team?.location || "TBD").trim();
}

function statsMap(statistics) {
  const map = {};
  for (const category of statistics?.categories || []) {
    for (const stat of category.stats || []) {
      if (stat?.name) map[stat.name] = stat.value ?? stat.displayValue ?? null;
    }
  }
  return map;
}

function normalizeCricketInnings(linescores = []) {
  return (Array.isArray(linescores) ? linescores : []).filter((innings) => {
    // ESPN returns empty placeholder rows for innings that have not started.
    const hasBalls = innings?.balls != null && Number(innings.balls) > 0;
    const hasRuns = Number(innings?.runs ?? 0) > 0 || Number(innings?.wickets ?? 0) > 0;
    const battingNow = innings?.isBatting === true || Number(innings?.isBatting) === 1;
    return hasBalls || hasRuns || battingNow;
  }).map((innings) => {
    const stats = statsMap(innings.statistics);
    const overs = Number(innings.overs);
    const runs = Number(innings.runs ?? 0);
    const balls = Number(innings.balls ?? stats.balls ?? 0) || null;
    const computedRunRate = balls
      ? Math.round((runs / (balls / 6)) * 100) / 100
      : (Number.isFinite(overs) && overs > 0 ? Math.round((runs / overs) * 100) / 100 : Number(stats.runRate) || 0);
    return {
      period: innings.period ?? null,
      runs,
      wickets: Number(innings.wickets ?? 0),
      overs: Number.isFinite(overs) ? overs : null,
      balls,
      isBatting: innings.isBatting === true,
      isCurrent: innings.isCurrent === true || Number(innings.isCurrent) === 1,
      target: Number(innings.target ?? 0) || null,
      fours: Number(innings.fours ?? stats.fours ?? 0) || 0,
      sixes: Number(innings.sixes ?? stats.sixes ?? 0) || 0,
      extras: stats.extras != null ? Number(stats.extras) : (Number(stats.byes || 0) + Number(stats.legByes || 0) + Number(stats.wides || 0) + Number(stats.noBalls || 0)),
      runRate: computedRunRate,
      description: innings.description || "",
      score: innings.score || ""
    };
  });
}

function normalizeCompetitor(competitor, sport) {
  const team = competitor?.team || {};
  const base = {
    id: String(team.id || ""),
    name: teamName(team),
    abbreviation: team.abbreviation || team.shortDisplayName || teamName(team).slice(0, 3).toUpperCase(),
    color: team.color ? `#${String(team.color).replace(/^#/, "")}` : null,
    score: competitor?.score == null ? "" : String(competitor.score),
    winner: competitor?.winner === true || competitor?.winner === "true",
    homeAway: competitor?.homeAway || null
  };
  if (sport === "cricket") {
    base.innings = normalizeCricketInnings(competitor?.linescores || []);
    if (!base.score && base.innings.length) {
      const latest = base.innings[base.innings.length - 1];
      base.score = `${latest.runs}/${latest.wickets}${latest.overs != null ? ` (${latest.overs} ov)` : ""}`;
    }
  }
  return base;
}

function eventStatusDetail(event, sport) {
  const status = event?.status || event?.competitions?.[0]?.status || {};
  const type = status.type || {};
  const state = type.state || "pre";
  const base = type.detail || type.shortDetail || type.description || status.summary || "";
  if (state === "in") {
    if (sport === "cricket") return status.summary || base || "Live";
    if (sport === "basketball") return `${type.shortDetail || type.detail || `Q${status.period || ""}`}${status.displayClock ? ` · ${status.displayClock}` : ""}`.trim();
    if (sport === "football") return `${type.detail || "Live"} · ${status.displayClock || `${status.period || 1}H`}`;
  }
  return base;
}

function normalizeEspnEvent(event, { sport, leagueId, leagueName }) {
  const competition = event?.competitions?.[0] || {};
  const status = event?.status || competition.status || {};
  const state = status.type?.state || (status.type?.description === "Live" ? "in" : "pre");
  const competitors = competition.competitors || [];
  const home = competitors.find((item) => item.homeAway === "home") || competitors[0] || {};
  const away = competitors.find((item) => item.homeAway === "away") || competitors[1] || {};
  const statusStr = espnStateToStatus(state);
  const venue = typeof competition.venue === "string"
    ? competition.venue
    : competition.venue?.fullName || competition.venue?.name || event.venue || "";
  const formatClass = competition.class?.generalClassCard || competition.class?.name || event.class?.generalClassCard || event.class?.name || "";
  const detail = eventStatusDetail(event, sport);
  const feedTeams = [normalizeCompetitor(home, sport), normalizeCompetitor(away, sport)];
  const title = event.description || event.title || event.name || `${feedTeams[0].name} v ${feedTeams[1].name}`;
  const statusDetail = statusStr === "live"
    ? detail
    : statusStr === "finished"
      ? (status.type?.detail || status.type?.shortDetail || "Full time")
      : (status.summary || status.type?.shortDetail || "Scheduled");
  const start = event.date || competition.date || new Date().toISOString();
  const meta = {
    provider: "espn",
    attribution: "Live sports data provided by ESPN",
    leagueId,
    leagueName: leagueName || event.season?.slug || "",
    eventId: String(event.id || ""),
    eventName: event.name || "",
    shortName: event.shortName || "",
    title,
    description: event.description || "",
    format: formatClass,
    venue,
    statusSummary: status.summary || "",
    statusDetail,
    startTime: start,
    teams: feedTeams,
    cricket: sport === "cricket"
      ? {
          format: formatClass || (event.class?.eventType || ""),
          toss: state === "pre" ? status.summary || "" : "",
          innings: feedTeams.flatMap((team) => (team.innings || []).map((innings) => ({ ...innings, teamId: team.id, teamName: team.name })))
        }
      : undefined
  };
  return {
    id: `espn-${sport}-${event.id}`,
    sport,
    league: leagueName || meta.leagueName || event.season?.slug || "Live sport",
    homeTeam: feedTeams[0].name,
    awayTeam: feedTeams[1].name,
    startTime: start,
    status: statusStr,
    minute: statusStr === "live" ? detail : null,
    scoreHome: feedTeams[0].score || null,
    scoreAway: feedTeams[1].score || null,
    statusDetail,
    feedMeta: meta,
    externalId: `${sport}:${event.id}`
  };
}

function normalizeCricketHeaderEvent(event, { leagueId, leagueName }) {
  const fullStatus = event.fullStatus || {};
  const state = fullStatus.type?.state || (String(event.status || "").startsWith("in") ? "in" : String(event.status || "").startsWith("post") ? "post" : "pre");
  const statusStr = espnStateToStatus(state);
  const teams = String(event.name || "").split(" v ").map((name, index) => ({
    id: `header-${event.id}-${index}`,
    name: name.trim() || `Team ${index + 1}`,
    abbreviation: (String(event.shortName || "").split(" v ")[index] || name.trim().slice(0, 3)).toUpperCase(),
    color: null,
    score: "",
    winner: false,
    homeAway: index === 0 ? "home" : "away",
    innings: []
  }));
  const format = event.class?.generalClassCard || event.class?.name || event.eventType || "";
  const statusDetail = statusStr === "live"
    ? (fullStatus.summary || fullStatus.longSummary || fullStatus.type?.detail || "Live")
    : statusStr === "finished"
      ? (fullStatus.type?.detail || fullStatus.summary || "Result")
      : (fullStatus.type?.shortDetail || fullStatus.summary || "Scheduled");
  const notes = (event.notes || []).map((note) => note.text).filter(Boolean).slice(0, 8);
  const venue = event.location || "";
  const meta = {
    provider: "espn",
    attribution: "Live sports data provided by ESPN",
    leagueId: String(leagueId),
    leagueName: leagueName || "",
    eventId: String(event.id),
    eventName: event.name || "",
    shortName: event.shortName || "",
    title: event.description || event.name || "",
    description: event.description || "",
    format,
    venue,
    statusSummary: event.summary || fullStatus.summary || "",
    statusDetail,
    startTime: event.date || new Date().toISOString(),
    teams,
    sourceUrl: event.link || null,
    notes,
    cricket: {
      format: event.eventType || format,
      toss: notes.find((note) => /elected to|won toss/i.test(note)) || fullStatus.longSummary || "",
      innings: []
    }
  };
  return {
    id: `espn-cricket-${event.id}`,
    sport: "cricket",
    league: leagueName || "Cricket",
    homeTeam: teams[0]?.name || "TBD",
    awayTeam: teams[1]?.name || "TBD",
    startTime: event.date || new Date().toISOString(),
    status: statusStr,
    minute: statusStr === "live" ? statusDetail : null,
    scoreHome: null,
    scoreAway: null,
    statusDetail,
    feedMeta: meta,
    externalId: `cricket:${event.id}`
  };
}

async function fetchCricketEvents() {
  const records = [];
  let header;
  try {
    header = await fetchJson(ESPN_HEADER_CRICKET);
  } catch (error) {
    return { records, error: `cricket header: ${error.message}` };
  }
  const leagues = header?.sports?.[0]?.leagues || [];
  const leagueByName = new Map(leagues.map((league) => [String(league.id), league.name]));
  const headerEvents = [];
  const liveLeagueRequests = new Map();
  for (const league of leagues) {
    const leagueId = String(league.id);
    const leagueName = leagueByName.get(leagueId) || league.name || "Cricket";
    for (const event of league.events || []) {
      if (!event?.id) continue;
      headerEvents.push({ event, leagueId, leagueName });
      const state = event.fullStatus?.type?.state || (String(event.status || "").startsWith("in") ? "in" : "");
      const eventTime = new Date(event.date).getTime();
      const isRecentOrSoon = Number.isFinite(eventTime) && Math.abs(Date.now() - eventTime) < 36 * 60 * 60 * 1000;
      if ((state === "in" || (state === "post" && isRecentOrSoon)) && liveLeagueRequests.size < 12) {
        const ymd = ymdFromDate(event.date);
        liveLeagueRequests.set(`${leagueId}:${ymd}`, { leagueId, ymd, leagueName });
      }
    }
  }
  const keys = [...liveLeagueRequests.values()];
  const results = await mapLimit(keys, 2, async (key) => {
    try {
      const data = await fetchJson(ESPN_CRICKET_SCOREBOARD(key.leagueId, key.ymd));
      const leagueName = data?.leagues?.[0]?.name || key.leagueName;
      return { key, events: data?.events || [], leagueName };
    } catch (error) {
      return { key, events: [], error: `${key.leagueId}/${key.ymd}: ${error.message}` };
    }
  });
  const errors = [];
  const byEventId = new Map();
  for (const result of results) {
    if (result.error) errors.push(result.error);
    for (const event of result.events) {
      const normalized = normalizeEspnEvent(event, {
        sport: "cricket",
        leagueId: result.key.leagueId,
        leagueName: result.leagueName || result.key.leagueName
      });
      byEventId.set(normalized.externalId, normalized);
    }
  }
  for (const { event, leagueId, leagueName } of headerEvents) {
    const key = `cricket:${event.id}`;
    if (byEventId.has(key)) continue;
    byEventId.set(key, normalizeCricketHeaderEvent(event, { leagueId, leagueName }));
  }
  records.push(...byEventId.values());
  return { records, error: errors.length ? errors.slice(0, 4).join("; ") : null };
}

async function fetchLeagueEvents(apiSport, leagues) {
  const records = [];
  const errors = [];
  const sport = apiSport === "soccer" ? "football" : apiSport;
  const results = await mapLimit(leagues, 2, async (leagueId) => {
    try {
      const data = await fetchJson(ESPN_SCOREBOARD(apiSport, leagueId));
      return { leagueId, leagueName: data?.leagues?.[0]?.name || leagueId, events: data?.events || [] };
    } catch (error) {
      return { leagueId, error: error.message, events: [] };
    }
  });
  for (const result of results) {
    if (result.error) errors.push(`${apiSport}/${result.leagueId}: ${result.error}`);
    for (const event of result.events) {
      records.push(normalizeEspnEvent(event, { sport, leagueId: result.leagueId, leagueName: result.leagueName }));
    }
  }
  return { records, error: errors.length ? errors.slice(0, 3).join("; ") : null };
}

async function upsertFeedRecords(records, syncedAt) {
  if (!records.length) return 0;
  const deduped = new Map(records.map((record) => [record.externalId, record]));
  const values = [...deduped.values()];
  let saved = 0;
  await withTransaction(async (client) => {
    for (const record of values) {
      await client.query(
        `INSERT INTO matches
          (id, sport, league, home_team, away_team, start_time, status, minute, score_home, score_away,
           odds_home, odds_draw, odds_away, featured, is_demo, result_home, result_away, settled_at,
           source, external_id, status_detail, feed_meta, feed_updated_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,NULL,NULL,false,false,NULL,NULL,NULL,'espn',$11,$12,$13,$14,$14)
         ON CONFLICT (source, external_id) DO UPDATE SET
           sport = EXCLUDED.sport, league = EXCLUDED.league, home_team = EXCLUDED.home_team,
           away_team = EXCLUDED.away_team, start_time = EXCLUDED.start_time, status = EXCLUDED.status,
           minute = EXCLUDED.minute, score_home = EXCLUDED.score_home, score_away = EXCLUDED.score_away,
           status_detail = EXCLUDED.status_detail, feed_meta = EXCLUDED.feed_meta,
           feed_updated_at = EXCLUDED.feed_updated_at, updated_at = EXCLUDED.updated_at`,
        [
          record.id, record.sport, record.league, record.homeTeam, record.awayTeam, record.startTime,
          record.status, record.minute, record.scoreHome, record.scoreAway,
          record.externalId, record.statusDetail, JSON.stringify(record.feedMeta), syncedAt
        ]
      );
      saved += 1;
    }
    await client.query(
      `UPDATE matches SET status = 'finished', status_detail = 'Ended', minute = NULL, feed_updated_at = now(), updated_at = now()
       WHERE source = 'espn' AND status = 'live' AND feed_updated_at < now() - interval '30 minutes'`
    );
    await client.query(
      `DELETE FROM matches m
       WHERE m.source = 'espn' AND m.status = 'finished'
         AND m.start_time < now() - interval '7 days'
         AND NOT EXISTS (SELECT 1 FROM bet_selections bs WHERE bs.match_id = m.id)`
    );
  });
  return saved;
}

export async function syncLiveFeed({ force = false } = {}) {
  if (process.env.LIVE_FEED === "off") {
    return { ok: false, skipped: true, at: null, counts: {}, errors: ["LIVE_FEED=off"] };
  }
  if (syncInFlight) return syncInFlight;
  if (!force && lastSyncAt && Date.now() - lastSyncAt < SYNC_MIN_INTERVAL_MS) return lastSyncResult;
  syncInFlight = (async () => {
    const syncedAt = new Date().toISOString();
    const errors = [];
    const [cricket, soccer, basketball] = await Promise.all([
      fetchCricketEvents(),
      fetchLeagueEvents("soccer", SOCCER_LEAGUES),
      fetchLeagueEvents("basketball", BASKETBALL_LEAGUES)
    ]);
    for (const result of [cricket, soccer, basketball]) if (result.error) errors.push(result.error);
    const records = [...cricket.records, ...soccer.records, ...basketball.records];
    try {
      const saved = await upsertFeedRecords(records, syncedAt);
      lastSyncAt = Date.now();
      lastSyncResult = {
        ok: records.length > 0,
        at: syncedAt,
        counts: {
          cricket: cricket.records.length,
          soccer: soccer.records.length,
          basketball: basketball.records.length,
          total: saved
        },
        errors: errors.slice(0, 6)
      };
    } catch (error) {
      lastSyncAt = Date.now();
      lastSyncResult = { ok: false, at: syncedAt, counts: {}, errors: [...errors, `db: ${error.message}`].slice(0, 6) };
    }
    return lastSyncResult;
  })();
  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export function getLiveFeedSyncState() {
  return lastSyncResult;
}

export async function ensureLiveFeedFresh(maxAgeMs = 45_000) {
  const state = getLiveFeedSyncState();
  const stamp = lastSyncAt || (state.at ? new Date(state.at).getTime() : 0);
  if (!stamp || Date.now() - stamp > maxAgeMs) {
    // Throttled through syncLiveFeed (at most one upstream sweep every
    // LIVE_FEED_SYNC_MS); do not let an upstream outage fail the API.
    await syncLiveFeed({ force: false }).catch(() => null);
  }
  return getLiveFeedSyncState();
}

export async function listLiveFeedMatches(client = { query }) {
  const result = await client.query(
    `SELECT * FROM matches WHERE source = 'espn'
     ORDER BY CASE status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
              start_time ASC`
  );
  return result.rows;
}

export async function getLiveFeedMeta() {
  const result = await query(
    `SELECT MAX(feed_updated_at) AS updated_at, COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'live')::int AS live_count
     FROM matches WHERE source = 'espn'`
  );
  const row = result.rows[0] || {};
  const updatedAt = row.updated_at || lastSyncResult.at || null;
  const ageMs = updatedAt ? Date.now() - new Date(updatedAt).getTime() : Infinity;
  const state = getLiveFeedSyncState();
  return {
    source: "ESPN",
    attribution: "Live sports data provided by ESPN",
    updatedAt,
    stale: !updatedAt || ageMs > FEED_MAX_AGE_MS,
    available: Number(row.total || 0) > 0,
    total: Number(row.total || 0),
    liveCount: Number(row.live_count || 0),
    lastSync: state
  };
}

function normalizeCommentary(item) {
  const innings = item?.innings || {};
  const oversFromBalls = innings.balls != null ? `${Math.floor(Number(innings.balls) / 6)}.${Number(innings.balls) % 6}` : null;
  const overLabel = item?.over?.number != null && item?.over?.ball != null
    ? `${item.over.number}.${item.over.ball}`
    : oversFromBalls;
  return {
    id: String(item?.id || item?.sequence || ""),
    sequence: item?.sequence ?? null,
    over: overLabel,
    text: item?.shortText || item?.text || item?.postText || item?.preText || "",
    playType: item?.playType?.description || "",
    periodText: item?.periodText || "",
    innings: innings.number ?? null,
    runs: innings.runs ?? null,
    wickets: innings.wickets ?? null,
    overs: innings.balls != null ? oversFromBalls : null,
    target: innings.target || null,
    score: innings.runs != null ? `${innings.runs}/${innings.wickets ?? 0}` : (item?.homeScore && item?.awayScore ? `${item.homeScore} - ${item.awayScore}` : ""),
    batsman: item?.batsman?.athlete ? {
      name: item.batsman.athlete.displayName || item.batsman.athlete.name,
      runs: item.batsman.totalRuns ?? item.batsman.runs ?? 0,
      balls: item.batsman.faced ?? 0,
      fours: item.batsman.fours ?? 0,
      sixes: item.batsman.sixes ?? 0
    } : null,
    otherBatsman: item?.otherBatsman?.athlete ? {
      name: item.otherBatsman.athlete.displayName || item.otherBatsman.athlete.name,
      runs: item.otherBatsman.totalRuns ?? item.otherBatsman.runs ?? 0,
      balls: item.otherBatsman.faced ?? 0,
      fours: item.otherBatsman.fours ?? 0,
      sixes: item.otherBatsman.sixes ?? 0
    } : null,
    bowler: item?.bowler?.athlete ? {
      name: item.bowler.athlete.displayName || item.bowler.athlete.name,
      overs: item.bowler.overs ?? null,
      maidens: item.bowler.maidens ?? 0,
      runs: item.bowler.conceded ?? 0,
      wickets: item.bowler.wickets ?? 0
    } : null,
    team: item?.team?.displayName || null
  };
}

async function fetchCricketDetail(row) {
  const meta = row.feed_meta || {};
  const leagueId = meta.leagueId;
  const eventId = meta.eventId || String(row.external_id || "").split(":")[1];
  if (!leagueId || !eventId) throw new Error("This cricket match does not have enough feed metadata.");
  const cacheKey = `${leagueId}:${eventId}`;
  const cached = detailCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.at < DETAIL_TTL_MS) return cached.value;
  const [summary, playbyplayFirst] = await Promise.all([
    fetchJson(ESPN_CRICKET_SUMMARY(leagueId, eventId)),
    fetchJson(ESPN_CRICKET_PLAYBYPLAY(leagueId, eventId, 1)).catch(() => null)
  ]);
  let playbyplay = playbyplayFirst;
  const pageCount = Number(playbyplayFirst?.commentary?.pageCount || 1);
  if (pageCount > 1) {
    playbyplay = await fetchJson(ESPN_CRICKET_PLAYBYPLAY(leagueId, eventId, pageCount)).catch(() => playbyplayFirst);
  }
  const header = summary?.header?.competitions?.[0] || {};
  const full = summary?.header?.fullStatus || header.status || {};
  const statusDetail = full.longSummary || full.summary || header.status?.type?.detail || row.status_detail || null;
  const teams = (header.competitors || []).map((competitor) => {
    const base = normalizeCompetitor(competitor, "cricket");
    return {
      ...base,
      shortName: competitor.team?.abbreviation || base.abbreviation,
      innings: normalizeCricketInnings(competitor.linescores || [])
    };
  });
  const notes = (summary?.notes || []).map((note) => note.text).filter(Boolean).slice(0, 12);
  const toss = notes.find((note) => /elected to|won the toss|won toss/i.test(note)) || meta.cricket?.toss || null;
  const playingXI = (summary?.rosters || []).map((entry) => ({
    teamId: String(entry.team?.id || ""),
    teamName: teamName(entry.team),
    players: (entry.roster || []).map((player) => ({
      id: String(player.athlete?.id || ""),
      name: player.athlete?.displayName || player.athlete?.fullName || player.athlete?.name || "",
      position: player.position?.abbreviation || player.position?.name || "",
      captain: !!player.captain,
      keeper: !!(player.keeper || player.athlete?.keeper)
    }))
  }));
  const squads = (summary?.squads || []).map((entry) => ({
    teamId: String(entry.team?.id || ""),
    teamName: teamName(entry.team),
    players: (entry.athletes || []).map((athlete) => ({
      id: String(athlete.id || ""),
      name: athlete.displayName || athlete.fullName || athlete.name || "",
      position: athlete.position?.name || athlete.position?.abbreviation || "",
      captain: !!athlete.captain,
      keeper: !!athlete.keeper
    }))
  }));
  const rawItems = playbyplay?.commentary?.items || [];
  const commentary = rawItems.map(normalizeCommentary).filter((item) => item.text).slice(-30).reverse();
  const latest = commentary[0] || null;
  const state = full.type?.state || (row.status === "live" ? "in" : row.status === "finished" ? "post" : "pre");
  const detail = {
    provider: "ESPN",
    attribution: "Live cricket data provided by ESPN",
    eventId,
    leagueId,
    leagueName: meta.leagueName || summary?.header?.season?.slug || row.league,
    title: header.description || row.league,
    format: summary?.header?.competitions?.[0]?.class?.generalClassCard || header.class?.generalClassCard || meta.format || "",
    venue: summary?.gameInfo?.venue?.fullName || meta.venue || "",
    status: espnStateToStatus(state),
    statusDetail,
    toss,
    notes,
    teams,
    playingXI,
    squads,
    commentary,
    current: latest ? {
      batsman: latest.batsman,
      otherBatsman: latest.otherBatsman,
      bowler: latest.bowler,
      score: latest.score,
      over: latest.over,
      text: latest.text
    } : null,
    updatedAt: new Date().toISOString()
  };
  detailCache.set(cacheKey, { at: now, value: detail });
  if (detailCache.size > 60) {
    const oldest = [...detailCache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 20).map(([key]) => key);
    for (const key of oldest) detailCache.delete(key);
  }
  return detail;
}

/**
 * Return one synced feed match plus, for cricket, live scorecard/commentary.
 * Also refreshes the stored match status/scores from the detail header.
 */
export async function getLiveMatchDetail(id) {
  const found = await query("SELECT * FROM matches WHERE id = $1 AND source = 'espn'", [id]);
  const row = found.rows[0];
  if (!row) return null;
  if (row.sport !== "cricket") return { row, detail: null, detailError: null };
  try {
    const detail = await fetchCricketDetail(row);
    const home = detail.teams[0];
    const away = detail.teams[1];
    const updated = await query(
      `UPDATE matches
       SET status = $1, status_detail = $2, score_home = $3, score_away = $4,
           feed_meta = jsonb_set(COALESCE(feed_meta, '{}'::jsonb), '{teams}', $5::jsonb, true),
           feed_updated_at = now(), updated_at = now()
       WHERE id = $6 RETURNING *`,
      [
        detail.status, detail.statusDetail,
        home?.score || null, away?.score || null,
        JSON.stringify(detail.teams.map((team) => ({ id: team.id, name: team.name, abbreviation: team.abbreviation, color: team.color, score: team.score, winner: team.winner, innings: team.innings }))),
        row.id
      ]
    );
    return { row: updated.rows[0] || row, detail, detailError: null };
  } catch (error) {
    console.warn("[live-feed] detail failed:", error.message);
    return { row, detail: null, detailError: "Live scorecard and commentary are temporarily unavailable. Please retry shortly." };
  }
}

export async function fetchLiveMatchList() {
  const rows = await listLiveFeedMatches();
  return rows;
}

let liveFeedWorker = null;

export function startLiveFeedWorker() {
  if (liveFeedWorker || process.env.LIVE_FEED === "off") return liveFeedWorker;
  const interval = Math.max(30_000, SYNC_MIN_INTERVAL_MS);
  liveFeedWorker = setInterval(() => {
    syncLiveFeed().catch((error) => console.error("[live-feed] sync failed:", error.message));
  }, interval);
  liveFeedWorker.unref?.();
  setTimeout(() => {
    syncLiveFeed().catch((error) => console.error("[live-feed] initial sync failed:", error.message));
  }, 1500).unref?.();
  return liveFeedWorker;
}

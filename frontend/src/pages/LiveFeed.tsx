import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, BarChart3, CalendarDays, Clock3, MapPin,
  MessageSquare, Radio, RefreshCcw, ShieldCheck, Target, Trophy, Users, WifiOff
} from "lucide-react";
import { api } from "../lib/api";
import type { CricketDetail, FeedInnings, LiveFeedResponse, LiveMatchDetailResponse, Match } from "../types";
import { useData } from "../state/DataContext";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "../components/UI";
import { MatchRow, SportIcon } from "../components/MatchRow";
import { TeamBadge } from "../components/TeamBadge";
import { BetSlipRail } from "./Sports";
import { classNames, kickoff, relative } from "../lib/format";

const SPORT_FILTERS: { value: "all" | "cricket" | "football" | "basketball"; label: string }[] = [
  { value: "all", label: "All sports" },
  { value: "cricket", label: "Cricket" },
  { value: "football", label: "Football" },
  { value: "basketball", label: "Basketball" }
];

const STATUS_FILTERS: { value: "all" | "live" | "upcoming" | "finished"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "live", label: "Live now" },
  { value: "upcoming", label: "Upcoming" },
  { value: "finished", label: "Results" }
];

function statusLabel(match: Match) {
  if (match.status === "live") return "LIVE";
  if (match.status === "finished") return "FT";
  return kickoff(match.startTime);
}

function statusTone(match: Match): "coral" | "lime" | "outline" | "neutral" {
  if (match.status === "live") return "coral";
  if (match.status === "finished") return "neutral";
  return "outline";
}

function scoreText(match: Match, side: "home" | "away") {
  const score = side === "home" ? match.scoreHome : match.scoreAway;
  return score && String(score).trim() ? String(score) : "—";
}

function isRealMatch(match: Match) {
  return match.source === "espn";
}

function useFeedClock(iso: string | null | undefined) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return iso ? relative(iso) : "never";
}

export function LiveFeedPage() {
  const { matches: demoMatches } = useData();
  const [feed, setFeed] = useState<LiveFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sportFilter, setSportFilter] = useState<"all" | "cricket" | "football" | "basketball">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "live" | "upcoming" | "finished">("all");

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const data = await api.liveFeed();
      setFeed(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The live feed could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 20_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const updatedLabel = useFeedClock(feed?.updatedAt);
  const realMatches = feed?.matches || [];
  const liveMatches = realMatches.filter((match) => match.status === "live");
  const liveCricket = liveMatches.filter((match) => match.sport === "cricket").length;
  const sportCounts = useMemo(() => {
    const counts: Record<string, number> = { all: realMatches.length, cricket: 0, football: 0, basketball: 0, live: liveMatches.length };
    for (const match of realMatches) counts[match.sport] = (counts[match.sport] || 0) + 1;
    return counts;
  }, [realMatches, liveMatches.length]);

  const filtered = useMemo(() => {
    let list = [...realMatches];
    if (sportFilter !== "all") list = list.filter((match) => match.sport === sportFilter);
    if (statusFilter !== "all") list = list.filter((match) => match.status === statusFilter);
    return list.sort((a, b) => {
      if (a.status === "live" && b.status !== "live") return -1;
      if (b.status === "live" && a.status !== "live") return 1;
      if (a.status === "finished" && b.status !== "finished") return 1;
      if (b.status === "finished" && a.status !== "finished") return -1;
      const timeA = new Date(a.startTime).getTime();
      const timeB = new Date(b.startTime).getTime();
      return a.status === "finished" ? timeB - timeA : timeA - timeB;
    });
  }, [realMatches, sportFilter, statusFilter]);

  const demoLive = useMemo(() => {
    const list = demoMatches.filter((match) => match.status === "live");
    return list.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [demoMatches]);

  if (loading) return <LiveFeedSkeleton />;

  if (error && !feed) {
    return (
      <div className="page-shell live-error-shell">
        <ErrorState message={error} onRetry={() => { setLoading(true); load(true); }} />
      </div>
    );
  }

  return (
    <div className="live-page">
      <div className="page-hero compact-hero live-hero">
        <div className="page-shell page-hero-inner">
          <div>
            <span className="eyebrow"><Radio size={13} /> Real live sport</span>
            <h1>Real scores. Real action.</h1>
            <p>
              Follow real cricket, football and basketball from the ESPN public feed. Open any cricket match for the
              live scorecard, playing XI and ball-by-ball commentary. House-simulated betting fixtures are kept separate below.
            </p>
          </div>
          <div className="page-hero-stats">
            <div><strong>{liveMatches.length}</strong><span>live now</span></div>
            <div><strong>{liveCricket}</strong><span>live cricket</span></div>
            <div><strong>{realMatches.length}</strong><span>matches tracked</span></div>
          </div>
        </div>
      </div>

      <div className="page-shell live-shell">
        <section className="panel live-source-bar">
          <div className="live-source-copy">
            <span className="live-real-badge"><span className="live-pulse" /> REAL FEED</span>
            <div>
              <strong>{feed?.source || "ESPN"} live sports feed</strong>
              <span>
                {feed?.stale ? "Last synced snapshot" : "Updated"} {updatedLabel}
                {" · "}
                {feed?.attribution || "Live sports data provided by ESPN"}
              </span>
            </div>
          </div>
          <div className="live-source-actions">
            {feed?.stale && <Badge tone="amber">Feed delayed</Badge>}
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCcw size={14} className={refreshing ? "spin" : undefined} />}
              onClick={() => load(true)}
              disabled={refreshing}
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </section>

        {error && (
          <div className="live-warning" role="status">
            <AlertTriangle size={16} />
            <span>Could not refresh the live feed just now. Showing the last synced snapshot — try Refresh again in a moment.</span>
          </div>
        )}

        <section className="live-board" aria-label="Real live sport">
          <div className="live-board-head">
            <div>
              <span className="eyebrow"><Activity size={13} /> Live scoreboard</span>
              <h2>Real matches</h2>
            </div>
            <div className="live-filters" role="group" aria-label="Filter live sport">
              {SPORT_FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={classNames("filter-chip", sportFilter === item.value && "active")}
                  aria-pressed={sportFilter === item.value}
                  onClick={() => setSportFilter(item.value)}
                >
                  {item.label}
                  <small>{sportCounts[item.value] ?? 0}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="live-filters live-status-filters" role="group" aria-label="Filter by match state">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={classNames("filter-chip", statusFilter === item.value && "active")}
                aria-pressed={statusFilter === item.value}
                onClick={() => setStatusFilter(item.value)}
              >
                {item.label}
                {item.value === "live" ? <small>{liveMatches.length}</small> : null}
              </button>
            ))}
          </div>

          {!realMatches.length ? (
            <div className="panel">
              <EmptyState
                icon={<WifiOff size={22} />}
                title="Live feed is connecting"
                body={
                  feed?.lastSync?.errors?.length
                    ? "The upstream sports feed could not be reached on the last attempt. We keep retrying automatically — you can also retry now."
                    : "Real fixtures are synced from the ESPN public feed. This usually takes a few seconds on first load."
                }
                action={<Button variant="secondary" size="sm" onClick={() => load(true)} disabled={refreshing}>Retry now</Button>}
              />
            </div>
          ) : !filtered.length ? (
            <div className="panel">
              <EmptyState
                icon={<CalendarDays size={22} />}
                title="No matches match those filters"
                body="Try another sport or status. Live scores refresh automatically every 20 seconds."
                action={<Button variant="secondary" size="sm" onClick={() => { setSportFilter("all"); setStatusFilter("all"); }}>Clear filters</Button>}
              />
            </div>
          ) : (
            <div className="live-card-grid">
              {filtered.map((match) => <RealMatchCard key={match.id} match={match} />)}
            </div>
          )}
        </section>

        <section className="live-demo-section" aria-label="Simulated in-play betting">
          <div className="live-demo-head">
            <div>
              <span className="eyebrow"><ShieldCheck size={13} /> Simulated sportsbook</span>
              <h2>Simulated in-play fixtures</h2>
              <p>
                These are house-generated simulated events with illustrative token odds — not real sports matches.
                Real scores above are for information and are not priced.
              </p>
            </div>
            <Badge tone="outline">Simulated fixtures</Badge>
          </div>
          <div className="live-demo-grid">
            <div className="panel live-demo-matches">
              <div className="panel-head">
                <span><Radio size={15} /> Simulated live betting</span>
                <Link to="/sports" className="text-btn">Full sportsbook <ArrowRight size={14} /></Link>
              </div>
              {demoLive.length ? (
                demoLive.slice(0, 8).map((match) => <MatchRow key={match.id} match={match} showLeague />)
              ) : (
                <EmptyState
                  icon={<Clock3 size={20} />}
                  title="No simulated fixtures in play"
                  body="New simulated fixtures roll onto the board automatically. Browse the full sportsbook for upcoming events."
                  action={<Link to="/sports" className="btn btn-secondary btn-sm">Open sportsbook</Link>}
                />
              )}
            </div>
            <aside className="live-demo-rail">
              <BetSlipRail />
              <div className="panel live-about-panel">
                <div className="panel-head"><span><ShieldCheck size={15} /> How this page works</span></div>
                <div className="live-about-body">
                  <p><strong>Real feed:</strong> scores, scorecards and commentary come from ESPN. No odds are shown or accepted for real-feed matches.</p>
                  <p><strong>Simulated fixtures:</strong> house-generated events with illustrative odds that settle in 19X tokens.</p>
                  <p><strong>Responsible play:</strong> tokens are credited 1:1 from verified QR deposits. Bank withdrawals need KYC, 3× wagering and admin approval.</p>
                  <Link to="/account/responsible" className="text-btn">Responsible gaming <ArrowRight size={13} /></Link>
                </div>
              </div>
            </aside>
          </div>
        </section>
      </div>
    </div>
  );
}

function RealMatchCard({ match }: { match: Match }) {
  const cricket = match.sport === "cricket";
  const feed = match.feed;
  const format = feed?.format || feed?.cricket?.format || "";
  const venue = feed?.venue || "";
  const detail = match.statusDetail || "";
  const isLive = match.status === "live";
  return (
    <Link to={`/live/${encodeURIComponent(match.id)}`} className={classNames("live-match-card panel", isLive && "is-live", match.status === "finished" && "is-finished", cricket && "is-cricket")}>
      <div className="live-card-top">
        <span className="live-card-league"><SportIcon sport={match.sport} size={14} /> <span>{match.league}</span></span>
        {isLive ? (
          <span className="live-tag"><span className="live-pulse" /> LIVE</span>
        ) : (
          <Badge tone={statusTone(match)}>{statusLabel(match)}</Badge>
        )}
      </div>
      <div className="live-card-teams">
        <div className="live-card-team">
          <TeamBadge name={match.homeTeam} size={26} />
          <span>{match.homeTeam}</span>
          <strong className={classNames(cricket && "cricket-score")}>{scoreText(match, "home")}</strong>
        </div>
        <div className="live-card-team">
          <TeamBadge name={match.awayTeam} size={26} />
          <span>{match.awayTeam}</span>
          <strong className={classNames(cricket && "cricket-score")}>{scoreText(match, "away")}</strong>
        </div>
      </div>
      {detail && <p className="live-card-detail">{detail}</p>}
      <div className="live-card-foot">
        <span className="live-card-meta">
          {format && <em>{format}</em>}
          {venue && <span><MapPin size={12} /> {venue}</span>}
        </span>
        <span className="live-card-link">
          {cricket ? "Scorecard & commentary" : "Match details"} <ArrowRight size={13} />
        </span>
      </div>
    </Link>
  );
}

function LiveFeedSkeleton() {
  return (
    <div className="live-page">
      <div className="page-hero compact-hero live-hero">
        <div className="page-shell">
          <Skeleton className="sk-pill" />
          <Skeleton className="sk-title" />
          <Skeleton className="sk-line w50" />
        </div>
      </div>
      <div className="page-shell live-shell">
        <Skeleton className="sk-line" />
        <div className="live-card-grid">
          {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="sk-live-card" />)}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Match centre                                                        */
/* ------------------------------------------------------------------ */

function realInnings(innings: FeedInnings[] | undefined) {
  return (innings || []).filter((item) => item.balls != null || item.runs > 0 || item.wickets > 0 || item.isBatting);
}

function formatOvers(overs: number | null | undefined, balls?: number | null) {
  if (overs == null) return "—";
  if (balls != null && balls > 0) return `${Math.floor(balls / 6)}.${balls % 6}`;
  return String(overs);
}

function runRate(runs: number, balls?: number | null, overs?: number | null) {
  if (balls != null && balls > 0) return ((runs / balls) * 6).toFixed(2);
  if (overs != null && overs > 0) return (runs / overs).toFixed(2);
  return "—";
}

function inningsTeam(team: CricketDetail["teams"][number], innings: FeedInnings, teamIndex: number) {
  return innings.teamName || team.name || (teamIndex === 0 ? "Team 1" : "Team 2");
}

type MatchTab = "commentary" | "scorecard" | "squads";

function playerTag(player: { captain: boolean; keeper: boolean; position: string }) {
  const position = player.position && !/^ukn$/i.test(player.position.trim()) ? player.position : null;
  return [player.captain ? "C" : null, player.keeper ? "WK" : null, position].filter(Boolean).join(" · ") || "—";
}

export function LiveMatchPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<LiveMatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<MatchTab>("commentary");

  const load = useCallback(async (manual = false) => {
    if (!id) return;
    if (manual) setRefreshing(true);
    try {
      const response = await api.liveMatch(id);
      setData(response);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This match could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    setData(null);
    setError(null);
    load();
  }, [load]);

  const isLive = data?.detail?.status === "live" || data?.match.status === "live";
  useEffect(() => {
    if (!isLive) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isLive, load]);

  const updated = useFeedClock(data?.detail?.updatedAt || data?.match.feedUpdatedAt || null);

  if (loading) return <LiveMatchSkeleton />;
  if (error || !data) {
    return (
      <div className="page-shell live-error-shell">
        <Link to="/live" className="live-back"><ArrowLeft size={15} /> Back to live sport</Link>
        <ErrorState message={error || "This match could not be found."} onRetry={() => { setLoading(true); load(true); }} />
      </div>
    );
  }

  const { match, detail, detailError } = data;
  const feed = match.feed;
  const cricket = match.sport === "cricket";
  const status = detail?.status || match.status;
  const statusDetail = detail?.statusDetail || match.statusDetail || "";
  const teams = detail?.teams?.length ? detail.teams : (feed?.teams || []);
  const format = detail?.format || feed?.format || feed?.cricket?.format || "Cricket";
  const venue = detail?.venue || feed?.venue || "";
  const toss = detail?.toss || feed?.cricket?.toss || "";
  const live = status === "live";

  return (
    <div className="live-page live-match-page">
      <div className="page-shell live-match-shell">
        <div className="live-match-topbar">
          <Link to="/live" className="live-back"><ArrowLeft size={15} /> All live sport</Link>
          <div className="live-source-inline">
            <span className="live-real-badge"><span className="live-pulse" /> REAL FEED</span>
            <span>{detail?.attribution || feed?.attribution || "Live data provided by ESPN"}</span>
          </div>
        </div>

        <section className="panel live-match-hero">
          <div className="live-match-hero-top">
            <div className="live-match-league">
              <span className="league-icon"><SportIcon sport={match.sport} size={17} /></span>
              <div>
                <strong>{detail?.leagueName || match.league}</strong>
                <span>{format}{venue ? ` · ${venue}` : ""}</span>
              </div>
            </div>
            <div className="live-match-hero-actions">
              {live ? (
                <span className="live-tag live-tag-lg"><span className="live-pulse" /> LIVE</span>
              ) : (
                <Badge tone={status === "finished" ? "neutral" : "outline"}>{status === "finished" ? "FINAL" : "UPCOMING"}</Badge>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCcw size={14} className={refreshing ? "spin" : undefined} />}
                onClick={() => load(true)}
                disabled={refreshing}
              >
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          </div>

          <div className="live-scoreboard">
            {teams.map((team, index) => (
              <div className={classNames("live-score-team", team.winner && "winner")} key={`${team.id || team.name}-${index}`}>
                <div className="live-score-team-name">
                  <TeamBadge name={team.name} size={34} />
                  <div>
                    <strong>{team.name}</strong>
                    <span>{team.abbreviation || (index === 0 ? "Home" : "Away")}{team.winner ? " · Winner" : ""}</span>
                  </div>
                </div>
                <div className="live-score-team-score">
                  {team.score ? <strong>{team.score}</strong> : <span className="live-score-pending">{status === "upcoming" ? "Yet to start" : "Score pending"}</span>}
                </div>
              </div>
            ))}
          </div>

          {statusDetail && <p className="live-status-line">{statusDetail}</p>}

          <div className="live-match-meta">
            {format && <span><Trophy size={13} /> {format}</span>}
            {venue && <span><MapPin size={13} /> {venue}</span>}
            {toss && <span><Target size={13} /> {toss}</span>}
            <span><Clock3 size={13} /> {kickoff(match.startTime)}</span>
            <span><Activity size={13} /> Updated {updated}{live ? " · auto-refresh 15s" : ""}</span>
          </div>
        </section>

        {detailError && (
          <div className="live-warning" role="status">
            <AlertTriangle size={16} />
            <div>
              <span>{detailError}</span>
              <button type="button" className="text-btn" onClick={() => load(true)} disabled={refreshing}>Try again</button>
            </div>
          </div>
        )}

        {!cricket ? (
          <section className="panel live-non-cricket">
            <div className="panel-head"><span><BarChart3 size={15} /> Match centre</span><Badge tone="outline">{match.sport}</Badge></div>
            <div className="live-non-cricket-body">
              <p>
                Live score and status updates refresh automatically from the {detail?.provider || feed?.provider || "ESPN"} feed.
                Detailed play-by-play is currently available for cricket matches.
              </p>
              <div className="live-non-cricket-facts">
                <div><span>League</span><strong>{detail?.leagueName || match.league}</strong></div>
                <div><span>Venue</span><strong>{venue || "Not listed"}</strong></div>
                <div><span>Status</span><strong>{statusDetail || status}</strong></div>
                <div><span>Start time</span><strong>{kickoff(match.startTime)}</strong></div>
              </div>
              <Link to="/live" className="btn btn-secondary btn-sm"><ArrowLeft size={14} /> Back to live sport</Link>
            </div>
          </section>
        ) : (
          <div className="live-match-grid">
            <main className="live-match-main">
              <div className="live-tabs" role="tablist" aria-label="Cricket match centre sections">
                <button type="button" role="tab" aria-selected={tab === "commentary"} className={classNames(tab === "commentary" && "active")} onClick={() => setTab("commentary")}>
                  <MessageSquare size={15} /> Commentary {detail?.commentary?.length ? <small>{detail.commentary.length}</small> : null}
                </button>
                <button type="button" role="tab" aria-selected={tab === "scorecard"} className={classNames(tab === "scorecard" && "active")} onClick={() => setTab("scorecard")}>
                  <BarChart3 size={15} /> Scorecard
                </button>
                <button type="button" role="tab" aria-selected={tab === "squads"} className={classNames(tab === "squads" && "active")} onClick={() => setTab("squads")}>
                  <Users size={15} /> Squads & XI
                </button>
              </div>

              {tab === "commentary" && <CommentaryPanel detail={detail} match={match} live={live} />}
              {tab === "scorecard" && <ScorecardPanel detail={detail} teams={teams} />}
              {tab === "squads" && <SquadsPanel detail={detail} />}
            </main>

            <aside className="live-match-side">
              {detail?.current && (
                <div className="panel live-current-panel">
                  <div className="panel-head"><span><Activity size={15} /> {live ? "At the crease" : "Last ball"}</span>{detail.current.over ? <Badge tone="outline">Over {detail.current.over}</Badge> : null}</div>
                  <div className="live-current-body">
                    {detail.current.batsman && (
                      <div className="live-current-row">
                        <span>{detail.current.batsman.name}</span>
                        <strong>{detail.current.batsman.runs}<small> ({detail.current.batsman.balls})</small></strong>
                      </div>
                    )}
                    {detail.current.otherBatsman && (
                      <div className="live-current-row">
                        <span>{detail.current.otherBatsman.name}</span>
                        <strong>{detail.current.otherBatsman.runs}<small> ({detail.current.otherBatsman.balls})</small></strong>
                      </div>
                    )}
                    {detail.current.bowler && (
                      <div className="live-current-bowler">
                        <span>Bowling · {detail.current.bowler.name}</span>
                        <strong>
                          {detail.current.bowler.overs ?? "—"}-{detail.current.bowler.maidens ?? 0}-{detail.current.bowler.runs ?? 0}-{detail.current.bowler.wickets ?? 0}
                        </strong>
                      </div>
                    )}
                    {detail.current.score && (
                      <div className="live-current-score">
                        <span>Score</span>
                        <strong>{detail.current.score}</strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="panel live-info-panel">
                <div className="panel-head"><span><ShieldCheck size={15} /> Match information</span></div>
                <div className="live-info-body">
                  <div><span>Series</span><strong>{detail?.leagueName || match.league}</strong></div>
                  <div><span>Format</span><strong>{format}</strong></div>
                  <div><span>Venue</span><strong>{venue || "Not listed"}</strong></div>
                  <div><span>Toss</span><strong>{toss || "Not available yet"}</strong></div>
                  <div><span>Start</span><strong>{kickoff(match.startTime)}</strong></div>
                  <div><span>Status</span><strong>{statusDetail || status}</strong></div>
                </div>
                {!!detail?.notes?.length && (
                  <div className="live-notes">
                    <strong>Match notes</strong>
                    <ul>
                      {detail.notes.slice(0, 8).map((note, index) => <li key={index}>{note}</li>)}
                    </ul>
                  </div>
                )}
              </div>

              <div className="panel live-info-panel">
                <div className="panel-head"><span><Radio size={15} /> About this feed</span></div>
                <div className="live-info-body live-info-copy">
                  <p>
                    Real cricket scores, scorecards and ball-by-ball commentary are provided by ESPN's public feed
                    and refresh automatically while play is live.
                  </p>
                  <p>
                    Real-feed matches are for information only and are not priced. Simulated betting fixtures live in the
                    sportsbook and are clearly labelled.
                  </p>
                  <Link to="/sports" className="text-btn">Open simulated sportsbook <ArrowRight size={13} /></Link>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

function CommentaryPanel({ detail, match, live }: { detail: CricketDetail | null; match: Match; live: boolean }) {
  const commentary = detail?.commentary || [];
  if (!commentary.length) {
    const upcoming = (detail?.status || match.status) === "upcoming";
    return (
      <div className="panel live-tab-panel">
        <EmptyState
          icon={<MessageSquare size={22} />}
          title={upcoming ? "Commentary starts at the toss" : "Commentary not available yet"}
          body={upcoming
            ? "Ball-by-ball commentary appears here as soon as play begins. The page refreshes automatically."
            : "ESPN has not published ball-by-ball commentary for this match. The scorecard tab still shows every innings."}
        />
      </div>
    );
  }
  return (
    <div className="panel live-tab-panel live-commentary-panel">
      <div className="panel-head">
        <span><MessageSquare size={15} /> Ball-by-ball commentary</span>
        <span className="panel-note">{live ? "Newest first · updates automatically" : "Newest first"}</span>
      </div>
      <ol className="live-commentary-list">
        {commentary.map((item, index) => (
          <li key={`${item.id || item.sequence || index}`} className={classNames("live-commentary-item", index === 0 && live && "latest")}>
            <div className="live-commentary-over">
              <span>{item.over || "—"}</span>
              {item.score && <small>{item.score}</small>}
            </div>
            <div className="live-commentary-copy">
              <p>{item.text}</p>
              <span>
                {item.periodText || (item.innings ? `Innings ${item.innings}` : "")}
                {item.batsman ? ` · ${item.batsman.name} ${item.batsman.runs} (${item.batsman.balls})` : ""}
                {item.bowler ? ` · ${item.bowler.name} ${item.bowler.overs ?? "—"}-${item.bowler.maidens ?? 0}-${item.bowler.runs ?? 0}-${item.bowler.wickets ?? 0}` : ""}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ScorecardPanel({ detail, teams }: { detail: CricketDetail | null; teams: NonNullable<CricketDetail["teams"]> }) {
  const groups = teams
    .map((team, teamIndex) => ({ team, teamIndex, innings: realInnings(team.innings) }))
    .filter((entry) => entry.innings.length);
  if (!groups.length) {
    return (
      <div className="panel live-tab-panel">
        <EmptyState
          icon={<BarChart3 size={22} />}
          title="Scorecard will appear after the first ball"
          body="Innings totals, overs, run rate, boundaries and extras are shown here as soon as the match starts."
        />
      </div>
    );
  }
  return (
    <div className="panel live-tab-panel">
      <div className="panel-head"><span><BarChart3 size={15} /> Scorecard</span><span className="panel-note">{detail?.format || "Cricket"}</span></div>
      <div className="live-scorecard-list">
        {groups.map(({ team, teamIndex, innings }) => (
          <section className="live-scorecard-block" key={`${team.id || team.name}-${teamIndex}`}>
            <div className="live-scorecard-team">
              <TeamBadge name={team.name} size={22} />
              <strong>{team.name}</strong>
              <span>{team.score || ""}</span>
            </div>
            <div className="data-table-wrap">
              <table className="data-table live-scorecard-table">
                <thead>
                  <tr>
                    <th>Innings</th>
                    <th>R</th>
                    <th>W</th>
                    <th>Overs</th>
                    <th>Run rate</th>
                    <th>4s</th>
                    <th>6s</th>
                    <th>Extras</th>
                  </tr>
                </thead>
                <tbody>
                  {innings.map((item, index) => {
                    const balls = item.balls ?? (item.overs != null ? Math.round(item.overs) : null);
                    return (
                      <tr key={`${item.period ?? index}-${index}`}>
                        <td>
                          <strong>{`${index + 1}${index === 0 ? "st" : index === 1 ? "nd" : index === 2 ? "rd" : "th"} innings`}</strong>
                          <small className="live-target-note">{inningsTeam(team, item, teamIndex)}{item.target ? ` · Target ${item.target}` : ""}</small>
                        </td>
                        <td>{item.runs}</td>
                        <td>{item.wickets}</td>
                        <td>{formatOvers(item.overs, item.balls)}</td>
                        <td>{runRate(item.runs, item.balls, item.overs)}</td>
                        <td>{item.fours ?? 0}</td>
                        <td>{item.sixes ?? 0}</td>
                        <td>{item.extras ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
      <p className="live-scorecard-foot">Scorecard data from ESPN. Run rate is calculated from balls faced where available.</p>
    </div>
  );
}

function SquadsPanel({ detail }: { detail: CricketDetail | null }) {
  const playingXI = detail?.playingXI || [];
  const squads = detail?.squads || [];
  if (!playingXI.length && !squads.length) {
    return (
      <div className="panel live-tab-panel">
        <EmptyState
          icon={<Users size={22} />}
          title="Squads not published yet"
          body="Playing XIs and full squads are usually confirmed at the toss. Check back closer to the start of play."
        />
      </div>
    );
  }
  return (
    <div className="panel live-tab-panel">
      <div className="panel-head"><span><Users size={15} /> Playing XIs & squads</span></div>
      <div className="live-squads-body">
        {!!playingXI.length && (
          <div className="live-squad-section">
            <h3>Playing XI</h3>
            <div className="live-squad-grid">
              {playingXI.map((team) => (
                <div className="live-squad-card" key={team.teamId || team.teamName}>
                  <div className="live-squad-team"><TeamBadge name={team.teamName} size={22} /><strong>{team.teamName}</strong></div>
                  <ul>
                    {team.players.map((player) => (
                      <li key={player.id || player.name}>
                        <span>{player.name}</span>
                        <small>{playerTag(player)}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
        {!!squads.length && (
          <div className="live-squad-section">
            <h3>Full squads</h3>
            <div className="live-squad-grid">
              {squads.map((team) => (
                <div className="live-squad-card" key={team.teamId || team.teamName}>
                  <div className="live-squad-team"><TeamBadge name={team.teamName} size={22} /><strong>{team.teamName}</strong></div>
                  <ul>
                    {team.players.map((player) => (
                      <li key={player.id || player.name}>
                        <span>{player.name}</span>
                        <small>{playerTag(player)}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LiveMatchSkeleton() {
  return (
    <div className="live-page live-match-page">
      <div className="page-shell live-match-shell">
        <Skeleton className="sk-line w30" />
        <Skeleton className="sk-live-hero" />
        <div className="live-match-grid">
          <Skeleton className="sk-live-panel" />
          <Skeleton className="sk-live-panel" />
        </div>
      </div>
    </div>
  );
}

/* Keep helper exported for tests/other surfaces if needed. */
export function isRealFeedMatch(match: Match) {
  return isRealMatch(match);
}

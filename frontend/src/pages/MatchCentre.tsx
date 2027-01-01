import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, BarChart3, CalendarClock, ChevronRight, Clock3, Info, Radio, ShieldCheck
} from "lucide-react";
import { api } from "../lib/api";
import type { MatchCentreResponse } from "../types";
import { Badge, ErrorState, Skeleton } from "../components/UI";
import { MatchRow, OddsButton, SportIcon } from "../components/MatchRow";
import { BetSlipRail } from "./Sports";
import { TeamBadge } from "../components/TeamBadge";
import { classNames, dateTime } from "../lib/format";

export function MatchCentrePage() {
  const { id } = useParams();
  const [data, setData] = useState<MatchCentreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!id) return;
    if (!quiet) setLoading(true);
    try {
      const response = await api.publicMatch(id);
      setData(response);
      setError(null);
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : "Could not load the match centre.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (loading) {
    return (
      <div className="match-centre-page">
        <div className="page-shell">
          <div className="panel match-centre-hero-skeleton" aria-busy="true"><Skeleton className="sk-title" /><Skeleton className="sk-line w70" /><Skeleton className="sk-line w50" /></div>
          <div className="match-centre-shell"><div className="panel"><Skeleton className="sk-match-block" /></div></div>
        </div>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="page-shell match-centre-error">
        <ErrorState message={error || "Match not found."} onRetry={() => load()} />
        <Link to="/sports" className="btn btn-secondary btn-sm"><ArrowLeft size={15} /> Back to sportsbook</Link>
      </div>
    );
  }

  const { match, centre } = data;
  const live = match.status === "live";
  const finished = match.status === "finished";
  const groups = match.markets?.groups || [];
  const hasDraw = match.odds.draw != null;

  return (
    <div className="match-centre-page">
      <div className="page-shell">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <ChevronRight size={12} />
          <Link to="/sports">Sports</Link>
          <ChevronRight size={12} />
          <Link to={`/sports?sport=${encodeURIComponent(match.sport)}`}>{match.sport.replace("-", " ")}</Link>
          <ChevronRight size={12} />
          <span>{match.homeTeam} vs {match.awayTeam}</span>
        </nav>

        <section className="panel match-centre-hero">
          <div className="match-centre-top">
            <div className="match-centre-league">
              <span className="sport-chip"><SportIcon sport={match.sport} size={14} /> {match.league}</span>
              <Badge tone="outline">19X Sports</Badge>
              {live && <span className="live-tag"><span className="live-pulse" /> LIVE {match.minute || ""}</span>}
              {finished && <span className="ft-tag">FULL TIME · SETTLED</span>}
            </div>
            <Link to="/sports" className="text-btn"><ArrowLeft size={14} /> All sports</Link>
          </div>

          <div className="match-centre-scoreboard">
            <div className="mc-team">
              <TeamBadge name={match.homeTeam} size={46} />
              <div><small>Home</small><h1>{match.homeTeam}</h1></div>
            </div>
            <div className="mc-score">
              {match.status === "upcoming" ? (
                <>
                  <strong className="mc-vs">VS</strong>
                  <small><Clock3 size={13} /> {dateTime(match.startTime)}</small>
                </>
              ) : (
                <>
                  <div className="mc-score-line"><strong>{match.scoreHome ?? 0}</strong><em>:</em><strong>{match.scoreAway ?? 0}</strong></div>
                  <small>{live ? `${match.minute || "LIVE"} · In play` : "Full time"}</small>
                </>
              )}
            </div>
            <div className="mc-team away">
              <TeamBadge name={match.awayTeam} size={46} />
              <div><small>Away</small><h1>{match.awayTeam}</h1></div>
            </div>
          </div>

          {live && (
            <div className="mc-progress" aria-label={`Match progress ${match.progress || 0}%`}>
              <span style={{ width: `${Math.max(2, Math.min(100, match.progress || 0))}%` }} />
            </div>
          )}

          <div className="mc-hero-odds">
            <OddsButton match={match} selection="home" value={match.odds.home} label="1" marketLabel="1X2" />
            {hasDraw && <OddsButton match={match} selection="draw" value={match.odds.draw} label="X" marketLabel="1X2" />}
            <OddsButton match={match} selection="away" value={match.odds.away} label="2" marketLabel="1X2" />
            <span className="mc-hero-note">
              {finished ? "This event is settled. See completed markets below." : "Prices update with the 19X live tracker. Stake in INR from your verified wallet."}
            </span>
          </div>
        </section>

        <div className="match-centre-shell">
          <main className="match-centre-main">
            <section className="panel mc-markets">
              <div className="panel-head">
                <span><BarChart3 size={15} /> All markets <Badge tone="outline">{groups.length}</Badge></span>
                <span className="panel-note">Tap any price to add it to your bet slip</span>
              </div>
              {groups.length ? groups.map((group) => (
                <div className="mc-market" key={group.key}>
                  <div className="mc-market-head">
                    <strong>{group.label}</strong>
                    <span>{group.selections.length} selections</span>
                  </div>
                  <div className={classNames("mc-market-grid", group.key === "1x2" && "three", group.key === "correct_score" && "dense")}>
                    {group.selections.map((item) => (
                      <OddsButton
                        key={item.selection}
                        match={match}
                        selection={item.selection}
                        value={item.odds}
                        label={group.key === "1x2" ? item.label : item.label}
                        marketLabel={group.label}
                        selectionName={item.label}
                        className="mc-odds-btn"
                      />
                    ))}
                  </div>
                </div>
              )) : (
                <p className="mc-empty">Markets are not available for this match.</p>
              )}
            </section>

            {centre && (
              <>
                <section className="panel mc-tracker">
                  <div className="panel-head">
                    <span><Radio size={15} /> {centre.trackerLabel}</span>
                    <span className="panel-note">{centre.round}</span>
                  </div>
                  <div className="mc-tracker-meta">
                    <span><ShieldCheck size={14} /> {centre.venue}</span>
                    <span><CalendarClock size={14} /> {live ? `${centre.clock || match.minute} · ${centre.progress}% complete` : finished ? "Match settled" : dateTime(match.startTime)}</span>
                  </div>
                  <div className="mc-stats-table">
                    {centre.stats.map((stat) => (
                      <div className="mc-stat-row" key={stat.label}>
                        <strong>{stat.home}</strong>
                        <span>{stat.label}</span>
                        <strong>{stat.away}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="mc-form-row">
                    <div>
                      <span>Recent form · {match.homeTeam}</span>
                      <div className="mc-form">{centre.form.map((row, index) => <em key={index} className={`form-${row.home.toLowerCase()}`}>{row.home}</em>)}</div>
                    </div>
                    <div className="mc-h2h">
                      <span>Head-to-head</span>
                      <strong>{centre.headToHead.homeWins} <small>wins</small> · {centre.headToHead.draws} <small>draws</small> · {centre.headToHead.awayWins} <small>wins</small></strong>
                    </div>
                    <div>
                      <span>Recent form · {match.awayTeam}</span>
                      <div className="mc-form">{centre.form.map((row, index) => <em key={index} className={`form-${row.away.toLowerCase()}`}>{row.away}</em>)}</div>
                    </div>
                  </div>
                  <p className="mc-disclaimer"><Info size={13} /> 19X Sports tracker values are generated from the server-side house event simulation; they are not official real-world statistics.</p>
                </section>

                <section className="panel mc-timeline">
                  <div className="panel-head">
                    <span><Clock3 size={15} /> Match timeline</span>
                    <Badge tone={live ? "coral" : "outline"}>{live ? "LIVE" : finished ? "FINAL" : "UPCOMING"}</Badge>
                  </div>
                  {centre.timeline.length ? (
                    <ol className="mc-timeline-list">
                      {centre.timeline.map((event, index) => (
                        <li key={`${event.minute}-${index}`} className={classNames("mc-timeline-item", `side-${event.side}`, `type-${event.type}`)}>
                          <span className="mc-timeline-minute">{event.minute}</span>
                          <span className="mc-timeline-dot" aria-hidden="true" />
                          <span>{event.text}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="mc-upcoming-note">
                      <CalendarClock size={20} />
                      <div>
                        <strong>This 19X Sports event has not started yet</strong>
                        <span>Kick-off {dateTime(match.startTime)}. The live tracker, timeline and moving prices start automatically when the event goes in play.</span>
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}

            {match.status !== "finished" && (
              <section className="panel mc-inline-row">
                <div className="panel-head"><span><Radio size={15} /> Quick 1X2 card</span><span className="panel-note">Same prices as the match board</span></div>
                <MatchRow match={match} showLeague />
              </section>
            )}
          </main>

          <aside className="match-centre-rail">
            <BetSlipRail />
            <div className="panel rail-panel help-panel">
              <span className="eyebrow">Sportsbook tools</span>
              <h3>More than 1X2</h3>
              <ol>
                <li>Combine selections as an accumulator, multiple singles or a 2/3, 3/4 system.</li>
                <li>Cash out eligible open bets early from My bets.</li>
                <li>Live prices move with the score and clock.</li>
              </ol>
              <Link to="/help/placing-a-bet" className="text-btn">How betting works <ArrowRight size={14} /></Link>
            </div>
            <div className="panel rail-panel limits-panel">
              <ShieldCheck size={18} />
              <div><strong>Play within limits</strong><span>Set a daily limit in Responsible Gaming.</span></div>
              <Link to="/account/responsible" className="text-btn">Manage</Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

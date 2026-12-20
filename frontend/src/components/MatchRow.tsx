import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronUp, Clock3 } from "lucide-react";
import type { Match, MatchSelectionCode } from "../types";
import { classNames, kickoff, odds as formatOdds } from "../lib/format";
import { SELECTION_LABELS, SELECTION_MARKET, SELECTION_SHORT, selectionDisplayName } from "../lib/markets";
import { useBetSlip } from "../state/BetSlipContext";
import { SportIcon } from "./SportIcon";
import { TeamBadge } from "./TeamBadge";

export { SportIcon } from "./SportIcon";

export function OddsButton({
  match, selection, value, compact, label, marketLabel, selectionName, className
}: {
  match: Match;
  selection: MatchSelectionCode;
  value: number | null;
  compact?: boolean;
  label?: string;
  marketLabel?: string;
  selectionName?: string;
  className?: string;
}) {
  const { selections, toggleSelection } = useBetSlip();
  const active = selections.some((item) => item.matchId === match.id && item.selection === selection);
  const display = label || SELECTION_SHORT[selection];
  const matchLabel = `${match.homeTeam} vs ${match.awayTeam}`;
  const resolvedName = selectionName || selectionDisplayName(selection, matchLabel);
  const resolvedMarket = marketLabel || SELECTION_MARKET[selection];
  // Selections such as "Both Teams to Score - Yes" already carry the market
  // name; only prefix the market label when it adds context without repeating.
  const needsMarketPrefix = Boolean(resolvedMarket) && !resolvedName.toLowerCase().startsWith(resolvedMarket.toLowerCase().slice(0, 12));
  const accessibleSelection = needsMarketPrefix ? `${resolvedMarket}: ${resolvedName}` : resolvedName;
  return (
    <button
      className={classNames("odds-btn", active && "active", compact && "compact", display.length > 3 && "odds-btn-wide", className)}
      disabled={value == null || match.status === "finished" || match.status === "suspended"}
      onClick={() => { if (value != null) toggleSelection(match, selection, value, { label: display, marketLabel: resolvedMarket, selectionName: resolvedName }); }}
      aria-pressed={active}
      title={`${accessibleSelection} @ ${formatOdds(value)}`}
    >
      <span className="odds-label">{display}</span>
      <strong>{formatOdds(value)}</strong>
      <span className="sr-only">
        {accessibleSelection} odds, {matchLabel}
      </span>
    </button>
  );
}

export function MatchRow({ match, showLeague = false }: { match: Match; showLeague?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const live = match.status === "live";
  const finished = match.status === "finished";
  const markets = match.markets;
  const groups = (markets?.groups || []).filter((group) => group.key !== "1x2");
  const hasMarkets = groups.length > 0 && !finished;
  return (
    <div className={classNames("match-row", live && "is-live", finished && "is-finished", hasMarkets && "has-markets", expanded && "markets-open")}>
      <div className="match-info">
        <div className="match-meta">
          <span className="sport-chip"><SportIcon sport={match.sport} size={13} /> {showLeague ? match.league : match.sport.replace("-", " ")}</span>
          {live ? (
            <span className="live-tag"><span className="live-pulse" /> LIVE {match.minute || ""}</span>
          ) : match.status === "suspended" ? (
            <span className="ft-tag">SUSPENDED</span>
          ) : finished ? (
            <span className="ft-tag">FT · settled</span>
          ) : (
            <span className="match-time"><Clock3 size={12} /> {kickoff(match.startTime)}</span>
          )}
        </div>
        <div className="teams">
          <Link to={`/event/${encodeURIComponent(match.id)}`} className="team-link">
            <TeamBadge name={match.homeTeam} />
            <span>{match.homeTeam}</span>
            {(live || finished) && <strong>{match.scoreHome ?? 0}</strong>}
          </Link>
          <span className="team-sep">vs</span>
          <Link to={`/event/${encodeURIComponent(match.id)}`} className="team-link">
            <TeamBadge name={match.awayTeam} />
            <span>{match.awayTeam}</span>
            {(live || finished) && <strong>{match.scoreAway ?? 0}</strong>}
          </Link>
        </div>
        {showLeague && <span className="league-line">{match.league}</span>}
      </div>
      <div className="match-odds">
        <OddsButton match={match} selection="home" value={match.odds.home} label="1" marketLabel="1X2" />
        {match.odds.draw != null && <OddsButton match={match} selection="draw" value={match.odds.draw} label="X" marketLabel="1X2" />}
        <OddsButton match={match} selection="away" value={match.odds.away} label="2" marketLabel="1X2" />
        {hasMarkets && (
          <button
            type="button"
            className={classNames("odds-more-btn", expanded && "active")}
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            aria-label={`More markets for ${match.homeTeam} vs ${match.awayTeam}`}
          >
            <span>+{groups.length} markets</span>
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        )}
      </div>
      {expanded && hasMarkets && (
        <div className="match-markets-panel">
          <div className="match-markets-head">
            <span>{groups.length} extra markets</span>
            <Link to={`/event/${encodeURIComponent(match.id)}`} className="text-btn" onClick={() => setExpanded(false)}>
              Match centre &amp; all markets <ArrowRight size={13} />
            </Link>
          </div>
          {groups.map((group) => (
            <div className="market-group" key={group.key}>
              <span className="market-group-title">{group.label}</span>
              <div className="market-buttons">
                {group.selections.map((item) => (
                  <OddsButton
                    key={item.selection}
                    match={match}
                    selection={item.selection}
                    value={item.odds}
                    label={item.short || item.label}
                    marketLabel={group.label}
                    selectionName={item.label}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export { SELECTION_LABELS };

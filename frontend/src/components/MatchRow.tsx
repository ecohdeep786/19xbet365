import { useState } from "react";
import { ChevronDown, ChevronUp, Clock3 } from "lucide-react";
import type { Match, MatchSelectionCode } from "../types";
import { classNames, kickoff, odds as formatOdds } from "../lib/format";
import { SELECTION_LABELS, SELECTION_SHORT, selectionDisplayName } from "../lib/markets";
import { useBetSlip } from "../state/BetSlipContext";
import { SportIcon } from "./SportIcon";
import { TeamBadge } from "./TeamBadge";

export { SportIcon } from "./SportIcon";

export function OddsButton({
  match, selection, value, compact, label, marketLabel
}: {
  match: Match;
  selection: MatchSelectionCode;
  value: number | null;
  compact?: boolean;
  label?: string;
  marketLabel?: string;
}) {
  const { selections, toggleSelection } = useBetSlip();
  const active = selections.some((item) => item.matchId === match.id && item.selection === selection);
  const display = label || SELECTION_SHORT[selection];
  const matchLabel = `${match.homeTeam} vs ${match.awayTeam}`;
  const selectionName = selectionDisplayName(selection, matchLabel);
  // Selections such as "Both Teams to Score - Yes" already carry the market
  // name; only prefix the market label when it adds context without repeating.
  const needsMarketPrefix = Boolean(marketLabel) && !selectionName.toLowerCase().startsWith(marketLabel!.toLowerCase().slice(0, 12));
  const accessibleSelection = needsMarketPrefix ? `${marketLabel}: ${selectionName}` : selectionName;
  return (
    <button
      className={classNames("odds-btn", active && "active", compact && "compact", display.length > 3 && "odds-btn-wide")}
      disabled={value == null || match.status === "finished" || match.status === "suspended"}
      onClick={() => { if (value != null) toggleSelection(match, selection, value); }}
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
  const hasMarkets = Boolean(markets && !finished);
  return (
    <div className={classNames("match-row", live && "is-live", finished && "is-finished", hasMarkets && "has-markets", expanded && "markets-open")}>
      <div className="match-info">
        <div className="match-meta">
          <span className="sport-chip"><SportIcon sport={match.sport} size={13} /> {showLeague ? match.league : match.sport.replace("-", " ")}</span>
          {live ? (
            <span className="live-tag"><span className="live-pulse" /> LIVE {match.minute || ""}</span>
          ) : finished ? (
            <span className="ft-tag">FT · settled</span>
          ) : (
            <span className="match-time"><Clock3 size={12} /> {kickoff(match.startTime)}</span>
          )}
        </div>
        <div className="teams">
          <span className="team-link">
            <TeamBadge name={match.homeTeam} />
            <span>{match.homeTeam}</span>
            {(live || finished) && <strong>{match.scoreHome ?? 0}</strong>}
          </span>
          <span className="team-sep">vs</span>
          <span className="team-link">
            <TeamBadge name={match.awayTeam} />
            <span>{match.awayTeam}</span>
            {(live || finished) && <strong>{match.scoreAway ?? 0}</strong>}
          </span>
        </div>
        {showLeague && <span className="league-line">{match.league}</span>}
      </div>
      <div className="match-odds">
        <OddsButton match={match} selection="home" value={match.odds.home} label="1" marketLabel="1X2" />
        <OddsButton match={match} selection="draw" value={match.odds.draw} label="X" marketLabel="1X2" />
        <OddsButton match={match} selection="away" value={match.odds.away} label="2" marketLabel="1X2" />
        {hasMarkets && (
          <button
            type="button"
            className={classNames("odds-more-btn", expanded && "active")}
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            aria-label={`More markets for ${match.homeTeam} vs ${match.awayTeam}`}
          >
            <span>More markets</span>
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        )}
      </div>
      {expanded && markets && hasMarkets && (
        <div className="match-markets-panel">
          <div className="market-group">
            <span className="market-group-title">Double Chance</span>
            <div className="market-buttons">
              <OddsButton match={match} selection="1x" value={markets.doubleChance["1x"]} label="1X" marketLabel="Double Chance" />
              <OddsButton match={match} selection="12" value={markets.doubleChance["12"]} label="12" marketLabel="Double Chance" />
              <OddsButton match={match} selection="x2" value={markets.doubleChance.x2} label="X2" marketLabel="Double Chance" />
            </div>
          </div>
          <div className="market-group">
            <span className="market-group-title">Total Goals {markets.totals.line}</span>
            <div className="market-buttons">
              <OddsButton match={match} selection="over25" value={markets.totals.over} label="Over 2.5" marketLabel="Total Goals 2.5" />
              <OddsButton match={match} selection="under25" value={markets.totals.under} label="Under 2.5" marketLabel="Total Goals 2.5" />
            </div>
          </div>
          <div className="market-group">
            <span className="market-group-title">Both Teams To Score</span>
            <div className="market-buttons">
              <OddsButton match={match} selection="btts_yes" value={markets.btts.yes} label="Yes" marketLabel="Both Teams To Score" />
              <OddsButton match={match} selection="btts_no" value={markets.btts.no} label="No" marketLabel="Both Teams To Score" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { SELECTION_LABELS };

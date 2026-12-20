/**
 * Early cash-out pricing for open 19X Sports tickets.
 *
 * A quote is derived from the same live model used to price the board:
 * the current win probability of every pending selection is combined, then a
 * 10% early-settlement margin is applied to the locked potential return. A
 * ticket can never cash out for more than 98% of its full potential return.
 */

import { selectionWinProbability } from "./sportsOdds.js";

const CASHOUT_FACTOR = 0.9;
const MAX_RETURN_FRACTION = 0.98;

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function field(object, snake, camel) {
  return object?.[snake] !== undefined ? object[snake] : object?.[camel];
}

export function matchSnapshotFromSelection(selection) {
  return {
    id: field(selection, "matchId", "matchId") || field(selection, "match_id", "matchId"),
    sport: selection.sport,
    status: field(selection, "matchStatus", "matchStatus"),
    minute: field(selection, "matchMinute", "matchMinute"),
    start_time: field(selection, "matchStartTime", "matchStartTime"),
    score_home: field(selection, "scoreHome", "scoreHome"),
    score_away: field(selection, "scoreAway", "scoreAway"),
    result_home: field(selection, "resultHome", "resultHome"),
    result_away: field(selection, "resultAway", "resultAway"),
    source: field(selection, "matchSource", "matchSource") || "seed",
    is_demo: field(selection, "matchIsDemo", "matchIsDemo") !== false,
    odds_home: field(selection, "oddsHome", "oddsHome"),
    odds_draw: field(selection, "oddsDraw", "oddsDraw"),
    odds_away: field(selection, "oddsAway", "oddsAway"),
    home_team: field(selection, "homeTeam", "homeTeam"),
    away_team: field(selection, "awayTeam", "awayTeam")
  };
}

export function quoteCashout(bet, selections) {
  const status = bet?.status;
  if (status !== "open") {
    return { available: false, value: 0, reason: "This bet is already settled." };
  }
  if (!Array.isArray(selections) || selections.length === 0) {
    return { available: false, value: 0, reason: "No open selections are available for cash out." };
  }
  const potentialReturn = Number(bet.potential_return ?? bet.potentialReturn ?? 0);
  if (!Number.isFinite(potentialReturn) || potentialReturn <= 0) {
    return { available: false, value: 0, reason: "Cash out is unavailable for this ticket." };
  }
  let combinedProbability = 1;
  for (const selection of selections) {
    const match = matchSnapshotFromSelection(selection);
    if (match.source === "espn") {
      return { available: false, value: 0, reason: "Cash out is not available for information-only live feed events." };
    }
    if (match.status === "finished" || match.status === "suspended") {
      return { available: false, value: 0, reason: match.status === "finished" ? "Settlement is being processed." : "Cash out is paused while the market is suspended." };
    }
    const selectionCode = selection.selection;
    const probability = selectionWinProbability(match, selectionCode);
    if (probability === null || !Number.isFinite(probability)) {
      return { available: false, value: 0, reason: "No cash-out offer is available for this selection." };
    }
    combinedProbability *= Math.max(0.0001, probability);
  }
  combinedProbability = Math.min(0.995, Math.max(0.000001, combinedProbability));
  const value = round2(Math.min(potentialReturn * MAX_RETURN_FRACTION, potentialReturn * combinedProbability * CASHOUT_FACTOR));
  if (!Number.isFinite(value) || value < 1) {
    return { available: false, value: 0, reason: "No cash-out offer for this position right now." };
  }
  return {
    available: true,
    value,
    potentialReturn: round2(potentialReturn),
    probability: round2(combinedProbability)
  };
}

import type { Match, MatchSelectionCode } from "../types";

export const SELECTION_CODES: MatchSelectionCode[] = [
  "home", "draw", "away", "1x", "12", "x2", "over25", "under25", "btts_yes", "btts_no"
];

export const SELECTION_LABELS: Record<MatchSelectionCode, string> = {
  home: "Home",
  draw: "Draw",
  away: "Away",
  "1x": "Home or Draw",
  "12": "Home or Away",
  x2: "Draw or Away",
  over25: "Over 2.5 Goals",
  under25: "Under 2.5 Goals",
  btts_yes: "Both Teams to Score - Yes",
  btts_no: "Both Teams to Score - No"
};

export const SELECTION_SHORT: Record<MatchSelectionCode, string> = {
  home: "1",
  draw: "X",
  away: "2",
  "1x": "1X",
  "12": "12",
  x2: "X2",
  over25: "O 2.5",
  under25: "U 2.5",
  btts_yes: "BTTS Y",
  btts_no: "BTTS N"
};

export const SELECTION_MARKET: Record<MatchSelectionCode, string> = {
  home: "1X2",
  draw: "1X2",
  away: "1X2",
  "1x": "Double Chance",
  "12": "Double Chance",
  x2: "Double Chance",
  over25: "Total Goals 2.5",
  under25: "Total Goals 2.5",
  btts_yes: "Both Teams To Score",
  btts_no: "Both Teams To Score"
};

export function isMatchSelectionCode(value: unknown): value is MatchSelectionCode {
  return typeof value === "string" && (SELECTION_CODES as string[]).includes(value);
}

export function selectionDisplayName(selection: MatchSelectionCode, matchLabel: string) {
  const [home, away] = matchLabel.split(" vs ");
  if (selection === "home") return home || "Home";
  if (selection === "away") return away || "Away";
  if (selection === "draw") return "Draw";
  return SELECTION_LABELS[selection];
}

export function oddsForSelection(match: Match, selection: MatchSelectionCode): number | null {
  if (selection === "home") return match.odds.home;
  if (selection === "draw") return match.odds.draw;
  if (selection === "away") return match.odds.away;
  const markets = match.markets;
  if (!markets) return null;
  if (selection === "1x") return markets.doubleChance["1x"];
  if (selection === "12") return markets.doubleChance["12"];
  if (selection === "x2") return markets.doubleChance.x2;
  if (selection === "over25") return markets.totals.over;
  if (selection === "under25") return markets.totals.under;
  if (selection === "btts_yes") return markets.btts.yes;
  return markets.btts.no;
}

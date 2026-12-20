import type { Match, MatchSelectionCode } from "../types";

export const SELECTION_CODES: MatchSelectionCode[] = [
  "home", "draw", "away", "1x", "12", "x2", "dnb_home", "dnb_away",
  "over15", "under15", "over25", "under25", "over35", "under35",
  "btts_yes", "btts_no", "odd", "even",
  "home_over15", "home_under15", "away_over15", "away_under15",
  "cs_0_0", "cs_1_0", "cs_2_0", "cs_2_1", "cs_3_0", "cs_3_1", "cs_3_2",
  "cs_0_1", "cs_0_2", "cs_1_2", "cs_0_3", "cs_1_3", "cs_2_2", "cs_3_3", "cs_other",
  "total_over", "total_under"
];

export const SELECTION_LABELS: Record<MatchSelectionCode, string> = {
  home: "Home",
  draw: "Draw",
  away: "Away",
  "1x": "Home or Draw",
  "12": "Home or Away",
  x2: "Draw or Away",
  dnb_home: "Home (Draw No Bet)",
  dnb_away: "Away (Draw No Bet)",
  over15: "Over 1.5 Goals",
  under15: "Under 1.5 Goals",
  over25: "Over 2.5 Goals",
  under25: "Under 2.5 Goals",
  over35: "Over 3.5 Goals",
  under35: "Under 3.5 Goals",
  btts_yes: "Both Teams to Score - Yes",
  btts_no: "Both Teams to Score - No",
  odd: "Odd Total Goals",
  even: "Even Total Goals",
  home_over15: "Home Team Over 1.5 Goals",
  home_under15: "Home Team Under 1.5 Goals",
  away_over15: "Away Team Over 1.5 Goals",
  away_under15: "Away Team Under 1.5 Goals",
  cs_0_0: "Correct Score 0-0",
  cs_1_0: "Correct Score 1-0",
  cs_2_0: "Correct Score 2-0",
  cs_2_1: "Correct Score 2-1",
  cs_3_0: "Correct Score 3-0",
  cs_3_1: "Correct Score 3-1",
  cs_3_2: "Correct Score 3-2",
  cs_0_1: "Correct Score 0-1",
  cs_0_2: "Correct Score 0-2",
  cs_1_2: "Correct Score 1-2",
  cs_0_3: "Correct Score 0-3",
  cs_1_3: "Correct Score 1-3",
  cs_2_2: "Correct Score 2-2",
  cs_3_3: "Correct Score 3-3",
  cs_other: "Correct Score - Any other score",
  total_over: "Total Over",
  total_under: "Total Under"
};

export const SELECTION_SHORT: Record<MatchSelectionCode, string> = {
  home: "1",
  draw: "X",
  away: "2",
  "1x": "1X",
  "12": "12",
  x2: "X2",
  dnb_home: "Home DNB",
  dnb_away: "Away DNB",
  over15: "O 1.5",
  under15: "U 1.5",
  over25: "O 2.5",
  under25: "U 2.5",
  over35: "O 3.5",
  under35: "U 3.5",
  btts_yes: "BTTS Yes",
  btts_no: "BTTS No",
  odd: "Odd",
  even: "Even",
  home_over15: "Home O 1.5",
  home_under15: "Home U 1.5",
  away_over15: "Away O 1.5",
  away_under15: "Away U 1.5",
  cs_0_0: "0-0",
  cs_1_0: "1-0",
  cs_2_0: "2-0",
  cs_2_1: "2-1",
  cs_3_0: "3-0",
  cs_3_1: "3-1",
  cs_3_2: "3-2",
  cs_0_1: "0-1",
  cs_0_2: "0-2",
  cs_1_2: "1-2",
  cs_0_3: "0-3",
  cs_1_3: "1-3",
  cs_2_2: "2-2",
  cs_3_3: "3-3",
  cs_other: "Other",
  total_over: "Over",
  total_under: "Under"
};

export const SELECTION_MARKET: Record<MatchSelectionCode, string> = {
  home: "1X2",
  draw: "1X2",
  away: "1X2",
  "1x": "Double Chance",
  "12": "Double Chance",
  x2: "Double Chance",
  dnb_home: "Draw No Bet",
  dnb_away: "Draw No Bet",
  over15: "Total Goals 1.5",
  under15: "Total Goals 1.5",
  over25: "Total Goals 2.5",
  under25: "Total Goals 2.5",
  over35: "Total Goals 3.5",
  under35: "Total Goals 3.5",
  btts_yes: "Both Teams To Score",
  btts_no: "Both Teams To Score",
  odd: "Total Goals Odd/Even",
  even: "Total Goals Odd/Even",
  home_over15: "Team Total Goals 1.5",
  home_under15: "Team Total Goals 1.5",
  away_over15: "Team Total Goals 1.5",
  away_under15: "Team Total Goals 1.5",
  cs_0_0: "Correct Score",
  cs_1_0: "Correct Score",
  cs_2_0: "Correct Score",
  cs_2_1: "Correct Score",
  cs_3_0: "Correct Score",
  cs_3_1: "Correct Score",
  cs_3_2: "Correct Score",
  cs_0_1: "Correct Score",
  cs_0_2: "Correct Score",
  cs_1_2: "Correct Score",
  cs_0_3: "Correct Score",
  cs_1_3: "Correct Score",
  cs_2_2: "Correct Score",
  cs_3_3: "Correct Score",
  cs_other: "Correct Score",
  total_over: "Total",
  total_under: "Total"
};

export function isMatchSelectionCode(value: unknown): value is MatchSelectionCode {
  return typeof value === "string" && (SELECTION_CODES as string[]).includes(value);
}

export function selectionDisplayName(selection: MatchSelectionCode, matchLabel: string) {
  const [home, away] = matchLabel.split(" vs ");
  if (selection === "home") return home || "Home";
  if (selection === "away") return away || "Away";
  if (selection === "draw") return "Draw";
  return SELECTION_LABELS[selection] || selection;
}

export function oddsForSelection(match: Match, selection: MatchSelectionCode): number | null {
  const group = match.markets?.groups?.find((item) => item.selections.some((candidate) => candidate.selection === selection));
  if (group) {
    const entry = group.selections.find((candidate) => candidate.selection === selection);
    return entry ? entry.odds : null;
  }
  if (selection === "home") return match.odds.home;
  if (selection === "draw") return match.odds.draw;
  if (selection === "away") return match.odds.away;
  return null;
}

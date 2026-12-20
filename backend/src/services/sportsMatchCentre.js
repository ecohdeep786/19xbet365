/**
 * 19X Sports match centre: deterministic 19X tracker, timeline and stats for
 * house events. Real ESPN feed matches use liveFeed.js and never come here.
 * Values are generated from the fixture id/score only to visualise the house
 * simulation; they are never presented as official real-world statistics.
 */

import { liveClock, liveElapsedFraction, settlementDurationMinutes } from "./sportsOdds.js";

const VENUES = [
  "19X Arena · Mumbai",
  "19X Sports Studio · Delhi",
  "19X Coliseum · Bengaluru",
  "19X Park · Hyderabad",
  "19X Indoor Stadium · Pune",
  "19X Racecourse · Chennai"
];

const SHORT_LABELS = {
  football: ["Possession %", "Shots", "Shots on target", "Corners", "Fouls"],
  basketball: ["Field goal %", "Rebounds", "Assists", "Turnovers"],
  cricket: ["Boundaries", "Sixes", "Wickets lost", "Dot balls"],
  tennis: ["Aces", "Double faults", "Break points won", "First serve %"],
  "table-tennis": ["Winners", "Unforced errors", "Longest rally", "Points won %"],
  badminton: ["Smash winners", "Net errors", "Longest rally", "Points won %"],
  volleyball: ["Spikes won", "Blocks", "Service aces", "Errors"],
  esports: ["Objectives", "Team fights won", "Towers", "Gold share %"],
  mma: ["Significant strikes", "Takedowns", "Control time %", "Knockdowns"],
  baseball: ["Hits", "Home runs", "Strikeouts", "Walks"],
  "ice-hockey": ["Shots", "Face-off wins %", "Power plays", "Penalty minutes"],
  kabaddi: ["Raid points", "Tackle points", "Super tackles", "Bonus points"],
  "horse-racing": ["Pace", "Position changes", "Strong finish", "Consistency"]
};

function seedHash(value) {
  let hash = 2166136261;
  for (const char of String(value || "19x")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function rand(seed, offset, min, max) {
  const value = seedHash(`${seed}:${offset}`);
  return min + (value % (max - min + 1));
}

function parseNum(value, fallback = 0) {
  if (value === null || value === undefined) return fallback;
  const match = String(value).match(/-?\d+/);
  return match ? Number(match[0]) : fallback;
}

function parseRuns(score, result, fallback) {
  if (result !== null && result !== undefined) return Number(result);
  const parsed = parseNum(score, fallback);
  return parsed;
}

function parseScorePair(row, sport) {
  const finished = row.status === "finished";
  const home = finished ? parseNum(row.result_home, 0) : parseRuns(row.score_home, row.result_home, 0);
  const away = finished ? parseNum(row.result_away, 0) : parseRuns(row.score_away, row.result_away, 0);
  if (sport === "horse-racing") {
    return {
      home: finished ? parseNum(row.result_home, 1) : parseNum(row.score_home, 1),
      away: finished ? parseNum(row.result_away, 2) : parseNum(row.score_away, 2)
    };
  }
  return { home, away };
}

function scoreText(row, sport, home, away) {
  if (row.status === "finished") return `${row.result_home ?? home}–${row.result_away ?? away}`;
  if (row.score_home || row.score_away) return `${row.score_home ?? home}–${row.score_away ?? away}`;
  return `${home}–${away}`;
}

function statValues(sport, seed, homeScore, awayScore, progress) {
  const scale = (value) => Math.max(0, Math.round(value * progress));
  switch (sport) {
    case "football": {
      const possession = clampPercent(48 + ((seed % 11) - 5) + (homeScore - awayScore) * 2);
      return [
        [`${possession}%`, `${100 - possession}%`],
        [String(scale(6 + (seed % 6))), String(scale(5 + ((seed >>> 3) % 6)))],
        [String(scale(3 + (seed % 4))), String(scale(2 + ((seed >>> 4) % 4)))],
        [String(scale(3 + ((seed >>> 5) % 5))), String(scale(2 + ((seed >>> 6) % 5)))],
        [String(scale(6 + ((seed >>> 7) % 7))), String(scale(7 + ((seed >>> 8) % 7)))]
      ];
    }
    case "basketball": {
      return [
        [`${44 + (seed % 12) + Math.min(8, Math.max(-6, homeScore - awayScore))}%`, `${44 + ((seed >>> 3) % 12)}%`],
        [String(scale(24 + (seed % 12))), String(scale(22 + ((seed >>> 2) % 12)))],
        [String(scale(13 + (seed % 8))), String(scale(12 + ((seed >>> 3) % 8)))],
        [String(scale(6 + (seed % 6))), String(scale(7 + ((seed >>> 3) % 6)))]
      ];
    }
    case "cricket": {
      const rrHome = (homeScore / 20 + 0.15 * (seed % 5)).toFixed(2);
      const rrAway = (awayScore / 20 + 0.12 * ((seed >>> 3) % 5)).toFixed(2);
      return [
        [String(scale(6 + (seed % 8))), String(scale(5 + ((seed >>> 3) % 8)))],
        [String(scale(1 + (seed % 4))), String(scale(1 + ((seed >>> 3) % 4)))],
        [String(20 - (seed % 8)), String(20 - ((seed >>> 3) % 8))],
        [String(scale(20 + (seed % 18))), String(scale(18 + ((seed >>> 4) % 18)))]
      ].map((row, index) => index === 0 ? [`${rrHome} RPO`, `${rrAway} RPO`] : row);
    }
    case "tennis":
    case "table-tennis":
    case "badminton":
    case "volleyball": {
      return [
        [String(scale(2 + (seed % 8))), String(scale(1 + ((seed >>> 3) % 8)))],
        [String(scale(1 + (seed % 4))), String(scale(1 + ((seed >>> 3) % 4)))],
        [`${scale(2 + (seed % 4))}/${scale(3 + (seed % 4))}`, `${scale(2 + ((seed >>> 3) % 4))}/${scale(3 + ((seed >>> 3) % 4))}`],
        [`${45 + (seed % 11)}%`, `${45 + ((seed >>> 3) % 11)}%`]
      ];
    }
    case "esports": {
      return [
        [String(scale(3 + (seed % 6))), String(scale(3 + ((seed >>> 3) % 6)))],
        [String(scale(4 + (seed % 8))), String(scale(4 + ((seed >>> 3) % 8)))],
        [String(scale(2 + (seed % 7))), String(scale(2 + ((seed >>> 3) % 7)))],
        [`${48 + (seed % 7)}%`, `${48 + ((seed >>> 3) % 7)}%`]
      ];
    }
    case "kabaddi": {
      return [
        [String(Math.round(homeScore * (0.42 + (seed % 9) * 0.01))), String(Math.round(awayScore * (0.4 + ((seed >>> 3) % 9) * 0.01)))],
        [String(Math.round(homeScore * (0.28 + (seed % 7) * 0.01))), String(Math.round(awayScore * (0.27 + ((seed >>> 3) % 7) * 0.01)))],
        [String(seed % 3), String((seed >>> 3) % 3)],
        [String(3 + (seed % 5)), String(3 + ((seed >>> 3) % 5))]
      ];
    }
    default: {
      const labels = SHORT_LABELS[sport] || ["Attack", "Accuracy", "Control", "Discipline"];
      return labels.map((_, index) => [
        String(scale(4 + ((seed + index * 17) % 12))),
        String(scale(4 + (((seed >>> 2) + index * 13) % 12)))
      ]);
    }
  }
}

function clampPercent(value) {
  return Math.max(35, Math.min(65, Math.round(value)));
}

export function buildMatchCentre(row) {
  const sport = String(row.sport || "football");
  const seed = seedHash(row.id);
  const duration = settlementDurationMinutes();
  const progress = row.status === "finished" ? 1 : row.status === "live" ? Math.max(0.05, liveElapsedFraction(row)) : 0;
  const { home: homeScore, away: awayScore } = parseScorePair(row, sport);
  const progressMinutes = Math.max(1, Math.round(progress * (sport === "football" ? 90 : duration)));
  const homeTeam = row.home_team;
  const awayTeam = row.away_team;
  const labels = SHORT_LABELS[sport] || ["Attack", "Accuracy", "Control", "Discipline"];
  const values = statValues(sport, seed, homeScore, awayScore, Math.max(progress, 0.2));
  const stats = labels.map((label, index) => ({
    label,
    home: values[index]?.[0] ?? "0",
    away: values[index]?.[1] ?? "0"
  }));

  const form = ["W", "D", "L"].map((_, index) => ({
    home: ["W", "W", "D", "L", "W"][(seed + index) % 5],
    away: ["D", "W", "L", "W", "L"][((seed >>> 3) + index) % 5]
  }));

  const timeline = [];
  if (row.status !== "upcoming") {
    timeline.push({ minute: "0'", type: "start", side: "neutral", text: `${homeTeam} vs ${awayTeam} — 19X Sports event underway` });
    if ((sport === "football" || sport === "ice-hockey") && homeScore + awayScore > 0) {
      const totalGoals = Math.min(homeScore + awayScore, 14);
      const goalEvents = [];
      for (let index = 0; index < homeScore && goalEvents.length < totalGoals; index += 1) {
        const minute = 2 + Math.round(((seed + index * 37) % 89) * (progressMinutes / 90));
        goalEvents.push({ minute: Math.min(progressMinutes, Math.max(1, minute)), side: "home", team: homeTeam });
      }
      for (let index = 0; index < awayScore && goalEvents.length < totalGoals; index += 1) {
        const minute = 3 + Math.round(((seed + (index + 5) * 53) % 88) * (progressMinutes / 90));
        goalEvents.push({ minute: Math.min(progressMinutes, Math.max(1, minute)), side: "away", team: awayTeam });
      }
      goalEvents.sort((a, b) => a.minute - b.minute);
      let runningHome = 0;
      let runningAway = 0;
      for (const event of goalEvents) {
        if (event.side === "home") runningHome += 1; else runningAway += 1;
        timeline.push({
          minute: `${event.minute}'`,
          type: "goal",
          side: event.side,
          text: `Goal — ${event.team} (${runningHome}–${runningAway})`
        });
      }
    } else {
      const checkpoints = sport === "cricket" ? 4 : 3;
      for (let index = 1; index <= checkpoints; index += 1) {
        const fraction = Math.min(progress, index / checkpoints);
        const minute = Math.round(progressMinutes * (index / checkpoints));
        const partialHome = Math.round(homeScore * fraction);
        const partialAway = Math.round(awayScore * fraction);
        timeline.push({
          minute: `${Math.max(1, minute)}'`,
          type: "update",
          side: "neutral",
          text: `${minute <= 45 ? "Live" : "Update"} — ${homeTeam} ${partialHome}–${partialAway} ${awayTeam}`
        });
      }
    }
    if (row.status === "finished") {
      timeline.push({
        minute: "FT",
        type: "final",
        side: "neutral",
        text: `Full time — ${homeTeam} ${scoreText(row, sport, homeScore, awayScore)} ${awayTeam}`
      });
    } else if (row.status === "live") {
      timeline.push({
        minute: liveClock(row) || "LIVE",
        type: "live",
        side: "neutral",
        text: `Live now — ${homeTeam} ${scoreText(row, sport, homeScore, awayScore)} ${awayTeam}`
      });
    }
  }

  return {
    trackerLabel: "19X Sports live tracker",
    venue: VENUES[seed % VENUES.length],
    round: `${row.league} · 19X Sports`,
    progress: Math.round(progress * 100),
    clock: row.status === "live" ? liveClock(row) : row.status === "finished" ? "Full time" : null,
    stats,
    form,
    headToHead: {
      homeWins: 2 + (seed % 4),
      draws: 1 + ((seed >>> 2) % 3),
      awayWins: 2 + ((seed >>> 4) % 4)
    },
    timeline
  };
}

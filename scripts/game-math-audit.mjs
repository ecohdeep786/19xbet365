/**
 * Engine audit: checks every calibrated game definition is reachable from the
 * catalogue, settles through playInstant, publishes RTP/max-win metadata that
 * matches its rules, and produces real win/loss variation. Run with the API
 * stopped or running; this script talks to the engine module directly.
 */
import { readFileSync } from "node:fs";
import { playInstant } from "../backend/src/services/gameEngine.js";

const rules = JSON.parse(readFileSync(new URL("../shared/game-rules.json", import.meta.url), "utf8"));
const catalog = JSON.parse(readFileSync(new URL("../shared/catalog.json", import.meta.url), "utf8"));
const dedicated = new Set(["crash-orbit", "airball-crash", "mines-vault", "plinko-drop", "dice-roll", "coin-flip", "hi-lo", "lucky-ten", "blackjack-azure", "video-poker-deluxe", "andar-bahar", "teen-patti", "dragon-tiger", "seven-up-down"]);
const failures = [];
const rows = [];

function paramsFor(id, definition) {
  if (definition.engine === "keno") return { picks: [1, 2, 3] };
  if (definition.engine === "toto") return { picks: Array(definition.rules.fixtures.length).fill(0) };
  if (definition.engine === "lotto") return { picks: [1, 2, 3, 4, 5, 6] };
  if (definition.engine === "virtual" && definition.rules.kind === "match") return { fixture: 0, bet: definition.rules.markets[0] };
  return {};
}

for (const [id, definition] of Object.entries(rules)) {
  const catalogGame = catalog.games.find((game) => game.id === id);
  if (!catalogGame) failures.push(`${id}: missing from catalogue`);
  if (!catalogGame?.playable) failures.push(`${id}: not marked playable in catalogue`);
  if (!Number.isFinite(definition.rtp) || definition.rtp <= 0 || definition.rtp >= 100) failures.push(`${id}: invalid RTP ${definition.rtp}`);
  if (!definition.maxWin) failures.push(`${id}: missing maxWin`);
  if (catalogGame && Math.abs(Number(catalogGame.rtp) - definition.rtp) > 0.011) failures.push(`${id}: catalogue RTP ${catalogGame.rtp} != rules RTP ${definition.rtp}`);
  if (catalogGame && catalogGame.maxWin !== definition.maxWin) failures.push(`${id}: catalogue maxWin ${catalogGame.maxWin} != rules maxWin ${definition.maxWin}`);

  const params = paramsFor(id, definition);
  const rounds = 80;
  let wins = 0;
  let multiplierSum = 0;
  const values = new Set();
  for (let i = 0; i < rounds; i += 1) {
    try {
      const result = playInstant(id, 10, params);
      if (!Number.isFinite(result.multiplier) || result.multiplier < 0) failures.push(`${id}: invalid multiplier ${result.multiplier}`);
      if (!result.outcome || typeof result.outcome !== "object") failures.push(`${id}: missing outcome`);
      if (!result.summary) failures.push(`${id}: missing summary`);
      const push = Boolean(result.outcome?.push);
      if (!push && Boolean(result.win) !== result.multiplier > 0) failures.push(`${id}: win flag disagrees with multiplier`);
      if (push && result.multiplier !== 1) failures.push(`${id}: push must return the stake`);
      if (result.win) wins += 1;
      multiplierSum += result.multiplier;
      values.add(result.multiplier);
    } catch (error) {
      failures.push(`${id}: threw ${error.message}`);
      break;
    }
  }
  rows.push({ id, engine: definition.engine, rtp: definition.rtp, maxWin: definition.maxWin, samples: rounds, wins, averageMultiplier: Math.round((multiplierSum / rounds) * 1000) / 1000, distinctOutcomes: values.size });
}

const catalogPlayable = catalog.games.filter((game) => game.playable);
const uncovered = catalogPlayable.filter((game) => !rules[game.id] && !dedicated.has(game.id)).map((game) => game.id);
if (uncovered.length) failures.push(`uncovered playable games: ${uncovered.join(", ")}`);
if (Object.keys(rules).length + dedicated.size !== catalogPlayable.length) {
  failures.push(`coverage mismatch: ${Object.keys(rules).length} rules + ${dedicated.size} dedicated != ${catalogPlayable.length} playable`);
}
const noVariation = rows.filter((row) => row.distinctOutcomes < 2).map((row) => row.id);
if (noVariation.length) failures.push(`no outcome variation in sample: ${noVariation.join(", ")}`);

console.log(JSON.stringify({
  definitions: Object.keys(rules).length,
  dedicated: dedicated.size,
  playableCatalogue: catalogPlayable.length,
  engines: [...new Set(Object.values(rules).map((definition) => definition.engine))].sort(),
  rows,
  failures,
  pass: failures.length === 0
}, null, 2));
if (failures.length) process.exitCode = 1;

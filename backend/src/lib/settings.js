import { query } from "../db.js";

export async function getPlatformSettings(keys, runner = null) {
  if (!Array.isArray(keys) || keys.length === 0) return {};
  const exec = runner ? runner.query.bind(runner) : query;
  const result = await exec("SELECT key, value FROM platform_settings WHERE key = ANY($1::text[])", [keys]);
  return Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
}

export async function getAllPlatformSettings(runner = null) {
  const exec = runner ? runner.query.bind(runner) : query;
  const result = await exec("SELECT key, value FROM platform_settings ORDER BY key");
  return Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
}

export function settingBool(value, fallback = false) {
  if (value === true || value === "true" || value === 1 || value === "1") return true;
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

export function settingNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const DEFAULT_MAX_GAME_STAKE = 5000;
export const MIN_GAME_STAKE = 5;

export async function getMaxGameStake(runner = null) {
  const settings = await getPlatformSettings(["maxGameStake"], runner);
  const value = settingNumber(settings.maxGameStake, DEFAULT_MAX_GAME_STAKE);
  return value >= MIN_GAME_STAKE ? value : DEFAULT_MAX_GAME_STAKE;
}

export async function isMaintenanceMode() {
  const settings = await getPlatformSettings(["maintenanceMode"]);
  return settingBool(settings.maintenanceMode, false);
}

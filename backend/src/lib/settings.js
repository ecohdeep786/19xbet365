import { query } from "../db.js";

export async function getPlatformSettings(keys, runner = null) {
  if (!Array.isArray(keys) || keys.length === 0) return {};
  const exec = runner ? runner.query.bind(runner) : query;
  const result = await exec("SELECT key, value FROM platform_settings WHERE key = ANY($1::text[])", [keys]);
  return Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
}

const SETTINGS_CACHE_TTL_MS = 1500;
let settingsCache = null;
let settingsCacheAt = 0;
let settingsPending = null;

/** Drop the short-lived settings cache immediately after an admin update. */
export function invalidatePlatformSettingsCache() {
  settingsCache = null;
  settingsCacheAt = 0;
  settingsPending = null;
}

export async function getAllPlatformSettings(runner = null) {
  if (runner) {
    const result = await runner.query("SELECT key, value FROM platform_settings ORDER BY key");
    return Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
  }
  const now = Date.now();
  if (settingsCache && now - settingsCacheAt < SETTINGS_CACHE_TTL_MS) return settingsCache;
  if (settingsPending) return settingsPending;
  settingsPending = query("SELECT key, value FROM platform_settings ORDER BY key")
    .then((result) => {
      const value = Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
      settingsCache = value;
      settingsCacheAt = Date.now();
      return value;
    })
    .finally(() => { settingsPending = null; });
  return settingsPending;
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

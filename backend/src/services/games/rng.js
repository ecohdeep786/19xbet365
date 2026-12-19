import { randomFloat, randomInt } from "../../lib/crypto.js";

/** Cryptographically secure RNG used by all production game engines. */
export const cryptoRng = {
  float: () => randomFloat(),
  int: (min, max) => randomInt(min, max)
};

/**
 * Deterministic PRNG for calibration and mathematical audits only. Never used
 * by the live API; production outcomes always use cryptoRng.
 */
export function seededRng(seed = 1) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    float: next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1))
  };
}

export function pickWeightedIndex(weights, rng) {
  let total = 0;
  for (const weight of weights) total += weight;
  let roll = rng.float() * total;
  for (let index = 0; index < weights.length; index += 1) {
    roll -= weights[index];
    if (roll < 0) return index;
  }
  return weights.length - 1;
}

export function shuffleWithRng(values, rng) {
  const list = [...values];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = rng.int(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function round3(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
}

export function round4(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

/**
 * Deterministic seeded PRNG (Mulberry32) and pure hash helpers.
 * Guarantees bit-identical procedural silhouettes, mist, particles, and kinematics
 * across sequential playback and arbitrary timeline seek(t) calls.
 */

/**
 * FNV-1a 32-bit string hash for converting readable string seeds into uint32.
 */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Mix up to three integer coordinates into a deterministic 32-bit hash.
 */
export function hashCoords(x: number, y = 0, z = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (y | 0), 0x165667b1);
  h = Math.imul(h ^ (z | 0), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * Creates a deterministic Mulberry32 generator returning floats in [0, 1).
 */
export function createRng(seed: number | string): () => number {
  let state = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
  if (state === 0) {
    state = 0x6d2b79f5;
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stateless deterministic float in [0, 1) for a seed and integer index.
 */
export function hashFloat(seed: number | string, index: number): number {
  const base = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
  const h = hashCoords(base, index, 0x517cc1b7);
  return h / 4294967296;
}

/**
 * Deterministic float in [min, max).
 */
export function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

/**
 * Deterministic integer in [min, max] inclusive.
 */
export function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(min + rng() * (max - min + 1));
}

/**
 * Smooth 1D value noise in [0, 1] for deterministic procedural profiles and sway.
 */
export function valueNoise1D(x: number, seed = 1337): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hashCoords(i, seed) / 4294967295;
  const b = hashCoords(i + 1, seed) / 4294967295;
  return a + (b - a) * u;
}

/**
 * Deterministic 1D fractional Brownian motion in [0, 1].
 */
export function fbm1D(x: number, octaves = 4, seed = 1337): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    value += amp * valueNoise1D(x * freq, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0 ? value / norm : 0;
}

/**
 * Seeded, stateless randomness. `exo(seed, stream, ...keys)` returns the same value for the same
 * inputs regardless of call order — so parallel timelines share identical exogenous conditions
 * (supplier disruptions, lead arrivals, competitor moves) and only founder decisions differ.
 */
function hashStr(h: number, s: string): number {
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mix(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function exo(seed: number, stream: string, ...keys: (string | number)[]): number {
  let h = hashStr(0x811c9dc5 ^ seed, stream);
  for (const k of keys) h = hashStr(mix(h), String(k));
  return mix(h) / 4294967296;
}

export const exoInt = (seed: number, stream: string, min: number, max: number, ...keys: (string | number)[]) =>
  min + Math.floor(exo(seed, stream, ...keys) * (max - min + 1));

export function exoPick<T>(seed: number, stream: string, arr: readonly T[], ...keys: (string | number)[]): T {
  return arr[Math.floor(exo(seed, stream, ...keys) * arr.length)];
}

/** Approximately normal(0,1) via sum of uniforms (deterministic). */
export function exoNormal(seed: number, stream: string, ...keys: (string | number)[]): number {
  let s = 0;
  for (let i = 0; i < 6; i++) s += exo(seed, stream, ...keys, `n${i}`);
  return (s - 3) / Math.sqrt(0.5);
}

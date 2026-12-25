/**
 * Deterministischer 2D-Value-Noise für die v2-Weltgenerierung (Prototyp, Leitfaden §7.1).
 *
 * Reine Funktionen von (x, y, seed) — kein Zustand, keine Bibliotheksimporte,
 * kein three/phaser. Gleicher Seed + gleiche Weltposition → bitidentischer Wert.
 * Chunkgrenzen sind nahtlos, weil überall in Weltkoordinaten gesampelt wird.
 */

/** 32-Bit-Hash aus zwei Gitterindizes + Seed → [0, 1). */
export function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Value-Noise an Weltposition (x, y) — Skala 1 = 1 m Gitter. */
export function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = smooth(fx);
  const v = smooth(fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/** Fraktales Rauschen (Oktaven mit 2× Frequenz, 0.5× Amplitude) → [0, 1). */
export function fbm(x: number, y: number, seed: number, octaves: number): number {
  // Grenzfall: octaves <= 0 würde durch norm = 0 → NaN führen; deterministisch
  // auf eine Oktave klemmen (Wert = valueNoise der Basisfrequenz).
  const oct = Math.max(1, octaves | 0);
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fy = y;
  let s = seed | 0;
  for (let i = 0; i < oct; i++) {
    sum += valueNoise(fx, fy, s) * amp;
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
    s = Math.imul(s, 0x85ebca6b) | 1;
  }
  return sum / norm;
}

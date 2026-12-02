/**
 * Lane m11-render3d-lichtband-warp-stetig — Vertrag fuer den Boden-Band-Warp.
 *
 * Befund der Vorgaenger-Lane (docs/lanes/m11-render3d-bodenband-bruch-r2.md, K1):
 * der Ring-Bruch der Boden-Lichtbaender kam aus dem 0,33-m-Zelljitter
 * `lfToonHash(floor(world.xz * 3.0))` im `lfToonPool`-Warp (lights.ts). Der Fix
 * ersetzt ihn durch eine STETIGE zweite Noise-Oktave bei gleicher Amplitude.
 *
 * Der Test pinnt drei Dinge:
 *   (a) die gepatchte GLSL-Quelle enthaelt KEINEN `lfToonHash(floor(...))`-Term
 *       mehr im Warp (keine Zellkanten, keine Treppen-Isophoten);
 *   (b) die Warp-Funktion ist stetig: max. Sprung je 3-cm-Gitterschritt und
 *       max. zweite Differenz bleiben unter den gepinnten Schranken;
 *   (c) Band-Stufen (lfToonBand3 0.05/0.20/0.42) und Gain (2.45) sind unveraendert.
 */
import { describe, it, expect } from "vitest";
import {
  TOON_BAND_LEVELS,
  TOON_BAND_THRESHOLDS,
  TOON_POOL_GAIN,
  TOON_POOL_TINT_GAIN,
} from "../src/render3d/materials";
import { patchTerrainBandsSource } from "../src/render3d/lights";

/** Synthetischer TERRAIN_FRAG mit genau den vier Ankern aus worldfield.ts. */
const TERRAIN_SRC = `
uniform vec3 uLanternPos;
const float LANTERN_MULT = 2.10;
float lanternTerm(vec3 world) {
  float rho = length(world.xz);
  return 1.0 - rho;
}
vec3 terrainLit(vec3 albedo, vec3 world, vec3 n) {
  float d = 0.5; float mid = 0.5; float low = 0.3;
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? mid : low);
  float lant = lanternTerm(world);
  float light = ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE));
  vec3 warm = mix(vec3(0.1), vec3(0.9), clamp(lant * 1.4, 0.0, 1.0));
  return albedo * light * warm;
}
void main() { gl_FragColor = vec4(terrainLit(vec3(1.0), vec3(0.0), vec3(0.0, 1.0, 0.0)), 1.0); }
`;

const patched = patchTerrainBandsSource(TERRAIN_SRC);
if (patched === null) throw new Error("patchTerrainBandsSource lieferte null — Anker-Drift");

/** Warp-Zeile aus der gepatchten GLSL-Quelle lesen (Single Source of Truth). */
function warpExpr(src: string): string {
  const m = /float warp =([\s\S]*?);/.exec(src);
  if (!m) throw new Error("float warp = ...; nicht im gepatchten Shader gefunden");
  return m[1];
}

const WARP = warpExpr(patched);
const WARP_SQUASHED = WARP.replace(/\s+/g, " ").trim();

// --- GLSL-Transkription (identisch zu lfToonHash/lfToonNoise im Shader) -----
const fract = (x: number) => x - Math.floor(x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return mix(
    mix(hash(ix, iy), hash(ix + 1, iy), fx),
    mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx),
    fy,
  );
}

/** Uebersetzt die erlaubten vec2-Formen der Warp-Zeile in JS. */
function translate(expr: string): string {
  let out = "";
  let i = 0;
  while (i < expr.length) {
    const m = /lfToon(Noise|Hash)\s*\(/.exec(expr.slice(i));
    if (!m) { out += expr.slice(i); break; }
    out += expr.slice(i, i + m.index);
    const open = i + m.index + m[0].length - 1;
    let depth = 0, close = -1;
    for (let j = open; j < expr.length; j++) {
      if (expr[j] === "(") depth++;
      else if (expr[j] === ")") { depth--; if (depth === 0) { close = j; break; } }
    }
    if (close < 0) throw new Error("Klammer nicht geschlossen in Warp-Zeile");
    const arg = expr.slice(open + 1, close).trim();
    let t: string;
    const mh = arg.match(/^floor\(\s*world\.xz\s*\*\s*([0-9.]+)\s*\)$/);
    const mn2 = arg.match(/^world\.xz\s*\*\s*([0-9.]+)\s*\+\s*([0-9.]+)$/);
    const mn1 = arg.match(/^world\.xz\s*\*\s*([0-9.]+)$/);
    if (m[1] === "Hash" && mh) t = `hash(Math.floor(wx*${mh[1]}), Math.floor(wz*${mh[1]}))`;
    else if (m[1] === "Noise" && mn2) t = `noise(wx*${mn2[1]}+${mn2[2]}, wz*${mn2[1]}+${mn2[2]})`;
    else if (m[1] === "Noise" && mn1) t = `noise(wx*${mn1[1]}, wz*${mn1[1]})`;
    else throw new Error(`unbekanntes vec2-Argument in der Warp-Zeile: ${arg}`);
    out += t;
    i = close + 1;
  }
  return out;
}

// eslint-disable-next-line no-new-func
const evalWarp = new Function("wx", "wz", "noise", "hash", `return (${translate(WARP)});`) as
  (x: number, z: number, n: typeof noise, h: typeof hash) => number;
const warp = (x: number, z: number) => evalWarp(x, z, noise, hash);

describe("m11-lichtband-warp — (a) kein Hash-Zelljitter mehr", () => {
  it("Warp enthaelt keinen lfToonHash(floor(...))-Term", () => {
    expect(/lfToonHash\s*\(\s*floor\(/.test(WARP)).toBe(false);
    // Der Helpers selbst bleibt fuer lfToonNoise erhalten (keine tote Funktion).
    expect(patched).toContain("float lfToonHash(vec2 p)");
    expect(patched).toContain("float lfToonNoise(vec2 p)");
  });

  it("Warp nutzt die stetige zweite Oktave (1.7 + 13.7) bei gleicher Amplitude", () => {
    expect(WARP_SQUASHED).toContain("lfToonNoise(world.xz * 1.7 + 13.7)");
    expect(WARP_SQUASHED).toMatch(/lfToonNoise\(world\.xz \* 1\.7 \+ 13\.7\) - 0\.5\) \* 0\.30/);
    expect(WARP_SQUASHED).toMatch(/lfToonNoise\(world\.xz \* 0\.4\) - 0\.5\) \* 0\.95/);
  });
});

describe("m11-lichtband-warp — (b) Stetigkeit der Warp-Funktion", () => {
  // Gepinnte Schranken: Ist (Hash) war max Δ = 0,2833 und max |Δ²| = 0,2738
  // je 3 cm. Die stetige Form misst 0,0303 / 0,0042 — Faktor 9 bzw. 65 Luft.
  const STEP_M = 0.03;
  const HALF_M = 2.0;
  const MAX_STEP = 0.06;
  const MAX_CURV = 0.01;

  it("max |Δwarp| je 3-cm-Gitterschritt bleibt unter 0,06 (keine 0,33-m-Stufe)", () => {
    let maxStep = 0, maxCurv = 0;
    const N = Math.round((2 * HALF_M) / STEP_M);
    const grid: number[][] = [];
    for (let j = 0; j <= N; j++) {
      const z = -HALF_M + j * STEP_M;
      const row: number[] = [];
      for (let i = 0; i <= N; i++) {
        row.push(warp(-HALF_M + i * STEP_M, z));
      }
      grid.push(row);
    }
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        if (i > 0) maxStep = Math.max(maxStep, Math.abs(grid[j][i] - grid[j][i - 1]));
        if (j > 0) maxStep = Math.max(maxStep, Math.abs(grid[j][i] - grid[j - 1][i]));
        if (i > 0 && i < N) {
          maxCurv = Math.max(maxCurv, Math.abs(grid[j][i + 1] - 2 * grid[j][i] + grid[j][i - 1]));
        }
        if (j > 0 && j < N) {
          maxCurv = Math.max(maxCurv, Math.abs(grid[j + 1][i] - 2 * grid[j][i] + grid[j - 1][i]));
        }
      }
    }
    expect(maxStep).toBeLessThan(MAX_STEP);
    expect(maxCurv).toBeLessThan(MAX_CURV);
  });

  it("Warp-Amplitude bleibt im Korridor der alten Form (±0,625 m Gesamtband)", () => {
    // alte Form: 0.95 + 0.3 (volle Spanne), neue Form: 0.95 + 0.30.
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= 60; j++) {
      for (let i = 0; i <= 60; i++) {
        const w = warp(i * 0.11 - 3.3, j * 0.11 - 3.3);
        lo = Math.min(lo, w); hi = Math.max(hi, w);
      }
    }
    expect(hi - lo).toBeLessThanOrEqual(1.25 + 1e-9);
    expect(hi - lo).toBeGreaterThan(0.5);
  });
});

describe("m11-lichtband-warp — (c) Band-Stufen und Gain unveraendert", () => {
  it("Schwellen/Stufen/Gain sind bytegleich zu den Vertragswerten", () => {
    expect([...TOON_BAND_THRESHOLDS]).toEqual([0.05, 0.2, 0.42]);
    expect([...TOON_BAND_LEVELS]).toEqual([0, 0.32, 0.62, 1]);
    expect(TOON_POOL_GAIN).toBe(2.45);
    expect(TOON_POOL_TINT_GAIN).toBe(1.25);
  });

  it("gepatchter Shader nutzt exakt lfToonBand3(att*att*(0.35+0.65*ndl), 0.05, 0.20, 0.42)", () => {
    expect(patched).toContain(
      `lfToonBand3(att * att * (0.35 + 0.65 * ndl), ${TOON_BAND_THRESHOLDS.map((v) => v.toFixed(2)).join(", ")})`,
    );
    expect(patched).toContain(`mix(1.0, ${TOON_POOL_GAIN.toFixed(2)}, lfToonPool(world, n))`);
    expect(patched).toContain(`clamp(lfToonPool(world, n) * ${TOON_POOL_TINT_GAIN.toFixed(2)}, 0.0, 1.0)`);
    expect(patched).toContain("float lfToonBand3(float v, float a, float b, float c)");
  });
});

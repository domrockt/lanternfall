/**
 * m11-lichtband-warp-probe.mjs — Lane m11-render3d-lichtband-warp-stetig.
 *
 * Formel-Beleg (kein Rendering) fuer den Boden-Band-Warp in
 * src/render3d/lights.ts (`patchTerrainBandsSource` -> `lfToonPool`).
 *
 * Liest die Warp-Zeile DIREKT aus der GLSL-Quelle (kein doppelt gepflegter
 * Kopierstand): extrahiert `float warp = ...;`, uebersetzt die darin benutzten
 * vec2-Aufrufe (`lfToonNoise(world.xz * k [ + c])`, `lfToonHash(floor(world.xz * k))`)
 * in eine bitgleiche JS-Transkription (gleiche fract/sin/dot/smoothstep-Formel)
 * und wertet sie auf einem 3-cm-Gitter (±6,2 m um die Laterne, flacher Boden
 * n=(0,1,0)) aus — dasselbe Gitter wie der Vorgaenger-Beleg
 * `~/games/.evidence/m11-render3d-bodenband-bruch-r2/k1-formel-beleg.json`.
 *
 * Messgroessen:
 *   boundaries       Band-Grenz-Paare (Level-Wechsel zwischen Gitter-Nachbarn,
 *                    x- und z-Richtung), Schwelle/Level wie lfToonPool.
 *   warpStepMax      max |Δwarp| je Gitterschritt (3 cm). Der 0,33-m-Hash
 *                    erzeugt an jeder Zellkante einen Sprung bis 0,3;
 *                    eine stetige Oktave bleibt deutlich darunter.
 *   warpCurvMax      max |zweite Differenz| der Warp-Funktion (Knick-/Zahn-Test).
 *   hashEdgeStepMax  max |Δwarp| genau an einer floor(x*3)-Zellkante.
 *   levelSharePct    Flaechenanteil der 4 Band-Level (Stufen-Erhalt).
 *
 * Aufruf: node scripts/m11-lichtband-warp-probe.mjs [--label base|after]
 * Ausgabe: JSON auf stdout.
 *
 * Grenze: GLSL rechnet fp32, JS fp64. Die Zaehlungen sind gegen ±3 %
 * robust (Vorgaenger: 5-cm/10-cm-Gitter liefern dieselbe Reihenfolge).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const srcPath = resolve(root, "src/render3d/lights.ts");
const src = readFileSync(srcPath, "utf8");

const labelArg = process.argv.indexOf("--label");
const label = labelArg >= 0 ? process.argv[labelArg + 1] : "current";

// --- Warp-Ausdruck aus der GLSL-Quelle lesen --------------------------------
const warpStart = src.indexOf("float warp =");
if (warpStart < 0) throw new Error("float warp = nicht in lights.ts gefunden");
const warpEnd = src.indexOf(";", warpStart);
if (warpEnd < 0) throw new Error("Warp-Ausdruck nicht abgeschlossen");
const warpRaw = src.slice(warpStart + "float warp =".length, warpEnd);
const lineOf = (idx) => src.slice(0, idx).split("\n").length;
const sourceLine = lineOf(warpStart);

// --- GLSL -> JS-Transkription (nur die hier benutzten vec2-Formen) -----------
const fract = (x) => x - Math.floor(x);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
// lfToonHash(vec2 p) = fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453)
const glslHash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
// lfToonNoise(vec2 p): smoothstep-bilinear interpolation of glslHash
function glslNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return mix(
    mix(glslHash(ix, iy), glslHash(ix + 1, iy), fx),
    mix(glslHash(ix, iy + 1), glslHash(ix + 1, iy + 1), fx),
    fy,
  );
}

const unknown = [];
function trVecArg(inner) {
  const a = inner.trim();
  let m;
  if ((m = a.match(/^floor\(\s*world\.xz\s*\*\s*([0-9.]+)\s*\)$/))) {
    return `glslHash(Math.floor(wx*${m[1]}), Math.floor(wz*${m[1]}))`;
  }
  if ((m = a.match(/^world\.xz\s*\*\s*([0-9.]+)\s*\+\s*([0-9.]+)$/))) {
    return `glslNoise(wx*${m[1]}+${m[2]}, wz*${m[1]}+${m[2]})`;
  }
  if ((m = a.match(/^world\.xz\s*\*\s*([0-9.]+)$/))) {
    return `glslNoise(wx*${m[1]}, wz*${m[1]})`;
  }
  throw new Error(`unbekanntes vec2-Argument in der Warp-Zeile: ${a}`);
}

/** Ersetzt lfToonNoise(...) / lfToonHash(...) durch JS-Aufrufe. */
function translate(expr) {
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
    const inner = expr.slice(open + 1, close);
    if (m[1] === "Hash") {
      if (!inner.includes("floor(")) unknown.push("Hash ohne floor()");
      // Hash braucht ein Skalar-Paar: vec2-Argument uebersetzen, aber der
      // Rueckgabewert ist skalar -> direkter glslHash-Aufruf.
      out += trVecArg(inner);
    } else {
      out += trVecArg(inner);
    }
    i = close + 1;
  }
  return out;
}

const warpJs = translate(warpRaw);
if (unknown.length) throw new Error(`Warp-Form unbekannt: ${unknown.join("; ")}`);
const warpFn = new Function("wx", "wz", "glslNoise", "glslHash", "clamp", `return (${warpJs});`);
const warp = (x, z) => warpFn(x, z, glslNoise, glslHash, clamp);

const hashTermPresent = /lfToonHash\s*\(\s*floor\(/.test(warpRaw);

// --- Band-Schwelle wie lfToonPool (Konstanten aus lights.ts) ----------------
const R = 5.4; // TOON_POOL_RADIUS_M
const TH = [0.05, 0.2, 0.42]; // TOON_BAND_THRESHOLDS
const LANTERN_H = 1.7; // LANTERN_HEIGHT
const MOON_RAMP = 1.0; // flacher Boden, Band Gain 1,95 nicht relevant fuer Level
const LEVELS = [0, 0.32, 0.62, 1];

const band3 = (v) => (v > TH[2] ? 1 : v > TH[1] ? 0.62 : v > TH[0] ? 0.32 : 0);

function bandAt(x, z) {
  const dh = Math.max(0, Math.hypot(x, z) + warp(x, z));
  const att = clamp(1 - dh / R, 0, 1);
  const len = Math.hypot(x, LANTERN_H, z);
  const ndl = clamp((LANTERN_H / len) * 0.8 + 0.2, 0, 1);
  return band3(att * att * (0.35 + 0.65 * ndl) * MOON_RAMP);
}

// --- Gitter exakt wie Vorgaenger-Beleg (x += step) --------------------------
const HALF = 6.2;
const STEP = 0.03;

function measure(stepM) {
  let pairs = 0, boundaries = 0;
  let warpStepMax = 0, warpCurvMax = 0, hashEdgeStepMax = 0;
  const levelCount = { 0: 0, 0.32: 0, 0.62: 0, 1: 0 };
  let nPts = 0;

  let prevRowBand = null;
  let prevRowWarp = null;
  for (let z = -HALF; z <= HALF + 1e-9; z += stepM) {
    let prevBand = null, prevWarp = null, prevPrevWarp = null;
    const rowBand = [], rowWarp = [];
    for (let x = -HALF; x <= HALF + 1e-9; x += stepM) {
      const b = bandAt(x, z);
      const w = warp(x, z);
      rowBand.push(b);
      rowWarp.push(w);
      levelCount[b]++;
      nPts++;
      if (prevBand !== null) {
        pairs++;
        if (b !== prevBand) boundaries++;
        const dw = Math.abs(w - prevWarp);
        if (dw > warpStepMax) warpStepMax = dw;
        // Zellkante in x-Richtung?
        const c0 = Math.floor((x - stepM) * 3), c1 = Math.floor(x * 3);
        if (c0 !== c1 && dw > hashEdgeStepMax) hashEdgeStepMax = dw;
      }
      if (prevWarp !== null && prevPrevWarp !== null) {
        const curv = Math.abs(w - 2 * prevWarp + prevPrevWarp);
        if (curv > warpCurvMax) warpCurvMax = curv;
      }
      prevPrevWarp = prevWarp;
      prevWarp = w;
      prevBand = b;
    }
    if (prevRowBand !== null) {
      for (let i = 0; i < rowBand.length; i++) {
        pairs++;
        if (rowBand[i] !== prevRowBand[i]) boundaries++;
        const dw = Math.abs(rowWarp[i] - prevRowWarp[i]);
        if (dw > warpStepMax) warpStepMax = dw;
        const c0 = Math.floor((z - stepM) * 3), c1 = Math.floor(z * 3);
        if (c0 !== c1 && dw > hashEdgeStepMax) hashEdgeStepMax = dw;
      }
    }
    prevRowBand = rowBand;
    prevRowWarp = rowWarp;
  }
  const levelSharePct = Object.fromEntries(
    Object.entries(levelCount).map(([k, v]) => [k, Math.round((1000 * v) / nPts) / 10]),
  );
  return { stepM, pairs, boundaries, warpStepMax, warpCurvMax, hashEdgeStepMax, levelSharePct };
}

const r3 = measure(STEP);
const r5 = measure(0.05);
const r10 = measure(0.1);

const out = {
  lane: "m11-render3d-lichtband-warp-stetig",
  label,
  measuredAt: new Date().toISOString(),
  source: `src/render3d/lights.ts:${sourceLine} (lfToonPool, float warp)`,
  warpExpr: warpRaw.replace(/\s+/g, " ").trim(),
  warpJs,
  hashTermPresent,
  grid: { halfM: HALF, stepM: STEP, points: r3.pairs + 1 },
  constants: { R, thresholds: TH, lanternHeight: LANTERN_H, levels: LEVELS },
  results: { step03: r3, step05: r5, step10: r10 },
  tolerance: "GLSL fp32 vs JS fp64; Zaehlung robust gegen ±3 % (Vorbeleg: 0,05/0,10-m-Gitter gleiche Reihenfolge)",
};

console.log(JSON.stringify(out, null, 2));

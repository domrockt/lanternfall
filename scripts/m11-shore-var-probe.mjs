/**
 * scripts/m11-shore-var-probe.mjs — Lane m11-worldgen-shore-variation.
 *
 * Beleg-Skript (KEIN FPS-/Echtzeit-Messskript → OHNE flock):
 *   node scripts/m11-shore-var-probe.mjs --tag=before
 *   node scripts/m11-shore-var-probe.mjs --tag=after
 *
 * Rendert die Wasser-/begehbar-Maske + Ufer-Distanz aus src/worldgen/water.ts
 * für 3 feste Seeds (headless via vite ssrLoadModule, kein Browser) und misst:
 *  - Geradheit: Anteil Ufer-Kanten, die in achsen-parallelen Geraden-Segmenten
 *    > SHORE_STRAIGHT_RUN (= 8 Zellen) liegen, plus längstes Segment.
 *  - Notches: Zellen, die als 1 Zelle breiter, achsen-orientierter Rechteck-Einschnitt
 *    ins Ufer liegen (gegenüberliegende 4-Nachbarn der Gegenklasse + mind. ein
 *    senkrechter Nachbar der Gegenklasse).
 *  - Uferband-Proxy: Anteil Zellen mit |shoreDistance| <= SHORE_BAND_PROXIMITY_M.
 *  - Begehbarkeits-Diff: water-Diff zwischen Default-Maske und Maske mit
 *    shoreVariationAmplitudeM = 0 (altes Verhalten) — nur im after-Lauf relevant;
 *    im before-Lauf (alte Datei) ist das identisch 0.
 *  - Determinismus: 2 Läufe Default-Maske bitgleich?
 *
 * Ergebnis: ~/games/.evidence/m11-worldgen-shore-variation/<tag>-probe.json
 *           …/<tag>-seed<seed>.png (3× nearest)
 * AK-Grenzen (VOR der after-Messung festgelegt, Argus-Regel):
 *  - axisLongFrac: nachher <= 40 % des before-Werts (je Seed)
 *  - notchCount:   nachher <= 20 % des before-Werts (je Seed)
 *  - walkableDiff: 100 % der Diff-Zellen mit |shoreDistance(alt)| <= 2.5 m
 *  - determinismus: 2 Läufe bitgleich
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import zlib from "node:zlib";

// --- Konfig -----------------------------------------------------------------

const SEEDS = [11, 2345, 90210];
const WIN = 128; // Fenster-Kante in Zellen (Metern)
const SHORE_STRAIGHT_RUN = 8; // Kanten-Segment ab dieser Länge gilt als "gerade Linie"
const SHORE_BAND_PROXIMITY_M = 1.5; // Uferband-Proxy: |shoreDistance| <= X
const WALK_DIFF_MAX_SHORE_M = 2.5; // AK: Diff-Zellen nur im schmalen Uferstreifen

const tag = (process.argv.find((a) => a.startsWith("--tag=")) ?? "--tag=run").slice(6);
// Optionaler Suchlauf (EINmalig, festes Limit): --amp=0.18,0.22,0.3 misst die
// Metrik für diese Amplituden und hängt sie als sweep[] an den Report.
const ampArg = process.argv.find((a) => a.startsWith("--amp="));
const sweepAmps = ampArg ? ampArg.slice(6).split(",").map(Number) : null;
const outDir = resolve(homedir(), "games/.evidence/m11-worldgen-shore-variation");
mkdirSync(outDir, { recursive: true });

// --- TS-Module headless laden (vite ssrLoadModule, kein Browser) -------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const waterMod = await viteServer.ssrLoadModule("/src/worldgen/water.ts");
const { computeWaterMask } = waterMod;

// --- Maske + Metriken ---------------------------------------------------------

/** Wählt deterministisch ein Fenster mit sichtbarem Ufer (Wasseranteil 20–55 %). */
function pickOrigin(seed) {
  const origins = [];
  for (let oy = -256; oy <= 32; oy += 32) {
    for (let ox = -256; ox <= 32; ox += 32) origins.push([ox, oy]);
  }
  let best = null;
  for (const [ox, oy] of origins) {
    const m = computeWaterMask({
      originX: ox,
      originY: oy,
      width: WIN,
      height: WIN,
      seed,
      shoreVariationAmplitudeM: 0, // altes Verhalten → Origin-Wahl ist before/after-stabil
    });
    let w = 0;
    for (let i = 0; i < m.water.length; i++) w += m.water[i];
    const frac = w / m.water.length;
    if (frac >= 0.2 && frac <= 0.55) return { ox, oy, frac };
    if (!best || Math.abs(frac - 0.35) < Math.abs(best.frac - 0.35)) best = { ox, oy, frac };
  }
  return best;
}

/** Geradheits-Metrik: achsen-parallele Kanten-Segmente im Wasser/Land-Boundary. */
function straightness(mask) {
  const { water, width: w, height: h } = mask;
  // Horizontale Kanten (zwischen (x,y) und (x,y+1)) als Grid, vertikale analog.
  const hEdge = new Uint8Array(w * (h - 1));
  const vEdge = new Uint8Array((w - 1) * h);
  let edges = 0;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w; x++) {
      if (water[y * w + x] !== water[(y + 1) * w + x]) {
        hEdge[y * w + x] = 1;
        edges++;
      }
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w - 1; x++) {
      if (water[y * w + x] !== water[y * w + x + 1]) {
        vEdge[y * (w - 1) + x] = 1;
        edges++;
      }
    }
  }
  // Maximale zusammenhängende Segmente je Richtung + Anteil Kanten in Segmenten > RUN.
  let longEdges = 0;
  let maxRun = 0;
  const runs = [];
  for (let y = 0; y < h - 1; y++) {
    let run = 0;
    for (let x = 0; x < w; x++) {
      if (hEdge[y * w + x]) run++;
      else {
        if (run > 0) runs.push(run);
        run = 0;
      }
    }
    if (run > 0) runs.push(run);
  }
  for (let x = 0; x < w - 1; x++) {
    let run = 0;
    for (let y = 0; y < h; y++) {
      if (vEdge[y * (w - 1) + x]) run++;
      else {
        if (run > 0) runs.push(run);
        run = 0;
      }
    }
    if (run > 0) runs.push(run);
  }
  for (const r of runs) {
    if (r > maxRun) maxRun = r;
    if (r > SHORE_STRAIGHT_RUN) longEdges += r;
  }
  return { edges, longEdges, axisLongFrac: edges ? longEdges / edges : 0, maxRun, runsOverRun: runs.filter((r) => r > SHORE_STRAIGHT_RUN).length };
}

/** Notch-Metrik: 1 Zelle breite, achsen-orientierte Rechteck-Einschnitte. */
function notches(mask) {
  const { water, width: w, height: h } = mask;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : water[y * w + x]);
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = water[y * w + x];
      const n = at(x, y - 1), s = at(x, y + 1), e = at(x + 1, y), wv = at(x - 1, y);
      const horiz = wv === 1 - c && e === 1 - c && (n === 1 - c || s === 1 - c);
      const vert = n === 1 - c && s === 1 - c && (e === 1 - c || wv === 1 - c);
      if (horiz || vert) count++;
    }
  }
  return count;
}

function bandProxy(mask) {
  let close = 0;
  for (let i = 0; i < mask.shoreDistance.length; i++) {
    if (Math.abs(mask.shoreDistance[i]) <= SHORE_BAND_PROXIMITY_M) close++;
  }
  return { closeCells: close, frac: close / mask.shoreDistance.length };
}

/** Begehbarkeits-Diff Default vs. altes Verhalten (Amplitude 0). */
function walkDiff(maskNew, maskOld) {
  let cells = 0;
  let maxShoreDist = 0;
  for (let i = 0; i < maskNew.water.length; i++) {
    if (maskNew.water[i] !== maskOld.water[i]) {
      cells++;
      const d = Math.abs(maskOld.shoreDistance[i]);
      if (d > maxShoreDist) maxShoreDist = d;
    }
  }
  return { cells, maxShoreDistOfDiffM: maxShoreDist };
}

// --- PNG-Writer (RGB, 3× nearest, keine Abhängigkeiten) -----------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function writePng(path, w, h, rgb) {
  const SCALE = 3;
  const W = w * SCALE;
  const H = h * SCALE;
  const raw = Buffer.alloc((W * 3 + 1) * H);
  let p = 0;
  for (let y = 0; y < H; y++) {
    raw[p++] = 0;
    const sy = (y / SCALE) | 0;
    for (let x = 0; x < W; x++) {
      const sx = (x / SCALE) | 0;
      const si = (sy * w + sx) * 3;
      raw[p++] = rgb[si];
      raw[p++] = rgb[si + 1];
      raw[p++] = rgb[si + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // Bit-Tiefe
  ihdr[9] = 2; // RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

function renderPng(mask, path) {
  const { water, shoreDistance, width: w, height: h } = mask;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < water.length; i++) {
    let r, g, b;
    const d = Math.abs(shoreDistance[i]);
    if (water[i]) {
      if (d <= 1.5) { r = 190; g = 170; b = 90; } // Uferband (Wasserseite)
      else if (d <= 4) { r = 60; g = 80; b = 140; }
      else { r = 30; g = 45; b = 95; }
    } else {
      if (d <= 1.5) { r = 235; g = 215; b = 120; } // Uferband (Landseite)
      else if (d <= 4) { r = 110; g = 130; b = 80; }
      else { r = 70; g = 95; b = 55; }
    }
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
  }
  writePng(path, w, h, rgb);
}

// --- Parametersuche (--search, hartes Iterationslimit 20) --------------------
// Supervisor-Steer 29.11.: kein Hand-Tuning. Feste Raster über die Wobble-Knobs,
// Metrik je Kandidat über die 3 festen Seeds, bestes Set nach Score; AKs wie
// oben. Erreicht kein Kandidat die AKs: bester Kandidat gewinnt, Lücke dokumentiert.
const SEARCH_LIMIT = 20;
const BEFORE = { 11: 0.1684, 2345: 0.2716, 90210: 0.2508 };
const NOTCH_BEFORE = { 11: 1, 2345: 0, 90210: 0 };

if (process.argv.includes("--search")) {
  const grid = [];
  for (const amp of [0.3, 0.4, 0.5])
    for (const shortHeightM of [0, 0.1, 0.18])
      for (const bandVar of [0.15, 0.35])
        grid.push({ amp, shortHeightM, bandVar });
  const combos = grid.slice(0, SEARCH_LIMIT);

  // Origin je Seed EINMAL bestimmen (amp=0-basiert → before/after-stabil).
  const origins = new Map(SEEDS.map((s) => [s, pickOrigin(s)]));

  const rows = [];
  for (const combo of combos) {
    const per = SEEDS.map((seed) => {
      const o = origins.get(seed);
      const base = { originX: o.ox, originY: o.oy, width: WIN, height: WIN, seed };
      const mask = computeWaterMask({
        ...base,
        shoreVariationAmplitudeM: combo.amp,
        shortHeightM: combo.shortHeightM,
        bandVar: combo.bandVar,
      });
      const maskOld = computeWaterMask({ ...base, shoreVariationAmplitudeM: 0 });
      const st = straightness(mask);
      const diff = walkDiff(mask, maskOld);
      return {
        seed,
        axisLongFrac: +st.axisLongFrac.toFixed(4),
        maxRun: st.maxRun,
        notch: notches(mask),
        diffCells: diff.cells,
        diffMaxShoreM: +diff.maxShoreDistOfDiffM.toFixed(2),
      };
    });
    const akAxis = per.every((p) => p.axisLongFrac <= 0.4 * BEFORE[p.seed]);
    const akNotch = per.every((p) => p.notch <= 0.2 * NOTCH_BEFORE[p.seed]);
    const akBand = per.every((p) => p.diffMaxShoreM <= WALK_DIFF_MAX_SHORE_M);
    const score =
      (per.reduce((a, p) => a + p.axisLongFrac / (0.4 * BEFORE[p.seed]), 0) / per.length) * 100 +
      per.reduce((a, p) => a + p.notch, 0) * 10 +
      per.reduce((a, p) => a + p.maxRun, 0) / 100;
    rows.push({ combo, per, akAxis, akNotch, akBand, ok: akAxis && akNotch && akBand, score: +score.toFixed(2) });
  }
  rows.sort((a, b) => (b.ok ? 0 : 1) - (a.ok ? 0 : 1) || a.score - b.score);
  writeFileSync(resolve(outDir, "search-probe.json"), JSON.stringify({ limit: SEARCH_LIMIT, rows }, null, 2));
  console.log(JSON.stringify({ best: rows.slice(0, 6) }, null, 2));
  await viteServer.close();
  process.exit(0);
}

// --- Hauptlauf ----------------------------------------------------------------

function bytesOf(m) {
  return `${Array.from(m.water).join(",")}|${Array.from(m.walkable).join(",")}|${Array.from(m.waterBlend).join(",")}|${Array.from(m.shoreDistance).join(",")}`;
}

const results = [];
for (const seed of SEEDS) {
  const origin = pickOrigin(seed);
  const base = { originX: origin.ox, originY: origin.oy, width: WIN, height: WIN, seed };
  const maskOld = computeWaterMask({ ...base, shoreVariationAmplitudeM: 0 });
  const maskNew = computeWaterMask(base);
  const maskAgain = computeWaterMask(base);
  const deterministic = bytesOf(maskNew) === bytesOf(maskAgain);

  const diff = walkDiff(maskNew, maskOld);
  const st = straightness(maskNew);
  const result = {
    seed,
    origin: { x: origin.ox, y: origin.oy },
    windowCells: WIN * WIN,
    waterFrac: maskNew.water.reduce((a, v) => a + v, 0) / maskNew.water.length,
    straightness: {
      edges: st.edges,
      axisLongFrac: +st.axisLongFrac.toFixed(4),
      maxRunCells: st.maxRun,
      runsOverRun: st.runsOverRun,
      straightRunDef: `>${SHORE_STRAIGHT_RUN} Zellen`,
    },
    notchCount: notches(maskNew),
    bandProxy: bandProxy(maskNew),
    walkDiffToOld: { cells: diff.cells, maxShoreDistM: +diff.maxShoreDistOfDiffM.toFixed(2) },
    deterministic,
  };
  results.push(result);
  renderPng(maskNew, resolve(outDir, `${tag}-seed${seed}.png`));
}

const acceptance = {
  axisLongFracMaxAfterFracOfBefore: 0.4,
  notchCountMaxAfterFracOfBefore: 0.2,
  walkDiffMaxShoreDistM: WALK_DIFF_MAX_SHORE_M,
  deterministicBitgleich: true,
};

const report = { tag, seeds: SEEDS, window: WIN, results, acceptance, generatedAt: new Date().toISOString() };

// Optionaler Sweep (einer pro Lane, festes Limit — kein Hand-Loop):
if (sweepAmps) {
  report.sweep = sweepAmps.map((amp) => ({
    amp,
    seeds: SEEDS.map((seed) => {
      const origin = pickOrigin(seed);
      const m = computeWaterMask({
        originX: origin.ox,
        originY: origin.oy,
        width: WIN,
        height: WIN,
        seed,
        shoreVariationAmplitudeM: amp,
      });
      const st = straightness(m);
      const diff = walkDiff(m, computeWaterMask({ ...{ originX: origin.ox, originY: origin.oy, width: WIN, height: WIN, seed }, shoreVariationAmplitudeM: 0 }));
      return { seed, axisLongFrac: +st.axisLongFrac.toFixed(4), maxRunCells: st.maxRun, notchCount: notches(m), walkDiffCells: diff.cells, walkDiffMaxShoreM: +diff.maxShoreDistOfDiffM.toFixed(2) };
    }),
  }));
}

const jsonPath = resolve(outDir, `${tag}-probe.json`);
writeFileSync(jsonPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ jsonPath, results }, null, 2));
await viteServer.close();

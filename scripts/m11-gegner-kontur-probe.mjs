#!/usr/bin/env node
// m11-gegner-kontur-probe.mjs — Lane m11-assets-gegner-kontur-speckle (K0/K4).
//
// Messwerkzeug fuer die drei Restpunkte aus dem AD-R2-Urteil der Vorlane
// m11-assets-gegner-sheet-hardalpha:
//   1. Konur-Ton: hellster Palettenton (Ist) vs. hellster NEUTRALER Ton
//      (Chroma < 0.25) — der Golem-Halo kommt vom Moosgruen.
//   2. isolierte Lichtkanten-Texel ("Treppen gepunktet", AD: 15-19 %) und
//      die AD-Metrik "isolierte Farbinseln" in Zelle (0,0).
//   3. Speckle/Inselfarben im Flaecheninneren.
//   4. Silhouette (Alpha-BBox + Pixelzahl je Frame) und Albedo-Median als
//      Erhaltungsmasse (duerfen sich durch Kontur/Speckle nicht bewegen).
//
// Definitionen (verbindlich, im JSON so benannt):
//   * chroma        = (max(r,g,b) - min(r,g,b)) / 255
//   * brightest      = Ton mit max. Luma in der Sheet-Palette (exakte RGB)
//   * brightestNeutral = Ton mit max. Luma unter chroma < 0.25
//   * Randtexel     = a == 255 und mind. ein 4-Nachbar mit a == 0
//   * lightEdgeTexels = Randtexel, dessen RGB exakt dem hellsten Ton entspricht
//   * isolatedLightEdge = lightEdge-Texel ohne lightEdge-Texel unter den
//     8 Nachbarn (Treppen-Metrik, Anteil = ISO_PROZENT)
//   * islandsCell00 = AD-R2-Metrik: flaecheninnerer opaker Texel in Zelle
//     (0,0) (alle 4-Nachbarn opak), dessen 8 Nachbarn alle > 90 Manhattan-
//     Farbabstand haben. Das sind die Briefing-Zahlen 67/32/21/11.
//   * haloEdgeTexels = Randtexel mit dem hellsten Ton und chroma >= 0.25
//     (Golem-Moosrand; Soll nach K1 = 0)
//
// Aufruf:
//   node scripts/m11-gegner-kontur-probe.mjs --tag vorher
//   node scripts/m11-gegner-kontur-probe.mjs --tag nachher --mark
// KEIN flock: reine Pixelarbeit, keine FPS-/Echtzeitmessung.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { loadSheet, encodePngRgba, luma } from "./m11-sheet-hardalpha.mjs";

const LANE = "m11-assets-gegner-kontur-speckle";
const EVIDENCE = resolve(homedir(), "games/.evidence", LANE);
const TYPES = ["skeleton", "banshee", "cultist", "harpy", "golem"];

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

export const CHROMA_NEUTRAL = 0.25;
export const ISLAND_DIST = 90;

export function chroma(r, g, b) {
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const keyOf = (r, g, b) => (r << 16) | (g << 8) | b;
const rgbOf = (k) => [k >> 16, (k >> 8) & 255, k & 255];

function median(values) {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Alle Messungen einer Klasse auf dem aktuellen atlas.png. */
export function measureType(type) {
  const s = loadSheet(type);
  const { rgba, width, height } = s.img;
  const { cell, cols, rows } = s;

  const hist = new Map();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] !== 255) continue;
    const k = keyOf(rgba[i], rgba[i + 1], rgba[i + 2]);
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  const palette = [...hist.entries()]
    .map(([k, count]) => {
      const [r, g, b] = rgbOf(k);
      return { hex: hex([r, g, b]), count, luma: Math.round(luma(r, g, b) * 10) / 10, chroma: Math.round(chroma(r, g, b) * 1000) / 1000 };
    })
    .sort((a, b) => b.count - a.count || a.hex.localeCompare(b.hex));

  // Hellster Ton (Ist) und hellster neutraler Ton (Soll-Ton aus K1).
  let brightest = null;
  let brightestNeutral = null;
  let brightLuma = -1, brightestHex = "";
  let neutralLuma = -1, neutralHex = "";
  for (const k of hist.keys()) {
    const [r, g, b] = rgbOf(k);
    const l = luma(r, g, b);
    if (!brightest || l > brightLuma || (l === brightLuma && hex([r, g, b]) < brightestHex)) {
      brightest = k; brightLuma = l; brightestHex = hex([r, g, b]);
    }
    if (chroma(r, g, b) < CHROMA_NEUTRAL) {
      if (!brightestNeutral || l > neutralLuma || (l === neutralLuma && hex([r, g, b]) < neutralHex)) {
        brightestNeutral = k; neutralLuma = l; neutralHex = hex([r, g, b]);
      }
    }
  }

  const alphaAt = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : rgba[(y * width + x) * 4 + 3]);
  const isOpaque = (x, y) => alphaAt(x, y) === 255;
  const isTone = (x, y, k) => {
    const o = (y * width + x) * 4;
    return rgba[o + 3] === 255 && keyOf(rgba[o], rgba[o + 1], rgba[o + 2]) === k;
  };

  let lightEdge = 0;
  let isolatedLightEdge = 0;
  let haloEdge = 0;
  const lightKeys = new Set();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isOpaque(x, y)) continue;
      const boundary = !isOpaque(x - 1, y) || !isOpaque(x + 1, y) || !isOpaque(x, y - 1) || !isOpaque(x, y + 1);
      if (!boundary) continue;
      if (!isTone(x, y, brightest)) continue;
      lightEdge++;
      lightKeys.add(y * width + x);
      const o = (y * width + x) * 4;
      if (chroma(rgba[o], rgba[o + 1], rgba[o + 2]) >= CHROMA_NEUTRAL) haloEdge++;
    }
  }
  for (const key of lightKeys) {
    const x = key % width, y = (key - x) / width;
    let adjacent = false;
    for (let dy = -1; dy <= 1 && !adjacent; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (lightKeys.has((y + dy) * width + x + dx)) { adjacent = true; break; }
      }
    }
    if (!adjacent) isolatedLightEdge++;
  }

  // AD-Metrik "isolierte Farbinseln": Zelle (0,0) und Summe aller Zellen.
  const islandInCell = (cx, cy) => {
    let n = 0;
    const ox = cx * cell, oy = cy * cell;
    for (let y = 1; y < cell - 1; y++) {
      for (let x = 1; x < cell - 1; x++) {
        const gx = ox + x, gy = oy + y;
        if (!isOpaque(gx, gy)) continue;
        if (!isOpaque(gx - 1, gy) || !isOpaque(gx + 1, gy) || !isOpaque(gx, gy - 1) || !isOpaque(gx, gy + 1)) continue;
        const o = (gy * width + gx) * 4;
        let all = true;
        for (let dy = -1; dy <= 1 && all; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const no = ((gy + dy) * width + gx + dx) * 4;
            const d = Math.abs(rgba[o] - rgba[no]) + Math.abs(rgba[o + 1] - rgba[no + 1]) + Math.abs(rgba[o + 2] - rgba[no + 2]);
            if (d <= ISLAND_DIST) { all = false; break; }
          }
        }
        if (all) n++;
      }
    }
    return n;
  };

  const frames = [];
  const lumas = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const ox = cx * cell, oy = cy * cell;
      let count = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const o = ((oy + y) * width + ox + x) * 4;
          if (rgba[o + 3] !== 255) continue;
          count++;
          lumas.push(luma(rgba[o], rgba[o + 1], rgba[o + 2]));
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      frames.push({ cx, cy, pixels: count, bbox: count ? [x0, y0, x1, y1] : null });
    }
  }

  return {
    type,
    size: [width, height],
    cell,
    cols,
    rows,
    sha256: s.sha256.slice(0, 12),
    palette,
    paletteCount: palette.length,
    brightest: brightest === null ? null : palette.find((p) => p.hex === brightestHex),
    brightestNeutral: brightestNeutral === null ? null : palette.find((p) => p.hex === neutralHex),
    lightEdgeTexels: lightEdge,
    isolatedLightEdges: isolatedLightEdge,
    isolatedPercent: lightEdge === 0 ? 0 : Math.round((1000 * isolatedLightEdge) / lightEdge) / 10,
    haloEdgeTexels: haloEdge,
    islandsCell00: islandInCell(0, 0),
    islandsAll: Array.from({ length: rows * cols }, (_, i) => islandInCell(i % cols, Math.floor(i / cols))).reduce((a, b) => a + b, 0),
    alphaPixels: frames.reduce((a, f) => a + f.pixels, 0),
    frames,
    albedoMedian: Math.round(median(lumas) * 100) / 100,
  };
}

function markPng(type) {
  const s = loadSheet(type);
  const { rgba, width } = s.img;
  const { cell, cols, rows } = s;
  const m = measureType(type);
  const lightKey = keyOf(...rgbOf(parseInt(m.brightest.hex.slice(1), 16)));
  const scale = 4;
  const W = width * scale, H = width * scale;
  const big = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = Math.floor(x / scale), sy = Math.floor(y / scale);
      const so = (sy * width + sx) * 4;
      const d = (y * W + x) * 4;
      if (rgba[so + 3] !== 255) { big[d] = 6; big[d + 1] = 6; big[d + 2] = 10; big[d + 3] = 255; continue; }
      big[d] = rgba[so]; big[d + 1] = rgba[so + 1]; big[d + 2] = rgba[so + 2]; big[d + 3] = 255;
    }
  }
  const alphaAt = (x, y) => (x < 0 || y < 0 || x >= width || y >= width ? 0 : rgba[(y * width + x) * 4 + 3]);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (rgba[o + 3] !== 255 || keyOf(rgba[o], rgba[o + 1], rgba[o + 2]) !== lightKey) continue;
      if (alphaAt(x - 1, y) === 255 && alphaAt(x + 1, y) === 255 && alphaAt(x, y - 1) === 255 && alphaAt(x, y + 1) === 255) continue;
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
        const d = ((y * scale + sy) * W + x * scale + sx) * 4;
        big[d] = 255; big[d + 1] = 0; big[d + 2] = 255; big[d + 3] = 255;
      }
    }
  }
  return { width: W, height: H, png: encodePngRgba(W, H, big) };
}

function main() {
  const tag = arg("tag", "vorher");
  const types = (arg("types", "") || TYPES.join(",")).split(",").filter(Boolean);
  if (!existsSync(EVIDENCE)) mkdirSync(EVIDENCE, { recursive: true });
  const report = {
    lane: LANE,
    tag,
    at: new Date().toISOString(),
    definition: {
      chroma: "(max-min)/255",
      neutralChromaMax: CHROMA_NEUTRAL,
      islandDistance: ISLAND_DIST,
      islands: "flaecheninnerer Texel, alle 8 Nachbarn > 90 Manhattan (AD-Zelle 0,0)",
    },
    types: {},
  };
  for (const t of types) {
    report.types[t] = measureType(t);
    const v = report.types[t];
    console.log(`${t.padEnd(9)} hellster ${v.brightest.hex} chroma ${v.brightest.chroma} | neutral ${v.brightestNeutral.hex} chroma ${v.brightestNeutral.chroma}`
      + ` | Lichtkante ${v.lightEdgeTexels} (isoliert ${v.isolatedLightEdges} = ${v.isolatedPercent} %)`
      + ` | Halo ${v.haloEdgeTexels} | Inseln(0,0) ${v.islandsCell00} | Albedo ${v.albedoMedian}`);
    if (has("mark")) {
      const mk = markPng(t);
      writeFileSync(join(EVIDENCE, `${tag}-${t}-mark.png`), mk.png);
    }
  }
  const out = join(EVIDENCE, `${tag}.json`);
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`\n${out}`);
}

// CLI-only (der Test importiert measureType/chroma/CHROMA_NEUTRAL).
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) main();

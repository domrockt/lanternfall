/**
 * m11-fx-hit-evo-atlas-bake.mjs — Lane m11-render3d-hit-evo-atlas (K2/K3).
 *
 * Bedarf: der 8×8-Einschlag-Atlas war mit 64/64 voll; die Evolutionswaffen
 * (`phoenix`, `eternal_winter`, `thorn_storm`, `wrath_pendulum`) und `lantern`
 * fielen alle auf das Default-Tile 60 (`flail-einschlag`). Dieses Werkzeug
 * backt die 5 eigenen Einschlag-Tiles auf 128×128 RGBA8, exakt im Stil der
 * bestehenden `*-einschlag-f0` (Palette-SSOT, harte 1-px-Alpha-Kante, ≤ 8
 * Palettentöne, Luma-Deckel 250, 1-px-Konturton, keine dunklen Inseln ≤ 2 px).
 *
 * Quellen:
 *  - 4 Evos: `public/v2/fx/<evo>-einschlag-f0.png` (128 px, vorhandenes
 *    Artwork aus den Evo-FX-Lanes) werden validiert und deterministisch neu
 *    kodiert (Palette-Snap, harte Kante, Despeckle) — die Pixel bleiben
 *    inhaltlich unverändert.
 *  - `lantern`: existiert nicht; wird hier deterministisch prozedural erzeugt
 *    (goldener Ring-Einschlag + Kern, 8 Zungen, dunkler 1-px-Rand).
 *
 * Palette-SSOT: die 32 Hex-Werte werden aus `src/palette.ts` gelesen, nicht
 * kopiert (kein zweiter Wertevorrat).
 *
 * Modi:
 *   --bake [--out=<dir>]   schreibt die 5 Tiles nach public/v2/fx, Report-JSON
 *                          + Kontaktbogen nach --out (Default ~/games/.evidence/
 *                          m11-render3d-hit-evo-atlas).
 *   --report               nur Ist-Report (keine Datei schreiben).
 *
 * Aufruf:
 *   node scripts/m11-fx-hit-evo-atlas-bake.mjs --bake
 *
 * Belege sind KEIN Deliverable; im Repo bleiben nur die 5 PNGs + dieses Skript.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const REPO = resolve(fileURLToPath(new URL("..", import.meta.url)));
const FX_DIR = join(REPO, "public/v2/fx");
const OUT_DEFAULT = join(homedir(), "games/.evidence/m11-render3d-hit-evo-atlas");

export const TILE = 128;
/** Ziel-Atlasgeometrie (K0-Entscheidung): 8 Spalten × 10 Zeilen = 80 Slots. */
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 10;
export const ATLAS_SLOTS = ATLAS_COLS * ATLAS_ROWS;
/** Belegte Slots: 59 gebundene Frames + 5 Basis-Einschläge + 5 neue Evos. */
export const TILES_USED = 69;

const ALPHA_CUT = 64;
const MAX_TONES = 8;
const LUMA_MAX = 250;
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Neue Einschlag-Tiles in Atlas-Reihenfolge (Tiles 64…68). */
export const EVO_HIT_TILES = [
  "lantern-einschlag",
  "phoenix-einschlag",
  "wrath-pendulum-einschlag",
  "eternal-winter-einschlag",
  "thorn-storm-einschlag",
];

/* ---------------------------------------------------------- Palette-SSOT --- */

const PAL_SRC = readFileSync(join(REPO, "src/palette.ts"), "utf8");
/** 32 Palettenfarben als [r,g,b], Reihenfolge = Palettenindex. */
export const PAL = [...PAL_SRC.matchAll(/0x([0-9a-fA-F]{6})\s*,\s*\/\/\s*(\d+)/g)].map((m) => {
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
});
if (PAL.length !== 32) throw new Error(`Palette-SSOT: 32 Farben erwartet, ${PAL.length} gelesen`);

/* ---------------------------------------------------------------- PNG ---- */

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function encodePng(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function decodePng(buf, path = "png") {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${path}: keine PNG-Signatur`);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  const interlace = buf[28];
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error(`${path}: erwartet RGBA8 non-interlaced (depth=${bitDepth} type=${colorType} i=${interlace})`);
  }
  const idat = [];
  let idatLen = 0;
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") {
      idat.push(buf.subarray(off + 8, off + 8 + len));
      idatLen += len;
    }
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat.map((c) => Buffer.from(c)), idatLen));
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= 4 ? out[i - 4] : 0;
      const b = y > 0 ? out[i - stride] : 0;
      const c = y > 0 && x >= 4 ? out[i - stride - 4] : 0;
      let v = raw[pos++];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      else if (filter !== 0) throw new Error(`${path}: Filter ${filter} unbekannt`);
      out[i] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

/* ------------------------------------------------------- Bild-Operationen --- */

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** Jeden sichtbaren Pixel auf die nächste Palettenfarbe legen (SSOT). */
function snapPalette(rgba) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < ALPHA_CUT) {
      rgba[i] = rgba[i + 1] = rgba[i + 2] = rgba[i + 3] = 0;
      continue;
    }
    let best = 0;
    let bestD = Infinity;
    for (let p = 0; p < PAL.length; p++) {
      const d = dist2([rgba[i], rgba[i + 1], rgba[i + 2]], PAL[p]);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    rgba[i] = PAL[best][0];
    rgba[i + 1] = PAL[best][1];
    rgba[i + 2] = PAL[best][2];
    rgba[i + 3] = 255;
  }
  return rgba;
}

/** Luma > LUMA_MAX → nächsten dunkleren Palettenton nehmen (Near-White-Korridor). */
function clampLuma(rgba) {
  let changed = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < ALPHA_CUT) continue;
    if (luma(rgba[i], rgba[i + 1], rgba[i + 2]) <= LUMA_MAX) continue;
    let best = -1;
    let bestD = Infinity;
    for (let p = 0; p < PAL.length; p++) {
      if (luma(PAL[p][0], PAL[p][1], PAL[p][2]) > LUMA_MAX) continue;
      const d = dist2([rgba[i], rgba[i + 1], rgba[i + 2]], PAL[p]);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best >= 0) {
      rgba[i] = PAL[best][0];
      rgba[i + 1] = PAL[best][1];
      rgba[i + 2] = PAL[best][2];
      changed++;
    }
  }
  return changed;
}

/** Sichtbare 8er-Komponenten (für Despeckle/Insel-Zensus). */
function components(rgba, w, h) {
  const seen = new Uint8Array(w * h);
  const comps = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || rgba[i * 4 + 3] < ALPHA_CUT) continue;
    seen[i] = 1;
    const stack = [i];
    const cells = [];
    while (stack.length) {
      const p = stack.pop();
      cells.push(p);
      const x = p % w;
      const y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (seen[q] || rgba[q * 4 + 3] < ALPHA_CUT) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    comps.push(cells);
  }
  return comps;
}

const GLINT_MIN_LUMA = 140;
/** Dunkle Inseln ≤ 2 px entfernen; helle Glanz-Inseln bleiben (ART.md Regel 4). */
function despeckleDark(rgba, w, h) {
  const comps = components(rgba, w, h).sort((a, b) => b.length - a.length);
  let removed = 0;
  for (const c of comps.slice(1)) {
    if (c.length > 2) continue;
    let s = 0;
    for (const p of c) s += luma(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
    if (s / c.length >= GLINT_MIN_LUMA) continue;
    for (const p of c) rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = rgba[p * 4 + 3] = 0;
    removed++;
  }
  return removed;
}

/** 1-px-Kontur: sichtbarer Pixel mit transparentem 4er-Nachbarn. */
/* Für additive Sprites ist eine schwarze Linie unsichtbar; der dunkelste
 * Warmton (15 emberDark) gibt dennoch die geforderte 1-px-Kante und bleibt
 * im selben Farbklima wie die bestehenden Einschläge. */
const CONTOUR_TONE = 15;
function contour(rgba, w, h, tone = CONTOUR_TONE) {
  const set = [];
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] < ALPHA_CUT) continue;
    const x = i % w;
    const y = (i / w) | 0;
    if (
      (x > 0 && rgba[(i - 1) * 4 + 3] < ALPHA_CUT) ||
      (x < w - 1 && rgba[(i + 1) * 4 + 3] < ALPHA_CUT) ||
      (y > 0 && rgba[(i - w) * 4 + 3] < ALPHA_CUT) ||
      (y < h - 1 && rgba[(i + w) * 4 + 3] < ALPHA_CUT)
    ) {
      set.push(i);
    }
  }
  for (const i of set) {
    rgba[i * 4] = PAL[tone][0];
    rgba[i * 4 + 1] = PAL[tone][1];
    rgba[i * 4 + 2] = PAL[tone][2];
    rgba[i * 4 + 3] = 255;
  }
  return set.length;
}

/** Alle sichtbaren Komponenten ≤ maxPx außer der größten entfernen (Doodles). */
function removeSmallIslands(rgba, w, h, maxPx) {
  const comps = components(rgba, w, h).sort((a, b) => b.length - a.length);
  let removed = 0;
  for (const c of comps.slice(1)) {
    if (c.length > maxPx) continue;
    for (const p of c) rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = rgba[p * 4 + 3] = 0;
    removed++;
  }
  return removed;
}

/**
 * Einen Ton von außen auf eine ABSOLUTE Pixelzahl abschmelzen (Randpixel zu
 * `replacement`). Absolute Zahl (nicht Anteil) macht den Bake idempotent:
 * ein zweiter Lauf findet die Zielmenge und ändert nichts mehr. Max. 40 Runden.
 */
function erodeTone(rgba, tone, targetCount, replacement) {
  const key = `${PAL[tone][0]},${PAL[tone][1]},${PAL[tone][2]}`;
  const isTone = (i) =>
    rgba[i * 4 + 3] >= ALPHA_CUT && `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}` === key;
  let count = 0;
  for (let i = 0; i < TILE * TILE; i++) if (isTone(i)) count++;
  const target = targetCount;
  let pass = 0;
  while (count > target && pass++ < 40) {
    const edge = [];
    for (let i = 0; i < TILE * TILE; i++) {
      if (!isTone(i)) continue;
      const x = i % TILE;
      const y = (i / TILE) | 0;
      if (
        (x > 0 && !isTone(i - 1)) ||
        (x < TILE - 1 && !isTone(i + 1)) ||
        (y > 0 && !isTone(i - TILE)) ||
        (y < TILE - 1 && !isTone(i + TILE))
      ) {
        edge.push(i);
      }
    }
    if (!edge.length) break;
    for (const i of edge) {
      rgba[i * 4] = PAL[replacement][0];
      rgba[i * 4 + 1] = PAL[replacement][1];
      rgba[i * 4 + 2] = PAL[replacement][2];
    }
    count -= edge.length;
  }
  return { before: count, passes: pass };
}

export function measure(rgba, w = TILE, h = TILE) {
  const colors = new Set();
  let semi = 0;
  let visible = 0;
  let maxLuma = 0;
  let nearWhite = 0;
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    if (a > 0 && a < 255) semi++;
    if (a < ALPHA_CUT) continue;
    visible++;
    colors.add(`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`);
    const L = luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    if (L > maxLuma) maxLuma = L;
    if (L > LUMA_MAX) nearWhite++;
  }
  const comps = components(rgba, w, h).sort((a, b) => b.length - a.length);
  let darkLe2 = 0;
  let glints = 0;
  for (const c of comps.slice(1)) {
    if (c.length > 2) continue;
    let s = 0;
    for (const p of c) s += luma(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
    if (s / c.length >= GLINT_MIN_LUMA) glints++;
    else darkLe2++;
  }
  let palColors = 0;
  for (const key of colors) {
    const [r, g, b] = key.split(",").map(Number);
    if (PAL.some((p) => p[0] === r && p[1] === g && p[2] === b)) palColors++;
  }
  return {
    w,
    h,
    visiblePixels: visible,
    colorsVisible: colors.size,
    paletteColorsVisible: palColors,
    semiAlphaPixels: semi,
    maxLuma: +maxLuma.toFixed(2),
    nearWhitePixels: nearWhite,
    islands: comps.length,
    darkIslandsLe2: darkLe2,
    glintIslandsLe2: glints,
  };
}

/* ------------------------------------ prozedurale Einschläge (K4-Fix) --- */

/** 4×4-Supersampling: Mehrheitston je Pixel, harte Kante bei ≥ 50 % Deckung. */
function rasterTone(toneAt, contourTone) {
  const S = TILE;
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const counts = new Map();
      let n = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const t = toneAt(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4);
          if (t < 0) continue;
          n++;
          counts.set(t, (counts.get(t) ?? 0) + 1);
        }
      }
      if (n < 8) continue;
      let best = -1;
      let bestN = -1;
      for (const [t, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
        if (c > bestN) {
          bestN = c;
          best = t;
        }
      }
      const o = (y * S + x) * 4;
      out[o] = PAL[best][0];
      out[o + 1] = PAL[best][1];
      out[o + 2] = PAL[best][2];
      out[o + 3] = 255;
    }
  }
  contour(out, S, S, contourTone);
  despeckleDark(out, S, S);
  clampLuma(out);
  return out;
}

/**
 * lantern — organischer Laternen-Einschlag statt Zahnrad (AD-K4-Fix):
 * gefüllte dunkle Scheibe (kein Loch), zwei offene Lichtbögen mit
 * unregelmäßigem Rand, drei ungleiche Lichtstreifen, kleine Glutspäne.
 */
export function bakeLanternRgba() {
  const cx = 64;
  const cy = 64;
  const body = { topY: 44, botY: 84, halfTop: 11, halfBot: 16 };
  const rays = [
    { a: -Math.PI / 2, len: 14, w: 3.0 },
    { a: -Math.PI / 4, len: 11, w: 2.4 },
    { a: 0.05, len: 16, w: 3.2 },
    { a: Math.PI / 4, len: 10, w: 2.2 },
    { a: Math.PI / 2, len: 12, w: 2.8 },
    { a: 2.6, len: 13, w: 2.6 },
    { a: Math.PI, len: 9, w: 2.2 },
    { a: -2.55, len: 15, w: 2.8 },
  ];
  const chips = [
    [22, 34, 2],
    [104, 96, 2],
    [30, 100, 1.6],
  ];
  const toneAt = (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    // ungleiche Lichtstrahlen (hinter dem Körper)
    for (const ray of rays) {
      const ux = Math.cos(ray.a);
      const uy = Math.sin(ray.a);
      const along = dx * ux + dy * uy;
      if (along < 20 || along > 20 + ray.len) continue;
      const perp = Math.abs(-dx * uy + dy * ux);
      const halfW = 0.6 + (ray.w / 2) * (1 - (along - 20) / ray.len);
      if (perp <= halfW) return along > 20 + ray.len * 0.7 ? 19 : 20;
    }
    // Flamme im Körper
    if (Math.hypot(x - cx, y - 57) <= 5) return 13;
    if (Math.hypot(x - cx, y - 57) <= 8) return 22;
    // Körper (Trapez), Innenfläche heller als Rand
    if (y >= body.topY && y <= body.botY) {
      const t = (y - body.topY) / (body.botY - body.topY);
      const half = body.halfTop + (body.halfBot - body.halfTop) * t;
      const ax = Math.abs(x - cx);
      if (ax <= half) {
        if (ax > half - 1.2) return 19; // 1-px Innenrim
        return x < cx ? 21 : 19; // Lichtseite / Schattenseite
      }
    }
    // Deckel (Hals) + Boden
    if (y >= body.topY - 4 && y < body.topY && Math.abs(x - cx) <= 6) return 19;
    if (y > body.botY && y <= body.botY + 3 && Math.abs(x - cx) <= 9) return 15;
    // Bügel
    const handleR = Math.hypot(dx, y - body.topY);
    if (y < body.topY && y > body.topY - 15 && Math.abs(handleR - 11) <= 1.4) return 19;
    for (const [px, py, s] of chips) {
      if (Math.hypot(x - px, y - py) <= s) return 22;
    }
    return -1;
  };
  return rasterTone(toneAt, 16);
}

/**
 * wrath-pendulum — Einschlag mit Hierarchie statt gleichförmigem 16er-Stern:
 * ein dominanter langer Spike (einseitig hotRed), zwei mittlere, mehrere
 * kurze; Zentrum leicht aus der Mitte; zwei Punkte statt „+"-Sparkles.
 */
export function bakeWrathPendulumRgba() {
  const cx = 72.5;
  const cy = 56.5;
  const spikes = [
    { a: -2.62, len: 48, w: 13.0, hot: true },
    { a: 0.42, len: 46, w: 8.0 },
    { a: 2.02, len: 42, w: 7.5 },
    { a: -1.18, len: 30, w: 6.0 },
    { a: 3.3, len: 28, w: 5.0 },
    { a: 1.22, len: 24, w: 4.6 },
    { a: -0.36, len: 20, w: 4.2 },
    { a: 2.62, len: 16, w: 3.6 },
  ];
  const dots = [
    [34, 84, 2],
    [106, 78, 2],
  ];
  const toneAt = (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const r = Math.hypot(dx, dy);
    if (r <= 7) return 22;
    if (r <= 15) return x > cx && y > cy && r > 11 ? 17 : 20;
    if (r <= 18) return 19;
    for (const s of spikes) {
      const ux = Math.cos(s.a);
      const uy = Math.sin(s.a);
      const along = dx * ux + dy * uy;
      if (along <= 0 || along > s.len) continue;
      const perp = -dx * uy + dy * ux;
      const halfW = 0.5 + (s.w / 2) * (1 - along / s.len);
      if (Math.abs(perp) <= halfW) {
        if (s.hot && perp < -halfW * 0.15 && along > 4) return 26;
        return along < 8 ? 20 : 19;
      }
    }
    for (const [px, py, rad] of dots) {
      if (Math.hypot(x - px, y - py) <= rad) return 21;
    }
    return -1;
  };
  return rasterTone(toneAt, 15);
}

/**
 * thorn-storm — 5 ungleiche, gebogene Dornenranken (Basis 5–6 px → 1 px
 * Spitze, ungleiche Winkel/Längen) statt 16 gleichförmiger Speichen; zwei
 * abspringende Dornen-Chips, kleiner Glutkern.
 */
export function bakeThornStormRgba() {
  const cx = 62;
  const cy = 66;
  const thorns = [
    { a: 0.1, bend: 0.3, len: 52, w: 9 },
    { a: 0.95, bend: -0.28, len: 38, w: 7 },
    { a: 1.75, bend: 0.32, len: 46, w: 8 },
    { a: 2.55, bend: -0.3, len: 56, w: 9 },
    { a: 3.4, bend: 0.34, len: 40, w: 7 },
    { a: 4.2, bend: -0.26, len: 48, w: 8 },
    { a: 5.0, bend: 0.3, len: 34, w: 6 },
    { a: 5.75, bend: -0.34, len: 44, w: 8 },
  ];
  const barbs = [0.42, 0.66];
  const chips = [
    [26, 34, 1.5],
    [100, 98, 1.2],
  ];
  const toneAt = (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const cr = Math.hypot(dx, dy);
    if (cr <= 4) return 22;
    if (cr <= 7) return 20;
    if (cr <= 9) return 17;
    let bestT = -1;
    let bestSide = 0;
    let inBarb = false;
    for (const v of thorns) {
      for (let k = 0; k <= 48; k++) {
        const t = k / 48;
        const ang = v.a + v.bend * t * t;
        const rr = 6 + v.len * t;
        const px = cx + rr * Math.cos(ang);
        const py = cy + rr * Math.sin(ang);
        const halfW = 1.0 + (v.w / 2) * (1 - t);
        if (Math.hypot(x - px, y - py) <= halfW && t > bestT) {
          bestT = t;
          bestSide = ((x - px) * -Math.sin(ang) + (y - py) * Math.cos(ang)) / Math.max(0.6, halfW);
        }
      }
      // Seiten-Dornen (Widerhaken) an zwei Stellen, alternierend
      barbs.forEach((bt, bi) => {
        const ang = v.a + v.bend * bt * bt;
        const rr = 6 + v.len * bt;
        const side = (bi === 0 ? 1 : -1) * (v.bend >= 0 ? 1 : -1);
        const bl = 6 + 8 * (1 - bt);
        for (let s = 0; s <= 8; s++) {
          const st = s / 8;
          const bx = cx + rr * Math.cos(ang);
          const by = cy + rr * Math.sin(ang);
          const px = bx + (Math.cos(ang) * 0.35 - Math.sin(ang) * side) * bl * st;
          const py = by + (Math.sin(ang) * 0.35 + Math.cos(ang) * side) * bl * st;
          const hw = 2.0 * (1 - st) + 0.6;
          if (Math.hypot(x - px, y - py) <= hw) inBarb = true;
        }
      });
    }
    if (bestT >= 0) {
      if (bestSide > 0.35) return 31; // Lichtkante
      if (bestSide < -0.3) return 29; // Schattenseite
      return 30;
    }
    if (inBarb) return 31;
    for (const [px, py, rad] of chips) {
      if (Math.hypot(x - px, y - py) <= rad) return 31;
    }
    return -1;
  };
  return rasterTone(toneAt, 28);
}
/** Alle Pixel eines Palettentons durch einen anderen ersetzen (Farb-Fix). */
function replaceTone(rgba, from, to) {
  let n = 0;
  for (let i = 0; i < TILE * TILE; i++) {
    if (rgba[i * 4 + 3] < ALPHA_CUT) continue;
    if (rgba[i * 4] !== PAL[from][0] || rgba[i * 4 + 1] !== PAL[from][1] || rgba[i * 4 + 2] !== PAL[from][2]) continue;
    rgba[i * 4] = PAL[to][0];
    rgba[i * 4 + 1] = PAL[to][1];
    rgba[i * 4 + 2] = PAL[to][2];
    n++;
  }
  return n;
}

/** Phoenix: Weißkern verkleinern + lose Doodle-Inseln entfernen (AD-Fix). */
export function bakePhoenixRgba() {
  const file = join(FX_DIR, "phoenix-einschlag-f0.png");
  const img = decodePng(readFileSync(file), file);
  const rgba = normalizeExisting(Uint8Array.from(img.rgba));
  removeSmallIslands(rgba, TILE, TILE, 80);
  // Absolute Ziele (gemessen nach dem ersten Kern-Fix): idempotent.
  erodeTone(rgba, 13, 18, 22);
  erodeTone(rgba, 22, 99999, 21); // Kern bereits reduziert; Zungen nicht wieder abschmelzen (Idempotenz)
  replaceTone(rgba, 9, 17); // kalte paleMist-Sprenkel -> Glut
  erodeTone(rgba, 13, 0, 22); // Innenraute auflösen
  // 3 Glut-Zungen in die große Amber-Fläche (Struktur statt Ein-Ton-Platte)
  const tongues = [
    { x: 56, w: 1, y0: 30, y1: 58 },
    { x: 64, w: 2, y0: 26, y1: 56 },
    { x: 71, w: 1, y0: 32, y1: 60 },
  ];
  for (const tg of tongues) {
    for (let y = tg.y0; y <= tg.y1; y++) {
      for (let dx = -tg.w; dx <= tg.w; dx++) {
        const x = tg.x + dx;
        const i = y * TILE + x;
        if (rgba[i * 4 + 3] < ALPHA_CUT) continue;
        if (rgba[i * 4] === PAL[21][0] && rgba[i * 4 + 1] === PAL[21][1] && rgba[i * 4 + 2] === PAL[21][2]) {
          rgba[i * 4] = PAL[22][0];
          rgba[i * 4 + 1] = PAL[22][1];
          rgba[i * 4 + 2] = PAL[22][2];
        }
      }
    }
  }
  return rgba;
}

/* ------------------------------------------------------------- Bake ------ */

/** Ein Quell-Tile auf den Vertrag normalisieren (Pixel bleiben inhaltlich gleich). */
function normalizeExisting(rgba) {
  snapPalette(rgba);
  despeckleDark(rgba, TILE, TILE);
  clampLuma(rgba);
  return rgba;
}

/** Prozedurale/gefixte Generatoren (Rest: vorhandenes Artwork normalisieren). */
const EVO_GENERATORS = {
  "lantern-einschlag": () => ({ rgba: bakeLanternRgba(), source: "prozedural (Skript)" }),
  "wrath-pendulum-einschlag": () => ({ rgba: bakeWrathPendulumRgba(), source: "prozedural (Skript)" }),
  "thorn-storm-einschlag": () => ({ rgba: bakeThornStormRgba(), source: "prozedural (Skript)" }),
  "phoenix-einschlag": () => ({ rgba: bakePhoenixRgba(), source: "Artwork + Kern-Fix (Skript)" }),
};

/** Die 5 neuen Einschlag-Tiles als { name → RGBA8-Puffer } (deterministisch). */
export function bakeFive() {
  const out = [];
  for (const name of EVO_HIT_TILES) {
    let rgba;
    let source;
    const gen = EVO_GENERATORS[name];
    if (gen) {
      ({ rgba, source } = gen());
    } else {
      const file = join(FX_DIR, `${name}-f0.png`);
      if (!existsSync(file)) throw new Error(`Quelle fehlt: ${file}`);
      const img = decodePng(readFileSync(file), file);
      if (img.w !== TILE || img.h !== TILE) throw new Error(`${file}: ${img.w}×${img.h}, erwartet 128×128`);
      rgba = normalizeExisting(Uint8Array.from(img.rgba));
      source = "vorhandenes Artwork, neu kodiert";
    }
    out.push({ name, source, rgba, png: encodePng(TILE, TILE, rgba) });
  }
  return out;
}

function writeSheet(tiles, path) {
  const pad = 4;
  const W = tiles.length * (TILE + pad);
  const H = TILE + pad * 2;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 14;
    out[i + 1] = 12;
    out[i + 2] = 20;
    out[i + 3] = 255;
  }
  tiles.forEach((t, idx) => {
    const ox = idx * (TILE + pad);
    const oy = pad;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const si = (y * TILE + x) * 4;
        if (t.rgba[si + 3] === 0) continue;
        const di = ((oy + y) * W + ox + x) * 4;
        out[di] = t.rgba[si];
        out[di + 1] = t.rgba[si + 1];
        out[di + 2] = t.rgba[si + 2];
        out[di + 3] = 255;
      }
    }
  });
  writeFileSync(path, encodePng(W, H, out));
  return { file: basename(path), w: W, h: H, tiles: tiles.length };
}

/** Atlas-Geometrie + VRAM (RGBA8, ohne Mips im FX-Pfad) aus den Konstanten. */
export function atlasBudget() {
  const w = TILE * ATLAS_COLS;
  const h = TILE * ATLAS_ROWS;
  const rgba8 = w * h * 4;
  const withMips = Math.round(rgba8 * (4 / 3));
  return {
    cols: ATLAS_COLS,
    rows: ATLAS_ROWS,
    slots: ATLAS_SLOTS,
    used: TILES_USED,
    free: ATLAS_SLOTS - TILES_USED,
    widthPx: w,
    heightPx: h,
    rgba8Bytes: rgba8,
    rgba8MiB: +(rgba8 / 1048576).toFixed(3),
    withMipsBytes: withMips,
    withMipsMiB: +(withMips / 1048576).toFixed(3),
    basisBytes: 1024 * 1024 * 4,
    deltaBytes: rgba8 - 1024 * 1024 * 4,
    deltaMiB: +((rgba8 - 1024 * 1024 * 4) / 1048576).toFixed(3),
    format: "RGBA8 CanvasTexture, generateMipmaps=false (kein ASTC im FX-Pfad)",
  };
}

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  const eq = hit.indexOf("=");
  return eq >= 0 ? hit.slice(eq + 1) : true;
}

function sha(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

const IS_MAIN = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (IS_MAIN) {
  const BAKE = Boolean(arg("bake", false));
  const OUT = resolve(String(arg("out", OUT_DEFAULT)));
  mkdirSync(OUT, { recursive: true });

  const first = bakeFive();
  const second = bakeFive();
  const deterministic = first.every((t, i) => sha(t.png) === sha(second[i].png));

  if (BAKE) {
    for (const t of first) writeFileSync(join(FX_DIR, `${t.name}-f0.png`), t.png);
  }

  const entries = first.map((t, i) => ({
    name: t.name,
    source: t.source,
    tile: 59 + 5 + i,
    bytes: t.png.length,
    sha256: sha(t.png),
    ...measure(t.rgba),
  }));
  const bad = entries.filter(
    (e) =>
      e.colorsVisible > MAX_TONES ||
      e.paletteColorsVisible !== e.colorsVisible ||
      e.semiAlphaPixels !== 0 ||
      e.maxLuma > LUMA_MAX ||
      e.darkIslandsLe2 !== 0 ||
      e.w !== TILE ||
      e.h !== TILE,
  );
  const sheet = writeSheet(first, join(OUT, "evo-einschlag-sheet.png"));
  const report = {
    script: "scripts/m11-fx-hit-evo-atlas-bake.mjs",
    at: new Date().toISOString(),
    paletteSsot: "src/palette.ts",
    tilePx: TILE,
    constants: { alphaCut: ALPHA_CUT, maxTones: MAX_TONES, lumaMax: LUMA_MAX, contourTone: CONTOUR_TONE },
    atlas: atlasBudget(),
    deterministic,
    bad: bad.map((b) => b.name),
    entries,
    sheet,
  };
  writeFileSync(join(OUT, "evo-atlas-bake-report.json"), JSON.stringify(report, null, 2));
  console.log(`bake: ${entries.length} Tiles → ${BAKE ? FX_DIR : "(nur Report)"}`);
  console.log(`deterministisch: ${deterministic}`);
  console.log(JSON.stringify(report.atlas, null, 2));
  for (const e of entries) {
    console.log(
      `${e.name} tile=${e.tile} colors=${e.colorsVisible} pal=${e.paletteColorsVisible} `
        + `semi=${e.semiAlphaPixels} maxLuma=${e.maxLuma} darkLe2=${e.darkIslandsLe2} vis=${e.visiblePixels}`,
    );
  }
  console.log(`Verstoesse: ${bad.length}${bad.length ? ` (${bad.map((b) => b.name).join(", ")})` : ""}`);
  if (bad.length || !deterministic) process.exitCode = 1;
}

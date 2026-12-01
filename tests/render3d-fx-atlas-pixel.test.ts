/**
 * tests/render3d-fx-atlas-pixel.test.ts — Lane m11-render3d-fx-atlas-pixel (K4).
 *
 * Vertrag der 83 Waffen-/Evo-FX-Sprites (`public/v2/fx/*.png`) nach dem
 * Rebake (AD-Befund der Vorgänger-Lane: 512er Malkunst auf 128er-Tiles →
 * Mixel/weiche Kanten, Treffer als weiße Kapseln):
 *
 *  1. genau die 83 Dateien (keine gelöscht/umbenannt/neu), RGBA8, 128×128
 *     (== FX_SPRITE_TILE_PX des Renderers, damit drawImage 1:1 ist),
 *  2. sichtbare Farben ≤ 8 (Palette aus dem Sprite selbst, vormultipliziert),
 *  3. halbtransparente Pixel == 0 (harte Alpha-Kante bei 25 % Deckung),
 *  4. kein sichtbares Pixel mit Rec.709-Luma > 250 (Near-White-Korridor),
 *  5. Alpha-BBox (Deckung ≥ 64) je Achse innerhalb ±15 % der Vorher-Box
 *     (Form/Silhouette erhalten).
 *
 * Läuft OHNE Renderer/WebGL: Bytes + zlib-Decode (Muster der bestehenden
 * Atlas-Tests). Vorher-BBox = Messung K1 (`fx-atlas-vorher.json`, effektives
 * 128er-Raster, gleiche Schwelle) — hier eingefroren, damit der Test ohne
 * Beleg-Ordner läuft.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readdirSync, readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { inflateSync } from "node:zlib";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";

import { FX_SPRITE_TILE_PX } from "../src/render3d/fx";

const DIR = fileURLToPath(new URL("../public/v2/fx", import.meta.url));
const TILE = 128;
const MAX_TONES = 8;
const LUMA_MAX = 250;
/** Sichtbarkeits-/BBox-Schwelle (identisch mit Rebake-Skript, 25 % Deckung). */
const ALPHA_CUT = 64;
const BBOX_TOLERANCE = 0.15;

/** Rec.709-Luma — identisch mit scripts/m11-fx-atlas-pixel-rebake.mjs. */
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Vorher-Alpha-BBox je Sprite [x, y, w, h] (K1-Nachtrag, Deckung ≥ 64). */
const BEFORE_BBOX: Readonly<Record<string, readonly [number, number, number, number]>> = {
  "ember-einschlag-f0": [10, 8, 110, 112],
  "ember-projektil-f0": [3, 16, 116, 97],
  "ember-projektil-f1": [0, 17, 123, 94],
  "ember-projektil-f2": [0, 13, 122, 103],
  "ember-projektil-f3": [4, 12, 114, 106],
  "eternal-winter-aura-f0": [5, 13, 114, 97],
  "eternal-winter-aura-f1": [6, 12, 115, 99],
  "eternal-winter-aura-f2": [4, 11, 118, 101],
  "eternal-winter-aura-f3": [3, 10, 119, 103],
  "eternal-winter-aura-f4": [1, 10, 121, 103],
  "eternal-winter-aura-f5": [1, 10, 121, 103],
  "eternal-winter-aura-f6": [2, 11, 120, 101],
  "eternal-winter-aura-f7": [2, 12, 119, 99],
  "eternal-winter-einschlag-f0": [14, 22, 100, 82],
  "eternal-winter-eisspitzen-f0": [4, 4, 120, 121],
  "flail-einschlag-f0": [4, 4, 120, 121],
  "flail-kugel-f0": [17, 18, 94, 93],
  "flail-schwung-f0": [9, 21, 114, 92],
  "flail-schwung-f1": [6, 20, 117, 96],
  "flail-schwung-f2": [6, 19, 119, 97],
  "flail-schwung-f3": [5, 19, 122, 97],
  "flail-schwung-f4": [7, 19, 120, 94],
  "flail-schwung-f5": [9, 20, 118, 91],
  "frost-einschlag-f0": [12, 12, 100, 106],
  "frost-nova-ring-f0": [5, 4, 118, 119],
  "frost-nova-ring-f1": [4, 4, 120, 120],
  "frost-nova-ring-f2": [3, 3, 122, 122],
  "frost-nova-ring-f3": [2, 2, 124, 124],
  "frost-nova-ring-f4": [2, 1, 125, 125],
  "frost-nova-ring-f5": [2, 2, 124, 124],
  "frost-nova-ring-f6": [3, 3, 122, 122],
  "frost-nova-ring-f7": [4, 4, 120, 120],
  "lantern-orb-f0": [47, 2, 35, 116],
  "lantern-orbit-aura-f0": [17, 9, 96, 110],
  "lantern-orbit-aura-f1": [15, 8, 99, 112],
  "lantern-orbit-aura-f2": [14, 7, 101, 114],
  "lantern-orbit-aura-f3": [14, 6, 102, 116],
  "lantern-orbit-aura-f4": [15, 7, 100, 114],
  "lantern-orbit-aura-f5": [17, 8, 97, 112],
  "phoenix-einschlag-f0": [15, 9, 97, 110],
  "phoenix-vogel-f0": [5, 3, 118, 122],
  "phoenix-vogel-f1": [9, 0, 118, 126],
  "phoenix-vogel-f2": [7, 0, 120, 127],
  "phoenix-vogel-f3": [4, 0, 123, 128],
  "phoenix-vogel-f4": [2, 0, 124, 128],
  "phoenix-vogel-f5": [2, 0, 122, 128],
  "phoenix-vogel-f6": [1, 0, 121, 127],
  "phoenix-vogel-f7": [1, 0, 119, 126],
  "soul-beacon-aura-f0": [14, 6, 98, 112],
  "soul-beacon-seele-f0": [35, 5, 66, 114],
  "soul-beacon-seele-f1": [35, 4, 69, 116],
  "soul-beacon-seele-f2": [34, 3, 69, 118],
  "soul-beacon-seele-f3": [33, 1, 70, 121],
  "soul-beacon-seele-f4": [33, 2, 68, 119],
  "soul-beacon-seele-f5": [32, 4, 67, 116],
  "storm-blitz-f0": [29, 3, 70, 123],
  "storm-blitz-f1": [29, 2, 71, 125],
  "storm-blitz-f2": [27, 0, 74, 128],
  "storm-blitz-f3": [28, 1, 74, 127],
  "storm-einschlag-f0": [15, 7, 97, 115],
  "thorn-einschlag-f0": [12, 11, 104, 107],
  "thorn-projektil-f0": [13, 18, 101, 84],
  "thorn-storm-einschlag-f0": [4, 5, 120, 120],
  "thorn-storm-wirbel-f0": [12, 11, 110, 107],
  "thorn-storm-wirbel-f1": [11, 11, 111, 109],
  "thorn-storm-wirbel-f2": [10, 10, 113, 110],
  "thorn-storm-wirbel-f3": [9, 9, 115, 112],
  "thorn-storm-wirbel-f4": [8, 8, 117, 113],
  "thorn-storm-wirbel-f5": [9, 9, 116, 111],
  "thorn-storm-wirbel-f6": [10, 10, 114, 109],
  "thorn-storm-wirbel-f7": [11, 10, 113, 108],
  "thunder-seal-bodensiegel-f0": [13, 12, 103, 103],
  "thunder-seal-bodensiegel-f1": [11, 11, 107, 105],
  "thunder-seal-bodensiegel-f2": [10, 9, 109, 109],
  "thunder-seal-bodensiegel-f3": [11, 11, 107, 105],
  "thunder-seal-kettenblitz-f0": [3, 7, 121, 109],
  "wrath-pendulum-einschlag-f0": [15, 10, 98, 108],
  "wrath-pendulum-ringschlag-f0": [14, 13, 101, 103],
  "wrath-pendulum-ringschlag-f1": [11, 11, 104, 105],
  "wrath-pendulum-ringschlag-f2": [11, 11, 105, 106],
  "wrath-pendulum-ringschlag-f3": [11, 10, 107, 109],
  "wrath-pendulum-ringschlag-f4": [12, 11, 105, 106],
  "wrath-pendulum-ringschlag-f5": [13, 10, 104, 108],
};

const NAMES = Object.keys(BEFORE_BBOX).sort();

/** Minimaler PNG-Decoder für RGBA8 non-interlaced (Format der FX-Sprites). */
function decodePng(path: string): { w: number; h: number; rgba: Uint8Array } {
  const d = readFileSync(path);
  expect(d.readUInt32BE(0), "PNG-Signatur").toBe(0x89504e47);
  const w = d.readUInt32BE(16);
  const h = d.readUInt32BE(20);
  expect(d[24], "8-bit").toBe(8);
  expect(d[25], "RGBA").toBe(6);
  expect(d[28], "non-interlaced").toBe(0);
  const idat: Uint8Array[] = [];
  let idatLen = 0;
  for (let off = 8; off < d.length; ) {
    const len = d.readUInt32BE(off);
    const type = d.toString("ascii", off + 4, off + 8);
    if (type === "IDAT") {
      idat.push(d.subarray(off + 8, off + 8 + len));
      idatLen += len;
    }
    off += 12 + len;
  }
  const packed = new Uint8Array(idatLen);
  let po = 0;
  for (const ch of idat) {
    packed.set(ch, po);
    po += ch.length;
  }
  const raw = inflateSync(packed) as unknown as Uint8Array;
  const stride = w * 4;
  const out = new Uint8Array(w * h * 4);
  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      cur[x] = v & 0xff;
    }
  }
  return { w, h, rgba: out };
}

interface SpriteStats {
  colors: number;
  semiAlpha: number;
  /** transparente Pixel mit RGB != 0 (additiver Shader ignoriert Alpha -> Geister) */
  ghost: number;
  maxLuma: number;
  bbox: { x: number; y: number; w: number; h: number };
}

function stats(rgba: Uint8Array, w: number, h: number): SpriteStats {
  const colors = new Set<number>();
  let semiAlpha = 0;
  let ghost = 0;
  let maxLuma = 0;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = rgba[i + 3];
      if (a > 0 && a < 255) semiAlpha++;
      if (a === 0 && (rgba[i] | rgba[i + 1] | rgba[i + 2]) !== 0) ghost++;
      if (a < ALPHA_CUT) continue;
      colors.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
      const L = luma(rgba[i], rgba[i + 1], rgba[i + 2]);
      if (L > maxLuma) maxLuma = L;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return {
    colors: colors.size,
    semiAlpha,
    ghost,
    maxLuma,
    bbox: maxX < 0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
  };
}

describe("m11-fx-atlas-pixel — 83 FX-Sprites spielgerecht gerastert", () => {  it("genau die 83 Vertrags-Dateien liegen vor (keine gelöscht/umbenannt/neu)", () => {
    const onDisk = readdirSync(DIR).filter((f: string) => f.endsWith(".png")).sort();
    expect(onDisk).toEqual(NAMES.map((n) => `${n}.png`));
    expect(NAMES).toHaveLength(83);
  });

  it("Tile-Größe des Renderers == Sprite-Größe (drawImage 1:1, kein Upscale)", () => {
    expect(FX_SPRITE_TILE_PX).toBe(TILE);
  });

  it.each(NAMES)("%s: 128×128, ≤ 8 Farben, harte Alpha, luma ≤ 250, Form ±15 %", (name) => {
    const img = decodePng(`${DIR}/${name}.png`);
    expect([img.w, img.h], name).toEqual([TILE, TILE]);
    const s = stats(img.rgba, img.w, img.h);
    expect(s.colors, `${name}: sichtbare Farben`).toBeLessThanOrEqual(MAX_TONES);
    expect(s.semiAlpha, `${name}: halbtransparente Pixel`).toBe(0);
    // Additiver Shader liest tex.rgb ohne Alpha: transparente Pixel müssen RGB 0 sein.
    expect(s.ghost, `${name}: transparente Pixel mit RGB != 0`).toBe(0);
    expect(s.maxLuma, `${name}: luma > ${LUMA_MAX}`).toBeLessThanOrEqual(LUMA_MAX);
    const [bx, by, bw, bh] = BEFORE_BBOX[name];
    // Form bleibt an Ort und Stelle: Ursprung und Größe je Achse ±15 %.
    expect(Math.abs(s.bbox.x - bx), `${name}: BBox-x ${s.bbox.x} vs ${bx}`).toBeLessThanOrEqual(BBOX_TOLERANCE * bw);
    expect(Math.abs(s.bbox.y - by), `${name}: BBox-y ${s.bbox.y} vs ${by}`).toBeLessThanOrEqual(BBOX_TOLERANCE * bh);
    expect(Math.abs(s.bbox.w - bw) / bw, `${name}: BBox-Breite ${s.bbox.w} vs ${bw}`).toBeLessThanOrEqual(BBOX_TOLERANCE);
    expect(Math.abs(s.bbox.h - bh) / bh, `${name}: BBox-Höhe ${s.bbox.h} vs ${bh}`).toBeLessThanOrEqual(BBOX_TOLERANCE);
  });
});

/* --------------------------------------------------------------------------
 * K3 Feinschliff-Vertrag (Lane m11-render3d-fx-atlas-feinschliff, 01.12.)
 *
 * K1-Baseline der ausgelieferten Sprites (Commit vor dem Fix, Beleg
 * ~/games/.evidence/m11-render3d-fx-atlas-feinschliff/fx-atlas-census-baseline.json):
 *   - Inseln ≤ 2 px: 391 Stück in 38/83 Sprites, u. a. frost-nova-ring-f0 18,
 *     soul-beacon-aura-f0 14, wrath-pendulum-ringschlag-f0 11.
 *   - Ringband `thunder-seal-bodensiegel`: 7/11/11/12 2-Ton-Flecken-Cluster
 *     mit Kantenlänge > 4 px (max. Kante 11/6/12/7) — Definition K1 geschärft
 *     auf den dunklen Patch-Ton des Rings (die weitere Definition "Ton ≠
 *     3×3-Mehrheitston" zählte 54/47/62/55 inkl. normaler Schattierung).
 *   - `storm-blitz-f0..f3` Rand-Kontrast (Kern gegen 1–2-px-Ring, 3× nearest
 *     wie im 1280×720-Bild): 28,46 / 16,84 / 18,06 / 16,52 %; Fastweiß-Anteil
 *     (Luma > 190) 38,7 / 38,9 / 37,2 / 37,5 %.
 * ------------------------------------------------------------------------ */

/** 8-Konnektivitäts-Inseln sichtbarer Pixel (α ≥ ALPHA_CUT) → Größen. */
function islandSizes(rgba: Uint8Array, w: number, h: number): number[] {
  const seen = new Uint8Array(w * h);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || rgba[i * 4 + 3] < ALPHA_CUT) continue;
    seen[i] = 1;
    stack.length = 0;
    stack.push(i);
    let n = 0;
    while (stack.length) {
      const p = stack.pop() as number;
      n++;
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
    sizes.push(n);
  }
  return sizes;
}

const MAX_GLINTS = 8;
/** Glanz-Schwelle (identisch mit dem Rebake-Skript). */
const GLINT_MIN_LUMA = 140;

/**
 * Inseln ≤ 2 px (ohne die größte Komponente) klassifiziert: `dark` = mittlere
 * Luma < GLINT_MIN_LUMA (Dreck), `glints` = helle Glanz-Inseln.
 */
function tinyIslands(rgba: Uint8Array, w: number, h: number) {
  const comps = visibleComponents(rgba, w, h);
  comps.sort((a, b) => b.length - a.length);
  const small = comps.slice(1).filter((c) => c.length <= 2);
  let dark = 0;
  let glints = 0;
  for (const c of small) {
    let s = 0;
    for (const p of c) s += luma(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
    if (s / c.length >= GLINT_MIN_LUMA) glints++;
    else dark++;
  }
  return { dark, glints };
}

/** 8-Konnektivitäts-Komponenten sichtbarer Pixel (Größe absteigend). */
function visibleComponents(rgba: Uint8Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(w * h);
  const comps: number[][] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || rgba[i * 4 + 3] < ALPHA_CUT) continue;
    seen[i] = 1;
    stack.length = 0;
    stack.push(i);
    const cells: number[] = [];
    while (stack.length) {
      const p = stack.pop() as number;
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

/** Alpha-BBox (Deckung ≥ ALPHA_CUT) — identisch mit Rebake-/Census-Skript. */
function alphaBBox(rgba: Uint8Array, w: number, h: number) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] < ALPHA_CUT) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * 2-Ton-Flecken im Ringband (Annulus ≥ 0,62·R um die BBox-Mitte), Definition
 * wie im Rebake-Skript (AD-Runde 1 geschärft): "2-Ton-Patch" = Cluster des
 * dunklen Ringband-Tons (Luma < 90, ≥ 100 px im Band); Fleck > 4 px =
 * Cluster-BBox-Kante > 4 px. K1-Baseline (Sprites vor dem Fix): 7/11/11/12
 * Cluster, größte Kante 11/6/12/7 px, Patch-Pixel in großen Clustern 58/75/103/99.
 */
function ringFlecks(rgba: Uint8Array, w: number, h: number) {
  const bbox = alphaBBox(rgba, w, h);
  const cx = bbox.x + (bbox.w - 1) / 2;
  const cy = bbox.y + (bbox.h - 1) / 2;
  const R = Math.max(bbox.w, bbox.h) / 2;
  const inRing = (x: number, y: number) => Math.hypot(x - cx, y - cy) >= 0.62 * R;
  const toneAt = (i: number) => `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`;
  const hist = new Map<string, number>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (rgba[i * 4 + 3] < ALPHA_CUT || !inRing(x, y)) continue;
      const k = toneAt(i);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  let patchTone: string | null = null;
  let patchN = 0;
  for (const [k, n] of hist) {
    const [r, g, b] = k.split(",").map(Number);
    if (luma(r, g, b) >= 90 || n < 100) continue;
    if (n > patchN) {
      patchTone = k;
      patchN = n;
    }
  }
  const noise = new Uint8Array(w * h);
  if (patchTone) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (rgba[i * 4 + 3] < ALPHA_CUT || !inRing(x, y)) continue;
        if (toneAt(i) === patchTone) noise[i] = 1;
      }
    }
  }
  const seen = new Uint8Array(w * h);
  let clusters = 0;
  let clustersGt4 = 0;
  let maxEdge = 0;
  for (let i = 0; i < w * h; i++) {
    if (!noise[i] || seen[i]) continue;
    seen[i] = 1;
    const stack = [i];
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    while (stack.length) {
      const p = stack.pop() as number;
      const x = p % w;
      const y = (p / w) | 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (noise[q] && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    clusters++;
    const edge = Math.max(maxX - minX + 1, maxY - minY + 1);
    if (edge > 4) clustersGt4++;
    if (edge > maxEdge) maxEdge = edge;
  }
  return { clusters, clustersGt4, maxEdge };
}

/**
 * Blitz-Lesbarkeit wie im 1280×720-Bild: Sprite 3× nearest (≈ Bild-px/Texel im
 * M25-Shot), Kern = hellste 2 % der sichtbaren Pixel, Ring = Chebyshev 1–2 px
 * um den Kern (ohne Kern, über Median·0,8). Rand-Kontrast = (Kern−Ring)/Ring.
 */
function stormEdge(rgba: Uint8Array, w: number, h: number) {
  const S = 3;
  const W = w * S;
  const H = h * S;
  const big = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = (y / S) | 0;
    for (let x = 0; x < W; x++) {
      const si = (sy * w + ((x / S) | 0)) * 4;
      const di = (y * W + x) * 4;
      big[di] = rgba[si];
      big[di + 1] = rgba[si + 1];
      big[di + 2] = rgba[si + 2];
      big[di + 3] = rgba[si + 3];
    }
  }
  const lum = (i: number) => luma(big[i], big[i + 1], big[i + 2]);
  const all: number[] = [];
  let nearWhite = 0;
  let visible = 0;
  for (let i = 0; i < W * H; i++) {
    if (big[i * 4 + 3] < ALPHA_CUT) continue;
    visible++;
    const L = lum(i * 4);
    all.push(L);
    if (L > 190) nearWhite++;
  }
  all.sort((a, b) => a - b);
  const median = all[(all.length / 2) | 0];
  const p98 = all[Math.min(all.length - 1, Math.floor(all.length * 0.98))];
  const coreThr = Math.max(p98, median + 40);
  const isCore = new Uint8Array(W * H);
  const coreL: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (big[i * 4 + 3] < ALPHA_CUT) continue;
      const L = lum(i * 4);
      if (L >= coreThr) {
        isCore[i] = 1;
        coreL.push(L);
      }
    }
  }
  const ringL: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!isCore[i]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx;
          if (isCore[q] || big[q * 4 + 3] < ALPHA_CUT) continue;
          const L = lum(q * 4);
          if (L >= median * 0.8) ringL.push(L);
        }
      }
    }
  }
  const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const coreLuma = mean(coreL);
  const ringLuma = mean(ringL);
  return {
    contrastPct: ((coreLuma - ringLuma) / Math.max(1, ringLuma)) * 100,
    coreLuma,
    ringLuma,
    nearWhiteShare: visible ? nearWhite / visible : 0,
  };
}

/** K1-Baseline (3× nearest) + gefordertes Delta aus dem Briefing (+30 %). */
const STORM_BASELINE_CONTRAST: Readonly<Record<string, number>> = {
  "storm-blitz-f0": 28.46,
  "storm-blitz-f1": 16.84,
  "storm-blitz-f2": 18.06,
  "storm-blitz-f3": 16.52,
};
const STORM_BASELINE_NEAR_WHITE = 0.35;

describe("m11-fx-atlas-feinschliff — Despeckle, Ringband, Blitz-Kante", () => {
  /**
   * K1-Vertrag nach AD-Runde 2 (K3): Die K1-Baseline zählte 391 Inseln ≤ 2 px in
   * 38/83 Sprites; gemessen sind 46–127 Luma (Sprenkel, tonal gleich ihrer
   * Umgebung) bzw. 143–206 (echte Glanz-Chips, ART.md Regel 4 erlaubt sie).
   * Vertrag: keine DUNKLE Insel ≤ 2 px (< 140 mittlere Luma), helle Glanz-Inseln
   * max. 8 je Sprite.
   */
  it.each(NAMES)("%s: keine dunklen Einzelpixel-Inseln (≤ 2 px, Luma < 140)", (name) => {
    const img = decodePng(`${DIR}/${name}.png`);
    const tiny = tinyIslands(img.rgba, img.w, img.h);
    expect(tiny.dark, `${name}: dunkle Inseln ≤ 2 px (K1-Baseline 391, davon dunkel)`).toBe(0);
    expect(tiny.glints, `${name}: helle Glanz-Inseln ≤ 2 px`).toBeLessThanOrEqual(MAX_GLINTS);
  });

  it.each(["thunder-seal-bodensiegel-f0", "thunder-seal-bodensiegel-f1", "thunder-seal-bodensiegel-f2", "thunder-seal-bodensiegel-f3"])(
    "%s: keine 2-Ton-Flecken > 4 px Kantenlänge im Ringband",
    (name) => {
      const img = decodePng(`${DIR}/${name}.png`);
      const r = ringFlecks(img.rgba, img.w, img.h);
      // K1-Baseline: 7/11/11/12 Cluster > 4 px, max. Kante 11/6/12/7.
      expect(r.clustersGt4, `${name}: Flecken-Cluster > 4 px`).toBe(0);
      expect(r.maxEdge, `${name}: größte Flecken-Kante`).toBeLessThanOrEqual(4);
    },
  );

  it.each(Object.keys(STORM_BASELINE_CONTRAST))("%s: Rand-Kontrast ≥ +30 % gegen K1-Baseline", (name) => {
    const img = decodePng(`${DIR}/${name}.png`);
    const e = stormEdge(img.rgba, img.w, img.h);
    const baseline = STORM_BASELINE_CONTRAST[name];
    expect(e.contrastPct, `${name}: Rand-Kontrast ${e.contrastPct.toFixed(2)} % (Baseline ${baseline} %)`).toBeGreaterThanOrEqual(
      baseline * 1.3,
    );
    // Fastweiß-Band (Luma > 190) ist der Mittelton-Body gewichen.
    expect(e.nearWhiteShare, `${name}: Fastweiß-Anteil`).toBeLessThanOrEqual(STORM_BASELINE_NEAR_WHITE);
  });

  /**
   * AD-Runde 2 (K1a/K2): Der Kern war neutral #fafafa (b−r = 0) — im Bild genau
   * der Knochenton, daher kein Luma-/Farbabstand. Vertrag: kühles Weiß mit
   * b−r ≥ 12, Kern ≤ 900 px, und keine 1-px-Zeilenläufe mehr in der Silhouette
   * (Spitze zerfiel additiv zu einer Punktreihe).
   */
  it.each(Object.keys(STORM_BASELINE_CONTRAST))("%s: kühler Kern (b−r ≥ 12) und Spitze ≥ 2 px breit", (name) => {
    const img = decodePng(`${DIR}/${name}.png`);
    let bestL = -1;
    let best: readonly [number, number, number] = [0, 0, 0];
    let corePx = 0;
    for (let i = 0; i < img.w * img.h; i++) {
      if (img.rgba[i * 4 + 3] < ALPHA_CUT) continue;
      const L = luma(img.rgba[i * 4], img.rgba[i * 4 + 1], img.rgba[i * 4 + 2]);
      if (L > bestL) {
        bestL = L;
        best = [img.rgba[i * 4], img.rgba[i * 4 + 1], img.rgba[i * 4 + 2]];
      }
    }
    for (let i = 0; i < img.w * img.h; i++) {
      if (img.rgba[i * 4 + 3] < ALPHA_CUT) continue;
      if (img.rgba[i * 4] === best[0] && img.rgba[i * 4 + 1] === best[1] && img.rgba[i * 4 + 2] === best[2]) corePx++;
    }
    expect(best[2] - best[0], `${name}: Kern b−r (${best.join(",")})`).toBeGreaterThanOrEqual(12);
    expect(bestL, `${name}: Kern-Luma`).toBeGreaterThanOrEqual(240);
    expect(corePx, `${name}: Kernfläche`).toBeLessThanOrEqual(900);
    for (let y = 0; y < img.h; y++) {
      let x = 0;
      while (x < img.w) {
        if (img.rgba[(y * img.w + x) * 4 + 3] < ALPHA_CUT) {
          x++;
          continue;
        }
        let run = 1;
        while (x + run < img.w && img.rgba[(y * img.w + x + run) * 4 + 3] >= ALPHA_CUT) run++;
        expect(run, `${name}: 1-px-Zeilenlauf in Zeile ${y}`).toBeGreaterThan(1);
        x += run;
      }
    }
  });
});

/**
 * tests/render3d-fx-atlas-pixel.test.ts — Lane m11-render3d-fx-atlas-pixel (K4).
 *
 * Vertrag der 83 Waffen-/Evo-FX-Sprites (`public/v2/fx/*.png`) nach dem
 * Rebake (AD-Befund der Vorgänger-Lane: 512er Malkunst auf 128er-Tiles →
 * Mixel/weiche Kanten, Treffer als weiße Kapseln):
 *
 *  1. genau die 83 Dateien (keine gelöscht/umbenannt/neu), RGBA8, 128×128
 *     (== FX_SPRITE_TILE_PX des Renderers, damit drawImage 1:1 ist),
 *  2. sichtbare Farben ≤ 8 (Palette aus dem Sprite selbst),
 *  3. halbtransparente Pixel == 0 (harte Alpha-Kante),
 *  4. kein sichtbares Pixel mit Rec.709-Luma > 250 (Near-White-Korridor),
 *  5. Alpha-BBox (a ≥ 128) je Achse innerhalb ±15 % der Vorher-Box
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
/** Sichtbarkeits-/BBox-Schwelle (identisch mit Rebake-Skript). */
const ALPHA_HALF = 128;
const BBOX_TOLERANCE = 0.15;

/** Rec.709-Luma — identisch mit scripts/m11-fx-atlas-pixel-rebake.mjs. */
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Vorher-Alpha-BBox je Sprite [x, y, w, h] (K1-Messung, a ≥ 128). */
const BEFORE_BBOX: Readonly<Record<string, readonly [number, number, number, number]>> = {
  "ember-einschlag-f0": [11, 10, 104, 106],
  "ember-projektil-f0": [3, 16, 116, 97],
  "ember-projektil-f1": [0, 17, 123, 94],
  "ember-projektil-f2": [0, 13, 122, 103],
  "ember-projektil-f3": [4, 12, 114, 105],
  "eternal-winter-aura-f0": [5, 13, 114, 97],
  "eternal-winter-aura-f1": [6, 12, 115, 99],
  "eternal-winter-aura-f2": [5, 12, 117, 100],
  "eternal-winter-aura-f3": [3, 11, 119, 101],
  "eternal-winter-aura-f4": [1, 10, 121, 103],
  "eternal-winter-aura-f5": [2, 11, 120, 101],
  "eternal-winter-aura-f6": [2, 11, 119, 101],
  "eternal-winter-aura-f7": [2, 12, 119, 99],
  "eternal-winter-einschlag-f0": [14, 22, 100, 81],
  "eternal-winter-eisspitzen-f0": [5, 4, 118, 120],
  "flail-einschlag-f0": [8, 5, 115, 118],
  "flail-kugel-f0": [20, 18, 90, 81],
  "flail-schwung-f0": [9, 21, 114, 86],
  "flail-schwung-f1": [6, 20, 117, 90],
  "flail-schwung-f2": [6, 20, 119, 90],
  "flail-schwung-f3": [6, 19, 121, 91],
  "flail-schwung-f4": [8, 20, 119, 87],
  "flail-schwung-f5": [9, 20, 117, 85],
  "frost-einschlag-f0": [12, 12, 100, 106],
  "frost-nova-ring-f0": [5, 4, 118, 119],
  "frost-nova-ring-f1": [5, 4, 119, 119],
  "frost-nova-ring-f2": [4, 3, 121, 121],
  "frost-nova-ring-f3": [3, 2, 123, 123],
  "frost-nova-ring-f4": [2, 1, 124, 125],
  "frost-nova-ring-f5": [3, 2, 123, 123],
  "frost-nova-ring-f6": [4, 3, 121, 121],
  "frost-nova-ring-f7": [5, 4, 119, 119],
  "lantern-orb-f0": [47, 2, 35, 94],
  "lantern-orbit-aura-f0": [17, 9, 94, 108],
  "lantern-orbit-aura-f1": [16, 8, 96, 110],
  "lantern-orbit-aura-f2": [16, 7, 97, 112],
  "lantern-orbit-aura-f3": [15, 6, 99, 114],
  "lantern-orbit-aura-f4": [16, 7, 97, 112],
  "lantern-orbit-aura-f5": [17, 8, 95, 110],
  "phoenix-einschlag-f0": [16, 10, 96, 108],
  "phoenix-vogel-f0": [6, 3, 117, 122],
  "phoenix-vogel-f1": [9, 0, 118, 126],
  "phoenix-vogel-f2": [7, 0, 120, 127],
  "phoenix-vogel-f3": [5, 0, 121, 128],
  "phoenix-vogel-f4": [2, 0, 124, 128],
  "phoenix-vogel-f5": [2, 0, 122, 128],
  "phoenix-vogel-f6": [2, 0, 120, 127],
  "phoenix-vogel-f7": [2, 0, 118, 125],
  "soul-beacon-aura-f0": [19, 7, 93, 111],
  "soul-beacon-seele-f0": [35, 6, 65, 104],
  "soul-beacon-seele-f1": [36, 4, 67, 107],
  "soul-beacon-seele-f2": [35, 3, 68, 109],
  "soul-beacon-seele-f3": [33, 2, 70, 111],
  "soul-beacon-seele-f4": [33, 4, 68, 108],
  "soul-beacon-seele-f5": [33, 5, 66, 106],
  "storm-blitz-f0": [31, 7, 68, 117],
  "storm-blitz-f1": [31, 6, 67, 120],
  "storm-blitz-f2": [28, 3, 73, 125],
  "storm-blitz-f3": [29, 5, 72, 122],
  "storm-einschlag-f0": [16, 7, 95, 114],
  "thorn-einschlag-f0": [15, 12, 99, 104],
  "thorn-projektil-f0": [13, 18, 100, 82],
  "thorn-storm-einschlag-f0": [9, 7, 115, 117],
  "thorn-storm-wirbel-f0": [12, 12, 110, 105],
  "thorn-storm-wirbel-f1": [11, 11, 110, 108],
  "thorn-storm-wirbel-f2": [11, 10, 112, 110],
  "thorn-storm-wirbel-f3": [10, 10, 114, 110],
  "thorn-storm-wirbel-f4": [9, 9, 116, 112],
  "thorn-storm-wirbel-f5": [10, 9, 115, 111],
  "thorn-storm-wirbel-f6": [10, 10, 114, 108],
  "thorn-storm-wirbel-f7": [11, 11, 113, 107],
  "thunder-seal-bodensiegel-f0": [13, 13, 103, 101],
  "thunder-seal-bodensiegel-f1": [12, 11, 105, 105],
  "thunder-seal-bodensiegel-f2": [10, 10, 109, 107],
  "thunder-seal-bodensiegel-f3": [12, 11, 105, 105],
  "thunder-seal-kettenblitz-f0": [4, 9, 118, 106],
  "wrath-pendulum-einschlag-f0": [17, 11, 95, 106],
  "wrath-pendulum-ringschlag-f0": [14, 13, 99, 102],
  "wrath-pendulum-ringschlag-f1": [12, 11, 103, 105],
  "wrath-pendulum-ringschlag-f2": [12, 11, 103, 106],
  "wrath-pendulum-ringschlag-f3": [11, 10, 105, 108],
  "wrath-pendulum-ringschlag-f4": [12, 12, 103, 105],
  "wrath-pendulum-ringschlag-f5": [13, 12, 102, 104],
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
  maxLuma: number;
  bbox: { x: number; y: number; w: number; h: number };
}

function stats(rgba: Uint8Array, w: number, h: number): SpriteStats {
  const colors = new Set<number>();
  let semiAlpha = 0;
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
      if (a < ALPHA_HALF) continue;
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
    maxLuma,
    bbox: maxX < 0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
  };
}

describe("m11-fx-atlas-pixel — 83 FX-Sprites spielgerecht gerastert", () => {
  it("genau die 83 Vertrags-Dateien liegen vor (keine gelöscht/umbenannt/neu)", () => {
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
    expect(s.maxLuma, `${name}: luma > ${LUMA_MAX}`).toBeLessThanOrEqual(LUMA_MAX);
    const [bx, by, bw, bh] = BEFORE_BBOX[name];
    // Form bleibt an Ort und Stelle: Ursprung und Größe je Achse ±15 %.
    expect(Math.abs(s.bbox.x - bx), `${name}: BBox-x ${s.bbox.x} vs ${bx}`).toBeLessThanOrEqual(BBOX_TOLERANCE * bw);
    expect(Math.abs(s.bbox.y - by), `${name}: BBox-y ${s.bbox.y} vs ${by}`).toBeLessThanOrEqual(BBOX_TOLERANCE * bh);
    expect(Math.abs(s.bbox.w - bw) / bw, `${name}: BBox-Breite ${s.bbox.w} vs ${bw}`).toBeLessThanOrEqual(BBOX_TOLERANCE);
    expect(Math.abs(s.bbox.h - bh) / bh, `${name}: BBox-Höhe ${s.bbox.h} vs ${bh}`).toBeLessThanOrEqual(BBOX_TOLERANCE);
  });
});

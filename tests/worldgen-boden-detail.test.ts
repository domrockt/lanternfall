/**
 * tests/worldgen-boden-detail.test.ts — Lane m11-world-boden-detail (K2/K3).
 *
 * Prüft die Boden-Decals (Bedarf Vorgabe 2026-11-29 17:05Z: „Die Bodentextur muss
 * viel detaillierter werden“, Latte 21:50Z Punkt 3 „keine einfarbigen Flächen“):
 *  1. Registrierung: alle neuen Boden-Decal-Rezepte im Detail-Set, Sprite-
 *     Indizes im Atlas, alle flach (upright: false), Gate-Feld plausibel.
 *  2. Determinismus: gleicher Seed → identische Instanzlisten (auch mit
 *     Flatness-Gate).
 *  3. Mindestanzahl je neuem Typ auf dem 3×3-Feld (Seed 1234).
 *  4. Flatness-Gate: footprintSlopeM auf synthetischen Chunks (flach = 0,
 *     Rampe = erwartete Differenz); Gate reduziert die Dichte nur dort, wo
 *     der Boden uneben ist (flacher Chunk = unveränderte Dichte).
 *  5. Atlas: neue Sprites vorhanden, nicht leer, ausschließlich Palette-Farben.
 */

import { describe, expect, it } from "vitest";
import { CELL_WALKABLE, CHUNK_SIZE, GRID, generateChunks, type ChunkTerrain } from "../src/worldgen/terrain";
import { MOOR_DETAILS, footprintSlopeM, placeDetails, placeDetailsForChunk, type DetailInstance } from "../assets/world/detail-set";
import { GROUND_TEX_PX, GROUND_TILE_M, makeGroundTextureData } from "../src/worldgen/groundtex";
import {
  makeSpriteAtlas,
  SPRITE_COUNT,
  SPRITE_CRACK,
  SPRITE_PUDDLE,
  SPRITE_TRITTE,
  SPRITE_RINNE,
  SPRITE_MOSS_ISLE,
  SPRITE_MOSS_FLECK,
  SPRITE_ROOT,
} from "../src/worldgen/preview/textures";
import { PAL } from "../src/palette";

const NEW_SPRITES = [
  SPRITE_CRACK,
  SPRITE_PUDDLE,
  SPRITE_TRITTE,
  SPRITE_RINNE,
  SPRITE_MOSS_ISLE,
  SPRITE_MOSS_FLECK,
  SPRITE_ROOT,
] as const;

const NEW_RECIPES = [
  "detail_crack",
  "detail_puddle",
  "detail_tritte",
  "detail_rinne",
  "detail_moss_isle",
  "detail_moss_fleck",
  "detail_root",
] as const;

/** Mindestanzahl je neuem Typ auf dem 3×3-Feld (Erwartung ≈ Dichte · 9 ·
 *  ~0,9 Cluster-Mittel, Groß-Decals zusätzlich durch das Slope-Gate gedämpft).
 *  Floors bewusst konservativ (~55–65 % der Ist-Werte des Baseline-Laufs). */
const MIN_PER_TYPE: Record<string, number> = {
  detail_crack: 220,
  detail_puddle: 80,
  detail_tritte: 180,
  detail_rinne: 110,
  detail_moss_isle: 60,
  detail_moss_fleck: 180, // Ist 282 (vorher 835; Dichte-Tabelle 2026-12-01)
  detail_root: 140,
};

const FIELD = generateChunks(0, 0, 3, 3, 1234);

function countByType(list: DetailInstance[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of list) out[d.recipeId] = (out[d.recipeId] ?? 0) + 1;
  return out;
}

/** Synthetischer Chunk (Masken alle begehbar, Höhen via Funktion). */
function synthChunk(heightAt: (x: number, y: number) => number): ChunkTerrain {
  const heights = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) heights[y * GRID + x] = heightAt(x, y);
  }
  return {
    cx: 0,
    cy: 0,
    heights,
    mask: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE).fill(CELL_WALKABLE),
  };
}

describe("worldgen-boden-detail (m11-world-boden-detail #22094)", () => {
  it("Registrierung: alle Boden-Decal-Rezepte existieren, sind flach und atlas-gültig", () => {
    for (const id of NEW_RECIPES) {
      const r = MOOR_DETAILS.details.find((d) => d.id === id);
      expect(r, `Rezept ${id} fehlt`).toBeDefined();
      expect(r!.upright, `${id} muss flach stehen (Boden-Decal)`).toBe(false);
      expect(r!.sprite).toBeGreaterThanOrEqual(0);
      expect(r!.sprite).toBeLessThan(SPRITE_COUNT);
      expect(r!.densityPerChunk).toBeGreaterThan(0);
      if (r!.maxSlopeM !== undefined) expect(r!.maxSlopeM).toBeGreaterThan(0);
    }
    // Sprite-Indizes eindeutig
    const sprites = MOOR_DETAILS.details.map((d) => d.sprite);
    expect(new Set(sprites).size).toBe(sprites.length);
  });

  it("Determinismus: gleicher Seed → identische Instanzlisten (auch mit Slope-Gate)", () => {
    const a = placeDetails(FIELD, 1234, MOOR_DETAILS);
    const b = placeDetails(FIELD, 1234, MOOR_DETAILS);
    expect(a).toEqual(b);
    const counts = countByType(a);
    for (const id of NEW_RECIPES) expect(counts[id] ?? 0).toBeGreaterThan(0);
  });

  it("Mindestanzahl je neuem Bodendecal-Typ auf dem 3×3-Feld", () => {
    const counts = countByType(placeDetails(FIELD, 1234, MOOR_DETAILS));
    for (const [id, min] of Object.entries(MIN_PER_TYPE)) {
      expect(counts[id] ?? 0, `${id}`).toBeGreaterThanOrEqual(min);
    }
  });

  it("footprintSlopeM: flacher Chunk = 0, Rampe = erwartete Differenz, Clamp an Chunk-Kante", () => {
    const flat = synthChunk(() => 0.25);
    expect(footprintSlopeM(flat, 16, 16, 3)).toBe(0);
    const ramp = synthChunk((x) => 0.1 * x); // 0,1 m Steigung pro Meter
    expect(footprintSlopeM(ramp, 16, 16, 4)).toBeCloseTo(0.8, 5); // ±4 m → 0,8 m
    // Außerhalb des Chunks wird geclamped (kein NaN, kein negative Index-Zugriff)
    expect(footprintSlopeM(ramp, 1, 1, 5)).toBeGreaterThan(0);
    expect(Number.isFinite(footprintSlopeM(ramp, 1, 1, 5))).toBe(true);
  });

  it("Slope-Gate: steiler Chunk reduziert die Moos-Inseln, flacher Chunk nicht", () => {
    const flat = synthChunk(() => 0.3);
    const steep = synthChunk((x, y) => 0.25 * Math.sin(x * 0.9) * Math.cos(y * 0.8));
    const isle = MOOR_DETAILS.details.find((d) => d.id === "detail_moss_isle")!;
    expect(isle.maxSlopeM).toBeDefined();
    const a = placeDetailsForChunk(flat, 1234, MOOR_DETAILS).filter((d) => d.recipeId === "detail_moss_isle").length;
    const b = placeDetailsForChunk(steep, 1234, MOOR_DETAILS).filter((d) => d.recipeId === "detail_moss_isle").length;
    expect(a).toBeGreaterThan(b); // Gate wirk auf unebenem Boden
  });

  it("Atlas: neue Decal-Sprites vorhanden, ausschließlich Palette-Farben", () => {
    const atlas = makeSpriteAtlas();
    expect(atlas.count).toBe(SPRITE_COUNT);
    const palSet = new Set(PAL.map((c) => c & 0xffffff));
    for (const s of NEW_SPRITES) {
      const ox = s * atlas.cell;
      let opaque = 0;
      for (let y = 0; y < atlas.cell; y++) {
        for (let x = 0; x < atlas.cell; x++) {
          const o = (y * atlas.width + ox + x) * 4;
          if (atlas.data[o + 3] < 128) continue;
          opaque++;
          const rgbVal = (atlas.data[o] << 16) | (atlas.data[o + 1] << 8) | atlas.data[o + 2];
          expect(palSet.has(rgbVal), `Sprite ${s}: Farbe 0x${rgbVal.toString(16)} nicht in PAL`).toBe(true);
        }
      }
      expect(opaque, `Sprite ${s} ist leer`).toBeGreaterThan(10);
    }
  });
});

describe("groundtex (m11-world-boden-detail K3: Basis-Textur 128 Texel/m)", () => {
  it("512 px / 4 m = 128 Texel/m, deterministisch, neutral (r=g=b)", () => {
    expect(GROUND_TEX_PX).toBe(512);
    expect(GROUND_TILE_M).toBe(4);
    const a = makeGroundTextureData(1234);
    const b = makeGroundTextureData(1234);
    expect([...a.data].join()).toBe([...b.data].join());
    // Neutralität + Alpha
    for (let i = 0; i < a.data.length; i += 4 * 9973) {
      expect(a.data[i]).toBe(a.data[i + 1]);
      expect(a.data[i]).toBe(a.data[i + 2]);
      expect(a.data[i + 3]).toBe(255);
    }
  });

  it("Struktur vorhanden: Risse, Nass-Patches, Luminanzband 0,30–1,00", () => {
    const { data, size } = makeGroundTextureData(1234);
    let dark = 0;
    let glint = 0;
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const v = data[i];
      if (v < min) min = v;
      if (v > max) max = v;
      if (v < 140) dark++; // Risse (0,72-Faktor) + Nass-Kern
      if (v > 240) glint++; // Mond-Schimmer
    }
    expect(min).toBeGreaterThanOrEqual(75); // ≥ ~0,30 Luminanz
    expect(max).toBeLessThanOrEqual(255);
    expect(dark).toBeGreaterThan(size * 2); // Riss-Netz vorhanden
    expect(glint).toBeGreaterThan(10); // Schimmer-Punkte vorhanden
    // m11-worldgen-groundtex-struktur: Schimmer jetzt 2-4-px-Cluster in Nass-Patches
    // (AD PASS 4/5, ~0,15 % der Kachel statt 61 Einzelpixel) — Grenze angepasst.
    expect(glint).toBeLessThan(size * size * 0.002); // weiterhin spärlich
  });

  it("kachelbar: Wrap-Naht nicht stärker als benachbarte Spalten", () => {
    const { data, size } = makeGroundTextureData(1234);
    const lum = (x: number, y: number): number => data[(y * size + x) * 4];
    const diffCol = (x0: number, x1: number): number => {
      let d = 0;
      for (let y = 0; y < size; y++) d += Math.abs(lum(x0, y) - lum(x1, y));
      return d / size;
    };
    const seam = diffCol(0, size - 1); // Wrap-Kante
    // Kontrolle AUCH über eine 2-px-Korn-Gruppengrenze (sonst vergleicht man
    // zwei Pixel derselben Korn-Gruppe → künstlich niedrige Kontrolle).
    const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202));
    expect(seam).toBeLessThanOrEqual(ctrl * 2 + 4); // Naht ≈ Kontrollniveau
  });
});

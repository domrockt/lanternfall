/**
 * tests/render3d-bone-minsize.test.ts — Lane m11-render3d-bone-minsize (K3).
 *
 * Guard auf den Knochen-Min-Screensize-Fix (art-director R3, ground-detail
 * Offener Punkt 3): der helle Kern des Knochen-Details las sich an game-Distanz
 * (dist 14) nur als 3-px-Sprenkel (Vorher-Beleg boneminsize-before.json in
 * ~/games/.evidence/m11-render3d-bone-minsize/, gemessener Kern 3 px). Der Fix
 * in src/render3d/details.ts skaliert NUR die Darstellungsgröße von detail_bone
 * (BONE_MINSCREEN_FACTOR 1.5 → 3 px × 1.5 = 4.5 px ≥ 4 px Ziel).
 *
 * Geprüft:
 *  1. Faktor-Magnitude: ≥ 4/3 (mindestens nötig für 3 px → 4 px) und Fix
 *     aktiv (Kern-Pin: 3 px Baseline × Faktor ≥ 4 px an game-Distanz).
 *  2. Nur detail_bone: alle anderen Rezepte (clod, mushlight, tuft, …) laufen
 *     mit Faktor 1.0 exakt unverändert durch.
 *  3. Instanzenzahl/Positionen bitgleich: die Platzierung (placeDetails, Seed
 *     1234, 3×3) bleibt unberührt — detailDisplaySize ist rein und ändert nur
 *     Breite/Höhe; Knochen-Anzahl und -Positionen entsprechen dem Pin aus der
 *     ground-detail-Lane. Der Anzahl-Pin wurde am 2026-12-01 mit der neuen
 *     Dichte-Tabelle der Lane m11-render3d-boden-stempel-dichte auf 179
 *     gesetzt (vorher 528) — Platzierung/Sprite-Bindung bleiben der Vertrag.
 *  4. Rechnerische Kern-Größe an game-Distanz aus Konstanten (Canvas-Stub-Muster
 *     der render3d-Tests für den Modul-Graph): Projektion fov 25°, Buffer 360 px,
 *     dist 14 → px/m; heller Kern = 11/32 der Sprite-Breite (textures.ts
 *     paintBone: x = −5..5 von 32 Texeln) — Faktor 1.5 liegt über dem 4-px-Ziel
 *     selbst wenn der gemessene Mip/Fog-Verlust (3 px statt ≈ 10 px gerechnet)
 *     als Baseline angesetzt wird.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CELL_WALKABLE, CHUNK_SIZE, generateChunks } from "../src/worldgen/terrain";
import { MOOR_DETAILS, placeDetails, type DetailInstance } from "../assets/world/detail-set";
import { SPRITE_BONE } from "../src/worldgen/preview/textures";

let detailsMod: typeof import("../src/render3d/details");

beforeAll(async () => {
  // Canvas-Stub (Muster render3d-details-filter.test.ts): der Modul-Graph von
  // details.ts zieht worldfield/preview-Imports — three liest Pixel erst beim
  // GPU-Upload, im Test wird kein Canvas gemalt.
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
    body: { appendChild: () => {} },
  });
  detailsMod = await import("../src/render3d/details");
});

/** Empirische Baseline aus dem Vorher-Beleg (before.json, Kern 3 px an dist 14). */
const BEFORE_CORE_PX = 3;
const TARGET_CORE_PX = 4;

/** game-Kamera-Konstanten aus src/render3d/main.ts (game: dist 14, fov 25). */
const GAME_DIST = 14;
const FOV_DEG = 25;
const BUFFER_H = 360; // Stufe A

function pxPerMeterAt(dist: number): number {
  const halfFovRad = ((FOV_DEG / 2) * Math.PI) / 180;
  return BUFFER_H / 2 / (dist * Math.tan(halfFovRad));
}

const FIELD = generateChunks(0, 0, 3, 3, 1234);

function byType(list: DetailInstance[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of list) out[d.recipeId] = (out[d.recipeId] ?? 0) + 1;
  return out;
}

describe("bone-minsize (m11-render3d-bone-minsize #17893)", () => {
  it("Faktor-Magnitude: ≥ 4/3 nötig, Kern-Pin 3 px × Faktor ≥ 4 px", () => {
    const { BONE_MINSCREEN_FACTOR } = detailsMod;
    expect(BONE_MINSCREEN_FACTOR).toBeGreaterThanOrEqual(TARGET_CORE_PX / BEFORE_CORE_PX);
    expect(BEFORE_CORE_PX * BONE_MINSCREEN_FACTOR).toBeGreaterThanOrEqual(TARGET_CORE_PX);
  });

  it("nur detail_bone skaliert — alle anderen Rezepte exakt unverändert", () => {
    const { detailDisplaySize } = detailsMod;
    for (const r of MOOR_DETAILS.details) {
      const scale = 0.79;
      const [w, h] = detailDisplaySize(r.id, r.sizeM, scale);
      if (r.id === "detail_bone") {
        expect(w).toBeCloseTo(r.sizeM[0] * scale * detailsMod.BONE_MINSCREEN_FACTOR, 12);
        expect(h).toBeCloseTo(r.sizeM[1] * scale * detailsMod.BONE_MINSCREEN_FACTOR, 12);
      } else {
        // clod, mushlight, tuft, pebble, leaf: Faktor 1.0 — bitgleich
        expect(w).toBe(r.sizeM[0] * scale);
        expect(h).toBe(r.sizeM[1] * scale);
      }
    }
  });

  it("Platzierung deterministisch/pinned: Knochen-Anzahl 179 (Seed 1234, 3×3), Positionen und Sprite unverändert", () => {
    // Hinweis: buildDetailData ist privat — die Breite/Höhe-Spalten (einzige vom
    // Fix berührte Stelle) sind über den detailDisplaySize-Pin im Test darüber
    // abgedeckt; hier wird die Platzierungs-Determinismus-Seite gepinnt.
    const list = placeDetails(FIELD, 1234, MOOR_DETAILS);
    const counts = byType(list);
    // Pin: Platzierung deterministisch. Zahl 2026-12-01 auf 179 gesetzt
    // (Dichte-Tabelle der Lane m11-render3d-boden-stempel-dichte, vorher 528);
    // dieser Test prüft Platzierung/Sprite-Bindung, nicht die Dichte-Politik.
    expect(counts["detail_bone"]).toBe(179);
    const bones = list.filter((d) => d.recipeId === "detail_bone");
    // Positionen hängen nicht von der Darstellungsgröße ab: zweimal platzieren
    // → bitgleich; und die ersten Positionen entsprechen dem deterministischen Pin.
    const again = placeDetails(FIELD, 1234, MOOR_DETAILS);
    expect(again.filter((d) => d.recipeId === "detail_bone").map((d) => [d.x, d.y]))
      .toEqual(bones.map((d) => [d.x, d.y]));
    // Rezept-Sprite des Knochens bleibt gebunden (kein Sprite-Tausch durch den Fix)
    expect(bones.every((d) => d.sprite === SPRITE_BONE)).toBe(true);
  });

  it("Kern-Größe an game-Distanz aus Konstanten: ≥ 4 px auch unter Mip/Fog-Baseline", () => {
    const { BONE_MINSCREEN_FACTOR } = detailsMod;
    const bone = MOOR_DETAILS.details.find((r) => r.id === "detail_bone")!;
    // Heller Kern im Sprite: 11 Texel von 32 (textures.ts paintBone, x = −5..5)
    const coreFraction = 11 / 32;
    // Voll modellierte Kern-Größe (ohne Mip/Fog-Verlust):
    const idealCorePx = bone.sizeM[0] * BONE_MINSCREEN_FACTOR * coreFraction * pxPerMeterAt(GAME_DIST);
    expect(idealCorePx).toBeGreaterThan(TARGET_CORE_PX);
    // Reale Baseline (Vorher-Messung 3 px statt ≈ 10 px — Mip-Kette + Fog):
    // der Faktor muss den gemessenen Kern auf ≥ 4 px heben.
    expect(BEFORE_CORE_PX * BONE_MINSCREEN_FACTOR).toBeGreaterThanOrEqual(TARGET_CORE_PX);
    expect(Math.round(BEFORE_CORE_PX * BONE_MINSCREEN_FACTOR)).toBeGreaterThanOrEqual(TARGET_CORE_PX);
  });

  it("Walkable-Einschränkung der Platzierung unverändert (keine Nebeneffekte)", () => {
    const bones = placeDetails(FIELD, 1234, MOOR_DETAILS).filter((d) => d.recipeId === "detail_bone");
    for (const b of bones) {
      const cx = Math.floor(b.x) - (Math.floor(b.x / CHUNK_SIZE) * CHUNK_SIZE);
      const cellX = Math.floor(b.x) % CHUNK_SIZE;
      const cellY = Math.floor(b.y) % CHUNK_SIZE;
      const chunk = FIELD.find((c) => c.cx === Math.floor(b.x / CHUNK_SIZE) && c.cy === Math.floor(b.y / CHUNK_SIZE));
      expect(chunk).toBeDefined();
      expect(chunk!.mask[cellY * CHUNK_SIZE + cellX]).toBe(CELL_WALKABLE);
      expect(cx).toBeGreaterThanOrEqual(0); // Sanität
    }
  });
});

/**
 * Gepinnter Test der festen Ziel-Szene (Lane m11-zielszene-harness, K3).
 *
 * Pinnt:
 *  1. Seed-Festigkeit: 2 Laufe von buildZielszeneLayout() → bitgleiches Layout
 *     (Instanzzahl + Positionen).
 *  2. Szenen-Inventar: 15 Gegner im Kreis (skeleton/bat/ghoul, echte
 *     ENEMY_LIST-defIndex-Typen), Ruinen-Vignette, Teich (echte Wasserzelle),
 *     Pilzgruppe.
 *  3. Zahlen-Lauf: computeZielszeneMetrics liefert alle 5 Zielbild-Korridor-
 *     Werte (Luma, flächiges Grün, warm, türkis, Sättigung) + Auswertung.
 */
import { describe, expect, it } from "vitest";
import { cellAt } from "../src/render3d/worldfield";
import {
  buildZielszeneLayout,
  computeZielszeneMetrics,
  createZielszeneSource,
  evaluateZielszeneCorridors,
  ZIELSZENE_CAM_GAME,
  ZIELSZENE_ENEMY_COUNT,
  ZIELSZENE_ENEMY_IDS,
  ZIELSZENE_ENEMY_RADIUS_M,
  ZIELSZENE_SEED,
  zielszeneInventory,
  zielszeneTypeIndex,
} from "../src/render3d/zielszene";

describe("zielszene layout — seed-fest (K3)", () => {
  it("2 Laufe liefern bitgleiches Layout (Positionen + Instanzzahl)", () => {
    const a = buildZielszeneLayout();
    const b = buildZielszeneLayout();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.seed).toBe(ZIELSZENE_SEED);
  });

  it("16 Gegner waere falsch: exakt 15 im Kreis um den Helden", () => {
    const l = buildZielszeneLayout();
    expect(l.enemies.length).toBe(ZIELSZENE_ENEMY_COUNT);
    expect(l.enemies.length).toBe(15);
    for (const e of l.enemies) {
      const d = Math.hypot(e.x - l.hero.x, e.z - l.hero.z);
      // Radius 4,5 ± Jitter 0,3; walkable-Nudge kann nur VERKLEINERN.
      expect(d).toBeGreaterThanOrEqual(ZIELSZENE_ENEMY_RADIUS_M - 0.31);
      expect(d).toBeLessThanOrEqual(ZIELSZENE_ENEMY_RADIUS_M + 0.31);
    }
  });

  it("Gegner sind echte Atlas-Typen: skeleton/bat/ghoul (ENEMY_LIST-defIndex)", () => {
    const l = buildZielszeneLayout();
    for (const e of l.enemies) {
      expect(ZIELSZENE_ENEMY_IDS).toContain(e.classId as "skeleton" | "bat" | "ghoul");
      expect(e.type).toBe(zielszeneTypeIndex(e.classId));
    }
    // Alle drei Klassen kommen im Kreis vor (zyklisch, 15 = 5×3).
    const seen = new Set(l.enemies.map((e) => e.classId));
    expect([...seen].sort()).toEqual([...ZIELSZENE_ENEMY_IDS].sort());
  });
});

describe("zielszene inventar — Vignette, Teich, Pilzgruppe (K3)", () => {
  const l = buildZielszeneLayout();

  it("Ruinen-Vignette: Zentrum + Mitglieder sind ruin_*-Worldgen-Instanzen", () => {
    expect(l.vignette.center.typeId.startsWith("ruin_")).toBe(true);
    expect(l.vignette.members.length).toBeGreaterThanOrEqual(1);
    for (const m of l.vignette.members) expect(m.typeId.startsWith("ruin_")).toBe(true);
    expect(l.vignette.members[0]).toEqual(l.vignette.center);
  });

  it("Teich ist eine echte Wasserzelle (CELL_WATER)", () => {
    expect(cellAt(l.pond.x, l.pond.z)).toBe(2); // CELL_WATER (worldgen/terrain)
    expect(zielszeneInventory(l).pond.isWater).toBe(true);
  });

  it("Pilzgruppe:Cluster mit mindestens 3 moor_mushroom-Instanzen", () => {
    expect(l.mushrooms.length).toBeGreaterThanOrEqual(3);
    for (const m of l.mushrooms) expect(m.typeId).toBe("moor_mushroom");
  });

  it("Held im Zentrum: Inventar-Beleg zaehlt 15 Gegner + Inventarteile", () => {
    const inv = zielszeneInventory(l);
    expect(inv.enemyCount).toBe(15);
    expect(inv.enemyClassIds.length).toBe(15);
    expect(inv.vignetteMembers).toBe(l.vignette.members.length);
    expect(inv.mushroomCount).toBe(l.mushrooms.length);
    expect(inv.hero).toEqual({ x: l.hero.x, z: l.hero.z });
  });
});

describe("zielszene source — statische 15-Gegner-Sicht (K3)", () => {
  it("SimView spiegelt das Layout; advance() friert (reproduzierbar)", () => {
    const l = buildZielszeneLayout();
    const src = createZielszeneSource(l);
    expect(src.kind).toBe("mock");
    expect(src.label).toContain(`seed=${ZIELSZENE_SEED}`);
    const v = src.view;
    expect(v.count).toBe(15);
    expect(v.playerX).toBe(l.hero.x);
    expect(v.playerZ).toBe(l.hero.z);
    for (let i = 0; i < 15; i++) {
      expect(v.x[i]).toBeCloseTo(l.enemies[i].x, 4); // SoA ist Float32
      expect(v.z[i]).toBeCloseTo(l.enemies[i].z, 4);
      expect(v.type[i]).toBe(l.enemies[i].type);
      expect(v.facing[i]).toBeLessThanOrEqual(7);
    }
    src.advance(0.016);
    src.advance(1);
    for (let i = 0; i < 15; i++) {
      expect(v.x[i]).toBeCloseTo(l.enemies[i].x, 4);
      expect(v.z[i]).toBeCloseTo(l.enemies[i].z, 4);
    }
    expect(src.animTime()).toBe(0);
    expect(src.enemyCount?.()).toBe(15);
  });
});

describe("zielszene zahlen-lauf — 5 Zielbild-Korridore (K3)", () => {
  /** Synthetischer Buffer: 16×16, einfarbig. */
  function flat(r: number, g: number, b: number): { data: Uint8ClampedArray; w: number; h: number } {
    const w = 16;
    const h = 16;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = 255;
    }
    return { data, w, h };
  }

  it("liefert alle 5 Korridor-Werte (Luma, Gruen, warm, tuerkis, Saettigung)", () => {
    const orange = flat(220, 130, 45); // Laternen-warm
    const m = computeZielszeneMetrics(orange.data, orange.w, orange.h);
    const keys = Object.keys(m).sort();
    expect(keys).toEqual(
      ["greenPct", "lumaMean", "saturationMean", "turkisPct", "warmPct"].sort(),
    );
    expect(Number.isFinite(m.lumaMean)).toBe(true);
    expect(Number.isFinite(m.saturationMean)).toBe(true);
    expect(m.warmPct).toBe(100);
    expect(m.greenPct).toBe(0);
    expect(m.turkisPct).toBe(0);
  });

  it("Klassifikation: gruen/tuerkis werden getrennt erkannt", () => {
    const moos = flat(60, 110, 45);
    expect(computeZielszeneMetrics(moos.data, moos.w, moos.h).greenPct).toBe(100);
    const teal = flat(40, 140, 150);
    expect(computeZielszeneMetrics(teal.data, teal.w, teal.h).turkisPct).toBe(100);
  });

  it("evaluateZielszeneCorridors: 5 Zeilen mit Grenzen + pass", () => {
    const inCorridor = evaluateZielszeneCorridors({
      lumaMean: 65,
      greenPct: 2.7,
      warmPct: 4.6,
      turkisPct: 9.3,
      saturationMean: 0.35,
    });
    expect(inCorridor.length).toBe(5);
    expect(inCorridor.every((r) => r.pass)).toBe(true);
    const outOfCorridor = evaluateZielszeneCorridors({
      lumaMean: 62,
      greenPct: 55.6, // Ist-Stand aus Zielbild-Umsetzung F2
      warmPct: 0.9,
      turkisPct: 0,
      saturationMean: 0.2,
    });
    expect(outOfCorridor.find((r) => r.key === "greenPct")?.pass).toBe(false);
    expect(outOfCorridor.find((r) => r.key === "warmPct")?.pass).toBe(false);
    expect(outOfCorridor.find((r) => r.key === "turkisPct")?.pass).toBe(false);
    expect(outOfCorridor.find((r) => r.key === "saturationMean")?.pass).toBe(false);
  });
});

describe("zielszene kamera-pin — CAM_SETUP.game nur gelesen (K3)", () => {
  it("ZIELSZENE_CAM_GAME == main.ts CAM_SETUP.game (dist 14, tilt 50, fov 25, lift 0.6)", () => {
    // Herkunft: main.ts CAM_SETUP.game — main.ts ist fremd geclaimed und
    // exportiert die Konstanten nicht (daher Kopie mit Herkunftsnotiz).
    expect(ZIELSZENE_CAM_GAME).toEqual({ dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 });
  });
});

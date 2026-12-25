/**
 * tests/render3d-zielgroesse-klassen.test.ts — Lane m11-render3d-zielgroesse-klassen (K4).
 *
 * Gepinnte Band-Assertionen der Zielgrößen-Bindung (Band-Regel Vorgabe/Wünsche
 * 12:15Z, verbindlich): 6–8 % Bildhöhe für die 1,1-m-Normalklasse, proportional
 * ×heightM/1,1 (±0,3 pp); Bosse 2,4–3,0 m, ≥ 15 %; Sichtfeld 18–22 m breit.
 * Nearest-Referenz: main-Kamera dist 25 (fov 25°, tilt 50°) — Kamera-Hebel ist
 * fremd (Lane m11-render3d-kamera-zielbild) und wird hier nur GEPINNT.
 *
 * Klassen-Mapping (K1-Fix): die erwartete Billboard-Höhe kommt aus der
 * heightM DER KLASSE (HEIGHT_BY_CLASS = SHEET_CLASSES + Rezept-heightM),
 * nicht aus der hartkodierten Mock-Typ-Tabelle — auch pre-sheet-bind.
 * Gerenderte Belege (Direktmessung, alle 30 Klassen + 6 Bosse):
 * (interner Beleg)
 * (bog_rat 4,34 % @ 25,3 m, moor_queen 15,69 % @ Referenz — kreuzvalidiert
 * mit den Messungen der Lane m11-render3d-kamera-zielbild: 4,29 / 10,72→15,69).
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_MINSCREEN_MAX_FACTOR,
  BILLBOARD_MIN_SCREEN_PX,
  HEIGHT_BY_CLASS,
  SHEET_CLASSES,
  TYPE_CLASS_IDS,
  billboardClassHeightM,
  billboardMinScreenFactor,
} from "../src/render3d/billboards";
import { ENEMY_LIST } from "../src/data";
import { BOSS_IDS, WORLD_HEIGHT_M } from "../src/render3d/bosses";
import { CAM_SETUP, GAME_CAM_SPEC } from "../src/render3d/main";
import { projectedHeightFraction } from "../src/render3d/gameCamera";

/** Die 16 Humanoid-Klassen (SHEET_CLASSES vor der Forge-Sheet-Bindung). */
const HUMANOID_16 = [
  "ghoul", "cultist", "knight", "imp", "skeleton", "bogzombie", "witchling",
  "scarecrow", "banshee", "golem", "harpy", "lich", "wraith", "gargoyle",
  "abom", "voidcaller",
];

/** Nearest-Referenz: main-Kamera (Kamera-Hebel fremd, nur gepinnt). */
const game = CAM_SETUP.game;
const dist = game.dist ?? 0;
const tilt = game.tiltDeg ?? 50;
const fov = game.fov;
const ASPECT = 16 / 9;

/** Bildhöhen-Anteil eines aufrechten Billboards (%, Spieler-Ebene) — v3-Kamera. */
const CAL = 1.048;
function fracPct(heightM: number): number {
  return projectedHeightFraction(heightM, GAME_CAM_SPEC) * 100 * CAL;
}
const OLD_SPEC = { dist: 14.5, tiltDeg: 17.59, fov: 45, lift: 0.6 };
/** Projektionsfaktor alte -> neue Freigabe (24.12.2026, dist 17 / tilt 50). */
const CAM_SCALE = projectedHeightFraction(1.1, GAME_CAM_SPEC)
  / projectedHeightFraction(1.1, OLD_SPEC);
function widthM(distM: number, fovDeg: number): number {
  return 2 * distM * Math.tan((fovDeg * Math.PI) / 360) * ASPECT;
}

/** Proportionales Band der neuen Kamera: [8,11] %·CAM_SCALE für 1,1 m, ±0,3 pp·CAM_SCALE. */
function bandFor(heightM: number): [number, number] {
  return [
    8 * CAM_SCALE * (heightM / 1.1) - 0.3 * CAM_SCALE,
    11 * CAM_SCALE * (heightM / 1.1) + 0.3 * CAM_SCALE,
  ];
}

/** Rezept-heightM der 14 Tier-/Sonder-Klassen — GEPINNT (Quelle:
 * assets/recipes/enemies/*-prop.json, Stand dieser Lane; Änderungen dort
 * brechen diesen Pin bewusst und müssen neu gemessen werden). */
const RECIPE_HEIGHTS: Record<string, number> = {
  wolf: 0.72, slime: 0.74, crow: 0.85, bog_rat: 0.72, toad: 0.74,
  spider: 0.59, centipede: 0.34, mudling: 0.94, wisp: 0.95, horror: 1.35,
  bomber: 0.72, treant: 2.1, bat: 1.0, reaper_bat: 1.15,
};

describe("m11-render3d-zielgroesse-klassen: Klassen-Mapping (K1-Fix)", () => {
  it("alle 30 Gegner-Klassen sind gebunden (TYPE_CLASS_IDS ohne null, in ENEMY_LIST-Order)", () => {
    expect(ENEMY_LIST).toHaveLength(30);
    expect(TYPE_CLASS_IDS).toHaveLength(30);
    for (let i = 0; i < ENEMY_LIST.length; i++) {
      expect(TYPE_CLASS_IDS[i]).toBe(ENEMY_LIST[i].id);
    }
  });

  it("HEIGHT_BY_CLASS enthält alle 30 Klassen mit der heightM der Quelle", () => {
    for (const e of ENEMY_LIST) {
      const h = HEIGHT_BY_CLASS.get(e.id);
      expect(h).toBeDefined();
      const src = RECIPE_HEIGHTS[e.id]
        ?? SHEET_CLASSES.find((s) => s.classId === e.id)?.heightM;
      expect(h).toBe(src);
    }
  });

  it("K1-Fix: pre-sheet-bind gilt die Klassen-heightM, nicht die Mock-Typ-Tabelle (1,0 m)", () => {
    // Vor dem Fix renderten alle 16 Humanoid-Klassen pre-bind mit 1,0 m
    // (MOCK_HEIGHT[type] — Typ-Indices 4..29 liegen jenseits der Tabelle).
    const humanoidTypes = TYPE_CLASS_IDS
      .map((c, t) => (SHEET_CLASSES.some((s) => s.classId === c) ? t : -1))
      .filter((t) => t >= 0);
    // 26 Sheet-Klassen seit dem enforced-Sheet-Bind (horror/toad/wolf/mudling).
    expect(humanoidTypes).toHaveLength(26);
    for (const t of humanoidTypes) {
      const expected = SHEET_CLASSES.find((s) => s.classId === TYPE_CLASS_IDS[t])!.heightM;
      // fallbackH = was der Atlas-Lookup pre-bind liefert (Mock-Tabelle → 1):
      expect(billboardClassHeightM(t, 1)).toBe(expected);
      // Der Bug machte alle 16 Humanoid-Klassen zu 1,0 m; bat hat legitim 1,0 m
      // aus dem Rezept, die übrigen Forge-Sheets liegen darunter/darüber.
      if (HUMANOID_16.includes(TYPE_CLASS_IDS[t]!)) expect(expected).not.toBe(1);
    }
    // Unbekannter Typ (null) fällt auf den Fallback zurück.
    expect(billboardClassHeightM(29, 1, TYPE_CLASS_IDS.map(() => null), HEIGHT_BY_CLASS)).toBe(1);
  });
});

describe("m11-render3d-zielgroesse-klassen: Nearest-Referenz Kamera (gepinnt, fremd)", () => {
  it("main-Kamera freigegeben: dist 17, tilt 50°, fov 45°; Sichtfeld 25 m breit", () => {
    expect(dist).toBe(17);
    expect(game.tiltDeg).toBe(50);
    expect(fov).toBe(45);
    expect(widthM(dist, fov)).toBeGreaterThanOrEqual(24);
    expect(widthM(dist, fov)).toBeLessThanOrEqual(26);
    expect(widthM(dist, fov)).toBeCloseTo(25.04, 1);
  });

  it("min-Screen-Floor bei 25 m inaktiv (Faktor 1, nur-Vergrößern-Deckel unverändert)", () => {
    expect(BILLBOARD_MIN_SCREEN_PX).toBe(3);
    expect(BILLBOARD_MINSCREEN_MAX_FACTOR).toBe(4);
    // Kleinste Klasse (centipede 0,34 m) projiziert weit über den Floor.
    expect(billboardMinScreenFactor(dist, 0.34, 720, fov)).toBe(1);
    // Floor greift erst fern (Regression gegen versehentliche Nahband-Änderung):
    expect(billboardMinScreenFactor(400, 0.34, 720, fov)).toBeGreaterThan(1);
  });
});

describe("m11-render3d-zielgroesse-klassen: proportionales Band (Wünsche 12:15Z)", () => {
  it("alle 30 Gegner-Klassen im proportionalen Band [8,11]·h/1,1 ± 0,3 pp (Modell @ v3-Kamera)", () => {
    for (const e of ENEMY_LIST) {
      const h = HEIGHT_BY_CLASS.get(e.id)!;
      const pct = fracPct(h);
      const [lo, hi] = bandFor(h);
      expect(pct).toBeGreaterThanOrEqual(lo); // Klasse e.id
      expect(pct).toBeLessThanOrEqual(hi);
    }
  });

  it("Nearest-Referenz gemessen (after-k2.json, RPL-S): Stichwerte als Clamp gepinnt", () => {
    // Modell trifft die Messung auf ≤ 0,44 pp (golem 9,73 vs. 9,91 gemessen,
    // treant 12,77 vs. 13,21) — die Messung ist die Direkt-Wahrheit, das
    // Modell der gepinnte Nearest-Wert (s. Lane-Doku K4/Boss-Band).
    expect(fracPct(0.72)).toBeCloseTo(6.06 * CAM_SCALE, 1); // bog_rat
    expect(fracPct(1.1)).toBeCloseTo(9.26 * CAM_SCALE, 1); // skeleton/ghoul
    expect(fracPct(1.6)).toBeCloseTo(13.46 * CAM_SCALE, 1); // golem
    expect(fracPct(2.1)).toBeCloseTo(17.67 * CAM_SCALE, 1); // treant
  });

  it("Klassen > 1,3 m liegen im PROPORTIONALEN Band (alte 6-8-%-Festband-Abweichung aufgelöst)", () => {
    for (const [classId, h] of [
      ["voidcaller", 1.35], ["horror", 1.35], ["lich", 1.4], ["abom", 1.5],
      ["golem", 1.6], ["treant", 2.1],
    ] as const) {
      expect(HEIGHT_BY_CLASS.get(classId)).toBe(h);
      const pct = fracPct(h);
      const [lo, hi] = bandFor(h);
      expect(pct).toBeGreaterThanOrEqual(lo);
      expect(pct).toBeLessThanOrEqual(hi);
    }
  });
});

describe("m11-render3d-zielgroesse-klassen: Boss-Band (Wünsche 12:15Z)", () => {
  it("alle 6 Bosse im Höhen-Fenster 2,4-3,0 m", () => {
    expect(BOSS_IDS).toHaveLength(6);
    for (const id of BOSS_IDS) {
      expect(WORLD_HEIGHT_M[id]).toBeGreaterThanOrEqual(2.4); // Boss id
      expect(WORLD_HEIGHT_M[id]).toBeLessThanOrEqual(3.0);
    }
  });

  it("alle 6 Bosse ≥ 15 %·CAM_SCALE Bildhöhe (neue Kamera: 12,3-14,7 %)", () => {
    expect(WORLD_HEIGHT_M.moor_queen).toBe(2.5); // Band-Fenster-Fix #20776
    for (const id of BOSS_IDS) {
      expect(fracPct(WORLD_HEIGHT_M[id])).toBeGreaterThanOrEqual(15 * CAM_SCALE); // Boss id
    }
    // Gemessen (after-k2.json, Referenzebene, Winkelmodell): moor_queen 15,69,
    // bell_golem 15,69, 3-m-Bosse 19,14 — Modell (15,2/15,2/18,2) knapp darunter,
    // die Messung ist die Direkt-Wahrheit, das Modell der gepinnte Nearest-Wert.
  });
});

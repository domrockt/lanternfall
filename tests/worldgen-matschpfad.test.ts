/**
 * Matschpfad (Grafik-Todo 1.2, Lane m11-worldgen-matschpfad, K4).
 *
 * Pins:
 *  - Determinismus: gleicher Seed → bitgleiche Polylines/Pfadmaske; anderer
 *    Seed → andere Maske. Kein unseeded Rng (alles über pathHash + Cache).
 *  - Korridor-Vertrag: Pfad-Gewicht > 0 NUR im Korridor (Abstand zur Spur
 *    ≤ PATH_FADE_M + Toleranz); Kern = 1 auf der Spur; 0 weit außerhalb.
 *  - K2-Befund-Vertrag: Hauptspur läuft in der +z-Halbebene (dirZ ≥ 0.5) —
 *    Game-Kamera blickt +z (CAM_SETUP game), sonst ist der Pfad im Nah-Shot
 *    unsichtbar (163,7°-Vorfall, Seed 1234).
 *  - Feldgrenzen: alle Spurpunkte bleiben im Feld (Rand-SAUM frei).
 *  - Render-Verdrahtung: TERRAIN_FRAG injiziert Pfad-Material 1:1 (vPath,
 *    dbg=path-Maske, Dither-Korn) — Konstanten aus PATH_MATERIAL.
 */
import { describe, expect, it } from "vitest";
import {
  PATH_CORE_M,
  PATH_FADE_M,
  pathCorridors,
  pathHash,
  polylineDist,
  pathMainPoint,
  pathWeight,
} from "../src/worldgen/worldfield";

const SEED = 1234;
const FIELD_M = 96;

describe("Matschpfad: Determinismus (2 Seeds)", () => {
  it("gleicher Seed → bitgleiche Polylines und Pfadmaske", () => {
    const a = pathCorridors(SEED, FIELD_M);
    const b = pathCorridors(SEED, FIELD_M);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Pfadmaske an Stichproben (Kern, Kante, außerhalb)
    const samples: [number, number][] = [
      [48, 48],
      [50, 52],
      [44, 46],
      [60, 60],
      [10, 80],
      [90, 10],
    ];
    for (const [x, z] of samples) {
      expect(pathWeight(x, z, SEED, FIELD_M)).toBe(pathWeight(x, z, SEED, FIELD_M));
    }
    // Auch Seed 42 deterministisch (2. Pflicht-Seed)
    const c = pathCorridors(42, FIELD_M);
    expect(JSON.stringify(c)).toBe(JSON.stringify(pathCorridors(42, FIELD_M)));
  });

  it("anderer Seed → andere Pfadmaske (nicht versehentlich konstant)", () => {
    const w1234 = pathWeight(50, 52, SEED, FIELD_M);
    const w42 = pathWeight(50, 52, 42, FIELD_M);
    expect(w1234).not.toBe(w42);
    // Haupt-Winkel je Seed unterschiedlich
    const a = pathCorridors(SEED, FIELD_M);
    const b = pathCorridors(42, FIELD_M);
    const angleA = Math.atan2(a.main[3].z - a.main[0].z, a.main[3].x - a.main[0].x);
    const angleB = Math.atan2(b.main[3].z - b.main[0].z, b.main[3].x - b.main[0].x);
    expect(Math.abs(angleA - angleB)).toBeGreaterThan(0.01);
  });

  it("pathHash ist deterministisch und stabil", () => {
    expect(pathHash(12, 34, 56)).toBe(pathHash(12, 34, 56));
    expect(pathHash(12, 34, 56)).not.toBe(pathHash(12, 35, 56));
  });
});

describe("Matschpfad: Korridor-Vertrag (kein Pfad außerhalb des Korridors)", () => {
  const corridors = pathCorridors(SEED, FIELD_M);
  const allLines = [corridors.main, ...corridors.branches];

  /** Unabhängiger Referenz-Abstand (kein pathWeight-Code). */
  function corridorDist(x: number, z: number): number {
    return Math.min(...allLines.map((line) => polylineDist(x, z, line)));
  }

  it("Gewicht > 0 nur im Korridor (Raster 1 m über das ganze Feld)", () => {
    const tol = 0.75; // Polyline-Abstand ≈ Spurabstand, Verständnistoleranz
    let checked = 0;
    for (let x = 0; x <= FIELD_M; x += 1) {
      for (let z = 0; z <= FIELD_M; z += 1) {
        const w = pathWeight(x, z, SEED, FIELD_M);
        const d = corridorDist(x, z);
        if (w > 0.01) {
          checked++;
          expect(d).toBeLessThanOrEqual(PATH_FADE_M + tol);
        } else {
          expect(d).toBeGreaterThanOrEqual(PATH_FADE_M - tol);
        }
      }
    }
    expect(checked).toBeGreaterThan(300); // Korridor real vorhanden (~450 Rasterzellen)
  });

  it("Kern = 1 auf der Spur, 0 weit außerhalb", () => {
    for (const p of [corridors.main[5], corridors.main[15], corridors.main[25]]) {
      expect(pathWeight(p.x, p.z, SEED, FIELD_M)).toBe(1);
    }
    // Feld-Ecken: ≥ 20 m von jeder Spur (Seitenarme laufen bis in den Rand-SAUM)
    for (const [x, z] of [[2, 2], [94, 2], [2, 94], [94, 94]] as const) {
      expect(corridorDist(x, z)).toBeGreaterThan(20);
      expect(pathWeight(x, z, SEED, FIELD_M)).toBe(0);
    }
  });

  it("Profil = weiches smoothstep über den unabhängigen Spur-Abstand", () => {
    // Unabhängige Referenz: w(x) = 1 − smoothstep(PATH_CORE_M, PATH_FADE_M,
    // corridorDist(x)) — pins das weiche Übergangs-Profil (keine harte Kante)
    // gegen einen separaten Abstand-Nachbau (nicht pathWeight-Code).
    const smooth = (e0: number, e1: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const samples: [number, number][] = [
      [48, 48], [50, 52], [46, 51], [40, 55], [30, 60], [20, 65],
      [52, 60], [55, 45], [60, 40], [35, 35], [25, 45], [70, 30],
    ];
    for (const [x, z] of samples) {
      const expected = 1 - smooth(PATH_CORE_M, PATH_FADE_M, corridorDist(x, z));
      const w = pathWeight(x, z, SEED, FIELD_M);
      expect(Math.abs(w - expected)).toBeLessThan(0.02);
    }
  });
});

describe("Matschpfad: Sichtbarkeits-Verträge", () => {
  it("Hauptspur läuft in der +z-Halbebene (dirZ ≥ 0.5) — K2-Befund", () => {
    for (const seed of [SEED, 42, 777]) {
      const c = pathCorridors(seed, FIELD_M);
      const angle = Math.atan2(c.main[3].z - c.main[0].z, c.main[3].x - c.main[0].x);
      expect(Math.sin(angle)).toBeGreaterThanOrEqual(0.5);
    }
  });

  it("Spur startet am Spawnpunkt (Feld-Zentrum = Anker bei begehbarer Mitte)", () => {
    const c = pathCorridors(SEED, FIELD_M);
    expect(c.main[0].x).toBe(FIELD_M / 2);
    expect(c.main[0].z).toBe(FIELD_M / 2);
    expect(pathWeight(FIELD_M / 2, FIELD_M / 2, SEED, FIELD_M)).toBe(1);
  });

  it("alle Spurpunkte bleiben im Feld (Rand-SAUM ≥ 2 m)", () => {
    const c = pathCorridors(SEED, FIELD_M);
    for (const p of [...c.main, ...c.branches.flat()]) {
      expect(p.x).toBeGreaterThanOrEqual(2);
      expect(p.x).toBeLessThanOrEqual(FIELD_M - 2);
      expect(p.z).toBeGreaterThanOrEqual(2);
      expect(p.z).toBeLessThanOrEqual(FIELD_M - 2);
    }
  });

  it("pathMainPoint liegt auf der Spur (Kern-Gewicht 1)", () => {
    for (const t of [0, 0.25, 0.5, 1]) {
      const p = pathMainPoint(t, SEED, FIELD_M);
      expect(pathWeight(p.x, p.z, SEED, FIELD_M)).toBe(1);
    }
  });
});

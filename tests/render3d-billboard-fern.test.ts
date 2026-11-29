/**
 * tests/render3d-billboard-fern.test.ts — Lane m11-render3d-billboard-fern-lesbar (K3).
 *
 * Guard auf den Muss-4-Fix der Folgeabnahme (docs/lanes/m11-scene-folgeabnahme.md
 * K2, art-director R2: „In Übersicht/Ufer sind trotz 1024 Billboard-Instanzen
 * < 10 Gegner erkennbar“): die min-Screen-Größe der Gegner-Billboards ist an
 * die Kameradistanz gekoppelt — ein Billboard, das kleiner als
 * BILLBOARD_MIN_SCREEN_PX (3 px, Muss 4: „≥ ~2–3 px“) projizieren würde, wird
 * aufgeskaliert (Deckel BILLBOARD_MINSCREEN_MAX_FACTOR 4). Basis: minsize-
 * Logik der Lane m11-render3d-bone-minsize (BONE_MINSCREEN_FACTOR, details.ts)
 * — hier distanz-gekoppelt erweitert, nicht neu gebaut.
 *
 * Geprüft (min-size je Distanzband, reine Funktion billboardMinScreenFactor):
 *  1. Nahband bitgleich: game (14 m), closeup (7,5 m) → Faktor exakt 1
 *     (Pin: kontakt-Kriterium „≥ 3 Gegnertypen lesbar“ bleibt unberührt).
 *  2. Referenz-Weit-Kameras: overview (~148 m zum Anker) und shore (~45 m)
 *     → Faktor 1 (Vorher-Befund Probe: projizierte Größe dort 5–12 px, der
 *     Floor greift an diesen Kameras NICHT — ehrlich gepinnt).
 *  3. Fern-Band greift: gering aufgelöster Buffer (360 px) + große Distanz
 *     (250 m) und Deep-Far (600 m) → Faktor > 1, skalierte Projektion ≥ 3 px.
 *  4. Deckel: sehr große Distanz → Faktor exakt MAX_FACTOR (keine Entartung).
 *  5. Monotonie/Degenerierte Eingaben → Faktor 1, keine Division durch 0.
 * Vorher-Beleg: ~/games/.evidence/m11-render3d-billboard-fern-lesbar/
 * fern-probe-before.json (Renderer Mesa Intel RPL-S, 0 JS-Fehler).
 */
import { describe, expect, it } from "vitest";
import {
  BILLBOARD_MINSCREEN_MAX_FACTOR,
  BILLBOARD_MIN_SCREEN_PX,
  billboardMinScreenFactor,
} from "../src/render3d/billboards";

const tanHalfDeg = (fovDeg: number): number => Math.tan((fovDeg * Math.PI) / 360);
/** Projektionierte Höhe in Buffer-px (gleiche Näherung wie Probe/Implementierung). */
const projPx = (hM: number, distM: number, bufferH: number, fovDeg: number): number =>
  (hM * (bufferH * 0.5)) / (tanHalfDeg(fovDeg) * distM);

describe("Konstanten (Muss 4: ≥ ~2–3 px)", () => {
  it("Floor = 3 px, Deckel = 4", () => {
    expect(BILLBOARD_MIN_SCREEN_PX).toBe(3);
    expect(BILLBOARD_MINSCREEN_MAX_FACTOR).toBe(4);
  });
});

describe("Nahband bitgleich (Faktor 1)", () => {
  it("game-Kamera (dist 14, fov 25, buffer 720): alle Real-Klassen unverändert", () => {
    for (const h of [0.72, 0.85, 1.1, 1.25, 1.6]) {
      expect(billboardMinScreenFactor(14, h, 720, 25)).toBe(1);
    }
  });

  it("closeup-Kamera (dist 7.5, fov 25): unverändert", () => {
    expect(billboardMinScreenFactor(7.5, 0.72, 720, 25)).toBe(1);
  });

  it("Rechenweg Nahband: projizierte Höhe weit über dem Floor", () => {
    // kleinste Klasse (bog_rat 0.72 m) an game-Distanz ≈ 84 px ≫ 3 px
    expect(projPx(0.72, 14, 720, 25)).toBeGreaterThan(80);
  });
});

describe("Referenz-Weit-Kameras (Vorher-Befund: Floor greift dort nicht)", () => {
  it("overview (~148 m zum Anker, fov 26, buffer 720): Faktor 1", () => {
    expect(billboardMinScreenFactor(148, 1.1, 720, 26)).toBe(1);
    expect(billboardMinScreenFactor(148, 0.72, 720, 26)).toBe(1);
    // kleinste Klasse (bog_rat 0.72 m) dort ≈ 7.6 px (Projektion bei exakt
    // 148 m) — deckungsgleich mit dem Vorher-Messwert (fern-probe-before.json:
    // alle on-screen-Instanzen im 5–12-px-Bucket)
    expect(projPx(0.72, 148, 720, 26)).toBeGreaterThanOrEqual(4.5);
  });

  it("shore (~45 m, fov 26): Faktor 1", () => {
    expect(billboardMinScreenFactor(45, 0.72, 720, 26)).toBe(1);
  });
});

describe("Fern-Band: Floor greift (min-size je Distanzband)", () => {
  it("halber Buffer (360 px) + 250 m, kleinste Klasse: Faktor > 1, Ziel ≥ 3 px", () => {
    const f = billboardMinScreenFactor(250, 0.72, 360, 26);
    expect(projPx(0.72, 250, 360, 26)).toBeLessThan(3); // sonst kein Floor-Bedarf
    expect(f).toBeGreaterThan(1.3);
    expect(f).toBeLessThan(1.34);
    expect(projPx(0.72 * f, 250, 360, 26)).toBeGreaterThanOrEqual(3);
  });

  it("Deep-Far (600 m, buffer 720, fov 26): Faktor ≈ 1.60, skaliert ≥ 3 px", () => {
    const f = billboardMinScreenFactor(600, 0.72, 720, 26);
    expect(f).toBeGreaterThan(1.6);
    expect(f).toBeLessThan(1.61);
    expect(projPx(0.72 * f, 600, 720, 26)).toBeGreaterThanOrEqual(3);
  });

  it("Floor gilt je Klasse: 1.6-m-Klassen brauchen weniger Faktor als 0.72-m", () => {
    const small = billboardMinScreenFactor(600, 0.72, 720, 26);
    const big = billboardMinScreenFactor(600, 1.6, 720, 26);
    expect(small).toBeGreaterThan(1);
    expect(big).toBeGreaterThanOrEqual(1);
    expect(big).toBeLessThan(small);
  });

  it("Distanzband-Raster: nach Skalierung nie unter dem Floor (außer Deckel)", () => {
    for (const dist of [100, 150, 200, 300, 450, 600, 1000, 2000]) {
      for (const h of [0.72, 1.1, 1.6]) {
        for (const bufferH of [360, 720]) {
          const f = billboardMinScreenFactor(dist, h, bufferH, 26);
          expect(f).toBeGreaterThanOrEqual(1);
          const scaled = projPx(h * f, dist, bufferH, 26);
          if (f < BILLBOARD_MINSCREEN_MAX_FACTOR) expect(scaled).toBeGreaterThanOrEqual(3 - 1e-6);
          else expect(f).toBe(BILLBOARD_MINSCREEN_MAX_FACTOR);
        }
      }
    }
  });
});

describe("Deckel + Robustheit", () => {
  it("sehr große Distanz → Faktor exakt MAX_FACTOR (keine Riesen-Billboards)", () => {
    expect(billboardMinScreenFactor(1e6, 0.72, 720, 26)).toBe(BILLBOARD_MINSCREEN_MAX_FACTOR);
  });

  it("Monotonie in der Distanz (nur wachsen, nie schrumpfen)", () => {
    let last = 1;
    for (let dist = 50; dist <= 2000; dist += 50) {
      const f = billboardMinScreenFactor(dist, 0.72, 720, 26);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
  });

  it("Degenerierte Eingaben → Faktor 1 (kein Crash, keineDivision durch 0)", () => {
    expect(billboardMinScreenFactor(0, 1.1, 720, 26)).toBe(1);
    expect(billboardMinScreenFactor(-5, 1.1, 720, 26)).toBe(1);
    expect(billboardMinScreenFactor(14, 0, 720, 25)).toBe(1);
    expect(billboardMinScreenFactor(14, 1.1, 0, 25)).toBe(1);
    expect(billboardMinScreenFactor(14, 1.1, 720, 0)).toBe(1);
    expect(billboardMinScreenFactor(NaN, 1.1, 720, 26)).toBe(1);
  });
});

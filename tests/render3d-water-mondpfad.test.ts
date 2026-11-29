/**
 * tests/render3d-water-mondpfad.test.ts — Lane m11-render3d-water-mondpfad (K3).
 *
 * Pinnt den Mondpfad/Licht-Streak (src/render3d/water.ts):
 *  - deterministische Glanzmitte: moonPathCenterXZ ist die Spiegelung der
 *    Licht-Richtung an der Wasserebene — gleiche Eingaben bitgleich, pinnte
 *    Zahlen für den Nacht-Mond von lights.ts (−0.8, 0.3, −0.52).
 *  - Pfad-Gewicht: Maximum auf der Achse an der Glanzmitte, sanfte laterale
 *    Ausklingung (monoton), Dämpfung mit Entfernung (monoton jenseits der
 *    Mitte), deterministisch (2 Aufrufe bitgleich).
 *  - Tageszeit-Kopplung: Pfad-Intensität aus der daynight-Rampe — Nacht
 *    bitgleich 1, Dawn auf MOON_PATH_DAWN_KEEP abgeschwächt; WaterSurface.
 *    setDayNight konsumiert dayNightAt (daynight.ts unangetastet).
 *  - Palette-Treue bleibt (WATER_LOOK_COLORS unverändert, water-look-Test).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  MOON_PATH_DAWN_KEEP,
  MOON_PATH_FADE_M,
  WATER_LOOK_COLORS,
  WaterSurface,
  moonPathCenterXZ,
  moonPathIntensityAt,
  moonPathWeightAt,
} from "../src/render3d/water";
import { dayNightAt } from "../src/render3d/daynight";
import { LightsRig } from "../src/render3d/lights";
import { computeWaterMask, type WaterMask } from "../src/worldgen/water";

/** Nacht-Mond von lights.ts (flacher NW-Mond, moonDirOf im Probe). */
const L = { x: -0.8, y: 0.3, z: -0.52 };
/** Probe-Kamera wie im before-Shot (Ufer-Blick W/NW). */
const CAM = { x: 60, y: 20, z: 80 };

function straightShoreMask(): WaterMask {
  return computeWaterMask({
    originX: 0,
    originY: 0,
    width: 16,
    height: 20,
    seed: 7,
    heightAt: (_x: number, y: number) => (y < 10 ? -1.5 : 0.5),
  });
}

describe("render3d water mondpfad (m11-render3d-water-mondpfad)", () => {
  it("Glanzmitte: Spiegelung der Licht-Richtung an der Wasserebene, deterministisch (pinnte Zahlen)", () => {
    // s = camY / L.y = 20 / 0.3 = 66.6̄ → x = 60 − 53.3̄ = 6.6̄, z = 80 − 34.6̄ = 45.3̄
    const c1 = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    expect(c1.x).toBeCloseTo(6.6667, 3);
    expect(c1.z).toBeCloseTo(45.3333, 3);
    // Rein funktional: gleiche Eingaben ⇒ bitgleich gleiche Mitte.
    const c2 = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    expect(c2.x).toBe(c1.x);
    expect(c2.z).toBe(c1.z);
    // Flacher Mond (kleines L.y) wird über max(ly, 0.05) stabilisiert — kein
    // Explodieren der Mitte.
    const flat = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, -1, 0.001, 0);
    expect(Number.isFinite(flat.x)).toBe(true);
    expect(Math.abs(flat.x - CAM.x)).toBeLessThan(CAM.y / 0.05 + 1);
  });

  it("Pfad-Gewicht: Maximum an der Glanzmitte, sanft lateral ausklingend, mit Entfernung gedämpft, deterministisch", () => {
    const center = moonPathCenterXZ(CAM.x, CAM.y, CAM.z, L.x, L.y, L.z);
    const wCenter = moonPathWeightAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z);
    // An der Glanzmitte: latK = alongK = 1 → Gewicht = exp(−tC/FADE) > 0.
    const tC = (CAM.y / Math.max(L.y, 0.05)) * Math.hypot(L.x, L.z);
    expect(wCenter).toBeCloseTo(Math.exp(-tC / MOON_PATH_FADE_M), 5);
    expect(wCenter).toBeGreaterThan(0.3);
    expect(wCenter).toBeLessThanOrEqual(1);

    // Lateral: 3 harte Toon-Stufen, nicht-steigend quer zur Achse (kein
    // Gradient-Auslauf — art-director-Anforderung), am Rand praktisch weg.
    const azLen = Math.hypot(L.x, L.z);
    const azx = L.x / azLen;
    const azz = L.z / azLen;
    const perp = { x: -azz, z: azx }; // Einheitsvektor ⊥ Pfad-Achse
    let prev = wCenter;
    for (const off of [0.5, 2, 6, 15]) {
      const w = moonPathWeightAt(
        CAM.x, CAM.y, CAM.z,
        center.x + perp.x * off, center.z + perp.z * off, L.x, L.y, L.z,
      );
      expect(w).toBeLessThanOrEqual(prev); // Stufen: nie ansteigend
      prev = w;
    }
    expect(prev).toBeLessThan(0.01); // 15 m seitlich: Pfad praktisch weg

    // Dämpfung mit Entfernung: jenseits der Glanzmitte fällt das Gewicht
    // entlang der Achse weiter ab (fern = schwächer, kein heller Horizontstreifen).
    const far = moonPathWeightAt(
      CAM.x, CAM.y, CAM.z,
      CAM.x + azx * tC * 2, CAM.z + azz * tC * 2, L.x, L.y, L.z,
    );
    expect(far).toBeLessThan(wCenter);

    // Determinismus: 2 Aufrufe bitgleich.
    const wAgain = moonPathWeightAt(CAM.x, CAM.y, CAM.z, center.x, center.z, L.x, L.y, L.z);
    expect(wAgain).toBe(wCenter);
  });

  it("Tageszeit-Kopplung: Nacht bitgleich 1, Dawn abgeschwächt, WaterSurface.setDayNight konsumiert daynight", () => {
    // Reine Kurve: dawnK 0 → exakt 1 (Nacht-voll, bitgleich Default-Uniform),
    // dawnK 1 → MOON_PATH_DAWN_KEEP, dazwischen monoton.
    expect(moonPathIntensityAt(0)).toBe(1);
    expect(moonPathIntensityAt(1)).toBe(MOON_PATH_DAWN_KEEP);
    expect(moonPathIntensityAt(0.5)).toBeGreaterThan(MOON_PATH_DAWN_KEEP);
    expect(moonPathIntensityAt(0.5)).toBeLessThan(1);

    // Konsum der daynight-Exporte: Nacht-Sekunden (dawnK 0) → 1, Rundenende
    // (1800 s, dawnK 1) → abgeschwächt.
    expect(dayNightAt(300).dawnK).toBe(0);
    expect(dayNightAt(1800).dawnK).toBe(1);

    const ws = new WaterSurface(straightShoreMask());
    expect(ws.uPathIntensity.value).toBe(1); // Default = Nacht-voll
    ws.setDayNight(300);
    expect(ws.uPathIntensity.value).toBe(1); // Nacht bitgleich
    ws.setDayNight(1800);
    expect(ws.uPathIntensity.value).toBe(MOON_PATH_DAWN_KEEP); // Dawn gedämpft
    ws.setDayNight(Number.NaN); // sicherer Default: Nacht
    expect(ws.uPathIntensity.value).toBe(1);
    ws.dispose();
  });

  it("Palette-Treue: der Streak nutzt weiter die gepinnten Wasser-Farben", () => {
    expect(WATER_LOOK_COLORS.glint).toBe(12); // candleWhite — Pfad-Farbe
    expect(WATER_LOOK_COLORS.water).toBe(6);
    expect(WATER_LOOK_COLORS.foam).toBe(9);
    expect(WATER_LOOK_COLORS.deep).toBe(2);
  });

  it("moonDirOf + Streak arbeiten auf derselben Licht-Richtung (LightsRig nur gelesen)", () => {
    // moonDirOf liest das LightsRig; der Pfad verwendet dieselbe Richtung —
    // Verträglichkeits-Pin: normalize(moonDirOf) hat positiven Y-Anteil (Mond
    // über dem Horizont), sonst wäre die Glanzmitte hinter der Kamera.
    const rig = new LightsRig(new THREE.Scene());
    const dir = rig.moon.position.clone().sub(rig.moon.target.position).normalize();
    expect(dir.y).toBeGreaterThan(0);
  });
});

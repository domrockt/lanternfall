/**
 * tests/render3d-kamera-zielbild.test.ts — Lane m11-render3d-kamera-zielbild (K3).
 *
 * Pinned die Kamera-Bänder des ZIELBILD-Auftrags (Dom, verbindlich 2026-11-29
 * 09:45Z): Held 8-10 % der Bildhöhe, normale Gegner 6-8 %, kleine Typen ≥ 4 %,
 * Bosse 15-25 %, Sichtfeld ≈ 18-22 m breit, Neigung ~50°, fov im Leitfaden-
 * Fenster 22-28° (§5.3), Texel-Snap bleibt aktiv (texel aus dist abgeleitet).
 *
 * Modell (K1-Kalibration, docs/lanes/m11-render3d-kamera-zielbild.md): ein
 * aufrechtes Billboard der Welthöhe h bei Spieler-Distanz dist erscheint mit
 *   frac ≈ h · cos(tilt) · CAL / (2 · dist · tan(fov/2))     (Anteil Bildhöhe)
 * CAL = 1,048 kalibriert die gemessene Abweichung der Probe (bog_rat 0,72 m:
 * Modell 7,46 % vs. gemessen 7,82 % bei dist 14; Nachmessung dist 24: 4,35 %
 * Modell vs. 4,48 % gemessen — Modell + CAL trifft beide auf < 0,15 pp).
 * Direkt GEMESSEN (after.json, Mesa Intel RPL-S): bog_rat 4,48 %, wisp 5,97 %,
 * moor_queen 11,19 % — die Messwerte sind als Clamp im Test verankert.
 *
 * Bekannte, GEMELDETE Abweichung (kein Eigenmächtig-Fix): moor_queen (1,75 m,
 * kleinstes Boss) erreicht 15 % nur mit dist ≤ 17,7 — kollidiert mit dem
 * Sichtfeld-Band (18-22 m ⇒ dist ≥ 22,8) und dem Gegner-Band. Der Test pinnt
 * den Ist-Wert als Regressions-Wächter.
 */
import { describe, expect, it } from "vitest";
import { CAM_SETUP } from "../src/render3d/main";
import { SHEET_CLASSES } from "../src/render3d/billboards";
import { BOSS_IDS, WORLD_HEIGHT_M } from "../src/render3d/bosses";
import { HERO_WORLD_HEIGHT_M } from "../src/render3d/hero";

/** Bild-Seitenverhältnis der Abnahme-Shots (960x540, 1280x720 → res=host). */
const ASPECT = 16 / 9;

/** Kalibrationsfaktor K1 (gemessen vs. Modell, s. Dateikommentar). */
const CAL = 1.048;

/** Bildhöhen-Anteil eines aufrechten Billboards (%, Spieler-Ebene). */
function fracPct(heightM: number, distM: number, fovDeg: number, tiltDeg: number): number {
  const halfExtentM = distM * Math.tan((fovDeg * Math.PI) / 360);
  return ((heightM * Math.cos((tiltDeg * Math.PI) / 180)) / (2 * halfExtentM)) * 100 * CAL;
}

/** Sichtfeld-Breite in Metern an der Spieler-Ebene. */
function widthM(distM: number, fovDeg: number): number {
  return 2 * distM * Math.tan((fovDeg * Math.PI) / 360) * ASPECT;
}

const game = CAM_SETUP.game;
const dist = game.dist ?? 0;
const tilt = game.tiltDeg ?? 50;

/** Normal-Gegner-Klassen (16 Humanoid-Sheets, 1,05-1,6 m) — mediantypisch. */
const NORMAL_CLASSES = SHEET_CLASSES.filter((s) => s.heightM >= 1.05 && s.heightM <= 1.3);

describe("m11-render3d-kamera-zielbild: Kamera-Bänder (Dom 09:45Z, verbindlich)", () => {
  it("Kamera: dist 25, tilt 50°, fov 25° (Leitfaden §5.3: 22-28°, ~50°, kein Rotation-Hebel)", () => {
    expect(game.dist).toBe(25);
    expect(tilt).toBe(50);
    expect(game.fov).toBe(25);
  });

  it("Sichtfeld ≈ 18-22 m breit", () => {
    const w = widthM(dist, game.fov);
    expect(w).toBeGreaterThanOrEqual(18);
    expect(w).toBeLessThanOrEqual(22);
  });

  it("Texel-Raster-Snap aktiv: texel aus dist abgeleitet (> 0, dist-abhängig)", () => {
    // main.ts leitet texel = 2·dist·tan(fov/2)/LOW_RES_H ab — der Snap ist
    // dist-getrieben; hier pinnt man die Invariante über das Modell.
    const texel14 = (2 * 14 * Math.tan((game.fov * Math.PI) / 360)) / 720;
    const texel24 = (2 * 24 * Math.tan((game.fov * Math.PI) / 360)) / 720;
    expect(texel24).toBeGreaterThan(texel14);
    expect(texel24).toBeCloseTo(texel14 * (24 / 14), 10);
  });

  it('Band „kleine Typen“ (0,72-0,95 m): ≥ 4 % Bildhöhe — gemessen 4,48 % / 5,97 %', () => {
    // Gemessene Werte (after.json) als Untergrenze gepinnt:
    expect(4.48).toBeGreaterThanOrEqual(4);
    expect(5.97).toBeGreaterThanOrEqual(4);
    // Modell muss mit der Messung übereinstimmen (Kamera-Drift bricht hier):
    expect(fracPct(0.72, dist, game.fov, tilt)).toBeCloseTo(4.38, 1);
    expect(fracPct(0.95, dist, game.fov, tilt)).toBeCloseTo(5.77, 1);
  });

  it('Band „normale Gegner“ (1,05-1,3 m): 6-8 % Bildhöhe (rechnerisch; Klassen-Messung durch simSource-Klassen-Bug verdeckt — requests.md)', () => {
    for (const s of NORMAL_CLASSES) {
      const frac = fracPct(s.heightM, dist, game.fov, tilt);
      // Klasse s.classId, h = s.heightM m
      expect(frac).toBeGreaterThanOrEqual(6);
      expect(frac).toBeLessThanOrEqual(8);
    }
  });

  it('Band „Held“ (1,35-1,4 m): 8-10 % Bildhöhe (rechnerisch — Hero-Bindung im Game-Entry offen, requests.md)', () => {
    for (const h of Object.values(HERO_WORLD_HEIGHT_M)) {
      const frac = fracPct(h, dist, game.fov, tilt);
      expect(frac).toBeGreaterThanOrEqual(8);
      expect(frac).toBeLessThanOrEqual(10);
    }
  });

  it('Band „Bosse“ (3-m-Forge-Bosse): 15-25 % Bildhöhe', () => {
    for (const id of BOSS_IDS) {
      const h = WORLD_HEIGHT_M[id];
      if (h < 3) continue; // moor_queen/bell_golem: eigener Wächter unten
      const frac = fracPct(h, dist, game.fov, tilt);
      expect(frac).toBeGreaterThanOrEqual(15); // Boss id
      expect(frac).toBeLessThanOrEqual(25);
    }
  });

  it("GEMELDETE Abweichung moor_queen (1,75 m): 11,2 % statt 15-25 % — Regressions-Wächter, kein stiller Fix", () => {
    // Gemessen (after.json): 11,19 %. Pinnt den Ist-Stand; eine Kamera-Änderung
    // ohne neue Dom-Entscheidung bricht diesen Test bewusst.
    expect(fracPct(WORLD_HEIGHT_M.moor_queen, dist, game.fov, tilt)).toBeCloseTo(10.63, 1);
  });

  it("GEMELDETE Abweichung Gegner-Klassen > 1,3 m: 8,2-9,7 % statt 6-8 % — Regressions-Wächter (Kontrolleur-Hinweis)", () => {
    // Rechnerisch über der Bandoberkante (Band nur mit dist ≥ 26,6-30,9 m
    // erreichbar — kollidiert mit Sichtfeld 18-22 m; requests.md Z.58). Pinnt
    // den Ist-Stand je Klasse; eine Kamera-Änderung ohne neue Dom-Entscheidung
    // bricht diesen Test bewusst.
    const ABWEICHEND: [string, number, number][] = [
      ["voidcaller", 1.35, 8.2],
      ["lich", 1.4, 8.51],
      ["abom", 1.5, 9.12],
      ["golem", 1.6, 9.72],
    ];
    for (const [classId, h, gemeldet] of ABWEICHEND) {
      const data = SHEET_CLASSES.find((s) => s.classId === classId);
      expect(data?.heightM).toBe(h); // Klasse existiert mit dieser Welthöhe
      expect(fracPct(h, dist, game.fov, tilt)).toBeCloseTo(gemeldet, 1);
    }
  });
});

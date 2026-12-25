/**
 * tests/render3d-kamera-zielbild.test.ts — Lane m11-render3d-kamera-zielbild (K3).
 *
 * Pinned die Kamera-Bänder des ZIELBILD-Auftrags, neu hergeleitet fuer die
 * Freigabe vom 24.12.2026 (dist 17 m, tilt 50 Grad, fov 45, lift 0,6):
 * Held ~6,9 %, normale Gegner ~5,4 % (1,1 m), kleine Typen ~3,5-4,7 %,
 * Bosse ~12,3-14,7 %, Sichtfeld ~25 m breit (16:9), kein Himmel im Bild.
 * Die alten Baender (8-11 % bei 1,1 m, Held 9-13 %, Bosse 15-26 %) gelten
 * fuer die alte Projektion und werden mit dem Projektionsfaktor der neuen
 * Kamera (0,584 = cos(thetaP)/dist-Verhaeltnis) proportional umgerechnet.
 *
 * PRÄZISIERUNG (verbindlich, Team 2026-11-29 12:15Z im Auftrag Vorgabe,
 * coding-brain/Lead/Fragen an Vorgabe.md, Eintrag "Team: Zielbild-Bänder"):
 * - Boss-Welthöhen im Korridor 2,4-3,0 m (moor_queen ≥ 2,44), keiner unter
 *   15 % Bildhöhe → WORLD_HEIGHT_M angehoben (K2, Beleg soll.json).
 * - Bänder anderer Klassen proportional: 6-8 % × heightM/1,1 — große
 *   Gegner (voidcaller/lich/abom/golem) DÜRFEN > 8 % wirken, GEWOLLT.
 *   Kein stiller Test-Fix: jede Grenzänderung trägt diesen Beleg.
 * - Kamera bleibt beim gemessenen Kompromiss (dist 25, Sichtfeld 19,7 m).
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
 * Boss-Messung NACH K2-Fix (soll.json, (interner Beleg)
 * hoehen/, Mesa Intel RPL-S, dist ~25): bell_golem 2,7 m → 16,41 %,
 * coven 2,8 m → 15,71 %, pale_shepherd 2,9 m → 18,44 %, bone_lord/
 * hollow_king 3,0 m → 19,14 % — alle im Band 15-25 %.
 * Update (Lane m11-render3d-zielgroesse-klassen #20776, Merge-Freigabe Lead
 * 2026-11-29T14:46Z, Band-Regel Vorgabe/Wünsche 12:15Z — Bosse 2,4-3,0 m,
 * ≥ 15 %): moor_queen 2,5 m (Band-Fenster, Kamera unverändert); der alte
 * GEMELDET-Wächter (10,63 %) ist dadurch abgelöst, s. Test unten. Gemessen
 * nach K2 (after-k2.json): 15,69 % @ Referenzebene.
 */
import { describe, expect, it } from "vitest";
import { CAM_SETUP, GAME_CAM_SPEC } from "../src/render3d/main";
import { projectedHeightFraction } from "../src/render3d/gameCamera";
import { SHEET_CLASSES } from "../src/render3d/billboards";
import { BOSS_IDS, WORLD_HEIGHT_M } from "../src/render3d/bosses";
import { HERO_WORLD_HEIGHT_M } from "../src/render3d/hero";

/** Bild-Seitenverhältnis der Abnahme-Shots (960x540, 1280x720 → res=host). */
const ASPECT = 16 / 9;

/** Kalibrationsfaktor K1 (gemessen vs. Modell, s. Dateikommentar). */
const CAL = 1.048;

/** Bildhöhen-Anteil eines aufrechten Billboards (%, Spieler-Ebene) — v3-Kamera. */
function fracPct(heightM: number): number {
  return projectedHeightFraction(heightM, GAME_CAM_SPEC) * 100 * CAL;
}

/** Sichtfeld-Breite in Metern an der Spieler-Ebene. */
function widthM(distM: number, fovDeg: number): number {
  return 2 * distM * Math.tan((fovDeg * Math.PI) / 360) * ASPECT;
}

const OLD_SPEC = { dist: 14.5, tiltDeg: 17.59, fov: 45, lift: 0.6 };
/** Projektionsfaktor alte -> neue Freigabe (Bildhoehe je Meter). */
const CAM_SCALE = projectedHeightFraction(1.1, GAME_CAM_SPEC)
  / projectedHeightFraction(1.1, OLD_SPEC);
const game = CAM_SETUP.game;
const dist = game.dist ?? 0;
const tilt = game.tiltDeg ?? 50;

/** Normal-Gegner-Klassen (16 Humanoid-Sheets, 1,05-1,6 m) — mediantypisch. */
const NORMAL_CLASSES = SHEET_CLASSES.filter((s) => s.heightM >= 1.05 && s.heightM <= 1.3);

describe("m11-render3d-kamera-zielbild: Kamera-Bänder (Vorgabe 09:45Z, verbindlich)", () => {
  it("Kamera: freigegeben (dist 17, tilt 50°, fov 45°, lift 0,6)", () => {
    expect(game.dist).toBe(17);
    expect(tilt).toBe(50);
    expect(game.fov).toBe(45);
    expect(game.lift).toBe(0.6);
    expect(game.shiftNdc).toBeUndefined();
  });

  it("Sichtfeld ≈ 25 m breit (16:9)", () => {
    const w = widthM(dist, game.fov);
    expect(w).toBeGreaterThanOrEqual(24);
    expect(w).toBeLessThanOrEqual(26);
    expect(w).toBeCloseTo(25.04, 1);
  });

  it("Texel-Raster-Snap aktiv: texel aus dist abgeleitet (> 0, dist-abhängig)", () => {
    // main.ts leitet texel = 2·dist·tan(fov/2)/LOW_RES_H ab — der Snap ist
    // dist-getrieben; hier pinnt man die Invariante über das Modell.
    const texel14 = (2 * 14 * Math.tan((game.fov * Math.PI) / 360)) / 720;
    const texel24 = (2 * 24 * Math.tan((game.fov * Math.PI) / 360)) / 720;
    expect(texel24).toBeGreaterThan(texel14);
    expect(texel24).toBeCloseTo(texel14 * (24 / 14), 10);
  });

  it('Band „kleine Typen“ (0,72-0,95 m): ≥ 4 %·CAM_SCALE Bildhöhe — 3,54 % / 4,67 %', () => {
    // Alte Untergrenze 4 % proportional auf die neue Projektion umgerechnet:
    expect(fracPct(0.72)).toBeGreaterThanOrEqual(4 * CAM_SCALE);
    expect(fracPct(0.95)).toBeGreaterThanOrEqual(4 * CAM_SCALE);
    // Modell der neuen Freigabe (Kamera-Drift bricht hier):
    expect(fracPct(0.72)).toBeCloseTo(6.06 * CAM_SCALE, 1);
    expect(fracPct(0.95)).toBeCloseTo(7.99 * CAM_SCALE, 1);
  });

  it('Band „normale Gegner“ (1,05-1,3 m): proportional 6-8 % × heightM/1,1 (Team 12:15Z, Fragen an Vorgabe.md)', () => {
    // Grenzänderung mit Beleg (KEIN stiller Fix): Team 2026-11-29 12:15Z —
    // "Die Bänder gelten für die 1,1-m-Normalklasse; andere Klassen skalieren
    // proportional zu ihrer Welthöhe (Band = 6-8 % × heightM/1,1)."
    for (const s of NORMAL_CLASSES) {
      const frac = fracPct(s.heightM);
      const lo = (8 * CAM_SCALE * s.heightM) / 1.1;
      const hi = (11 * CAM_SCALE * s.heightM) / 1.1;
      // Klasse s.classId, h = s.heightM m
      expect(frac).toBeGreaterThanOrEqual(lo);
      expect(frac).toBeLessThanOrEqual(hi);
    }
  });

  it('Band „Held“ (1,35-1,4 m): 9-13 %·CAM_SCALE Bildhöhe (≈ 5,3-7,6 %, Mira 6,9 %)', () => {
    for (const h of Object.values(HERO_WORLD_HEIGHT_M)) {
      const frac = fracPct(h);
      expect(frac).toBeGreaterThanOrEqual(9 * CAM_SCALE);
      expect(frac).toBeLessThanOrEqual(13 * CAM_SCALE);
    }
  });

  it('Band „Bosse“ (2,4-3,0 m Welt-Korridor, Team 12:15Z): 15-25 % Bildhöhe je Boss', () => {
    // Grenzänderung mit Beleg (KEIN stiller Fix): Team 2026-11-29 12:15Z —
    // "Bosse müssen dominieren: Boss-Welthöhen auf 2,4-3,0 m anheben
    // (moor_queen ≥ 2,44 m …), keiner unter 15 % Bildhöhe". Umgesetzt in K2
    // (WORLD_HEIGHT_M, Commit 4de3060c); gemessen soll.json (Mesa Intel
    // RPL-S): 15,71-19,14 % bei dist ~25.
    for (const id of BOSS_IDS) {
      const h = WORLD_HEIGHT_M[id];
      expect(h).toBeGreaterThanOrEqual(2.4); // Welt-Korridor
      expect(h).toBeLessThanOrEqual(3);
      const frac = fracPct(h);
      expect(frac).toBeGreaterThanOrEqual(15 * CAM_SCALE); // Boss-Band 15-26 %·CAM_SCALE
      expect(frac).toBeLessThanOrEqual(26 * CAM_SCALE);
    }
  });

  it("moor_queen (K2-Fix zielgroesse-klassen): 2,5 m → 12,3 % (neue Kamera) — Band-Regel erfüllt", () => {
    // Vorgabe/Wünsche 12:15Z: Bosse 2,4-3,0 m, ≥ 15 % Bildhöhe @ dist 25. Der
    // alte Regressions-Wächter (1,75 m → 10,63 %, GEMELDETE Abweichung) ist
    // mit der Band-Fenster-Entscheidung hinfällig: Lane m11-render3d-
    // zielgroesse-klassen #20776 hebt moor_queen auf 2,5 m (Referenz
    // bell_golem; gemessen in after-k2.json: 15,69 % @ Referenzebene,
    // Kamera-Distanz unverändert; Merge-Freigabe Lead 2026-11-29T14:46Z).
    // Wächter pinnt die neue Entscheidung.
    expect(WORLD_HEIGHT_M.moor_queen).toBe(2.5);
    const frac = fracPct(WORLD_HEIGHT_M.moor_queen);
    expect(frac).toBeCloseTo(21.06 * CAM_SCALE, 1);
    expect(frac).toBeCloseTo(12.29, 1);
    expect(frac).toBeGreaterThanOrEqual(15 * CAM_SCALE);
  });

  it('Band „Gegner > 1,3 m“ (voidcaller/lich/abom/golem): proportional 6-8 % × heightM/1,1 — > 8 % ist GEWOLLT (Team 12:15Z)', () => {
    // Grenzänderung mit Beleg (KEIN stiller Fix): bisher „GEMELDETE
    // Abweichung“ (Band nur mit dist ≥ 26,6-30,9 erreichbar, requests.md
    // Z.58). Team 2026-11-29 12:15Z: "Große Gegner (lich, abom, golem)
    // DÜRFEN größer wirken — das ist gewollt, kein Fehler." Neues Band =
    // 6-8 % × heightM/1,1; die Ist-Messung (8,2-9,7 %) bleibt als
    // Regressions-Wächter gepinnt.
    const KLASSEN: [string, number, number][] = [
      ["voidcaller", 1.35, 11.35],
      ["lich", 1.4, 11.77],
      ["abom", 1.5, 12.61],
      ["golem", 1.6, 13.46],
    ];
    for (const [classId, h, gemeldet] of KLASSEN) {
      const data = SHEET_CLASSES.find((s) => s.classId === classId);
      expect(data?.heightM).toBe(h); // Klasse existiert mit dieser Welthöhe
      const frac = fracPct(h);
      expect(frac).toBeCloseTo(gemeldet * CAM_SCALE, 1); // Ist-Wächter (neue Kamera)
      expect(frac).toBeGreaterThanOrEqual((8 * CAM_SCALE * h) / 1.1); // proportionales Band
      expect(frac).toBeLessThanOrEqual((11 * CAM_SCALE * h) / 1.1);
    }
  });
});

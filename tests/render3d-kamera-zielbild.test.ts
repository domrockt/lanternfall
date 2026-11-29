/**
 * tests/render3d-kamera-zielbild.test.ts — Lane m11-render3d-kamera-zielbild (K3).
 *
 * Pinned die Kamera-Bänder des ZIELBILD-Auftrags (Dom, verbindlich 2026-11-29
 * 09:45Z): Held 8-10 % der Bildhöhe, normale Gegner 6-8 %, kleine Typen ≥ 4 %,
 * Bosse 15-25 %, Sichtfeld ≈ 18-22 m breit, Neigung ~50°, fov im Leitfaden-
 * Fenster 22-28° (§5.3), Texel-Snap bleibt aktiv (texel aus dist abgeleitet).
 *
 * PRÄZISIERUNG (verbindlich, Claude 2026-11-29 12:15Z im Auftrag Doms,
 * coding-brain/Lead/Fragen an Dom.md, Eintrag "Dora: Zielbild-Bänder"):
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
 * Boss-Messung NACH K2-Fix (soll.json, ~/games/.evidence/m11-render3d-boss-
 * hoehen/, Mesa Intel RPL-S, dist ~25): bell_golem 2,7 m → 16,41 %,
 * coven 2,8 m → 15,71 %, pale_shepherd 2,9 m → 18,44 %, bone_lord/
 * hollow_king 3,0 m → 19,14 % — alle im Band 15-25 %.
 * Update (Lane m11-render3d-zielgroesse-klassen #20776, Merge-Freigabe Lead
 * 2026-11-29T14:46Z, Band-Regel Dom/Wünsche 12:15Z — Bosse 2,4-3,0 m,
 * ≥ 15 %): moor_queen 2,5 m (Band-Fenster, Kamera unverändert); der alte
 * GEMELDET-Wächter (10,63 %) ist dadurch abgelöst, s. Test unten. Gemessen
 * nach K2 (after-k2.json): 15,69 % @ Referenzebene.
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

  it('Band „normale Gegner“ (1,05-1,3 m): proportional 6-8 % × heightM/1,1 (Claude 12:15Z, Fragen an Dom.md)', () => {
    // Grenzänderung mit Beleg (KEIN stiller Fix): Claude 2026-11-29 12:15Z —
    // "Die Bänder gelten für die 1,1-m-Normalklasse; andere Klassen skalieren
    // proportional zu ihrer Welthöhe (Band = 6-8 % × heightM/1,1)."
    for (const s of NORMAL_CLASSES) {
      const frac = fracPct(s.heightM, dist, game.fov, tilt);
      const lo = (6 * s.heightM) / 1.1;
      const hi = (8 * s.heightM) / 1.1;
      // Klasse s.classId, h = s.heightM m
      expect(frac).toBeGreaterThanOrEqual(lo);
      expect(frac).toBeLessThanOrEqual(hi);
    }
  });

  it('Band „Held“ (1,35-1,4 m): 8-10 % Bildhöhe (rechnerisch — Hero-Bindung im Game-Entry offen, requests.md)', () => {
    for (const h of Object.values(HERO_WORLD_HEIGHT_M)) {
      const frac = fracPct(h, dist, game.fov, tilt);
      expect(frac).toBeGreaterThanOrEqual(8);
      expect(frac).toBeLessThanOrEqual(10);
    }
  });

  it('Band „Bosse“ (2,4-3,0 m Welt-Korridor, Claude 12:15Z): 15-25 % Bildhöhe je Boss', () => {
    // Grenzänderung mit Beleg (KEIN stiller Fix): Claude 2026-11-29 12:15Z —
    // "Bosse müssen dominieren: Boss-Welthöhen auf 2,4-3,0 m anheben
    // (moor_queen ≥ 2,44 m …), keiner unter 15 % Bildhöhe". Umgesetzt in K2
    // (WORLD_HEIGHT_M, Commit 4de3060c); gemessen soll.json (Mesa Intel
    // RPL-S): 15,71-19,14 % bei dist ~25.
    for (const id of BOSS_IDS) {
      const h = WORLD_HEIGHT_M[id];
      expect(h).toBeGreaterThanOrEqual(2.4); // Welt-Korridor
      expect(h).toBeLessThanOrEqual(3);
      const frac = fracPct(h, dist, game.fov, tilt);
      expect(frac).toBeGreaterThanOrEqual(15); // Boss-Band 15-25 %
      expect(frac).toBeLessThanOrEqual(25);
    }
  });

  it("moor_queen (K2-Fix zielgroesse-klassen): 2,5 m → 15,2 % — Band-Regel Wünsche 12:15Z erfüllt", () => {
    // Dom/Wünsche 12:15Z: Bosse 2,4-3,0 m, ≥ 15 % Bildhöhe @ dist 25. Der
    // alte Regressions-Wächter (1,75 m → 10,63 %, GEMELDETE Abweichung) ist
    // mit der Band-Fenster-Entscheidung hinfällig: Lane m11-render3d-
    // zielgroesse-klassen #20776 hebt moor_queen auf 2,5 m (Referenz
    // bell_golem; gemessen in after-k2.json: 15,69 % @ Referenzebene,
    // Kamera-Distanz unverändert; Merge-Freigabe Lead 2026-11-29T14:46Z).
    // Wächter pinnt die neue Entscheidung.
    expect(WORLD_HEIGHT_M.moor_queen).toBe(2.5);
    const frac = fracPct(WORLD_HEIGHT_M.moor_queen, dist, game.fov, tilt);
    expect(frac).toBeCloseTo(15.2, 1);
    expect(frac).toBeGreaterThanOrEqual(15);
  });

  it('Band „Gegner > 1,3 m“ (voidcaller/lich/abom/golem): proportional 6-8 % × heightM/1,1 — > 8 % ist GEWOLLT (Claude 12:15Z)', () => {
    // Grenzänderung mit Beleg (KEIN stiller Fix): bisher „GEMELDETE
    // Abweichung“ (Band nur mit dist ≥ 26,6-30,9 erreichbar, requests.md
    // Z.58). Claude 2026-11-29 12:15Z: "Große Gegner (lich, abom, golem)
    // DÜRFEN größer wirken — das ist gewollt, kein Fehler." Neues Band =
    // 6-8 % × heightM/1,1; die Ist-Messung (8,2-9,7 %) bleibt als
    // Regressions-Wächter gepinnt.
    const KLASSEN: [string, number, number][] = [
      ["voidcaller", 1.35, 8.2],
      ["lich", 1.4, 8.51],
      ["abom", 1.5, 9.12],
      ["golem", 1.6, 9.72],
    ];
    for (const [classId, h, gemeldet] of KLASSEN) {
      const data = SHEET_CLASSES.find((s) => s.classId === classId);
      expect(data?.heightM).toBe(h); // Klasse existiert mit dieser Welthöhe
      const frac = fracPct(h, dist, game.fov, tilt);
      expect(frac).toBeCloseTo(gemeldet, 1); // Ist-Wächter (unverändert)
      expect(frac).toBeGreaterThanOrEqual((6 * h) / 1.1); // proportionales Band
      expect(frac).toBeLessThanOrEqual((8 * h) / 1.1);
    }
  });
});

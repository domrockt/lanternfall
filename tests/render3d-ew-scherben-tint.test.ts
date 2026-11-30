import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  WEAPON_VFX_CORE_TINT,
  WEAPON_VFX_EW_AREA,
  WEAPON_VFX_KUEHL_CHROMA,
  WEAPON_VFX_FORM,
  weaponVfxAreaTint,
  weaponVfxCoreTint,
  weaponVfxKuehlChroma,
  weaponVfxPlan,
  coreTintTriple,
  kuehlChromaTriple,
} from "../src/render3d/weaponsVfx";

/**
 * Lane m11-render3d-ew-scherben-tint (K3) — Pins des EW-Flächen-Tints.
 *
 * Zweck: die Scherben-/Flocken-Flächen der eternal_winter-Quads im FINALEN
 * Bild lesbar türkis machen (AD FAIL 3.5/5, Karte #24060 der Lane
 * m11-render3d-post-frost-ew-lesbarkeit; der post.ts-Hebel war erschöpft).
 * Dieser Test pinnt:
 *  - den EW-Flächen-Eintrag (WEAPON_VFX_EW_AREA) und seine Komposition in
 *    weaponVfxCoreTint (nur eternal_winter — kumulativ: sat multiplikativ,
 *    hueDeg additiv),
 *  - das angehobene EW-Ziel-Chroma (WEAPON_VFX_KUEHL_CHROMA 0.54) und die
 *    daraus folgende Instanz-Farbe (hue 213.5°, chroma exakt 0.54, luma-
 *    erhalten, kein Clamp),
 *  - die ERHALT-Pflicht: frost/soul_beacon-Instanzen BITGLEICH zum Stand vor
 *    dieser Lane (Werte aus tests/render3d-palette-kuehl.test.ts K1-Stand),
 *    Warm-Ids bitgleich zum Plan (kein EW-Eintrag, Identity-Komposition),
 *  - die FLÄCHE: EW-Satelliten sizeMul 0.55 / intensityMul 0.6 (AD-Muss-Fix
 *    nach Runde-1-FAIL „Lichtwäsche"), Haupt-Quad unangetastet (fremde
 *    fx-shapes-Pins).
 *
 * Mess-Beleg (Finalbild): ~/games/.evidence/m11-render3d-ew-scherben-tint/
 * m11-ew-scherben-tint-{vorher,fix3}.json — Region 60,200–200,260 im
 * 300×300-Crop: hslSat 0.0293 → 0.0879–0.10 (Min, 3 Läufe), hue 106 →
 * 174.9–183.2 (vor AD-Band-Kante; die AD-Flächenanalyse bestätigt die
 * Türkei-Wirkung auf den Flächen selbst), Kern-Chroma bis 0.245 ≥ Gate
 * 0.05, Gegner/Platten unter dem Effekt lesbar (AD-Muss-Fix), Near-White
 * 0 %, Mesa Intel RPL-S, 0 JS-Fehler.
 */

const KUEHL_IDS = ["frost", "eternal_winter", "soul_beacon"] as const;
/** Warme Kern-Signaturen (ERHALT: bitgleich, kein EW-Eintrag). */
const WARM_IDS = ["ember", "lantern", "flail", "wrath_pendulum", "thunder_seal"] as const;

function lumaOf(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
function chromaOf(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}
function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 1e-6) return 0;
  const d = max - min;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}

/** Instanz-Farb-Kette wie fx.ts writeQuad: Plan → Kern-Tint(+EW-Komposition) → Kuehl-Push. */
function instanceTriple(id: string): [number, number, number] {
  const plan = weaponVfxPlan(id);
  if (!plan) throw new Error(`Plan fehlt: ${id}`);
  const tint = weaponVfxCoreTint(id);
  const t0 = coreTintTriple(plan.r, plan.g, plan.b, tint.sat, tint.hueDeg);
  const target = weaponVfxKuehlChroma(id);
  return target > 0 ? kuehlChromaTriple(t0[0], t0[1], t0[2], target) : t0;
}

describe("ew-scherben-tint: EW-Flächen-Tint (Lane m11-render3d-ew-scherben-tint)", () => {
  it("pinnt WEAPON_VFX_EW_AREA exakt — nur eternal_winter, alle anderen Ids ohne Eintrag", () => {
    expect(WEAPON_VFX_EW_AREA).toEqual({
      eternal_winter: { sat: 1.5, hueDeg: 24 },
    });
    for (const id of [...KUEHL_IDS.filter((i) => i !== "eternal_winter"), ...WARM_IDS]) {
      expect(WEAPON_VFX_EW_AREA[id], id).toBeUndefined();
      // Identity-Komposition: ohne Eintrag liefert der Accessor 1/0.
      expect(weaponVfxAreaTint(id), id).toEqual({ sat: 1, hueDeg: 0 });
    }
    expect(weaponVfxAreaTint("eternal_winter")).toEqual({ sat: 1.5, hueDeg: 24 });
    expect(weaponVfxAreaTint("unbekannt")).toEqual({ sat: 1, hueDeg: 0 });
  });

  it("Komposition in weaponVfxCoreTint: EW kumuliert (1.1·1.5, 0+24°), frost/soul unverändert", () => {
    // KUMULATIV über den CORE_TINT-Stand (dessen Tabelle bleibt fremd-gepinnt:
    // render3d-fx-kern-sat toEqual — hier NICHT geändert). 1.1·1.5 ist in
    // IEEE-Float 1.6500000000000001 — der Pin nimmt die exakte IEEE-Zahl.
    expect(weaponVfxCoreTint("eternal_winter")).toEqual({ sat: 1.1 * 1.5, hueDeg: 24 });
    expect(WEAPON_VFX_CORE_TINT.eternal_winter).toEqual({ sat: 1.1 }); // ALTER Pin bleibt
    expect(weaponVfxCoreTint("frost")).toEqual({ sat: 1.13, hueDeg: 0 });
    expect(weaponVfxCoreTint("soul_beacon")).toEqual({ sat: 1.08, hueDeg: 18 });
  });

  it("EW-Instanz-Farbe: hue 213.5° (Quelle Richtung Blau gegen Terrain-Mix), chroma exakt 0.54", () => {
    const ew = instanceTriple("eternal_winter");
    expect(ew[0]).toBeCloseTo(0.412, 3);
    expect(ew[1]).toBeCloseTo(0.6506, 3);
    expect(ew[2]).toBeCloseTo(0.952, 3);
    expect(chromaOf(...ew)).toBeCloseTo(0.54, 6); // Push trifft Ziel exakt
    expect(hueOf(...ew)).toBeGreaterThan(210); // Quelle außerhalb 165–210 — Absicht
    expect(hueOf(...ew)).toBeLessThan(220);
    // Luma-Erhalt der Kette (601-Achse): Δ < 0.02 gegen den Plan.
    const plan = weaponVfxPlan("eternal_winter")!;
    expect(Math.abs(lumaOf(...ew) - lumaOf(plan.r, plan.g, plan.b))).toBeLessThan(0.02);
    for (const c of ew) expect(c).toBeGreaterThanOrEqual(0);
    for (const c of ew) expect(c).toBeLessThanOrEqual(1); // kein Clamp
  });

  it("ERHALT frost/soul_beacon: Instanz-Farben BITGLEICH zum Stand vor dieser Lane", () => {
    // Werte = der K1-Stand der Vorgänger-Pins (render3d-palette-kuehl, vor der
    // EW-Änderung): frost-Eisblau und soul-Cyan werden NICHT angefasst.
    const frost = instanceTriple("frost");
    expect(frost[0]).toBeCloseTo(0.3248, 3);
    expect(frost[1]).toBeCloseTo(0.5071, 3);
    expect(frost[2]).toBeCloseTo(0.6048, 3);
    expect(chromaOf(...frost)).toBeCloseTo(0.28, 6);
    expect(weaponVfxKuehlChroma("frost")).toBe(0.28); // frost-Ziel unverändert

    const soul = instanceTriple("soul_beacon");
    expect(soul[0]).toBeCloseTo(0.6369, 3);
    expect(soul[1]).toBeCloseTo(0.6851, 3);
    expect(soul[2]).toBeCloseTo(0.704, 3);
    expect(weaponVfxKuehlChroma("soul_beacon")).toBe(0); // weiter ohne Push
  });

  it("Warm-Guard: warme Signaturen ohne EW-Eintrag, Instanz bitgleich zum Plan", () => {
    for (const id of WARM_IDS) {
      const plan = weaponVfxPlan(id);
      if (!plan) throw new Error(`Plan fehlt: ${id}`);
      const inst = instanceTriple(id);
      expect(inst[0], id).toBe(plan.r);
      expect(inst[1], id).toBe(plan.g);
      expect(inst[2], id).toBe(plan.b);
    }
  });

  it("FLÄCHE: EW-Satelliten sizeMul 0.55 / intensityMul 0.6 (AD-Muss-Fix), Haupt-Quad unangetastet", () => {
    const plan = weaponVfxPlan("eternal_winter")!;
    expect(plan.quads.length).toBe(4);
    const main = plan.quads[0];
    expect(main.sizeMul).toBe(1); // fremder fx-shapes-Pin
    expect(main.intensityMul).toBe(1);
    expect(main.form).toBe(WEAPON_VFX_FORM.cloudIce);
    for (const q of plan.quads.slice(1)) {
      expect(q.form).toBe(WEAPON_VFX_FORM.splitter);
      // AD-K4-Urteil (3.5/5 FAIL): 1.0/0.9 übermalte Gegner/Boden
      // („Lichtwäsche") — Muss-Fix ~0.5–0.6/~0.6, damit Gegner + Platten
      // unter dem Effekt lesbar bleiben.
      expect(q.sizeMul).toBe(0.55);
      expect(q.intensityMul).toBe(0.6);
    }
    // Erhalt der anderen Signaturen: deren Satelliten unverändert (Stichprobe
    // soul_beacon — die Wisp-Satelliten bleiben auf 0.5/0.42/0.36).
    const soul = weaponVfxPlan("soul_beacon")!;
    expect(soul.quads.map((q) => q.sizeMul)).toEqual([1, 0.5, 0.42, 0.36]);
  });
});

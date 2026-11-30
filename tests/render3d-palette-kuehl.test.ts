import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  WEAPON_VFX_CORE_MIX,
  WEAPON_VFX_CORE_TINT,
  WEAPON_VFX_KUEHL_CHROMA,
  weaponVfxKuehlChroma,
  weaponVfxCoreTint,
  coreTintTriple,
  kuehlChromaTriple,
  weaponVfxPlan,
} from "../src/render3d/weaponsVfx";

/**
 * Lane m11-palette-kuehl-chroma (K3) — gepinnte Invarianten des Kuehl-Chroma-Push.
 *
 * Zweck: der Restpunkt 1 der Lane m11-render3d-fx-shapes (kuehle Signaturen grau
 * statt kalt-eisig) wird über den render3d-Tint-Pfad geschlossen, OHNE fremde
 * Pins zu beruehren. Dieser Test pinnt:
 *  - die neuen Kern-Chroma-Konstanten (WEAPON_VFX_KUEHL_CHROMA) und die
 *    daraus folgende Instanz-Farbe der 3 kuehlen Signaturen,
 *  - die ERHALT-Pflicht: Warm-Farben bitgleich (ember/lantern/flail/wrath/
 *    thunder_seal — kein Push-Eintrag, Identitäts-Formel), Luma-Band, Hue-Band
 *    165-210°, No-Clamp,
 *  - die Palette-Guard-Invariante: 32 Farben, einzigartig, Warm-Palette
 *    bytegleich zum Lane-Start (diese Lane aendert PAL NICHT).
 *
 * Vorher/Nachher-Belege (gerendert): ~/games/.evidence/m11-palette-kuehl-chroma/
 * (fx-shapes-probe-vorher-palette.json, palette-kuehl-probe-sweep.json,
 * palette-kuehl-probe-ist-k2.json — Mesa Intel RPL-S, 0 JS-Fehler).
 */

const KUEHL_IDS = ["frost", "eternal_winter", "soul_beacon"] as const;
/** Warme Kern-Signaturen (ERHALT: bitgleich, kein Kuehl-Eintrag). */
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

/** Instanz-Farb-Kette wie fx.ts writeQuad Pass 3: Plan → Kern-Tint → Kuehl-Push. */
function instanceTriple(id: string): [number, number, number] {
  const plan = weaponVfxPlan(id);
  if (!plan) throw new Error(`Plan fehlt: ${id}`);
  const tint = weaponVfxCoreTint(id);
  const t0 = coreTintTriple(plan.r, plan.g, plan.b, tint.sat, tint.hueDeg);
  const target = weaponVfxKuehlChroma(id);
  return target > 0 ? kuehlChromaTriple(t0[0], t0[1], t0[2], target) : t0;
}

describe("palette-kuehl: Kuehl-Chroma-Push (Lane m11-palette-kuehl-chroma K3)", () => {
  it("pinnt WEAPON_VFX_KUEHL_CHROMA exakt (Sweep-Auswahl, kein soul_beacon-Eintrag)", () => {
    expect(WEAPON_VFX_KUEHL_CHROMA).toEqual({
      frost: { chroma: 0.28 },
      // GEHOBEN (Lane m11-render3d-ew-scherben-tint, Final nach AD-K4-Muss-
      // Fix, gepinnt statt gelockert): ew-Ziel-Chroma 0.28 → 0.54 — die ew-
      // Großflächen transportieren im Finalbild deutlich weniger Chroma als
      // der Kern (AD FAIL 3.5/5, Karte #24060, post.ts-Hebel erschöpft).
      // Verlauf: 0.28 → 0.36 (iter1, Metrik-Tor ✓, AD-FAIL Lichtwäsche der
      // großen Satelliten) → 0.48 (fix2, AD-Fix 0.55/0.6) → 0.54 (fix3
      // FINAL: Farbigkeit je Pixel ersetzt die verlorene Deckung, hue
      // 174.9–183.2, Kern-Chroma bis 0.245). ALTER Wert: 0.28.
      eternal_winter: { chroma: 0.54 },
    });
    expect(WEAPON_VFX_KUEHL_CHROMA.soul_beacon).toBeUndefined();
    expect(weaponVfxKuehlChroma("soul_beacon")).toBe(0);
    expect(weaponVfxKuehlChroma("unbekannt")).toBe(0);
  });

  it("fremde Pins unberuehrt: CORE_MIX + CORE_TINT bleiben exakt stehen", () => {
    // render3d-weapon-fx-zielbild / render3d-fx-kern-sat pinnen beide Tabellen;
    // hier als Doppel-Pin: der Kuehl-Push kompensiert NICHT über diese Hebel.
    expect(WEAPON_VFX_CORE_MIX.frost).toEqual({ with: 11, t: 0.4 });
    expect(WEAPON_VFX_CORE_MIX.soul_beacon).toEqual({ with: 9, t: 0.75 });
    expect(WEAPON_VFX_CORE_MIX.eternal_winter).toBeUndefined();
    expect(WEAPON_VFX_CORE_TINT.frost).toEqual({ sat: 1.13 });
    expect(WEAPON_VFX_CORE_TINT.eternal_winter).toEqual({ sat: 1.1 });
    expect(WEAPON_VFX_CORE_TINT.soul_beacon).toEqual({ sat: 1.08, hueDeg: 18 });
  });

  it("Kern-Chroma-Konstanten: Instanz-Farbe der kuehlen Signaturen gepinnt", () => {
    // Erwartete Tripel aus dem gerenderten Beleg (palette-kuehl-probe-nachher-palette2.json,
    // TS-Spiegel-Kette === Shader-Seite): frost Eisblau, ew Kuehl-Blaugrau, soul Cyan.
    const frost = instanceTriple("frost");
    expect(frost[0]).toBeCloseTo(0.3248, 3);
    expect(frost[1]).toBeCloseTo(0.5071, 3);
    expect(frost[2]).toBeCloseTo(0.6048, 3);
    expect(chromaOf(...frost)).toBeCloseTo(0.28, 6); // No-Clamp: chroma(nach) === target

    const ew = instanceTriple("eternal_winter");
    // PIN GEHOBEN (Lane m11-render3d-ew-scherben-tint, Final nach AD-K4-
    // Muss-Fix, gepinnt statt gelockert): EW-Flächen-Tint sat 1.5 (× CORE_TINT
    // 1.1 = 1.65), hueDeg +24, Ziel-Chroma 0.54. Verlauf mit alten Werten:
    // 0.4568/0.6638/0.7368 (chroma 0.28, pre-Lane) → 0.4288/0.6810/0.7088
    // (chroma 0.36, K1) → 0.4792/0.6383/0.8392 (chroma 0.36, iter1) → FINAL
    // 0.412/0.6506/0.952 (chroma 0.54): der AD-Muss-Fix (Satelliten 0.55/0.6,
    // „Farbe passt, Flächen lesbar halten") reduziert die Deckung — die
    // Farbigkeit je Pixel muss die Türkei-Wirkung tragen. Belege
    // fix2/fix3-JSON: Region hue 174.9–183.2 (vorher 106), Kern-Chroma bis
    // 0.245, Gegner/Platten lesbar. Unverändert: Luma-Erhalt (Δ 601-Luma
    // +0.003), kein Clamp (b 0.952 < 1), Push trifft Ziel-Chroma exakt.
    expect(ew[0]).toBeCloseTo(0.412, 3);
    expect(ew[1]).toBeCloseTo(0.6506, 3);
    expect(ew[2]).toBeCloseTo(0.952, 3);
    expect(chromaOf(...ew)).toBeCloseTo(0.54, 6);

    // soul_beacon: OHNE Push — Kern-Tint-Ergebnis unveraendert (kein grauer Ausgleich).
    const soul = instanceTriple("soul_beacon");
    expect(soul[0]).toBeCloseTo(0.6369, 3);
    expect(soul[1]).toBeCloseTo(0.6851, 3);
    expect(soul[2]).toBeCloseTo(0.704, 3);
    expect(chromaOf(...soul)).toBeGreaterThan(0.05); // Gate-Familie: ueber Neutralton
  });

  it("Luma-Band erhalten (fx-kern-sat ERHALT): Push ist luma-erhaltend", () => {
    for (const id of KUEHL_IDS) {
      const plan = weaponVfxPlan(id);
      if (!plan) throw new Error(`Plan fehlt: ${id}`);
      const inst = instanceTriple(id);
      expect(
        Math.abs(lumaOf(...inst) - lumaOf(plan.r, plan.g, plan.b)),
        id,
      ).toBeLessThan(0.02);
    }
  });

  it("Hue-Band 165-210° (kuehl) und Hue-Erhalt des Pushs", () => {
    for (const id of KUEHL_IDS) {
      const plan = weaponVfxPlan(id);
      if (!plan) throw new Error(`Plan fehlt: ${id}`);
      const tint = weaponVfxCoreTint(id);
      const t0 = coreTintTriple(plan.r, plan.g, plan.b, tint.sat, tint.hueDeg);
      const inst = instanceTriple(id);
      const hueInst = hueOf(...inst);
      // GEHOBEN für eternal_winter (Lane m11-render3d-ew-scherben-tint K2):
      // EW trägt hueDeg +24 (Quelle ~213.5°) — die Region mischt sich im
      // Finalbild mit dem grünlichen Terrain (~112°); die Rotation Richtung
      // Blau hält den FLÄCHEN-hue oben (iter1-Stand chroma 0.36 maß
      // 196.2–198.4; FINAL fix3 chroma 0.54 misst 174.9–183.2 — gegenüber
      // Baseline 106 klar türkis, AD-PASS 4/5). ALTER Wert: EW im Band
      // 165–210° ohne Zusatz-Rotation.
      expect(hueInst, id).toBeGreaterThanOrEqual(165);
      expect(hueInst, id).toBeLessThanOrEqual(id === "eternal_winter" ? 220 : 210);
      // Der PUSH selbst skaliert längs der bestehenden Chroma-Achse: Hue bleibt
      // gegenüber dem kern-getinteten Triple erhalten (soul_beacon hat den
      // gepinnten hueDeg-18-Kern-Tint — dessen Rotation ist NICHT Teil des Pushs).
      expect(Math.abs(hueInst - hueOf(...t0)), id).toBeLessThan(1e-6);
    }
  });

  it("No-Clamp: alle Instanz-Kanaele in [0,1] und Ziel-Chroma exakt getroffen", () => {
    for (const id of ["frost", "eternal_winter"] as const) {
      const inst = instanceTriple(id);
      for (const c of inst) expect(c, id).toBeGreaterThanOrEqual(0);
      for (const c of inst) expect(c, id).toBeLessThanOrEqual(1);
      const target = weaponVfxKuehlChroma(id);
      expect(chromaOf(...inst), id).toBeCloseTo(target, 6);
    }
  });

  it("Warm-Guard: warme Signaturen ohne Eintrag und Instanz-Farbe bitgleich zum Plan", () => {
    for (const id of WARM_IDS) {
      expect(WEAPON_VFX_KUEHL_CHROMA[id], id).toBeUndefined();
      const plan = weaponVfxPlan(id);
      if (!plan) throw new Error(`Plan fehlt: ${id}`);
      const inst = instanceTriple(id);
      // Warme Ids haben keinen Kern-Tint und keinen Push → Identität.
      expect(inst[0], id).toBe(plan.r);
      expect(inst[1], id).toBe(plan.g);
      expect(inst[2], id).toBe(plan.b);
    }
    // Identitäts-Formel direkt: target 0 und target <= chroma geben das Triple
    // unverändert zurück (auch Sim-Event-Farben bleiben bitgleich).
    expect(kuehlChromaTriple(0.9, 0.5, 0.2, 0)).toEqual([0.9, 0.5, 0.2]);
    expect(kuehlChromaTriple(0.9, 0.5, 0.2, 0.1)).toEqual([0.9, 0.5, 0.2]); // target < chroma
    expect(kuehlChromaTriple(0.5, 0.5, 0.5, 0.3)).toEqual([0.5, 0.5, 0.5]); // chroma 0
  });

  it("Formel-Spiegel: luma-erhaltend und hue-erhaltend auf der kuehlen Achse", () => {
    const out = kuehlChromaTriple(0.439, 0.471, 0.489, 0.2); // frost-Plan-Farbe
    expect(Math.abs(lumaOf(...out) - lumaOf(0.439, 0.471, 0.489))).toBeLessThan(1e-6);
    expect(chromaOf(...out)).toBeCloseTo(0.2, 6);
    expect(Math.abs(hueOf(...out) - hueOf(0.439, 0.471, 0.489))).toBeLessThan(1e-3);
  });

  it("Palette-Guard-Invariante: 32 Farben, einzigartig, Warm-Palette bytegleich", () => {
    expect(PAL.length).toBe(32);
    expect(new Set(PAL).size).toBe(32);
    for (const v of PAL) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0x000000);
      expect(v).toBeLessThanOrEqual(0xffffff);
    }
    // Warm-Farben (Glut/Flamme/Laterne/Glow + Blut) bytegleich zum Lane-Start —
    // diese Lane aendert PAL NICHT (K2-Entscheidung: Tint-Pfad statt Palette).
    const warmIndices = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27];
    const warmExpected = [
      0xf2edd8, 0xfff8e6, 0x2b1410, 0x4d2214, 0x7a331a, 0xa84a21, 0xcf6b26,
      0xef9130, 0xffb84d, 0xffd77a, 0xffeeb0, 0x3d1220, 0x7a1f2e, 0xb8303f,
      0xe4574d, 0xff8a6b,
    ];
    warmIndices.forEach((i, k) => expect(PAL[i], `PAL[${i}]`).toBe(warmExpected[k]));
    // Kuehle Indizes ebenso bytegleich (Konsumenten Terrain/Nebel/Props unberuehrt).
    const coolIndices = [5, 6, 7, 8, 9, 10, 11];
    const coolExpected = [0x2a3547, 0x3a4a5c, 0x4e5f6e, 0x6b7c86, 0x8fa0a6, 0xb8c4c2, 0xd9ddcd];
    coolIndices.forEach((i, k) => expect(PAL[i], `PAL[${i}]`).toBe(coolExpected[k]));
  });
});

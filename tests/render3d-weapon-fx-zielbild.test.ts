/**
 * Gepinnter Test: Waffen-/Evo-FX gegen das ZIELBILD (Lane
 * m11-render3d-weapon-fx-zielbild, K4 — Grafik-Todo v2 Zeile 3.1).
 *
 * WAS gepinnt wird:
 * 1. Element-Identität im PLAN-Farbton (die 2D-SSOT-Kerne + die vertraglichen
 *    Kern-Mischungen aus WEAPON_VFX_CORE_MIX — dieselbe Formel wie der
 *    art-director-Abnahme-Lauf, Probe scripts/m11-weapon-fx-zielbild-probe.mjs):
 *    Feuer warm-orange (ember/phoenix: r>b), Frost eisblau (frost/
 *    eternal_winter: b>r), Dornen grün (thorn/thorn_storm: g dominant),
 *    Blitz gelb-weiß (thunder_seal: r>b, b klein), Geist kühles Cyan
 *    (soul_beacon: g>r ∧ b>r), Gewitter kalt (storm: b dominant, dunkler als
 *    frost), Ketten-Metall warm (flail: r>b), Laterne amber (lantern: r>b).
 * 2. Identität über FORM (soul_beacon): kleiner als eternal_winter und höher
 *    schwebend (Höhen-Override) — „ohne Beschriftung erkennbar“ auch ohne
 *    sattes Türkis (PAL-Limit, Lane-Doku K2).
 * 3. Budget-Tore: Intensität × Max-Kanal ≤ 0.76 (Near-White-Korridor v1),
 *    FX-Caps/LOD unverändert (Pin tests/render3d-fx-cap.test.ts läuft
 *    daneben weiter), Höhen der Vertragswerte.
 *
 * Die gemessenen Diff-Schwerpunkte (Render-Belege) liegen in
 * ~/games/.evidence/m11-render3d-weapon-fx-zielbild/weapon-fx-zielbild-probe.json
 * — dieser Test pinnt die PLAN-seitigen Invarianten, aus denen sie folgen.
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  WEAPON_VFX_CORE_MIX,
  WEAPON_VFX_EVO_SIZE_PX,
  WEAPON_VFX_HEIGHT,
  WEAPON_VFX_HEIGHT_OVERRIDE_M,
  WEAPON_VFX_IDS,
  WEAPON_VFX_INTENSITY,
  WEAPON_VFX_TTL_SHOT,
  weaponVfxPlan,
} from "../src/render3d/weaponsVfx";
import { FX_CAP_DEFAULT, FX_HIT_SIZE_GAIN, FX_LOD } from "../src/render3d/fx";

/** Plan-Farbe wie in weaponsVfx.ts (Mischformel, für die Erwartungswerte). */
function planColor(core: number, id: string): [number, number, number] {
  const mix = WEAPON_VFX_CORE_MIX[id];
  const p = PAL[core];
  let r = ((p >> 16) & 255) / 255;
  let g = ((p >> 8) & 255) / 255;
  let b = (p & 255) / 255;
  if (mix) {
    const m = PAL[mix.with];
    const t = mix.t;
    r += (((m >> 16) & 255) / 255 - r) * t;
    g += (((m >> 8) & 255) / 255 - g) * t;
    b += ((m & 255) / 255 - b) * t;
  }
  return [r, g, b];
}

describe("weapon-fx-zielbild: Element-Identität (Plan-Ton, K4-Pin)", () => {
  it("Kern-Mix-Vertrag: Farbe folgt exakt der PAL-Mischformel (2D-SSOT-Kern bleibt `core`)", () => {
    const expectedMixes: Record<string, { with: number; t: number }> = {
      frost: { with: 11, t: 0.4 },
      ember: { with: 26, t: 0.3 },
      flail: { with: 20, t: 0.35 },
      thunder_seal: { with: 22, t: 0.75 },
      soul_beacon: { with: 9, t: 0.75 },
    };
    expect(WEAPON_VFX_CORE_MIX).toEqual(expectedMixes);
    for (const id of WEAPON_VFX_IDS) {
      const plan = weaponVfxPlan(id)!;
      const mix = WEAPON_VFX_CORE_MIX[id];
      expect(plan.mixCore, id).toBe(mix?.with);
      expect(plan.mixT, id).toBe(mix?.t);
      const [r, g, b] = planColor(plan.core, id);
      expect(plan.r, id).toBeCloseTo(r, 12);
      expect(plan.g, id).toBeCloseTo(g, 12);
      expect(plan.b, id).toBeCloseTo(b, 12);
    }
  });

  it("Feuer warm-orange: ember (Shot) und phoenix (Evo) haben r deutlich über b", () => {
    for (const id of ["ember", "phoenix"]) {
      const p = weaponVfxPlan(id)!;
      expect(p.r - p.b, `${id} warm`).toBeGreaterThan(0.35);
    }
    // K4-FAIL-Runde: ember tiefer/rot gegenüber dem hellen lantern-amber.
    const ember = weaponVfxPlan("ember")!;
    const lantern = weaponVfxPlan("lantern")!;
    expect(Math.max(ember.r, ember.g, ember.b)).toBeLessThan(
      Math.max(lantern.r, lantern.g, lantern.b),
    );
    expect(ember.b - ember.g).toBeGreaterThan(-0.15); // warm, nicht violett
  });

  it("Frost eisblau: frost (Shot) und eternal_winter (Evo) haben b über r, frost heller als storm", () => {
    for (const id of ["frost", "eternal_winter"]) {
      const p = weaponVfxPlan(id)!;
      expect(p.b - p.r, `${id} eisblau`).toBeGreaterThan(0.02);
    }
    const frost = weaponVfxPlan("frost")!;
    const storm = weaponVfxPlan("storm")!;
    expect(Math.max(frost.r, frost.g, frost.b)).toBeGreaterThan(
      Math.max(storm.r, storm.g, storm.b),
    );
  });

  it("Dornen grün: thorn (Shot) und thorn_storm (Evo) haben g dominant", () => {
    for (const id of ["thorn", "thorn_storm"]) {
      const p = weaponVfxPlan(id)!;
      expect(p.g - p.r, `${id} grün vs rot`).toBeGreaterThan(0.1);
      expect(p.g - p.b, `${id} grün vs blau`).toBeGreaterThan(0.1);
    }
  });

  it("Blitz gelb-weiß: thunder_seal warm-weiß (r>b) und b klein — kalt-weiße Verwechslung ausgeschlossen", () => {
    const p = weaponVfxPlan("thunder_seal")!;
    expect(p.r - p.b).toBeGreaterThan(0.15);
    expect(p.r).toBeGreaterThan(0.9); // weiß-Anteil (candleWhite×glow)
  });

  it("Geist: soul_beacon kühles Cyan (g>r ∧ b>r) UND Identität über Form — kleiner + schwebend", () => {
    const soul = weaponVfxPlan("soul_beacon")!;
    const winter = weaponVfxPlan("eternal_winter")!;
    expect(soul.g).toBeGreaterThan(soul.r);
    expect(soul.b).toBeGreaterThan(soul.r);
    // Form-Identität (K2): kleinerer Wisch, höher schwebend als die Wolke.
    expect(soul.size).toBeLessThan(winter.size);
    expect(soul.height).toBeGreaterThan(WEAPON_VFX_HEIGHT.signature);
    expect(WEAPON_VFX_HEIGHT_OVERRIDE_M.soul_beacon).toBe(1.4);
    // AD-R2 30.11. (Lane m11-render3d-fx-zielbild-abnahme K3): soul_beacon-Glow
  // ×1.5 für Gegnering-Lesbarkeit (FAIL 3.0 → PASS 4.5), SSOT 56→84 px.
  expect(WEAPON_VFX_EVO_SIZE_PX.soul_beacon).toBe(84);
  });

  it("Gewitter bleibt kalt (2D-SSOT-Entscheidung, Lane-Doku K1): storm b dominant, kein Mix", () => {
    const storm = weaponVfxPlan("storm")!;
    expect(WEAPON_VFX_CORE_MIX.storm).toBeUndefined();
    expect(storm.mixCore).toBeUndefined();
    expect(storm.b - storm.r).toBeGreaterThan(0.08);
  });

  it("Ketten-Metall warm: flail r>b (trennbar von frost/storm)", () => {
    const flail = weaponVfxPlan("flail")!;
    expect(flail.r - flail.b).toBeGreaterThan(0.2);
  });
});

describe("weapon-fx-zielbild: Budget-Tore (K3)", () => {
  it("Near-White-Korridor: Intensität × Max-Kanal ≤ 0.76, Intensität nie > 1.0 (alle 12)", () => {
    for (const id of WEAPON_VFX_IDS) {
      const p = weaponVfxPlan(id)!;
      expect(p.intensity).toBeLessThanOrEqual(1.0);
      expect(Math.max(p.r, p.g, p.b) * p.intensity).toBeLessThanOrEqual(0.76 + 1e-12);
    }
  });

  it("Intensitäten auf Near-White-Korridor-Maximum angehoben (K2, 0.74/0.76)", () => {
    expect(WEAPON_VFX_INTENSITY).toEqual({ shot: 0.74, signature: 0.76 });
  });

  it("FX-Caps/LOD unverändert (Pins render3d-fx-cap.test.ts laufen weiter)", () => {
    expect(FX_CAP_DEFAULT).toEqual({ quads: 64, rings: 12 });
    // VERTRAGSÄNDERUNG (Lane m11-render3d-fx-lod-fenster K2, 01.12.): Pin stand
    // auf { nearM 9, farM 18 } (gesetzt von m11-render3d-weapon-fx-zielbild).
    // Neues Soll: das LOD-Fenster muss den GEMESSENEN Bildrand der Spiel-Kamera
    // erreichen (Probe K1: borderFarM 24,84 m) — 9..18 blendete das ferne
    // Bilddrittel auf 0 aus (21/24 m renderedQuads 0). Caps bleiben die
    // unveränderte Obergrenze (64/12), der Alpha-Boden hält das Fernband bei
    // >= 0,4 (K3; art-director K6 hob den Boden auf 0,5). Beleg: docs/lanes/m11-render3d-fx-lod-fenster.md.
    expect(FX_LOD).toEqual({ nearM: 10, farM: 32, bandM: 2, maxBands: 64, minAlpha: 0.5 });
    expect(FX_HIT_SIZE_GAIN).toEqual({ maxGain: 0.6, perDamage: 1 / 80 });
  });

  it("Vertragswerte unverändert: Shot-TTL 0.14, Höhen-Basis, Evo-Größen", () => {
    expect(WEAPON_VFX_TTL_SHOT).toBe(0.14);
    expect(WEAPON_VFX_HEIGHT).toEqual({ shot: 0.9, signature: 0.7 });
    expect(WEAPON_VFX_EVO_SIZE_PX).toEqual({
      phoenix: 96, // K4-FAIL-Runde: Glow-Größen reduziert (Lichtwäsche-Defekt)
      wrath_pendulum: 80,
      eternal_winter: 96,
      // AD-R2 30.11. (Lane m11-render3d-fx-zielbild-abnahme K3): Evo-Glows im
      // m25-Gegnering lesbar machen (FAILs 3.0) — thorn_storm ×1.3 (96→125),
      // soul_beacon ×1.5 (56→84). AD-Nachher 12/12 PASS belegt die neuen Werte.
      thorn_storm: 125,
      thunder_seal: 80,
      soul_beacon: 84, // Geist-Wisch (K2/K4), AD-R2: ×1.5
    });
  });
});

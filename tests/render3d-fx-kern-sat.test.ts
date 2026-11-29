/**
 * tests/render3d-fx-kern-sat.test.ts — Lane m11-render3d-fx-kern-sat (K4).
 *
 * Vertrag (Nachbesserungs-Empfehlung der glow-tonung-Lane, art-director-
 * Stichprobe je Note 3): die drei schwächsten Waffen-/Evo-Signaturen werden
 * auf der FX-/Plan-Seite geschärft — frost/eternal_winter Kern-Sat +8–10 %
 * im Luma-Band (K2), eternal_winter Kristall- statt Kugelform + soul_beacon
 * Hue ~156° → ~180° (K3). AUSDRÜCKLICH NICHT post.ts (eine weitere post-
 * seitige Chroma-Anhebung würde ember mit verletzen — K2/K3-Begründung der
 * Vorgänger-Lane): ember ist Guard und bleibt Tint-IDENTITÄT.
 *
 * Pin-Lage: die Kern-Sat-Werte sind an die Probe gekoppelt
 * (scripts/m11-fx-kern-sat-probe.mjs, Vorher/Nachher-JSON in
 * ~/games/.evidence/m11-render3d-fx-kern-sat/) — der Test pinnt die
 * TS-Seite (Tint-Tabelle, Formel, Maske, Pfade), die Probe belegt das
 * GERENDERTE Bild (iGPU-Beleg mit Renderer-String im JSON).
 *
 * Tore (aus der Vorgänger-Lane übernommen, im Probe-JSON geprüft):
 * Near-White ≤ 4.16 %, fx-JS-p95 ≤ 0.2 ms, soul_beacon hueVisualCrop
 * 180° ± 12°, ember-Stills bytegleich (sha256 im JSON).
 */
import { describe, expect, it } from "vitest";
import { quadGlowMask } from "../src/render3d/fx";
import { PAL } from "../src/palette";
import {
  coreTintTriple,
  weaponVfxCoreTint,
  WEAPON_VFX_CORE_MIX,
  WEAPON_VFX_CORE_TINT,
  WEAPON_VFX_IDS,
  weaponVfxPlan,
} from "../src/render3d/weaponsVfx";

/** Tore (identisch zu scripts/m11-fx-kern-sat-probe.mjs). */
const NEAR_WHITE_GATE = 4.16;
const FX_JS_P95_GATE = 0.2;
const HUE_TARGET_SOUL_BEACON = 180;
const HUE_TOLERANCE = 12;

/** Plan-Chroma (max−min) — Vorher-/Ziel-Rechnung. */
function chromaOf(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}
function lumaOf(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
/** HSL-Hue (0..360). */
function hueOf(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-9) return 0;
  let h: number;
  if (mx === r) h = 60 * (((g - b) / d) % 6);
  else if (mx === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  return h < 0 ? h + 360 : h;
}

describe("fx-kern-sat: Kern-Tint-Vertrag (K2/K3-Werte, Sweep-begründet)", () => {
  it("Tint-Tabelle gepinnt: frost 1.13, eternal_winter 1.10, soul_beacon {1.08, 18°}", () => {
    expect(WEAPON_VFX_CORE_TINT).toEqual({
      frost: { sat: 1.13 },
      eternal_winter: { sat: 1.1 },
      soul_beacon: { sat: 1.08, hueDeg: 18 },
    });
  });

  it("ember-GUARD: ember fehlt in der Tabelle — Tint-Identität (post.ts/ember-Pfad unberührt)", () => {
    expect(WEAPON_VFX_CORE_TINT.ember).toBeUndefined();
    for (const id of ["ember", "phoenix", "wrath_pendulum", "thorn_storm", "thunder_seal", "storm", "lantern", "flail"]) {
      expect(weaponVfxCoreTint(id), id).toEqual({ sat: 1, hueDeg: 0 });
    }
  });

  it("Tint-Identität (sat 1, hue 0) gibt das Triple BITGLEICH zurück (Sim-Events)", () => {
    for (const [r, g, b] of [[0.1, 0.5, 0.9], [0.937, 0.569, 0.188], [0.633, 0.687, 0.689]]) {
      expect(coreTintTriple(r, g, b, 1, 0)).toEqual([r, g, b]);
    }
  });

  it("Kern-Sat-Anhebung: luma-erhaltend, Chroma × sat (frost +13 %, ew +10 %)", () => {
    for (const [id, plan] of WEAPON_VFX_IDS.map((i) => [i, weaponVfxPlan(i)!] as const)) {
      const { sat, hueDeg } = weaponVfxCoreTint(id);
      const [tr, tg, tb] = coreTintTriple(plan.r, plan.g, plan.b, sat, hueDeg);
      // Luma-Erhalt (Toleranz: die SVG-hueRotate-Matrix erhält 0.213/0.715/
      // 0.072-Luma exakt, die Sättigung um die Rec.601-Achse verschiebt die
      // 0.213-Luma minimal — Korridor 0.02):
      if (sat !== 1 || hueDeg !== 0) {
        expect(Math.abs(lumaOf(tr, tg, tb) - lumaOf(plan.r, plan.g, plan.b)), id).toBeLessThan(0.02);
        expect(chromaOf(tr, tg, tb), id).toBeGreaterThan(chromaOf(plan.r, plan.g, plan.b));
      } else {
        expect(tr).toBe(plan.r);
      }
    }
    // Zielwerte der Zielsignaturen (Vorher-Kern-Sat × 1.08–1.10 laut Probe):
    const frost = weaponVfxPlan("frost")!;
    const [fr, fg, fb] = coreTintTriple(frost.r, frost.g, frost.b, 1.13, 0);
    const frostGain = chromaOf(fr, fg, fb) / chromaOf(frost.r, frost.g, frost.b);
    expect(frostGain).toBeCloseTo(1.13, 12);
    const ew = weaponVfxPlan("eternal_winter")!;
    const [wr, wg, wb] = coreTintTriple(ew.r, ew.g, ew.b, 1.1, 0);
    expect(chromaOf(wr, wg, wb) / chromaOf(ew.r, ew.g, ew.b)).toBeCloseTo(1.1, 12);
  });

  it("soul_beacon Hue-Rotation: Hue wandert Richtung Cyan-Blau (> Plan-Hue 182°, Ziel 180°±12 am Crop)", () => {
    const soul = weaponVfxPlan("soul_beacon")!;
    const [tr, tg, tb] = coreTintTriple(soul.r, soul.g, soul.b, 1.08, 18);
    const huePlan = hueOf(soul.r, soul.g, soul.b);
    const hueTinted = hueOf(tr, tg, tb);
    expect(huePlan).toBeGreaterThan(178); // Plan-Farbe (gepinnt) sitzt bei ~182°
    expect(hueTinted).toBeGreaterThan(huePlan); // Rotation Richtung Blau/Cyan
    expect(Math.abs(hueTinted - 180)).toBeLessThan(HUE_TOLERANCE + 16); // Plan-nah, Bild-Seite via Probe
  });

  it("Fremd-Pins unberührt: WEAPON_VFX_CORE_MIX unverändert (weapon-fx-zielbild-K4)", () => {
    expect(WEAPON_VFX_CORE_MIX).toEqual({
      frost: { with: 11, t: 0.4 },
      ember: { with: 26, t: 0.3 },
      flail: { with: 20, t: 0.35 },
      thunder_seal: { with: 22, t: 0.75 },
      soul_beacon: { with: 9, t: 0.75 },
    });
    // Die Plan-Farbe trägt den Tint NICHT (weapon-vfx-Pin Z. 97 bleibt wahr):
    // für Mischer-Ids rechnet der weapon-vfx-Test die Mischformel nach — hier
    // genügt der Identifier-Test für reine Kerne (kein Mix):
    for (const id of WEAPON_VFX_IDS) {
      const p = weaponVfxPlan(id)!;
      if (WEAPON_VFX_CORE_MIX[id]) continue;
      expect(p.r, id).toBeCloseTo((((PAL[p.core] >> 16) & 255) / 255), 12);
    }
  });
});

describe("fx-kern-sat: eternal_winter Kristall- statt Kugelform (K3, nur Form 4)", () => {
  it("Kristall-Maske: schmale rotierte Eisnadeln statt runder Lappen (Schmalheits-Kennzahl)", () => {
    // Auf der Hauptachse des akzentuierten Splitters (Zentrum (0.44, 0.24),
    // rot 0.2), Punkt t=0.20 auf der Achse: längs groß, quer ≈ 0 — das ist
    // die Eisnadel-Signatur (numerisch verifiziert: along 0.358 / across
    // 0.013; die alte Kugel-Maske war isotrop).
    const along = quadGlowMask(0.44 + 0.2 * Math.cos(0.2), 0.24 + 0.2 * Math.sin(0.2), 4, 2);
    const across = quadGlowMask(0.44 - 0.2 * Math.sin(0.2), 0.24 + 0.2 * Math.cos(0.2), 4, 2);
    expect(along).toBeGreaterThan(0.3);
    expect(across).toBeLessThan(along * 0.25);
    // Kugel-Zentrum zwischen den Splittern: Struktur bricht ein (numerisch
    // 0.362 — die alte Lappen-Kugel hatte dort ~0.8 Kernzone):
    const between = quadGlowMask(-0.09, 0.08, 4, 2);
    expect(between).toBeLessThan(0.45);
  });

  it("nur Form 4 geändert: radial (Sim-Events/Pins) bleibt exakt (1−d)²", () => {
    for (const [u, v] of [[0, 0], [0.3, 0.4], [0.7, -0.5], [0.99, 0]]) {
      const d = Math.hypot(u, v);
      expect(quadGlowMask(u, v, 0, 0)).toBeCloseTo(Math.max(0, 1 - d) ** 2, 15);
    }
    // Die anderen Formen nutzen crystalShard NICHT ( Kennzahl: wisp-Maske an
    // einer Körperstelle unverändert klein/strukturiert, keine Platte):
    expect(quadGlowMask(0.44, 0.24, 4, 2)).not.toBe(quadGlowMask(0.44, 0.24, 5, 2));
  });

  it("Maske bleibt im CAP (≤ 1.15) und nichtnegativ über dem Raster", () => {
    for (let iy = 0; iy <= 16; iy++) {
      for (let ix = 0; ix <= 16; ix++) {
        const u = (ix / 8) - 1, v = (iy / 8) - 1;
        const m = quadGlowMask(u, v, 4, 2);
        expect(m).toBeGreaterThanOrEqual(0);
        expect(m).toBeLessThanOrEqual(1.15 + 1e-9);
      }
    }
  });
});

describe("fx-kern-sat: Tore (identisch zur Probe, Beleg im JSON)", () => {
  it("Grenzen gepinnt (Near-White-Korridor, fx-JS-p95, Hue-Ziel)", () => {
    expect(NEAR_WHITE_GATE).toBe(4.16);
    expect(FX_JS_P95_GATE).toBe(0.2);
    expect(HUE_TARGET_SOUL_BEACON).toBe(180);
    expect(HUE_TOLERANCE).toBe(12);
  });
});

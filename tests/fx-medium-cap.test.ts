/**
 * m10-fx-medium-cap (K3): Guard für die gesenkten medium-Tier-Budgets
 * (janky-remeasure K4 Hebel 2 — ADD-/Partikel-Flächen-Cap für medium).
 *
 * Pinnt:
 *  1. HIGH-Tier BITLEICH — kein Budget geändert (220 / Infinity / 360 / 24 /
 *     24 / 12 / glow an),
 *  2. die NEUEN medium-Werte (80 / 4096 / 160 / 10 / 14 / 8 / glow an) und die
 *     Angepassten darunter (low maxFxSprites 72, damit medium >= low bleibt),
 *  3. die config-Deckel: DEVICE_MAX_FX_ACTIVE = 80 (aus dem medium-Budget),
 *     DEVICE_MAX_PARTICLES unverändert 240 (der effektive Partikel-Cap am
 *     medium-Tier greift über maxParticles = 160 am Spawn-Gate),
 *  4. die Cap-Helfer effectiveFxSpriteCap/effectiveParticleCap: high = Identität
 *     auf dem LOD-Cap (Desktop-Bitgleichheit), medium/thermal klemmen auf das
 *     Tier-Budget,
 *  5. Quell-Pin: beide Spawn-Gates in FxSystem.ts nutzen die Helfer.
 */
import { describe, expect, it, vi } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// FxSystem importiert Phaser fuer BlendModes/Szene; im Node-Test neutral gemockt
// (Muster tests/device-janky-node.test.ts).
vi.mock("phaser", () => ({
  default: { BlendModes: { ADD: 1, NORMAL: 0 }, Scenes: { Events: { SHUTDOWN: "shutdown" } } },
}));
import { DEVICE_MAX_FX_ACTIVE, DEVICE_MAX_PARTICLES } from "../src/config";
import {
  QUALITY_BUDGETS,
  THERMAL_BUDGET,
  effectiveFxSpriteCap,
  effectiveParticleCap,
  glowAreaCapForQuality,
  particlesPerHitFor,
  qualityBudgetFor,
} from "../src/logic/quality";

const fxSrc = (): string => readFileSync(new URL("../src/systems/FxSystem.ts", import.meta.url), "utf8");

describe("m10-fx-medium-cap K3: Budgets je Tier", () => {
  it("HIGH bleibt BITLEICH (kein Budget geändert — Abnahme-Kriterium)", () => {
    const b = QUALITY_BUDGETS.high;
    expect(b.maxFxSprites).toBe(220);
    expect(b.maxAddArea).toBe(Number.POSITIVE_INFINITY);
    expect(b.maxParticles).toBe(360);
    expect(b.particlesPerHit).toBe(24);
    expect(b.damageNumbersPerSec).toBe(24);
    expect(b.maxDamageLabels).toBe(12);
    expect(b.glow).toBe(true);
  });

  it("medium = neue K2-Werte (fxActive-Ziel <= 80 im M25-Fenster)", () => {
    const b = QUALITY_BUDGETS.medium;
    expect(b.maxFxSprites).toBe(80);
    expect(b.maxAddArea).toBe(4096);
    expect(b.maxParticles).toBe(160);
    expect(b.particlesPerHit).toBe(10);
    expect(b.damageNumbersPerSec).toBe(14);
    expect(b.maxDamageLabels).toBe(8);
    expect(b.glow).toBe(true);
  });

  it("low/thermal bleiben unter medium (maxFxSprites 72/48, Monotonie high >= medium >= low)", () => {
    expect(QUALITY_BUDGETS.low.maxFxSprites).toBe(72);
    expect(qualityBudgetFor("high").maxFxSprites)
      .toBeGreaterThanOrEqual(qualityBudgetFor("medium").maxFxSprites);
    expect(qualityBudgetFor("medium").maxFxSprites)
      .toBeGreaterThanOrEqual(qualityBudgetFor("low").maxFxSprites);
    expect(THERMAL_BUDGET.maxFxSprites).toBeLessThan(qualityBudgetFor("low").maxFxSprites);
    // Partikel-Monotonie über das neue Feld.
    expect(QUALITY_BUDGETS.high.maxParticles)
      .toBeGreaterThanOrEqual(QUALITY_BUDGETS.medium.maxParticles);
    expect(QUALITY_BUDGETS.medium.maxParticles)
      .toBeGreaterThanOrEqual(QUALITY_BUDGETS.low.maxParticles);
  });

  it("Budget-Helfer spiegeln die neuen Werte", () => {
    expect(glowAreaCapForQuality("medium")).toBe(4096);
    expect(particlesPerHitFor("medium")).toBe(10);
  });
});

describe("m10-fx-medium-cap K3: config-Deckel", () => {
  it("DEVICE_MAX_FX_ACTIVE = medium-Budget = 80 (war 140)", () => {
    expect(DEVICE_MAX_FX_ACTIVE).toBe(80);
    expect(DEVICE_MAX_FX_ACTIVE).toBe(QUALITY_BUDGETS.medium.maxFxSprites);
  });

  it("DEVICE_MAX_PARTICLES bleibt 240 — effektiver medium-Cap = 160 über das Tier-Gate", () => {
    // Bewusst UNVERÄNDERT: der Wert ist in tests/device-janky-node.test.ts
    // gepinnt; die Reduktion am medium-Tier läuft über maxParticles (160).
    expect(DEVICE_MAX_PARTICLES).toBe(240);
    expect(QUALITY_BUDGETS.medium.maxParticles).toBe(160);
  });
});

describe("m10-fx-medium-cap K3: Cap-Helfer (reine Funktionen)", () => {
  it("high = Identität auf dem LOD-Cap (Desktop-Bitgleichheit)", () => {
    for (const lod of [220, 180, 90, 60]) {
      expect(effectiveFxSpriteCap("high", lod)).toBe(lod);
    }
    for (const lod of [360, 280, 140, 100]) {
      expect(effectiveParticleCap("high", lod)).toBe(lod);
    }
  });

  it("medium klemmt auf 80 bzw. 160, kleinere LOD-Caps bleiben unverändert", () => {
    expect(effectiveFxSpriteCap("medium", 180)).toBe(80);
    expect(effectiveFxSpriteCap("medium", 90)).toBe(80);
    expect(effectiveFxSpriteCap("medium", 60)).toBe(60);
    expect(effectiveParticleCap("medium", 280)).toBe(160);
    expect(effectiveParticleCap("medium", 140)).toBe(140);
    expect(effectiveParticleCap("medium", 100)).toBe(100);
  });

  it("thermal klemmt härter als medium (48 / 60)", () => {
    expect(effectiveFxSpriteCap("thermal", 180)).toBe(48);
    expect(effectiveParticleCap("thermal", 280)).toBe(60);
  });
});

describe("m10-fx-medium-cap K3: Quell-Pin Spawn-Gates", () => {
  it("FxSystem.ts: beide Spawn-Gates klemmen an den Tier-Budgets", () => {
    const src = fxSrc();
    expect(src).toContain("effectiveFxSpriteCap(QUALITY, this.maxActive)");
    expect(src).toContain("effectiveParticleCap(QUALITY, this.maxActive)");
  });
});

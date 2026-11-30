/**
 * Tests Lane m11-render3d-billboard-tint-abnahme (K4-Erhalt / K1-Kopplung).
 *
 * Vertrag: der Abnahme-Probe (scripts/m11-billboard-tint-abnahme-probe.mjs)
 * misst gegen DIESELBENpinnten Konstanten, die der Shader (lights.ts SSOT,
 * tests/render3d-billboard-tint.test.ts) umsetzt. Diese Tests koppeln Probe-
 * GEPINNTE Werte an die SSOT, damit ein SSOT-Änderung den Probe nicht still
 * von der Abnahme entkoppelt — und pinnt die K1-Abnahmekriterien selbst.
 * Kein zweites Licht-Modell: nur gelesen (lights.ts/billboards.ts + Probe-
 * Quelldatei als Text).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// SSOT nur gelesen:
import {
  PILZ_LIGHT_RADIUS,
  WISP_LIGHT_RADIUS,
} from "../src/render3d/lights";
import {
  BILLBOARD_FRAG,
  BILLBOARD_WISP_DARK_ADD,
} from "../src/render3d/billboards";

const PROBE_SRC = readFileSync(
  fileURLToPath(new URL("../scripts/m11-billboard-tint-abnahme-probe.mjs", import.meta.url)),
  "utf8",
);

function pinnedNumber(name: string): number {
  const m = PROBE_SRC.match(new RegExp(`${name}:\\s*([0-9.]+)`));
  expect(m, `GEPINNT ${name} im Probe gefunden`).toBeTruthy();
  return Number(m?.[1]);
}

describe("render3d-billboard-tint-abnahme: Probe ↔ SSOT-Kopplung", () => {
  it("Probe-Radien = lights.ts SSOT (WISP 3,5 m / Pilz 4,0 m)", () => {
    expect(pinnedNumber("wispRadiusM")).toBe(WISP_LIGHT_RADIUS);
    expect(pinnedNumber("pilzRadiusM")).toBe(PILZ_LIGHT_RADIUS);
  });

  it("Probe-Bänder: in ≤ 0,7 r, Rand ≤ 1,4 r (Abnahmekriterium 'im Pool-Radius')", () => {
    expect(pinnedNumber("inBandFactor")).toBe(0.7);
    expect(pinnedNumber("randBandFactor")).toBe(1.4);
  });

  it("K1-Abnahmekriterium gepinnt: ≥ 6 Billboard-Instanzen im Pool-Radius", () => {
    expect(pinnedNumber("inPoolMin")).toBe(6);
  });

  it("Probe detachierte NUR die Billboard-Uniform-Objekte (Fingerprint uBlocks, Nullwert-Klone)", () => {
    // A/B-Mechanik: nur Materialien mit uBlocks (Gegner-Billboard), uWispLights
    // + uPilzLights durch Nullwert-Klone ersetzt — kein anderer Shader-Pfad.
    expect(PROBE_SRC).toContain("m.uniforms.uBlocks");
    expect(PROBE_SRC).toContain("m.uniforms.uWispLights = { value: Array.from({ length: 4 }");
    expect(PROBE_SRC).toContain("m.uniforms.uPilzLights = { value: Array.from({ length: 3 }");
    expect(PROBE_SRC).toContain("new T.Vector4(0, 0, 0, 0)");
  });

  it("Probe-NaN-Guard: Kameramatrix auf Fintheit geprüft, sonst KEINE Metrik", () => {
    expect(PROBE_SRC).toContain("Number.isFinite");
    expect(PROBE_SRC).toContain('metricFinite: false');
    expect(PROBE_SRC).toContain("camNanRetries");
  });

  it("Erhalt: Billboard-Shader trägt den Tint unverändert (GUARD-Branch + DARK-Pin)", () => {
    expect(BILLBOARD_FRAG).toContain("if (lfWf > 0.0 || lfPzF > 0.0) {");
    expect(BILLBOARD_FRAG).toContain(`+ ${BILLBOARD_WISP_DARK_ADD.toFixed(2)} * (1.0 - clamp(lfLuma, 0.0, 1.0))`);
  });

  it("Erhalt: DARK-Rückweg dokumentiert — DARK ist benannte exportierte Konstante", () => {
    expect(BILLBOARD_WISP_DARK_ADD).toBe(0.3);
    expect(PROBE_SRC).not.toContain("DARK"); // Probe ändert keine Shader-Werte
  });
});

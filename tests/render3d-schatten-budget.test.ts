/**
 * tests/render3d-schatten-budget.test.ts — Lane m11-render3d-mondlicht-schatten-budget (K3).
 *
 * Pins auf den Schatten-Budget-Mechanismus (K2-Fix in src/render3d/lights.ts):
 * - moonShadowNeedsUpdate: reine, deterministische Takt-Entscheidung
 *   (gleicher Frame ⇒ gleiche Entscheidung, negative Zähler eingeschlossen).
 * - Amortisierung: über 96 Frames mit Takt 2 tragen 48 Frames den
 *   Schatten-Pass → amortisiert 1,5 Calls / 28 588 Tris je Frame (Probe-
 *   Vorher: 3 Calls / 57 176 Tris JEDES Frame = 15,7 %, Minute-25-Fenster).
 * - LightsRig: moon.shadow.autoUpdate = false, needsUpdate-Fenster nur im
 *   Takt (Renderer-Konsum per Hand simuliert), Erhalt-Pins: Laterne am
 *   Spieler (Position exakt), ALLE Punktlichter weiter castShadow = false
 *   (Budget §10), Kernlicht-Parameter unverändert (Farbe PAL[9], 1024²-Map,
 *   Ortho ±28).
 * Kein WebGL nötig (Canvas-Stub wie im details-filter/lighting-mood-Test).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

import { MOON_SHADOW_TAKT, moonShadowNeedsUpdate } from "../src/render3d/lights";
import { PAL } from "../src/palette";

describe("moonShadowNeedsUpdate (m11-render3d-mondlicht-schatten-budget #23641)", () => {
  it("Takt 2: jeder 2. Frame (1-basiert) fordert ein Shadow-Update", () => {
    expect(MOON_SHADOW_TAKT).toBe(2);
    const expected = [true, false, true, false, true, false, true, false];
    for (let f = 1; f <= 8; f++) {
      expect(moonShadowNeedsUpdate(f)).toBe(expected[f - 1]);
    }
  });

  it("deterministisch: gleicher Frame ⇒ bitgleich, auch bei großen/negativen Zählern", () => {
    for (const f of [0, 1, 2, 17, 960, 123457, -1, -3]) {
      expect(moonShadowNeedsUpdate(f)).toBe(moonShadowNeedsUpdate(f));
    }
    // Negativer Zähler klemmt nicht (Modulo-Normalisierung): -1 ≡ 1 (mod 2)
    expect(moonShadowNeedsUpdate(-1)).toBe(moonShadowNeedsUpdate(1));
  });

  it("Amortisierung: 96 Frames ⇒ 48 Shadow-Frames ⇒ 1,5 Calls / 28 588 Tris je Frame", () => {
    const SHADOW_CALLS = 3; // Probe-Vorher (Toggle-Beleg)
    const SHADOW_TRIS = 57176;
    const frames = 96;
    let updates = 0;
    for (let f = 1; f <= frames; f++) if (moonShadowNeedsUpdate(f)) updates++;
    expect(updates).toBe(48);
    const amortizedCalls = (updates * SHADOW_CALLS) / frames;
    const amortizedTris = (updates * SHADOW_TRIS) / frames;
    expect(amortizedCalls).toBeLessThanOrEqual(1.5); // Gate G3 (fixiert, K1)
    expect(amortizedTris).toBeLessThanOrEqual(SHADOW_TRIS * 0.6); // ≥ 40 % Reduktion
    expect(amortizedTris).toBeCloseTo(28588, 0);
  });
});

describe("LightsRig Schatten-Budget (m11-render3d-mondlicht-schatten-budget #23641)", () => {
  it("autoUpdate aus, needsUpdate-Fenster nur im Takt (Renderer-Konsum simuliert)", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);

    const moon = scene.children.find((c) => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight;
    expect(moon).toBeTruthy();
    expect(moon.shadow.autoUpdate).toBe(false);
    expect(moon.shadow.needsUpdate).toBe(true); // erste Map sofort

    // Frame 1 (Takt): Fenster angefordert; Renderer-Konsum simulieren.
    rig.update(48, 48, 0);
    expect(moon.shadow.needsUpdate).toBe(true);
    moon.shadow.needsUpdate = false; // „Renderer hat die Map gerendert"

    // Frame 2 (außer Takt): KEIN neues Fenster — Schatten-Pass bleibt aus.
    rig.update(48, 48, 1 / 60);
    expect(moon.shadow.needsUpdate).toBe(false);

    // Frame 3 (Takt): neues Fenster.
    rig.update(48, 48, 2 / 60);
    expect(moon.shadow.needsUpdate).toBe(true);
  });

  it("Erhalt: Laterne folgt exakt, Punktlichter castShadow=false, Mond-Kern unverändert", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    rig.update(12, -34, 3);

    // Laterne am Spieler (Kernlicht-Optik bytegleich außerhalb der Schatten-Parameter).
    const pointLights = scene.children.filter((c) => (c as THREE.PointLight).isPointLight) as THREE.PointLight[];
    expect(pointLights.some((l) => l.position.x === 12 && l.position.z === -34)).toBe(true);
    for (const l of pointLights) expect(l.castShadow).toBe(false); // Budget §10

    const moon = scene.children.find((c) => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight;
    expect(moon.color.getHex()).toBe(PAL[9]); // paleMist — Kernlicht unverändert
    expect(moon.intensity).toBeCloseTo(0.9, 5);
    expect(moon.shadow.mapSize.width).toBe(1024); // Auflösung bewusst NICHT angefasst
    expect(moon.shadow.camera.left).toBe(-28); // MOON_BOUNDS unverändert
    expect(moon.shadow.camera.right).toBe(28);
  });
});

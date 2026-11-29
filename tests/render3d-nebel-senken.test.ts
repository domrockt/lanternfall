/**
 * tests/render3d-nebel-senken.test.ts — Lane m11-render3d-nebel-senken (K2).
 *
 * Grafik-Todo 1.12 „Nebelschwaden in Senken (nicht über nahen Requisiten)“:
 * Semantische Pins auf die K2-Hebel in src/render3d/lights.ts:
 * - fogBandForHeight: reine Höhen-Kopplung des scene.fog-Bands — Senke dicht,
 *   Kuppe frei, außerhalb geklemmt, monotone Flanken.
 * - „Nahe Requisiten frei“: fog.near ≥ 14 im GANZEN Band (alter Flat-Wert 12
 *   trübte Requisiten im Nahbereich; Faktor-Abstand Senke↔Kuppe ≥ 3 beim
 *   Dichte-Proxy smoothstep(near, far, 30 m) — Probe-Pin, Lane-Doku K3).
 * - uMist-Dämpfung: die geteilten Welt-Uniforms bekommen PAL[6] fogBlue
 *   (statt PAL[7] fog) — die blasse Wasche über nahen Requisiten wird gedämpft
 *   (Bindung über bindAccents wie im lighting-mood-Test, kein WebGL).
 * Kein Snapshot-Test, kein echtes WebGL (Canvas-Stub).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { PAL } from "../src/palette";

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

/** Dichte-Proxy des Requisiten-Fog-Patchs (props.ts: smoothstep(near,far,d)×0,25). */
function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

describe("nebel-senken: höhenabhängiges Nebelband (K2)", () => {
  it("fogBandForHeight: Senke dicht, Kuppe frei, außerhalb geklemmt", async () => {
    const { fogBandForHeight, FOG_SENKEN_H, FOG_KUPPE_H, FOG_NEAR_SENKE, FOG_FAR_SENKE, FOG_NEAR_KUPPE, FOG_FAR_KUPPE } =
      await import("../src/render3d/lights");
    const senke = fogBandForHeight(FOG_SENKEN_H);
    const kuppe = fogBandForHeight(FOG_KUPPE_H);
    expect(senke).toEqual({ near: FOG_NEAR_SENKE, far: FOG_FAR_SENKE });
    expect(kuppe).toEqual({ near: FOG_NEAR_KUPPE, far: FOG_FAR_KUPPE });
    // Klemmung außerhalb des Höhenspiels.
    expect(fogBandForHeight(-10)).toEqual(senke);
    expect(fogBandForHeight(10)).toEqual(kuppe);
    // Monotonie: Kuppe nie dichter als Senke.
    expect(kuppe.near).toBeGreaterThan(senke.near);
    expect(kuppe.far).toBeGreaterThan(senke.far);
  });

  it("nahe Requisiten frei (near ≥ 14 > 12) und Senken-Kuppen-Dichtekontrast ≥ Faktor 3", async () => {
    const { fogBandForHeight, FOG_NEAR_SENKE, FOG_FAR_SENKE, FOG_NEAR_KUPPE, FOG_FAR_KUPPE } =
      await import("../src/render3d/lights");
    // „Nicht über nahen Requisiten“: im GANZEN Band beginnt der Fog erst jenseits
    // von 14 m Kameradistanz (alter Flat-Wert 12, Probe-Kontext game ~25 m).
    expect(FOG_NEAR_SENKE).toBeGreaterThanOrEqual(14);
    // Dichte-Proxy des Requisiten-Patchs (×0,25 faltet heraus) auf 30 m Referenz:
    const dichteSenke = smoothstep(FOG_NEAR_SENKE, FOG_FAR_SENKE, 30);
    const dichteKuppe = smoothstep(FOG_NEAR_KUPPE, FOG_FAR_KUPPE, 30);
    expect(dichteSenke).toBeGreaterThan(0);
    expect(dichteSenke / dichteKuppe).toBeGreaterThanOrEqual(3);
  });

  it("uMist gedämpft: Welt-Uniforms bekommen PAL[6] fogBlue statt PAL[7] fog", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    void rig;
    const moodMat = new THREE.ShaderMaterial({
      uniforms: {
        uLightDir: { value: new THREE.Vector3(0, 1, 0) },
        uFog: { value: new THREE.Vector3(9, 9, 9) },
        uMist: { value: new THREE.Vector3(8, 8, 8) },
      },
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), moodMat));
    rig.update(48, 48, 0); // bindAccents schreibt die Mood-Farben (1 Frame genügt)
    const mistV = moodMat.uniforms.uMist.value as THREE.Vector3;
    const hexF = (hex: number) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    expect([mistV.x, mistV.y, mistV.z]).toEqual(hexF(PAL[6]));
    // Gedämpft = dunkler als der alte PAL[7]-Wert (Blassblau-Shift sinkt).
    const luma = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(luma([mistV.x, mistV.y, mistV.z])).toBeLessThan(luma(hexF(PAL[7])));
  });

  it("update koppelt scene.fog glatt an die Höhe (konvergiert zum Band, kein Sprung)", async () => {
    const { LightsRig, fogBandForHeight, FOG_BAND_LERP } = await import("../src/render3d/lights");
    const { heightNearest } = await import("../src/render3d/worldfield");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    const px = 48;
    const pz = 48;
    rig.update(px, pz, 0); // 1 Frame: nur ein Lerp-Schritt vom Konstruktor-Stand
    const fog = scene.fog as THREE.Fog;
    expect(fog.near).toBeLessThan(16); // noch nah am Ausgangs-12 (glatter Übergang)
    for (let i = 0; i < 120; i++) rig.update(px, pz, i / 60); // Probe-settle
    const band = fogBandForHeight(heightNearest(px, pz));
    expect(fog.near).toBeCloseTo(band.near, 1);
    expect(fog.far).toBeCloseTo(band.far, 1);
    expect(FOG_BAND_LERP).toBeGreaterThan(0);
    expect(FOG_BAND_LERP).toBeLessThan(0.5);
  });
});

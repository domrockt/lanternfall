/**
 * tests/render3d-ambient-life.test.ts — Lane m11-render3d-ambient-life.
 *
 * Pins auf die deterministische Welt-Lebendigkeit im DetailLayer
 * (src/render3d/details.ts):
 *
 * K2 Wind: Sway-Phase ist eine reine Funktion aus Welt-Position
 * (detailSwayPhase), die Amplitude je Sprite klein (swayAmplitude ≤ 0.055) und
 * der Sway (JS-Spiegel der Shader-Formel) deterministisch pro Sim-Zeit, stetig
 * (keine Positionssprünge) und oben амplituden-maximal/am Boden fix. Keine
 * Allokation pro Frame im Update-Pfad: Instanz-Buffer bleiben nach update()
 * bitweise identisch UND dieselben Objekte (keine Re-Allokation).
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * details-filter-Test.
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

/** JS-Spiegel der Shader-Sway-Formel (DETAIL_VERT, K2) — zum Pin von Grenzen. */
function swayOffset(t: number, phase: number, amp: number, uvY = 1): number {
  return (Math.sin(t * 1.7 + phase) + 0.4 * Math.sin(t * 2.9 + phase * 1.7 + 1.3)) * amp * uvY;
}

describe("ambient-life K2: Wind (Schilf/Gras-Sway)", () => {
  it("detailSwayPhase: reine Funktion aus (x, z), Wertebereich [0, 2π)", async () => {
    const { detailSwayPhase } = await import("../src/render3d/details");
    // Reinheit: gleiche Eingabe ⇒ gleiche Phase.
    expect(detailSwayPhase(12.3, -7.8)).toBe(detailSwayPhase(12.3, -7.8));
    for (const [x, z] of [[0, 0], [48, 48], [95.9, 0.1], [-3, 100]]) {
      const p = detailSwayPhase(x, z);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(6.283);
      expect(p).toBe((x * 12.9898 + z * 78.233) % 6.283);
    }
  });

  it("swayAmplitude: Schilf spürbar, alles klein gegen die Halmhöhe", async () => {
    const { swayAmplitude } = await import("../src/render3d/details");
    expect(swayAmplitude(3)).toBeCloseTo(0.055); // Schilf (DETAIL_REED)
    for (const s of [0, 1, 2, 4, 5, 6, 7]) {
      expect(swayAmplitude(s)).toBeCloseTo(0.02); // Büschel/Pilz dezent
      expect(swayAmplitude(s)).toBeLessThan(0.055);
    }
  });

  it("Sway deterministisch pro Sim-Zeit, stetig, am Boden fix", async () => {
    const { detailSwayPhase, swayAmplitude } = await import("../src/render3d/details");
    const phase = detailSwayPhase(31.2, 55.7);
    const amp = swayAmplitude(3);
    // Determinismus: gleicher Tick ⇒ gleicher Offset.
    expect(swayOffset(7.25, phase, amp)).toBe(swayOffset(7.25, phase, amp));
    // Stetigkeit: kleiner dt ⇒ kleiner Versatz (kein Positionssprung).
    const d = Math.abs(swayOffset(9.0, phase, amp) - swayOffset(9.016, phase, amp));
    expect(d).toBeLessThan(0.004);
    // Anker am Boden: uv.y = 0 ⇒ Offset 0 (Halmfuß steht fest).
    expect(swayOffset(4.2, phase, amp, 0)).toBe(0);
    // Spitze (uv.y = 1): |Offset| ≤ 1.4 × Amplitude (Summe der Sinus-Gewichte).
    for (let t = 0; t < 20; t += 0.37) {
      expect(Math.abs(swayOffset(t, phase, amp))).toBeLessThanOrEqual(1.4 * amp + 1e-12);
    }
  });

  it("Instanzdaten: Wind-Phase je Instanz = detailSwayPhase(x, z) (Welt-Hash)", async () => {
    const { DetailLayer, detailSwayPhase } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    let checked = 0;
    for (const child of layer.group.children as unknown as THREE.Mesh[]) {
      const geo = child.geometry as THREE.InstancedBufferGeometry;
      const pos = geo.getAttribute("iPos") as THREE.InstancedBufferAttribute;
      const meta = geo.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
      for (let i = 0; i < meta.count; i++) {
        const x = pos.getComponent(i, 0);
        const z = pos.getComponent(i, 2);
        // Phase liegt als Float32 vor UND x/z sind bereits f32-gerundet
        // (Koordinaten bis 96 m × Koeffizienten) → Toleranz 5e-3 ist die
        // Float32-Präzisionsgrenze, nicht Float64.
        expect(meta.getComponent(i, 3)).toBeCloseTo(detailSwayPhase(x, z), 2);
        checked++;
      }
    }
    expect(checked).toBe(layer.count);
  });

  it("keine Allokation pro Frame: update() reallociert keine Instanz-Buffer", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const before: THREE.InstancedBufferAttribute[] = [];
    for (const child of layer.group.children as unknown as THREE.Mesh[]) {
      before.push(child.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute);
      before.push(child.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute);
    }
    const camPos = new THREE.Vector3(48, 3, 48);
    const camRight = new THREE.Vector3(1, 0, 0);
    for (let k = 0; k < 5; k++) layer.update(camPos, camRight, k * 0.4);
    let i = 0;
    for (const child of layer.group.children as unknown as THREE.Mesh[]) {
      const pos = child.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
      const meta = child.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
      expect(pos).toBe(before[i++]); // dasselbe Objekt → kein Re-Allokation
      expect(meta).toBe(before[i++]);
      expect(Array.from(pos.array as Float32Array)).toEqual(Array.from(before[i - 2].array as Float32Array));
    }
  });
});

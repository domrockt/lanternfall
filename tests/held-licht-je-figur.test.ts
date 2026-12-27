import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createHeroLight } from "../src/render3d/heroLight";

// Fund 27.12. (Windows 3.2.0): war Kael zuerst geladen, blieb Mira hell und fleckig, weil nur eine Figur gefaerbt wurde.
if (typeof document === "undefined") (globalThis as Record<string, unknown>).document = undefined as unknown as Document;

function held(id: string): { root: THREE.Group; mat: THREE.MeshStandardMaterial } {
  const root = new THREE.Group(); root.name = `fig3d-${id}`;
  const mat = new THREE.MeshStandardMaterial(); mat.userData.lfHeroBody = true;
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
  return { root, mat };
}

describe("Held-Licht je Figur", () => {
  for (const [erst, dann] of [["kael", "mira"], ["mira", "kael"]] as const) {
    it(`${erst} zuerst aktiv, danach ${dann}: beide gefaerbt`, () => {
      const scene = new THREE.Scene(); const a = held(erst), b = held(dann); scene.add(a.root, b.root);
      const licht = createHeroLight(scene);
      const ctx = (id: string) => ({ figures: { figureHero3d: { id } }, lighting: undefined }) as never;
      licht.update(ctx(erst), 0); expect(a.mat.userData.lfHeroLightPatched).toBe(true);
      licht.update(ctx(dann), 0); expect(b.mat.userData.lfHeroLightPatched).toBe(true);
    });
  }
});

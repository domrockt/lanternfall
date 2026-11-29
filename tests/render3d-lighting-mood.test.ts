/**
 * tests/render3d-lighting-mood.test.ts — Lane m11-render3d-lighting-mood (K4).
 *
 * Semantische Pins auf die Licht-/Nebel-Kopplung des HD-2D-Ports:
 * - LightsRig: flacher NW-Mond (Rig-Position UND gebundenes mood.uLightDir —
 *   Terrain/Details/Requisiten werden von DEMSELBEN Mond beleuchtet, §6.4 Nr. 2),
 *   Moor-Nebel (scene.fog UND geteilte uFog/uMist-Uniforms aus der Palette),
 *   warme Akzent-Lichter an Laternenpfahl-Instanzen (Identifikation über
 *   BBox-Höhe ≈ 2.8 m + 10 Instanzen; Baum/Grab/Torbogen fallen durch).
 * - materials: Grade-Registry — 3-stufige Toon-Rampe [70,145,255] (Near-White-
 *   Tor bleibt 255), NearestFilter, keine Mipmaps, Singleton.
 * Kein Snapshot-Test, kein WebGL nötig (Canvas-Stub wie im details-filter-Test).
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

/** InstancedMesh mit n Instanzen auf deterministischen Positionen + BBox-Höhe h. */
function instanced(n: number, height: number, spread = 10): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(1, height, 1);
  geo.translate(0, height / 2, 0); // Fuß am Ursprung (wie propsGltf)
  geo.computeBoundingBox();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial(), n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    m.makeTranslation(((i * 7) % spread) + 2, 0, Math.floor(i / spread) * 3);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function moodMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightDir: { value: new THREE.Vector3(-14, 34, -10).normalize() }, // Mock-Altbestand
      uFog: { value: new THREE.Vector3(9, 9, 9) },
      uMist: { value: new THREE.Vector3(8, 8, 8) },
    },
  });
}

describe("lights rig mood coupling (m11-render3d-lighting-mood #16935)", () => {
  it("Mond: Rig und Welt-Shader teilen dieselbe flache NW-Richtung", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    const moodMat = moodMaterial();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), moodMat));

    rig.update(48, 48, 0); // erster Aufruf bindet die Welt-Uniforms (attempt 1)
    rig.update(48, 48, 1);

    // Rig-Mond: Richtung Licht→Target = MOON_DIR-gegenrichtung, flacher Winkel
    const targetPos = new THREE.Vector3();
    rig.moon.target.getWorldPosition(targetPos);
    const dirToTarget = rig.moon.position.clone().sub(targetPos);
    expect(dirToTarget.y).toBeGreaterThan(4); // flacher Mond (vorher y=34 von 38)
    expect(dirToTarget.x).toBeLessThan(0); // Nord-West
    expect(rig.moon.intensity).toBeLessThan(1.1); // dunkler als der Mock-Mond (1.2)

    // gebundenes mood.uLightDir identisch überschrieben (Mock-Richtung weg)
    const bound = moodMat.uniforms.uLightDir.value as THREE.Vector3;
    expect(bound.y).toBeCloseTo(dirToTarget.clone().normalize().y, 5);
    expect(bound.length()).toBeCloseTo(1, 5);
  });

  it("Nebel: dunkles Moor in scene.fog UND den geteilten Uniforms (Palette 4/6)", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    void rig;
    const moodMat = moodMaterial();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), moodMat));
    rig.update(48, 48, 0);

    const fog = scene.fog as THREE.Fog;
    expect(fog.color.getHex()).toBe(PAL[5]); // blueGrey — kühle Moor-Grundfarbe
    expect(fog.near).toBeLessThan(16); // dichter als der Mock-Nebel (16..52)
    expect(fog.far).toBeLessThan(52);
    expect((scene.background as THREE.Color).getHex()).toBe(PAL[1]); // nightDeep

    const fogV = moodMat.uniforms.uFog.value as THREE.Vector3;
    const mistV = moodMat.uniforms.uMist.value as THREE.Vector3;
    const hexF = (hex: number) => [
      ((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255,
    ];
    expect([fogV.x, fogV.y, fogV.z]).toEqual(hexF(PAL[5]));
    // K2 (Lane m11-render3d-nebel-senken): uMist PAL[7]→PAL[6] gedämpft — der
    // blasse Blassblau-Shift auf nahen Requisiten (Grafik-Todo 1.12) sinkt,
    // Wisp-Lektüre bleibt. Alter Pin: hexF(PAL[7]).
    expect([mistV.x, mistV.y, mistV.z]).toEqual(hexF(PAL[6]));
  });

  it("Akzent-Lichter: warme Punktlichter an Laternenpfählen (h≈2.8 m, 10×), Deckel 6", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    scene.add(instanced(10, 2.8)); // Laternenpfahl-Signatur
    scene.add(instanced(14, 5.0)); // Baum — darf kein Licht bekommen
    scene.add(instanced(3, 3.6)); // Torbogen — darf kein Licht bekommen
    scene.add(instanced(12, 1.3)); // Grab — darf kein Licht bekommen

    rig.update(48, 48, 0);
    rig.update(48, 48, 1);

    expect(rig.accents.length).toBe(6); // 10 Pfähle, Deckel MAX_ACCENTS
    for (const a of rig.accents) {
      expect(a.color.getHex()).toBe(PAL[21]); // Laterne (warm)
      expect(a.castShadow).toBe(false); // §10-Budget
      expect(a.position.y).toBeGreaterThan(2); // Kopf des Pfahls
      expect(scene.children).toContain(a);
    }
    // Positionen auf Pfahl-Fußpunkten: x,z aus den Instanz-Matrizen (2..12 Raster)
    for (const a of rig.accents) {
      expect(a.position.x).toBeGreaterThanOrEqual(1.5);
      expect(a.position.z).toBeGreaterThanOrEqual(0);
    }
  });

  it("API stabil: moon/hemi/lantern existieren, Laterne warm, update(px,pz,t)", async () => {
    const { LightsRig } = await import("../src/render3d/lights");
    const scene = new THREE.Scene();
    const rig = new LightsRig(scene);
    expect(rig.moon).toBeInstanceOf(THREE.DirectionalLight);
    expect(rig.hemi).toBeInstanceOf(THREE.HemisphereLight);
    expect(rig.lantern).toBeInstanceOf(THREE.PointLight);
    expect(rig.lantern.color.getHex()).toBe(PAL[21]);
    expect(() => rig.update(0, 0, 0)).not.toThrow();
    // hemi dunkler als der Mock (0.8) — dunkle Nacht-Basis
    expect(rig.hemi.intensity).toBeLessThan(0.7);
  });
});

describe("toon grade registry (m11-render3d-lighting-mood #16936)", () => {
  it("toonGradientMap: 3 Stufen [70,145,255], Nearest, ohne Mipmaps, Singleton", async () => {
    const { toonGradientMap } = await import("../src/render3d/materials");
    const tex = toonGradientMap();
    expect(tex.image.width).toBe(3);
    const data = tex.image.data as Uint8Array;
    expect([data[0], data[4], data[8]]).toEqual([70, 145, 255]); // Grade K3
    expect(data[8]).toBe(255); // Near-White-Tor bleibt
    expect(tex.magFilter).toBe(THREE.NearestFilter); // Pixel-Look beim Vergrößern
    expect(tex.minFilter).toBe(THREE.NearestFilter);
    expect(tex.generateMipmaps).toBe(false);
    expect(toonGradientMap()).toBe(tex); // Singleton
  });
});

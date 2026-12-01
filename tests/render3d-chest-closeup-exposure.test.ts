/**
 * tests/render3d-chest-closeup-exposure.test.ts — Lane
 * m11-render3d-chest-closeup-exposure, K3 (#32584).
 *
 * Vertrag des szenen-/reward-gebundenen Truhen-Closeup-Belichtungsbands
 * (src/render3d/post.ts, K2). Das Band behebt den K1-Befund (#31018):
 * im geposteten Closeup lag der Kontaktschatten auf dem Exposure-Deckel
 * und das Holz war cremefarben (K1-JSON: shadow p50 199/213, Holz 149/147
 * Luma). Die Schwellen unten sind aus K1 abgeleitet, nicht aus dem Ist-Verhalten
 * nachgezogen:
 *
 *   (a) Closeup-Zustand  ⇒ Band aktiv: offene Truhe/Öffnungs-Glow (dieselbe
 *       Bindung wie REWARD_BAND) UND projizierte Truhenhöhe ≥ 0,18 UV.
 *   (b) Normalszene      ⇒ Band aus: kein Chest-Mesh / geschlossene Truhe /
 *       kleine Projektion ⇒ uChestExpoOn = 0 und ALLE globalen Post-Uniforms
 *       bytegleich zum Vorher-Stand (kein globaler Eingriff — die
 *       Vor-Entscheidung `m11-render3d-post-chest-headroom` hat ein globales
 *       Mittelband mit lumaStd 69,3 → 53,0 verworfen).
 *   (c) Shader-Verdrahtung: Bloom-Cut + Gain NUR hinter cbMask/uChestExpoOn,
 *       Block hinter dem Bloom-Add und vor dem Encode.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

let postMod: typeof import("../src/render3d/post");
let daynight: typeof import("../src/render3d/daynight");

beforeAll(async () => {
  postMod = await import("../src/render3d/post");
  daynight = await import("../src/render3d/daynight");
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
afterAll(() => vi.unstubAllGlobals());

function fakeRenderer() {
  return {
    getContext: () => ({ getExtension: () => null }),
  } as unknown as THREE.WebGLRenderer;
}

type Uniforms = Record<string, { value: unknown }>;

function pipeline(width = 1280, height = 720) {
  return new postMod.PostPipeline(fakeRenderer(), width, height);
}

function uniformsOf(p: InstanceType<typeof postMod.PostPipeline>): Uniforms {
  const quad = (p as unknown as { compositeQuad: { mesh: { material: THREE.ShaderMaterial } } })
    .compositeQuad;
  return quad.mesh.material.uniforms as Uniforms;
}

/** Truhen-Bühne wie in chest.ts: InstancedMesh "chest" mit aData = (cell, glow). */
function chestScene(cell: number, glow: number, scale = 1): THREE.Scene {
  const scene = new THREE.Scene();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.setAttribute("aData", new THREE.InstancedBufferAttribute(new Float32Array([cell, glow]), 2));
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 1);
  mesh.name = "chest";
  mesh.count = 1;
  const m = new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(0, 0, 0);
  mesh.setMatrixAt(0, m);
  mesh.updateMatrixWorld(true);
  scene.add(mesh);
  return scene;
}

function cameraAt(z: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(25, 16 / 9, 0.1, 1000);
  cam.position.set(0, 0, z);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  return cam;
}

// ── (a) Schwellen aus K1 ────────────────────────────────────────────────────

describe("CHEST_EXPO — Schwellen (K1: Closeup 0,39-0,41 · Spiel 0,05)", () => {
  it("Konstanten sind die in K2 gebackenen Werte (kein Drift)", () => {
    expect(postMod.CHEST_EXPO.closeupMinHeightUv).toBe(0.18);
    expect(postMod.CHEST_EXPO.gain).toBe(0.82);
    expect(postMod.CHEST_EXPO.bloomCut).toBe(0.75);
    expect(postMod.CHEST_EXPO.softEdge).toBe(0.35);
    // Radius/Klemmen kommen aus der gemeinsamen Truhen-Platzierung
    // (`rewardBandView` mit REWARD_BAND) — nicht aus einer toten CHEST_EXPO-
    // Kopie (Reviewer S1). Diese Pins schlagen an, wenn jene Quelle driften.
    expect(postMod.REWARD_BAND.radiusScale).toBe(1.15);
    expect(postMod.REWARD_BAND.minRadiusUv).toBe(0.012);
    expect(postMod.REWARD_BAND.maxRadiusUv).toBe(0.45);
    expect("radiusScale" in postMod.CHEST_EXPO).toBe(false);
    expect("minRadiusUv" in postMod.CHEST_EXPO).toBe(false);
    expect("maxRadiusUv" in postMod.CHEST_EXPO).toBe(false);
    expect("screenMargin" in postMod.CHEST_EXPO).toBe(false);
  });

  it("Closeup-Höhen (0,39/0,41) liegen im Fenster, Spiel-Frame (0,05) nicht", () => {
    expect(postMod.chestExpoWindow(0.39)).toBe(1);
    expect(postMod.chestExpoWindow(0.41)).toBe(1);
    expect(postMod.chestExpoWindow(0.18)).toBe(1);
    expect(postMod.chestExpoWindow(0.179)).toBe(0);
    expect(postMod.chestExpoWindow(0.05)).toBe(0);
  });

  it("Band braucht Reward-Fenster UND Closeup UND Schalter", () => {
    expect(postMod.chestExpoBand(1, 0.39)).toBe(1);
    // geschlossene Truhe / kein Reward-Fenster
    expect(postMod.chestExpoBand(0, 0.39)).toBe(0);
    // Normal-Kamera
    expect(postMod.chestExpoBand(1, 0.05)).toBe(0);
    // A/B-Schalter aus
    expect(postMod.chestExpoBand(1, 0.39, false)).toBe(0);
  });
});

// ── (c) Shader-Verdrahtung ──────────────────────────────────────────────────

describe("COMPOSITE_FRAG — Band nur hinter Maske, Bloom-Cut + Gain", () => {
  const frag = () => postMod.COMPOSITE_FRAG;

  it("drei Uniformen deklariert", () => {
    expect(frag()).toContain("uniform vec2 uChestExpoCenter;");
    expect(frag()).toContain("uniform float uChestExpoRadius;");
    expect(frag()).toContain("uniform float uChestExpoOn;");
    expect(frag()).toContain("uniform float uChestExpoGain;");
    expect(frag()).toContain("uniform float uChestExpoBloomCut;");
  });

  it("Maske ist an uChestExpoOn gebunden (0 ⇒ Zweig nicht betreten)", () => {
    expect(frag()).toContain("* uChestExpoOn;");
    expect(frag()).toContain("if (cbMask > 0.0) {");
  });

  it("Bloom-Cut und Gain laufen nur mit cbMask", () => {
    expect(frag()).toContain("color -= bloomAdd * (cbMask * uChestExpoBloomCut);");
    expect(frag()).toContain("color *= mix(vec3(1.0), vec3(uChestExpoGain), cbMask);");
  });

  it("Block sitzt hinter dem Bloom-Add und vor dem Encode", () => {
    const f = frag();
    const iBloom = f.indexOf("color += bloomAdd;");
    const iBand = f.indexOf("float cbMask =");
    const iEncode = f.indexOf("ENCODE");
    expect(iBloom).toBeGreaterThan(-1);
    expect(iBand).toBeGreaterThan(iBloom);
    expect(iEncode).toBeGreaterThan(iBand);
  });

  it("bestehende Reihenfolge Exposure < Reward-Band < Körnung bleibt", () => {
    const f = frag();
    const iExposure = f.indexOf("color *= mix(vec3(1.0), vec3(uExposure)");
    const iReward = f.indexOf("float rbD = length(");
    const iGrain = f.indexOf("float g = (hash12(");
    expect(iExposure).toBeGreaterThan(-1);
    expect(iReward).toBeGreaterThan(iExposure);
    expect(iGrain).toBeGreaterThan(iReward);
  });
});

// ── (b) Normalszene: Band aus, globale Uniforms unverändert ────────────────

describe("PostPipeline — Default und Normalszene bleiben unberührt", () => {
  it("Default-Uniformen: Band aus, globale Kette wie vor dem Fix", () => {
    const u = uniformsOf(pipeline());
    expect(u.uChestExpoOn.value).toBe(0);
    expect(u.uChestExpoRadius.value).toBe(0);
    expect(u.uChestExpoGain.value).toBe(postMod.CHEST_EXPO.gain);
    expect(u.uChestExpoBloomCut.value).toBe(postMod.CHEST_EXPO.bloomCut);
    // Bestand (Vor-Entscheidung): Exposure/Grade/Bloom/Reward-Band unverändert.
    expect(u.uExposure.value).toBe(daynight.NIGHT_EXPOSURE);
    expect(u.uRewardOn.value).toBe(0);
    expect(u.uBloom.value).toBe(0.9);
  });

  it("Szene OHNE Truhe: updateRewardBand lässt alle Uniforms bytegleich", () => {
    const p = pipeline();
    const before = JSON.parse(JSON.stringify(
      Object.fromEntries(Object.entries(uniformsOf(p)).map(([k, v]) => [k, (v.value as { x?: number })?.x ?? v.value])),
    ));
    (p as unknown as { updateRewardBand: (s: THREE.Scene, c: THREE.Camera) => void })
      .updateRewardBand(new THREE.Scene(), cameraAt(5));
    const after = JSON.parse(JSON.stringify(
      Object.fromEntries(Object.entries(uniformsOf(p)).map(([k, v]) => [k, (v.value as { x?: number })?.x ?? v.value])),
    ));
    expect(after).toEqual(before);
    expect(uniformsOf(p).uChestExpoOn.value).toBe(0);
  });

  it("geschlossene Truhe (cell 0, glow 0) ⇒ kein Band", () => {
    const p = pipeline();
    (p as unknown as { updateRewardBand: (s: THREE.Scene, c: THREE.Camera) => void })
      .updateRewardBand(chestScene(0, 0), cameraAt(3));
    expect(uniformsOf(p).uChestExpoOn.value).toBe(0);
    expect(uniformsOf(p).uChestExpoRadius.value).toBe(0);
  });

  it("offene Truhe, aber NORMAL-Kamera (kleine Projektion) ⇒ kein Band", () => {
    const p = pipeline();
    (p as unknown as { updateRewardBand: (s: THREE.Scene, c: THREE.Camera) => void })
      .updateRewardBand(chestScene(1, 1), cameraAt(40));
    expect(uniformsOf(p).uChestExpoOn.value).toBe(0);
  });

  it("offene Truhe im Closeup (große Projektion) ⇒ Band aktiv, Mitte/Radius gesetzt", () => {
    const p = pipeline();
    (p as unknown as { updateRewardBand: (s: THREE.Scene, c: THREE.Camera) => void })
      .updateRewardBand(chestScene(1, 1), cameraAt(3));
    const u = uniformsOf(p);
    expect(u.uChestExpoOn.value).toBe(1);
    expect(u.uChestExpoRadius.value as number).toBeGreaterThan(0.18);
    const center = u.uChestExpoCenter.value as THREE.Vector2;
    expect(center.x).toBeCloseTo(0.5, 1);
    expect(center.y).toBeCloseTo(0.5, 1);
  });

  it("Öffnungs-Glow allein (cell 0, glow > 0) zählt als Reward-Fenster", () => {
    const p = pipeline();
    (p as unknown as { updateRewardBand: (s: THREE.Scene, c: THREE.Camera) => void })
      .updateRewardBand(chestScene(0, 0.5), cameraAt(3));
    expect(uniformsOf(p).uChestExpoOn.value).toBe(1);
  });

  it("A/B-Schalter aus ⇒ Maske 0 und Hook zurückgesetzt", () => {
    const p = pipeline();
    (p as unknown as { updateRewardBand: (s: THREE.Scene, c: THREE.Camera) => void })
      .updateRewardBand(chestScene(1, 1), cameraAt(3));
    expect(uniformsOf(p).uChestExpoOn.value).toBe(1);
    p.setChestExpoEnabled(false);
    expect(p.isChestExpoEnabled).toBe(false);
    expect(uniformsOf(p).uChestExpoOn.value).toBe(0);
    expect(postMod.postTimeHook.chestExpoOn).toBe(0);
    p.setChestExpoEnabled(true);
    expect(p.isChestExpoEnabled).toBe(true);
  });

  it("Tuning-Setter klemmt Gain [0,2..1] und Bloom-Cut [0..1]", () => {
    const p = pipeline();
    p.setChestExpoTuning(0.1, 2);
    expect(uniformsOf(p).uChestExpoGain.value).toBe(0.2);
    expect(uniformsOf(p).uChestExpoBloomCut.value).toBe(1);
    p.setChestExpoTuning(5, -1);
    expect(uniformsOf(p).uChestExpoGain.value).toBe(1);
    expect(uniformsOf(p).uChestExpoBloomCut.value).toBe(0);
    p.setChestExpoTuning(postMod.CHEST_EXPO.gain, postMod.CHEST_EXPO.bloomCut);
    expect(uniformsOf(p).uChestExpoGain.value).toBe(postMod.CHEST_EXPO.gain);
  });
});

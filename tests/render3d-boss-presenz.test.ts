/**
 * m11-render3d-boss-presenz (K2/K3/K4): Präsenz-Bob + Spawn-Einblend-Kurve.
 *
 * Belegt:
 * - K2: 2-Frame-Präsenzzyklus deterministisch an den Sim-Tick (FPS-konstant,
 *   keine Wanduhr), Rückkehr zu Ruhelage nach 2 * BOSS_PRESENZ_TICKS, Bridge-
 *   Bosse wechseln die Atlas-Frames 0/1 aus der BESTEHENDEN Billboard-Quelle,
 *   Bob-Lift hebt nur den Mesh-Fußpunkt (Schatten bleibt am Boden), Atem nur
 *   auf scale.y (scale.x bleibt exakt Bestandsvertrag render3d-boss-sim-bind),
 *   Forge-8-Frame-Zyklus unangetastet.
 * - K3: Spawn-Einblend-Kurve (Alpha-Ramp, dithered, kein Blending) + Scale-Ramp
 *   (Bestand bossSpawnRise, spawnIntro=true), BossMirror-Daten unverändert.
 */
import { describe, expect, it, beforeAll, vi } from "vitest";
import * as THREE from "three";
import { createSimBindSource } from "../src/render3d/simSource";
import {
  BOSS_FRAME_TICKS,
  BOSS_PRESENZ_BOB_M,
  BOSS_PRESENZ_SCALE_STEP,
  BOSS_PRESENZ_TICKS,
  BOSS_SPAWN_ALPHA_START,
  BOSS_SPAWN_INTRO_TICKS,
  BOSS_IDS,
  BossBillboardLayer,
  bossPresenzFrame,
  bossPresenzPose,
  bossSpawnAlpha,
  bridgeManifest,
  forgeManifest,
  type BossTextureSet,
  type FORGE_JOBS,
} from "../src/render3d/bosses";
import { heightNearest } from "../src/render3d/worldfield";

// makeShadowTexture (sprites.ts) braucht 2d-Canvas — Stub wie render3d-boss-stage.
beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
    fillRect: () => {},
    createRadialGradient: () => ({ addColorStop: () => {} }),
    getImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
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

function fakeSet(id: (typeof BOSS_IDS)[number]): BossTextureSet {
  const manifest =
    id === "moor_queen" || id === "bell_golem" || id === "coven"
      ? bridgeManifest(id as "moor_queen" | "bell_golem" | "coven")
      : forgeManifest(id as keyof typeof FORGE_JOBS);
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  return { manifest, atlas: tex, normal: null };
}

function makeLayer(): BossBillboardLayer {
  return new BossBillboardLayer(BOSS_IDS.map(fakeSet), new THREE.Scene());
}

describe("K2 Präsenz-Bob: 2-Frame-Zyklus deterministisch (Pin: Zyklus-Timing)", () => {
  it("kippt exakt an den Vielfachen von BOSS_PRESENZ_TICKS, Periode 2 * BOSS_PRESENZ_TICKS", () => {
    expect(BOSS_PRESENZ_TICKS % 2).toBe(0); // ganzzahlige Ticks, keine Teil-Ticks
    expect(bossPresenzFrame(0)).toBe(0);
    expect(bossPresenzFrame(BOSS_PRESENZ_TICKS - 1)).toBe(0);
    expect(bossPresenzFrame(BOSS_PRESENZ_TICKS)).toBe(1);
    expect(bossPresenzFrame(2 * BOSS_PRESENZ_TICKS - 1)).toBe(1);
    expect(bossPresenzFrame(2 * BOSS_PRESENZ_TICKS)).toBe(0);
    // deterministisch: beliebige Ticks sind reine Funktionen des Ticks
    for (let t = 0; t < 10 * BOSS_PRESENZ_TICKS; t += 7) {
      expect(bossPresenzFrame(t)).toBe(bossPresenzFrame(t % (2 * BOSS_PRESENZ_TICKS)));
      expect(bossPresenzFrame(t)).toBe(bossPresenzFrame(t + 5 * 2 * BOSS_PRESENZ_TICKS));
    }
  });

  it("Rückkehr zu Ruhelage: nach vollem Zyklus lift 0 + scale 1 (Ruhelage-Pin)", () => {
    for (const t of [0, 2 * BOSS_PRESENZ_TICKS, 7 * 2 * BOSS_PRESENZ_TICKS, 18300]) {
      const rest = bossPresenzPose(t - (t % (2 * BOSS_PRESENZ_TICKS)));
      expect(rest.frame).toBe(0);
      expect(rest.liftM).toBe(0);
      expect(rest.scaleMul).toBe(1);
    }
    const bob = bossPresenzPose(BOSS_PRESENZ_TICKS);
    expect(bob.frame).toBe(1);
    expect(bob.liftM).toBe(BOSS_PRESENZ_BOB_M);
    expect(bob.scaleMul).toBeCloseTo(1 + BOSS_PRESENZ_SCALE_STEP, 12);
  });

  it("FPS-konstant: Pose hängt NUR vom Tick ab (keine Wanduhr im Vertrag)", () => {
    // reine Funktion: gleicher Tick → bitgleiche Pose, auch nach Misch-Zeit
    const a = bossPresenzPose(12345);
    const b = bossPresenzPose(12345);
    expect(a).toEqual(b);
    // 60 Hz <=> 30 Hz im Tick-Raster identisch: der Tick IST die Zeit
    expect(bossPresenzPose(1000).frame).toBe(bossPresenzFrame(1000));
  });
});

describe("K2 Layer: Bridge-Bosse atmen, Forge-Vertrag unangetastet", () => {
  it("Bridge-Boss wechselt Atlas-Frames 0/1 (bestehende Quelle) + Lift/Atem im Bob-Frame", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    const lantern = new THREE.Vector3(0, 1, 0);
    src.debugSpawnBoss(0); // moor_queen (Bridge: cols = 3 v1-Frames)
    src.stepTick(); // tick 1 → Ruhelage
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    const entry = layer.entries.find((e) => e.boss === "moor_queen")!;
    const m = entry.set.manifest;
    const h = m.worldHeightM;
    const restY = heightNearest(entry.mesh.position.x, entry.mesh.position.z);
    // Ruhelage (tick 1): Frame 0, exakt Bestandsvertrag
    expect((entry.mat.uniforms.uUvBase.value as THREE.Vector2).x).toBeCloseTo(0, 10);
    expect(entry.mesh.position.y).toBe(restY);
    expect(entry.mesh.scale.x).toBeCloseTo(h, 10);
    expect(entry.mesh.scale.y).toBeCloseTo(h, 10);
    // Bob-Frame (tick BOSS_PRESENZ_TICKS): Frame 1, Fußpunkt +BOB_M, Atem auf y
    for (let i = 0; i < BOSS_PRESENZ_TICKS - 1; i++) src.stepTick();
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    expect(bossPresenzFrame(src.tick.value)).toBe(1);
    expect((entry.mat.uniforms.uUvBase.value as THREE.Vector2).x).toBeCloseTo(1 / m.cols, 10);
    // Lift relativ zur aktuellen Geländehöhe (der Boss wandert im Zyklus weiter)
    const curY = heightNearest(entry.mesh.position.x, entry.mesh.position.z);
    expect(entry.mesh.position.y).toBeCloseTo(curY + BOSS_PRESENZ_BOB_M, 10);
    expect(entry.mesh.scale.x).toBeCloseTo(h, 10); // Bestandsvertrag: nur y atmet
    expect(entry.mesh.scale.y).toBeCloseTo(h * (1 + BOSS_PRESENZ_SCALE_STEP), 10);
    // Schatten bleibt am Boden (Lift hebt NUR das Mesh)
    const m4 = new THREE.Matrix4();
    layer.shadows.getMatrixAt(entry.shadowIndex, m4);
    expect(m4.elements[13]).toBeLessThan(entry.mesh.position.y); // Schatten-y < Fuß-y
  });

  it("Forge-Boss: 8-Frame-Zyklus unverändert, Bob-Lift wirkt zusätzlich", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    const lantern = new THREE.Vector3();
    src.debugSpawnBoss(1); // bone_lord (Forge)
    for (let i = 0; i < BOSS_FRAME_TICKS * 2; i++) src.stepTick();
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
    const m = entry.set.manifest;
    const frame = Math.floor(src.tick.value / BOSS_FRAME_TICKS) % m.framesPerDir;
    const u = entry.mat.uniforms.uUvBase.value as THREE.Vector2;
    expect(u.x).toBeCloseTo(frame / m.cols, 10); // Pinned-Vertrag render3d-boss-sim-bind
    const bobFrame = bossPresenzFrame(src.tick.value);
    const lift = bobFrame === 1 ? BOSS_PRESENZ_BOB_M : 0;
    expect(entry.mesh.position.y).toBeCloseTo(
      heightNearest(entry.mesh.position.x, entry.mesh.position.z) + lift, 10);
    expect(entry.mesh.scale.x).toBeCloseTo(m.worldHeightM, 10);
  });
});

describe("K3 Spawn-Einblend-Kurve: Alpha-Ramp (Dither) + Scale-Ramp, Mirror unberührt", () => {
  it("Alpha-Kurve deterministisch: startet sichtbar, monotone Ramp, endet EXAKT bei 1", () => {
    expect(bossSpawnAlpha(0)).toBe(BOSS_SPAWN_ALPHA_START);
    expect(BOSS_SPAWN_ALPHA_START).toBeGreaterThan(0);
    let prev = 0;
    for (let t = 0; t <= BOSS_SPAWN_INTRO_TICKS; t++) {
      const a = bossSpawnAlpha(t);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeLessThanOrEqual(1);
      prev = a;
    }
    expect(bossSpawnAlpha(BOSS_SPAWN_INTRO_TICKS)).toBe(1);
    expect(bossSpawnAlpha(BOSS_SPAWN_INTRO_TICKS + 500)).toBe(1); // Ruhelage exakt
  });

  it("Layer opt-in: Intro startet bei uAlpha=Start, endet bei exakt 1; ohne spawnIntro bleibt 1", () => {
    const make = (intro: boolean): BossBillboardLayer => {
      const l = makeLayer();
      l.spawnIntro = intro;
      return l;
    };
    const src = createSimBindSource();
    const layer = make(true);
    src.debugSpawnBoss(1);
    const lantern = new THREE.Vector3();
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
    expect(entry.mat.uniforms.uAlpha.value).toBe(BOSS_SPAWN_ALPHA_START);
    // Intro-Mitte: Alpha gestiegen, Scale gestiegen (Scale+Alpha-Ramp gemeinsam)
    for (let i = 0; i < 30; i++) src.stepTick();
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    const midAlpha = entry.mat.uniforms.uAlpha.value as number;
    expect(midAlpha).toBeGreaterThan(BOSS_SPAWN_ALPHA_START);
    expect(midAlpha).toBeLessThan(1);
    // Intro-Ende: exakt Ruhelage
    for (let i = 0; i < BOSS_SPAWN_INTRO_TICKS; i++) src.stepTick();
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    expect(entry.mat.uniforms.uAlpha.value).toBe(1);
    expect(entry.mesh.scale.x).toBeCloseTo(entry.set.manifest.worldHeightM, 10);
    // Bestandsvertrag: ohne spawnIntro bleibt uAlpha 1 (kein Dither)
    const src2 = createSimBindSource();
    const layer2 = make(false);
    src2.debugSpawnBoss(1);
    layer2.syncMirror(src2.bossView, lantern, src2.tick.value);
    const e2 = layer2.entries.find((en) => en.boss === "bone_lord")!;
    expect(e2.mat.uniforms.uAlpha.value).toBe(1);
  });

  it("BossMirror-Daten unberührt: syncMirror schreibt NICHT in die SoA-Sicht", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    layer.spawnIntro = true;
    src.debugSpawnBoss(2);
    const snap = () => ({
      x: [...src.bossView.x], z: [...src.bossView.z], hp: [...src.bossView.hpRatio],
      facing: [...src.bossView.facing], alive: [...src.bossView.alive],
    });
    src.stepTick();
    // Intro aktiv: mehrfach syncen (mitten im Intro + am Ende), Vergleich je Schritt
    for (let i = 0; i < BOSS_SPAWN_INTRO_TICKS + 10; i++) {
      const before = snap();
      layer.syncMirror(src.bossView, new THREE.Vector3(), src.tick.value);
      expect(snap()).toEqual(before);
      src.stepTick();
    }
  });
});

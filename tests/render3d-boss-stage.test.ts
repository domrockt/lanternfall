/**
 * m11-render3d-boss-stage (K2/K3/K5): Spawn-Inszenierung im game-Viewport.
 *
 * Belegt:
 * - K2: Spawn-Anker reine Funktion (Seiten-Vorzeichen aus Ring-Richtung, Anker
 *   vor dem Spieler im game-Sichtfenster), deterministisch ohne RNG.
 * - K3: Rise-Kurve (0,35 → Overshoot → exakt 1 ab Intro-Ende, 60 Ticks = 1,0 s),
 *   Intro im Layer opt-in: Spawn-Moment am Anker statt Mirror-Position, Glide
 *   auf die Sim-Position, Tod während Intro räumt ab (keine Leichen).
 * - Bindung unverändert: spawnIntro=false (Default) → Mesh exakt auf der
 *   Mirror-Position (Vertrag render3d-boss-sim-bind bleibt bitgleich).
 */
import { describe, expect, it, beforeAll, vi } from "vitest";
import * as THREE from "three";
import { createSimBindSource, PARK_M } from "../src/render3d/simSource";
import { BOSSES } from "../src/data/bosses";
import {
  BOSS_SPAWN_ANCHOR_FRONT_M,
  BOSS_SPAWN_ANCHOR_SIDE_M,
  BOSS_SPAWN_GLIDE_END_M,
  BOSS_SPAWN_GLIDE_START_M,
  BOSS_SPAWN_INTRO_TICKS,
  BOSS_SPAWN_RISE_START,
  BOSS_IDS,
  BossBillboardLayer,
  bossSpawnAnchor,
  bossSpawnRise,
  bossSpawnSide,
  bridgeManifest,
  forgeManifest,
  type BossTextureSet,
  type FORGE_JOBS,
} from "../src/render3d/bosses";
import { heightNearest } from "../src/render3d/worldfield";

// makeShadowTexture (sprites.ts) braucht 2d-Canvas — Stub wie render3d-boss-sim-bind.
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

function makeLayer(intro = false): BossBillboardLayer {
  const layer = new BossBillboardLayer(BOSS_IDS.map(fakeSet), new THREE.Scene());
  layer.spawnIntro = intro;
  return layer;
}

/** Laterne = Spielerposition (main.ts: lantern.position.set(px, 1.7, pz)). */
function lanternOf(src: ReturnType<typeof createSimBindSource>): THREE.Vector3 {
  return new THREE.Vector3(src.view.playerX, 1.7, src.view.playerZ);
}

describe("K2 Spawn-Anker: reine Funktion, deterministisch, im Sichtfenster vor dem Spieler", () => {
  it("Seiten-Vorzeichen folgt der Ring-Richtung (rechts gespawnt → rechts vor dem Spieler)", () => {
    expect(bossSpawnSide(10, 0)).toBe(1);
    expect(bossSpawnSide(-10, 0)).toBe(-1);
    expect(bossSpawnSide(0, 0)).toBe(1); // gleich X → deterministisch +1
  });

  it("Anker liegt VOR dem Spieler (+z = Kamera-Blickrichtung) seitlich versetzt", () => {
    const [ax1, az1] = bossSpawnAnchor(1, 50, 40);
    const [ax2, az2] = bossSpawnAnchor(-1, 50, 40);
    expect(az1).toBe(40 + BOSS_SPAWN_ANCHOR_FRONT_M);
    expect(az2).toBe(40 + BOSS_SPAWN_ANCHOR_FRONT_M);
    expect(ax1).toBe(50 + BOSS_SPAWN_ANCHOR_SIDE_M);
    expect(ax2).toBe(50 - BOSS_SPAWN_ANCHOR_SIDE_M);
  });

  it("Anker im Sichtkorridor: ein 3-m-Boss am Anker ist vollständig im Bild (Geometrie main.ts CAM_SETUP.game)", () => {
    // obere Bildkante trifft den Boden bei ~1,7 m vor dem Spieler (K1-Befund);
    // der Anker (1,2 m) hält den 3-m-Kopf unter der Kante. Seiten-Versatz
    // (2,6 m) hält den Körper neben dem HUD-Banner (x 202–438 bei 640).
    expect(BOSS_SPAWN_ANCHOR_FRONT_M).toBeGreaterThan(0);
    expect(BOSS_SPAWN_ANCHOR_FRONT_M).toBeLessThan(1.7);
    // lateral: Kopf-X ~ atan(2,6 / (1,2+9)) = 14,3° → ~528 px > 438 (Banner)
    const headAngleDeg = (Math.atan(BOSS_SPAWN_ANCHOR_SIDE_M / (BOSS_SPAWN_ANCHOR_FRONT_M + 9)) * 180) / Math.PI;
    expect(headAngleDeg).toBeGreaterThan(12.5); // ~ >12,5° → X > ~500 px, klar neben 438
  });
});

describe("K3 Rise-Kurve: Ankommen/Aufstehen, 60 Ticks = 1,0 s, deterministisch", () => {
  it("startet sichtbar (t=0), steigt, überschreitet kurz (Aufstehen), endet exakt bei 1", () => {
    expect(bossSpawnRise(0)).toBe(BOSS_SPAWN_RISE_START);
    expect(bossSpawnRise(0)).toBeGreaterThan(0);
    let max = 0;
    for (let t = 0; t < BOSS_SPAWN_INTRO_TICKS; t++) {
      const r = bossSpawnRise(t);
      expect(r).toBeGreaterThan(0);
      if (r > max) max = r;
      expect(r).toBeLessThan(1.2); // kein abhebender Pops
    }
    expect(max).toBeGreaterThan(1.0); // Overshoot = Aufstehen-Schwung
    expect(bossSpawnRise(BOSS_SPAWN_INTRO_TICKS)).toBe(1);
    expect(bossSpawnRise(BOSS_SPAWN_INTRO_TICKS + 500)).toBe(1);
  });
});

describe("K2/K3 Layer: Intro opt-in, Bindung unverändert", () => {
  it("Default (spawnIntro=false): Mesh exakt auf Mirror-Position (Bestandsvertrag)", () => {
    const src = createSimBindSource();
    const layer = makeLayer(false);
    src.debugSpawnBoss(1);
    src.stepTick();
    expect(layer.syncMirror(src.bossView, lanternOf(src), src.tick.value)).toBe(1);
    const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
    expect(entry.mesh.position.x).toBeCloseTo(src.bossView.x[1], 5);
    expect(entry.mesh.position.z).toBeCloseTo(src.bossView.z[1], 5);
  });

  it("Spawn-Moment: Boss am Anker (vor dem Spieler), wächst im Intro, voll sichtbar", () => {
    const src = createSimBindSource();
    const layer = makeLayer(true);
    src.debugSpawnBoss(1); // bone_lord (Forge, 3 m — derfordernste Fall)
    const lantern = lanternOf(src);
    const spawnTick = src.tick.value;
    layer.syncMirror(src.bossView, lantern, src.tick.value);
    const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
    const [ax, az] = bossSpawnAnchor(bossSpawnSide(src.bossView.x[1], lantern.x), lantern.x, lantern.z);
    expect(entry.mesh.position.x).toBeCloseTo(ax, 5);
    expect(entry.mesh.position.z).toBeCloseTo(az, 5);
    // Bodenkontakt schon im Spawn-Moment, Größe = Rise-Start
    // Toleranz statt Identitaet (K2 m11-look-lichtung-komposition-r2): die
    // Relief-Senke macht die Hoehe ortsabhaengig; die Mesh-Position ist Float32,
    // heightNearest rechnet Float64 -> Delta ~7e-9 (vorher: flaches Raster traf
    // exakt). Vertrag bleibt: Bodenkontakt schon im Spawn-Moment.
    expect(entry.mesh.position.y).toBeCloseTo(heightNearest(entry.mesh.position.x, entry.mesh.position.z), 5);
    const grow0 = entry.mesh.scale.x / entry.set.manifest.worldHeightM;
    expect(grow0).toBeCloseTo(BOSS_SPAWN_RISE_START, 10);
    // Intro-Mitte: gewachsen, noch nicht fertig
    for (let i = 0; i < 30; i++) src.stepTick();
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    const grow30 = entry.mesh.scale.x / entry.set.manifest.worldHeightM;
    expect(grow30).toBeGreaterThan(grow0);
    expect(grow30).toBeLessThan(1.2); // Overshoot (Aufstehen-Schwung), kein Abheben
    // Intro-Ende (t=1,0 s): exakt volle Größe — weit vor dem Glide-Fenster
    for (let i = 0; i < BOSS_SPAWN_INTRO_TICKS; i++) src.stepTick();
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    expect(entry.mesh.scale.x).toBeCloseTo(entry.set.manifest.worldHeightM, 10);
    expect(entry.mesh.visible).toBe(true);
    expect(layer.visibleCount).toBe(1);
    expect(spawnTick).toBeGreaterThanOrEqual(0);
  });

  it("Glide: sobald die Sim-Position in den Sichtkorridor läuft, sitzt der Boss exakt auf der Mirror-Position", () => {
    const src = createSimBindSource();
    const layer = makeLayer(true);
    src.debugSpawnBoss(1);
    const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
    let syncedAtGlide = false;
    for (let i = 0; i < 60 * 20; i++) {
      src.stepTick();
      const lantern = lanternOf(src);
      layer.syncMirror(src.bossView, lantern, src.tick.value);
      const d = Math.hypot(src.bossView.x[1] - lantern.x, src.bossView.z[1] - lantern.z);
      if (d < BOSS_SPAWN_GLIDE_START_M && !syncedAtGlide) {
        syncedAtGlide = true;
        expect(entry.mesh.visible).toBe(true);
      }
      if (d <= BOSS_SPAWN_GLIDE_END_M) {
        expect(entry.mesh.position.x).toBeCloseTo(src.bossView.x[1], 5);
        expect(entry.mesh.position.z).toBeCloseTo(src.bossView.z[1], 5);
        expect(entry.mesh.scale.x).toBeCloseTo(entry.set.manifest.worldHeightM, 10);
        return;
      }
    }
    throw new Error(`Boss erreichte ${BOSS_SPAWN_GLIDE_END_M} m nicht (Glide-Fenster ${BOSS_SPAWN_GLIDE_START_M} m)`);
  });

  it("Tod während des Intros: keine Leichen, Slot sauber (Intro-State geräumt)", () => {
    const src = createSimBindSource();
    const layer = makeLayer(true);
    src.debugSpawnBoss(2);
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    expect(layer.visibleCount).toBe(1);
    src.hurtBoss(2, BOSSES[2].hp);
    expect(layer.syncMirror(src.bossView, lanternOf(src), src.tick.value)).toBe(0);
    expect(layer.visibleCount).toBe(0);
    const entry = layer.entries.find((e) => e.boss === "pale_shepherd")!;
    expect(entry.mesh.visible).toBe(false);
    const m4 = new THREE.Matrix4();
    layer.shadows.getMatrixAt(entry.shadowIndex, m4);
    expect(m4.elements[0]).toBe(0);
    expect(src.bossView.x[2]).toBe(PARK_M);
  });

  it("Determinismus: zwei Läufe mit gleichem Seed → bitgleiche Anker-/Mirror-Positionen", () => {
    const run = () => {
      const src = createSimBindSource();
      const layer = makeLayer(true);
      src.debugSpawnBoss(1);
      const lantern = lanternOf(src);
      layer.syncMirror(src.bossView, lantern, src.tick.value);
      const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
      for (let i = 0; i < 45; i++) {
        src.stepTick();
        layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
      }
      return { x: entry.mesh.position.x, z: entry.mesh.position.z, s: entry.mesh.scale.x };
    };
    const a = run();
    const b = run();
    expect(b.x).toBe(a.x);
    expect(b.z).toBe(a.z);
    expect(b.s).toBe(a.s);
  });
});

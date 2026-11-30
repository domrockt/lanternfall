/**
 * m11-render3d-boss-spawn-intro (K2): Pins für die Anbindung der gepinnten
 * Spawn-Komposition an den echten Game-Entry (main.ts, ?r=three).
 *
 * Gepinnt wird rein, ohne WebGL:
 * - K1-Anbindung: main.ts setzt `bossLayer.spawnIntro = true` (der Klassens-
 *   Default bleibt false — Bestandsvertrag tests/render3d-boss-stage.test.ts /
 *   render3d-boss-presenz.test.ts unverändert).
 * - Intro-Trigger je Boss-Spawn (alle 6 BOSS_IDS, echte SimBindSource): Spawn
 *   → Intro am Anker (Rise-Start, Alpha-Start, NICHT auf der Sim-Ringposition).
 * - Banner-Position wie tests/render3d-boss-spawn-komp.test.ts gepinnt
 *   (Banner-Union Phase active; HUD-Pins aus m10-boss-banner-layout nur
 *   gelesen, NICHT gelockert); Anker front 0,5 / side 2,6 unverändert.
 * - Teleport-Frame-Korridor: coven teleportiert 105 px = 3,28125 m vom Spieler
 *   (BossSystem "teleport") — das Ziel liegt IM Glide-Korridor (2–4 m), der
 *   Boss verlässt den Anker sofort, das Intro terminiert am Sim-Ziel; nach
 *   Intro-Ende kein Re-Intro, Teleport-Frame exakt auf Sim-Position.
 */
import { describe, expect, it, beforeAll, vi } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { createSimBindSource } from "../src/render3d/simSource";
import { pxToM } from "../src/sim/units";
import {
  BOSS_IDS,
  BOSS_SPAWN_ALPHA_START,
  BOSS_SPAWN_ANCHOR_FRONT_M,
  BOSS_SPAWN_ANCHOR_SIDE_M,
  BOSS_SPAWN_GLIDE_END_M,
  BOSS_SPAWN_GLIDE_START_M,
  BOSS_SPAWN_INTRO_TICKS,
  BOSS_SPAWN_RISE_START,
  BossBillboardLayer,
  bossSpawnAnchor,
  bossSpawnSide,
  bridgeManifest,
  forgeManifest,
  type BossTextureSet,
  type FORGE_JOBS,
} from "../src/render3d/bosses";
import { demoHudCoreState, hudViewModelWithBoss } from "../src/render3d/hud";
import { bossBarGeometry } from "../src/ui/hud-core";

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

/** Canvas-Logikauflösung des HUD (640×360, wie main.ts/Probe). */
const W = 640;
const H = 360;

function fakeSet(id: (typeof BOSS_IDS)[number]): BossTextureSet {
  const manifest =
    id === "moor_queen" || id === "bell_golem" || id === "coven"
      ? bridgeManifest(id as "moor_queen" | "bell_golem" | "coven")
      : forgeManifest(id as keyof typeof FORGE_JOBS);
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  return { manifest, atlas: tex, normal: null };
}

/** Layer mit spawnIntro=true — exakt die main.ts-Anbindung (K1). */
function makeLayer(): BossBillboardLayer {
  const layer = new BossBillboardLayer(BOSS_IDS.map(fakeSet), new THREE.Scene());
  layer.spawnIntro = true;
  return layer;
}

/** Laterne = Spielerposition (main.ts: lantern.position.set(px, 1.7, pz)). */
function lanternOf(src: ReturnType<typeof createSimBindSource>): THREE.Vector3 {
  return new THREE.Vector3(src.view.playerX, 1.7, src.view.playerZ);
}

/** Banner-Union (Platte ∪ HP-Leiste) aus dem echten hud-ViewModel, Phase active. */
function bannerUnion(): { x: number; y: number; w: number; h: number; bottom: number } {
  const vm = hudViewModelWithBoss(W, H, demoHudCoreState(120.5, "active"));
  const rects = [vm.boss?.plate, vm.boss?.bar?.box].filter(Boolean) as Array<{
    x: number; y: number; w: number; h: number;
  }>;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x, y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
    bottom: Math.max(...rects.map((r) => r.y + r.h)),
  };
}

describe("K1 Anbindung: main.ts setzt spawnIntro=true, Klassens-Default bleibt (Bestandsvertrag)", () => {
  it("main.ts-Verkabelung: bossLayer.spawnIntro = true (Anbindung m11-render3d-boss-spawn-komposition)", () => {
    const src = readFileSync(new URL("../src/render3d/main.ts", import.meta.url), "utf8");
    expect(src).toContain("bossLayer.spawnIntro = true;");
    // Anbindung ist bewusst KOMMENTIERT (Herkunft der gepinnten Komposition):
    expect(src).toContain("m11-render3d-boss-spawn-komposition");
  });

  it("Klassens-Default unverändert false (tests/render3d-boss-stage/presenz Bestandsvertrag)", () => {
    const layer = new BossBillboardLayer(BOSS_IDS.map(fakeSet), new THREE.Scene());
    expect(layer.spawnIntro).toBe(false);
  });

  it("Keine neuen Kamera-Hebel: Anker unverändert front 0,5 / side 2,6 (Komposition-Pins)", () => {
    expect(BOSS_SPAWN_ANCHOR_FRONT_M).toBe(0.5);
    expect(BOSS_SPAWN_ANCHOR_SIDE_M).toBe(2.6);
  });
});

describe("K2 Intro-Trigger je Boss-Spawn (6/6, echte SimBindSource)", () => {
  for (const [i, id] of BOSS_IDS.entries()) {
    it(`${id}: Spawn → Intro am Anker (Rise-Start, Alpha-Start, NICHT auf der Sim-Ringposition)`, () => {
      const src = createSimBindSource();
      const layer = makeLayer();
      src.debugSpawnBoss(i);
      src.stepTick();
      const lantern = lanternOf(src);
      layer.syncMirror(src.bossView, lantern, src.tick.value);
      const entry = layer.entries.find((e) => e.boss === id)!;
      expect(entry.mesh.visible).toBe(true);
      // Spawn-Moment am Anker (Seiten-Vorzeichen aus der Ring-Richtung):
      const [ax, az] = bossSpawnAnchor(
        bossSpawnSide(src.bossView.x[i], lantern.x),
        lantern.x,
        lantern.z,
      );
      expect(entry.mesh.position.x).toBeCloseTo(ax, 5);
      expect(entry.mesh.position.z).toBeCloseTo(az, 5);
      // Ramp-Start (Rise + Alpha), kein Pop:
      expect(entry.mesh.scale.x / entry.set.manifest.worldHeightM).toBeCloseTo(BOSS_SPAWN_RISE_START, 10);
      expect(entry.mat.uniforms.uAlpha.value).toBe(BOSS_SPAWN_ALPHA_START);
      // Der Grund für die Anbindung: Sim-Ringposition (380 px = 11,875 m) liegt
      // WEIT außerhalb des Glide-Korridors — ohne Intro liefe der Boss oben
      // aus dem Bild (Briefing):
      const d = Math.hypot(src.bossView.x[i] - lantern.x, src.bossView.z[i] - lantern.z);
      expect(d).toBeGreaterThan(BOSS_SPAWN_GLIDE_START_M);
    });
  }

  it("kein Re-Trigger: das Intro läuft je Spawn genau einmal (Rise steigt monoton)", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    src.debugSpawnBoss(0);
    src.stepTick();
    const entry = layer.entries.find((e) => e.boss === "moor_queen")!;
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    const g0 = entry.mesh.scale.x;
    for (let k = 0; k < 10; k++) {
      src.stepTick();
      layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    }
    expect(entry.mesh.scale.x).toBeGreaterThan(g0);
  });
});

describe("K2 Banner-Position wie boss-spawn-komposition gepinnt (HUD-Pins m10-boss-banner-layout erhalten)", () => {
  const banner = bannerUnion();

  it("Banner-Union oben unter der HP-Leiste: x 202–438, Boden y ≤ 56 (640 logisch) — nicht gelockert", () => {
    expect(banner.x).toBe(202);
    expect(banner.x + banner.w).toBe(438);
    expect(banner.bottom).toBeLessThanOrEqual(56);
  });

  it("HP-Leiste = bossBarGeometry nur gelesen (ViewModel hält die m10-Pins)", () => {
    const g = bossBarGeometry(W);
    const vm = hudViewModelWithBoss(W, H, demoHudCoreState(120.5, "active"));
    expect(vm.boss?.bar?.box.x).toBe(g.left);
    expect(vm.boss?.bar?.box.w).toBe(g.barW);
  });
});

describe("K2 Teleport-Frame-Korridor (coven: „Teleport-Wechsel“, BossSystem-Ziel 105 px)", () => {
  it("Teleport-Ziel 105 px = 3,28125 m liegt IM Glide-Korridor (2–4 m) → Konvergenz garantiert", () => {
    const d = pxToM(105); // BossSystem.ts: player + 105 px (Clamp Weltgrenze außen vor)
    expect(d).toBeCloseTo(3.28125, 10);
    expect(d).toBeLessThan(BOSS_SPAWN_GLIDE_START_M);
    expect(d).toBeGreaterThan(BOSS_SPAWN_GLIDE_END_M);
    // w im Teleport-Frame > 0 → der Boss verlässt den Anker sofort (kein Stuck):
    const w = (BOSS_SPAWN_GLIDE_START_M - d) / (BOSS_SPAWN_GLIDE_START_M - BOSS_SPAWN_GLIDE_END_M);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(1);
  });

  it("Teleport während des Intros: Frame darauf läuft der Boss VOM Anker aufs Sim-Ziel zu, Intro terminiert dort", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    src.debugSpawnBoss(4); // coven (Teleport-Mechanik)
    src.stepTick();
    const entry = layer.entries.find((e) => e.boss === "coven")!;
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    for (let k = 0; k < 10; k++) {
      src.stepTick();
      layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    }
    const distToMirror = () =>
      Math.hypot(
        entry.mesh.position.x - src.bossView.x[4],
        entry.mesh.position.z - src.bossView.z[4],
      );
    const before = distToMirror();
    // Sim-Teleport: Mirror hart aufs BossSystem-Ziel (105 px vom Spieler,
    // relativ zur AKTUELLEN Spielerposition — der Sim-Spieler driftet je Tick):
    let lantern = lanternOf(src);
    src.bossView.x[4] = lantern.x + pxToM(105);
    src.bossView.z[4] = lantern.z;
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    // Korridor: gerenderte Position nähert sich dem Sim-Ziel sofort an.
    expect(distToMirror()).toBeLessThan(before);
    // Intro terminiert am Sim-Ziel: Mirror in den 2-m-Kern (je Tick an der
    // aktuellen Laterne), dann exakt Mirror-Position.
    for (let k = 0; k < BOSS_SPAWN_INTRO_TICKS + 5; k++) {
      src.stepTick();
      lantern = lanternOf(src);
      src.bossView.x[4] = lantern.x + 1;
      src.bossView.z[4] = lantern.z;
      layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    }
    expect(entry.mesh.position.x).toBeCloseTo(src.bossView.x[4], 5);
    expect(entry.mesh.position.z).toBeCloseTo(src.bossView.z[4], 5);
    expect(entry.mat.uniforms.uAlpha.value).toBe(1);
    expect(entry.mesh.scale.x).toBeCloseTo(entry.set.manifest.worldHeightM, 10);
  });

  it("Teleport nach Intro-Ende: kein Re-Intro (seen-Set) — Teleport-Frame exakt auf Sim-Position", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    src.debugSpawnBoss(4);
    src.stepTick();
    const entry = layer.entries.find((e) => e.boss === "coven")!;
    // Intro sofort beenden: Mirror in den 2-m-Kern (je Tick an der aktuellen
    // Laterne — der Sim-Spieler driftet), volle Intro-Länge laufen.
    for (let k = 0; k < BOSS_SPAWN_INTRO_TICKS + 5; k++) {
      src.stepTick();
      const lantern = lanternOf(src);
      src.bossView.x[4] = lantern.x + 1;
      src.bossView.z[4] = lantern.z;
      layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    }
    expect(entry.mat.uniforms.uAlpha.value).toBe(1);
    // Späterer Teleport weit raus (Ring-Weite): KEIN zweites Intro — der Boss
    // sitzt im Teleport-Frame exakt auf der Sim-Position (1 Frame).
    const lantern = lanternOf(src);
    src.bossView.x[4] = lantern.x + pxToM(380);
    src.bossView.z[4] = lantern.z;
    layer.syncMirror(src.bossView, lanternOf(src), src.tick.value);
    expect(entry.mesh.position.x).toBeCloseTo(src.bossView.x[4], 5);
    expect(entry.mesh.position.z).toBeCloseTo(src.bossView.z[4], 5);
    expect(entry.mesh.scale.x).toBeCloseTo(entry.set.manifest.worldHeightM, 10);
    expect(entry.mat.uniforms.uAlpha.value).toBe(1);
  });
});

/**
 * m11-render3d-boss-sim-bind (K2/K4, K5 erweitert): BossMirror ↔ Billboard.
 *
 * Belegt:
 * - K2: BossMirror-Feldform (6 Slots, bossIds = BOSSES-Reihenfolge), PARK_M-
 *   Parken inaktiver Slots, tick-genauer Mirror (Position/HP/facing), Spawn
 *   über den echten Boss-Director (stepBossDirector, dawn=false).
 * - K4: Despawn/Tod sauber — hurtBoss → hp<=0 → alive 0, Slot geparkt,
 *   Layer blendet aus (keine Leichen im Mesh-/Schatten-Satz), alles bei fixem
 *   Seed (SIM_BIND_SEED) bitgleich reproduzierbar.
 */
import { describe, expect, it, beforeAll, vi } from "vitest";
import * as THREE from "three";
import {
  createSimBindSource,
  PARK_M,
  SIM_BIND_SEED,
  SimBindSource,
} from "../src/render3d/simSource";
import { BOSS_COUNT, bossSpawnSchedule } from "../src/sim/systems-boss";
import { BOSSES } from "../src/data/bosses";
import {
  BOSS_FRAME_TICKS,
  BOSS_IDS,
  BossBillboardLayer,
  BossMirrorView,
  bridgeManifest,
  forgeManifest,
  type BossTextureSet,
  type FORGE_JOBS,
} from "../src/render3d/bosses";
import { heightNearest } from "../src/render3d/worldfield";
import { SIM_TICK_STEP } from "../src/sim/clock";

// Lane m11-tests-render3d-lastflakes (#22732): Root-Cause der dokumentierten
// Flakiness unter Last (docs/lanes/m11-render3d-post-dim-glow.md, "Offene
// Punkte") — die Heavy-Tests dieses Files bitten die Sim 18000+ Ticks in einem
// Test durchzulaufen ("Spawntick des ersten Bosses", K5-Abnahme); unter
// parallelen GPU-/CPU-lastigen Lane-Jobs gemessen 3,2–4,1 s (Beleg:
// (interner Beleg), FULL=1 =
// Merge-Gate-Scope) und damit < 1 s Toleranz zum Vitest-Default-Limit
// 5000 ms. Fix: das Messfenster an den deterministischen Testaufwand koppeln
// (30 s = ~7× Worst-Case bei Last), NICHT die Assertions lockern — ein echter
// Fehler bleibt rot, nur das lastabhängige Timeout-Fenster wird lastunabhängig.
// Messung terrain-coverage/-filter: max 210 ms unter Last, keine Änderung nötig.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 15_000 });

// makeShadowTexture (sprites.ts) braucht 2d-Canvas — Stub wie render3d-moor-palette.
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

/** Fake-Atlas-Set (Layer-Bau ohne Textur-Fetch; Manifest echt). */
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

describe("K2 BossMirror: Feldform + PARK_M-Parken inaktiver Slots", () => {
  it("6 Slots, bossIds == BOSSES-Reihenfolge (== BOSS_IDS), initial alles geparkt", () => {
    const src = createSimBindSource();
    expect(src.bossView.count).toBe(BOSS_COUNT);
    expect([...src.bossView.bossIds]).toEqual(BOSSES.map((b) => b.id));
    expect([...src.bossView.bossIds]).toEqual([...BOSS_IDS]);
    for (let i = 0; i < BOSS_COUNT; i++) {
      expect(src.bossView.x[i]).toBe(PARK_M);
      expect(src.bossView.z[i]).toBe(PARK_M);
      expect(src.bossView.hpRatio[i]).toBe(0);
      expect(src.bossView.facing[i]).toBe(0);
      expect(src.bossView.alive[i]).toBe(0);
    }
    expect(src.bossAliveCount()).toBe(0);
  });

  it("debugSpawnBoss: Slot lebendig, Spawn am Gegner-Ring, hpRatio 1, kein Parken", () => {
    const src = createSimBindSource();
    src.debugSpawnBoss(1);
    const s = src.bossSlot(1);
    expect(s.alive).toBe(true);
    expect(s.bossId).toBe(BOSSES[1].id);
    expect(s.hpRatio).toBe(1);
    const d = Math.hypot(s.x - src.view.playerX, s.z - src.view.playerZ);
    // Ring 380 px = 11.9 m; Spawn-Winkel ist index-fest (kein RNG-Verbrauch)
    expect(d).toBeGreaterThan(11);
    expect(d).toBeLessThan(13);
    expect(src.bossView.x[1]).not.toBe(PARK_M);
    expect(src.bossAliveCount()).toBe(1);
    // Doppel-Spawn ist ein No-Op (Flag wie v1 spawnBossAt)
    src.debugSpawnBoss(1);
    expect(src.bossAliveCount()).toBe(1);
  });

  it("Bewegung tick-genau: Boss läuft Richtung Spieler (Catch-up-Pfad), facing = Oktant", () => {
    const src = createSimBindSource();
    src.debugSpawnBoss(0);
    // K448: moor_queen hat 2,2 s Auftritt (unbeweglich); danach laeuft sie.
    const p = src as unknown as { bossState: Array<{ emergeTimer?: number } | null> };
    if (p.bossState[0]) p.bossState[0]!.emergeTimer = 0;
    src.stepTick();
    const before = src.bossSlot(0);
    for (let i = 0; i < 120; i++) src.stepTick();
    const after = src.bossSlot(0);
    expect(Number.isFinite(after.x)).toBe(true);
    expect(after.x).not.toBe(before.x);
    // Bewegungsrichtung zeigt zum Spieler (Boss chase, Spieler-Bot driftet nur leicht)
    const mx = after.x - before.x;
    const mz = after.z - before.z;
    const len = Math.hypot(mx, mz) || 1;
    const toPlayer = { x: src.view.playerX - after.x, z: src.view.playerZ - after.z };
    const tpLen = Math.hypot(toPlayer.x, toPlayer.z) || 1;
    const dot = (mx / len) * (toPlayer.x / tpLen) + (mz / len) * (toPlayer.z / tpLen);
    expect(dot).toBeGreaterThan(0.8);
    expect(after.facing).toBeGreaterThanOrEqual(0);
    expect(after.facing).toBeLessThanOrEqual(7);
  });

  it("Spawntick des ersten Bosses == bossSpawnSchedule (echter Director, tick-genau)", () => {
    const src = createSimBindSource();
    const schedule = bossSpawnSchedule();
    expect(schedule).toEqual([300, 600, 900, 1200, 1500, 1800]);
    let spawnTick = -1;
    for (let t = 1; t <= schedule[0] * 60 + 5; t++) {
      src.stepTick();
      if (src.bossAliveCount() > 0 && spawnTick < 0) spawnTick = t;
    }
    // 300 s bei 60 Hz → exakt Tick 18000 (Boss 0, moor_queen)
    expect(spawnTick).toBe(schedule[0] * 60);
    expect(src.bossSlot(0).bossId).toBe("moor_queen");
    expect(src.bossSlot(0).hpRatio).toBe(1);
  });
});

describe("K4 Despawn/Tod: sauber, deterministisch, keine Leichen", () => {
  it("hurtBoss: hpRatio sinkt exakt, Tod → alive 0 + PARK_M, kein Geister-Respawn", () => {
    const src = createSimBindSource();
    src.debugSpawnBoss(2);
    src.stepTick();
    src.hurtBoss(2, BOSSES[2].hp * 0.25);
    expect(src.bossSlot(2).hpRatio).toBeCloseTo(0.75, 12);
    src.hurtBoss(2, BOSSES[2].hp);
    expect(src.bossSlot(2).alive).toBe(false);
    expect(src.bossSlot(2).hpRatio).toBe(0);
    expect(src.bossView.x[2]).toBe(PARK_M);
    expect(src.bossView.z[2]).toBe(PARK_M);
    expect(src.bossAliveCount()).toBe(0);
    // 60 Ticks später weiterhin geparkt (kein Respawn, Flag bleibt gesetzt)
    for (let i = 0; i < 60; i++) src.stepTick();
    expect(src.bossView.alive[2]).toBe(0);
    expect(src.bossView.x[2]).toBe(PARK_M);
  });

  it("Layer-Bindung: Spawn rendert, Tod blendet Mesh + Schatten aus (keine Leichen)", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    const lantern = new THREE.Vector3(0, 1, 0);
    src.debugSpawnBoss(0); // moor_queen (Bridge: 1 Entry)
    src.stepTick();
    // K448: waehrend des Auftritts ist der Boss unverwundbar; fuer den
    // Todestest den Auftritt beenden (die Tod-in-Stufen-Pruefung ist K448).
    const p = src as unknown as { bossState: Array<{ emergeTimer?: number } | null> };
    if (p.bossState[0]) p.bossState[0]!.emergeTimer = 0;
    src.stepTick();
    expect(layer.syncMirror(src.bossView, lantern, src.tick.value)).toBe(1);
    expect(layer.visibleCount).toBe(1);
    const entry = layer.entries.find((e) => e.boss === "moor_queen")!;
    // Boden-Anker: Mesh-Fußpunkt auf Geländehöhe an der Mirror-Position
    expect(entry.mesh.position.x).toBeCloseTo(src.bossView.x[0], 5);
    expect(entry.mesh.position.z).toBeCloseTo(src.bossView.z[0], 5);
    expect(entry.mesh.position.y).toBe(heightNearest(entry.mesh.position.x, entry.mesh.position.z));
    // Tod → Despawn (Bestandsvertrag des v1-Billboard-Fallbacks): Mesh
    // unsichtbar, Schatten-Skala 0. Die 2,0-s-Todstufen der 3D-Figur sind
    // K448 und werden in tests/animation-k448-boss.test.ts geprueft.
    src.hurtBoss(0, BOSSES[0].hp);
    expect(layer.syncMirror(src.bossView, lantern, src.tick.value)).toBe(0);
    expect(layer.visibleCount).toBe(0);
    expect(entry.mesh.visible).toBe(false);
    const m4 = new THREE.Matrix4();
    layer.shadows.getMatrixAt(entry.shadowIndex, m4);
    expect(m4.elements[0]).toBe(0); // Schatten-Skala x == 0
  });

  it("Frame-Zyklus tick-gebunden: forge-Bosse wählen Richtung aus facing, Frame aus Tick", () => {
    const src = createSimBindSource();
    const layer = makeLayer();
    const lantern = new THREE.Vector3();
    src.debugSpawnBoss(1); // bone_lord (Forge: 8 Richtungen × 8 Frames)
    for (let i = 0; i < BOSS_FRAME_TICKS * 2; i++) src.stepTick();
    const view = src.bossView as BossMirrorView;
    layer.syncMirror(view, lantern, src.tick.value);
    const entry = layer.entries.find((e) => e.boss === "bone_lord")!;
    const m = entry.set.manifest;
    const dir = view.facing[1];
    const frame = Math.floor(src.tick.value / BOSS_FRAME_TICKS) % m.framesPerDir;
    const u = entry.mat.uniforms.uUvBase.value as THREE.Vector2;
    expect(u.x).toBeCloseTo(frame / m.cols, 10);
    expect(u.y).toBeCloseTo(dir / m.rows, 10);
  });

  it("Determinismus bei fixem Seed: advance() == stepTick() inkl. Boss-Tod (bitgleich)", () => {
    const viaRenderer = createSimBindSource();
    const simAlone = createSimBindSource();
    const step = (s: SimBindSource): void => {
      s.stepTick();
      if (s.tick.value === 10) s.debugSpawnBoss(0);
      if (s.tick.value === 50) s.hurtBoss(0, BOSSES[0].hp); // Tod im Vergleichszeitraum
    };
    for (let i = 0; i < 120; i++) {
      step(viaRenderer);
      step(simAlone);
    }
    const a = viaRenderer.bossView;
    const b = simAlone.bossView;
    expect(a.count).toBe(b.count);
    for (let i = 0; i < BOSS_COUNT; i++) {
      expect(a.x[i]).toBe(b.x[i]);
      expect(a.z[i]).toBe(b.z[i]);
      expect(a.hpRatio[i]).toBe(b.hpRatio[i]);
      expect(a.facing[i]).toBe(b.facing[i]);
      expect(a.alive[i]).toBe(b.alive[i]);
    }
    expect(SIM_BIND_SEED).toBe(90210);
  });

  it("Boss-Spawns verbrauchen kein Wellen-RNG: Enemy-Verlauf bleibt bitgleich", () => {
    const withBoss = createSimBindSource();
    const ohne = createSimBindSource();
    withBoss.debugSpawnBoss(0);
    for (let i = 0; i < 300; i++) {
      withBoss.stepTick();
      ohne.stepTick();
    }
    expect(withBoss.enemyCount()).toBe(ohne.enemyCount());
    for (let i = 0; i < withBoss.enemyCount(); i++) {
      expect(withBoss.simView.enemies.x[i]).toBe(ohne.simView.enemies.x[i]);
      expect(withBoss.simView.enemies.y[i]).toBe(ohne.simView.enemies.y[i]);
    }
  });
});

describe("K5 Abnahme: 6/6 BOSS_IDS über den Mirror, bitgleich gegen Sim-Referenz", () => {
  it("6/6 Boss-IDs über den Mirror sichtbar (Boss 0 echt getaktet, Rest debugSpawnBoss)", () => {
    const src = createSimBindSource();
    // Boss 0 echt: Director-Spawn bei Tick 18000 (300 s)
    for (let t = 0; t < 18000; t++) src.stepTick();
    expect(src.bossSlot(0).alive).toBe(true);
    // Bosse 1..5 deterministisch (wie debugSpawnBoss in v1 Run)
    for (let i = 1; i < BOSS_COUNT; i++) src.debugSpawnBoss(i);
    expect(src.bossAliveCount()).toBe(BOSS_COUNT);
    const seen = new Set<string>();
    for (let i = 0; i < BOSS_COUNT; i++) {
      const s = src.bossSlot(i);
      expect(s.alive).toBe(true);
      expect(s.x).not.toBe(PARK_M);
      expect(s.hpRatio).toBe(1);
      seen.add(s.bossId);
    }
    expect([...seen].sort()).toEqual([...BOSS_IDS].sort());
  });

  it("Mirror-Werte bitgleich gegen Sim-Referenz (Renderer-Pfad vs. Sim allein, 6/6 lebendig)", () => {
    const viaRenderer = createSimBindSource();
    const simAlone = createSimBindSource();
    for (let i = 0; i < 600; i++) {
      simAlone.stepTick();
      viaRenderer.advance(SIM_TICK_STEP);
      // Hooks auf BEIDEN Quellen am selben Tick (deterministische Pflichtpfade)
      const t = simAlone.tick.value;
      if (t === 10) {
        for (let j = 0; j < BOSS_COUNT; j++) {
          simAlone.debugSpawnBoss(j);
          viaRenderer.debugSpawnBoss(j);
        }
      }
      if (t === 400) {
        simAlone.hurtBoss(3, BOSSES[3].hp * 0.5);
        viaRenderer.hurtBoss(3, BOSSES[3].hp * 0.5);
      }
    }
    const a = viaRenderer.bossView;
    const b = simAlone.bossView;
    expect(a.count).toBe(b.count);
    for (let i = 0; i < BOSS_COUNT; i++) {
      expect(a.x[i]).toBe(b.x[i]);
      expect(a.z[i]).toBe(b.z[i]);
      expect(a.hpRatio[i]).toBe(b.hpRatio[i]);
      expect(a.facing[i]).toBe(b.facing[i]);
      expect(a.alive[i]).toBe(b.alive[i]);
    }
  });
});

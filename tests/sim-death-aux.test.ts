/**
 * Lane m11-render3d-elite-death-aux (K3): gepinnter Test für das Elite-
 * Kennzeichen am DEATH-Event.
 *
 * Vertrag: DEATH-Events von Elites tragen aux = 1, normale Tode aux = 0
 * (SimEventRing.pushDeath, Lane K2) — die Brücke (SimEventsBridge) leitet
 * das Elite-Bit 1:1 durch, ohne es zu interpretieren. Bestands-Events
 * (SPAWN/HIT/CHEST/BOSS/LEVEL_UP und DEATH ohne Elite) bleiben bitgleich.
 *
 * Die SoA-Views sind strukturelle Fakes (Konvention
 * tests/render3d-sim-events-bridge.test.ts).
 */

import { describe, expect, it } from "vitest";

import { ENEMY_FLAGS } from "../src/sim/state";
import { SIM_EVENT, SimEventRing } from "../src/sim/events";
import type { EnemyCoreArrays } from "../src/sim/view";
import { SimEventsBridge } from "../src/render3d/simEventsBridge";

// Quelldatei als Rohtext (Konvention tests/render3d-sim-events-bridge.test.ts):
// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const rawFiles = import.meta.glob("../src/render3d/simEventsBridge.ts", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;
const BRIDGE_SRC = Object.values(rawFiles)[0] ?? "";

// ── Struktureller SoA-Fake (EnemyCoreArrays-Vertrag) ────────────────────────

const CAP = 8;

function makeSoa(): EnemyCoreArrays & { count: number } {
  return {
    capacity: CAP,
    x: new Float64Array(CAP),
    y: new Float64Array(CAP),
    vx: new Float64Array(CAP),
    vy: new Float64Array(CAP),
    hp: new Float64Array(CAP),
    type: new Int32Array(CAP),
    frame: new Int32Array(CAP),
    facing: new Int8Array(CAP),
    flags: new Uint8Array(CAP),
    count: 0,
  };
}

function drainAll(ring: SimEventRing): { kind: number; tick: number; index: number; x: number; y: number; aux: number }[] {
  const out: { kind: number; tick: number; index: number; x: number; y: number; aux: number }[] = [];
  ring.drain({ onSimEvent(e) {
    out.push({ kind: e.kind, tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux });
  } });
  return out;
}

// ── Ring-Ebene (K2-Vertrag) ─────────────────────────────────────────────────

describe("SimEventRing.pushDeath – Elite-aux (K2)", () => {
  it("Elite-Tod trägt aux = 1", () => {
    const ring = new SimEventRing(4);
    ring.pushDeath(7, 3, 100, 200, true);
    const events = drainAll(ring);
    expect(events).toHaveLength(1);
    expect(events[0].kind).toBe(SIM_EVENT.DEATH);
    expect(events[0].aux).toBe(1);
    expect(events[0].index).toBe(3);
    expect(events[0].tick).toBe(7);
    expect(events[0].x).toBe(100);
    expect(events[0].y).toBe(200);
  });

  it("Normal-Tod trägt aux = 0 (bitgleich zum Vorher-Stand)", () => {
    const ring = new SimEventRing(4);
    ring.pushDeath(7, 3, 100, 200);
    const events = drainAll(ring);
    expect(events).toHaveLength(1);
    expect(events[0].kind).toBe(SIM_EVENT.DEATH);
    expect(events[0].aux).toBe(0);
  });

  it("Bestands-Events bleiben bitgleich (aux-Felder unverändert)", () => {
    const ring = new SimEventRing(16);
    ring.pushSpawn(1, 0, 10, 20, false);
    ring.pushSpawn(1, 1, 30, 40, true);
    ring.pushHit(2, 0, 10, 20, 7);
    ring.pushChest(3, 50, 60);
    ring.pushBoss(4, 2, 70, 80);
    ring.pushLevelUp(5, 9);
    ring.pushDeath(6, 1, 30, 40, true);
    ring.pushDeath(6, 0, 10, 20);
    const events = drainAll(ring);
    expect(events.map((e) => [e.kind, e.aux])).toEqual([
      [SIM_EVENT.SPAWN, 0],
      [SIM_EVENT.SPAWN, 1],
      [SIM_EVENT.HIT, 7],
      [SIM_EVENT.CHEST, 0],
      [SIM_EVENT.BOSS, 0],
      [SIM_EVENT.LEVEL_UP, 9],
      [SIM_EVENT.DEATH, 1],
      [SIM_EVENT.DEATH, 0],
    ]);
  });
});

// ── Bridge-Ebene (K3-Passthrough) ───────────────────────────────────────────

describe("SimEventsBridge – DEATH-Passthrough des Elite-Bits (K3)", () => {
  it("Elite-Slot: DEATH trägt aux = 1; Normal-Slot: aux = 0", () => {
    const soa = makeSoa();
    const bridge = new SimEventsBridge(soa);
    // Baseline: leer.
    expect(bridge.observeTick(0)).toBe(0);
    // Tick 1: Slot 0 = Elite, Slot 1 = Normal.
    soa.count = 2;
    soa.flags[0] = ENEMY_FLAGS.alive | ENEMY_FLAGS.elite;
    soa.flags[1] = ENEMY_FLAGS.alive;
    soa.x[0] = 100; soa.y[0] = 110;
    soa.x[1] = 200; soa.y[1] = 210;
    expect(bridge.observeTick(1)).toBe(2);
    // Tick 2: beide tot (Flags des toten Slots: alive gelöscht — Elite-Bit
    // bleibt in realen Sim-Quellen stehen, der Snapshot hängt aber NICHT
    // davon ab: wir nullen das Flag-Byte komplett, der schlimmste Fall).
    soa.flags[0] = 0;
    soa.flags[1] = 0;
    expect(bridge.observeTick(2)).toBe(2);

    const deaths = drainAll(bridge.ring).filter((e) => e.kind === SIM_EVENT.DEATH);
    expect(deaths).toHaveLength(2);
    expect(deaths[0]).toMatchObject({ kind: SIM_EVENT.DEATH, index: 0, aux: 1, tick: 2, x: 100, y: 110 });
    expect(deaths[1]).toMatchObject({ kind: SIM_EVENT.DEATH, index: 1, aux: 0, tick: 2, x: 200, y: 210 });
  });

  it("Determinismus: gleiche SoA-Folge → bitgleiche Ereignisfolge", () => {
    const run = (): ReturnType<typeof drainAll> => {
      const soa = makeSoa();
      const bridge = new SimEventsBridge(soa);
      bridge.observeTick(0);
      soa.count = 1;
      soa.flags[0] = ENEMY_FLAGS.alive | ENEMY_FLAGS.elite;
      soa.x[0] = 42; soa.y[0] = 43;
      bridge.observeTick(1);
      soa.flags[0] = 0;
      bridge.observeTick(2);
      return drainAll(bridge.ring);
    };
    const a = run();
    expect(a).toEqual(run());
    expect(a[0]).toMatchObject({ kind: SIM_EVENT.SPAWN, aux: 1 }); // SPAWN = Elite
    expect(a[1]).toMatchObject({ kind: SIM_EVENT.DEATH, aux: 1 }); // DEATH = Elite
  });

  it("Import-Guard: die Brücke importiert nie phaser/three", () => {
    expect(/from\s+["'](phaser|three)["']/.test(BRIDGE_SRC)).toBe(false);
  });
});

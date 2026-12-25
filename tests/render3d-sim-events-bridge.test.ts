/**
 * Lane m11-render3d-sim-events-bridge (K4): Tests für die SimEventsBridge
 * (src/render3d/simEventsBridge.ts) — Produzenten-Seite des S2-Ereignisvertrags
 * für den 3D-Entry.
 *
 * Abdeckung:
 * - D1  Baseline: Anfangsbestand emittiert KEINE Spawn-Events (Anschluss an
 *       laufende Sim).
 * - D2  SPAWN: neuer aktiver Slot → Event mit Slot-Index, Position, aux =
 *       Elite-Markierung (ENEMY_FLAGS.elite).
 * - D3  DEATH: aktiv → inaktiv → Event mit der letzten AKTIVEN Position
 *       (Snapshot, nicht der Stale-Stand des toten Slots).
 * - D4  Spawn + Tod im selben Tick (verschiedene Slots) → beide Events mit
 *       identischem Tick-Stempel in stabiler Reihenfolge.
 * - D5  Tick-Stempel = übergebener SIM-Tick (keine Wanduhr).
 * - D6  Determinismus: gleiche SoA-Folge → bitgleiche Ereignisfolge.
 * - D7  Ring-Überlauf: Kapazität 3, 5 Ereignisse in einem Tick →
 *       dropped++ (Messsignal), Ring behält die aktuellsten.
 * - D8  Drain-Vertrag: Ring-`pushed` bleibt über den Drain konstant
 *       (die Brücke pusht nie während des Drains).
 * - D9  Import-Guard: die Brücke importiert nie phaser/three.
 *
 * Die SoA-Views sind strukturelle Fakes (zulässig laut Vertrag-Kommentar in
 * src/sim/view.ts: „ein struktureller Test-Fake bleibt zulässig, da der
 * Vertrag nur die gelesenen Felder kennt“).
 */

import { describe, expect, it } from "vitest";

import { ENEMY_FLAGS } from "../src/sim/state";
import { SIM_EVENT, SimEventRing, type SimEvent } from "../src/sim/events";
import type { EnemyCoreArrays } from "../src/sim/view";
import { SimEventsBridge } from "../src/render3d/simEventsBridge";

// Quelldatei als Rohtext (keine Node-FS-Types nötig, Konvention
// tests/sim-render-guard.test.ts):
// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const rawFiles = import.meta.glob("../src/render3d/simEventsBridge.ts", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;
const BRIDGE_SRC = Object.values(rawFiles)[0] ?? "";

// ── Struktureller SoA-Fake (EnemyCoreArrays-Vertrag) ────────────────────────

const CAP = 16;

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

/** Slot i aktiv/inaktiv setzen (Adapter-Semantik: flags + count). */
function setActive(soa: EnemyCoreArrays & { count: number }, i: number, active: boolean, x = 0, y = 0, elite = false): void {
  soa.flags[i] = active ? ENEMY_FLAGS.alive | (elite ? ENEMY_FLAGS.elite : 0) : 0;
  soa.x[i] = x;
  soa.y[i] = y;
  if (active && i + 1 > soa.count) soa.count = i + 1;
}

/** Ereignisfolge als kompakte Tuples [kind, tick, index, x, y, aux] sammeln. */
function record(bridge: SimEventsBridge): Array<[number, number, number, number, number, number]> {
  const out: Array<[number, number, number, number, number, number]> = [];
  const handler = { onSimEvent(ev: Readonly<SimEvent>) { out.push([ev.kind, ev.tick, ev.index, ev.x, ev.y, ev.aux]); } };
  bridge.drain(handler);
  return out;
}

// ── D1–D8 ───────────────────────────────────────────────────────────────────

describe("SimEventsBridge (m11-render3d-sim-events-bridge)", () => {
  it("D1: Baseline — Anfangsbestand emittiert keine Spawn-Events", () => {
    const soa = makeSoa();
    setActive(soa, 0, true, 10, 20);
    setActive(soa, 3, true, 30, 40);
    const bridge = new SimEventsBridge(soa);
    expect(bridge.observeTick(1)).toBe(0);
    expect(record(bridge)).toEqual([]);
  });

  it("D2: SPAWN — neuer aktiver Slot, aux = Elite-Flag, Position aus der SoA", () => {
    const soa = makeSoa();
    const bridge = new SimEventsBridge(soa);
    bridge.observeTick(1); // Baseline (leer)
    setActive(soa, 5, true, 100, 200);
    setActive(soa, 6, true, 300, 400, true); // Elite
    expect(bridge.observeTick(2)).toBe(2);
    expect(record(bridge)).toEqual([
      [SIM_EVENT.SPAWN, 2, 5, 100, 200, 0],
      [SIM_EVENT.SPAWN, 2, 6, 300, 400, 1],
    ]);
  });

  it("D3: DEATH — aktiv→inaktiv mit der letzten AKTIVEN Position (Snapshot)", () => {
    const soa = makeSoa();
    setActive(soa, 2, true, 50, 60);
    const bridge = new SimEventsBridge(soa);
    bridge.observeTick(1);
    // Stirbt: Slot wird inaktiv; der Adapter könnte die Position bereits
    // geparkt haben — die Brücke muss die letzte aktive Position liefern.
    setActive(soa, 2, false, -9999, -9999);
    expect(bridge.observeTick(2)).toBe(1);
    expect(record(bridge)).toEqual([[SIM_EVENT.DEATH, 2, 2, 50, 60, 0]]);
  });

  it("D4: Spawn + Tod im selben Tick (verschiedene Slots), stabile Reihenfolge", () => {
    const soa = makeSoa();
    setActive(soa, 1, true, 10, 10);
    const bridge = new SimEventsBridge(soa);
    bridge.observeTick(1);
    // Im selben Tick: Slot 1 stirbt, Slot 4 spawnt.
    setActive(soa, 1, false);
    setActive(soa, 4, true, 40, 44);
    expect(bridge.observeTick(2)).toBe(2);
    expect(record(bridge)).toEqual([
      [SIM_EVENT.DEATH, 2, 1, 10, 10, 0],
      [SIM_EVENT.SPAWN, 2, 4, 40, 44, 0],
    ]);
  });

  it("D5: Tick-Stempel = übergebener SIM-Tick (keine Wanduhr)", () => {
    const soa = makeSoa();
    const bridge = new SimEventsBridge(soa);
    bridge.observeTick(777); // Baseline
    setActive(soa, 0, true, 1, 2);
    bridge.observeTick(999);
    const evs = record(bridge);
    expect(evs).toHaveLength(1);
    expect(evs[0][1]).toBe(999);
    // markBaseline setzt die Referenz neu — Anschluss an laufende Sim.
    setActive(soa, 9, true, 5, 6);
    bridge.markBaseline();
    expect(bridge.observeTick(1000)).toBe(0);
    expect(record(bridge)).toEqual([]);
  });

  it("D6: Determinismus — gleiche SoA-Folge → bitgleiche Ereignisfolge", () => {
    const run = () => {
      const soa = makeSoa();
      const bridge = new SimEventsBridge(soa);
      bridge.observeTick(1); // Baseline (leer)
      const steps: Array<(s: typeof soa) => void> = [
        (s) => { setActive(s, 0, true, 1, 1); setActive(s, 1, true, 2, 2, true); },
        (s) => setActive(s, 0, false),
        (s) => setActive(s, 3, true, 7, 8),
        (s) => { setActive(s, 1, false); setActive(s, 3, false); },
      ];
      let t = 1;
      for (const step of steps) {
        step(soa);
        t++;
        bridge.observeTick(t);
      }
      return record(bridge);
    };
    const a = run();
    const b = run();
    expect(a).toEqual(b);
    expect(a).toEqual([
      [SIM_EVENT.SPAWN, 2, 0, 1, 1, 0],
      [SIM_EVENT.SPAWN, 2, 1, 2, 2, 1],
      [SIM_EVENT.DEATH, 3, 0, 1, 1, 0],
      [SIM_EVENT.SPAWN, 4, 3, 7, 8, 0],
      // K3 (m11-render3d-elite-death-aux): Elite-Tode tragen jetzt aux = 1
      // (Slot 1 wurde als Elite gespawnt); der Passthrough ist bitgleich
      // deterministisch.
      [SIM_EVENT.DEATH, 5, 1, 2, 2, 1],
      [SIM_EVENT.DEATH, 5, 3, 7, 8, 0],
    ]);
  });

  it("D7: Ring-Überlauf — dropped++ als Messsignal, Ring behält die aktuellsten", () => {
    const soa = makeSoa();
    const ring = new SimEventRing(3);
    const bridge = new SimEventsBridge(soa, ring);
    bridge.observeTick(1); // Baseline (leer)
    for (let i = 0; i < 5; i++) setActive(soa, i, true, i, i, i % 2 === 1);
    expect(bridge.observeTick(2)).toBe(5); // 5 SPAWN in einen Ring der Kapazität 3
    expect(ring.pushed).toBe(5);
    expect(ring.dropped).toBe(2);
    expect(ring.count).toBe(3);
    // oldest→newest-Vertrag: die drei aktuellsten Events sind drain-fertig.
    const evs = record(bridge);
    expect(evs.map((e) => e[2])).toEqual([2, 3, 4]);
    // Messzähler der Brücke (K2) bleibt stehen — kein Stillstand.
    expect(bridge.dropped).toBe(2);
  });

  it("D8: Drain-Vertrag — Ring-pushed bleibt über den Drain konstant", () => {
    const soa = makeSoa();
    const bridge = new SimEventsBridge(soa);
    bridge.observeTick(1);
    setActive(soa, 0, true, 1, 1);
    setActive(soa, 1, true, 2, 2);
    bridge.observeTick(2);
    const pushedBefore = bridge.ring.pushed;
    const countBefore = bridge.ring.count;
    bridge.drain({ onSimEvent() { /* Consumer pusht nie (Vertrag) */ } });
    expect(bridge.ring.pushed).toBe(pushedBefore);
    expect(bridge.ring.count).toBe(0);
    expect(countBefore).toBe(2);
  });

  it("D9: Import-Guard — simEventsBridge.ts importiert nie phaser/three", () => {
    const src = BRIDGE_SRC;
    const importRe = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?[^;'"]*?from\s+["']([^"']+)["']/g;
    const dynamicRe = /import\s*\(\s*["']([^"']+)["']\s*\)/g;
    const taint = (spec: string) => spec === "phaser" || spec === "three" || spec.startsWith("phaser/") || spec.startsWith("three/");
    const specs: string[] = [];
    for (const m of src.matchAll(importRe)) specs.push(m[1]);
    for (const m of src.matchAll(dynamicRe)) specs.push(m[1]);
    expect(specs.length).toBeGreaterThan(0);
    expect(specs.filter(taint)).toEqual([]);
    expect(specs.every((s) => s.startsWith("../sim/"))).toBe(true);
  });
});

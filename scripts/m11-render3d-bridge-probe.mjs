#!/usr/bin/env node
/**
 * Lane m11-render3d-sim-events-bridge (K3): Probe für die SimEventsBridge
 * (src/render3d/simEventsBridge.ts) — Produzenten-Seite des S2-Ereignisvertrags.
 *
 * Ablauf (headless, Vite-SSR — Muster scripts/m11-data-freeze.mjs; KEINE
 * FPS/Echtzeit-Messung → kein flock):
 *
 * 1. Fährt die SoA-Sim-Quelle des 3D-Entry an: `createSimBindSource()`
 *    (src/render3d/simSource.ts wird NUR importiert/instanziiert — die Datei
 *    bleibt unangetastet, genau wie src/render3d/mockSim.ts). Hinweis: die
 *    mockSim-SoA (Float32-Orbit-Mock) trägt KEINE Liveness-Flags (alive/elite)
 *    und kann daher keinen Spawn/Tod-Delta-Trieb füttern; die SoA-tragende
 *    "Mock-Sim" des Renderers ist die SimBindSource — sie liefert
 *    `simView.enemies` (EnemyCoreArrays) + `tickNow()` + `enemyCount()`.
 * 2. Spielt 900 feste Ticks (SIM_EVENTS_TICK_HZ = 60 → 15 s Sim-Zeit) über
 *    `stepTick()` und schaltet je Tick die Brücke: `observeTick(tickNow())`,
 *    dann `ring.drain(...)` (Vertrag: drain nach dem Tick).
 * 3. Vergleicht die Ereignisliste gegen die erwartete Spawn/Tod-Folge:
 *    Ground Truth sind die aliveCount-Deltas der Quelle je Tick
 *    (`enemyCount()` — SPAWN soll exakt an den Ticks liegen, an denen die
 *    lebende Gegnerzahl steigt; DEATH an den, an denen sie fällt).
 * 4. Misst JS-Zeit (performance.now) für den Tick-Loop und die Brücke.
 * 5. Schreibt JSON nach ~/games/.evidence/m11-render3d-sim-events-bridge/
 *    (Belege außerhalb des Repos, Dom 27.11.).
 */

import { createServer } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const TICKS = 3600; // 60 s Sim-Zeit beim Vertragstakt 60 Hz
const EVIDENCE_DIR = join(homedir(), "games", ".evidence", "m11-render3d-sim-events-bridge");
const OUT_JSON = join(EVIDENCE_DIR, "bridge-probe.json");

async function main() {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const { createSimBindSource } = await server.ssrLoadModule("/src/render3d/simSource.ts");
    const { SimEventsBridge } = await server.ssrLoadModule("/src/render3d/simEventsBridge.ts");
    const { SIM_EVENTS_TICK_HZ } = await server.ssrLoadModule("/src/sim/events.ts");

    // ── Lauf 1: vertragsgemäßer Anschluss (Seed aus der Quelle) ────────────
    const source = createSimBindSource();
    const bridge = new SimEventsBridge(source.simView.enemies);

    const events = [];
    const collector = {
      onSimEvent(ev) {
        events.push({ kind: ev.kind, tick: ev.tick, index: ev.index, x: ev.x, y: ev.y, aux: ev.aux });
      },
    };

    // Ground Truth je Tick: lebende Gegnerzahl NACH dem Schritt.
    const alivePerTick = new Array(TICKS + 1).fill(0);

    const tLoop0 = performance.now();
    let tBridge = 0;
    for (let t = 1; t <= TICKS; t++) {
      source.stepTick(); // genau EIN fester Tick (Determinismus-Zugriff)
      const t0 = performance.now();
      bridge.observeTick(source.tickNow());
      tBridge += performance.now() - t0;
      bridge.ring.drain(collector);
      alivePerTick[t] = source.enemyCount();
    }
    const loopMs = performance.now() - tLoop0;

    // ── Erwartete Spawn/Tod-Folge aus aliveCount-Deltas ────────────────────
    // Baseline: alivePerTick[0] = Bestand vor dem ersten Tick (0 — die Quelle
    // startet leer). Delta je Tick t = alive[t] - alive[t-1].
    const expectedSpawnsPerTick = new Map();
    const expectedDeathsPerTick = new Map();
    for (let t = 1; t <= TICKS; t++) {
      const d = alivePerTick[t] - alivePerTick[t - 1];
      if (d > 0) expectedSpawnsPerTick.set(t, d);
      if (d < 0) expectedDeathsPerTick.set(t, -d);
    }
    const actualSpawnsPerTick = new Map();
    const actualDeathsPerTick = new Map();
    for (const ev of events) {
      const map = ev.kind === 0 /* SIM_EVENT.SPAWN */ ? actualSpawnsPerTick : ev.kind === 1 /* SIM_EVENT.DEATH */ ? actualDeathsPerTick : null;
      if (!map) continue;
      map.set(ev.tick, (map.get(ev.tick) ?? 0) + 1);
    }
    const mapMismatch = (a, b) => {
      const keys = new Set([...a.keys(), ...b.keys()]);
      const diffs = [];
      for (const k of keys) if ((a.get(k) ?? 0) !== (b.get(k) ?? 0)) diffs.push({ tick: k, expected: b.get(k) ?? 0, actual: a.get(k) ?? 0 });
      return diffs;
    };
    const spawnMismatches = mapMismatch(actualSpawnsPerTick, expectedSpawnsPerTick);
    const deathMismatches = mapMismatch(actualDeathsPerTick, expectedDeathsPerTick);
    const tickOrderOk = events.every((ev, i) => i === 0 || events[i - 1].tick <= ev.tick);

    // ── Lauf 2: Determinismus — gleicher Seed → gleiche Ereignisfolge ──────
    const source2 = createSimBindSource();
    const bridge2 = new SimEventsBridge(source2.simView.enemies);
    const events2 = [];
    const collector2 = { onSimEvent(ev) { events2.push({ kind: ev.kind, tick: ev.tick, index: ev.index, aux: ev.aux }); } };
    for (let t = 1; t <= TICKS; t++) {
      source2.stepTick();
      bridge2.observeTick(source2.tickNow());
      bridge2.ring.drain(collector2);
    }
    const sig = (list) => list.map((e) => `${e.kind}:${e.tick}:${e.index}:${e.aux}`).join("|");
    const deterministic = sig(events) === sig(events2) && events.length > 0;

    const result = {
      schema: "m11-render3d-sim-events-bridge/probe/v1",
      contract: { SIM_EVENTS_TICK_HZ, ticks: TICKS, simSeconds: TICKS / SIM_EVENTS_TICK_HZ },
      source: { kind: source.kind, label: source.label, enemyCapacity: source.simView.enemies.capacity },
      events: {
        total: events.length,
        spawns: events.filter((e) => e.kind === 0).length,
        deaths: events.filter((e) => e.kind === 1).length,
        first: events.slice(0, 8),
        last: events.slice(-8),
        tickOrderMonotonic: tickOrderOk,
      },
      expectedVsActual: {
        spawnTicks: expectedSpawnsPerTick.size,
        spawnMismatches,
        deathTicks: expectedDeathsPerTick.size,
        deathMismatches,
        spawnTotalExpected: [...expectedSpawnsPerTick.values()].reduce((a, b) => a + b, 0),
        deathTotalExpected: [...expectedDeathsPerTick.values()].reduce((a, b) => a + b, 0),
      },
      accounting: { pushed: bridge.pushed, dropped: bridge.dropped, lastTick: bridge.lastTick, ringCapacity: bridge.ring.capacity },
      timingJs: { loopMs: +loopMs.toFixed(2), bridgeMs: +tBridge.toFixed(2), msPerTick: +(loopMs / TICKS).toFixed(4), bridgeMsPerTick: +(tBridge / TICKS).toFixed(4) },
      determinism: { sameSeedSameSequence: deterministic },
      pass: spawnMismatches.length === 0 && deathMismatches.length === 0 && tickOrderOk && deterministic && bridge.dropped === 0,
    };

    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(OUT_JSON, JSON.stringify(result, null, 2) + "\n");
    console.log(JSON.stringify({
      pass: result.pass,
      events: result.events.total,
      spawns: result.events.spawns,
      deaths: result.events.deaths,
      spawnMismatches: spawnMismatches.length,
      deathMismatches: deathMismatches.length,
      dropped: result.accounting.dropped,
      deterministic: result.determinism.sameSeedSameSequence,
      msPerTick: result.timingJs.msPerTick,
      out: OUT_JSON,
    }, null, 2));
    if (!result.pass) process.exitCode = 1;
  } finally {
    await server.close();
  }
}

main().catch((err) => { console.error(err); process.exitCode = 1; });

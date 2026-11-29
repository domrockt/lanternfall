#!/usr/bin/env node
// Lane m11-render3d-elite-death-aux (K4): Probe für das Elite-Kennzeichen am
// DEATH-Event.
//
// Was passiert:
//   1. Die ECHTEN Klassen (SimEventRing aus src/sim/events.ts,
//      SimEventsBridge aus src/render3d/simEventsBridge.ts) werden mit
//      rolldown (im Repo via vite 8 vorhanden) zu einem ESM-Bundle nach
//      ~/tmp/m11-render3d-elite-death-aux/ gebündelt (Temp-Regel: kein
//      Hilfsordner im Worktree) und importiert.
//   2. Synthetischer SoA-Lauf (struktureller Fake, Konvention
//      tests/render3d-sim-events-bridge.test.ts): Baseline-Tick, Spawn-Tick
//      (Slot 0 = Elite, Slot 1 = Normal), Tod-Tick.
//   3. Die ROHEN DEATH-Events werden ausgegeben und geprüft:
//      Elite-DEATH aux = 1, Normal-DEATH aux = 0.
//
// rc=0-Kriterium: Prüfung bestanden. rc=1 bei Abweichung.
//
//   node scripts/m11-death-aux-probe.mjs

import { mkdirSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(os.homedir(), "tmp", "m11-render3d-elite-death-aux");
const bundle = resolve(outDir, "death-aux-probe-bundle");

// 1) Bündeln (rolldown liegt via vite in node_modules): drei Entrypoints
//    (Bridge + Vertrag + Flags), damit die Konstanten aus dem Bundle kommen
//    und kein roher .ts-Import nötig ist.
rmSync(bundle, { force: true, recursive: true });
mkdirSync(outDir, { recursive: true });
const { rolldown } = await import(pathToFileURL(resolve(repo, "node_modules/rolldown/dist/index.mjs")));
const rb = await rolldown({
  input: {
    bridge: resolve(repo, "src/render3d/simEventsBridge.ts"),
    events: resolve(repo, "src/sim/events.ts"),
    state: resolve(repo, "src/sim/state.ts"),
  },
});
await rb.write({ dir: bundle, format: "esm", entryFileNames: "[name].mjs", chunkFileNames: "chunk-[hash].mjs" });
const { SimEventsBridge } = await import(pathToFileURL(resolve(bundle, "bridge.mjs")));
const { SIM_EVENT } = await import(pathToFileURL(resolve(bundle, "events.mjs")));
const { ENEMY_FLAGS } = await import(pathToFileURL(resolve(bundle, "state.mjs")));

// Struktureller SoA-Fake (EnemyCoreArrays-Vertrag).
const CAP = 8;
function makeSoa() {
  return {
    capacity: CAP,
    x: new Float64Array(CAP), y: new Float64Array(CAP),
    vx: new Float64Array(CAP), vy: new Float64Array(CAP),
    hp: new Float64Array(CAP),
    type: new Int32Array(CAP), frame: new Int32Array(CAP),
    facing: new Int8Array(CAP), flags: new Uint8Array(CAP),
    count: 0,
  };
}
function setActive(soa, i, active, x = 0, y = 0, elite = false) {
  soa.flags[i] = active ? ENEMY_FLAGS.alive | (elite ? ENEMY_FLAGS.elite : 0) : 0;
  soa.x[i] = x; soa.y[i] = y;
  if (active && i + 1 > soa.count) soa.count = i + 1;
}

// 2) Sim-Lauf: Baseline → Spawn (Elite + Normal) → Tod beider.
const soa = makeSoa();
const bridge = new SimEventsBridge(soa);
const raw = [];
bridge.ring.drain({ onSimEvent(e) { raw.push({ ...e }); } }); // leer

bridge.observeTick(0); // Baseline (leer)
setActive(soa, 0, true, 100, 110, true); // Slot 0 = ELITE
setActive(soa, 1, true, 200, 210, false); // Slot 1 = Normal
const spawned = bridge.observeTick(1);
setActive(soa, 0, false); // Elite stirbt (Flag-Byte komplett genullt —
setActive(soa, 1, false); // schlimmster Fall: Snapshot muss tragen)
const died = bridge.observeTick(2);

bridge.ring.drain({ onSimEvent(e) { raw.push({ kind: e.kind, tick: e.tick, index: e.index, x: e.x, y: e.y, aux: e.aux }); } });

// 3) Rohe Ereignisse ausgeben und prüfen.
console.log(`Probe m11-death-aux: spawned=${spawned} died=${died}`);
console.log("Roh-Events (kind, tick, index, x, y, aux):");
for (const e of raw) {
  console.log(`  kind=${e.kind} tick=${e.tick} index=${e.index} x=${e.x} y=${e.y} aux=${e.aux}`);
}

const deaths = raw.filter((e) => e.kind === SIM_EVENT.DEATH);
const eliteDeath = deaths.find((e) => e.index === 0);
const normalDeath = deaths.find((e) => e.index === 1);

let ok = true;
if (spawned !== 2 || died !== 2) { ok = false; console.error("FEHLER: Erwartet 2 Spawns und 2 Tode."); }
if (!eliteDeath || eliteDeath.aux !== 1) { ok = false; console.error("FEHLER: Elite-DEATH (index 0) trägt nicht aux=1."); }
if (!normalDeath || normalDeath.aux !== 0) { ok = false; console.error("FEHLER: Normal-DEATH (index 1) trägt nicht aux=0."); }

if (ok) {
  console.log("PASS: Elite-DEATH aux=1, Normal-DEATH aux=0 (rohe Sim-Events, 1:1-Passthrough).");
  process.exit(0);
}
process.exit(1);

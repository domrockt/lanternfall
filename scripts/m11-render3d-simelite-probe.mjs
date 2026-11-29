#!/usr/bin/env node
/**
 * m11-render3d-simelite-probe.mjs — Lane m11-render3d-simsource-elite (K1/K4).
 *
 * Fährt die echte Sim-Kette (SimBindSource, src/render3d/simSource.ts) über
 * 30 Spielminuten (60 Hz, 3600 Ticks je Minute) und zählt je Minutenrand das
 * SoA-Elite-Flag (ENEMY_FLAGS.elite, src/sim/state.ts) über den echten
 * SimView (`simView.enemies.flags`).
 *
 * Befund-Anlass (requests.md, m11-render3d-elite-rim-3d): spawnAt() setzt
 * `elite: false` hart — die elitePack-Spawns (Minuten 4,10,16,22,28) sind im
 * 3D-Proto unmarkiert. Diese Probe belegt die Elite-Kante VORHER (=0) und
 * NACHHER (>0 je elitePack-Minute mit freiem Pool) — generisch, gleicher
 * Skript-Lauf für beide Stände (--tag before|after).
 *
 * Läuft OHNE Browser und OHNE flock: reine Sim-Logik, keine FPS-/Echtzeit-
 * Messung. TS-Importe über vite ssrLoadModule (kein Dom-Browser nötig,
 * simSource.ts ist renderer-frei).
 *
 * Aufruf: node scripts/m11-render3d-simelite-probe.mjs [--tag before]
 */
import { createServer } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const REPO = resolve(import.meta.dirname, "..");
const TAG = arg("tag", "before");
const EVIDENCE = resolve(
  arg("out", join(homedir(), `games/.evidence/m11-render3d-simsource-elite/${TAG}.json`)),
);
const TICKS_PER_MINUTE = 3600; // 60 Hz × 60 s
const ELITE_MINUTES = [4, 10, 16, 22, 28]; // isEliteMinute (logic/scaling.ts)

const log = (m) => console.log(`[m11-render3d-simelite] ${m}`);

const vite = await createServer({
  root: REPO,
  configFile: join(REPO, "vite.config.ts"),
  logLevel: "silent",
  server: { middlewareMode: true },
});

try {
  const src = (await vite.ssrLoadModule("/src/render3d/simSource.ts")).createSimBindSource();
  const { ENEMY_FLAGS, ENEMY_SOA_CAPACITY } = await vite.ssrLoadModule("/src/sim/state.ts");

  const perMinute = [];
  for (let m = 0; m < 30; m++) {
    for (let t = 0; t < TICKS_PER_MINUTE; t++) src.stepTick();
    // Zählen über den ECHTEN SimView-Vertrag (src/sim/view.ts → SoA-Kern):
    // alive/elite direkt aus dem Flag-Bitfeld, enemyCount() aus der Quelle.
    const soa = src.simView.enemies;
    let aliveSoA = 0;
    let elite = 0;
    for (let i = 0; i < soa.count; i++) {
      const f = soa.flags[i];
      if (f & ENEMY_FLAGS.alive) {
        aliveSoA++;
        if (f & ENEMY_FLAGS.elite) elite++;
      }
    }
    perMinute.push({
      // Label = Minute, in der die Sim NACH dem Block steht: die Grenz-Spawns
      // der Minute M passieren am Tick 3600·M (elapsed = M·60 s), der letzte
      // Tick des Blocks m=3 (Tick 14400) gehört also schon zu Minute 4 —
      // die Elite-Kante erscheint damit unter ihrem echten Minuten-Label.
      minute: Math.min(29, Math.floor(src.tick.value / TICKS_PER_MINUTE)),
      tick: src.tick.value,
      aliveSoA,
      elite,
      enemyCount: src.enemyCount(),
    });
    log(`Minute ${String(m).padStart(2)}: alive=${aliveSoA}, elite=${elite}, enemyCount=${src.enemyCount()}`);
  }

  // Spawn-Reihenfolge (unveränderlich: uid/defIndex) + Endpositionen der
  // ersten 8 Slots — golden für die Bitgleichheit im Guard-Test (K3).
  const firstUids = src.entities.slice(0, 8).map((e) => e.uid);
  const firstDefIdx = src.entities.slice(0, 8).map((e) => e.defIndex);
  const firstEndPos = src.entities.slice(0, 8).map((e) => ({ x: e.x, y: e.y }));

  // Elite-Kante je Minutenrand: Zuwachs gegenüber der Vorminute.
  const edges = perMinute.map((s, i) => ({
    minute: s.minute,
    edge: i === 0 ? s.elite : s.elite - perMinute[i - 1].elite,
    elitePack: ELITE_MINUTES.includes(s.minute),
  }));

  const nonEliteEdgesZero = edges.every((e) => (e.elitePack ? true : e.edge === 0));
  const eliteEdges = Object.fromEntries(ELITE_MINUTES.map((m) => [
    String(m),
    (edges.find((e) => e.minute === m) ?? { edge: null }).edge,
  ]));
  const poolCappedAt = perMinute.find((s) => s.aliveSoA >= ENEMY_SOA_CAPACITY)?.minute ?? null;
  const countConsistent = perMinute.every((s) => s.aliveSoA === s.enemyCount);

  const result = {
    script: "scripts/m11-render3d-simelite-probe.mjs",
    tag: TAG,
    at: new Date().toISOString(),
    seed: 90210,
    ticks: src.tick.value,
    capacity: ENEMY_SOA_CAPACITY,
    eliteMinutes: ELITE_MINUTES,
    eliteTotal: perMinute[perMinute.length - 1].elite,
    eliteEdges,
    nonEliteEdgesZero,
    poolCappedAtMinute: poolCappedAt,
    countConsistent,
    golden: { firstUids, firstDefIdx, firstEndPos },
    perMinute,
    pass: nonEliteEdgesZero && countConsistent,
  };
  mkdirSync(resolve(EVIDENCE, ".."), { recursive: true });
  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${EVIDENCE}`);
  log(
    `eliteTotal=${result.eliteTotal}, Kanten=${JSON.stringify(eliteEdges)}, ` +
    `poolCapped ab Minute=${poolCappedAt ?? "-"}, enemyCount konsistent=${countConsistent}`,
  );
  log(result.pass ? "PASS" : "FAIL");
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  console.error(`[m11-render3d-simelite] FAIL: ${e}`);
  process.exitCode = 1;
} finally {
  await vite.close();
}

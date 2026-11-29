#!/usr/bin/env node
/**
 * m11-simsource-clamp-probe.mjs — Lane m11-render3d-simsource-clamp-spawns.
 *
 * Belegt die Render-Quellen-Löcher aus der Vorgänger-Lane m11-sim-kartenrand-
 * kollision ("Außerhalb der Area"): createSimBindSource() spawnt Gegner/Bosse
 * und bewegt Bosse OHNE Klemmung an der Sim-Grenze [10, 4086] px
 * (WORLD_CLAMP_MIN_PX/WORLD_CLAMP_MAX_PX, src/sim/systems-movement.ts).
 *
 * Messaufbau (Phase A, Muster scripts/m11-simsource-humanoid-spawn-probe.mjs):
 * devserver + Playwright, KEIN Render. Die Probe-Seite importiert
 * createSimBindSource() und fast-forwart 30 Sim-Minuten in 60-s-Chunks über
 * stepTick() (deterministisch, keine Realzeit-Fuse). Der Spieler ist an der
 * Clamp-Ecke (4086, 4086) px gepinnt — derselbe Worst Case wie im RED-Beleg
 * der Vorgänger-Lane (Held max 127,69 m, kartenrand-red-probe.json): nur so
 * liegen Ring-Spawns (±380 px) und Boss-Chase JENSEITS der Sim-Grenze. Ohne
 * Pinning bleibt der Bot-Held nahe dem Zentrum → 0/0 wäre kein Beleg. Zwei
 * Zähler:
 *   1. Spawn-Monitor: spawnAt/spawnBossAt werden umgeziegt und zählen JEDE
 *      materialisierte Position außerhalb [10, 4086] px (Spawn-Löcher).
 *   2. Minuten-Sampling: pro Sim-Minute alle lebenden Gegner- und Boss-
 *      Positionen (Bewegungslöcher, Boss-Chase b.x += …), max. OOB-Abstand
 *      zur Grenze.
 * KEINE FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-simsource-clamp-probe.mjs [--minutes 30] [--tag before]
 *     [--out ~/games/.evidence/m11-render3d-simsource-clamp-spawns/clamp-probe-<tag>.json]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const REPO = resolve(import.meta.dirname, "..");
const MINUTES = Number(arg("minutes", "30"));
const TAG = arg("tag", "before");
const OUT = resolve(
  arg(
    "out",
    join(
      homedir(),
      `games/.evidence/m11-render3d-simsource-clamp-spawns/clamp-probe-${TAG}.json`,
    ),
  ),
);
const VITE_PORT = 5360 + Math.floor(Math.random() * 120);
const log = (m) => console.log(`[simsource-clamp-probe] ${m}`);

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

async function waitFor(url, tries, ms) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error(`waitFor: ${url} nicht erreichbar (${tries} Versuche)`);
}

// Phase-A-Seite: SimBindSource + OOB-Monitor, KEIN Render.
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";

const src = createSimBindSource();

// Sim-Grenze (SSOT-Werte als Literale gespiegelt; die Probe darf die SSOT
// NICHT importieren, sonst misst sie den Fix mit sich selbst selbst).
const MIN = 10;
const MAX = 4086;
const oob = (x, y) => x < MIN || x > MAX || y < MIN || y > MAX;

// 1) Spawn-Monitor: JEDE materialisierte OOB-Spawn-Position (Gegner + Boss)
//    ist ein Loch. Zusätzlich gezählt: Calls, deren Rohposition über der
//    Grenze lag (die Clamp-Stelle hat sie materialisiert in-bounds geklemmt).
const spawnOob = { enemies: [], bosses: [] };
const spawnClampedCalls = { enemies: 0, bosses: 0 };
const origSpawnAt = src.spawnAt.bind(src);
src.spawnAt = (id, x, y, elite = false) => {
  const before = src.entities.length;
  if (oob(x, y)) spawnClampedCalls.enemies++;
  const r = origSpawnAt(id, x, y, elite);
  if (src.entities.length > before) {
    const e = src.entities[src.entities.length - 1];
    if (oob(e.x, e.y)) {
      spawnOob.enemies.push({ tick: src.tick.value, id, x: +e.x.toFixed(1), y: +e.y.toFixed(1) });
    }
  }
  return r;
};
const origSpawnBossAt = src.spawnBossAt.bind(src);
src.spawnBossAt = (index) => {
  const had = src.bossState[index] !== null;
  const r = origSpawnBossAt(index);
  if (!had && src.bossState[index]) {
    const b = src.bossState[index];
    if (oob(b.x, b.y)) {
      spawnOob.bosses.push({ tick: src.tick.value, index, x: +b.x.toFixed(1), y: +b.y.toFixed(1) });
    }
  }
  return r;
};

// 2) Minuten-Sampling: lebende Positionen (Bewegung) + max. OOB-Abstand.
function sample() {
  let enemies = 0;
  let enemiesOob = 0;
  let maxEnemyDist = 0;
  for (const e of src.entities) {
    if (!e || !e.alive) continue;
    enemies++;
    if (oob(e.x, e.y)) {
      enemiesOob++;
      maxEnemyDist = Math.max(maxEnemyDist, MIN - e.x, e.x - MAX, MIN - e.y, e.y - MAX);
    }
  }
  let bosses = 0;
  let bossesOob = 0;
  let maxBossDist = 0;
  const bossPos = [];
  for (let i = 0; i < src.bossState.length; i++) {
    const b = src.bossState[i];
    if (!b || !b.alive) continue;
    bosses++;
    bossPos.push({ index: i, x: +b.x.toFixed(1), y: +b.y.toFixed(1), oob: oob(b.x, b.y) });
    if (oob(b.x, b.y)) {
      bossesOob++;
      maxBossDist = Math.max(maxBossDist, MIN - b.x, b.x - MAX, MIN - b.y, b.y - MAX);
    }
  }
  return {
    tick: src.tick.value,
    enemies,
    enemiesOob,
    bosses,
    bossesOob,
    maxEnemyDistPx: +maxEnemyDist.toFixed(1),
    maxBossDistPx: +maxBossDist.toFixed(1),
    bossPos,
  };
}

window.__lf3d = {
  fastForward: (seconds) => {
    for (let i = 0; i < seconds * 60; i++) {
      // Spieler an der Clamp-Ecke pinnen (Worst Case, in-bounds: die Sim
      // clampt den Helden ohnehin) — Ring-Spawns/Boss-Chase laufen dann
      // gegen/über die Grenze, genau wie im Bind-Bot-Lauf der Vorgänger-Lane.
      src.px = MAX;
      src.py = MAX;
      src.stepTick();
    }
    return sample();
  },
  state: () => ({ sample: sample(), spawnOob, spawnClampedCalls }),
};
</script></body></html>`;

const result = {
  script: "scripts/m11-simsource-clamp-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  minutes: MINUTES,
  boundsPx: { min: 10, max: 4086, ssot: "WORLD_CLAMP_MIN_PX/WORLD_CLAMP_MAX_PX (src/sim/systems-movement.ts)" },
  jsErrors: [],
  perMinute: [],
  spawnOob: null,
  pass: false,
};

const server = spawn(
  "npx",
  ["vite", "--port", String(VITE_PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: "ignore" },
);

try {
  await waitFor(`http://127.0.0.1:${VITE_PORT}/`, 120, 500);

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
  });

  // Probe-Seite über den Devserver ausliefern (Module-Imports brauchen die
  // Vite-URL als Basis — Muster m11-simsource-humanoid-spawn-probe.mjs).
  await page.route("**/probe.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
  );
  await page.goto(`http://127.0.0.1:${VITE_PORT}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction("window.__lf3d", null, { timeout: 60000 });

  for (let m = 1; m <= MINUTES; m++) {
    const s = await page.evaluate((sec) => window.__lf3d.fastForward(sec), 60);
    result.perMinute.push({ minute: m, ...s });
    if (m % 10 === 0) {
      log(
        `minute ${m}: enemies=${s.enemies} oob=${s.enemiesOob} bosses=${s.bosses} bossOob=${s.bossesOob} maxBossDist=${s.maxBossDistPx}`,
      );
    }
  }
  result.spawnOob = (await page.evaluate("window.__lf3d.state()")).spawnOob;
  result.spawnClampedCalls = (await page.evaluate("window.__lf3d.state()")).spawnClampedCalls;

  const last = result.perMinute.at(-1);
  result.summary = {
    spawnOobEnemies: result.spawnOob.enemies.length,
    spawnOobBosses: result.spawnOob.bosses.length,
    spawnClampedCalls: result.spawnClampedCalls,
    sampledOobEnemyMinutes: result.perMinute.filter((r) => r.enemiesOob > 0).length,
    sampledOobBossMinutes: result.perMinute.filter((r) => r.bossesOob > 0).length,
    maxEnemyDistPx: Math.max(...result.perMinute.map((r) => r.maxEnemyDistPx)),
    maxBossDistPx: Math.max(...result.perMinute.map((r) => r.maxBossDistPx)),
    bossSpawnsSeen: Math.max(...result.perMinute.map((r) => r.bosses)),
  };
  // Gültigkeit des Laufs: keine JS-Fehler und Bosse haben stattgefunden —
  // das Urteil (OOB>0 vor / OOB=0 nach) steht in summary.
  result.pass = result.jsErrors.length === 0 && result.summary.bossSpawnsSeen > 0;

  await browser.close();
} finally {
  server.kill("SIGTERM");
}

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`JSON → ${OUT}`);
log(`summary: ${JSON.stringify(result.summary)}`);
log(`pass: ${result.pass}`);
process.exit(0);

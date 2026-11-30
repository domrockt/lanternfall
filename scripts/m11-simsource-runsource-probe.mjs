#!/usr/bin/env node
/**
 * m11-simsource-runsource-probe.mjs — Lane m11-render3d-simsource-runsource (K4).
 *
 * Belegt den Run-Sinn der Bind-Quelle (src/render3d/simSource.ts) auf einem
 * VERKÜRZTEN Bind-Lauf (31 Sim-Minuten, stepTick-Fast-Forward — deterministisch,
 * keine Realzeit-Fuse, Muster scripts/m11-simsource-clamp-probe.mjs):
 *
 *   1. > 0 bosses-defeated  (Ziel: 6/6, Waffen-Auto-Bot opt-in combat:true)
 *   2. Chest-Spawn-Events   (Ziel: 6/6, je Boss-Tod GENAU EINE Truhe via
 *                           spawnBossChest/systems-chest)
 *   3. result() deterministisch: ZWEI Quellen mit gleichem Seed — Lauf A via
 *      stepTick(), Lauf B via advance(0.5 s)-Beschleunigung (30 Ticks je Call,
 *      TimeScale-Form des Guards) — müssen bitgleich enden (Zähler, Level,
 *      Chest-Events, result()).
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock. Aufruf:
 *   node scripts/m11-simsource-runsource-probe.mjs [--out <json>]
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
const OUT = resolve(
  arg(
    "out",
    join(homedir(), "games/.evidence/m11-render3d-simsource-runsource/runsource-probe.json"),
  ),
);
const VITE_PORT = 5360 + Math.floor(Math.random() * 120);
const log = (m) => console.log(`[simsource-runsource-probe] ${m}`);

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

// Probe-Seite: zwei Bind-Quellen (A: stepTick, B: advance-Beschleunigung),
// KEIN Render.
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { SimClock } from "/src/sim/clock.ts";

// Wie der Guard (GUARD_PATCH): Spiral-of-death-Kappe 5 → 40, sonst frisst die
// Kappe die 30-Tick-advance-Calls von Lauf B (0,5 s ≈ 30 Ticks).
const __clockAdv = SimClock.prototype.advance;
SimClock.prototype.advance = function (dt) {
  if (this.maxTicksPerFrame < 40) this.maxTicksPerFrame = 40;
  return __clockAdv.call(this, dt);
};

const SEED = 90210;
const A = createSimBindSource(SEED, { combat: true });
const B = createSimBindSource(SEED, { combat: true });

const CHUNk_TICKS = 60 * 60; // 1 Sim-Minute je Chunk

function mirror(src) {
  return {
    tick: src.tick.value,
    alive: src.enemyCount(),
    bossesAlive: src.bossAliveCount(),
    bossesDefeated: src.bossesDefeatedCount,
    chests: src.chestsDroppedCount,
    chestEvents: src.chestSpawnEvents.map((e) => ({ ...e })),
    levelUps: src.levelUpsEmitted,
    level: src.level,
    result: src.result(),
  };
}

window.__lf3d = {
  // Ein Chunk: Lauf A tick-weise, Lauf B über advance(0.5) (= 30 Ticks je
  // Call — die TimeScale-Form des Guards). Beide spielen exakt dieselben
  // Ticks mit demselben Seed.
  chunk: () => {
    for (let i = 0; i < CHUNk_TICKS; i++) A.stepTick();
    for (let i = 0; i < CHUNk_TICKS / 30; i++) B.advance(0.5);
    return { A: mirror(A), B: mirror(B) };
  },
  mirrors: () => ({ A: mirror(A), B: mirror(B) }),
};
</script></body></html>`;

const result = {
  script: "scripts/m11-simsource-runsource-probe.mjs",
  at: new Date().toISOString(),
  seed: 90210,
  minutes: 31,
  jsErrors: [],
  chunks: [],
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

  await page.route("**/probe.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }),
  );
  await page.goto(`http://127.0.0.1:${VITE_PORT}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction("window.__lf3d", null, { timeout: 60000 });

  // Vite kann beim ersten Import neuer Module re-optimieren und die Seite
  // neu laden (Muster #20726 Probe-Port-Retry): Warmup-Evaluate mit Retry,
  // damit das Messfenster nicht im Reload-Rennen steht.
  for (let attempt = 0; ; attempt++) {
    try {
      await page.evaluate(() => window.__lf3d.mirrors());
      break;
    } catch (e) {
      if (attempt >= 4) throw e;
      log(`warmup retry ${attempt + 1}: ${String(e).slice(0, 80)}`);
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction("window.__lf3d", null, { timeout: 60000 });
    }
  }

  for (let m = 1; m <= result.minutes; m++) {
    const s = await page.evaluate(() => window.__lf3d.chunk());
    result.chunks.push({ minute: m, ...s });
    if (m % 5 === 0) {
      log(
        `minute ${m}: A defeated=${s.A.bossesDefeated} chests=${s.A.chests} level=${s.A.level} finished=${s.A.result.finished}`,
      );
    }
    if (s.A.result.finished && s.B.result.finished) break;
  }

  const { A, B } = await page.evaluate(() => window.__lf3d.mirrors());
  result.A = A;
  result.B = B;

  // Determinismus: A (stepTick) und B (advance-Beschleunigung) bitgleich.
  const equalMirror =
    A.tick === B.tick &&
    A.bossesDefeated === B.bossesDefeated &&
    A.chests === B.chests &&
    A.levelUps === B.levelUps &&
    A.level === B.level &&
    JSON.stringify(A.chestEvents) === JSON.stringify(B.chestEvents) &&
    JSON.stringify(A.result) === JSON.stringify(B.result);
  result.deterministic = equalMirror;

  result.summary = {
    bossesDefeated: A.bossesDefeated,
    chestsDropped: A.chests,
    chestEvents: A.chestEvents,
    levelUps: A.levelUps,
    level: A.level,
    result: A.result,
    tick: A.tick,
    deterministic: equalMirror,
  };
  // Tore der Probe: > 0 Bosse besiegt (Ziel 6), Truhen-Events (Ziel 6),
  // Sieg resultReason "dawn", Determinismus A ≡ B, 0 JS-Fehler.
  result.pass =
    result.jsErrors.length === 0 &&
    equalMirror &&
    A.bossesDefeated > 0 &&
    A.chests > 0 &&
    A.result.finished &&
    A.result.resultReason === "dawn";

  await browser.close();
} finally {
  server.kill("SIGTERM");
}

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`JSON → ${OUT}`);
log(`summary: ${JSON.stringify(result.summary)}`);
log(`pass: ${result.pass}`);
process.exit(result.pass ? 0 : 1);

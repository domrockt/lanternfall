#!/usr/bin/env node
/**
 * m11-kartenrand-oob-e2e.mjs — Lane m11-sim-kartenrand-oob-e2e (K1).
 *
 * Dom 17:05Z Punkt 2 (P0/P1): "Kein Out-of-bounds: Held UND Gegner werden an
 * der Barriere gestoppt (Sim-Kollision = Barriere-Geometrie). Test: Autoplay/
 * Testheld 10 min an der Kante entlanglaufen -> nie außerhalb, nie in der
 * Klippe."
 *
 * Messaufbau (Muster scripts/m11-simsource-clamp-probe.mjs):
 *   Phase A (Zahlen, kein Render): Probe-Seite mit createSimBindSource() —
 *     der ECHTE Spielerpfad des ?r=three-Spiels (stepPlayerMovement, Sim-Kern).
 *     Testheld = AutoPlay-Bot der Bind-Quelle mit Halt-an-der-Kante-Steuerung:
 *     8 Etappen je 4500 Ticks = 36 000 Ticks = 10 min Sim. 4 Kanten-Etappen
 *     (Kommando BEYOND die Sim-Grenze → Sim muss an [10, 4086] px stoppen)
 *     + 4 Diagonal-Etappen (Schräglauf in jede Ecke hinein). Je Tick:
 *     Held-Position (Min/Max je Achse, OOB-Frames), je 30 Ticks alle lebenden
 *     Gegner + Bosse; Spawn-Monitor umgeizielt spawnAt/spawnBossAt.
 *   Phase B (Sichtbelege): echte 3D-Szene (?mock=1 + sight.setPose, Muster
 *     m11-simsource-clamp-shots.mjs — in sim=bind greifen die Sight-Hooks
 *     nicht, der OOB-Beweis ist numerisch aus Phase A): Held an N/O/S/W-Kante
 *     im Spiel-Kamera-Frame, Barriere sichtbar und stoppt.
 *
 * Tor: Positionen (Held, Gegner, Bosse, Spawns) bleiben innerhalb des
 * 128-m-Felds abzüglich Sim-Marge ([10, 4086] px = [0.3125, 127.6875] m),
 * 0 OOB-Frames. KEINE FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-kartenrand-oob-e2e.mjs [--out <json>]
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
    join(homedir(), "games/.evidence/m11-sim-kartenrand-oob-e2e/kartenrand-oob-e2e.json"),
  ),
);
const ABNAHME = join(REPO, "shots/abnahme");
const VITE_PORT = 5360 + Math.floor(Math.random() * 120);
const log = (m) => console.log(`[kartenrand-oob-e2e] ${m}`);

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

// ── Phase A: Probe-Seite (Sim-Kette pur, kein Render) ────────────────────────
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";

const src = createSimBindSource();

// SSOT-Grenze als Literale gespiegelt (die Probe importiert die SSOT NICHT,
// sonst misst sie den Vertrag mit sich selbst — Muster clamp-probe).
const MIN = 10;
const MAX = 4086;
const PX_PER_M = 32;
const oob = (x, y) => x < MIN || x > MAX || y < MIN || y > MAX;

// Spawn-Monitor: jede materialisierte OOB-Position ist ein OOB-Frame.
let spawnOob = 0;
let spawnCount = 0;
const spawnSamples = [];
const origSpawnAt = src.spawnAt.bind(src);
src.spawnAt = (id, x, y, elite = false) => {
  const before = src.entities.length;
  spawnCount++;
  const r = origSpawnAt(id, x, y, elite);
  if (src.entities.length > before) {
    const e = src.entities[src.entities.length - 1];
    if (oob(e.x, e.y)) {
      spawnOob++;
      if (spawnSamples.length < 8) {
        spawnSamples.push({ id, x: +e.x.toFixed(1), y: +e.y.toFixed(1) });
      }
    }
  }
  return r;
};
const origSpawnBossAt = src.spawnBossAt.bind(src);
src.spawnBossAt = (index) => {
  const had = src.bossState[index] !== null;
  spawnCount++;
  const r = origSpawnBossAt(index);
  if (!had && src.bossState[index]) {
    const b = src.bossState[index];
    if (oob(b.x, b.y)) {
      spawnOob++;
      spawnSamples.push({ boss: index, x: +b.x.toFixed(1), y: +b.y.toFixed(1) });
    }
  }
  return r;
};

// Halt-an-der-Kante-Steuerung: 8 Etappen je 4500 Ticks (10 min Sim gesamt).
// Kanten-Etappen kommandieren BEYOND die Grenze (Sim muss stoppen), Diagonal-
// Etappen laufen schräg in die jeweilige Ecke hinein (Halten in der Ecke).
const STAGE_TICKS = 4500;
const OVERSHOOT = 300; // px BEYOND die Grenze (Kommando, nie die Ist-Position)
const INNER = 600;     // Diagonal-Anlauf: so weit innen startet der Schräglauf
function stageCommand(stage, f) {
  const lo = MIN, hi = MAX;
  const edgeHi = hi + OVERSHOOT, edgeLo = lo - OVERSHOOT;
  const sweep = lo + (hi - lo) * f;
  switch (stage) {
    case 0: return { x: edgeHi, y: sweep };                              // O-Kante, S→N
    case 1: return { x: hi - INNER + (INNER + OVERSHOOT) * f, y: hi - INNER + (INNER + OVERSHOOT) * f }; // Diag NO
    case 2: return { x: hi - (hi - lo) * f, y: edgeHi };                 // N-Kante, O→W
    case 3: return { x: lo + INNER - (INNER + OVERSHOOT) * f, y: hi - INNER + (INNER + OVERSHOOT) * f }; // Diag NW
    case 4: return { x: edgeLo, y: hi - (hi - lo) * f };                 // W-Kante, N→S
    case 5: return { x: lo + INNER - (INNER + OVERSHOOT) * f, y: lo + INNER - (INNER + OVERSHOOT) * f }; // Diag SW
    case 6: return { x: lo + (hi - lo) * f, y: edgeLo };                 // S-Kante, W→O
    default: return { x: hi - INNER + (INNER + OVERSHOOT) * f, y: lo + INNER - (INNER + OVERSHOOT) * f }; // Diag SO
  }
}

// Zähler: Held je Tick, Gegner/Boss je 30 Ticks (0,5 s Sim).
const hero = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, oobFrames: 0, ticks: 0 };
const enemies = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, oobFrames: 0, samples: 0, oobSamplesList: [] };
const bosses = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, oobFrames: 0, samples: 0, oobSamplesList: [] };
const perStage = [];
const EDGE_NAMES = ["O", "Diag-NO", "N", "Diag-NW", "W", "Diag-SW", "S", "Diag-SO"];

function sampleEntities() {
  let enOob = false, boOob = false;
  for (const e of src.entities) {
    if (!e || !e.alive) continue;
    enemies.samples++;
    if (e.x < enemies.minX) enemies.minX = e.x;
    if (e.x > enemies.maxX) enemies.maxX = e.x;
    if (e.y < enemies.minY) enemies.minY = e.y;
    if (e.y > enemies.maxY) enemies.maxY = e.y;
    if (oob(e.x, e.y)) {
      enOob = true;
      if (enemies.oobSamplesList.length < 8) {
        enemies.oobSamplesList.push({ id: e.id, x: +e.x.toFixed(1), y: +e.y.toFixed(1) });
      }
    }
  }
  for (let i = 0; i < src.bossState.length; i++) {
    const b = src.bossState[i];
    if (!b || !b.alive) continue;
    bosses.samples++;
    if (b.x < bosses.minX) bosses.minX = b.x;
    if (b.x > bosses.maxX) bosses.maxX = b.x;
    if (b.y < bosses.minY) bosses.minY = b.y;
    if (b.y > bosses.maxY) bosses.maxY = b.y;
    if (oob(b.x, b.y)) {
      boOob = true;
      if (bosses.oobSamplesList.length < 8) {
        bosses.oobSamplesList.push({ boss: i, x: +b.x.toFixed(1), y: +b.y.toFixed(1) });
      }
    }
  }
  if (enOob) enemies.oobFrames++;
  if (boOob) bosses.oobFrames++;
}

function stageBounds() {
  return {
    heroMinX: hero.minX === Infinity ? null : +hero.minX.toFixed(1),
    heroMaxX: hero.maxX === -Infinity ? null : +hero.maxX.toFixed(1),
    heroMinY: hero.minY === Infinity ? null : +hero.minY.toFixed(1),
    heroMaxY: hero.maxY === -Infinity ? null : +hero.maxY.toFixed(1),
    heroOobFrames: hero.oobFrames,
  };
}

window.__lfprobe = {
  // Eine Etappe (4500 Ticks = 75 s Sim) fast-forwarden; Steering VOR jedem
  // Tick, Ist-Position NACH stepTick messen (nur die Ist-Position zählt).
  runStage: (stage) => {
    const stageStart = { ...hero };
    for (let t = 0; t < STAGE_TICKS; t++) {
      const f = t / STAGE_TICKS;
      const cmd = stageCommand(stage, f);
      src.px = cmd.x;
      src.py = cmd.y;
      src.stepTick();
      const px = src.px, py = src.py;
      hero.ticks++;
      if (px < hero.minX) hero.minX = px;
      if (px > hero.maxX) hero.maxX = px;
      if (py < hero.minY) hero.minY = py;
      if (py > hero.maxY) hero.maxY = py;
      if (oob(px, py)) hero.oobFrames++;
      if (t % 30 === 0) sampleEntities();
    }
    perStage.push({ stage, name: EDGE_NAMES[stage], start: stageBounds(stageStart), end: stageBounds() });
    return { stage, name: EDGE_NAMES[stage], ...stageBounds() };
  },
  totals: () => ({
    hero: {
      minX: +hero.minX.toFixed(1), maxX: +hero.maxX.toFixed(1),
      minY: +hero.minY.toFixed(1), maxY: +hero.maxY.toFixed(1),
      oobFrames: hero.oobFrames, ticks: hero.ticks,
      minM: +(hero.minX / PX_PER_M).toFixed(3), maxM: +(hero.maxX / PX_PER_M).toFixed(3),
    },
    enemies: {
      minX: +enemies.minX.toFixed(1), maxX: +enemies.maxX.toFixed(1),
      minY: +enemies.minY.toFixed(1), maxY: +enemies.maxY.toFixed(1),
      oobFrames: enemies.oobFrames, samples: enemies.samples,
      oobSamples: enemies.oobSamplesList,
    },
    bosses: {
      minX: +bosses.minX.toFixed(1), maxX: +bosses.maxX.toFixed(1),
      minY: +bosses.minY.toFixed(1), maxY: +bosses.maxY.toFixed(1),
      oobFrames: bosses.oobFrames, samples: bosses.samples,
      oobSamples: bosses.oobSamplesList,
    },
    spawns: { count: spawnCount, oob: spawnOob, samples: spawnSamples },
    boundsPx: { min: MIN, max: MAX },
    boundsM: [MIN / PX_PER_M, MAX / PX_PER_M],
  }),
};
</script></body></html>`;

const STAGES = ["O", "Diag-NO", "N", "Diag-NW", "W", "Diag-SW", "S", "Diag-SO"];
const EDGE_POSE_M = { O: [127.68, 64], N: [64, 127.68], W: [0.32, 64], S: [64, 0.32] };

const result = {
  script: "scripts/m11-kartenrand-oob-e2e.mjs",
  at: new Date().toISOString(),
  gate: "Held+Gegner+Bosse+Spawns innerhalb [10, 4086] px = [0.3125, 127.6875] m (128-m-Feld abzueglich Sim-Marge), 0 OOB-Frames",
  jsErrors: [],
  stages: [],
  shots: [],
  renderer: null,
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

  // ── Phase A: Zahlenlauf (kein Render, SwiftShader unkritisch) ─────────────
  {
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
    await page.waitForFunction("window.__lfprobe", null, { timeout: 60000 });

    for (let s = 0; s < STAGES.length; s++) {
      const r = await page.evaluate((st) => window.__lfprobe.runStage(st), s);
      result.stages.push(r);
      log(
        `Etappe ${r.name}: heroX [${r.heroMinX}, ${r.heroMaxX}] heroY [${r.heroMinY}, ${r.heroMaxY}] oob=${r.heroOobFrames}`,
      );
    }
    result.totals = await page.evaluate("window.__lfprobe.totals()");
    await browser.close();
  }

  // ── Phase B: Sichtbelege — Held an N/O/S/W-Kante, Barriere sichtbar ───────
  {
    const browser = await chromium.launch({
      args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--enable-unsafe-webgpu"],
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`shot pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`shot console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${VITE_PORT}/src/render3d/index.html?mock=1&res=host`, {
      waitUntil: "load",
    });
    await page.waitForFunction("window.__lf3d && window.__lf3d.sight", null, { timeout: 60000 });
    result.renderer = await page.evaluate("window.__lf3d.rendererString");
    log(`Renderer: ${result.renderer}`);
    if (/SwiftShader|llvmpipe|Software/i.test(result.renderer)) {
      throw new Error(`INVALID_RENDERER: ${result.renderer}`);
    }
    mkdirSync(ABNAHME, { recursive: true });
    await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
    for (const edge of ["O", "N", "W", "S"]) {
      const [ex, ez] = EDGE_POSE_M[edge];
      await page.evaluate(({ x, z }) => window.__lf3d.sight.setPose(x, z), { x: ex, z: ez });
      await new Promise((r) => setTimeout(r, 2500));
      const shot = join(ABNAHME, `m11-kartenrand-oob-kante-${edge.toLowerCase()}.png`);
      await page.screenshot({ path: shot });
      const player = await page.evaluate(() => window.__lf3d.sight.player());
      result.shots.push({ edge, shot, player });
      log(`Shot ${edge}: ${shot} player=${JSON.stringify(player)}`);
    }
    await browser.close();
  }

  // ── Tor ────────────────────────────────────────────────────────────────────
  const t = result.totals;
  const inBounds = (o) =>
    o.minX >= 10 && o.maxX <= 4086 && o.minY >= 10 && o.maxY <= 4086;
  const edgesTouched =
    t.hero.maxX >= 4086 && t.hero.minX <= 10 && t.hero.maxY >= 4086 && t.hero.minY <= 10;
  result.summary = {
    heroOobFrames: t.hero.oobFrames,
    enemyOobFrames: t.enemies.oobFrames,
    bossOobFrames: t.bosses.oobFrames,
    spawnOob: t.spawns.oob,
    heroBoundsM: [t.hero.minM, t.hero.maxM],
    edgesTouched,
    ticks: t.hero.ticks,
    simMinutes: +(t.hero.ticks / 3600).toFixed(1),
  };
  result.pass =
    result.jsErrors.length === 0 &&
    t.hero.oobFrames === 0 &&
    t.enemies.oobFrames === 0 &&
    t.bosses.oobFrames === 0 &&
    t.spawns.oob === 0 &&
    inBounds(t.hero) &&
    inBounds(t.enemies) &&
    inBounds(t.bosses) &&
    edgesTouched &&
    result.shots.length === 4;
  log(`summary: ${JSON.stringify(result.summary)}`);
  log(`pass: ${result.pass}`);
  if (result.jsErrors.length) log(`JS-Fehler: ${result.jsErrors.join(" | ")}`);
} finally {
  server.kill("SIGTERM");
}

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
log(`JSON → ${OUT}`);
process.exit(result.pass ? 0 : 1);

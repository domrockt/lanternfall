#!/usr/bin/env node
/**
 * m11-debug-spawn-near-player-probe.mjs — Lane m11-render3d-simsource-debug-spawn
 * (K1 VORHER / K4 NACHHER). EINE Messmethode für beide Läufe (final, nicht
 * mehr ändern).
 *
 * Anlass: requests.md 2026-12-01 ~13:4xZ / Board #32282 — der 1280x720-
 * In-Game-Shot (`?sim=bind`, Kamera `game`) zeigte trotz 1024 Gegnern /
 * KILL 54 KEINEN erkennbaren Gegner im Laternenkreis. Ohne Debug-Spawn ist
 * ein Bild mit ≥ 10 sichtbaren Gegnern + Boden/Schatten nicht reproduzierbar.
 *
 * Vorab FIXIERTE Messgrenzen:
 *  - Entry `src/render3d/index.html?sim=bind&res=host&probe=1`, Viewport
 *    1280x720, Kamera explizit `game`, fester Bind-Seed 90210 (SIM_BIND_SEED).
 *  - Sim-Vorschub auf FESTEN Sim-Tick 15000 (≙ 250 s) über `source.advance(0.1)`
 *    (frame-raten-unabhängig; der rAF-Pfad deckelt dt auf 0,1 s und wäre im
 *    headless-iGPU-Lauf viel zu langsam). Tick-Ziel statt Sekunden-Ziel, weil
 *    die Sim eine reine Funktion des Ticks ist → beide Läufe landen im selben
 *    Zustand (Seed 90210). Danach offene Level-Up-Panels
 *    wegklicken (sonst verdeckt das Modal die Bildmitte — Ursache des leeren
 *    #32282-Shots), 1 s beruhigen, 5 Stichproben im Abstand von 200 ms.
 *      Erreichter Tick steht im Beleg-JSON (SimClock deckelt den Nachlauf je
 *      advance()-Aufruf → Ziel wird in mehreren Aufrufen angesteuert).
 *  - „Sichtbar im Laternenkreis“ = sichtbarer Nahbereich um den Spieler:
 *      onScreen     = gerenderte Gegner-Quads mit |ndcX|<=1 und |ndcY|<=1
 *                     (Render-Wahrheit `__lf3d.kamera.figures()`).
 *      nearVisible  = onScreen UND camDistM <= 25 + 9 = 34 m
 *                     (Kamera-Abstand zum Spieler CAM_SETUP.game.dist = 25 m,
 *                      Band ±9 m = Spawn-Ring 3–8 m + 1 m Reserve).
 *      nearWorld    = lebende Sim-Slots mit planarer Distanz zur Spielerpose
 *                     <= 9,0 m (exakt, aus `source.simView.enemies`, px/32).
 *  - Gate: min(nearVisible) >= 10 UND min(onScreen) >= 10 UND 0 JS-Fehler.
 *  - Der Hook ist rein optional: `--spawn <typ>,<n>,<seed>` ruft
 *    `__lf3dSimBind.debugSpawnEnemyNearPlayer` nur, wenn er existiert
 *    (VORHER-Lauf: hookPresent=false; kein Blind-Retry, kein Fallback-Shim).
 *
 * KEINE FPS-/Zeitmessung → kein flock. Belege:
 *   ~/games/.evidence/m11-render3d-simsource-debug-spawn/<label>.json + PNG
 * Aufruf:
 *   node scripts/m11-debug-spawn-near-player-probe.mjs --label vorher
 *   node scripts/m11-debug-spawn-near-player-probe.mjs --label nachher \
 *       --spawn bat,16,90210 --abnahme shots/abnahme/m11-debug-spawn-1280x720.png
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "vorher");
const SPAWN = arg("spawn", null);
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-render3d-simsource-debug-spawn");
const OUT = resolve(arg("out", join(EVIDENCE_DIR, `${LABEL}.json`)));
const SHOT = join(EVIDENCE_DIR, `${LABEL}-1280x720.png`);
const ABNAHME = arg("abnahme", null);

/** Fixierte Grenzen (siehe Header) — als Daten im Beleg-JSON. */
const LIMITS = {
  viewport: [1280, 720],
  warmupTick: 15000, // fester Sim-Tick ≙ 250 s (statisch deterministisch)
  settleMs: 1000,
  samples: 5,
  sampleGapMs: 200,
  cameraDistM: 25, // CAM_SETUP.game.dist
  nearBandM: 9,
  gateNearVisibleMin: 10,
  gateOnScreenMin: 10,
};

const log = (m) => console.log(`[m11-debug-spawn] ${m}`);

/** Messung im Page-Kontext: Render-Wahrheit (Quads) + exakte Sim-Distanzen. */
const MEASURE = () => {
  const D = 25 + 9; // Kamera-Distanz + Nahband
  const figures = window.__lf3d.kamera.figures().filter((f) => f.kind === "enemy");
  const onScreen = figures.filter((f) => Math.abs(f.ndcX) <= 1 && Math.abs(f.ndcY) <= 1);
  const nearVisible = onScreen.filter((f) => f.camDistM <= D);
  const p = window.__lf3d.sight.player(); // Meter
  const soa = window.__lf3dSimBind?.source?.simView?.enemies ?? null;
  let alive = 0;
  let nearWorld = 0;
  const nearTypes = {};
  if (soa) {
    for (let i = 0; i < soa.count; i++) {
      if (!(soa.flags[i] & 1)) continue; // ENEMY_FLAGS.alive = 1
      alive++;
      const dx = soa.x[i] / 32 - p.x;
      const dz = soa.y[i] / 32 - p.z;
      if (Math.hypot(dx, dz) <= 9) {
        nearWorld++;
        const t = soa.type[i];
        nearTypes[t] = (nearTypes[t] ?? 0) + 1;
      }
    }
  }
  const classCount = {};
  for (const f of nearVisible) classCount[f.classId] = (classCount[f.classId] ?? 0) + 1;
  return {
    tick: window.__lf3d.simSource.tick?.() ?? null,
    player: { x: +p.x.toFixed(3), z: +p.z.toFixed(3) },
    alive,
    rendered: figures.length,
    onScreen: onScreen.length,
    nearVisible: nearVisible.length,
    nearWorld,
    nearVisibleClasses: classCount,
    nearWorldTypes: nearTypes,
    levelupOpen: window.__lf3d.levelup?.open?.() ?? null,
    spec: window.__lf3d.kamera.spec(),
    hookPresent: typeof window.__lf3dSimBind?.debugSpawnEnemyNearPlayer === "function",
  };
};

const result = {
  script: "scripts/m11-debug-spawn-near-player-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host&probe=1",
  seed: 90210,
  limits: LIMITS,
  spawnRequest: SPAWN,
  spawnResult: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  warmup: null,
  levelupPicks: 0,
  samples: [],
  gate: { pass: false, minNearVisible: null, minOnScreen: null },
  shot: SHOT,
};

let vite = null;
let browser = null;
try {
  const PORT = await startVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host&probe=1`, {
    waitUntil: "load",
  });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.simSource?.injected, null, {
    timeout: 60000,
  });
  result.camera = await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(String(result.rendererString));
  log(`Renderer: ${result.rendererString} | Kamera: ${result.camera}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  const t0 = Date.now();
  // Fester Sim-Vorschub (frame-raten-unabhängig, gleiche Schrittfolge wie der
  // echte Tick-Pfad: advance → stepTick). Kein Wall-Clock-Warten.
  result.warmup = await page.evaluate((targetTick) => {
    const src = window.__lf3dSimBind.source;
    let calls = 0;
    while (window.__lf3d.simSource.tick() < targetTick && calls < 10000) {
      src.advance(0.1);
      calls++;
    }
    return {
      targetTick,
      calls,
      tick: window.__lf3d.simSource.tick(),
      alive: src.enemyCount(),
    };
  }, LIMITS.warmupTick);
  result.warmup.elapsedMs = Date.now() - t0;

  // Level-Up-Modals wegklicken (sie verdecken die Bildmitte — Ursache des
  // leeren #32282-Shots). Max. 10 Angebote, dann messen.
  result.levelupPicks = await page.evaluate(() => {
    let picks = 0;
    while (picks < 10 && window.__lf3d.levelup?.open?.()) {
      window.__lf3d.levelup.pick(0);
      picks++;
    }
    return picks;
  });
  log(
    `Vorschub: tick=${result.warmup.tick} alive=${result.warmup.alive} ` +
      `levelupPicks=${result.levelupPicks} (${result.warmup.elapsedMs} ms)`,
  );

  // Optionaler Debug-Spawn (nur wenn der Hook existiert — kein Blind-Retry).
  if (SPAWN) {
    const [typ, nRaw, seedRaw] = SPAWN.split(",");
    const n = Number(nRaw);
    const seed = Number(seedRaw);
    result.spawnResult = await page.evaluate(
      ({ typ, n, seed }) => {
        const fn = window.__lf3dSimBind?.debugSpawnEnemyNearPlayer;
        if (typeof fn !== "function") return { hookPresent: false, placed: null };
        const placed = fn(typ, n, seed);
        const p = window.__lf3d.sight.player();
        const soa = window.__lf3dSimBind.source.simView.enemies;
        let alive = 0;
        const dists = [];
        for (let i = 0; i < soa.count; i++) {
          if (!(soa.flags[i] & 1)) continue;
          alive++;
          const d = Math.hypot(soa.x[i] / 32 - p.x, soa.y[i] / 32 - p.z);
          if (d <= 9) dists.push(+d.toFixed(3));
        }
        dists.sort((a, b) => a - b);
        return { hookPresent: true, placed, alive, nearWorld: dists.length, dists };
      },
      { typ, n, seed },
    );
    log(`Spawn: ${SPAWN} -> ${JSON.stringify(result.spawnResult)}`);
  }

  await page.waitForTimeout(LIMITS.settleMs);

  for (let i = 0; i < LIMITS.samples; i++) {
    result.samples.push(await page.evaluate(MEASURE));
    if (i < LIMITS.samples - 1) await page.waitForTimeout(LIMITS.sampleGapMs);
  }

  await page.screenshot({ path: SHOT });
  log(`Shot: ${SHOT}`);
  if (ABNAHME) {
    const dest = resolve(REPO, ABNAHME);
    mkdirSync(join(dest, ".."), { recursive: true });
    copyFileSync(SHOT, dest);
    result.abnahmeShot = dest;
    log(`Abnahme-Shot: ${dest}`);
  }

  const minNear = Math.min(...result.samples.map((s) => s.nearVisible));
  const minOnScreen = Math.min(...result.samples.map((s) => s.onScreen));
  result.gate = {
    pass:
      result.rendererValid &&
      result.errors.length === 0 &&
      minNear >= LIMITS.gateNearVisibleMin &&
      minOnScreen >= LIMITS.gateOnScreenMin,
    minNearVisible: minNear,
    minOnScreen,
  };
  writeFileSync(OUT, JSON.stringify(result, null, 2));
  log(`Beleg: ${OUT}`);
  log(
    `PASS=${result.gate.pass} nearVisible(min)=${minNear} onScreen(min)=${minOnScreen} ` +
      `alive=${result.samples.at(-1)?.alive} errors=${result.errors.length}`,
  );
  if (!result.gate.pass) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  try {
    writeFileSync(OUT, JSON.stringify(result, null, 2));
  } catch { /* ignorieren */ }
  console.error(`[m11-debug-spawn] FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (vite) vite.kill("SIGTERM");
}

/** Startet vite auf einem freien Port (bis 3 Versuche — Lanes starten parallel). */
async function startVite() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const port = 5470 + attempt * 37 + Math.floor(Math.random() * 30);
    vite = spawn(
      process.execPath,
      ["node_modules/vite/bin/vite.js", "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
      { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
    );
    if (await waitForVite(port)) return port;
    vite.kill("SIGTERM");
    log(`Port ${port} belegt — nächster Versuch`);
  }
  throw new Error("vite devserver nicht bereit");
}

async function waitForVite(port) {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/src/render3d/main.ts`);
      if (r.ok) return true;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function loadPlaywright() {
  try {
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    return require("playwright");
  } catch {
    return await import("/usr/lib/node_modules/playwright/index.mjs");
  }
}

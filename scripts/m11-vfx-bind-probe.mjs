#!/usr/bin/env node
/**
 * m11-vfx-bind-probe.mjs — Lane m11-render3d-vfx-bind-frost-flegel (K0/K4).
 *
 * EIN Messwerkzeug fuer Vorher/Nachher am ECHTEN Entry
 * (dist/render3d/index.html?sim=bind&combat=player). Aufruf (FPS = Echtzeit,
 * deshalb unter der Mess-Sperre):
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-vfx-bind-probe.mjs \
 *     --tag vorher|nachher [--max-draw-calls N] [--min-fps N]
 *
 * Pfad-Beleg (K0-Frage "welcher Pfad zeichnet frost/flail heute?"):
 *  - `?combat=bot` feuert die 6 EVOLUTIONEN (wrath_pendulum/eternal_winter) —
 *    die Basis-Waffen frost/flail kommen dort nicht vor (simSource.ts
 *    fireWeapon: Direkt-/Sicht-Schuss nur bei combatMode === "player").
 *  - Dieser Probe nutzt deshalb `?combat=player`, setzt den Build über den
 *    dokumentierten Debug-Pfad (`src.playerBuild` + `rebuildPlayerWeapons`,
 *    Muster scripts/m11-waffenparitaet-frames.mjs) auf genau eine Waffe je
 *    Level (L1/L4/L8) und spawnt Gegner im Nahbereich (god mode).
 *
 * Gemessen (Gates VOR der Messung fixiert, Karte #34634):
 *  - Renderer-String (SwiftShader/llvmpipe = ungueltig)
 *  - drawCalls/Frame (renderer.info.render.calls je rAF, avg/max, 10 s)
 *  - fpsMin = min. gerenderte Frames je 1-s-Fenster der 10-s-Messung
 *  - sichtbarer Decal-Radius (__lf3d.fx.metrics.groundRadiusPx) gegen den
 *    Hitbox-Radius der Stufe (SSOT src/data/weapons.ts, hier als Tabelle)
 *  - Shots 640x360 + 1280x720 WAEHREND der Wirkung mit lebenden Gegnern
 *  - 0 JS-Fehler
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/**
 * Hitbox-Radien je Stufe — SSOT `src/data/weapons.ts` (flail Z. 40/43/47:
 * radius 56/74/94; frost Z. 63/66/70: radius 38/54/78). Hier fest eingetragen,
 * damit die Erwartung VOR der Messung steht (kein Nachrechnen aus dem Bild).
 */
const SSOT_RADIUS_PX = {
  flail: { 1: 56, 4: 74, 8: 94 },
  frost: { 1: 38, 4: 54, 8: 78 },
};
const LEVELS = [1, 4, 8];
const WEAPONS = ["frost", "flail"];

const TAG = String(arg("tag", "vorher"));
const DIST = resolve(arg("dist", "dist"));
const EVIDENCE = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-vfx-bind-frost-flegel")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const MIN_ENEMIES = Number(arg("min-enemies", "60"));
const MEASURE_S = Number(arg("measure-seconds", "10"));
const MAX_DRAW_CALLS = arg("max-draw-calls", null);
const MIN_FPS = arg("min-fps", null);
const VIEWS = [
  { name: "640x360", w: 640, h: 360 },
  { name: "1280x720", w: 1280, h: 720 },
];
const SETTLE_TICKS = { flail: 70, frost: 70 };

const result = {
  script: "scripts/m11-vfx-bind-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&combat=player",
  ssotRadiusPx: SSOT_RADIUS_PX,
  rendererString: null,
  rendererValid: false,
  gateLimits: {
    maxDrawCalls: MAX_DRAW_CALLS === null ? null : Number(MAX_DRAW_CALLS),
    minFps: MIN_FPS === null ? null : Number(MIN_FPS),
    radiusTolerancePx: 1,
  },
  views: [],
  levels: [],
  errors: [],
  gates: {},
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausfuehren.`);
  process.exit(1);
}
mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

const port = 6600 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

/** Build setzen (Debug-Pfad) + Gegner im Nahbereich, god mode. */
async function setupBuild(page, weapons, spawnCount) {
  return page.evaluate(({ list, count }) => {
    const src = window.__lf3dSimBind.source;
    const build = { weapons: list.map((w) => ({ id: w.id, level: w.level })), passives: [] };
    src.playerBuild = build;
    src.rebuildPlayerWeapons(build);
    const layer = window.__lf3dPowerups?.layer;
    if (layer) layer.build = build;
    const spawned = window.__lf3dSimBind.debugSpawnEnemyNearPlayer("skeleton", count, 1337);
    for (let i = 0; i < src.entities.length; i++) {
      const e = src.entities[i];
      if (e && e.alive !== false) e.hp = 1e9;
    }
    return { spawned, enemies: src.enemyCount?.() ?? -1 };
  }, { list: weapons, count: spawnCount });
}

/** Sim-Ticks vorspulen (Gegner in Waffenreichweite). */
async function settle(page, ticks) {
  await page.evaluate((n) => {
    const src = window.__lf3dSimBind.source;
    for (let i = 0; i < n; i++) src.stepTick();
  }, ticks);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
}

/** 10-s-Fenster: drawCalls je Frame + Frames je Sekunde (fpsMin). */
async function measureWindow(page, seconds) {
  return page.evaluate(async (sec) => {
    const info = window.__lf3d.info;
    const calls = [];
    const stamps = [];
    const t0 = performance.now();
    await new Promise((done) => {
      const tick = () => {
        calls.push(info.render.calls);
        stamps.push(performance.now());
        if (performance.now() - t0 >= sec * 1000) done();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const buckets = [];
    const start = stamps[0];
    for (const t of stamps) {
      const b = Math.min(sec - 1, Math.floor((t - start) / 1000));
      buckets[b] = (buckets[b] ?? 0) + 1;
    }
    for (let i = 0; i < sec; i++) if (buckets[i] === undefined) buckets[i] = 0;
    const sum = calls.reduce((a, b) => a + b, 0);
    return {
      frames: stamps.length,
      drawCallsAvg: +(sum / Math.max(1, calls.length)).toFixed(2),
      drawCallsMax: calls.length ? Math.max(...calls) : 0,
      fpsBuckets: buckets,
      fpsMin: Math.min(...buckets),
      fpsAvg: +(stamps.length / sec).toFixed(1),
    };
  }, seconds);
}

/** FX-/Waffen-Zustand (Beleg statt Vermutung). */
async function readState(page) {
  return page.evaluate(() => {
    const s = window.__lf3d;
    const p = s.simSource.player();
    const quads = (s.weaponVfx?.quads?.() ?? []).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 8);
    const m = s.fx.metrics;
    const atlas = s.weaponVfx?.atlas?.() ?? null;
    return {
      player: p,
      spawns: s.weaponVfx?.spawns?.() ?? null,
      quadsNear: quads.length,
      quadTiles: [...new Set(quads.map((q) => q.spriteTile))],
      quadKinds: [...new Set(quads.map((q) => q.kind))],
      sampleQuad: quads[0] ?? null,
      fx: s.fx.state(),
      // Boden-Decals: Felder existieren erst nach dem Bind (K1) — vorher null.
      ground: {
        live: m.groundLive ?? null,
        dropped: m.groundDropped ?? null,
        kind: m.groundKind ?? null,
        radiusPx: m.groundRadiusPx ?? null,
        level: m.groundLevel ?? null,
        frame: m.groundFrame ?? null,
        centreDist: m.groundCentreDist ?? null,
      },
      atlas: atlas ? { loaded: atlas.loaded, total: atlas.total, ready: atlas.ready, failed: atlas.failed } : null,
      enemies: window.__lf3dSimBind?.source?.enemyCount?.() ?? -1,
    };
  });
}

/** Auf einen frischen Waffen-Spawn warten und sofort aufnehmen. */
async function shotOnSpawn(page, file) {
  let best = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const before = await page.evaluate(() => window.__lf3d.weaponVfx?.spawns?.() ?? 0);
    await page.waitForFunction((b) => (window.__lf3d.weaponVfx?.spawns?.() ?? 0) > b, before, { timeout: 4000 })
      .catch(() => { /* TTL kurz: naechster Versuch */ });
    const pre = await readState(page);
    await page.screenshot({ path: file });
    const post = await readState(page);
    best = { pre, post };
    if ((pre.ground.live ?? 0) > 0 || (post.ground.live ?? 0) > 0) break;
    if (attempt === 3 && (pre.quadsNear > 0 || post.quadsNear > 0)) break;
    await page.waitForTimeout(100);
  }
  return { path: file, exists: existsSync(file), state: best };
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  for (const view of VIEWS) {
    const context = await browser.newContext({ viewport: { width: view.w, height: view.h }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      result.errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=player`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__lf3d && !!window.__lf3dSimBind, { timeout: 30000 });
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
    }
    await page.evaluate(([w, h]) => window.__lf3d.setResolution(w, h), [view.w, view.h]);
    await page.waitForTimeout(300);

    // Messlauf: beide Waffen auf L8 (dichter Schwarm, echter Frame-Pfad).
    const setup = await setupBuild(page, [{ id: "frost", level: 8 }, { id: "flail", level: 8 }], MIN_ENEMIES);
    await settle(page, 70);
    const measure = await measureWindow(page, MEASURE_S);
    const state = await readState(page);
    await page.evaluate(() => window.__lf3d.weaponVfx?.resetCounters?.());
    await page.waitForTimeout(1000);
    const spawnsPerSecond = await page.evaluate(() => window.__lf3d.weaponVfx?.spawns?.() ?? null);
    const shot = await shotOnSpawn(page, resolve(SHOTS, `m11-vfx-bind-${TAG}-${view.name}.png`));
    result.views.push({ view: view.name, setup, measure, state, spawnsPerSecond, shot });
    await context.close();
  }

  // Level-Reihe (640x360): je Waffe L1/L4/L8 — sichtbarer Decal-Radius vs Hitbox.
  const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror(levels): ${e}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console(levels): ${m.text()}`); });
  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=player`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lf3d && !!window.__lf3dSimBind, { timeout: 30000 });
  await page.evaluate(() => window.__lf3d.setResolution(640, 360));
  for (const weapon of WEAPONS) {
    for (const level of LEVELS) {
      const setup = await setupBuild(page, [{ id: weapon, level }], 40);
      await settle(page, SETTLE_TICKS[weapon] ?? 30);
      await page.evaluate(() => window.__lf3d.weaponVfx?.resetCounters?.());
      const file = resolve(SHOTS, `m11-vfx-bind-${TAG}-${weapon}-L${level}.png`);
      const shot = await shotOnSpawn(page, file);
      const expected = SSOT_RADIUS_PX[weapon][level];
      const seen = shot.state?.pre.ground.radiusPx ?? shot.state?.post.ground.radiusPx ?? null;
      result.levels.push({
        weapon, level, expectedRadiusPx: expected, seenRadiusPx: seen,
        diffPx: seen === null ? null : +(seen - expected).toFixed(2),
        setup, shot,
      });
    }
  }
  await context.close();
} catch (e) {
  result.errors.push(`probe: ${e?.stack ?? e}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

const views = result.views;
const worstCalls = views.length ? Math.max(...views.map((v) => v.measure.drawCallsMax)) : Infinity;
const worstFps = views.length ? Math.min(...views.map((v) => v.measure.fpsMin)) : 0;
const anyGround = views.some((v) => (v.state.ground.live ?? 0) > 0);
const levelRows = result.levels;
const radiusOk = levelRows.length === WEAPONS.length * LEVELS.length
  && levelRows.every((r) => r.diffPx !== null && Math.abs(r.diffPx) <= 1);
result.summary = {
  drawCallsMax: Number.isFinite(worstCalls) ? worstCalls : null,
  fpsMin: worstFps,
  groundLiveSeen: anyGround,
  levelsMeasured: levelRows.length,
  radiusMaxAbsDiffPx: levelRows.length
    ? +Math.max(...levelRows.map((r) => (r.diffPx === null ? 999 : Math.abs(r.diffPx)))).toFixed(2)
    : null,
};
result.gates = {
  renderer: result.rendererValid,
  views: views.length === VIEWS.length,
  shots: views.length === VIEWS.length && views.every((v) => v.shot.exists),
  levelShots: levelRows.length === WEAPONS.length * LEVELS.length
    && levelRows.every((r) => r.shot.exists),
  jsErrors: result.errors.length === 0,
  drawCalls: result.gateLimits.maxDrawCalls === null ? true : worstCalls <= result.gateLimits.maxDrawCalls,
  fps: result.gateLimits.minFps === null ? true : worstFps >= result.gateLimits.minFps,
  // Nur fuer den Nachher-Lauf (K4): Boden-Decals leben im Bildpfad + Radius-SSOT.
  groundDecals: TAG === "vorher" ? true : anyGround,
  radius: TAG === "vorher" ? true : radiusOk,
};
result.pass = Object.values(result.gates).every(Boolean);

writeFileSync(resolve(EVIDENCE, `m11-vfx-bind-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  pass: result.pass,
  gates: result.gates,
  renderer: result.rendererString,
  summary: result.summary,
  errors: result.errors.slice(0, 5),
  views: views.map((v) => ({
    view: v.view,
    measure: v.measure,
    spawnsPerSecond: v.spawnsPerSecond,
    ground: v.state.ground,
    quadTiles: v.state.quadTiles,
    quadKinds: v.state.quadKinds,
    atlas: v.state.atlas,
    shot: v.shot.path,
  })),
  levels: levelRows.map((r) => ({
    weapon: r.weapon, level: r.level, expected: r.expectedRadiusPx, seen: r.seenRadiusPx, diff: r.diffPx,
    shot: r.shot.path,
  })),
}, null, 2));
process.exit(result.pass ? 0 : 1);

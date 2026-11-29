#!/usr/bin/env node
/**
 * m11-render3d-bosssim-probe.mjs — Lane m11-render3d-boss-sim-bind (K5).
 *
 * Rendert die an die echte Sim gebundenen Boss-Billboards (SimBindSource.
 * bossView → BossBillboardLayer.syncMirror) im Chrome mit iGPU-Pflicht
 * (SwiftShader/llvmpipe = FAIL). KEIN main.ts-Edit: das Probe-HTML wird per
 * Route eingespielt (wie m11-bosses-integrate-probe) und verdrahtet selbst
 * Quelle + Layer — die main.ts-Verkabelung bleibt beim wartenden Job
 * m11-render3d-scene-abnahme.
 *
 * Ablauf:
 * - Vite-Devserver (root = Repo), Probe-HTML lädt bosses.ts + simSource.ts,
 *   baut Szene (LightsRig, WorldField) und tickt src.advance(dt) je Frame,
 *   danach layer.syncMirror(src.bossView, lantern, tick).
 * - fastForward(305 s) → Boss 0 (moor_queen, Übergangs-Typ) echt getaktet
 *   über den stepBossDirector-Spawn (Tick 18000);
 *   debugSpawnBoss(1) → Boss 1 (bone_lord, Forge-Typ) deterministisch.
 * - Screenshots je Boss-Typ → shots/abnahme/m11-render3d-boss-sim-bind-*.png,
 *   JSON-Beleg → ~/games/.evidence/m11-render3d-boss-sim-bind/probe.json.
 *
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-render3d-bosssim-probe.mjs [--out <json>] [--shots <dir>]
 */
import { spawn } from "node:child_process";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-boss-sim-bind/probe.json")));
const SHOTS = resolve(arg("shots", join(REPO, "shots/abnahme")));
const PORT = 5330 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-render3d-bosssim] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootBossSimProbe } from "/src/render3d/bosses.ts";
bootBossSimProbe();
</script></body></html>`;

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

const result = {
  script: "scripts/m11-render3d-bosssim-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  simBind: { seed: 90210, tick: null, alive: null },
  bosses: {},
  shots: [],
  pass: false,
};

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO,
  stdio: ["ignore", "ignore", "inherit"],
});

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(resolve(EVIDENCE, ".."), { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.bossReady, null, { timeout: 60000 });
  const ready = await page.evaluate(() => window.__lf3d.bossReady);
  log(`Boss-Atlanten geladen: ${ready.loaded.join(", ")}, fehlend: ${ready.failed.join(", ") || "-"}`);

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  async function shotBoss(id, tag) {
    await page.evaluate((b) => window.__lf3d.setView(b), id);
    await new Promise((r) => setTimeout(r, 900));
    const p360 = join(SHOTS, `m11-render3d-boss-sim-bind-${tag}-640x360.png`);
    await page.screenshot({ path: p360 });
    await page.setViewportSize({ width: 1280, height: 720 });
    await new Promise((r) => setTimeout(r, 700));
    const p720 = join(SHOTS, `m11-render3d-boss-sim-bind-${tag}-1280x720.png`);
    await page.screenshot({ path: p720 });
    await page.setViewportSize({ width: 640, height: 360 });
    result.shots.push(p360, p720);
    const state = await page.evaluate(() => {
      const s = window.__lf3d.src();
      return { visible: window.__lf3d.visibleCount(), mirrorAlive: s.bossAliveCount(), tick: s.tick.value };
    });
    result.bosses[tag] = state;
    log(`${tag}: sichtbar=${state.visible}, mirrorAlive=${state.mirrorAlive}, tick=${state.tick}`);
  }

  // Typ 1 (Übergang/Bridge): Boss 0 (moor_queen) ECHT getaktet über 305 s —
  // Spawn über stepBossDirector bei Tick 18000, kein debug-Spawn.
  const ff = await page.evaluate(() => window.__lf3d.fastForward(305));
  result.simBind.tick = ff.tick;
  result.simBind.alive = ff.alive;
  log(`fastForward 305 s: tick=${ff.tick}, lebende Bosse=${ff.alive}`);
  if (ff.alive < 1) throw new Error("Boss 0 nach 305 s nicht gespawnt");
  await shotBoss("moor_queen", "moor-queen");

  // Typ 2 (Forge): Boss 1 (bone_lord) deterministisch über debugSpawnBoss.
  await page.evaluate(() => window.__lf3d.debugSpawnBoss(1));
  await shotBoss("bone_lord", "bone-lord");

  // Übersicht: beide Boss-Typen in einem Bild
  await page.evaluate(() => window.__lf3d.setView("overview"));
  await new Promise((r) => setTimeout(r, 900));
  const pOver = join(SHOTS, "m11-render3d-boss-sim-bind-overview-640x360.png");
  await page.screenshot({ path: pOver });
  result.shots.push(pOver);

  const mirror = await page.evaluate(() => window.__lf3d.mirror());
  result.mirrorAfter = mirror;
  result.pass = result.errors.length === 0 && result.rendererValid && ff.alive >= 1;
} catch (e) {
  result.errors.push(String(e));
} finally {
  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${EVIDENCE}`);
  if (browser) await browser.close();
  vite.kill();
}
if (!result.pass) {
  log(`FAIL: ${result.errors.join(" | ")}`);
  process.exitCode = 1;
} else {
  log("PASS");
}

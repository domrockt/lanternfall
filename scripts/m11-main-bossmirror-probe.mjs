#!/usr/bin/env node
/**
 * m11-main-bossmirror-probe.mjs — Lane m11-render3d-main-bossmirror-live (K5).
 *
 * Probe am ECHTEN Game-Entry (src/render3d/index.html?sim=bind — main.ts,
 * echte SimBindSource-Kette, kein Probe-Doppelbau). Belegt:
 * 1. Boss-Spawn (debugSpawnBoss → spawnBossAt, deterministisch) löst das
 *    HUD-BossBanner mit ECHTEN Daten aus: Name aus BOSSES (nicht Demo "KAEL"),
 *    HP-Ratio aus dem BossMirror, Phase active.
 * 2. Sync-Fehler je Frame = 0: je Sample-Frame werden HUD-Live-Felder
 *    (__lf3d.hud.lastState) gegen den BossMirror (__lf3d.bosses + slot-Daten
 *    über lastState selbst) verglichen — Zähler landet im JSON.
 * 3. post.render-tSec: __lf3d.post.tSec ist eine Zahl, plausibel (≈ animTime)
 *    und KEINE Konstante (zwei Sample-Frames unterschiedlich).
 * 4. iGPU-Pflicht: WebGL-Renderer-String im JSON (SwiftShader/llvmpipe = FAIL).
 * 5. 0 JS-Fehler (pageerror/console.error).
 *
 * Shots → shots/abnahme/m11-main-bossmirror-gameentry-*.png (Abnahme),
 * JSON → ~/games/.evidence/m11-render3d-main-bossmirror-live/probe.json.
 *
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-main-bossmirror-probe.mjs [--out <json>] [--shots <dir>]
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
const EVIDENCE = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-main-bossmirror-live/probe.json")),
);
const SHOTS = resolve(arg("shots", join(REPO, "shots/abnahme")));
const PORT = 5390 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-main-bossmirror] ${m}`);

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/main.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

const result = {
  script: "scripts/m11-main-bossmirror-probe.mjs",
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host (echtes Game-Entry, main.ts)",
  rendererString: null,
  rendererValid: false,
  errors: [],
  hud: { liveState: null, banner: null, syncErrors: 0, syncSamples: 0 },
  post: { tSec: [], renderMs: null, plausible: false, nonConstant: false },
  bosses: { alive: null, visible: null },
  shots: [],
  pass: false,
};

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(resolve(EVIDENCE, ".."), { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host`, {
    waitUntil: "load",
  });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.simSource?.injected, null, {
    timeout: 60000,
  });
  log("Game-Entry bootet mit gebundener Sim (?sim=bind) — main.ts, kein Doppelbau");

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  // Boss-Atlas laden lassen (Async-Pfad aus main.ts), dann Spawn.
  await page.waitForFunction(
    () => window.__lf3d.bosses && window.__lf3d.bosses.ready,
    null,
    { timeout: 60000 },
  );
  const spawnCount = await page.evaluate(() => window.__lf3d.bosses.spawn(0));
  result.bosses.alive = spawnCount;
  log(`Boss 0 gespawnt (Moorkönigin) — mirror alive=${spawnCount}`);

  // Ein paar Frames laufen lassen, Banner und Live-Zustand lesen.
  await new Promise((r) => setTimeout(r, 1200));
  const state = await page.evaluate(() => ({
    hud: window.__lf3d.hud.lastState(),
    banner: window.__lf3d.hud.banner(),
    visible: window.__lf3d.bosses.visible(),
    post: {
      tSec: window.__lf3d.post.tSec(),
      renderMs: window.__lf3d.post.renderMs(),
      animTime: window.__lf3d.simSource.animTime(),
    },
  }));
  result.hud.liveState = state.hud;
  result.hud.banner = state.banner;
  result.bosses.visible = state.visible;
  result.post.tSec.push(state.post.tSec, state.post.animTime);
  result.post.renderMs = state.post.renderMs;
  result.post.plausible =
    typeof state.post.tSec === "number" && Math.abs(state.post.tSec - state.post.animTime) < 0.5;
  log(`HUD live: phase=${state.hud?.bossPhase}, name=${state.hud?.bossName}, hp=${state.hud?.bossHpRatio}`);
  log(`post.tSec=${state.post.tSec?.toFixed?.(3)} (animTime=${state.post.animTime?.toFixed?.(3)}), renderMs avg=${state.post.renderMs?.avg?.toFixed?.(2)}`);

  // Sync-Fehler je Frame (Ziel 0): je Sample-Frame HUD-Felder ↔ BossMirror.
  for (let i = 0; i < 30; i++) {
    await page.evaluate(() => window.__lf3d.hud.lastState());
    const s = await page.evaluate(() => {
      const h = window.__lf3d.hud.lastState();
      return { phase: h?.bossPhase, name: h?.bossName ?? null, hp: h?.bossHpRatio ?? null, alive: window.__lf3d.bosses.alive() };
    });
    result.hud.syncSamples++;
    const active = s.alive > 0;
    if (active !== (s.phase === "active")) result.hud.syncErrors++;
    if (s.phase === "active" && !s.name) result.hud.syncErrors++;
    if (s.phase === "active" && !(s.hp > 0 && s.hp <= 1)) result.hud.syncErrors++;
    await new Promise((r) => setTimeout(r, 50));
  }
  // tSec NICHT konstant: zweiter Sample nach ~1,5 s.
  const t2 = await page.evaluate(() => window.__lf3d.post.tSec());
  result.post.tSec.push(t2);
  result.post.nonConstant = t2 !== result.post.tSec[0];

  // Abnahme-Shots: game-Kamera mit Banner (Banner muss lesbar sein).
  const shot1 = join(SHOTS, "m11-main-bossmirror-gameentry-boss-1280x720.png");
  await page.screenshot({ path: shot1 });
  result.shots.push(shot1);
  log(`Shot: ${shot1}`);

  const bannerOk =
    state.hud?.bossPhase === "active" &&
    state.hud?.bossName === "Moorkönigin" &&
    state.hud?.bossHpRatio > 0 &&
    state.hud?.bossHpRatio <= 1 &&
    state.banner?.title?.text === "MOORKÖNIGIN" &&
    (state.banner?.blocks?.length ?? 0) > 0;

  result.pass =
    result.rendererValid &&
    result.errors.length === 0 &&
    bannerOk &&
    result.hud.syncErrors === 0 &&
    result.post.plausible &&
    result.post.nonConstant &&
    typeof result.post.tSec[0] === "number";

  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2));
  log(`Beleg: ${EVIDENCE}`);
  log(`PASS=${result.pass} (bannerOk=${bannerOk}, syncErrors=${result.hud.syncErrors}, errors=${result.errors.length})`);
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2));
  console.error(`[m11-main-bossmirror] FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  vite.kill("SIGTERM");
}

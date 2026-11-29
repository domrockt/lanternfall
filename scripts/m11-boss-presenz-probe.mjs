#!/usr/bin/env node
/**
 * m11-boss-presenz-probe.mjs — Lane m11-render3d-boss-presenz (K1/K4).
 *
 * Boss-Präsenz im 3D-Proto: Spawn/Idle der Boss-Billboards im Chrome mit
 * iGPU-Pflicht (SwiftShader/llvmpipe = FAIL). KEIN main.ts-Edit: das Probe-HTML
 * wird per Route eingespielt und nutzt die Probe-Entries aus bosses.ts.
 *
 * Phasen (über --tag):
 * - before (K1, IST): bootBossSimProbe — spawnIntro=false (Default), Bridge-Boss
 *   statisch auf Frame 0, Forge-Boss 8-Frame-Zyklus, keine Einblend-Kurve.
 * - after (K4, SOLL): bootBossPresenzProbe — Präsenz-Bob (2-Frame-Zyklus +
 *   Höhe/Skalierung) und Spawn-Einblend-Kurve (Scale/Alpha-Ramp) aktiv.
 *
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-boss-presenz-probe.mjs [--tag before|after]
 *     [--out <json>] [--shots <dir>]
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

const TAG = arg("tag", "before");
const BEFORE = TAG === "before";
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(
  arg("out", join(homedir(), `games/.evidence/m11-render3d-boss-presenz/presenz-${TAG}.json`)),
);
const SHOTS = resolve(arg("shots", join(homedir(), "games/.evidence/m11-render3d-boss-presenz")));
const PORT = 5390 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-boss-presenz] ${m}`);

const BOOT = BEFORE ? "bootBossSimProbe" : "bootBossPresenzProbe";
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { ${BOOT} } from "/src/render3d/bosses.ts";
${BOOT}();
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
  script: "scripts/m11-boss-presenz-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  spawn: { tick: null, alive: null, spawnIntro: null },
  idle: {},
  presenz: null,
  spawnCurve: null,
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
  log(`vite auf :${PORT} (Boot: ${BOOT})`);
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

  async function shotBoss(id, name) {
    await page.evaluate((b) => window.__lf3d.setView(b), id);
    await new Promise((r) => setTimeout(r, 700));
    const p = join(SHOTS, `m11-boss-presenz-${TAG}-${name}-640x360.png`);
    await page.screenshot({ path: p });
    result.shots.push(p);
    log(`shot: ${p}`);
  }

  // Bridge-Boss 0 (moor_queen) ECHT getaktet: Spawn über stepBossDirector (Tick 18000).
  const ff = await page.evaluate(() => window.__lf3d.fastForward(305));
  result.spawn.tick = ff.tick;
  result.spawn.alive = ff.alive;
  if (ff.alive < 1) throw new Error("Boss 0 nach 305 s nicht gespawnt");
  result.spawn.spawnIntro = await page.evaluate(() => window.__lf3d.layer()?.spawnIntro ?? null);
  log(`fastForward 305 s: tick=${ff.tick}, lebende Bosse=${ff.alive}, spawnIntro=${result.spawn.spawnIntro}`);

  // Idle-State des Bridge-Bosses (statisch vs. Präsenz): UV-Zelle + Pose.
  result.idle.moorQueen = await page.evaluate(() => {
    const layer = window.__lf3d.layer();
    const e = layer.entries.find((en) => en.boss === "moor_queen");
    return {
      visible: e.mesh.visible,
      uvBase: [...e.mat.uniforms.uUvBase.value.toArray()],
      pos: [...e.mesh.position.toArray()].map((v) => +v.toFixed(4)),
      scale: [...e.mesh.scale.toArray()].map((v) => +v.toFixed(4)),
      alpha: e.mat.uniforms.uAlpha ? e.mat.uniforms.uAlpha.value : 1,
    };
  });
  await shotBoss("moor_queen", "moor-queen-idle");

  // Forge-Boss 1 (bone_lord) deterministisch spawnen; 2 s fast-forward, damit
  // Spawn-Intro (60 Ticks) abgeschlossen ist → Idle-State ist die Ruhelage.
  await page.evaluate(() => window.__lf3d.debugSpawnBoss(1));
  if (!BEFORE) await page.evaluate(() => window.__lf3d.fastForward(2));
  await new Promise((r) => setTimeout(r, 300));
  result.idle.boneLord = await page.evaluate(() => {
    const layer = window.__lf3d.layer();
    const e = layer.entries.find((en) => en.boss === "bone_lord");
    return {
      visible: e.mesh.visible,
      uvBase: [...e.mat.uniforms.uUvBase.value.toArray()],
      pos: [...e.mesh.position.toArray()].map((v) => +v.toFixed(4)),
      scale: [...e.mesh.scale.toArray()].map((v) => +v.toFixed(4)),
      alpha: e.mat.uniforms.uAlpha ? e.mat.uniforms.uAlpha.value : 1,
    };
  });
  await shotBoss("bone_lord", "bone-lord-idle");

  // SOLL (after): Präsenz-Pose über 2*Zyklus abtasten (deterministisch, Tick-basiert).
  if (!BEFORE) {
    result.presenz = await page.evaluate(() => window.__lf3d.presenzSample?.() ?? null);
    result.spawnCurve = await page.evaluate(() => window.__lf3d.spawnCurveSample?.() ?? null);
    // Mid-Curve-Shot: frischer Spawn, Screenshot mitten in der Einblendung
    await page.evaluate(() => window.__lf3d.debugSpawnBoss(3)); // bell_golem
    await new Promise((r) => setTimeout(r, 150));
    await shotBoss("bell_golem", "bell-golem-spawn-mid");
    await shotBoss("bone_lord", "bone-lord-spawn");
  }

  result.pass = result.errors.length === 0 && result.rendererValid;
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

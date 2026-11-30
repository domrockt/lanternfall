#!/usr/bin/env node
/**
 * m11-moorkoenig-procanim-probe.mjs — Lane m11-render3d-moorkoenig-procanim-bind.
 *
 * Beleg-Skript für die Bindung der Moorkönigin an das Prop-GLB (public/v2/
 * enemies/moor-queen/model.glb, Prop OHNE Rig aus Lane
 * m11-assets-moorkoenig-prop-anim, Konzept bc29 v1) mit prozeduraler
 * Schweb-Animation (Muster bell_golem, m11-bell-golem-procanim-probe.mjs).
 *
 * Läuft NACH dem Build der Lane (Prop-Bindung in src/render3d/bosses.ts).
 *
 * Kein FPS-Budget → kein flock. Phasen deterministisch über setPoseTick,
 * keine Wanduhr. Spawn-Intro-Moment t045 wie der boss-spawn-intro-Präzedenz
 * (Spawn + ~0,45 s = 27 Ticks).
 *
 * Outputs:
 *   shots/abnahme/m11-moorkoenig-procanim-phase-{0,36,72,108}.png   (git-tracked)
 *   shots/abnahme/m11-moorkoenig-procanim-spawn-t045.png            (git-tracked)
 *   ~/games/.evidence/m11-render3d-moorkoenig-procanim-bind/probe.json
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-moorkoenig-procanim-bind");
const SHOTS = resolve(REPO, "shots/abnahme");
const PORT = 5540 + Math.floor(Math.random() * 60);

/** Bewegungsphasen für die Shots (Sim-Ticks, deterministisch).
 *  Hover-Periode 144 Ticks (2,4 s @60 Hz), Kippen 240, Gleiten 360, Glow 96 —
 *  die Phasen zeigen Ruhelage / Hover an / Gegenphasen (alle Konstanten in
 *  bosses.ts gepinnt, Tests render3d-moorkoenig-procanim). */
const PHASES = [0, 36, 72, 108];
/** Spawn-Intro-Moment: 0,45 s nach Spawn = 27 Ticks (boss-spawn-intro-Präzedenz). */
const SPAWN_T045_TICKS = 27;
/** Dom-Band 12:15Z: Boss >= 15 % Bildhöhe bei dist ~25 m. */
const MIN_HEIGHT_FRAC = 0.15;

const log = (m) => console.log(`[m11-moorkoenig-procanim] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootMoorQueenPropProbe } from "/src/render3d/bosses.ts";
bootMoorQueenPropProbe();
</script></body></html>`;

async function waitForVite() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/bosses.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

const result = {
  script: "scripts/m11-moorkoenig-procanim-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  phases: [],
  spawnIntro: [],
  sizeGame25: null,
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
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await (async () => {
    try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
  })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__lf3d, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3d.propReady, null, { timeout: 60000 });
  const pr = await page.evaluate(() => window.__lf3d.propReady);
  log(`Prop-Bindung: source=${pr.source} fallback=${pr.fallback}`);
  result.propReady = pr;
  if (pr.source !== "prop") throw new Error(`FALLBACK aktiv: ${pr.source}`);

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));

  // --- Anim-Phasen (closeup, wie bell_golem-Präzedenz) ---
  for (const ticks of PHASES) {
    await page.evaluate((t) => window.__lf3d.setPoseTick(t), ticks);
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    const shotPath = join(SHOTS, `m11-moorkoenig-procanim-phase-${ticks}.png`);
    await page.screenshot({ path: shotPath });
    const pose = await page.evaluate(() => window.__lf3d.pose());
    result.phases.push({ tag: `phase-${ticks}`, ticks, pose, shot: shotPath });
    log(`Shot phase-${ticks} → ${shotPath} pose=${JSON.stringify(pose)}`);
  }

  // --- Spawn-Intro (boss-spawn-intro-Präzedenz): Aufbau-Momente + Komposition.
  // AD-Runde 1 (t045 zu dunkel, „Gestalt im Aufbau" nicht lesbar): die Intro-
  // Momente kommen im CLOSEUP (lesbar, gleiche Licht-Welt wie die Phasen),
  // die game25-Komposition (dist 25, Größen-Band) bleibt eigener Beleg.
  const beginSpawn = page.evaluate.bind(page);
  await beginSpawn(() => {
    window.__lf3d.setCam("closeup");
    window.__lf3d.beginSpawn(0);
  });
  for (const ticks of [15, 27]) {
    await page.evaluate((t) => window.__lf3d.setPoseTick(t), ticks);
    await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    const tag = ticks === 27 ? "t045" : "t015"; // 27 Ticks = 0,45 s (Präzedenz)
    const shotPath = join(SHOTS, `m11-moorkoenig-procanim-spawn-${tag}.png`);
    await page.screenshot({ path: shotPath });
    const layerState = await page.evaluate(() => {
      const l = window.__lf3d.layer();
      return { spawnIntro: l.spawnIntro, introSpawnTick: l.introSpawnTick, opacity: l.mat.opacity, scale: l.pivot.scale.x };
    });
    result.spawnIntro.push({ tag, poseTicks: ticks, ...layerState, shot: shotPath });
    log(`Shot spawn-${tag} → ${shotPath} layer=${JSON.stringify(layerState)}`);
  }
  // game25-Komposition (Spawn-Moment 0,45 s, dist 25 — wie der Präzedenz-Shot):
  await page.evaluate((t) => {
    window.__lf3d.setCam("game25");
    window.__lf3d.setPoseTick(t);
  }, SPAWN_T045_TICKS);
  await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
  const game25Shot = join(SHOTS, `m11-moorkoenig-procanim-spawn-t045-game25.png`);
  await page.screenshot({ path: game25Shot });
  result.spawnIntro.push({ tag: "t045-game25", poseTicks: SPAWN_T045_TICKS, shot: game25Shot });
  log(`Shot spawn-t045-game25 → ${game25Shot}`);

  // --- Größen-Band (Dom 12:15Z): Boss >= 15 % Bildhöhe bei dist ~25 m ---
  await page.evaluate(() => {
    window.__lf3d.setPoseTick(0); // Ruhelage (kein Hover-Lift, Intro beendet)
    window.__lf3d.layer().spawnIntro = false;
    window.__lf3d.layer().introSpawnTick = null;
  });
  await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
  const size = await page.evaluate(() => window.__lf3d.screenRect());
  result.sizeGame25 = { ...size, band: { minFrac: MIN_HEIGHT_FRAC, distM: 25 }, ok: size.heightFrac >= MIN_HEIGHT_FRAC };
  log(`Größe @game25: heightFrac=${size.heightFrac.toFixed(4)} (Band >= ${MIN_HEIGHT_FRAC}) → ${result.sizeGame25.ok ? "OK" : "FAIL"}`);

  result.pass =
    result.errors.length === 0 &&
    result.rendererValid &&
    result.phases.length >= 3 &&
    result.spawnIntro.length >= 3 &&
    result.spawnIntro.some((s) => s.tag === "t045" && s.spawnIntro === true) &&
    result.sizeGame25.ok;
  writeFileSync(join(EVIDENCE, "procanim-probe.json"), JSON.stringify(result, null, 2) + "\n");
  if (!result.pass) {
    log(`FAIL (errors: ${result.errors.join("; ") || "keine"})`);
    process.exitCode = 1;
  } else log("PASS");
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  writeFileSync(join(EVIDENCE, "procanim-probe.json"), JSON.stringify(result, null, 2) + "\n");
  log(`FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}

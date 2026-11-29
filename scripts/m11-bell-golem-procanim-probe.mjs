#!/usr/bin/env node
/**
 * m11-bell-golem-procanim-probe.mjs — Lane m11-render3d-bell-golem-procanim.
 *
 * Beleg-Skript für die Bindung des bell_golem-Prop-GLB (public/v2/bosses/
 * bell_golem/model.glb, Prop OHNE Rig aus Konzept 53f7, Lane
 * m11-assets-bell-golem-prop) mit prozeduraler Boss-Animation.
 *
 * Modi:
 *   node scripts/m11-bell-golem-procanim-probe.mjs --before
 *     Ist-Stand: bell_golem als v1-Sprite-Billboard (bootBossesProbe,
 *     setView("bell_golem")) → Vorher-Shot NUR nach ~/games/.evidence/.
 *
 *   node scripts/m11-bell-golem-procanim-probe.mjs
 *     Nachher: bootBellGolemPropProbe (Prop-GLB + Prozedural-Pose aus dem
 *     Sim-Tick) → ≥3 Bewegungsphasen als Abnahme-Shots nach
 *     shots/abnahme/m11-bell-golem-procanim-phase-*.png (git-tracked) +
 *     Mess-JSON nach ~/games/.evidence/.
 *
 * Kein FPS-Budget → kein flock. Phasen deterministisch über setPoseTick,
 * keine Wanduhr.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-bell-golem-procanim");
const SHOTS = resolve(REPO, "shots/abnahme");
const PORT = 5540 + Math.floor(Math.random() * 60);
const BEFORE = process.argv.includes("--before");

/** Bewegungsphasen für die Nachher-Shots (Sim-Ticks, deterministisch).
 *  Sway-Periode 120 Ticks (2 s @60 Hz) → Viertelperioden zeigen links/
 *  neutral/rechts plus Bob-Phasen. In bosses.ts gepinnt (BELL_SWAY_*). */
const PHASES = [0, 30, 60, 90];

const log = (m) => console.log(`[m11-bell-golem-procanim] ${m}`);

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { ${BEFORE ? "bootBossesProbe" : "bootBellGolemPropProbe"} } from "/src/render3d/bosses.ts";
${BEFORE ? "bootBossesProbe();\nwindow.__lf3d.then && window.__lf3d.bossReady;" : "bootBellGolemPropProbe();"}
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
  script: "scripts/m11-bell-golem-procanim-probe.mjs",
  mode: BEFORE ? "before" : "after",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  phases: [],
  pass: false,
};

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO,
  stdio: ["ignore", "ignore", "inherit"],
});

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT} (mode=${result.mode})`);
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
  if (BEFORE) {
    await page.waitForFunction(() => window.__lf3d.bossReady, null, { timeout: 60000 });
    await page.evaluate(() => window.__lf3d.setView("bell_golem"));
  } else {
    await page.waitForFunction(() => window.__lf3d.propReady, null, { timeout: 60000 });
    const pr = await page.evaluate(() => window.__lf3d.propReady);
    log(`Prop-Bindung: source=${pr.source} fallback=${pr.fallback}`);
    result.propReady = pr;
    if (pr.source !== "prop") throw new Error(`FALLBACK aktiv: ${pr.source}`);
  }

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString) && result.rendererString !== "unknown";
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));

  const phases = BEFORE ? [["before", null]] : PHASES.map((t) => [`phase-${t}`, t]);
  for (const [tag, ticks] of phases) {
    if (ticks !== null) {
      await page.evaluate((t) => window.__lf3d.setPoseTick(t), ticks);
      await page.evaluate(() => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
    }
    const shotPath = BEFORE ? join(EVIDENCE, `before-v1-sprite.png`) : join(SHOTS, `m11-bell-golem-procanim-${tag}.png`);
    await page.screenshot({ path: shotPath });
    const pose = ticks !== null ? await page.evaluate(() => window.__lf3d.pose()) : null;
    result.phases.push({ tag, ticks, pose, shot: shotPath });
    log(`Shot ${tag} → ${shotPath}${pose ? ` pose=${JSON.stringify(pose)}` : ""}`);
  }

  result.pass = result.errors.length === 0 && result.rendererValid && result.phases.length >= (BEFORE ? 1 : 3);
  writeFileSync(join(EVIDENCE, `procanim-probe-${result.mode}.json`), JSON.stringify(result, null, 2) + "\n");
  if (!result.pass) {
    log(`FAIL (errors: ${result.errors.join("; ") || "keine"})`);
    process.exitCode = 1;
  } else log("PASS");
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  writeFileSync(join(EVIDENCE, `procanim-probe-${result.mode}.json`), JSON.stringify(result, null, 2) + "\n");
  log(`FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}

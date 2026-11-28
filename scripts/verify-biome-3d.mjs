/**
 * verify-biome-3d.mjs — Budget- + Zonen-Belege für Lane m11-world-biome (K3).
 *
 * Eigenes Probe-Skript (verify-3d.mjs bleibt unangetastet — Merge-Area proto-spike).
 * Prüft (Leitfaden §10/§11):
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig)
 * - Draw Calls ≤ 120, Dreiecke ≤ 250.000, JS pro Frame ≤ 5 ms
 * - Zonen-Shots an drei reinen Zonen-Kernen (moor/heide/stein, gleicher Seed 4242)
 * - 0 JS-Fehler
 * Rohdaten: ~/games/.evidence/m11-world-biome/verify-biome-3d.json
 * Abnahme-Shots: shots/abnahme/biome-{moor,heide,stein}.png
 *
 * Aufruf: node scripts/verify-biome-3d.mjs
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const PORT = 5211;
const REPO = "/home/ai/games/lf-lanes/m11-world-biome";
const EVIDENCE = "/home/ai/games/.evidence/m11-world-biome";

const BUDGET = { drawCalls: 120, triangles: 250000, jsMs: 5 };
/** Reine Zonen-Kerne (Sweep über biomeWeights, Seed 4242 — siehe Lane-Doku). */
const ZONES = [
  { name: "moor", x: -800, z: -800 },
  { name: "heide", x: -705, z: -800 },
  { name: "stein", x: -505, z: 215 },
];
const ZONE_NAMES = ["moor", "heide", "stein"];

const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const fails = [];
const result = {
  script: "scripts/verify-biome-3d.mjs",
  at: new Date().toISOString(),
  budget: BUDGET,
  seed: 4242,
  errors: [],
  zones: [],
};

try {
  await waitReady();
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(`${REPO}/shots/abnahme`, { recursive: true });

  const browser = await chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => result.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(m.text()); });

  // --- 1) Budget-Lauf: Normalszene (bewegter Mock-Spieler), 640×360 ---
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForTimeout(2500); // Warmup (Shader-Compile, Texturen)

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  if (!result.rendererString || result.rendererString === "unknown") {
    fails.push("Renderer-String nicht lesbar (Pflicht)");
  } else if (/swiftshader|llvmpipe|software/i.test(result.rendererString)) {
    fails.push(`ungültiger Renderer: ${result.rendererString} (SwiftShader = ungültig)`);
  }

  const times = await page.evaluate(() => new Promise((res) => {
    const samples = [];
    let last = performance.now();
    function tick(t) {
      samples.push(t - last);
      last = t;
      if (performance.now() - start < 4000) requestAnimationFrame(tick);
      else res(samples);
    }
    const start = performance.now();
    requestAnimationFrame(tick);
  }));
  const medFrame = median(times);
  result.fps = { frames: times.length, medianFrameMs: +medFrame.toFixed(2), medianFps: +(1000 / medFrame).toFixed(1) };

  const info = await page.evaluate(() => {
    const h = window.__lf3d;
    return {
      calls: h.info.render.calls,
      triangles: h.info.render.triangles,
      textures: h.info.memory.textures,
      jsMs: h.jsMs(),
      lowRes: h.lowRes,
    };
  });
  result.budgetIst = info;
  if (info.calls > BUDGET.drawCalls) fails.push(`Draw Calls ${info.calls} > ${BUDGET.drawCalls}`);
  if (info.triangles > BUDGET.triangles) fails.push(`Dreiecke ${info.triangles} > ${BUDGET.triangles}`);
  if (info.jsMs.avg > BUDGET.jsMs) fails.push(`JS-Frame ${info.jsMs.avg.toFixed(2)} ms > ${BUDGET.jsMs} ms`);

  // --- 2) Zonen-Shots: feste Weltpositionen, Basis-Mood + Biom-Tint ---
  for (const z of ZONES) {
    await page.goto(
      `http://127.0.0.1:${PORT}/src/render3d/index.html?hold=1&tp=${z.x},${z.z}`,
      { waitUntil: "load" },
    );
    await page.waitForTimeout(1800); // Ring + Warmup an der neuen Position
    const pos = await page.evaluate(() => window.__lf3d.probePos());
    result.zones.push({ ...z, player: pos, dominant: ZONE_NAMES[pos.biome.indexOf(Math.max(...pos.biome))] });
    const canvasEl = page.locator("canvas");
    await canvasEl.screenshot({ path: `${REPO}/shots/abnahme/biome-${z.name}.png` });
    await canvasEl.screenshot({ path: `${EVIDENCE}/biome-${z.name}.png` });
  }

  // --- 3) Horizont-Shot (art-director Nachbesserung): flacherer Blick →
  //     Distanznebel + Hintergrund zeigen den Biom-Tint über der Zone. ---
  await page.goto(
    `http://127.0.0.1:${PORT}/src/render3d/index.html?hold=1&tp=${ZONES[0].x},${ZONES[0].z}&tilt=22`,
    { waitUntil: "load" },
  );
  await page.waitForTimeout(1800);
  result.horizonShot = {
    zone: "moor",
    tiltDeg: 22,
    player: await page.evaluate(() => window.__lf3d.probePos()),
  };
  const canvasEl = page.locator("canvas");
  await canvasEl.screenshot({ path: `${REPO}/shots/abnahme/biome-fog-horizon.png` });
  await canvasEl.screenshot({ path: `${EVIDENCE}/biome-fog-horizon.png` });

  await browser.close();
} catch (e) {
  fails.push(`Skriptfehler: ${e}`);
} finally {
  server.kill("SIGTERM");
}

if (result.errors.length > 0) fails.push(`${result.errors.length} JS-Fehler: ${result.errors[0]}`);
result.passed = fails.length === 0;
result.fails = fails;
writeFileSync(`${EVIDENCE}/verify-biome-3d.json`, JSON.stringify(result, null, 2));
process.stdout.write(JSON.stringify({ passed: result.passed, fails, renderer: result.rendererString, fps: result.fps, budgetIst: result.budgetIst, zones: result.zones.map((z) => `${z.name}@${z.x},${z.z} dom=${z.dominant}`) }, null, 1));
process.exitCode = result.passed ? 0 : 1;

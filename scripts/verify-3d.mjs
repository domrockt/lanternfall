/**
 * verify-3d.mjs — Renderer-Abnahme für den HD-2D-Spike (M11-proto, Karte K4).
 *
 * Prüft (Leitfaden §10/§11):
 * - Szene lädt, 0 JS-/WebGL-Fehler
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig)
 * - Draw Calls ≤ 120, Dreiecke ≤ 250.000, JS pro Frame ≤ 5 ms (renderer.info + Frame-Messung)
 * - FPS-Median über 5 s auf dem Host (Ziel 60, harte Grenze 55 wie v1)
 * - Screenshots 640×360 und 960×540 (Qualität mittel/hoch) → shots/abnahme/
 * Rohdaten: ~/games/.evidence/m11-proto-spike/verify-3d.json
 *
 * Aufruf: node scripts/verify-3d.mjs
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const PORT = 5199;
const REPO = "/home/ai/games/lf-lanes/m11-proto-spike";
const EVIDENCE = "/home/ai/games/.evidence/m11-proto-spike";

const BUDGET = { drawCalls: 120, triangles: 250000, jsMs: 5, fpsHard: 55, fpsTarget: 60 };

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

async function measure(page, ms) {
  return page.evaluate((duration) => new Promise((res) => {
    const times = [];
    let last = performance.now();
    function tick(t) {
      times.push(t - last);
      last = t;
      if (t - start < duration) requestAnimationFrame(tick);
      else res(times);
    }
    const start = performance.now();
    requestAnimationFrame(tick);
  }), ms);
}

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const fails = [];
const result = {
  script: "scripts/verify-3d.mjs",
  at: new Date().toISOString(),
  budget: BUDGET,
  errors: [],
};

try {
  await waitReady();
  mkdirSync(`${EVIDENCE}`, { recursive: true });
  mkdirSync(`${REPO}/shots/abnahme`, { recursive: true });

  const browser = await chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => result.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(m.text()); });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForTimeout(2500); // Warmup (Shader-Compile, Atlas)

  // Renderer-String (Pflicht)
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  if (!result.rendererString || result.rendererString === "unknown") {
    fails.push("Renderer-String nicht lesbar (Pflicht, Dom 19:20Z)");
  } else if (/swiftshader|llvmpipe|software/i.test(result.rendererString)) {
    fails.push(`ungültiger Renderer: ${result.rendererString} (SwiftShader = ungültig, Dom 19:20Z)`);
  }

  // FPS über 5 s + Budget-Werte
  const times = await measure(page, 5000);
  const fps = 1000 / median(times);
  result.fps = {
    frames: times.length,
    medianFrameMs: +median(times).toFixed(2),
    medianFps: +fps.toFixed(1),
    minFps: +(1000 / Math.max(...times)).toFixed(1),
    windowMs: 5000,
  };

  const info = await page.evaluate(() => {
    const h = window.__lf3d;
    return {
      calls: h.info.render.calls,
      triangles: h.info.render.triangles,
      textures: h.info.memory.textures,
      geometries: h.info.memory.geometries,
      jsMs: h.jsMs(),
      lowRes: h.lowRes,
    };
  });
  result.budgetIst = info;

  if (info.calls > BUDGET.drawCalls) fails.push(`Draw Calls ${info.calls} > ${BUDGET.drawCalls}`);
  if (info.triangles > BUDGET.triangles) fails.push(`Dreiecke ${info.triangles} > ${BUDGET.triangles}`);
  if (info.jsMs.avg > BUDGET.jsMs) fails.push(`JS-Frame ${info.jsMs.avg.toFixed(2)} ms > ${BUDGET.jsMs} ms`);
  if (fps < BUDGET.fpsHard) fails.push(`FPS-Median ${fps.toFixed(1)} < ${BUDGET.fpsHard}`);
  if (result.errors.length > 0) fails.push(`${result.errors.length} JS-Fehler: ${result.errors[0]}`);

  // Abnahme-Screenshots: 640×360 (mittel) und 960×540 (hoch)
  const canvasEl = page.locator("canvas");
  await canvasEl.screenshot({ path: `${REPO}/shots/abnahme/verify3d-640x360.png` });
  await page.evaluate(() => window.__lf3d.setResolution(960, 540));
  await page.waitForTimeout(800);
  await canvasEl.screenshot({ path: `${REPO}/shots/abnahme/verify3d-960x540.png` });
  const infoHigh = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    triangles: window.__lf3d.info.render.triangles,
    lowRes: window.__lf3d.lowRes,
  }));
  result.budgetIstHoch960 = infoHigh;

  await browser.close();
} catch (e) {
  fails.push(`Skriptfehler: ${e}`);
} finally {
  server.kill("SIGTERM");
}

result.passed = fails.length === 0;
result.fails = fails;
writeFileSync(`${EVIDENCE}/verify-3d.json`, JSON.stringify(result, null, 2));
process.stdout.write(JSON.stringify({ passed: result.passed, fails, renderer: result.rendererString, fps: result.fps, budgetIst: result.budgetIst }, null, 1));
process.exitCode = result.passed ? 0 : 1;

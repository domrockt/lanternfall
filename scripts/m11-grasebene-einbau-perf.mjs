#!/usr/bin/env node
/**
 * m11-grasebene-einbau-perf.mjs — Lane m11-render3d-grasebene-einbau (K3).
 *
 * FPS-A/B der Gras-Ebene im ECHTEN v2-Entry (src/render3d/index.html?sim=bind)
 * bei 640x360, in EINEM Browser-Lauf (gleiche Host-Last, gleiche Session):
 *   1) Gras AN   (Default-Pfad, main.ts-Verdrahtung)
 *   2) Gras AUS  (__lf3d.grass.setVisible(false) — gleiche Szene, gleicher
 *                 Frame-Pfad, nur die Ebene ist nicht im Draw)
 *   3) Gras AN   (Wiederholung — Streuung sichtbar)
 * Je Fenster: fpsMin/fpsAvg (1-s-Buckets, Minimum zählt), Draw-Calls/Tris,
 * 0 JS-Fehler, Renderer-String (SwiftShader = ungueltig).
 *
 * ECHTZEIT-Messung -> IMMER unter der Mess-Sperre:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-grasebene-einbau-perf.mjs
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const arg = (n, f) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : f;
};
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-grasebene-einbau")));
const VW = 640;
const VH = 360;
const SECONDS = Number(arg("seconds", "8")) || 8;
const REPO = resolve(new URL("..", import.meta.url).pathname);
const PORT = 6800 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "ignore"] },
);

async function waitReady() {
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(`${BASE}/src/render3d/index.html`)).ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

async function measure(page, seconds) {
  return page.evaluate(async (sec) => {
    const buckets = [];
    let frames = 0;
    let bucketFrames = 0;
    const start = performance.now();
    let bucketStart = start;
    let last = start;
    let worst = 0;
    const calls = [];
    const tris = [];
    await new Promise((res) => {
      const tick = (now) => {
        const dt = now - last;
        last = now;
        if (frames > 0) worst = Math.max(worst, dt);
        frames++;
        bucketFrames++;
        calls.push(window.__lf3d.info.render.calls);
        tris.push(window.__lf3d.info.render.triangles);
        if (now - bucketStart >= 1000) {
          buckets.push((bucketFrames * 1000) / (now - bucketStart));
          bucketFrames = 0;
          bucketStart = now;
        }
        if (now - start < sec * 1000) requestAnimationFrame(tick);
        else res(null);
      };
      requestAnimationFrame(tick);
    });
    const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    return {
      fpsMin: Math.round(Math.min(...buckets) * 10) / 10,
      fpsAvg: Math.round(avg(buckets) * 10) / 10,
      fpsBuckets: buckets.map((b) => Math.round(b * 10) / 10),
      worstFrameMs: Math.round(worst * 10) / 10,
      calls: Math.round(avg(calls) * 10) / 10,
      triangles: Math.round(avg(tris)),
    };
  }, seconds);
}

const result = { lane: "m11-render3d-grasebene-einbau", viewport: [VW, VH], seconds: SECONDS, windows: [], errors: [] };
let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = (() => { try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); } })();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${BASE}/src/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 30000 });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  // Tor der Lane: echte iGPU (Doku fordert Mesa Intel; SwiftShader/llvmpipe
  // sind ungueltig, "unknown" ebenfalls).
  result.rendererValid = /Mesa Intel/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer (Mesa Intel erwartet): ${result.rendererString}`);
  await page.waitForTimeout(2500); // Warmlauf

  const run = async (label, visible) => {
    const vis = await page.evaluate((v) => window.__lf3d.grass.setVisible(v), visible);
    await page.waitForTimeout(700); // 1-2 Frames Einschwingen
    const m = await measure(page, SECONDS);
    result.windows.push({ label, grassVisible: vis, ...m });
  };
  await run("grass-on-1", true);
  await run("grass-off", false);
  await run("grass-on-2", true);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const outPath = resolve(OUT, "grasebene-perf.json");
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  rendererString: result.rendererString,
  windows: result.windows.map((w) => `${w.label}: fpsMin=${w.fpsMin} avg=${w.fpsAvg} calls=${w.calls} tris=${w.triangles}`),
  errors: result.errors,
  json: outPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);

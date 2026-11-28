#!/usr/bin/env node
// K4-Messung: iGPU-Container-FPS der Worldgen-Preview (Leitfaden §11).
// Aufruf: flock /home/ai/games/.lf-perf.lock node src/worldgen/preview/measure.mjs \
//           --root <repo-root> --tag <name> [--url <pfadZurPreviewHtml>]
// Kein SwiftShader zulässig (Renderer-String-Pflicht). Schreibt
// ~/games/.evidence/m11-world-ground-mood/perf-<tag>.json
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const args = process.argv.slice(2);
const get = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const ROOT = get("--root", process.cwd());
const TAG = get("--tag", "after");
const URL_PATH = get("--url", "/src/worldgen/preview/preview.html");
const PORT = 5311;
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-world-ground-mood");

const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("/usr/lib/node_modules/playwright");
}

const vite = spawn("node", [join(ROOT, "node_modules/.bin/vite"), "--port", String(PORT), "--strictPort"], {
  cwd: ROOT,
  stdio: "ignore",
});
let up = false;
const deadline = Date.now() + 30000;
while (Date.now() < deadline) {
  try {
    await fetch(`http://[::1]:${PORT}/`);
    up = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}
if (!up) {
  console.error("vite nicht gestartet");
  vite.kill("SIGKILL");
  process.exit(1);
}

try {
  const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  await page.goto(`http://localhost:${PORT}${URL_PATH}`, { waitUntil: "networkidle" });
  await page.waitForFunction("window.__preview && window.__preview.ready === true", null, { timeout: 30000 });

  const out = [];
  for (const cam of ["overview", "close", "shore"]) {
    await page.evaluate((c) => window.__preview.setCamera(c), cam);
    await page.waitForTimeout(300);
    const samples = await page.evaluate(
      `new Promise((resolve) => {
        const deltas = [];
        let last = performance.now();
        const start = last;
        function tick(t) {
          deltas.push(t - last);
          last = t;
          if (t - start < 8000) requestAnimationFrame(tick);
          else resolve(deltas);
        }
        requestAnimationFrame(tick);
      })`,
    );
    const sorted = [...samples].sort((a, b) => a - b);
    const p = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const stats = await page.evaluate(() => ({
      drawCalls: window.__preview.drawCalls(),
      terrainTris: window.__preview.terrainTris,
      propTris: window.__preview.propTris,
      instanceCount: window.__preview.instanceCount,
      detailCount: window.__preview.detailCount,
    }));
    out.push({
      cam,
      frames: samples.length,
      fpsAvg: +(1000 / (samples.reduce((a, b) => a + b, 0) / samples.length)).toFixed(1),
      frameP50: +p(0.5).toFixed(2),
      frameP95: +p(0.95).toFixed(2),
      frameMax: +sorted[sorted.length - 1].toFixed(2),
      ...stats,
    });
  }

  const gl = await page.evaluate(() => {
    const c = document.getElementById("gl").getContext("webgl2");
    const ext = c.getExtension("WEBGL_debug_renderer_info");
    return String(c.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  });
  const evidence = {
    when: new Date().toISOString(),
    tag: TAG,
    renderer: gl,
    rendererValid: !/swiftshader|llvmpipe|software|basic render/i.test(gl),
    jsErrors,
    jsErrorCount: jsErrors.length,
    cams: out,
  };
  mkdirSync(EVIDENCE, { recursive: true });
  const jsonPath = join(EVIDENCE, `perf-${TAG}.json`);
  writeFileSync(jsonPath, JSON.stringify(evidence, null, 2));
  console.log(`OK → ${jsonPath}`);
  console.log(JSON.stringify(out.map((o) => ({ cam: o.cam, fpsAvg: o.fpsAvg, p95: o.frameP95 }))));
  if (jsErrors.length > 0) {
    console.error("JS-FEHLER: " + jsErrors.join(" | "));
    await browser.close();
    vite.kill("SIGKILL");
    process.exit(1);
  }
  await browser.close();
} finally {
  vite.kill("SIGKILL");
}

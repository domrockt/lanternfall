/**
 * scripts/m11-worldfield-water-probe.mjs — Lane m11-render3d-worldfield-water-anim (K4).
 *
 * Animations-Probe für das ECHTE Spielwasser (WorldField, src/render3d/worldfield.ts —
 * dasselbe Shader-Material wie main.ts; KEIN Post-Pass, Tonung/Grade bleiben außen vor,
 * Metrics auf dem rohen Frame-Buffer, Vorher/Nachher über denselben Pfad vergleichbar):
 *  - 12 Festzeit-Frames (t = 0 … 2.75 s, Δt 0.25 s) bei FIXER Kamera →
 *    Pixel-Diff je Framepaar muss > 0 sein (Anim-Beweis, Abnahme-Kriterium).
 *  - Near-White-Korridor: Anteil Near-White-Pixel (r,g,b ≥ 240) je Frame —
 *    darf gegenüber der Vorher-Baseline nicht steigen (gamma-korrigiert ≈ Post 1/2.2).
 *  - Luma: mittlere Rec.709-Luminanz (gamma-korrigiert) je Frame — Vorher/Nachher-Log
 *    für die moor-nahband-Regel (Nahband-Luminanz nicht verschlechtern).
 *  - Burst-FPS: 4-s-rAF-Loop mit laufender Zeit (Echtzeit-Animation) —
 *    Vergleich gegen Vorher-Baseline (Mess-Sperre: flock nur hierfür).
 *  - Determinismus: 2× frameAt(7.25) bitgleich.
 *  - Renderer-String-Check: kein SwiftShader/llvmpipe.
 *
 * Belege nach ~/games/.evidence/m11-render3d-worldfield-water-anim/ (nicht git).
 * Läuft mit cwd = Worktree-Wurzel (Vite-Root); für die Baseline-Messung mit
 * cwd = Basis-Worktree aufrufen. OUT überschreibbar: WORLDFIELD_PROBE_OUT.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const OUT = process.env.WORLDFIELD_PROBE_OUT
  ? resolve(process.env.WORLDFIELD_PROBE_OUT)
  : resolve(process.env.HOME, "games/.evidence/m11-render3d-worldfield-water-anim");
const VW = 512;
const VH = 288;
const FRAMES = 12;
const DT = 0.25;
const BURST_MS = 4000;

const result = {
  lane: "m11-render3d-worldfield-water-anim",
  cwd: process.cwd(),
  frames: FRAMES,
  dt: DT,
  errors: [],
  anim: [],
  nearWhite: [],
  luma: [],
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { WorldField, findWalkableAnchor, findShore, heightNearest, cellAt } from "/src/render3d/worldfield.ts";
import { CELL_WATER } from "/src/worldgen/terrain.ts";

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(${VW}, ${VH});
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, ${VW} / ${VH}, 0.1, 400);

const world = new WorldField(null);
scene.add(world.group);

// Ufer-Kamera: Land im Osten, Blick über das Wasser (wie m11-render3d-wateranim-probe).
const anchor = findWalkableAnchor();
const shore = findShore(anchor.x, anchor.z);
{
  const h = heightNearest(shore.x + 10, shore.z);
  camera.position.set(shore.x + 10, h + 5, shore.z);
  camera.lookAt(shore.x - 2, 0, shore.z);
  camera.updateProjectionMatrix();
}
const lantern = new THREE.Vector3(shore.x + 2, 1.7, shore.z);

// Wasser-Anteil im Bild (Diagnose): Anteil der Frames, deren untere Bildhälfte
// auf Wasserzellen liegt — nur Log, kein Kriterium.
let waterCells = 0;
for (let x = 0; x < 96; x++) for (let z = 0; z < 96; z++) if (cellAt(x, z) === CELL_WATER) waterCells++;

function frameAt(t) {
  camera.updateMatrixWorld();
  world.update(camera.position, lantern, t);
  renderer.render(scene, camera);
  return glCanvas.toDataURL("image/png");
}

// 2D-Kopie für Pixel-Messung (WebGL-Canvas ist nach toDataURL nicht lesbar genug).
const meas = document.createElement("canvas");
meas.width = ${VW}; meas.height = ${VH};
const mctx = meas.getContext("2d", { willReadFrequently: true });

// Pixel-Diff gegen den VORHERIGEN Frame (Kamera fix ⇒ jede Differenz = Anim).
// Luma/Near-White gamma-korrigiert (≈ Post 1/2.2) — roher Buffer ist toLinear'd.
let prev = null;
function measure() {
  mctx.drawImage(glCanvas, 0, 0, ${VW}, ${VH});
  const d = mctx.getImageData(0, 0, ${VW}, ${VH}).data;
  let sum = 0, diffPx = 0, nearWhite = 0, lumaSum = 0;
  const N = d.length / 4;
  for (let i = 0; i < N; i++) {
    let r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
    const R = Math.pow(r, 1 / 2.2) * 255, G = Math.pow(g, 1 / 2.2) * 255, B = Math.pow(b, 1 / 2.2) * 255;
    if (R >= 240 && G >= 240 && B >= 240) nearWhite++;
    lumaSum += 0.2126 * R + 0.7152 * G + 0.0722 * B;
    if (prev) {
      const m = Math.abs(d[i * 4] - prev[i * 4]) + Math.abs(d[i * 4 + 1] - prev[i * 4 + 1]) + Math.abs(d[i * 4 + 2] - prev[i * 4 + 2]);
      sum += m;
      if (m > 12) diffPx++;
    }
  }
  prev = d.slice();
  return { diffMean: sum / N, diffPixels: diffPx, nearWhiteFrac: nearWhite / N, lumaMean: lumaSum / N };
}

// Festzeit-Frames: deterministisch, mit Diff je Schritt.
const framePngs = [];
window.__anim = [];
for (let k = 0; k < ${FRAMES}; k++) {
  frameAt(k * ${DT});
  const m = measure();
  window.__anim.push({ step: k, ...m });
  framePngs.push(glCanvas.toDataURL("image/png"));
}

// Determinismus: gleiche Zeit ⇒ bitgleich.
const pngA = frameAt(7.25);
const pngB = frameAt(7.25);

// Burst-FPS: Echtzeit-Loop mit wachsender Zeit (echte Animation, keine Festzeit).
const burst = await new Promise((res) => {
  const t0 = performance.now();
  let n = 0;
  function loop(now) {
    const t = (now - t0) / 1000;
    frameAt(t);
    n++;
    if (now - t0 < ${BURST_MS}) requestAnimationFrame(loop);
    else res({ fps: n / ((now - t0) / 1000), frames: n, seconds: (now - t0) / 1000 });
  }
  requestAnimationFrame(loop);
});

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  anchor,
  shore,
  waterCells,
  anim: window.__anim,
  framePngs,
  determinismIdentical: pngA === pngB,
  burst,
};
window.__probeReady = true;
</script>
</body></html>`;

// ---------- Vite-Dev-Server (Middleware) + statischer HTTP-Host ---------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/__probe")) {
    viteServer
      .transformIndexHtml("/__probe", PAGE)
      .then((html) => {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      })
      .catch((e) => {
        res.statusCode = 500;
        res.end(String(e));
      });
    return;
  }
  viteServer.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end();
  });
});

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probe = await page.evaluate(() => window.__probe);
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${probe.rendererString}`);
  result.anchor = probe.anchor;
  result.shore = probe.shore;
  result.waterCells = probe.waterCells;
  result.anim = probe.anim;
  result.nearWhite = probe.anim.map((m) => m.nearWhiteFrac);
  result.luma = probe.anim.map((m) => m.lumaMean);
  result.determinism = { method: "2× frameAt(7.25) in-page, bitgleich", identical: probe.determinismIdentical };
  result.burst = probe.burst;

  // Frames nach OUT (Beleg).
  probe.framePngs.forEach((png, i) => {
    writeFileSync(resolve(OUT, `frame-${String(i).padStart(2, "0")}.png`), Buffer.from(png.split(",")[1], "base64"));
  });
  result.frameFiles = probe.framePngs.length;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  await Promise.resolve(viteServer.close()).catch(() => {});
}

// Abnahme-Kriterien (K4-Vertrag):
const anim = result.anim ?? [];
const meanLuma = anim.length ? anim.reduce((a, m) => a + m.lumaMean, 0) / anim.length : 0;
result.lumaMean = meanLuma;
result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism.identical === true &&
  anim.length === FRAMES &&
  anim.slice(1).every((m) => m.diffPixels > 0) &&
  result.burst?.fps > 0;

writeFileSync(resolve(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  lane: result.lane,
  cwd: result.cwd,
  pass: result.pass,
  rendererString: result.rendererString,
  waterCells: result.waterCells,
  diffPixels: anim.map((m) => m.diffPixels),
  nearWhiteMean: anim.length ? anim.reduce((a, m) => a + m.nearWhiteFrac, 0) / anim.length : null,
  lumaMean: meanLuma,
  determinism: result.determinism,
  burst: result.burst,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

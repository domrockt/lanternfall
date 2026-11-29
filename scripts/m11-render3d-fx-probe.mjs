/**
 * m11-render3d-fx-probe.mjs — Lane m11-render3d-fx-layer (K3).
 *
 * Probe für die Effekt-Licht-Ebene (src/render3d/fx.ts) gegen Budget §10
 * (V2-HD2D-Leitfaden): füttert einen SimEventRing mit Szenario
 * (10 HIT / 5 DEATH / 1 CHEST_OPEN / 1 BOSS), rendert headless und misst
 * Draw-Calls / Dreiecke / JS-Zeit. Vorher-Referenz "0 Effekte" (leerer Ring)
 * im selben Lauf.
 *
 * Aufbau: baut einen eigenen Probe-Entry (three + FxLayer + SimEventRing)
 * per rolldown (im Repo installiert, Vite 8) in ~/tmp/m11-render3d-fx-layer/,
 * serviert ihn statisch und misst in Chrome (Intel-iGPU, --use-angle=gles-egl).
 * main.ts wird NICHT angefasst (fremder Claim) — deshalb eigener Entry.
 *
 * KEINE FPS-/Echtzeit-Messung (JS-Zeiten in-page, feste Substeps) → ohne flock.
 * Aufruf:
 *   node scripts/m11-render3d-fx-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-fx-layer/fx-probe.json
 *           fx-probe-before.png / fx-probe-peak.png / fx-probe-late.png
 * Budget-Tore (§10): Draw-Calls-Delta ≤ 2 (EIN Aufruf je Attribut-Gruppe je
 * Layer: Billboard-Gruppe + Ring-Gruppe), Dreiecke im Instanz-Rahmen,
 * fx-JS ≤ 0.5 ms und Frame-JS ≤ 5 ms, kein SwiftShader.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-fx-layer");
const OUT = join(homedir(), "games/.evidence/m11-render3d-fx-layer");

const result = {
  script: "scripts/m11-render3d-fx-probe.mjs",
  at: new Date().toISOString(),
  scenario: "10 HIT / 5 DEATH / 1 CHEST_OPEN / 1 BOSS (SimEventRing)",
  budget: { drawCalls: "≤ 120 gesamt, fx-Delta ≤ 2", triangles: "≤ 250000 gesamt", jsPerFrame: "fx ≤ 0.5 ms, Frame ≤ 5 ms" },
  shots: { before: "fx-probe-before.png", peak: "fx-probe-peak.png", late: "fx-probe-late.png" },
  before: null,
  peak: null,
  peakFrame: null,
  after: null,
  rendererString: null,
  rendererValid: false,
  gates: {},
  pass: false,
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/fx.ts"))) {
  console.error("FEHLER: src/render3d/fx.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (rolldown, TS-fähig) -------------------------------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);

const rel = relative(TMP, REPO).split("\\").join("/");
const entry = join(TMP, "probe-entry.js");
writeFileSync(
  entry,
  `import * as THREE from "three";
import { FxLayer } from "${rel}/src/render3d/fx.ts";
import { SimEventRing } from "${rel}/src/sim/events.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(30, 1280 / 720, 0.5, 300);
camera.position.set(0, 5.2, 9.5);
camera.lookAt(0, 0.8, 0);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshLambertMaterial({ color: 0x1e2a3a }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
scene.add(new THREE.AmbientLight(0xb8c4c2, 0.7));
const key = new THREE.DirectionalLight(0xfff8e6, 0.6);
key.position.set(-4, 8, -2);
scene.add(key);

const ring = new SimEventRing(256);
const fx = new FxLayer(scene, ring);
const PX = 32; // v1-Pixel pro Meter (units.ts)

function pushScenario() {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ring.pushHit(i, i, Math.round(Math.cos(a) * (1.5 + (i % 3)) * PX), Math.round(Math.sin(a) * (1.5 + (i % 3)) * PX), 8 + i * 4);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    ring.pushDeath(20 + i, i, Math.round(Math.cos(a) * 3.4 * PX), Math.round(Math.sin(a) * 3.4 * PX));
  }
  ring.pushChest(30, Math.round(0.8 * PX), Math.round(-1.1 * PX));
  ring.pushBoss(31, 0, Math.round(-0.4 * PX), Math.round(0.3 * PX));
}

function aggregate(frames) {
  const n = frames.length;
  const sum = (k) => frames.reduce((s, f) => s + f[k], 0);
  const max = (k) => frames.reduce((m, f) => Math.max(m, f[k]), 0);
  return {
    frames: n,
    fxJsAvgMs: +(sum("fx") / n).toFixed(4),
    fxJsMaxMs: +max("fx").toFixed(4),
    frameJsAvgMs: +(sum("total") / n).toFixed(4),
    frameJsMaxMs: +max("total").toFixed(4),
    callsAvg: +(sum("calls") / n).toFixed(2),
    callsMax: max("calls"),
    trisAvg: Math.round(sum("tris") / n),
    trisMax: max("tris"),
  };
}

let frames = [];
window.__fx = {
  info: renderer.info,
  reset: () => { frames = []; },
  async run(n) {
    return new Promise((res) => {
      let i = 0;
      const tick = () => {
        const t0 = performance.now();
        fx.update(1 / 60, camera);
        const tFx = performance.now() - t0;
        renderer.info.reset();
        renderer.render(scene, camera);
        const r = renderer.info.render;
        const total = performance.now() - t0;
        frames.push({ fx: tFx, total, calls: r.calls, tris: r.triangles });
        if (++i < n) requestAnimationFrame(tick); else res(frames.length);
      };
      requestAnimationFrame(tick);
    });
  },
  pushScenario,
  aggregate: () => aggregate(frames),
  peakFrame: () => frames.reduce((m, f) => (f.calls > m.calls ? f : m), frames[0] ?? null),
  fxState: () => ({ liveQuads: fx.metrics.liveQuads, liveRings: fx.metrics.liveRings, consumed: fx.metrics.consumed }),
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  bundle = await rolldown({ input: entry });
  await bundle.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(join(TMP, "probe.html"), `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`);
} catch (err) {
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  process.exit(1);
}

/* 2) Headless rendern + messen --------------------------------------------- */

const port = 5800 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", TMP], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/probe-bundle.js`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  // Probe-Seite laden (gleicher Origin → kein CORS)
  await page.goto(`${base}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__fx, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__fx.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Phase BEFORE: leerer Ring (0 Effekte) — 60 Warmup, 120 Mess-Frames
  await page.evaluate(() => window.__fx.run(60));
  await page.evaluate(() => window.__fx.reset());
  await page.evaluate(() => window.__fx.run(120));
  result.before = await page.evaluate(() => ({ ...window.__fx.aggregate(), fxState: window.__fx.fxState() }));
  await page.screenshot({ path: join(OUT, result.shots.before) });

  // Phase AFTER: Szenario füttern, 2 Frames (Peak: alle 17 Effekte lebend), Shot
  await page.evaluate(() => window.__fx.pushScenario());
  await page.evaluate(() => window.__fx.reset());
  await page.evaluate(() => window.__fx.run(2));
  result.peak = await page.evaluate(() => ({ ...window.__fx.aggregate(), fxState: window.__fx.fxState() }));
  await page.screenshot({ path: join(OUT, result.shots.peak) });

  // Mess-Fenster 96 Frames (1.6 s: Chest-Glow + Bossring lebendig);
  // "late"-Shot bei ~0.5 s (Chest-Ramp voll, Bossring expandiert).
  await page.evaluate(() => window.__fx.reset());
  await page.evaluate(() => window.__fx.run(30));
  await page.screenshot({ path: join(OUT, result.shots.late) });
  await page.evaluate(() => window.__fx.run(66));
  result.after = await page.evaluate(() => ({ ...window.__fx.aggregate(), fxState: window.__fx.fxState() }));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Budget-Tore (§10) ------------------------------------------------------ */

if (result.before && result.peak && result.after) {
  const dcDelta = Math.max(result.peak.callsAvg - result.before.callsAvg, result.after.callsMax - result.before.callsAvg);
  const trisDelta = result.peak.trisMax - result.before.trisMax;
  result.gates = {
    drawCallsDelta: { value: dcDelta, limit: 2, pass: dcDelta <= 2, note: "EIN Aufruf je Attribut-Gruppe je Layer (Billboard + Ring)" },
    trisDeltaPeak: { value: trisDelta, limit: 2 * (16 + 1) + 2, pass: trisDelta <= 2 * (16 + 1) + 2, note: "16 Quads + 1 Ring à 2 Tris im Peak" },
    fxJs: { value: result.after.fxJsMaxMs, limit: 0.5, pass: result.after.fxJsMaxMs <= 0.5 },
    frameJs: { value: result.after.frameJsMaxMs, limit: 5, pass: result.after.frameJsMaxMs <= 5, note: "Budget §10: JS pro Frame ≤ 5 ms" },
    renderer: { pass: result.rendererValid, value: result.rendererString },
  };
  result.peakFrame = await Promise.resolve(result.peak);
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "fx-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

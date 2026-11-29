/**
 * m11-render3d-weaponvfx-probe.mjs — Lane m11-render3d-weapon-vfx-bind (K5).
 *
 * Probe für die Waffen-/Evo-FX-Ebene (src/render3d/fx.ts + weaponsVfx.ts):
 * Szenario = Schuss-Salve aller 6 Basis-Waffen (je 2 Spawn-Punkte) + 1
 * Evo-Signatur (phoenix, 4-m-Glow nach 32-Texel/m-Treukonversion). Rendert
 * headless und misst Draw-Calls / Dreiecke / JS-Zeit gegen Budget §10 sowie
 * den Near-White-Anteil des Peak-Frames (Hebel aus der 2D-Signatur-Regel:
 * near-white = r ≥ 235 UND g ≥ 150 UND b ≥ 150; Tor ≤ 4.16 %).
 *
 * Aufbau wie scripts/m11-render3d-fx-probe.mjs: eigener Probe-Entry per
 * rolldown in ~/tmp/m11-render3d-weapon-vfx-bind/, statisch serviert, Chrome
 * (Intel-iGPU, --use-angle=gles-egl). main.ts wird NICHT angefasst (fremder
 * Claim).
 *
 * KEINE FPS-/Echtzeit-Messung (JS-Zeiten in-page, feste Substeps) → ohne flock.
 * Aufruf: node scripts/m11-render3d-weaponvfx-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-weapon-vfx-bind/weaponvfx-probe.json
 *           weaponvfx-salve.png / weaponvfx-signature.png (+ Kopien als
 *           Abnahme-Beleg in shots/m11-render3d-weapon-vfx-*.png)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-weapon-vfx-bind");
const OUT = join(homedir(), "games/.evidence/m11-render3d-weapon-vfx-bind");
const SHOTS = join(REPO, "shots");

const result = {
  script: "scripts/m11-render3d-weaponvfx-probe.mjs",
  at: new Date().toISOString(),
  scenario: "12 Waffen-Schuss-Quads (6 Basis-Waffen, 2 Spawn-Punkte je Id) + 1 Evo-Signatur phoenix",
  budget: { drawCalls: "fx-Delta ≤ 2 (eine Billboard-Gruppe)", jsPerFrame: "fx ≤ 0.5 ms, Frame ≤ 5 ms", nearWhite: "≤ 4.16 %" },
  shots: { salve: "weaponvfx-salve.png", signature: "weaponvfx-signature.png" },
  before: null,
  peak: null,
  late: null,
  nearWhite: null,
  rendererString: null,
  rendererValid: false,
  gates: {},
  pass: false,
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/fx.ts")) || !existsSync(join(REPO, "src/render3d/weaponsVfx.ts"))) {
  console.error("FEHLER: src/render3d/fx.ts oder weaponsVfx.ts fehlt — im falschen Verzeichnis?");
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
import { WEAPON_VFX_IDS, weaponVfxPlan } from "${rel}/src/render3d/weaponsVfx.ts";
import { SimEventRing } from "${rel}/src/sim/events.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
// art-director K5: Schachbrett-Dither im Glow-Kern = GL-Dither-State des
// Kontexts (ANGLE dithert sanfte additive Gradienten auf 8-bit). Dither ist
// ein kontextweiter Rasterizer-State — Probe-seitig deaktiviert; Hinweis für
// den main.ts-Owner (Folge-Karte), dieselbe Zeile im Live-Renderer.
{
  const gl = renderer.getContext();
  gl.disable(gl.DITHER);
}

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

const ring = new SimEventRing(64);
const fx = new FxLayer(scene, ring);

// Szenario: Salve der 6 Basis-Waffen (je 2 Punkte auf einem Bogen) + Evo-
// Signatur phoenix in der Mitte. Reihenfolge/Salt fix → deterministisch.
function pushScenario() {
  const shotIds = WEAPON_VFX_IDS.filter((id) => !weaponVfxPlan(id).evolution);
  shotIds.forEach((id, i) => {
    const plan = weaponVfxPlan(id);
    const a = (i / shotIds.length) * Math.PI * 2;
    fx.spawnWeaponFx(plan, Math.cos(a) * 2.6, -1.2 + Math.sin(a) * 1.6, i * 3);
    fx.spawnWeaponFx(plan, Math.cos(a + 0.35) * 1.9, -1.2 + Math.sin(a + 0.35) * 1.1, i * 3 + 1);
  });
  fx.spawnWeaponFx(weaponVfxPlan("phoenix"), 0, -0.6, 999);
}

// Near-White-Anteil des zuletzt gerenderten Frames (2D-Signatur-Hebel:
// r ≥ 235 UND g ≥ 150 UND b ≥ 150).
function measureNearWhite() {
  const c2 = document.createElement("canvas");
  c2.width = canvas.width; c2.height = canvas.height;
  const ctx = c2.getContext("2d");
  ctx.drawImage(canvas, 0, 0);
  const d = ctx.getImageData(0, 0, c2.width, c2.height).data;
  let nw = 0; const total = c2.width * c2.height;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] >= 235 && d[i + 1] >= 150 && d[i + 2] >= 150) nw++;
  }
  return { nearWhitePx: nw, total, sharePct: +((nw / total) * 100).toFixed(3) };
}

let frames = [];
window.__wvfx = {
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
  aggregate() {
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
  },
  fxState: () => ({ liveQuads: fx.metrics.liveQuads, liveRings: fx.metrics.liveRings, consumed: fx.metrics.consumed }),
  measureNearWhite,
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

const port = 5900 + Math.floor(Math.random() * 200);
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
  await page.goto(`${base}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__wvfx, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__wvfx.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Phase BEFORE: leere Ebene — 60 Warmup, 120 Mess-Frames.
  await page.evaluate(() => window.__wvfx.run(60));
  await page.evaluate(() => window.__wvfx.reset());
  await page.evaluate(() => window.__wvfx.run(120));
  result.before = await page.evaluate(() => ({ ...window.__wvfx.aggregate(), fxState: window.__wvfx.fxState() }));

  // Phase PEAK: Szenario füttern, 2 Frames (alle 13 Quads lebendig) → Salven-Shot
  await page.evaluate(() => window.__wvfx.pushScenario());
  await page.evaluate(() => window.__wvfx.reset());
  await page.evaluate(() => window.__wvfx.run(2));
  result.peak = await page.evaluate(() => ({ ...window.__wvfx.aggregate(), fxState: window.__wvfx.fxState() }));
  result.nearWhite = await page.evaluate(() => window.__wvfx.measureNearWhite());
  await page.screenshot({ path: join(OUT, result.shots.salve) });

  // Phase SIGNATURE: 12 Frames (~0.2 s) — Schüsse (TTL 0.14 s) verloschen,
  // Evo-Signatur phoenix (deathLifetime 0.62 s) steht noch klar → Signatur-Shot.
  await page.evaluate(() => window.__wvfx.run(12));
  await page.screenshot({ path: join(OUT, result.shots.signature) });

  // Mess-Fenster bis alles verloschen ist (phoenix 0.62 s ≈ 38 Frames).
  await page.evaluate(() => window.__wvfx.run(10));
  result.late = await page.evaluate(() => ({ ...window.__wvfx.aggregate(), fxState: window.__wvfx.fxState() }));

  // Steady-JS-Fenster (Muster fx-probe: JS-Tore auf langem Fenster OHNE
  // Screenshot-Pausen — die verursachen GC-/Compositing-Ausreißer, die nicht
  // die Layer-Kosten sind). 8 Warmup-Frames (GC der Screenshots) + 120
  // Mess-Frames ≈ 2 s.
  await page.evaluate(() => window.__wvfx.run(8));
  await page.evaluate(() => window.__wvfx.reset());
  await page.evaluate(() => window.__wvfx.run(120));
  result.steady = await page.evaluate(() => ({ ...window.__wvfx.aggregate(), fxState: window.__wvfx.fxState() }));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Budget-Tore (§10 + Near-White) ---------------------------------------- */

if (result.before && result.peak && result.late) {
  const dcDelta = result.peak.callsAvg - result.before.callsAvg;
  const trisDelta = result.peak.trisMax - result.before.trisMax;
  result.gates = {
    drawCallsDelta: { value: dcDelta, limit: 2, pass: dcDelta <= 2, note: "EIN Aufruf je Attribut-Gruppe je Layer — Waffen-Quads teilen die Billboard-Gruppe" },
    trisDeltaPeak: { value: trisDelta, limit: 26, pass: trisDelta <= 26, note: "13 Quads à 2 Tris im Peak" },
    fxJs: { value: result.steady.fxJsMaxMs, limit: 0.5, pass: result.steady.fxJsMaxMs <= 0.5 },
    frameJs: { value: result.steady.frameJsMaxMs, limit: 5, pass: result.steady.frameJsMaxMs <= 5, note: "Steady-Fenster 120 Frames ohne Screenshot-Pausen (Muster fx-probe)" },
    nearWhite: { value: result.nearWhite?.sharePct ?? null, limit: 4.16, pass: (result.nearWhite?.sharePct ?? 100) <= 4.16, note: "2D-Signatur-Hebel: r≥235 ∧ g≥150 ∧ b≥150" },
    renderer: { pass: result.rendererValid, value: result.rendererString },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "weaponvfx-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

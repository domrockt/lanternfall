/**
 * m11-chest-open-probe.mjs — Lane m11-render3d-chest-open-moment (K1/K4-Belege).
 *
 * Probe für den Öffnungs-Moment der Truhe-Bühne (src/render3d/chest.ts):
 * eigener Probe-Entry (rolldown, Muster m11-render3d-cheststage-probe.mjs —
 * main.ts wird NICHT angefasst). Szenario: Spawn (closed) → open → Tick-Serie
 * über die volle Öffnungsdauer (TTL 1600 ms) mit Glow-Attribut + Instanz-Scale
 * je Tick → Despawn. Dokumentiert, was heute beim Öffnungs-Moment feuert und
 * was fehlt (Ramp-Verlauf, Scale-/Glanz-Akzent). JSON + Shots nach
 * ~/games/.evidence/m11-render3d-chest-open-moment/.
 *
 * KEINE FPS-/Echtzeit-Messung (feste Ticks in-page) → ohne flock.
 * Aufruf: node scripts/m11-chest-open-probe.mjs
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-chest-open-moment");
const OUT = join(homedir(), "games/.evidence/m11-render3d-chest-open-moment");

const result = {
  script: "scripts/m11-chest-open-probe.mjs",
  at: new Date().toISOString(),
  scenario: "Spawn (closed) → open bei Tick 30 → Tick-Serie über Öffnungsdauer (TTL 1600 ms) → Despawn",
  shots: { closed: "chest-open-closed.png", lid: "chest-open-lid.png", burst: "chest-open-burst.png", late: "chest-open-late.png" },
  closed: null,
  lid: null,
  burst: null,
  late: null,
  series: null,
  findings: {},
  rendererString: null,
  rendererValid: false,
  gates: {},
  pass: false,
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/chest.ts"))) {
  console.error("FEHLER: src/render3d/chest.ts fehlt — im falschen Verzeichnis?");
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
import { ChestStage } from "${rel}/src/render3d/chest.ts";
import { FxLayer } from "${rel}/src/render3d/fx.ts";
import { SimEventRing } from "${rel}/src/sim/events.ts";
import { WorldField, findWalkableAnchor, heightNearest } from "${rel}/src/render3d/worldfield.ts";
import { LightsRig } from "${rel}/src/render3d/lights.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";
import { CHEST_OPEN_LID_MS, CHEST_OPEN_BURST_MS, CHEST_OPENING_TTL_MS } from "${rel}/src/sim/systems-chest.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101724);
const camera = new THREE.PerspectiveCamera(25, 1280 / 720, 0.5, 300);

const world = new WorldField(null);
scene.add(world.group);
const lights = new LightsRig(scene);

const anchor = findWalkableAnchor();
const chestX = anchor.x + 0.6;
const chestZ = anchor.z + 2.2;

const ring = new SimEventRing(256);
const fx = new FxLayer(scene, ring);
const chest = new ChestStage(scene, { ring });

let tick = 0;
let timeSec = 0;
let openTick = -1;

function placeCamera() {
  const gy = heightNearest(chestX, chestZ);
  camera.position.set(chestX, gy + 1.05, chestZ - 2.6);
  camera.lookAt(chestX, gy + 0.28, chestZ);
}

function frame() {
  tick++;
  timeSec = tick * SIM_TICK_STEP;
  lights.update(chestX, chestZ - 1.2, timeSec);
  chest.step(SIM_TICK_STEP * 1000, lights.lantern.position, tick, timeSec);
  fx.update(SIM_TICK_STEP, camera);
  renderer.info.reset();
  renderer.render(scene, camera);
}

// Sichtzustand je Tick: Alter, Zelle, Glow-Attribut (Render-Treiber) und
// Instanz-Scale (Akzent-Beobachtung; y-Komponente der Matrix = size).
function sample() {
  const s = chest.logic.slotState(0);
  const m = new THREE.Matrix4();
  chest.mesh.getMatrixAt(0, m);
  return {
    tick,
    ageMs: s && s.active && s.ageMs >= 0 ? Math.round(s.ageMs) : -1,
    closed: s ? s.closed : null,
    opening: s ? s.opening : false,
    glowPhase: s ? s.glowPhase : -1,
    glowAttr: chest.data ? Number(chest.data.array[1]) : -1,
    cell: chest.data ? Number(chest.data.array[0]) : -1,
    scaleY: Math.abs(m.elements[5]),
    chestConsumedTick: tick,
  };
}

let samples = [];
let baseSize = 1;
window.__chest = {
  info: renderer.info,
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  chestBaked: chest.baked,
  chestPos: () => ({ x: chestX, z: chestZ }),
  chestBurstMs: CHEST_OPEN_BURST_MS,
  chestLidMs: CHEST_OPEN_LID_MS,
  chestTtlMs: CHEST_OPENING_TTL_MS,
  async run(n) {
    return new Promise((res) => {
      let i = 0;
      const tickFn = () => {
        frame();
        if (openTick >= 0) samples.push(sample());
        if (++i < n) requestAnimationFrame(tickFn); else res(i);
      };
      requestAnimationFrame(tickFn);
    });
  },
  async runUntil(cond, maxTicks) {
    let i = 0;
    while (i < maxTicks) {
      await new Promise((res) => requestAnimationFrame(() => res()));
      frame();
      if (openTick >= 0) samples.push(sample());
      i++;
      if (cond()) return i;
    }
    return i;
  },
  spawn: () => { const r = chest.spawn(chestX, chestZ); const m = new THREE.Matrix4(); chest.mesh.getMatrixAt(0, m); baseSize = Math.abs(m.elements[5]); return r; },
  open: () => { openTick = tick; return chest.open(); },
  state: () => ({ live: chest.logic.liveCount(), metrics: { ...chest.logic.metrics }, slot: chest.logic.slotState(0) }),
  samples: () => samples,
  baseSize: () => baseSize,
  placeCamera,
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  bundle = await rolldown({
    input: entry,
    plugins: [
      {
        name: "vite-raw",
        resolveId(id, importer) {
          if (!id.endsWith("?raw")) return null;
          const path = id.slice(0, -"?raw".length);
          const abs = path.startsWith(".") ? new URL(path, `file://${importer}`).href : `file://${path}`;
          return abs + "?raw";
        },
        load(id) {
          if (!id.endsWith("?raw")) return null;
          const file = new URL(id.slice(0, -"?raw".length)).pathname;
          return `export default ${JSON.stringify(readFileSync(file, "utf8"))};`;
        },
      },
    ],
  });
  await bundle.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(join(TMP, "probe.html"), `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`);
} catch (err) {
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  process.exit(1);
}

/* 2) Headless rendern + Szenario fahren ------------------------------------ */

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
  await page.waitForFunction(() => !!window.__chest, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__chest.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Phase 1: Spawn (closed) — 30 Frames Ruhe, Shot.
  await page.evaluate(() => { window.__chest.spawn(); window.__chest.placeCamera(); });
  await page.evaluate(() => window.__chest.run(30));
  result.closed = await page.evaluate(() => ({ ...window.__chest.state(), chestBaked: window.__chest.chestBaked }));
  await page.screenshot({ path: join(OUT, result.shots.closed) });

  // Phase 2: Öffnung — bis zum Deckel-Moment fahren, Shot im Moment.
  await page.evaluate(() => window.__chest.open());
  await page.evaluate(() => window.__chest.runUntil(() => {
    const s = window.__chest.state().slot;
    return s && !s.closed;
  }, 60));
  result.lid = await page.evaluate(() => window.__chest.state());
  await page.screenshot({ path: join(OUT, result.shots.lid) });

  // Phase 3: bis Burst (~420 ms) fahren, Shot am Rampen-Peak.
  await page.evaluate(() => window.__chest.runUntil(() => {
    const s = window.__chest.state().slot;
    return s && s.ageMs >= window.__chest.chestBurstMs;
  }, 60));
  result.burst = await page.evaluate(() => window.__chest.state());
  await page.screenshot({ path: join(OUT, result.shots.burst) });

  // Phase 4: späte Öffnungsphase (~1200 ms), Shot — hier zeigt sich, ob die
  // Ramp noch lebt oder schon flach ist.
  await page.evaluate(() => window.__chest.runUntil(() => {
    const s = window.__chest.state().slot;
    return s && s.ageMs >= 1200;
  }, 120));
  result.late = await page.evaluate(() => window.__chest.state());
  await page.screenshot({ path: join(OUT, result.shots.late) });

  // Phase 5: bis nach der TTL fahren (Despawn) und Tick-Serie ziehen.
  await page.evaluate(() => window.__chest.runUntil(() => window.__chest.state().live === 0, 120));
  const samples = await page.evaluate(() => window.__chest.samples());
  result.baseSize = await page.evaluate(() => window.__chest.baseSize());
  result.despawned = await page.evaluate(() => window.__chest.state());
  result.series = samples;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Auswertung: was feuert heute, was fehlt ------------------------------- */

if (result.series) {
  const open = result.series.filter((s) => s.opening && s.ageMs >= 0);
  const maxGlow = open.reduce((a, s) => Math.max(a, s.glowAttr), -1);
  const maxScaleDev = open.reduce((a, s) => Math.max(a, Math.abs(s.scaleY - (result.baseSize ?? 1))), 0);
  const mean = (arr, f) => (arr.length ? arr.reduce((a, s) => a + f(s), 0) / arr.length : NaN);
  const early = open.filter((s) => s.ageMs >= 300 && s.ageMs < 600); // kurz nach Peak
  const late = open.filter((s) => s.ageMs >= 1200); // kurz vor Despawn
  const meanEarly = mean(early, (s) => s.glowAttr);
  const meanLate = mean(late, (s) => s.glowAttr);
  const lastOpen = open.length ? open[open.length - 1] : null;
  const glowAfterFinish = result.series.filter((s) => !s.opening && s.ageMs < 0 && s.tick > (lastOpen ? lastOpen.tick : 0));
  result.findings = {
    glowMaxDuringOpening: maxGlow,
    glowMeanEarly: Number(meanEarly.toFixed(4)),
    glowMeanLate: Number(meanLate.toFixed(4)),
    // Ramp-Kurve über die Dauer? decayRatio ≈ 1 → flach (kein Decay).
    decayRatio: Number((meanEarly > 0 ? meanLate / meanEarly : NaN).toFixed(4)),
    scaleMaxDeviation: Number(maxScaleDev.toFixed(4)),
    glowOnLastOpenTick: lastOpen ? lastOpen.glowAttr : null,
    glowAfterFinishMax: glowAfterFinish.reduce((a, s) => Math.max(a, s.glowAttr), 0),
    glowPhaseLateClamped: late.length ? late.every((s) => s.glowPhase === 1) : null,
  };
}

/* 4) Tore (Mechanik, nicht Optik — Probe bleibt vor UND nach K2/K3 rc=0) ---- */

if (result.closed && result.lid && result.despawned) {
  result.gates = {
    baked: { value: result.closed.chestBaked ?? null, pass: result.closed.chestBaked === true, note: "WebGL-Bake aus chest.json (kein Mock-Fallback)" },
    closedVisible: { value: result.closed.live, pass: result.closed.live === 1, note: "Truhe geschlossen gerendert" },
    lidFired: { value: result.lid.slot?.closed === false, pass: result.lid.slot?.closed === false, note: "Deckel-Moment: Textur open nach LID (280 ms ≈ 17 Ticks)" },
    glowActiveDuringOpening: { value: result.findings.glowMaxDuringOpening, pass: (result.findings.glowMaxDuringOpening ?? -1) > 0, note: "Glow-Attribut während Öffnung aktiv (> 0)" },
    despawnAfterTTL: { value: result.despawned.live, pass: result.despawned.live === 0 && result.despawned.metrics.despawned === 1, note: "Nach TTL geparkt, keine Leichen-Instanz, genau 1 Despawn" },
    renderer: { pass: result.rendererValid, value: result.rendererString },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "chest-open-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, gates: result.gates, findings: result.findings, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);

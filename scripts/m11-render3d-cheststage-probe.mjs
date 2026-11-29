/**
 * m11-render3d-cheststage-probe.mjs — Lane m11-render3d-chest-stage (K3/K4-Belege).
 *
 * Probe für die Truhe-Bühne (src/render3d/chest.ts): eigener Probe-Entry
 * (rolldown, Muster m11-render3d-fx-probe.mjs — main.ts wird NICHT angefasst),
 * Szenario: Spawn (closed) → Öffnung (Deckel-Moment + CHEST-Ring-Ereignis →
 * FxLayer/„FX_CHEST_RAMP“-Licht-Puls) → Despawn nach CHEST_OPENING_TTL_MS
 * (keine Leichen-Instanzen). Screenshots + JSON nach ~/games/.evidence/
 * m11-render3d-chest-stage/.
 *
 * KEINE FPS-/Echtzeit-Messung (feste Ticks in-page) → ohne flock.
 * Aufruf: node scripts/m11-render3d-cheststage-probe.mjs
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-chest-stage");
const OUT = join(homedir(), "games/.evidence/m11-render3d-chest-stage");

const result = {
  script: "scripts/m11-render3d-cheststage-probe.mjs",
  at: new Date().toISOString(),
  scenario: "Spawn (closed) → open bei Tick 30 → Deckel/Burst/Puls → Despawn nach TTL 1600 ms",
  shots: { closed: "cheststage-closed.png", pulse: "cheststage-open-pulse.png", despawned: "cheststage-despawned.png" },
  closed: null,
  pulse: null,
  despawned: null,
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
// Truhe 2.2 m vor dem Anker (Spieler-Sicht), Kamera als Spiel-Kamera-Nähe.
const chestX = anchor.x + 0.6;
const chestZ = anchor.z + 2.2;

const ring = new SimEventRing(256);
const fx = new FxLayer(scene, ring);
const chest = new ChestStage(scene, { ring });

let tick = 0;
let timeSec = 0;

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
  // Kein Self-Scheduling: run() treibt die Ticks (sonst Tick-Explosion und
  // die Truhe ist beim Pulse-Shot längst despawnt).
}

let frames = [];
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
  anchor: () => anchor,
  chestPos: () => ({ x: chestX, z: chestZ }),
  async run(n) {
    return new Promise((res) => {
      let i = 0;
      const tickFn = () => {
        frame();
        if (++i < n) requestAnimationFrame(tickFn); else res(i);
      };
      requestAnimationFrame(tickFn);
    });
  },
  spawn: () => chest.spawn(chestX, chestZ),
  open: () => chest.open(),
  state: () => ({
    live: chest.logic.liveCount(),
    metrics: { ...chest.logic.metrics },
    slot: chest.logic.slotState(0),
    chestConsumedTick: tick,
  }),
  drawCalls: () => renderer.info.render.calls,
  placeCamera,
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  bundle = await rolldown({
    input: entry,
    // Vite-?raw-Import (chest.json außerhalb src/, Konvention billboards.ts):
    // rolldown kennt das Suffix nicht — Mini-Plugin wie Vites raw-Load.
    plugins: [
      {
        name: "vite-raw",
        resolveId(id, importer) {
          if (!id.endsWith("?raw")) return null;
          const path = id.slice(0, -"?raw".length);
          const abs = path.startsWith(".") ? new URL(path, `file://${importer}`).href : `file://${path}`;
          return abs + "?raw"; // Suffix behalten → load-Hook greift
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

  // Phase 1: Spawn (closed) — Kamera positionieren, 30 Frames Ruhe, Shot.
  await page.evaluate(() => { window.__chest.spawn(); window.__chest.placeCamera(); });
  await page.evaluate(() => window.__chest.run(30));
  result.closed = await page.evaluate(() => ({ ...window.__chest.state(), chestBaked: window.__chest.chestBaked }));
  await page.screenshot({ path: join(OUT, result.shots.closed) });

  // Phase 2: Öffnung — 20 Ticks nach open (Deckel ~333 ms → Puls voll im
  // Rampenanstieg, FxLayer-Glow lebendig), Shot im Moment.
  await page.evaluate(() => window.__chest.open());
  await page.evaluate(() => window.__chest.run(20));
  result.pulse = await page.evaluate(() => ({ ...window.__chest.state(), drawCalls: window.__chest.drawCalls() }));
  await page.screenshot({ path: join(OUT, result.shots.pulse) });

  // Phase 3: Despawn — TTL 1600 ms = 96 Ticks; 110 Ticks weiterspielen, Shot
  // nach der TTL + Leichen-Prüfung (live == 0, slot geparkt).
  await page.evaluate(() => window.__chest.run(110));
  result.despawned = await page.evaluate(() => ({ ...window.__chest.state(), drawCalls: window.__chest.drawCalls() }));
  await page.screenshot({ path: join(OUT, result.shots.despawned) });
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore ------------------------------------------------------------------- */

if (result.closed && result.pulse && result.despawned) {
  result.gates = {
    baked: { value: result.closed.chestBaked ?? null, pass: result.closed.chestBaked === true, note: "WebGL-Bake aus chest.json (kein Mock-Fallback)" },
    closedVisible: { value: result.closed.live, pass: result.closed.live === 1, note: "Truhe geschlossen gerendert" },
    openingAfter20: { value: result.pulse.slot?.closed === false, pass: result.pulse.slot?.closed === false, note: "Deckel-Moment: Textur open nach LID (280 ms ≈ 17 Ticks)" },
    despawnAfterTTL: { value: result.despawned.live, pass: result.despawned.live === 0 && result.despawned.metrics.despawned === 1, note: "K4: nach TTL geparkt, keine Leichen-Instanz, genau 1 Despawn" },
    metrics: { value: result.despawned.metrics, pass: result.despawned.metrics.spawned === 1 && result.despawned.metrics.opened === 1, note: "Spawn/Öffnung genau einmal" },
    renderer: { pass: result.rendererValid, value: result.rendererString },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "cheststage-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

/**
 * m11-herz-producer-probe.mjs — Lane m11-render3d-pickups-herz-producer (K4).
 *
 * Belegt die Herz-Bindung an die Ereignis-SSOT im 3D-Proto:
 *   CHEST-Ereignis (Truhe geöffnet, Position = Truhen-Mitte, v1-Pixel) in den
 *   SimEventRing → PickupsLayer.drainEvents → genau 1 Herz erscheint an der
 *   Truhe-Position; BOSS-Ereignis → genau 1 Herz an der Boss-Spawnposition.
 *   Der Held läuft zur Truhe: das produzierte Herz wird gesogen und gesammelt
 *   (Sog-Kompatibilität, K3).
 *
 * Feste 60-Hz-Substeps (KEINE Echtzeit/FPS-Messung → ohne flock).
 *
 * Aufruf:  node scripts/m11-herz-producer-probe.mjs   (rc=0 = PASS)
 * Belege:  ~/games/.evidence/m11-render3d-pickups-herz-producer/{probe.json,shots}
 *          Abnahme-Shot zusätzlich: shots/abnahme/m11-herz-producer-chest-heart.png
 * Tore: 0 JS-Fehler, gültiger WebGL-Renderer (kein SwiftShader), CHEST → genau
 *       1 Herz an der Truhe-Position, BOSS → 1 Herz an der Spawnposition,
 *       Herz gesammelt (heartsCollected ≥ 1), mesh.count = aktiv (PARK intakt).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-pickups-herz-producer");
const OUT = join(homedir(), "games/.evidence/m11-render3d-pickups-herz-producer");
const ABNAHME = join(REPO, "shots/abnahme");

const result = {
  script: "scripts/m11-herz-producer-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  gates: {},
  shots: [],
  pass: false,
};

if (!existsSync(join(REPO, "src/render3d/pickups.ts"))) {
  console.error("FEHLER: src/render3d/pickups.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (rolldown, TS-fähig, ?raw-Plugin) -------------------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
mkdirSync(ABNAHME, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);

const rel = relative(TMP, REPO).split("\\").join("/");
const entry = join(TMP, "probe-entry.js");
writeFileSync(
  entry,
  `import * as THREE from "three";
import { PickupsLayer, PICKUP_BIND_SEED } from "${rel}/src/render3d/pickups.ts";
import { SimEventRing } from "${rel}/src/sim/events.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(32, 1280 / 720, 0.5, 300);
camera.position.set(1, 7.5, 10.5);
camera.lookAt(1, 0.6, 0);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: 0x1e2a3a }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
scene.add(new THREE.AmbientLight(0xb8c4c2, 0.7));
const key = new THREE.DirectionalLight(0xfff8e6, 0.6);
key.position.set(-4, 8, -2);
scene.add(key);

const PX = 32; // v1-Pixel pro Meter (units.ts)
const ring = new SimEventRing(64);
const layer = new PickupsLayer(scene, { seed: PICKUP_BIND_SEED });

// Truhe-Marker (nur Probe-Deko): Sockel-Scheibe an der Truhe-Position.
const CHEST_M = { x: 1.6, z: 0.9 };
const chestMarker = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12), new THREE.MeshBasicMaterial({ color: 0x6b5a34 }));
chestMarker.position.set(CHEST_M.x, 0.06, CHEST_M.z);
scene.add(chestMarker);
// Boss-Spawn-Marker (fern, wird NICHT besucht — nur Positions-Nachweis).
const BOSS_M = { x: 5.0, z: -1.2 };
const bossMarker = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 12), new THREE.MeshBasicMaterial({ color: 0x5a1e1e }));
bossMarker.position.set(BOSS_M.x, 0.06, BOSS_M.z);
scene.add(bossMarker);

// Held-Marker (nur Probe, kein Spielcode).
const player = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 0.3), new THREE.MeshBasicMaterial({ color: 0xffeeb0 }));
scene.add(player);

const lantern = new THREE.Vector3();
let playerX = 0.2; // Meter, Spieler läuft auf z-Kurs 0.9 m zur Truhe
const SPEED = 2 / 60; // v1-Bot ~2 m/s, je Tick
let tick = 0;
let chestFired = false;
let bossFired = false;

function stepTick(walk) {
  const t0 = performance.now();
  // Ereignis-SSOT: CHEST beim ersten Tick, BOSS bei Tick 5 in den Ring —
  // der Ring ist eine Queue (Vertrag events.ts), drain konsumiert sofort.
  if (!chestFired) { ring.pushChest(tick, Math.round(CHEST_M.x * PX), Math.round(CHEST_M.z * PX)); chestFired = true; }
  if (!bossFired && tick === 5) { ring.pushBoss(tick, 2, Math.round(BOSS_M.x * PX), Math.round(BOSS_M.z * PX)); bossFired = true; }
  layer.drainEvents(ring);
  if (walk) playerX += SPEED;
  layer.stepSim(SIM_TICK_STEP, playerX, CHEST_M.z);
  lantern.set(playerX, 1.2, CHEST_M.z);
  layer.render(lantern, tick * SIM_TICK_STEP);
  const ms = performance.now() - t0;

  player.position.set(playerX, 0.35, CHEST_M.z);
  tick++;
  renderer.info.reset();
  renderer.render(scene, camera);
  return {
    t: tick, ms: Math.round(ms * 100) / 100,
    px: Math.round(playerX * PX),
    hearts: layer.hearts.map((h) => [Math.round(h.x), Math.round(h.y)]),
    gems: layer.director.gems.length,
    hcol: layer.heartsCollected,
    meshCount: layer.mesh.count,
    active: layer.activeCount,
  };
}

function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch { return "unknown"; }
}

window.__herzProducer = { step: stepTick, rendererString };
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  const rawPlugin = {
    name: "probe-raw",
    transform(code, id) {
      if (!code.includes("?raw")) return null;
      return code.replace(
        /^import (\w+) from "([^"]+)\?raw";?$/gm,
        (_m, name, src) => `const ${name} = ${JSON.stringify(readFileSync(join(id, "..", src), "utf8"))};`,
      );
    },
  };
  bundle = await rolldown({ input: entry, plugins: [rawPlugin] });
  await bundle.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(join(TMP, "probe.html"), `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`);
} catch (err) {
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  process.exit(1);
}

/* 2) Headless fahren -------------------------------------------------------- */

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
let page = null;
const series = [];
let shotChestHeart = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__herzProducer, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__herzProducer.rendererString());
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  const shot = async (name, abnahme = false) => {
    const p = join(OUT, name);
    await page.screenshot({ path: p });
    result.shots.push(p);
    if (abnahme) {
      await page.screenshot({ path: join(ABNAHME, name) });
      result.shots.push(join(ABNAHME, name));
    }
    return name;
  };

  // Tick 1: CHEST → Herz an der Truhe-Position erscheint (Sichtbeleg).
  const e1 = await page.evaluate(() => window.__herzProducer.step(false));
  series.push(e1);
  shotChestHeart = await shot("m11-herz-producer-chest-heart.png", true);

  // Tick 6: BOSS → Herz an der Boss-Spawnposition (Positions-Nachweis).
  for (let t = 1; t < 6; t++) series.push(await page.evaluate(() => window.__herzProducer.step(false)));
  const e6 = series[series.length - 1];

  // Spieler läuft zur Truhe: produziertes Herz wird gesogen + gesammelt.
  let end = null;
  for (let t = 6; t < 600; t++) {
    end = await page.evaluate(() => window.__herzProducer.step(true));
    series.push(end);
    if (end.hearts.length === 0) break;
  }
  result.firstTick = e1;
  result.bossTick = e6;
  result.end = end;
  writeFileSync(join(OUT, "series.json"), JSON.stringify(series, null, 2));

  const CHEST_PX = { x: Math.round(1.6 * 32), y: Math.round(0.9 * 32) };
  const BOSS_PX = { x: Math.round(5.0 * 32), y: Math.round(-1.2 * 32) };
  // Sog-Toleranz: der Magnetzug (radius/0.4 s · dt ≈ 2.02 px/Tick) darf das
  // Herz im ersten Tick schon Richtung Spieler ziehen (K3-Kompatibilität).
  const near = ([x, y], p) => Math.hypot(x - p.x, y - p.y) <= 3;
  const chestHeart = e1.hearts.length === 1 && near(e1.hearts[0], CHEST_PX);
  const bossHeart = e6.hearts.length === 2 && e6.hearts.some((h) => near(h, BOSS_PX));
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    errors: { pass: result.errors.length === 0, value: result.errors.length },
    chestHeart: {
      pass: e1.hearts.length === 1 && !!chestHeart,
      value: `CHEST-Tick: hearts=${JSON.stringify(e1.hearts)} erwartet Truhe ${JSON.stringify([CHEST_PX.x, CHEST_PX.y])}`,
    },
    bossHeart: {
      pass: e6.hearts.length === 2 && !!bossHeart,
      value: `BOSS-Tick: hearts=${JSON.stringify(e6.hearts)} erwartet Boss ${JSON.stringify([BOSS_PX.x, BOSS_PX.y])}`,
    },
    collected: { pass: !!end && end.hcol >= 1, value: end ? `heartsCollected=${end.hcol}` : "kein Endstand" },
    parkIntact: { pass: series.every((e) => e.meshCount === e.active), value: `last mesh=${end?.meshCount} active=${end?.active}` },
  };
  result.pass = Object.values(result.gates).every((g) => g.pass);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Auswerten -------------------------------------------------------------- */

writeFileSync(join(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, gates: result.gates, renderer: result.rendererString, errors: result.errors, shot: shotChestHeart }, null, 2));
process.exit(result.pass ? 0 : 1);

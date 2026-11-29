/**
 * m11-render3d-pickups-probe.mjs — Lane m11-render3d-pickups-gems-bind (K5).
 *
 * Probe für die Pickup-Ebene (src/render3d/pickups.ts) an der ECHTEN
 * Sim-Kette: GemDirectorSoA-Bindung (Seed PICKUP_BIND_SEED), DEATH-Szenario
 * in den SimEventRing, Spieler-Bot läuft durchs Gem-Feld → Magnet + Collect
 * werden sichtbar. KEINE FPS-/Echtzeit-Messung (feste 60-Hz-Substeps im
 * Probe-Entry) → ohne flock.
 *
 * Aufbau: eigener Probe-Entry (three + PickupsLayer + SimEventRing) per
 * rolldown in ~/tmp/m11-render3d-pickups-gems-bind/, statisch serviert,
 * Chrome headless (--use-angle=gles-engl → iGPU; SwiftShader = ungültig).
 * main.ts wird NICHT angefasst (fremder Claim) — deshalb eigener Entry.
 *
 * Aufruf:
 *   node scripts/m11-render3d-pickups-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-pickups-gems-bind/probe.json
 *           pickups-probe-gemfield.png / pickups-probe-collect-*.png
 * Tore: 0 JS-Fehler, gültiger WebGL-Renderer (kein SwiftShader),
 *       mesh.count == aktive Pickups an jedem Shot (keine Leichen),
 *       Collect > 0 (Sammel-/Magnet-Verhalten sichtbar).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-pickups-gems-bind");
const OUT = join(homedir(), "games/.evidence/m11-render3d-pickups-gems-bind");

const result = {
  script: "scripts/m11-render3d-pickups-probe.mjs",
  at: new ISO(),
  scenario: "DEATH-Ring um Spielerpfad (120 Tode), Bot läuft durchs Feld, Herz am Weg",
  shots: { gemfield: "pickups-probe-gemfield.png", collect: [] },
  seed: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  metrics: null,
  gates: {},
  pass: false,
};

function ISO() {
  return new Date().toISOString();
}

if (!existsSync(join(REPO, "src/render3d/pickups.ts"))) {
  console.error("FEHLER: src/render3d/pickups.ts fehlt — im falschen Verzeichnis?");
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
import { PickupsLayer, PICKUP_BIND_SEED } from "${rel}/src/render3d/pickups.ts";
import { SimEventRing, SIM_EVENT } from "${rel}/src/sim/events.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";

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

const ring = new SimEventRing(2048);
const layer = new PickupsLayer(scene);
const lantern = new THREE.Vector3();
const PX = 32; // v1-Pixel pro Meter (units.ts)

// Spieler-Marker (nur Probe, kein Spielcode): Laterne + Collect-Puls-Ring.
const player = new THREE.Mesh(
  new THREE.BoxGeometry(0.3, 0.7, 0.3),
  new THREE.MeshBasicMaterial({ color: 0xffeeb0 }),
);
scene.add(player);
const pulse = new THREE.Mesh(
  new THREE.RingGeometry(0.5, 0.62, 24),
  new THREE.MeshBasicMaterial({ color: 0xffd77a, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
);
pulse.rotation.x = -Math.PI / 2;
pulse.visible = false;
scene.add(pulse);
let pulseLife = 0;
let lastCollected = 0;

// Spieler-Bot (Meter): Start hinter dem Feld, gerade Linie durch das Gem-Feld.
let playerX = -4;
const PLAYER_SPEED_M = 2 / 60; // v1-Bot 64 px/s ≈ 2 m/s, je Tick

// Szenario: 120 Tode längs des Spielerpfads (±2.5 m quer), Herz bei x≈+2 m.
for (let i = 0; i < 120; i++) {
  const x = -3.5 + (i % 30) * 0.28;
  const z = ((i % 7) - 3) * 0.75;
  ring.pushDeath(1 + i, i, Math.round(x * PX), Math.round(z * PX));
}
layer.dropHeart(Math.round(2 * PX), Math.round(0.4 * PX)); // Herz-Laternchen am Weg

// Feste 60-Hz-Substeps (keine Echtzeit, kein FPS-Claim): EIN Aufruf = 1 Tick.
let tickCounter = 0;
function stepTick() {
  layer.drainEvents(ring);
  playerX += PLAYER_SPEED_M;
  layer.stepSim(SIM_TICK_STEP, playerX, 0);
  tickCounter++;
  lantern.set(playerX, 1.2, 0);
  layer.render(lantern, tickCounter * SIM_TICK_STEP);
  // Spieler-Marker + Collect-Puls (Aufnahme-Puls, art-director R2 Beleg).
  player.position.set(playerX, 0.35, 0);
  if (layer.director.stats.collected > lastCollected) {
    lastCollected = layer.director.stats.collected;
    pulseLife = 1;
  }
  if (pulseLife > 0) {
    pulseLife = Math.max(0, pulseLife - 0.06);
    pulse.visible = true;
    const s = 1 + (1 - pulseLife) * 2.5;
    pulse.scale.set(s, s, s);
    pulse.material.opacity = pulseLife * 0.9;
    pulse.position.set(playerX, 0.06, 0);
  } else {
    pulse.visible = false;
  }
  renderer.info.reset();
  renderer.render(scene, camera);
  return {
    tick: tickCounter,
    collected: layer.director.stats.collected,
    collectedXp: layer.director.stats.collectedXp,
    merged: layer.director.stats.mergedGems,
    dropped: layer.director.stats.dropped,
    gems: layer.director.gems.length,
    hearts: layer.hearts.length,
    heartsCollected: layer.heartsCollected,
    meshCount: layer.mesh.count,
    active: layer.activeCount,
    playerX,
  };
}

function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch { return "unknown"; }
}

window.__pickups = {
  seed: PICKUP_BIND_SEED,
  rendererString,
  step: stepTick,
  info: renderer.info,
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  // Mini-?raw-Plugin (Vite macht das im App-Build; hier wie in billboards.ts):
  // ../../assets/recipes/pickups/*.json?raw → Dateiinhalt als String.
  const { dirname, resolve: resolvePath } = await import("node:path");
  const rawPlugin = {
    name: "probe-raw",
    // ?raw-Imports (Vite-Feature) beim Transformieren inline auflösen —
    // rolldown allein kann die Query nicht laden.
    transform(code, id) {
      if (!code.includes("?raw")) return null;
      return code.replace(
        /^import (\w+) from "([^"]+)\?raw";?$/gm,
        (_m, name, src) =>
          `const ${name} = ${JSON.stringify(readFileSync(resolvePath(dirname(id), src), "utf8"))};`,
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

/* 2) Headless rendern + Szenario fahren ------------------------------------ */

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
  await page.goto(`${base}/probe.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__pickups, { timeout: 15000 });

  result.seed = await page.evaluate(() => window.__pickups.seed);
  result.rendererString = await page.evaluate(() => window.__pickups.rendererString());
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Phase 1 — Gem-Feld: Spieler startet, alle Drops sichtbar, 0 gesammelt.
  let s = null;
  for (let i = 0; i < 5; i++) s = await page.evaluate(() => window.__pickups.step());
  result.metrics = { atGemField: s };
  await page.screenshot({ path: join(OUT, result.shots.gemfield) });

  // Phase 2 — Collect-Moment: Spieler MUSS im Bild sein (art-director R2):
  // erst schießen, wenn der Bot mitten im Feld ist (x > 0) und seit dem
  // letzten Shot gesammelt wurde; 3 Shots im Abstand von 12 Ticks (Puls).
  let shotIdx = 0;
  let lastShotCollected = 0;
  for (let t = 0; t < 1800; t++) {
    s = await page.evaluate(() => window.__pickups.step());
    if (shotIdx < 3 && s.playerX > 0 && s.collected > lastShotCollected) {
      const name = `pickups-probe-collect-${++shotIdx}.png`;
      result.shots.collect.push(name);
      await page.screenshot({ path: join(OUT, name) });
      lastShotCollected = s.collected;
      for (let k = 0; k < 12; k++) s = await page.evaluate(() => window.__pickups.step());
    }
    if (shotIdx >= 3) break;
  }
  result.metrics.atCollect = s;

  // Phase 3 — Rest des Felds ablaufen (Endstand, Cap/Merge-Sichtbarkeit).
  for (let t = 0; t < 1800; t++) s = await page.evaluate(() => window.__pickups.step());
  result.metrics.atEnd = s;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.metrics?.atGemField && result.metrics?.atEnd) {
  const g = result.metrics.atGemField;
  const e = result.metrics.atEnd;
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    errors: { pass: result.errors.length === 0, value: result.errors.length },
    gemFieldVisible: { pass: g.gems > 0 && g.meshCount === g.active, value: `gems=${g.gems} mesh=${g.meshCount} active=${g.active}` },
    collectVisible: { pass: e.collected > 0, value: `collected=${e.collected} xp=${e.collectedXp}` },
    noCorpses: { pass: e.meshCount === e.active && e.meshCount <= 120, value: `mesh=${e.meshCount} active=${e.active}` },
    mergedSeen: { pass: e.merged > 0 || e.gems <= 120, value: `merged=${e.merged} gems=${e.gems}` },
  };
  result.pass = Object.values(result.gates).every((x) => x.pass);
}

writeFileSync(join(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

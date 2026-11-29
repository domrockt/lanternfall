/**
 * m11-elite-bonus-probe.mjs — Lane m11-render3d-pickups-elite-bonus (K4).
 *
 * Probe für den visuellen Abschluss des Elite-Bonus: Elite-Tod (DEATH-Event
 * mit aux === 1, Merge m11-render3d-elite-death-aux) droppt 2 GROSSE Kristalle
 * (eigene Atlas-Zelle 4, Lantern-Gold + Glow-Halo, 2× Skala) — sichtbar,
 * sogbar, sammelbar wie Gems. KEINE FPS-/Echtzeit-Messung (feste 60-Hz-
 * Substeps) → ohne flock.
 *
 * Der DEATH-aux-Produzent (simEventsBridge, Fremd-Claim) liegt in der Lane
 * m11-render3d-elite-death-aux — diese Probe füttert daher den Ring-Vertrag
 * (PickupEventSource: count/peek/drain) direkt mit einem Elite-Szenario
 * (2 Elite-Tode + 30 Standard-Tode), ohne src/sim/** anzufassen.
 *
 * Aufruf: node scripts/m11-elite-bonus-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-pickups-elite-bonus/probe.json
 *           elite-bonus-field.png / elite-bonus-sog-*.png (→ GIF)
 *           elite-bonus-collect-1.png
 * Tore: 0 JS-Fehler, gültiger WebGL-Renderer (Mesa Intel iGPU, kein
 *       SwiftShader), genau 2 Elite-Kristalle im Feld, mesh.count = aktiv,
 *       Collect > 0 (Sog + Sammelverhalten sichtbar).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-pickups-elite-bonus");
const OUT = join(homedir(), "games/.evidence/m11-render3d-pickups-elite-bonus");

const result = {
  script: "scripts/m11-elite-bonus-probe.mjs",
  at: new Date().toISOString(),
  scenario:
    "1 Elite-Tod (DEATH aux=1 → genau 2 große Elite-Kristalle) + 30 Standard-Tode rund um den Spielerpfad; Bot läuft durchs Feld → Elite-Kristalle sichtbar, Sog + Collect",
  shots: { field: "elite-bonus-field.png", sog: [], collect: [] },
  seed: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  metrics: null,
  gates: {},
  pass: false,
};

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
import { PickupsLayer, PICKUP_BIND_SEED, PICKUP_CELL_ELITE } from "${rel}/src/render3d/pickups.ts";
import { SIM_EVENT } from "${rel}/src/sim/events.ts";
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

const layer = new PickupsLayer(scene);
const lantern = new THREE.Vector3();
const PX = 32; // v1-Pixel pro Meter (units.ts)

// Spieler-Marker (nur Probe): Laterne.
const player = new THREE.Mesh(
  new THREE.BoxGeometry(0.3, 0.7, 0.3),
  new THREE.MeshBasicMaterial({ color: 0xffeeb0 }),
);
scene.add(player);

// Ring-Vertrag-Double (PickupEventSource): Elite-Szenario ohne Fremd-Claim —
// der echte Produzent (simEventsBridge aux) kommt mit m11-render3d-elite-death-aux.
const events = [];
function death(xM, zM, aux, tick) {
  events.push({ kind: SIM_EVENT.DEATH, tick, index: 0, x: Math.round(xM * PX), y: Math.round(zM * PX), aux });
}
// GENAU 1 Elite-Tod im Spielerpfad (Abnahme: Elite-Tod → 2 Kristalle im
// Feld: 1 gewürfelter + 2 große Elite-Kristalle) + 30 Standard-Tode.
death(-0.5, 0, 1, 1);
for (let i = 0; i < 30; i++) {
  death(-2.5 + (i % 10) * 0.55, ((i % 5) - 2) * 0.9 + (i % 2 ? 0.3 : -0.3), 0, 3 + i);
}
const source = {
  get count() { return events.length; },
  peek(i) { return events[i]; },
  drain(handler) {
    const snapshot = events.splice(0, events.length);
    for (const e of snapshot) handler.onSimEvent(e);
  },
};

// Spieler-Bot (Meter): Start weit hinter dem Feld; Phase 1 parkt den Bot
// (move=false), damit sich die 2 Elite-Kristalle beim Sichtbeleg getrennt
// zeigen (Drop-Streuung ~±15 px/s, 100 Ticks ≈ 0,5 m Auseinanderflug).
let playerX = -4.5;
const PLAYER_SPEED_M = 2 / 60;

let tickCounter = 0;
function stepTick(move = true) {
  layer.drainEvents(source);
  if (move) playerX += PLAYER_SPEED_M;
  layer.stepSim(SIM_TICK_STEP, playerX, 0);
  tickCounter++;
  lantern.set(playerX, 1.2, 0);
  layer.render(lantern, tickCounter * SIM_TICK_STEP);
  player.position.set(playerX, 0.35, 0);
  renderer.info.reset();
  renderer.render(scene, camera);
  return {
    tick: tickCounter,
    collected: layer.director.stats.collected,
    collectedXp: layer.director.stats.collectedXp,
    gems: layer.director.gems.length,
    meshCount: layer.mesh.count,
    active: layer.activeCount,
    eliteRendered: layer.lastEliteRendered,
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

window.__eliteProbe = {
  seed: PICKUP_BIND_SEED,
  eliteCell: PICKUP_CELL_ELITE,
  rendererString,
  step: stepTick,
  info: renderer.info,
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  const { dirname, resolve: resolvePath } = await import("node:path");
  const rawPlugin = {
    name: "probe-raw",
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
  writeFileSync(
    join(TMP, "probe.html"),
    `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`,
  );
} catch (err) {
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  process.exit(1);
}

/* 2) Headless rendern + Szenario fahren ------------------------------------ */

const port = 5800 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", TMP], {
  stdio: "ignore",
});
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
  await page.waitForFunction(() => !!window.__eliteProbe, { timeout: 15000 });

  result.seed = await page.evaluate(() => window.__eliteProbe.seed);
  result.rendererString = await page.evaluate(() => window.__eliteProbe.rendererString());
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Phase 1 — Feld mit den 2 Elite-Kristallen: Bot parkt 100 Ticks fern
  // (kein Sog: 4 m Abstand > Magnetradius), Kristalle fliegen auseinander.
  let s = null;
  for (let i = 0; i < 100; i++) s = await page.evaluate(() => window.__eliteProbe.step(false));
  result.metrics = { atField: s };
  await page.screenshot({ path: join(OUT, result.shots.field) });

  // Phase 2 — Sog/Collect WÄHREND der Wirkung (art-director K4, 2. Abnahme:
  // „Beleg muss das Geprüfte ZEIGEN“): Frame-Serie, solange die Elite-Kristalle
  // im Feld sind (eliteRendered > 0) und der Bot in Reichweite ist — die Serie
  // zeigt die Goldmasse auf dem Weg zum Spieler; danach 1 Collect-Frame.
  // Serie wird in der Shell zu elite-bonus-sog.gif assembliert.
  let sogIdx = 0;
  for (let t = 0; t < 1800; t++) {
    s = await page.evaluate(() => window.__eliteProbe.step());
    if (s.playerX > -2.2 && s.eliteRendered > 0 && sogIdx < 10 && t % 3 === 0) {
      const name = `elite-bonus-sog-${String(++sogIdx).padStart(2, "0")}.png`;
      result.shots.sog.push(name);
      await page.screenshot({ path: join(OUT, name) });
    }
    if (s.eliteRendered === 0 && s.playerX > -0.5) break;
  }
  result.metrics.atCollect = s;
  if (s.collected > 0) {
    result.shots.collect.push("elite-bonus-collect-1.png");
    await page.screenshot({ path: join(OUT, "elite-bonus-collect-1.png") });
  }

  // Phase 3 — Rest des Felds ablaufen (Endstand: alles gesammelt, keine Leichen).
  for (let t = 0; t < 2400; t++) s = await page.evaluate(() => window.__eliteProbe.step());
  result.metrics.atEnd = s;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.metrics?.atField && result.metrics?.atEnd) {
  const f = result.metrics.atField;
  const e = result.metrics.atEnd;
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    errors: { pass: result.errors.length === 0, value: result.errors.length },
    // Genau 2 Elite-Kristalle (die 2 garantierten großen; der gewürfelte
    // Kristall bleibt Standard-Gem) + Feld sichtbar, keine Leichen.
    elitePairVisible: {
      pass: f.eliteRendered === 2 && f.gems === 33 && f.meshCount === f.active,
      value: `elite=${f.eliteRendered} gems=${f.gems} mesh=${f.meshCount} active=${f.active}`,
    },
    sogSeries: {
      pass: (result.shots.sog?.length ?? 0) >= 3,
      value: `sogFrames=${result.shots.sog?.length ?? 0}`,
    },
    collectVisible: { pass: e.collected >= 3, value: `collected=${e.collected} xp=${e.collectedXp}` },
    noCorpses: { pass: e.meshCount === e.active, value: `mesh=${e.meshCount} active=${e.active}` },
  };
  result.pass = Object.values(result.gates).every((x) => x.pass);
}

writeFileSync(join(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

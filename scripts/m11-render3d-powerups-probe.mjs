/**
 * m11-render3d-powerups-probe.mjs — Lane m11-render3d-powerups-bind (K5).
 *
 * Probe für die Powerup-Ebene (src/render3d/powerups.ts) an der ECHTEN
 * Progressions-API: Grants über `grantPowerup` (addPowerupSlot-Konsum),
 * 6/6 Typen EINZELN sichtbar (Shot-Reihe je Typ), Gruppen-Orbit, Aufnahme-Pop.
 * KEINE FPS-/Echtzeit-Messung (feste 60-Hz-Substeps im Probe-Entry) → ohne
 * flock.
 *
 * Aufbau: eigener Probe-Entry (three + PowerupsLayer) per rolldown in
 * ~/tmp/m11-render3d-powerups-bind/, statisch serviert, Chrome headless
 * (--use-angle=gles-egl → iGPU; SwiftShader = ungültig). main.ts wird NICHT
 * angefasst (fremder Claim) — deshalb eigener Entry.
 *
 * Aufruf:
 *   node scripts/m11-render3d-powerups-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-powerups-bind/probe.json
 *           powerups-probe-type-<id>.png (6), powerups-probe-orbit.png,
 *           powerups-probe-pop-*.png
 * Tore: 0 JS-Fehler, gültiger WebGL-Renderer (kein SwiftShader),
 *       je Typ 1 Instanz mit der richtigen Atlas-Zelle (unterscheidbar),
 *       Gruppen-Orbit 6 Instanzen, Pop sichtbar, Draw-Calls dokumentiert.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-powerups-bind");
const OUT = join(homedir(), "games/.evidence/m11-render3d-powerups-bind");

const result = {
  script: "scripts/m11-render3d-powerups-probe.mjs",
  at: new Date().toISOString(),
  scenario:
    "Grants über die echte Progressions-API (grantPowerup → addPowerupSlot): je Typ ein Solo-Shot, Gruppen-Orbit 6/6, Aufnahme-Pop-Moment",
  shots: { types: [], orbit: null, pops: [] },
  rendererString: null,
  rendererValid: false,
  errors: [],
  metrics: {},
  gates: {},
  pass: false,
};

if (!existsSync(join(REPO, "src/render3d/powerups.ts"))) {
  console.error("FEHLER: src/render3d/powerups.ts fehlt — im falschen Verzeichnis?");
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
import { PowerupsLayer, POWERUP_CELL_FOR_ID, POWERUP_ORBIT_RADIUS_M } from "${rel}/src/render3d/powerups.ts";
import { heightNearest } from "${rel}/src/render3d/worldfield.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";

const TYPES = ["boots", "tome", "heart", "charm", "whetstone", "hourglass"];

// Szene: Boden + Spieler-Marker; Kamera wird je Phase gesetzt.
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);

const layer = new PowerupsLayer(scene);
const hSpawn = heightNearest(0, 0); // reale Terrain-Höhe am Spawn (K5-Befund)
const lantern = new THREE.Vector3(0, hSpawn + 1.2, 0);
const camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.1, 60);

// Spieler-Marker (nur Probe): KLEIN + dunkel (art-director R1: der helle
// MeshBasic-Monolith dominierte jeden Beleg und verdeckte den Pop-Ring).
const player = new THREE.Mesh(
  new THREE.BoxGeometry(0.14, 0.34, 0.14),
  new THREE.MeshBasicMaterial({ color: 0x1e2a3a }),
);
player.position.set(0, hSpawn + 0.17, 0);
scene.add(player);

let time = 0;
function frame(dt) {
  layer.stepSim(dt);
  layer.render(0, 0, lantern, time);
  time += dt;
  renderer.info.reset();
  renderer.render(scene, camera);
  return {
    meshCount: layer.mesh.count,
    grants: layer.grantsTotal,
    pops: layer.pops.length,
    build: layer.build.passives.map((p) => p.id + ":" + p.level),
    calls: renderer.info.render.calls,
    tris: renderer.info.render.triangles,
  };
}

/**
 * Kamera FRONTAL auf das TATSÄCHLICH gerenderte Billboard legen (Matrix-
 * Position lesen — art-director R1: ein fester Winkel driftet mit der
 * Orbit-Zeit aus dem Bild). dist/lift relativ zur Billboard-Mitte.
 */
function aimAtInstance(index) {
  const m = new THREE.Matrix4();
  layer.mesh.getMatrixAt(index, m);
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  camera.position.set(p.x, p.y + 0.12, p.z + 2.2);
  camera.lookAt(p.x, p.y, p.z);
}

/**
 * Kamera FRONTAL auf einen Orbit-Winkel — und auf der REALEN Terrain-Höhe
 * (heightNearest, K5-Befund: Billboards hängen korrekt über dem Terrain,
 * ein y-fester Kamera-Blick schaut sie an vorbei).
 */
function aimAt(angle, dist, lift) {
  const bx = Math.cos(angle) * POWERUP_ORBIT_RADIUS_M;
  const bz = Math.sin(angle) * POWERUP_ORBIT_RADIUS_M;
  const by = heightNearest(bx, bz) + 0.85; // Billboard-Mitte (Basis+0.55+Bob)
  camera.position.set(bx, by + lift, bz + dist);
  camera.lookAt(bx, by, bz);
}

function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch { return "unknown"; }
}

window.__powerups = {
  rendererString,
  TYPES,
  CELL_FOR_ID: POWERUP_CELL_FOR_ID,
  /** Diagnose: Positionen + Boden + Pixel-Scan NACH Render (gleicher Task). */
  diagnose() {
    layer.build = { weapons: [], passives: [] };
    layer.pops.length = 0;
    layer.grantPowerup("boots", 1);
    frame(SIM_TICK_STEP);
    camera.position.set(0, 1.0, 4);
    camera.lookAt(0, 0.8, 0);
    frame(0);
    const m = new THREE.Matrix4();
    layer.mesh.getMatrixAt(0, m);
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(4);
    const found = [];
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (Math.abs(px[0] - 10) + Math.abs(px[1] - 14) + Math.abs(px[2] - 22) > 24) {
          found.push([x, y, px[0], px[1], px[2]]);
        }
      }
    }
    return {
      mat: Array.from(m.elements),
      foundCount: found.length,
      foundSample: found.slice(0, 8),
    };
  },
  /** Solo-Phase: frischer Layer, GENAU EIN Grant (echte API), Kamera drauf. */
  soloShot(id) {
    // Layer zurücksetzen: Build leeren + Pops leeren (nur Sicht-Spiegel).
    layer.build = { weapons: [], passives: [] };
    layer.pops.length = 0;
    layer.grantPowerup(id, 1);
    // Grant-Pop ablaufen lassen (28 Ticks > 0.4-s-Lifetime) → Solo-Shot
    // zeigt NUR das Powerup-Billboard.
    let m;
    for (let i = 0; i < 28; i++) m = frame(SIM_TICK_STEP);
    const d = layer.mesh.geometry.getAttribute("aData").array;
    aimAtInstance(0); // reale Billboard-Position (kein fester Winkel)
    frame(0);
    return { ...m, cell: d[0], expectedCell: POWERUP_CELL_FOR_ID[id] };
  },
  /** Gruppen-Phase: alle 6 Grants, Pops ablaufen lassen, Orbit-Wide-Shot. */
  orbitShot() {
    layer.build = { weapons: [], passives: [] };
    layer.pops.length = 0;
    for (const id of TYPES) layer.grantPowerup(id, 1);
    // Pops ablaufen lassen (28 Ticks > 0.4-s-Lifetime) → count = 6.
    let m;
    for (let i = 0; i < 28; i++) m = frame(SIM_TICK_STEP);
    // Gruppen-Orbit: Kamera auf reale Terrain-Höhe zentrieren.
    const h0 = heightNearest(0, 0);
    camera.position.set(0, h0 + 2.4, 3.2);
    camera.lookAt(0, h0 + 0.7, 0);
    frame(0);
    const cells = [];
    const d = layer.mesh.geometry.getAttribute("aData").array;
    for (let i = 0; i < 6; i++) cells.push(d[i * 3]);
    return { ...m, cells };
  },
  /** Pop-Phase: Grant + SOFORT Frame → Ring im Bild, Kamera nah am Spieler. */
  popShot(id) {
    const h0 = heightNearest(0, 0);
    camera.position.set(0.5, h0 + 1.0, 2.0);
    camera.lookAt(0, h0 + 0.25, 0); // Pop-Ring liegt am Boden (h0+0.06)
    layer.build = { weapons: [], passives: [] };
    layer.pops.length = 0;
    layer.grantPowerup(id, 1); // Pop spawnt an Spielerposition (0,0)
    frame(0); // kein stepSim: Pop-Alter 0 → Ring voll
    return { meshCount: layer.mesh.count, pops: layer.pops.length };
  },
  /** Pop ausgereift (Mitte der Lebenszeit) — zweiter Moment. */
  popStep(n) {
    let m;
    for (let i = 0; i < n; i++) m = frame(SIM_TICK_STEP);
    return m;
  },
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  const bundleOut = await rolldown({ input: entry });
  await bundleOut.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(join(TMP, "probe.html"), `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`);
} catch (err) {
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  process.exit(1);
}

/* 2) Headless rendern + Szenario fahren ------------------------------------ */

const port = 7400 + Math.floor(Math.random() * 200); // 5900-6100 kollidiert mit Parallel-Lanes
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
  await page.waitForFunction(() => !!window.__powerups, { timeout: 15000 });

  // Diagnose-Lauf (K5-Befund): Positionen + Pixel-Scan direkt nach Render.
  result.metrics.diagnose = await page.evaluate(() => window.__powerups.diagnose());

  result.rendererString = await page.evaluate(() => window.__powerups.rendererString());
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Phase A — Solo-Shots: 6/6 Typen EINZELN sichtbar (echte Grants).
  result.metrics.solo = {};
  for (const id of ["boots", "tome", "heart", "charm", "whetstone", "hourglass"]) {
    const m = await page.evaluate((t) => window.__powerups.soloShot(t), id);
    result.metrics.solo[id] = m;
    const name = `powerups-probe-type-${id}.png`;
    result.shots.types.push(name);
    await page.screenshot({ path: join(OUT, name) });
  }

  // Phase B — Gruppen-Orbit: 6/6 im Ring (Pops abgelaufen, count = 6).
  const orbit = await page.evaluate(() => window.__powerups.orbitShot());
  result.metrics.orbit = orbit;
  result.shots.orbit = "powerups-probe-orbit.png";
  await page.screenshot({ path: join(OUT, result.shots.orbit) });

  // Phase C — Aufnahme-Pop: Grant → sofort + Mitte der Lebenszeit.
  const pop0 = await page.evaluate(() => window.__powerups.popShot("charm"));
  result.metrics.pop0 = pop0;
  result.shots.pops.push("powerups-probe-pop-start.png");
  await page.screenshot({ path: join(OUT, "powerups-probe-pop-start.png") });
  const popMid = await page.evaluate(() => window.__powerups.popStep(8));
  result.metrics.popMid = popMid;
  result.shots.pops.push("powerups-probe-pop-mid.png");
  await page.screenshot({ path: join(OUT, "powerups-probe-pop-mid.png") });
  // Pop-Ende: abgelaufen → nur noch das Powerup (Expiry-Nachweis).
  const popEnd = await page.evaluate(() => window.__powerups.popStep(28));
  result.metrics.popEnd = popEnd;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.metrics.solo && result.metrics.orbit) {
  const soloOk = Object.entries(result.metrics.solo).every(
    ([id, m]) => m.meshCount === 1 && m.cell === m.expectedCell && m.build[0] === `${id}:1`,
  );
  const o = result.metrics.orbit;
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    errors: { pass: result.errors.length === 0, value: result.errors.length },
    soloSixTypes: { pass: soloOk, value: JSON.stringify(result.metrics.solo) },
    orbitSix: {
      pass: o.meshCount === 6 && new Set(o.cells).size === 6 && o.pops === 0,
      value: `count=${o.meshCount} cells=[${o.cells}] pops=${o.pops}`,
    },
    popVisible: { pass: result.metrics.pop0?.pops === 1 && result.metrics.popMid?.pops === 1, value: `start=${result.metrics.pop0?.pops} mid=${result.metrics.popMid?.pops}` },
    popExpiry: { pass: result.metrics.popMid?.pops === 1 && result.metrics.popEnd?.pops === 0 && result.metrics.popEnd?.meshCount === 1, value: `start=${result.metrics.pop0?.pops} end=${result.metrics.popEnd?.pops} count=${result.metrics.popEnd?.meshCount}` },
    drawCalls: { pass: (result.metrics.orbit?.calls ?? 99) <= 3, value: `calls=${result.metrics.orbit?.calls} tris=${result.metrics.orbit?.tris}` },
  };
  result.pass = Object.values(result.gates).every((x) => x.pass);
}

writeFileSync(join(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

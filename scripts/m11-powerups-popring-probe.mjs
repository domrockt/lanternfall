/**
 * m11-powerups-popring-probe.mjs — Lane m11-render3d-powerups-popring (K1/K4).
 *
 * Befund-Karte (Offener Punkt aus docs/lanes/m11-render3d-powerups-bind.md):
 * "Pop-Ring ist ein Billboard (+z) — beim seitlichen Vorbeilauf dünner."
 * Der Ring (und geprüft: die Powerup-Billboards) stehen mit Identitäts-
 * Quaternion fest im Raum (Plane-Normale +z) — seitliche Kameras sehen sie
 * kantig/kollabiert.
 *
 * Messung (KEINE FPS-/Echtzeit-Messung → ohne flock): ein Aufnahme-Pop-Ring
 * allein im Bild (Build geleert), Ring-Pixel-Höhe (Bounding-Box) aus dem
 * Rendering-Buffer, einmal frontal (+z) und einmal 90° seitlich (+x).
 *
 * Modus (ARGV[2]):
 *   before — render() OHNE Kamera-Arg (Legacy-Stand, Identität). Tor:
 *            Defekt sichtbar (Seitenhöhe < 50 % der Frontalhöhe).
 *   after  — render() MIT Kamera-Arg (quaternion-basiertes Kamera-Facing). Tor:
 *            Seitenhöhe >= 80 % der Frontalhöhe.
 *
 * Aufruf: node scripts/m11-powerups-popring-probe.mjs before|after
 * Belege: ~/games/.evidence/m11-render3d-powerups-popring/ (probe-<mode>.json
 *         + PNGs); Abnahme-Shots (after) zusätzlich in shots/abnahme/.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const MODE = process.argv[2] === "after" ? "after" : "before";
const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-powerups-popring");
const OUT = join(homedir(), "games/.evidence/m11-render3d-powerups-popring");

const result = {
  script: "scripts/m11-powerups-popring-probe.mjs",
  mode: MODE,
  at: new Date().toISOString(),
  scenario:
    MODE === "after"
      ? "Pop-Ring quaternion-basiert zur Kamera (render() mit Kamera-Arg): Seitenhöhe >= 80 % Frontalhöhe"
      : "Vorher-Stand (render() ohne Kamera-Arg, Identität +z): Defekt — Seitenhöhe kollabiert",
  shots: {},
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
import { PowerupsLayer } from "${rel}/src/render3d/powerups.ts";
import { heightNearest } from "${rel}/src/render3d/worldfield.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";

// Szene: NUR der Layer — kein Spieler-Marker, kein Terrain-Extra: die Pixel-
// Bounding-Box Nicht-Hintergrund = der Ring allein.
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setSize(1280, 720, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const BG = [10, 14, 22]; // 0x0a0e16

const layer = new PowerupsLayer(scene);
const h0 = heightNearest(0, 0);
const lantern = new THREE.Vector3(0, h0 + 1.2, 0);
const camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.1, 60);
let time = 0;

function frame(dt, facing) {
  layer.stepSim(dt);
  // facing=true → Fix-Pfad (render() mit Kamera-Arg); false → Legacy-Stand.
  if (facing) layer.render(0, 0, lantern, time, camera);
  else layer.render(0, 0, lantern, time);
  time += dt;
  renderer.info.reset();
  renderer.render(scene, camera);
  return { count: layer.mesh.count, calls: renderer.info.render.calls };
}

/** Frischer Pop-Ring allein: Grant (echte API) → Build leeren → nur Ring. */
function resetPop() {
  layer.build = { weapons: [], passives: [] };
  layer.pops.length = 0;
  frame(SIM_TICK_STEP, false); // Spielerposition dem Layer bekannt geben
  layer.grantPowerup("charm", 1); // Pop spawnt an Spielerposition (0,0)
  layer.build = { weapons: [], passives: [] }; // Billboard raus — NUR der Ring
  for (let i = 0; i < 4; i++) frame(SIM_TICK_STEP, false); // Ring anreifen (~0.07 s, t01 ≈ 0.17)
}

/** Kamera FRONTAL (+z) bzw. 90° SEITLICH (+x), horizontal auf die Ring-Mitte. */
function placeCamera(angle) {
  const ry = h0 + 0.06;
  if (angle === "frontal") { camera.position.set(0, ry, 2.4); camera.lookAt(0, ry, 0); }
  else { camera.position.set(2.4, ry, 0); camera.lookAt(0, ry, 0); }
}

/** Ring-Pixel-Bounding-Box aus dem Render-Buffer (ein readPixels, JS-Scan). */
function measure(angle, facing) {
  resetPop();
  placeCamera(angle);
  const m = frame(0, facing);
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let minY = -1, maxY = -1, minX = -1, maxX = -1, px = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.abs(buf[i] - BG[0]) + Math.abs(buf[i + 1] - BG[1]) + Math.abs(buf[i + 2] - BG[2]) > 24) {
        px++;
        if (minY < 0 || y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (minX < 0 || x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  return {
    heightPx: minY < 0 ? 0 : maxY - minY + 1,
    widthPx: minX < 0 ? 0 : maxX - minX + 1,
    ringPixels: px,
    meshCount: m.count,
  };
}

function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch { return "unknown"; }
}

window.__popring = {
  rendererString,
  measure,
  /** Messreihe: frontal + seitlich im aktuellen Modus. */
  run(facing) {
    return {
      frontal: measure("frontal", facing),
      side: measure("side", facing),
    };
  },
};
`,
);

let bundle;
try {
  const { rolldown } = await import("rolldown");
  const bundleOut = await rolldown({ input: entry });
  await bundleOut.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(join(TMP, "probe.html"), `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#0a0e16}</style></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`);
} catch (err) {
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  process.exit(1);
}

/* 2) Headless rendern + Messung -------------------------------------------- */

const port = 7500 + Math.floor(Math.random() * 200); // 5900-6100 + 7400+ (bind-Lane) kollidieren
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
  await page.waitForFunction(() => !!window.__popring, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__popring.rendererString());
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Messung im Modus des Laufs (before: Legacy ohne Kamera-Arg / after: Kamera-Facing).
  result.metrics.popring = await page.evaluate((facing) => window.__popring.run(facing), MODE === "after");

  // Shots (evidence): frontal + seitlich je Modus — JEDES Mal deterministisch
  // neu messen (resetPop + placeCamera + render), dann sofort ablichten.
  for (const angle of ["frontal", "side"]) {
    const name = `popring-${MODE}-${angle === "side" ? "seitlich" : "frontal"}.png`;
    result.shots[angle] = name;
    await page.evaluate(
      ({ a, f }) => window.__popring.measure(a, f),
      { a: angle, f: MODE === "after" },
    );
    await page.screenshot({ path: join(OUT, name) });
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore ------------------------------------------------------------------ */

const m = result.metrics.popring;
if (m) {
  const ratio = m.frontal.heightPx > 0 ? m.side.heightPx / m.frontal.heightPx : 0;
  result.metrics.sideRatio = Number(ratio.toFixed(3));
  const common = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    errors: { pass: result.errors.length === 0, value: result.errors.length },
    ringAlone: { pass: m.frontal.meshCount === 1 && m.side.meshCount === 1, value: `frontal=${m.frontal.meshCount} side=${m.side.meshCount}` },
    ringVisibleFrontal: { pass: m.frontal.heightPx >= 40, value: `${m.frontal.heightPx} px` },
  };
  if (MODE === "after") {
    result.gates = {
      ...common,
      sideHeightRatio: { pass: ratio >= 0.8, value: `${(ratio * 100).toFixed(1)} % (Tor: >= 80 %)` },
    };
  } else {
    result.gates = {
      ...common,
      defectVisible: { pass: ratio < 0.5, value: `${(ratio * 100).toFixed(1)} % (Defekt-Tor: < 50 %)` },
    };
  }
  result.pass = Object.values(result.gates).every((x) => x.pass);

  // Abnahme-Shots (nur after, nur bei PASS): frontal + seitlich ins Repo.
  if (MODE === "after" && result.pass) {
    const abnahme = join(REPO, "shots/abnahme");
    mkdirSync(abnahme, { recursive: true });
    copyFileSync(join(OUT, "popring-after-frontal.png"), join(abnahme, "m11-powerups-popring-frontal.png"));
    copyFileSync(join(OUT, "popring-after-seitlich.png"), join(abnahme, "m11-powerups-popring-seitlich.png"));
    result.abnahmeShots = ["shots/abnahme/m11-powerups-popring-frontal.png", "shots/abnahme/m11-powerups-popring-seitlich.png"];
  }
}

writeFileSync(join(OUT, `probe-${MODE}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

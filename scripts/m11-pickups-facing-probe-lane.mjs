/**
 * KOPIE fuer Lane m11-render3d-pickups-herz-optik (G6-Regression):
 * Original scripts/m11-pickups-facing-probe.mjs bleibt UNVERAENDERT (Claim).
 * Unterschiede: eigener OUT/TMP + rolldown-Plugin fuer `?raw`/PNG-Importe
 * (die Original-Datei scheitert hier am ?raw-Import). Gates identisch.
 *
 * m11-pickups-facing-probe.mjs — Lane m11-render3d-pickups-kamerafacing (K0/K4).
 *
 * ANLASS (Folgebedarf aus docs/lanes/m11-render3d-powerups-popring.md Z.125):
 * "pickups.ts (Gems/Herzen, identischer Defekt-Typ)". In
 * `PickupsLayer.render()` wird JEDE Instanz mit `mat4.compose(pos, this.q,
 * scale)` gesetzt; `this.q` ist eine NIE veraenderte Identitaets-Quaternion.
 * Die Plane-Normale steht damit fest auf +z: seitliche Kameras sehen das
 * Billboard kantig — bei exakt 90° ist die Flaeche 0 px (nichts gerastert),
 * d.h. Gems/Herzen verschwinden aus dem Bild.
 *
 * VORBILD: Lane m11-render3d-powerups-popring (K2: faceQ.copy(camera.quaternion)
 * je Frame, Instanz-Quaternion = Kamera-Quaternion). Hier zusaetzlich die
 * Kamera-Erfassung per `mesh.onBeforeRender` (Muster billboards.ts "Muss 4"),
 * weil `main.ts` (fremder Claim) `render(lantern, time)` OHNE Kamera aufruft —
 * der Fix muss ohne Signatur-Aenderung am Aufrufer wirken.
 *
 * MESSUNG (keine Spiel-FPS; nur p95-CPU-Frame-Zeit des Layers → Lauf unter
 * `flock /home/ai/games/.lf-perf.lock`): pro Szene NUR der Pickup-Layer im
 * Bild (Hintergrund 0x0a0e16), Hoehe/Breite = Bounding-Box der
 * Nicht-Hintergrund-Pixel aus dem Render-Buffer (readPixels), Kamera 6 m,
 * fov 40, Zielhoehe = Pickup-Mitte.
 *
 * Modus (ARGV[2]):
 *   before — Ist-Stand VOR dem Fix (render() ohne Kamera-Arg, Identitaet +z).
 *   after  — Fix-Stand (render() mit Kamera-Arg; zusaetzlich Fallback-Messung
 *            render() OHNE Arg nach einem onBeforeRender-Capture).
 *
 * ── GATES, FIXIERT VOR DER MESSUNG (nicht nachtraeglich anpassen) ──────────
 * G1  Renderer gueltig: kein SwiftShader/llvmpipe/software — beide Modi.
 * G2  0 JS-Fehler (pageerror/console.error) — beide Modi.
 * G3  Szene sauber: mesh.count == erwartete Instanzen (gem 1, heart 1,
 *     elite 3, fallback 1) — beide Modi.
 * G4  Frontal sichtbar: Gem-Hoehe >= 60 px, Herz-Hoehe >= 60 px — beide Modi.
 * G5  VORHER-Defekt (nur before): Seitenhoehe (90°) < 50 % der Frontalhoehe
 *     fuer Gem UND Herz; zusaetzlich Ist-Erwartung Seitenhoehe == 0 px.
 * G6  NACHHER-Fix (nur after): Seitenhoehe (90°) >= 80 % der Frontalhoehe
 *     fuer Gem, Herz, Elite UND Fallback-Pfad; Gem/Herz-Seitenhoehe > 0 px.
 * G7  Winkel-Treue 0°/45° (nur after): |Hoehe(after) - Hoehe(before)| <= 1 px
 *     fuer Gem und Herz (Vergleich gegen probe-before.json).
 * G8  Kosten (nur after): Draw-Calls/Frame == VORHER (+0) UND
 *     renderer.info.memory.textures == VORHER (+0).
 * G9  p95-CPU-Frame-Zeit (nur after) <= VORHER + 0.05 ms (14 Instanzen,
 *     240 Frames).
 * G10 Verhalten bitgleich (nur after): Fingerprint (Gem-Felder + Herzen +
 *     gesammelte Herzen nach fixem Szenario) == VORHER.
 *
 * Aufruf: flock /home/ai/games/.lf-perf.lock node scripts/m11-pickups-facing-probe.mjs before|after
 * Belege: ~/games/.evidence/m11-render3d-pickups-kamerafacing/ (probe-<mode>.json
 *         + PNGs + Kontaktbogen); VORHER/NACHHER-JSON zusaetzlich in
 *         shots/abnahme/ (Commit-Pflicht).
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const MODE = process.argv[2] === "after" ? "after" : "before";
const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-pickups-herz-optik/facing-probe");
const OUT = join(homedir(), "games/.evidence/m11-render3d-pickups-herz-optik/facing");
const ANGLE_TILES = ["gem", "heart"];

/** Gates wie im Kopf fixiert — hier nur als Doku-Objekt im JSON. */
const GATES_FIXED = {
  G1: "Renderer gueltig (kein SwiftShader/llvmpipe/software)",
  G2: "0 JS-Fehler",
  G3: "mesh.count == erwartete Instanzen (gem 1, heart 1, elite 3, fallback 1)",
  G4: "Frontal sichtbar: gem/heart >= 60 px",
  G5: "before: Seitenhoehe(90) < 50 % Frontalhoehe (Gem UND Herz), Ist 0 px",
  G6: "after: Seitenhoehe(90) >= 80 % Frontalhoehe (Gem, Herz, Elite, Fallback), Gem/Herz > 0 px",
  G7: "after: |Hoehe 0/45 - before| <= 1 px (Gem UND Herz)",
  G8: "after: Draw-Calls +0 UND Texturen +0 gegen before",
  G9: "after: p95-Frame-Zeit <= before + 0.05 ms",
  G10: "after: Verhaltens-Fingerprint == before",
};

const result = {
  script: "scripts/m11-pickups-facing-probe.mjs",
  mode: MODE,
  at: new Date().toISOString(),
  scenario:
    MODE === "after"
      ? "Kamera-Facing: Instanz-Quaternion = Kamera-Quaternion (render() mit Kamera-Arg) + onBeforeRender-Fallback ohne Arg"
      : "Ist-Stand: Identitaets-Quaternion (Plane-Normale +z), render() ohne Kamera-Arg",
  gatesFixed: GATES_FIXED,
  shots: {},
  contactSheet: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  metrics: {},
  gates: {},
  pass: false,
};

if (!existsSync(join(REPO, "src/render3d/pickups.ts"))) {
  console.error("FEHLER: src/render3d/pickups.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (rolldown, TS-faehig) -------------------------------- */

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
import { PickupsLayer } from "${rel}/src/render3d/pickups.ts";
import { heightNearest } from "${rel}/src/render3d/worldfield.ts";
import { SIM_TICK_STEP } from "${rel}/src/sim/clock.ts";
import { SimEventRing } from "${rel}/src/sim/events.ts";
import { SeededRng } from "${rel}/src/logic/rng.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: "high-performance",
  preserveDrawingBuffer: true,
});
renderer.setSize(1280, 720);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const BG = [10, 14, 22]; // 0x0a0e16
const h0 = heightNearest(0, 0);
const lantern = new THREE.Vector3(0, h0 + 1.4, 0);
const camera = new THREE.PerspectiveCamera(40, 1280 / 720, 0.1, 80);

// EIN Layer fuer alle Messungen: Textur-/Geometrie-Zahl bleibt stabil
// (G8 vergleicht renderer.info.memory.textures). Zwischen Szenarien werden
// nur Gem-/Herz-Bestaende geleert — kein Verhaltens-Unterschied zum Spiel.
const layer = new PickupsLayer(scene);
let time = 0.5; // fixer Bob-Frame je Messung (deterministisch)
let lastCalls = 0;

function clearPickups() {
  layer.director.gems.length = 0;
  layer.hearts.length = 0;
  layer.heartsCollected = 0;
  layer.mesh.count = 0;
  time = 0.5;
}

function setupGem() {
  clearPickups();
  layer.director.drop(0, 0, "medium", new SeededRng(1));
}
function setupHeart() {
  clearPickups();
  layer.dropHeart(0, 0);
}
function setupElite() {
  clearPickups();
  const ring = new SimEventRing();
  ring.pushDeath(0, 0, 0, 0, true); // DEATH aux=1 -> 1 Wurf + 2 Elite-Kristalle
  layer.drainEvents(ring);
}
function setupField() {
  clearPickups();
  const rng = new SeededRng(7);
  const sizes = ["small", "medium", "large"];
  for (let i = 0; i < 12; i++) {
    layer.director.drop(20 + (i % 4) * 26, 20 + Math.floor(i / 4) * 22, sizes[i % 3], rng);
  }
  layer.dropHeart(48, 48);
  layer.dropHeart(104, 48);
}

/** Kamera auf Azimut (Grad, 0 = frontal +z), Zielhoehe = Pickup-Mitte. */
function placeCamera(deg, aimY) {
  const R = 6;
  const rad = (deg * Math.PI) / 180;
  camera.position.set(R * Math.sin(rad), h0 + aimY, R * Math.cos(rad));
  camera.lookAt(0, h0 + aimY, 0);
  camera.updateMatrixWorld(true);
}

/** Ein Frame: Layer spiegeln + zeichnen. facing = render() MIT Kamera-Arg. */
function draw(facing) {
  if (facing) layer.render(lantern, time, camera);
  else layer.render(lantern, time);
  time += SIM_TICK_STEP;
  renderer.info.reset();
  renderer.render(scene, camera);
  lastCalls = renderer.info.render.calls;
}

/** Bounding-Box der Nicht-Hintergrund-Pixel (ein readPixels, JS-Scan). */
function bbox() {
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let minY = -1, maxY = -1, minX = -1, maxX = -1, px = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const d = Math.abs(buf[i] - BG[0]) + Math.abs(buf[i + 1] - BG[1]) + Math.abs(buf[i + 2] - BG[2]);
      if (d > 24) {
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
    pixels: px,
  };
}

const AIM = { gem: 0.46, heart: 0.63, elite: 0.6, fallback: 0.46 };
const SETUP = { gem: setupGem, heart: setupHeart, elite: setupElite, fallback: setupGem };

function measure(kind, deg, facing) {
  SETUP[kind]();
  placeCamera(deg, AIM[kind]);
  if (kind === "fallback") {
    // main.ts-Pfad: render() OHNE Kamera-Arg. Frame 1 erfasst die Kamera im
    // onBeforeRender, Frame 2 nutzt sie (ein Frame Verzug, wie billboards.ts).
    draw(false);
    time = 0.5;
    draw(false);
  } else {
    draw(facing);
  }
  const bb = bbox();
  return { ...bb, meshCount: layer.mesh.count, calls: lastCalls };
}

/** Verhaltens-Fingerprint (fixer Seed, 120 Ticks, DEATH/CHEST/BOSS) — G10. */
function fingerprint() {
  clearPickups();
  const ring = new SimEventRing();
  for (let i = 0; i < 8; i++) {
    ring.pushDeath(0, i, 40 + i * 24, 40 + (i % 3) * 16, i === 3);
  }
  ring.pushChest(0, 120, 120);
  ring.pushBoss(0, 0, 180, 180);
  for (let k = 0; k < 120; k++) {
    layer.drainEvents(ring);
    layer.stepSim(SIM_TICK_STEP, 0.5 + 0.05 * k * SIM_TICK_STEP, 0.5 + 0.02 * Math.sin(k * 0.01));
  }
  const r = (v) => Math.round(v * 1e4) / 1e4;
  const gems = layer.director.gems.map((g) => [g.size, g.value, r(g.x), r(g.y), r(g.vx), r(g.vy), r(g.age), g.active]);
  const hearts = layer.hearts.map((hh) => [r(hh.x), r(hh.y), r(hh.age)]);
  return JSON.stringify({ gems, hearts, collected: layer.heartsCollected });
}

/** p95-CPU-Frame-Zeit (Layer-Render + Draw) ueber 240 Frames, 14 Instanzen. */
function frameTimes(facing) {
  setupField();
  placeCamera(45, 0.5);
  for (let i = 0; i < 20; i++) draw(facing); // Warmup
  const times = [];
  for (let i = 0; i < 240; i++) {
    const t0 = performance.now();
    draw(facing);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return {
    p50: times[Math.floor(times.length * 0.5)],
    p95: times[Math.floor(times.length * 0.95)],
    calls: lastCalls,
    textures: renderer.info.memory.textures,
    instances: layer.mesh.count,
  };
}

function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch {
    return "unknown";
  }
}

window.__pickupsFacing = {
  rendererString,
  measure,
  /** Messreihe im Modus des Laufs: gem/heart/elite je 0/45/90 + Fallback. */
  run(facing) {
    const out = {};
    for (const kind of ["gem", "heart", "elite"]) {
      out[kind] = {
        frontal: measure(kind, 0, facing),
        deg45: measure(kind, 45, facing),
        side: measure(kind, 90, facing),
      };
    }
    out.fallback = { side: measure("fallback", 90, facing) };
    out.frame = frameTimes(facing);
    out.fingerprint = fingerprint();
    return out;
  },
  /** Ein Einzelbild fuer den Kontaktbogen (vor dem Screenshot aufrufen). */
  shot(kind, deg, facing) {
    return measure(kind, deg, facing);
  },
};
`,
);

let bundleOk = true;
try {
  const { rolldown } = await import("rolldown");
  const rawPlugin = {
    name: "vite-raw-and-assets",
    load(id) {
      if (id.endsWith("?raw")) return `export default ${JSON.stringify(readFileSync(id.slice(0, -4), "utf8"))};`;
      if (/\.(png|jpg|webp|ktx2)$/.test(id)) return "export default '';";
      return null;
    },
  };
  const bundleOut = await rolldown({ input: entry, plugins: [rawPlugin] });
  await bundleOut.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(
    join(TMP, "probe.html"),
    '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#0a0e16;overflow:hidden}canvas{display:block}</style></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n',
  );
} catch (err) {
  bundleOk = false;
  console.error("FEHLER: rolldown-Bundle fehlgeschlagen:", err);
  result.errors.push(`bundle: ${err}`);
}

/* 2) Headless rendern + Messung -------------------------------------------- */

if (bundleOk) {
  const port = 7900 + Math.floor(Math.random() * 200); // 5900-6100/7400-7600 belegt (andere Lanes)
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
    await page.waitForFunction(() => !!window.__pickupsFacing, { timeout: 20000 });

    result.rendererString = await page.evaluate(() => window.__pickupsFacing.rendererString());
    result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
    if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);

    result.metrics = await page.evaluate((facing) => window.__pickupsFacing.run(facing), MODE === "after");

    // Beleg-Shots je Azimut (gem + heart), danach Kontaktbogen 3 Spalten x 2 Zeilen.
    for (const kind of ANGLE_TILES) {
      for (const [deg, label] of [[0, "0"], [45, "45"], [90, "90"]]) {
        const name = `pickups-${MODE}-${kind}-${label}.png`;
        await page.evaluate(
          ({ k, d, f }) => window.__pickupsFacing.shot(k, d, f),
          { k: kind, d: deg, f: MODE === "after" },
        );
        await page.screenshot({ path: join(OUT, name) });
        result.shots[`${kind}${label}`] = name;
      }
    }
  } catch (err) {
    result.errors.push(String(err));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

/* 3) Kontaktbogen (3 Azimute x 2 Pickup-Arten) ------------------------------ */

if (result.shots.gem0) {
  const sheet = join(OUT, `pickups-${MODE}-kontaktbogen.png`);
  const files = [];
  for (const kind of ANGLE_TILES) {
    for (const label of ["0", "45", "90"]) files.push(join(OUT, `pickups-${MODE}-${kind}-${label}.png`));
  }
  const r = spawnSync("montage", [...files, "-tile", "3x2", "-geometry", "+6+6", "-background", "#101822", sheet], {
    encoding: "utf8",
  });
  if (r.status === 0 && existsSync(sheet)) result.contactSheet = `pickups-${MODE}-kontaktbogen.png`;
  else result.errors.push(`montage: rc=${r.status} ${r.stderr ?? ""}`);
}

/* 4) Tore ------------------------------------------------------------------ */

const beforePath = join(OUT, "probe-before.json");
const before = MODE === "after" && existsSync(beforePath)
  ? JSON.parse(readFileSync(beforePath, "utf8"))
  : null;
if (MODE === "after" && !before) result.errors.push("probe-before.json fehlt — G7/G8/G9/G10 nicht pruefbar");

const m = result.metrics;
const ratio = (x) => (x && x.frontal.heightPx > 0 ? x.side.heightPx / x.frontal.heightPx : 0);

if (m && m.gem && m.heart) {
  const common = {
    G1_renderer: { pass: result.rendererValid, value: result.rendererString },
    G2_errors: { pass: result.errors.length === 0, value: result.errors },
    G3_instances: {
      pass: m.gem.frontal.meshCount === 1 && m.heart.frontal.meshCount === 1
        && m.elite.frontal.meshCount === 3 && m.fallback.side.meshCount === 1,
      value: `gem=${m.gem.frontal.meshCount} heart=${m.heart.frontal.meshCount} elite=${m.elite.frontal.meshCount} fallback=${m.fallback.side.meshCount}`,
    },
    G4_frontalVisible: {
      pass: m.gem.frontal.heightPx >= 60 && m.heart.frontal.heightPx >= 60,
      value: `gem=${m.gem.frontal.heightPx}px heart=${m.heart.frontal.heightPx}px (Tor >= 60 px)`,
    },
  };

  if (MODE === "before") {
    result.gates = {
      ...common,
      G5_defect: {
        pass: ratio(m.gem) < 0.5 && ratio(m.heart) < 0.5,
        value: `gem=${(ratio(m.gem) * 100).toFixed(1)}% heart=${(ratio(m.heart) * 100).toFixed(1)}% (Tor < 50%)`,
      },
    };
  } else {
    const dh = (kind, deg) => Math.abs(
      m[kind][deg].heightPx - (before?.metrics?.[kind]?.[deg]?.heightPx ?? Number.NaN),
    );
    const p95Delta = before?.metrics?.frame ? m.frame.p95 - before.metrics.frame.p95 : Number.NaN;
    result.comparison = {
      gem_dH_0: dh("gem", "frontal"),
      gem_dH_45: dh("gem", "deg45"),
      heart_dH_0: dh("heart", "frontal"),
      heart_dH_45: dh("heart", "deg45"),
      callsBefore: before?.metrics?.frame?.calls ?? null,
      callsAfter: m.frame.calls,
      texturesBefore: before?.metrics?.frame?.textures ?? null,
      texturesAfter: m.frame.textures,
      p95Before: before?.metrics?.frame?.p95 ?? null,
      p95After: m.frame.p95,
      p95Delta,
      fingerprintEqual: before ? m.fingerprint === before.metrics.fingerprint : null,
    };
    const c = result.comparison;
    result.gates = {
      ...common,
      G6_sideRatio: {
        pass: ratio(m.gem) >= 0.8 && ratio(m.heart) >= 0.8 && ratio(m.elite) >= 0.8
          && m.fallback.side.heightPx >= 0.8 * m.gem.frontal.heightPx
          && m.gem.side.heightPx > 0 && m.heart.side.heightPx > 0,
        value: `gem=${(ratio(m.gem) * 100).toFixed(1)}% heart=${(ratio(m.heart) * 100).toFixed(1)}% `
          + `elite=${(ratio(m.elite) * 100).toFixed(1)}% fallback=${m.fallback.side.heightPx}px `
          + `(Tor >= 80%, Gem/Herz > 0 px)`,
      },
      G7_angleFidelity: {
        pass: c.gem_dH_0 <= 1 && c.gem_dH_45 <= 1 && c.heart_dH_0 <= 1 && c.heart_dH_45 <= 1,
        value: `gem dH(0)=${c.gem_dH_0}px dH(45)=${c.gem_dH_45}px heart dH(0)=${c.heart_dH_0}px dH(45)=${c.heart_dH_45}px (Tor <= 1 px)`,
      },
      G8_cost: {
        pass: c.callsBefore === c.callsAfter && c.texturesBefore === c.texturesAfter,
        value: `calls ${c.callsBefore}->${c.callsAfter}, textures ${c.texturesBefore}->${c.texturesAfter} (Tor +0/+0)`,
      },
      G9_frameTime: { pass: c.p95Delta <= 0.05, value: `p95 ${c.p95Before}->${c.p95After} ms (d=${c.p95Delta}) (Tor <= +0.05 ms)` },
      G10_behavior: { pass: c.fingerprintEqual === true, value: c.fingerprintEqual ? "Fingerprint identisch" : "Fingerprint ABWEICHEND" },
    };
  }
  result.pass = Object.values(result.gates).every((g) => g.pass);

  // Abnahme-Belege (nur after, nur bei PASS): JSON + PNGs + Kontaktbogen ins Repo.
  const abnahme = join(REPO, "shots/abnahme");
  mkdirSync(abnahme, { recursive: true });
  if (MODE === "after") {
    writeFileSync(join(abnahme, "m11-pickups-herz-facing-after.json"), JSON.stringify(result, null, 2));
    if (result.pass && result.contactSheet) {
      for (const f of Object.values(result.shots)) {
        copyFileSync(join(OUT, f), join(abnahme, f.replace(`pickups-after-`, "m11-pickups-herz-facing-")));
      }
      copyFileSync(join(OUT, result.contactSheet), join(abnahme, "m11-pickups-herz-facing-kontaktbogen.png"));
    }
  } else if (result.pass) {
    writeFileSync(join(abnahme, "m11-pickups-facing-before.json"), JSON.stringify(result, null, 2));
  }
}

writeFileSync(join(OUT, `probe-${MODE}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

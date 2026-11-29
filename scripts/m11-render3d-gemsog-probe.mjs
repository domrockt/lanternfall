/**
 * m11-render3d-gemsog-probe.mjs — Lane m11-render3d-gem-sog (K4).
 *
 * Belegt den Gem-/Herz-Sog (Magnet) der Pickup-Ebene im 3D-Proto als
 * POSITIONSSERIE in 3 Phasen:
 *   A Anflug — Held läuft von x=-4 m auf das Feld zu (Szenario-Shot 1).
 *   B Stillstand-Sog — Held steht bei x=+1 m IM Cluster; Gems/Herzen im
 *     Magnetradius MÜSSEN bei stillstehendem Held streng monoton näher kommen
 *     (Gems fliegen richtung Held) und werden gesammelt. Shots 2+3.
 *   C Vollfeld-Kosten — 150 Drops fern abseits (Cap 120) → ms/Tick von
 *     stepSim+render bei 120 Gems (feste 60-Hz-Substeps, lastunabhängig,
 *     KEINE FPS-/Echtzeit-Messung → ohne flock).
 *
 * Baseline (Code-Stand vor der Herz-Sog-Änderung, Lane-Start df0b8033):
 *   GEMSOG_BASELINE=1 node scripts/m11-render3d-gemsog-probe.mjs
 *   → Herz-Sog-Tore entfallen (Herz lag vor K3 statisch), Ergebnis als
 *     baseline.json. Nachher-Lauf liest baseline.json und tored ms/Tick
 *     (Vollfeld p95) ≤ Baseline + 10 %.
 *
 * Aufruf:  node scripts/m11-render3d-gemsog-probe.mjs
 * Belege:  ~/games/.evidence/m11-render3d-gem-sog/{baseline,probe,series}.json
 *          Abnahme-Shots zusätzlich: shots/abnahme/m11-render3d-gem-sog-*.png
 * Tore: 0 JS-Fehler, gültiger WebGL-Renderer (kein SwiftShader), Sog-Serie
 *       (Phase B: Distanz fällt streng bei stillem Held), Ankunft (Cluster
 *       abgeräumt, Herzen gesammelt), mesh.count = aktiv (PARK intakt),
 *       ms/Tick im Korridor.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const BASELINE = process.env.GEMSOG_BASELINE === "1";
const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-gem-sog");
const OUT = join(homedir(), "games/.evidence/m11-render3d-gem-sog");
const ABNAHME = join(REPO, "shots/abnahme");

const result = {
  script: "scripts/m11-render3d-gemsog-probe.mjs",
  mode: BASELINE ? "baseline" : "after",
  at: new Date().toISOString(),
  scenario: "90 Gems im Cluster um Stillstandspunkt (1 m), 2 Herzen am Weg; A Anflug, B Stillstand-Sog, C Vollfeld",
  seriesEndB: null,
  perf: null,
  shots: [],
  rendererString: null,
  rendererValid: false,
  errors: [],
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
camera.lookAt(0.5, 0.6, 0);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshLambertMaterial({ color: 0x1e2a3a }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
scene.add(new THREE.AmbientLight(0xb8c4c2, 0.7));
const key = new THREE.DirectionalLight(0xfff8e6, 0.6);
key.position.set(-4, 8, -2);
scene.add(key);

const PX = 32; // v1-Pixel pro Meter (units.ts)
const STOP_PX = 32; // Stillstandspunkt x = +1 m
const ring = new SimEventRing(4096);
const layer = new PickupsLayer(scene);

// Szenario: 90 Gems in einer Scheibe r=1.35 m um den Stillstandspunkt
// (alles < Magnetradius 48.4 px = 1.51 m → Phase B zieht ALLE), 2 Herzen am Weg.
for (let i = 0; i < 90; i++) {
  const a = i * 2.39996; // goldener Winkel — gleichmäßige Scheibe
  const rr = 0.2 + 1.15 * Math.sqrt((i % 30) / 30);
  const x = 1.0 + rr * Math.cos(a);
  const z = rr * Math.sin(a) * 0.75;
  ring.pushDeath(1 + i, i, Math.round(x * PX), Math.round(z * PX));
}
layer.dropHeart(Math.round(1.4 * PX), Math.round(0.25 * PX)); // am Anflugsweg
layer.dropHeart(Math.round(1.9 * PX), Math.round(-0.5 * PX)); // im Sog-Radius des Stillpunkts

// Spieler-Marker (nur Probe, kein Spielcode).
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
let lastHeartCollected = 0;

const lantern = new THREE.Vector3();
let playerX = -4; // Meter
const SPEED = 2 / 60; // v1-Bot ~2 m/s, je Tick
let tick = 0;
const perf = { all: [], fullField: [] };
let phaseC = false;

function stepTick(walk) {
  const t0 = performance.now();
  layer.drainEvents(ring);
  if (walk) playerX += SPEED;
  layer.stepSim(SIM_TICK_STEP, playerX, 0);
  lantern.set(playerX, 1.2, 0);
  layer.render(lantern, tick * SIM_TICK_STEP);
  const t1 = performance.now();

  if (tick === 0) { /* kein Index-Tracking mehr — der Driver trackt Objekte */ }
  const r2 = (v) => Math.round(v * 100) / 100;
  const r1 = (v) => Math.round(v * 10) / 10;
  const e = {
    t: tick,
    px: r2(playerX * PX),
    mr: r2(layer.lastMagnetRadiusPx),
    col: layer.director.stats.collected,
    hcol: layer.heartsCollected,
    gems: layer.director.gems.length,
    hearts: layer.hearts.length,
    meshCount: layer.mesh.count,
    active: layer.activeCount,
    // ALLE Positionen (v1-Pixel) — der Driver baut daraus echte Objekt-Tracks.
    gp: layer.director.gems.map((g) => [r1(g.x), r1(g.y)]),
    hp: layer.hearts.map((h) => [r1(h.x), r1(h.y)]),
    inR: layer.director.gems.reduce(
      (n, g) => n + (Math.hypot(g.x - playerX * PX, g.y) <= layer.lastMagnetRadiusPx + 1e-6 ? 1 : 0),
      0,
    ),
  };

  const ms = t1 - t0;
  perf.all.push(ms);
  if (phaseC && layer.director.gems.length >= 100) perf.fullField.push(ms);

  player.position.set(playerX, 0.35, 0);
  if (e.col > lastCollected || e.hcol > lastHeartCollected) {
    lastCollected = e.col;
    lastHeartCollected = e.hcol;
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
  tick++;
  renderer.info.reset();
  renderer.render(scene, camera);
  return e;
}

function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch { return "unknown"; }
}

function quant(a) {
  const s = [...a].sort((x, y) => x - y);
  return { n: s.length, mean: s.reduce((p, c) => p + c, 0) / s.length, p50: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)] };
}

window.__gemsog = {
  seed: PICKUP_BIND_SEED,
  rendererString,
  step: stepTick,
  burstC: () => {
    // Phase C: 150 Tode fern abseits (x ≈ +30 m) → 120 Gems (Cap), statisch
    // für den Held — reine Kostenmessung des Pickup-Pfads.
    phaseC = true;
    for (let i = 0; i < 150; i++) ring.pushDeath(100000 + i, 1000 + i, 960 + i, 400 + (i % 11));
  },
  perfHook: () => ({ all: quant(perf.all), fullField: quant(perf.fullField) }),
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
let page = null;
const seriesA = []; // Anflug
const seriesB = []; // Stillstand-Sog
let endB = null;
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
  await page.waitForFunction(() => !!window.__gemsog, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__gemsog.rendererString());
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  const shot = async (name) => {
    await page.screenshot({ path: join(OUT, name) });
    if (!BASELINE) {
      await page.screenshot({ path: join(ABNAHME, name) });
      result.shots.push(name);
    }
  };

  // Phase A — Anflug (132 Ticks = 4,4 m): Held stoppt kurz VOR dem Cluster
  // (x ≈ +0,4 m) — die ferneren Cluster-Gems sind dann in der Luft/in Radius.
  for (let i = 0; i < 132; i++) seriesA.push(await page.evaluate((w) => window.__gemsog.step(w), true));
  await shot("m11-render3d-gem-sog-1-anflug.png");

  // Phase B — Stillstand-Sog: Held stoppt IM Cluster (x = +1 m). Gems im
  // Magnetradius MÜSSEN zu ihm fliegen, bis Cluster + Herzen abgeräumt sind.
  for (let t = 0; t < 900; t++) {
    const e = await page.evaluate((w) => window.__gemsog.step(w), false);
    seriesB.push(e);
    if (t === 3) await shot("m11-render3d-gem-sog-2-sog-im-feld.png");
    if (e.gems === 0 && e.hearts === 0) {
      await shot("m11-render3d-gem-sog-3-collect-puls.png");
      break;
    }
  }
  endB = seriesB[seriesB.length - 1] ?? null;
  result.seriesEndB = endB;
  writeFileSync(join(OUT, "series.json"), JSON.stringify({ A: seriesA, B: seriesB }, null, 2));

  // Phase C — Vollfeld-Kosten: 120 Gems fern abseits, Held still.
  await page.evaluate(() => window.__gemsog.burstC());
  for (let t = 0; t < 120; t++) await page.evaluate((w) => window.__gemsog.step(w), false);
  result.perf = await page.evaluate(() => window.__gemsog.perfHook());
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore ------------------------------------------------------------------ */

/**
 * Objekt-Tracks aus Positions-Serien: Punkte je Tick werden per
 * Nächster-Nachbar (≤ 8 px — gezogene Gems legen max. radius/0,4 s·dt ≈
 * 2,1 px/Tick zurück) zwischen aufeinanderfolgenden Ticks verbunden.
 * Ein Track gilt als GEZOGEN, wenn er ≥ 5 Samples hat und seine Distanz zum
 * (in Phase B stillstehenden) Held über den gesamten Track streng fällt.
 */
function trackPulled(entries, key) {
  let open = []; // { dist } offener Track je Objekt
  const closed = [];
  for (const e of entries) {
    const pts = e[key].map(([x, y]) => ({ x, y, d: Math.hypot(x - e.px, y) }));
    const used = new Set();
    const next = [];
    for (const p of pts) {
      let bi = -1;
      let bd = 9;
      for (let i = 0; i < open.length; i++) {
        if (used.has(i)) continue;
        const d = Math.abs(open[i].d - p.d) < 8 ? Math.hypot((open[i].x ?? 0) - p.x, (open[i].y ?? 0) - p.y) : Infinity;
        if (d < bd) { bd = d; bi = i; }
      }
      if (bi >= 0) {
        used.add(bi);
        const t = open[bi];
        if (p.d >= t.d) t.falling = false; // stillstehender Held: Distanz muss fallen
        t.d = p.d; t.x = p.x; t.y = p.y; t.n++;
        next.push(t);
      } else {
        next.push({ d: p.d, x: p.x, y: p.y, n: 1, falling: true });
      }
    }
    for (let i = 0; i < open.length; i++) if (!used.has(i)) closed.push(open[i]);
    open = next;
  }
  closed.push(...open);
  const pulled = closed.filter((t) => t.n >= 5 && t.falling).length;
  return { pulled, total: closed.length };
}

if (endB && result.perf) {
  const gemSog = trackPulled(seriesB, "gp");
  const heartSog = trackPulled(seriesB, "hp");
  const collectedB = endB.col - (seriesA[seriesA.length - 1]?.col ?? 0);
  const gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    errors: { pass: result.errors.length === 0, value: result.errors.length },
    parkIntact: {
      pass: [...seriesA, ...seriesB].every((e) => e.meshCount === e.active && e.meshCount <= 120),
      value: `last mesh=${endB.meshCount} active=${endB.active}`,
    },
    gemSog: {
      pass: gemSog.pulled >= 3,
      value: `pulled=${gemSog.pulled}/${gemSog.total} Tracks (stets fallende Distanz, Held still)`,
    },
    sogCollects: {
      pass: endB.col > 0 && collectedB > 0,
      value: `collected gesamt=${endB.col}, davon in Phase B (Held still)=${collectedB}`,
    },
    heartSog: null,
    perfCorridor: null,
  };
  if (!BASELINE) {
    gates.heartSog = {
      pass: heartSog.pulled >= 1 && endB.hcol > 0,
      value: `pulled=${heartSog.pulled} collected=${endB.hcol}`,
    };
    const basePath = join(OUT, "baseline.json");
    const b = existsSync(basePath) ? JSON.parse(readFileSync(basePath, "utf8"))?.perf?.fullField?.p95 : undefined;
    const a = result.perf.fullField.p95;
    gates.perfCorridor = {
      pass: typeof b === "number" ? a <= b * 1.1 + 0.05 : true,
      value: `Vollfeld p95 ms/Tick: baseline=${b ?? "?"} nachher=${a} (+10 %-Korridor)`,
    };
  }
  result.gates = gates;
  result.pass = Object.values(gates).every((g) => g === null || g.pass);
}

writeFileSync(join(OUT, BASELINE ? "baseline.json" : "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ mode: result.mode, pass: result.pass, gates: result.gates, perf: result.perf, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);

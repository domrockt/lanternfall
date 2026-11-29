/**
 * m11-render3d-eliterim-probe.mjs — Lane m11-render3d-elite-rim-3d (K5/K3).
 *
 * Probe für die Elite-Rim-Markierung (src/render3d/eliteRim.ts) gegen den
 * A10-Restpunkt „Chaos-Rim-Light für Elites“: rendert die ECHTE Sim-Kette
 * (SimBindSource, Seed 90210) bis Minute-25-Dichte, legt die SYNTHETISCHE
 * Elite-Markierung auf die 13 dem Spieler nächsten lebenden Gegner
 * (kumulierte elitePackCount der Elite-Minuten 4/10/16/22 = 2+3+4+4; die
 * Bind-Quelle markiert selbst NOCH NICHT — K1-Befund/requests.md) und misst
 * mit/ohne Markierung im selben Chaos-Bild. Tore (VOR der Messung fixiert):
 * - Near-White (r,g,b ≥ 240) mit Rim ≤ 4,16 % (Korridor K3),
 * - Clip-Delta (r,g,b ≥ 252) ggü. Vorher ≤ 1,0 % (nicht überstrahlen),
 * - Elite-Mitten-Luminanz (5×5-Mittel, Silhouette) ≤ 245,
 * - Draw-Call-Delta ≤ 1 (EIN Instanz-Mesh), rim-JS ≤ 0.5 ms, Frame-JS ≤ 5 ms,
 * - WebGL-Renderer-String (kein SwiftShader/llvmpipe).
 *
 * Aufbau: eigener Probe-Entry (three + SimBindSource + BillboardLayer +
 * EliteRimLayer) per VITE build (billboards.ts nutzt ?raw-Rezepte), statisch
 * serviert, Chrome headless (Intel-iGPU, --use-angle=gles-egl). main.ts wird
 * NICHT angefasst. KEINE FPS-Messung (feste Substeps, JS-Zeiten in-page) →
 * ohne flock.
 * Aufruf:
 *   node scripts/m11-render3d-eliterim-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-elite-rim-3d/eliterim-probe.json
 *           elite-rim-before.png / elite-rim-with.png / elite-rim-crop-4x.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-elite-rim-3d");
const OUT = join(homedir(), "games/.evidence/m11-render3d-elite-rim-3d");

const TARGET_MINUTE = 25;
const TARGET_TICK = TARGET_MINUTE * 60 * 60; // 60-Hz-Takt
const ELITE_COUNT = 13; // kumulierte elitePackCount (Minute 4/10/16/22)

const result = {
  script: "scripts/m11-render3d-eliterim-probe.mjs",
  at: new Date().toISOString(),
  scenario: `SimBindSource seed 90210 bis Minute ${TARGET_MINUTE} (${TARGET_TICK} Ticks), ${ELITE_COUNT} synthetische Elites im mittleren Ring (Distanz-Ränge 30-42; simSource markiert selbst nicht — K1)`,
  gatesFixed: {
    nearWhiteWith: "≤ 0.0416 (4,16 %)",
    clipDeltaVsBefore: "≤ 0.01 (1,0 %)",
    eliteCenterLumaWith: "≤ 245 (Silhouette nicht überstrahlt)",
    drawCallsDelta: "≤ 1",
    rimJsMs: "≤ 0.5", frameJsMs: "≤ 5",
  },
  sim: null,
  before: null,
  with: null,
  rendererString: null,
  rendererValid: false,
  gates: {},
  pass: false,
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/eliteRim.ts"))) {
  console.error("FEHLER: src/render3d/eliteRim.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (vite build — ?raw-Rezepte in billboards.ts) --------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);

const SRC = join(REPO, "src/render3d");
writeFileSync(
  join(TMP, "probe-entry.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0a0e16}</style></head><body><script type="module" src="./probe-entry.js"></script></body></html>\n`,
);
writeFileSync(
  join(TMP, "probe-entry.js"),
  `import * as THREE from "three";
import { createSimBindSource } from ${JSON.stringify(join(SRC, "simSource.ts"))};
import { BillboardLayer } from ${JSON.stringify(join(SRC, "billboards.ts"))};
import { EliteRimLayer } from ${JSON.stringify(join(SRC, "eliteRim.ts"))};
import { PostPipeline } from ${JSON.stringify(join(SRC, "post.ts"))};
import { heightNearest } from ${JSON.stringify(join(SRC, "worldfield.ts"))};
import { ENEMY_LIST } from ${JSON.stringify(join(REPO, "src/data/enemies.ts"))};
import { pxToM, mToPx } from ${JSON.stringify(join(REPO, "src/sim/units.ts"))};
import { ENEMY_FLAGS } from ${JSON.stringify(join(REPO, "src/sim/state.ts"))};

const W = 1280, H = 720, FOV = 25, DIST = 8, TILT = (40 * Math.PI) / 180;

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
// Post-Pipeline wie main.ts (Bloom/Grade + 1/2.2-Encoding) — ohne sie wäre
// der Rim linear und erschiene als dunkles Braun (art-director-Diagnose R2b).
const post = new PostPipeline(renderer, W, H);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);

const source = createSimBindSource(90210);
const view = source.view;
const core = source.simView.enemies; // echte SoA-Sicht (v1-Pixel) — nur LESEN

// SYNTHETISCHE Elite-Markierung (K1-Lücke: simSource markiert elite:false hart):
// eigene flags-Kopie; der Sim-State wird NIE geschrieben (nur-les-Vertrag).
const flagsCopy = new Uint8Array(core.flags);
function markElites() {
  flagsCopy.set(core.flags);
  const px = mToPx(view.playerX), pz = mToPx(view.playerZ);
  const order = [];
  for (let i = 0; i < core.count; i++) {
    if ((flagsCopy[i] & ENEMY_FLAGS.alive) !== 0) {
      const dx = core.x[i] - px, dz = core.y[i] - pz;
      order.push([i, dx * dx + dz * dz]);
    }
  }
  order.sort((a, b) => a[1] - b[1]);
  // Mittlerer Ring (Distanz-Ränge 30-42): A10 betrifft das CHAOS, nicht das
  // lantern-erhellte Spieler-Zentrum — dort wäre Amber additiv überstrahlt.
  const chosen = order.slice(30, 30 + ${ELITE_COUNT}).map((e) => e[0]).sort((a, b) => a - b);
  for (const i of chosen) flagsCopy[i] |= ENEMY_FLAGS.elite;
  return chosen;
}
let eliteSlots = [];

// Bind-Pfad Höhen-Mapping: defIndex → Höhe nach def.radius (LESER aus der
// Def-Tabelle; Reihen wie atlasRowForDef/MOCK-Reihen 0.75/1.1/1.7).
const heightForType = (t) => {
  const def = ENEMY_LIST[t] ?? { radius: 6 };
  return def.radius >= 10 ? 1.7 : def.radius >= 8 ? 1.1 : 0.75;
};

const rimCore = {
  capacity: core.capacity,
  get count() { return core.count; },
  x: core.x, y: core.y, type: core.type,
  flags: flagsCopy,
};

// SILHOUETTEN-Modus: frame/facing aus der Render-Sicht (mirrorRenderView)
const billboards = new BillboardLayer(view, scene); // zuerst — setzt den Atlas-Hook

// Atlas-Anbindung (bestehende BillboardLayer-API über den Debug-Hook):
const bpt = window.__lf3dBillboardAtlas.blocksPerType || [0, 1, 2];
const atlas = {
  texture: window.__lf3dBillboardAtlas.texture,
  blocks: window.__lf3dBillboardAtlas.blocks,
  blockForType: (t) => bpt[Math.min(Math.max(t, 0), bpt.length - 1)] ?? 0,
};

// SILHOUETTEN-Modus: frame/facing aus der Render-Sicht (mirrorRenderView)
const rim = new EliteRimLayer(scene, rimCore, {
  heightForType,
  atlas,
  frame: view.frame,
  facing: view.facing,
});
const lantern = new THREE.Vector3(0, 1.2, 0);
let rimEnabled = true;

let simReady = false;
let tick = source.tickNow();
async function advanceToTarget() {
  while (tick < ${TARGET_TICK}) {
    const stop = Math.min(${TARGET_TICK}, tick + 4000);
    while (tick < stop) { source.stepTick(0); tick = source.tickNow(); }
    await new Promise((r) => setTimeout(r, 0));
    window.__rim.progress = tick / ${TARGET_TICK};
  }
  eliteSlots = markElites();
  simReady = true;
}

// Render-Seite (Muster main.ts game-cam); misst rim-JS und Frame-JS in-page.
function renderFrame(dt) {
  const t0 = performance.now();
  lantern.set(view.playerX, heightNearest(view.playerX, view.playerZ) + 1.2, view.playerZ);
  const gy = heightNearest(view.playerX, view.playerZ);
  const texel = (2 * DIST * Math.tan((FOV * Math.PI) / 360)) / H;
  const sx = Math.round(view.playerX / texel) * texel;
  const sz = Math.round(view.playerZ / texel) * texel;
  camera.position.set(sx, gy + Math.sin(TILT) * DIST, sz - Math.cos(TILT) * DIST);
  camera.lookAt(sx, gy + 0.6, sz);
  billboards.update(view, lantern, view.time);
  const t1 = performance.now();
  rim.update(dt, camera);
  const rimJs = performance.now() - t1;
  renderer.info.reset();
  if (post) post.render(scene, camera); else renderer.render(scene, camera);
  const calls = renderer.info.render.calls;
  window.__rim.last = { rimJs, frameJs: performance.now() - t0, calls };
  return window.__rim.last;
}

function readFrame() {
  const gl = renderer.getContext();
  const buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  return buf;
}

function metrics(buf) {
  let nearWhite = 0, clipped = 0;
  for (let p = 0; p < W * H; p++) {
    const r = buf[p * 4], g = buf[p * 4 + 1], b = buf[p * 4 + 2];
    if (r >= 240 && g >= 240 && b >= 240) nearWhite++;
    if (r >= 252 || g >= 252 || b >= 252) clipped++;
  }
  // Elite-Mitten: projizieren + 5x5-Luminanz-Mittel (Silhouette, nicht Glow-Rand)
  let lumaSum = 0, lumaN = 0, lumaMax = 0;
  const v = new THREE.Vector3();
  for (const i of eliteSlots) {
    const wx = pxToM(core.x[i]), wz = pxToM(core.y[i]);
    v.set(wx, heightNearest(wx, wz) + heightForType(core.type[i]) * 0.5, wz).project(camera);
    const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
    if (cx < 3 || cx >= W - 3 || cy < 3 || cy >= H - 3 || v.z > 1) continue;
    let s = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const p = ((cy + dy) * W + (cx + dx)) * 4;
      s += 0.2126 * buf[p] + 0.7152 * buf[p + 1] + 0.0722 * buf[p + 2];
    }
    const m = s / 25;
    lumaSum += m; lumaN++;
    if (m > lumaMax) lumaMax = m;
  }
  return {
    nearWhite: +(nearWhite / (W * H)).toFixed(6),
    clipped: +(clipped / (W * H)).toFixed(6),
    eliteCenterLumaMean: lumaN ? +(lumaSum / lumaN).toFixed(2) : null,
    eliteCenterLumaMax: lumaN ? +lumaMax.toFixed(2) : null,
    eliteCentersSampled: lumaN,
  };
}

// Orange-Erkennung im Framebuffer (Post-encoding; PAL 19 ≈ (239,145,48)):
// r deutlich über b und über g → nur die Rim-Farbe trifft das (Augen sind
// kalt-gelbgrün, Terrain blaugrau).
function isOrange(r, g, b) { return r > 130 && (r - g) > 40 && (r - b) > 80; }

// Elite mit der größten sichtbaren ORANGE-Fläche im ±80-Fenster wählen.
function bestElite() {
  window.__rim.setRimEnabled(false);
  renderFrame(0);
  const without = readFrame();
  window.__rim.setRimEnabled(true);
  renderFrame(0);
  const withBuf = readFrame();
  const v = new THREE.Vector3();
  let best = 0, bestScore = -1;
  for (const i of eliteSlots) {
    const wx = pxToM(core.x[i]), wz = pxToM(core.y[i]);
    v.set(wx, heightNearest(wx, wz) + heightForType(core.type[i]) * 0.5, wz).project(camera);
    const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
    if (cx < 150 || cx >= W - 150 || cy < 150 || cy >= H - 150 || v.z > 1) continue;
    let s = 0;
    for (let dy = -140; dy <= 140; dy += 2) for (let dx = -140; dx <= 140; dx += 2) {
      const p = ((cy + dy) * W + (cx + dx)) * 4;
      if (isOrange(withBuf[p], withBuf[p + 1], withBuf[p + 2])) s++;
    }
    if (s > bestScore) { bestScore = s; best = i; }
  }
  return best;
}

// Quadrat um einen Elite, hochskaliert (nearest) als PNG-Data-URL.
function cropAround(eliteIdx, S, scale) {
  const buf = readFrame();
  const wx = pxToM(core.x[eliteIdx]), wz = pxToM(core.y[eliteIdx]);
  // Zentrum = projizierte Sprite-MITTE (höhengetreu, nicht fix 0.6)
  const v = new THREE.Vector3(wx, heightNearest(wx, wz) + heightForType(core.type[eliteIdx]) * 0.5, wz).project(camera);
  const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
  const c2 = document.createElement("canvas");
  c2.width = S; c2.height = S;
  const ctx = c2.getContext("2d");
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const sxp = Math.min(W - 1, Math.max(0, cx - S / 2 + x));
    const syp = Math.min(H - 1, Math.max(0, cy - S / 2 + y));
    const sp = (syp * W + sxp) * 4, dp = (y * S + x) * 4;
    img.data[dp] = buf[sp]; img.data[dp + 1] = buf[sp + 1];
    img.data[dp + 2] = buf[sp + 2]; img.data[dp + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const up = document.createElement("canvas");
  up.width = S * scale; up.height = S * scale;
  const uctx = up.getContext("2d");
  uctx.imageSmoothingEnabled = false;
  uctx.drawImage(c2, 0, 0, S * scale, S * scale);
  return up.toDataURL("image/png");
}
function crop4x(eliteIdx) { return cropAround(eliteIdx, 160, 4); }
// Elite + Band sind bei DIST 8 ≈ 2 m groß (≈ 400 Screen-px) — Crop 280 px bei
// 4x nearest zeigt die GANZE umrandete Silhouette mit Rand (Beleg R3-Korrektur 1).
function cropBig(eliteIdx) { return cropAround(eliteIdx, 280, 4); }

// Helfer-Overlay (nur Dokumentation der Fundstellen, NICHT Abnahme):
// Kreise um die projizierten Elite-Positionen ins aktuelle Frame.
function helperShot() {
  const buf = readFrame();
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(W, H);
  for (let p = 0; p < W * H; p++) {
    img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
    img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const v = new THREE.Vector3();
  ctx.strokeStyle = "#00ff88"; ctx.lineWidth = 1.5;
  for (const i of eliteSlots) {
    const wx = pxToM(core.x[i]), wz = pxToM(core.y[i]);
    v.set(wx, heightNearest(wx, wz) + heightForType(core.type[i]) * 0.5, wz).project(camera);
    const cx = (v.x * 0.5 + 0.5) * W, cy = (1 - (v.y * 0.5 + 0.5)) * H;
    if (v.z > 1) continue;
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.stroke();
  }
  return c.toDataURL("image/png");
}

window.__rim = {
  progress: 0,
  last: null,
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  advanceToTarget,
  ready: () => simReady,
  elites: () => eliteSlots,
  setRimEnabled: (v) => { rimEnabled = v; rim.group.visible = v; },
  setBillboardsEnabled: (v) => { billboards.mesh.visible = v; billboards.shadows.visible = v; },
  rimInstances: () => Array.from(rim.pos.array.slice(0, rim.metrics.instances * 4)),
  phase(dt) { return renderFrame(dt); },
  measure() { return metrics(readFrame()); },
  setParams(p) { rim.params = { ...rim.params, ...p }; },
  // Eine Sweep-Variante messen: With-Frame rendern (dt=0 → fester Puls-Phase),
  // Korridor + Sichtbarkeit (orange px, freisichtige Elites) messen.
  sweepVariant() {
    window.__rim.setRimEnabled(false);
    renderFrame(0);
    const without = readFrame();
    window.__rim.setRimEnabled(true);
    renderFrame(0);
    const withBuf = readFrame();
    let nearWhite = 0, clippedW = 0, clippedB = 0, orangePx = 0;
    for (let p = 0; p < W * H; p++) {
      const r = withBuf[p * 4], g = withBuf[p * 4 + 1], b = withBuf[p * 4 + 2];
      if (r >= 240 && g >= 240 && b >= 240) nearWhite++;
      if (r >= 252 || g >= 252 || b >= 252) clippedW++;
      const rb = without[p * 4], gb = without[p * 4 + 1], bb = without[p * 4 + 2];
      if (rb >= 252 || gb >= 252 || bb >= 252) clippedB++;
      if (r > 130 && (r - g) > 40 && (r - b) > 80) orangePx++;
    }
    // Freisichtige Elites: ≥ 25 orange px im ±55-Fenster um die Projektion
    const v = new THREE.Vector3();
    let visible = 0;
    const visList = [];
    for (const i of eliteSlots) {
      const wx = pxToM(core.x[i]), wz = pxToM(core.y[i]);
      v.set(wx, heightNearest(wx, wz) + heightForType(core.type[i]) * 0.5, wz).project(camera);
      const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
      if (cx < 60 || cx >= W - 60 || cy < 60 || cy >= H - 60 || v.z > 1) continue;
      let n = 0;
      for (let dy = -55; dy <= 55; dy += 2) for (let dx = -55; dx <= 55; dx += 2) {
        const p = ((cy + dy) * W + (cx + dx)) * 4;
        if (isOrange(withBuf[p], withBuf[p + 1], withBuf[p + 2])) n++;
      }
      if (n >= 25) { visible++; visList.push(i); }
    }
    // Elite-Zentrum-Luminanz (wie metrics, auf withBuf)
    let lumaSum = 0, lumaN = 0;
    for (const i of eliteSlots) {
      const wx = pxToM(core.x[i]), wz = pxToM(core.y[i]);
      v.set(wx, heightNearest(wx, wz) + heightForType(core.type[i]) * 0.5, wz).project(camera);
      const cx = Math.round((v.x * 0.5 + 0.5) * W), cy = Math.round((1 - (v.y * 0.5 + 0.5)) * H);
      if (cx < 3 || cx >= W - 3 || cy < 3 || cy >= H - 3 || v.z > 1) continue;
      let s = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const p = ((cy + dy) * W + (cx + dx)) * 4;
        s += 0.2126 * withBuf[p] + 0.7152 * withBuf[p + 1] + 0.0722 * withBuf[p + 2];
      }
      lumaSum += s / 25; lumaN++;
    }
    return {
      nearWhite: +(nearWhite / (W * H)).toFixed(6),
      clipDelta: +((clippedW - clippedB) / (W * H)).toFixed(6),
      eliteCenterLuma: lumaN ? +(lumaSum / lumaN).toFixed(2) : null,
      orangePx,
      visibleElites: visible,
      eliteCentersSampled: lumaN,
    };
  },
  crop4x,
  cropBig,
  helperShot,
  bestElite,
  simState: () => ({
    tick: source.tickNow(),
    alive: source.enemyCount(),
    soaCount: core.count,
    eliteMarked: eliteSlots.length,
  }),
  rimMetrics: () => rim.metrics,
};
`,
);

let built = false;
try {
  const { build } = await import("vite");
  await build({
    root: TMP,
    configFile: false,
    logLevel: "error",
    build: {
      outDir: join(TMP, "dist"),
      emptyOutDir: true,
      rollupOptions: { input: join(TMP, "probe-entry.html") },
    },
  });
  built = true;
} catch (err) {
  result.errors.push(`vite build fehlgeschlagen: ${err}`);
}
if (!built) {
  writeFileSync(join(OUT, "eliterim-probe.json"), JSON.stringify(result, null, 2));
  process.exit(1);
}

/* 2) Headless rendern + messen ---------------------------------------------- */

const port = 5900 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(TMP, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/probe-entry.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
  await page.goto(`${base}/probe-entry.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__rim, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__rim.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Sim bis Minute 25 (90k Ticks, gechunkt; Warten im Skript: waitForFunction
  // mit 240 s-Timeout — kein Blockier-Wait im Skript-Host).
  await page.evaluate(() => window.__rim.advanceToTarget());
  await page.waitForFunction(() => window.__rim.ready(), null, { timeout: 240000, polling: 1000 });
  result.sim = await page.evaluate(() => window.__rim.simState());

  // SWEEP (Supervisor-Vorgabe): Parameter systematisch variieren, JE Variante
  // automatisch gegen die Vorher-Baseline messen (Near-White, Clip-Delta,
  // Elite-Zentrum-Luminanz, orange px, freisichtige Elites). Hartes Limit 20.
  const VARIANTS = [];
  for (const intensity of [0.62, 0.8, 1.0]) {
    for (const gain of [1.15, 1.3]) {
      for (const alphaMin of [0.15, 0.35]) {
        VARIANTS.push({ intensity, gain, alphaMin, pulseMin: 0.85 });
      }
    }
  }
  result.sweep = [];
  // Fade-In erst ausspielen (12 Ticks à 1/60 > 0.12 s), sonst ist Alpha 0
  await page.evaluate(() => {
    for (let i = 0; i < 12; i++) window.__rim.phase(1 / 60);
  });
  for (const v of VARIANTS.slice(0, 20)) {
    await page.evaluate((vv) => window.__rim.setParams(vv), v);
    const m = await page.evaluate(() => window.__rim.sweepVariant());
    result.sweep.push({ ...v, ...m });
  }
  const inCorridor = result.sweep.filter((s) =>
    s.nearWhite <= 0.0416 && s.clipDelta <= 0.01 && (s.eliteCenterLuma ?? 999) <= 245);
  inCorridor.sort((a, b) => (b.visibleElites - a.visibleElites) || (b.orangePx - a.orangePx));
  result.sweepBest = inCorridor[0] ?? null;
  result.sweepBestReason = result.sweepBest
    ? "max visibleElites, dann orangePx, im Korridor"
    : "kein Kandidat im Korridor";
  if (result.sweepBest) {
    await page.evaluate((v) => window.__rim.setParams(v), result.sweepBest);
  } else {
    result.errors.push("Sweep: kein Kandidat im Korridor");
  }

  // Ein Render-Frame zum Warmup (Atlas-Bake/Shader-Compile), dann:
  // Phase BEFORE — Rim AUS (Vorher-Baseline im selben Chaos-Bild).
  await page.evaluate(() => {
    window.__rim.setRimEnabled(false);
    window.__rim.phase(1 / 60);
  });
  const beforeTiming = await page.evaluate(() => window.__rim.last);
  result.before = {
    ...await page.evaluate(() => window.__rim.measure()),
    rimJsMs: +beforeTiming.rimJs.toFixed(4),
    frameJsMs: +beforeTiming.frameJs.toFixed(4),
    drawCalls: beforeTiming.calls,
  };
  writeFileSync(join(OUT, "elite-rim-before.png"), Buffer.from(await page.screenshot()));

  // Phase WITH — Rim AN, Fade-In ausspielen (12 Ticks à 1/60 > 0.12 s), messen.
  await page.evaluate(() => {
    window.__rim.setRimEnabled(true);
    for (let i = 0; i < 12; i++) window.__rim.phase(1 / 60);
  });
  const withTiming = await page.evaluate(() => window.__rim.last);
  result.with = {
    ...await page.evaluate(() => window.__rim.measure()),
    rimJsMs: +withTiming.rimJs.toFixed(4),
    frameJsMs: +withTiming.frameJs.toFixed(4),
    drawCalls: withTiming.calls,
    rimMetrics: await page.evaluate(() => window.__rim.rimMetrics()),
  };
  writeFileSync(join(OUT, "elite-rim-with.png"), Buffer.from(await page.screenshot()));

  // 8x-Crop-PAAR um die Elite mit größter sichtbarer Rim-Antwort (BEFORE/WITH
  // an derselben Stelle — art-director Runde 2, Nachbesserung 4) + Helfer-Overlay.
  const cropIdx = await page.evaluate(() => window.__rim.bestElite());
  const helper = await page.evaluate(() => window.__rim.helperShot());
  writeFileSync(join(OUT, "elite-rim-helper.png"), Buffer.from(helper.replace(/^data:image\/png;base64,/, ""), "base64"));
  const cropWith = await page.evaluate((i) => window.__rim.cropBig(i), cropIdx);
  writeFileSync(join(OUT, "elite-rim-crop-big-with.png"), Buffer.from(cropWith.replace(/^data:image\/png;base64,/, ""), "base64"));
  await page.evaluate(() => {
    window.__rim.setRimEnabled(false);
    window.__rim.phase(0);
  });
  const cropBefore = await page.evaluate((i) => window.__rim.cropBig(i), cropIdx);
  writeFileSync(join(OUT, "elite-rim-crop-big-before.png"), Buffer.from(cropBefore.replace(/^data:image\/png;base64,/, ""), "base64"));
  result.cropElite = cropIdx;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore -------------------------------------------------------------------- */

if (result.before && result.with) {
  const clipDelta = +(result.with.clipped - result.before.clipped).toFixed(6);
  const dcDelta = result.with.drawCalls - result.before.drawCalls;
  result.gates = {
    nearWhiteWith: { value: result.with.nearWhite, limit: 0.0416, pass: result.with.nearWhite <= 0.0416 },
    clipDeltaVsBefore: { value: clipDelta, limit: 0.01, pass: clipDelta <= 0.01 },
    eliteCenterLumaWith: { value: result.with.eliteCenterLumaMean, limit: 245, pass: result.with.eliteCenterLumaMean !== null && result.with.eliteCenterLumaMean <= 245 },
    drawCallsDelta: { value: dcDelta, limit: 1, pass: dcDelta <= 1 },
    rimJs: { value: result.with.rimJsMs, limit: 0.5, pass: result.with.rimJsMs <= 0.5 },
    frameJs: { value: result.with.frameJsMs, limit: 5, pass: result.with.frameJsMs <= 5 },
    renderer: { value: result.rendererString, pass: result.rendererValid },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "eliterim-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

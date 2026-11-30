/**
 * m11-ew-scherben-tint-probe.mjs — Lane m11-render3d-ew-scherben-tint (K2).
 *
 * DECKGLAS-Probe (Muster scripts/m11-post-frost-ew-probe.mjs, gleicher frozen
 * Zielszene-Harness: createZielszeneRenderer-Ersatz 1:1, Vite-Dev-Server +
 * Route-Interception von main.ts, Spiel-Kamera, post.ts-Encode). NUR die
 * Kern-Metrik der AD-Prüfung für die EW-Großflächen:
 *
 *  - 300×300-Crop um den projizierten Effekt-Zentrums (identisch zur
 *    post-frost-ew-Probe → die AD-Region-Koordinaten passen),
 *  - REGION x 60–200, y 200–260 IM CROP (AD-Messregion, Karte #24060):
 *    Mittelwert sat/hue/luma über ALLE Regions-Pixel (gleiche Basis wie die
 *    AD-Lesung: vorher sat 0.066 / hue 112 / luma 0.222) + Effekt-Pixel
 *    (Diff gegen Baseline > 12/255 je Summe),
 *  - JE LAUF = 3 Capture-Zyklen (Flacker-Korn variiert), MIN sat zählt
 *    (konservativ; hue/luma des Min-laufs werden mitgemeldet),
 *  - frost/soul_beacon als Erhalt-Zeugen (Kern-Metrik wie Vorgänger-Probe).
 *
 * Sweep (K2, festes Gitter, PICK-Regel VOR der Messung fixiert — kein Hand-
 * Tuning): URL-Parameter werden im Probe-Entry ausgewertet und mutieren NUR
 * die Laufzeit-Kopien (Tabellen/Pläne sind Spawn-Zeit-Leseobjekte):
 *   ?ewarea=<sat>:<hueDeg>   → WEAPON_VFX_EW_AREA.eternal_winter
 *   ?ewquad=<sizeMul>:<intensityMul> → EW-Satelliten sizeMul/intensityMul
 *
 * Aufruf:
 *   node scripts/m11-ew-scherben-tint-probe.mjs --tag vorher
 *   node scripts/m11-ew-scherben-tint-probe.mjs --tag nachher
 *   node scripts/m11-ew-scherben-tint-probe.mjs --tag sweep --sweep
 * JSON: ~/games/.evidence/m11-render3d-ew-scherben-tint/m11-ew-scherben-tint-<tag>.json
 * Crops (Abnahme): shots/abnahme/m11-ew-scherben-tint-<id>-<tag>.png
 * KEINE FPS-/Zeit-Messung → ohne flock.
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-ew-scherben-tint");
const PORT = 9800 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;

const tagIdx = process.argv.indexOf("--tag");
const TAG = tagIdx >= 0 ? process.argv[tagIdx + 1] : "ist";
const sweep = process.argv.includes("--sweep");
/** Optionale Query-Durchreiche (z. B. --q "ewarea=1.0:0&ewquad=0.28:0.4") für
 *  die Vorher-Baseline: reproduziert den pre-Lane-Stand exakt im gleichen
 *  Harness (Identitäts-Overrides auf dem K1-Stand). */
const qIdx = process.argv.indexOf("--q");
const QOVERRIDE = qIdx >= 0 ? process.argv[qIdx + 1] : "";

/** Fester Sweep-Grenze (Argus-Regel: festes Gitter, kein Hand-Tuning).
 *  Sweep 1 (kommittiert, m11-ew-scherben-tint-sweep.json): ALBEDO-Achse
 *  ewarea sat {1.0,1.2,1.5} × hueDeg {-24,-12,0} bei K1-Satelliten — KEIN
 *  Gitterwert im Korridor (hslSat max 0.0822, hue 124–135; hueDeg NEGATIV
 *  bewegte den Regions-Hue Richtung GRÜN — falsche Halbachse). Sweep 2
 *  (final, festes Gitter): positivere hueDeg (+ Richtung Blau, weg vom
 *  grünen Terrain-Mix) × FLÄCHEN-Achse ewquad (sizeMul/intensityMul der
 *  EW-Satelliten). Gitter: sat 1.5 fix (Sweep-1-Best), hueDeg {0,+24},
 *  ewquad {0.52:0.62 (K1-Ist), 0.75:0.75, 1.0:0.9} → 6 Kombis. */
const SWEEP_GRID = [
  [1.5, 0, 0.52, 0.62],
  [1.5, 0, 0.75, 0.75],
  [1.5, 0, 1.0, 0.9],
  [1.5, 24, 0.52, 0.62],
  [1.5, 24, 0.75, 0.75],
  [1.5, 24, 1.0, 0.9],
];
/** PICK-Regel (VOR der Messung fixiert, im Sweep geprüft): größter
 *  ewquad-sizeMul-Wert des Gitters mit hslSat ≥ 0.10 UND hue 180–200 UND
 *  Near-White ≤ 4.16 %; Gleichstand: hue näher an 190. frost/soul-Erhalt
 *  wird NICHT im Sweep geprükt (die laufen unverändert — Guard ist der
 *  Identity-Default) sondern in den finalen vor/nachher-Läufen je 3×
 *  gemessen und in der Lane-Doku als Erhalt-Beleg geführt. Kein Treffer →
 *  Bedarf melden (größter Gitterwert als Ist dokumentiert). */
const PICK = { satMin: 0.10, hueMin: 180, hueMax: 200, nearWhiteMax: 4.16 };

const result = {
  script: "scripts/m11-ew-scherben-tint-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  queryOverride: QOVERRIDE,
  rendererString: null,
  rendererValid: false,
  errors: [],
  effects: {},
};

for (const f of ["src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (wird per Route-Interception statt main.ts serviert) ------ */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer } from "${BASE}/src/render3d/fx.ts";
import { weaponVfxPlan, WEAPON_VFX_EW_AREA, WEAPON_VFX_KUEHL_CHROMA, coreTintTriple, kuehlChromaTriple, weaponVfxCoreTint } from "${BASE}/src/render3d/weaponsVfx.ts";
import { SimEventRing } from "${BASE}/src/sim/events.ts";
import {
  buildZielszeneLayout, createZielszeneSource, ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "${BASE}/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { BillboardLayer } from "${BASE}/src/render3d/billboards";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { PropFieldGltf } from "${BASE}/src/render3d/propsGltf";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{
  const gl = renderer.getContext();
  gl.disable(gl.DITHER); // Probe-seitig (Muster weapon-fx-zielbild-probe)
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

// Sweep-Override (NUR Probe-Kontext): URL-Params mutieren die Laufzeit-
// Objekte VOR dem ersten Spawn (Tabellen sind Spawn-Zeit-Leseobjekte).
const q = new URLSearchParams(location.search);
if (q.get("ewarea")) {
  const [s, h] = q.get("ewarea").split(":").map(Number);
  WEAPON_VFX_EW_AREA.eternal_winter = { sat: s, hueDeg: h };
}
if (q.get("ewchroma")) {
  WEAPON_VFX_KUEHL_CHROMA.eternal_winter = { chroma: Number(q.get("ewchroma")) };
}
if (q.get("ewquad")) {
  const [sz, it] = q.get("ewquad").split(":").map(Number);
  const plan = weaponVfxPlan("eternal_winter");
  for (let i = 1; i < plan.quads.length; i++) {
    plan.quads[i].sizeMul = sz;
    plan.quads[i].intensityMul = it;
  }
}

const layout = buildZielszeneLayout();
const source = createZielszeneSource(layout);
const sim = source.view;
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);
const props = new PropFieldGltf(sim.playerX, sim.playerZ);
scene.add(props.group);
const billboards = new BillboardLayer(sim, scene);
const ring = new SimEventRing(64);
const fx = new FxLayer(scene, ring);

const biomeScratch = new Float32Array(3);
const heroX = sim.playerX, heroZ = sim.playerZ;

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  renderer.info.reset();
  source.advance(dt);
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  fx.update(dt, camera);

  const groundY = heightNearest(sim.playerX, sim.playerZ);
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(sim.playerX / texel) * texel;
  const sz = Math.round(sim.playerZ / texel) * texel;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
  post.render(scene, camera);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);

function project(xM, yM, zM) {
  const v = new THREE.Vector3(xM, yM, zM).project(camera);
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  const ppm = (H / 2) / (dist * Math.tan((fov * Math.PI) / 360));
  return { sx: (v.x * 0.5 + 0.5) * W, sy: (-v.y * 0.5 + 0.5) * H, ppm };
}
function toCanvas(dataUrl) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = dataUrl; });
}

/**
 * Regions-Metrik (AD-Basis): 300×300-Crop-Ursprung wie der Abnahme-Crop
 * (Zentrum = Projektion des Effekt-Zentrums), Region x 60–200 / y 200–260 im
 * Crop. sat = Chroma (max−min, 0..1) UND hsvSat = (max−min)/max — beide
 * gemeldet, die Auswertung wählt die zur AD-Lesung (0.066 vorher) passende.
 */
async function regionStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
  const base = await toCanvas(baselineUrl);
  const withI = await toCanvas(withUrl);
  const c1 = document.createElement("canvas"); c1.width = W; c1.height = H;
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(withI, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const cropSx = Math.max(0, Math.min(W - 300, Math.round(p.sx) - 150));
  const cropSy = Math.max(0, Math.min(H - 300, Math.round(p.sy) - 150));
  const RX0 = cropSx + 60, RX1 = cropSx + 200, RY0 = cropSy + 200, RY1 = cropSy + 260;
  let n = 0, effPx = 0, chromaSum = 0, hsvSum = 0, lumaSum = 0, hslSum = 0;
  const hueSin = [], hueCos = [];
  for (let y = RY0; y < RY1; y++) {
    for (let x = RX0; x < RX1; x++) {
      const i = (y * W + x) * 4;
      const r = d2[i] / 255, g = d2[i + 1] / 255, b = d2[i + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      chromaSum += mx - mn;
      hsvSum += mx > 0 ? (mx - mn) / mx : 0;
      lumaSum += 0.299 * r + 0.587 * g + 0.114 * b;
      const lHsl = (mx + mn) / 2;
      hslSum += Math.abs(1 - Math.abs(2 * lHsl - 1)) > 1e-6 ? (mx - mn) / (1 - Math.abs(2 * lHsl - 1)) : 0;
      const d = mx - mn;
      if (d > 0.02) {
        let h = 0;
        if (mx === r) h = ((g - b) / d) % 6;
        else if (mx === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h = ((h * 60) + 360) % 360 * Math.PI / 180;
        hueSin.push(Math.sin(h)); hueCos.push(Math.cos(h));
      } else { hueSin.push(0); hueCos.push(0); }
      const w = (d2[i] - d1[i]) + (d2[i + 1] - d1[i + 1]) + (d2[i + 2] - d1[i + 2]);
      if (w > 12) effPx++;
      n++;
    }
  }
  let hue = 0;
  const hs = hueSin.reduce((a, v) => a + v, 0), hc = hueCos.reduce((a, v) => a + v, 0);
  if (Math.hypot(hs, hc) > 1e-6) hue = ((Math.atan2(hs, hc) * 180) / Math.PI + 360) % 360;
  return {
    cropOrigin: { sx: cropSx, sy: cropSy },
    region: { x0: 60, y0: 200, x1: 200, y1: 260 },
    regionPx: n,
    effectPx: effPx,
    chromaSat: +((chromaSum / n)).toFixed(4),
    hsvSat: +((hsvSum / n)).toFixed(4),
    hslSat: +((hslSum / n)).toFixed(4),
    hueDeg: +hue.toFixed(1),
    luma: +((lumaSum / n)).toFixed(4),
  };
}

/** Kern-Metrik wie Vorgänger-Probe (hellste 25 % Diff-Pixel) für frost/soul. */
async function coreStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
  const base = await toCanvas(baselineUrl);
  const withI = await toCanvas(withUrl);
  const c1 = document.createElement("canvas"); c1.width = W; c1.height = H;
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(withI, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const half = Math.max(24, Math.round((sizeM / 2) * p.ppm * 1.15));
  const x0 = Math.max(0, Math.round(p.sx) - half), xE = Math.min(W, Math.round(p.sx) + half);
  const y0 = Math.max(0, Math.round(p.sy) - half), yE = Math.min(H, Math.round(p.sy) + half);
  let wsum = 0, nw = 0, n = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const w = (d2[i] - d1[i]) + (d2[i + 1] - d1[i + 1]) + (d2[i + 2] - d1[i + 2]);
      if (w > wsum) wsum = w;
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
      n++;
    }
  }
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      if (dr + dg + db >= coreCut) { crs += dr; cgs += dg; cbs += db; cn++; }
    }
  }
  const csum = crs + cgs + cbs || 1;
  const kr = crs / csum, kg = cgs / csum, kb = cbs / csum;
  const kmax = Math.max(kr, kg, kb), kmin = Math.min(kr, kg, kb);
  let hue = 0;
  if (kmax - kmin > 0.02) {
    const d = kmax - kmin;
    let h = 0;
    if (kmax === kr) h = ((kg - kb) / d) % 6;
    else if (kmax === kg) h = (kb - kr) / d + 2;
    else h = (kr - kg) / d + 4;
    hue = ((h * 60) + 360) % 360;
  }
  return { coreChroma: +(kmax - kmin).toFixed(4), coreHueDeg: +hue.toFixed(1), nearWhitePct: +((nw / n) * 100).toFixed(3) };
}

/* REGION-Metrik-Basis (AD): die AD-Lesung „sat 0.066 / hue 112 / luma 0.222"
 * passt auf HSL-Sättigung (chroma / (1 − |2·L_HSL − 1|), L_HSL = (max+min)/2):
 * Baseline EW chromaSat 0.0293 bei L_HSL ≈ 0.26 → hslSat ≈ 0.066 = AD-Wert.
 * GATE-Metrik ist deshalb hslSat (≥ 0.10); chromaSat/hsvSat/luma mitgemeldet. */

window.__ewScherben = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  hero: () => ({ x: heroX, z: heroZ }),
  capture: () => canvas.toDataURL("image/png"),
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  regionStats,
  coreStats,
  planOf: (id) => {
    const p = weaponVfxPlan(id);
    return { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3),
      planChroma: +(Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b)).toFixed(4),
      size: +p.size.toFixed(2), intensity: p.intensity, height: p.height, evolution: p.evolution,
      quads: p.quads.map((q2) => ({ form: q2.form, sizeMul: q2.sizeMul, intensityMul: q2.intensityMul })) };
  },
  instanceOf: (id) => {
    const p = weaponVfxPlan(id);
    const tint = weaponVfxCoreTint(id);
    const t0 = coreTintTriple(p.r, p.g, p.b, tint.sat, tint.hueDeg);
    const target = WEAPON_VFX_KUEHL_CHROMA[id]?.chroma ?? 0;
    const t = target > 0 ? kuehlChromaTriple(t0[0], t0[1], t0[2], target) : t0;
    const luma = (x) => 0.299 * x[0] + 0.587 * x[1] + 0.114 * x[2];
    const chromaOf = (x) => Math.max(...x) - Math.min(...x);
    return { tint, target, rgb: t.map((v) => +v.toFixed(4)),
      chroma: +chromaOf(t).toFixed(4),
      luma: +luma(t).toFixed(4),
      clamped: t.some((v) => v < 0 || v > 1) };
  },
};
`;

/* 2) Vite-Dev-Server + Playwright ------------------------------------------ */

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}
async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}
function saveDataUrl(dataUrl, path) {
  writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
}
/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  try { return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null; } catch { return null; }
}
import { readdirSync } from "node:fs";

const IDS = ["frost", "eternal_winter", "soul_beacon"];
const EW_ID = "eternal_winter";
const RUNS = 3; // je Tag: 3 Capture-Zyklen, MIN sat zählt

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    if (!glbJobDir(name)) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, glbJobDir(name), `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: der Probe ersetzt
  // die Modellanfrage durch den Probe-Entry oben (Muster frozen Probe).
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  const shotsDir = join(REPO, "shots/abnahme");
  mkdirSync(shotsDir, { recursive: true });

  const openPage = async (query = "") => {
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.errors.push(`console: ${m.text()}`);
    });
    const full = `${BASE}/src/render3d/index.html?zielszene=1${query}${QOVERRIDE ? `&${QOVERRIDE}` : ""}`;
    await page.goto(full, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__ewScherben), null, { timeout: 60000 });
    result.rendererString = await page.evaluate(() => window.__ewScherben.rendererString);
    result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
    if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
    const hero = await page.evaluate(() => window.__ewScherben.hero());
    await page.evaluate(() => window.__ewScherben.propsReady);
    return { page, hero };
  };

  /** Ein voller Mess-Zyklus je Id (Baseline + Spawn + Capture + Metrik). */
  const measureCycle = (page, hero, id, withCrop) =>
    page.evaluate(async ([hx, hz, i]) => {
      const env = window.__ewScherben;
      const plan = env.planOf(i);
      const inst = env.instanceOf(i);
      const { url, quads, baseline } = await env.stillFor(i, plan.evolution ? 6 : 1);
      const region = await env.regionStats(baseline, url, hx + 3.0, hz + 1.8, plan.size, plan.height);
      const core = await env.coreStats(baseline, url, hx + 3.0, hz + 1.8, plan.size, plan.height);
      return { ...region, ...core, quadCount: quads, plan, instance: inst, url };
    }, [hero.x, hero.z, id]).then(async (st) => {
      if (withCrop) {
        const crop = await page.evaluate(async ([u, cx, cy]) => {
          const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u; }));
          const c = document.createElement("canvas");
          c.width = 300; c.height = 300;
          const ctx = c.getContext("2d");
          ctx.drawImage(img, cx, cy, 300, 300, 0, 0, 300, 300);
          return c.toDataURL("image/png");
        }, [st.url, st.cropOrigin.sx, st.cropOrigin.sy]);
        saveDataUrl(crop, join(shotsDir, `m11-ew-scherben-tint-${id}-${TAG}.png`));
      }
      delete st.url;
      return st;
    });

  if (sweep) {
    result.sweep = {};
    for (const [s, h, sz, it] of SWEEP_GRID) {
      const key = `sat${s}_hue${h}_q${sz}_${it}`;
      const { page, hero } = await openPage(`&ewarea=${s}:${h}${sz !== undefined ? `&ewquad=${sz}:${it}` : ""}`);
      const st = await measureCycle(page, hero, EW_ID, false);
      await page.close();
      result.sweep[key] = {
        ewarea: { sat: s, hueDeg: h },
        chromaSat: st.chromaSat, hsvSat: st.hsvSat, hslSat: st.hslSat, hueDeg: st.hueDeg, luma: st.luma,
        effectPx: st.effectPx, coreChroma: st.coreChroma, nearWhitePct: st.nearWhitePct,
      };
    }
    // PICK-Regel (oben fixiert) auf dem Gitter anwenden — GATE-Metrik hslSat
    // (AD-Basis, siehe Kommentar an regionStats).
    const scored = SWEEP_GRID.map(([s, h, sz, it]) => {
      const k = `sat${s}_hue${h}_q${sz}_${it}`;
      const v = result.sweep[k];
      const ok = v.hslSat >= PICK.satMin && v.hueDeg >= PICK.hueMin && v.hueDeg <= PICK.hueMax && v.nearWhitePct <= PICK.nearWhiteMax;
      return { key: k, s, h, sz, it, ok, hueDist: Math.abs(v.hueDeg - 190), hslSat: v.hslSat };
    });
    const okList = scored.filter((e) => e.ok).sort((a, b) => b.sz - a.sz || a.hueDist - b.hueDist);
    const pick = okList[0] ?? null;
    result.choice = pick
      ? { picked: pick.key, ewarea: { sat: pick.s, hueDeg: pick.h }, ewquad: { sizeMul: pick.sz, intensityMul: pick.it }, rationale:
          `größter ewquad-sizeMul mit hslSat ≥ ${PICK.satMin} UND hue ${PICK.hueMin}–${PICK.hueMax} UND Near-White ≤ ${PICK.nearWhiteMax} %; Gleichstand: hue näher an 190°` }
      : { picked: null, rationale: `KEIN Gitterwert erfüllt den Korridor — K2 meldet Bedarf (größter Gitterwert als Ist dokumentiert)` };
  } else {
    const { page, hero } = await openPage();
    result.effects = {};
    for (const id of IDS) {
      const runs = [];
      for (let r = 0; r < RUNS; r++) runs.push(await measureCycle(page, hero, id, r === 0));
      const plan = runs[0].plan, inst = runs[0].instance;
      const minSatRun = runs.reduce((a, b) => (b.hslSat < a.hslSat ? b : a));
      const agg = {
        runs: runs.map((st) => ({
          chromaSat: st.chromaSat, hsvSat: st.hsvSat, hslSat: st.hslSat, hueDeg: st.hueDeg, luma: st.luma,
          effectPx: st.effectPx, coreChroma: st.coreChroma, coreHueDeg: st.coreHueDeg, nearWhitePct: st.nearWhitePct,
        })),
        min: {
          chromaSat: minSatRun.chromaSat, hsvSat: minSatRun.hsvSat, hslSat: minSatRun.hslSat,
          hueDeg: minSatRun.hueDeg, luma: minSatRun.luma,
        },
        plan, instance: inst,
        shot: `shots/abnahme/m11-ew-scherben-tint-${id}-${TAG}.png`,
      };
      result.effects[id] = agg;
    }
    await page.close();
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

writeFileSync(join(OUT, `m11-ew-scherben-tint-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  renderer: result.rendererString, rendererValid: result.rendererValid, errors: result.errors,
  effects: result.effects && Object.keys(result.effects).length
    ? Object.fromEntries(Object.entries(result.effects).map(([k, v]) => [k, { min: v.min, runs: v.runs.map((r) => [r.hslSat, r.hueDeg, r.luma, r.coreChroma]) }]))
    : undefined,
  sweep: result.sweep ? Object.fromEntries(Object.entries(result.sweep).map(([k, v]) => [k, [v.hslSat, v.hueDeg, v.luma, v.nearWhitePct]])) : undefined,
  choice: result.choice,
}, null, 2));
process.exit(0);

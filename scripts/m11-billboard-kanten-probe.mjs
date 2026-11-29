/**
 * m11-billboard-kanten-probe.mjs — Lane m11-render3d-billboard-kanten (K1/K4).
 *
 * Misst die KANTENSCHÄRFE des soul_beacon-Wisp-Gradients am Quad-Rand
 * (art-director-Nebenfund der Lane m11-render3d-post-dim-glow, Runde 1 Fund 6:
 * "leichte gerade Schnittkanten im Gradienten"). Der Wisp-Gradient (fx.ts
 * QUAD_FRAG, Form 5) trägt am unteren Quad-Rand noch Maskenwert (tail-Term
 * max(0,-p.y) ist AM RAND maximal) → additiver Beitrag wird hart abgeschnitten.
 *
 * Methodik (identisch zur Vorgänger-Probe m11-render3d-post-dim-glow-probe,
 * deterministisch):
 *  - ZIELSZENE, Sim GEFROREN (source.advance(0)), fx.update mit FIXEM dt,
 *    post.render mit fixem tSec → Diff gegen Re-Baseline = reine FX-Beiträge.
 *  - soul_beacon (Befund) + ember (radiale KONTROLLE — Form 0 ist am Rand
 *    bereits 0, muss unverändert bleiben).
 *
 * Metriken je Effekt (Diff-Profil am Quad-Rand):
 *  - rowProfile — Zeilenmittel des Diff (r+g+b) über der X-Band-BBox des
 *    Effekts, von Ober- zu Unterkante (roh im JSON, für Pins).
 *  - edgeAlphaTop / edgeAlphaBottom — Mittel der 3 äußersten Zeilen INSIDE der
 *    BBox / Peak-Zeile. Harte Schnittkante → hoher Wert (Maske springt auf 0);
 *    weicher Falloff → ≈ 0.
 *  - edgeStepBottom — größter Zeilen-zu-Zeilen-Abfall im unteren Fünftel /
 *    Peak (Schnitt = Sprung).
 *  - core {r,g,b} — hellste 25 % Diff-Pixel (Kern-Farbe, muss unverändert).
 *
 * AKZEPTANZGRENZEN (VOR dem Fix festgelegt, Pin im Test):
 *  - soul_beacon edgeAlphaBottom nachher <= 0.15   (vorher: tail ≈ 0.55/1.2
 *    der Maske am Rand → erwartet >= 0.3)
 *  - soul_beacon edgeAlphaTop nachher <= 0.05      (Kern-Rest 0.06/1.2 ≈ 0.05)
 *  - ember (Kontrolle): edgeAlphaBottom Delta |nachher−vorher| <= 0.05
 *  - soul_beacon Kern-RGB |Delta| je Kanal <= 0.02 (Farbe unverändert)
 *  - 0 JS-Fehler, Renderer NICHT SwiftShader
 *
 * Aufruf: node scripts/m11-billboard-kanten-probe.mjs [--tag vorher|nachher]
 * Belege: ~/games/.evidence/m11-render3d-billboard-kanten/
 *           kanten-probe-<tag>.json, still-<id>-<tag>.png, crop-<id>-<tag>.png,
 *           zoom-kante-<id>-<tag>.png (4x nearest, untere Quad-Kante)
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-billboard-kanten");
const PORT = 10400 + Math.floor(Math.random() * 190);
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";

/** Befund-Effekt (Wisp) + radiale Kontrolle (am Quad-Rand bereits 0). */
const IDS = ["soul_beacon", "ember"];

const FIXED_DT = 1 / 60;

/** Akzeptanzgrenzen (oben dokumentiert) — auch Pin-Basis für den Test. */
export const GATES = {
  edgeAlphaBottomAfter: 0.15,
  edgeAlphaTopAfter: 0.15,
  controlEmberDelta: 0.05,
  coreRgbDelta: 0.02,
};

const result = {
  script: "scripts/m11-billboard-kanten-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  scenario: "ZIELSZENE + FxLayer: soul_beacon (Wisp, Befund) + ember (radiale Kontrolle), Kantenschärfe des Diff-Profils am Quad-Rand",
  zielszene: { seed: 90211, cam: "ZIELSZENE_CAM_GAME", res: "1280x720" },
  methodik: { simFrozen: true, fixedFxDt: FIXED_DT, fixedPostTSec: 0, reBaseline: "je Effekt" },
  gates: GATES,
  effects: {},
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  pass: false,
};

for (const f of ["src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (Route-Interception statt main.ts, Muster post-dim-glow) -- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_CAP_DEFAULT, FX_LOD } from "${BASE}/src/render3d/fx.ts";
import { WEAPON_VFX_IDS, weaponVfxPlan } from "${BASE}/src/render3d/weaponsVfx.ts";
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
  gl.disable(gl.DITHER);
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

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
const FX_DT = ${FIXED_DT.toFixed(4)};

function frame() {
  source.advance(0); // Szene eingefroren — Messung, kein Spiel
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  fx.update(FX_DT, camera);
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
  post.render(scene, camera, 0);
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
 * Kantenschärfe am Quad-Rand: Diff-BBox + Zeilenprofil + Rand-Alphas.
 * Spawn-Stelle (heroX+3.0, heroZ+1.8) wie die Vorgänger-Proben (post-dim-glow),
 * Höhe plan.height. Suchfenster ±150 px um die Projektion.
 */
async function edgeStats(baselineUrl, withUrl, xM, zM, heightM) {
  const base = await toCanvas(baselineUrl);
  const withI = await toCanvas(withUrl);
  const c1 = document.createElement("canvas"); c1.width = W; c1.height = H;
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H;
  const x1 = c1.getContext("2d"), x2 = c2.getContext("2d");
  x1.drawImage(base, 0, 0); x2.drawImage(withI, 0, 0);
  const d1 = x1.getImageData(0, 0, W, H).data;
  const d2 = x2.getImageData(0, 0, W, H).data;
  const p = project(xM, heightNearest(xM, zM) + heightM, zM);
  const HALF = 150;
  const x0 = Math.max(0, Math.round(p.sx) - HALF), xE = Math.min(W, Math.round(p.sx) + HALF);
  const y0 = Math.max(0, Math.round(p.sy) - HALF), yE = Math.min(H, Math.round(p.sy) + HALF);
  // Diff-Feld im Fenster
  const gw = xE - x0, gh = yE - y0;
  const diff = new Float32Array(gw * gh);
  let wsum = 0;
  const coreDiffs = [];
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = ((y0 + y) * W + (x0 + x)) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      diff[y * gw + x] = w;
      if (w > wsum) wsum = w;
      coreDiffs.push(dr, dg, db, w);
    }
  }
  // BBox: Spalten/Zeilen mit nennenswertem Diff
  const COL_TH = 20, ROW_TH = 20;
  let bx0 = -1, bx1 = -1, by0 = -1, by1 = -1;
  for (let x = 0; x < gw; x++) {
    for (let y = 0; y < gh; y++) if (diff[y * gw + x] > COL_TH) { if (bx0 < 0) bx0 = x; bx1 = x; break; }
  }
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) if (diff[y * gw + x] > ROW_TH) { if (by0 < 0) by0 = y; by1 = y; break; }
  }
  if (bx0 < 0 || by0 < 0) return { empty: true, center: { sx: Math.round(p.sx), sy: Math.round(p.sy) } };
  // X-Band: Spalten mit Substanz → Zeilenmittel darüber
  const colHas = [];
  for (let x = bx0; x <= bx1; x++) {
    let m = 0;
    for (let y = by0; y <= by1; y++) m = Math.max(m, diff[y * gw + x]);
    colHas.push(m > COL_TH);
  }
  const rowProfile = [];
  const rowMaxProfile = [];
  let peak = 0, peakMax = 0;
  for (let y = by0; y <= by1; y++) {
    let s = 0, n = 0, mx = 0;
    for (let x = bx0; x <= bx1; x++) {
      const v = diff[y * gw + x];
      if (colHas[x - bx0]) { s += v; n++; }
      if (v > mx) mx = v;
    }
    const v = n > 0 ? s / n : 0;
    rowProfile.push(+v.toFixed(2));
    rowMaxProfile.push(+mx.toFixed(2));
    if (v > peak) peak = v;
    if (mx > peakMax) peakMax = mx;
  }
  const rp = rowProfile.length;
  const edgeAlpha = (rows) => {
    let s = 0;
    for (let k = 0; k < rows; k++) s += rowProfile[k]; // oben: erste rows
    return s / rows / (peak || 1);
  };
  const edgeAlphaMax = (rows, fromEnd) => {
    let s = 0;
    for (let k = 0; k < rows; k++) s += fromEnd ? rowMaxProfile[rp - 1 - k] : rowMaxProfile[k];
    return s / rows / (peakMax || 1);
  };
  const edgeAlphaTop = +edgeAlpha(3).toFixed(4);
  let eab = 0;
  for (let k = rp - 3; k < rp; k++) eab += rowProfile[k];
  const edgeAlphaBottom = +(eab / 3 / (peak || 1)).toFixed(4);
  // MAX-Spalten-Variante: die schmale Wisp-Säule wird im Band-Mittel verwässert;
  // das Zeilen-MAX über aktiven Spalten misst die Schnittkante direkt (K1).
  const edgeAlphaTopMax = +edgeAlphaMax(3, false).toFixed(4);
  const edgeAlphaBottomMax = +edgeAlphaMax(3, true).toFixed(4);
  // größter Abfall im unteren Fünftel
  let step = 0;
  const fifth0 = Math.max(1, Math.floor(rp * 0.8));
  for (let k = fifth0; k < rp; k++) step = Math.max(step, rowProfile[k - 1] - rowProfile[k]);
  const edgeStepBottom = +(step / (peak || 1)).toFixed(4);
  // KERN-Farbe (hellste 25 %, Muster post-dim-glow)
  const coreCut = wsum * 0.75;
  let crs = 0, cgs = 0, cbs = 0, cn = 0;
  for (let k = 0; k < coreDiffs.length; k += 4) {
    if (coreDiffs[k + 3] >= coreCut) { crs += coreDiffs[k]; cgs += coreDiffs[k + 1]; cbs += coreDiffs[k + 2]; cn++; }
  }
  const csum = crs + cgs + cbs || 1;
  return {
    empty: false,
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    bbox: { x0: x0 + bx0, x1: x0 + bx1, y0: y0 + by0, y1: y0 + by1 },
    rows: rp,
    peak: +peak.toFixed(2),
    rowProfile,
    rowMaxProfile,
    edgeAlphaTop,
    edgeAlphaBottom,
    edgeAlphaTopMax,
    edgeAlphaBottomMax,
    edgeStepBottom,
    core: { r: +(crs / csum).toFixed(3), g: +(cgs / csum).toFixed(3), b: +(cbs / csum).toFixed(3), px: cn },
  };
}

window.__kanten = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  fxConstants: { FX_CAP_DEFAULT, FX_LOD },
  hero: () => ({ x: heroX, z: heroZ }),
  plans: () => Object.fromEntries(["soul_beacon", "ember"].map((id) => {
    const p = weaponVfxPlan(id);
    return [id, { form: p.form, size: +p.size.toFixed(2), ttl: p.ttl, intensity: p.intensity, height: p.height, evolution: p.evolution }];
  })),
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Effekt allein: auf Verlöschen warten, Re-Baseline, spawnen, n Frames. */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 600) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    const baseline = canvas.toDataURL("image/png");
    fx.spawnWeaponFx(plan, heroX + 3.0, heroZ + 1.8, 7);
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return { url: canvas.toDataURL("image/png"), quads: fx.metrics.liveQuads, baseline };
  },
  metrics: () => ({ ...fx.metrics }),
  edgeStats,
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

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: Probe-Entry ersetzt
  // die Modellanfrage (Muster post-dim-glow-probe).
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.jsErrors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__kanten && window.__kanten.hero().x > 0, null, { timeout: 30000 });
  await page.waitForTimeout(700); // GLB/Atlas-Load abwarten (Muster Vorgänger-Probe)

  result.rendererString = await page.evaluate(() => window.__kanten.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  result.plans = await page.evaluate(() => window.__kanten.plans());

  for (const id of IDS) {
    const plan = result.plans[id];
    const frames = plan.evolution ? 6 : 1;
    const { url, quads, baseline } = await page.evaluate(
      ([i, f]) => window.__kanten.stillFor(i, f),
      [id, frames],
    );
    const hero = await page.evaluate(() => window.__kanten.hero());
    const stats = await page.evaluate(
      async ([b, w, x, z, h]) => window.__kanten.edgeStats(b, w, x, z, h),
      [baseline, url, hero.x + 3.0, hero.z + 1.8, plan.height],
    );
    stats.quads = quads;
    result.effects[id] = stats;

    saveDataUrl(url, join(OUT, `still-${id}-${argTag}.png`));
    // Crop (300²) um den Befund + 4x-nearest-Zoom der UNTEREN Quad-Kante.
    const CS = 300;
    const crop = await page.evaluate(async ([url2, st, cs]) => {
      const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url2; }));
      const c = document.createElement("canvas");
      c.width = cs; c.height = cs;
      const ctx = c.getContext("2d");
      const sx = Math.max(0, Math.min(1280 - cs, st.bbox ? Math.round((st.bbox.x0 + st.bbox.x1) / 2) - cs / 2 : st.center.sx - cs / 2));
      const sy = Math.max(0, Math.min(720 - cs, st.bbox ? Math.round((st.bbox.y0 + st.bbox.y1) / 2) - cs / 2 : st.center.sy - cs / 2));
      ctx.drawImage(img, sx, sy, cs, cs, 0, 0, cs, cs);
      // 4x nearest: untere 72 px der BBox + 16 px darunter (Kante im Bild)
      const band = 88;
      const zx = Math.max(0, Math.min(1280 - (st.bbox.x1 - st.bbox.x0 + 8), st.bbox.x0 - 4));
      const zw = st.bbox.x1 - st.bbox.x0 + 8;
      const zy = Math.max(0, Math.min(720 - band, st.bbox.y1 - band + 16));
      const z = document.createElement("canvas");
      z.width = zw * 4; z.height = band * 4;
      const zctx = z.getContext("2d");
      zctx.imageSmoothingEnabled = false;
      zctx.drawImage(img, zx, zy, zw, band, 0, 0, z.width, z.height);
      return { crop: c.toDataURL("image/png"), zoom: z.toDataURL("image/png") };
    }, [url, stats, CS]);
    saveDataUrl(crop.crop, join(OUT, `crop-${id}-${argTag}.png`));
    saveDataUrl(crop.zoom, join(OUT, `zoom-kante-${id}-${argTag}.png`));
  }

  /* 3) Gates ------------------------------------------------------------ */
  const sb = result.effects.soul_beacon;
  const em = result.effects.ember;
  result.gatesResult = {};
  if (sb && !sb.empty) {
    result.gatesResult.soulBeacon = {
      edgeAlphaBottomMax: { ist: sb.edgeAlphaBottomMax, gate: GATES.edgeAlphaBottomAfter, pass: sb.edgeAlphaBottomMax <= GATES.edgeAlphaBottomAfter },
      edgeAlphaTopMax: { ist: sb.edgeAlphaTopMax, gate: GATES.edgeAlphaTopAfter, pass: sb.edgeAlphaTopMax <= GATES.edgeAlphaTopAfter },
      edgeAlphaBottom: { ist: sb.edgeAlphaBottom, gate: GATES.edgeAlphaBottomAfter, pass: sb.edgeAlphaBottom <= GATES.edgeAlphaBottomAfter },
    };
  }
  if (sb && em && !sb.empty && !em.empty) {
    result.gatesResult.coreRgbDelta = {
      dr: +(sb.core.r - em.core.r).toFixed(3), note: "nur informativ (verschiedene Farben)",
    };
  }
  result.gatesResult.renderer = { ist: result.rendererString, pass: result.rendererValid };
  result.gatesResult.jsErrors = { ist: result.jsErrors.length, pass: result.jsErrors.length === 0 };

  result.pass =
    result.gatesResult.renderer.pass &&
    result.gatesResult.jsErrors.pass &&
    (!result.gatesResult.soulBeacon ||
      Object.values(result.gatesResult.soulBeacon).every((g) => g.pass));

  writeFileSync(join(OUT, `kanten-probe-${argTag}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    tag: argTag, pass: result.pass, renderer: result.rendererString,
    soul_beacon: sb && { edgeAlphaTop: sb.edgeAlphaTop, edgeAlphaBottom: sb.edgeAlphaBottom, edgeStepBottom: sb.edgeStepBottom, core: sb.core, rows: sb.rows },
    ember: em && { edgeAlphaTop: em.edgeAlphaTop, edgeAlphaBottom: em.edgeAlphaBottom, edgeStepBottom: em.edgeStepBottom },
    jsErrors: result.jsErrors.length,
  }, null, 2));
} catch (e) {
  result.jsErrors.push(`probe: ${e.message}`);
  writeFileSync(join(OUT, `kanten-probe-${argTag}.json`), JSON.stringify(result, null, 2));
  console.error("PROBE FAIL:", e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  vite.kill("SIGTERM");
}

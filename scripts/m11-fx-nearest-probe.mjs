/**
 * m11-fx-nearest-probe.mjs — Lane m11-render3d-fx-nearest-und-review-fix (K3).
 *
 * Abgeleitet von scripts/m11-fx-zielbild-ad-probe.mjs (gleiche Pose/Seed,
 * gleiche Szene `?zielszene=m25`, gleicher Effekt-Spawn 3.0 m östlich des
 * Helden, gleiche feste Frame-Zählung) — EINE Erweiterung: der Sprite-Filter
 * des FX-Atlas wird per Route-Interception umgeschaltet, damit Vorher/Nachher
 * auf IDENTISCHEM Build/Seed vergleichbar sind (kein Produktions-Edit):
 *
 *   node scripts/m11-fx-nearest-probe.mjs --tag=vorher   --filter=linear
 *   node scripts/m11-fx-nearest-probe.mjs --tag=nachher  --filter=nearest
 *   node scripts/m11-fx-nearest-probe.mjs --analyze
 *
 * Messgrößen je Signatur: harte-Kanten-Anteil (Sobel auf Luma, Diff-gewichtet),
 * Kern/Ring-Kontrast (Kern = hellste 2 % der Region bzw. Median+40, Ring = 1–2 px
 * um den Kern, Rand-Kontrast = (Kern−Ring)/Ring), Kern-Luma + Kern-b−r,
 * Knochen-Referenz (p99-Luma des Bildes), Draw-Calls, JS-Fehler.
 *
 * KEINE FPS-/Echtzeit-Messung → läuft OHNE flock.
 * Belege: ~/games/.evidence/m11-render3d-fx-nearest/
 *           fx-nearest-<tag>.json, still-<tag>-<id>.png, sheet-/gruppe-PNGs
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-fx-nearest");
const PORT = 6560 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** --tag= / --label= (Aliase): Namenszusatz für JSON + PNGs. */
const flagIdx = process.argv.findIndex((a) => a.startsWith("--tag=") || a.startsWith("--label="));
const TAG = flagIdx >= 0 ? process.argv[flagIdx].split("=")[1] || "lauf" : "lauf";
/** --filter=linear|nearest schaltet NUR im Probe-Kontext den Atlas-magFilter um. */
const filterIdx = process.argv.findIndex((a) => a.startsWith("--filter="));
const FILTER = filterIdx >= 0 ? (process.argv[filterIdx].split("=")[1] || "nearest") : "nearest";
if (FILTER !== "linear" && FILTER !== "nearest") {
  console.error(`--filter=${FILTER} ungueltig (linear|nearest)`);
  process.exit(2);
}
const ANALYZE = process.argv.includes("--analyze");
const ANALYSIS_TAGS = (() => {
  const i = process.argv.findIndex((a) => a.startsWith("--tags="));
  const raw = i >= 0 ? process.argv[i].split("=")[1] : "vorher,nachher";
  return raw.split(",").filter(Boolean);
})();

/* 0) Auswertung (nur JSONs — kein Browser, kein Vite) ---------------------- */

if (ANALYZE) {
  const [tagA, tagB] = [ANALYSIS_TAGS[0], ANALYSIS_TAGS[1]];
  const load = (t) => JSON.parse(readFileSync(join(OUT, `fx-nearest-${t}.json`), "utf8"));
  const a = load(tagA);
  const b = load(tagB);
  const rows = Object.keys(b.effects).map((id) => {
    const ea = a.effects[id] ?? {};
    const eb = b.effects[id] ?? {};
    const rimA = ea.rimContrastPct ?? null;
    const rimB = eb.rimContrastPct ?? null;
    return {
      id,
      edgeShare: [ea.form?.edgeShare ?? null, eb.form?.edgeShare ?? null],
      edgeLumaShare: [ea.form?.edgeLumaShare ?? null, eb.form?.edgeLumaShare ?? null],
      rimContrastPct: [rimA, rimB],
      rimDeltaPct: rimA && rimB != null ? +(((rimB - rimA) / rimA) * 100).toFixed(1) : null,
      coreLuma: [ea.coreLuma ?? null, eb.coreLuma ?? null],
      coreBminusR: [ea.coreBminusR ?? null, eb.coreBminusR ?? null],
      boneP99Luma: [ea.boneP99Luma ?? null, eb.boneP99Luma ?? null],
      coreToBone: [
        ea.coreLuma != null && ea.boneP99Luma ? +(ea.coreLuma / ea.boneP99Luma).toFixed(3) : null,
        eb.coreLuma != null && eb.boneP99Luma ? +(eb.coreLuma / eb.boneP99Luma).toFixed(3) : null,
      ],
    };
  });
  const storm = rows.find((r) => r.id === "storm") ?? null;
  const gates = {
    filtersDiffer: {
      pass: a.texFilters?.mag !== b.texFilters?.mag,
      value: [a.texFilters, b.texFilters],
      note: `Vorher=${tagA} (linear), Nachher=${tagB} (nearest) muessen sich im magFilter unterscheiden`,
    },
    stormRimAtLeast15Pct: {
      pass: (storm?.rimDeltaPct ?? -Infinity) >= 15,
      value: { vorher: storm?.rimContrastPct?.[0] ?? null, nachher: storm?.rimContrastPct?.[1] ?? null, deltaPct: storm?.rimDeltaPct ?? null },
      limit: 15,
      note: "Abnahme 2: storm-Kern/Ring im 1280er-Still >= +15% gegen K0-Vorher",
    },
    edgeShareNotWorse: {
      pass: rows.every((r) => r.edgeShare[0] == null || r.edgeShare[1] == null || r.edgeShare[1] >= r.edgeShare[0] - 0.01),
      value: rows.filter((r) => r.edgeShare[0] != null && r.edgeShare[1] != null).map((r) => ({ id: r.id, vorher: r.edgeShare[0], nachher: r.edgeShare[1] })),
      note: "kein Sprite verliert messbar harte Kanten (Toleranz 0.01 edgeShare)",
    },
    noJsErrorsBothRuns: {
      pass: (a.errors?.length ?? 1) === 0 && (b.errors?.length ?? 1) === 0,
      value: { [tagA]: a.errors?.length ?? null, [tagB]: b.errors?.length ?? null },
    },
  };
  const out = {
    script: "scripts/m11-fx-nearest-probe.mjs --analyze",
    at: new Date().toISOString(),
    vorher: { tag: tagA, texFilters: a.texFilters, renderer: a.rendererString, drawCalls: a.drawCalls, errors: a.errors?.length ?? null },
    nachher: { tag: tagB, texFilters: b.texFilters, renderer: b.rendererString, drawCalls: b.drawCalls, errors: b.errors?.length ?? null },
    rows,
    storm,
    gates,
    pass: Object.values(gates).every((g) => g.pass),
  };
  writeFileSync(join(OUT, "fx-nearest-analysis.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.pass ? 0 : 1);
}

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
}

const result = {
  script: "scripts/m11-fx-nearest-probe.mjs",
  tag: TAG,
  filter: FILTER,
  at: new Date().toISOString(),
  entry: `${BASE}/src/render3d/index.html?zielszene=m25`,
  scenario: "ZIELSZENE m25 (Minute-25, 300 Gegner) + FxLayer: je Signatur ein Standbild im Spielgeschehen + Kontaktbögen",
  inventory: null,
  plans: null,
  sprites: null,
  effects: {},
  groups: {},
  steady: null,
  fxConstants: null,
  rendererString: null,
  rendererValid: false,
  texFilters: null,
  drawCalls: null,
  glbJobs: {},
  gates: {},
  pass: false,
  errors: [],
};

for (const f of ["src/render3d/fx.ts", "src/render3d/weaponsVfx.ts", "src/render3d/zielszene.ts"]) {
  if (!existsSync(join(REPO, f))) {
    console.error(`FEHLER: ${f} fehlt — im falschen Verzeichnis?`);
    process.exit(1);
  }
}

/* 1) Probe-Entry (wird per Route-Interception statt main.ts serviert) ------ */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { FxLayer, FX_CAP_DEFAULT, FX_LOD, FX_HIT_SIZE_GAIN } from "${BASE}/src/render3d/fx.ts";
import {
  WEAPON_VFX_IDS, weaponVfxPlan, WEAPON_VFX_CORE_MIX, WEAPON_VFX_INTENSITY,
  WEAPON_VFX_SPRITES, WEAPON_VFX_SPRITE_FRAMES_TOTAL, WEAPON_VFX_SPRITE_MOD,
} from "${BASE}/src/render3d/weaponsVfx.ts";
import { SimEventRing } from "${BASE}/src/sim/events.ts";
import {
  buildZielszeneM25Layout, createZielszeneM25Source, ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "${BASE}/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { BillboardLayer } from "${BASE}/src/render3d/billboards";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { PropFieldGltf } from "${BASE}/src/render3d/propsGltf";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

// --- Szene: 1:1 createZielszeneRenderer("m25") (zielszene.ts, konsumiert) ---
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
  gl.disable(gl.DITHER); // Probe-seitig (Muster weapon-fx-zielbild-Probe)
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

const layout = buildZielszeneM25Layout();
const source = createZielszeneM25Source(layout);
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
const wvfxIds = WEAPON_VFX_IDS.filter((id) => !weaponVfxPlan(id).evolution);
const evoIds = WEAPON_VFX_IDS.filter((id) => weaponVfxPlan(id).evolution);

/** Feste Effekt-Position im Spielgeschehen: 3.0 m östlich des Helden —
 * mitten im m25-Gegnering (Gegner sind Statik-Views, kein Umfallen). */
const FX_X = heroX + 3.0, FX_Z = heroZ + 1.8;

function posOnArc(i, count, radiusM, startDeg, endDeg) {
  const a = ((startDeg + ((endDeg - startDeg) * i) / Math.max(1, count - 1)) * Math.PI) / 180;
  return { x: heroX + Math.cos(a) * radiusM, z: heroZ + Math.sin(a) * radiusM };
}
function spawnAllWeapons() {
  wvfxIds.forEach((id, i) => {
    const p = posOnArc(i, wvfxIds.length, 3.2, 150, 390);
    fx.spawnWeaponFx(weaponVfxPlan(id), p.x, p.z, 21 + i);
  });
}
function spawnAllEvos() {
  evoIds.forEach((id, i) => {
    const p = posOnArc(i, evoIds.length, 4.4, 160, 380);
    fx.spawnWeaponFx(weaponVfxPlan(id), p.x, p.z, 51 + i);
  });
}

// --- Frame-Loop (Spiel-Pfad: fx.update(dt, camera) wie main.ts/m25) ---
let last = performance.now();
let steadyState = null;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  renderer.info.reset();
  source.advance(dt);
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);

  let tFx = 0;
  if (steadyState) {
    const s = steadyState;
    if (s.tick > 0 && s.tick % s.respawnEvery === 0) {
      if (s.which !== "evo") spawnAllWeapons();
      if (s.which !== "waffen") spawnAllEvos();
    }
    const t0 = performance.now();
    fx.update(1 / 60, camera);
    tFx = performance.now() - t0;
  } else {
    fx.update(dt, camera);
  }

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

  if (steadyState) {
    const s = steadyState;
    s.frames.push({ fx: tFx, total: performance.now() - last, live: fx.metrics.liveQuads, rendered: fx.metrics.renderedQuads });
    if (++s.tick >= s.count) { const r = s.res; steadyState = null; r(s.frames); }
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);

// --- Messhelfer ---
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
 * Kern-RGB + Form-Metrik in der Effekt-Region (Diff gegen Baseline).
 * Pass 1: gewichtete Kanalsummen, Near-White, Peak; Pass 2: Kern = hellste
 * 25 % Diff-Pixel; Pass 3: FORM — Sobel-Kanten-Energie auf der LUMA des
 * Mit-Effekt-Frames, gewichtet mit Diff (nur vom Effekt getragene Kanten).
 */
async function effectStats(baselineUrl, withUrl, xM, zM, sizeM, heightM) {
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
  const x0 = Math.max(1, Math.round(p.sx) - half), xE = Math.min(W - 1, Math.round(p.sx) + half);
  const y0 = Math.max(1, Math.round(p.sy) - half), yE = Math.min(H - 1, Math.round(p.sy) + half);
  let rs = 0, gs = 0, bs = 0, wsum = 0, nw = 0, n = 0, effPx = 0, peak = 0;
  const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const lumArr = [];
  const wArr = new Float32Array((xE - x0) * (yE - y0));
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const i = (y * W + x) * 4;
      const dr = d2[i] - d1[i], dg = d2[i + 1] - d1[i + 1], db = d2[i + 2] - d1[i + 2];
      const w = dr + dg + db;
      wArr[(y - y0) * (xE - x0) + (x - x0)] = w;
      if (w > wsum) wsum = w;
      if (w > 12) { effPx++; rs += dr; gs += dg; bs += db; }
      n++;
      lumArr.push(luma(d2, i));
      if (d2[i] >= 235 && d2[i + 1] >= 150 && d2[i + 2] >= 150) nw++;
      const mx = Math.max(d2[i], d2[i + 1], d2[i + 2]);
      if (mx > peak) peak = mx;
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
  // FORM: Sobel auf Luma(d2), Kante zählt wenn |∇| > 24 UND Diff-Pixel trägt.
  const colW = xE - x0;
  let edges = 0, edgeW = 0;
  for (let y = 1; y < yE - y0 - 1; y++) {
    for (let x = 1; x < colW - 1; x++) {
      const w = wArr[y * colW + x];
      if (w <= 12) continue;
      const i00 = ((y0 + y - 1) * W + (x0 + x - 1)) * 4, i10 = ((y0 + y - 1) * W + (x0 + x + 1)) * 4;
      const i01 = ((y0 + y + 1) * W + (x0 + x - 1)) * 4, i11 = ((y0 + y + 1) * W + (x0 + x + 1)) * 4;
      const gx = luma(d2, i10) + luma(d2, i11) - luma(d2, i00) - luma(d2, i01);
      const gy = luma(d2, i01) + luma(d2, i11) - luma(d2, i00) - luma(d2, i10);
      const g = Math.abs(gx) + Math.abs(gy);
      if (g > 24) { edges++; edgeW += w; }
    }
  }
  const sum = rs + gs + bs || 1;
  const csum = crs + cgs + cbs || 1;
  // Kern/Ring-Kontrast (Metrik der Vorlane, m11-fx-atlas-pixel-rebake edgeMetrics):
  // Kern = Region-Pixel >= max(p98, Median+40); Ring = 1-2 px Umfeld (ohne Kern).
  lumArr.sort((a, b) => a - b);
  const lumaMedian = lumArr[(lumArr.length / 2) | 0] ?? 0;
  const lumaP98 = lumArr[Math.min(lumArr.length - 1, Math.floor(lumArr.length * 0.98))] ?? 0;
  const coreThr = Math.max(lumaP98, lumaMedian + 40);
  const coreSet = new Set();
  let coreN = 0, coreLumaSum = 0;
  for (let y = y0; y < yE; y++) {
    for (let x = x0; x < xE; x++) {
      const l = luma(d2, (y * W + x) * 4);
      if (l >= coreThr) { coreSet.add(y * W + x); coreN++; coreLumaSum += l; }
    }
  }
  let ringSum = 0, ringN = 0;
  for (const key of coreSet) {
    const cy = (key / W) | 0, cx = key % W;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) continue;
        if (coreSet.has(ny * W + nx)) continue;
        ringSum += luma(d2, (ny * W + nx) * 4);
        ringN++;
      }
    }
  }
  const coreLuma = coreN ? coreLumaSum / coreN : 0;
  const ringLuma = ringN ? ringSum / ringN : 0;
  // Knochen-Referenz: p99-Luma des ganzen Stills (jedes 3. Pixel, deterministisch).
  const boneSamples = [];
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) boneSamples.push(luma(d2, (y * W + x) * 4));
  boneSamples.sort((a, b) => a - b);
  const boneP99Luma = boneSamples[Math.min(boneSamples.length - 1, Math.floor(boneSamples.length * 0.99))] ?? 0;
  return {
    center: { sx: Math.round(p.sx), sy: Math.round(p.sy) },
    region: { x0, y0, x1: xE, y1: yE },
    centroid: { r: +(rs / sum).toFixed(3), g: +(gs / sum).toFixed(3), b: +(bs / sum).toFixed(3) },
    core: { r: +(crs / csum).toFixed(3), g: +(cgs / csum).toFixed(3), b: +(cbs / csum).toFixed(3), px: cn },
    form: { edgePx: edges, edgeShare: +(effPx ? (edges / effPx) : 0).toFixed(3), edgeLumaShare: +(effPx ? (edgeW / effPx / 765) : 0).toFixed(4) },
    rim: {
      corePx: coreN,
      ringPx: ringN,
      coreLuma: +coreLuma.toFixed(2),
      ringLuma: +ringLuma.toFixed(2),
      rimContrastPct: +(ringLuma ? ((coreLuma - ringLuma) / ringLuma) * 100 : 0).toFixed(2),
      coreBminusR: +(((cbs - crs) / csum) * 255).toFixed(2),
      boneP99Luma: +boneP99Luma.toFixed(2),
      coreToBone: +(boneP99Luma ? coreLuma / boneP99Luma : 0).toFixed(3),
    },
    coreLuma: +coreLuma.toFixed(2),
    coreBminusR: +(((cbs - crs) / csum) * 255).toFixed(2),
    boneP99Luma: +boneP99Luma.toFixed(2),
    rimContrastPct: +(ringLuma ? ((coreLuma - ringLuma) / ringLuma) * 100 : 0).toFixed(2),
    effectPx: effPx,
    regionPx: n,
    nearWhitePct: +((nw / n) * 100).toFixed(3),
    peakChannel: peak,
    diffLumaShare: +(wsum / n).toFixed(2),
  };
}

window.__fxza = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  fxConstants: { FX_CAP_DEFAULT, FX_LOD, FX_HIT_SIZE_GAIN, WEAPON_VFX_INTENSITY, WEAPON_VFX_CORE_MIX },
  sprites: {
    table: WEAPON_VFX_SPRITES,
    framesTotal: WEAPON_VFX_SPRITE_FRAMES_TOTAL,
    mod: WEAPON_VFX_SPRITE_MOD,
    atlas: () => {
      const a = fx.spriteAtlas;
      return a ? { ready: a.ready, failed: a.failed, loaded: a.loaded, total: a.total } : null;
    },
  },
  hero: () => ({ x: heroX, z: heroZ }),
  inventory: () => ({
    enemies: layout.enemies.length, evoSignatures: layout.evoSignatures.length,
    vignette: layout.vignette.members.length, mushrooms: layout.mushrooms.length,
    pond: layout.pond, seed: layout.seed,
  }),
  plans: () => Object.fromEntries(WEAPON_VFX_IDS.map((id) => {
    const p = weaponVfxPlan(id);
    return [id, { core: p.core, r: +p.r.toFixed(3), g: +p.g.toFixed(3), b: +p.b.toFixed(3), size: +p.size.toFixed(2), ttl: p.ttl, height: p.height, evolution: p.evolution, mixCore: p.mixCore ?? null, mixT: p.mixT ?? null, sprite: p.sprite ? { base: p.sprite.base, frames: p.sprite.frames } : null }];
  })),
  capture: () => canvas.toDataURL("image/png"),
  /** Ein Effekt allein im Spielgeschehen: verlöschen, spawnen, n Frames. */
  async stillFor(id, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const plan = weaponVfxPlan(id);
    fx.spawnWeaponFx(plan, FX_X, FX_Z, 7);
    // Capture-Defekt-Fix (AD-K4 30.11., Lane m11-render3d-fx-zielbild-abnahme:
    // storm-Still zeigte die Signatur nicht — Hotspot meanDiff 7.9 vs 31.9 vorab;
    // Shot-TTL 0.14 s, unter Headless-FPS-Schwankung lagen 3 rAF hinter dem
    // Verlöschen). Capture spätestens bei 60 % TTL (Flipbook aktiv, Ramp hoch);
    // Evo-TTLs (deathLifetime) erreichen alle 3 Frames wie bisher.
    const deadlineMs = performance.now() + plan.ttl * 1000 * 0.6;
    for (let i = 0; i < frames; i++) {
      await new Promise((r) => requestAnimationFrame(() => r()));
      if (performance.now() >= deadlineMs) break;
    }
    return canvas.toDataURL("image/png");
  },
  /** Baseline IM ruhigen Zustand (nach Verlöschen) — uTime-Drift minimal. */
  async quietCapture() {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    return canvas.toDataURL("image/png");
  },
  /** Nur diese Gruppe spawnen (Bogen), n Frames, Capture-URL. */
  async groupFor(which, frames) {
    let guard = 0;
    while (fx.metrics.liveQuads > 0 && guard++ < 400) await new Promise((r) => setTimeout(r, 16));
    const ids = which === "evo" ? evoIds : wvfxIds;
    ids.forEach((id, i) => {
      const p = which === "evo" ? posOnArc(i, ids.length, 4.4, 160, 380) : posOnArc(i, ids.length, 3.2, 150, 390);
      fx.spawnWeaponFx(weaponVfxPlan(id), p.x, p.z, which === "evo" ? 51 + i : 21 + i);
    });
    for (let i = 0; i < frames; i++) await new Promise((r) => requestAnimationFrame(() => r()));
    return canvas.toDataURL("image/png");
  },
  effectStats,
  steady(count, respawnEvery, which) {
    return new Promise((res) => { steadyState = { count, respawnEvery, which, tick: 0, frames: [], res }; });
  },
  metrics: () => ({ ...fx.metrics }),
  texFilters: () => {
    const t = fx.spriteAtlas?.texture;
    return t ? { mag: t.magFilter, min: t.minFilter, mips: t.generateMipmaps } : null;
  },
  renderInfo: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  enemyRendered: () => billboards.mesh.count,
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
function p95(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  // Schmiede-GLBs per Route-Interception (wie m11-zielszene-probe).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    result.glbJobs[name] = dir ?? "FEHLT";
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: der Probe ersetzt
  // die Modellanfrage durch den Probe-Entry oben.
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  // EINZIGER Unterschied Vorher/Nachher: der Atlas-magFilter. Der echte
  // fx.ts-Quelltext wird geliefert, nur die Zeile wird im Probe-Kontext
  // ersetzt — Produktionscode bleibt unberuehrt.
  await context.route("**/src/render3d/fx.ts*", async (route) => {
    const resp = await route.fetch();
    let js = await resp.text();
    const nearest = "tex.magFilter = THREE.NearestFilter;";
    if (!js.includes(nearest)) {
      result.errors.push("fx.ts ohne magFilter=NearestFilter-Zeile — Filter-Umschaltung nicht moeglich");
    } else if (FILTER === "linear") {
      js = js.replace(nearest, "tex.magFilter = THREE.LinearFilter;");
    }
    return route.fulfill({ status: 200, contentType: "text/javascript", body: js });
  });

  // Pre-sprites-bind-Stand: WEAPON_VFX_SPRITES/FRAMES_TOTAL/MOD fehlen in
  // weaponsVfx.ts → pageerror killt die Seite. Stub per Route-Interception
  // (NUR im Probe-Kontext): Entry-Importe auflösen, FX-Pfad läuft prozedural
  // (Fallback) weiter; das Gate spriteAtlasReady trägt den FAIL. Auf dem
  // sprites-bind-Stand ist der Stub ein No-op (Exporte existieren bereits).
  await context.route("**/src/render3d/weaponsVfx.ts*", async (route) => {
    const resp = await route.fetch();
    let js = await resp.text();
    if (!/WEAPON_VFX_SPRITES/.test(js)) {
      js += `\nexport const WEAPON_VFX_SPRITES = {};\nexport const WEAPON_VFX_SPRITE_FRAMES_TOTAL = {};\nexport const WEAPON_VFX_SPRITE_MOD = {};\n`;
      result.spriteStub = true;
    }
    return route.fulfill({ status: 200, contentType: "text/javascript", body: js });
  });

  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=m25`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__fxza), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__fxza.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.fxConstants = await page.evaluate(() => window.__fxza.fxConstants);
  result.sprites = await page.evaluate(() => ({
    table: window.__fxza.sprites.table,
    framesTotal: window.__fxza.sprites.framesTotal,
    atlas: window.__fxza.sprites.atlas(),
  }));
  result.inventory = await page.evaluate(() => window.__fxza.inventory());
  result.plans = await page.evaluate(() => window.__fxza.plans());
  const hero = await page.evaluate(() => window.__fxza.hero());
  result.hero = hero;

  await page.evaluate(() => window.__fxza.propsReady);
  // Sprite-Atlas PFLICHT: ohne Atlas wäre alles prozeduraler Fallback
  // (= „Platzhalter"-Befund, den diese Abnahme ausschließen soll). Nicht-fatal:
  // der Lauf läuft weiter, das Tor spriteAtlasReady trägt das FAIL.
  try {
    await page.waitForFunction(() => {
      const a = window.__fxza.sprites.atlas();
      return Boolean(a && (a.ready || a.failed));
    }, null, { timeout: 30000 });
  } catch {
    result.errors.push("Sprite-Atlas nicht bereit (Timeout 30 s) — prozeduraler Fallback?");
  }
  result.sprites.atlas = await page.evaluate(() => window.__fxza.sprites.atlas());
  result.texFilters = await page.evaluate(() => window.__fxza.texFilters());

  // Gegner-Atlas PFLICHT für den Spielgeschehen-Beleg: ohne gebundene Humanoid-
  // Sheets rendern die m25-Gegner als Mock-Blöcke (AD-Befund K2, sprites-bind-
  // Lauf 30.11.: ember/frost-Stills mit Platzhalter-Kästen = Beweis-Defekt,
  // Stills mussten neu gecaptured werden). Nicht-fatal: das Tor
  // enemySheetsBound trägt den FAIL, der Lauf bleibt vergleichbar.
  try {
    await page.waitForFunction(
      () => Boolean(window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true),
      null,
      { timeout: 30000 },
    );
  } catch {
    result.errors.push("Gegner-Sheets nicht gebunden (Timeout 30 s) — Mock-Blöcke in den Stills?");
  }
  result.enemySheets = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return a
      ? { sheetsReady: a.sheetsReady === true, real: (a.real ?? []).length, fallback: (a.fallback ?? []).length }
      : null;
  });

  // Je Signatur: Baseline (ruhig) → Spawn → feste Frame-Zahl → Still + Diff.
  const allIds = [
    ...Object.keys(result.plans).filter((k) => !result.plans[k].evolution),
    ...Object.keys(result.plans).filter((k) => result.plans[k].evolution),
  ];
  result.allIds = allIds;
  const stills = {};
  const STILL_FRAMES = 3; // fest: Mitte des kurzen Shot-TTL / Flipbook-Anlauf
  for (const id of allIds) {    const plan = result.plans[id];
    const baselineUrl = await page.evaluate(() => window.__fxza.quietCapture());
    const url = await page.evaluate((i) => window.__fxza.stillFor(i, 3), id);
    stills[id] = url;
    saveDataUrl(url, join(OUT, `still-${TAG}-${id}.png`));
    const stats = await page.evaluate(
      ([b, w, x, z, s, h]) => window.__fxza.effectStats(b, w, x, z, s, h),
      [baselineUrl, url, hero.x + 3.0, hero.z + 1.8, plan.size, plan.height],
    );
    stats.sprite = plan.sprite;
    result.effects[id] = stats;
  }

  // Gruppen-Standbilder im Spielgeschehen: 6 Waffen / 6 Evo im Bogen.
  // Baseline unmittelbar VOR dem Spawn (gleiche Reihenfolge wie die Stills —
  // groupFor wartet selbst auf Verlöschen, der Baseline-Frame ist ruhig).
  for (const which of ["waffen", "evo"]) {
    const baselineUrl = await page.evaluate(() => window.__fxza.quietCapture());
    const g = await page.evaluate((w) => window.__fxza.groupFor(w, 2), which);
    saveDataUrl(g, join(OUT, `gruppe-${TAG}-${which}.png`));
    const stats = await page.evaluate(
      ([b, w]) => window.__fxza.effectStats(b, w, window.__fxza.hero().x, window.__fxza.hero().z, 40, 1),
      [baselineUrl, g],
    );
    result.groups[which] = { image: `gruppe-${TAG}-${which}.png`, nearWhitePct: stats.nearWhitePct, peakChannel: stats.peakChannel };
  }

  // Steady-JS-Fenster: 8 Warmup + 120 Mess-Frames, Respawn alle 6 Frames.
  await page.evaluate(() => window.__fxza.steady(8, 1000, "alle"));
  const frames = await page.evaluate(() => window.__fxza.steady(120, 6, "alle"));
  result.steady = {
    frames: frames.length,
    fxJsAvgMs: +(frames.reduce((s, f) => s + f.fx, 0) / frames.length).toFixed(4),
    fxJsP95Ms: +p95(frames.map((f) => f.fx)).toFixed(4),
    frameJsAvgMs: +(frames.reduce((s, f) => s + f.total, 0) / frames.length).toFixed(4),
    frameJsP95Ms: +p95(frames.map((f) => f.total)).toFixed(4),
    liveQuadsMax: Math.max(...frames.map((f) => f.live)),
    renderedQuadsMax: Math.max(...frames.map((f) => f.rendered)),
    metrics: await page.evaluate(() => window.__fxza.metrics()),
  };
  result.enemyRenderedCount = await page.evaluate(() => window.__fxza.enemyRendered());
  result.drawCalls = await page.evaluate(() => window.__fxza.renderInfo());

  // Kontaktbögen: je 6 CROPS (Volllösung 300×300 um das Effekt-Zentrum) 3×2 —
  // Identität ohne Beschriftung erkennbar (Dom-Regel 02:00Z).
  for (const which of ["waffen", "evo"]) {
    const ids = allIds.filter((k) => (which === "evo") === result.plans[k].evolution);
    const CS = 300;
    const sheet = await page.evaluate(async (cfg) => {
      const c = document.createElement("canvas");
      c.width = cfg.cs * 3; c.height = cfg.cs * 2;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < cfg.ids.length; i++) {
        const img = await (new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = cfg.stills[cfg.ids[i]]; }));
        const st = cfg.centers[cfg.ids[i]];
        const sx = Math.max(0, Math.min(1280 - cfg.cs, st.center.sx - cfg.cs / 2));
        const sy = Math.max(0, Math.min(720 - cfg.cs, st.center.sy - cfg.cs / 2));
        ctx.drawImage(img, sx, sy, cfg.cs, cfg.cs, (i % 3) * cfg.cs, Math.floor(i / 3) * cfg.cs, cfg.cs, cfg.cs);
      }
      return c.toDataURL("image/png");
    }, { cs: CS, ids, stills, centers: result.effects });
    saveDataUrl(sheet, join(OUT, `sheet-${TAG}-${which}.png`));
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) Tore ------------------------------------------------------------------ */

if (result.steady) {
  const atlas = result.sprites?.atlas;
  result.gates = {
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { pass: result.errors.length === 0, value: result.errors.length },
    texFilter: {
      // THREE.NearestFilter = 1003, LinearFilter = 1006. Der Lauf muss den im
      // Probe-Kontext angeforderten Filter WIRKLICH geladen haben.
      pass: Boolean(result.texFilters)
        && result.texFilters.mag === (FILTER === "linear" ? 1006 : 1003)
        && result.texFilters.min === 1006,
      value: { mode: FILTER, actual: result.texFilters },
      note: "minFilter bleibt Linear in BEIDEN Modi (kein Minification-Shimmer)",
    },
    spriteAtlasReady: {
      pass: Boolean(atlas?.ready) && atlas.loaded === atlas.total,
      value: atlas,
      note: "Sprite-Pfad aktiv (kein prozeduraler Fallback = kein Platzhalter-Look)",
    },
    spritesBound: {
      pass: (result.allIds ?? []).every((id) => Boolean(result.plans[id]?.sprite)),
      value: Object.fromEntries((result.allIds ?? []).map((id) => [id, result.plans[id]?.sprite?.base ?? null])),
      note: "12/12 Signaturen mit gebundenem Sprite-Set",
    },
    enemyCrowd: {
      pass: (result.enemyRenderedCount ?? 0) >= 10,
      value: result.enemyRenderedCount ?? 0,
      limit: 10,
      note: "Spielgeschehen: >= 10 Gegner gerendert (m25: 300)",
    },
    enemySheetsBound: {
      pass: Boolean(result.enemySheets?.sheetsReady),
      value: result.enemySheets,
      note: "Gegner-Sheets gebunden (keine Mock-Blöcke im Spielgeschehen-Beleg, AD-K2-Befund)",
    },
    fxJsP95: { value: result.steady.fxJsP95Ms, limit: 0.5, pass: result.steady.fxJsP95Ms <= 0.5 },
    nearWhiteGroups: {
      waffen: result.groups.waffen?.nearWhitePct ?? null,
      evo: result.groups.evo?.nearWhitePct ?? null,
      limit: 4.16,
      pass: (result.groups.waffen?.nearWhitePct ?? 100) <= 4.16 && (result.groups.evo?.nearWhitePct ?? 100) <= 4.16,
      note: "v1-Hebel: r>=235 & g>=150 & b>=150",
    },
    capsUnchanged: {
      value: result.fxConstants?.FX_CAP_DEFAULT,
      pass: JSON.stringify(result.fxConstants?.FX_CAP_DEFAULT) === JSON.stringify({ quads: 64, rings: 12 }),
      note: "FX_CAP_DEFAULT/LOD unverändert (Pins tests/render3d-fx-cap.test.ts)",
    },
  };
  result.pass = Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, `fx-nearest-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

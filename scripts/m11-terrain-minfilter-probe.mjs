/**
 * m11-terrain-minfilter-probe.mjs — Lane m11-render3d-terrain-minfilter (K1/K4).
 *
 * Karte #15987 (Folge aus m11-proto-atlas-512): Boden-Sampler soll beim
 * Verkleinern ruhiger werden (lineares Minifizieren + Anisotropie), waehrend
 * magFilter Nearest den Pixel-Look im Nahband haelt.
 *
 * SCOPE (ehrlich): Gemessen wird der TerrainRing aus src/render3d/terrain.ts —
 * der EINZIGE Konsument der dort gebauten Boden-Textur (`makeGroundTexture`).
 * Der Live-Entry (main.ts) rendert den Boden ueber worldfield.ts; dort liegt
 * derselbe Hebel (anisotropy fehlt), worldfield.ts ist in dieser Lane aber
 * tabu. Der Live-Pfad ist deshalb NICHT Gegenstand dieser Messung (siehe
 * docs/lanes/m11-render3d-terrain-minfilter.md, Abschnitt Scope).
 *
 * WAS:
 *  - TerrainRing standalone (kein main.ts-Boot; Route-Interception wie
 *    m11-groundtex-struktur-probe.mjs), 1280x720, preserveDrawingBuffer.
 *  - `ring.setDebugBasic()`: reiner Textur-Sampler (kein Toon/Licht), damit
 *    der Diff ausschliesslich die Sampler-Reaktion zeigt.
 *  - Wasser/Schilf im Masken-Pass ausgeblendet -> "nur Bodenpixel".
 *  - 2 feste Posen (Anker 48,48): `game` (ZIELSZENE_CAM_GAME = CAM_SETUP.game:
 *    dist 25 / tilt 50 / fov 25 / lift 0,6) und `overview` (dist 70 / tilt 60 /
 *    fov 40 — bewusst eigene Uebersichtspose: die main-CAM_SETUP.overview
 *    laesst die Ring-Kante als Void im oberen Drittel, dort liegen dann keine
 *    Bodenpixel).
 *  - Je Pose 2 Frames: A und B unterscheiden sich NUR durch einen 1-Pixel-
 *    Kamera-Mikroschritt (Yaw 2*tan(fov/2)/H). Begruendung: zwei Frames eines
 *    statischen Samplers sind sonst bitgleich; Flimmern ist die Reaktion des
 *    Samplers auf Frame-zu-Frame-Bewegung (Atem/Bob). Sim-Zeit ist eingefroren
 *    (keine Objekte, kein Post-Grain) — es bewegt sich nichts ausser dem
 *    Mikroschritt.
 *
 * METRIK je Pose und Band (Fernband y < 35 % Bildhoehe, Nahband y > 65 %):
 *   meanAbs   mittlere |RGB-Differenz| (0..255) ueber Bodenpixel
 *   flickerPx Pixel mit max(|dR|,|dG|,|dB|) > 12 ("flimmernd")
 *   flickerPct flickerPx / Bodenpixel im Band * 100
 * Zusaetzlich im JSON: Sampler-Werte der gemessenen Texturen (mag/min/
 * anisotropy/generateMipmaps), Texturspeicher (Mipmaps x4/3), maxAnisotropy.
 *
 * GATE (VOR der Messung festgelegt, Briefing K4):
 *   farFlickerRatio <= 0.75  (Flimmerpixel Fernband mind. -25 %)
 *   farMeanRatio    <= 1.00  (mittlere Fernband-Differenz sinkt)
 *   nearMeanRatio   <= 1.10  (Nahband-Kontrolle max. +10 %)
 *   texMemRatio     <= 1.40  (Mipmaps/Sampler max. +40 %)
 *   adMin              4/5   (art-director, Nahband-Pixel-Look + Fernband-Ruhe)
 *   errors             0     (keine JS-/Console-Fehler), Renderer != SwiftShader
 *
 * KEINE FPS-/Echtzeitmessung -> ohne flock.
 * Aufruf:
 *   node scripts/m11-terrain-minfilter-probe.mjs --tag vorher
 *   node scripts/m11-terrain-minfilter-probe.mjs --tag nachher [--ref dbg]
 * (--ref wählt den Referenz-JSON für die Gates; `dbg` = Kontrolllauf mit dem in
 *  #15987 genannten NearestMipmapLinear-Zustand, `vorher` = Ist-Stand K1.)
 * Belege (kein Deliverable): ~/games/.evidence/m11-render3d-terrain-minfilter/
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = String(arg("tag", "vorher"));
/** Referenz-Lauf für den Gate-Vergleich (Default `vorher`; für den Kartenstand
 *  aus #15987: `--ref dbg` = Kontrolllauf mit NearestMipmapLinear). */
const REF = String(arg("ref", "vorher"));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-terrain-minfilter")));
const VW = 1280;
const VH = 720;
const ANCHOR = { x: 48, z: 48 };
const FAR_FRAC = 0.35;
const NEAR_FRAC = 0.65;
const FLICKER_THRESHOLD = 12;

/** Akzeptanzgrenzen — VOR der Messung gepinnt (Briefing K4). */
const GATE = { farFlickerRatio: 0.75, farMeanRatio: 1.0, nearMeanRatio: 1.1, texMemRatio: 1.4, adMin: 4 };

const result = {
  script: "scripts/m11-terrain-minfilter-probe.mjs",
  card: "#15987",
  lane: "m11-render3d-terrain-minfilter",
  tag: TAG,
  refTag: REF,
  at: new Date().toISOString(),
  scope: "TerrainRing (src/render3d/terrain.ts) standalone, reiner Textur-Sampler (setDebugBasic), Wasser im Masken-Pass aus",
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}` },
  anchor: ANCHOR,
  poses: [
    { name: "game", dist: 25, tiltDeg: 50, fov: 25, lift: 0.6, source: "ZIELSZENE_CAM_GAME = CAM_SETUP.game" },
    { name: "overview", dist: 70, tiltDeg: 60, fov: 40, lift: 0, source: "eigene feste Uebersicht (Ring-Abdeckung, s. Header)" },
  ],
  microStep: "1 Bildpixel Yaw (2*tan(fov/2)/H); Sim-Zeit eingefroren, keine Objekte",
  bands: { far: `y < ${FAR_FRAC * 100}%`, near: `y > ${NEAR_FRAC * 100}%`, groundMask: "Masken-Pass ohne Wasser/Schilf" },
  flickerThreshold: FLICKER_THRESHOLD,
  gate: GATE,
  rendererString: null,
  rendererValid: false,
  maxAnisotropy: null,
  sampler: null,
  texMemMiB: null,
  posesResult: {},
  compare: null,
  errors: [],
  pass: false,
};

const PORT = 6890 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;

/** In-Page-Szene + Metrik. Wird als main.ts-Ersatz ausgeliefert. */
const BODY = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { TerrainRing, terrainHeight } from "${BASE}/src/render3d/terrain";

const VW = ${VW}, VH = ${VH};
const ANCHOR = { x: ${ANCHOR.x}, z: ${ANCHOR.z} };
const POSES = ${JSON.stringify(result.poses.map((p) => ({ name: p.name, dist: p.dist, tiltDeg: p.tiltDeg, fov: p.fov, lift: p.lift })))};
const FAR_Y = Math.floor(VH * ${FAR_FRAC});
const NEAR_Y = Math.floor(VH * ${NEAR_FRAC});
const FLICKER = ${FLICKER_THRESHOLD};

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(VW, VH, false);
renderer.setPixelRatio(1);
{ const gl = renderer.getContext(); gl.disable(gl.DITHER); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, VW / VH, 0.5, 300);
const ring = new TerrainRing();
scene.add(ring.group);
ring.update(ANCHOR.x, ANCHOR.z);
ring.setDebugBasic(); // reiner Sampler: kein Toon/Licht im Diff

const waterMeshes = [];
if (ring.water) {
  waterMeshes.push(ring.water.mesh);
  if (ring.water.reedMesh) waterMeshes.push(ring.water.reedMesh);
}

const groundY = terrainHeight(ANCHOR.x, ANCHOR.z);
function setCam(p) {
  const tilt = (p.tiltDeg * Math.PI) / 180;
  const cx = ANCHOR.x, cz = ANCHOR.z;
  camera.fov = p.fov;
  camera.position.set(cx, groundY + Math.sin(tilt) * p.dist, cz - Math.cos(tilt) * p.dist);
  camera.updateProjectionMatrix();
  camera.lookAt(cx, groundY + (p.lift ?? 0), cz);
  camera.updateMatrixWorld(true);
}

function frames(n) {
  return new Promise((res) => {
    let i = 0;
    const step = () => (++i >= n ? res() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });
}

function pngData() {
  return canvas.toDataURL("image/png");
}

async function decode(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return { data: ctx.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
}

/** Masken-Pass: Wasser/Schilf aus, weisses Override-Material -> Boden = weiss. */
function groundMask() {
  const hidden = waterMeshes.map((m) => [m, m.visible]);
  for (const m of waterMeshes) m.visible = false;
  const prev = scene.overrideMaterial;
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(scene, camera);
  const url = pngData();
  scene.overrideMaterial = prev;
  for (const [m, v] of hidden) m.visible = v;
  return url;
}

function bandStats(a, b, mask, y0, y1) {
  const { w, h } = a;
  let n = 0, sum = 0, flick = 0, maxd = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (mask.data[i] < 128 || mask.data[i + 3] < 128) continue; // nur Bodenpixel
      const dr = Math.abs(a.data[i] - b.data[i]);
      const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
      const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
      const d = (dr + dg + db) / 3;
      n++;
      sum += d;
      const m = Math.max(dr, dg, db);
      if (m > FLICKER) flick++;
      if (m > maxd) maxd = m;
    }
  }
  return {
    groundPx: n,
    groundPct: +((n / ((y1 - y0) * w)) * 100).toFixed(2),
    meanAbs: n ? +(sum / n).toFixed(3) : null,
    flickerPx: flick,
    flickerPct: n ? +((flick / n) * 100).toFixed(3) : null,
    maxDelta: maxd,
  };
}

function samplerInfo() {
  const seen = new Set();
  const maps = [];
  let totalBytes = 0;
  for (const mesh of ring.group.children) {
    const mat = mesh.material;
    const map = mat && mat.map;
    if (!map || seen.has(map) || !map.image) continue;
    seen.add(map);
    const w = map.image.width, h = map.image.height;
    const bytes = w * h * 4 * (map.generateMipmaps ? 4 / 3 : 1);
    totalBytes += bytes;
    maps.push({
      size: [w, h],
      minFilter: map.minFilter,
      magFilter: map.magFilter,
      anisotropy: map.anisotropy,
      generateMipmaps: map.generateMipmaps,
      bytes: Math.round(bytes),
    });
  }
  return {
    maps,
    texMemMiB: +(totalBytes / (1024 * 1024)).toFixed(3),
    constants: { NearestFilter: THREE.NearestFilter, LinearMipmapLinearFilter: THREE.LinearMipmapLinearFilter },
  };
}

window.__probe = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  maxAnisotropy: () => renderer.capabilities.getMaxAnisotropy(),
  sampler: () => samplerInfo(),
  async shot(index) {
    const p = POSES[index];
    setCam(p);
    await frames(2);
    renderer.render(scene, camera);
    const urlA = pngData();
    const px = (2 * Math.tan((p.fov * Math.PI) / 360)) / VH; // 1 Bildpixel Yaw
    camera.rotateY(px);
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    const urlB = pngData();
    camera.rotateY(-px);
    const maskUrl = groundMask();
    const [a, b, mask] = await Promise.all([decode(urlA), decode(urlB), decode(maskUrl)]);
    const stats = {
      far: bandStats(a, b, mask, 0, FAR_Y),
      near: bandStats(a, b, mask, NEAR_Y, VH),
      all: bandStats(a, b, mask, 0, VH),
    };
    return { urlA, stats };
  },
};
`;

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const viteBin = existsSync(join(REPO, "node_modules/vite/bin/vite.js"));
if (!viteBin) {
  console.error("FEHLER: node_modules/vite fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const vite = spawn(process.execPath, [join(REPO, "node_modules/vite/bin/vite.js"), "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: REPO,
  stdio: ["ignore", "ignore", "inherit"],
});

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("dev server nicht bereit");
}

function saveDataUrl(url, path) {
  writeFileSync(path, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
}

try {
  await waitReady();
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: BODY }),
  );
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${BASE}/src/render3d/index.html?terrain-minfilter=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__probe), null, { timeout: 30000 });

  result.rendererString = await page.evaluate(() => window.__probe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.maxAnisotropy = await page.evaluate(() => window.__probe.maxAnisotropy());
  result.sampler = await page.evaluate(() => window.__probe.sampler());
  result.texMemMiB = result.sampler.texMemMiB;

  for (let i = 0; i < result.poses.length; i++) {
    const shot = await page.evaluate((idx) => window.__probe.shot(idx), i);
    const name = result.poses[i].name;
    const p = join(OUT, `minfilter-${TAG}-${name}.png`);
    saveDataUrl(shot.urlA, p);
    result.posesResult[name] = { ...shot.stats, png: p };
    if (shot.stats.far.groundPct < 5) {
      result.errors.push(`${name}: nur ${shot.stats.far.groundPct}% Bodenpixel im Fernband (Maske/Pose prüfen)`);
    }
  }
  await browser.close();
} catch (err) {
  result.errors.push(String(err));
} finally {
  vite.kill("SIGTERM");
}

// ---------- Vergleich + Gate (nachher gegen vorher) -------------------------

if (TAG !== "vorher") {
  const beforePath = join(OUT, `minfilter-${REF}.json`);
  try {
    const before = JSON.parse(readFileSync(beforePath, "utf8"));
    const cmp = {};
    for (const pose of result.poses) {
      const b = before.posesResult?.[pose.name];
      const a = result.posesResult[pose.name];
      if (!b || !a) continue;
      cmp[pose.name] = {
        farFlickerRatio: +(a.far.flickerPct / b.far.flickerPct).toFixed(3),
        farMeanRatio: +(a.far.meanAbs / b.far.meanAbs).toFixed(3),
        nearMeanRatio: +(a.near.meanAbs / b.near.meanAbs).toFixed(3),
        nearFlickerRatio: +(a.near.flickerPct / b.near.flickerPct).toFixed(3),
        before: { far: b.far, near: b.near },
        after: { far: a.far, near: a.near },
      };
    }
    const texMemRatio = +(result.texMemMiB / before.texMemMiB).toFixed(3);
    const gates = {};
    const poseGateList = [];
    for (const [name, c] of Object.entries(cmp)) {
      const g = {
        farFlicker: c.farFlickerRatio <= GATE.farFlickerRatio,
        farMean: c.farMeanRatio <= GATE.farMeanRatio,
        nearMean: c.nearMeanRatio <= GATE.nearMeanRatio,
      };
      gates[name] = g;
      poseGateList.push(g);
    }
    gates.textureMemory = texMemRatio <= GATE.texMemRatio;
    result.compare = { refTag: REF, texMemRatio, poses: cmp, gates, adMin: GATE.adMin };
    result.pass =
      result.errors.length === 0 &&
      result.rendererValid &&
      gates.textureMemory &&
      poseGateList.length > 0 &&
      poseGateList.every((g) => g.farFlicker && g.farMean && g.nearMean);
  } catch (err) {
    result.errors.push(`Vergleich gegen ${REF} fehlt: ${String(err)}`);
  }
} else {
  result.pass = result.errors.length === 0 && result.rendererValid;
}

const outJson = join(OUT, `minfilter-${TAG}.json`);
writeFileSync(outJson, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  pass: result.pass,
  renderer: result.rendererString,
  maxAnisotropy: result.maxAnisotropy,
  sampler: result.sampler,
  poses: result.posesResult,
  compare: result.compare,
  errors: result.errors,
  json: outJson,
}, null, 2));
process.exit(result.pass ? 0 : 1);

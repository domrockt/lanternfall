/**
 * scripts/m11-water-glint-probe.mjs — Lane m11-render3d-water-glint.
 *
 * Beleg: Restlücke 1 aus docs/lanes/m11-render3d-water-zielbild.md — der
 * Mondpfad liest sich im Nahbild als Platten-/Keil-Anordnung (toon-quantisierte
 * Terme + streifender Kamerawinkel). Ziel: weicher, aber HELLER Glint nahe der
 * Glanzmitte (ZIELBILD: Glint-luma bis ~197, Patches 44–57 px) plus sehr
 * dezentem Schimmer. Rendert den TerrainRing mit der WaterSurface
 * (src/render3d/water.ts) headless über die echte 3D-Pipeline (Licht/Nebel aus
 * dem LightsRig, NUR gelesen) und misst BILDMESSUNG im Pfadkorridor:
 *  - Glint-Luma: Maximum + Mittel im Korridor (Zielband bis ~197/255 ≈ 0.77)
 *  - Patch-Größenverteilung: Zusammenhangskomponenten heller Pixel
 *    (ZIELBILD: Patch-Breite 44–57 px)
 *  - Platten-/Kanten-Score: Luma-Sprung-Kanten (|ΔLum| > 0.12) je 1000
 *    Korridor-Pixel — Hart-Toon-Platten erzeugen viele Kanten
 *  - Wasser-Bänder (deep/deepNear/mid/shore) wie m11-water-zielbild-Probe —
 *    deep meanLum Korridor 0.087–0.10 muss unverschlechtert bleiben
 *
 * Tags:  --tag=before (IST) | --tag=after (Fix) — gleicher Seed/Kamera/Zeit.
 * Phase: --phase=night|dawn (dawn → setDayNight, daynight-Kopplung geprüft).
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-water-glint-probe.mjs --tag=before
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-glint/<tag>-probe.json
 *           …/<tag>-shore.png, …/<tag>-overview.png
 * Abnahme-Bilder (git, nur K4): shots/abnahme/m11-water-glint-*.png
 */
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) return argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "before");
const PHASE = arg("phase", "night"); // night | dawn
const SIM_SECONDS = PHASE === "dawn" ? 1800 : 300;
const OUT = resolve(
  arg("out", resolve(homedir(), `games/.evidence/m11-render3d-water-glint`)),
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich). */
const T = 7.25;

/** Patch-Schwelle (Luminanz): ZIELBILD-Glint bis ~197/255 ≈ 0.77. */
const PATCH_THR = 0.7;
/** Kanten-Schwelle (Luma-Sprung) für den Platten-/Kanten-Score. */
const EDGE_THR = 0.12;

const result = {
  script: "scripts/m11-water-glint-probe.mjs",
  tag: TAG,
  phase: PHASE,
  at: new Date().toISOString(),
  stage: `Mondpfad-Glint (tag=${TAG}, phase=${PHASE})`,
  thresholds: { patchThr: PATCH_THR, edgeThr: EDGE_THR },
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
  glint: null,
  determinism: null,
  shots: {},
  pass: false,
};

if (!existsSync("src/render3d/water.ts")) {
  console.error("FEHLER: src/render3d/water.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Probe-Seite (Inline-Modul, von Vite transformiert) ----------------

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";
import {
  MOON_PATH_WIDTH_NEAR_M, MOON_PATH_WIDTH_TAPER_M,
  MOON_PATH_RISE_M, MOON_PATH_RISE_LEN_M, MOON_PATH_FADE_M,
} from "/src/render3d/water.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, ${VW} / ${VH}, 0.5, 400);

// Licht/Nebel aus dem ECHTEN LightsRig (nur Konsum).
const lights = new LightsRig(scene);
lights.update(48, 48, ${T});
scene.fog = new THREE.Fog(0x17202e, 30, 200);

// TerrainRing mit WaterSurface: 3×3 Chunks um (48, 48) → Welt [0, 96)².
const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;

const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

// Echte Wasser-Maske (identischer Aufruf wie TerrainRing.updateWater, terrain.ts).
const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);

// Ufer-Punkt mit Wasser im WESTEN (Kamera auf Land im Osten, Blick über das
// Wasser Richtung Mond NW — wie die Mondpfad-/Zielbild-Probe, Vorher/Nachher
// und Lane-übergreifend vergleichbar).
function findShore() {
  for (let r = 18; r < 48; r++) {
    for (let a = 0; a < 24; a++) {
      const x = 48 + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = 48 + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ring.cellAt(x, z) === 2 /* CELL_WATER */ && ring.walkableAt(x + 1.5, z)) {
        return { x, z };
      }
    }
  }
  return { x: 48, z: 48 };
}
const shore = findShore();
const camRight = new THREE.Vector3();

function setCam(name) {
  if (name === "overview") {
    camera.position.set(48, 72, 152);
    camera.lookAt(48, 0, 48);
  } else {
    const h = terrainHeight(shore.x + 9, shore.z + 4);
    camera.position.set(shore.x + 10, h + 5, shore.z + 4);
    camera.lookAt(shore.x - 2, 0, shore.z - 1);
  }
  camera.updateProjectionMatrix();
}
setCam("shore");

function frameAt(t) {
  // Staging wie Mondpfad-Probe: Laterne hinter der Kamera (überstrahlt nicht).
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

const png1 = frameAt(${T});
const png2 = frameAt(${T});

// ---------- Bildmessung: Maske → Screen-Pixel-Samples -------------------------
const sample2d = document.createElement("canvas");
sample2d.width = ${VW}; sample2d.height = ${VH};
const sctx = sample2d.getContext("2d", { willReadFrequently: true });

function measureWater() {
  // Direkt vom WebGL-Canvas zeichnen (gleicher JS-Turn nach render → Buffer
  // noch gültig, kein preserveDrawingBuffer nötig).
  sctx.drawImage(canvas, 0, 0);
  const px = sctx.getImageData(0, 0, ${VW}, ${VH}).data;
  const v = new THREE.Vector3();
  const bands = {
    deep:   { n: 0, r: 0, g: 0, b: 0, lum: 0 },
    deepNear: { n: 0, r: 0, g: 0, b: 0, lum: 0 },
    mid:    { n: 0, r: 0, g: 0, b: 0, lum: 0 },
    shore:  { n: 0, r: 0, g: 0, b: 0, lum: 0 },
  };
  let waterN = 0, brightN = 0;
  const BRIGHT_THR = 0.55; // Rim-Proxy wie Zielbild-Probe

  // Pfadkorridor (JS-Spiegel zum Shader, Konstanten importiert): Glanzmitte,
  // lateraler Gauss (weich, NICHT quantisiert — der Korridor soll das Mess-
  // Fenster sein, nicht der Toon-Schnitt), längs um die Glanzmitte ±2.5 sig.
  const moonDir = lights.moon.position.clone().sub(lights.moon.target.position).normalize();
  const camPos = camera.position;
  const azLen = Math.hypot(moonDir.x, moonDir.z) || 1e-5;
  const azx = moonDir.x / azLen, azz = moonDir.z / azLen;
  const tC = (camPos.y / Math.max(moonDir.y, 0.05)) * azLen;
  const sig = Math.max(tC * 0.45, 2.0);

  // Region-Pixel (Screen-Space) für Glint-/Patch-/Kanten-Messung.
  const region = new Map(); // sy*VW+sx → lum
  const core = new Map(); // Glanzmitte-Subset (dc ±1.5 sig)
  let regionN = 0, coreN = 0, edgeN = 0;

  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] !== 1) continue;
      const d = mask.shoreDistance[i];
      const wx = mask.originX + cx + 0.5;
      const wz = mask.originY + cy + 0.5;
      const camDist = Math.hypot(wx - camPos.x, wz - camPos.z);
      v.set(wx, 0.05, wz).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
      const o = (sy * ${VW} + sx) * 4;
      const r = px[o] / 255, g = px[o + 1] / 255, b = px[o + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const band = d <= -2.5 ? bands.deep : d <= -0.75 ? bands.mid : bands.shore;
      band.n++; band.r += r; band.g += g; band.b += b; band.lum += lum;
      if (d <= -2.5 && camDist <= 40) {
        const bn = bands.deepNear;
        bn.n++; bn.r += r; bn.g += g; bn.b += b; bn.lum += lum;
      }
      waterN++;
      if (lum > BRIGHT_THR) brightN++;
    }
  }

  // ---------- Glint-Messung: dichte Screen-Space-Abtastung ------------------
  // Pro Screen-Pixel ein Ray auf die Wasserebene (y = 0): im streifenden
  // Kamerawinkel projiziert 1 Masken-Zelle ≈ 24 Screen-Pixel — Cell-Sampling
  // wäre zu grob für Patch-/Kanten-Messung. Wasserpixel = Maske am Treffer-
  // Punkt, Korridor wie im Shader (weich, ohne Toon-Quantisierung).
  const unproj = new THREE.Vector3();
  for (let sy = 0; sy < ${VH}; sy++) {
    for (let sx = 0; sx < ${VW}; sx++) {
      unproj.set(((sx + 0.5) / ${VW}) * 2 - 1, 1 - ((sy + 0.5) / ${VH}) * 2, 0.5).unproject(camera);
      const dir = unproj.sub(camPos).normalize();
      if (dir.y >= -1e-4) continue; // Ray geht nicht auf die Ebene
      const tHit = -camPos.y / dir.y;
      const wx = camPos.x + tHit * dir.x;
      const wz = camPos.z + tHit * dir.z;
      const cx = Math.floor(wx - mask.originX);
      const cy = Math.floor(wz - mask.originY);
      if (cx < 0 || cy < 0 || cx >= mask.width || cy >= mask.height) continue;
      if (mask.water[cy * mask.width + cx] !== 1) continue;
      const dx = wx - camPos.x, dz = wz - camPos.z;
      const pDist = Math.hypot(dx, dz) + 1e-4;
      const pAlong = dx * azx + dz * azz;
      const pLat = Math.abs(dx * azz - dz * azx);
      // Gepinnte Konstanten aus src/render3d/water.ts (MOON_PATH_WIDTH_NEAR_M
      // 1.6, MOON_PATH_WIDTH_TAPER_M -0.028, MOON_PATH_RISE_M 1.5,
      // MOON_PATH_RISE_LEN_M 3) — Template-Interpolation läuft im Node-Kontext.
      const width = Math.max(0.4, 1.6 + -0.028 * pDist);
      const latK = Math.exp(-(pLat * pLat) / (width * width));
      const dc = (pAlong - tC) / sig;
      const rise = Math.min(1, Math.max(0, (pAlong - 1.5) / 3.0));
      // Korridor: lateral um die Pfadachse, hinter dem Anlauf, bis 70 m —
      // die Platten ziehen sich weit hinten ins Bild, deshalb KEIN enges
      // dc-Fenster. Glanzmitte (dc ±1.5 sig) separat als glintCore.
      if (!(latK >= 0.05 && rise > 0.15 && pDist <= 70 && pAlong > 0)) continue;
      const o = (sy * ${VW} + sx) * 4;
      const lum = 0.2126 * px[o] / 255 + 0.7152 * px[o + 1] / 255 + 0.0722 * px[o + 2] / 255;
      const key = sy * ${VW} + sx;
      region.set(key, lum);
      regionN++;
      if (dc >= -1.5 && dc <= 1.5) { core.set(key, lum); coreN++; }
    }
  }

  // Kanten-Score: |ΔLum| > ${EDGE_THR} zu rechter/unterer Nachbar-Pixel im Korridor.
  for (const [key, lum] of region) {
    const right = region.get(key + 1);
    if (right !== undefined && Math.abs(right - lum) > ${EDGE_THR.toFixed(2)}) edgeN++;
    const down = region.get(key + ${VW});
    if (down !== undefined && Math.abs(down - lum) > ${EDGE_THR.toFixed(2)}) edgeN++;
  }

  // Patch-Analyse: Zusammenhangskomponenten heller Pixel (lum >= ${PATCH_THR})
  // im Korridor, 4-Nachbarschaft, BFS. Größen + horizontale Bounding-Box-
  // Breiten der Patches ≥ 4 px.
  const bright = new Map();
  for (const [key, lum] of region) if (lum >= ${PATCH_THR.toFixed(2)}) bright.set(key, lum);
  const seen = new Set();
  const sizes = [];
  const widths = [];
  for (const key of bright.keys()) {
    if (seen.has(key)) continue;
    const stack = [key];
    seen.add(key);
    let n = 0, minX = ${VW}, maxX = -1;
    while (stack.length) {
      const k = stack.pop();
      const x = k % ${VW};
      n++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      for (const nk of [k - 1, k + 1, k - ${VW}, k + ${VW}]) {
        if (bright.has(nk) && !seen.has(nk)) { seen.add(nk); stack.push(nk); }
      }
    }
    sizes.push(n);
    if (n >= 4) widths.push(maxX - minX + 1);
  }
  sizes.sort((a, b) => a - b);
  widths.sort((a, b) => a - b);
  const med = (arr) => (arr.length ? arr[Math.floor(arr.length / 2)] : null);
  const maxLum = Math.max(...region.values());
  const coreMaxLum = core.size ? Math.max(...core.values()) : null;
  const coreMeanLum = core.size ? [...core.values()].reduce((a, b) => a + b, 0) / core.size : null;

  const avg = (x) => x.n ? { n: x.n, rgb: [x.r / x.n, x.g / x.n, x.b / x.n].map((c) => Math.round(c * 255)), meanLum: x.lum / x.n } : { n: 0 };
  return {
    waterCells: mask.width * mask.height,
    deep: avg(bands.deep),
    deepNear: avg(bands.deepNear),
    mid: avg(bands.mid),
    shoreBand: avg(bands.shore),
    brightThr: BRIGHT_THR,
    brightFrac: waterN ? brightN / waterN : null,
    glint: {
      corridorPixels: regionN,
      lumaMax: regionN ? maxLum : null,
      lumaMax255: regionN ? Math.round(maxLum * 255) : null,
      lumaMean: regionN ? [...region.values()].reduce((a, b) => a + b, 0) / regionN : null,
      glintCore: {
        pixels: coreN,
        lumaMax255: coreMaxLum != null ? Math.round(coreMaxLum * 255) : null,
        lumaMean: coreMeanLum,
      },
      patchThr: ${PATCH_THR.toFixed(2)},
      patchCount: sizes.length,
      patchSizes: sizes,
      patchSizeMax: sizes.length ? sizes[sizes.length - 1] : 0,
      patchSizeMedian: med(sizes),
      patchWidths: widths,
      patchWidthMedian: med(widths),
      edgeScorePer1000: regionN ? (edgeN / regionN) * 1000 : null,
      edgeCount: edgeN,
    },
  };
}
const waterMeasure = measureWater();

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  shore,
  setCam,
  camPos: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
  renderOnce: (t) => frameAt(t ?? ${T}),
  png1, png2,
  waterMeasure,
};

window.__probeReady = true;
</script>
</body></html>`;

// ---------- Vite-Dev-Server (Middleware) + statischer HTTP-Host ---------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/__probe")) {
    viteServer
      .transformIndexHtml("/__probe", PAGE)
      .then((html) => {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      })
      .catch((e) => {
        res.statusCode = 500;
        res.end(String(e));
      });
    return;
  }
  viteServer.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end();
  });
});

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  result.water = {
    shore: await page.evaluate(() => window.__probe.shore),
    measure: await page.evaluate(() => window.__probe.waterMeasure),
  };
  result.glint = result.water.measure.glint;
  result.determinism = {
    method: `2× frameAt(${T}) in-page, toDataURL bitgleich`,
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };

  for (const cam of ["shore", "overview"]) {
    await page.evaluate((name) => window.__probe.setCam(name), cam);
    const shot = await page.evaluate((name) => ({
      pos: window.__probe.camPos(),
      png: window.__probe.renderOnce(),
    }), cam);
    const p = resolve(OUT, `${TAG}-${cam}.png`);
    writeFileSync(p, Buffer.from(shot.png.split(",")[1], "base64"));
    result.shots[cam] = { pos: shot.pos, file: p };
    result.shotFiles[cam] = p;
  }

  const info = await page.evaluate(() => window.__probe.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

result.pass =
  result.errors.length === 0 &&
  result.rendererValid &&
  result.determinism?.identical === true &&
  Boolean(result.water?.shore) &&
  Boolean(result.glint?.corridorPixels);

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

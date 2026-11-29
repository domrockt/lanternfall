/**
 * scripts/m11-water-zielbild-probe.mjs — Lane m11-render3d-water-zielbild.
 *
 * Beleg: ZIELBILD-Punkt 5 (Dom 09:45Z, verbindlich) — „Wasser: dunkle Teiche
 * mit heller Uferkante und Spiegelung.“ Rendert den TerrainRing mit der
 * WaterSurface (src/render3d/water.ts) headless über die echte 3D-Pipeline
 * (Licht/Nebel aus dem LightsRig, NUR gelesen) und misst BILDMESSUNG:
 *  - Wasser-Region aus der echten Wasser-Maske projiziert (Zellen → Screen,
 *    Pixel-Samples): Mittelhelligkeit/Farbe je Tiefen-Band (tief / mittel /
 *    Uferband) + Anteil heller Pixel (> 0.72 Luminanz, Uferkanten-Proxy).
 *  - ZIELBILD-Referenz (Wissen/zielbild/ZIELBILD.png) über ImageMagick:
 *    Teich-Innenraum (Mittel) + Teich-Box (Anteil heller Rim-Pixel).
 *
 * Tags:  --tag=before (IST) | --tag=after (Fix) — gleicher Seed/Kamera/Zeit.
 * Phase: --phase=night|dawn (dawn → setDayNight, Tageszeit-Kopplung des
 *        Mondpfad-Jobs).
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-water-zielbild-probe.mjs --tag=before
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-zielbild/<tag>-probe.json
 *           …/<tag>-overview.png, …/<tag>-shore.png
 * Abnahme-Bilder (git, nur K5): shots/abnahme/m11-water-zielbild-*.png
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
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
  arg("out", resolve(homedir(), `games/.evidence/m11-render3d-water-zielbild`)),
);
const ZIELBILD = resolve(
  homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png",
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit (Determinismus: 2× bitgleich). */
const T = 7.25;

const result = {
  script: "scripts/m11-water-zielbild-probe.mjs",
  tag: TAG,
  phase: PHASE,
  at: new Date().toISOString(),
  stage: `ZIELBILD Wasser (tag=${TAG}, phase=${PHASE})`,
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
  zielbild: null,
  determinism: null,
  shots: {},
  pass: false,
};

if (!existsSync("src/render3d/water.ts")) {
  console.error("FEHLER: src/render3d/water.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- ZIELBILD-Referenzmessung (ImageMagick) -----------------------------
// Teich-Innenraum rechts (dunkle Tiefe, ohne Rim/Pilze) + Teich-Box unten links
// (Rim-Proxy: Anteil heller Pixel > 0.72 Luminanz). Koordinaten gegen die
// 1024×1024-Vorlage visuell verifiziert (Crops in der Lane-Doku referenziert).
function imMean(box) {
  const out = execFileSync(
    "convert", [ZIELBILD, "-crop", box, "-colorspace", "gray", "-format", "%[fx:mean]", "info:"],
    { encoding: "utf8" },
  ).trim();
  return Number(out);
}
function imBrightFrac(box, thrPct) {
  const out = execFileSync(
    "convert", [ZIELBILD, "-crop", box, "-colorspace", "gray", `-threshold`, `${thrPct}%`,
      "-format", "%[fx:mean]", "info:"],
    { encoding: "utf8" },
  ).trim();
  return Number(out);
}
function imMeanRgb(box) {
  const out = execFileSync(
    "convert", [ZIELBILD, "-crop", box, "-resize", "1x1!", "-format", "%[fx:round(255*u.r)] %[fx:round(255*u.g)] %[fx:round(255*u.b)]", "info:"],
    { encoding: "utf8" },
  ).trim();
  return out.split(/\s+/).map(Number);
}
function measureZielbild() {
  if (!existsSync(ZIELBILD)) {
    result.errors.push(`ZIELBILD fehlt: ${ZIELBILD}`);
    return null;
  }
  return {
    file: ZIELBILD,
    pondInterior: { box: "150x150+770+730", meanLum: imMean("150x150+770+730"), rgb: imMeanRgb("150x150+770+730") },
    // Rim-Proxy: heller Ufer-Saal im Teich-Box-Ausschnitt (Threshold 55 % —
    // Rim-Luminanz 0.55–0.7, kalibriert mit Threshold-Sweep 45–70 %).
    pondBoxRim: { box: "300x280+170+740", brightFrac55: imBrightFrac("300x280+170+740", 55) },
  };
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
// Wasser Richtung Mond NW — wie die Mondpfad-Probe, Vorher/Nachher vergleichbar).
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
    deep:       { n: 0, r: 0, g: 0, b: 0, lum: 0 },
    deepNear:   { n: 0, r: 0, g: 0, b: 0, lum: 0 },
    mid:   { n: 0, r: 0, g: 0, b: 0, lum: 0 },
    shore: { n: 0, r: 0, g: 0, b: 0, lum: 0 },
  };
  let waterN = 0, brightN = 0;
  let visibleN = 0;
  const BRIGHT_THR = 0.55; // Rim-Proxy, kalibriert an ZIELBILD (siehe Doku)
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      if (mask.water[i] !== 1) continue;
      const d = mask.shoreDistance[i];
      const wx = mask.originX + cx + 0.5;
      const wz = mask.originY + cy + 0.5;
      const camDist = Math.hypot(wx - camera.position.x, wz - camera.position.z);
      v.set(wx, 0.05, wz).project(camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = Math.floor((v.x * 0.5 + 0.5) * ${VW});
      const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * ${VH});
      if (sx < 1 || sy < 1 || sx >= ${VW - 1} || sy >= ${VH - 1}) continue;
      visibleN++;
      const o = (sy * ${VW} + sx) * 4;
      const r = px[o] / 255, g = px[o + 1] / 255, b = px[o + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const band = d <= -2.5 ? bands.deep : d <= -0.75 ? bands.mid : bands.shore;
      band.n++; band.r += r; band.g += g; band.b += b; band.lum += lum;
      if (d <= -2.5 && camDist <= 40) { // Nahfeld-Tiefe (Vergleich zum ZIELBILD-Teich-Innenraum)
        const bn = bands.deepNear;
        bn.n++; bn.r += r; bn.g += g; bn.b += b; bn.lum += lum;
      }
      waterN++;
      if (lum > BRIGHT_THR) brightN++;
    }
  }
  const avg = (x) => x.n ? { n: x.n, rgb: [x.r / x.n, x.g / x.n, x.b / x.n].map((c) => Math.round(c * 255)), meanLum: x.lum / x.n } : { n: 0 };
  return {
    waterCells: mask.width * mask.height,
    projectedSamples: visibleN,
    deep: avg(bands.deep),
    deepNear: avg(bands.deepNear),
    mid: avg(bands.mid),
    shoreBand: avg(bands.shore),
    brightThr: BRIGHT_THR,
    brightFrac: waterN ? brightN / waterN : null,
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
  reedCount: water.reedCount,
  pathIntensity: water.uPathIntensity ? water.uPathIntensity.value : null,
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
  result.zielbild = measureZielbild();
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
    reedCount: await page.evaluate(() => window.__probe.reedCount),
    pathIntensity: await page.evaluate(() => window.__probe.pathIntensity),
    measure: await page.evaluate(() => window.__probe.waterMeasure),
  };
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
  Boolean(result.zielbild);

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

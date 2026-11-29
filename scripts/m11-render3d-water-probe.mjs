/**
 * scripts/m11-render3d-water-probe.mjs — Lane m11-render3d-water-look (K5).
 *
 * Beleg: Wasser-Sicht-Inszenierung im HD-2D-Renderer (21:50Z-Latte Punkt 4):
 * Uferkante mit Schaum/Schilf, Wellen, Glanz, dunkle Tiefe. Rendert den
 * TerrainRing (src/render3d/terrain.ts) mit der neuen WaterSurface
 * (src/render3d/water.ts) headless über die echte 3D-Pipeline; Licht/Nebel
 * kommen aus dem LightsRig (src/render3d/lights.ts — NUR gelesen/consumiert).
 *
 * Transport wie m11-render3d-worldgen-probe.mjs: Vite-Dev-Server im
 * Middleware-Modus, kein eigener Build-Entry, main.ts unangetastet.
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-render3d-water-probe.mjs
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-look/probe.json
 *           …/probe-overview.png, …/probe-shore.png
 * Abnahme-Bilder (git): shots/abnahme/m11-render3d-water-look-{shore,overview}.png
 */
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-water-look")),
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit für die Screenshots (Determinismus-Beweis: 2× identisch). */
const T = 7.25;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const result = {
  script: "scripts/m11-render3d-water-probe.mjs",
  at: new Date().toISOString(),
  stage: "TerrainRing + WaterSurface (Ufer/Wellen/Schaum/Schilf/Tiefe/Glanz), LightsRig nur konsumiert",
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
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
import { moonDirOf } from "/src/render3d/water.ts";
import { CELL_WATER } from "/src/worldgen/terrain.ts";
import { computeWaterMaskForChunks } from "/src/worldgen/water.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, ${VW} / ${VH}, 0.5, 400);

// Licht/Nebel aus dem ECHTEN LightsRig (nur Konsum — lights.ts unangetastet).
const lights = new LightsRig(scene);
lights.update(48, 48, ${T});
// Probe-Staging: Fog-Distanz an den Übersichts-Kameraabstand anpassen (gleiche
// Kurve wie der Wasser-Shader), damit Übersicht UND Ufer zusammenlesen —
// lights.ts selbst ändert das nichts (Szenen-Property, nur hier).
scene.fog = new THREE.Fog(0x17202e, 30, 200);

// TerrainRing mit WaterSurface: 3×3 Chunks um (48, 48) → Welt [0, 96)².
const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;

// Struktur: Details/Requisiten bewusst NICHT in der Probe (art-director-Korrektur 6
// betrifft die World-/Props-Lanes; Runde-4-Lehrbuch: der DetailLayer brachte
// fremde Riesen-Stängel ins Wasser-Bild, die nicht aus water.ts stammen). Die
// Wasser-Abnahme bleibt auf TerrainRing + WaterSurface + LightsRig beschränkt.

// Nebel-Farbe des Szenen-Fogs (lights.ts: PAL[3] nightMid) ins Wasser durchreichen.
const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);

// Ufer-Punkt mit Wasser im WESTEN (Kamera steht auf Land im Osten und schaut
// über das Wasser Richtung Mond NW → Glanzstreifen sichtbar, art-director K3).
// Mindestens 18 m vom Feld-Anker weg — dort cluster die Requisiten (Lehrbuch
// Probe-Runde 3: Kamera stand IM Baum-Cluster).
function findShore() {
  for (let r = 18; r < 48; r++) {
    for (let a = 0; a < 24; a++) {
      const x = 48 + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = 48 + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ring.cellAt(x, z) === CELL_WATER && ring.walkableAt(x + 1.5, z)) {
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
    // Ufer-Nahaufnahme: von Land (Osten) flach über die Kante Richtung Mond;
    // Laterne am Ufer (10 m vor der Kamera), nicht daneben.
    const h = terrainHeight(shore.x + 9, shore.z + 4);
    camera.position.set(shore.x + 10, h + 5, shore.z + 4);
    camera.lookAt(shore.x - 2, 0, shore.z - 1);
  }
  camera.updateProjectionMatrix();
}
setCam("overview");

function frameAt(t) {
  lights.update(shore.x + 2, shore.z, t); // Laterne am Ufer → Lichtfleck im Wasser
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(moonDirOf(lights), lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

// Determinismus-Beweis in-page: gleiche Zeit ⇒ bitgleich gleicher Frame.
const png1 = frameAt(${T});
const png2 = frameAt(${T});

// Wasser-/Ufer-Statistik aus derselben Maske, die die Surface nutzt.
const mask = computeWaterMaskForChunks(0, 0, 3, 3, WORLD_SEED);
let waterCells = 0, foamCells = 0, reedEligible = 0, deepCells = 0;
for (let i = 0; i < mask.water.length; i++) {
  if (!mask.water[i]) continue;
  waterCells++;
  const d = mask.shoreDistance[i];
  if (d >= -0.75) foamCells++;
  if (d >= -1.5) reedEligible++;
  if (d <= -3) deepCells++;
}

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
  waterUniforms: {
    fog: water.uniforms.uFog.value.toArray(),
    mist: water.uniforms.uMist.value.toArray(),
    lightDir: water.uLightDir.value.toArray(),
  },
};
window.__probeStats = { waterCells, foamCells, reedEligible, reedCount: water.reedCount, deepCells, seed: WORLD_SEED };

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

  const stats = await page.evaluate(() => window.__probeStats);
  result.water = {
    seed: stats.seed,
    waterCells: stats.waterCells,
    foamBandCells: stats.foamCells,
    deepCells: stats.deepCells,
    reedEligibleCells: stats.reedEligible,
    reedPlaced: stats.reedCount,
    shoreSample: (await page.evaluate(() => window.__probe.shore)),
    uniforms: await page.evaluate(() => window.__probe.waterUniforms),
  };
  result.determinism = {
    method: "2× frameAt(7.25) in-page, toDataURL bitgleich",
    identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
  };

  for (const cam of ["overview", "shore"]) {
    await page.evaluate((name) => window.__probe.setCam(name), cam);
    const shot = await page.evaluate((name) => ({
      pos: window.__probe.camPos(),
      png: window.__probe.renderOnce(),
    }), cam);
    const p = resolve(OUT, `probe-${cam}.png`);
    writeFileSync(p, Buffer.from(shot.png.split(",")[1], "base64"));
    result.shots[cam] = { pos: shot.pos };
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
  (result.water?.waterCells ?? 0) > 0 &&
  (result.water?.foamBandCells ?? 0) > 0 &&
  (result.water?.reedPlaced ?? 0) > 0;

writeFileSync(resolve(OUT, "probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

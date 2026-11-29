/**
 * scripts/m11-water-mondpfad-probe.mjs — Lane m11-render3d-water-mondpfad.
 *
 * Beleg: Mondpfad/Licht-Streak auf der Wasser-Oberfläche im 3D-Proto
 * (Dom 21:50Z Punkt 4, Kurs Optik/Effekte). Rendert den TerrainRing mit der
 * WaterSurface (src/render3d/water.ts) headless über die echte 3D-Pipeline;
 * Licht/Nebel aus dem LightsRig (NUR gelesen/consumiert).
 *
 * Zwei Tags:
 *   --tag=before  IST-Stand (vor dem Streak-Term)  → <tag>-overview.png …
 *   --tag=after   Streak-Term implementiert        → …
 * gleicher Seed, gleiche Kamera, gleiche Zeit → Vorher/Nachher vergleichbar.
 *
 * Optional --phase=night|dawn (dawn → WaterSurface.setDayNight(ROUND_SECONDS),
 * K3: Pfad-Intensität abgeschwächt). Default night.
 *
 * KEIN FPS-/Echtzeit-Messskript → OHNE flock laufen lassen:
 *   node scripts/m11-water-mondpfad-probe.mjs --tag=before
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-water-mondpfad/<tag>-probe.json
 *           …/<tag>-overview.png, …/<tag>-shore.png
 * Abnahme-Bilder (git, nur K4): shots/abnahme/m11-water-mondpfad-<tag>-*.png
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
const SIM_SECONDS = PHASE === "dawn" ? 1800 : 300; // dawn = Rundenende (K3-Nacht sichtbar bei 300)
const OUT = resolve(
  arg("out", resolve(homedir(), `games/.evidence/m11-render3d-water-mondpfad`)),
);
const VW = 960;
const VH = 540;
/** Feste Probe-Zeit für die Screenshots (Determinismus-Beweis: 2× identisch). */
const T = 7.25;

const result = {
  script: "scripts/m11-water-mondpfad-probe.mjs",
  tag: TAG,
  phase: PHASE,
  simSeconds: SIM_SECONDS,
  at: new Date().toISOString(),
  stage: `Mondpfad/Licht-Streak (tag=${TAG}, phase=${PHASE})`,
  errors: [],
  shotFiles: {},
  rendererString: null,
  rendererValid: false,
  water: null,
  path: null,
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
import { moonDirOf, moonPathCenterXZ } from "/src/render3d/water.ts";
import { CELL_WATER } from "/src/worldgen/terrain.ts";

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
scene.fog = new THREE.Fog(0x17202e, 30, 200);

// TerrainRing mit WaterSurface: 3×3 Chunks um (48, 48) → Welt [0, 96)².
const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;

const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);

// Tageszeit-Kopplung (K3): Pfad-Intensität aus der daynight-Kurve — Konsum.
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

// Ufer-Punkt mit Wasser im WESTEN (Kamera steht auf Land im Osten und schaut
// über das Wasser Richtung Mond NW → Pfad entlang der Licht-Azimute sichtbar).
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
    const h = terrainHeight(shore.x + 9, shore.z + 4);
    camera.position.set(shore.x + 10, h + 5, shore.z + 4);
    camera.lookAt(shore.x - 2, 0, shore.z - 1);
  }
  camera.updateProjectionMatrix();
}
setCam("shore");

function frameAt(t) {
  // Staging-Entscheidung dieser Lane (Doku K1): Laterne HINTER der Kamera — ihr
  // Flecken (Radius ~12 m) soll den Mondpfad nicht überstrahlen, Subjekt ist der
  // Pfad. lights.ts bleibt unangetastet, nur der Probe-Anker wandert.
  lights.update(shore.x + 16, shore.z + 10, t);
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

// Pfad-Parameter für die Doku: Licht-Azimut, Kamera, Glanzmitte (falls der
// Streak-Term implementiert ist, liest die JS-Spiegel-Funktion die Mitte).
const L = water.uLightDir.value;
let pathCenter = null;
{
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  pathCenter = moonPathCenterXZ(cx, cy, cz, L.x, L.y, L.z);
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
  pathIntensity: water.uPathIntensity ? water.uPathIntensity.value : null,
  uniforms: {
    fog: water.uniforms.uFog.value.toArray(),
    mist: water.uniforms.uMist.value.toArray(),
    lightDir: L.toArray(),
  },
  pathCenter,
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
    seed: (await page.evaluate(() => window.__probe.shore)) ? undefined : undefined,
    shore: await page.evaluate(() => window.__probe.shore),
    reedCount: await page.evaluate(() => window.__probe.reedCount),
    uniforms: await page.evaluate(() => window.__probe.uniforms),
    pathIntensity: await page.evaluate(() => window.__probe.pathIntensity),
  };
  result.path = {
    lightDir: await page.evaluate(() => window.__probe.uniforms.lightDir),
    center: await page.evaluate(() => window.__probe.pathCenter),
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
  Boolean(result.water?.shore);

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

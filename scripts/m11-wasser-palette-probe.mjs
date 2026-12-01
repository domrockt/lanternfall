/**
 * scripts/m11-wasser-palette-probe.mjs — Lane m11-render3d-wasser-palette-ssot (K0/K2).
 *
 * Zwei Modi, beide OHNE flock (Screenshot-/Statistiklauf, kein FPS-Beleg):
 *
 *  --mode page (Default): ECHTE Dev-Page (dist/render3d/index.html, ?res=host&sim=bind,
 *    Kamera-Preset "shore", Pose am Anker eingefroren, 1280x720). Liefert Luma/Mittelton
 *    der Wasserflaeche + Renderer-String + JS-Fehler. Der Live-Render ist zeitabhängig
 *    (Wellen, Glints, HUD-Timer) — dieser Modus ist die BILANZ, nicht das Pixel-Gate.
 *
 *  --mode det: deterministischer Einzelframe (Vite-Dev-Page, Produktionsmodule
 *    TerrainRing + WaterSurface + LightsRig, feste Zeit T=7,25 s, feste Kamera über
 *    Wasser, 2x Render = Determinismus-Beleg). Nur dieser Modus kann Pixel-Diff:
 *    Gate Pixel-Diff <= 0,05 % und |Luma-Delta Wasser| <= 0,5 (mit --base <png>).
 *
 * Aufruf:
 *   node scripts/m11-wasser-palette-probe.mjs --mode page --label before
 *   node scripts/m11-wasser-palette-probe.mjs --mode det  --label before-det
 *   node scripts/m11-wasser-palette-probe.mjs --mode det  --label after-det --base ~/…/before-det.png
 *   [--out ~/games/.evidence/m11-wasser-palette-ssot] [--dist dist]
 *
 * Ergebnis: <out>/<label>.json + <out>/<label>.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const MODE = arg("mode", "page");
const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-wasser-palette-ssot")));
const BASE = arg("base", null);
const VW = 1280;
const VH = 720;
const T = 7.25;
const SIM_SECONDS = 300;
const CENTER = { x: 48, z: 48 };
/** Briefing-Tore (vorab fixiert, K2). */
const GATE = { pixelDiffPctMax: 0.05, lumaDeltaWaterMax: 0.5 };

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-wasser-palette-probe.mjs",
  mode: MODE,
  label: LABEL,
  at: new Date().toISOString(),
  stage:
    MODE === "det"
      ? `deterministischer Einzelframe: Vite-Dev-Page, TerrainRing+WaterSurface+LightsRig, T=${T}s, ${VW}x${VH}, 2x Render`
      : `Dev-Page dist/render3d/index.html?res=host&sim=bind, Kamera "shore", ${VW}x${VH}, Pose am Anker eingefroren`,
  gates: { ...GATE, scope: MODE === "det" ? "Pixel-Diff/Luma im deterministischen Frame" : "Wasser-Luma/Mittelton der Wasser-Roi (Live-Page)" },
  errors: [],
  rendererString: null,
  rendererValid: false,
  determinism: null,
  info: null,
  metrics: null,
  diff: null,
  shot: null,
  pass: false,
};

// Bild-Statistik (in der Page): Wasser-Familie (kuehl+dunkel), Vollbild-Luma, Top-Farben.
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
    const isWater = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const d = mx - mn;
      const l = lum(r, g, b);
      if (l > 110 || b <= r) return false;
      if (d < 4) return false; // Grau/Neutral (Nebel) faellt raus
      return g >= r && b >= g && (b - r) >= 6;
    };
    const all = [];
    const water = [];
    const counts = new Map();
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const l = lum(r, g, b);
        all.push(l);
        if (isWater(r, g, b)) water.push(l);
        const key = (r << 16) | (g << 8) | b;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const mean = (a) => a.length ? Math.round((a.reduce((s, v) => s + v, 0) / a.length) * 100) / 100 : 0;
    const median = (a) => {
      if (!a.length) return 0;
      const s = [...a].sort((p, q) => p - q);
      return Math.round(s[Math.floor(0.5 * (s.length - 1))] * 100) / 100;
    };
    const hex = (k) => "#" + k.toString(16).padStart(6, "0");
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([k, n]) => ({ color: hex(k), pct: Math.round((n / all.length) * 1000) / 10 }));
    return {
      fullFrame: { lumaMean: mean(all), lumaMedian: median(all) },
      water: {
        pixelsSampled: water.length,
        pctOfFrame: Math.round((water.length / all.length) * 1000) / 10,
        lumaMean: mean(water),
        lumaMedian: median(water),
      },
      topColors: top,
    };
  }
`;

// Pixel-Diff gegen Basisbild; Wasser-Maske (ROI) wird aus dem BASISBILD bestimmt.
const DIFF_FN = `
  async (baseUrl, afterUrl) => {
    const load = async (u) => {
      const img = new Image();
      img.src = u;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return { img, data: ctx.getImageData(0, 0, img.width, img.height).data };
    };
    const a = await load(baseUrl);
    const b = await load(afterUrl);
    if (a.img.width !== b.img.width || a.img.height !== b.img.height) {
      return { sizeMismatch: [a.img.width, a.img.height, b.img.width, b.img.height] };
    }
    const w = a.img.width, h = a.img.height;
    const lum = (r, g, bb) => 0.299 * r + 0.587 * g + 0.114 * bb;
    const isWater = (r, g, bb) => {
      const mx = Math.max(r, g, bb), mn = Math.min(r, g, bb);
      const d = mx - mn;
      const l = lum(r, g, bb);
      if (l > 110 || bb <= r) return false;
      if (d < 4) return false;
      return g >= r && bb >= g && (bb - r) >= 6;
    };
    let n = 0, changed = 0, maxDelta = 0;
    let sumA = 0, sumB = 0, wn = 0, wsumA = 0, wsumB = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const d = Math.max(
          Math.abs(a.data[i] - b.data[i]),
          Math.abs(a.data[i + 1] - b.data[i + 1]),
          Math.abs(a.data[i + 2] - b.data[i + 2]),
        );
        n++;
        if (d > 0) changed++;
        if (d > maxDelta) maxDelta = d;
        const la = lum(a.data[i], a.data[i + 1], a.data[i + 2]);
        const lb = lum(b.data[i], b.data[i + 1], b.data[i + 2]);
        sumA += la; sumB += lb;
        if (isWater(a.data[i], a.data[i + 1], a.data[i + 2])) {
          wn++; wsumA += la; wsumB += lb;
        }
      }
    }
    const rnd = (v) => Math.round(v * 1000) / 1000;
    return {
      pixels: n,
      changedPixels: changed,
      pixelDiffPct: rnd((changed / n) * 100),
      maxChannelDelta: maxDelta,
      lumaMeanBefore: rnd(sumA / n),
      lumaMeanAfter: rnd(sumB / n),
      lumaDeltaFullFrame: rnd((sumB - sumA) / n),
      waterRoiPixels: wn,
      lumaDeltaWater: wn ? rnd((wsumB - wsumA) / wn) : 0,
      waterMaskSource: "Basisbild (VORHER), kuehle dunkle Wasser-Familie",
    };
  }
`;

/** Deterministische Einzelframe-Page (Produktionsmodule über Vite-Dev-Server). */
const DET_PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#06070c;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight, WORLD_SEED } from "/src/render3d/terrain.ts";
import { LightsRig } from "/src/render3d/lights.ts";


const VW = ${VW}, VH = ${VH}, T = ${T};
const CX = ${CENTER.x}, CZ = ${CENTER.z};
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setSize(VW, VH, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, VW / VH, 0.5, 400);
const lights = new LightsRig(scene);
lights.update(CX, CZ, T);
scene.fog = new THREE.Fog(0x17202e, 30, 200);

const ring = new TerrainRing();
ring.update(CX, CZ);
scene.add(ring.group);
const water = ring.water;
if (water.setDayNight) water.setDayNight(${SIM_SECONDS});

// Wasser-Zelle naechstes zur Feldmitte -> feste Buehne (Seed/Welt konstant).
// cellAt()===2 = Wasser (TerrainRing-API, wie m11-water-rim-kante-probe: Mondpfad-Suche).
function isWaterAt(x, z) {
  return ring.cellAt(x, z) === 2;
}
let target = null, bestD = Infinity, waterCells = 0;
for (let z = CX - 30; z <= CX + 30; z += 1) {
  for (let x = CX - 30; x <= CX + 30; x += 1) {
    if (!isWaterAt(x, z)) continue;
    waterCells++;
    const d = (x - CX) * (x - CX) + (z - CZ) * (z - CZ);
    if (d < bestD) { bestD = d; target = { x, z }; }
  }
}
if (!target) throw new Error("kein Wasser im 30-m-Umfeld der Feldmitte gefunden");
const ground = terrainHeight(target.x, target.z);
camera.position.set(target.x + 7, ground + 9, target.z + 7);
camera.lookAt(target.x - 2.5, 0.2, target.z - 2.5);
camera.updateProjectionMatrix();

const camRight = new THREE.Vector3();
function frameAt(t) {
  lights.update(camera.position.x, camera.position.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

const png1 = frameAt(T);
const png2 = frameAt(T);
window.__probe = {
  png1,
  png2,
  target,
  waterCells,
  camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
  rendererString: (() => {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  })(),
};
window.__probeReady = true;
</script>
</body></html>`;

let browser = null;
let serverClose = () => {};
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  let page;
  const condErrors = [];
  const watch = (p) => {
    p.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
    p.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return; // fehlende GLBs = messneutral
      condErrors.push(`console: ${m.text()}`);
    });
    return p;
  };

  if (MODE === "det") {
    const vite = await import("vite");
    const viteServer = await vite.createServer({
      root: process.cwd(),
      logLevel: "error",
      server: { middlewareMode: true, hmr: false },
    });
    const server = http.createServer((req, res) => {
      if (req.url && req.url.startsWith("/__wasser")) {
        viteServer
          .transformIndexHtml("/__wasser", DET_PAGE)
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
    await new Promise((res) => server.listen(0, "127.0.0.1", res));
    serverClose = () => {
      server.close();
      viteServer.close().catch?.(() => {});
    };
    const base = `http://127.0.0.1:${server.address().port}`;

    page = watch(await browser.newPage({ viewport: { width: VW, height: VH } }));
    await page.goto(`${base}/__wasser`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

    const png1 = await page.evaluate(() => window.__probe.png1);
    const info = await page.evaluate(() => ({
      target: window.__probe.target,
      waterCells: window.__probe.waterCells,
      camera: window.__probe.camera,
    }));
    result.info = info;
    result.rendererString = await page.evaluate(() => window.__probe.rendererString);
    result.determinism = {
      method: `2x frameAt(${T}) in derselben Page, toDataURL bitgleich`,
      identical: await page.evaluate(() => window.__probe.png1 === window.__probe.png2),
    };
    const shot = resolve(OUT, `${LABEL}.png`);
    writeFileSync(shot, Buffer.from(png1.split(",")[1], "base64"));
    result.shot = shot;
    const dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
    result.metrics = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
    if (BASE) {
      const baseFile = resolve(BASE.replace(/^~/, homedir()));
      const baseUrl = `data:image/png;base64,${readFileSync(baseFile).toString("base64")}`;
      result.diff = await page.evaluate(
        `(${DIFF_FN})(${JSON.stringify(baseUrl)}, ${JSON.stringify(dataUrl)})`,
      );
      result.diff.base = baseFile;
    }
  } else {
    if (!existsSync(`${DIST}/render3d/index.html`)) {
      throw new Error(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
    }
    const port = 5800 + Math.floor(Math.random() * 300);
    const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
      stdio: "ignore",
    });
    serverClose = () => server.kill();
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`${base}/render3d/index.html`)).ok) break;
      } catch { /* noch nicht bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }

    page = watch(await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage());
    await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate(async () => {
      try { await window.__lf3d.propsReady; } catch { /* messneutral */ }
    });
    await page.evaluate(([vw, vh]) => {
      window.__lf3d.setResolution(vw, vh);
      window.__lf3d.sight.setCamera("shore");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    }, [VW, VH]);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const shot = resolve(OUT, `${LABEL}.png`);
    await page.screenshot({ path: shot });
    result.shot = shot;
    const dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
    result.metrics = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
    result.info = await page.evaluate(() => ({
      calls: window.__lf3d.info.render.calls,
      triangles: window.__lf3d.info.render.triangles,
    }));
    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  }
  result.errors.push(...condErrors);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  try { serverClose(); } catch { /* egal */ }
}

result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) {
  result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
}

const gates = {
  rendererValid: result.rendererValid,
  noJsErrors: result.errors.length === 0,
  waterVisible: (result.metrics?.water.pctOfFrame ?? 0) > 5,
};
if (MODE === "det") gates.deterministic = result.determinism?.identical === true;
if (result.diff) {
  gates.pixelDiff = result.diff.pixelDiffPct <= GATE.pixelDiffPctMax;
  gates.lumaWater = Math.abs(result.diff.lumaDeltaWater) <= GATE.lumaDeltaWaterMax;
}
result.gates.pass = gates;
result.pass = Object.values(gates).every(Boolean);

writeFileSync(resolve(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  mode: MODE,
  label: LABEL,
  pass: result.pass,
  renderer: result.rendererString,
  determinism: result.determinism,
  info: result.info,
  water: result.metrics?.water,
  fullFrame: result.metrics?.fullFrame,
  topColors: result.metrics?.topColors?.slice(0, 4),
  diff: result.diff,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

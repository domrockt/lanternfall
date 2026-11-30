/**
 * m11-pool-wasch-probe.mjs — Lane m11-render3d-pool-wasch.
 *
 * WAS: Struktur-Metrik im Laternen-Pool (Moor-Nahband komprimiert bei moorW = 1
 * die Albedo-Luminanz voll auf TORF_TINT.tone ⇒ keine Textur-Struktur in
 * Pool-Nähe; Quelle: Belege m11-worldgen-groundtex-kontrast-pool, Hebel
 * worldfield.ts TERRAIN_FRAG). Pool-Zoom-Cam (game-Stil, dist 6 → Bild liegt
 * ganz im Laternen-Lichtkreis, Bodendistanz 5–8 m < 16 m) + Hochpass-Kontrast
 * der Luminanz (Muster boden-detail/kontrast-Probe: Luma-Std nach Box-Tiefpass
 * in der lit-Maske) — trennt TEXTUR-Struktur vom radialen Falloff.
 *
 * Kameras (alle am Helden-Anker, Seed fix — findWalkableAnchor + Decals 1234):
 *   pool  dist  6 → Bodendistanz 5,2–7,6 m   (GATE: Struktur < 16 m)
 *   nah   dist 12 → Bodendistanz 10–15 m     (informativ, im Band)
 *   game  dist 14 → Bodendistanz 12–17,6 m   (Game-Kontext, fast außerhalb)
 *   fern  dist 22 → Bodendistanz 18,5–28 m   (ERHALT: außerhalb Pool-Band)
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last (Muster
 * m11-groundtex-kontrast-probe.mjs, gleiche Begründung).
 *
 * Aufruf: node scripts/m11-pool-wasch-probe.mjs --label vor|nach [--out DIR]
 * Belege: ~/games/.evidence/m11-render3d-pool-wasch/
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "vor");
const MODE = arg("mode", "shot"); // shot | sweep | dbg
const DBG = arg("dbg", "0"); // dbg-Modus für WorldField (1 = Albedo roh, 4 = poolrel) — Default 0 = Normalpfad
const AMOUNTS = (arg("amounts", "0.3,0.5,0.7,0.9").split(",").map(Number));
const CLAMPS = (arg("clamps", "0.6").split(",").map(Number));
const GRAINS = (arg("grains", "0.5").split(",").map(Number));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-pool-wasch")));
const PORT = 6890 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** Vier Kameras am Helden-Anker (wird im Browser via findWalkableAnchor()
 *  gesetzt — gleiche Kamera-Stil-Konstanten wie die kontrast-Probe). */
const CAMS = [
  { name: "pool", dist: 6 },
  { name: "nah", dist: 12 },
  { name: "game", dist: 14 },
  { name: "fern", dist: 22 },
];

const result = {
  script: "scripts/m11-pool-wasch-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  mode: MODE,
  amounts: MODE === "sweep" ? AMOUNTS : undefined,
  clamps: MODE === "sweep" ? CLAMPS : undefined,
  entry: `${BASE}/src/render3d/index.html?pool-wasch=1`,
  rendererString: null,
  rendererValid: false,
  anchor: null,
  shots: {},
  camStats: {},
  errors: [],
  pass: false,
};

/* 1) Probe-Body (Route-Interception statt main.ts — KEIN Edit an main.ts) --- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { WorldField, heightNearest, findWalkableAnchor } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H } from "${BASE}/src/render3d/zielszene";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";
const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{
  const gl = renderer.getContext();
  gl.disable(gl.DITHER);
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov ?? 25, W / H, 0.5, 300);

const anchor = findWalkableAnchor();
const world = new WorldField(${JSON.stringify(DBG)} === "1" ? "albedo" : null);
scene.add(world.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const details = new DetailLayer();
scene.add(details.group);

const CAMS = ${JSON.stringify(CAMS)};
const CLAMPS = ${JSON.stringify(CLAMPS)};
const biomeScratch = new Float32Array(3);

function setCam(i) {
  const c = CAMS[i];
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = c.dist;
  const groundY = heightNearest(anchor.x, anchor.z);
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(anchor.x / texel) * texel;
  const sz = Math.round(anchor.z / texel) * texel;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  lights.update(sx, sz, 0);
  lights.setBiome(biomeWeights(sx, sz, WORLD_SEED, biomeScratch));
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
  return groundY;
}

async function frames(n) {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r()));
}

/** Luma-Wert-Array des Frames (0-255, Abtast alle 2 px) + 2D-Index-Grid. */
function lumaGrid() {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawImage(canvas, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  const sw = W / 2, sh = H / 2;
  const vals = new Float32Array(sw * sh);
  let k = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      vals[k++] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    }
  }
  return { vals, sw, sh };
}

/** 2× nearest Zoom-Crop (Mitte, srcB halbe Bildbreite) als DataURL. */
function zoomCropDataURL(srcB) {
  const sx = Math.round(W / 2 - srcB / 2), sy = Math.round(H / 2 - (srcB * 3) / 8);
  const cw = srcB, chh = Math.round((srcB * 3) / 4);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(canvas, sx, sy, cw, chh, Math.round(W / 2 - cw), Math.round(H / 2 - chh), 2 * cw, 2 * chh);
  return c.toDataURL("image/png");
}

window.__pw = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  anchor,
  /** dbg4-Pass (pool-Cam): Mittelwert/Quantile von lumaSrc/lumaTgt im Bild —
   *  liefert POOL_WASH.center (Mean-Neutralisierung des Wasch-Faktors). Rohes
   *  renderer.render OHNE Post-Kette (dbg-Wert soll unverfälscht bleiben). */
  /** dbg-Pass (pool-Cam): rohes dbg-Bild OHNE Post (Albedo/poolrel sichtbar). */
  async dbgShot(dbg) {
    const groundY = setCam(0);
    await frames(2);
    world.terrainMat.uniforms.uDbg.value = Number(dbg);
    renderer.render(scene, camera);
    world.terrainMat.uniforms.uDbg.value = 0;
    return { full: canvas.toDataURL("image/png"), groundY, dbg: Number(dbg) };
  },
  /** dbg4-Pass (pool-Cam): Mittelwert/Quantile von clamp(lumaSrc/lumaTgt, 1±clamp)
   *  im Bild — liefert POOL_WASH.center (Mean-Neutralisierung des Wasch-Faktors)
   *  je clamp. Rohes renderer.render OHNE Post-Kette (dbg unverfälscht). */
  /** dbg4-Pass (pool-Cam): R = clamp(lumaSrc/lumaTgt, 1±clamp)/2 (→ center),
   *  G = poolPeb (→ pebMean). Rohes renderer.render OHNE Post. */
  async dbgRel(i, clamp, pebLo, pebHi) {
    if (clamp !== undefined) world.terrainMat.uniforms.uPoolClamp.value = clamp;
    if (pebLo !== undefined) world.terrainMat.uniforms.uPoolPebLo.value = pebLo;
    if (pebHi !== undefined) world.terrainMat.uniforms.uPoolPebHi.value = pebHi;
    const groundY = setCam(i);
    await frames(2);
    world.terrainMat.uniforms.uDbg.value = 4;
    renderer.render(scene, camera);
    world.terrainMat.uniforms.uDbg.value = 0;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.drawImage(canvas, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    const rels = [];
    const pebs = [];
    for (let p = 0; p < W * H; p += 7) {
      const i4 = p * 4;
      if (d[i4 + 2] > 8) continue; // nur Terrain-dbg-Pixel (B ≈ 0)
      rels.push((d[i4] / 255) * 2);
      pebs.push(d[i4 + 1] / 255);
    }
    rels.sort((a, b) => a - b);
    const q = (p) => rels[Math.floor(p * (rels.length - 1))];
    let mean = 0;
    for (const v of rels) mean += v;
    mean = rels.length ? mean / rels.length : 0;
    let pebMean = 0;
    for (const v of pebs) pebMean += v;
    pebMean = pebs.length ? pebMean / pebs.length : 0;
    return { n: rels.length, mean: +mean.toFixed(4), p05: +q(0.05).toFixed(4), p50: +q(0.5).toFixed(4), p95: +q(0.95).toFixed(4), pebMean: +pebMean.toFixed(4), groundY };
  },
  /** Sweep-Pass (pool-Cam): uPoolAmt/uPoolCenter/uPoolClamp/uPoolGrain setzen
   *  (Uniforms, kein Edit), finales Spielbild (post.render) → hp-Struktur +
   *  lit-Mittel je (amount, grain). */
  async sweepShot(amount, center, clamp, grain, pebMean) {
    world.terrainMat.uniforms.uPoolAmt.value = amount;
    world.terrainMat.uniforms.uPoolCenter.value = center;
    world.terrainMat.uniforms.uPoolClamp.value = clamp;
    world.terrainMat.uniforms.uPoolGrain.value = grain;
    world.terrainMat.uniforms.uPoolPebMean.value = pebMean;
    const groundY = setCam(0);
    await frames(3);
    post.render(scene, camera);
    const { vals } = lumaGrid();
    const lit = [];
    for (let k = 0; k < vals.length; k++) if (vals[k] >= 102) lit.push(vals[k]);
    let litMean = 0;
    for (const v of lit) litMean += v;
    litMean = lit.length ? litMean / lit.length : 0;
    // Highpass wie in shot()
    const blur = new Float32Array(vals.length);
    const sw = W / 2, sh = H / 2;
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        let s2 = 0, n2 = 0;
        for (let dy = -4; dy <= 4; dy += 2) {
          const yy = y + dy;
          if (yy < 0 || yy >= sh) continue;
          for (let dx = -4; dx <= 4; dx += 2) {
            const xx = x + dx;
            if (xx < 0 || xx >= sw) continue;
            s2 += vals[yy * sw + xx]; n2++;
          }
        }
        blur[y * sw + x] = s2 / n2;
      }
    const hp = [];
    for (let k = 0; k < vals.length; k++) if (vals[k] >= 102) hp.push(vals[k] - blur[k]);
    let hpMean = 0;
    for (const v of hp) hpMean += v;
    hpMean = hp.length ? hpMean / hp.length : 0;
    let hpVar = 0;
    for (const v of hp) hpVar += (v - hpMean) * (v - hpMean);
    return {
      amount,
      litMean: +litMean.toFixed(2),
      litN: lit.length,
      hpStd: +Math.sqrt(hpVar / hp.length).toFixed(2),
      hpMean: +hpMean.toFixed(2),
      full: canvas.toDataURL("image/png"),
      groundY,
    };
  },
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera);
    const { vals, sw, sh } = lumaGrid();
    const sorted = Float32Array.from(vals).sort();
    const q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
    // lit-Maske: Luma >= 102 (40 %) — Gate-Maß der boden-licht-Lane.
    const lit = [];
    for (let k = 0; k < vals.length; k++) if (vals[k] >= 102) lit.push(vals[k]);
    lit.sort((a, b) => a - b);
    const lq = (arr, p) => arr[Math.floor(p * (arr.length - 1))];
    let litMean = 0;
    for (const v of lit) litMean += v;
    litMean = lit.length ? litMean / lit.length : 0;
    let litVar = 0;
    for (const v of lit) litVar += (v - litMean) * (v - litMean);
    // Highpass-Struktur (Muster kontrast-Probe: Luma-Std nach Box-Tiefpass,
    // Box 8 px = 4 Samples im 2-px-Raster) in der lit-Maske.
    const blur = new Float32Array(vals.length);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        let s2 = 0, n2 = 0;
        for (let dy = -4; dy <= 4; dy += 2) {
          const yy = y + dy;
          if (yy < 0 || yy >= sh) continue;
          for (let dx = -4; dx <= 4; dx += 2) {
            const xx = x + dx;
            if (xx < 0 || xx >= sw) continue;
            s2 += vals[yy * sw + xx]; n2++;
          }
        }
        blur[y * sw + x] = s2 / n2;
      }
    const hp = [];
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        if (vals[y * sw + x] < 102) continue;
        hp.push(vals[y * sw + x] - blur[y * sw + x]);
      }
    let hpMean = 0;
    for (const v of hp) hpMean += v;
    hpMean = hp.length ? hpMean / hp.length : 0;
    let hpVar = 0;
    for (const v of hp) hpVar += (v - hpMean) * (v - hpMean);
    const stats = {
      all: { p05: +q(0.05).toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), spread: +(q(0.95) - q(0.05)).toFixed(2) },
      lit: lit.length > 100
        ? {
            n: lit.length, sharePct: +((100 * lit.length) / vals.length).toFixed(1),
            mean: +litMean.toFixed(2), std: +Math.sqrt(litVar / lit.length).toFixed(2),
            p05: +lq(lit, 0.05).toFixed(2), p95: +lq(lit, 0.95).toFixed(2),
            spread: +(lq(lit, 0.95) - lq(lit, 0.05)).toFixed(2),
          }
        : null,
      litHighpass: hp.length > 100 ? { n: hp.length, mean: +hpMean.toFixed(2), std: +Math.sqrt(hpVar / hp.length).toFixed(2) } : null,
    };
    return {
      full: canvas.toDataURL("image/png"),
      crop: zoomCropDataURL(480),
      groundY,
      cam: { ...CAMS[i] },
      info: { calls: renderer.info.render.calls, tris: renderer.info.render.triangles },
      stats,
    };
  },
};
`;

/* 2) Vite-Dev-Server + Playwright (Muster m11-groundtex-kontrast-probe.mjs) -- */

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
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (/Failed to load resource/.test(m.text())) return;
    if (/\[vite\] (connecting|connected)/.test(m.text())) return;
    if (/Multiple instances of Three\.js/.test(m.text())) return;
    result.errors.push(`console.${m.type()}: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?pool-wasch=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__pw), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__pw.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  result.anchor = await page.evaluate(() => window.__pw.anchor);

  if (MODE === "peb") {
    // Bisektions-Messung: pebMean (dbg4-G) für ein peb-Band aus der CLI.
    result.peb = await page.evaluate(
      (p) => window.__pw.dbgRel(p.cam, p.clamp, p.lo, p.hi),
      { cam: 0, clamp: 0.7, lo: Number(arg("peblo", "0.62")), hi: Number(arg("pebhi", "0.78")) },
    );
  } else if (MODE === "dbg") {
    // Diagnostik: rohes dbg-Bild (uDbg via CLI) an der Pool-Cam — Albedo-Struktur
    // (dbg=1) bzw. poolrel-Verteilung (dbg=4) SICHTBAR machen (AD-Befund K3).
    const d = await page.evaluate(
      (dbg) => window.__pw.dbgShot(dbg),
      DBG,
    );
    saveDataUrl(d.full, join(OUT, `dbg-${LABEL}-uDbg${DBG}.png`));
    delete d.full;
    result.dbg = d;
  } else if (MODE === "sweep") {
    // K2-Suche (ein Lauf, festes Limit = CLAMPS x AMOUNTS <= 20): je clamp wird
    // das dbg4-Center (Mean-Neutralisierung) gemessen, dann die Amount-Tabelle
    // am Pool (finales Spielbild). CLI: --clamps "0.4,0.7,1.0" --amounts "...".
    result.clamps = CLAMPS;
    result.grains = GRAINS;
    result.rows = [];
    let iter = 0;
    for (const cl of CLAMPS) {
      const center = await page.evaluate(
        (p) => window.__pw.dbgRel(p.cam, p.clamp),
        { cam: 0, clamp: cl },
      );
      for (const g of GRAINS) {
      for (const a of AMOUNTS) {
        iter++;
        if (iter > 20) { result.rows.push({ error: "Iterationslimit 20 erreicht" }); break; }
        const row = await page.evaluate(
          (p) => window.__pw.sweepShot(p.amt, p.ctr, p.clamp, p.grain, p.peb),
          { amt: a, ctr: center.mean || 1, clamp: cl, grain: g, peb: center.pebMean || 0.25 },
        ).catch((e) => ({ error: String(e) }));
        row.clamp = cl;
        row.grain = g;
        row.center = center.mean;
        result.rows.push(row);
        if (row && row.full) {
          saveDataUrl(row.full, join(OUT, `sweep-${LABEL}-c${String(cl).replace(".", "_")}-g${String(g).replace(".", "_")}-a${String(a).replace(".", "_")}.png`));
          delete row.full;
        }
      }
      }
    }
  } else {
    for (let i = 0; i < CAMS.length; i++) {
      const shot = await page.evaluate((ci) => window.__pw.shot(ci), i);
      const pngPath = join(OUT, `shot-${LABEL}-${CAMS[i].name}.png`);
      const cropPath = join(OUT, `crop-${LABEL}-${CAMS[i].name}.png`);
      saveDataUrl(shot.full, pngPath);
      saveDataUrl(shot.crop, cropPath);
      result.shots[CAMS[i].name] = {
        image: `shot-${LABEL}-${CAMS[i].name}.png`,
        crop: `crop-${LABEL}-${CAMS[i].name}.png`,
        groundY: shot.groundY,
        cam: shot.cam,
        info: shot.info,
      };
      result.camStats[CAMS[i].name] = shot.stats;
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

result.pass =
  result.rendererValid &&
  result.errors.length === 0 &&
  (MODE === "sweep"
    ? Array.isArray(result.rows) && result.rows.length === CLAMPS.length * GRAINS.length * AMOUNTS.length && result.rows.every((r) => r && !r.error)
    : MODE === "dbg" || MODE === "peb"
      ? Boolean(result.dbg || result.peb)
      : Object.keys(result.shots).length === CAMS.length);

writeFileSync(join(OUT, `pool-wasch-probe-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  mode: MODE,
  renderer: result.rendererString,
  anchor: result.anchor,
  center: result.center,
  rows: result.rows,
  camStats: result.camStats,
  errors: result.errors,
  pass: result.pass,
}, null, 2));
process.exit(result.pass ? 0 : 1);

/**
 * m11-render3d-groundtex-wiring-probe.mjs — Lane m11-render3d-groundtex-wiring.
 *
 * Instrument (Werkzeug, kein Deliverable — Argus 27.11.) für den Vorher-/Nachher-
 * Beleg der Basis-Bodentextur-Anbindung (Dom 17:05Z P1.3, Karte #22095-Folge).
 *
 * Modus --label before (Default, Live-Lane-Stand):
 *   Rendert Nah-Shots des Bodens in game-Distanz (ZIELSZENE_CAM_GAME, dist 14)
 *   über den TerrainRing aus src/render3d/terrain.ts (der Pfad, den das Wiring
 *   ändert) und misst:
 *   - Basis-Textur-Quelle/-Größe (map.image Breite) → px/m = px / 4 (UV-Skala)
 *   - Neutralität (max. Kanalabweichung r/g/b), Struktur (unique Werte,
 *     meanAbsGradient), Kachelbarkeit (Wrap-Kanten-Delta links/rechts, oben/unten)
 *   - Quelltext-Pins: UV-Skala-Zeile, groundtex-Import vorhanden?
 *   JSON → ~/games/.evidence/m11-render3d-groundtex-wiring/groundtex-wiring-probe-before.json
 *
 * Modus --label after --groundtex-src <pfad-zu-groundtex.ts> [--terrain-src <pfad>]:
 *   Führt den (noch nicht auf main gemergten) Generator der Vorgänger-Lane
 *   m11-world-boden-detail REIN LESEND aus (esbuild-Transpile nach ~/tmp, keine
 *   Writes in deren Worktree — Begründung Lane-Doku): makeGroundTextureData(SEED)
 *   → Texeldichte, Neutralität, Kachelbarkeit, Struktur + PNG-Render der Textur
 *   (1x + 4x nearest). Zusätzlich Diff-Check UV-Skala + Biom-Tints zwischen dem
 *   Lane-Stand und dem Vorgänger-terrain.ts (bytegleich?).
 *   JSON → …-after.json
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last (Muster m11-boden-detail-probe).
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const LABEL = arg("label", "before");
const EVID = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-groundtex-wiring")));
const GROUNDTEX_SRC = arg("groundtex-src", null); // nur Modus after
const FOREIGN_TERRAIN = arg("terrain-src", null); // nur Modus after (Diff-Basis)
const PORT = 6790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const CAM_TARGETS = [
  { tx: 44, tz: 44 },
  { tx: 52, tz: 48 },
];

const result = {
  script: "scripts/m11-render3d-groundtex-wiring-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  rendererString: null,
  rendererValid: false,
  texture: null,
  sourcePins: null,
  shots: {},
  errors: [],
  pass: false,
};

// ---------- gemeinsame Metriken über RGBA-Pixel ------------------------------

function texMetrics(data, size) {
  let maxDev = 0; // Neutralität r/g/b
  const vals = new Set();
  let gradSum = 0;
  let gradN = 0;
  const at = (x, y) => data[(y * size + x) * 4];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      maxDev = Math.max(maxDev, Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
      vals.add(r);
      if (x + 1 < size) gradSum += Math.abs(at(x + 1, y) - r);
      if (y + 1 < size) gradSum += Math.abs(at(x, y + 1) - r);
      gradN += 2;
    }
  }
  // Kachelbarkeit — Definition wie das gepinnte Vorgänger-Testkriterium
  // (tests/worldgen-boden-detail.test.ts: Wrap-Naht-Mittelwert nicht stärker als
  // benachbarte/Gruppengrenzen-Kontrolle; max-Delta zusätzlich dokumentiert).
  const diffCol = (x0, x1) => {
    let d = 0;
    for (let y = 0; y < size; y++) d += Math.abs(at(x0, y) - at(x1, y));
    return d / size;
  };
  const diffRow = (y0, y1) => {
    let d = 0;
    for (let x = 0; x < size; x++) d += Math.abs(at(x, y0) - at(x, y1));
    return d / size;
  };
  const seamCol = diffCol(0, size - 1);
  const seamRow = diffRow(0, size - 1);
  const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202), diffRow(99, 100), diffRow(201, 202));
  let wrapCol = 0, wrapRow = 0;
  for (let i = 0; i < size; i++) {
    wrapCol = Math.max(wrapCol, Math.abs(at(0, i) - at(size - 1, i)));
    wrapRow = Math.max(wrapRow, Math.abs(at(i, 0) - at(i, size - 1)));
  }
  return {
    size,
    pxPerM: size / 4, // UV-Skala: 1 UV-Einheit = 4 m (terrain.ts, unverändert)
    neutralMaxChannelDev: maxDev,
    uniqueGrayValues: vals.size,
    meanAbsGradient: +(gradSum / gradN).toFixed(3),
    wrapMeanSeamCol: +seamCol.toFixed(2),
    wrapMeanSeamRow: +seamRow.toFixed(2),
    wrapControlMean: +ctrl.toFixed(2),
    wrapMaxDeltaCol: wrapCol,
    wrapMaxDeltaRow: wrapRow,
    kachelbar: seamCol <= ctrl * 2 + 4 && seamRow <= ctrl * 2 + 4, // Naht ≈ Kontrollniveau
  };
}

/** Quelltext-Pins aus terrain.ts: UV-Skala + groundtex-Import. */
function sourcePins(src) {
  const uvLine = src.split("\n").find((l) => l.includes("uv.setXY"))?.trim() ?? null;
  return {
    groundtexImport: /from\s+"\.\.\/worldgen\/groundtex"/.test(src),
    uvScaleLine: uvLine,
    uvScaleIs4m: /\/ 4,?\s*-/.test(uvLine ?? ""),
  };
}

// ---------- minimaler PNG-Encoder (RGBA, Filter 0) — nur Modus after --------

function writePngRgba(path, data, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    data.copy ? data.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
      : Buffer.from(data.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const chunk = (typ, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const t = Buffer.from(typ, "ascii");
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(Buffer.concat([t, body])) : crc32(Buffer.concat([t, body])));
    return Buffer.concat([len, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bit RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

/** CRC32 (PNG) — Fall zlib.crc32 fehlt. */
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

// ---------- Modus after: Generator der Vorgänger-Lane rein lesend ausführen --

async function runAfter() {
  const gtPath = resolve(GROUNDTEX_SRC);
  const gtSrc = readFileSync(gtPath, "utf8");
  const tmpDir = join(homedir(), "tmp/m11-render3d-groundtex-wiring");
  mkdirSync(tmpDir, { recursive: true });
  const tmpJs = join(tmpDir, `groundtex-${LABEL}-${process.pid}.mjs`);
  const js = (await require("vite").transformWithOxc(gtSrc, "groundtex.ts", { lang: "ts" })).code;
  writeFileSync(tmpJs, js);
  const gen = await import(tmpJs);
  rmSync(tmpJs, { force: true });

  // Seed = WORLD_SEED aus dem Lane-terrain.ts (1234, identisch zu worldfield.ts)
  const myTerrain = readFileSync(join(REPO, "src/render3d/terrain.ts"), "utf8");
  const seed = Number(myTerrain.match(/WORLD_SEED = (\d+)/)?.[1] ?? 1234);
  const { size, data } = gen.makeGroundTextureData(seed);

  const px = Buffer.from(data.buffer, data.byteOffset, data.length);
  result.texture = { ...texMetrics(px, size), tileM: gen.GROUND_TILE_M, generator: gtPath, seed };

  // Diff-Check gegen den Vorgänger-terrain.ts: UV-Skala + Biom-Tints bytegleich?
  if (FOREIGN_TERRAIN) {
    const foreign = readFileSync(resolve(FOREIGN_TERRAIN), "utf8");
    const mine = sourcePins(myTerrain);
    const theirs = sourcePins(foreign);
    const tintLine = (s) => s.split("\n").find((l) => l.includes("BIOME_TINTS ="))?.trim() ?? null;
    result.sourcePins = {
      lane: mine,
      foreign: theirs,
      uvScaleIdentisch: mine.uvScaleLine === theirs.uvScaleLine && mine.uvScaleIs4m && theirs.uvScaleIs4m,
      biomeTintsIdentisch: tintLine(myTerrain) === tintLine(foreign),
      foreignWired: theirs.groundtexImport,
    };
  }

  // Struktur-Belege: Textur 1x + 4x nearest (Zoom, Vergrößern nie verzerren)
  mkdirSync(EVID, { recursive: true });
  const p1 = join(EVID, `groundtex-wiring-after-tex1x.png`);
  const p4 = join(EVID, `groundtex-wiring-after-tex4x.png`);
  writePngRgba(p1, px, size);
  const big = Buffer.alloc(size * size * 4 * 16);
  const S = size * 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          const si = (y * size + x) * 4, di = ((y * 4 + dy) * size * 4 + x * 4 + dx) * 4;
          big[di] = px[si]; big[di + 1] = px[si + 1]; big[di + 2] = px[si + 2]; big[di + 3] = px[si + 3];
        }
      }
    }
  }
  writePngRgba(p4, big, size * 4);
  result.shots = { tex1x: p1, tex4x: p4 };
  result.pass = result.texture.pxPerM >= 128 && result.texture.kachelbar &&
    (!!result.sourcePins?.uvScaleIdentisch || !FOREIGN_TERRAIN);
  finish();
}

// ---------- Modus before: Live-Shot des TerrainRing im Lane-Stand ------------

async function runBefore() {
  const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { TerrainRing, WORLD_SEED, terrainHeight } from "${BASE}/src/render3d/terrain";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H } from "${BASE}/src/render3d/zielszene";
import { biomeWeights } from "${BASE}/src/worldgen/biome";

const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
{ const gl = renderer.getContext(); gl.disable(gl.DITHER); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov ?? 25, W / H, 0.5, 300);
const ring = new TerrainRing();
scene.add(ring.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);

const CAMS = ${JSON.stringify(CAM_TARGETS)};
const biomeScratch = new Float32Array(3);

function setCam(i) {
  const t = CAMS[i];
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const groundY = terrainHeight(t.tx, t.tz);
  const sx = t.tx, sz = t.tz;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
  lights.update(sx, sz, 0);
  lights.setBiome(biomeWeights(sx, sz, WORLD_SEED, biomeScratch));
  ring.update(sx, sz);
  return groundY;
}

async function frames(n) {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r()));
}

window.__gtp = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  texInfo() {
    const tex = ring["material"].map; // private, hier nur Probe-Lesung
    const cv = tex.image;
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    const wrapS = tex.wrapS, wrapT = tex.wrapT, mag = tex.magFilter;
    return { width: cv.width, height: cv.height, wrapRepeat: wrapS === THREE.RepeatWrapping && wrapT === THREE.RepeatWrapping, magFilterNearest: mag === THREE.NearestFilter, pixels: Array.from(d) };
  },
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera);
    return { url: canvas.toDataURL("image/png"), groundY, cam: { ...CAMS[i] } };
  },
};
`;

  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );

  async function waitReady() {
    for (let i = 0; i < 120; i++) {
      try { const r = await fetch(`${BASE}/src/render3d/index.html`); if (r.ok) return; }
      catch { /* noch nicht bereit */ }
      await new Promise((res) => setTimeout(res, 250));
    }
    throw new Error("dev server nicht bereit");
  }
  function loadPlaywright() {
    try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
  }
  function saveDataUrl(dataUrl, path) {
    writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  }

  try {
    await waitReady();
    const pw = loadPlaywright();
    const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    // Route-Interception statt main.ts-Edit (Muster m11-boden-detail-probe):
    const page = await context.newPage();
    await context.route("**/src/render3d/main.ts*", (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body }),
    );
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
    await page.goto(`${BASE}/src/render3d/index.html?groundtex-wiring=1`, { waitUntil: "load" });
    await page.waitForFunction("() => window.__gtp", null, { timeout: 20000 });

    result.rendererString = await page.evaluate("window.__gtp.rendererString");
    result.rendererValid = !/SwiftShader/i.test(result.rendererString);

    const info = await page.evaluate("window.__gtp.texInfo()");
    const { pixels, ...texMeta } = info;
    result.texture = { ...texMeta, ...texMetrics(new Uint8ClampedArray(pixels), texMeta.width) };

    result.sourcePins = sourcePins(readFileSync(join(REPO, "src/render3d/terrain.ts"), "utf8"));

    mkdirSync(EVID, { recursive: true });
    for (let i = 0; i < CAM_TARGETS.length; i++) {
      const s = await page.evaluate(`window.__gtp.shot(${i})`);
      const p = join(EVID, `groundtex-wiring-${LABEL}-cam${i}.png`);
      saveDataUrl(s.url, p);
      result.shots[`cam${i}`] = { path: p, groundY: s.groundY, cam: s.cam };
    }
    await browser.close();
    result.pass = result.texture.width > 0 && result.sourcePins.uvScaleIs4m && result.sourcePins.groundtexImport === false;
  } finally {
    vite.kill("SIGTERM");
  }
  finish();
}

function finish() {
  const out = join(EVID, `groundtex-wiring-probe-${LABEL}.json`);
  mkdirSync(EVID, { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(`[groundtex-wiring-probe] label=${LABEL} pass=${result.pass} → ${out}`);
  if (result.errors.length) console.log(`errors: ${JSON.stringify(result.errors)}`);
  process.exit(0);
}

LABEL === "after" ? runAfter() : runBefore();

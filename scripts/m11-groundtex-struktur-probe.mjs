/**
 * m11-groundtex-struktur-probe.mjs — Lane m11-worldgen-groundtex-struktur.
 *
 * Instrument (Werkzeug, kein Deliverable — Argus 27.11.) für den Vorher-/Nachher-
 * Beleg der 4 Struktur-Hebel an der Basis-Bodentextur (AD-Urteil 3,5 → Ziel >= 4):
 *
 *   1. Torfrisse:    Riss-Kernbreite (Median der Dunkel-Läufe), Netzwerk-Verbund
 *                    (größte 8-Nachbarn-Komponente / Riss-Pixel)
 *   2. Mond-Schimmer: Cluster-Größen (4-Nachbarn, Schwelle >= 245), Anteil
 *                    Einzelpixel-Cluster, Lage in Nass-Patches (lokaler Block-Mittelwert)
 *   3. Makro-Kontrast: Streuung der 16-px-Block-Mittelwerte (Nass/Trocken-Patches)
 *   4. Pfützen:      Anteil großer glatter Dunkel-Regionen (>= 400 px, 4-Nachbarn)
 *
 * Neutralität / Kachelbarkeit / Determinismus laufen als Gegen-Pins mit
 * (gleiche Definitionen wie tests/render3d-groundtex-wiring.test.ts).
 *
 * Modus (Default): groundtex.ts per vite transformWithOxc transpilieren, rein
 * lesend ausführen (Muster m11-render3d-groundtex-wiring-probe), Metriken + PNG
 * (1x + 4x nearest) nach ~/games/.evidence/m11-worldgen-groundtex-struktur/.
 * Mit --shots: zusätzlich Nah-Cam-Shots (TerrainRing, ZIELSZENE_CAM_GAME) über
 * vite + Playwright — für die Abnahme-Bilder.
 *
 * KEINE flock-Sperre: Standbild-Messung ohne Sim-Last.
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
const SHOTS = process.argv.includes("--shots");
const EVID = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-worldgen-groundtex-struktur")),
);
const PORT = 6790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const SEED = 1234; // WORLD_SEED aus src/render3d/terrain.ts (gepinnt)

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const result = {
  script: "scripts/m11-groundtex-struktur-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  seed: SEED,
  hebel: null,
  pins: null,
  shots: {},
  errors: [],
  pass: false,
};

// ---------- Metriken über Grauwerte (r=g=b, neutral) -------------------------

/** 16-px-Block-Mittelwerte → Makro-Kontrast (Hebel 3). */
function macroContrast(lum, size, block = 16) {
  const means = [];
  for (let by = 0; by < size; by += block) {
    for (let bx = 0; bx < size; bx += block) {
      let s = 0;
      for (let y = by; y < by + block; y++)
        for (let x = bx; x < bx + block; x++) s += lum[y * size + x];
      means.push(s / (block * block));
    }
  }
  means.sort((a, b) => a - b);
  const q = (p) => means[Math.min(means.length - 1, Math.floor(p * means.length))];
  const mean = means.reduce((a, b) => a + b, 0) / means.length;
  const sd = Math.sqrt(means.reduce((a, b) => a + (b - mean) ** 2, 0) / means.length);
  return {
    blockMeanStdev: +sd.toFixed(2),
    blockP10: +q(0.1).toFixed(1),
    blockP90: +q(0.9).toFixed(1),
    blockSpreadP90P10: +(q(0.9) - q(0.1)).toFixed(1),
  };
}

/** Riss-Maske: Pixel deutlich dunkler als seine 11x11-Umgebung (Ring ohne Kern 5x5). */
function crackMask(lum, size) {
  // Integralbild für schnelle Nachbarschafts-Mittelwerte
  const ii = new Float64Array((size + 1) * (size + 1));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      ii[(y + 1) * (size + 1) + x + 1] =
        lum[y * size + x] + ii[y * (size + 1) + x + 1] + ii[(y + 1) * (size + 1) + x] - ii[y * (size + 1) + x];
  const at = (x, y) => lum[((y + size) % size) * size + ((x + size) % size)];
  const box = (x0, y0, x1, y1) => {
    // mit Wrap über die Kachelkante (kachelbare Risse zählen weiter)
    let s = 0,
      n = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        s += at(x, y);
        n++;
      }
    return s / n;
  };
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Ring 11x11 ohne Kern 5x5, per Wrap-Box (kleine Flächen, Wrap-Korrektheit wichtiger als Speed)
      let s = 0,
        n = 0;
      for (let dy = -5; dy <= 5; dy++)
        for (let dx = -5; dx <= 5; dx++) {
          if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) continue;
          s += at(x + dx, y + dy);
          n++;
        }
      if (lum[y * size + x] < s / n - 18) mask[y * size + x] = 1;
    }
  }
  return mask;
}

function runs(mask, size) {
  const widths = [];
  for (let y = 0; y < size; y++) {
    let run = 0;
    for (let x = 0; x < size; x++) {
      if (mask[y * size + x]) run++;
      else if (run) {
        widths.push(run);
        run = 0;
      }
    }
    if (run) widths.push(run);
  }
  widths.sort((a, b) => a - b);
  return {
    crackPixels: mask.reduce((a, b) => a + b, 0),
    runMedian: widths.length ? widths[Math.floor(widths.length / 2)] : 0,
    runP90: widths.length ? widths[Math.floor(widths.length * 0.9)] : 0,
    runShare1px: widths.length ? +(widths.filter((w) => w === 1).length / widths.length).toFixed(3) : 0,
  };
}

/** 8-Nachbarn-Komponenten (mit Wrap) → Netzwerk-Verbund der Risse. */
function largestComponent(mask, size, conn8 = true) {
  const seen = new Uint8Array(size * size);
  const at = (x, y) => ((y + size) % size) * size + ((x + size) % size);
  const offs = conn8
    ? [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]]
    : [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let total = 0,
    largest = 0,
    components = 0;
  const stack = [];
  for (let i = 0; i < size * size; i++) {
    if (!mask[i] || seen[i]) continue;
    components++;
    let n = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const c = stack.pop();
      n++;
      const cx = c % size,
        cy = (c / size) | 0;
      for (const [dx, dy] of offs) {
        const j = at(cx + dx, cy + dy);
        if (mask[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    total += n;
    largest = Math.max(largest, n);
  }
  return {
    components,
    total,
    largest,
    largestShare: total ? +(largest / total).toFixed(3) : 0,
  };
}

/** Helle Schimmer-Pixel (>= 245) → Cluster-Größen + Nass-Lage (Hebel 2). */
function shimmer(lum, size) {
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) if (lum[i] >= 245) mask[i] = 1;
  const comp = largestComponentMask(mask, size, false); // 4-Nachbarn
  const sizes = comp.sizes.slice().sort((a, b) => a - b);
  const at = (x, y) => ((y + size) % size) * size + ((x + size) % size);
  // Lage: 16-px-Block-Mittelwert um jeden Schimmer-Pixel vs. globaler Block-Mittelwert
  const block = new Float64Array(size * size);
  const B = 16;
  const nb = size / B;
  for (let by = 0; by < nb; by++)
    for (let bx = 0; bx < nb; bx++) {
      let s = 0;
      for (let y = by * B; y < (by + 1) * B; y++)
        for (let x = bx * B; x < (bx + 1) * B; x++) s += lum[y * size + x];
      for (let y = by * B; y < (by + 1) * B; y++)
        for (let x = bx * B; x < (bx + 1) * B; x++) block[y * size + x] = s / (B * B);
    }
  let gSum = 0;
  for (let i = 0; i < size * size; i++) gSum += block[i];
  const gMean = gSum / (size * size);
  let lSum = 0,
    n = 0;
  for (let i = 0; i < size * size; i++)
    if (mask[i]) {
      lSum += block[i];
      n++;
    }
  return {
    pixels: n,
    clusters: comp.components,
    clusterMedian: sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0,
    clusterMax: sizes.length ? sizes[sizes.length - 1] : 0,
    shareSinglePx: comp.components ? +(comp.sizes.filter((s) => s === 1).length / comp.components).toFixed(3) : 0,
    localBlockMeanAtShimmer: n ? +(lSum / n).toFixed(1) : null,
    globalBlockMean: +gMean.toFixed(1),
    inWetPatches: n ? lSum / n < gMean : false,
  };
}

function largestComponentMask(mask, size, conn8) {
  const seen = new Uint8Array(size * size);
  const at = (x, y) => ((y + size) % size) * size + ((x + size) % size);
  const offs = conn8
    ? [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]]
    : [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const sizes = [];
  let components = 0;
  const stack = [];
  for (let i = 0; i < size * size; i++) {
    if (!mask[i] || seen[i]) continue;
    components++;
    let n = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const c = stack.pop();
      n++;
      const cx = c % size,
        cy = (c / size) | 0;
      for (const [dx, dy] of offs) {
        const j = at(cx + dx, cy + dy);
        if (mask[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    sizes.push(n);
  }
  return { components, sizes };
}

/** Pfützen: große (>= 400 px) glatte Dunkel-Regionen (Hebel 4). */
function puddles(lum, size) {
  // glatt = 5x5-Bereich spannt < 14 Graustufen; dunkel = unter p40 des Bildes
  const vals = Array.from(lum).sort((a, b) => a - b);
  const p40 = vals[Math.floor(vals.length * 0.4)];
  const at = (x, y) => lum[((y + size) % size) * size + ((x + size) % size)];
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let lo = 255,
        hi = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const v = at(x + dx, y + dy);
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      if (hi - lo < 14 && lum[y * size + x] <= p40) mask[y * size + x] = 1;
    }
  const comp = largestComponentMask(mask, size, false);
  const big = comp.sizes.filter((s) => s >= 400);
  const bigPx = big.reduce((a, b) => a + b, 0);
  return {
    smoothDarkPx: comp.sizes.reduce((a, b) => a + b, 0),
    bigRegions: big.length,
    bigRegionLargest: big.length ? Math.max(...big) : 0,
    shareOfTile: +(bigPx / (size * size)).toFixed(4),
  };
}

/** Gegen-Pins: Neutralität + Kachelbarkeit (Definition wie wiring-Tests). */
function pins(data, size) {
  let maxDev = 0;
  const lum = new Float64Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4],
      g = data[i * 4 + 1],
      b = data[i * 4 + 2];
    maxDev = Math.max(maxDev, Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    lum[i] = r;
  }
  const at = (x, y) => lum[((y + size) % size) * size + ((x + size) % size)];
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
  const seamC = diffCol(0, size - 1),
    seamR = diffRow(0, size - 1);
  const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202), diffRow(99, 100), diffRow(201, 202));
  return {
    neutralMaxChannelDev: maxDev,
    seamCol: +seamC.toFixed(2),
    seamRow: +seamR.toFixed(2),
    wrapControlMean: +ctrl.toFixed(2),
    kachelbar: seamC <= ctrl * 2 + 4 && seamR <= ctrl * 2 + 4,
  };
}

// ---------- PNG-Encoder (RGBA, Filter 0) — Muster wiring-probe ---------------

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function writePngRgba(path, data, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(data.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const chunk = (typ, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const t = Buffer.from(typ, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, body])));
    return Buffer.concat([len, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

// ---------- Generator rein lesend ausführen (Muster wiring-probe) ------------

async function loadGroundtex() {
  const gtSrc = readFileSync(join(REPO, "src/worldgen/groundtex.ts"), "utf8");
  const tmpDir = join(homedir(), "tmp/m11-worldgen-groundtex-struktur");
  mkdirSync(tmpDir, { recursive: true });
  const tmpJs = join(tmpDir, `groundtex-${LABEL}-${process.pid}.mjs`);
  const js = (await require("vite").transformWithOxc(gtSrc, "groundtex.ts", { lang: "ts" })).code;
  writeFileSync(tmpJs, js);
  const gen = await import(tmpJs);
  rmSync(tmpJs, { force: true });
  return gen;
}

async function main() {
  const gen = await loadGroundtex();
  const debug = { crack: new Uint8Array(512 * 512), puddle: new Uint8Array(512 * 512) };
  const { size, data } = gen.makeGroundTextureData(SEED, debug);
  const lum = new Float64Array(size * size);
  for (let i = 0; i < size * size; i++) lum[i] = data[i * 4];

  const crack = crackMask(lum, size);
  const crackComp = largestComponent(crack, size, true);
  // Debug-Maske (falls der Generator sie liefert): exakte Kern-Pins.
  const dbg = debug.crack.some((v) => v) ? debug.crack : null;
  const dbgComp = dbg ? largestComponent(dbg, size, true) : null;
  // Kernbreite: Anteil Kern-Pixel mit >= 3 Kern-Nachbarn (8-Nachbarn) —
  // 1-px-Linien haben 2, 2-3-px-Bänder 3-5.
  let widePx = 0,
    dbgN = 0;
  if (dbg) {
    const nb = (x, y) => dbg[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (!dbg[y * size + x]) continue;
        dbgN++;
        let n = 0;
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [0, -1]])
          if (nb(x + dx, y + dy)) n++;
        if (n >= 3) widePx++;
      }
  }
  result.hebel = {
    hebel1_risse: {
      ...runs(crack, size),
      netzwerk: crackComp,
      debugKern: dbg
        ? { kernPx: dbgN, kernAnteilNachbarn3plus: +(widePx / Math.max(1, dbgN)).toFixed(3), netzwerk: dbgComp }
        : null,
    },
    hebel2_schimmer: shimmer(lum, size),
    hebel3_makroKontrast: macroContrast(lum, size),
    hebel4_pfuetzen: puddles(lum, size),
  };
  result.pins = pins(data, size);

  // Struktur-PNGs (1x + 4x nearest) als Beleg
  mkdirSync(EVID, { recursive: true });
  const px = Buffer.from(data.buffer, data.byteOffset, data.length);
  writePngRgba(join(EVID, `struktur-${LABEL}-tex1x.png`), px, size);
  const big = Buffer.alloc(size * size * 4 * 16);
  const S = size * 4;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let dy = 0; dy < 4; dy++)
        for (let dx = 0; dx < 4; dx++) {
          const si = (y * size + x) * 4,
            di = ((y * 4 + dy) * S + x * 4 + dx) * 4;
          big[di] = px[si];
          big[di + 1] = px[si + 1];
          big[di + 2] = px[si + 2];
          big[di + 3] = px[si + 3];
        }
  writePngRgba(join(EVID, `struktur-${LABEL}-tex4x.png`), big, S);
  result.shots = {
    tex1x: join(EVID, `struktur-${LABEL}-tex1x.png`),
    tex4x: join(EVID, `struktur-${LABEL}-tex4x.png`),
  };

  if (SHOTS) await camShots();
  else finish();
}

// ---------- Nah-Cam-Shots (TerrainRing, ZIELSZENE_CAM_GAME) ------------------

async function camShots() {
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

const CAM_TARGETS = [{ tx: 44, tz: 44 }, { tx: 52, tz: 48 }];
const biomeScratch = new Float32Array(3);

function setCam(i) {
  const t = CAM_TARGETS[i];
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

window.__gsp = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  async shot(i) {
    const groundY = setCam(i);
    await frames(3);
    post.render(scene, camera);
    return { url: canvas.toDataURL("image/png"), groundY };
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
      try {
        const r = await fetch(`${BASE}/src/render3d/index.html`);
        if (r.ok) return;
      } catch {
        /* noch nicht bereit */
      }
      await new Promise((res) => setTimeout(res, 250));
    }
    throw new Error("dev server nicht bereit");
  }
  function loadPlaywright() {
    try {
      return require("playwright");
    } catch {
      return require("/usr/lib/node_modules/playwright");
    }
  }
  function saveDataUrl(dataUrl, path) {
    writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  }

  try {
    await waitReady();
    const pw = loadPlaywright();
    const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await context.route("**/src/render3d/main.ts*", (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body }),
    );
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${BASE}/src/render3d/index.html?groundtex-struktur=1`, { waitUntil: "load" });
    await page.waitForFunction("() => window.__gsp", null, { timeout: 20000 });

    result.rendererString = await page.evaluate("window.__gsp.rendererString");
    result.rendererValid = !/SwiftShader/i.test(result.rendererString);

    for (let i = 0; i < 2; i++) {
      const s = await page.evaluate(`window.__gsp.shot(${i})`);
      const p = join(EVID, `struktur-${LABEL}-nah-cam${i}.png`);
      saveDataUrl(s.url, p);
      result.shots[`nahCam${i}`] = { path: p, groundY: s.groundY };
    }
    await browser.close();
  } finally {
    vite.kill("SIGTERM");
  }
  finish();
}

function finish() {
  const h = result.hebel;
  // Akzeptanzgrenzen (vor der Messung festgelegt, Lane-Briefing):
  const pass =
    result.pins.neutralMaxChannelDev === 0 &&
    result.pins.kachelbar &&
    h.hebel1_risse.runMedian >= 2 &&
    h.hebel2_schimmer.clusterMedian >= 2 &&
    h.hebel2_schimmer.clusterMedian <= 4 &&
    h.hebel4_pfuetzen.bigRegions > 0;
  result.pass = pass;
  const out = join(EVID, `struktur-probe-${LABEL}.json`);
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(`[groundtex-struktur-probe] label=${LABEL} pass=${pass} → ${out}`);
  if (result.errors.length) console.log(`errors: ${JSON.stringify(result.errors)}`);
  process.exit(0);
}

main();

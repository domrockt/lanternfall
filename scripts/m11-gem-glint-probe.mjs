/**
 * m11-gem-glint-probe.mjs — Lane m11-render3d-gem-glint-optik (K1/K3).
 *
 * Verify-first Bedarf aus der AD-/Reviewer-Bilanz von m11-render3d-wisp-
 * glimmer-dither: im AD-Belegbild fielen „weiße/amber Strichel“ auf — als
 * Hypothese XP-Gem-Pickup-Glints aus dem pickups-Layer (pickups.ts Sparkle
 * candleWhite/lanternWhite, Rezept-Muss „GENAU 1 px nahe der Achse“, blinkt
 * ~30 % duty per Shader). Frage: liegen die Strichel im gepinnten Rezept-
 * Design oder liest der Glint zu groß/dicht/hart (Chaos-Minute-25)?
 * NICHT blind am Rezept drehen — erst messen.
 *
 * K1-Grundlage (Recherche): der PickupsLayer ist im Spiel-Entry (main.ts)
 * NICHT verdrahtet — dort rendert nur der PowerupsLayer. Deshalb zwei
 * getrennte Teile:
 *
 * TEIL A + B1 (Layer-Niveau, eigener Probe-Entry wie Vorgänger-Lane
 * m11-render3d-pickups-gems-bind — main.ts bleibt fremder Claim):
 *  - A: REAL gebauter Atlas (CanvasTexture): je Zelle Anzahl + Position der
 *    Sparkle-Klasse (exakte Palette candleWhite 0xf2edd8 / lanternWhite
 *    0xfff8e6). Muss: Gems GENAU 1 px nahe der Achse, Herz 2 Rim-Glints,
 *    Elite 1 px (+ Glow-Halo, NICHT Sparkle-Klasse). Fragment-Shader:
 *    Blink-Konstanten (step-Schwelle s, uTime-Frequenz f) → nominelle Duty.
 *  - B1: deterministische Frame-Sequenz (renderAt(t), 16 × 90 ms ≈ 2.16
 *    Blink-Perioden) an 3 Distanzankern (nah 4.5 m / mitte 14 m / fern 26 m)
 *    + Herz. Glint-Erkennung über TEMPELLEN Swing (nur die Sparkle-Klasse
 *    blinkt; Glow-Halos statisch, Körperfarben gesättigt): lumaSwing ≥ 50,
 *    sat(ON) ≤ 0.35, maxCh ≥ 140 → CCL → je Glint Größe (maxDim px), Duty,
 *    Luma/Sat vs. 4-px-Umfeld, Zuordnung zum projizierten Gem (texelPx =
 *    Spriteshöhe/32).
 *  - Dichte: Glint-Pixel-Anteil am Frame.
 *
 * TEIL B2 (Spiel-Frame, dist ?sim=bind, ground-Kamera):
 *  - Beleg, ob der PickupsLayer im Spiel-Entry existiert (__lf3dPickups).
 *  - Blink-Glint-Messung im echten Spiel-Frame (16 × 90 ms Echtzeit): alle
 *    blinkenden fast-neutralen Blobs werden reportet — mit Befund zur
 *    Herkunft (kann bei fehlender Verdrahtung NICHT aus pickups.ts stammen).
 *
 * Gates (VOR der Messung gepinnt):
 *   G1-atlas      Gems je GENAU 1 Sparkle-px nahe der Achse (|dx| ≤ 2 Texel),
 *                 Herz 2 Rim-px, Elite 1 px — Rezept-Muss.
 *   G2-duty-src   nominelle Shader-Duty = 0.30 (Schwelle 0.7, freq 1.5).
 *   G3-duty-frame je verfolgtem Glint Duty ∈ [0.15, 0.45] (Sampling-Jitter
 *                 um 0.30).
 *   G4-size       je zugeordnetem Glint maxDim ≤ 2 × texelPx + 2 px
 *                 (1-Texel-Rezept bei nearest Upscale + Post-Schärfe).
 *   G5-density    Glint-Pixel-Anteil ≤ 1 % am Frame.
 *   G6-renderer   kein SwiftShader/llvmpipe, 0 JS-Fehler (beide Entries).
 *   G7-wiring     DOKU-Gate: PickupsLayer im Spiel-Entry verdrahtet?
 *                 (false = Befund, kein Fail der Layer-Optik — aber die
 *                 Strichel im Spiel-Frame stammen dann NICHT aus pickups.ts.)
 * Konform (G1–G6) + G7=false → K2b: dokumentiertes Ok für die Layer-Optik;
 * Strichel-Bedarf an die echte Quelle melden. G1–G6 rot → K2a-Hebel.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-gem-glint-optik/ (kein Deliverable);
 * --shots <dir> kopiert zusätzlich Abnahme-Crops (nur nachher).
 *
 * Ausführen: npm run build && npx tsx scripts/m11-gem-glint-probe.mjs --tag=vorher
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-gem-glint-optik");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < process.argv.length && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.split("=").slice(1).join("=") : fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-gem-glint-optik")));
const SHOTS = arg("shots", null); // z. B. shots/abnahme (nur Abnahme-Tag)
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNT ------------------------------------------------------------
const PINNED = {
  probeCam: { eye: [0, 1.6, 0], target: [0, 0.6, -10], fov: 30 },
  // Distanzanker (Meter, entlang −z, versetzt zur Trennung) + Bestückung:
  // nah = Elite-DEATH (aux → 1 gewürfelt + 2 große Elite-Kristalle),
  // nah2 = 2 Standard-DEATH + Herz, mitte = 2 Standard-DEATH, fern = 1.
  anchors: [
    { key: "nah", zM: -4.5, xM: 0.0, deaths: 1, elite: true, heart: false },
    { key: "nah2", zM: -6.5, xM: 1.0, deaths: 2, elite: false, heart: true },
    { key: "mitte", zM: -14, xM: -0.5, deaths: 2, elite: false, heart: false },
    { key: "fern", zM: -26, xM: 0.5, deaths: 1, elite: false, heart: false },
  ],
  anchorBaseY: 0.25, // Projektionshöhe (Hover + Bob-Mitte)
  sparklePalette: { candleWhite: 0xf2edd8, lanternWhite: 0xfff8e6 },
  axisTolTexels: 2, // „nahe der Achse“ (Rezept)
  seq: { frames: 16, stepS: 0.09, note: "1.44 s ≈ 2.16 Blink-Perioden (f = 1.5 Hz)" },
  blink: { lumaOnMin: 70, satOnMax: 0.35, maxChMin: 140, staticDutyMin: 0.875, trackR: 2, note: "Per-Frame-Blobs hell/fast-neutral; Tracks nach Position; duty ≥ 0.875 = statisch (Facette/Halo), sonst Blink-Glint" },
  dutyGate: [0.15, 0.45],
  sizeGateFactor: 2, // maxDim ≤ factor × texelPx + 2 px
  densityGateShare: 0.01, // 1 % des Frames
  gemHeightM: { small: 0.429, medium: 0.55, large: 0.7975, elite: 0.8355, heart: 0.9 }, // pickups.ts
  pxPerMeter: 32, // sim/units.ts
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-gem-glint-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  pinned: PINNED,
  partA: null,
  partB1: null,
  partB2: null,
  gates: [],
  errors: [],
  pass: false,
};
mkdirSync(OUT, { recursive: true });

// Projektion (three.js lookAt-Konvention, Muster m11-wisp-glimmer-probe).
const [ex, ey, ez] = PINNED.probeCam.eye;
const [tx, ty, tz] = PINNED.probeCam.target;
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const zAxis = norm([ex - tx, ey - ty, ez - tz]);
const xAxis = norm(cross([0, 1, 0], zAxis));
const yAxis = cross(zAxis, xAxis);
const tanF = Math.tan((PINNED.probeCam.fov * Math.PI) / 360);
const aspect = VW / VH;
const project = (x, y, z) => {
  const d = [x - ex, y - ey, z - ez];
  const vz = d[0] * zAxis[0] + d[1] * zAxis[1] + d[2] * zAxis[2];
  if (vz >= -0.5) return null;
  const vx = d[0] * xAxis[0] + d[1] * xAxis[1] + d[2] * xAxis[2];
  const vy = d[0] * yAxis[0] + d[1] * yAxis[1] + d[2] * yAxis[2];
  return {
    sx: ((vx / -vz) / (tanF * aspect) + 1) / 2 * VW,
    sy: (1 - (vy / -vz) / tanF) / 2 * VH,
    distM: Math.hypot(d[0], d[1], d[2]),
  };
};

const PPM = PINNED.pxPerMeter;

// ============================ Probe-Entry (rolldown) ===========================
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);
const rel = relative(TMP, REPO).split("\\").join("/");
const entry = join(TMP, "probe-entry.js");
writeFileSync(
  entry,
  `import * as THREE from "three";
import { PickupsLayer } from "${rel}/src/render3d/pickups.ts";

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setSize(${VW}, ${VH}, false);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(${PINNED.probeCam.fov}, ${VW} / ${VH}, 0.5, 300);
camera.position.set(${PINNED.probeCam.eye.join(", ")});
camera.lookAt(${PINNED.probeCam.target.join(", ")});

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshLambertMaterial({ color: 0x1e2a3a }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
scene.add(new THREE.AmbientLight(0xb8c4c2, 0.7));
const key = new THREE.DirectionalLight(0xfff8e6, 0.6);
key.position.set(-4, 8, -2);
scene.add(key);

const layer = new PickupsLayer(scene, { heightAt: () => 0 });
const lantern = new THREE.Vector3(0, 1.2, -5);
const PX = ${PPM};
const ANCHORS = ${JSON.stringify(PINNED.anchors)};
// Bestückung über den ECHTEN Ereignisvertrag (drainEvents): Elite = 1
// DEATH-Event → gemSizesForDeath(rng, true) = 1 gewürfelt + 2 große Elite-
// Kristalle (gestapelt am Todespunkt = echtes Drop-Verhalten). Standard-
// Drops je eigenem Event mit Offset (trennbar im Frame). Sizes via
// Layer-RNG (PICKUP_BIND_SEED, deterministisch).
const ring = {
  evs: [],
  get count() { return this.evs.length; },
  peek(i) { return this.evs[i]; },
  drain() { this.evs = []; },
};
for (const a of ANCHORS) {
  for (let i = 0; i < a.deaths; i++) {
    ring.evs.push({ kind: 1, tick: 0, index: -1, x: Math.round((a.xM + (a.elite ? 0 : i * 0.25)) * PX), y: Math.round(a.zM * PX), aux: a.elite ? 1 : 0 });
  }
  if (a.heart) ring.evs.push({ kind: 3, tick: 0, index: -1, x: Math.round((a.xM + 0.45) * PX), y: Math.round(a.zM * PX), aux: 0 });
}
layer.drainEvents(ring);
// stepSim fern vom Feld (kein Sog): Spieler 100 m weg.
layer.stepSim(1 / 60, 100 * PX, 100 * PX);

function renderAt(t) {
  layer.render(lantern, t);
  renderer.render(scene, camera);
}
function rendererString() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch { return "unknown"; }
}
renderAt(0);
window.__glint = { layer, rendererString, renderAt, uniforms: layer.mesh.material.uniforms, fragShader: layer.mesh.material.fragmentShader };
`,
);

let bundleOk = false;
try {
  const { rolldown } = await import("rolldown");
  const { dirname, resolve: resolvePath } = await import("node:path");
  const pngStub = {
    name: "probe-png",
    // worldfield.ts importiert eine PNG-Textur — für den Layer-Level-Entry
    // ohne Weltdaten genügt ein Stub (heightAt ist gestubt).
    load(id) {
      if (id.endsWith(".png")) return { code: 'export default "";', map: null };
      return null;
    },
  };
  const rawPlugin = {
    name: "probe-raw",
    transform(code, id) {
      if (!code.includes("?raw")) return null;
      return code.replace(
        /^import (\w+) from "([^"]+)\?raw";?$/gm,
        (_m, name, src) =>
          `const ${name} = ${JSON.stringify(readFileSync(resolvePath(dirname(id), src), "utf8"))};`,
      );
    },
  };
  const bundle = await rolldown({ input: entry, plugins: [pngStub, rawPlugin] });
  await bundle.write({ dir: TMP, format: "esm", entryFileNames: "probe-bundle.js" });
  writeFileSync(join(TMP, "probe.html"), `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="./probe-bundle.js"></script></body></html>\n`);
  bundleOk = true;
} catch (err) {
  result.errors.push(`rolldown-Bundle fehlgeschlagen: ${err}`);
}

// ============================ Mess-Helfer (Browser) ============================
const GLINT_METRIC = `
  async (a) => {
    const imgs = [];
    for (const u of a.dataUrls) {
      const img = new Image(); img.src = u; await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      imgs.push(ctx.getImageData(0, 0, img.width, img.height).data);
    }
    const w = a.w, h = a.h, F = imgs.length;
    const { satOnMax, maxChMin, lumaOnMin } = a.blink;
    // Per-Frame-Blobs: helle, fast neutrale Pixel (Glint + helle Fasseten).
    const blobs = [];
    for (let f = 0; f < F; f++) {
      const d = imgs[f];
      const mask = new Int32Array(w * h);
      const luma = new Float32Array(w * h);
      const satA = new Float32Array(w * h);
      for (let p = 0; p < w * h; p++) {
        const i = p * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        luma[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        satA[p] = mx === 0 ? 0 : (mx - mn) / mx;
        mask[p] = (mx >= maxChMin && luma[p] >= lumaOnMin && satA[p] <= satOnMax) ? -2 : -1;
      }
      let id = 0;
      for (let p = 0; p < w * h; p++) {
        if (mask[p] !== -2) continue;
        const bid = id++;
        const stack = [p]; mask[p] = bid;
        const pixels = [];
        while (stack.length) {
          const q = stack.pop();
          const qx = q % w, qy = (q / w) | 0;
          pixels.push(q);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = qx + dx, ny = qy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const np = ny * w + nx;
            if (mask[np] === -2) { mask[np] = bid; stack.push(np); }
          }
        }
        let sx = 0, sy = 0;
        let x0 = w, x1 = 0, y0 = h, y1 = 0;
        let onLuma = 0, onSat = 0;
        for (const q of pixels) {
          const qx = q % w, qy = (q / w) | 0;
          sx += qx; sy += qy;
          x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy);
          onLuma += luma[q]; onSat += satA[q];
        }
        onLuma /= pixels.length; onSat /= pixels.length;
        let ringN = 0, ringLuma = 0, ringSat = 0;
        const rx0 = Math.max(0, x0 - 4), rx1 = Math.min(w - 1, x1 + 4), ry0 = Math.max(0, y0 - 4), ry1 = Math.min(h - 1, y1 + 4);
        for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
          if (mask[y * w + x] === bid) continue;
          ringN++; ringLuma += luma[y * w + x]; ringSat += satA[y * w + x];
        }
        blobs.push({
          frame: f, cx: Number((sx / pixels.length).toFixed(1)), cy: Number((sy / pixels.length).toFixed(1)),
          px: pixels.length, maxDim: Math.max(x1 - x0 + 1, y1 - y0 + 1),
          onLuma: Number(onLuma.toFixed(1)), onSat: Number(onSat.toFixed(3)),
          ringLuma: ringN ? Number((ringLuma / ringN).toFixed(1)) : null,
          ringSat: ringN ? Number((ringSat / ringN).toFixed(3)) : null,
        });
      }
    }
    return blobs;
  }
`;;

async function measureGlints(page, dataUrls, w, h) {
  return page.evaluate(`(${GLINT_METRIC})(${JSON.stringify({ dataUrls, w, h, blink: PINNED.blink })})`);
}

/**
 * Node-seitiges Tracking: Blobs über Frames zu Tracks clustern (Position),
 * statisch (duty ≥ 0.875: Facetten/Halos) vs. blinkend (Glint-Kandidaten).
 * anchorOf: (blob) => { key, texelPx, trackR } | null.
 */
function trackBlobs(blobs, frames, anchorOf) {
  const tracks = [];
  for (const b of blobs) {
    const a = anchorOf(b);
    const tr = a ? Math.max(PINNED.blink.trackR, (a.texelPx ?? 1) * 2) : PINNED.blink.trackR;
    let best = null, bd = Infinity;
    for (const t of tracks) {
      if (t.anchor !== (a ? a.key : null)) continue;
      const d = Math.hypot(t.cx - b.cx, t.cy - b.cy);
      if (d < bd) { bd = d; best = t; }
    }
    if (best && bd <= tr) {
      best.n += 1;
      best.cx = Number(((best.cx * (best.n - 1) + b.cx) / best.n).toFixed(1));
      best.cy = Number(((best.cy * (best.n - 1) + b.cy) / best.n).toFixed(1));
      best.frames.add(b.frame);
      best.blobs.push(b);
    } else {
      tracks.push({ anchor: a ? a.key : null, texelPx: a ? a.texelPx ?? null : null, cx: b.cx, cy: b.cy, n: 1, frames: new Set([b.frame]), blobs: [b] });
    }
  }
  for (const t of tracks) {
    t.duty = Number((t.frames.size / frames).toFixed(3));
    t.static = t.duty >= PINNED.blink.staticDutyMin;
    const dims = t.blobs.map((b) => b.maxDim).sort((x, y) => x - y);
    t.maxDimMedian = dims[Math.floor(dims.length / 2)];
    t.maxDimMax = dims[dims.length - 1];
    t.pxMedian = t.blobs.map((b) => b.px).sort((x, y) => x - y)[Math.floor(dims.length / 2)];
    t.onLuma = Number((t.blobs.reduce((s, b) => s + b.onLuma, 0) / t.blobs.length).toFixed(1));
    t.onSat = Number((t.blobs.reduce((s, b) => s + b.onSat, 0) / t.blobs.length).toFixed(3));
    t.ringLuma = Number((t.blobs.reduce((s, b) => s + (b.ringLuma ?? 0), 0) / t.blobs.length).toFixed(1));
    delete t.blobs;
    delete t.n;
    t.frames = [...t.frames].sort((x, y) => x - y);
  }
  return tracks;
}

// ============================ TEIL A + B1 (Probe-Entry) ========================
const B1 = { rendererString: null, rendererValid: false, jsErrors: 0, glints: [], crops: [] };
result.partB1 = B1;

if (bundleOk) {
  const port = 5800 + Math.floor(Math.random() * 200);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", TMP], { stdio: "ignore" });
  let browser = null;
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch(`${base}/probe-bundle.js`); if (r.ok) break; } catch { /* bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    let pw;
    try { pw = require("playwright"); } catch { pw = require("/usr/lib/node_modules/playwright"); }
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await context.newPage();
    page.on("pageerror", (e) => { B1.jsErrors++; result.errors.push(`B1 pageerror: ${e}`); });
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) { B1.jsErrors++; result.errors.push(`B1 console: ${m.text()}`); }
    });
    await page.goto(`http://127.0.0.1:${port}/probe.html`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__glint, null, { timeout: 15000 });
    await page.evaluate(() => window.__glint.renderAt(0));

    // ---------- TEIL A: Atlas + Shader (Quell-Niveau) ---------------------------
    result.partA = await page.evaluate((P) => {
      const u = window.__glint.uniforms;
      const shader = String(window.__glint.fragShader ?? "");
      const m = shader.match(/step\(([\d.]+),\s*fract\(uTime\s*\*\s*([\d.]+)/);
      const dutySrc = m ? { threshold: Number(m[1]), freqHz: Number(m[2]), nominalDuty: Number((1 - Number(m[1])).toFixed(3)) } : null;
      const atlas = u.uAtlas.value.image;
      const ctx = atlas.getContext("2d");
      const w = atlas.width, h = atlas.height;
      const d = ctx.getImageData(0, 0, w, h).data;
      const hex = (v) => v.toString(16).padStart(2, "0");
      const targets = Object.fromEntries(Object.entries(P.sparklePalette).map(([k, v]) => [k, [parseInt(hex(v).slice(0, 2), 16), parseInt(hex(v).slice(2, 4), 16), parseInt(hex(v).slice(4, 6), 16)]]));
      const cell = P.cellPx;
      const cells = [];
      for (let ci = 0; ci * cell < w; ci++) {
        const found = { candleWhite: [], lanternWhite: [] };
        for (let y = 0; y < h; y++) for (let x = ci * cell; x < (ci + 1) * cell; x++) {
          const i = (y * w + x) * 4;
          for (const [k, rgb] of Object.entries(targets)) {
            if (d[i] === rgb[0] && d[i + 1] === rgb[1] && d[i + 2] === rgb[2]) found[k].push({ x: x - ci * cell, y });
          }
        }
        cells.push({ cell: ci, candleWhite: found.candleWhite, lanternWhite: found.lanternWhite });
      }
      return { dutySrc, atlas: { w, h, cell }, cells };
    }, { sparklePalette: PINNED.sparklePalette, cellPx: 32 });

    // ---------- TEIL B1: deterministische Frame-Sequenz -------------------------
    const seqDir = resolve(OUT, `frames-${TAG}-layer`);
    mkdirSync(seqDir, { recursive: true });
    const frameFiles = [];
    for (let f = 0; f < PINNED.seq.frames; f++) {
      await page.evaluate((t) => window.__glint.renderAt(t), Number((f * PINNED.seq.stepS).toFixed(4)));
      const file = resolve(seqDir, `frame${String(f).padStart(2, "0")}.png`);
      await page.screenshot({ path: file });
      frameFiles.push(file);
    }

    // Projektionen der Bestückung (Basis je Anker).
    const projected = PINNED.anchors.map((a) => {
      const pr = project(a.xM, PINNED.anchorBaseY, a.zM);
      const spritePx = Number((PINNED.gemHeightM.medium * VH / (2 * pr.distM * tanF)).toFixed(1));
      return { key: a.key, xM: a.xM, zM: a.zM, elite: a.elite, heart: a.heart,
        sx: Number(pr.sx.toFixed(1)), sy: Number(pr.sy.toFixed(1)), distM: Number(pr.distM.toFixed(2)),
        spritePx, texelPx: Number((spritePx / 32).toFixed(2)) };
    });

    const dataUrls = frameFiles.map((f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`);
    const blobs = await measureGlints(page, dataUrls, VW, VH);
    const tracks = trackBlobs(blobs, PINNED.seq.frames, (b) => {
      let best = null, bd = Infinity;
      for (const g of projected) {
        const d = Math.hypot(g.sx - b.cx, g.sy - b.cy);
        if (d < bd) { bd = d; best = g; }
      }
      const radius = best ? best.spritePx * 0.75 + 4 : 0;
      return best && bd <= radius ? { key: best.key, texelPx: best.texelPx, matchPx: Number(bd.toFixed(1)) } : null;
    });
    for (const t of tracks) {
      if (!t.anchor) continue;
      const g = projected.find((p) => p.key === t.anchor);
      t.matchPx = Math.hypot(g.sx - t.cx, g.sy - t.cy).toFixed(1);
    }
    B1.tracks = tracks;
    B1.glints = tracks.filter((t) => t.anchor && !t.static);
    B1.staticTracks = tracks.filter((t) => t.anchor && t.static);
    B1.unlinkedBlink = tracks.filter((t) => !t.anchor && !t.static);
    B1.linked = B1.glints.length;
    B1.unlinked = B1.unlinkedBlink.length;
    B1.projected = projected;
    const glintBlobFrames = B1.glints.reduce((s, t) => s + t.frames.length, 0);
    const glintPxMean = B1.glints.reduce((s, t) => s + t.pxMedian * t.frames.length, 0) / Math.max(1, glintBlobFrames);
    B1.densityShare = Number((glintPxMean * (glintBlobFrames / PINNED.seq.frames) / (VW * VH)).toFixed(6));

    // Crop-Shots (nah 4x, mitte 3x, fern 3x) — Belege + AD-Grundlage.
    const cropSpec = [
      { key: "nah", cw: 300, ch: 220, zoom: 4 },
      { key: "mitte", cw: 260, ch: 180, zoom: 3 },
      { key: "fern", cw: 240, ch: 160, zoom: 3 },
    ];
    for (const c of cropSpec) {
      const g = projected.find((p) => p.key === c.key);
      if (!g) continue;
      const src = await page.evaluate(async (a) => {
        const img = new Image(); img.src = a.dataUrl; await img.decode();
        const cv = document.createElement("canvas");
        cv.width = a.cw; cv.height = a.ch;
        cv.getContext("2d").drawImage(img, a.cx, a.cy, a.cw, a.ch, 0, 0, a.cw, a.ch);
        const cv2 = document.createElement("canvas");
        cv2.width = a.cw * a.zoom; cv2.height = a.ch * a.zoom;
        const ctx2 = cv2.getContext("2d");
        ctx2.imageSmoothingEnabled = false;
        ctx2.drawImage(cv, 0, 0, cv2.width, cv2.height);
        return cv2.toDataURL("image/png");
      }, { dataUrl: dataUrls[0], cx: Math.max(0, Math.min(VW - c.cw, Math.round(g.sx - c.cw / 2))), cy: Math.max(0, Math.min(VH - c.ch, Math.round(g.sy - c.ch / 2))), cw: c.cw, ch: c.ch, zoom: c.zoom });
      const file = resolve(OUT, `gem-glint-${TAG}-${c.key}.png`);
      writeFileSync(file, Buffer.from(src.split(",")[1], "base64"));
      B1.crops.push(file.replace(OUT + "/", ""));
    }

    const info = await page.evaluate(() => window.__glint.rendererString());
    B1.rendererString = info;
    B1.rendererValid = !PINNED.rendererMustNotMatch.test(String(info));
    if (!B1.rendererValid) result.errors.push(`B1 ungültiger WebGL-Renderer: ${info}`);
  } catch (err) {
    result.errors.push(`B1: ${err}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

// ============================ TEIL B2 (Spiel-Frame) ============================
const B2 = { rendererString: null, rendererValid: false, jsErrors: 0, pickupsWired: null, glints: [] };
result.partB2 = B2;
{
  const server = spawn("python3", ["-m", "http.server", String(5800 + Math.floor(Math.random() * 200)), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  let browser = null;
  try {
    if (!existsSync(`${DIST}/render3d/index.html`)) {
      result.errors.push(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
    } else {
      const port = Number(server.spawnargs[3]);
      const base = `http://127.0.0.1:${port}`;
      for (let i = 0; i < 100; i++) {
        try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) break; } catch { /* bereit */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      let pw;
      try { pw = require("playwright"); } catch { pw = require("/usr/lib/node_modules/playwright"); }
      browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
      const context = await browser.newContext({ viewport: { width: VW, height: VH } });
      const FORGE = join(homedir(), "games/.assetforge/done");
      const glbDir = (name) => existsSync(FORGE) ? require("node:fs").readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null : null;
      await context.route("**/v2/props/*.glb", (route) => {
        const name = route.request().url().split("/").pop().replace(".glb", "");
        const dir = glbDir(name);
        const p = dir ? join(FORGE, dir, `${name}.glb`) : null;
        if (!p || !existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
        return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => { B2.jsErrors++; result.errors.push(`B2 pageerror: ${e}`); });
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) { B2.jsErrors++; result.errors.push(`B2 console: ${m.text()}`); }
      });
      await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
      await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 20000 });
      await page.evaluate((res) => {
        window.__lf3d.setResolution(res[0], res[1]);
        window.__lf3d.sight.setCamera("ground");
      }, [VW, VH]);
      await page.evaluate(() => new Promise((res) => {
        let n = 0;
        const tick = () => { if (++n < 30) requestAnimationFrame(tick); else res(n); };
        requestAnimationFrame(tick);
      }));

      B2.pickupsWired = await page.evaluate(() => !!window.__lf3dPickups);

      // Echtzeit-Sequenz (16 × 90 ms) über tSec.
      const tSecNow = () => page.evaluate(() => {
        const p = window.__lf3d?.post;
        const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
        return typeof v === "number" ? v : 0;
      });
      const waitTSec = (target) => page.waitForFunction((tgt) => {
        const p = window.__lf3d?.post;
        const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
        return typeof v === "number" && v >= tgt;
      }, target, { timeout: 30000, polling: "raf" });
      const t0 = (await tSecNow()) + 0.4;
      const seqDir = resolve(OUT, `frames-${TAG}-game`);
      mkdirSync(seqDir, { recursive: true });
      const frameFiles = [];
      for (let f = 0; f < PINNED.seq.frames; f++) {
        await waitTSec(t0 + f * PINNED.seq.stepS);
        const file = resolve(seqDir, `frame${String(f).padStart(2, "0")}.png`);
        await page.screenshot({ path: file });
        frameFiles.push(file);
      }
      const dataUrls = frameFiles.map((f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`);
      const blobs = await measureGlints(page, dataUrls, VW, VH);
      const tracks = trackBlobs(blobs, PINNED.seq.frames, () => null);
      // Game-Frame: kein pickups-Anker bekannt → Tracks statisch vs. blinkend.
      B2.tracks = tracks;
      B2.glints = tracks.filter((t) => !t.static);
      B2.staticCount = tracks.filter((t) => t.static).length;
      B2.densityShare = Number((B2.glints.reduce((s, t) => s + t.pxMedian * t.frames.length, 0) / (PINNED.seq.frames * VW * VH)).toFixed(5));

      const fullShot = resolve(OUT, `gem-glint-${TAG}-game-full.png`);
      writeFileSync(fullShot, Buffer.from(dataUrls[0].split(",")[1], "base64"));
      B2.fullShot = fullShot.replace(OUT + "/", "");

      const info = await page.evaluate(() => window.__lf3d.rendererString);
      B2.rendererString = info;
      B2.rendererValid = !PINNED.rendererMustNotMatch.test(String(info));
      if (!B2.rendererValid) result.errors.push(`B2 ungültiger WebGL-Renderer: ${info}`);
    }
  } catch (err) {
    result.errors.push(`B2: ${err}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

// ---------- Gates (VOR der Messung gepinnt, s. Header) -------------------------
{
  const A = result.partA;
  const B1_ = result.partB1;
  const B2_ = result.partB2;
  if (A && B1_) {
    const gemCells = A.cells.filter((c) => c.cell <= 2);
    const eliteCell = A.cells.find((c) => c.cell === 4);
    const heartCell = A.cells.find((c) => c.cell === 3);
    const gemOk = gemCells.length === 3 && gemCells.every((c) => c.candleWhite.length + c.lanternWhite.length === 1
      && c.candleWhite.concat(c.lanternWhite).every((p) => Math.abs(p.x - 8) <= PINNED.axisTolTexels));
    const eliteOk = !!eliteCell && eliteCell.candleWhite.length + eliteCell.lanternWhite.length === 1;
    const heartOk = !!heartCell && heartCell.candleWhite.length + heartCell.lanternWhite.length === 2;
    result.gates.push({ check: "G1-atlas-sparkle-1px", pass: gemOk && eliteOk && heartOk,
      detail: `Gems ${gemCells.map((c) => c.candleWhite.length + c.lanternWhite.length).join("/")} px nahe Achse (Tol ±${PINNED.axisTolTexels}), Elite ${eliteCell ? eliteCell.candleWhite.length + eliteCell.lanternWhite.length : "?"} px, Herz ${heartCell ? heartCell.candleWhite.length + heartCell.lanternWhite.length : "?"} px` });
    result.gates.push({ check: "G2-duty-src", pass: !!A.dutySrc && Math.abs(A.dutySrc.nominalDuty - 0.30) < 0.005,
      detail: A.dutySrc ? `Schwelle ${A.dutySrc.threshold}, freq ${A.dutySrc.freqHz} Hz → Duty ${A.dutySrc.nominalDuty}` : "keine Blink-Konstanten gefunden" });
    const linkedGlints = B1_.glints.filter((g) => g.anchor);
    const dutyOk = linkedGlints.length > 0 && linkedGlints.every((g) => g.duty >= PINNED.dutyGate[0] && g.duty <= PINNED.dutyGate[1]);
    result.gates.push({ check: "G3-duty-frame", pass: dutyOk,
      detail: linkedGlints.length ? `Dutys: ${linkedGlints.map((g) => g.duty).join("/")} (Gate ${PINNED.dutyGate.join("–")})` : "keine zugeordneten Glints" });
    const sizeOk = linkedGlints.length > 0 && linkedGlints.every((g) => g.maxDimMedian <= PINNED.sizeGateFactor * g.texelPx + 2);
    result.gates.push({ check: "G4-glint-size", pass: sizeOk,
      detail: linkedGlints.length ? `maxDim-Median/texelPx: ${linkedGlints.map((g) => `${g.maxDimMedian}/${g.texelPx}`).join(" ")} (Gate ≤ ${PINNED.sizeGateFactor}×texelPx+2)` : "keine zugeordneten Glints" });
    result.gates.push({ check: "G5-density", pass: (B1_.densityShare ?? 1) <= PINNED.densityGateShare,
      detail: `Glint-Pixel-Anteil Layer-Frame ${((B1_.densityShare ?? 0) * 100).toFixed(3)} % (Gate ≤ ${(PINNED.densityGateShare * 100).toFixed(0)} %)` });
    result.gates.push({ check: "G6-renderer-errors", pass: !!B1_.rendererValid && B1_.jsErrors === 0 && (B2_.rendererValid ?? true) && B2_.jsErrors === 0,
      detail: `Layer: ${B1_.rendererString}, Spiel: ${B2_.rendererString}, JS-Fehler ${B1_.jsErrors + B2_.jsErrors}` });
  }
  // G7: DOKU-Gate (kein Fail der Layer-Optik) — Verdrahtung im Spiel-Entry.
  result.gates.push({ check: "G7-wiring-doku", pass: true,
    detail: `PickupsLayer im Spiel-Entry (main.ts) verdrahtet: ${B2_?.pickupsWired ?? "unbekannt"} — bei false stammen Blink-Strichel im Spiel-Frame NICHT aus pickups.ts (${B2_?.glints?.length ?? "?"} Blink-Tracks im Spiel-Frame gemessen, ${B2_?.staticCount ?? "?"} statische Tracks, Anteil ${(((B2_?.densityShare ?? 0)) * 100).toFixed(3)} %)` });
  result.pass = result.gates.filter((g) => g.check !== "G7-wiring-doku").every((g) => g.pass) && result.errors.length === 0;
}

writeFileSync(resolve(OUT, `gem-glint-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass,
  gates: result.gates, errors: result.errors,
  partA: result.partA ? { dutySrc: result.partA.dutySrc, cells: result.partA.cells.map((c) => ({ cell: c.cell, cw: c.candleWhite.length, lw: c.lanternWhite.length, at: c.candleWhite.concat(c.lanternWhite) })) } : null,
  partB1: result.partB1 ? {
    glints: (result.partB1.glints ?? []).map((t) => ({ anchor: t.anchor, cx: t.cx, cy: t.cy, duty: t.duty, maxDimMedian: t.maxDimMedian, maxDimMax: t.maxDimMax, pxMedian: t.pxMedian, onLuma: t.onLuma, onSat: t.onSat, ringLuma: t.ringLuma, texelPx: t.texelPx, matchPx: t.matchPx })),
    staticTracks: (result.partB1.staticTracks ?? []).length, unlinkedBlink: (result.partB1.unlinkedBlink ?? []).length,
    linked: result.partB1.linked,
    densityShare: result.partB1.densityShare, projected: result.partB1.projected, crops: result.partB1.crops,
  } : null,
  partB2: result.partB2 ? {
    pickupsWired: result.partB2.pickupsWired, glintCount: result.partB2.glints.length,
    glints: (result.partB2.glints ?? []).slice(0, 24).map((t) => ({ cx: t.cx, cy: t.cy, duty: t.duty, maxDimMedian: t.maxDimMedian, maxDimMax: t.maxDimMax, pxMedian: t.pxMedian, onLuma: t.onLuma, onSat: t.onSat, ringLuma: t.ringLuma })),
    staticCount: result.partB2.staticCount,
    densityShare: result.partB2.densityShare, fullShot: result.partB2.fullShot,
  } : null,
  rendererString: { layer: result.partB1?.rendererString, game: result.partB2?.rendererString },
}, null, 2));

/**
 * scripts/m11-schilf-farbe-probe.mjs — Lane m11-worldgen-schilf-farbe.
 *
 * Deterministische Farbmessung der Gras-/Schilf-Büschel-Pixel (Grafik-Todo 1.3:
 * "Büschel da, Farbe zu hellgrün"). Lädt den prozeduralen Detail-Atlas
 * (makeSpriteAtlas aus src/worldgen/preview/textures.ts) via vite ssrLoadModule —
 * KEIN Browser, KEIN flock (keine FPS-/Echtzeit-Messung).
 *
 * Modi:
 *   node scripts/m11-schilf-farbe-probe.mjs --label before
 *       Ist-Messung der Atlas-Pixel (Sprite 0 = Büschel, 3 = Schilf, alpha ≥ 128)
 *       + Kontaktbild (4× nearest) der beiden Sprites.
 *   ... --tint
 *       Wendet die Farb-Rampe aus assets/world/detail-set.ts (schilfTintFor,
 *       Lane K2) per Instanz auf die Büschel-Pixel an — CPU-Simulation des
 *       geplanten Verbraucher-Umbaus (paintTuft/paintReed), deutlich als
 *       "tint-sim" im Dateinamen.
 *
 * Metriken (VOR der Messung festgelegt):
 *   - hellgrün-Anteil: Anteil Pixel mit hue ∈ [80°,160°), sat ≥ 0.25, val ≥ 0.50
 *   - oliv/braun-Band: hue ∈ [15°,120°] UND val ≤ 0.45 UND sat ≥ 0.15
 *   - Mittel-Farbton: alpha-gewichtetes Mittel (RGB → HSV)
 *
 *   ... --shots
 *       Rendert die ECHTE Szene (WorldField + DetailLayer, Muster
 *       m11-glow-punktlicht-probe.mjs) und schreibt Abnahme-Shots
 *       (Übersicht + Nah) — Beleg für den Ist-Zustand der Büschel im Bild.
 *
 * Ergebnis: ~/games/.evidence/m11-worldgen-schilf-farbe/schilf-farbe-<label>.json
 *           + schilf-farbe-<label>-kontakt.png (4× nearest)
 *           + bei --shots: schilf-farbe-<label>-{uebersicht,nah}.png
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const TINT = process.argv.includes("--tint");
const SHOTS = process.argv.includes("--shots");
const VW = 640, VH = 360; // Shot-Auflösung (Bufferpixel, Viewport 1:1)
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-worldgen-schilf-farbe")),
);
const CELL_ZOOM = 4; // Kontaktbild 4× nearest (Dom-Regel: vergrößern, nie verzerren)

// --- HSV (wie gepinnt oben) -------------------------------------------------
function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

const HELLGRUEN = (hsv) => hsv.h >= 80 && hsv.h < 160 && hsv.s >= 0.25 && hsv.v >= 0.5;
const OLIVBRAUN = (hsv) => hsv.h >= 15 && hsv.h <= 120 && hsv.v <= 0.45 && hsv.s >= 0.15;

// --- Mini-PNG-Writer (RGBA, Filter 0, zlib) ---------------------------------
function crc32(buf) {
  let c, table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function writePng(path, w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy ? rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
      : raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bit RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

// --- Atlas laden -------------------------------------------------------------
const { createServer } = await import("vite");
const vite = await createServer({
  root: resolve(import.meta.dirname, ".."),
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});
try {
  const tex = await vite.ssrLoadModule("/src/worldgen/preview/textures.ts");
  const { makeSpriteAtlas, SPRITE_TUFT, SPRITE_REED, SPRITE_CELL, SPRITE_COUNT } = tex;
  const atlas = makeSpriteAtlas();

  // Rampe (K2) laden, falls --tint.
  let ramp = null;
  if (TINT) {
    const ds = await vite.ssrLoadModule("/assets/world/detail-set.ts");
    ramp = {
      variants: ds.SCHILF_RAMP,
      pick: (x, y, seed) => ds.schilfTintFor("detail_tuft", x, y, seed),
    };
  }

  const result = {
    script: "scripts/m11-schilf-farbe-probe.mjs",
    lane: "m11-worldgen-schilf-farbe",
    label: LABEL,
    tintSim: TINT,
    at: new Date().toISOString(),
    source: "src/worldgen/preview/textures.ts makeSpriteAtlas (paintTuft Z.251 / paintReed Z.299)",
    spriteCell: SPRITE_CELL,
    spriteCount: SPRITE_COUNT,
    metrics: {},
  };

  const sprites = [
    { name: "tuft", index: SPRITE_TUFT },
    { name: "reed", index: SPRITE_REED },
  ];

  for (const sp of sprites) {
    const ox = sp.index * SPRITE_CELL;
    const w = SPRITE_CELL, h = SPRITE_CELL;
    let n = 0, sumH = 0, sumS = 0, sumV = 0, hell = 0, oliv = 0;
    let sr = 0, sg = 0, sb = 0;
    const hist = {};
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = ((y * atlas.width) + ox + x) * 4;
        if (atlas.data[o + 3] < 128) continue;
        let r = atlas.data[o], g = atlas.data[o + 1], b = atlas.data[o + 2];
        if (TINT) {
          // Instanz-Simulation: die Rampe gilt je Instanz — für die Sprite-
          // Messung teilt ein 6-px-Raster die Zelle in Pseudo-Instanzen, jede
          // bekommt EINEN Rampton (Mischung über die Instanz-Variation).
          const hex = ramp.pick(Math.floor(x / 6), Math.floor(y / 6), 1234);
          r = (hex >> 16) & 255; g = (hex >> 8) & 255; b = hex & 255;
        }
        const hsv = rgbToHsv(r, g, b);
        n++;
        sumH += hsv.h; sumS += hsv.s; sumV += hsv.v;
        sr += r; sg += g; sb += b;
        if (HELLGRUEN(hsv)) hell++;
        if (OLIVBRAUN(hsv)) oliv++;
        const key = `${r >> 4}${""},${g >> 4},${b >> 4}`;
        hist[key] = (hist[key] || 0) + 1;
      }
    }
    const mean = n > 0
      ? { r: Math.round(sr / n), g: Math.round(sg / n), b: Math.round(sb / n) }
      : { r: 0, g: 0, b: 0 };
    const meanHsv = n > 0
      ? { h: +(sumH / n).toFixed(1), s: +(sumS / n).toFixed(3), v: +(sumV / n).toFixed(3) }
      : { h: 0, s: 0, v: 0 };
    result.metrics[sp.name] = {
      spriteIndex: sp.index,
      pixels: n,
      meanRgb: mean,
      meanHsv,
      hellgruenShare: n ? +(hell / n).toFixed(4) : 0,
      olivBraunShare: n ? +(oliv / n).toFixed(4) : 0,
      topColors16: Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 6),
    };
  }

  // Gates (VOR der Messung festgelegt): oliv/braun-Band erreicht, hellgrün < 5 %.
  const m = result.metrics.tuft;
  result.gates = {
    hellgruenBelow5pct: m.hellgruenShare < 0.05,
    meanInOlivBraunBand: OLIVBRAUN(meanHsvOf(m)),
    meanVal: m.meanHsv.v,
  };
  result.pass = result.gates.hellgruenBelow5pct && result.gates.meanInOlivBraunBand;

  // Kontaktbild: Büschel + Schilf nebeneinander, CELL_ZOOM× nearest.
  const cw = SPRITE_CELL * CELL_ZOOM, ch = SPRITE_CELL * CELL_ZOOM;
  const img = Buffer.alloc(cw * 2 * ch * 4);
  for (const [col, sp] of sprites.entries()) {
    const ox = sp.index * SPRITE_CELL;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const sx = ox + (x / CELL_ZOOM | 0), sy = y / CELL_ZOOM | 0;
        const o = (sy * atlas.width + sx) * 4;
        let r = atlas.data[o], g = atlas.data[o + 1], b = atlas.data[o + 2];
        const a = atlas.data[o + 3];
        if (TINT && a >= 128) {
          const hex = ramp.pick(Math.floor(sx / 6), Math.floor(sy / 6), 1234);
          r = (hex >> 16) & 255; g = (hex >> 8) & 255; b = hex & 255;
        }
        const oo = (y * cw * 2 + col * cw + x) * 4;
        img[oo] = r; img[oo + 1] = g; img[oo + 2] = b; img[oo + 3] = 255;
      }
    }
  }
  mkdirSync(OUT, { recursive: true });
  const pngPath = resolve(OUT, `schilf-farbe-${LABEL}-kontakt.png`);
  writePng(pngPath, cw * 2, ch, img);
  result.kontaktPng = pngPath;

  const jsonPath = resolve(OUT, `schilf-farbe-${LABEL}.json`);
  if (SHOTS) await runShots(vite, result, OUT, LABEL);
  writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ jsonPath, pngPath, metrics: result.metrics, gates: result.gates, pass: result.pass, shots: result.shotFiles ?? null, renderer: result.rendererString ?? null, shotErrors: result.shotErrors ?? null }, null, 2));
} finally {
  await vite.close();
}

// --- --shots: Echte Szene (Muster m11-glow-punktlicht-probe.mjs) -------------
async function runShots(vite, result, outDir, label) {
  const http = await import("node:http");
  const port = 5900 + Math.floor(Math.random() * 200);
  const page = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import { DetailLayer } from "/src/render3d/details";

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(${VW}, ${VH});
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, ${VW} / ${VH}, 0.5, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);
const anchor = findWalkableAnchor();

// Kamera-Mathematik 1:1 aus main.ts (texel-snap).
function playerCam(px, pz, dist, tiltDeg, fov, lift) {
  const tilt = (tiltDeg * Math.PI) / 180;
  const texel = (2 * dist * Math.tan((fov * Math.PI) / 360)) / ${VH};
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  camera.position.set(sx, heightNearest(sx, sz) + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, heightNearest(sx, sz) + lift, sz);
}
// Boden-Referenz-Frame (ZIELBILD der boden-licht-Lane, CAM_SETUP.ground in
// main.ts Z. 158 — eye [40.3, 3.2, 49.9] → target [52.8, 0.6, 57.6], fov 26).
function groundCam() {
  camera.position.set(40.3, 3.2, 49.9);
  camera.fov = 26;
  camera.updateProjectionMatrix();
  camera.lookAt(52.8, 0.6, 57.6);
}
const camRight = new THREE.Vector3();
const focus = { x: 52.8, z: 57.6 }; // Licht-Anker = ground-Referenz-Blickpunkt
function frameAt(t) {
  lights.update(focus.x, focus.z, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, t);
  details.update(camera.position, camRight, t);
  renderer.render(scene, camera);
}
window.__shoot = () => {
  groundCam();
  frameAt(7.25);
  const uebersicht = glCanvas.toDataURL("image/png");
  playerCam(52.8, 57.6, 12, 45, 25, 0.6);
  frameAt(7.25);
  const nah = glCanvas.toDataURL("image/png");
  return {
    shots: { uebersicht, nah },
    counts: details.countsByKind,
    anchor,
    rendererString: (() => {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
  };
};
window.__probeReady = true;
</script></body></html>`;

  const waitReady = async () => {
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/__probe`);
        if (r.ok) return;
      } catch { /* noch nicht bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("vite-Server nicht bereit");
  };

  const { createRequire } = await import("node:module");
  const require2 = createRequire(import.meta.url);
  let pw;
  try { pw = require2("playwright"); } catch { pw = require2("/usr/lib/node_modules/playwright"); }

  const server = http.createServer((req, res) => {
    if (req.url && req.url.startsWith("/__probe")) {
      vite.transformIndexHtml("/__probe", page).then((html) => {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      }).catch((e) => { res.statusCode = 500; res.end(String(e)); });
      return;
    }
    vite.middlewares(req, res, () => { res.statusCode = 404; res.end(); });
  });
  await new Promise((res) => server.listen(port, "127.0.0.1", res));
  let browser = null;
  const shotFiles = {};
  try {
    await waitReady();
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
    await p.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
    await p.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });
    const probe = await p.evaluate(() => window.__shoot());
    result.probeKeys = Object.keys(probe ?? {});
    for (const cam of ["uebersicht", "nah"]) {
      const fp = resolve(outDir, `schilf-farbe-${label}-${cam}.png`);
      writeFileSync(fp, Buffer.from(probe.shots[cam].split(",")[1], "base64"));
      shotFiles[cam] = fp;
    }
    result.shotFiles = shotFiles;
    result.rendererString = probe.rendererString;
    result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
    result.shotErrors = errors;
    result.counts = probe.counts;
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((res) => server.close(res));
  }
}

function meanHsvOf(m) {
  return { h: m.meanHsv.h, s: m.meanHsv.s, v: m.meanHsv.v };
}

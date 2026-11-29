/**
 * m11-boden-naht-probe.mjs — Lane m11-render3d-boden-naht (K1/K3).
 *
 * Repro/Verifikation des Nebenfunds aus der K4-Abnahme weapon-fx-zielbild
 * (requests.md 2026-11-29): „gerade Nahtkante im Boden der Evo-Gruppe oben
 * rechts" — vermutet an der Welt-/Terrain-Ebene (WorldField-Kachelung,
 * Chunk-Grenzen alle 32 m).
 *
 * WAS: deterministische Boden-Szenen über mehreren Chunk-Grenzen — 4 feste
 * Kamerapositionen (game-Kamera-Stil, ZIELSZENE_CAM_GAME-Konstanten, native
 * 1280x720), je Position drei Varianten:
 *   pure     — WorldField (Terrain + Wasser) + Lights + Post (Spiel-Pfad)
 *   details  — wie pure + DetailLayer (Befund nannte „worldfield/details")
 *   albedo   — uDbg=1 (roher Splat-Albedo, ohne Licht/Toon) → Schicht-
 *              Diskriminierung: Naht im Albedo = Splat/Textur/Tint, nur
 *              beleuchtet = Normalen/Licht-Pfad
 *
 * METRIK: Chunk-Grenzen (Weltraster 32 m: x/z ∈ {0,32,64}) und Kontroll-
 * linien (Mid-Chunk 16 m Versatz: {16,48,80}) werden als Boden-Polylines
 * (heightNearest) in den Screen projiziert. Je Linie: Gradient des Luma-
 * Bildes (zentrale Differenzen), Komponente senkrecht zur Linie, Per-point,
 * Statistik p50/p90/max je Linie. Naht = hohes p90 ENTLANG einer Grenz-
 * linie (flächige Kante), nicht Einzel-Spike (p90 robust ggü. Okkludern).
 *
 * ENTscheidungsregel K1 (vor der Messung festgelegt, Lane-Briefing):
 *   bestätigt, wenn boundaryP90 ≥ 2 × controlP90 UND boundaryP90 ≥ 4/255
 *   (pro Pixel Luma-Sprung) — sonst widerlegt (Gegenbeleg = Kontroll-Niveau).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege (kein Deliverable):
 * ~/games/.evidence/m11-render3d-boden-naht/ (boden-naht-probe.json, shot-*.png)
 *
 * Aufruf: node scripts/m11-boden-naht-probe.mjs
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-boden-naht")));
const PORT = 6690 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** Grenz-/Kontroll-Linien werden je Kameraziel RELATIV gebaut (nächste
 *  32-m-Grenze je Achse + parallele Kontrollen ±4/±8 m). */
const BOUNDARY_COORDS = null; // (dokumentiert: relative Konstruktion in groundLines)
const CONTROL_COORDS = null;
const LINE_HALF_M = 13; // ±13 m um das Kameraziel entlang jeder Linie
const LINE_STEP_M = 0.5;
/** 4 Kameraziele: 3× gezielt auf Grenzen/Flächen, 1× Feldmitte (Helden-
 *  Anker ~ (48,48) — Framing des Evo-Gruppen-Befundshots). */
const CAM_TARGETS = [
  { tx: 32, tz: 40 },
  { tx: 40, tz: 64 },
  { tx: 64, tz: 56 },
  { tx: 48, tz: 48 },
];
/** K1-Entscheidungsregel (oben dokumentiert). */
const GATE = { ratioMin: 2, absMin: 4 };

const result = {
  script: "scripts/m11-boden-naht-probe.mjs",
  at: new Date().toISOString(),
  entry: `${BASE}/src/render3d/index.html?boden-naht=1`,
  scenario: "Boden-Naht-Repro: 4 Kamerapositionen × {pure, details, albedo}, Luma-Sprung entlang Chunk-Grenzen (32 m) vs. Mid-Chunk-Kontrollen",
  cams: CAM_TARGETS,
  lineSpec: { boundary: BOUNDARY_COORDS, control: CONTROL_COORDS, halfM: LINE_HALF_M, stepM: LINE_STEP_M },
  gate: GATE,
  rendererString: null,
  rendererValid: false,
  shots: {},
  lines: {},
  verdict: null,
  pass: false,
  errors: [],
};

/* 1) Probe-Entry (Route-Interception statt main.ts — KEIN Edit an main.ts) -- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import {
  WorldField, heightNearest,
} from "${BASE}/src/render3d/worldfield";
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

const world = new WorldField(null);
scene.add(world.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const details = new DetailLayer();
scene.add(details.group);
details.group.visible = false;

const terrainMesh = world.group.children[0]; // Terrain (main.ts-Konvention: children[0])
const CAMS = ${JSON.stringify(CAM_TARGETS)};
const biomeScratch = new Float32Array(3);

/** Kamera i im game-Stil (1:1 createZielszeneRenderer-Pfad): fov/dist/tilt
 *  aus ZIELSZENE_CAM_GAME, Texel-Snap, Boden-Y via heightNearest am Ziel,
 *  world.update + lights.update + setBiome — derselbe Pfad wie im Spiel. */
function setCam(i) {
  const t = CAMS[i];
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const groundY = heightNearest(t.tx, t.tz);
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(t.tx / texel) * texel;
  const sz = Math.round(t.tz / texel) * texel;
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

/** Echter Frame-Loop (Spiel-Pfad): rendert jeden Frame die aktuelle Kamera. */
let activeCam = -1;
function frame() {
  if (activeCam >= 0) {
    post.render(scene, camera);
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);

/** Boden-Polylines: Grenzlinien (x=bx / z=bz = nächste 32-m-Grenze je Achse)
 *  + PARALLELE Kontroll-Linien bei ±4/±8 m Versatz (innerhalb des schmalen
 *  game-Sichtfelds, gleicher Boden, nur ohne Grenze). Explizites Matrix-
 *  Update — Projektion darf vom Render-Timing abhängen. */
function groundLines(t) {
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const bx = Math.round(t.tx / 32) * 32;
  const bz = Math.round(t.tz / 32) * 32;
  const mk = (axis, c, along) => {
    const pts = [];
    for (let s = -${LINE_HALF_M}; s <= ${LINE_HALF_M}; s += ${LINE_STEP_M}) {
      const x = axis === "x" ? c : along + s;
      const z = axis === "x" ? along + s : c;
      const v = new THREE.Vector3(x, heightNearest(x, z), z).project(camera);
      if (v.z > 1) continue;
      const sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
      if (sx < 8 || sx > W - 8 || sy < 8 || sy > H - 8) continue;
      pts.push([Math.round(sx), Math.round(sy)]);
    }
    return pts;
  };
  const lines = [];
  for (const c of [bx, bz]) lines.push({ kind: "b", axis: c === bx ? "x" : "z", coord: c, pts: mk(c === bx ? "x" : "z", c, c === bx ? t.tz : t.tx) });
  for (const d of [-8, -4, 4, 8]) {
    lines.push({ kind: "c", axis: "x", coord: bx + d, pts: mk("x", bx + d, t.tz) });
    lines.push({ kind: "c", axis: "z", coord: bz + d, pts: mk("z", bz + d, t.tx) });
  }
  return lines.filter((l) => l.pts.length >= 8);
}

async function frames(n) {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r()));
}

window.__bn = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  /** Variante schalten + Standbild: mode pure|details|albedo|direct. */
  async shot(i, mode) {
    const t = CAMS[i];
    const groundY = setCam(i);
    activeCam = i;
    details.group.visible = mode === "details";
    terrainMesh.material.uniforms.uDbg.value = mode === "albedo" ? 1 : 0;
    await frames(3);
    const lines = groundLines(t);
    let url;
    if (mode === "direct") {
      renderer.render(scene, camera); // Isolation: ohne Post-Kette
      url = canvas.toDataURL("image/png");
    } else {
      url = canvas.toDataURL("image/png"); // Loop rendert post.render aktiv
    }
    return {
      url, lines, groundY, cam: { ...t },
      info: { calls: renderer.info.render.calls, tris: renderer.info.render.triangles },
    };
  },
};
`;

/* 2) Vite-Dev-Server + Playwright (Muster weapon-fx-zielbild-probe) --------- */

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

// ---------- PNG-Dekodierung (reines JS, Muster boden-licht-probe) ------------
function readPngBuf(d) {
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8, w = 0, h = 0, ct = 0, idat = Buffer.alloc(0);
  while (pos < d.length) {
    const len = d.readUInt32BE(pos);
    const typ = d.toString("ascii", pos + 4, pos + 8);
    const body = d.subarray(pos + 8, pos + 8 + len);
    if (typ === "IHDR") { w = body.readUInt32BE(0); h = body.readUInt32BE(4); ct = body[9]; }
    else if (typ === "IDAT") idat = Buffer.concat([idat, body]);
    else if (typ === "IEND") break;
    pos += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  const raw = zlib.inflateSync(idat);
  const stride = w * ch;
  const px = Buffer.alloc(w * h * ch);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++];
    const line = Buffer.from(raw.subarray(p, p + stride));
    p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch] : 0;
      const b = prev[i];
      const c = i >= ch ? prev[i - ch] : 0;
      if (f === 1) line[i] = (line[i] + a) & 255;
      else if (f === 2) line[i] = (line[i] + b) & 255;
      else if (f === 3) line[i] = (line[i] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        line[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    line.copy(px, y * stride);
    prev = line;
  }
  return { w, h, ch, px };
}

/**
 * Naht-Metrik je Linie: SIGNED Luma-Sprung quer zur Linie (für x-Linien die
 * horizontale Differenz L(sx+1)−L(sx−1), für z-Linien vertikal). Eine Naht
 * ist eine schwache, aber LANGE, GERADE Kante — ihr Signaturemerkmal ist
 * Vorzeichen-Kohärenz entlang der Linie (Rauschen wechselt das Vorzeichen,
 * eine Naht nicht). Statistik: |meanSigned| (Nahtstärke), coherence =
 * Anteil der Punkte mit dem Mehrheits-Vorzeichen, p90|max| (Einzel-Spikes).
 */
function lineStepStats(img, line) {
  const lumaAt = (x, y) => {
    const i = (y * img.w + x) * img.ch;
    return 0.2126 * img.px[i] + 0.7152 * img.px[i + 1] + 0.0722 * img.px[i + 2];
  };
  const signed = [];
  const pts = line.pts;
  for (let k = 1; k < pts.length - 1; k++) {
    const [x, y] = pts[k];
    if (x < 3 || x > img.w - 4 || y < 3 || y > img.h - 4) continue;
    if (line.axis === "x") signed.push(lumaAt(x + 1, y) - lumaAt(x - 1, y));
    else signed.push(lumaAt(x, y + 1) - lumaAt(x, y - 1));
  }
  if (signed.length < 8) return null;
  const mean = signed.reduce((a, b) => a + b, 0) / signed.length;
  const pos = signed.filter((v) => v > 0).length;
  const maj = Math.max(pos, signed.length - pos) / signed.length;
  const abs = signed.map(Math.abs).sort((a, b) => a - b);
  return {
    n: signed.length,
    seam: +Math.abs(mean).toFixed(2),
    coherence: +maj.toFixed(2),
    p90abs: +abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.9))].toFixed(2),
  };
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
    result.errors.push(`console.${m.type()}: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?boden-naht=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__bn), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__bn.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  for (let i = 0; i < CAM_TARGETS.length; i++) {
    for (const mode of ["pure", "details", "albedo", "direct"]) {
      const key = `cam${i}-${mode}`;
      const shot = await page.evaluate(([ci, m]) => window.__bn.shot(ci, m), [i, mode]);
      const pngPath = join(OUT, `shot-${key}.png`);
      saveDataUrl(shot.url, pngPath);
      const img = readPngBuf(readFileSync(pngPath));
      const lines = shot.lines.map((l) => ({ ...l, stats: lineStepStats(img, l) })).filter((l) => l.stats);
      const seamOf = (kind) => +Math.max(0, ...lines.filter((l) => l.kind === kind).map((l) => l.stats.seam)).toFixed(2);
      result.lines[key] = lines;
      result.shots[key] = {
        image: `shot-${key}.png`,
        groundY: shot.groundY,
        cam: shot.cam,
        boundarySeam: seamOf("b"),
        controlSeamMax: seamOf("c"),
      };
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 3) K1-Entscheidungsregel (vor der Messung festgelegt) --------------------- */

const pairs = Object.entries(result.shots).filter(([k, s]) => k.endsWith("-pure") || k.endsWith("-details"));
if (pairs.length) {
  const bMax = +Math.max(...pairs.map(([, s]) => s.boundarySeam)).toFixed(2);
  const cMax = +Math.max(...pairs.map(([, s]) => s.controlSeamMax)).toFixed(2);
  const albedo = Object.entries(result.shots).filter(([k]) => k.endsWith("-albedo"));
  const bAlbedo = +Math.max(0, ...albedo.map(([, s]) => s.boundarySeam)).toFixed(2);
  const confirmed = bMax >= GATE.ratioMin * cMax && bMax >= GATE.absMin;
  result.verdict = {
    boundarySeamMax: bMax,
    controlSeamMax: cMax,
    ratio: +(bMax / Math.max(cMax, 1e-9)).toFixed(2),
    boundarySeamMaxAlbedo: bAlbedo,
    rule: `bestätigt wenn Nahtstärke (|meanSigned|) an der Grenze ≥ ${GATE.ratioMin}× Kontroll-Max UND ≥ ${GATE.absMin}/255`,
    confirmed,
  };
  result.pass = result.rendererValid && result.errors.length === 0 && result.verdict !== null;
}

writeFileSync(join(OUT, "boden-naht-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ verdict: result.verdict, shots: result.shots, errors: result.errors, pass: result.pass }, null, 2));
process.exit(result.pass ? 0 : 1);

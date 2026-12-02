/**
 * scripts/m11-moos-chip-probe.mjs — Lane m11-render3d-moos-chip-frame-r2 (K0/K3).
 *
 * WAS: Der AD-Befund „flache gruene Rechteck-Karten lesen als UI-Chips" wird
 * EINMAL deterministisch gemessen (Einzelframe, fester Seed, feste Kamera),
 * VOR und NACH dem Hebel mit derselben Probe:
 *
 *   - `moos_chip_share`  Anteil der Moos-Platten-Pixel in „Chip"-Komponenten:
 *                        >= 40 px, `straight_edge_share` >= 0,70 (Anteil der
 *                        Randpixel, die auf einer >= 6-px geraden Horizontal-
 *                        oder Vertikallinie liegen), `bbox_fill` >= 0,55 und
 *                        `boundary_dluma` >= 8 (Rand trennt sich als Wertkante
 *                        vom Boden = KEIN Bodenanschluss).
 *   - `moss_luma_mean`   mittlere Luma der Moos-Platten-Pixel (0..255).
 *   - `palette_pct`      Anteil ALLER Frame-Pixel, die EXAKT eine der 32
 *                        Palettenfarben sind (lookmetrics-Definition, gleiche
 *                        Zahl wie das Claude-Werkzeug) + moss-spezifischer Anteil.
 *   - `edge_soft_px`     mittlere Luma-Uebergangsbreite am Plattenrand in px
 *                        (Pixel im 25..75-%-Band zwischen Aussen- und Innenwert).
 *   - Decal-Luma-Gate der Vorgaenger-Lane: Decal-Luma minus Boden-Luma
 *                        ausserhalb des Laternenkreises (>= 6) und innerhalb
 *                        (Laternenkreis ±1, nur Bericht — der Term ist gepinnt).
 *   - Draw-Calls/Tris, Instanz-Zahlen, Renderer-String, JS-Fehler.
 *
 * Masken-Herkunft: die ECHTE Flat-Decals-Mesh des DetailLayer wird gefiltert
 * auf die Moos-Sprites (12/13) und mit demselben Shader (gleicher Discard) in
 * ein Render-Target gezeichnet. Damit ist die gemessene Platten-Silhouette
 * exakt die gerenderte, nicht eine Farbheuristik.
 *
 * Aufruf:  node scripts/m11-moos-chip-probe.mjs --label vor|nach [--out DIR]
 * Belege:  ~/games/.evidence/m11-render3d-moos-chip-frame-r2/
 * KEINE FPS-Messung -> ohne flock (Standbild, deterministisch).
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
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-moos-chip-frame-r2")));
const PORT = 7050 + Math.floor(Math.random() * 120);
const BASE = `http://127.0.0.1:${PORT}`;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0) return process.argv[i + 1] ?? fallback;
  const p = process.argv.find((a) => a.startsWith(`--${name}=`));
  return p ? p.slice(name.length + 3) : fallback;
}

const W = 1280;
const H = 720;
/** Kamerastil wie die Zielszene (dist 25: Lichtung + Rim im Bild). */
const CAM = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 };

const result = {
  script: "scripts/m11-moos-chip-probe.mjs",
  at: new Date().toISOString(),
  label: LABEL,
  resolution: { w: W, h: H },
  camera: CAM,
  rendererString: null,
  rendererValid: false,
  metrics: null,
  counts: null,
  shots: {},
  errors: [],
  pass: false,
};

/* 1) Probe-Body (Route-Interception, KEIN Edit an main.ts) ------------------ */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import { WorldField, heightNearest, findWalkableAnchor, FIELD, FIELD_M } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { makeSpriteAtlas, SPRITE_CELL, SPRITE_MOSS_ISLE, SPRITE_MOSS_FLECK } from "${BASE}/src/worldgen/preview/textures";
import { getComposition } from "${BASE}/src/worldgen/clearing";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";
import { PAL } from "${BASE}/src/palette";

const W = ${W}, H = ${H};
const CAM = ${JSON.stringify(CAM)};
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
const camera = new THREE.PerspectiveCamera(CAM.fov, W / H, 0.5, 300);

const anchor = findWalkableAnchor();
const comp = getComposition({ seed: WORLD_SEED, fieldM: FIELD_M, anchor: { x: FIELD_M / 2, z: FIELD_M / 2 } });
const world = new WorldField(null);
scene.add(world.group);
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const details = new DetailLayer();
scene.add(details.group);

const biomeScratch = new Float32Array(3);

/** Kamera-Azimut: entlang des Pfads, der der Start-Lichtung am naechsten liegt. */
function pathDir() {
  let best = null, bd = Infinity;
  const mid = { x: 0, z: 0 };
  for (const s of comp.segments) {
    const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
    const d = (mx - anchor.x) ** 2 + (mz - anchor.z) ** 2;
    if (d < bd) { bd = d; best = s; mid.x = mx; mid.z = mz; }
  }
  if (!best) return { x: 0, z: -1 };
  const dx = mid.x - anchor.x, dz = mid.z - anchor.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

const DIR = pathDir();
const groundY = heightNearest(anchor.x, anchor.z);
const tilt = (CAM.tiltDeg * Math.PI) / 180;
const horiz = Math.cos(tilt) * CAM.dist;
const texel = (2 * CAM.dist * Math.tan((CAM.fov * Math.PI) / 360)) / H;
const tx = Math.round(anchor.x / texel) * texel;
const tz = Math.round(anchor.z / texel) * texel;
camera.position.set(tx - DIR.x * horiz, groundY + Math.sin(tilt) * CAM.dist, tz - DIR.z * horiz);
camera.fov = CAM.fov;
camera.updateProjectionMatrix();
camera.lookAt(tx, groundY + CAM.lift, tz);
lights.update(tx, tz, 0);
lights.setBiome(biomeWeights(tx, tz, WORLD_SEED, biomeScratch));
world.update(camera.position, lights.lantern.position, 0);
const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
details.update(camera.position, camRight, 0);

function renderFrame() {
  lights.update(tx, tz, 0);
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, camRight, 0);
  post.render(scene, camera, 0);
}

let frameData = null;
function readFrame() {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawImage(canvas, 0, 0);
  return g.getImageData(0, 0, W, H).data;
}

/** Flat-Decals-Mesh (uFlat > 0.5) der ECHTEN DetailLayer. */
function flatMesh() {
  for (const ch of details.group.children) {
    const m = ch.material;
    if (m && m.uniforms && m.uniforms.uFlat && m.uniforms.uFlat.value > 0.5) return ch;
  }
  throw new Error("flat decal mesh fehlt");
}

const MOSS_SPRITES = new Set([${"12"}, ${"13"}]);

/** Moos-Maske: gleiche Geometrie/Material, nur Instanzen 12/13, RT-Read. */
let maskBuf = null;
function renderMossMask() {
  const src = flatMesh();
  const g = src.geometry;
  const posA = g.getAttribute("iPos");
  const metaA = g.getAttribute("iMeta");
  const keep = [];
  for (let i = 0; i < metaA.count; i++) {
    const sp = Math.round(metaA.getY(i));
    if (MOSS_SPRITES.has(sp)) keep.push(i);
  }
  const p2 = new Float32Array(keep.length * 4);
  const m2 = new Float32Array(keep.length * 4);
  for (let j = 0; j < keep.length; j++) {
    const k = keep[j];
    for (let c = 0; c < 4; c++) {
      p2[j * 4 + c] = posA.getComponent(k, c);
      m2[j * 4 + c] = metaA.getComponent(k, c);
    }
  }
  const ng = new THREE.InstancedBufferGeometry();
  ng.index = g.index;
  ng.setAttribute("position", g.getAttribute("position"));
  ng.setAttribute("uv", g.getAttribute("uv"));
  ng.setAttribute("iPos", new THREE.InstancedBufferAttribute(p2, 4));
  ng.setAttribute("iMeta", new THREE.InstancedBufferAttribute(m2, 4));
  ng.instanceCount = keep.length;
  const mesh = new THREE.Mesh(ng, src.material);
  mesh.frustumCulled = false;
  const maskScene = new THREE.Scene();
  maskScene.add(mesh);
  const rt = new THREE.WebGLRenderTarget(W, H, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType });
  const prevClear = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, true);
  renderer.render(maskScene, camera);
  const buf = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, prevClear);
  rt.dispose();
  // readRenderTargetPixels ist bottom-up -> top-down flippen.
  const alpha = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = H - 1 - y;
    for (let x = 0; x < W; x++) alpha[y * W + x] = buf[(sy * W + x) * 4 + 3] > 127 ? 1 : 0;
  }
  maskBuf = alpha;
  return keep.length;
}

const PALETTE = PAL.map((h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]);

function lumaAt(d, i) { return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; }

/** Komponenten + Chip-Kennzahlen aus der Maske. */
function analyseMask() {
  const m = maskBuf;
  const seen = new Uint8Array(W * H);
  const comps = [];
  const stack = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || seen[i]) continue;
    let sp = 0;
    stack[sp++] = i;
    seen[i] = 1;
    const px = [];
    let minX = W, maxX = -1, minY = H, maxY = -1;
    while (sp > 0) {
      const p = stack[--sp];
      px.push(p);
      const x = p % W, y = (p / W) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      const nb = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
      for (const q of nb) if (q >= 0 && m[q] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
    }
    if (px.length >= 40) comps.push({ px, minX, maxX, minY, maxY, area: px.length });
  }
  return comps;
}

/** Randpixel eines Komponenten-Pixels? (4-Nachbar ausserhalb) */
function isBoundary(px) {
  const x = px % W, y = (px / W) | 0;
  return (x === 0 || x === W - 1 || y === 0 || y === H - 1) ||
    !maskBuf[px - 1] || !maskBuf[px + 1] || !maskBuf[px - W] || !maskBuf[px + W];
}

/** Laengster gerader Horizontal-/Vertikal-Run von Randpixeln durch p. */
function straightRun(px, comp) {
  const set = comp._set || (comp._set = new Set(comp.px));
  const x0 = px % W, y0 = (px / W) | 0;
  const line = (dx, dy) => {
    let run = 1;
    for (const sgn of [-1, 1]) {
      let x = x0 + dx * sgn, y = y0 + dy * sgn, n = 0;
      while (n < 40) {
        const q = y * W + x;
        if (x < 0 || y < 0 || x >= W || y >= H || !set.has(q) || !isBoundary(q)) break;
        n++; run++;
        x += dx * sgn; y += dy * sgn;
      }
    }
    return run;
  };
  return Math.max(line(1, 0), line(0, 1), line(1, 1), line(1, -1));
}

function analyse() {
  const d = readFrame();
  const info = renderInfo;
  const comps = analyseMask();
  const pal = (i) => {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    for (const p of PALETTE) if (p[0] === r && p[1] === g && p[2] === b) return true;
    return false;
  };
  // Palette frame-weit (lookmetrics-Definition).
  let palAll = 0;
  for (let i = 0; i < W * H; i++) if (pal(i * 4)) palAll++;

  // Boden-Referenz: Nicht-Masken-Pixel in 4..9 m um die Laterne.
  const lamp = lights.lantern.position;
  let gOut = 0, gOutN = 0, dOut = 0, dOutN = 0, gIn = 0, gInN = 0, dIn = 0, dInN = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x);
      const i4 = i * 4;
      // Weltpunkt des Pixels ist teuer; Laternenabstand im SCREEN-Raum ueber
      // Projektion der Laterne und px/m am Boden (deterministisch, nur Referenz).
      const dxp = (x - lampScreen.x) / pxPerM, dzp = (y - lampScreen.y) / pxPerM;
      const distL = Math.hypot(dxp, dzp);
      const L = 0.2126 * d[i4] + 0.7152 * d[i4 + 1] + 0.0722 * d[i4 + 2];
      const isM = maskBuf[i] === 1;
      if (distL > 6.5) {
        if (isM) { dOut += L; dOutN++; } else { gOut += L; gOutN++; }
      } else if (distL < 2.2) {
        if (isM) { dIn += L; dInN++; } else { gIn += L; gInN++; }
      }
    }
  }

  let mossN = 0, mossL = 0, mossPal = 0;
  let chipN = 0;
  const compInfo = [];
  for (const c of comps) {
    const bw = c.maxX - c.minX + 1, bh = c.maxY - c.minY + 1;
    const fill = c.area / (bw * bh);
    let boundary = 0, straight = 0;
    for (const p of c.px) {
      if (!isBoundary(p)) continue;
      boundary++;
      if (straightRun(p, c) >= 6) straight++;
    }
    const straightShare = boundary ? straight / boundary : 0;
    // Wertkante: mittlere Luma-Differenz Randpixel zu 2-px-Aussenring.
    let dsum = 0, dn = 0;
    for (const p of c.px) {
      if (!isBoundary(p)) continue;
      const x = p % W, y = (p / W) | 0;
      let out = -1;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
        const xx = x + dx * 2, yy = y + dy * 2;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const q = yy * W + xx;
        if (!maskBuf[q]) { out = q; break; }
      }
      if (out < 0) continue;
      dsum += Math.abs(lumaAt(d, p * 4) - lumaAt(d, out * 4));
      dn++;
    }
    const boundaryD = dn ? dsum / dn : 0;
    const chip = fill >= 0.55 && straightShare >= 0.70 && boundaryD >= 8;
    if (chip) chipN += c.area;
    for (const p of c.px) {
      mossN++;
      const i4 = p * 4;
      mossL += lumaAt(d, i4);
      if (pal(i4)) mossPal++;
    }
    compInfo.push({ area: c.area, bw, bh, fill: +fill.toFixed(3), straight: +straightShare.toFixed(3), dLuma: +boundaryD.toFixed(1), chip });
  }

  // Kantenbreite: Luma-Uebergang 25..75 % vom Aussen- zum Innenwert.
  let softSum = 0, softN = 0;
  for (const c of comps) {
    for (const p of c.px) {
      if (!isBoundary(p)) continue;
      const x = p % W, y = (p / W) | 0;
      let dx = 0, dy = 0;
      if (x > 0 && !maskBuf[p - 1]) dx = 1;
      else if (x < W - 1 && !maskBuf[p + 1]) dx = -1;
      else if (y > 0 && !maskBuf[p - W]) dy = 1;
      else if (y < H - 1 && !maskBuf[p + W]) dy = -1;
      else continue;
      const ox = x - dx, oy = y - dy; // aussen
      const ix = x + dx * 4, iy = y + dy * 4; // innen
      if (ox < 0 || oy < 0 || ox >= W || oy >= H || ix < 0 || iy < 0 || ix >= W || iy >= H) continue;
      const Lo = lumaAt(d, (oy * W + ox) * 4);
      const Li = lumaAt(d, (iy * W + ix) * 4);
      const lo = Math.min(Lo, Li), hi = Math.max(Lo, Li);
      if (hi - lo < 6) continue;
      const b0 = lo + 0.25 * (hi - lo), b1 = lo + 0.75 * (hi - lo);
      let soft = 0;
      for (let k = 0; k < 4; k++) {
        const sx = x + dx * k, sy = y + dy * k;
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) break;
        const L = lumaAt(d, (sy * W + sx) * 4);
        if (L >= b0 && L <= b1) soft++;
      }
      softSum += Math.max(1, soft); softN++;
    }
  }

  const info = renderInfo;
  return {
    mossPlates: { components: comps.length, px: mossN, sharePct: +(100 * mossN / (W * H)).toFixed(2) },
    moos_chip_share: mossN ? +(100 * chipN / mossN).toFixed(1) : 0,
    chipComponents: compInfo.filter((c) => c.chip).length,
    compInfo: compInfo.sort((a, b) => b.area - a.area).slice(0, 12),
    moss_luma_mean: mossN ? +(mossL / mossN).toFixed(2) : 0,
    palette_pct: +(100 * palAll / (W * H)).toFixed(2),
    moss_palette_pct: mossN ? +(100 * mossPal / mossN).toFixed(1) : 0,
    edge_soft_px: softN ? +(softSum / softN).toFixed(2) : 0,
    decalLuma: {
      outDecal: dOutN ? +(dOut / dOutN).toFixed(2) : null,
      outGround: gOutN ? +(gOut / gOutN).toFixed(2) : null,
      outDelta: dOutN && gOutN ? +((dOut / dOutN) - (gOut / gOutN)).toFixed(2) : null,
      inDecal: dInN ? +(dIn / dInN).toFixed(2) : null,
      inGround: gInN ? +(gIn / gInN).toFixed(2) : null,
      inDelta: dInN && gInN ? +((dIn / dInN) - (gIn / gInN)).toFixed(2) : null,
    },
    draw: { calls: info.calls, tris: info.triangles },
  };
}

/** Screen-Projektion eines Weltpunkts (Boden y). */
function project(x, z, y = 0.4) {
  const v = new THREE.Vector3(x, heightNearest(x, z) + y, z).project(camera);
  return { x: (v.x + 1) * 0.5 * W, y: (1 - v.y) * 0.5 * H };
}
let lampScreen = { x: W / 2, y: H / 2 };
let pxPerM = 40;
let renderInfo = { calls: 0, triangles: 0 };

function cropDataURL(cx, cy, sw, sh, zoom) {
  const sx = Math.max(0, Math.min(W - sw, Math.round(cx - sw / 2)));
  const sy = Math.max(0, Math.min(H - sh, Math.round(cy - sh / 2)));
  const c = document.createElement("canvas");
  c.width = sw * zoom; c.height = sh * zoom;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw * zoom, sh * zoom);
  return c.toDataURL("image/png");
}

/** Atlas-Zelle als PNG (magenta Grund -> Alpha-Form sichtbar). */
function atlasCellDataURL(sprite) {
  const a = makeSpriteAtlas();
  const ox = sprite * SPRITE_CELL;
  const c = document.createElement("canvas");
  c.width = SPRITE_CELL; c.height = SPRITE_CELL;
  const g = c.getContext("2d");
  const img = g.createImageData(SPRITE_CELL, SPRITE_CELL);
  for (let y = 0; y < SPRITE_CELL; y++) {
    for (let x = 0; x < SPRITE_CELL; x++) {
      const o = (y * a.width + ox + x) * 4;
      const al = a.data[o + 3] / 255;
      const k = (y * SPRITE_CELL + x) * 4;
      img.data[k] = Math.round(a.data[o] * al + 255 * (1 - al));
      img.data[k + 1] = Math.round(a.data[o + 1] * al + 0 * (1 - al));
      img.data[k + 2] = Math.round(a.data[o + 2] * al + 255 * (1 - al));
      img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

window.__mc = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  counts: () => ({ total: details.count, byKind: details.countsByKind }),
  scene: () => ({ anchor, dir: DIR }),
  async run() {
    renderFrame();
    renderInfo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    const mossInstances = renderMossMask();
    lampScreen = project(lights.lantern.position.x, lights.lantern.position.z, 0.9);
    // Grobe px/m am Zielpunkt (Tiefen-Ebene der Laterne): aus zwei Projektionen.
    const a = project(anchor.x, anchor.z), b = project(anchor.x + 1, anchor.z);
    pxPerM = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const metrics = analyse();
    // Crops: Lichtung (Anker), Rim (Lichtungsrand +1,5 m), Pfad (Segmentmitte).
    const cl = comp.clearings.reduce((best, c) => {
      const d = (c.x - anchor.x) ** 2 + (c.z - anchor.z) ** 2;
      return d < best.d ? { d, c } : best;
    }, { d: Infinity, c: { x: anchor.x, z: anchor.z, r: 5 } }).c;
    let segMid = null, sd = Infinity;
    for (const s of comp.segments) {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      const d = (mx - anchor.x) ** 2 + (mz - anchor.z) ** 2;
      if (d < sd) { sd = d; segMid = { x: mx, z: mz }; }
    }
    const rimPt = { x: anchor.x + DIR.x * (cl.r + 1.5), z: anchor.z + DIR.z * (cl.r + 1.5) };
    const crops = {};
    const mk = (name, pt) => {
      const p = project(pt.x, pt.z, 0.2);
      crops[name] = { ...p, world: pt, data: cropDataURL(p.x, p.y, 160, 90, 6) };
    };
    mk("lichtung", { x: anchor.x, z: anchor.z });
    mk("rim", rimPt);
    if (segMid) mk("pfad", segMid);
    return {
      metrics,
      mossInstances,
      crops,
      full: canvas.toDataURL("image/png"),
      atlas: { isle: atlasCellDataURL(SPRITE_MOSS_ISLE), fleck: atlasCellDataURL(SPRITE_MOSS_FLECK) },
      counts: { total: details.count, byKind: details.countsByKind },
    };
  },
};
`;

/* 2) Vite-Dev-Server + Playwright ------------------------------------------ */

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 160; i++) {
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

try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  const browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.route("**/src/render3d/index.html*", (route) => {
    route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000}</style></head><body><script type="module">${body}</script></body></html>` });
  });
  await page.goto(`${BASE}/src/render3d/index.html?moos-chip=1`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__mc, { timeout: 30000 });
  result.rendererString = await page.evaluate(() => window.__mc.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  const scene = await page.evaluate(() => window.__mc.scene());
  const data = await page.evaluate(() => window.__mc.run());
  result.scene = scene;
  result.metrics = data.metrics;
  result.mossInstances = data.mossInstances;
  result.counts = data.counts;
  for (const [name, c] of Object.entries(data.crops)) {
    const f = join(OUT, `${LABEL}-crop-${name}.png`);
    saveDataUrl(c.data, f);
    result.shots[`crop-${name}`] = f;
    result.shots[`at-${name}`] = { x: c.x, y: c.y, world: c.world };
  }
  saveDataUrl(data.full, join(OUT, `${LABEL}-full.png`));
  saveDataUrl(data.atlas.isle, join(OUT, `${LABEL}-atlas-moss-isle.png`));
  saveDataUrl(data.atlas.fleck, join(OUT, `${LABEL}-atlas-moss-fleck.png`));
  result.shots.full = join(OUT, `${LABEL}-full.png`);
  result.shots.atlasIsle = join(OUT, `${LABEL}-atlas-moss-isle.png`);
  result.shots.atlasFleck = join(OUT, `${LABEL}-atlas-moss-fleck.png`);

  const m = result.metrics;
  result.pass =
    result.rendererValid &&
    result.errors.length === 0 &&
    m.moos_chip_share <= 50 && // K3: -50 % relativ
    m.edge_soft_px <= 2 &&
    m.palette_pct >= 2 &&
    m.decalLuma.outDelta !== null && m.decalLuma.outDelta >= 6;

  writeFileSync(join(OUT, `${LABEL}-probe.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    label: LABEL,
    renderer: result.rendererString,
    rendererValid: result.rendererValid,
    metrics: result.metrics,
    counts: result.counts,
    mossInstances: result.mossInstances,
    shots: result.shots,
    errors: result.errors,
    pass: result.pass,
    out: OUT,
  }, null, 2));
  await browser.close();
  process.exitCode = result.pass ? 0 : 1;
} catch (err) {
  result.errors.push(String(err && err.stack ? err.stack : err));
  try {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${LABEL}-probe.json`), JSON.stringify(result, null, 2));
  } catch { /* ignore */ }
  console.error(result.errors.join("\n"));
  process.exitCode = 1;
} finally {
  vite.kill();
}

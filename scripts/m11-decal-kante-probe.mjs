/**
 * scripts/m11-decal-kante-probe.mjs — Lane m11-render3d-decal-kante-streuung.
 *
 * K0 (VORHER) + K2 (NACHHER) EINER Messkette fuer die zwei belegten Resthebel
 * der flachen Boden-Decals (Kiesel/Laub/Halme/Klumpen, DETAIL_FRAG +
 * Instanz-Transformation in src/render3d/details.ts):
 *   1. Stempel-Lesung: Instanzen stehen auf einem Rezept-Gitter -> im Nahband
 *      (3-6 m) liest das als achsenparallele Marker-Reihe.
 *   2. 1-px-Kantensaum: `if (c.a < 0.5) discard;` schneidet die Silhouette
 *      binaer -> flache Decals wirken wie ausgeschnittene Chips (Backlog #33540).
 *
 * VORAB FIXIERTE GATES (diese Zahlen sind der Vertrag, nicht das Ist):
 *   G1  binaryEdgeShare (Anteil Randpixel OHNE Zwischenstufe, Definition unten)
 *       faellt um >= 40 % relativ — bei 640x360 UND 1280x720.
 *   G2  Kantenbreite (Median der Zwischenstufen-Ringbreite) <= 2 px.
 *   G3  2-Frame-Diff im Nahband <= 1,5 % der Pixel (kein Flimmern des Dithers).
 *   G4  axisShare (Anteil Instanzen mit achsenparallelem Nachbarversatz,
 *       |dx|/dist < 0,25 ODER |dz|/dist < 0,25) <= VORHER - 15 pp.
 *   G5  cvDist (Std/Mean der Nachbarabstaende) >= 0,35.
 *   G6  Instanzzahl je Ebene +-0 (keine neuen Instanzen).
 *   G7  Draw-Calls +0, Texturen +0, fpsMin(640) >= 58, fpsMin-Delta >= -1.
 *   G8  0 JS-Fehler, gueltiger WebGL-Renderer (kein SwiftShader/llvmpipe).
 *   G9  Determinismus: 2x DetailLayer mit gleichem Seed -> gleicher Daten-Hash.
 *
 * Methode (deterministisch, echte Renderer-Module, feste Sim-Zeit T = 7.25):
 *   - Mini-Szene aus LightsRig + WorldField + DetailLayer; Kamera-Mathematik
 *     1:1 aus src/render3d/main.ts (playerCam) — Pose "nahband": Ziel = Anker,
 *     dist 4.5 m / tilt 55 / fov 30 -> sichtbares Nahband ~3-6 m.
 *   - (a) Stempel-Metrik aus den GERENDERTEN Instanzdaten (iPos/iMeta der
 *     Detail-Ebenen, nicht aus der Platzierungsliste): je flacher Instanz im
 *     Radius 8 m um den Anker der naechste Nachbar (gleiche Sprite-Art, weil
 *     "gleicher Marker" die Reihe erzeugt); axisShare/cvDist/meanNN/crowdShare.
 *   - (b) Kanten-Metrik: flache Detail-Ebene ALLEIN vor schwarzem Grund
 *     (Welt/Glow/aufrechte Ebene aus), Maske = Luma > 2. Randpixel = Maske ohne
 *     alle 4 Nachbarn; Innenreferenz = Mittel-Luma der Maske >= 2 px innen.
 *     Stufe = Luma(Randpixel)/Innenreferenz; "Zwischenstufe" = 0,25..0,80
 *     (binar = volle Sprite-Farbe ODER praktisch Grund). binaryEdgeShare =
 *     Anteil Randpixel ohne Zwischenstufe; Ringbreite = Kette von
 *     Zwischenstufen-Pixeln nach innen (Median/p90).
 *   - (c) Kosten: Draw-Calls (ganze Szene), Texturen, Instanzzahlen, fpsMin
 *     (90 Frames mit gl.finish, feste Sim-Zeit; fpsMin = 1000/maxFrameMs).
 *   - 4x-Nearest-Crops in-page (imageSmoothingEnabled = false), keine
 *     externen Bildwerkzeuge.
 *
 * Aufruf:
 *   node scripts/m11-decal-kante-probe.mjs --tag before
 *   node scripts/m11-decal-kante-probe.mjs --tag nachher
 *       [--out ~/games/.evidence/m11-render3d-decal-kante-streuung]
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, dirname } from "node:path";
import http from "node:http";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = arg("tag", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-decal-kante-streuung")));
const VW = 640;
const VH = 360;

const GATES = {
  binaryEdgeRelDropPct: 40,
  edgeWidthMaxPx: 2,
  flickerMaxPct: 1.5,
  axisDropPp: 15,
  axisTolFrac: 0.25,
  cvDistMin: 0.35,
  instanceDelta: 0,
  drawCallsDelta: 0,
  texturesDelta: 0,
  fpsMin640: 58,
  fpsMinDelta: -1,
  jsErrors: 0,
};

const result = {
  script: "scripts/m11-decal-kante-probe.mjs",
  lane: "m11-render3d-decal-kante-streuung",
  tag: TAG,
  at: new Date().toISOString(),
  gates: GATES,
  pose: "nahband: playerCam(anchor, dist 4.5, tilt 55, fov 30, lift 0.1) @ t=7.25",
  edgeDef:
    "Stufe = Luma(Randpixel)/Innenreferenz (Maske >= 2 px innen); Zwischenstufe = 0,25..0,80; binar = Rest",
  rendererString: null,
  rendererValid: false,
  errors: [],
  anchor: null,
  stamp: {},
  edge: {},
  costs: {},
  determinism: null,
  shots: {},
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import { DetailLayer } from "/src/render3d/details";

const VW = ${VW};
const VH = ${VH};

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(VW, VH);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 1);
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, VW / VH, 0.3, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);

const anchor = findWalkableAnchor();

function playerCam(px, pz, dist, tiltDeg, fov, lift, vh) {
  const tilt = (tiltDeg * Math.PI) / 180;
  const texel = (2 * dist * Math.tan((fov * Math.PI) / 360)) / vh;
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  camera.position.set(sx, heightNearest(sx, sz) + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, heightNearest(sx, sz) + lift, sz);
}
function camNah(vh) { playerCam(anchor.x, anchor.z, 4.5, 55, 30, 0.1, vh); }

const camRight = new THREE.Vector3();
const T = 7.25;
let simT = T;
function renderFrame() {
  lights.update(anchor.x, anchor.z, simT);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, simT);
  details.update(camera.position, camRight, simT);
  renderer.render(scene, camera);
}
function grab() {
  const c = document.createElement("canvas");
  c.width = VW; c.height = VH;
  const ctx = c.getContext("2d");
  ctx.drawImage(glCanvas, 0, 0);
  return ctx.getImageData(0, 0, VW, VH).data;
}
function png(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  return c.toDataURL("image/png");
}
/** 4x-Nearest-Crop aus dem aktuellen GL-Frame. */
function crop4x(sx, sy, cw, ch) {
  return png(cw * 4, ch * 4, (ctx) => ctx.drawImage(glCanvas, sx, sy, cw, ch, 0, 0, cw * 4, ch * 4));
}

// --- Detail-Ebenen ----------------------------------------------------------
const meshes = details.group.children.filter((m) => m.material && m.material.uniforms && m.material.uniforms.uFlat);
const layers = meshes.map((mesh) => {
  const posAttr = mesh.geometry.getAttribute("iPos");
  const metaAttr = mesh.geometry.getAttribute("iMeta");
  const origW = Float32Array.from({ length: posAttr.count }, (_, i) => posAttr.array[i * 4 + 3]);
  const spriteOf = Array.from({ length: metaAttr.count }, (_, i) => Math.round(metaAttr.array[i * 4 + 1]));
  return { mesh, posAttr, metaAttr, spriteOf, origW, flat: mesh.material.uniforms.uFlat.value === 1 };
});
const flatLayers = layers.filter((l) => l.flat);
const upLayers = layers.filter((l) => !l.flat);
if (flatLayers.length === 0) throw new Error("keine flache Detail-Ebene (uFlat=1) gefunden");
const glowMeshes = details.group.children.filter((m) => !layers.some((l) => l.mesh === m));

function setWidths(enable, flatOnly) {
  for (const l of layers) {
    if (flatOnly !== undefined && l.flat !== flatOnly) {
      for (let i = 0; i < l.posAttr.count; i++) l.posAttr.array[i * 4 + 3] = 0;
    } else {
      for (let i = 0; i < l.posAttr.count; i++) {
        l.posAttr.array[i * 4 + 3] = enable === null ? l.origW[i] : enable(l.spriteOf[i]) ? l.origW[i] : 0;
      }
    }
    l.posAttr.needsUpdate = true;
  }
}
function restoreAll() { setWidths(null); }

// Isolation: alles ausser den flachen Detail-Meshes ausblenden. Robuster als
// group.visible, weil WorldField/LightsRig eigene Objekte in die Szene haengen
// (Laternen-Glow war im ersten Lauf als 253-Luma-Flaeche sichtbar -> Randmaske
// mass den Bildschirmrand statt der Decal-Silhouette).
const savedBackground = scene.background;
const flatMeshes = flatLayers.map((l) => l.mesh);
const keepVisible = new Set();
for (const m of flatMeshes) { let o = m; while (o) { keepVisible.add(o); o = o.parent; } }
const visSaved = new Map();
function isolate(show) {
  if (show) {
    for (const [o, v] of visSaved) o.visible = v;
    visSaved.clear();
    scene.background = savedBackground;
    return;
  }
  // Der Himmel ist scene.background (lights.ts:1097, nightDeep) und deckt sonst
  // den ganzen Frame: Maske = alles. Fuer die Kanten-Metrik aus.
  scene.background = null;
  scene.traverse((o) => {
    if (o.isLight || keepVisible.has(o)) return;
    if (!visSaved.has(o)) visSaved.set(o, o.visible);
    o.visible = false;
  });
}
function restoreVisibility() { isolate(true); }

// --- Luma -------------------------------------------------------------------
const ENC = new Uint8Array(256);
for (let v = 0; v < 256; v++) ENC[v] = Math.round(255 * Math.pow(v / 255, 1 / 2.2));
function lumaAt(px, o) { return 0.2126 * ENC[px[o]] + 0.7152 * ENC[px[o + 1]] + 0.0722 * ENC[px[o + 2]]; }
function lumaBuf(buf) {
  const out = new Float32Array(VW * VH);
  for (let p = 0, i = 0; i < VW * VH; i++, p += 4) out[i] = lumaAt(buf, p);
  return out;
}

// --- (a) Stempel-Metrik aus den gerenderten Instanzdaten --------------------
function stampStats(onlyFlat) {
  const pts = [];
  const perSprite = new Map();
  for (const l of layers) {
    if (onlyFlat !== undefined && l.flat !== onlyFlat) continue;
    for (let i = 0; i < l.posAttr.count; i++) {
      const x = l.posAttr.array[i * 4], z = l.posAttr.array[i * 4 + 2];
      if (Math.hypot(x - anchor.x, z - anchor.z) > 8) continue; // Nahband-Fenster
      const s = l.spriteOf[i];
      pts.push({ x, z, s });
      perSprite.set(s, (perSprite.get(s) ?? 0) + 1);
    }
  }
  const groups = new Map();
  for (const p of pts) {
    if (!groups.has(p.s)) groups.set(p.s, []);
    groups.get(p.s).push(p);
  }
  function statOf(arr) {
    const nn = [];
    let axis = 0, crowd = 0;
    for (let a = 0; a < arr.length; a++) {
      let best = Infinity, bx = 0, bz = 0;
      for (let b = 0; b < arr.length; b++) {
        if (a === b) continue;
        const dx = arr[b].x - arr[a].x, dz = arr[b].z - arr[a].z;
        const d = Math.hypot(dx, dz);
        if (d < best) { best = d; bx = dx; bz = dz; }
      }
      if (!Number.isFinite(best) || best === 0) continue;
      nn.push(best);
      const f = Math.abs(bx) / best, fz = Math.abs(bz) / best;
      if (f < ${GATES.axisTolFrac} || fz < ${GATES.axisTolFrac}) axis++;
      if (best < 0.15) crowd++;
    }
    const n = nn.length;
    if (n === 0) return { n: 0, axisSharePct: null, cvDist: null, meanNN: null, medianNN: null, crowdSharePct: null };
    const mean = nn.reduce((s, v) => s + v, 0) / n;
    const sd = Math.sqrt(nn.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
    const sorted = [...nn].sort((x, y) => x - y);
    return {
      n,
      axisSharePct: +((100 * axis) / n).toFixed(1),
      cvDist: +(sd / mean).toFixed(3),
      meanNN: +mean.toFixed(3),
      medianNN: +sorted[Math.floor(n / 2)].toFixed(3),
      crowdSharePct: +((100 * crowd) / n).toFixed(1),
    };
  }
  const bySprite = {};
  for (const [s, arr] of [...groups.entries()].sort((a, b) => a[0] - b[0])) bySprite[String(s)] = statOf(arr);
  return { flat: onlyFlat === undefined ? null : onlyFlat, instancesInBand: pts.length, all: statOf(pts), bySprite };
}

// --- (b) Kanten-Metrik ------------------------------------------------------
function edgeStats(luma) {
  const on = luma;
  const idx = (x, y) => y * VW + x;
  const mask = new Uint8Array(VW * VH);
  for (let i = 0; i < mask.length; i++) mask[i] = on[i] > 2 ? 1 : 0;
  // 1x erodiert (4-Nachbarn) -> Rand = Maske ohne Erodierte
  const er1 = new Uint8Array(VW * VH);
  const er2 = new Uint8Array(VW * VH);
  const erode = (src, dst) => {
    for (let y = 1; y < VH - 1; y++) {
      for (let x = 1; x < VW - 1; x++) {
        const i = idx(x, y);
        dst[i] = src[i] && src[idx(x - 1, y)] && src[idx(x + 1, y)] && src[idx(x, y - 1)] && src[idx(x, y + 1)] ? 1 : 0;
      }
    }
  };
  erode(mask, er1);
  erode(er1, er2);
  let coreSum = 0, coreN = 0;
  for (let i = 0; i < mask.length; i++) if (er2[i]) { coreSum += on[i]; coreN++; }
  const core = coreN ? coreSum / coreN : 0;
  const hist = new Array(10).fill(0);
  let bN = 0, noStep = 0;
  const widths = [];
  const boundary = new Uint8Array(VW * VH);
  for (let y = 1; y < VH - 1; y++) {
    for (let x = 1; x < VW - 1; x++) {
      const i = idx(x, y);
      if (!mask[i] || er1[i]) continue;
      boundary[i] = 1;
      bN++;
      const r = core > 0 ? on[i] / core : 0;
      hist[Math.min(9, Math.max(0, Math.round(r * 9)))]++;
      const mid = r >= 0.25 && r <= 0.8;
      if (!mid) noStep++;
      // Ringbreite: von diesem Randpixel nach innen (zu er2 hin) Zwischenstufen zaehlen
      let w = 0, cx = x, cy = y;
      for (let k = 0; k < 4; k++) {
        // Schritt in Richtung Masse-Inneres (Nachbar mit er1/er2)
        let nx = cx, ny = cy, found = false;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const j = idx(cx + dx, cy + dy);
          if (mask[j] && !boundary[j] && on[j] / core >= 0.25 && on[j] / core <= 0.8) {
            nx = cx + dx; ny = cy + dy; found = true; break;
          }
        }
        if (!found) break;
        w++; cx = nx; cy = ny;
      }
      widths.push(w + 1);
    }
  }
  widths.sort((a, b) => a - b);
  const q = (p) => (widths.length ? widths[Math.min(widths.length - 1, Math.floor(p * widths.length))] : null);
  void boundary;
  return {
    boundaryPx: bN,
    coreLuma: +core.toFixed(2),
    binaryEdgeSharePct: bN ? +((100 * noStep) / bN).toFixed(1) : null,
    edgeWidthPxMedian: q(0.5),
    edgeWidthPxP90: q(0.9),
    stepHistogramPct: hist.map((v) => (bN ? +((100 * v) / bN).toFixed(1) : 0)),
  };
}
function diffPct(a, b) {
  let n = 0;
  for (let p = 0; p < VW * VH * 4; p += 4) {
    if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2]) n++;
  }
  return +((100 * n) / (VW * VH)).toFixed(3);
}

// --- Determinismus-Hash der gebauten Ebene ----------------------------------
function layerHash(detailLayer) {
  let h = 0x811c9dc5;
  for (const m of detailLayer.group.children) {
    if (!m.material || !m.material.uniforms || !m.material.uniforms.uFlat) continue;
    for (const name of ["iPos", "iMeta"]) {
      const attr = m.geometry.getAttribute(name);
      if (!attr) continue;
      const arr = attr.array;
      for (let i = 0; i < arr.length; i++) {
        // Float -> Bits (bitgleich; -0 == 0 normalisiert)
        const v = Math.round(arr[i] * 1e4) | 0;
        h ^= v & 0xff; h = Math.imul(h, 0x01000193);
        h ^= (v >>> 8) & 0xff; h = Math.imul(h, 0x01000193);
        h ^= (v >>> 16) & 0xff; h = Math.imul(h, 0x01000193);
      }
    }
  }
  return h >>> 0;
}

window.__probeRun = async () => {
  const stamp = {};
  const edge = {};
  const costs = {};
  const shots = {};

  // ---- Pose nahband 640 ----------------------------------------------------
  renderer.setSize(VW, VH);
  camera.aspect = VW / VH;
  camNah(VH);
  restoreAll();
  simT = T;

  // (a) Stempel-Metrik: flache + aufrechte Instanzen im Nahband
  stamp.flat = stampStats(true);
  stamp.upright = stampStats(false);

  // (b) Kanten-Metrik: flache Ebene allein vor schwarzem Grund
  isolate(false);
  setWidths(() => false);
  renderFrame();
  const off = lumaBuf(grab());
  setWidths(null, true);
  renderFrame();
  const flatOnly = grab();
  const flatLuma = lumaBuf(flatOnly);
  edge.allFlat = edgeStats(flatLuma);
  // Kontrollwert: leerer Frame muss (nahezu) schwarz sein, sonst misst die
  // Randmaske Fremdgeometrie statt der Decal-Silhouette.
  let offMax = 0;
  for (let i = 0; i < off.length; i++) if (off[i] > offMax) offMax = off[i];
  edge.offFrameMaxLuma = +offMax.toFixed(2);
  // Shots fuer die Sichtpruefung (isoliert + 4x)
  const flatImg640 = png(VW, VH, (ctx) => ctx.drawImage(glCanvas, 0, 0));
  const flatCrop4x = crop4x(Math.round(VW * 0.25), Math.round(VH * 0.25), Math.round(VW * 0.5), Math.round(VH * 0.5));

  // Flimmern der Decal-Ebene: 2 Frames (T und T+1/60) ISOLIERT — der Dither
  // darf nicht zeitabhaengig sein. Vollbild-Diff zusaetzlich als Referenz
  // (Gras-Wind/Glow pulsen dort bauartbedingt, nicht Teil des Gates).
  simT = T;
  renderFrame();
  const isA = grab();
  simT = T + 1 / 60;
  renderFrame();
  const isB = grab();
  const flicker = diffPct(isA, isB);
  simT = T;
  isolate(true);
  restoreAll();

  // (c) Kosten 640: Draw-Calls ganze Szene, Texturen, Instanzen
  renderFrame();
  renderer.info.reset();
  renderFrame();
  const draw640 = renderer.info.render.calls;
  const tex = renderer.info.memory.textures;
  const inst = { flat: flatLayers.reduce((n, l) => n + l.posAttr.count, 0), upright: upLayers.reduce((n, l) => n + l.posAttr.count, 0) };

  // fpsMin 640: 90 Frames mit gl.finish
  const gl = renderer.getContext();
  const syncPx = new Uint8Array(4);
  const frameMs = [];
  for (let i = 0; i < 90; i++) {
    const t0 = performance.now();
    renderFrame();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx); // echter Sync-Punkt
    frameMs.push(performance.now() - t0);
  }
  const sortedMs = [...frameMs].sort((a, b) => a - b);
  const fpsOf = () => ({
    fpsMin: +(1000 / sortedMs[sortedMs.length - 1]).toFixed(1),
    fpsMedian: +(1000 / sortedMs[Math.floor(sortedMs.length / 2)]).toFixed(1),
    p95Ms: +sortedMs[Math.floor(0.95 * (sortedMs.length - 1))].toFixed(3),
    frames: sortedMs.length,
  });
  costs.v640 = { drawCalls: draw640, textures: tex, instances: inst, ...fpsOf() };

  // Vollbild-Referenz (nicht Gate): Gras-Wind/Glow pulsen bauartbedingt.
  simT = T;
  renderFrame();
  const fA = grab();
  simT = T + 1 / 60;
  renderFrame();
  const fB = grab();
  const flickerFullScene = diffPct(fA, fB);
  simT = T;

  // ---- Pose nahband 1280 ---------------------------------------------------
  const VW2 = 1280, VH2 = 720;
  // Canvas-Puffer fuer die Zweitaufloesung: zweiter Renderer, gleiche Szene.
  const r2 = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  r2.setPixelRatio(1);
  r2.setSize(VW2, VH2);
  r2.outputColorSpace = THREE.SRGBColorSpace;
  r2.setClearColor(0x000000, 1);
  const cam2 = new THREE.PerspectiveCamera(30, VW2 / VH2, 0.3, 300);
  const camRight2 = new THREE.Vector3();
  const lights2 = lights;
  function renderFrame2() {
    lights2.update(anchor.x, anchor.z, T);
    cam2.updateMatrixWorld();
    camRight2.set(1, 0, 0).applyQuaternion(cam2.quaternion);
    world.update(cam2.position, lights2.lantern.position, T);
    // DetailLayer haelt EINE Kamera-Position pro update -> fuer den 720p-Beleg
    details.update(cam2.position, camRight2, T);
    r2.render(scene, cam2);
  }
  function grab2() {
    const c = document.createElement("canvas");
    c.width = VW2; c.height = VH2;
    const ctx = c.getContext("2d");
    ctx.drawImage(r2.domElement, 0, 0);
    return ctx.getImageData(0, 0, VW2, VH2).data;
  }
  // 720p-Kamera mit identischer playerCam-Mathematik
  {
    const tilt = (55 * Math.PI) / 180;
    const texel = (2 * 4.5 * Math.tan((30 * Math.PI) / 360)) / VH2;
    const sx = Math.round(anchor.x / texel) * texel;
    const sz = Math.round(anchor.z / texel) * texel;
    cam2.position.set(sx, heightNearest(sx, sz) + Math.sin(tilt) * 4.5, sz - Math.cos(tilt) * 4.5);
    cam2.lookAt(sx, heightNearest(sx, sz) + 0.1, sz);
  }
  renderFrame2();
  restoreAll();
  renderFrame2();
  renderer.info.reset();
  r2.info.reset();
  renderFrame2();
  const draw1280 = r2.info.render.calls;

  // Kanten-Metrik 1280 (gleiche Methode, anderer Puffer)
  isolate(false);
  setWidths(() => false);
  renderFrame2();
  const off2 = grab2();
  setWidths(null, true);
  renderFrame2();
  const flat2 = grab2();
  isolate(true);
  restoreAll();
  // Luma in 1280er Puffergroesse
  const luma1280 = new Float32Array(VW2 * VH2);
  let offMax2 = 0;
  for (let p = 0, i = 0; i < VW2 * VH2; i++, p += 4) {
    luma1280[i] = 0.2126 * ENC[flat2[p]] + 0.7152 * ENC[flat2[p + 1]] + 0.0722 * ENC[flat2[p + 2]];
    const lo = 0.2126 * ENC[off2[p]] + 0.7152 * ENC[off2[p + 1]] + 0.0722 * ENC[off2[p + 2]];
    if (lo > offMax2) offMax2 = lo;
  }
  // edgeStats arbeitet auf VW/VH — hier eigene Kopie fuer 1280
  function edgeStatsRes(luma, W, H) {
    const idx = (x, y) => y * W + x;
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < mask.length; i++) mask[i] = luma[i] > 2 ? 1 : 0;
    const er1 = new Uint8Array(W * H), er2 = new Uint8Array(W * H);
    const erode = (src, dst) => {
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = idx(x, y);
        dst[i] = src[i] && src[idx(x - 1, y)] && src[idx(x + 1, y)] && src[idx(x, y - 1)] && src[idx(x, y + 1)] ? 1 : 0;
      }
    };
    erode(mask, er1); erode(er1, er2);
    let coreSum = 0, coreN = 0;
    for (let i = 0; i < mask.length; i++) if (er2[i]) { coreSum += luma[i]; coreN++; }
    const core = coreN ? coreSum / coreN : 0;
    let bN = 0, noStep = 0;
    const widths = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = idx(x, y);
      if (!mask[i] || er1[i]) continue;
      bN++;
      const r = core > 0 ? luma[i] / core : 0;
      if (!(r >= 0.25 && r <= 0.8)) noStep++;
      let w = 0, cx = x, cy = y;
      for (let k = 0; k < 4; k++) {
        let nx = cx, ny = cy, found = false;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const j = idx(cx + dx, cy + dy);
          if (mask[j] && !er1[j] && luma[j] / core >= 0.25 && luma[j] / core <= 0.8) { nx = cx + dx; ny = cy + dy; found = true; break; }
        }
        if (!found) break;
        w++; cx = nx; cy = ny;
      }
      widths.push(w + 1);
    }
    widths.sort((a, b) => a - b);
    const q = (p) => (widths.length ? widths[Math.min(widths.length - 1, Math.floor(p * widths.length))] : null);
    return {
      boundaryPx: bN,
      coreLuma: +core.toFixed(2),
      binaryEdgeSharePct: bN ? +((100 * noStep) / bN).toFixed(1) : null,
      edgeWidthPxMedian: q(0.5),
      edgeWidthPxP90: q(0.9),
    };
  }
  edge.allFlat1280 = edgeStatsRes(luma1280, VW2, VH2);
  edge.offFrameMaxLuma1280 = +offMax2.toFixed(2);
  // 720p-Shots (ganze Szene) + 4x-Crops
  renderFrame2();
  const full1280 = png(1280, 720, (ctx) => ctx.drawImage(r2.domElement, 0, 0));
  const crop1280 = png(1280, 720, (ctx) => ctx.drawImage(r2.domElement, 320, 180, 320, 180, 0, 0, 1280, 720));
  // 640er Vollbild + Crop (aus dem 640er Renderer)
  renderer.setSize(VW, VH);
  camera.aspect = VW / VH;
  camNah(VH);
  restoreAll();
  renderFrame();
  const full640 = png(VW, VH, (ctx) => ctx.drawImage(glCanvas, 0, 0));
  const crop640 = crop4x(Math.round(VW * 0.25), Math.round(VH * 0.25), Math.round(VW * 0.5), Math.round(VH * 0.5));

  // Kosten 1280
  r2.info.reset();
  renderFrame2();
  costs.v1280 = { drawCalls: draw1280, textures: r2.info.memory.textures };

  // Determinismus: zweite DetailLayer-Instanz, gleicher Seed -> gleicher Hash
  const layer2 = new DetailLayer();
  const hA = layerHash(details), hB = layerHash(layer2);

  r2.dispose();

  return {
    stamp, edge, costs, shots: {
      "full-640x360.png": full640,
      "crop4x-640x360.png": crop640,
      "full-1280x720.png": full1280,
      "crop4x-1280x720.png": crop1280,
      "flatonly-640x360.png": flatImg640,
      "flatonly-crop4x-640x360.png": flatCrop4x,
    },
    flickerPct: flicker,
    flickerFullScenePct: flickerFullScene,
    determinism: {
      same: hA === hB,
      hashA: hA, hashB: hB,
      method: "2x DetailLayer(), FNV-1a ueber iPos+iMeta (1e-4-Quantisierung)",
    },
    anchor: { x: anchor.x, z: anchor.z },
    rendererString: (() => {
      const g = renderer.getContext();
      const ext = g.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
  };
};
window.__probeReady = true;
</script>
</body></html>`;

const port = 6100 + Math.floor(Math.random() * 300);
let viteServer = null;

async function waitReady() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/__probe`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("vite-Server nicht bereit");
}

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

let browser = null;
try {
  const vite = await import("vite");
  viteServer = await vite.createServer({ root: process.cwd(), logLevel: "error", server: { middlewareMode: true, hmr: false } });
  const server = http.createServer((req, res) => {
    if (req.url && req.url.startsWith("/__probe")) {
      viteServer.transformIndexHtml("/__probe", PAGE).then((html) => {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      }).catch((e) => { res.statusCode = 500; res.end(String(e)); });
      return;
    }
    viteServer.middlewares(req, res, () => { res.statusCode = 404; res.end(); });
  });
  await new Promise((res) => server.listen(port, "127.0.0.1", res));
  await waitReady();

  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const harnessNoise = (t) => /WebSocket|\[vite\]|Failed to send error to Vite/i.test(t);
  page.on("pageerror", (e) => { if (!harnessNoise(String(e))) result.errors.push(`pageerror: ${e}`); });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    if (harnessNoise(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probe = await page.evaluate(() => window.__probeRun());
  result.stamp = probe.stamp;
  result.edge = probe.edge;
  result.costs = probe.costs;
  result.flickerPct = probe.flickerPct;
  result.determinism = probe.determinism;
  result.anchor = probe.anchor;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${probe.rendererString}`);

  for (const [name, url] of Object.entries(probe.shots)) {
    const p = resolve(OUT, `${TAG}-${name}`);
    writeFileSync(p, Buffer.from(url.split(",")[1], "base64"));
    result.shots[name] = p;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (viteServer) await viteServer.close().catch(() => {});
}

result.pass = result.errors.length === 0 && result.rendererValid && result.determinism?.same === true;

// Kumulierte Rohdatei: probe.json haelt before UND nachher; zusaetzlich
// <tag>.json als Einzelbeleg (Briefing: before.json).
const probeJson = resolve(OUT, "probe.json");
let all = {};
if (existsSync(probeJson)) {
  try { all = JSON.parse(readFileSync(probeJson, "utf8")); } catch { all = {}; }
}
all[TAG] = result;
mkdirSync(dirname(probeJson), { recursive: true });
writeFileSync(probeJson, JSON.stringify(all, null, 2));
writeFileSync(resolve(OUT, `${TAG}.json`), JSON.stringify(result, null, 2));

// --- Gates (nur tag=nachher, gegen before) ---------------------------------
let gateReport = null;
if (TAG === "nachher" && all.before) {
  const b = all.before, a = all.nachher;
  const g = {};
  const rel = (bv, av) => (bv && bv.binaryEdgeSharePct ? +((100 * (av.binaryEdgeSharePct - bv.binaryEdgeSharePct)) / bv.binaryEdgeSharePct).toFixed(1) : null);
  const e640 = { before: b.edge.allFlat, after: a.edge.allFlat, relPct: rel(b.edge.allFlat, a.edge.allFlat) };
  const e1280 = { before: b.edge.allFlat1280, after: a.edge.allFlat1280, relPct: rel(b.edge.allFlat1280, a.edge.allFlat1280) };
  g.G1_binaryEdge = {
    gate: `<= -${GATES.binaryEdgeRelDropPct} % relativ (640 UND 1280)`,
    e640, e1280,
    pass: [e640.relPct, e1280.relPct].every((v) => v !== null && v <= -GATES.binaryEdgeRelDropPct),
  };
  g.G2_edgeWidth = {
    gate: `<= ${GATES.edgeWidthMaxPx} px Median (640 + 1280)`,
    e640: e640.after.edgeWidthPxMedian, e1280: e1280.after.edgeWidthPxMedian,
    pass: [e640.after.edgeWidthPxMedian, e1280.after.edgeWidthPxMedian].every((v) => v !== null && v <= GATES.edgeWidthMaxPx),
  };
  g.G3_flicker = {
    gate: `<= ${GATES.flickerMaxPct} % Pixel`,
    before: b.flickerPct, after: a.flickerPct,
    pass: a.flickerPct !== null && a.flickerPct <= GATES.flickerMaxPct,
  };
  const ab = b.stamp.flat.all, aa = a.stamp.flat.all;
  g.G4_axis = {
    gate: `<= VORHER - ${GATES.axisDropPp} pp`,
    before: ab.axisSharePct, after: aa.axisSharePct,
    dropPp: ab.axisSharePct !== null && aa.axisSharePct !== null ? +(ab.axisSharePct - aa.axisSharePct).toFixed(1) : null,
    pass: ab.axisSharePct !== null && aa.axisSharePct !== null && aa.axisSharePct <= ab.axisSharePct - GATES.axisDropPp,
  };
  g.G5_cv = {
    gate: `>= ${GATES.cvDistMin}`,
    before: ab.cvDist, after: aa.cvDist,
    pass: aa.cvDist !== null && aa.cvDist >= GATES.cvDistMin,
  };
  g.G6_instances = {
    gate: "+-0",
    before: b.costs.v640.instances, after: a.costs.v640.instances,
    pass: a.costs.v640.instances.flat === b.costs.v640.instances.flat && a.costs.v640.instances.upright === b.costs.v640.instances.upright,
  };
  g.G7_costs = {
    gate: `Draw +${GATES.drawCallsDelta}, Texturen +${GATES.texturesDelta}, fpsMin 640 >= ${GATES.fpsMin640}, fpsMin-Delta >= ${GATES.fpsMinDelta}`,
    draw: { before: b.costs.v640.drawCalls, after: a.costs.v640.drawCalls },
    textures: { before: b.costs.v640.textures, after: a.costs.v640.textures },
    fpsMin640: { before: b.costs.v640.fpsMin, after: a.costs.v640.fpsMin },
    fpsMinDelta: +(a.costs.v640.fpsMin - b.costs.v640.fpsMin).toFixed(1),
    pass:
      a.costs.v640.drawCalls - b.costs.v640.drawCalls <= GATES.drawCallsDelta &&
      a.costs.v640.textures - b.costs.v640.textures <= GATES.texturesDelta &&
      a.costs.v640.fpsMin >= GATES.fpsMin640 &&
      a.costs.v640.fpsMin - b.costs.v640.fpsMin >= GATES.fpsMinDelta,
  };
  g.G8_errors = { gate: "0 JS-Fehler, gueltiger Renderer", errors: a.errors, renderer: a.rendererString, pass: a.errors.length === 0 && a.rendererValid };
  g.G9_determinism = { gate: "gleicher Seed -> gleicher Hash", hash: a.determinism, pass: a.determinism?.same === true };
  gateReport = g;
  result.gateReport = g;
  writeFileSync(probeJson, JSON.stringify(all, null, 2));
  writeFileSync(resolve(OUT, `${TAG}.json`), JSON.stringify(result, null, 2));
}

console.log(JSON.stringify({
  tag: TAG,
  pass: result.pass,
  renderer: result.rendererString,
  stampFlat: result.stamp?.flat?.all,
  stampUpright: result.stamp?.upright?.all,
  edge640: result.edge?.allFlat,
  edge1280: result.edge?.allFlat1280,
  offFrameMaxLuma: result.edge?.offFrameMaxLuma,
  offFrameMaxLuma1280: result.edge?.offFrameMaxLuma1280,
  costs: result.costs,
  flickerPct: result.flickerPct,
  determinism: result.determinism,
  gateReport,
  errors: result.errors,
}, null, 2));
process.exit(result.pass && (!gateReport || Object.values(gateReport).every((x) => x.pass)) ? 0 : 1);

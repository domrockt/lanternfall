#!/usr/bin/env node
/**
 * scripts/m11-weltkachel-4m-probe.mjs — Lane m11-worldgen-weltkachel-4m-satz.
 *
 * K0/K3: misst die sichtbare WIEDERHOLUNG des Bodens auf dem LIVE-Pfad
 * (WorldField-Terrain, `?r=three`-Entry) UND den 4-m-Kachel-Pfad
 * (src/worldgen/groundtex.ts, TerrainRing) getrennt — damit die Frage
 * "welche Kachel traegt das Bild?" mit einer Zahl beantwortet ist.
 *
 * Vorab fixierte Methode (keine Nachjustierung nach der Messung):
 *  - Roh-Albedo des LIVE-Bodens (WorldField.terrainMat uDbg = 1: 6-Layer-Splat,
 *    ohne Toon/Fog/Makro-Ton) in orthografischer Draufsicht.
 *  - Zwei Skalen:
 *      scale 64 px/m : LIVE-Kachel (1 m, GROUND_TILE_PX = 128) = 64 px
 *      scale 16 px/m : 4-m-Kachel (groundtex.ts GROUND_TILE_M) = 64 px
 *  - Crop 200x200 px; Metrik A: "Periode" rep(d) = 1 - meanAbsDiff(d)/ctrl,
 *    ctrl = max meanAbsDiff bei 7/11/13/17 px (nicht-periodische Offsets).
 *    rep ~ 1 => Pixel wiederholen sich exakt im Abstand d; rep ~ 0 => keine
 *    Wiederholung. Gemessen bei d = 1 Kachel und 2 Kacheln.
 *  - Metrik B (Briefing-Form): Anteil 64x64-Bloecke im 200x200-Crop, die einen
 *    Zwilling haben (mean |dRGB| <= 1 bzw. exakt 0).
 *  - Kaltstart "Bodenkachel": Erzeugungszeit (CPU) des LIVE-Kachelsatzes
 *    (makeGroundTiles) und des 4-m-Satzes (GROUND_TILE_VARIANTS x
 *    makeGroundTextureData), je 3 Laeufe, Minimum.
 *  - Texturen/VRAM: renderer.info.memory.textures + Bytes der Kachelsaetze.
 *  - 1280x720-Shot der Boden-Kamera (echte Renderer-Module, wie
 *    scripts/m11-boden-stempel-dichte-probe.mjs), Renderer-String, 0 JS-Fehler,
 *    Determinismus (2x derselbe Frame bitgleich).
 *
 * KEINE FPS-/Echtzeit-Messung (Kaltstart ist CPU-Zeit, kein rAF) -> ohne flock.
 * Aufruf:
 *   node scripts/m11-weltkachel-4m-probe.mjs --label before
 *     [--out ~/games/.evidence/m11-weltkachel-4m-satz]
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import http from "node:http";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-weltkachel-4m-satz")));
const VW = 1280;
const VH = 720;

const result = {
  script: "scripts/m11-weltkachel-4m-probe.mjs",
  lane: "m11-worldgen-weltkachel-4m-satz",
  label: LABEL,
  at: new Date().toISOString(),
  errors: [],
  rendererString: null,
  rendererValid: false,
  livePath: null,
  periodicity: null,
  blockShare: null,
  coldStart: null,
  textures: null,
  determinism: null,
  shots: {},
  gates: null,
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import * as Tex from "/src/worldgen/preview/textures";
const { makeGroundTiles, GROUND_TILE_PX, GROUND_LAYERS } = Tex;
import {
  makeGroundTextureData, GROUND_TEX_PX, GROUND_TILE_M, GROUND_TILE_VARIANTS,
} from "/src/worldgen/groundtex";

const VW = ${VW}, VH = ${VH}, CROP = 200, BLOCK = 64;

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(VW, VH);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, VW / VH, 0.5, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);

const anchor = findWalkableAnchor();
const focus = { x: anchor.x, z: anchor.z };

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
function camBoden() {
  playerCam(anchor.x, anchor.z + 2.5, 9, 62, 30, 0.15, VH);
  focus.x = anchor.x; focus.z = anchor.z + 2.5;
}

/** Ortho-Draufsicht (Albedo-Messung): pxPerM Bild-px je Weltmeter. */
let ortho = null;
function orthoCam(pxPerM) {
  const halfW = VW / (2 * pxPerM);
  const halfH = VH / (2 * pxPerM);
  ortho = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.5, 200);
  const gy = heightNearest(anchor.x, anchor.z);
  ortho.position.set(anchor.x, gy + 60, anchor.z);
  ortho.up.set(0, 0, -1);
  ortho.lookAt(anchor.x, gy, anchor.z);
  ortho.updateMatrixWorld();
  return ortho;
}

const camRight = new THREE.Vector3();
function drawShaded(t) {
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, t);
  lights.update(focus.x, focus.z, t);
  renderer.render(scene, camera);
  return glCanvas.toDataURL("image/png");
}
/** Nur die Boden-Meshes (Material === terrainMat) sichtbar lassen:
 *  die Albedo-Messung darf nicht auf Props/Wasser/Schatten fallen. */
function floorOnly(on) {
  world.group.traverse((o) => {
    if (!o.isMesh) return;
    if (on) o.visible = o.material === world.terrainMat;
    else o.visible = true;
  });
}
function drawDbg(pxPerM, dbgVal) {
  const cam = orthoCam(pxPerM);
  const mat = world.terrainMat;
  const prev = mat.uniforms.uDbg.value;
  mat.uniforms.uDbg.value = dbgVal;
  floorOnly(true);
  world.update(cam.position, lights.lantern.position, 7.25);
  renderer.render(scene, cam);
  const url = glCanvas.toDataURL("image/png");
  floorOnly(false);
  mat.uniforms.uDbg.value = prev;
  return url;
}
/** rohe Splat-Albedo (uDbg = 1), ohne Toon/Fog/Makro-Ton */
function drawAlbedo(pxPerM) { return drawDbg(pxPerM, 1); }

function crop4(dataUrl, x0, y0, w, h) {
  return new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const c = document.createElement("canvas");
      c.width = w * 4; c.height = h * 4;
      const ctx = c.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, x0, y0, w, h, 0, 0, w * 4, h * 4);
      res(c.toDataURL("image/png"));
    });
  });
}

function imageData(url) {
  return new Promise((res) => {
    const img = new Image();
    img.src = url;
    img.decode().then(() => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      res(ctx.getImageData(0, 0, img.width, img.height).data);
    });
  });
}

const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

/** Crop-Wahl VOR der Messung fixiert: 200x200-Crop auf einem 100-px-Gitter,
 *  gewaehlt wird das Fenster mit der hoechsten Luma-Streuung (dort ist Struktur
 *  sichtbar; im dunklen Pfad-/Wasserband ist Rauschen konturlos). */
function bestCrop(data) {
  const L = new Float64Array(VW * VH);
  for (let i = 0; i < VW * VH; i++) L[i] = luma(data, i * 4);
  let bx = 0, by = 0, bs = -1;
  for (let y = 0; y + CROP <= VH; y += 100)
    for (let x = 0; x + CROP <= VW; x += 100) {
      let s = 0, q = 0, n = CROP * CROP;
      for (let j = 0; j < CROP; j++)
        for (let i = 0; i < CROP; i++) { const v = L[(y + j) * VW + x + i]; s += v; q += v * v; }
      const std = Math.sqrt(q / n - (s / n) ** 2);
      if (std > bs) { bs = std; bx = x; by = y; }
    }
  return { x0: bx, y0: by, std: +bs.toFixed(3) };
}

/** Metrik A: Periode im gewaehlten 200x200-Crop.
 *  rep = 1 - meanAbsDiff(d)/ctrl; ctrl = max ueber nicht-periodische Offsets. */
function periodOf(data, dx, dy, crop) {
  const { x0, y0 } = crop;
  const L = new Float64Array(CROP * CROP);
  for (let y = 0; y < CROP; y++)
    for (let x = 0; x < CROP; x++) L[y * CROP + x] = luma(data, ((y0 + y) * VW + x0 + x) * 4);
  const mad = (ddx, ddy) => {
    let s = 0, n = 0;
    for (let y = 0; y + ddy < CROP; y++)
      for (let x = 0; x + ddx < CROP; x++) { s += Math.abs(L[y * CROP + x] - L[(y + ddy) * CROP + x + ddx]); n++; }
    return s / n;
  };
  const ctrl = Math.max(mad(7, 0), mad(11, 0), mad(13, 0), mad(17, 0), mad(0, 11));
  const d = mad(dx, dy);
  return { meanAbsDiff: +d.toFixed(3), ctrl: +ctrl.toFixed(3), rep: +(1 - d / ctrl).toFixed(4) };
}

/** Metrik B: 64x64-Bloecke im 200x200-Crop, die einen Zwilling haben. */
function blockShare(data, crop) {
  const { x0, y0 } = crop;
  const n = Math.floor(CROP / BLOCK);
  const blocks = [];
  for (let by = 0; by < n; by++)
    for (let bx = 0; bx < n; bx++) {
      const px = new Uint8ClampedArray(BLOCK * BLOCK * 3);
      for (let y = 0; y < BLOCK; y++)
        for (let x = 0; x < BLOCK; x++) {
          const o = ((y0 + by * BLOCK + y) * VW + x0 + bx * BLOCK + x) * 4;
          const q = (y * BLOCK + x) * 3;
          px[q] = data[o]; px[q + 1] = data[o + 1]; px[q + 2] = data[o + 2];
        }
      blocks.push(px);
    }
  const meanDelta = (a, b) => {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  };
  let exact = 0, near = 0;
  for (let i = 0; i < blocks.length; i++)
    for (let j = i + 1; j < blocks.length; j++) {
      const d = meanDelta(blocks[i], blocks[j]);
      if (d === 0) { exact++; near++; break; }
      if (d <= 1) { near++; break; }
    }
  return {
    blocks: blocks.length,
    exactShare: +(exact / blocks.length).toFixed(4),
    nearShare: +(near / blocks.length).toFixed(4),
    tolerance: "near = mean |dRGB| <= 1 (0-255)",
  };
}

window.__probeRun = async () => {
  const shots = {};
  renderer.setSize(VW, VH);
  camera.aspect = VW / VH; camera.fov = 30; camera.updateProjectionMatrix();
  camBoden();
  shots.boden1280 = drawShaded(7.25);
  shots.bodenCrop4x = await crop4(shots.boden1280, 120, 300, 400, 220);

  // --- LIVE-Pfad: 1-m-Kachel = 64 px (64 px/m) ---------------------------
  const albedoLive = drawAlbedo(64);
  shots.orthoAlbedo64ppm = albedoLive;
  const albedoLive2 = drawAlbedo(64); // Determinismus: gleicher Zustand
  const dLive = await imageData(albedoLive);

  // --- 4-m-Kachel-Annahme: 4 m = 64 px (16 px/m) -------------------------
  const albedo4m = drawAlbedo(16);
  shots.orthoAlbedo16ppm = albedo4m;
  const d4 = await imageData(albedo4m);

  // --- 32 px/m: 1 m = 32 px, 2 m = 64 px, 4 m = 128 px (passt in 200-Crop)
  //     -> die 4-m-Wiederholung wird in DERSELBEN Aufloesung wie 1 m/2 m
  //     gemessen (64-px/m-Skala kann 256 px nicht im 200-Crop abdecken).
  const albedo32 = drawAlbedo(32);
  shots.orthoAlbedo32ppm = albedo32;
  const d32 = await imageData(albedo32);

  // --- K4-Sichtbeleg: Variantenwahl als Farbkarte (uDbg = 7, 4-m-Zelle) ----
  // 40 m Sichtfeld bei 32 px/m -> 10x10 Zellen; jede Zelle = eine Farbe.
  const varmap = drawDbg(32, 7);
  shots.variantMap32ppm = varmap;
  const dvar = await imageData(varmap);

  // --- Kachelsatz-Statistik (CPU, ohne GPU): 4-m-Satz gegen 128er-Fassung --
  // Luma/Chroma je Layer, Naht (Wrap-Kante) gegen Innenkanten-Kontrolle,
  // Varianten-Distinktheit, Erzeugungszeit, Bytes. Degradiert sauber, solange
  // makeGroundTiles4m noch nicht existiert (K0 VORHER-Lauf).
  const tileSet = (() => {
    const base = makeGroundTiles();
    const statsAt = (buf, px, layerOff) => {
      let sl = 0, sc = 0;
      const n = px * px;
      for (let i = 0; i < n; i++) {
        const o = (layerOff + i) * 4;
        const r = buf[o], g = buf[o + 1], b = buf[o + 2];
        sl += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        sc += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      }
      return { luma: +(sl / n).toFixed(3), chroma: +(sc / n).toFixed(4) };
    };
    const seamRatio = (buf, px, layerOff) => {
      // Naht = |Spalte 0 - Spalte px-1| (Wrap-Kante), Kontrolle = Mittel der
      // Innenkanten |Spalte k - Spalte k+1|.
      let seam = 0, ctrl = 0, cn = 0;
      for (let y = 0; y < px; y++) {
        const a = (layerOff + y * px) * 4;
        const b = (layerOff + y * px + px - 1) * 4;
        seam += (Math.abs(buf[a] - buf[b]) + Math.abs(buf[a + 1] - buf[b + 1]) + Math.abs(buf[a + 2] - buf[b + 2])) / 3;
        for (let x = 0; x < px - 1; x++) {
          const p = (layerOff + y * px + x) * 4, q = p + 4;
          ctrl += (Math.abs(buf[p] - buf[q]) + Math.abs(buf[p + 1] - buf[q + 1]) + Math.abs(buf[p + 2] - buf[q + 2])) / 3;
          cn++;
        }
      }
      return { seam: +(seam / px).toFixed(4), ctrl: +(ctrl / cn).toFixed(4), ratio: +(seam / px / (ctrl / cn)).toFixed(3) };
    };
    const out = {
      available: typeof Tex.makeGroundTiles4m === "function",
      base128: {
        px: GROUND_TILE_PX,
        bytes: GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4,
        layers: [],
      },
    };
    for (let l = 0; l < GROUND_LAYERS; l++) {
      out.base128.layers.push({
        stats: statsAt(base, GROUND_TILE_PX, l * GROUND_TILE_PX * GROUND_TILE_PX),
        seam: seamRatio(base, GROUND_TILE_PX, l * GROUND_TILE_PX * GROUND_TILE_PX),
      });
    }
    if (out.available) {
      const PX = Tex.GROUND_TILE4M_PX;
      const NV = Tex.GROUND_TILE4M_VARIANTS;
      let genMs = Infinity;
      const variants = [];
      for (let v = 0; v < NV; v++) {
        const t0 = performance.now();
        const data = Tex.makeGroundTiles4m(v);
        genMs = Math.min(genMs, performance.now() - t0);
        variants.push(data);
      }
      out.set4m = {
        px: PX,
        variants: NV,
        texelPerM: PX / 4,
        bytes: GROUND_LAYERS * NV * PX * PX * 4,
        packedBytes: GROUND_LAYERS * (PX * 2) * (PX * 2) * 4,
        genMsMin: +genMs.toFixed(2),
        layers: [],
        distinctness: null,
      };
      for (let l = 0; l < GROUND_LAYERS; l++) {
        const per = variants.map((buf) => ({
          stats: statsAt(buf, PX, l * PX * PX),
          seam: seamRatio(buf, PX, l * PX * PX),
        }));
        // Distinktheit: mittlere |dRGB| zwischen Variantenpaaren in diesem Layer
        const pairs = [];
        for (let a = 0; a < NV; a++) for (let b = a + 1; b < NV; b++) {
          let s = 0;
          for (let i = 0; i < PX * PX; i++) {
            const o = (l * PX * PX + i) * 4;
            s += (Math.abs(variants[a][o] - variants[b][o]) + Math.abs(variants[a][o + 1] - variants[b][o + 1]) + Math.abs(variants[a][o + 2] - variants[b][o + 2])) / 3;
          }
          pairs.push(+(s / (PX * PX)).toFixed(3));
        }
        out.set4m.layers.push({
          base: out.base128.layers[l],
          variants: per,
          pairDelta: pairs,
          maxLumaDelta: +Math.max(...per.map((p) => Math.abs(p.stats.luma - out.base128.layers[l].stats.luma))).toFixed(3),
          maxChromaDelta: +Math.max(...per.map((p) => Math.abs(p.stats.chroma - out.base128.layers[l].stats.chroma))).toFixed(4),
          maxSeamRatio: +Math.max(...per.map((p) => p.seam.ratio)).toFixed(3),
          minPairDelta: +Math.min(...pairs).toFixed(3),
        });
      }
      out.set4m.distinctness = +Math.min(...out.set4m.layers.map((l) => l.minPairDelta)).toFixed(3);
    }
    return out;
  })();

  // K4: echtes Pack-Timing + Varianten-Farbkarte auszaehlen (kein Hardcoding).
  const has4m = typeof Tex.makeGroundTiles4m === "function";
  let genPackedMs = null;
  let genPackedColdMs = null;
  if (has4m) {
    const t0 = performance.now();
    Tex.makeGroundTiles4mPacked();
    genPackedColdMs = +(performance.now() - t0).toFixed(2); // erster Aufruf (JIT kalt)
    let best = Infinity;
    for (let i = 0; i < 2; i++) {
      const t = performance.now();
      Tex.makeGroundTiles4mPacked();
      best = Math.min(best, performance.now() - t);
    }
    genPackedMs = +Math.min(best, genPackedColdMs).toFixed(2);
  }
  const genSetMs = tileSet.set4m ? tileSet.set4m.genMsMin : null;
  const variantShare = (() => {
    const n = VW * VH;
    let r = 0, g = 0, bl = 0, y = 0, other = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const cr = dvar[o], cg = dvar[o + 1], cb = dvar[o + 2];
      if (cr > 200 && cg < 60 && cb < 60) r++;
      else if (cg > 200 && cr < 60 && cb < 60) g++;
      else if (cb > 200 && cr < 60 && cg < 60) bl++;
      else if (cr > 200 && cg > 200 && cb < 60) y++;
      else other++;
    }
    return {
      rot: +(r / n).toFixed(4), gruen: +(g / n).toFixed(4),
      blau: +(bl / n).toFixed(4), gelb: +(y / n).toFixed(4),
      other: +(other / n).toFixed(4),
      cellsExpected: 4, method: "Zellfarben der uDbg=7-Karte (40 m Sichtfeld = 10x10 Zellen)",
    };
  })();

  // --- Kaltstart "Bodenkachel" (CPU-Erzeugung, min aus 3 Laeufen) --------
  let liveMs = Infinity, texSetMs = Infinity;
  for (let i = 0; i < 3; i++) {
    let t0 = performance.now();
    makeGroundTiles();
    liveMs = Math.min(liveMs, performance.now() - t0);
    t0 = performance.now();
    for (let v = 0; v < GROUND_TILE_VARIANTS; v++) makeGroundTextureData(1234, undefined, v);
    texSetMs = Math.min(texSetMs, performance.now() - t0);
  }

  // GPU-Upload der LIVE-Kacheln ist im WorldField-Konstruktor passiert.
  renderer.render(scene, camera);
  const mem = renderer.info.memory;
  const draw = {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    programs: renderer.info.programs.length,
  };

  return {
    shots,
    livePath: has4m
      ? {
          renderer: "src/render3d/worldfield.ts TERRAIN_FRAG",
          uvScale: "uv = vWorld.xz/" + Tex.GROUND_TILE4M_M + " -> 1 Kachel = " + Tex.GROUND_TILE4M_M +
            " m (" + Tex.GROUND_TILE4M_PX + " px = " + (Tex.GROUND_TILE4M_PX / Tex.GROUND_TILE4M_M) +
            " Texel/m), " + Tex.GROUND_TILE4M_VARIANTS + " Varianten als 2x2-Pack",
          tilePx: Tex.GROUND_TILE4M_PX,
          layers: GROUND_LAYERS,
          packedTexPx: Tex.GROUND_TILE4M_PX * 2,
          tileBytes: GROUND_LAYERS * (Tex.GROUND_TILE4M_PX * 2) * (Tex.GROUND_TILE4M_PX * 2) * 4,
          variants: Tex.GROUND_TILE4M_VARIANTS,
          generators: {
            "preview/textures.makeGroundTiles4m x VARIANTS": genSetMs,
            "preview/textures.makeGroundTiles4mPacked": genPackedMs,
          },
          old128SetBytes: GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4,
        }
      : {
          renderer: "src/render3d/worldfield.ts TERRAIN_FRAG",
          uvScale: "uv = vWorld.xz -> 1 Kachel = 1 m (128 Texel/m)",
          tilePx: GROUND_TILE_PX,
          layers: GROUND_LAYERS,
          tileBytes: GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4,
          generators: { "preview/textures.makeGroundTiles": liveMs },
        },
    variantShare,
    coldStart: { packMsMin: genPackedMs, packMsFirstCall: genPackedColdMs, fourVariantsMs: genSetMs },
    periodicity: {
      "live-1m-tile(64px/m)": {
        crop: bestCrop(dLive),
        tile64px: periodOf(dLive, 64, 0, bestCrop(dLive)),
        twoTiles128px: periodOf(dLive, 128, 0, bestCrop(dLive)),
        scalePxPerM: 64,
        blockShare: blockShare(dLive, bestCrop(dLive)),
      },
      "4m-assumption(16px/m)": {
        crop: bestCrop(d4),
        fourM64px: periodOf(d4, 64, 0, bestCrop(d4)),
        oneM16px: periodOf(d4, 16, 0, bestCrop(d4)),
        scalePxPerM: 16,
        blockShare: blockShare(d4, bestCrop(d4)),
      },
      "live-32px/m": {
        crop: bestCrop(d32),
        oneM32px: periodOf(d32, 32, 0, bestCrop(d32)),
        twoM64px: periodOf(d32, 64, 0, bestCrop(d32)),
        fourM128px: periodOf(d32, 128, 0, bestCrop(d32)),
        scalePxPerM: 32,
        blockShare: blockShare(d32, bestCrop(d32)),
      },
    },
    tileSet,
    draw,
    // Echte Bytes des LIVE-Bodenkachelsatzes (kein Alt-Block): 4-m-Satz ist das
    // 2x2-Pack (6 Layer x 1024^2 x 4 B), mit Mips 4/3. old128Set = was vorher lief.
    textures: (() => {
      const liveBytes = has4m
        ? GROUND_LAYERS * (Tex.GROUND_TILE4M_PX * 2) * (Tex.GROUND_TILE4M_PX * 2) * 4
        : GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4;
      return {
        rendererTextures: mem.textures,
        rendererGeometries: mem.geometries,
        liveTileSetBytes: liveBytes,
        liveTileSetMB: +(liveBytes / 1048576).toFixed(3),
        liveTileSetWithMipsMB: +((liveBytes * 4 / 3) / 1048576).toFixed(3),
        old128SetBytes: GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4,
        groundtexSetMB: +((GROUND_TILE_VARIANTS * GROUND_TEX_PX * GROUND_TEX_PX * 4) / 1048576).toFixed(3),
        note: "liveTileSet = WorldField-Bodenkacheln (2x2-Variantenpack); Fels/Wasser/Details nicht enthalten",
      };
    })(),
    determinism: { same: albedoLive2 === albedoLive, method: "2x drawAlbedo(64) PNG-DataURL" },
    anchor,
    rendererString: (() => {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
  };
};
window.__probeReady = true;
</script>
</body></html>`;

const port = 5700 + Math.floor(Math.random() * 300);
let viteServer = null;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/__probe`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("vite-Server nicht bereit");
}

let browser = null;
try {
  const vite = await import("vite");
  viteServer = await vite.createServer({
    root: process.cwd(),
    logLevel: "error",
    server: { middlewareMode: true, hmr: false },
  });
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
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => {
    if (/WebSocket/.test(String(e))) return;
    result.errors.push(`pageerror: ${e}`);
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    if (/WebSocket|vite\] failed|Failed to send error to Vite/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probe = await page.evaluate(() => window.__probeRun());
  result.livePath = probe.livePath;
  result.periodicity = probe.periodicity;
  result.tileSet = probe.tileSet;
  result.variantShare = probe.variantShare;
  result.coldStart = probe.coldStart;
  result.textures = probe.textures;
  result.draw = probe.draw;
  result.determinism = probe.determinism;
  result.anchor = probe.anchor;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${probe.rendererString}`);

  for (const [name, url] of Object.entries(probe.shots)) {
    if (!url) continue;
    const p = resolve(OUT, `bodenkachel-${LABEL}-${name}.png`);
    writeFileSync(p, Buffer.from(url.split(",")[1], "base64"));
    result.shots[name] = p;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (viteServer) await viteServer.close().catch(() => {});
}

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const live = result.periodicity?.["live-1m-tile(64px/m)"];
result.gates = {
  errors0: result.errors.length === 0,
  rendererValid: result.rendererValid,
  shots: !!result.shots.boden1280 && !!result.shots.orthoAlbedo64ppm,
  periodicityMeasured: !!live && Number.isFinite(live.tile64px.rep),
  coldStartMeasured: !!result.livePath && Object.values(result.livePath.generators ?? {}).some((v) => Number.isFinite(v)),
  variantMap: !!result.variantShare && result.variantShare.other < 0.1,
  determinism: result.determinism?.same === true,
};
result.pass = Object.values(result.gates).every(Boolean);

writeFileSync(resolve(OUT, `bodenkachel-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

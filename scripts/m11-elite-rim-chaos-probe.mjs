/**
 * m11-elite-rim-chaos-probe.mjs — Lane m11-render3d-elite-rim-chaos (K1/K3).
 *
 * Chaos-Abstimmung des Elite-Rim (src/render3d/eliteRim.ts) unter
 * MASSENBEDINGUNGEN: echte Sim-Kette (SimBindSource, Seed 90210) bis ~450
 * GEGNERN (300-500-Korridor; Schritt stoppt bei Erreichen der Zahl), 13
 * synthetische Elites im mittleren Ring (Ränge 30-42; die Bind-Quelle markiert
 * selbst nicht — K1-Befund der Vorgänger-Lane, requests.md).
 *
 * GEMESSSEN wird je Phase (VOR = Legacy-Konstanten 0.7/1.15/0.15/0.85 ohne
 * Dichte-Kurve, NACH = ausgelieferte Basis-Konstanten + Dichte-Skalierung,
 * sobald eliteRim.ts sie hat; im K1-Lauf ist NACH == VOR und wird so
 * dokumentiert):
 * - ZUORDNUNG (Kern der Lane): Orange-Maske (isOrange) → Connected Components
 *   (4-Nachbarn). Eine Komponente, die ≥ 2 Elite-Fenster schneidet = GEMERGT
 *   (Glow-Verschmieren); eine Komponente ≥ 40 px ohneElite-Fenster = WAISE
 *   (Bleed). Fehlzuordnungen = gemergt + Waisen. Ziel (K3): 0.
 * - Rim-Kontrast: mittlere Luminanz der Orange-Pixel MINUS Hintergrund-Luminanz
 *   im selben Elite-Fenster (Sichtbarkeit im Chaos).
 * - Near-White-Band (r,g,b ≥ 240) ≤ 4,16 %, Clip-Delta (≥ 252) ≤ 1 %,
 *   Elite-Zentrum-Luma ≤ 245, Draw-Call-Delta ≤ 1, rim-JS ≤ 0.5 ms.
 * - SWEEP (hartes Limit 8): Basis-Parameter (intensity/gain/alphaMin) je als
 *   Uniform-Variante messen (Dichte-Kurve AUS, um die Basis zu isolieren) —
 *   Rang: Fehlzuordnungen, dann freisichtige Elites, dann Kontrast.
 *
 * KEINE FPS-Messung (feste Substeps, JS-Zeiten in-page) → ohne flock. Kein
 * Blockier-Wait im Skript-Host (waitForFunction mit Timeout).
 * Aufruf: node scripts/m11-elite-rim-chaos-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-elite-rim-chaos/elite-rim-chaos.json
 *           elite-rim-chaos-{vor,nach}.png, -helper.png, -crop-{vor,nach}.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-elite-rim-chaos");
const OUT = join(homedir(), "games/.evidence/m11-render3d-elite-rim-chaos");

const TARGET_ENEMIES = 450; // 300-500-Korridor: Chaos-Dichte mit mehreren Elites
const TARGET_TICK_CAP = 25 * 60 * 60; // hartes Sim-Limit (Minute 25)
const ELITE_COUNT = 13; // kumulierte elitePackCount (Minute 4/10/16/22)

/** Legacy-Konstanten (Ist-Stand vor dieser Lane, eliteRim.ts 303eb16a). */
const LEGACY_PARAMS = { intensity: 0.7, gain: 1.15, alphaMin: 0.15, pulseMin: 0.85 };

const result = {
  script: "scripts/m11-elite-rim-chaos-probe.mjs",
  at: new Date().toISOString(),
  scenario: `SimBindSource seed 90210 bis ~${TARGET_ENEMIES} Gegner (Cap Minute 25), ${ELITE_COUNT} synthetische Elites im mittleren Ring (Ränge 30-42)`,
  gatesFixed: {
    misassignmentsNach: "merged == 0 UND orphans == 0 (0 Fehlzuordnungen)",
    nearWhiteNach: "≤ 0.0416 (4,16 %)",
    clipDeltaVsBefore: "≤ 0.01 (1,0 %)",
    eliteCenterLumaNach: "≤ 245 (Silhouette nicht überstrahlt)",
    rimContrastNach: "≥ 20 (Luminanz-Delta Orange vs. Fenster-Hintergrund)",
    drawCallsDelta: "≤ 1",
    rimJsMs: "≤ 0.5", frameJsMs: "≤ 5",
  },
  sweepLimit: 8,
  sim: null,
  vor: null,
  nach: null,
  sweep: null,
  sweepBest: null,
  rendererString: null,
  rendererValid: false,
  gates: {},
  pass: false,
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/eliteRim.ts"))) {
  console.error("FEHLER: src/render3d/eliteRim.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (vite build — ?raw-Rezepte in billboards.ts) --------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);

const SRC = join(REPO, "src/render3d");
writeFileSync(
  join(TMP, "probe-entry.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0a0e16}</style></head><body><script type="module" src="./probe-entry.js"></script></body></html>\n`,
);
writeFileSync(
  join(TMP, "probe-entry.js"),
  `import * as THREE from "three";
import { createSimBindSource } from ${JSON.stringify(join(SRC, "simSource.ts"))};
import { BillboardLayer } from ${JSON.stringify(join(SRC, "billboards.ts"))};
import { EliteRimLayer } from ${JSON.stringify(join(SRC, "eliteRim.ts"))};
import { PostPipeline } from ${JSON.stringify(join(SRC, "post.ts"))};
import { heightNearest } from ${JSON.stringify(join(SRC, "worldfield.ts"))};
import { ENEMY_LIST } from ${JSON.stringify(join(REPO, "src/data/enemies.ts"))};
import { pxToM } from ${JSON.stringify(join(REPO, "src/sim/units.ts"))};
import { ENEMY_FLAGS } from ${JSON.stringify(join(REPO, "src/sim/state.ts"))};

const W = 1280, H = 720, FOV = 25, DIST = 8, TILT = (40 * Math.PI) / 180;
const TARGET_ENEMIES = ${TARGET_ENEMIES};
const TICK_CAP = ${TARGET_TICK_CAP};
const ELITE_COUNT = ${ELITE_COUNT};

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
// Post-Pipeline wie main.ts (Bloom/Grade + 1/2.2-Encoding) — ohne sie wäre
// der Rim linear und erschiene als dunkles Braun (art-director-Diagnose R2b).
const post = new PostPipeline(renderer, W, H);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);

const source = createSimBindSource(90210);
const view = source.view;
const core = source.simView.enemies; // echte SoA-Sicht (v1-Pixel) — nur LESEN

// SYNTHETISCHE Elite-Markierung (K1-Lücke: simSource markiert elite:false hart):
// eigene flags-Kopie; der Sim-State wird NIE geschrieben (nur-les-Vertrag).
const flagsCopy = new Uint8Array(core.flags);
function markElites() {
  flagsCopy.set(core.flags);
  const px = view.playerX, pz = view.playerZ; // pxToM(core) sind v1-Pixel
  const order = [];
  for (let i = 0; i < core.count; i++) {
    if ((flagsCopy[i] & ENEMY_FLAGS.alive) !== 0) {
      const dx = pxToM(core.x[i]) - px, dz = pxToM(core.y[i]) - pz;
      order.push([i, dx * dx + dz * dz]);
    }
  }
  order.sort((a, b) => a[1] - b[1]);
  // Mittlerer Ring (Distanz-Ränge 30-42): Chaos, nicht lantern-erhelltes Zentrum.
  const chosen = order.slice(30, 30 + ELITE_COUNT).map((e) => e[0]).sort((a, b) => a - b);
  for (const i of chosen) flagsCopy[i] |= ENEMY_FLAGS.elite;
  return chosen;
}
let eliteSlots = [];

const heightForType = (t) => {
  const def = ENEMY_LIST[t] ?? { radius: 6 };
  return def.radius >= 10 ? 1.7 : def.radius >= 8 ? 1.1 : 0.75;
};

const rimCore = {
  capacity: core.capacity,
  get count() { return core.count; },
  x: core.x, y: core.y, type: core.type,
  flags: flagsCopy,
};

const billboards = new BillboardLayer(view, scene); // zuerst — setzt den Atlas-Hook
const bpt = window.__lf3dBillboardAtlas.blocksPerType || [0, 1, 2];
const atlas = {
  texture: window.__lf3dBillboardAtlas.texture,
  blocks: window.__lf3dBillboardAtlas.blocks,
  blockForType: (t) => bpt[Math.min(Math.max(t, 0), bpt.length - 1)] ?? 0,
};
const rim = new EliteRimLayer(scene, rimCore, {
  heightForType,
  atlas,
  frame: view.frame,
  facing: view.facing,
});
const lantern = new THREE.Vector3(0, 1.2, 0);

let simReady = false;
let tick = source.tickNow();
async function advanceToTarget() {
  while (tick < TICK_CAP && source.enemyCount() < TARGET_ENEMIES) {
    const stop = Math.min(TICK_CAP, tick + 4000);
    while (tick < stop) { source.stepTick(0); tick = source.tickNow(); }
    await new Promise((r) => setTimeout(r, 0));
    window.__rim.progress = tick / TICK_CAP;
  }
  eliteSlots = markElites();
  simReady = true;
}

// Projektions-Helfer (Elite-Mitte, höhengetreu) + Pixel-pro-Meter.
const pv = new THREE.Vector3();
function eliteScreen(i) {
  const wx = pxToM(core.x[i]), wz = pxToM(core.y[i]);
  pv.set(wx, heightNearest(wx, wz) + heightForType(core.type[i]) * 0.5, wz).project(camera);
  return {
    cx: (pv.x * 0.5 + 0.5) * W,
    cy: (1 - (pv.y * 0.5 + 0.5)) * H,
    front: pv.z <= 1,
  };
}
// pxProM aus der Kamera-Geometrie (H / sichtbare Welthöhe am Fokus).
const pxPerM = H / (2 * DIST * Math.tan((FOV * Math.PI) / 360));
// Elite-Fenster-Halbbreite: Sprite (≈ 0.9·h hoch, 0.75·h breit) + Rim-Band.
function eliteWindowR(i) { return Math.ceil(heightForType(core.type[i]) * 0.75 * pxPerM); }

// Render-Seite (Muster main.ts game-cam); misst rim-JS und Frame-JS in-page.
function renderFrame(dt) {
  const t0 = performance.now();
  lantern.set(view.playerX, heightNearest(view.playerX, view.playerZ) + 1.2, view.playerZ);
  const gy = heightNearest(view.playerX, view.playerZ);
  const texel = (2 * DIST * Math.tan((FOV * Math.PI) / 360)) / H;
  const sx = Math.round(view.playerX / texel) * texel;
  const sz = Math.round(view.playerZ / texel) * texel;
  camera.position.set(sx, gy + Math.sin(TILT) * DIST, sz - Math.cos(TILT) * DIST);
  camera.lookAt(sx, gy + 0.6, sz);
  billboards.update(view, lantern, view.time);
  const t1 = performance.now();
  rim.update(dt, camera);
  const rimJs = performance.now() - t1;
  renderer.info.reset();
  if (post) post.render(scene, camera); else renderer.render(scene, camera);
  window.__rim.last = { rimJs, frameJs: performance.now() - t0, calls: renderer.info.render.calls };
  return window.__rim.last;
}

function readFrame() {
  const gl = renderer.getContext();
  const buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  return buf;
}

// Orange-Erkennung (Post-encoding; PAL 19 ≈ (239,145,48)): r deutlich über b
// und über g — Augen sind kalt-gelbgrün, Terrain blaugrau.
function isOrange(r, g, b) { return r > 130 && (r - g) > 40 && (r - b) > 80; }

/**
 * ZUORDNUNGSMETRIK (Kern dieser Lane): DIFF-MASKE — Orange nur, wo das WITH-
 * Frame orange ist und das WITHOUT-Frame (gleiches Chaos-Bild, Rim aus) NICHT.
 * Das isoliert exakt den Rim-Beitrag: Feuer-Gegner/Props sind orange in BEIDEN
 * Frames und fallen raus (Ist-Lauf 1: 115k Orange-px Vollbild → Umgebungs-
 * Orange verschluckte die Metrik). Dann Connected Components (4-Nachbarn,
 * iterative Flood-Fill, vorab allokierte Int32-Puffer). Zuordnung per VORONOI
 * (Pixel → nächste Elite-Mitte, Rim-Radius 0.8·h — NICHT Fenster: überlappende
 * Fenster erzeugten im Ist-Lauf 2 292 Schein-Merges). Verschmieren =
 * benachbarte Rim-Pixel mit verschiedenen Ownern; orphan = Komponente ohne
 * Owner-Kontakt. Je Elite: diff-Orange im Rim-Radius? → sichtbar.
 * Kontrast: mittlere Luminanz der Rim-Pixel im Radius MINUS übrige Pixel.
 */
function assignment(withBuf, withoutBuf) {
  const n = W * H;
  const mask = window.__rim.mask;      // Uint8Array (0/1)
  const label = window.__rim.label;    // Int32Array
  const stack = window.__rim.stack;    // Int32Array
  mask.fill(0);
  let orangePx = 0;
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (isOrange(withBuf[o], withBuf[o + 1], withBuf[o + 2]) &&
        !isOrange(withoutBuf[o], withoutBuf[o + 1], withoutBuf[o + 2])) {
      mask[p] = 1; orangePx++;
    }
  }
  label.fill(-1);
  // Elite-Zentren + Rim-Radius je Elite (Voronoi-Zuordnung statt überlappender
  // Fenster — 18 große Fenster schneiden sich in der Menge und erzeugten im
  // Ist-Lauf 292 Schein-Merges). Rim-Radius R_e = 0.8 · Sprite-Höhe · pxProM:
  // das Band hängt an der Silhouetten-Kontur, also innerhalb ~0.6·h der Mitte;
  // 0.8·h ist die Margine.
  const centers = [];
  for (const i of eliteSlots) {
    const s = eliteScreen(i);
    if (!s.front || s.cx < 0 || s.cx >= W || s.cy < 0 || s.cy >= H) continue;
    centers.push({ i, x: s.cx, y: s.cy, R: 0.8 * heightForType(core.type[i]) * pxPerM });
  }
  // Owner je Orange-Pixel: nächstgelegene Elite-Mitte (lineare Suche, ≤ 32
  // Elites — trivial). within = Distanz ≤ R des Owners.
  const owner = window.__rim.owner; // Int32Array
  const ownerDist = window.__rim.ownerDist; // Float32Array
  for (let p = 0; p < n; p++) {
    if (mask[p] !== 1) { owner[p] = -1; continue; }
    const px = p % W, py = (p / W) | 0;
    let bk = -1, bd = Infinity;
    for (let k = 0; k < centers.length; k++) {
      const dx = px - centers[k].x, dy = py - centers[k].y;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; bk = k; }
    }
    owner[p] = bk;
    ownerDist[p] = Math.sqrt(bd);
  }
  // Connected Components (für Waisen + Komponentenzahl).
  const compSize = [];
  let comps = 0;
  for (let p = 0; p < n; p++) {
    if (mask[p] !== 1 || label[p] !== -1) continue;
    const id = comps++;
    let top = 0, size = 0;
    stack[top++] = p; label[p] = id;
    while (top > 0) {
      const q = stack[--top]; size++;
      const qx = q % W, qy = (q / W) | 0;
      if (qx > 0 && mask[q - 1] === 1 && label[q - 1] === -1) { label[q - 1] = id; stack[top++] = q - 1; }
      if (qx < W - 1 && mask[q + 1] === 1 && label[q + 1] === -1) { label[q + 1] = id; stack[top++] = q + 1; }
      if (qy > 0 && mask[q - W] === 1 && label[q - W] === -1) { label[q - W] = id; stack[top++] = q - W; }
      if (qy < H - 1 && mask[q + W] === 1 && label[q + W] === -1) { label[q + W] = id; stack[top++] = q + W; }
    }
    compSize.push(size);
  }
  // VERSCHMIEREN: benachbarte Orange-Pixel (4-Nachbarn) mit VERSCHIEDENEN
  // Owners, wobei beide Pixel noch innerhalb ihres eigenen Rim-Radius liegen
  // (sonst wäre es bereits Bleed). ≥ 5 Adjazenzen je Paar = gemergt
  // (Schwellwert gegen Einzel-Pixel-Rauschen an der Bandkante).
  const pairKey = new Map();
  for (let p = 0; p < n; p++) {
    if (mask[p] !== 1 || owner[p] < 0 || ownerDist[p] > centers[owner[p]].R) continue;
    const px = p % W, py = (p / W) | 0;
    const nb = [];
    if (px < W - 1) nb.push(p + 1);
    if (py < H - 1) nb.push(p + W);
    for (const q of nb) {
      if (mask[q] !== 1) continue;
      const k2 = owner[q];
      if (k2 < 0 || k2 === owner[p]) continue;
      if (ownerDist[q] > centers[k2].R) continue;
      const key = owner[p] < k2 ? owner[p] * 64 + k2 : k2 * 64 + owner[p];
      pairKey.set(key, (pairKey.get(key) ?? 0) + 1);
    }
  }
  const mergedList = [];
  for (const [key, cnt] of pairKey) {
    if (cnt >= 5) mergedList.push({ a: centers[(key / 64) | 0].i, b: centers[key % 64].i, adj: cnt });
  }
  const merged = mergedList.length;
  // WAISEN: Komponenten, deren ALLE Pixel außerhalb jedes Rim-Radius liegen
  // (Rim-Beitrag, der keiner Elite zugeordnet werden kann) und ≥ 40 px groß.
  let orphans = 0, orphanPx = 0;
  const orphanList = [];
  const compOrphan = window.__rim.compOrphan; // Int32Array, -1 = unbekannt
  compOrphan.fill(-1, 0, comps);
  for (let p = 0; p < n; p++) {
    if (mask[p] !== 1) continue;
    const c = label[p];
    if (owner[p] >= 0 && ownerDist[p] <= centers[owner[p]].R * 1.2) compOrphan[c] = 0;
    else if (compOrphan[c] === -1) compOrphan[c] = 1;
  }
  for (let c = 0; c < comps; c++) {
    if (compOrphan[c] === 1 && compSize[c] >= 40) { orphans++; orphanPx += compSize[c]; orphanList.push(compSize[c]); }
  }
  // Sichtbarkeit + Kontrast je Elite (Disc Radius R_e um die Mitte).
  let visible = 0, unmarked = 0;
  let contrastSum = 0, contrastN = 0, contrastMin = Infinity;
  for (let k = 0; k < centers.length; k++) {
    const ctr = centers[k];
    const x0 = Math.max(0, Math.round(ctr.x - ctr.R)), x1 = Math.min(W - 1, Math.round(ctr.x + ctr.R));
    const y0 = Math.max(0, Math.round(ctr.y - ctr.R)), y1 = Math.min(H - 1, Math.round(ctr.y + ctr.R));
    let oLuma = 0, oN = 0, bgLuma = 0, bgN = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - ctr.x, dy = y - ctr.y;
        if (dx * dx + dy * dy > ctr.R * ctr.R) continue;
        const p = (y * W + x) * 4;
        const l = 0.2126 * withBuf[p] + 0.7152 * withBuf[p + 1] + 0.0722 * withBuf[p + 2];
        if (mask[y * W + x] === 1) { oLuma += l; oN++; }
        else { bgLuma += l; bgN++; }
      }
    }
    if (oN >= 25) {
      visible++;
      if (bgN > 0) {
        const c = oLuma / oN - bgLuma / bgN;
        contrastSum += c; contrastN++;
        if (c < contrastMin) contrastMin = c;
      }
    } else {
      unmarked++;
    }
  }
  return {
    components: comps,
    merged, mergedList,
    orphans, orphanPx, orphanList,
    misassignments: merged + orphans,
    orangePx,
    visibleElites: visible,
    unmarkedElites: unmarked,
    rimContrastMean: contrastN ? +(contrastSum / contrastN).toFixed(2) : null,
    rimContrastMin: contrastN && isFinite(contrastMin) ? +contrastMin.toFixed(2) : null,
    eliteCenters: centers.length,
  };
}

// Near-White/Clip + Elite-Zentrum-Luma (Vollbild).
function screenMetrics(buf) {
  let nearWhite = 0, clipped = 0;
  for (let p = 0; p < W * H; p++) {
    const r = buf[p * 4], g = buf[p * 4 + 1], b = buf[p * 4 + 2];
    if (r >= 240 && g >= 240 && b >= 240) nearWhite++;
    if (r >= 252 || g >= 252 || b >= 252) clipped++;
  }
  let lumaSum = 0, lumaN = 0;
  for (const i of eliteSlots) {
    const s = eliteScreen(i);
    const cx = Math.round(s.cx), cy = Math.round(s.cy);
    if (!s.front || cx < 3 || cx >= W - 3 || cy < 3 || cy >= H - 3) continue;
    let sum = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const p = ((cy + dy) * W + (cx + dx)) * 4;
      sum += 0.2126 * buf[p] + 0.7152 * buf[p + 1] + 0.0722 * buf[p + 2];
    }
    lumaSum += sum / 25; lumaN++;
  }
  return {
    nearWhite: +(nearWhite / (W * H)).toFixed(6),
    clipped: +(clipped / (W * H)).toFixed(6),
    eliteCenterLuma: lumaN ? +(lumaSum / lumaN).toFixed(2) : null,
    eliteCentersSampled: lumaN,
  };
}

// Elite mit größter sichtbarer Orange-Antwort im ±160-Fenster (Crop-Ziel).
function bestElite() {
  const buf = readFrame();
  let best = -1, bestScore = -1;
  for (let w = 0; w < eliteSlots.length; w++) {
    const i = eliteSlots[w];
    const s = eliteScreen(i);
    const cx = Math.round(s.cx), cy = Math.round(s.cy);
    if (!s.front || cx < 160 || cx >= W - 160 || cy < 160 || cy >= H - 160) continue;
    let cnt = 0;
    for (let dy = -80; dy <= 80; dy += 2) for (let dx = -80; dx <= 80; dx += 2) {
      const p = ((cy + dy) * W + (cx + dx)) * 4;
      if (isOrange(buf[p], buf[p + 1], buf[p + 2])) cnt++;
    }
    if (cnt > bestScore) { bestScore = cnt; best = i; }
  }
  return best;
}

// Quadrat um einen Elite, hochskaliert (nearest) als PNG-Data-URL.
function cropAround(eliteIdx, S, scale) {
  const buf = readFrame();
  const s = eliteScreen(eliteIdx);
  const cx = Math.round(s.cx), cy = Math.round(s.cy);
  const c2 = document.createElement("canvas");
  c2.width = S; c2.height = S;
  const ctx = c2.getContext("2d");
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const sxp = Math.min(W - 1, Math.max(0, cx - S / 2 + x));
    const syp = Math.min(H - 1, Math.max(0, cy - S / 2 + y));
    const sp = (syp * W + sxp) * 4, dp = (y * S + x) * 4;
    img.data[dp] = buf[sp]; img.data[dp + 1] = buf[sp + 1];
    img.data[dp + 2] = buf[sp + 2]; img.data[dp + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const up = document.createElement("canvas");
  up.width = S * scale; up.height = S * scale;
  const uctx = up.getContext("2d");
  uctx.imageSmoothingEnabled = false;
  uctx.drawImage(c2, 0, 0, S * scale, S * scale);
  return up.toDataURL("image/png");
}
function cropBig(eliteIdx) { return cropAround(eliteIdx, 280, 4); }

// Helfer-Overlay (Dokumentation der Fenster, NICHT Abnahme): schmale Rechtecke
// (0.45·h Halbbreite — Minimalfenster, weniger Überlappung als die alten 0.75·h).
function helperShot() {
  const buf = readFrame();
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(W, H);
  for (let p = 0; p < W * H; p++) {
    img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
    img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "#00ff88"; ctx.lineWidth = 1.5;
  for (const i of eliteSlots) {
    const s = eliteScreen(i);
    if (!s.front) continue;
    const R = Math.ceil(heightForType(core.type[i]) * 0.45 * pxPerM);
    ctx.strokeRect(s.cx - R, s.cy - R, 2 * R, 2 * R);
  }
  return c.toDataURL("image/png");
}

// BELEG-EXPORT (art-director-FAIL-Korrektur): PNG aus demselben Readback-Pfad,
// der die Metrik speist — VOR jedem Export wird der Ziel-Zustand EXPLIZIT
// gerendert (der letzte Canvas-Zustand war sonst der Rim-aus-Frame von
// phaseMeasure(false) → alle vor/nach-Shots waren pixelidentisch rim-frei).
function exportFull(withRim) {
  window.__rim.setRimEnabled(withRim);
  renderFrame(0);
  const buf = readFrame();
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(W, H);
  for (let p = 0; p < W * H; p++) {
    img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
    img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}

// Crop-Ziel aus der DIFF-Maske (bufs[1] − bufs[0]): Elite mit den meisten
// Rim-px im eigenen Radius — trifft einen REAL markierten Elite statt eines
// lantern-erhellten Props (Ambient-Orange-Falle des alten bestElite).
function bestEliteDiff() {
  const b = window.__rim.bufs;
  if (!b[0] || !b[1]) return -1;
  let best = -1, bestScore = 24; // Schwelle: mindestens 25 Rim-px
  for (const i of eliteSlots) {
    const s = eliteScreen(i);
    if (!s.front || s.cx < 140 || s.cx >= W - 140 || s.cy < 140 || s.cy >= H - 140) continue;
    const R = 0.8 * heightForType(core.type[i]) * pxPerM;
    let cnt = 0;
    for (let dy = -Math.ceil(R); dy <= R; dy += 2) {
      const y = Math.round(s.cy) + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -Math.ceil(R); dx <= R; dx += 2) {
        const x = Math.round(s.cx) + dx;
        if (x < 0 || x >= W || dx * dx + dy * dy > R * R) continue;
        const p = (y * W + x) * 4;
        if (isOrange(b[1][p], b[1][p + 1], b[1][p + 2]) &&
            !isOrange(b[0][p], b[0][p + 1], b[0][p + 2])) cnt++;
      }
    }
    if (cnt > bestScore) { bestScore = cnt; best = i; }
  }
  return best;
}

window.__rim = {
  progress: 0,
  last: null,
  mask: new Uint8Array(W * H),
  label: new Int32Array(W * H),
  stack: new Int32Array(W * H),
  owner: new Int32Array(W * H),
  ownerDist: new Float32Array(W * H),
  compOrphan: new Int32Array(W * H),
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  advanceToTarget,
  ready: () => simReady,
  elites: () => eliteSlots,
  setRimEnabled: (v) => { rim.group.visible = v; },
  // Dichte-Kurve an/aus (ab K2 in eliteRim.ts; vorher wirkungslos — dokumentiert).
  setDensityEnabled: (v) => { rim.densityEnabled = v; },
  setParams: (p) => { rim.params = { ...rim.params, ...p }; },
  params: () => ({ ...rim.params, densityEnabled: rim.densityEnabled === true }),
  phase(dt) { return renderFrame(dt); },
  // WITH/WITHOUT-Framebuffer cachen (Diff-Maske braucht beide).
  bufs: [null, null],
  phaseMeasure(withRim) {
    window.__rim.setRimEnabled(withRim);
    renderFrame(0);
    const buf = readFrame();
    window.__rim.bufs[withRim ? 1 : 0] = buf;
    const m = screenMetrics(buf);
    m.rimJsMs = +window.__rim.last.rimJs.toFixed(4);
    m.frameJsMs = +window.__rim.last.frameJs.toFixed(4);
    m.drawCalls = window.__rim.last.calls;
    m.rimMetrics = { ...rim.metrics };
    return m;
  },
  // Zuordnung aus den gecachten Frames (WITH minus WITHOUT = Rim-Beitrag).
  diffAssign() {
    const b = window.__rim.bufs;
    if (!b[0] || !b[1]) throw new Error("diffAssign: beide Frames zuerst phaseMeasure(true/false)");
    return assignment(b[1], b[0]);
  },
  cropBig,
  helperShot,
  exportFull,
  bestEliteDiff,
  bestElite,
  simState: () => ({
    tick: source.tickNow(),
    alive: source.enemyCount(),
    soaCount: core.count,
    eliteMarked: eliteSlots.length,
  }),
  rimMetrics: () => rim.metrics,
};
`);

let built = false;
try {
  const { build } = await import("vite");
  await build({
    root: TMP,
    configFile: false,
    logLevel: "error",
    build: {
      outDir: join(TMP, "dist"),
      emptyOutDir: true,
      rollupOptions: { input: join(TMP, "probe-entry.html") },
    },
  });
  built = true;
} catch (err) {
  result.errors.push(`vite build fehlgeschlagen: ${err}`);
}
if (!built) {
  writeFileSync(join(OUT, "elite-rim-chaos.json"), JSON.stringify(result, null, 2));
  process.exit(1);
}

/* 2) Headless rendern + messen ---------------------------------------------- */

const port = 5900 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(TMP, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/probe-entry.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  // "Failed to load resource" (favicon etc.) ist kein JS-Fehler — nur echte
  // Console-Errors zählen (Muster Vorgänger-Probe).
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/i.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/probe-entry.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__rim, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__rim.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Sim bis ~450 Gegner (gechunkt; waitForFunction mit Timeout — kein Polling
  // im Skript-Host).
  await page.evaluate(() => window.__rim.advanceToTarget());
  await page.waitForFunction(() => window.__rim.ready(), null, { timeout: 300000, polling: 1000 });
  result.sim = await page.evaluate(() => window.__rim.simState());

  // Fade-In ausspielen (12 Ticks à 1/60 > 0.12 s), danach alle Mess-Frames mit
  // dt=0 (feste Puls-Phase → vor/nach deterministisch vergleichbar).
  await page.evaluate(() => {
    for (let i = 0; i < 12; i++) window.__rim.phase(1 / 60);
  });

  // PHASE VOR — Legacy-Konstanten, Dichte-Kurve aus (Ist-Stand).
  result.vor = await page.evaluate(() => {
    window.__rim.setDensityEnabled(false);
    window.__rim.setParams({ intensity: 0.7, gain: 1.15, alphaMin: 0.15, pulseMin: 0.85 });
    const withRim = window.__rim.phaseMeasure(true);
    const without = window.__rim.phaseMeasure(false);
    const a = window.__rim.diffAssign();
    window.__rim.setRimEnabled(true);
    return {
      params: window.__rim.params(),
      ...withRim, ...a,
      clipDelta: +((withRim.clipped - without.clipped)).toFixed(6),
      drawCallsDelta: withRim.drawCalls - without.drawCalls,
    };
  });
  // BELEG-EXPORT: PNG aus dem METRIK-Readback-Pfad (art-director-Korrektur):
  // Ziel-Zustand explizit rendern, dann Readback → Canvas → PNG.
  const vorPng = await page.evaluate(() => window.__rim.exportFull(false));
  writeFileSync(join(OUT, "elite-rim-chaos-vor.png"), Buffer.from(vorPng.replace(/^data:image\/png;base64,/, ""), "base64"));

  // SWEEP (Limit 8): Basis-Parameter isoliert (Dichte-Kurve AUS) — informiert K2.
  const VARIANTS = [
    { intensity: 0.7, gain: 1.15, alphaMin: 0.15 },
    { intensity: 0.7, gain: 1.15, alphaMin: 0.35 },
    { intensity: 0.9, gain: 1.15, alphaMin: 0.35 },
    { intensity: 0.9, gain: 1.3, alphaMin: 0.35 },
    { intensity: 1.1, gain: 1.15, alphaMin: 0.35 },
    { intensity: 1.1, gain: 1.3, alphaMin: 0.35 },
    { intensity: 0.9, gain: 1.0, alphaMin: 0.35 },
    { intensity: 1.1, gain: 1.0, alphaMin: 0.35 },
  ];
  result.sweep = [];
  for (const v of VARIANTS.slice(0, result.sweepLimit)) {
    const m = await page.evaluate((vv) => {
      window.__rim.setDensityEnabled(false);
      window.__rim.setParams({ ...vv, pulseMin: 0.85 });
      const withRim = window.__rim.phaseMeasure(true);
      window.__rim.phaseMeasure(false);
      const a = window.__rim.diffAssign();
      return { ...withRim, ...a };
    }, v);
    result.sweep.push({ ...v, pulseMin: 0.85, misassignments: m.misassignments, merged: m.merged, orphans: m.orphans, visibleElites: m.visibleElites, rimContrastMean: m.rimContrastMean, orangePx: m.orangePx, nearWhite: m.nearWhite, eliteCenterLuma: m.eliteCenterLuma });
  }
  const inCorridor = result.sweep.filter((s) =>
    s.nearWhite <= 0.0416 && (s.eliteCenterLuma ?? 999) <= 245);
  inCorridor.sort((a, b) =>
    (a.misassignments - b.misassignments) ||
    (b.visibleElites - a.visibleElites) ||
    ((b.rimContrastMean ?? 0) - (a.rimContrastMean ?? 0)));
  result.sweepBest = inCorridor[0] ?? null;
  result.sweepBestReason = result.sweepBest
    ? "min Fehlzuordnungen, dann max freisichtige Elites, dann max Kontrast, im Korridor"
    : "kein Kandidat im Korridor";

  // PHASE NACH — ausgelieferte Basis-Konstanten + Dichte-Kurve (ab K2 aktiv;
  // im K1-Lauf wirkt setDensityEnabled(true) noch nicht → vor==nach, dokumentiert).
  result.nach = await page.evaluate(() => {
    window.__rim.setDensityEnabled(true);
    window.__rim.setParams({ intensity: 0.7, gain: 1.15, alphaMin: 0.15, pulseMin: 0.85 });
    const withRim = window.__rim.phaseMeasure(true);
    const without = window.__rim.phaseMeasure(false);
    const a = window.__rim.diffAssign();
    window.__rim.setRimEnabled(true);
    return {
      params: window.__rim.params(),
      ...withRim, ...a,
      clipDelta: +((withRim.clipped - without.clipped)).toFixed(6),
      drawCallsDelta: withRim.drawCalls - without.drawCalls,
    };
  });
  // NACH-Export: Rim AN (K2-Kurve) explizit rendern → PNG (war vorher der
  // Rim-aus-Frame → vor/nach pixelidentisch, art-director-FAIL).
  const nachPng = await page.evaluate(() => window.__rim.exportFull(true));
  writeFileSync(join(OUT, "elite-rim-chaos-nach.png"), Buffer.from(nachPng.replace(/^data:image\/png;base64,/, ""), "base64"));

  // Crop-Ziel aus der DIFF-Maske (echter markierter Elite, kein Ambient-Orange).
  const cropIdx = await page.evaluate(() => window.__rim.bestEliteDiff());
  result.cropElite = cropIdx;
  const helper = await page.evaluate(() => window.__rim.helperShot());
  writeFileSync(join(OUT, "elite-rim-chaos-helper.png"), Buffer.from(helper.replace(/^data:image\/png;base64,/, ""), "base64"));
  const cropNach = await page.evaluate((i) => window.__rim.cropBig(i), cropIdx);
  writeFileSync(join(OUT, "elite-rim-chaos-crop-nach.png"), Buffer.from(cropNach.replace(/^data:image\/png;base64,/, ""), "base64"));
  await page.evaluate(() => {
    window.__rim.setDensityEnabled(false);
    window.__rim.setParams({ intensity: 0.7, gain: 1.15, alphaMin: 0.15, pulseMin: 0.85 });
    window.__rim.setRimEnabled(false);
    window.__rim.phase(0);
  });
  const cropVor = await page.evaluate((i) => window.__rim.cropBig(i), cropIdx);
  writeFileSync(join(OUT, "elite-rim-chaos-crop-vor.png"), Buffer.from(cropVor.replace(/^data:image\/png;base64,/, ""), "base64"));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore (NACH ist die Abnahmephase) --------------------------------------- */

if (result.vor && result.nach) {
  const n = result.nach;
  result.gates = {
    misassignmentsNach: { value: n.misassignments, merged: n.merged, orphans: n.orphans, limit: 0, pass: n.misassignments === 0 },
    nearWhiteNach: { value: n.nearWhite, limit: 0.0416, pass: n.nearWhite <= 0.0416 },
    clipDeltaVsBefore: { value: n.clipDelta, limit: 0.01, pass: n.clipDelta <= 0.01 },
    eliteCenterLumaNach: { value: n.eliteCenterLuma, limit: 245, pass: n.eliteCenterLuma !== null && n.eliteCenterLuma <= 245 },
    rimContrastNach: { value: n.rimContrastMean, limit: 20, pass: n.rimContrastMean !== null && n.rimContrastMean >= 20 },
    drawCallsDelta: { value: n.drawCallsDelta, limit: 1, pass: n.drawCallsDelta <= 1 },
    rimJs: { value: n.rimJsMs, limit: 0.5, pass: n.rimJsMs <= 0.5 },
    frameJs: { value: n.frameJsMs, limit: 5, pass: n.frameJsMs <= 5 },
    renderer: { value: result.rendererString, pass: result.rendererValid },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "elite-rim-chaos.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ sim: result.sim, vor: result.vor && { ...result.vor, params: undefined }, nach: result.nach && { ...result.nach, params: undefined }, sweepBest: result.sweepBest, gates: result.gates, errors: result.errors, pass: result.pass }, null, 2));
process.exit(result.pass ? 0 : 1);

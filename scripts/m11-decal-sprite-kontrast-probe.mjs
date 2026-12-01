/**
 * scripts/m11-decal-sprite-kontrast-probe.mjs — Lane m11-render3d-decal-sprite-kontrast.
 *
 * K0 (Ist) + K3 (Nachher) EINER Messkette für die sieben FLACHEN Boden-Decals
 * (Sprite 8-14: crack, puddle, tritte, rinne, moss_isle, moss_fleck, root).
 *
 * Frage (AD-Befund #22096, Dom 2026-11-29 17:05Z Punkt 3): liegt im
 * Laternen-Pool je Art ein Strukturkontrast von |dLuma| >= 8 zwischen Sprite
 * und dem Moor-Boden DARUNTER — und liesst die Silhouette als eigenes Objekt?
 *
 * Methode (deterministisch, echte Renderer-Module):
 *   - Mini-Szene aus LightsRig + WorldField + DetailLayer (wie
 *     scripts/m11-nahband-decals-probe.mjs), Kamera-Mathematik 1:1 aus
 *     src/render3d/main.ts (game: dist 14/tilt 50/fov 25/lift 0.6; boden:
 *     flacherer Nahband-Blick). Feste Sim-Zeit t = 7.25 -> ein Frame, kein
 *     Zeitrauschen.
 *   - A/B je Art: die flache Detail-Ebene ist EIN InstancedMesh; jedes Pixel
 *     im Sprite liest sich ueber iMeta.y (Atlas-Zelle). Isolation deshalb per
 *     iPos.w = Breite: fuer Art k bleibt nur deren Breite stehen, alle anderen
 *     flachen Instanzen werden auf 0 gesetzt (degeneriertes Quad = unsichtbar).
 *     Referenz "Boden" = derselbe Frame mit ALLEN flachen Breiten 0 (ground
 *     bleibt bitgleich, nur die Decals fehlen).
 *   - Maske = Pixel, die sich zwischen Art-Frame und Boden-Frame unterscheiden
 *     (nur dort steht Deckung). Sprite-Luma / Boden-Luma werden auf DENSELBEN
 *     Pixeln gemessen -> dLuma je Art im selben Frame.
 *   - Luma = display-kodiert (Kanalwert v -> v^(1/2.2) wie der Post-Encode)
 *     gewichtet 0.2126/0.7152/0.0722; dadurch ist die Zahl mit dem AD-Band
 *     (+-10-15 Luma) vergleichbar.
 *   - Zusaetzlich Atlas-Kennzahlen je Art (Deckschicht, Alpha-Stufen,
 *     PAL-Treue, Anteil Luma >= 200) — Quelle: makeSpriteAtlas().
 *   - compareAE = Pixelanzahl des Unterschieds "alle flachen Decals an vs.
 *     aus" (dieselbe Pose) — Abnahmetor K3.
 *
 * Aufruf:
 *   node scripts/m11-decal-sprite-kontrast-probe.mjs --label before
 *   node scripts/m11-decal-sprite-kontrast-probe.mjs --label after
 *       [--out ~/games/.evidence/m11-render3d-decal-sprite-kontrast]
 *
 * Ergebnis:
 *   <out>/probe.json                         (kumuliert: before + after)
 *   <out>/<label>-{game,boden}-640.png
 *   <out>/<label>-{game,boden}-crop4x.png
 *   shots/abnahme/m11-decal-sprite-kontrast-<label>-{1x,4x}.png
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

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-decal-sprite-kontrast")));
const ABNAHME = resolve(process.cwd(), "shots/abnahme");
const VW = 640;
const VH = 360;

const result = {
  script: "scripts/m11-decal-sprite-kontrast-probe.mjs",
  lane: "m11-render3d-decal-sprite-kontrast",
  label: LABEL,
  at: new Date().toISOString(),
  pose: {
    game: "playerCam(anchor, dist 14, tilt 50, fov 25, lift 0.6) @ t=7.25",
    boden: "playerCam(anchor.z+2.5, dist 9, tilt 62, fov 30, lift 0.15) @ t=7.25",
  },
  lumaDef: "display-kodiert (v^(1/2.2)), 0.2126R+0.7152G+0.0722B",
  errors: [],
  rendererString: null,
  rendererValid: false,
  kinds: null,
  atlas: null,
  aggregate: null,
  determinism: null,
  shots: {},
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest } from "/src/render3d/worldfield";
import { DetailLayer, detailInventory, countDetailsByKindNear } from "/src/render3d/details";
import { makeSpriteAtlas } from "/src/worldgen/preview/textures";
import { PAL } from "/src/palette";

const VW = ${VW};
const VH = ${VH};
const KINDS = [
  { key: "crack", sprite: 8 },
  { key: "puddle", sprite: 9 },
  { key: "tritte", sprite: 10 },
  { key: "rinne", sprite: 11 },
  { key: "moss_isle", sprite: 12 },
  { key: "moss_fleck", sprite: 13 },
  { key: "root", sprite: 14 },
];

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
const details = new DetailLayer();
scene.add(details.group);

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
function camGame(vh) {
  playerCam(anchor.x, anchor.z, 14, 50, 25, 0.6, vh);
  focus.x = anchor.x; focus.z = anchor.z;
}
function camBoden(vh) {
  playerCam(anchor.x, anchor.z + 2.5, 9, 62, 30, 0.15, vh);
  focus.x = anchor.x; focus.z = anchor.z + 2.5;
}

const camRight = new THREE.Vector3();
const T = 7.25;
function renderFrame() {
  lights.update(focus.x, focus.z, T);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, T);
  details.update(camera.position, camRight, T);
  renderer.render(scene, camera);
}
function grab() {
  const c = document.createElement("canvas");
  c.width = VW; c.height = VH;
  const ctx = c.getContext("2d");
  ctx.drawImage(glCanvas, 0, 0);
  return ctx.getImageData(0, 0, VW, VH).data;
}
function toPng(dataUrl, name) { return { name, dataUrl }; }

// --- flache Detail-Ebene + Isolation per Breite (iPos.w) ---------------------
const flatMesh = details.group.children.find((m) => {
  const u = m.material && m.material.uniforms;
  return u && u.uFlat && u.uFlat.value === 1;
});
if (!flatMesh) throw new Error("keine flache Detail-Ebene (uFlat=1) gefunden");
const posAttr = flatMesh.geometry.getAttribute("iPos");
const metaAttr = flatMesh.geometry.getAttribute("iMeta");
const ORIG_W = Float32Array.from({ length: posAttr.count }, (_, i) => posAttr.array[i * 4 + 3]);
const SPRITE_OF_INSTANCE = Array.from({ length: metaAttr.count }, (_, i) => Math.round(metaAttr.array[i * 4 + 1]));
function setWidths(kind) {
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.array[i * 4 + 3] = kind === null ? 0 : (SPRITE_OF_INSTANCE[i] === kind.sprite ? ORIG_W[i] : 0);
  }
  posAttr.needsUpdate = true;
}

// --- Luma / Masken ----------------------------------------------------------
const ENC = new Uint8Array(256);
for (let v = 0; v < 256; v++) ENC[v] = Math.round(255 * Math.pow(v / 255, 1 / 2.2));
function lumaAt(px, o) {
  return 0.2126 * ENC[px[o]] + 0.7152 * ENC[px[o + 1]] + 0.0722 * ENC[px[o + 2]];
}
function analyse(on, off) {
  let n = 0, sumS = 0, sumG = 0, bright = 0, glossN = 0, glossSum = 0;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const mask = new Uint8Array(VW * VH);
  const lumas = [];
  for (let p = 0, i = 0; i < VW * VH; i++, p += 4) {
    const d = on[p] !== off[p] || on[p + 1] !== off[p + 1] || on[p + 2] !== off[p + 2];
    if (!d) continue;
    mask[i] = 1;
    const ls = lumaAt(on, p), lg = lumaAt(off, p);
    n++; sumS += ls; sumG += lg;
    lumas.push(ls);
    if (ls >= 200) bright++;
    if (ls - lg >= 12) { glossN++; glossSum += ls - lg; }
    const x = i % VW, y = (i / VW) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  let edge = 0;
  for (let i = 0; i < VW * VH; i++) {
    if (!mask[i]) continue;
    const x = i % VW, y = (i / VW) | 0;
    const n0 = x === 0 || !mask[i - 1];
    const n1 = x === VW - 1 || !mask[i + 1];
    const n2 = y === 0 || !mask[i - VW];
    const n3 = y === VH - 1 || !mask[i + VW];
    if (n0 || n1 || n2 || n3) edge++;
  }
  const bw = n ? x1 - x0 + 1 : 0;
  const bh = n ? y1 - y0 + 1 : 0;
  // Glanz-Streifen relativ zum SPRITE-Koerper (Median der Masken-Luma): ein
  // Glanz ist ein Highlight INNERHALB des Sprites (Briefing: "Glanz-Streifen
  // mit dLuma >= 12 auf <= 20 % der Sprite-Flaeche"), nicht ein Abstand zum
  // Boden (der Boden ist im Laternen-Pool selbst hell).
  let bodyMedian = null;
  let glowN = 0, glowSum = 0;
  // Nur INNEN-Pixel (Maske um 1 px erodiert): Randpixel mischen per Mip mit
  // dem hellen Boden und wuerden als falscher "Glanz" gezaehlt.
  const inner = [];
  for (let i = 0; i < VW * VH; i++) {
    if (!mask[i]) continue;
    const x = i % VW, y = (i / VW) | 0;
    if (x === 0 || y === 0 || x === VW - 1 || y === VH - 1) continue;
    if (!mask[i - 1] || !mask[i + 1] || !mask[i - VW] || !mask[i + VW]) continue;
    inner.push(lumaAt(on, i * 4));
  }
  if (lumas.length) {
    const sorted = [...lumas].sort((a, b) => a - b);
    bodyMedian = sorted[Math.floor(sorted.length / 2)];
  }
  const innerMedian = inner.length
    ? [...inner].sort((a, b) => a - b)[Math.floor(inner.length / 2)]
    : bodyMedian;
  // Zwei Schwellen: +12 = Ton-Flecken (Koerper/Nebenton, Struktur INNEN);
  // +30 = echter Glanz-Streifen (Highlight, der als Wasser/Frost liest).
  let patchN = 0;
  if (innerMedian !== null) {
    for (const l of inner) {
      if (l - innerMedian >= 12) patchN++;
      if (l - innerMedian >= 30) { glowN++; glowSum += l - innerMedian; }
    }
  }
  return {
    bodyMedian: innerMedian === null ? null : +innerMedian.toFixed(1),
    innerPx: inner.length,
    patchSharePct: inner.length ? +((100 * patchN) / inner.length).toFixed(1) : 0,
    glowPx: glowN,
    glowSharePct: inner.length ? +((100 * glowN) / inner.length).toFixed(1) : 0,
    glowDLuma: glowN ? +(glowSum / glowN).toFixed(1) : null,
    px: n,
    spriteLuma: n ? +(sumS / n).toFixed(1) : null,
    groundLuma: n ? +(sumG / n).toFixed(1) : null,
    dLuma: n ? +((sumS - sumG) / n).toFixed(1) : null,
    coveragePct: n ? +((100 * n) / Math.max(1, bw * bh)).toFixed(1) : 0,
    bbox: n ? { w: bw, h: bh, x0, y0, x1, y1 } : null,
    edgePx: edge,
    share200Pct: n ? +((100 * bright) / n).toFixed(2) : 0,
    glossPx: glossN,
    glossSharePct: n ? +((100 * glossN) / n).toFixed(1) : 0,
    glossDLuma: glossN ? +(glossSum / glossN).toFixed(1) : null,
  };
}
function diffPx(a, b) {
  let n = 0;
  for (let p = 0; p < VW * VH * 4; p += 4) {
    if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2]) n++;
  }
  return n;
}

// --- Atlas-Kennzahlen je Art (PAL-Treue, Alpha-Stufen, Luma >= 200) ---------
const atlas = makeSpriteAtlas();
const PAL_RGB = new Set(PAL.map((h) => ((h >> 16) & 255) + "," + ((h >> 8) & 255) + "," + (h & 255)));
function atlasStats(sprite) {
  const ox = sprite * atlas.cell;
  const alphas = new Set();
  const colors = new Set();
  let covered = 0, nonPal = 0, sum = 0, bright = 0, maxL = 0;
  for (let y = 0; y < atlas.cell; y++) {
    for (let x = 0; x < atlas.cell; x++) {
      const o = (y * atlas.width + ox + x) * 4;
      const a = atlas.data[o + 3];
      if (a === 0) continue;
      covered++;
      alphas.add(a);
      const key = atlas.data[o] + "," + atlas.data[o + 1] + "," + atlas.data[o + 2];
      colors.add(key);
      if (!PAL_RGB.has(key)) nonPal++;
      const L = 0.2126 * atlas.data[o] + 0.7152 * atlas.data[o + 1] + 0.0722 * atlas.data[o + 2];
      sum += L; if (L >= 200) bright++; if (L > maxL) maxL = L;
    }
  }
  return {
    coveredPx: covered,
    coverageCellPct: +((100 * covered) / (atlas.cell * atlas.cell)).toFixed(1),
    alphaStages: [...alphas].sort((a, b) => a - b),
    colors: colors.size,
    nonPalettePx: nonPal,
    meanLuma: covered ? +(sum / covered).toFixed(1) : null,
    maxLuma: +maxL.toFixed(1),
    share200Pct: covered ? +((100 * bright) / covered).toFixed(2) : 0,
  };
}

// Atlas-Kontaktbogen (alle Zellen, 3x nearest) — Beleg, wie die Kacheln
// tatsaechlich aussehen (K2/K3/Doku).
function atlasSheet() {
  const sc = 3;
  const c = document.createElement("canvas");
  c.width = atlas.width * sc;
  c.height = atlas.cell * sc;
  const ctx = c.getContext("2d");
  const src = document.createElement("canvas");
  src.width = atlas.width; src.height = atlas.cell;
  const sctx = src.getContext("2d");
  const img = sctx.createImageData(atlas.width, atlas.cell);
  img.data.set(atlas.data);
  sctx.putImageData(img, 0, 0);
  // Schachbrett-Hintergrund, damit Alpha sichtbar ist.
  for (let y = 0; y < c.height; y += 8) for (let x = 0; x < c.width; x += 8) {
    ctx.fillStyle = ((x / 8 + y / 8) | 0) % 2 ? "#1a1a1a" : "#2a2a2a";
    ctx.fillRect(x, y, 8, 8);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

window.__probeRun = async () => {
  const shots = {};
  function setup(camFn) {
    renderer.setSize(VW, VH);
    camera.aspect = VW / VH;
    camFn(VH);
  }
  function grabFrame() { renderFrame(); return grab(); }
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

  const inventory = detailInventory();
  const kinds = {};
  const aggregate = {};
  for (const [poseName, camFn, crop] of [
    // game-Crop bewusst im NAHBAND (unteres Bilddrittel vor dem Spieler):
    // dort steht der Boden, den AD/Dom als Stempel-Teppich beurteilen.
    ["game", camGame, { x0: 120, y0: 196, w: 400, h: 164 }],
    ["boden", camBoden, { x0: 40, y0: 90, w: 560, h: 240 }],
  ]) {
    setup(camFn);
    // Referenz "Boden" ohne flache Decals.
    setWidths(null);
    const off = grabFrame();
    const offUrl = glCanvas.toDataURL("image/png");
    // Alle flachen Decals an (compareAE der Ebene).
    for (let i = 0; i < posAttr.count; i++) posAttr.array[i * 4 + 3] = ORIG_W[i];
    posAttr.needsUpdate = true;
    const on = grabFrame();
    const onUrl = glCanvas.toDataURL("image/png");
    const allFlat = analyse(on, off);
    allFlat.aePx = diffPx(on, off);
    aggregate[poseName] = { allFlat };
    shots[poseName + "On"] = onUrl;
    shots[poseName + "Off"] = offUrl;
    shots[poseName + "Crop4x"] = await crop4(onUrl, crop.x0, crop.y0, crop.w, crop.h);

    // Je Art isolieren.
    const perKind = {};
    const nearCounts = countDetailsByKindNear(inventory, focus.x, focus.z, 20);
    const unionMask = new Uint8Array(VW * VH);
    for (const k of KINDS) {
      setWidths(k);
      const frame = grabFrame();
      const a = analyse(frame, off);
      const instancesNear = nearCounts[k.key] ?? 0;
      perKind[k.key] = {
        sprite: k.sprite,
        instancesNear,
        pxPerInstance: instancesNear > 0 ? +(a.px / instancesNear).toFixed(1) : null,
        ...a,
      };
      // Union-Maske (7 Arten zusammen, ohne Fremdarten pebble/leaf/clod/bone).
      for (let p = 0, i = 0; i < VW * VH; i++, p += 4) {
        if (frame[p] !== off[p] || frame[p + 1] !== off[p + 1] || frame[p + 2] !== off[p + 2]) unionMask[i] = 1;
      }
    }
    let uPx = 0, uSum = 0;
    for (let i = 0; i < VW * VH; i++) if (unionMask[i]) { uPx++; uSum += lumaAt(on, i * 4) - lumaAt(off, i * 4); }
    aggregate[poseName].nearCounts = nearCounts;
    aggregate[poseName].decalsOnly = {
      px: uPx,
      shareOfFramePct: +((100 * uPx) / (VW * VH)).toFixed(2),
      meanDLuma: uPx ? +(uSum / uPx).toFixed(1) : null,
    };
    kinds[poseName] = perKind;
    // alles wieder an (naechste Pose startet vom vollen Zustand)
    for (let i = 0; i < posAttr.count; i++) posAttr.array[i * 4 + 3] = ORIG_W[i];
    posAttr.needsUpdate = true;
  }

  // Determinismus: gleicher Tick, gleiche Pose -> bitgleich.
  setup(camGame);
  const detA = grabFrame();
  const detB = grabFrame();
  let detDiff = 0;
  for (let p = 0; p < detA.length; p += 4) {
    if (detA[p] !== detB[p] || detA[p + 1] !== detB[p + 1] || detA[p + 2] !== detB[p + 2]) detDiff++;
  }

  const atlasKinds = {};
  for (const k of KINDS) atlasKinds[k.key] = { sprite: k.sprite, ...atlasStats(k.sprite) };

  return {
    kinds,
    aggregate,
    atlas: atlasKinds,
    atlasSheet: atlasSheet(),
    shots,
    anchor,
    determinism: { same: detDiff === 0, diffPx: detDiff, method: "2x frameAt(7.25) game, Pixelvergleich" },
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
  mkdirSync(ABNAHME, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${port}/__probe`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__probeReady === true, { timeout: 30000 });

  const probe = await page.evaluate(() => window.__probeRun());
  result.kinds = probe.kinds;
  result.aggregate = probe.aggregate;
  result.atlas = probe.atlas;
  result.anchor = probe.anchor;
  result.determinism = probe.determinism;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${probe.rendererString}`);

  const files = {
    [`${LABEL}-game-640.png`]: probe.shots.gameOn,
    [`${LABEL}-game-off-640.png`]: probe.shots.gameOff,
    [`${LABEL}-game-crop4x.png`]: probe.shots.gameCrop4x,
    [`${LABEL}-boden-640.png`]: probe.shots.bodenOn,
    [`${LABEL}-boden-crop4x.png`]: probe.shots.bodenCrop4x,
    [`${LABEL}-atlas-sheet3x.png`]: probe.atlasSheet,
  };
  for (const [name, url] of Object.entries(files)) {
    const p = resolve(OUT, name);
    writeFileSync(p, Buffer.from(url.split(",")[1], "base64"));
    result.shots[name] = p;
  }
  // Abnahme-Bilder in git (shots/abnahme): 1x game + 4x game-Crop.
  const abnahme = {
    [`m11-decal-sprite-kontrast-${LABEL}-1x.png`]: probe.shots.gameOn,
    [`m11-decal-sprite-kontrast-${LABEL}-4x.png`]: probe.shots.gameCrop4x,
  };
  for (const [name, url] of Object.entries(abnahme)) {
    const p = resolve(ABNAHME, name);
    writeFileSync(p, Buffer.from(url.split(",")[1], "base64"));
    result.shots["abnahme/" + name] = p;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (viteServer) await viteServer.close().catch(() => {});
}

result.pass = result.errors.length === 0 && result.rendererValid && result.determinism?.same === true;

// Kumulierte Rohdatei: probe.json haelt before UND after.
const probeJson = resolve(OUT, "probe.json");
let all = {};
if (existsSync(probeJson)) {
  try { all = JSON.parse(readFileSync(probeJson, "utf8")); } catch { all = {}; }
}
all[LABEL] = result;
mkdirSync(dirname(probeJson), { recursive: true });
writeFileSync(probeJson, JSON.stringify(all, null, 2));

// Kompakte Konsole: je Art die Abnahmezahlen.
const compact = {};
for (const [pose, per] of Object.entries(result.kinds ?? {})) {
  compact[pose] = {};
  for (const [k, v] of Object.entries(per)) {
    compact[pose][k] = { px: v.px, dLuma: v.dLuma, ground: v.groundLuma, cov: v.coveragePct, s200: v.share200Pct, edge: v.edgePx, gloss: v.glossSharePct + "%/" + v.glossDLuma };
  }
}
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  renderer: result.rendererString,
  aggregate: result.aggregate,
  kinds: compact,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

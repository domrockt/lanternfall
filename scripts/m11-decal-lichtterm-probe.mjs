/**
 * scripts/m11-decal-lichtterm-probe.mjs — Lane m11-render3d-decal-lichtterm.
 *
 * K0 (Ist) + K2 (Nachher) EINER Messkette fuer den Lichtterm der
 * Boden-Decals (DETAIL_FRAG in src/render3d/details.ts).
 *
 * Befund (Dora 2026-12-01): DETAIL_FRAG mischt nur Nebel/Mist — nachts
 * ausserhalb des Laternenkreises bleiben Kiesel/Laub/Halme/Rinnen/Moos-Insel
 * dunkel-auf-dunkel (AD 1,8/5, Kriterien 1+4).
 *
 * VORAB FIXIERTE GATES (diese Zahlen sind der Vertrag, nicht das Ist):
 *   G1  dLuma Decal-Boden AUSSERHALB des Laternenkreises (>= 6 m Abstand zur
 *       Laterne) >= +6 in >= 60 % der Decal-Pixel-Stichproben (flache Decals).
 *   G2  dLuma Decal-Boden INNERHALB des Laternenkreises (<= LANTERN_GROUND_
 *       RADIUS_M) aendert sich gegenueber VORHER um hoechstens +-1 Luma
 *       (keine Doppel-Aufhellung, Licht kommt dort vom Laternen-Pool).
 *   G3  Gras (Sprite 0) / Schilf (Sprite 3) Sprite-Luma NACHHER/VORHER im
 *       Band -10 % .. +15 %.
 *   G4  Pilzlicht (Sprite 6, isMush-Pfad) Sprite-Luma +-1 Luma.
 *   G5  Draw-Calls/Frame +0.
 *   G6  neue Uniforms pro Detail-Material <= 2.
 *   G7  p95 Frame-Zeit +<= 0,1 ms.
 *   G8  0 JS-Fehler, gueltiger WebGL-Renderer (kein SwiftShader/llvmpipe).
 *
 * Methode (deterministisch, echte Renderer-Module, feste Sim-Zeit T = 7.25):
 *   - Mini-Szene aus LightsRig + WorldField + DetailLayer; Kamera-Mathematik
 *     1:1 aus src/render3d/main.ts (game: dist 14/tilt 50/fov 25/lift 0.6;
 *     boden: dist 9/tilt 62/fov 30/lift 0.15; outside: Ziel 7 m neben der
 *     Laterne, damit der Laternenkreis NICHT im Bild liegt).
 *   - Isolation je Detail-Art ueber iPos.w (Breite): nur Instanzen der Art
 *     (und der Distanzgruppe) behalten ihre Breite, alle anderen werden auf 0
 *     gesetzt (degeneriertes Quad = unsichtbar). Referenz "Boden" = derselbe
 *     Frame mit ALLEN Detail-Breiten 0.
 *   - Maske = Pixel, die sich zwischen Art-Frame und Boden-Frame unterscheiden;
 *     Sprite-/Boden-Luma werden auf DENSELBEN Pixeln gemessen -> dLuma.
 *   - Luma = display-kodiert (v^(1/2.2), wie Post-Encode), 0.2126/0.7152/0.0722.
 *   - Distanzgruppen: "in" = xz-Abstand zur Laterne <= LANTERN_GROUND_RADIUS_M,
 *     "out" = >= 6 m (deutlich ausserhalb der sichtbaren Lichtflaeche),
 *     "all" = alle Instanzen der Art.
 *
 * Aufruf:
 *   node scripts/m11-decal-lichtterm-probe.mjs --label before
 *   node scripts/m11-decal-lichtterm-probe.mjs --label after
 *       [--out ~/games/.evidence/m11-render3d-decal-lichtterm]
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-decal-lichtterm")));
const ABNAHME = resolve(process.cwd(), "shots/abnahme");
const VW = 640;
const VH = 360;

const GATES = {
  outsideMinDLuma: 6,
  outsideMinSharePct: 60,
  insideMaxDeltaLuma: 1,
  grassReedPctMin: -10,
  grassReedPctMax: 15,
  mushMaxDeltaLuma: 1,
  drawCallsDelta: 0,
  newUniformsMax: 2,
  p95DeltaMs: 0.1,
  jsErrors: 0,
};

const result = {
  script: "scripts/m11-decal-lichtterm-probe.mjs",
  lane: "m11-render3d-decal-lichtterm",
  label: LABEL,
  at: new Date().toISOString(),
  gates: GATES,
  pose: {
    game: "playerCam(anchor, dist 14, tilt 50, fov 25, lift 0.6) @ t=7.25",
    boden: "playerCam(anchor.z+2.5, dist 9, tilt 62, fov 30, lift 0.15) @ t=7.25",
    outside: "playerCam(anchor.x+7, anchor.z+2, dist 7, tilt 62, fov 30, lift 0.15) @ t=7.25",
  },
  lanternGroundRadiusM: null,
  lumaDef: "display-kodiert (v^(1/2.2)), 0.2126R+0.7152G+0.0722B",
  errors: [],
  rendererString: null,
  rendererValid: false,
  anchor: null,
  lantern: null,
  kinds: {},
  aggregate: null,
  counts: null,
  perf: null,
  uniforms: null,
  drawCalls: null,
  determinism: null,
  shots: {},
  pass: false,
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style></head><body>
<script type="module">
import * as THREE from "three";
import { LightsRig } from "/src/render3d/lights";
import { WorldField, findWalkableAnchor, heightNearest, LANTERN_GROUND_RADIUS_M } from "/src/render3d/worldfield";
import { DetailLayer, makeReeds } from "/src/render3d/details";

const VW = ${VW};
const VH = ${VH};

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(VW, VH);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const glCanvas = renderer.domElement;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, VW / VH, 0.5, 300);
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
function camGame(vh) { playerCam(anchor.x, anchor.z, 14, 50, 25, 0.6, vh); }
function camBoden(vh) { playerCam(anchor.x, anchor.z + 2.5, 9, 62, 30, 0.15, vh); }
function camOutside(vh) { playerCam(anchor.x + 7, anchor.z + 2, 7, 62, 30, 0.15, vh); }
// Schilf-Gate (G3) braucht Reed-Pixel im Bild: naechster Schilf-Halm als Ziel.
const reeds = makeReeds();
let reedAnchor = { x: anchor.x, y: anchor.z };
let reedBest = Infinity;
for (const r of reeds) {
  const d = (r.x - anchor.x) ** 2 + (r.y - anchor.z) ** 2;
  if (d < reedBest) { reedBest = d; reedAnchor = { x: r.x, y: r.y }; }
}
function camUfer(vh) { playerCam(reedAnchor.x, reedAnchor.y, 9, 62, 30, 0.15, vh); }

const camRight = new THREE.Vector3();
const T = 7.25;
function renderFrame() {
  // Laterne folgt dem Spieler (= anchor), unabhaengig davon, wohin die Kamera blickt.
  lights.update(anchor.x, anchor.z, T);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  world.update(camera.position, lights.lantern.position, T);
  details.update(camera.position, camRight, T);
  renderer.render(scene, camera);
}
function shot() { renderFrame(); return grab(); }
function grab() {
  const c = document.createElement("canvas");
  c.width = VW; c.height = VH;
  const ctx = c.getContext("2d");
  ctx.drawImage(glCanvas, 0, 0);
  return ctx.getImageData(0, 0, VW, VH).data;
}

// --- Detail-Ebenen + Isolation per Breite (iPos.w) --------------------------
const meshes = details.group.children.filter((m) => m.material && m.material.uniforms && m.material.uniforms.uFlat);
const layers = meshes.map((mesh) => {
  const posAttr = mesh.geometry.getAttribute("iPos");
  const metaAttr = mesh.geometry.getAttribute("iMeta");
  const origW = Float32Array.from({ length: posAttr.count }, (_, i) => posAttr.array[i * 4 + 3]);
  const spriteOf = Array.from({ length: metaAttr.count }, (_, i) => Math.round(metaAttr.array[i * 4 + 1]));
  return { mesh, posAttr, spriteOf, origW, flat: mesh.material.uniforms.uFlat.value === 1 };
});
const flatLayers = layers.filter((l) => l.flat);
const upLayers = layers.filter((l) => !l.flat);
if (flatLayers.length === 0) throw new Error("keine flache Detail-Ebene (uFlat=1) gefunden");

// Laterne erst nach dem ersten update() bekannt.
lights.update(anchor.x, anchor.z, T);
const lantern = { x: lights.lantern.position.x, y: lights.lantern.position.y, z: lights.lantern.position.z };
const R = LANTERN_GROUND_RADIUS_M;

function inGroup(layer, i, group) {
  const x = layer.posAttr.array[i * 4];
  const z = layer.posAttr.array[i * 4 + 2];
  const d = Math.hypot(x - lantern.x, z - lantern.z);
  if (group === "in") return d <= R;
  if (group === "out") return d >= 6.0;
  return true;
}
/** Breiten setzen: sprite === null -> alle aus (Boden-Referenz). */
function setWidths(sprite, group, flatOnly) {
  for (const l of layers) {
    if (flatOnly !== undefined && l.flat !== flatOnly) {
      for (let i = 0; i < l.posAttr.count; i++) l.posAttr.array[i * 4 + 3] = 0;
    } else {
      for (let i = 0; i < l.posAttr.count; i++) {
        const keep = sprite !== null && l.spriteOf[i] === sprite && inGroup(l, i, group);
        l.posAttr.array[i * 4 + 3] = keep ? l.origW[i] : 0;
      }
    }
    l.posAttr.needsUpdate = true;
  }
}
function setWidthsSet(sprites, group, flatOnly) {
  for (const l of layers) {
    if (flatOnly !== undefined && l.flat !== flatOnly) {
      for (let i = 0; i < l.posAttr.count; i++) l.posAttr.array[i * 4 + 3] = 0;
    } else {
      for (let i = 0; i < l.posAttr.count; i++) {
        const keep = sprites.includes(l.spriteOf[i]) && inGroup(l, i, group);
        l.posAttr.array[i * 4 + 3] = keep ? l.origW[i] : 0;
      }
    }
    l.posAttr.needsUpdate = true;
  }
}
function restoreAll() {
  for (const l of layers) {
    for (let i = 0; i < l.posAttr.count; i++) l.posAttr.array[i * 4 + 3] = l.origW[i];
    l.posAttr.needsUpdate = true;
  }
}

// --- Luma / Masken ----------------------------------------------------------
const ENC = new Uint8Array(256);
for (let v = 0; v < 256; v++) ENC[v] = Math.round(255 * Math.pow(v / 255, 1 / 2.2));
function lumaAt(px, o) { return 0.2126 * ENC[px[o]] + 0.7152 * ENC[px[o + 1]] + 0.0722 * ENC[px[o + 2]]; }
function analyse(on, off) {
  let n = 0, sumS = 0, sumG = 0, pos6 = 0;
  const dL = [];
  for (let p = 0, i = 0; i < VW * VH; i++, p += 4) {
    if (on[p] === off[p] && on[p + 1] === off[p + 1] && on[p + 2] === off[p + 2]) continue;
    const ls = lumaAt(on, p), lg = lumaAt(off, p);
    n++; sumS += ls; sumG += lg; dL.push(ls - lg);
    if (ls - lg >= 6) pos6++;
  }
  const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
  return {
    px: n,
    spriteLuma: n ? +(sumS / n).toFixed(2) : null,
    groundLuma: n ? +(sumG / n).toFixed(2) : null,
    dLuma: n ? +((sumS - sumG) / n).toFixed(2) : null,
    dLumaMedian: median(dL) === null ? null : +median(dL).toFixed(2),
    share6Pct: n ? +((100 * pos6) / n).toFixed(1) : null,
  };
}
function diffPx(a, b) {
  let n = 0;
  for (let p = 0; p < VW * VH * 4; p += 4) {
    if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2]) n++;
  }
  return n;
}

// --- Arten: Sprites, die in den Detail-Ebenen vorkommen ---------------------
const spriteSet = new Set();
for (const l of layers) for (const s of l.spriteOf) spriteSet.add(s);
const KIND_NAMES = {
  0: "gras", 1: "kiesel", 2: "laub", 3: "schilf", 5: "lehm", 6: "pilzlicht",
  7: "knochen", 8: "riss", 9: "pfuetze", 10: "tritte", 11: "rinne",
  12: "moos_insel", 13: "moos_fleck", 14: "wurzel",
};
const KINDS = [...spriteSet].filter((s) => KIND_NAMES[s]).sort((a, b) => a - b)
  .map((s) => ({ key: KIND_NAMES[s], sprite: s }));
const flatSprites = [...new Set(flatLayers.flatMap((l) => l.spriteOf))];

window.__probeRun = async () => {
  const shots = {};
  const counts = {};
  const kinds = {};
  const aggregate = {};
  const setup = (camFn) => {
    renderer.setSize(VW, VH);
    camera.aspect = VW / VH;
    camFn(VH);
  };

  for (const [poseName, camFn] of [["game", camGame], ["boden", camBoden], ["ufer", camUfer]]) {
    setup(camFn);
    setWidths(null, "all");
    const offRef = shot(); // Boden-Referenz (nur Terrain/Welt)

    const perKind = {};
    for (const k of KINDS) {
      perKind[k.key] = {};
      for (const group of ["all", "in", "out"]) {
        setWidths(k.sprite, group);
        const on = shot();
        perKind[k.key][group] = analyse(on, offRef);
      }
    }

    // Aggregat flache Decals (Doras Kiesel/Laub/Rinnen/Moos) je Gruppe.
    for (const group of ["all", "in", "out"]) {
      setWidthsSet(flatSprites, group, true);
      const on = shot();
      aggregate[poseName] = aggregate[poseName] ?? {};
      aggregate[poseName][group] = analyse(on, offRef);
    }
    counts[poseName] = {
      inFlat: flatLayers.reduce((n, l) => n + l.spriteOf.filter((_, i) => inGroup(l, i, "in")).length, 0),
      outFlat: flatLayers.reduce((n, l) => n + l.spriteOf.filter((_, i) => inGroup(l, i, "out")).length, 0),
      allFlat: flatLayers.reduce((n, l) => n + l.spriteOf.length, 0),
      allUpright: upLayers.reduce((n, l) => n + l.spriteOf.length, 0),
    };
    kinds[poseName] = perKind;
    restoreAll();
  }

  // Ganz-Szene-Frame fuer Draw-Calls / 720p-Shots.
  setup(camGame);
  restoreAll();
  renderer.info.reset();
  renderFrame();
  const drawCalls = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, points: renderer.info.render.points };

  // Determinismus: gleicher Tick, gleiche Pose -> bitgleich.
  const detA = grab();
  const detB = shot();
  let detDiff = 0;
  for (let p = 0; p < detA.length; p += 4) {
    if (detA[p] !== detB[p] || detA[p + 1] !== detB[p + 1] || detA[p + 2] !== detB[p + 2]) detDiff++;
  }

  // p95 Frame-Zeit (CPU-Submit + GPU-Finish, 40 Frames, feste Sim-Zeit).
  const gl = renderer.getContext();
  const times = [];
  for (let i = 0; i < 40; i++) {
    const t0 = performance.now();
    renderFrame();
    gl.finish();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(0.95 * (times.length - 1))];
  const perf = { medianMs: +times[Math.floor(times.length / 2)].toFixed(3), p95Ms: +p95.toFixed(3), frames: times.length };

  // Uniforms je Detail-Material (VORHER/NACHHER-Vergleich).
  const uniforms = layers.map((l) => ({ flat: l.flat, count: Object.keys(l.mesh.material.uniforms).length, names: Object.keys(l.mesh.material.uniforms) }));

  // 1280x720-Belege: game (Laternenkreis im Bild), boden (Nahband), outside
  // (Ziel 7 m neben der Laterne -> Kreis NICHT im Bild).
  const shots720 = {};
  renderer.setSize(1280, 720);
  camera.aspect = 1280 / 720;
  for (const [name, camFn] of [["game", camGame], ["boden", camBoden], ["outside", camOutside], ["ufer", camUfer]]) {
    camFn(720);
    restoreAll();
    renderFrame();
    shots720[name] = glCanvas.toDataURL("image/png");
  }
  renderer.setSize(VW, VH);

  return {
    kinds, aggregate, counts, drawCalls, perf, uniforms, shots: shots720,
    lantern, anchor, lanternGroundRadiusM: R,
    determinism: { same: detDiff === 0, diffPx: detDiff, method: "2x Frame @T=7.25 game, Pixelvergleich" },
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  // Vite-HMR-Websocket-Rauschen fremder Lanes (Port 24678 belegt) ist Harness-
  // Infrastruktur, kein Spiel-JS: filtern, echte pageerrors bleiben.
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
  result.kinds = probe.kinds;
  result.aggregate = probe.aggregate;
  result.counts = probe.counts;
  result.drawCalls = probe.drawCalls;
  result.perf = probe.perf;
  result.uniforms = probe.uniforms;
  result.anchor = probe.anchor;
  result.lantern = probe.lantern;
  result.lanternGroundRadiusM = probe.lanternGroundRadiusM;
  result.determinism = probe.determinism;
  result.rendererString = probe.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(probe.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${probe.rendererString}`);

  const files = {};
  for (const [name, url] of Object.entries(probe.shots)) files[`${LABEL}-${name}-1280x720.png`] = url;
  for (const [name, url] of Object.entries(files)) {
    const p = resolve(OUT, name);
    writeFileSync(p, Buffer.from(url.split(",")[1], "base64"));
    result.shots[name] = p;
    if (name.startsWith(LABEL + "-") && (name.includes("outside") || name.includes("boden"))) {
      const ap = resolve(ABNAHME, `m11-decal-lichtterm-${name}`);
      writeFileSync(ap, Buffer.from(url.split(",")[1], "base64"));
      result.shots["abnahme/" + name] = ap;
    }
  }
  // 1x-Nahband-Beleg zusaetzlich ins Repo (Abnahme).
  const gamePath = resolve(ABNAHME, `m11-decal-lichtterm-${LABEL}-game-1280x720.png`);
  writeFileSync(gamePath, Buffer.from(probe.shots.game.split(",")[1], "base64"));
  result.shots["abnahme/game"] = gamePath;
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

// --- Gates auswerten (nur ab label=after, gegen before) ---------------------
let gateReport = null;
if (LABEL === "after" && all.before) {
  const b = all.before, a = all.after;
  const g = {};
  const bo = b.aggregate.game.out, ao = a.aggregate.game.out;
  const bi = b.aggregate.game.in, ai = a.aggregate.game.in;
  const grassB = b.kinds.ufer.gras.all.spriteLuma, grassA = a.kinds.ufer.gras.all.spriteLuma;
  const reedB = b.kinds.ufer.schilf.all.spriteLuma, reedA = a.kinds.ufer.schilf.all.spriteLuma;
  const mushB = b.kinds.game.pilzlicht.all.spriteLuma, mushA = a.kinds.game.pilzlicht.all.spriteLuma;
  g.G1_outside = {
    gate: `dLuma >= +${GATES.outsideMinDLuma} in >= ${GATES.outsideMinSharePct} %`,
    before: { dLuma: bo.dLuma, share6Pct: bo.share6Pct, px: bo.px },
    after: { dLuma: ao.dLuma, share6Pct: ao.share6Pct, px: ao.px },
    pass: ao.dLuma !== null && ao.share6Pct !== null && ao.share6Pct >= GATES.outsideMinSharePct && ao.dLuma >= GATES.outsideMinDLuma,
  };
  g.G2_inside = {
    gate: `|NACHHER-VORHER| <= ${GATES.insideMaxDeltaLuma} Luma`,
    before: { dLuma: bi.dLuma, px: bi.px },
    after: { dLuma: ai.dLuma, px: ai.px },
    delta: bi.dLuma !== null && ai.dLuma !== null ? +(ai.dLuma - bi.dLuma).toFixed(2) : null,
    pass: bi.dLuma !== null && ai.dLuma !== null && Math.abs(ai.dLuma - bi.dLuma) <= GATES.insideMaxDeltaLuma,
  };
  const pct = (v, base) => (base ? +((100 * (v - base)) / base).toFixed(1) : null);
  g.G3_grassReed = {
    gate: `${GATES.grassReedPctMin} % .. +${GATES.grassReedPctMax} %`,
    gras: { before: grassB, after: grassA, pct: pct(grassA, grassB) },
    schilf: { before: reedB, after: reedA, pct: pct(reedA, reedB) },
    pass: [pct(grassA, grassB), pct(reedA, reedB)].every((v) => v !== null && v >= GATES.grassReedPctMin && v <= GATES.grassReedPctMax),
  };
  g.G4_mushlight = {
    gate: `|delta| <= ${GATES.mushMaxDeltaLuma} Luma`,
    before: mushB, after: mushA,
    delta: mushA !== null && mushB !== null ? +(mushA - mushB).toFixed(2) : null,
    pass: mushA !== null && mushB !== null && Math.abs(mushA - mushB) <= GATES.mushMaxDeltaLuma,
  };
  g.G5_drawCalls = { gate: "+0", before: b.drawCalls.calls, after: a.drawCalls.calls, pass: a.drawCalls.calls - b.drawCalls.calls <= GATES.drawCallsDelta };
  const uB = b.uniforms, uA = a.uniforms;
  const newU = uA.map((u, i) => u.count - (uB[i] ? uB[i].count : 0));
  g.G6_uniforms = { gate: `<= ${GATES.newUniformsMax} je Material`, delta: newU, pass: newU.every((d) => d <= GATES.newUniformsMax) };
  g.G7_frameTime = {
    gate: `+<= ${GATES.p95DeltaMs} ms`,
    beforeP95: b.perf.p95Ms, afterP95: a.perf.p95Ms,
    delta: +(a.perf.p95Ms - b.perf.p95Ms).toFixed(3),
    pass: a.perf.p95Ms - b.perf.p95Ms <= GATES.p95DeltaMs,
  };
  g.G8_errors = { gate: "0 JS-Fehler, gueltiger Renderer", errors: a.errors, renderer: a.rendererString, pass: a.errors.length === 0 && a.rendererValid };
  gateReport = g;
  result.gateReport = g;
  writeFileSync(probeJson, JSON.stringify(all, null, 2));
}

// Kompakte Konsole.
const compact = {};
for (const [pose, per] of Object.entries(result.kinds ?? {})) {
  compact[pose] = {};
  for (const [k, v] of Object.entries(per)) {
    compact[pose][k] = { all: v.all.dLuma, in: v.in.dLuma, out: v.out.dLuma, outShare6: v.out.share6Pct, pxOut: v.out.px };
  }
}
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  renderer: result.rendererString,
  aggregate: result.aggregate,
  counts: result.counts,
  perf: result.perf,
  uniforms: result.uniforms,
  drawCalls: result.drawCalls,
  kinds: compact,
  gateReport,
  errors: result.errors,
}, null, 2));
process.exit(result.pass && (!gateReport || Object.values(gateReport).every((g) => g.pass)) ? 0 : 1);

/**
 * m11-mond-rim-anbindung-probe.mjs — Lane m11-render3d-mond-rim-anbindung (K1 Vorher-Beleg).
 *
 * Frage: was passiert mit dem Mond-Rim an ECHTEN Requisiten, wenn main.ts
 * `props.updateMoonRim(camera)` NICHT je Frame ruft (Ist-Stand vor K2 —
 * grep-Beleg: updateMoonRim existierte in main.ts nicht)?
 *
 * Mechanismus (eliteRim.ts): beide Rim-Ebenen (MoonRimLayer-Slabs und
 * MoonRimSilLayer Inverted-Hull) lesen die Kameraposition aus dem Uniform
 * uCamPos — gesetzt NUR in update(camera). Ohne je-Frame-Aufruf bleibt
 * uCamPos beim Wert des letzten update() → Distanz-Gewichtung/Fade
 * (MOON_RIM_BIND_DISTANCE_FADE near 14 / far 80) folgt der echten Kamera
 * NICHT mehr.
 *
 * Aufbau: eigenständige Szene wie scripts/m11-mond-rim-bind-probe.mjs
 * (PropFieldGltf + createMoonRim/createMoonRimSil + fillMoonRimFromGroup —
 * derselbe Bindungs-Pfad wie im Spiel), VITE build, statischer Server,
 * Chrome headless (Intel-iGPU, --use-angle=gles-egl). main.ts wird NICHT
 * angefasst. KEINE FPS-Messung (statische Szene) → ohne flock.
 *
 * Drei Kamera-Zustände (Ziel-Prop = anker-nächstes GEBUNDENES Requisit):
 * - A  (az 0°,   dist 14 m, tilt 40°) — update(cameraA) → Referenz (w=1, Vollband).
 * - Bs (az 135°, dist 60 m, tilt 28°) — KEIN update → uCamPos bleibt A (stale).
 * - Bf (wie Bs)                        — update(cameraB) → frisch (w≈0.30).
 * Zweiter frischer B-Render = Wiederholungs-Check (update je Frame → kein Drift).
 *
 * Tore (VOR der Messung fixiert):
 * - renderer: Intel-iGPU (kein SwiftShader/llvmpipe),
 * - rimFreshA.rimPx >= 150        (Rim in der Referenz überhaupt sichtbar),
 * - coolnessFreshA >= 8           (KANTE kühl-blau, wie bind-Lane),
 * - abweichungStale >= 0.15       (max relative Abweichung stale→fresh über
 *   rimPx/bandWidthMaxPx/areaFractionMax/Fenster-Energie bei Kamera B — der
 *   VORHER-Befund: ohne je-Frame-Update weicht der Rim messbar ab),
 * - wiederholung <= 0.01          (mit je-Frame-Update: kein Drift).
 *
 * Aufruf: node scripts/m11-mond-rim-anbindung-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-mond-rim-anbindung/m11-mond-rim-anbindung-probe.json
 *           a-fresh.png / b-stale.png / b-fresh.png (Vollbilder, Beleg)
 *           shots/abnahme/m11-mond-rim-anbindung-stale-fresh.png (git, side-by-side)
 *           shots/abnahme/m11-mond-rim-anbindung-nachher.png (git, B frisch)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-mond-rim-anbindung");
const OUT = join(homedir(), "games/.evidence/m11-render3d-mond-rim-anbindung");
const SHOTS = join(REPO, "shots/abnahme");

const result = {
  lane: "m11-render3d-mond-rim-anbindung",
  card: "K1 Vorher-Beleg",
  at: new Date().toISOString(),
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/propsGltf.ts"))) {
  console.error("FEHLER: src/render3d/propsGltf.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (vite build) ----------------------------------------- */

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
import { PropFieldGltf } from ${JSON.stringify(join(SRC, "propsGltf.ts"))};
import { MOON_RIM_DIR_SOURCE } from ${JSON.stringify(join(SRC, "eliteRim.ts"))};
import { PostPipeline } from ${JSON.stringify(join(SRC, "post.ts"))};

const W = 1280, H = 720, FOV = 25;

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
const post = new PostPipeline(renderer, W, H);
// Bloom/DoF AUS für die Metrik (Muster m11-mond-rim-bind-probe.mjs).
post.setBloomEnabled(false);
post.setDofEnabled(false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);

const moonDir = new THREE.Vector3(...MOON_RIM_DIR_SOURCE).normalize();
const moonLight = new THREE.DirectionalLight(0xbfd0ff, 2.2);
moonLight.position.copy(moonDir).multiplyScalar(30);
scene.add(moonLight);
scene.add(new THREE.AmbientLight(0x99aabb, 0.35));

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(220, 220),
  new THREE.MeshLambertMaterial({ color: 0x3a4552 }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const props = new PropFieldGltf(0, 0);
scene.add(props.group);
await props.ready;
const status = props.status;

const rim = props.moonRim;
if (!rim) throw new Error("moonRim fehlt — Build fehlgeschlagen");
const sil = props.moonRimSil;

// Ziel-Prop: anker-nächstes GEBUNDENES Requisit (rim.box[0], Muster bind-Probe).
const bx = rim.box[0], by = rim.box[1], bz = rim.box[2];

function camPlace(azDeg, dist, tiltDeg) {
  const az = (azDeg * Math.PI) / 180, tilt = (tiltDeg * Math.PI) / 180;
  const dh = dist * Math.cos(tilt);
  camera.position.set(bx + Math.sin(az) * dh, by + Math.sin(tilt) * dist, bz - Math.cos(az) * dh);
  camera.lookAt(bx, by, bz);
  camera.updateMatrixWorld();
}
function setRims(v) {
  rim.group.visible = v;
  if (sil) sil.group.visible = v;
}
function renderFrame(pipeline) {
  renderer.info.reset();
  if (pipeline === "raw") renderer.render(scene, camera);
  else if (post) post.render(scene, camera);
  else renderer.render(scene, camera);
}
function readFrame() {
  const gl = renderer.getContext();
  const buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  return buf;
}
/**
 * Rim-an/aus-Paar bei der AKTUELLEN Kamera (update-Zustand bleibt, wie er ist).
 * pipeline "raw": Linear-Render OHNE Post-Grade — der Nacht-Grade der
 * Post-Pipeline komprimiert Intensitäts-Unterschiede (Messbefund Lauf 1:
 * coolnessMean stale vs. fresh nur −6 % trotz fade 1.0 vs. 0.30) und würde
 * die Abweichung verschlucken. Die Kennzahl misst deshalb am Raw-Output;
 * die Beauty-PNGs (Evidence/Abnahme) bleiben Post (Spiel-Look).
 */
function pair(pipeline) {
  setRims(true); renderFrame(pipeline); const on = readFrame();
  setRims(false); renderFrame(pipeline); const off = readFrame();
  setRims(true);
  return { on, off };
}
function png(buf) {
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
function sideBySide(aBuf, bBuf) {
  const c = document.createElement("canvas");
  c.width = W * 2 + 8; c.height = H + 30;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0a0e16"; ctx.fillRect(0, 0, c.width, c.height);
  const put = (buf, dx) => {
    const t = document.createElement("canvas");
    t.width = W; t.height = H;
    const tctx = t.getContext("2d");
    const img = tctx.createImageData(W, H);
    for (let p = 0; p < W * H; p++) {
      img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
      img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
    ctx.drawImage(t, dx, 30);
  };
  put(aBuf, 0); put(bBuf, W + 8);
  ctx.fillStyle = "#e8ecf4"; ctx.font = "14px monospace";
  ctx.fillText("OHNE je-Frame updateMoonRim (uCamPos veraltet: Kamera A) — Linear-Render", 10, 20);
  ctx.fillText("MIT je-Frame updateMoonRim (uCamPos frisch: Kamera B) — Linear-Render", W + 18, 20);
  return c.toDataURL("image/png");
}

const _v = new THREE.Vector3();
function toScreen(x, y, z) {
  _v.set(x, y, z).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * W, y: (1 - (_v.y * 0.5 + 0.5)) * H, z: _v.z };
}
function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}
const MOON_RIM_GAIN = 1.06; // eliteRim.ts (effektive Hull-Ausdehnung wie im Shader)

/** Rim-Metrik eines an/aus-Paars: Diff-Pixel + Fenster-Kennzahlen (Muster bind-Probe). */
function metric(off, on) {
  const n = rim.instanceCount;
  const order = [];
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const d2 = (rim.box[o] - camera.position.x) ** 2 + (rim.box[o + 1] - camera.position.y) ** 2 + (rim.box[o + 2] - camera.position.z) ** 2;
    order.push([d2, i]);
  }
  order.sort((a, b) => a[0] - b[0]);
  const inst = [];
  for (const [, i] of order) {
    if (inst.length >= 8) break;
    const o = i * 3;
    const s = toScreen(rim.box[o], rim.box[o + 1], rim.box[o + 2]);
    if (s.x < 0 || s.x >= W || s.y < 0 || s.y >= H) continue;
    inst.push({ c: [rim.box[o], rim.box[o + 1], rim.box[o + 2]], s: [rim.boxSize[o], rim.boxSize[o + 1], rim.boxSize[o + 2]] });
  }
  if (inst.length === 0) throw new Error("keine sichtbaren Rim-Instanzen im Bild");
  const centers = inst.map((b) => {
    const s = toScreen(b.c[0], b.c[1], b.c[2]);
    return { x: s.x, y: H - 1 - s.y };
  });
  const slabHulls = inst.map((b) => {
    const pts = [];
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
      const s = toScreen(
        b.c[0] + dx * b.s[0] * 0.5 * MOON_RIM_GAIN,
        b.c[1] + dy * b.s[1] * 0.5 * MOON_RIM_GAIN,
        b.c[2] + dz * b.s[2] * 0.5 * MOON_RIM_GAIN,
      );
      pts.push([s.x, s.y]);
    }
    const hull = convexHull(pts);
    let perim = 0, area2 = 0;
    for (let k = 0; k < hull.length; k++) {
      const q = hull[(k + 1) % hull.length];
      perim += Math.hypot(hull[k][0] - q[0], hull[k][1] - q[1]);
      area2 += hull[k][0] * q[1] - q[0] * hull[k][1];
    }
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { hull, perim, area: Math.abs(area2) / 2, bboxArea: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) };
  });
  const inHull = (x, y, h) => {
    let pos = false, neg = false;
    for (let k = 0; k < h.hull.length; k++) {
      const a = h.hull[k], b = h.hull[(k + 1) % h.hull.length];
      const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c > 1e-9) pos = true; else if (c < -1e-9) neg = true;
    }
    return !(pos && neg);
  };
  const bandCount = inst.map(() => 0);
  const rimPxList = [];
  let coolSum = 0, lumaSum = 0, nearWhite = 0;
  for (let p = 0; p < W * H; p++) {
    const r = on[p * 4], g = on[p * 4 + 1], b = on[p * 4 + 2];
    if (r >= 240 && g >= 240 && b >= 240) nearWhite++;
    const dr = r - off[p * 4], dg = g - off[p * 4 + 1], db = b - off[p * 4 + 2];
    if (Math.abs(dr) > 6 || Math.abs(dg) > 6 || Math.abs(db) > 6) {
      rimPxList.push(p);
      coolSum += b - r;
      lumaSum += (r + g + b) / 3;
      const px = p % W, py = (p / W) | 0, iy = H - 1 - py;
      let best = -1, bestArea = Infinity;
      for (let i = 0; i < slabHulls.length; i++) {
        if (slabHulls[i].area < bestArea && inHull(px, iy, slabHulls[i])) { bestArea = slabHulls[i].area; best = i; }
      }
      if (best >= 0) bandCount[best]++;
    }
  }
  const bwVals = slabHulls.map((h, i) => (bandCount[i] > 0 && h.perim > 0 ? bandCount[i] / h.perim : null)).filter((v) => v !== null);
  const afVals = slabHulls.map((h, i) => (bandCount[i] > 0 && h.bboxArea > 0 ? bandCount[i] / h.bboxArea : null)).filter((v) => v !== null);
  const windowEnergy = bandCount.reduce((s, v) => s + v, 0);
  return {
    rimPx: rimPxList.length,
    coolnessMean: rimPxList.length ? +(coolSum / rimPxList.length).toFixed(2) : null,
    rimLumaMean: rimPxList.length ? +(lumaSum / rimPxList.length).toFixed(2) : null,
    bandWidthMaxPx: bwVals.length ? +Math.max(...bwVals).toFixed(2) : null,
    areaFractionMax: afVals.length ? +Math.max(...afVals).toFixed(4) : null,
    windowEnergy,
    windowCount: inst.length,
    nearWhite: +(nearWhite / (W * H)).toFixed(6),
    camPos: camera.position.toArray().map((v) => +v.toFixed(2)),
    camDistToTarget: +Math.hypot(camera.position.x - bx, camera.position.y - by, camera.position.z - bz).toFixed(2),
  };
}
/** uCamPos der beiden Ebenen (Beweis stale/frisch). Sil: Uniforms im material. */
function uCamPos() {
  const read = (u) => {
    try { return u.uCamPos.value.toArray().map((v) => +v.toFixed(2)); }
    catch { return null; }
  };
  return {
    slab: read(rim.uniforms),
    sil: sil && sil.material ? read(sil.material.uniforms) : null,
  };
}

window.__anbindungProbe = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  status,
  bind: { ...props.moonRimBind, capacity: rim.capacity, sil: sil ? { ...sil.metrics } : null },
  target: [bx, by, bz].map((v) => +v.toFixed(2)),
  async run() {
    const fades = {
      slab: { near: rim.uniforms.uFadeNear.value, far: rim.uniforms.uFadeFar.value },
      sil: sil && sil.material ? { near: sil.material.uniforms.uFadeNear.value, far: sil.material.uniforms.uFadeFar.value } : null,
    };
    // A: Referenz (update je Frame — der Soll-Zustand nach K2).
    camPlace(0, 14, 40);
    props.updateMoonRim(camera);
    const camPosAfterA = uCamPos();
    const pA = pair("raw");            // Metrik: linear (Fade voll sichtbar)
    const pApost = pair("post");       // Beauty-PNG (Spiel-Look)
    const mA = metric(pA.off, pA.on);
    const pngA = png(pApost.on);
    // Bs: Kamera gedreht+entfernt, KEIN update → uCamPos bleibt A.
    camPlace(135, 60, 28);
    const pBs = pair("raw");
    const pBspost = pair("post");
    const mBs = metric(pBs.off, pBs.on);
    const camPosStaleB = uCamPos();
    const pngBs = png(pBspost.on);
    // Bf: update(cameraB) → frisch (Soll-Zustand bei Kamera B).
    props.updateMoonRim(camera);
    const camPosFreshB = uCamPos();
    const pBf = pair("raw");
    const pBfpost = pair("post");
    const mBf = metric(pBf.off, pBf.on);
    const pngBf = png(pBfpost.on);
    // Wiederholung (2. frischer Render, update je Frame → kein Drift).
    const pBf2 = pair("raw");
    const mBf2 = metric(pBf2.off, pBf2.on);
    return { fades, mA, mBs, mBf, mBf2, camPosAfterA, camPosStaleB, camPosFreshB, pngA, pngBs, pngBf, side: sideBySide(pBs.on, pBf.on) };
  },
};
`,
);

let built = false;
let server = null;
try {
  const { build } = await import("vite");
  await build({
    root: TMP,
    configFile: false,
    logLevel: "error",
    publicDir: join(REPO, "public"), // /v2/props → echte GLBs in der Probe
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
  writeFileSync(join(OUT, "m11-mond-rim-anbindung-probe.json"), JSON.stringify(result, null, 2));
  process.exit(1);
}

/* 2) Headless rendern + messen ---------------------------------------------- */

const port = 6600 + Math.floor(Math.random() * 200);
server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(TMP, "dist")], { stdio: "ignore" });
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

/** max relative Abweichung stale→fresh über die Metriken. */
function relDeviation(a, b) {
  const keys = ["rimPx", "rimLumaMean", "bandWidthMaxPx", "areaFractionMax", "windowEnergy"];
  return +Math.max(...keys.map((k) => (b[k] && Math.abs((a[k] ?? 0) - b[k]) / b[k]))).toFixed(3);
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") {
      if (m.text().includes("404")) {
        // Props-GLB-404 → dokumentierter Fallback-Pfad (bind-Lane), nur zählen.
        result.props404Console = (result.props404Console ?? 0) + 1;
      } else {
        result.errors.push(`console: ${m.text()}`);
      }
    }
  });
  await page.goto(`${base}/probe-entry.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__anbindungProbe, { timeout: 30000 });

  result.rendererString = await page.evaluate(() => window.__anbindungProbe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.propsStatus = await page.evaluate(() => {
    const s = window.__anbindungProbe.status;
    return { ready: s.ready, loaded: s.loaded, failed: s.failed, fallback: s.fallback, glbInstances: s.glbInstances, fallbackInstances: s.fallbackInstances, budgetSkipped: s.budgetSkipped };
  });
  result.moonRimBind = await page.evaluate(() => window.__anbindungProbe.bind);
  result.target = await page.evaluate(() => window.__anbindungProbe.target);

  const out = await page.evaluate(() => window.__anbindungProbe.run());
  const b64 = (d) => Buffer.from(d.replace(/^data:image\/png;base64,/, ""), "base64");
  for (const [name, data] of [["a-fresh", out.pngA], ["b-stale", out.pngBs], ["b-fresh", out.pngBf]]) {
    writeFileSync(join(OUT, `m11-mond-rim-anbindung-${name}.png`), b64(data));
  }
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, "m11-mond-rim-anbindung-stale-fresh.png"), b64(out.side));
  writeFileSync(join(SHOTS, "m11-mond-rim-anbindung-nachher.png"), b64(out.pngBf));

  result.cameras = { A: "az 0° dist 14 tilt 40° (w=1 Vollband)", B: "az 135° dist 60 tilt 28° (w≈0.30 Fade)" };
  result.fades = out.fades;
  result.camPos = {
    afterA: out.camPosAfterA,
    staleB: out.camPosStaleB,
    freshB: out.camPosFreshB,
    note: "staleB.slab == afterA.slab (uCamPos bleibt beim letzten update) vs. freshB.slab == Kamera-B-Position",
  };
  result.metrics = {
    freshA: out.mA,
    staleB: out.mBs,
    freshB: out.mBf,
    freshBRepeat: out.mBf2,
  };
  result.abweichungStale = relDeviation(out.mBs, out.mBf);
  result.wiederholung = relDeviation(out.mBf2, out.mBf);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore -------------------------------------------------------------------- */

const { freshA, staleB, freshB, freshBRepeat } = result.metrics ?? {};
if (freshA && freshB) {
  result.gates = {
    renderer: { value: result.rendererString, pass: result.rendererValid },
    rimFreshA: { value: freshA.rimPx, limit: "rimPx >= 150", pass: freshA.rimPx >= 150 },
    coolnessFreshA: { value: freshA.coolnessMean, limit: "coolnessMean >= 8", pass: freshA.coolnessMean !== null && freshA.coolnessMean >= 8 },
    abweichungStale: { value: result.abweichungStale, limit: "abweichungStale >= 0.15 (VORHER-Befund: Rim folgt Kamera nicht)", pass: result.abweichungStale >= 0.15 },
    wiederholung: { value: result.wiederholung, limit: "wiederholung <= 0.01 (update je Frame → kein Drift)", pass: result.wiederholung <= 0.01 },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "m11-mond-rim-anbindung-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, gates: result.gates, abweichungStale: result.abweichungStale, wiederholung: result.wiederholung, camPos: result.camPos, propsStatus: result.propsStatus, moonRimBind: result.moonRimBind, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);

/**
 * m11-mond-rim-probe.mjs — Lane m11-render3d-mond-rim-modul (K3).
 *
 * Probe für das Mond-Rim-Modul (createMoonRim/MoonRimLayer in
 * src/render3d/eliteRim.ts, Zielbild F7/F8 „kühle Mondkanten"): rendert eine
 * EIGENSTÄNDIGE statische Szene (3 Requisiten-Boxen + 1 Figur-Proxy auf dunklem
 * Boden, gedimmtes Mond-K.TRUE-Licht, Post-Pipeline wie main.ts) MIT und OHNE
 * Mond-Rim im selben Bild und misst die Kanten-Kontrastmetrik.
 *
 * Tore (VOR der Messung fixiert):
 * - rimPx ≥ 150            (Rim überhaupt sichtbar),
 * - coolnessMean (b−r am Rim) ≥ 8   (KANTE ist kühl-blau, nicht grau/weiß),
 * - directionalityCos ≥ 0.30        (Rim-Energie sitzt auf der MONDSEITigen
 *                                    Silhouetten-Kante — Mond von oben links),
 * - nearWhiteDelta ≤ 0.005          (kühle Kante statt weicher Auswaschung),
 * - WebGL-Renderer-String (kein SwiftShader/llvmpipe).
 *
 * Aufbau: eigener Probe-Entry (three + eliteRim + post) per VITE build, statisch
 * serviert, Chrome headless (Intel-iGPU, --use-angle=gles-egl). main.ts wird
 * NICHT angefasst. KEINE FPS-Messung (statische Szene, feste Render-Paare) →
 * ohne flock.
 * Aufruf:
 *   node scripts/m11-mond-rim-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-mond-rim-modul/mond-rim-probe.json
 *           mond-rim-before.png / mond-rim-after.png (Vollbilder, Beleg)
 *           shots/abnahme/m11-mond-rim-vorher-nachher.png (Abnahme, Side-by-Side)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-mond-rim-modul");
const OUT = join(homedir(), "games/.evidence/m11-render3d-mond-rim-modul");
const SHOTS = join(REPO, "shots/abnahme");

const result = {
  script: "scripts/m11-mond-rim-probe.mjs",
  at: new Date().toISOString(),
  scenario: "statische Szene: 3 Requisiten-Boxen (1.2×0.9×1.2 / 0.8×1.6×0.8 / 2.0×0.7×1.0) + Figur-Proxy (0.55×1.7×0.35), Mond-K.TRUE-Licht entlang MOON_DIR, Post-Pipeline wie main.ts",
  gatesFixed: {
    rimPx: "≥ 150",
    coolnessMean: "≥ 8 (b−r am Rim, 0-255)",
    directionalityCos: "≥ 0.30 (Rim-Energie auf Mondseite)",
    nearWhiteDelta: "≤ 0.005 (keine Auswaschung)",
  },
  before: null,
  after: null,
  metric: null,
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
import { createMoonRim, MOON_RIM_DIR_SOURCE } from ${JSON.stringify(join(SRC, "eliteRim.ts"))};
import { PostPipeline } from ${JSON.stringify(join(SRC, "post.ts"))};

const W = 1280, H = 720, FOV = 25, DIST = 8, TILT = (40 * Math.PI) / 180;

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
const post = new PostPipeline(renderer, W, H);
// Bloom/DoF AUS für die Metrik: Bloom verwischt die dünne Kante zu weichen
// Glow-Flächen (Verfälscht rimPx/Richtung — K1-Befund erster Lauf), DoF blurrt
// Out-of-Focus. Die Metrik misst die ROHE Modul-Kante; der Zielbild-Glow im
// Spiel kommt aus dem Post (Bloom) und ist mit dem Modul verträglich.
post.setBloomEnabled(false);
post.setDofEnabled(false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);

// Mond-K.TRUE-Licht — Helligkeit spielähnlich: die Post-Nacht-Grade (Pivot
// 0.5 linear, Kontrast 1.25) crusht alles unter ~0.1 linear auf Schwarz
// (Debug-Befund R2: erste Szene war komplett schwarz). Albedo+Licht so, dass
// die Mondseiten der Requisiten sichtbar sind und die Schattseiten dunkel
// bleiben („aus der Dunkelheit“).
const moonDir = new THREE.Vector3(...MOON_RIM_DIR_SOURCE).normalize();
const moonLight = new THREE.DirectionalLight(0xbfd0ff, 2.2);
moonLight.position.copy(moonDir).multiplyScalar(30);
scene.add(moonLight);
scene.add(new THREE.AmbientLight(0x99aabb, 0.35));

// Boden (dunkel, leicht kühltintig)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshLambertMaterial({ color: 0x3a4552 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = 0;
scene.add(ground);

// 3 Requisiten-Boxen + 1 Figur-Proxy (Achsen-Boxen = Modul-Instanzform)
const INST = [
  { c: [-2.2, 0.45, 0.0], s: [1.2, 0.9, 1.2] },   // Truhe/Kiste
  { c: [0.0, 0.8, -1.6],  s: [0.8, 1.6, 0.8] },   // Stele/Säule
  { c: [2.4, 0.35, 0.8],  s: [2.0, 0.7, 1.0] },   // Ruinen-Block
  { c: [0.9, 0.85, 1.8],  s: [0.55, 1.7, 0.35] }, // Figur-Proxy
];
for (const b of INST) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...b.s), new THREE.MeshLambertMaterial({ color: 0x9a9488 }));
  m.position.set(...b.c);
  scene.add(m);
}

// Mond-Rim-Modul (GLEICHE Instanzform — der Bindungs-Pfad von props.ts)
const rim = createMoonRim(scene);
INST.forEach((b, i) => rim.writeInstance(i, b.c[0], b.c[1], b.c[2], b.s[0], b.s[1], b.s[2]));
rim.instanceCount = INST.length;

// Spiel-Kamera-Muster (game-cam: Tilt 40°, Abstand 8 m, Fuß-Anker +0.6)
const gy = 0;
const texel = (2 * DIST * Math.tan((FOV * Math.PI) / 360)) / H;
const sx = Math.round(0 / texel) * texel;
const sz = Math.round(0 / texel) * texel;
camera.position.set(sx, gy + Math.sin(TILT) * DIST, sz - Math.cos(TILT) * DIST);
camera.lookAt(sx, gy + 0.6, sz);

function renderFrame() {
  rim.update(camera);
  renderer.info.reset();
  if (post) post.render(scene, camera); else renderer.render(scene, camera);
}
function readFrame() {
  const gl = renderer.getContext();
  const buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  return buf;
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
  c.width = W * 2; c.height = H;
  const ctx = c.getContext("2d");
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
    ctx.drawImage(t, dx, 0);
  };
  put(aBuf, 0); put(bBuf, W);
  return c.toDataURL("image/png");
}

// Projektion Welt → Screen-px (y wie Framebuffer nach unten).
const _v = new THREE.Vector3();
function toScreen(x, y, z) {
  _v.set(x, y, z).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * W, y: (1 - (_v.y * 0.5 + 0.5)) * H, z: _v.z };
}

// Kanten-Kontrastmetrik (Ziel K3): Diff-Maske, Kühlheit, Richtung.
function metric(before, after) {
  const rimPxList = [];
  let nearWhiteB = 0, nearWhiteA = 0;
  for (let p = 0; p < W * H; p++) {
    const r = after[p * 4], g = after[p * 4 + 1], b = after[p * 4 + 2];
    if (r >= 240 && g >= 240 && b >= 240) nearWhiteA++;
    const rb = before[p * 4], gb = before[p * 4 + 1], bb = before[p * 4 + 2];
    if (rb >= 240 && gb >= 240 && bb >= 240) nearWhiteB++;
    const dr = r - rb, dg = g - gb, db = b - bb;
    if (Math.abs(dr) > 6 || Math.abs(dg) > 6 || Math.abs(db) > 6) rimPxList.push(p);
  }
  let coolSum = 0, lumaDelta = 0;
  for (const p of rimPxList) {
    const r = after[p * 4], g = after[p * 4 + 1], b = after[p * 4 + 2];
    coolSum += b - r;
    lumaDelta += (0.2126 * r + 0.7152 * g + 0.0722 * b)
               - (0.2126 * before[p * 4] + 0.7152 * before[p * 4 + 1] + 0.0722 * before[p * 4 + 2]);
  }
  // Richtung: je Instanz ein Screen-Fenster (Radius = Silhouetten-rmax·0.95)
  // um das OWNES Zentrum; im Fenster wird die Diff-Energie nach der Richtung
  // zum Zentrum vs. der Screen-Mondrichtung gespalten (Fix R3: nearest-center
  // Zuordnung ließ Fremd-Rims ins Fenster laufen → falsche cos-Werte).
  const centers = INST.map((b) => {
    const s = toScreen(b.c[0], b.c[1], b.c[2]);
    // readPixels-Zeilen laufen VON UNTEN nach OBEN (FB-Raum) — Zentren/Mond-
    // richtungen werden in denselben FB-Raum gespiegelt (Fix R4: zuvor
    // gemischte Räume → y-Invertierung → falsche Richtungs-Polarität).
    return { x: s.x, y: H - 1 - s.y };
  });
  const moons = INST.map((b) => {
    const a = toScreen(b.c[0], b.c[1], b.c[2]);
    const e = toScreen(b.c[0] + moonDir.x * 5, b.c[1] + moonDir.y * 5, b.c[2] + moonDir.z * 5);
    return { x: e.x - a.x, y: -(e.y - a.y) };
  });
  const radii = INST.map((b) => {
    const ci = INST.indexOf(b);
    let rMax = 0;
    for (const dx of [-b.s[0] / 2, b.s[0] / 2]) for (const dy of [-b.s[1] / 2, b.s[1] / 2]) for (const dz of [-b.s[2] / 2, b.s[2] / 2]) {
      const s = toScreen(b.c[0] + dx, b.c[1] + dy, b.c[2] + dz);
      rMax = Math.max(rMax, Math.hypot(s.x - centers[ci].x, (H - 1 - s.y) - centers[ci].y));
    }
    // 1.12: das Band liegt knapp AUSSERHALB der Silhouette (rmax) — Fenster
    // muss den Band-Saum einschließen.
    return rMax * 1.12;
  });
  const per = INST.map(() => ({ moon: 0, anti: 0 }));
  let outside = 0;
  for (const p of rimPxList) {
    const px = p % W, py = (p / W) | 0;
    let hit = -1;
    for (let i = 0; i < INST.length; i++) {
      if (Math.hypot(px - centers[i].x, py - centers[i].y) <= radii[i]) { hit = i; break; }
    }
    if (hit < 0) { outside++; continue; }
    const vx = px - centers[hit].x, vy = py - centers[hit].y;
    const m = moons[hit];
    const ml = Math.hypot(m.x, m.y) || 1;
    const cos = (vx * m.x + vy * m.y) / (ml * (Math.hypot(vx, vy) || 1));
    if (cos > 0) per[hit].moon++; else per[hit].anti++;
  }
  const withN = per.filter((x) => x.moon + x.anti > 0);
  const moonTotal = withN.reduce((s, x) => s + x.moon, 0);
  const antiTotal = withN.reduce((s, x) => s + x.anti, 0);
  const winTotal = moonTotal + antiTotal;
  return {
    rimPx: rimPxList.length,
    coolnessMean: rimPxList.length ? +(coolSum / rimPxList.length).toFixed(2) : null,
    lumaDeltaMean: rimPxList.length ? +(lumaDelta / rimPxList.length).toFixed(2) : null,
    // Richtungsbelegung: Anteil der Rim-Energie in Instanz-Fenstern auf der
    // MONDSEITigen Hälfte (0.5 = ungerichtet, >0.5 = mondseitig).
    directionalityCos: winTotal ? +((moonTotal - antiTotal) / winTotal).toFixed(3) : null,
    moonSideFrac: winTotal ? +(moonTotal / winTotal).toFixed(3) : null,
    perInstance: per.map((x, i) => ({ i, moon: x.moon, anti: x.anti })),
    outside,
    nearWhite: { before: +(nearWhiteB / (W * H)).toFixed(6), after: +(nearWhiteA / (W * H)).toFixed(6) },
  };
}

window.__rimProbe = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  run() {
    rim.group.visible = false;
    renderFrame();
    const before = readFrame();
    const beforePng = png(before);
    rim.group.visible = true;
    renderFrame();
    const after = readFrame();
    const afterPng = png(after);
    const m = metric(before, after);
    // DEBUG R1: Wo liegen Boxen (BEFORE-Luminanz) und Glow (Diff)? 16x9-Raster
    // + projizierte Zentren/Radien aus der EIGENEN Probe-Projektion.
    const centers = INST.map((b) => toScreen(b.c[0], b.c[1], b.c[2]));
    const dbg = { centers: centers.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y) })), grid: [] };
    // DEBUG R2: Rendert die Szene ÜBERHAUPT (Ground/Boxen)? renderer.info nach
    // dem Before-Frame (Rim unsichtbar → nur Ground+4 Boxen erwartet) + rote
    // Basic-Material-Box (lichtunabhängig) + Pixel-Proben.
    dbg.info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    dbg.probes = [
      [5, 5], [640, 360], [1103, 385], [640, 567], [177, 307], [476, 128],
    ].map(([x, y]) => { const p = (y * W + x) * 4; return [before[p], before[p + 1], before[p + 2]]; });
    for (let gy2 = 0; gy2 < 9; gy2++) {
      const row = [];
      for (let gx = 0; gx < 16; gx++) {
        let dN = 0, luma = 0, n2 = 0;
        for (let y = gy2 * 80; y < gy2 * 80 + 80; y += 4) for (let x = gx * 80; x < gx * 80 + 80; x += 4) {
          const p = (y * W + x) * 4;
          const dr = after[p] - before[p], dg = after[p + 1] - before[p + 1], db2 = after[p + 2] - before[p + 2];
          if (Math.abs(dr) > 6 || Math.abs(dg) > 6 || Math.abs(db2) > 6) dN++;
          luma += 0.2126 * before[p] + 0.7152 * before[p + 1] + 0.0722 * before[p + 2];
          n2++;
        }
        row.push([dN, Math.round(luma / n2)]);
      }
      dbg.grid.push(row);
    }
    return { m, dbg, beforePng, afterPng, side: sideBySide(before, after) };
  },
};
`,
);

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
  writeFileSync(join(OUT, "mond-rim-probe.json"), JSON.stringify(result, null, 2));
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
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });
  await page.goto(`${base}/probe-entry.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__rimProbe, { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__rimProbe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  const out = await page.evaluate(() => window.__rimProbe.run());
  const b64 = (d) => Buffer.from(d.replace(/^data:image\/png;base64,/, ""), "base64");
  writeFileSync(join(OUT, "mond-rim-before.png"), b64(out.beforePng));
  writeFileSync(join(OUT, "mond-rim-after.png"), b64(out.afterPng));
  result.before = { shot: join(OUT, "mond-rim-before.png") };
  result.after = { shot: join(OUT, "mond-rim-after.png") };
  result.metric = out.m;
  result.debug = out.dbg;

  // Abnahme-Shot (Side-by-Side vorher|nachher) — NUR dieser geht nach git.
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, "m11-mond-rim-vorher-nachher.png"), b64(out.side));
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore -------------------------------------------------------------------- */

const m = result.metric;
if (m) {
  const nwDelta = +(m.nearWhite.after - m.nearWhite.before).toFixed(6);
  result.gates = {
    rimPx: { value: m.rimPx, limit: "≥ 150", pass: m.rimPx >= 150 },
    coolnessMean: { value: m.coolnessMean, limit: "≥ 8", pass: m.coolnessMean !== null && m.coolnessMean >= 8 },
    directionalityCos: { value: m.directionalityCos, limit: "≥ 0.30", pass: m.directionalityCos !== null && m.directionalityCos >= 0.3 },
    nearWhiteDelta: { value: nwDelta, limit: "≤ 0.005", pass: nwDelta <= 0.005 },
    renderer: { value: result.rendererString, pass: result.rendererValid },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "mond-rim-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

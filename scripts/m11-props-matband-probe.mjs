/**
 * m11-props-matband-probe.mjs — Lane m11-render3d-props-matband (K1/K3).
 *
 * Misst das Luma-Profil der Prop-/Detail-Material-Reaktion über die Distanz
 * von der Laterne (Bänder 0–2 / 2–4 / 4–6 / 6–12 m) an echten Requisiten-
 * Ankern (sceneInfo().propSamples) im echten Game-Frame — Vorher (12-m-Radius)
 * vs. Nachher (Zielband ~5–6 m, quadratischer Abfall).
 *
 * Methode:
 *  - Echter Entry render3d/index.html?res=host&sim=bind, 1280×720, Kamera
 *    "game" (Spielernah) + "ground" (Welt-Referenz). Pose auf den Prop-Feld-
 *    Anker fixiert (sight.setPose) → Laterne steht still (kein Drift).
 *  - Distanz je Anker: 3D-Abstand Anker-Grundposition → Laterne
 *    (Spieler-Position, y = LANTERN_HEIGHT 1,7 m), Ankerhöhe via
 *    fieldProbe().h. Kamera-Projektion in-page nachgebildet (CAM_SETUP game:
 *    dist 14, tilt 50°, fov 25, lift 0,6 + Texelraster) → Screen-Patch 9×9 px
 *    je Anker, Mittel-Luma + R−B (Wärme).
 *  - warm % (Korridor 3–8 %, Kriterium wie boden-licht-Kreis-Scan):
 *    Anteil Pixel mit Luma ≥ 40 % (102) UND R > B im Gesamt-Frame.
 *  - p95 JS-Frame-Zeit (300 rAF-Deltas, Game-Kamera) — Zeit-Messung →
 *    MIT flock starten:
 *      flock /home/ai/games/.lf-perf.lock node scripts/m11-props-matband-probe.mjs --tag vorher
 *
 * Kein Deliverable: JSON/Shots nach ~/games/.evidence/m11-render3d-props-matband/
 * (--abnahme kopiert die Shots zusätzlich nach shots/abnahme/).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-props-matband")));
const SHOTS = resolve(arg("shots", resolve(OUT, "shots")));
const ABNAHME = hasFlag("abnahme");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// Zielbänder (Briefing K3, verbindlich vor der Nachher-Messung eingefroren):
//  0–6 m: warm (Reaktion im Laternenkreis), 6–12 m: zurück auf Mond-Niveau
//  (= Luma-Delta zum Vorher dort ≤ ±10 % relativ), warm % im game-Frame 3–8 %.
const BANDS = [[0, 2], [2, 4], [4, 6], [6, 12]];
const LANTERN_HEIGHT = 1.7; // lights.ts LANTERN_HEIGHT (nur gelesen, nicht geändert)
const WARM_LUMA_MIN = 102; // 40 % von 255 (Kriterium boden-licht-Kreis-Scan)
const WARM_RB_MIN = 0; // R > B
const WARM_PCT_CORRIDOR = [3, 8];

// ---------- reine JS-PNG-Dekodierung (wie m11-boden-licht-probe.mjs) --------
function readPng(path) {
  const d = readFileSync(path);
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error(`kein PNG: ${path}`);
  let pos = 8;
  let w = 0, h = 0, ct = 0;
  let idat = Buffer.alloc(0);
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
  if (!ch || ch < 3) throw new Error(`PNG-Format nicht unterstützt (colortype ${ct})`);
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
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const r1 = (v) => Math.round(v * 100) / 100;

/** Patch-Statistik an einem Screen-Punkt: (a) Flächen-Mittel (Terrain-Mix),
 *  (b) Detail-Statistik: hellste 4 Pixel (die reagierenden Detail-Sprites —
 *  Messung v2, nachdem v1 gezeigt hat, dass der Flächen-Mix die Reaktion
 *  verwässert: Terrain ist ungepatcht und dominiert die Bänder). */
function patchMean(img, cx, cy, half = 4) {
  const lumas = [];
  let ls = 0, rs = 0, bs = 0, n = 0;
  for (let y = cy - half; y <= cy + half; y++) {
    for (let x = cx - half; x <= cx + half; x++) {
      if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
      const i = (y * img.w + x) * img.ch;
      const L = luma(img.px[i], img.px[i + 1], img.px[i + 2]);
      lumas.push({ L, r: img.px[i], b: img.px[i + 2] });
      ls += L;
      rs += img.px[i];
      bs += img.px[i + 2];
      n++;
    }
  }
  if (!n) return null;
  lumas.sort((a, b) => b.L - a.L);
  const top = lumas.slice(0, 4);
  const topL = top.reduce((s, p) => s + p.L, 0) / top.length;
  const topRb = top.reduce((s, p) => s + (p.r - p.b), 0) / top.length;
  return { luma: r1(ls / n), rb: r1((rs - bs) / n), top4Luma: r1(topL), top4Rb: r1(topRb), n };
}

/** warm % im Gesamt-Frame: Luma ≥ 40 % UND R > B (Sampling-Raster 2 px). */
function warmPct(img) {
  let warm = 0, n = 0;
  for (let y = 0; y < img.h; y += 2) {
    for (let x = 0; x < img.w; x += 2) {
      const i = (y * img.w + x) * img.ch;
      const L = luma(img.px[i], img.px[i + 1], img.px[i + 2]);
      if (L >= WARM_LUMA_MIN && img.px[i] - img.px[i + 2] > WARM_RB_MIN) warm++;
      n++;
    }
  }
  return { warmPct: Math.round((warm / n) * 10000) / 100, samples: n };
}

function frameMean(img) {
  let ls = 0, n = 0;
  for (let y = 0; y < img.h; y += 2) {
    for (let x = 0; x < img.w; x += 2) {
      const i = (y * img.w + x) * img.ch;
      ls += luma(img.px[i], img.px[i + 1], img.px[i + 2]);
      n++;
    }
  }
  return r1(ls / n);
}

const result = {
  script: "scripts/m11-props-matband-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  dist: DIST,
  resolution: `${VW}x${VH}`,
  metricVersion: 3,
  bands: BANDS,
  lanternHeight: LANTERN_HEIGHT,
  shots: {},
  frameMetrics: {},
  anchors: [],
  bandProfile: {},
  frameP95ms: null,
  rendererString: null,
  rendererValid: false,
  statusText: null,
  propSamples: 0,
  errors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const port = 5700 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) return; } catch { /* bereit? */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

// In-page: Kamera (game) nachbilden + Anker projizieren. Liest nur __lf3d
// (lowRes, probePos, fieldProbe, sceneInfo) — keine Renderer-Änderung.
const GEO_FN = () => {
  const L = window.__lf3d;
    const p = L.probePos();
    const g = L.fieldProbe(p.x, p.z);
    const setup = { dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 }; // CAM_SETUP.game (main.ts)
    const lh = L.lowRes.h;
    const texel = (2 * setup.dist * Math.tan((setup.fov * Math.PI) / 360)) / lh;
    const sx = Math.round(p.x / texel) * texel;
    const sz = Math.round(p.z / texel) * texel;
    const tilt = (setup.tiltDeg * Math.PI) / 180;
    const eye = [sx, g.h + Math.sin(tilt) * setup.dist, sz - Math.cos(tilt) * setup.dist];
    const target = [sx, g.h + setup.lift, sz];
    const fov = (setup.fov * Math.PI) / 180;
    const info = L.sceneInfo();
    const LH_ = 1.7; // lights.ts LANTERN_HEIGHT (nur gelesen)
    const VW_ = 1280, VH_ = 720;
    // lookAt-Basis + Projektion (einmalig, von Anker- und Ring-Projektion genutzt)
    const f = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const fl = Math.hypot(...f); f.forEach((_, i) => (f[i] /= fl));
    const r = [-f[2], 0, f[0]];
    const rl = Math.hypot(...r); r.forEach((_, i) => (r[i] /= rl));
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const project = (px, py, pz) => {
      const dv = [px - eye[0], py - eye[1], pz - eye[2]];
      const cz = dv[0] * f[0] + dv[1] * f[1] + dv[2] * f[2];
      if (cz <= 0) return null;
      const cx = dv[0] * r[0] + dv[1] * r[1] + dv[2] * r[2];
      const cy = dv[0] * u[0] + dv[1] * u[1] + dv[2] * u[2];
      const t = Math.tan(fov / 2);
      const ndcX = cx / cz / (t * (VW_ / VH_));
      const ndcY = cy / cz / t;
      return { x: Math.round((ndcX * 0.5 + 0.5) * VW_), y: Math.round((1 - (ndcY * 0.5 + 0.5)) * VH_) };
    };
    const anchors = (info.propSamples ?? []).map((s) => {
      const h = L.fieldProbe(s.x, s.z).h;
      const d = Math.hypot(s.x - p.x, h - LH_, s.z - p.z);
      return { name: s.name, x: s.x, z: s.z, h: Math.round(h * 100) / 100, distM: Math.round(d * 100) / 100,
        screen: project(s.x, h, s.z) };
    });
    // Ring-Scan um die Laterne (Boden-Detail-Materialien sind dicht gestreut;
    // Prop-Samples allein sind zu spärlich für alle Bänder): je Distanz 24
    // Azimute auf dem Boden, projiziert + Distanz (3D, wie der Shader sieht).
    const RING_D = [1, 3, 5, 8];
    const ring = [];
    for (const rd of RING_D) {
      for (let a = 0; a < 24; a++) {
        const th = (a / 24) * 2 * Math.PI;
        const x = p.x + rd * Math.sin(th);
        const z = p.z + rd * Math.cos(th);
        const h = L.fieldProbe(x, z).h;
        const d3d = Math.hypot(x - p.x, h - LH_, z - p.z);
        ring.push({ d: rd, dist3d: Math.round(d3d * 100) / 100, screen: project(x, h, z) });
      }
    }
    // Fernbänder: Game-Kamera sieht nur den Vorwärtsbogen (~0–9 m vor dem
    // Spieler) — dichte Azimute im Vorwärtsbogen für 6–12 m.
    for (const rd of [6.5, 8, 9.5]) {
      for (let a = 0; a < 20; a++) {
        const th = (-0.7 + (a / 19) * 1.4); // ±40° um Blickrichtung +z
        const x = p.x + rd * Math.sin(th);
        const z = p.z + rd * Math.cos(th);
        const h = L.fieldProbe(x, z).h;
        const d3d = Math.hypot(x - p.x, h - LH_, z - p.z);
        ring.push({ d: rd, dist3d: Math.round(d3d * 100) / 100, screen: project(x, h, z) });
      }
    }
    return { player: p, groundH: Math.round(g.h * 100) / 100, eye: eye.map((v) => Math.round(v * 100) / 100),
      lantern: [Math.round(p.x * 100) / 100, LH_, Math.round(p.z * 100) / 100], anchors, ring };
  };

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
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
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await page.evaluate(async () => { await window.__lf3d.propsReady; });

  // Pose auf den Prop-Feld-Anker fixieren → Laterne steht exakt still.
  await page.evaluate(() => {
    const a = window.__lf3d.anchor;
    window.__lf3d.sight.setPose(a.x, a.z);
    window.__lf3d.sight.setCamera("game");
  });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(name, file) {
    await settle();
    const p = resolve(SHOTS, file);
    await page.screenshot({ path: p });
    result.shots[name] = p;
    return p;
  }

  /** Messung v3: N Frames je Tag (Flacker-Periode 7 Hz ≈ 143 ms avgieren —
   *  Einzelrahmen werden vom ±16 %-Flackern dominiert). Kamera statisch →
   *  identische Projektion je Frame. */
  async function shootFrames(file, frames = 16) {
    const paths = [];
    for (let k = 0; k < frames; k++) {
      await settle(6);
      const p = resolve(SHOTS, file.replace(/\.png$/, `-${String(k).padStart(2, "0")}.png`));
      await page.screenshot({ path: p });
      paths.push(p);
    }
    result.shots.game = file;
    return paths;
  }

  const gameFrames = await shootFrames(`m11-props-matband-${TAG}-game.png`);
  await page.evaluate(() => { window.__lf3d.sight.setCamera("ground"); });
  const groundShot = await shoot("ground", `m11-props-matband-${TAG}-ground.png`);
  await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });

  // Geometrie + Anker-Projektion (nach den Shots, gleicher Fix-Zustand).
  const geo = await page.evaluate(GEO_FN);
  result.geo = geo;
  result.propSamples = geo.anchors.length;

  // p95 JS-Frame-Zeit (300 rAF-Deltas, Game-Kamera) — Zeit-Messung.
  await settle(60);
  result.frameP95ms = await page.evaluate(() => new Promise((res) => {
    const deltas = [];
    let last = performance.now();
    let n = 0;
    function tick(now) {
      deltas.push(now - last);
      last = now;
      if (++n < 300) requestAnimationFrame(tick);
      else {
        deltas.sort((a, b) => a - b);
        res({ p95: Math.round(deltas[Math.min(deltas.length - 1, Math.floor(deltas.length * 0.95))] * 100) / 100,
          mean: Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length * 100) / 100, samples: deltas.length });
      }
    }
    requestAnimationFrame(tick);
  }));

  result.statusText = await page.evaluate(() => document.getElementById("lf3d-status")?.textContent ?? null);
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Frame-Metriken (node, aus den PNGs).
  const gameImgs = gameFrames.map((f) => readPng(f));
  const groundImg = readPng(groundShot);
  result.frameMetrics.game = { ...warmPct(gameImgs.at(-1)), lumaMean: frameMean(gameImgs.at(-1)) };
  result.frameMetrics.ground = { ...warmPct(groundImg), lumaMean: frameMean(groundImg) };

  // Luma-Profil je Distanzband: (a) Ring-Scan (Boden + Details, dicht), 5×5-
  // Patches, nur auf-screen; (b) Prop-Anker-Patches (9×9), wo sichtbar.
  // v3: Patch-Statistik über ALLE Frames gemittelt (Flacker-Unterdrückung).
  const patchAt = (img, s, half) => {
    if (!s.screen) return null;
    if (s.screen.x < half || s.screen.y < half || s.screen.x >= img.w - half || s.screen.y >= img.h - half) return null;
    return patchMean(img, s.screen.x, s.screen.y, half);
  };
  const avgPatches = (pts, half, imgs) => pts.map((rp) => {
    const stats = imgs.map((img) => patchAt(img, rp, half)).filter(Boolean);
    if (!stats.length) return null;
    const mean = (k) => r1(stats.reduce((s, st) => s + st[k], 0) / stats.length);
    return { ...rp, patch: { luma: mean("luma"), rb: mean("rb"), top4Luma: mean("top4Luma"), top4Rb: mean("top4Rb"), n: stats.length } };
  }).filter(Boolean);
  const ringPts = avgPatches(geo.ring ?? [], 2, gameImgs);
  result.ring = ringPts;
  const ringByD = {};
  for (const rp of ringPts) (ringByD[rp.d] = ringByD[rp.d] ?? []).push(rp);
  result.ringProfile = Object.entries(ringByD).map(([d, pts]) => ({
    dM: Number(d),
    pts: pts.length,
    lumaMean: r1(pts.reduce((s, rp) => s + rp.patch.luma, 0) / pts.length),
    rbMean: r1(pts.reduce((s, rp) => s + rp.patch.rb, 0) / pts.length),
    dist3dRange: [Math.min(...pts.map((p) => p.dist3d)), Math.max(...pts.map((p) => p.dist3d))],
  }));
  const perAnchor = avgPatches(geo.anchors, 4, gameImgs);
  result.anchors = perAnchor;
  // Band-Profil (K1/K3): Punkte (Ring + Anker) nach 3D-Distanz zur Laterne.
  const bandPts = [
    ...ringPts.map((rp) => ({ distM: rp.dist3d, luma: rp.patch.luma, rb: rp.patch.rb, top4Luma: rp.patch.top4Luma, top4Rb: rp.patch.top4Rb, src: `ring${rp.d}` })),
    ...perAnchor.map((a) => ({ distM: a.distM, luma: a.patch.luma, rb: a.patch.rb, top4Luma: a.patch.top4Luma, top4Rb: a.patch.top4Rb, src: `prop:${a.name}` })),
  ];
  for (const [lo, hi] of BANDS) {
    const inBand = bandPts.filter((a) => a.distM >= lo && a.distM < hi);
    const key = `${lo}-${hi}m`;
    result.bandProfile[key] = {
      points: inBand.length,
      // (a) Flächen-Mix (Terrain dominiert — Regressions-Wächter):
      lumaMean: inBand.length ? r1(inBand.reduce((s, a) => s + a.luma, 0) / inBand.length) : null,
      rbMean: inBand.length ? r1(inBand.reduce((s, a) => s + a.rb, 0) / inBand.length) : null,
      // (b) Detail-Statistik (hellste 4 Pixel je Patch — die gepatchten
      // Detail-Sprites; primäre Messgröße der Material-Reaktion):
      detailLuma: inBand.length ? r1(inBand.reduce((s, a) => s + a.top4Luma, 0) / inBand.length) : null,
      detailRb: inBand.length ? r1(inBand.reduce((s, a) => s + a.top4Rb, 0) / inBand.length) : null,
      ringPts: inBand.filter((a) => a.src.startsWith("ring")).length,
      propAnchors: inBand.filter((a) => a.src.startsWith("prop")).length,
    };
  }

  const w = result.frameMetrics.game.warmPct;
  result.warmCorridor = { corridor: WARM_PCT_CORRIDOR, warmPct: w, pass: w >= WARM_PCT_CORRIDOR[0] && w <= WARM_PCT_CORRIDOR[1] };
  result.pass = result.errors.length === 0 && result.rendererValid
    && ringPts.length > 0 && Object.values(result.bandProfile).some((b) => b.points > 0);

  if (ABNAHME) {
    mkdirSync("shots/abnahme", { recursive: true });
    for (const f of [gameShot, groundShot]) {
      copyFileSync(f, resolve("shots/abnahme", f.split("/").pop()));
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

writeFileSync(resolve(OUT, `props-matband-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass, tag: TAG, bandProfile: result.bandProfile,
  warm: result.frameMetrics.game, frameP95ms: result.frameP95ms,
  rendererString: result.rendererString, errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

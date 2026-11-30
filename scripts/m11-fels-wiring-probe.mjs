/**
 * scripts/m11-fels-wiring-probe.mjs — Lane m11-render3d-fels-wiring.
 *
 * Mess-/Beleg-Probe für die Felsmauer/Klippe (Dom 2026-11-30T00:00Z
 * „Kartenrand: Felsoberfläche statt grauer Quader", Punkte 1b–5) auf der
 * ECHTEN Dev-Page (render3d/index.html?res=host&mock=1&probe=1) — Muster:
 * scripts/m11-kulisse-kante-sued-probe.mjs (Kamera-Replik in Node exakt nach
 * main.ts CAM_SETUP.game; main.ts wird NICHT angefasst).
 *
 * Sichten (Spiel-Kamera):
 *   fels-nord / fels-ost / fels-west — Wand-Messpunkte + Wand-Rechteck
 *   (Struktur-Metrik colStd: Textur macht Variabilität, der graue Quader nicht)
 *   fels-sued — Südklippe (faceFoot/faceUpper/lip wie kulisse-kante-sued) + Face-Rechteck
 *
 * KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-fels-wiring-probe.mjs --tag=vorher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-fels-wiring/<tag>-probe.json
 *           …/<tag>-<view>.png
 * Abnahme-Shots (nur die) später zusätzlich nach shots/abnahme/ (git).
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  for (let i = 0; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === `--${name}`) return process.argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "vorher");
const DBG = arg("dbg", ""); // Diagnose: nowater|noterrain|nodetails (main.ts)
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-fels-wiring")),
);
const VW = 1280;
const VH = 720;
const ASPECT = VW / VH;

/** CAM_SETUP.game (main.ts, nur gelesen): dist 25 / tilt 50 / fov 25 / lift 0.6. */
const GAME = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 };

/**
 * Sichten + Weltpunkte. Felsmauer: Innenfläche bei N z=128, O x=128, W x=0
 * (Krone 3,2–5,5 m je 2-m-Segment). Südklippe: Steilface z=0 (y −6,5…0,6).
 * Messpunkte/Rects dokumentieren Ist und Nachher mit DEMSELBen Definitionen.
 */
/** Wand-Ebenen: N z=127.9 (verläuft entlang x), O x=127.9, W x=0.1, S-Klippe z=0. */
const VIEWS = [
  {
    name: "fels-nord",
    pose: [64, 124],
    points: [
      ["wallFoot", 64, 0.25, 127.9],
      ["wallMid", 64, 1.2, 127.9],
      ["crownLower", 64, 2.6, 127.9],
      ["crownTop", 64, 3.1, 127.9],
    ],
    lines: [{ name: "wallProfile", x: 64, z: 127.9, y0: 0.1, y1: 3.0, n: 12 }],
    // y-Offsets RELATIV zum max. Boden am Wandstreifen (fieldProbe-Scan unten):
    // wallRect y ∈ [hMax+0.5, 3.0], footRect y ∈ [hMax+0.1, hMax+0.45],
    // crownRect je Segment [h−0.7, h−0.1] (Kronenband = oberste 0.75 m).
    rects: [
      { name: "wallRect", at: 127.9, plane: "z", a0: 60, a1: 68, cols: 9, rows: 6 },
      { name: "footRect", at: 127.9, plane: "z", a0: 60, a1: 68, cols: 9, rows: 3 },
      { name: "crownRect", special: "crown", at: 127.9, plane: "z", a0: 60, a1: 68, cols: 9 },
    ],
  },
  {
    name: "fels-ost",
    pose: [125.5, 64],
    points: [
      ["wallFoot", 127.9, 0.25, 64],
      ["wallMid", 127.9, 1.2, 64],
      ["crownLower", 127.9, 2.6, 64],
      ["crownTop", 127.9, 3.1, 64],
    ],
    lines: [{ name: "wallProfile", x: 127.9, z: 64, y0: 0.1, y1: 3.0, n: 12 }],
    rects: [
      { name: "wallRect", at: 127.9, plane: "x", a0: 60, a1: 68, cols: 9, rows: 6 },
      { name: "footRect", at: 127.9, plane: "x", a0: 60, a1: 68, cols: 9, rows: 3 },
      { name: "crownRect", special: "crown", at: 127.9, plane: "x", a0: 60, a1: 68, cols: 9 },
    ],
  },
  {
    name: "fels-west",
    pose: [2.5, 64],
    points: [
      ["wallFoot", 0.1, 0.25, 64],
      ["wallMid", 0.1, 1.2, 64],
      ["crownLower", 0.1, 2.6, 64],
      ["crownTop", 0.1, 3.1, 64],
    ],
    lines: [{ name: "wallProfile", x: 0.1, z: 64, y0: 0.1, y1: 3.0, n: 12 }],
    rects: [
      { name: "wallRect", at: 0.1, plane: "x", a0: 60, a1: 68, cols: 9, rows: 6 },
      { name: "footRect", at: 0.1, plane: "x", a0: 60, a1: 68, cols: 9, rows: 3 },
      { name: "crownRect", special: "crown", at: 0.1, plane: "x", a0: 60, a1: 68, cols: 9 },
    ],
  },
  {
    name: "fels-sued",
    pose: [64, 2.0],
    points: [
      ["faceFoot", 64, -5.8, 0],
      ["faceUpper", 64, 0.1, 0],
      ["lip", 64, 0.5, 0],
    ],
    lines: [{ name: "wallProfile", x: 64, z: 0, y0: -5.5, y1: 0.4, n: 12 }],
    rects: [
      // Südklippe: absolute y (Face von −6.5 bis 0.6, groundY der Pose = −1.56
      // betrifft die Klippe nicht)
      { name: "faceRect", at: 0, plane: "z", a0: 60, a1: 68, y0: -5.5, y1: 0.3, cols: 9, rows: 8, absY: true },
    ],
  },
];

const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const round2 = (x) => Math.round(x * 1000) / 1000;

const result = {
  script: "scripts/m11-fels-wiring-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `Fels-Wiring (tag=${TAG})`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  views: {},
  shots: [],
  pass: false,
};

if (!existsSync("src/render3d/worldfield.ts")) {
  console.error("FEHLER: src/render3d/worldfield.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Pinhole-Projektion (Kamera-Replik, kein three in Node nötig) ------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Kamerabasis wie THREE.Matrix4.lookAt: z = eye−target, x = up×z, y = z×x. */
function camBasis(eye, target) {
  const back = norm(sub(eye, target));
  const right = norm(cross([0, 1, 0], back));
  const upv = norm(cross(back, right));
  return { fwd: norm(sub(target, eye)), right, upv };
}

/** NDC→Screen für Weltpunkt; null wenn hinter der Kamera/außerhalb. */
function project(p, eye, basis, fovDeg) {
  const rel = sub(p, eye);
  const cz = dot(rel, basis.fwd);
  if (cz <= 0.1) return null;
  const tanF = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const ndcX = dot(rel, basis.right) / (cz * tanF * ASPECT);
  const ndcY = dot(rel, basis.upv) / (cz * tanF);
  if (ndcX < -1.02 || ndcX > 1.02 || ndcY < -1.02 || ndcY > 1.02) return null;
  return { sx: Math.round(((ndcX + 1) / 2) * VW), sy: Math.round((1 - (ndcY + 1) / 2) * VH) };
}

/** Game-Kamera exakt nach main.ts: Texel-Snap + heightNearest. */
function gameCam(pose, groundY, lowResH) {
  const tilt = (GAME.tiltDeg * Math.PI) / 180;
  const texel = (2 * GAME.dist * Math.tan(((GAME.fov / 2) * Math.PI) / 180)) / lowResH;
  const sx = Math.round(pose[0] / texel) * texel;
  const sz = Math.round(pose[1] / texel) * texel;
  const eye = [sx, groundY + Math.sin(tilt) * GAME.dist, sz - Math.cos(tilt) * GAME.dist];
  const target = [sx, groundY + GAME.lift, sz];
  return { eye, target, fov: GAME.fov };
}

// ---- Kronenhöhe (1:1-Replikation der EXPORTEN worldfield-Funktionen) --------
// barrierTopM/hashR sind exportiert; hier doppelt (Node kann TS-Module mit
// three-Kette nicht laden). Test-Pins worldfield; Drift-Risiko dokumentiert.
const BARRIER_SEG_M = 2;
const BARRIER_CROWN_M = 2.6;
const BARRIER_FACE_M = 128;
const BARRIER_H_MIN_M = 3.2;
const BARRIER_H_MAX_M = 5.5;
function hashR(x, y, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function barrierTopM(seg, salt) {
  const t = hashR(seg, salt, 1234 ^ 0xba12a);
  return BARRIER_H_MIN_M + (BARRIER_H_MAX_M - BARRIER_H_MIN_M) * t;
}
/** Kronenband [h−0.7, h−0.1] für Wandposition a (salt je Wand wie buildBarrierGeometry). */
function crownBandAt(a, salt) {
  const segs = Math.ceil(BARRIER_FACE_M / BARRIER_SEG_M);
  const seg = Math.min(segs - 1, Math.max(0, Math.floor((a + BARRIER_CROWN_M) / ((BARRIER_FACE_M + 2 * BARRIER_CROWN_M) / segs))));
  const h = barrierTopM(seg, salt);
  return [h - 0.7, h - 0.1];
}
/** Salts wie in buildBarrierGeometry: N 0x11e1, O 0x22e2, W 0x33e3. */
const WALL_SALT = { "fels-nord": 0x11e1, "fels-ost": 0x22e2, "fels-west": 0x33e3 };

// ---------- Dev-Page über Vite-Middleware + statischer HTTP-Host --------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const DEV_PAGE = "/src/render3d/index.html";
const server = http.createServer((req, res) => {
  viteServer.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end();
  });
});

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const base = `http://127.0.0.1:${server.address().port}`;

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  // K2b: Wandtextur (/v2/textures/fels-wandtextur.png) explizit aus dem Repo
  // servieren — der Probe-Vite-Server bettet public/ nicht garantiert ein.
  const repoRoot = resolve(import.meta.dirname, "..");
  await ctx.route("**/v2/textures/*.png", async (route) => {
    const name = route.request().url().split("/").pop();
    const p = resolve(repoRoot, "public/v2/textures", name);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "image/png", body: (await import("node:fs")).readFileSync(p) });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}${DEV_PAGE}?res=host&mock=1&probe=1${DBG ? `&dbg=${DBG}` : ""}`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d && window.__lf3d.sight), { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3d.rendererString !== "unknown", { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  // K2b: TextureLoader ist async — Wandtextur aktiv abwarten (Ladefehler würde
  // als console-error in result.errors landen und pass=false setzen).
  await page.waitForTimeout(1200);

  const lowResH = await page.evaluate(() => window.__lf3d.lowRes.h);

  for (const view of VIEWS) {
    await page.evaluate(([cam, pose]) => {
      window.__lf3d.sight.setCamera(cam);
      window.__lf3d.sight.setPose(pose[0], pose[1]);
    }, ["game", view.pose]);
    await page.waitForTimeout(700); // Frames für Kamera/Sim-Update

    const groundY = await page.evaluate(([x, z]) => window.__lf3d.fieldProbe(x, z).h, view.pose);
    const cam = gameCam(view.pose, groundY, lowResH);
    const basis = camBasis(cam.eye, cam.target);

    // Max. Bodenhöhe entlang des gemessenen Wandstreifen — K2-Restpunkt 1:
    // Scan AN DER WANDEBENE (±0,1 statt 1,1 m innen); die Terrainkante verdeckt
    // sonst das Fuß-Band an O (footRect liegt über der Verdeckungskante).
    let hMax = null;
    if (view.name !== "fels-sued") {
      const r0 = view.rects[0];
      const scanPts = [];
      for (let i = 0; i < 9; i++) {
        const a = r0.a0 + ((r0.a1 - r0.a0) * i) / 8;
        scanPts.push(r0.plane === "x" ? [r0.at + (view.name === "fels-west" ? 0.1 : -0.1), a] : [a, r0.at - 0.1]);
      }
      hMax = await page.evaluate(
        (pts) => Math.max(...pts.map((p) => window.__lf3d.fieldProbe(p[0], p[1]).h)),
        scanPts,
      );
    }

    const req = { points: [], rects: [], lines: [] };
    const drop = [];
    for (const [name, x, y, z] of view.points ?? []) {
      const s = project([x, y, z], cam.eye, basis, cam.fov);
      if (!s) { drop.push(name); continue; }
      req.points.push({ name, sx: s.sx, sy: s.sy });
    }
    for (const r of view.rects ?? []) {
      // Welt-Grid AUF der Wandebene (plane 'x': x=at konst., a läuft entlang z;
      // plane 'z': z=at konst., a läuft entlang x) — misst nur Wand-Pixel,
      // kein Screen-BBox-Leak (Hero/Boden).
      const yRange = (a) => {
        if (r.special === "crown") return crownBandAt(a, WALL_SALT[view.name]);
        if (r.name === "wallRect") return [hMax + 0.5, 3.0];
        return [hMax + 0.25, hMax + 0.75]; // footRect: Band knapp über Terrain-Verdeckung
      };
      const rows = r.special === "crown" ? 2 : r.rows;
      const samples = [];
      let ok = true;
      for (let i = 0; i < r.cols && ok; i++) {
        const a = r.a0 + ((r.a1 - r.a0) * i) / (r.cols - 1);
        const [ry0, ry1] = yRange(a);
        for (let j = 0; j < rows; j++) {
          const y = ry0 + ((ry1 - ry0) * j) / (rows - 1);
          const p = r.plane === "x" ? [r.at, y, a] : [a, y, r.at];
          const s = project(p, cam.eye, basis, cam.fov);
          if (!s) {
            // Krone O/W in der Spiel-Kamera außerhalb des Frames = Info (s. u.)
            if (!(r.special === "crown" && view.name !== "fels-nord")) drop.push(r.name);
            ok = false;
            break;
          }
          samples.push({ sx: s.sx, sy: s.sy, col: i, row: j });
        }
      }
      if (!ok || !samples.length) {
        // Krone in der Spiel-Kamera GEOMETRISCH außerhalb des Frames (Wand oben
        // > 37.5° Blickwinkel, vgl. kulisse-kante-sued „Bekannter Rahmen") = Info,
        // kein FAIL — die Kronen-Abnahme geschieht über die Shots/nord.
        if (r.special === "crown" && view.name !== "fels-nord") {
          result.crownOutOfFrame ??= [];
          result.crownOutOfFrame.push(`${view.name}/${r.name}`);
          continue;
        }
        continue;
      }
      req.rects.push({ name: r.name, grid: true, samples, cols: r.cols, rows });
    }
    for (const l of view.lines ?? []) {
      const samples = [];
      for (let i = 0; i < l.n; i++) {
        const y = l.y0 + ((l.y1 - l.y0) * i) / (l.n - 1);
        const s = project([l.x, y, l.z], cam.eye, basis, cam.fov);
        if (s) samples.push({ y: Math.round(y * 10) / 10, sx: s.sx, sy: s.sy });
      }
      if (samples.length < Math.ceil(l.n * 0.6)) { drop.push(l.name); continue; }
      req.lines.push({ name: l.name, samples });
    }
    if (drop.length) result.errors.push(`${view.name}: außerhalb des Frames verworfen: ${drop.join(", ")}`);

    const meas = await page.evaluate((r) => {
      const cv = document.querySelectorAll("canvas")[0];
      const w = cv.width, h = cv.height;
      const c2 = document.createElement("canvas");
      c2.width = w; c2.height = h;
      const ctx = c2.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(cv, 0, 0);
      const px = ctx.getImageData(0, 0, w, h).data;
      const sample = (sx, sy) => {
        const vals = [];
        let rSum = 0, bSum = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(w - 1, Math.max(0, sx + dx));
          const yy = Math.min(h - 1, Math.max(0, sy + dy));
          const o = (yy * w + xx) * 4;
          vals.push(0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]);
          rSum += px[o]; bSum += px[o + 2]; n++;
        }
        vals.sort((a, b) => a - b);
        return { luma: vals[4] / 255, rMean: rSum / n / 255, bMean: bSum / n / 255 };
      };
      const out = { canvas: { w, h }, points: {}, rects: {}, lines: {} };
      for (const p of r.points) {
        const s = sample(p.sx, p.sy);
        out.points[p.name] = {
          sx: p.sx, sy: p.sy, luma: Math.round(s.luma * 1000) / 1000,
          bMinusR: Math.round((s.bMean - s.rMean) * 1000) / 1000,
        };
      }
      for (const rc of r.rects) {
        // Welt-Grid: 3×3-Median je Rasterpunkt; colStd/rowStd über Spalten-/
        // Zeilen-Mediane (Schichten → Zeilenvarianz, Quader → flach).
        const cells = rc.samples.map((s) => ({ col: s.col, row: s.row, ...sample(s.sx, s.sy) }));
        const colGroups = {}, rowGroups = {};
        for (const c of cells) {
          (colGroups[c.col] ??= []).push(c.luma);
          (rowGroups[c.row] ??= []).push(c.luma);
        }
        const statsOf = (arr) => {
          const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
          const std = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
          return { mean, std };
        };
        const colList = Object.values(colGroups).map((arr) => arr.reduce((a, b) => a + b, 0) / arr.length);
        const rowList = Object.values(rowGroups).map((arr) => arr.reduce((a, b) => a + b, 0) / arr.length);
        const all = cells.map((c) => c.luma).sort((a, b) => a - b);
        const pixelStats = statsOf(all);
        const colStats = statsOf(colList);
        const rowStats = statsOf(rowList);
        const rMean = cells.reduce((a, c) => a + c.rMean, 0) / cells.length;
        const bMean = cells.reduce((a, c) => a + c.bMean, 0) / cells.length;
        out.rects[rc.name] = {
          grid: { cols: rc.cols, rows: rc.rows, n: cells.length },
          colStd: Math.round(colStats.std * 1000) / 1000,
          rowStd: Math.round(rowStats.std * 1000) / 1000,
          pixelStd: Math.round(pixelStats.std * 1000) / 1000,
          lumaMean: Math.round(pixelStats.mean * 1000) / 1000,
          lumaMedian: Math.round(all[all.length >> 1] * 1000) / 1000,
          lumaMin: Math.round(all[0] * 1000) / 1000,
          bMinusR: Math.round((bMean - rMean) * 1000) / 1000,
        };
      }
      for (const l of r.lines) {
        const vals = l.samples.map((s) => {
          const sm = sample(s.sx, s.sy);
          return { y: s.y, luma: Math.round(sm.luma * 1000) / 1000 };
        });
        out.lines[l.name] = { profile: vals };
      }
      return out;
    }, req);
    meas.dropped = drop;
    meas.groundY = groundY;
    meas.hMax = hMax;
    result.views[view.name] = meas;

    // Beleg-Shot (Belege nach .evidence; WebGL-Canvas = erstes <canvas>, HUD darüber)
    const data = await page.evaluate(() => document.querySelectorAll("canvas")[0].toDataURL("image/png"));
    const file = resolve(OUT, `${TAG}-${view.name}.png`);
    writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
    result.shots.push(file);
  }
  result.pass =
    result.errors.length === 0 &&
    result.rendererValid &&
    result.shots.length === VIEWS.length;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  await Promise.resolve(viteServer.close()).catch(() => {});
}

// Kurzfassung fürs Log
const brief = {};
for (const [vn, v] of Object.entries(result.views)) {
  brief[vn] = {
    points: Object.fromEntries(Object.entries(v.points).map(([k, p]) => [k, p.luma])),
    wallRect: v.rects.wallRect ?? v.rects.faceRect ?? null,
    footRect: v.rects.footRect ?? null,
  };
}
writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify({ ...result, views: result.views }, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass, rendererString: result.rendererString,
  rendererValid: result.rendererValid, shots: result.shots, errors: result.errors, views: brief,
}, null, 2));
process.exit(result.pass ? 0 : 1);

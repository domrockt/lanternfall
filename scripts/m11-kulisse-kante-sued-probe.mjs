/**
 * scripts/m11-kulisse-kante-sued-probe.mjs — Lane m11-render3d-kulisse-kante-sued.
 *
 * Misst die AD-Rückgabeliste R1–R3 (AD-Abnahme m11-render3d-kartenrand-kulisse-ad,
 * GESAMTURTEIL FAIL 3,2/5) auf der ECHTEN Dev-Page (render3d/index.html?res=host&mock=1&probe=1):
 *
 *   G1 faceGradient  (kante-sued):  Luma faceUpper − faceFoot ≥ 0.12  (Tint-Band auseinander)
 *   G2 lipKante      (kante-sued):  Luma faceUpper − lip      ≥ 0.08  (dunkle Lip-Kante)
 *   G3 silhouette    (kante-sued):  darkFrac ≥ 0.02 UND colStd ≥ 0.02 (Totwald-Silhouetten im Moor)
 *   G4 wetBand       (overview):    Luma wetFar − wetNear ≥ 0.04 (nasses Moorwasserband am Fuß)
 *   G5 wallGradient  (ost+west):    Luma wallTop − wallFoot ≥ 0.10 je Kante (Slab → Fels)
 *   G6 backdrop      (nord+overview): Luma fogRef − backdrop ≥ 0.06 (Waldrand lesbar)
 *
 * Kamera-Replik in Node (main.ts CAM_SETUP.game: dist 25 / tilt 50 / fov 25 / lift 0.6,
 * Texel-Snap + heightNearest über __lf3d.fieldProbe / __lf3d.lowRes) — main.ts wird
 * NICHT angefasst (Disponent-Claim). Messpunkte = projizierte Weltpunkte, 3×3-Patch-Median.
 *
 * KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-kulisse-kante-sued-probe.mjs --tag=vorher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-kulisse-kante-sued/<tag>-probe.json
 *           …/<tag>-<view>.png
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) return argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-kulisse-kante-sued")));
const VW = 1280;
const VH = 720;

/** CAM_SETUP.game / overview (main.ts, nur gelesen — Abnahme-relevant, Dom 09:45Z). */
const GAME = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 };
const OVERVIEW = { eye: [126, 92, 134], target: [48, 0, 48], fov: 26 };

/**
 * Mess-Sichten + Weltpunkte. Gates VOR der Messung fixiert (Briefing-Karte 4,
 * AD-Hebel R1–R3). Profilzeilen/Rechtecke für Struktur-Metriken.
 */
const VIEWS = [
  {
    name: "kante-sued",
    cam: "game",
    pose: [64, 2.0],
    points: [
      ["faceFoot", 64, -5.8, 0],
      ["faceUpper", 64, 0.1, 0],
      ["lip", 64, 0.5, 0],
    ],
    rects: [["silhouette", { x0: 60, x1: 68, z: -5, y0: 0.2, y1: 5.0 }]],
  },
  {
    name: "kante-ost",
    cam: "game",
    pose: [125.5, 8.0],
    points: [
      ["wallTop", 127.9, 2.2, 30],
      ["wallFoot", 127.9, -5.5, 30],
    ],
    lines: [["wallProfile", { x: 127.9, y: 0.3, z0: 4, z1: 76, n: 13 }]],
  },
  {
    name: "kante-west",
    cam: "game",
    pose: [2.5, 8.0],
    points: [
      ["wallTop", 0.1, 2.2, 30],
      ["wallFoot", 0.1, -5.5, 30],
    ],
    lines: [["wallProfile", { x: 0.1, y: 0.3, z0: 4, z1: 76, n: 13 }]],
  },
  {
    name: "kante-nord",
    cam: "game",
    pose: [64, 125.5],
    points: [
      ["wallTop", 64, 2.2, 127.9],
      ["wallFoot", 64, -5.5, 127.9],
      ["backdrop", 64, 8, 135.5],
      ["fogRef", 64, 14, 200],
    ],
  },
  {
    name: "overview",
    cam: "overview",
    pose: [64, 64],
    points: [
      ["wetNear", 64, -6.45, -1.2],
      ["wetFar", 64, -6.45, -8],
      ["backdrop", 64, 8, 135.5],
      ["fogRef", 64, 14, 180],
    ],
  },
];

/** G1–G6 (oben dokumentiert). */
const GATES = (m) => {
  const g = {};
  const su = m["kante-sued"] ?? {};
  const lu = su.faceUpper, lf = su.faceFoot, lp = su.lip;
  g.G1_faceGradient = num(lu) !== null && num(lf) !== null ? { value: round2(lu - lf), pass: lu - lf >= 0.12 } : { value: null, pass: false };
  g.G2_lipKante = num(lu) !== null && num(lp) !== null ? { value: round2(lu - lp), pass: lu - lp >= 0.08 } : { value: null, pass: false };
  const sil = su.silhouette ?? {};
  g.G3_silhouette = { darkFrac: sil.darkFrac ?? null, colStd: sil.colStd ?? null, pass: (sil.darkFrac ?? 0) >= 0.02 && (sil.colStd ?? 0) >= 0.02 };
  const ov = m.overview ?? {};
  g.G4_wetBand = num(ov.wetFar) !== null && num(ov.wetNear) !== null ? { value: round2(ov.wetFar - ov.wetNear), pass: ov.wetFar - ov.wetNear >= 0.04 } : { value: null, pass: false };
  const wa = m["kante-ost"] ?? {}, we = m["kante-west"] ?? {};
  g.G5_wallGradient = {
    ost: num(wa.wallTop) !== null && num(wa.wallFoot) !== null ? round2(wa.wallTop - wa.wallFoot) : null,
    west: num(we.wallTop) !== null && num(we.wallFoot) !== null ? round2(we.wallTop - we.wallFoot) : null,
    pass: (wa.wallTop - wa.wallFoot >= 0.1) && (we.wallTop - we.wallFoot >= 0.1),
  };
  const no = m["kante-nord"] ?? {};
  g.G6_backdrop = {
    nord: num(no.fogRef) !== null && num(no.backdrop) !== null ? round2(no.fogRef - no.backdrop) : null,
    overview: num(ov.fogRef) !== null && num(ov.backdrop) !== null ? round2(ov.fogRef - ov.backdrop) : null,
    pass: (no.fogRef - no.backdrop >= 0.06) && (ov.fogRef - ov.backdrop >= 0.06),
  };
  return g;
};

const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const round2 = (x) => Math.round(x * 100) / 100;

const result = {
  script: "scripts/m11-kulisse-kante-sued-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `Kulisse Kanten R1-R3 (tag=${TAG})`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  views: {},
  gates: null,
  pass: false,
};

if (!existsSync("src/render3d/worldfield.ts")) {
  console.error("FEHLER: src/render3d/worldfield.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Pinhole-Projektion (Kamera-Replik, kein three in Node nötig) ------

function camBasis(eye, target) {
  const f = norm(sub(target, eye));
  const up0 = [0, 1, 0];
  const r = norm(cross(f, up0));
  const u = cross(r, f);
  return { f, r, u };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** NDC→Screen für Weltpunkt; null wenn hinter der Kamera. */
function project(p, eye, basis, fovDeg) {
  const rel = sub(p, eye);
  const cz = dot(rel, basis.f);
  if (cz <= 0.1) return null;
  const tanF = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const ndcX = dot(rel, basis.r) / (cz * tanF);
  const ndcY = dot(rel, basis.u) / (cz * tanF);
  if (ndcX < -1.05 || ndcX > 1.05 || ndcY < -1.05 || ndcY > 1.05) return null;
  return { sx: Math.round(((ndcX + 1) / 2) * VW), sy: Math.round(((1 - (ndcY + 1) / 2)) * VH) };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Game-Kamera exakt nach main.ts (Z. 674-687): Texel-Snap + heightNearest. */
function gameCam(pose, groundY, lowResH) {
  const tilt = (GAME.tiltDeg * Math.PI) / 180;
  const texel = (2 * GAME.dist * Math.tan(((GAME.fov / 2) * Math.PI) / 180)) / lowResH;
  const sx = Math.round(pose[0] / texel) * texel;
  const sz = Math.round(pose[1] / texel) * texel;
  const eye = [sx, groundY + Math.sin(tilt) * GAME.dist, sz - Math.cos(tilt) * GAME.dist];
  const target = [sx, groundY + GAME.lift, sz];
  return { eye, target, fov: GAME.fov };
}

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
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  // Dev-Page (Boot verlangt Quelle): ?res=host&mock=1&probe=1
  await page.goto(`${base}${DEV_PAGE}?res=host&mock=1&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d && window.__lf3d.sight), { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3d.rendererString !== "unknown", { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  const lowResH = await page.evaluate(() => window.__lf3d.lowRes.h);

  for (const view of VIEWS) {
    await page.evaluate(([cam, pose]) => {
      window.__lf3d.sight.setCamera(cam);
      window.__lf3d.sight.setPose(pose[0], pose[1]);
    }, [view.cam, view.pose]);
    await page.waitForTimeout(700); // Frames für Kamera/Sim-Update

    // Kamera-Replik: groundY am Anker (heightNearest über fieldProbe)
    const groundY = await page.evaluate(([x, z]) => window.__lf3d.fieldProbe(x, z).h, view.pose);
    const cam =
      view.cam === "game"
        ? gameCam(view.pose, groundY, lowResH)
        : { eye: OVERVIEW.eye, target: OVERVIEW.target, fov: OVERVIEW.fov };
    const basis = camBasis(cam.eye, cam.target);

    // Messauftrag: Patch-Medians an projizierten Punkten + Rechteck-/Linien-Metriken
    const req = { points: [], rects: view.rects ?? [], lines: view.lines ?? [] };
    const drop = [];
    for (const [name, x, y, z] of view.points) {
      const s = project([x, y, z], cam.eye, basis, cam.fov);
      if (!s) { drop.push(name); continue; }
      req.points.push({ name, sx: s.sx, sy: s.sy });
    }
    for (const r of req.rects) {
      const c = r[1];
      const corners = [
        project([c.x0, c.y1, c.z], cam.eye, basis, cam.fov),
        project([c.x1, c.y1, c.z], cam.eye, basis, cam.fov),
        project([c.x0, c.y0, c.z], cam.eye, basis, cam.fov),
        project([c.x1, c.y0, c.z], cam.eye, basis, cam.fov),
      ];
      if (corners.some((k) => !k)) { drop.push(r[0]); continue; }
      r.sx0 = Math.min(...corners.map((k) => k.sx)); r.sx1 = Math.max(...corners.map((k) => k.sx));
      r.sy0 = Math.min(...corners.map((k) => k.sy)); r.sy1 = Math.max(...corners.map((k) => k.sy));
    }
    for (const l of req.lines) {
      const c = l[1];
      l.samples = [];
      for (let i = 0; i < c.n; i++) {
        const t = i / (c.n - 1);
        const z = c.z0 + (c.z1 - c.z0) * t;
        const s = project([c.x, c.y, z], cam.eye, basis, cam.fov);
        if (s) l.samples.push({ z: Math.round(z * 10) / 10, sx: s.sx, sy: s.sy });
      }
      if (l.samples.length < Math.ceil(c.n * 0.6)) drop.push(l[0]);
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
      const lum = (sx, sy) => {
        // 3×3-Patch-Median der Luma (robust gegen Partikel/Billboards)
        const vals = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(w - 1, Math.max(0, sx + dx));
          const yy = Math.min(h - 1, Math.max(0, sy + dy));
          const o = (yy * w + xx) * 4;
          vals.push(0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]);
        }
        vals.sort((a, b) => a - b);
        return vals[4] / 255;
      };
      const out = { canvas: { w, h }, points: {}, rects: {}, lines: {} };
      for (const p of r.points) out.points[p.name] = { sx: p.sx, sy: p.sy, luma: Math.round(lum(p.sx, p.sy) * 1000) / 1000 };
      for (const rc of r.rects) {
        const c = rc[1];
        const lumas = [];
        for (let sy = rc.sy0; sy <= rc.sy1; sy += 2) {
          let rowSum = 0, n = 0;
          for (let sx = rc.sx0; sx <= rc.sx1; sx += 2) { rowSum += lum(sx, sy); n++; }
          lumas.push({ sy, mean: rowSum / n });
        }
        // dunkler Anteil über Full-Res-Raster + Spalten-Std (vertikale Struktur)
        let dark = 0, tot = 0;
        const colMeans = {};
        for (let sy = rc.sy0; sy <= rc.sy1; sy += 2) {
          for (let sx = rc.sx0; sx <= rc.sx1; sx += 2) {
            const l = lum(sx, sy);
            if (l < 0.16) dark++;
            tot++;
            (colMeans[sx] ??= []).push(l);
          }
        }
        const means = Object.entries(colMeans).map(([sx, arr]) => ({ sx: +sx, mean: arr.reduce((a, b) => a + b, 0) / arr.length }));
        const mu = means.reduce((a, b) => a + b.mean, 0) / means.length;
        const std = Math.sqrt(means.reduce((a, b) => a + (b.mean - mu) ** 2, 0) / means.length);
        out.rects[rc[0]] = {
          rect: { sx0: rc.sx0, sx1: rc.sx1, sy0: rc.sy0, sy1: rc.sy1 },
          darkFrac: Math.round((dark / tot) * 1000) / 1000,
          colStd: Math.round(std * 1000) / 1000,
          rowProfile: lumas.map((x) => [x.sy, Math.round(x.mean * 1000) / 1000]),
        };
      }
      for (const l of r.lines) {
        const vals = l.samples.map((s) => ({ z: s.z, luma: Math.round(lum(s.sx, s.sy) * 1000) / 1000 }));
        const mu = vals.reduce((a, b) => a + b.luma, 0) / vals.length;
        const std = Math.sqrt(vals.reduce((a, b) => a + (b.luma - mu) ** 2, 0) / vals.length);
        let steps = 0;
        for (let i = 1; i < vals.length; i++) if (Math.abs(vals[i].luma - vals[i - 1].luma) > 0.05) steps++;
        out.lines[l[0]] = { std: Math.round(std * 1000) / 1000, steps, profile: vals };
      }
      return out;
    }, req);
    meas.dropped = drop;
    result.views[view.name] = meas;

    // Beleg-Shot (Belege nach .evidence; WebGL-Canvas = erstes <canvas>, HUD darüber)
    const data = await page.evaluate(() => {
      const c = document.querySelectorAll("canvas")[0];
      return c.toDataURL("image/png");
    });
    writeFileSync(resolve(OUT, `${TAG}-${view.name}.png`), Buffer.from(data.split(",")[1], "base64"));
  }

  // Luma-Map flatten + Gates
  const flat = {};
  for (const [vn, v] of Object.entries(result.views)) {
    flat[vn] = {};
    for (const [pn, p] of Object.entries(v.points)) flat[vn][pn] = p.luma;
    for (const [rn, r] of Object.entries(v.rects)) flat[vn][rn] = { darkFrac: r.darkFrac, colStd: r.colStd };
  }
  result.gates = GATES(flat);
  result.pass =
    result.errors.length === 0 &&
    result.rendererValid &&
    Object.values(result.gates).every((g) => g.pass);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, gates: result.gates, errors: result.errors, renderer: result.rendererString }, null, 2));
process.exit(result.pass ? 0 : 1);

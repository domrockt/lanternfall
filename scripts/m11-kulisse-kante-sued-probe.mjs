/**
 * scripts/m11-kulisse-kante-sued-probe.mjs — Lane m11-render3d-kulisse-kante-sued.
 *
 * Misst die AD-Rückgabeliste R1–R3 (AD-Abnahme m11-render3d-kartenrand-kulisse-ad,
 * GESAMTURTEIL FAIL 3,2/5) auf der ECHTEN Dev-Page (render3d/index.html?res=host&mock=1&probe=1):
 *
 *   G1 faceGradient  (kante-sued):  Luma faceUpper − faceFoot ≥ 0.12  (Tint-Band auseinander)
 *   G2 lipKante      (kante-sued):  Luma faceUpper − lip      ≥ 0.08  (dunkle Lip-Kante)
 *   G3 silhouette    (kante-sued): ENTFERNT (AD-Entscheidung (b), 30.11.) —
 *                                   das Moor-Baum-Band ist ausgebaut (L3-Pin 5,0 m
 *                                   vs. nötige 5,9 m); Gate entfällt (lapsed).
 *   G4 wetBand       (kante-sued):  Luma wetFar − wetNear ≥ 0.04 (nasses Moorwasserband am Fuß)
 *   G5 wallGradient  (ost+west):    Luma wallTop − wallFoot ≥ 0.10 je Kante (Slab → Fels)
 *   G6 backdrop      (overview):    mind. ein Backdrop-Band im Frame mit
 *                                   Luma fogRef − backdrop ≥ 0.06 (Waldrand lesbar)
 *
 * K4 (kulisse-fix-sued, Edit 2/2): G4 von overview NACH kante-sued verlegt.
 * Grund (geometrisch nachgerechnet): aus der Overview-Kamera (eye [136,100,64])
 * ist das Nassband z ∈ [−3,0] HINTER der Süd-Klippe — der Strahl zu wetNear
 * (z=−1.2) schneidet z=0 bei y=−4.5, der zu wetFar (z=−8) bei y=+5.4, die
 * Klippenface/Krone reicht bis ~5.5 → beide Punkte landen auf der Klippenface
 * (Beleg nachher3/nachher4: wetNear/wetFar invariant gegenüber Nassband-Role-
 * und Tint-Hebeln). Aus der Süd-Game-Kamera (pose [64,2], eye z≈−14) ist das
 * Band unterhalb der Face frei einsehbar. Gate-Schwelle unverändert 0.04.
 *
 * Kamera-Replik in Node exakt nach main.ts (CAM_SETUP.game: dist 25 / tilt 50 / fov 25 /
 * lift 0.6, Texel-Snap, heightNearest über __lf3d.fieldProbe, LOW_RES über __lf3d.lowRes;
 * Rechts-Vektor = cross(up, eye−target) wie THREE.Matrix4.lookAt). main.ts wird NICHT
 * angefasst (Disponent-Claim). Messpunkte = projizierte Weltpunkte, 3×3-Patch-Median.
 *
 * Bekannter Rahmen: aus der Spiel-Kamera (tilt 50°) sind Backdrop-Kronen oberhalb der
 * Wand-Krone GEOMETRISCH außerhalb des Frames (Strahl über die Kronen-Sichtlinie) —
 * R3 wird deshalb an der Übersicht gemessen; die Süd-Kante bekommt eigene Moor-Bäume
 * (R1b), weil das Süd-Backdrop nahe gestellt die Kartenübersicht verdecken würde.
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
const ASPECT = VW / VH;

/** CAM_SETUP.game / overview (main.ts, nur gelesen — Abnahme-relevant, Dom 09:45Z).
 *  K1 (kulisse-fix-sued): Overview-Replikat war STALE (eye [126,92,134]/fov 26 aus
 *  einem alten Stand) gegen main.ts CAM_SETUP.overview (K1 overview-framing #22541:
 *  eye [136,100,64], target [78,0,64], fov 55) — die Overview-Messpunkte (G4/G6)
 *  landeten an falschen Stellen (identische Drop-Listen vorher/nachher als Beleg).
 *  Replikat 1:1 an main.ts angeglichen; Game-Replikat unverändert. */
const GAME = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 };
const OVERVIEW = { eye: [136, 100, 64], target: [78, 0, 64], fov: 55 };

/**
 * Mess-Sichten + Weltpunkte. Gates VOR der Messung fixiert (Briefing-Karte 4,
 * AD-Hebel R1–R3). Backdrop-Kandidaten (G6) = Scan über alle vier Seiten; nur
 * im Frame liegende Punkte werden gemessen (Rahmen-Striktneß der Kameras macht
 * feste Punkte fragil — der Scan dokumentiert ehrlich, was sichtbar ist).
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
      // K4 (kulisse-fix-sued, Edit 2/2): G4 hier (Süd-Game-Kamera sieht das
      // Nassband; Overview-Kamera nicht — siehe Header-Kommentar).
      ["wetNear", 64, -6.45, -1.2],
      ["wetFar", 64, -6.45, -8],
    ],
    // G3-Rect (silhouette, x∈[61,67] z=−4) ENTFERNT (AD-Entscheidung (b),
    // 30.11.): das Baum-Band ist ausgebaut, das Gate entfällt mit ihm.
  },
  {
    name: "kante-ost",
    cam: "game",
    pose: [125.5, 8.0],
    points: [
      ["wallTop", 127.9, 2.2, 9],
      ["wallFoot", 127.9, -5.5, 9],
    ],
    lines: [{ name: "wallProfile", x: 127.9, y: 0.3, z0: 2, z1: 11, n: 10 }],
  },
  {
    name: "kante-west",
    cam: "game",
    pose: [2.5, 8.0],
    points: [
      ["wallTop", 0.1, 2.2, 9],
      ["wallFoot", 0.1, -5.5, 9],
    ],
    lines: [{ name: "wallProfile", x: 0.1, y: 0.3, z0: 2, z1: 11, n: 10 }],
  },
  {
    name: "kante-nord",
    cam: "game",
    pose: [64, 125.5],
    points: [
      ["wallTop", 64, 2.2, 127.9],
      ["wallFoot", 64, -5.5, 127.9],
    ],
  },
  {
    name: "overview",
    cam: "overview",
    pose: [64, 64],
    points: [
      // G6-Scan: Backdrop-Front (y=8–9 liegt im Kronenband 7–12) je Seite …
      ["backdropW_a", -7.6, 8, 10], ["backdropW_b", -7.6, 8, 60], ["backdropW_c", -7.6, 9, 110],
      ["backdropN_a", 20, 9, 135.5], ["backdropN_b", 64, 9, 135.5], ["backdropN_c", 100, 9, 135.5],
      ["backdropE_a", 135.5, 9, 20], ["backdropE_b", 135.5, 9, 64], ["backdropE_c", 135.5, 8, 108],
      // … je mit Nebel-Referenz knapp darüber/hinter der Bandkante (voller Distanznebel)
      ["fogRefW_a", -13, 15, 10], ["fogRefW_b", -13, 15, 60], ["fogRefW_c", -13, 16, 110],
      ["fogRefN_a", 20, 16, 160], ["fogRefN_b", 64, 16, 160], ["fogRefN_c", 100, 16, 160],
      ["fogRefE_a", 150, 16, 20], ["fogRefE_b", 150, 16, 64], ["fogRefE_c", 150, 15, 108],
    ],
  },
];

/** G1–G6 (oben dokumentiert). G6: bestes (fogRef − backdrop)-Paar je Seite. */
function computeGates(flat) {
  const su = flat["kante-sued"] ?? {};
  const lu = su.faceUpper, lf = su.faceFoot, lp = su.lip;
  const ov = flat.overview ?? {};
  const wa = flat["kante-ost"] ?? {}, we = flat["kante-west"] ?? {};
  const sides = ["W", "N", "E"];
  const pairs = sides
    .map((s) => {
      let best = null;
      for (const k of Object.keys(ov)) {
        if (!k.startsWith(`backdrop${s}`)) continue;
        const fr = ov[`fogRef${k.slice("backdrop".length)}`];
        if (typeof fr !== "number" || typeof ov[k] !== "number") continue;
        const d = Math.round((fr - ov[k]) * 1000) / 1000;
        if (!best || d > best.delta) best = { backdrop: k, fogRef: `fogRef${k.slice("backdrop".length)}`, delta: d };
      }
      return { side: s, ...(best ?? { backdrop: null, fogRef: null, delta: null }) };
    })
    .filter((p) => p.backdrop !== null);
  const g6pass = pairs.length > 0 && pairs.some((p) => p.delta >= 0.06);
  return {
    G1_faceGradient: num(lu) !== null && num(lf) !== null ? { value: round2(lu - lf), pass: lu - lf >= 0.12 } : { value: null, pass: false },
    G2_lipKante: num(lu) !== null && num(lp) !== null ? { value: round2(lu - lp), pass: lu - lp >= 0.08 } : { value: null, pass: false },
    // G3 (silhouette) ENTFERNT (AD-Entscheidung (b), 30.11.): das gemessene
    // Moor-Baum-Band ist aus der Süd-Kulisse gezogen (L3-Pin 5,0 m vs. nötige
    // 5,9 m — Baum-Deckenanalyse). Lapse-Beleg: Lane-Doku Versuch 11.
    G3_silhouette: { lapsed: true, note: "Baum-Band entfernt (AD-Entscheidung (b))", pass: true },
    G4_wetBand: num(su.wetFar) !== null && num(su.wetNear) !== null ? { value: round2(su.wetFar - su.wetNear), pass: su.wetFar - su.wetNear >= 0.04 } : { value: null, pass: false },
    G5_wallGradient: {
      ost: num(wa.wallTop) !== null && num(wa.wallFoot) !== null ? round2(wa.wallTop - wa.wallFoot) : null,
      west: num(we.wallTop) !== null && num(we.wallFoot) !== null ? round2(we.wallTop - we.wallFoot) : null,
      pass: wa.wallTop - wa.wallFoot >= 0.1 && we.wallTop - we.wallFoot >= 0.1,
    },
    G6_backdrop: { pairs, pass: g6pass },
  };
}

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

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Kamerabasis wie THREE.Matrix4.lookAt: z = eye−target (rückwärts),
 *  x (Rechts im Bild) = up×z, y = z×x. */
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

    // Messauftrag (plain objects — überlebt Playwright-Serialisierung)
    const req = { points: [], rects: [], lines: [] };
    const drop = [];
    for (const [name, x, y, z] of view.points ?? []) {
      const s = project([x, y, z], cam.eye, basis, cam.fov);
      if (!s) { drop.push(name); continue; }
      req.points.push({ name, sx: s.sx, sy: s.sy });
    }
    for (const r of view.rects ?? []) {
      const corners = [
        project([r.x0, r.y1, r.z], cam.eye, basis, cam.fov),
        project([r.x1, r.y1, r.z], cam.eye, basis, cam.fov),
        project([r.x0, r.y0, r.z], cam.eye, basis, cam.fov),
        project([r.x1, r.y0, r.z], cam.eye, basis, cam.fov),
      ];
      if (corners.some((k) => !k)) { drop.push(r.name); continue; }
      req.rects.push({
        name: r.name,
        sx0: Math.min(...corners.map((k) => k.sx)), sx1: Math.max(...corners.map((k) => k.sx)),
        sy0: Math.min(...corners.map((k) => k.sy)), sy1: Math.max(...corners.map((k) => k.sy)),
      });
    }
    for (const l of view.lines ?? []) {
      const samples = [];
      for (let i = 0; i < l.n; i++) {
        const t = i / (l.n - 1);
        const z = l.z0 + (l.z1 - l.z0) * t;
        const s = project([l.x, l.y, z], cam.eye, basis, cam.fov);
        if (s) samples.push({ z: Math.round(z * 10) / 10, sx: s.sx, sy: s.sy });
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
        let dark = 0, tot = 0;
        const colMeans = {};
        const rowProfile = [];
        for (let sy = rc.sy0; sy <= rc.sy1; sy += 2) {
          let rowSum = 0, n = 0;
          for (let sx = rc.sx0; sx <= rc.sx1; sx += 2) {
            const l = lum(sx, sy);
            if (l < 0.16) dark++;
            tot++;
            rowSum += l; n++;
            (colMeans[sx] ??= []).push(l);
          }
          rowProfile.push([sy, Math.round((rowSum / n) * 1000) / 1000]);
        }
        const means = Object.entries(colMeans).map(([sx, arr]) => ({ sx: +sx, mean: arr.reduce((a, b) => a + b, 0) / arr.length }));
        const mu = means.reduce((a, b) => a + b.mean, 0) / means.length;
        const std = Math.sqrt(means.reduce((a, b) => a + (b.mean - mu) ** 2, 0) / means.length);
        out.rects[rc.name] = {
          rect: { sx0: rc.sx0, sx1: rc.sx1, sy0: rc.sy0, sy1: rc.sy1 },
          darkFrac: Math.round((dark / tot) * 1000) / 1000,
          colStd: Math.round(std * 1000) / 1000,
          rowProfile,
        };
      }
      for (const l of r.lines) {
        const vals = l.samples.map((s) => ({ z: s.z, luma: Math.round(lum(s.sx, s.sy) * 1000) / 1000 }));
        const mu = vals.reduce((a, b) => a + b.luma, 0) / vals.length;
        const std = Math.sqrt(vals.reduce((a, b) => a + (b.luma - mu) ** 2, 0) / vals.length);
        let steps = 0;
        for (let i = 1; i < vals.length; i++) if (Math.abs(vals[i].luma - vals[i - 1].luma) > 0.05) steps++;
        out.lines[l.name] = { std: Math.round(std * 1000) / 1000, steps, profile: vals };
      }
      return out;
    }, req);
    meas.dropped = drop;
    result.views[view.name] = meas;

    // Beleg-Shot (Belege nach .evidence; WebGL-Canvas = erstes <canvas>, HUD darüber)
    const data = await page.evaluate(() => document.querySelectorAll("canvas")[0].toDataURL("image/png"));
    writeFileSync(resolve(OUT, `${TAG}-${view.name}.png`), Buffer.from(data.split(",")[1], "base64"));
  }

  // Luma-Map flatten + Gates
  const flat = {};
  for (const [vn, v] of Object.entries(result.views)) {
    flat[vn] = {};
    for (const [pn, p] of Object.entries(v.points)) flat[vn][pn] = p.luma;
    for (const [rn, r] of Object.entries(v.rects)) flat[vn][rn] = { darkFrac: r.darkFrac, colStd: r.colStd };
  }
  result.gates = computeGates(flat);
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

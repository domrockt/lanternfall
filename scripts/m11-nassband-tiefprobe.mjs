/**
 * scripts/m11-nassband-tiefprobe.mjs — Lane m11-render3d-kulisse-nassband-tiefprobe.
 *
 * Problem (Root-Cause 5, docs/lanes/m11-render3d-kulisse-fix-sued, requests.md 30.11):
 * das G4-Nassband z∈[−3,0] (Außenboden y=−6.5, Südklippe Face z=0 mit Lippe y=0.6)
 * ist aus Overview UND Süd-Game-Kamera nicht messbar — tote Zone. Diese Probe macht
 * das Band MESSBAR: eigene tiefe Süd-Probe-Kamera (= Game-Kamera auf fester tiefer
 * Süd-Pose, Texel-Snap-Replik) + Messreihe über 3 Stände.
 *
 *   Stand        | Kamera                                     | Pose
 *   -------------|--------------------------------------------|------------------
 *   overview     | CAM_SETUP.overview (main.ts gelesen)       | welt-fix
 *   sued-game    | Game-Kamera an der Sim-Südklemme           | (64, 0.3125)
 *   tief-sued    | Game-Kamera, tiefe Süd-Pose (DIESE Lane)   | (64, −5.5)
 *
 * Gemessen je Stand (JSON):
 *   - bandQuad  : projizierte Band-Region x∈[56,72], z∈[−3,0], y=−6.45 →
 *                 pxInFrame (gerasterte Samples im Canvas), inFrameFrac (geometrisch),
 *                 bandMedian, bandPxMatched (|luma − Signatur| ≤ BAND_TOL).
 *   - profile   : Luma entlang z (x=64, z=+3 → −10, 5×5-Patch-Median) je Punkt mit
 *                 analytischem Verdeckungs-Flag (Südklippen-Face z=0, y∈[−7,0.6]).
 *   - refs      : Referenz-Marker floorRef (z=−6), faceRef (Face-Mitte), lipRef
 *                 (Lippe y=0.6), fieldRef (Feldboden z=+1.5, Höhe via fieldProbe).
 *   - frameFloor: analytischer Frame-Boden (Strahl durch die untere Bildkante,
 *                 Treffer auf Feldniveau y=0 und Außenboden y=−6.5).
 *   - visZMax   : analytisch größtes sichtbares z<0 am Außenboden (Lippen-Sichtlinie).
 *
 * GEFIXIERT VOR DER MESSUNG (Abnahme-Grenzen, Karte K1):
 *   BAND_TOL = 0.06        — Toleranz der Band-Signatur
 *   tief-sued PASS: Band-Quad im Frame, pxInFrame ≥ 150, bandPxMatched ≥ 50 %
 *   Signatur = Band-Median der tiefen Süd-Kamera (unverdeckt, Ground Truth)
 *
 * Determinismus: Seed fix (mock), Posen fix; Luma-Werte als 5×5-/Quad-Mediane
 * (robust gegen Wellen-/Nebel-Shader-uTime). Abnahme: 2 Läufe, Kernmesswerte
 * (2 Dezimalen) bitgleich.
 *
 * KEIN FPS-Skript → OHNE flock:
 *   node scripts/m11-nassband-tiefprobe.mjs --tag=lauf1
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-kulisse-nassband-tiefprobe/<tag>-probe.json
 *           …/<tag>-<stand>.png
 * KEINE Änderungen an src/**, tests/**, Gate-Dateien oder fremden Probe-Skripten.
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

const TAG = arg("tag", "lauf1");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-kulisse-nassband-tiefprobe")));
const VW = 1280;
const VH = 720;
const ASPECT = VW / VH;

/** CAM_SETUP.game / overview (src/render3d/main.ts NUR gelesen, Stand 30.11.). */
const GAME = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 };
const OVERVIEW = { eye: [136, 100, 64], target: [78, 0, 64], fov: 55 };

/** Südklippen-Geometrie (src/render3d/worldfield.ts gelesen): Face bei z=0 von
 *  deepY=−7.0 bis Lippe y=0.6, Außenboden y=−6.5, Nassband z∈[−3,0]. */
const FACE = { z: 0, yTop: 0.6, yBottom: -7.0 };
const FLOOR_Y = -6.5;
const BAND = { x0: 56, x1: 72, z0: -3, z1: 0, y: -6.45 };
const BAND_TOL = 0.06; // fixiert VOR der Messung (Karte K1)

/** Abnahme-Grenzen tief-sued (fixiert VOR der Messung, Karte K1). */
const GATE = { pxInFrameMin: 150, matchedFracMin: 0.5 };

/** Mess-Stände. Posen fix, Seed fix (mock=1) → deterministisch. */
const STANDS = [
  { name: "overview", cam: "overview", pose: [64, 64] },
  { name: "sued-game", cam: "game", pose: [64, 0.3125] }, // Sim-Südklemme (WORLD_MARGIN_PX)
  { name: "tief-sued", cam: "game", pose: [64, -5.5] }, // EIGENE tiefe Süd-Probe-Kamera
];

/** Luma-Profil entlang z (x=64): Feld z>0 (Bodenhöhe via fieldProbe), Außenboden
 *  z<0 auf y=−6.45 (knapp über dem Floor, wie G4-Referenzpunkte der Kante-sued-Probe). */
const PROF_Z = [3, 2, 1, 0.5, 0, -0.5, -1, -1.5, -2, -2.5, -3, -4, -5, -6, -8, -10];

const result = {
  script: "scripts/m11-nassband-tiefprobe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  band: { ...BAND, tol: BAND_TOL },
  gate: GATE,
  stands: {},
  bandSig: null,
  errors: [],
  rendererString: null,
  rendererValid: false,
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

/** Kamerabasis wie THREE.Matrix4.lookAt (Replik aus der Kante-sued-Probe). */
function camBasis(eye, target) {
  const back = norm(sub(eye, target));
  const right = norm(cross([0, 1, 0], back));
  const upv = norm(cross(back, right));
  return { fwd: norm(sub(target, eye)), right, upv };
}

/** NDC [−1,1] für Weltpunkt; null wenn hinter der Kamera. */
function projectNdc(p, eye, basis, fovDeg) {
  const rel = sub(p, eye);
  const cz = dot(rel, basis.fwd);
  if (cz <= 0.1) return null;
  const tanF = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  return {
    x: dot(rel, basis.right) / (cz * tanF * ASPECT),
    y: dot(rel, basis.upv) / (cz * tanF),
  };
}

/** Game-Kamera exakt nach main.ts (Texel-Snap + heightNearest-Anker). */
function gameCam(pose, groundY, lowResH) {
  const tilt = (GAME.tiltDeg * Math.PI) / 180;
  const texel = (2 * GAME.dist * Math.tan(((GAME.fov / 2) * Math.PI) / 180)) / lowResH;
  const sx = Math.round(pose[0] / texel) * texel;
  const sz = Math.round(pose[1] / texel) * texel;
  const eye = [sx, groundY + Math.sin(tilt) * GAME.dist, sz - Math.cos(tilt) * GAME.dist];
  const target = [sx, groundY + GAME.lift, sz];
  return { eye, target, fov: GAME.fov };
}

/** Verdeckt der Südklippen-Face (z=0, y∈[yBottom,yTop], x∈[0,128]) die Sichtlinie
 *  eye→p? Analytisch: Kreuzung der Ebene z=0 im Segment (0,1) mit y im Face-Bereich. */
function blockedByFace(eye, p) {
  const dz = p[2] - eye[2];
  if (dz === 0) return false;
  const t = (FACE.z - eye[2]) / dz;
  if (t <= 0.001 || t >= 0.999) return false;
  const y = eye[1] + t * (p[1] - eye[1]);
  const x = eye[0] + t * (p[0] - eye[0]);
  return y >= FACE.yBottom && y <= FACE.yTop && x >= 0 && x <= 128;
}

/** Analytischer Frame-Boden: Strahl durch die untere Bildkante (Mitte) auf y-Level. */
function frameFloorZ(cam, basis, yLevel) {
  const tanF = Math.tan(((cam.fov / 2) * Math.PI) / 180);
  const dir = norm(sub(basis.fwd, [basis.upv[0] * tanF, basis.upv[1] * tanF, basis.upv[2] * tanF]));
  if (dir[1] >= -1e-6) return null;
  const t = (yLevel - cam.eye[1]) / dir[1];
  if (t <= 0) return null;
  const p = [cam.eye[0] + t * dir[0], yLevel, cam.eye[2] + t * dir[2]];
  if (p[2] < -600 || p[2] > 728) return null;
  return { x: Math.round(p[0] * 100) / 100, z: Math.round(p[2] * 100) / 100 };
}

/** Analytisch größtes sichtbares z<0 am Außenboden (x=64): Lippen-Sichtlinie. */
function visZMax(cam) {
  const [ex, ey, ez] = cam.eye;
  if (ez >= FACE.z) {
    // Kamera NORD des Face (overview): Strahl zum Bodenpunkt (y=FLOOR_Y, z=zp)
    // kreuzt die Face-Ebene z=0 bei y=FACE.yTop → s auflösen:
    //   s = (0−ez)/(zp−ez), y(s) = ey + s·(FLOOR_Y−ey) = yTop
    const s = (FACE.yTop - ey) / (FLOOR_Y - ey);
    const zp = ez + (FACE.z - ez) / s;
    return Math.round(zp * 100) / 100;
  }
  // Kamera SÜD des Face: Bodenpunkte zwischen Kamera und Lippe frei (keine Krone
  // im Süden) — sichtbar bis zur Lippe, Grenze ist der Frame-Boden.
  return 0;
}

const round3 = (x) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);
const round2 = (x) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 100) / 100 : null);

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
  await page.goto(`${base}${DEV_PAGE}?res=host&mock=1&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d && window.__lf3d.sight), { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3d.rendererString !== "unknown", { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  const lowResH = await page.evaluate(() => window.__lf3d.lowRes.h);

  /** Messauftrag je Stand: Band-Quad + Profil + Referenz-Marker (Projektion in Node,
   *  Sampling/Luma im Browser — plain objects für die Serialisierung). */
  function buildRequest(view, cam, basis, groundYFn) {
    const req = { band: null, profile: [], refs: {} };
    // Band-Quad: 4 Ecken projizieren; Rect über volle Ausdehnung, Sampling wird
    // im Browser auf den Canvas geklemmt (partielle Sicht = pxInFrame).
    const corners = [
      [BAND.x0, BAND.y, BAND.z1], [BAND.x1, BAND.y, BAND.z1],
      [BAND.x0, BAND.y, BAND.z0], [BAND.x1, BAND.y, BAND.z0],
    ].map((p) => projectNdc(p, cam.eye, basis, cam.fov));
    if (corners.every((c) => c)) {
      const sx = corners.map((c) => Math.round(((c.x + 1) / 2) * VW));
      const sy = corners.map((c) => Math.round((1 - (c.y + 1) / 2) * VH));
      req.band = {
        rect: { sx0: Math.min(...sx), sx1: Math.max(...sx), sy0: Math.min(...sy), sy1: Math.max(...sy) },
        cornersNdc: corners.map((c) => ({ x: round3(c.x), y: round3(c.y) })),
      };
    }
    for (const z of PROF_Z) {
      const y = z > 0 ? groundYFn(64, z) + 0.05 : BAND.y;
      const s = projectNdc([64, y, z], cam.eye, basis, cam.fov);
      if (!s) continue;
      const inFrame = Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1;
      req.profile.push({
        z, sx: Math.round(((s.x + 1) / 2) * VW), sy: Math.round((1 - (s.y + 1) / 2) * VH),
        inFrame, blocked: blockedByFace(cam.eye, [64, y, z]),
      });
    }
    const refs = {
      floorRef: [64, BAND.y, -6],
      faceRef: [64, -3, 0],
      lipRef: [64, 0.6, 0],
      fieldRef: [64, groundYFn(64, 1.5) + 0.05, 1.5],
    };
    for (const [name, p] of Object.entries(refs)) {
      const s = projectNdc(p, cam.eye, basis, cam.fov);
      if (!s || Math.abs(s.x) > 1 || Math.abs(s.y) > 1) continue;
      req.refs[name] = {
        sx: Math.round(((s.x + 1) / 2) * VW), sy: Math.round((1 - (s.y + 1) / 2) * VH),
        blocked: blockedByFace(cam.eye, p),
      };
    }
    return req;
  }

  // Luma-Sampling im Browser: 5×5-Patch-Median (robust gegen uTime-Shader).
  const measure = (sel, sig) => page.evaluate(([r, sigIn, tol]) => {
    const cv = document.querySelectorAll("canvas")[0];
    const w = cv.width, h = cv.height;
    const c2 = document.createElement("canvas");
    c2.width = w; c2.height = h;
    const ctx = c2.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(cv, 0, 0);
    const px = ctx.getImageData(0, 0, w, h).data;
    const lum = (sx, sy) => {
      const vals = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = Math.min(w - 1, Math.max(0, sx + dx));
        const yy = Math.min(h - 1, Math.max(0, sy + dy));
        const o = (yy * w + xx) * 4;
        vals.push(0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]);
      }
      vals.sort((a, b) => a - b);
      return vals[12] / 255;
    };
    const out = { band: null, profile: [], refs: {} };
    if (r.band) {
      const { sx0, sx1, sy0, sy1 } = r.band.rect;
      const cx0 = Math.max(0, sx0), cx1 = Math.min(w - 1, sx1);
      const cy0 = Math.max(0, sy0), cy1 = Math.min(h - 1, sy1);
      const total = Math.max(1, Math.ceil((sx1 - sx0 + 1) / 2) * Math.ceil((sy1 - sy0 + 1) / 2));
      const lumas = [];
      let inFrame = 0, matched = 0;
      for (let sy = cy0; sy <= cy1; sy += 2) {
        for (let sx = cx0; sx <= cx1; sx += 2) {
          const l = lum(sx, sy);
          lumas.push(l);
          inFrame++;
          if (sigIn !== null && Math.abs(l - sigIn) <= tol) matched++;
        }
      }
      lumas.sort((a, b) => a - b);
      const med = lumas.length ? lumas[Math.floor(lumas.length / 2)] : null;
      out.band = {
        rect: r.band.rect,
        cornersNdc: r.band.cornersNdc,
        pxInFrame: inFrame,
        pxTotalQuad: total,
        inFrameFrac: Math.round((inFrame / total) * 1000) / 1000,
        bandMedian: med === null ? null : Math.round(med * 1000) / 1000,
        bandPxMatched: matched,
        matchedFrac: inFrame ? Math.round((matched / inFrame) * 1000) / 1000 : 0,
      };
    }
    for (const p of r.profile) {
      if (!p.inFrame) { out.profile.push({ z: p.z, inFrame: false, blocked: p.blocked, luma: null }); continue; }
      out.profile.push({ z: p.z, inFrame: true, blocked: p.blocked, luma: Math.round(lum(p.sx, p.sy) * 1000) / 1000 });
    }
    for (const [name, ref] of Object.entries(r.refs)) {
      out.refs[name] = { blocked: ref.blocked, luma: Math.round(lum(ref.sx, ref.sy) * 1000) / 1000 };
    }
    return out;
  }, [sel, sig, BAND_TOL]);

  // Stand 1: tief-sued zuerst messen → Band-Signatur (Ground Truth, unverdeckt).
  const order = ["tief-sued", "overview", "sued-game"];
  for (const name of order) {
    const view = STANDS.find((s) => s.name === name);
    await page.evaluate(([cam, pose]) => {
      window.__lf3d.sight.setCamera(cam);
      window.__lf3d.sight.setPose(pose[0], pose[1]);
    }, [view.cam, view.pose]);
    await page.waitForTimeout(700); // Frames für Kamera-/Sim-Update

    const heights = await page.evaluate(([x, z]) => {
      // Feldböden für Profil/fieldRef (heightNearest-Replik über fieldProbe)
      const out = {};
      for (const zz of [3, 2, 1, 0.5, 1.5]) out[zz] = window.__lf3d.fieldProbe(x, zz).h;
      out.anchor = window.__lf3d.fieldProbe(x, z).h;
      return out;
    }, [view.pose[0], view.pose[1]]);

    const cam = view.cam === "game"
      ? gameCam(view.pose, heights.anchor, lowResH)
      : { eye: OVERVIEW.eye, target: OVERVIEW.target, fov: OVERVIEW.fov };
    const basis = camBasis(cam.eye, cam.target);
    const req = buildRequest(view, cam, basis, (_x, z) => heights[z] ?? 0);

    // 1. Aufruf ohne Signatur → Band-Median (tief-sued liefert die Signatur als
    //    Ground Truth); 2. Aufruf mit Signatur → matchedFrac je Stand.
    const first = await measure(req, null);
    const sig = name === "tief-sued" ? first.band?.bandMedian ?? null : result.bandSig;
    if (name === "tief-sued") result.bandSig = sig;
    const meas = await measure(req, sig);
    meas.frameFloor = {
      feldY0: frameFloorZ(cam, basis, 0),
      aussenboden: frameFloorZ(cam, basis, FLOOR_Y),
    };
    meas.visZMax = visZMax(cam);
    // Band vs. offenes Moorwasser (Referenz z=−6): Distanz der Band-Signatur zur
    // Außenboden-Referenz. Klein (< 0.02) = Band auch im Frame NICHT als Band
    // identifizierbar (matchedFrac allein ist dann nicht aussagekräftig).
    meas.bandDistinct =
      meas.band?.bandMedian != null && meas.refs.floorRef
        ? round3(Math.abs(meas.band.bandMedian - meas.refs.floorRef.luma))
        : null;
    meas.pose = { x: view.pose[0], z: view.pose[1], cam: view.cam };
    meas.eye = cam.eye.map(round3);
    result.stands[name] = meas;

    // Beleg-Shot (WebGL-Canvas = erstes <canvas>)
    const data = await page.evaluate(() => document.querySelectorAll("canvas")[0].toDataURL("image/png"));
    writeFileSync(resolve(OUT, `${TAG}-${name}.png`), Buffer.from(data.split(",")[1], "base64"));
  }

  // Pass: Renderer gültig, keine jsErrors, tief-sued macht das Band messbar.
  const deep = result.stands["tief-sued"];
  const deepBand = deep?.band;
  result.deepGate = {
    inFrame: Boolean(deepBand && deepBand.pxInFrame > 0),
    pxInFrame: deepBand?.pxInFrame ?? 0,
    matchedFrac: deepBand?.matchedFrac ?? 0,
  };
  result.pass =
    result.rendererValid &&
    result.deepGate.inFrame &&
    result.deepGate.pxInFrame >= GATE.pxInFrameMin &&
    result.deepGate.matchedFrac >= GATE.matchedFracMin;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  bandSig: result.bandSig,
  deepGate: result.deepGate,
  stands: Object.fromEntries(Object.entries(result.stands).map(([k, v]) => [k, {
    band: v.band ? { pxInFrame: v.band.pxInFrame, inFrameFrac: v.band.inFrameFrac, bandMedian: v.band.bandMedian, matchedFrac: v.band.matchedFrac } : null,
    bandDistinct: v.bandDistinct, frameFloor: v.frameFloor, visZMax: v.visZMax,
  }])),
  errors: result.errors,
  renderer: result.rendererString,
}, null, 2));
process.exit(result.pass ? 0 : 1);

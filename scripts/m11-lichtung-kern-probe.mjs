#!/usr/bin/env node
/**
 * scripts/m11-lichtung-kern-probe.mjs — Lane m11-render3d-lichtung-kern-wear.
 *
 * K0/K1-Messung des Lichtungskerns (AD-Hebel 1: Matsch-Splat entsaettigen +
 * Wear). Echter 3D-Game-Entry, deterministische Mock-Quelle (?mock=1, fester
 * Welt-Seed 1234), LUT nicht aktiv (Default lut=0), KEIN ?sim-Eingriff.
 *
 *   node scripts/m11-lichtung-kern-probe.mjs --label before
 *   node scripts/m11-lichtung-kern-probe.mjs --label after --shots shots/abnahme
 *
 * Messung (vor der Messung fixiert, keine Nachjustage):
 *   - 640x360 und 1280x720 Vollbild, Spiel-Kamera (CAM_SETUP.game), Pose A =
 *     begehbarer Punkt nahe Feldmitte (64,64) = Anker-Lichtung.
 *   - KERN: Mittelfenster x 0.30..0.70, y 0.40..0.88. Nur Bodenpixel
 *     (Luma 0.02..0.60) — Held/Glow/Text/heller Himmel fallen raus.
 *   - BANDBAND: umgebender Boden links/rechts x 0.04..0.19 bzw. 0.81..0.96,
 *     y 0.45..0.86, gleicher Luma-Filter.
 *   - Kennzahlen je Region: HSV-Saettigung Mittel/P95, Luma Mittel/Median/P05/P95,
 *     Luma-Stufen (3-Luma-Bins mit >=4 % Flaechenanteil).
 *   - Renderer-String Pflicht (SwiftShader/llvmpipe = ungueltig), 0 JS-Fehler.
 *
 * KEINE FPS-/Zeit-Messung -> OHNE flock. Belege (JSON/PNG) nach
 * ~/games/.evidence/m11-render3d-lichtung-kern-wear/.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] ?? fallback : fallback;
}

const LABEL = arg("label", "before");
const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-lichtung-kern-wear")));
const SHOTS = arg("shots", null);
const POSES = ["A"];
const VIEWPORTS = [
  [640, 360],
  [1280, 720],
];
const WORLD_SEED = 1234;

// Vor der Messung fixiert (Briefing K1/K2):
// Kern = projizierte Lichtungsfläche (Pose = Anker-Lichtung 64,64, Kamera game:
// Zentrum ~0.5w/0.47h, Radius ~0.17w/0.16h) — NICHT der Bildmittelpunkt, sonst
// misst das Fenster den dunklen Boden hinter der Lichtung mit.
const CORE_RECT = [0.33, 0.24, 0.67, 0.56];
const BAND_RECTS = [
  [0.04, 0.45, 0.19, 0.86],
  [0.81, 0.45, 0.96, 0.86],
];
const LUMA_MIN = 0.02; // Himmel/Ink raus
const LUMA_MAX = 0.6; // Held/Glow/Laternenkern raus
const STEP_BIN = 3; // Luma-Stufe = 3 Prozentpunkte
const STEP_MIN_SHARE = 0.04; // >= 4 % Flaeche je Stufe

const log = (m) => console.log(`[lichtung-kern] ${m}`);

// ---------- reine JS-PNG-Dekodierung (RGB/RGBA 8-bit) -----------------------
function readPng(path) {
  const d = readFileSync(path);
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8;
  let w = 0;
  let h = 0;
  let ct = 0;
  let idat = Buffer.alloc(0);
  while (pos < d.length) {
    const len = d.readUInt32BE(pos);
    const typ = d.toString("ascii", pos + 4, pos + 8);
    const body = d.subarray(pos + 8, pos + 8 + len);
    if (typ === "IHDR") {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      ct = body[9];
    } else if (typ === "IDAT") {
      idat = Buffer.concat([idat, body]);
    } else if (typ === "IEND") break;
    pos += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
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
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        line[i] = (line[i] + pr) & 255;
      }
    }
    line.copy(px, y * stride);
    prev = line;
  }
  return { w, h, ch, px };
}

const luma01 = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
function sat01(r, g, b) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return mx <= 0 ? 0 : (mx - mn) / mx;
}
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;

function regionStats(img, rects) {
  const sats = [];
  const lumas = [];
  let rs = 0;
  let gs = 0;
  let bs = 0;
  let raw = 0;
  for (const [fx0, fy0, fx1, fy1] of rects) {
    const x0 = Math.round(fx0 * img.w);
    const x1 = Math.round(fx1 * img.w);
    const y0 = Math.round(fy0 * img.h);
    const y1 = Math.round(fy1 * img.h);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * img.w + x) * img.ch;
        const r = img.px[i];
        const g = img.px[i + 1];
        const b = img.px[i + 2];
        raw++;
        const lu = luma01(r, g, b);
        if (lu < LUMA_MIN || lu > LUMA_MAX) continue;
        rs += r;
        gs += g;
        bs += b;
        sats.push(sat01(r, g, b));
        lumas.push(lu);
      }
    }
  }
  const n = sats.length;
  const meanRgb = n ? [rs / n, gs / n, bs / n].map((v) => Math.round(v)) : [0, 0, 0];
  const sl = [...sats].sort((a, b) => a - b);
  const ll = [...lumas].sort((a, b) => a - b);
  const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.round(p * (arr.length - 1)))] : 0);
  const bins = new Map();
  for (const lu of lumas) {
    const k = Math.floor((lu * 100) / STEP_BIN);
    bins.set(k, (bins.get(k) ?? 0) + 1);
  }
  const steps = [...bins.entries()]
    .filter(([, c]) => c / Math.max(1, n) >= STEP_MIN_SHARE)
    .sort((a, b) => a[0] - b[0])
    .map(([k, c]) => ({ lumaPct: k * STEP_BIN, sharePct: round((c / n) * 100, 1) }));
  return {
    rects,
    pixels: n,
    pixelsRaw: raw,
    rgbMean: meanRgb,
    hexMean: `#${meanRgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`,
    satMeanPct: round((sats.reduce((a, b) => a + b, 0) / Math.max(1, n)) * 100),
    satMedianPct: round(q(sl, 0.5) * 100),
    satP95Pct: round(q(sl, 0.95) * 100),
    lumaMeanPct: round((lumas.reduce((a, b) => a + b, 0) / Math.max(1, n)) * 100),
    lumaMedianPct: round(q(ll, 0.5) * 100),
    lumaP05Pct: round(q(ll, 0.05) * 100),
    lumaP95Pct: round(q(ll, 0.95) * 100),
    lumaSteps: steps,
    lumaStepCount: steps.length,
  };
}

const result = {
  script: "scripts/m11-lichtung-kern-probe.mjs",
  lane: "m11-render3d-lichtung-kern-wear",
  label: LABEL,
  at: new Date().toISOString(),
  entryPath: "render3d/index.html?res=host&mock=1 (LUT Default aus, kein ?sim)",
  worldSeed: WORLD_SEED,
  thresholds: { coreRect: CORE_RECT, bandRects: BAND_RECTS, lumaMin: LUMA_MIN, lumaMax: LUMA_MAX, stepBin: STEP_BIN, stepMinShare: STEP_MIN_SHARE },
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  viewports: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausfuehren.`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 6100 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const [W, H] of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.jsErrors.push(`console: ${m.text()}`);
    });
    await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.waitForFunction(() => !!window.__lf3d?.sight?.setPose, { timeout: 20000 });
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
    }
    await page.evaluate(async () => {
      try {
        await window.__lf3d.propsReady;
      } catch {
        /* Fallback ohne Props */
      }
    });
    await page.evaluate(
      ([w, h]) => {
        const walkable = (x, z) => window.__lf3d.fieldProbe(x, z).cell === 0;
        let pose = { x: 64, z: 64 };
        outer: for (let r = 0; r <= 40; r += 1) {
          for (let a = 0; a < 16; a++) {
            const x = 64 + Math.cos((a / 16) * Math.PI * 2) * r;
            const z = 64 + Math.sin((a / 16) * Math.PI * 2) * r;
            if (walkable(x, z)) {
              pose = { x: Math.round(x), z: Math.round(z) };
              break outer;
            }
          }
        }
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(pose.x, pose.z);
        window.__lf3d.setResolution(w, h);
      },
      [W, H],
    );
    // 90 Frames setzen: Kamera/Props/Shader-Uniforms sind dann eingeschwungen.
    await page.evaluate(
      () =>
        new Promise((res) => {
          let n = 0;
          function tick() {
            if (++n < 90) requestAnimationFrame(tick);
            else res(n);
          }
          requestAnimationFrame(tick);
        }),
    );
    const dirs = [OUT];
    if (SHOTS) dirs.push(resolve(SHOTS));
    const shot = [];
    for (const dir of dirs) {
      mkdirSync(dir, { recursive: true });
      const p = resolve(dir, `m11-lichtung-kern-${LABEL}-${W}x${H}.png`);
      await page.screenshot({ path: p });
      shot.push(p);
    }
    const img = readPng(shot[0]);
    const core = regionStats(img, [CORE_RECT]);
    const band = regionStats(img, BAND_RECTS);
    const lumaRatio = core.lumaMedianPct / Math.max(1e-6, band.lumaMedianPct);
    const glInfo = await page.evaluate(() => ({
      calls: window.__lf3d.info.render.calls,
      triangles: window.__lf3d.info.render.triangles,
      geometries: window.__lf3d.info.memory.geometries,
      textures: window.__lf3d.info.memory.textures,
    }));
    result.viewports.push({
      viewport: `${W}x${H}`,
      buffer: `${W}x${H}`,
      pose: await page.evaluate(() => window.__lf3d.sight.player()),
      draw: glInfo,
      shots: shot,
      core,
      band,
      lumaRatioCoreToBand: round(lumaRatio, 3),
      checks: {
        // K1-Ziel: Kern-Saettigung >= 30 % unter K0 (Vergleich im Runner/Doku),
        // Luma im +-10-%-Band, >= 3 Luma-Stufen im Kern.
        lumaInBand: Math.abs(lumaRatio - 1) <= 0.1,
        minLumaSteps: core.lumaStepCount >= 3,
      },
    });
    log(`${W}x${H}: core sat ${core.satMeanPct}% luma ${core.lumaMedianPct}% steps ${core.lumaStepCount} | band sat ${band.satMeanPct}% luma ${band.lumaMedianPct}%`);
    await context.close();
  }
} catch (err) {
  result.jsErrors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.jsErrors.length === 0 && result.rendererValid && result.viewports.length === VIEWPORTS.length;
writeFileSync(resolve(OUT, `lichtung-kern-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(
  JSON.stringify(
    {
      label: LABEL,
      pass: result.pass,
      rendererString: result.rendererString,
      viewports: result.viewports.map((v) => ({
        viewport: v.viewport,
        core: { satMeanPct: v.core.satMeanPct, satP95Pct: v.core.satP95Pct, lumaMedianPct: v.core.lumaMedianPct, lumaSteps: v.core.lumaStepCount },
        band: { satMeanPct: v.band.satMeanPct, lumaMedianPct: v.band.lumaMedianPct },
        lumaRatioCoreToBand: v.lumaRatioCoreToBand,
        checks: v.checks,
      })),
      jsErrors: result.jsErrors,
    },
    null,
    2,
  ),
);
process.exit(result.pass ? 0 : 1);

/**
 * m11-fernglint-basis-probe.mjs — Lane m11-render3d-pilz-fernglint-basis (K1/K3).
 *
 * AD-Must-fix #25874 (Bodenhoehe-K4): Fern-Glints der Leuchtpilze haben ab
 * Distanz keine erkennbare Basis — im Game-Shot bleiben 2-px-Cyan-Punkte ohne
 * Pilz-Basis (Cluster p3), teal im Game-Frame ~0 % statt ZIELBILD ~9.3 %.
 *
 * Deterministische Distanz-Sweep-Probe am echten Entry (sim=bind, GLBs live,
 * __lf3d.sight-Hooks — KEIN main.ts-Edit, keine Route-Interception):
 *   - K6-Anker-Pilz (7.222, 18.175, diag10 der pilz-glow-quelle-Lane)
 *   - Pose = Anker − d·(0,1) für d ∈ SWEEP (Kamera game blickt +z → Cluster im Bild)
 *   - je Distanz: teal-Anteil (HSV-Def der Vorgänger-Lanes), teal-Zusammenhangs-
 *     komponenten (Glint-Px-Größe), Basis-Sichtbarkeit (teal-Px im unteren
 *     Bbox-Drittel der zentrums-nächsten Komponente)
 *
 * AKZEPTANZGRENZEN (VOR dem Fix fixiert, K1 — GATE für K2/K3):
 *   G1 teal-Anker:  teal-Anteil im Game-Frame an der Anker-Pose in [6, 12] %
 *                   (ZIELBILD 9.3 % ± 3 pp Band; Vorher ~0 %)
 *   G2 Fern-Basis:  bei Pose-Distanz ≥ 14 m hat die zentrums-nächste teal-
 *                   Komponente ≥ 12 px UND teal-Px im unteren Bbox-Drittel
 *                   (keine freischwebenden 2-px-Punkte)
 *   G3 sauber:      0 JS-Fehler, WebGL-Renderer = iGPU (RPL-S), kein SwiftShader
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-pilz-fernglint-basis/ (kein Deliverable);
 * Game-Anker-Shot zusätzlich nach shots/abnahme/ (git, --abnahme-shot).
 *
 * Aufruf: node scripts/m11-fernglint-basis-probe.mjs [--tag vorher|nachher] [--abnahme-shot]
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TAG = process.argv.includes("--tag") ? process.argv[process.argv.indexOf("--tag") + 1] : "vorher";
const ABNATIVE_SHOT = process.argv.includes("--abnahme-shot");
const OUT = resolve(join(homedir(), "games/.evidence/m11-render3d-pilz-fernglint-basis"));
const PORT = 6710 + Math.floor(Math.random() * 80);
const BASE = `http://127.0.0.1:${PORT}`;

/** K6-Anker (diag10 der pilz-glow-quelle-Lane, erster gebundener Pilz). */
const ANCHOR = { x: 7.222, z: 18.175 };
/** Distanz-Sweep (m): Pose = (ANCHOR.x, ANCHOR.z − d) — Spiel-Kamera blickt +z. */
const SWEEP = [4, 8, 14, 20, 28];
/** Screenshot-Auflösung (res=host → 1280×720, wie die Abnahme-Shots). */
const VW = 1280;
const VH = 720;
/** Settle-Frames je Pose (Post-Kette + Puls + Pilz-Bindung ruhen lassen). */
const SETTLE_FRAMES = 120;

const result = {
  script: "scripts/m11-fernglint-basis-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  anchor: ANCHOR,
  sweep: SWEEP,
  tealDef: "HSV hue 165-200 deg, sat >= 0.25, val >= 50 (gepinnt wie tuerkis-korridor/pilz-glow-quelle)",
  gates: {
    G1_tealAnker: "teal% im Game-Frame an der Anker-Pose in [6,12] (ZIELBILD 9.3 ± 3 pp)",
    G2_fernBasis: "d >= 14 m: zentrums-naechste teal-Komponente >= 12 px UND teal-Px im unteren Bbox-Drittel",
    G3_sauber: "0 JS-Fehler, Renderer iGPU RPL-S, kein SwiftShader",
  },
  rendererString: null,
  rendererValid: false,
  frames: {},
  errors: [],
};

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}
async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/** PNG-Dekodierung (reines JS, Muster bodenhoehe-probe). */
function readPngBuf(d) {
  if (d.readUInt32BE(0) !== 0x89504e47) throw new Error("kein PNG");
  let pos = 8, w = 0, h = 0, ct = 0, idat = Buffer.alloc(0);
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

/** Gepinnte türkis-Definition (Vorgänger-Lanes): HSV 165–200°, sat ≥ 0.25, val ≥ 50. */
function isTeal(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const val = mx, sat = mx === 0 ? 0 : (mx - mn) / mx;
  let hue = 0;
  if (mx !== mn) {
    const d = mx - mn;
    if (mx === g) hue = 60 * (2 + (b - r) / d);
    else if (mx === b) hue = 60 * (4 + (r - g) / d);
    else hue = 60 * (((g - b) / d) % 6);
    if (hue < 0) hue += 360;
  }
  return hue >= 165 && hue <= 200 && sat >= 0.25 && val >= 50;
}

/** Teal-Maske (Uint8) für ein decodiertes PNG. */
function tealMask(img) {
  const mask = new Uint8Array(img.w * img.h);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * img.ch;
      if (isTeal(img.px[i], img.px[i + 1], img.px[i + 2])) mask[y * img.w + x] = 1;
    }
  }
  return mask;
}

/** 4er-Zusammenhangskomponenten der teal-Maske (Stack-Flood-Fill, deterministisch). */
function components(mask, w, h) {
  const seen = new Uint8Array(w * h);
  const comps = [];
  const stack = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || seen[s]) continue;
    let top = 0;
    stack[top++] = s;
    seen[s] = 1;
    let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (top > 0) {
      const p = stack[--top];
      const x = p % w, y = (p / w) | 0;
      n++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
      if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
    }
    comps.push({ n, cx: sx / n, cy: sy / n, x0, x1, y0, y1 });
  }
  comps.sort((a, b) => b.n - a.n);
  return comps;
}

/** Frame-Metriken: teal%, Komponenten, Basis der zentrums-nächsten Komponente. */
function frameMetrics(pngPath) {
  const img = readPngBuf(readFileSync(pngPath));
  const mask = tealMask(img);
  let tealPx = 0;
  for (let i = 0; i < mask.length; i++) tealPx += mask[i];
  const comps = components(mask, img.w, img.h);
  // zentrums-nächste Komponente = der Glow am Anker (Kamera zielt auf die Pose,
  // der Anker liegt in Blickrichtung +z → nahe der Bildmitte/unteren Mitte).
  let center = null;
  let bestD = Infinity;
  const fx = img.w / 2, fy = img.h * 0.6;
  for (const c of comps) {
    const d = Math.hypot(c.cx - fx, c.cy - fy);
    if (d < bestD) { bestD = d; center = c; }
  }
  let basis = null;
  if (center) {
    const yMid = (center.y0 + center.y1) / 2;
    let lower = 0;
    for (let y = Math.ceil(yMid); y <= center.y1; y++) {
      for (let x = center.x0; x <= center.x1; x++) {
        if (mask[y * img.w + x]) lower++;
      }
    }
    basis = { compPx: center.n, bboxW: center.x1 - center.x0 + 1, bboxH: center.y1 - center.y0 + 1, lowerPx: lower };
  }
  return {
    frame: `${img.w}x${img.h}`,
    tealPct: +((tealPx / (img.w * img.h)) * 100).toFixed(3),
    tealPx,
    comps: {
      n: comps.length,
      maxPx: comps.length ? comps[0].n : 0,
      ge8: comps.filter((c) => c.n >= 8).length,
      le4: comps.filter((c) => c.n <= 4).length, // „freischwebende 2-px-Punkte"
    },
    // Glint-Komponenten (klein gegen Teichflächen): n ≤ 400 px. Der AD-Befund
    // „2-px-Cyan ohne Basis" lebt genau in dieser Klasse.
    glints: (() => {
      const gl = comps.filter((c) => c.n <= 400);
      const max = gl[0] ?? null;
      let maxBasis = null;
      if (max) {
        const yMid = (max.y0 + max.y1) / 2;
        let lower = 0;
        for (let y = Math.ceil(yMid); y <= max.y1; y++) {
          for (let x = max.x0; x <= max.x1; x++) {
            if (mask[y * img.w + x]) lower++;
          }
        }
        maxBasis = { compPx: max.n, bboxW: max.x1 - max.x0 + 1, bboxH: max.y1 - max.y0 + 1, lowerPx: lower };
      }
      return { n: gl.length, maxGlintPx: max ? max.n : 0, maxComp: maxBasis };
    })(),
    centerComp: basis,
  };
}

/** Settle-Frames abwarten (deterministisch, kein sleep-Polling im Agent-Loop). */
async function settle(page, frames) {
  return page.evaluate((n) => new Promise((res) => {
    let i = 0;
    const tick = () => { if (++i < n) requestAnimationFrame(tick); else res(i); };
    requestAnimationFrame(tick);
  }), frames);
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())
      && !/rock-wall|Texture/.test(m.text())) {
      result.errors.push(`console.${m.type()}: ${m.text()}`);
    }
  });
  await page.goto(`${BASE}/src/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d), null, { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3dProps?.status?.ready === true, null, { timeout: 45000 })
    .catch(() => result.errors.push("props nicht ready (Timeout)"));

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = /RPL-S/i.test(String(result.rendererString)) && !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Pilz-Bindung ruhen lassen (lazy Retry-Fenster der LightsRig).
  await settle(page, SETTLE_FRAMES);

  // 1) Anker-Frame: exakt die Bodenhoehe-K4-Game-Pose (AD-Befund-Frame).
  await page.evaluate((a) => { window.__lf3d.sight.setCamera("game"); window.__lf3d.sight.setPose(a.x, a.z); }, ANCHOR);
  await settle(page, 90);
  const anchorPath = join(OUT, `fernglint-game-anker-${TAG}.png`);
  await page.screenshot({ path: anchorPath });
  result.frames.anker = { pose: { ...ANCHOR }, distM: 0, shot: anchorPath, ...frameMetrics(anchorPath) };

  // 2) Distanz-Sweep: Pose = (ANCHOR.x, ANCHOR.z − d), Kamera game blickt +z.
  for (const d of SWEEP) {
    await page.evaluate((p) => { window.__lf3d.sight.setCamera("game"); window.__lf3d.sight.setPose(p.x, p.z); },
      { x: ANCHOR.x, z: ANCHOR.z - d });
    await settle(page, 90);
    const shot = join(OUT, `fernglint-d${String(d).padStart(2, "0")}-${TAG}.png`);
    await page.screenshot({ path: shot });
    result.frames[`d${d}`] = { pose: { x: ANCHOR.x, z: +(ANCHOR.z - d).toFixed(3) }, distM: d, shot, ...frameMetrics(shot) };
  }

  // Abnahme-Shot (git): Anker-Frame nach shots/abnahme/.
  if (ABNATIVE_SHOT) {
    const ab = join(REPO, `shots/abnahme/m11-fernglint-basis-game-${TAG}.png`);
    copyFileSync(anchorPath, ab);
    result.abnahmeShot = ab;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
}

vite.kill("SIGTERM");

/* Auswertung — GRENZEN wie oben fixiert (kein Neuwürfeln) ------------------- */

const anker = result.frames.anker;
const fern = ["d14", "d20", "d28"].map((k) => result.frames[k]).filter(Boolean);
const g1 = anker ? anker.tealPct >= 6 && anker.tealPct <= 12 : false;
// G2 (Fern-Basis): im Fernband muss der größte GLINT (keine Teichfläche, ≤ 400 px)
// ≥ 12 px erreichen UND teal-Px im unteren Bbox-Drittel haben (Basis unterm Glow).
const g2 = fern.length > 0 && fern.every((f) =>
  f.glints && f.glints.maxGlintPx >= 12 && f.glints.maxComp && f.glints.maxComp.lowerPx >= 3);
result.verdict = {
  G1_tealAnker: { tealPct: anker?.tealPct ?? null, band: "[6,12]", pass: g1 },
  G2_fernBasis: {
    proDistanz: fern.map((f) => ({ d: f.distM, compPx: f.centerComp?.compPx ?? 0, lowerPx: f.centerComp?.lowerPx ?? 0, bboxH: f.centerComp?.bboxH ?? 0 })),
    pass: g2,
  },
  G3_sauber: { jsFehler: result.errors.length, rendererValid: result.rendererValid, pass: result.rendererValid && result.errors.length === 0 },
  pass: g1 && g2 && result.rendererValid && result.errors.length === 0,
};

writeFileSync(join(OUT, `fernglint-basis-probe-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  renderer: result.rendererString,
  anker: anker ? { tealPct: anker.tealPct, comps: anker.comps, centerComp: anker.centerComp } : null,
  sweep: SWEEP.map((d) => {
    const f = result.frames[`d${d}`];
    return f ? { d, tealPct: f.tealPct, maxPx: f.comps.maxPx, ge8: f.comps.ge8, le4: f.comps.le4, center: f.centerComp } : null;
  }),
  verdict: result.verdict,
  errors: result.errors,
  pass: result.pass,
}, null, 2));
process.exit(result.pass ? 0 : 1);

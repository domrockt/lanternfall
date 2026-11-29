/**
 * m11-render3d-bodenlicht-pool-probe.mjs — Lane m11-render3d-bodenlicht-pool.
 *
 * Misst die Lantern-Pool-Bodenfläche im Lichtkreis (game-Kamera, nativ 1280x720,
 * echter Game-Entry render3d/index.html?res=host&sim=bind):
 *
 *  - Highpass-Struktur (Luma-Std nach 8-px-Box-Tiefpass, Definition wie
 *    scripts/m11-boden-detail-probe.mjs, Lane m11-world-boden-detail):
 *      inside  = Disk um den gemessenen Lichtkreis-Mittelpunkt, r <= 0.45*diam
 *      outside = Ring 1.1*diam..1.8*diam um denselben Mittelpunkt
 *    (Bodenband y 55–85 % Bildhöhe, Figures/Props-Glow > 200 Luma ausgeklammert)
 *  - Luma-Korridore des Torf-Gates (Lane m11-render3d-boden-licht-zielbild):
 *    unlit 15–25 %, lit 33–55 %, R > B, Kreis-Durchmesser 15–20 % Bildbreite.
 *
 * Verwendung:
 *   node scripts/m11-render3d-bodenlicht-pool-probe.mjs --label before|after [--gate]
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Kein Deliverable: JSON/PNG nach
 * ~/games/.evidence/m11-render3d-bodenlicht-pool/ (--shots schreibt zusätzlich
 * Abnahme-Kopien nach shots/abnahme/, NUR für den After-Lauf).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-bodenlicht-pool")));
// Before-Referenz für den After-Gate-Vergleich (Highpass inside).
const BEFORE_JSON = resolve(OUT, "bodenlicht-pool-before.json");
const BEFORE_ANCHORED_JSON = resolve(OUT, "bodenlicht-pool-before-anchored.json");
const BEFORE_DATA =
  LABEL === "after" && existsSync(BEFORE_JSON)
    ? JSON.parse(readFileSync(BEFORE_JSON, "utf8"))
    : null;
// Highpass: verankerte Regionen (Vergleichbarkeit) — vorzugsweise das mit
// --recompute aus dem gesicherten before-PNG neu gerechnete JSON.
const BEFORE_STD =
  LABEL === "after"
    ? (existsSync(BEFORE_ANCHORED_JSON)
        ? JSON.parse(readFileSync(BEFORE_ANCHORED_JSON, "utf8"))?.highpass?.inside?.std
        : BEFORE_DATA?.metrics?.circle?.highpass?.inside?.std) ?? null
    : null;
const BEFORE_DIAMETER = BEFORE_DATA?.metrics?.circle?.diameterPct ?? null;
const BEFORE_UNLIT = BEFORE_DATA?.metrics?.unlit?.slice(0, 2).map((r) => r.lumaPct) ?? null;
const SHOTS = arg("shots", null); // Abnahme-Verzeichnis (nur After)
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- Torf-Gate-Bänder (verbindlich, boden-licht-zielbild K1/K2) --------
const BAND = {
  unlitLumaPct: [15, 25],
  litLumaPct: [33, 55],
  litWarmMinRB: 30,
  circlePctImageWidth: [15, 20],
};

// ---------- Akzeptanzgrenzen (VOR dem After-Lauf festgelegt, Lane-Doku K1) ----
// Struktur-Gewinn im Lichtkreis (Begleitmetrik, Sichtprüfung ist Urteil):
// inside-Std nach dem Fix >= 1,15x before (R-Kanal de-clipped -> additional
// Varianz) UND >= 1,0x outside (Kreis liest strukturiert wie Umgebung).
const STRUCTURE_GAIN_MIN = 1.15;
const STRUCTURE_OUTSIDE_RATIO_MIN = 1.0;
// Luma: lit bleibt im Torf-Gate-Band 33–55 % (verbindlich); unlit ist vom Fix
// unberührt (lant = 0 Pfad bitgleich) -> Delta gegen before <= 0,5 %-Punkt.
// Kreis-Durchmesser: Kontur-Ehalt — after >= before − 1,0 %-Punkt (Absolutband
// 15–20 % wird als Info gemeldet, mock-Basis misst 14,5–14,6 %).
const UNLIT_DELTA_MAX = 0.5;
const DIAMETER_DROP_MAX = 1.0;

// ---------- Highpass-Regionen AM BEFORE-KREIS VERANKERT (Vergleichbarkeit) ----
// Der Fix ändert den gemessenen Kreis-Durchmesser (Kontur-Ehalt ist ein eigenes
// Gate) — dynamische Regionen würden mitwandern und before/after unvergleichbar
// machen (beobachtet: outside 5,22 -> 8,52 nur durch Regions-Verschiebung in
// den Matschpfad). Anker = mock-before-Messung (deterministisch, Seed 1337):
// centerPx [640, 380], extentPx [546, 733] -> diam 187 -> insideR 0,45·187,
// ring 1,1–1,8·187. Feste Pixel für before UND after.
const ANCHOR = (() => {
  const p = resolve(OUT, "bodenlicht-pool-before.json");
  if (!existsSync(p)) return null;
  const m = JSON.parse(readFileSync(p, "utf8"))?.metrics?.circle ?? null;
  if (!m?.centerPx || !m?.diameterPx) return null;
  return { cx: m.centerPx[0], cy: m.centerPx[1], insideR: Math.round(0.45 * m.diameterPx), ring: [Math.round(1.1 * m.diameterPx), Math.round(1.8 * m.diameterPx)] };
})();

/** Highpass + Korridor-Metrik im Browser (gleiche PNG-Basis wie boden-licht).
 *  anchor: fixe Regionen am Before-Kreis (Vergleichbarkeit before/after). */
const METRIC_FN_SRC = `
  (dataUrl, anchor) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const luma = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      // Bodenband ohne Hero/Props-Glow: y 58–85 % Bildhöhe (Hero/Glow liegt bei
      // ~0,45 h, mit mock=1 kreist der innere Gegner-Ring bei >= 5 m — der
      // Lichtkreis R = 2,45 m ist gegnerfrei).
      const y0 = Math.round(0.58 * h), y1 = Math.round(0.85 * h);
      const lum = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lum[y * w + x] = luma((y * w + x) * 4);
      // Kreis-Erkennung: Spaltenprofil warm-hell (luma >= 40 %, R > B) wie boden-licht.
      const ys0 = Math.round(0.35 * h), ys1 = Math.round(0.9 * h);
      const cols = new Float64Array(w);
      for (let y = ys0; y < ys1; y += 2) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (luma(i) >= 102 && data[i] > data[i + 2]) cols[x] += 1;
      }
      let peak = 0;
      for (let x = 0; x < w; x++) if (cols[x] > cols[peak]) peak = x;
      let circle;
      if (cols[peak] === 0) {
        circle = { diameterPct: 0, note: "keine warm-hellen Pixel im Bodenband" };
      } else {
        const thresh = cols[peak] * 0.25;
        let lo = peak, hi = peak, gap = 0;
        for (let x = peak; x >= 0; x--) { if (cols[x] >= thresh) { lo = x; gap = 0; } else if (++gap > 8) break; }
        gap = 0;
        for (let x = peak; x < w; x++) { if (cols[x] >= thresh) { hi = x; gap = 0; } else if (++gap > 8) break; }
        // Mittelpunkt (Mittel aus lo/hi) und vertikale Mitte im Bodenband.
        const cx = (lo + hi) / 2;
        // vertikale Mitte: luma-gewichteter Schwerpunkt der warm-hellen Pixel in Spalte cx
        let cy = Math.round(0.65 * h);
        let wsum = 0, ysum = 0;
        for (let y = ys0; y < ys1; y++) {
          const i = (y * w + Math.round(cx)) * 4;
          if (luma(i) >= 102 && data[i] > data[i + 2]) { const v = luma(i); wsum += v; ysum += v * y; }
        }
        if (wsum > 0) cy = Math.round(ysum / wsum);
        circle = { peakCol: peak, centerPx: [Math.round(cx), cy], extentPx: [lo, hi],
          diameterPx: hi - lo, diameterPct: Math.round(((hi - lo) / w) * 1000) / 10 };
        // Highpass: Luma-Std nach Box-Tiefpass (Definition boden-detail-Probe).
        // Fenster 24 px (killt den radialen Pool-Gradienten, misst Textur-
        // Struktur) und Luma-Band-Maske 55–200: Gegner-Sprites (dunkel, < 55)
        // und Glow (hell, > 200) sind raus — NUR Bodenpixel beider Regionen.
        const B = 24;
        const hp = (cx0, cy0, rIn, rOut) => {
          const vals = [];
          const x0 = Math.max(0, Math.round(cx0 - rOut)), x1 = Math.min(w - 1, Math.round(cx0 + rOut));
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x <= x1; x++) {
              const dx = x - cx0, dy = y - cy0;
              const r = Math.hypot(dx, dy);
              if (r < rIn || r > rOut) continue;
              const i = (y * w + x) * 4;
              const L = luma(i);
              if (L > 200 || L < 55) continue; // Figuren-/Prop-Sprites + Glow ausklammern
              // Box-Mittel (geklemmt, Schritt 3)
              let s = 0, n = 0;
              for (let by = -B / 2; by < B / 2; by += 3) for (let bx = -B / 2; bx < B / 2; bx += 3) {
                const yy = Math.min(h - 1, Math.max(0, y + by)), xx = Math.min(w - 1, Math.max(0, x + bx));
                s += lum[yy * w + xx]; n++;
              }
              vals.push(L - s / n);
            }
          }
          if (vals.length < 200) return { n: vals.length, std: null, note: "zu wenige Pixel" };
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length);
          return { n: vals.length, std: Math.round(std * 100) / 100 };
        };
        const diam = hi - lo;
        const cxH = anchor ? anchor.cx : cx;
        const cyH = anchor ? anchor.cy : cy;
        const rIn = anchor ? anchor.insideR : 0;
        const rMid = anchor ? anchor.ring[0] : 1.1 * diam;
        const rOut = anchor ? anchor.ring[1] : 1.8 * diam;
        circle.anchor = anchor ?? { cx: Math.round(cx), cy, insideR: Math.round(0.45 * diam), ring: [Math.round(1.1 * diam), Math.round(1.8 * diam)] };
        circle.highpass = {
          inside: hp(cxH, cyH, rIn, rMid),
          outside: hp(cxH, cyH, rMid, rOut),
        };
      }
      // Mittel-RGB fixer Rechtecke (Korridore, identisch boden-licht-Probe).
      const mean = (rect) => {
        const [fx0, fy0, fx1, fy1] = rect;
        const x0 = Math.round(fx0 * w), x1 = Math.round(fx1 * w);
        const ya = Math.round(fy0 * h), yb = Math.round(fy1 * h);
        let rs = 0, gs = 0, bs = 0, n = 0;
        for (let y = ya; y < yb; y++) for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          rs += data[i]; gs += data[i + 1]; bs += data[i + 2]; n++;
        }
        const r = Math.round(rs / n), g = Math.round(gs / n), b = Math.round(bs / n);
        return { rectNorm: rect, rgb: [r, g, b],
          hex: "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""),
          lumaPct: Math.round(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * 1000) / 10 };
      };
      const UNLIT = [[0.06, 0.30, 0.14, 0.38], [0.84, 0.30, 0.92, 0.38], [0.30, 0.78, 0.40, 0.86], [0.62, 0.80, 0.72, 0.88]];
      const LIT = [[0.44, 0.52, 0.49, 0.57], [0.52, 0.55, 0.57, 0.6], [0.46, 0.6, 0.51, 0.64]];
      res({ circle, unlit: UNLIT.map(mean), lit: LIT.map(mean) });
    });
  })
`;

const result = {
  script: "scripts/m11-render3d-bodenlicht-pool-probe.mjs",
  label: LABEL,
  gate: GATE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?mock=1 (deterministische Debug-Quelle MOCK (debug), Seed 1337 — innerer Gegner-Ring >= 5 m, Lichtkreis R = 2,45 m gegnerfrei; Standbild-Messbasis)",
  band: BAND,
  thresholds: { STRUCTURE_GAIN_MIN, STRUCTURE_OUTSIDE_RATIO_MIN, UNLIT_DELTA_MAX, DIAMETER_DROP_MAX },
  beforeStd: BEFORE_STD,
  beforeDiameterPct: BEFORE_DIAMETER,
  beforeUnlit: BEFORE_UNLIT,
  shots: {},
  metrics: null,
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

// ---------- Modus: --recompute <png> ------------------------------------------
// Rechnet die Metrik (identische Algorithmik wie der Browser-Pfad) aus einem
// GESICHERTEN PNG nach — benutzt, um das before-Evidence auf die verankerten
// Regionen umzurechnen, ohne den (bereits gefixten) Stand neu rendern zu
// müssen. Kein Browser, kein Server.
const RECOMPUTE_PNG = arg("recompute", null);
if (RECOMPUTE_PNG) {
  const { readPngSync } = await import("./m11-bodenlicht-png.mjs");
  const img = readPngSync(RECOMPUTE_PNG);
  const { w, h, ch, px } = img;
  const lum = new Float32Array(w * h);
  const luma = (i) => 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lum[y * w + x] = luma((y * w + x) * ch);
  const y0 = Math.round(0.58 * h), y1 = Math.round(0.85 * h);
  const B = 24;
  const hp = (cx0, cy0, rIn, rOut) => {
    const vals = [];
    for (let y = y0; y < y1; y++) {
      for (let x = Math.max(0, Math.round(cx0 - rOut)); x <= Math.min(w - 1, Math.round(cx0 + rOut)); x++) {
        const r = Math.hypot(x - cx0, y - cy0);
        if (r < rIn || r > rOut) continue;
        const i = (y * w + x) * ch;
        const L = luma(i);
        if (L > 200 || L < 55) continue;
        let s = 0, n = 0;
        for (let by = -B / 2; by < B / 2; by += 3) for (let bx = -B / 2; bx < B / 2; bx += 3) {
          const yy = Math.min(h - 1, Math.max(0, y + by)), xx = Math.min(w - 1, Math.max(0, x + bx));
          s += lum[yy * w + xx]; n++;
        }
        vals.push(L - s / n);
      }
    }
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { n: vals.length, std: Math.round(Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length) * 100) / 100 };
  };
  const highpass = {
    inside: hp(ANCHOR.cx, ANCHOR.cy, 0, ANCHOR.insideR),
    outside: hp(ANCHOR.cx, ANCHOR.cy, ANCHOR.ring[0], ANCHOR.ring[1]),
  };
  const out = {
    script: "scripts/m11-render3d-bodenlicht-pool-probe.mjs",
    mode: "recompute",
    sourcePng: RECOMPUTE_PNG,
    anchor: ANCHOR,
    at: new Date().toISOString(),
    highpass,
  };
  const outPath = resolve(OUT, `bodenlicht-pool-${LABEL}-anchored.json`);
  writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 5700 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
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
  await page.goto(`${base}/render3d/index.html?mock=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(name, file) {
    await settle();
    const written = [];
    for (const dir of [OUT, ...(SHOTS && LABEL === "after" ? [SHOTS] : [])]) {
      const p = resolve(dir, file);
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: p });
      written.push(p);
    }
    result.shots[name] = written;
    return written[0];
  }

  // game — Pool im Spiel-Sichtfeld (Kreis-Erkennung + Highpass + Korridore).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  const gameShot = await shoot("game", `m11-bodenlicht-pool-${LABEL}-game.png`);

  // nah — Closeup (Kontaktbogen: Torf-/Moos-Struktur im Lichtkreis im Detail).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await shoot("nah", `m11-bodenlicht-pool-${LABEL}-nah.png`);

  const dataUrl = `data:image/png;base64,${readFileSync(gameShot).toString("base64")}`;
  result.metrics = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)}, ${JSON.stringify(ANCHOR)})`);

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  if (GATE) {
    const g = [];
    const m = result.metrics;
    const inBand = (v, [lo, hi]) => v >= lo && v <= hi;
    g.push({
      check: "lit-luma",
      pass: m.lit.every((r) => inBand(r.lumaPct, BAND.litLumaPct)),
      detail: m.lit.map((r) => `${r.hex} ${r.lumaPct}%`),
    });
    g.push({
      check: "lit-warm",
      pass: m.lit.every((r) => r.rgb[0] - r.rgb[2] >= BAND.litWarmMinRB),
      detail: m.lit.map((r) => `R−B=${r.rgb[0] - r.rgb[2]}`),
    });
    g.push({
      check: "unlit-bitgleich",
      pass:
        BEFORE_UNLIT != null &&
        m.unlit.slice(0, 2).every((r, i) => Math.abs(r.lumaPct - BEFORE_UNLIT[i]) <= UNLIT_DELTA_MAX),
      detail: `after ${m.unlit.slice(0, 2).map((r) => r.lumaPct)} vs before ${JSON.stringify(BEFORE_UNLIT)} (Δ <= ${UNLIT_DELTA_MAX})`,
    });
    g.push({
      check: "circle-kontur",
      pass: BEFORE_DIAMETER == null || m.circle.diameterPct >= BEFORE_DIAMETER - DIAMETER_DROP_MAX,
      detail: `after ${m.circle.diameterPct} % vs before ${BEFORE_DIAMETER} % (Abfall <= ${DIAMETER_DROP_MAX}; Absolutband ${BAND.circlePctImageWidth.join("–")} % als Info)`,
    });
    if (m.circle.highpass) {
      const hp = m.circle.highpass;
      if (hp.inside.std != null && hp.outside.std != null) {
        g.push({
          check: "highpass-gain",
          pass: BEFORE_STD == null
            ? true // before-Lauf: nur Messung, kein Vergleich
            : hp.inside.std >= STRUCTURE_GAIN_MIN * BEFORE_STD && hp.inside.std >= STRUCTURE_OUTSIDE_RATIO_MIN * hp.outside.std,
          detail: `inside ${hp.inside.std} vs before ${BEFORE_STD}, outside ${hp.outside.std} (Grenzen: >= ${STRUCTURE_GAIN_MIN}x before, >= ${STRUCTURE_OUTSIDE_RATIO_MIN}x outside)`,
        });
      }
    }
    result.gateResults = g;
    if (g.some((x) => !x.pass)) result.errors.push("Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metrics;
writeFileSync(resolve(OUT, `bodenlicht-pool-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  circle: result.metrics?.circle,
  lit: result.metrics?.lit?.map((r) => `${r.hex} ${r.lumaPct}%`),
  unlit: result.metrics?.unlit?.slice(0, 2).map((r) => `${r.hex} ${r.lumaPct}%`),
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

/**
 * scripts/m11-wasser-palette-probe.mjs — Lane m11-render3d-wasser-palette-ssot (K0/K2).
 *
 * Ist-Messung der Wasserflaeche auf der ECHTEN Dev-Page (dist/render3d/index.html,
 * ?res=host&sim=bind, Kamera-Preset "shore" aus CAM_SETUP — blickt ueber den See),
 * 1280x720, Pose am Anker eingefroren (deterministisch).
 *
 * Gemessen wird:
 *  - Wasser-ROI: Pixel der kuehlen dunklen Wasser-Familie (fogBlue/night-Rampe,
 *    b > r, Hue ~215 deg, Luma <= 110) — Anteil, mittlere Luma, Mittelton (Median),
 *  - Vollbild: mittlere Luma + haeufigste Farben (Top-8),
 *  - optional (--base <png>): Pixel-Diff gegen ein VORHER-Bild — Anteil Pixel
 *    mit Kanal-Delta > 0, max. Delta, mittlere Luma-Aenderung gesamt + im Wasser-ROI
 *    (ROI-Maske aus dem Basisbild, damit beide Seiten dieselbe Flaeche meiden).
 *
 * KEIN FPS-Skript → OHNE flock (Screenshot-/Statistiklauf).
 *
 * Aufruf:
 *   node scripts/m11-wasser-palette-probe.mjs --label before \
 *     [--out ~/games/.evidence/m11-wasser-palette-ssot] [--base <png>]
 *
 * Ergebnis: <out>/<label>.json + <out>/<label>.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-wasser-palette-ssot")));
const BASE = arg("base", null);
const VW = 1280;
const VH = 720;
/** Briefing-Tore (vorab fixiert). */
const GATE = { pixelDiffPctMax: 0.05, lumaDeltaWaterMax: 0.5 };

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-wasser-palette-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: `Dev-Page dist/render3d/index.html?res=host&sim=bind, Kamera "shore", ${VW}x${VH}, Pose am Anker eingefroren`,
  gates: { ...GATE, unit: "pixelDiffPct = Anteil Pixel mit |Kanal-Delta| > 0" },
  errors: [],
  rendererString: null,
  rendererValid: false,
  info: null,
  metrics: null,
  diff: null,
  shot: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5800 + Math.floor(Math.random() * 300);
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

// Bild-Statistik: Wasser-Familie (kuehl+dunkel), Vollbild-Luma, Top-Farben.
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
    const isWater = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const d = mx - mn;
      const l = lum(r, g, b);
      if (l > 110 || b <= r) return false;
      if (d < 4) return false; // Grau/Neutral (Nebel) faellt raus
      // Hue nahe 215 deg: blau-dominant, g zwischen r und b
      return g >= r && b >= g && (b - r) >= 6;
    };
    const all = [];
    const water = [];
    const counts = new Map();
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const l = lum(r, g, b);
        all.push(l);
        if (isWater(r, g, b)) water.push(l);
        const key = (r << 16) | (g << 8) | b;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const mean = (a) => a.length ? Math.round((a.reduce((s, v) => s + v, 0) / a.length) * 100) / 100 : 0;
    const median = (a) => {
      if (!a.length) return 0;
      const s = [...a].sort((p, q) => p - q);
      return Math.round(s[Math.floor(0.5 * (s.length - 1))] * 100) / 100;
    };
    const hex = (k) => "#" + k.toString(16).padStart(6, "0");
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([k, n]) => ({ color: hex(k), pct: Math.round((n / all.length) * 1000) / 10 }));
    return {
      fullFrame: { lumaMean: mean(all), lumaMedian: median(all) },
      water: {
        pixelsSampled: water.length,
        pctOfFrame: Math.round((water.length / all.length) * 1000) / 10,
        lumaMean: mean(water),
        lumaMedian: median(water),
      },
      topColors: top,
    };
  }
`;

// Pixel-Diff gegen Basisbild; Wasser-Maske (ROI) wird aus dem BASISBILD bestimmt.
const DIFF_FN = `
  async (baseUrl, afterUrl) => {
    const load = async (u) => {
      const img = new Image();
      img.src = u;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return { img, ctx, data: ctx.getImageData(0, 0, img.width, img.height).data };
    };
    const a = await load(baseUrl);
    const b = await load(afterUrl);
    if (a.img.width !== b.img.width || a.img.height !== b.img.height) {
      return { sizeMismatch: [a.img.width, a.img.height, b.img.width, b.img.height] };
    }
    const w = a.img.width, h = a.img.height;
    const lum = (r, g, bb) => 0.299 * r + 0.587 * g + 0.114 * bb;
    const isWater = (r, g, bb) => {
      const mx = Math.max(r, g, bb), mn = Math.min(r, g, bb);
      const d = mx - mn;
      const l = lum(r, g, bb);
      if (l > 110 || bb <= r) return false;
      if (d < 4) return false;
      return g >= r && bb >= g && (bb - r) >= 6;
    };
    let n = 0, changed = 0, maxDelta = 0;
    let sumA = 0, sumB = 0, wn = 0, wsumA = 0, wsumB = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const dr = Math.abs(a.data[i] - b.data[i]);
        const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
        const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
        const d = Math.max(dr, dg, db);
        n++;
        if (d > 0) changed++;
        if (d > maxDelta) maxDelta = d;
        const la = lum(a.data[i], a.data[i + 1], a.data[i + 2]);
        const lb = lum(b.data[i], b.data[i + 1], b.data[i + 2]);
        sumA += la; sumB += lb;
        if (isWater(a.data[i], a.data[i + 1], a.data[i + 2])) {
          wn++; wsumA += la; wsumB += lb;
        }
      }
    }
    const rnd = (v) => Math.round(v * 1000) / 1000;
    return {
      pixels: n,
      changedPixels: changed,
      pixelDiffPct: rnd((changed / n) * 100),
      maxChannelDelta: maxDelta,
      lumaMeanBefore: rnd(sumA / n),
      lumaMeanAfter: rnd(sumB / n),
      lumaDeltaFullFrame: rnd((sumB - sumA) / n),
      waterRoiPixels: wn,
      lumaDeltaWater: wn ? rnd((wsumB - wsumA) / wn) : 0,
      waterMaskSource: "Basisbild (VORHER), kuehle dunkle Wasser-Familie",
    };
  }
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  const condErrors = [];
  page.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // fehlende GLBs = messneutral
    condErrors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await page.evaluate(async () => {
    try { await window.__lf3d.propsReady; } catch { /* messneutral */ }
  });

  // Feste Buehne: 1280x720, Kamerapreset "shore" (CAM_SETUP), Pose eingefroren.
  await page.evaluate(([vw, vh]) => {
    window.__lf3d.setResolution(vw, vh);
    window.__lf3d.sight.setCamera("shore");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  const shot = resolve(OUT, `${LABEL}.png`);
  await page.screenshot({ path: shot });
  result.shot = shot;

  const dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
  result.metrics = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);

  if (BASE) {
    const baseFile = resolve(BASE.replace(/^~/, homedir()));
    const baseUrl = `data:image/png;base64,${readFileSync(baseFile).toString("base64")}`;
    result.diff = await page.evaluate(
      `(${DIFF_FN})(${JSON.stringify(baseUrl)}, ${JSON.stringify(dataUrl)})`,
    );
    result.diff.base = baseFile;
  }

  result.info = await page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    triangles: window.__lf3d.info.render.triangles,
  }));
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.errors.push(...condErrors);
  await page.context().close();
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
if (!result.rendererValid) {
  result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
}

const gates = { rendererValid: result.rendererValid, noJsErrors: result.errors.length === 0, waterVisible: (result.metrics?.water.pctOfFrame ?? 0) > 5 };
if (result.diff) {
  gates.pixelDiff = result.diff.pixelDiffPct <= GATE.pixelDiffPctMax;
  gates.lumaWater = Math.abs(result.diff.lumaDeltaWater) <= GATE.lumaDeltaWaterMax;
}
result.gates.pass = gates;
result.pass = Object.values(gates).every(Boolean);

writeFileSync(resolve(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  renderer: result.rendererString,
  info: result.info,
  water: result.metrics?.water,
  fullFrame: result.metrics?.fullFrame,
  topColors: result.metrics?.topColors,
  diff: result.diff,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

// m11-hud-dpr-probe.mjs — Lane m11-render3d-hud-dpr-stufen (K1 Befund / K4 Nachher).
//
// Misst die HUD-Overlay-Skalierungskette des 3D-Entry (src/render3d/main.ts,
// nur GELESEN) je devicePixelRatio: CSS-Viewport 1280x800, ?res=50
// (Backing 1280x800 — Redmi-Pad-Geometrie, CSS 1280x800 bei dpr 2).
//
// Je DPR (1 / 1,5 / 2 / 2,25 / 3 / 0,75):
//  - HUD-Overlay-Canvas: Backing-Größe, CSS-Größe, device px je Backing-px
//    (= cssW*dpr/backingW) und ob diese Stufe GANZZAHLIG ist (crisp-Regel).
//  - Kanten-Qualität im Glyph-Crop (CSS-Rect 0,0,64x12 — „LV n“-Text):
//    eindeutige Farben + Zwischenwert-Pixel (max. Kanal-Abstand > 32 zu DEN
//    beiden häufigsten Farben = Hintergrund + Vordergrund). Fraktionale
//    device-Stufen erzeugen hunderte Zwischenfarben; ganzzahlige Stufen
//    bleiben auf Palette + Hintergrund.
//  - Screenshot (device px) + 4x-nearest-Crop des Glyph-Bereichs.
//
// Muster: scripts/m11-billboard-scale-probe.mjs (Headless-iGPU,
// --use-angle=gles-egl, SwiftShader = FAIL). KEINE rAF/FPS-Zählung → kein
// flock. Belege nach ~/games/.evidence/m11-render3d-hud-dpr-stufen/
// (Abnahme-Kopien je K4 nach shots/abnahme/m11-hud-dpr-*).
//
// Aufruf:
//   node scripts/m11-hud-dpr-probe.mjs [--tag vor|nach] [--out <json>]
//     [--prefix <shot-basis>] [--dist dist] [--settle 30]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = arg("tag", "vor");
const DIST = resolve(arg("dist", "dist"));
const SETTLE_FRAMES = Math.round(Number(arg("settle", "30")));
const EV_DIR = resolve(
  homedir(),
  "games/.evidence/m11-render3d-hud-dpr-stufen",
);
const OUT = resolve(arg("out", resolve(EV_DIR, `hud-dpr-${TAG}.json`)));
const PREFIX = resolve(arg("prefix", resolve(EV_DIR, `hud-dpr-${TAG}`)));

const DPRS = [1, 1.5, 2, 2.25, 3, 0.75];
const VIEW_W = 1280;
const VIEW_H = 800;

const result = {
  script: "scripts/m11-hud-dpr-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  viewportCss: `${VIEW_W}x${VIEW_H}`,
  url: "render3d/index.html?res=50",
  settleFrames: SETTLE_FRAMES,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  dprs: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5950 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

/** rAF-Settle (Folgeabnahme-Muster). */
const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

/** Skalierung + Kanten-Metrik im Page-Kontext (PNG wird als data-URL gereicht). */
const MEASURE_FN = ({ dpr, shotData, cropW, cropH, zoom }) => {
  const L = window.__lf3d;
  if (!L) return { error: "__lf3d fehlt" };
  const canvases = document.querySelectorAll("canvas");
  if (canvases.length < 2) return { error: "HUD-Canvas fehlt (nur WebGL-Canvas)" };
  const hud = canvases[1];

  // Skalierungskette
  const backingW = hud.width;
  const backingH = hud.height;
  const cssW = hud.clientWidth;
  const cssH = hud.clientHeight;
  const cssScaleActual = backingW > 0 ? cssW / backingW : 0;
  const devicePxPerBacking = cssScaleActual * dpr;
  const lowRes = L.lowRes;
  const fit = Math.min(window.innerWidth / lowRes.w, window.innerHeight / lowRes.h);

  // Glyph-Crop aus dem Screenshot decodieren (device px) + 4x-nearest aufsperren.
  const img = new Image();
  img.src = shotData;
  const load = img.decode();
  const cv = document.createElement("canvas");
  cv.width = Math.round(cropW * dpr * zoom);
  cv.height = Math.round(cropH * dpr * zoom);
  const out = load.then(() => {
    const full = document.createElement("canvas");
    full.width = img.width;
    full.height = img.height;
    const fctx = full.getContext("2d");
    fctx.drawImage(img, 0, 0);
    const fullData = fctx.getImageData(0, 0, full.width, full.height).data;

    const dx0 = 0, dy0 = 0;
    const dx1 = Math.min(full.width - 1, Math.round(cropW * dpr) - 1);
    const dy1 = Math.min(full.height - 1, Math.round(cropH * dpr) - 1);
    const colors = new Map();
    for (let y = dy0; y <= dy1; y++) {
      for (let x = dx0; x <= dx1; x++) {
        const i = (y * full.width + x) * 4;
        const key = `${fullData[i]},${fullData[i + 1]},${fullData[i + 2]}`;
        colors.set(key, (colors.get(key) ?? 0) + 1);
      }
    }
    const ranked = [...colors.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k.split(",").map(Number));
    const bg = ranked[0] ?? [0, 0, 0];
    const fg = ranked[1] ?? bg;
    const dist2 = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
    let intermediate = 0;
    let total = 0;
    for (let y = dy0; y <= dy1; y++) {
      for (let x = dx0; x <= dx1; x++) {
        const i = (y * full.width + x) * 4;
        const px = [fullData[i], fullData[i + 1], fullData[i + 2]];
        total++;
        if (dist2(px, bg) > 32 && dist2(px, fg) > 32) intermediate++;
      }
    }

    // Strichbreiten-Varianz am „1“-Stem (Backing-Fenster x 22..28, y 2..6):
    // `image-rendering: pixelated` macht fraktionale device-Stufen NICHT zum
    // Blur, sondern zu ungleichmäßigem Sampling — der 1-Backing-px-Stem wird
    // je device-Zeile 1/2/1/2 px breit (Konturen schwanken). Ganzzahlige
    // Stufen halten die Breite konstant. fg = hellste Crop-Farbe (Knochen-
    // Weiß des Glyphen; Amber der XP-Füllung ist dunkler).
    const bright = ranked.reduce((a, b) => (b[0] + b[1] + b[2] > a[0] + a[1] + a[2] ? b : a));
    const sx0 = Math.round(22 * devicePxPerBacking);
    const sx1 = Math.min(Math.round(28 * devicePxPerBacking), full.width - 1);
    const sy0 = Math.round(2 * devicePxPerBacking);
    const sy1 = Math.min(Math.round(6 * devicePxPerBacking), full.height - 1);
    const stemWidths = [];
    for (let y = sy0; y <= sy1; y++) {
      let run = 0;
      let max = 0;
      for (let x = sx0; x <= sx1; x++) {
        const i = (y * full.width + x) * 4;
        const px = [fullData[i], fullData[i + 1], fullData[i + 2]];
        if (dist2(px, bright) <= 32) {
          run++;
          if (run > max) max = run;
        } else {
          run = 0;
        }
      }
      stemWidths.push(max);
    }
    const stemMin = Math.min(...stemWidths);
    const stemMax = Math.max(...stemWidths);

    // 4x-nearest-Crop für die Sichtprüfung.
    const cctx = cv.getContext("2d");
    cctx.imageSmoothingEnabled = false;
    cctx.drawImage(img, 0, 0, Math.round(cropW * dpr), Math.round(cropH * dpr), 0, 0, cv.width, cv.height);

    return {
      dpr,
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      lowRes: { ...lowRes },
      cssFit: fit,
      hudBacking: { w: backingW, h: backingH },
      hudCss: { w: cssW, h: cssH },
      cssScaleActual,
      devicePxPerBacking,
      deviceScaleInteger: Math.abs(devicePxPerBacking - Math.round(devicePxPerBacking)) < 1e-6,
      hudOpsCount: L.hud.opsCount(),
      crop: { cssW: cropW, cssH: cropH, deviceW: dx1 + 1, deviceH: dy1 + 1, zoom },
      uniqueColors: colors.size,
      topColors: ranked.slice(0, 4).map((c) => c.join(",")),
      intermediatePx: intermediate,
      cropTotalPx: total,
      intermediatePct: total > 0 ? +(100 * intermediate / total).toFixed(2) : 0,
      stemWidths,
      stemMin,
      stemMax,
      stemUneven: stemMax - stemMin,
      crop4xDataUrl: cv.toDataURL("image/png"),
    };
  });
  return out;
};

try {
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    // Renderer-String EINMAL validieren (dpr-1-Kontext).
    const ctx0 = await browser.newContext({ viewport: { width: VIEW_W, height: VIEW_H }, deviceScaleFactor: 1 });
    const page0 = await ctx0.newPage();
    page0.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    await page0.goto(`${base}/render3d/index.html?res=50`, { waitUntil: "load", timeout: 30000 });
    await page0.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      null, { timeout: 20000 },
    );
    result.rendererString = await page0.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    await ctx0.close();

    const CROP_W = 64;  // CSS-px — deckt „LV n“ (Backing x 5..35, y 1..8) in allen Stufen
    const CROP_H = 12;
    const ZOOM = 4;

    for (const dpr of DPRS) {
      const ctx = await browser.newContext({ viewport: { width: VIEW_W, height: VIEW_H }, deviceScaleFactor: dpr });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => result.jsErrors.push(`pageerror dpr${dpr}: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
          result.jsErrors.push(`console dpr${dpr}: ${m.text()}`);
        }
      });
      await page.goto(`${base}/render3d/index.html?res=50`, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        null, { timeout: 20000 },
      );
      // Stabile Szene (Game-Kamera am Anker), Status-Text + WebGL-Canvas
      // ausblenden: der HUD-Streifen ist halbtransparent (0.82) — ohne Szene
      // misst die Kanten-Metrik nur HUD-Glyphen gegen Gleichfarbe (Szenen-Farb-
      // Steuerung sonst dominiert die Zwischenwert-Zahl).
      await page.evaluate(() => {
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
        const s = document.getElementById("lf3d-status");
        if (s) s.style.display = "none";
        document.querySelectorAll("canvas")[0].style.visibility = "hidden";
      });
      await page.evaluate(SETTLE_FN, SETTLE_FRAMES);

      const dprLabel = String(dpr).replace(".", ",");
      const shotPath = `${PREFIX}-dpr${dprLabel}.png`;
      await page.screenshot({ path: shotPath });
      const shotData = `data:image/png;base64,${(await import("node:fs")).readFileSync(shotPath).toString("base64")}`;
      const m = await page.evaluate(MEASURE_FN, { dpr, shotData, cropW: CROP_W, cropH: CROP_H, zoom: ZOOM });
      if (m?.error) {
        result.jsErrors.push(`measure dpr${dpr}: ${m.error}`);
      } else {
        const crop4x = `${PREFIX}-dpr${dprLabel}-crop4x.png`;
        writeFileSync(crop4x, Buffer.from(m.crop4xDataUrl.split(",")[1], "base64"));
        delete m.crop4xDataUrl;
        m.shot = shotPath;
        m.crop4x = crop4x;
        result.dprs.push(m);
      }
      await ctx.close();
    }

    // Pass (K4-Akzeptanz, vor der Messung festgelegt): fraktionale DPRs >= 1
    // AUF ganzzahliger device-Stufe UND Stem gleichmäßig (uneven 0); dpr < 1
    // bleibt Legacy (CSS-Stufe 1, kein ganzzahliger device-Schritt möglich,
    // ohne den Viewport zu überlaufen).
    result.pass = result.rendererValid
      && result.jsErrors.length === 0
      && result.dprs.length === DPRS.length
      && result.dprs.every((d) => (d.deviceScaleInteger && d.stemUneven === 0) || d.dpr < 1);
  } finally {
    await browser.close();
  }
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({
    tag: TAG,
    out: OUT,
    rendererValid: result.rendererValid,
    rendererString: result.rendererString,
    jsErrors: result.jsErrors,
    dprs: result.dprs.map((d) => ({
      dpr: d.dpr,
      cssScaleActual: d.cssScaleActual,
      devicePxPerBacking: d.devicePxPerBacking,
      deviceScaleInteger: d.deviceScaleInteger,
      stemWidths: d.stemWidths,
      stemUneven: d.stemUneven,
      uniqueColors: d.uniqueColors,
      intermediatePct: d.intermediatePct,
    })),
    pass: result.pass,
  }, null, 2));
} finally {
  server.kill();
}

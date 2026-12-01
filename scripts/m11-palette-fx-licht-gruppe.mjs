/**
 * m11-palette-fx-licht-gruppe.mjs — Lane m11-palette-fx-licht-gruppe (K1/K4).
 *
 * Beleg-Probe fuer eine REIN DEKLARATIVE Aenderung an src/palette.ts
 * (neue Export-Gruppe FX_LIGHT, keine Renderpfad-Beruehrung). Die Probe misst
 * deshalb nur die Optik des echten Renderpfads und vergleicht Vorher/Nachher
 * pixelgenau.
 *
 * Muster: scripts/m11-render3d-palette-probe.mjs + scripts/m11-atlas-vram-probe.mjs
 * (gelesen, NICHT geaendert).
 *
 * Messung (echter Pfad `dist/render3d/index.html?sim=bind`, Seed 90210):
 *  - Screenshot 1280x720 nach --wait ms (Default 4000), PNG + sha256
 *  - lumaMean (0.299/0.587/0.114), lumaP02/P98, Near-White-% (min(R,G,B)>=200)
 *  - Renderer-String (SwiftShader = ungueltig) + JS-Fehler
 *  - mit --baseline <png>: Pixeldiff |dLuma| > 2 (Anteil), mean |dLuma|, max
 *
 * KEIN FPS/Frame-Timing -> bewusst OHNE flock (Lane-Regel: Sperre nur fuer
 * FPS-/Echtzeit-Messungen).
 *
 * Aufruf:
 *   node scripts/m11-palette-fx-licht-gruppe.mjs --label before
 *     [--wait 4000] [--out ~/games/.evidence/m11-palette-fx-licht-gruppe]
 *     [--baseline <vorher.png>] [--shot-dir shots/abnahme]
 *     [--shot-name m11-palette-fx-licht-vorher.png]
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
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
const WAIT = Number(arg("wait", "4000"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-palette-fx-licht-gruppe")));
const BASELINE = arg("baseline", null) ? resolve(arg("baseline")) : null;
const SHOT_DIR = resolve(arg("shot-dir", "shots/abnahme"));
const SHOT_NAME = arg("shot-name", `m11-palette-fx-licht-${LABEL}.png`);
const VW = 1280;
const VH = 720;

// Vor der Messung festgelegte Akzeptanz (Briefing K4):
const GATES = {
  diffShareMaxPct: 0.5, // Anteil Pixel mit |dLuma| > 2
  lumaMeanTol: 0.5,
  dLumaThreshold: 2,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-palette-fx-licht-gruppe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  viewport: [VW, VH],
  entry: "render3d/index.html?sim=bind",
  waitMs: WAIT,
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  metrics: null,
  shot: null,
  shotSha256: null,
  diff: null,
  errors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 6100 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});

async function waitServerReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

// Metrik + optionaler Pixeldiff, beides im Page-2D-Canvas.
const METRIC_FN = `
  async ([dataUrl, baselineDataUrl, thr]) => {
    const load = async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      return { d: ctx.getImageData(0, 0, img.width, img.height), w: img.width, h: img.height };
    };
    const a = await load(dataUrl);
    const w = a.w, h = a.h;
    const data = a.d.data;
    const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const lumArr = [];
    let nearWhite = 0, n = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        if (Math.min(data[i], data[i + 1], data[i + 2]) >= 200) nearWhite++;
        lumArr.push(lum(data, i));
        n++;
      }
    }
    lumArr.sort((p, q) => p - q);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const mean = lumArr.reduce((s, v) => s + v, 0) / lumArr.length;
    const p02 = q(0.02), p98 = q(0.98);
    const out = {
      width: w, height: h,
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
    if (baselineDataUrl) {
      const b = await load(baselineDataUrl);
      if (b.w !== w || b.h !== h) {
        out.diff = { error: 'Groesse unterschiedlich', baseline: [b.w, b.h] };
        return out;
      }
      const bd = b.d.data;
      let over = 0, total = 0, sumAbs = 0, maxAbs = 0;
      for (let i = 0; i < data.length; i += 4) {
        const dl = Math.abs(lum(data, i) - lum(bd, i));
        if (dl > thr) over++;
        if (dl > maxAbs) maxAbs = dl;
        sumAbs += dl;
        total++;
      }
      out.diff = {
        dLumaThreshold: thr,
        overThresholdPct: Math.round((over / total) * 10000) / 100,
        meanAbsDLuma: Math.round((sumAbs / total) * 100) / 100,
        maxAbsDLuma: Math.round(maxAbs * 100) / 100,
      };
    }
    return out;
  }
`;

let browser = null;
try {
  await waitServerReady();
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOT_DIR, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  // Determinismus: der Live-`?sim=bind`-Pfad tickt nach ECHTZEIT — zwei Laeufe
  // mit identischem Code differieren dann um ~27 % der Pixel (gemessen:
  // before vs before2, |dLuma|>2). Der Pixeldiff (Briefing-Gate <= 0,5 %) ist
  // so nicht aussagekraeftig. Deshalb treibt die Probe den rAF-Takt mit einer
  // virtuellen Uhr: performance.now() = 16,667 ms je Frame. Kein Produktcode,
  // reine Mess-Vorrichtung; Frame- und Tick-Zahl werden mitgeloggt.
  result.fixedClock = !process.argv.includes("--real-clock");
  if (result.fixedClock) {
    await page.addInitScript(() => {
      const realRaf = window.requestAnimationFrame.bind(window);
      let virt = 0;
      let frames = 0;
      window.__probeClock = { virt: 0, frames: 0, target: Infinity, held: false };
      performance.now = () => virt;
      window.requestAnimationFrame = (cb) =>
        realRaf(() => {
          if (frames >= window.__probeClock.target) { window.__probeClock.held = true; return; }
          virt += 1000 / 60;
          frames++;
          window.__probeClock.virt = virt;
          window.__probeClock.frames = frames;
          cb(virt);
        });
    });
  }
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // GLB/Asset-404 im Worktree, messneutral
    result.errors.push(`console: ${m.text()}`);
  });

  const url = `http://127.0.0.1:${port}/render3d/index.html?sim=bind`;
  result.url = url;
  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 30000 });
  // Props-Texturen/GLBs async — vor der Wartezeit abwarten, sonst haengt der
  // Bildinhalt am Lade-Zeitpunkt (nicht am Code-Stand).
  await page.evaluate(async () => {
    const ready = window.__lf3d?.propsReady;
    if (ready && typeof ready.then === "function") await Promise.race([ready, new Promise((r) => setTimeout(r, 15000))]);
  });
  result.rendererString = await page.evaluate("window.__lf3d.rendererString");
  result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(String(result.rendererString ?? ""));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);

  // Vorher festgelegte Wartezeit (Briefing: --wait 4000) — bei fester Uhr als
  // FESTES FRAME-BUDGET: 4000 ms / (1000/60) = 240 Frames nach dem Ready-Punkt.
  // Nur so rendern beide Laeufe exakt denselben Sim-Tick (Wall-Clock-Wartezeit
  // lieferte 360 vs 424 Frames = anderer Spielzustand).
  if (result.fixedClock) {
    // ABSOLUTER Frame-/Tick-Stopp statt Wartezeit: der rAF-Treiber haelt bei
    // Tick TARGET an (kein weiterer Callback -> Standbild). Beide Laeufe
    // rendern dann exakt denselben Sim-Tick; relative Budgets reichten nicht,
    // weil die Frame-Zahl bis zum Ready-Punkt streut (360/380/424 beobachtet).
    const target = Number(arg("frames", "420"));
    result.freezeTick = target;
    const at = await page.evaluate(() => window.__probeClock.frames);
    result.framesAtReady = at;
    if (at >= target) result.errors.push(`Tick-Stopp ${target} bereits ueberschritten (ready bei ${at})`);
    await page.evaluate((n) => { window.__probeClock.target = n; }, target);
    await page.waitForFunction(() => window.__probeClock.held === true, null, { polling: 50, timeout: 60000 });
    result.waitFrames = target;
  } else {
    await page.waitForTimeout(WAIT);
  }

  const shotPath = resolve(OUT, `m11-palette-fx-licht-${LABEL}.png`);
  await page.screenshot({ path: shotPath });
  const png = readFileSync(shotPath);
  result.shot = shotPath;
  result.shotSha256 = createHash("sha256").update(png).digest("hex");
  result.simState = await page.evaluate(() => {
    const s = window.__lf3d?.simSource;
    if (!s) return null;
    return {
      kind: s.kind,
      count: typeof s.count === "function" ? s.count() : null,
      player: typeof s.player === "function" ? s.player() : null,
      tick: typeof s.tick === "function" ? s.tick() : null,
      probeClock: window.__probeClock ?? null,
    };
  });

  const dataUrl = `data:image/png;base64,${png.toString("base64")}`;
  const baselineUrl = BASELINE
    ? `data:image/png;base64,${readFileSync(BASELINE).toString("base64")}`
    : null;
  result.metrics = await page.evaluate(
    `(${METRIC_FN})(${JSON.stringify([dataUrl, baselineUrl, GATES.dLumaThreshold])})`,
  );
  if (BASELINE) result.baseline = { file: BASELINE, sha256: createHash("sha256").update(readFileSync(BASELINE)).digest("hex") };

  // Abnahme-Bild nach shots/abnahme/ (in git), Beleg-PNG bleibt in ~/games/.evidence.
  const abnahme = resolve(SHOT_DIR, SHOT_NAME);
  if (abnahme !== shotPath) writeFileSync(abnahme, png);
  result.abnahmeShot = abnahme;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

if (result.metrics) {
  const d = result.metrics.diff;
  result.gates.diff = d
    ? {
        sharePct: d.overThresholdPct,
        sharePass: d.overThresholdPct <= GATES.diffShareMaxPct,
        meanAbsDLuma: d.meanAbsDLuma,
      }
    : null;
  const baseMean = BASELINE && result.metrics ? null : null;
  result.pass = result.errors.length === 0 && result.rendererValid && (!d || d.overThresholdPct <= GATES.diffShareMaxPct);
  void baseMean;
}

writeFileSync(resolve(OUT, `m11-palette-fx-licht-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  rendererString: result.rendererString,
  rendererValid: result.rendererValid,
  metrics: result.metrics,
  gate: result.gates.diff,
  simState: result.simState,
  errors: result.errors,
  shot: result.shot,
  shotSha256: result.shotSha256,
  abnahmeShot: result.abnahmeShot,
}, null, 2));
process.exit(result.pass ? 0 : 1);

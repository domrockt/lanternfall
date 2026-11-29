/**
 * m11-render3d-palette-probe.mjs — Lane m11-render3d-moor-palette (K1/K3).
 *
 * Reine Ist-Messung der Splat-Farben (Moor-Ton-Check), Muster:
 * scripts/m11-render3d-post-probe.mjs (gelesen, nicht geändert).
 *
 * Misst pro Kamera (game/fern/nah) bei 640x360:
 *  - lumaMean (0.299/0.587/0.114 auf Screenshot-Pixeln)
 *  - Near-White-% (min(R,G,B) >= 200, M10-Tor 4,16 %)
 *  - lumaP02/P98 + Michelson-Kontrast (Kontext)
 *
 * Kein FPS/Frame-Timing → bewusst OHNE flock (Lane-Regel: Sperre nur für
 * FPS/Echtzeit-Messungen).
 *
 * Aufruf:
 *   node scripts/m11-render3d-palette-probe.mjs [--dist dist] [--label before|after]
 *     [--out ~/games/.evidence/m11-render3d-moor-palette]
 *
 * Ergebnis: <out>/palette-<label>.json + palette-<label>-{game,fern,nah}.png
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-moor-palette")));
const BASELINE = arg("baseline", null) ? resolve(arg("baseline")) : null;
const VW = 640; // Stufe A: 640x360 @ 128 Texel/m (Dom 21:45Z)
const VH = 360;
const NEAR_WHITE_GATE_PCT = 4.16; // M10-Tor, auf den 3D-Output übertragen

// Korridore (Briefing K3): game <= 110, fern >= 55, "nicht heller als Vorher".
// HINWEIS (Lane-Doku): die absolute Untergrenze fern >= 55 stammt aus dem Stand
// VOR dem lighting-mood-Merge (der fern bewusst dunkler gestellt hat, PASS 4/5);
// auf main nach lighting-mood liegt fern bei ~24,5. Mit --baseline wird deshalb
// zusätzlich/alternativ relativ geprüft: game nicht heller als Vorher (+0,5
// Rauschen), fern nicht dunkler als Vorher (−1,0 Rauschen) — Fern-Pfad unangetastet.
const GATES = { gameLumaMax: 110, fernLumaMin: 55, relativeNoise: { game: 0.5, fern: 1.0 } };

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-palette-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 128 Texel/m, Viewport 1:1)",
  gates: GATES,
  nearWhiteGate: { thresholdPct: NEAR_WHITE_GATE_PCT, definition: "min(R,G,B) >= 200" },
  cameras: { game: "Spiel-Kamera (nah, dist 14)", fern: "overview (fern, Welt-Kamera)", nah: "closeup (dist 7.5)" },
  errors: [],
  rendererString: null,
  rendererValid: false,
  metrics: null,
  shots: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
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

// Metrik auf einem PNG-Data-URL im Page-2D-Canvas (wie post-probe).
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
    let nearWhite = 0, n = 0;
    const lumArr = [];
    const lum = (x, y) => {
      const i = (y * w + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mn >= 200) nearWhite++;
        lumArr.push(lum(x, y));
        n++;
      }
    }
    lumArr.sort((a, b) => a - b);
    const q = (p) => lumArr[Math.min(lumArr.length - 1, Math.max(0, Math.round(p * (lumArr.length - 1))))];
    const p02 = q(0.02), p98 = q(0.98);
    const mean = lumArr.reduce((a, b) => a + b, 0) / lumArr.length;
    return {
      nearWhitePct: Math.round((nearWhite / n) * 10000) / 100,
      lumaMean: Math.round(mean * 100) / 100,
      lumaP02: Math.round(p02 * 100) / 100,
      lumaP98: Math.round(p98 * 100) / 100,
      michelson: Math.round(((p98 - p02) / (p98 + p02)) * 10000) / 10000,
    };
  }
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  const url = `${base}/render3d/index.html?res=host`;
  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  const condErrors = [];
  page.on("pageerror", (e) => condErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Bekannter Zustand: Schmiede-GLBs (/v2/props/*.glb) fehlen ggf. in diesem
    // Worktree → Props auf Platzhalter. Messneutral, nicht als Fehler zählen.
    if (/Failed to load resource/.test(m.text())) return;
    condErrors.push(`console: ${m.text()}`);
  });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  // Stufe A + Spieler einfrieren (deterministische Kameraposition).
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  // Szenenzustand settle lassen (echtes Rendern, ~90 Frames wie Muster).
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  async function settle(frames = 30) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  const shots = {};
  const metrics = {};
  async function shoot(camName, file) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await settle();
    const p = resolve(OUT, `palette-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    shots[file] = p;
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    metrics[file] = await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`);
  }

  await shoot("game", "game");
  await shoot("overview", "fern");
  await shoot("closeup", "nah");

  result.metrics = metrics;
  result.shots = shots;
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

if (result.metrics) {
  result.nearWhiteGate.worstPct = Math.max(...Object.values(result.metrics).map((m) => m.nearWhitePct));
  result.nearWhiteGate.pass = result.nearWhiteGate.worstPct <= NEAR_WHITE_GATE_PCT;
  const g = result.metrics.game.lumaMean;
  const f = result.metrics.fern.lumaMean;
  result.corridors = {
    gameLuma: { value: g, max: GATES.gameLumaMax, pass: g <= GATES.gameLumaMax },
    fernLuma: { value: f, min: GATES.fernLumaMin, pass: f >= GATES.fernLumaMin },
  };
  result.pass = result.errors.length === 0 && result.rendererValid
    && result.nearWhiteGate.pass
    && result.corridors.gameLuma.pass;
  if (BASELINE) {
    const b = JSON.parse(readFileSync(BASELINE, "utf8"));
    const bg = b.metrics.game.lumaMean;
    const bf = b.metrics.fern.lumaMean;
    result.baseline = { file: BASELINE, label: b.label, gameLuma: bg, fernLuma: bf };
    result.relative = {
      gameNotBrighter: { value: g, baseline: bg, maxNoise: GATES.relativeNoise.game, pass: g <= bg + GATES.relativeNoise.game },
      fernNotDarker: { value: f, baseline: bf, maxNoise: GATES.relativeNoise.fern, pass: f >= bf - GATES.relativeNoise.fern },
    };
    // Bei gegebener Baseline ist der relative Vergleich die verbindliche
    // Auswertung (fern >= 55 ist auf main nach lighting-mood nicht mehr
    // erfüllbar — siehe Hinweis oben); die absoluten Korridore stehen
    // weiterhin im JSON zur Kontrolle.
    result.pass = result.pass && result.relative.gameNotBrighter.pass && result.relative.fernNotDarker.pass;
  } else {
    result.pass = result.pass && result.corridors.fernLuma.pass;
  }
}

writeFileSync(resolve(OUT, `palette-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ label: LABEL, pass: result.pass, metrics: result.metrics, corridors: result.corridors, nearWhiteGate: result.nearWhiteGate, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);

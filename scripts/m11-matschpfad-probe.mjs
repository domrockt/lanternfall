/**
 * m11-matschpfad-probe.mjs — Lane m11-worldgen-matschpfad (Grafik-Todo 1.2, K3).
 *
 * Sichtbarkeits-Beleg des Matschpfads (dunkler Schlamm-Streifen durch die
 * Lichtung). Echter Game-Entry (render3d/index.html?res=host&sim=bind),
 * 1280x720 nativ, iGPU-Pflicht (kein SwiftShader/llvmpipe).
 *
 * Messung über den dbg-Pfadmaske-Modus (?dbg=path → Terrain-Shader gibt das
 * Pfad-Gewicht im Rot-Kanal aus): Pfad-Pixel-Anteil (Rot ≥ 50 %) in
 *   - Übersicht (overview-Kamera, ganzes Feld) → Korridor-Spannweite + Anteil
 *   - Nah (game-Kamera am Spawnpunkt) → Pfad-Anteil im Spiel-Sichtfeld
 * Plus Far-Shots (ohne dbg) für die art-director-Abnahme.
 *
 * Zielbänder (vor der Messung festgelegt, Lane-Briefing):
 *   overviewSharePct: 1–12 % (Bandbreite ~4,4 m auf 96-m-Feld)
 *   extentPctDiag:    ≥ 55 % (Pfad läuft durchs Feld, kein Fleck)
 *   gameSharePct:     0.5–30 % (Band kreuzt das Spiel-Sichtfeld)
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Kein Deliverable: JSON/PNG nach
 * ~/games/.evidence/m11-worldgen-matschpfad/ (--shots für Abnahme-PNGs).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-worldgen-matschpfad")));
const SHOTS = arg("shots", null); // = shots/abnahme → Far-Shots zusätzlich dorthin
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// Zielbänder (verbindlich, vor der Messung festgelegt)
const BAND = {
  overviewSharePct: [1, 12],
  extentPctDiagMin: 55, // Pfad-Spannweite ≥ 55 % der Bilddiagonale
  gameSharePct: [0.5, 30],
};

const METRIC_FN_SRC = `
  (dataUrl) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      // Pfad-Pixel: dbg=path-Maske = PURES Rot (Rot ≥ 50 %, Grün/Blau < 25 %) —
      // helle Props/HUD (Falsch-Positive der 1. Iteration) ausgeschlossen.
      let n = 0;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (data[i] >= 128 && data[i + 1] < 64 && data[i + 2] < 64) {
          n++;
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      const extW = x1 >= x0 ? x1 - x0 : 0;
      const extH = y1 >= y0 ? y1 - y0 : 0;
      const diag = Math.hypot(w, h);
      res({
        pathPx: n,
        sharePct: Math.round((n / (w * h)) * 100000) / 1000,
        extentPx: [x0, y0, x1, y1],
        extentPctDiag: Math.round((Math.hypot(extW, extH) / diag) * 1000) / 10,
      });
    });
  })
`;

const result = {
  script: "scripts/m11-matschpfad-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry)",
  band: BAND,
  shots: {},
  metrics: null,
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

if (!existsDist()) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}
function existsDist() {
  try { return readFileSync(join(DIST, "render3d/index.html")).length > 0; } catch { return false; }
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

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function goto(url) {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate((wh) => window.__lf3d.setResolution(wh[0], wh[1]), [VW, VH]);
  }

  const abnahmeDir = SHOTS ?? null;

  // ── Lauf 1: Pfadmaske (dbg=path) — Messung ─────────────────────────────────
  await goto(`${base}/render3d/index.html?res=host&sim=bind&dbg=path`);
  const metrics = {};
  // Übersicht (ganzes Feld)
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await settle();
  const maskOverview = resolve(OUT, "matschpfad-mask-overview.png");
  await page.screenshot({ path: maskOverview });
  // Nah (game-Kamera am Spawnpunkt)
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  await settle();
  const maskGame = resolve(OUT, "matschpfad-mask-game.png");
  await page.screenshot({ path: maskGame });

  metrics.overview = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(`data:image/png;base64,${readFileSync(maskOverview).toString("base64")}`)})`);
  metrics.game = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(`data:image/png;base64,${readFileSync(maskGame).toString("base64")}`)})`);
  result.metrics = metrics;

  // ── Lauf 2: Far-Shots (ohne dbg) für Abnahme/Kontakt ──────────────────────
  await goto(`${base}/render3d/index.html?res=host&sim=bind`);
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  await settle();
  const dirs = [OUT, ...(abnahmeDir ? [abnahmeDir] : [])];
  const written = [];
  for (const dir of dirs) {
    mkdirSync(dir, { recursive: true });
    const p = resolve(dir, "m11-matschpfad-verlauf.png");
    await page.screenshot({ path: p });
    written.push(p);
  }
  result.shots.verlauf = written;
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });
  await settle();
  const writtenGame = [];
  for (const dir of dirs) {
    const p = resolve(dir, "m11-matschpfad-nah.png");
    await page.screenshot({ path: p });
    writtenGame.push(p);
  }
  result.shots.nah = writtenGame;
  // Nah-Detail (closeup) am Spawnpunkt
  await page.evaluate(() => { window.__lf3d.sight.setCamera("closeup"); });
  await settle();
  const writtenClose = [];
  for (const dir of dirs) {
    const p = resolve(dir, "m11-matschpfad-closeup.png");
    await page.screenshot({ path: p });
    writtenClose.push(p);
  }
  result.shots.closeup = writtenClose;

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // Gate (K3): Pfad sichtbar im Feld UND im Spiel-Sichtfeld, Korridor durchs Feld.
  if (GATE) {
    const g = [];
    const inBand = (v, [lo, hi]) => v >= lo && v <= hi;
    g.push({
      check: "overview-share",
      pass: inBand(metrics.overview.sharePct, BAND.overviewSharePct),
      detail: `${metrics.overview.sharePct} % (Ziel ${BAND.overviewSharePct.join("–")} %)`,
    });
    g.push({
      check: "overview-extent",
      pass: metrics.overview.extentPctDiag >= BAND.extentPctDiagMin,
      detail: `${metrics.overview.extentPctDiag} % Bilddiagonale (≥ ${BAND.extentPctDiagMin} %)`,
    });
    g.push({
      check: "game-share",
      pass: inBand(metrics.game.sharePct, BAND.gameSharePct),
      detail: `${metrics.game.sharePct} % (Ziel ${BAND.gameSharePct.join("–")} %)`,
    });
    result.gateResults = g;
    if (g.some((x) => !x.pass)) result.errors.push("Matschpfad-Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metrics;
writeFileSync(resolve(OUT, "matschpfad-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  metrics: result.metrics,
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  shots: result.shots,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

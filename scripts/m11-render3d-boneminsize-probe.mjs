/**
 * m11-render3d-boneminsize-probe.mjs — Lane m11-render3d-bone-minsize (K1/K4).
 *
 * Misst die sichtbare Kern-Größe (px) des Knochen-Details (detail_bone) an
 * game-Distanz (Spiel-Kamera, dist 14) und Nah-Distanz (closeup, dist 7.5).
 * Anlass: art-director R3 in docs/lanes/m11-render3d-ground-detail.md, Offener
 * Punkt 3 — Knochen liest sich an dist 14 nur als 3-px-Sprenkel; Ziel ≥ 4 px
 * heller Kern.
 *
 * Methode (Muster scripts/m11-render3d-detail-probe.mjs, --focus detail_bone —
 * gelesen, nicht geändert): Pose an deterministische Knochen-Instanz-Koordinate
 * (gleiche Platzierungslogik wie details.ts, Seed 1234, 3×3 Chunks, via
 * Rolldown-Bundle in Node), dann Screenshots der beiden Kameras. Die Messung
 * erfolgt im Node auf den PNGs: hellster Kern = längster zusammenhängender Lauf
 * heller Pixel (Luminanz ≥ BRIGHT_LUM) über Zeilen/Spalten im zentralen Fenster
 * (48×48 um Bildmitte — die Kamera ist auf die Instanz geposted, der Knochen
 * liegt an der Bildmitte).
 *
 * KEIN FPS-/Budget-Skript, rendert aber live → Mess-Sperre:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-boneminsize-probe.mjs
 *
 * Aufruf:
 *   node scripts/m11-render3d-boneminsize-probe.mjs [--dist dist] [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-bone-minsize]
 *
 * Ergebnis: <out>/boneminsize-<label>.json + boneminsize-<label>-{game,nah}.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { decodePng } from "./terrain-coverage.mjs";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-bone-minsize")));
const VW = 640; // Stufe A: 640×360 @ 32 Texel/m
const VH = 360;
const FOCUS_RECIPE = "detail_bone";
/** Heller Kern: Luminanz-Schwelle (bone/boneLight = hellstes Objekt nach Pilzlicht). */
const BRIGHT_LUM = 180;
/** Zentrales Messfenster (Halbkanten) um die gepostete Instanz. */
const WIN = 48;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- Instanz-Koordinaten (deterministisch, gleiche Logik wie details.ts) ---
async function countDetailInstances() {
  const tmp = resolve(homedir(), "tmp/m11-render3d-bone-minsize");
  mkdirSync(tmp, { recursive: true });
  const root = resolve(import.meta.dirname, "..");
  const entry = resolve(tmp, `counts-entry-${LABEL}.ts`);
  writeFileSync(entry, `
import { generateChunks } from "${root}/src/worldgen/terrain";
import { MOOR_DETAILS, placeDetails } from "${root}/assets/world/detail-set";

const field = generateChunks(0, 0, 3, 3, 1234); // identisch zu src/render3d/worldfield.ts (SEED 1234, 3×3)
const details = placeDetails(field, 1234, MOOR_DETAILS);
const byType = {};
for (const d of details) byType[d.recipeId] = (byType[d.recipeId] ?? 0) + 1;
const upright = details.filter((d) => d.upright).length;
// deterministische Beispiel-Koordinaten (Muster detail-probe): Pose an Instanz
const sample = {};
for (const id of ["detail_bone", "detail_clod", "detail_mushlight"]) {
  const hits = details.filter((d) => d.recipeId === id);
  const anchor = { x: field[4].cx * 32 + 16, y: field[4].cy * 32 + 16 }; // Mitte, nahe der Kamera
  hits.sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y));
  sample[id] = hits.slice(0, 3).map((d) => ({ x: +d.x.toFixed(2), y: +d.y.toFixed(2), scale: +d.scale.toFixed(2) }));
}
console.log(JSON.stringify({ total: details.length, byType, upright, flat: details.length - upright, sample }));
`);
  const { rolldown } = await import("rolldown");
  const bundle = await rolldown({ input: entry, platform: "neutral" });
  const { output } = await bundle.generate({ format: "esm" });
  const bundlePath = resolve(tmp, `counts-bundle-${LABEL}.mjs`);
  writeFileSync(bundlePath, output[0].code);
  const stdout = [];
  const child = spawn(process.execPath, [bundlePath], { stdio: ["ignore", "pipe", "inherit"] });
  child.stdout.on("data", (d) => stdout.push(d));
  await new Promise((res, rej) => {
    child.on("close", (code) => (code === 0 ? res() : rej(new Error(`counts-bundle rc=${code}`))));
  });
  return JSON.parse(stdout.join(""));
}

// --- Kern-Größen-Messung auf PNG-Puffern ---
function measureCore(buf) {
  const img = decodePng(buf);
  const { width: W, height: H, data } = img;
  const lum = (o) => 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
  const cx = Math.floor(W / 2);
  const cy = Math.floor(H / 2);
  const x0 = Math.max(0, cx - WIN), x1 = Math.min(W - 1, cx + WIN);
  const y0 = Math.max(0, cy - WIN), y1 = Math.min(H - 1, cy + WIN);
  let brightCount = 0;
  let maxRun = 0;
  let maxRunAxis = null;
  for (let y = y0; y <= y1; y++) {
    let best = 0, cur = 0;
    for (let x = x0; x <= x1; x++) {
      if (lum((y * W + x) * 4) >= BRIGHT_LUM) { cur++; brightCount++; best = Math.max(best, cur); }
      else cur = 0;
    }
    if (best > maxRun) { maxRun = best; maxRunAxis = `row y=${y}`; }
  }
  for (let x = x0; x <= x1; x++) {
    let best = 0, cur = 0;
    for (let y = y0; y <= y1; y++) {
      if (lum((y * W + x) * 4) >= BRIGHT_LUM) { cur++; best = Math.max(best, cur); }
      else cur = 0;
    }
    if (best > maxRun) { maxRun = best; maxRunAxis = `col x=${x}`; }
  }
  return { brightCount, corePx: maxRun, coreAxis: maxRunAxis, window: [x0, y0, x1, y1] };
}

const result = {
  script: "scripts/m11-render3d-boneminsize-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1)",
  cameras: { game: "Spiel-Kamera (game, dist 14)", nah: "closeup (dist 7.5)" },
  focus: FOCUS_RECIPE,
  measurement: { brightLum: BRIGHT_LUM, windowHalf: WIN },
  detailInstances: null,
  core: { game: null, nah: null },
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  shots: {},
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

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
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
  await page.goto(`${base}/render3d/index.html?res=host`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });

  result.detailInstances = await countDetailInstances();
  const samples = result.detailInstances?.sample?.[FOCUS_RECIPE];
  if (!samples || samples.length === 0) throw new Error(`keine Instanz von ${FOCUS_RECIPE} gefunden`);

  // Stufe A + Pose je Sample (bis 3 deterministische Instanz-Koordinaten):
  // Props-Fallback kann eine Pose verdecken (Beleg before: Fallback-Monolith auf
  // Pose 0) — gemessen wird die BESTE (max. Kern-Größe), die Sample-Idx bleibt im JSON.
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
  });

  async function shoot(camName, file, tag) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 30) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const p = resolve(OUT, `boneminsize-${LABEL}-${file}${tag}.png`);
    const buf = await page.screenshot();
    writeFileSync(p, buf);
    const m = measureCore(buf);
    if (!result.core[file] || m.corePx > result.core[file].corePx) result.core[file] = { ...m, sampleTag: tag };
    result.shots[`${file}${tag}`] = p;
  }

  for (let s = 0; s < samples.length; s++) {
    const pose = samples[s];
    const tag = `-s${s}`;
    await page.evaluate((p) => {
      window.__lf3d.sight.setPose(p.x, p.y);
    }, pose);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    await shoot("game", "game", tag);
    await shoot("closeup", "nah", tag);
    result[`focusPose${tag}`] = pose;
  }

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    resStage: window.__lf3d.resStage,
  }));
  result.rendererString = info.rendererString;
  result.resStage = info.resStage;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.core.game !== null && result.core.nah !== null;

writeFileSync(resolve(OUT, `boneminsize-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

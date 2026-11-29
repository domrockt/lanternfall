/**
 * m11-render3d-detail-probe.mjs — Lane m11-render3d-ground-detail (K1/K5).
 *
 * Beleg-Skript für den Bedarf der art-director-Runde 1 (m11-render3d-night-exposure,
 * 2026-11-29T04:00Z): der game-Nah-Shot wirkt flächig-eintönig — die Detail-Streuung
 * (src/render3d/details.ts) soll im Nahbereich sichtbare Boden-Struktur zeigen.
 *
 * Rendert die dist/render3d-Szene in Stufe A (640×360 @ 32 Texel/m) mit den
 * nahen Kameras (game = Spiel-Kamera dist 14, closeup = Nah dist 7.5) — Methode
 * wie scripts/m11-render3d-terrain-probe.mjs (Muster, nicht ändern).
 *
 * Zusätzlich: Instanzzahl je Detail-Typ — deterministisch über dieselbe
 * Platzierungslogik wie die Szene (generateChunks 3×3, Seed 1234 → placeDetails)
 * gebündelt und in Node ausgeführt (rolldown aus node_modules, kein three nötig:
 * terrain.ts + detail-set.ts sind drei-frei). Vorher/Nachher vergleichbar.
 *
 * KEIN Budget-/FPS-Messskript im engeren Sinn, aber es rendert live und liest
 * Frames → trotzdem unter der Mess-Sperre fahren:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-detail-probe.mjs
 *
 * Aufruf:
 *   node scripts/m11-render3d-detail-probe.mjs [--dist dist] [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-ground-detail]
 *
 * Ergebnis: <out>/detail-<label>.json + detail-<label>-{game,nah}.png
 * (1:1-Pufferpixel, Viewport 640×360; Vergrößerung 2× nearest erfolgt separat
 * für die art-director-Sicht, nie verzerrend).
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-ground-detail")));
const VW = 640; // Stufe A: 640×360 @ 32 Texel/m
const VH = 360;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- Instanzzahl je Detail-Typ (deterministisch, gleiche Logik wie details.ts) ---
async function countDetailInstances() {
  const tmp = resolve(homedir(), "tmp/m11-render3d-ground-detail");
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
// art-director R2 (Verifikation vor Optik): deterministische Beispiel-Koordinaten
// je Typ — für Fokus-Nah-Shots an belegten Instanz-Positionen.
const sample = {};
for (const id of ["detail_clod", "detail_bone", "detail_mushlight", "detail_tuft"]) {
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

const result = {
  script: "scripts/m11-render3d-detail-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1)",
  cameras: { game: "Spiel-Kamera (nah, dist 14)", nah: "closeup (dist 7.5)" },
  detailInstances: null,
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
    // Bekannter Zustand: fehlende Schmiede-GLBs sind messneutral (Platzhalter).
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

  // Stufe A + Spieler einfrieren (deterministische Kameraposition).
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });

  // Szenenzustand settle lassen (echtes Rendern, ~90 Frames).
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  async function shoot(camName, file) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 30) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const p = resolve(OUT, `detail-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    result.shots[file] = p;
  }

  await shoot("game", "game");
  await shoot("closeup", "nah");

  // art-director R2 (Verifikation vor Optik): --focus <recipeId> setzt die Pose
  // auf eine deterministische Instanz-Koordinate des Typs und schießt einen
  // Nah-Shot genau dorthin (closeup-Kamera) — Beleg, dass der Typ überhaupt rendert.
  const focus = arg("focus", null);
  if (focus) {
    result.focus = focus;
    result.focusPose = null;
    result.detailInstances = result.detailInstances ?? (await countDetailInstances());
    const samples = result.detailInstances?.sample?.[focus];
    if (samples && samples.length > 0) {
      const s0 = samples[0];
      result.focusPose = s0;
      await page.evaluate((p) => {
        window.__lf3d.sight.setPose(p.x, p.y);
      }, s0);
      await page.evaluate(() => new Promise((res) => {
        let n = 0;
        function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
        requestAnimationFrame(tick);
      }));
      const p = resolve(OUT, `detail-${LABEL}-fokus-${focus}.png`);
      await page.screenshot({ path: p });
      result.shots[`fokus-${focus}`] = p;
    }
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

  result.detailInstances = await countDetailInstances();
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && result.detailInstances !== null
  && result.propsStatus !== null;

writeFileSync(resolve(OUT, `detail-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

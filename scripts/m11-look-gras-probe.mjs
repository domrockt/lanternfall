#!/usr/bin/env node
/**
 * m11-look-gras-probe.mjs — Lane m11-look-gras-cluster (K0/K3, Hebel 5 "Set-Dressing").
 *
 * Ist-/Nachher-Beleg des Gras-Hebels am ECHTEN Spiel-Renderpfad
 * (src/render3d/index.html, ?sim=bind, Spiel-Kamera "game", 1280x720):
 *  - 3 deterministische Posen (der Render-Einstieg hat keinen Seed-Parameter:
 *    Sim-Bind-Seed fest, main.ts liest kein ?seed — deshalb 3 Posen des
 *    Spielers, gleiche Kamera, gleicher Seed) → 3 PNGs.
 *  - Pro Lauf: jsErrors, rendererString (Mesa Intel iGPU Pflicht),
 *    Draw-Calls/Frame + Dreiecke (renderer.info, Frame-Mittel).
 *  - Optional --grass: haengt das Gras nur fuer die Probe an die Szene
 *    (?grassProbe=1-Pfad in grass.ts), ohne main.ts zu editieren (fremder Claim).
 *
 * VORAB FIXIERTE GRENZEN (Lane-Doku, vor der ersten Messung):
 *  - green_pct (lookmetrics) nachher 12–30 (Gate des Hebels).
 *  - edge_pct nachher 5–10.
 *  - Draw-Calls/Frame hoechstens +2 gegen Vorher.
 *  - fpsMin Tablet hoechstens 2 unter Vorher (separate Perf-Probe, flock).
 *  - jsErrors = 0.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-look-gras-cluster/. Aufruf:
 *   node scripts/m11-look-gras-probe.mjs --label vorher
 *   node scripts/m11-look-gras-probe.mjs --label nachher --grass
 * Danach: python3 ~/games/.tools/lookmetrics.py <pngs>
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const flag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-look-gras-cluster")));
const GRASS = flag("grass");
const VW = 1280;
const VH = 720;
const REPO = resolve(new URL("..", import.meta.url).pathname);
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** Die 3 Posen (Spieler-Position in m): Anker + 2 Nachbarstellen derselben
 *  Lichtung — dieselbe Kamera, gleicher Seed, andere Blicklage. */
const POSES = [
  { name: "p0", dx: 0, dz: 0 },
  { name: "p1", dx: 2.6, dz: 0 },
  { name: "p2", dx: 0, dz: 2.6 },
];

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "ignore"] },
);

async function waitReady() {
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

async function settle(page, frames = 90) {
  await page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);
}

/** Frame-Mittel der Draw-Calls (renderer.info wird je Frame zurueckgesetzt). */
async function drawCalls(page) {
  return page.evaluate(() => new Promise((res) => {
    const samples = [];
    let n = 0;
    function tick() {
      const info = window.__lf3d.info;
      samples.push({ calls: info.render.calls, tris: info.render.triangles });
      if (++n < 60) requestAnimationFrame(tick);
      else {
        const avg = (k) => Math.round((samples.reduce((a, s) => a + s[k], 0) / samples.length) * 10) / 10;
        res({ calls: avg("calls"), triangles: avg("tris") });
      }
    }
    requestAnimationFrame(tick);
  }));
}

const result = { lane: "m11-look-gras-cluster", label: LABEL, grass: GRASS, viewport: [VW, VH], shots: [], errors: [] };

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
  await page.goto(`${BASE}/src/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VW, VH]);
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  const anchor = await page.evaluate(() => ({ x: window.__lf3d.simSource.player().x, z: window.__lf3d.simSource.player().z }));
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);

  /** Gras nur fuer die Probe an die Szene haengen (public API aus grass.ts). */
  if (GRASS) {
    result.grassProbe = await page.evaluate(async () => {
      const mod = await import("/src/render3d/grass.ts");
      return window.__lf3d.grassProbe ? window.__lf3d.grassProbe() : mod.attachGrassProbe(window.__lf3d);
    });
  }

  for (const p of POSES) {
    await page.evaluate((pos) => {
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(pos.x, pos.z);
    }, { x: anchor.x + p.dx, z: anchor.z + p.dz });
    await settle(page);
    const file = resolve(OUT, `lookgras-${LABEL}-${p.name}.png`);
    await page.screenshot({ path: file });
    const perf = await drawCalls(page);
    result.shots.push({ pose: p.name, file, perf });
  }
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const outPath = resolve(OUT, `lookgras-${LABEL}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  grass: GRASS,
  rendererString: result.rendererString,
  shots: result.shots.map((s) => `${s.pose}: calls=${s.perf.calls} tris=${s.perf.triangles} -> ${s.file}`),
  grassProbe: result.grassProbe ?? null,
  errors: result.errors,
  json: outPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);

#!/usr/bin/env node
/**
 * m11-look-toon-probe.mjs — Lane m11-look-toon-lichtbaender (K0/K3).
 *
 * Ist-/Nachher-Beleg der Toon-Lichtbänder am ECHTEN Spiel-Renderpfad
 * (src/render3d/index.html, ?mock=1, Spiel-Kamera "game", 1280x720):
 *  - 3 deterministische Posen (der Render-Einstieg hat keinen Seed-Parameter:
 *    mockSim MOCK_SEED fest, main.ts liest kein ?seed — deshalb 3 Posen des
 *    Spielers, gleiche Kamera, gleicher Seed) → 3 PNGs.
 *  - Zusaetzlich K0-Ursachen-A/B der warmen Scheibe:
 *      default | ?post=0 (Post aus) | ?dbg=albedo (Welt ohne Licht-Term)
 *  - Pro Lauf: jsErrors, rendererString (Mesa Intel iGPU Pflicht),
 *    Draw-Calls/Frame + Triane (renderer.info, Frame-75-Mittel).
 *
 * VORAB FIXIERTE GRENZEN (Lane-Doku, vor der ersten Messung):
 *  - warm_pct (lookmetrics) nachher 4–12 (Vorher gegen Ist-Wert messen).
 *  - fpsMin Tablet hoechstens 2 unter Vorher (separate Perf-Probe, flock).
 *  - drawCalls/Frame hoechstens +2 gegen Vorher.
 *  - jsErrors = 0.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-look-toon-lichtbaender/. Aufruf:
 *   node scripts/m11-look-toon-probe.mjs --label vorher
 *   node scripts/m11-look-toon-probe.mjs --label nachher
 * Danach: python3 ~/games/.lookdev/lookmetrics.py <pngs>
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

const LABEL = arg("label", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-look-toon-lichtbaender")));
const VW = Number(arg("width", "1280"));
const VH = Number(arg("height", "720"));
const REPO = resolve(new URL("..", import.meta.url).pathname);
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** Die 3 Posen (Spieler-Position in m, Welt-Seed 1234): Anker + 2 Nachbarstellen
 *  derselben Lichtung — dieselbe Kamera, gleicher Mock-Seed, andere Blicklage. */
const POSES = [
  { name: "p0", dx: 0, dz: 0 },
  { name: "p1", dx: 2.6, dz: 0 },
  { name: "p2", dx: 0, dz: 2.6 },
];

/** K0-Ursachen-A/B: Welcher Kanal erzeugt die warme Flaeche? */
const VARIANTS = [
  { name: "default", query: "?mock=1" },
  { name: "postoff", query: "?mock=1&post=0" },
  { name: "albedo", query: "?mock=1&dbg=albedo" },
  // A/B im selben Build: Bloom-/Band-Masken aus (Vorher-Kanten derselben Pose).
  { name: "maskoff", query: "?mock=1&bloommask=0" },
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

/** Frame-75-Mittel der Draw-Calls (renderer.info wird je Frame zurueckgesetzt). */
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
        res({ calls: avg("calls"), triangles: avg("triangles") });
      }
    }
    requestAnimationFrame(tick);
  }));
}

const result = { lane: "m11-look-toon-lichtbaender", label: LABEL, viewport: [VW, VH], shots: [], errors: [] };

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });

  for (const variant of VARIANTS) {
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`${variant.name}: pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      result.errors.push(`${variant.name}: console: ${m.text()}`);
    });
    await page.goto(`${BASE}/src/render3d/index.html${variant.query}`, { waitUntil: "load" });
    await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VW, VH]);
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    const anchor = await page.evaluate(() => ({ x: window.__lf3d.simSource.player().x, z: window.__lf3d.simSource.player().z }));
    const rendererString = await page.evaluate(() => window.__lf3d.rendererString);

    const poses = variant.name === "default" ? POSES : [POSES[0]];
    for (const p of poses) {
      await page.evaluate((pos) => {
        window.__lf3d.sight.setCamera("game");
        window.__lf3d.sight.setPose(pos.x, pos.z);
      }, { x: anchor.x + p.dx, z: anchor.z + p.dz });
      await settle(page);
      const file = resolve(OUT, `looktoon-${LABEL}-${variant.name}-${p.name}.png`);
      await page.screenshot({ path: file });
      const perf = await drawCalls(page);
      result.shots.push({ variant: variant.name, pose: p.name, file, perf });
    }
    result.rendererString = rendererString;
    await page.close();
  }
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const outPath = resolve(OUT, `looktone-${LABEL}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  rendererString: result.rendererString,
  shots: result.shots.map((s) => `${s.variant}/${s.pose}: calls=${s.perf.calls} tris=${s.perf.triangles} -> ${s.file}`),
  errors: result.errors,
  json: outPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);

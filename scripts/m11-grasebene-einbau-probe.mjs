#!/usr/bin/env node
/**
 * m11-grasebene-einbau-probe.mjs — Lane m11-render3d-grasebene-einbau (K0/K2/K3).
 *
 * Werkzeug (kein Deliverable): misst den ECHTEN Default-Pfad des Spiels
 * (src/render3d/index.html?sim=bind, KEINE Probe-Route, Gras kommt aus main.ts).
 *  - 3 deterministische Posen (Anker, +2,6 m x, +2,6 m z), 1280x720, Spiel-Kamera.
 *  - Pro Lauf: PNGs, jsErrors, rendererString (Mesa Intel Pflicht),
 *    Draw-Calls/Frame + Dreiecke (renderer.info, Frame-Mittel).
 *  - --nograss: haengt ?dbg=nograss an -> Gegenprobe "Gras-Ebene aus".
 *
 * VORAB FIXIERTE GRENZEN (Briefing, vor der ersten Nachher-Messung):
 *  - green_pct Anker >= Vorher + 3 pp, Mittel der 3 Posen >= 6 %.
 *  - edge_pct >= 4,5 %, luma_mean 30-48, value_steps >= 4.
 *  - ?dbg=nograss: Pixel-Differenz <= 0,5 % gegen K0.
 *  - Draw-Calls/Frame +1 (mehr = Befund). fpsMin hoechstens -2 (separate K3-Probe).
 *  - jsErrors = 0.
 *
 * KEINE FPS-/Zeit-Messung -> ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-grasebene-einbau/. Aufruf:
 *   node scripts/m11-grasebene-einbau-probe.mjs --label vorher
 *   node scripts/m11-grasebene-einbau-probe.mjs --label nachher
 *   node scripts/m11-grasebene-einbau-probe.mjs --label nograss --nograss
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-grasebene-einbau")));
const NOGRASS = flag("nograss");
const AB = flag("ab");
/** --raw: Post-Pipeline aus (?post=0) — A/B ohne Auto-Exposure-Drift,
 *  damit der Frame-Unterschied ausschliesslich die Gras-Geometrie ist. */
const RAW = flag("raw");
const VW = 1280;
const VH = 720;
const REPO = resolve(new URL("..", import.meta.url).pathname);
const PORT = 6600 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const QUERY = `?sim=bind${NOGRASS ? "&dbg=nograss" : ""}${RAW ? "&post=0" : ""}`;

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

const result = { lane: "m11-render3d-grasebene-einbau", label: LABEL, nograss: NOGRASS, query: QUERY, viewport: [VW, VH], shots: [], errors: [] };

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
  await page.goto(`${BASE}/src/render3d/index.html${QUERY}`, { waitUntil: "load" });
  await page.evaluate((res) => window.__lf3d.setResolution(res[0], res[1]), [VW, VH]);
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  const anchor = await page.evaluate(() => ({ x: window.__lf3d.simSource.player().x, z: window.__lf3d.simSource.player().z }));
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  // Ist die Gras-Ebene wirklich in der Szene? (Default-Pfad, kein Probe-Override)
  result.grassMeshInScene = await page.evaluate(() => {
    const scene = window.__lf3d?.chest?.stage?.mesh?.parent;
    let found = null;
    scene?.traverse?.((o) => {
      if (found || o.name !== "grass-mesh") return;
      let vis = true;
      for (let n = o; n; n = n.parent) vis = vis && n.visible;
      found = { visible: vis, count: o.count };
    });
    return found;
  });

  for (const p of POSES) {
    await page.evaluate((pos) => {
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(pos.x, pos.z);
    }, { x: anchor.x + p.dx, z: anchor.z + p.dz });
    await settle(page);
    const file = resolve(OUT, `grasebene-${LABEL}-${p.name}.png`);
    await page.screenshot({ path: file });
    const perf = await drawCalls(page);
    result.shots.push({ pose: p.name, file, perf });

    // In-Run-A/B (gleicher Frame-Zustand): Zeit einfrieren (performance.now
    // konstant -> dt = 0), dann Gras sichtbar/unsichtbar je EIN Screenshot.
    // Cross-Run-Diff ist ungueltig (Sim-Animation, 11-16 % AE Baseline).
    if (AB) {
      await page.evaluate(() => {
        const frozen = performance.now();
        Object.defineProperty(performance, "now", { value: () => frozen, configurable: true });
      });
      await settle(page, 3);
      const onFile = resolve(OUT, `grasebene-${LABEL}-ab-${p.name}-on.png`);
      await page.screenshot({ path: onFile });
      await page.evaluate(() => window.__lf3d.grass.setVisible(false));
      await settle(page, 3);
      const offFile = resolve(OUT, `grasebene-${LABEL}-ab-${p.name}-off.png`);
      await page.screenshot({ path: offFile });
      await page.evaluate(() => window.__lf3d.grass.setVisible(true));
      const ab = { pose: p.name, on: onFile, off: offFile, count: await page.evaluate(() => window.__lf3d.grass.count()) };
      (result.ab ??= []).push(ab);
    }
  }
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungueltiger WebGL-Renderer: ${result.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

const outPath = resolve(OUT, `grasebene-${LABEL}.json`);
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  query: QUERY,
  rendererString: result.rendererString,
  grassMeshInScene: result.grassMeshInScene,
  ab: result.ab ?? null,
  shots: result.shots.map((s) => `${s.pose}: calls=${s.perf.calls} tris=${s.perf.triangles} -> ${s.file}`),
  errors: result.errors,
  json: outPath,
}, null, 2));
process.exit(result.errors.length ? 1 : 0);

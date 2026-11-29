/**
 * m11-render3d-light-probe.mjs — Lane m11-render3d-lighting-mood (K1).
 *
 * Sicht-/Stimmungs-Baseline für die Licht-/Nebel-Seite des HD-2D-Ports:
 * rendert die Standard-Szene (echtes Weltfeld + Schmiede-Props via
 * Route-Interception wie scripts/m11-proto-sight-shots.mjs) und schreibt
 * TWO Shots + JSON nach ~/games/.evidence/m11-render3d-lighting-mood/:
 *   - fern: overview-Weltkamera, 960x540
 *   - nah:  closeup-Kamera, 1280x720
 * Kein Metrik-Lauf (Laplacian o. ä.) — Licht/Mood wird in K5 vom
 * art-director gesichtet; das JSON hält Szene-Zustand + Renderer-String
 * (Pflicht: iGPU, kein SwiftShader) als Beleg.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-render3d-light-probe.mjs [--dist dist] [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-lighting-mood]
 *
 * Ergebnis: <out>/light-<label>.json + light-<label>-fern-960x540.png
 *           + light-<label>-nah-1280x720.png
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-lighting-mood")));
const FORGE = join(homedir(), "games/.assetforge/done");

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hit = readdirSync(FORGE).find((d) => d.includes(`-${name}-`));
  return hit ?? null;
}

const GLB_NAMES = ["moor-baum-totholz", "moor-laternenpfahl", "ruinen-grab", "ruinen-torbogen"];

const result = {
  script: "scripts/m11-render3d-light-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  shots: {
    fern: "light-" + LABEL + "-fern-960x540.png",
    nah: "light-" + LABEL + "-nah-1280x720.png",
  },
  cameras: { fern: "overview (Welt-Kamera, 960x540)", nah: "closeup (1280x720)" },
  glbJobs: Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)])),
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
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
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  // Schmiede-GLBs per Route-Interception servieren (keine Kopie ins Repo).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = result.glbJobs[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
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

  // Spieler einfrieren (deterministische Kameraposition, identisch before/after).
  await page.evaluate(() => {
    window.__lf3d.setResolution(960, 540);
    window.__lf3d.sight.setCamera("overview");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }
  await settle();

  // fern 960x540
  await page.screenshot({ path: resolve(OUT, result.shots.fern) });
  // nah 1280x720: closeup-Kamera, größerer Viewport
  await page.evaluate(() => {
    window.__lf3d.setResolution(1280, 720);
    window.__lf3d.sight.setCamera("closeup");
  });
  await settle(45);
  await page.screenshot({ path: resolve(OUT, result.shots.nah) });

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    resStage: window.__lf3d.resStage,
    player: window.__lf3d.sight.player(),
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  result.player = info.player;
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
  && result.propsStatus !== null
  && existsSync(resolve(OUT, result.shots.fern))
  && existsSync(resolve(OUT, result.shots.nah));

writeFileSync(resolve(OUT, `light-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

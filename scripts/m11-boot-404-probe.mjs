/**
 * m11-boot-404-probe.mjs — Lane m11-assets-boot-404-kette (K1/K4).
 *
 * Boot-Messung gegen den dist-Baum (APK-faithful, Muster
 * m11-ruinen-gltf404-probe.mjs): nichts intercepten, jede 404 ist echt.
 * Beantwortet die Claude-Befunde 2026-11-30T15:28Z:
 *  (1) GET /hero-sheets/kael.png → 404?  (2) ASTC-Checksum-Zustand
 *  (RGBA8-Fallback ja/nein)?             (3) weitere 404 beim Boot?
 *
 * Erfasst: ALLE Responses mit Status >= 400 (vollständige 404-Liste),
 * sämtliche Console-Zeilen ([sprites] ASTC, [main] Hero-Layer, Warnungen),
 * Hero-Layer-Ready-State (__lf3d.kamera.heroReady), BillboardAtlas-Hook
 * (compressed-Bindung), Renderer-String. Keine FPS-Messung → kein flock.
 * Aufruf:
 *   node scripts/m11-boot-404-probe.mjs [--label k1-vorher]
 *       [--out ~/games/.evidence/m11-assets-boot-404-kette] [--dist dist]
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "boot404");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-assets-boot-404-kette")));
const VW = 1280;
const VH = 720;

const result = {
  script: "scripts/m11-boot-404-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, fester Seed 90210)",
  interception: "none — dist wird roh bedient (APK-faithful), 404s sind echt",
  http404: {}, // url → { status, count }
  badResponses: [], // [status, url] alle >= 400
  console: [], // [type, text] alle relevanten Zeilen
  heroLoad: null,
  atlasHook: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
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
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    const t = m.text();
    result.console.push([m.type(), t]);
    if (/Failed to load resource/.test(t)) return; // 404s zählt der response-Listener
  });
  page.on("response", (res) => {
    const st = res.status();
    if (st < 400) return;
    const url = res.url();
    const key = url.startsWith(base) ? url.slice(base.length) : url;
    result.badResponses.push([st, key]);
    const e = (result.http404[key] ??= { status: st, count: 0 });
    e.count += 1;
  });

  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  // Nach-Bereich: ASTC-Upgrade wartet bis zu 40×250 ms auf sheetsReady —
  // dieser Zeitraum wird abgewartet, bevor der Zustand gelesen wird.
  await new Promise((r) => setTimeout(r, 11000));

  result.heroLoad = await page.evaluate(() => window.__lf3d?.kamera?.heroReady ?? null);
  result.atlasHook = await page.evaluate(() => {
    const h = window.__lf3dBillboardAtlas;
    if (!h) return null;
    return {
      sheetsReady: h.sheetsReady ?? null,
      compressed: h.compressed ?? null,
      textureKind: h.texture ? (h.texture.isCompressedTexture ? "CompressedTexture(ASTC)" : h.texture.isDataTexture ? "DataTexture(RGBA8)" : h.texture.type) : null,
    };
  });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

const n404 = result.badResponses.filter(([s]) => s === 404).length;
const astcBound = result.atlasHook?.compressed?.format === "ASTC";
result.summary = {
  count404: n404,
  heroFailed: result.heroLoad?.failed ?? null,
  astcBound,
};
result.pass = n404 === 0 && result.rendererValid && result.errors.length === 0;

const jsonPath = join(OUT, `boot404-${LABEL}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, summary: result.summary, json: jsonPath }, null, 2));

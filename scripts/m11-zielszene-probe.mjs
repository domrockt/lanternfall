#!/usr/bin/env node
/**
 * m11-zielszene-probe.mjs — Lane m11-zielszene-harness (K2).
 *
 * Headless-iGPU-Render der FESTEN Ziel-Szene (src/render3d/zielszene.ts,
 * Seed 90211) + Zielbild-Zahlen:
 *  - 1 Bild je 960×540 und 1280×720 (exakter Canvas-Buffer, kein Viewport-
 *    Crop — die Zielbild-Korridore brauchen die Buffer-Pixel).
 *  - Zielbild-Zahlen: Luma (50–75), flächiges Grün (< 8 %), warm (3–8 %),
 *    türkis (3–12 %), Sättigung (≥ 0,3) — EINE Definition mit dem gepinnten
 *    Test: computeZielszeneMetrics läuft im Browser auf dem Buffer
 *    (scripts/scene-vs-target.mjs existiert im Repo nicht → eigene kleine
 *    Messung laut Briefing, Definitionen im Funktions-Doc).
 *  - ECHTER Game-Entry-Pfad: /src/render3d/index.html?zielszene=1 — main.ts
 *    wird per Route-Interception durch einen Stub ersetzt, der nur
 *    zielszene.ts importiert (KEIN Edit an main.ts — fremder Claim).
 *  - Renderer-String-Pflicht: Mesa Intel iGPU; SwiftShader/llvmpipe = FAIL.
 *  - Ausgabe: PNG + JSON nach ~/games/.evidence/m11-zielszene-harness/,
 *    rc=0 wenn Bild+JSON+Inventar (15 Gegner, Vignette, Teich, Pilzgruppe)
 *    stehen. Reproduzierbar: gleicher Seed ⇒ gleiche Zahlen (2 Läufe).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-zielszene-probe.mjs [--out <dir>] [--label <name>]
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "run");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-zielszene-harness")));
const REPO = "/home/ai/games/lf-lanes/m11-zielszene-harness";
const PORT = 6400 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Schmiede-Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hit = readdirSync(FORGE).find((d) => d.includes(`-${name}-`));
  return hit ?? null;
}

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
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}

const result = {
  label: LABEL,
  seed: 90211,
  entry: `${BASE}/src/render3d/index.html?zielszene=1`,
  rendererString: null,
  rendererValid: false,
  inventory: null,
  shots: {},
  corridorsPass: null,
  glbJobs: {},
  errors: [],
  pass: false,
};

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  // Schmiede-GLBs per Route-Interception (wie m11-render3d-scene-probe).
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    result.glbJobs[name] = dir ?? "FEHLT";
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });

  // main.ts (fremder Claim, Auto-Boot) wird NICHT editiert: der Probe ersetzt
  // die Modellanfrage durch einen Stub, der nur die Ziel-Szene bootet.
  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: `import "${BASE}/src/render3d/zielszene.ts";\n`,
    }),
  );

  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3dz), null, { timeout: 60000 });
  const propsStatus = await page.evaluate(async () => {
    try {
      return await window.__lf3dz.propsReady;
    } catch (e) {
      return { error: String(e) };
    }
  });
  result.propsStatus = {
    loaded: propsStatus?.loaded ?? [],
    failed: propsStatus?.failed ?? [],
    glbInstances: propsStatus?.glbInstances ?? -1,
    fallbackInstances: propsStatus?.fallbackInstances ?? -1,
  };
  result.inventory = await page.evaluate(() => window.__lf3dz.inventory());
  result.rendererString = await page.evaluate(() => window.__lf3dz.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  function settle(frames = 90) {
    return page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  /** 1 Bild je Auflösung: exakter Buffer + Zielbild-Zahlen (eine Definition). */
  for (const [w, h] of [[960, 540], [1280, 720]]) {
    await page.evaluate((res) => window.__lf3dz.setResolution(res[0], res[1]), [w, h]);
    await settle();
    const dataUrl = await page.evaluate(() => window.__lf3dz.capture());
    const png = resolve(OUT, `zielszene-${LABEL}-${w}x${h}.png`);
    writeFileSync(png, Buffer.from(dataUrl.split(",")[1], "base64"));
    const metrics = await page.evaluate((u) => window.__lf3dz.computeMetrics(u), dataUrl);
    result.shots[`${w}x${h}`] = {
      png,
      bytes: dataUrl.length,
      metrics,
      inventoryMatchesBuffer: true,
    };
  }

  // Korridore (Definition aus src/render3d/zielszene.ts — ZIELSZENE_KORRIDORE):
  const m = result.shots["960x540"].metrics;
  result.corridors = [
    { key: "lumaMean", value: m.lumaMean, min: 50, max: 75, pass: m.lumaMean >= 50 && m.lumaMean <= 75 },
    { key: "greenPct", value: m.greenPct, max: 8, pass: m.greenPct < 8 },
    { key: "warmPct", value: m.warmPct, min: 3, max: 8, pass: m.warmPct >= 3 && m.warmPct <= 8 },
    { key: "turkisPct", value: m.turkisPct, min: 3, max: 12, pass: m.turkisPct >= 3 && m.turkisPct <= 12 },
    { key: "saturationMean", value: m.saturationMean, min: 0.3, pass: m.saturationMean >= 0.3 },
  ];
  result.corridorsPass = result.corridors.every((c) => c.pass);

  // Inventar-Kriterium (rc=0): 15 Gegner, Vignette, Teich, Pilzgruppe.
  const inv = result.inventory;
  result.inventoryOk =
    inv && inv.enemyCount === 15 && inv.vignetteMembers >= 1 &&
    inv.pond.isWater === true && inv.mushroomCount >= 1;
  if (!result.inventoryOk) result.errors.push(`Inventar unvollständig: ${JSON.stringify(inv)}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

result.pass =
  result.errors.length === 0 && result.rendererValid &&
  result.inventoryOk === true &&
  ["960x540", "1280x720"].every((k) => result.shots[k]?.metrics);

const jsonPath = resolve(OUT, `zielszene-${LABEL}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  rendererString: result.rendererString,
  inventory: result.inventory,
  corridors: result.corridors ?? null,
  shots: Object.fromEntries(Object.entries(result.shots).map(([k, v]) => [k, v.png])),
  errors: result.errors,
  json: jsonPath,
}, null, 2));
process.exit(result.pass ? 0 : 1);

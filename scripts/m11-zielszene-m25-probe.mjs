#!/usr/bin/env node
/**
 * m11-zielszene-m25-probe.mjs — Lane m11-zielszene-minute25-ref (K2).
 *
 * Headless-iGPU-Render der m25-Dichte-Variante der FESTEN Ziel-Szene
 * (src/render3d/zielszene.ts, ?zielszene=m25, Seed 90211 ⊕ 0x4d25):
 *  - 1 Bild je 1280×720 und 2560×1600 (exakter Canvas-Buffer).
 *  - JSON: Gegnerzahl gerendert (billboard mesh.count), Sichtbarkeits-Zähler
 *    je Evo-Signatur (Frustum-Test am Effekt-Zentrum, exponiert via
 *    __lf3dz.evoVisibility), Luma-Mittel (computeZielszeneMetrics).
 *  - Kontaktbogen gegen das Referenzbild Wissen/zielbild/REF-minute25.png
 *    (worst 25. Minute): REF | 1280×720 | 2560×1600 in einem PNG.
 *  - ECHTER Game-Entry-Pfad: /src/render3d/index.html?zielszene=m25 — main.ts
 *    wird per Route-Interception durch einen Stub ersetzt (KEIN Edit an
 *    main.ts — fremder Claim).
 *  - Renderer-String-Pflicht: Mesa Intel iGPU; SwiftShader/llvmpipe = FAIL.
 *  - Ausgabe: PNG + JSON nach ~/games/.evidence/m11-zielszene-minute25-ref/,
 *    rc=0 wenn Bild+JSON+Inventar (300 Gegner, 6 sichtbare Evo-Signaturen)
 *    stehen.
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Aufruf:
 *   node scripts/m11-zielszene-m25-probe.mjs [--out <dir>] [--label <name>]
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
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-zielszene-minute25-ref")));
const TMP = join(homedir(), "tmp/m11-zielszene-minute25-ref");
const REPO = resolve(import.meta.dirname, "..");
const REF = "/home/ai/games/coding-brain/Wissen/zielbild/REF-minute25.png";
const PORT = 6600 + Math.floor(Math.random() * 200);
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
  mode: "m25",
  seed: 90211,
  entry: `${BASE}/src/render3d/index.html?zielszene=m25`,
  rendererString: null,
  rendererValid: false,
  inventory: null,
  shots: {},
  glbJobs: {},
  evoVisibility: null,
  evoVisibleCount: null,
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

  // Schmiede-GLBs per Route-Interception (wie m11-zielszene-probe).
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
  // die Modellanfrage durch einen Stub, der nur die m25-Ziel-Szene bootet.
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

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=m25`, { waitUntil: "load" });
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

  /** 1 Bild je Auflösung: exakter Buffer + Luma-Mittel (eine Definition). */
  for (const [w, h] of [[1280, 720], [2560, 1600]]) {
    await page.evaluate((res) => window.__lf3dz.setResolution(res[0], res[1]), [w, h]);
    await settle();
    const dataUrl = await page.evaluate(() => window.__lf3dz.capture());
    const png = resolve(OUT, `zielszene-m25-${LABEL}-${w}x${h}.png`);
    writeFileSync(png, Buffer.from(dataUrl.split(",")[1], "base64"));
    const metrics = await page.evaluate((u) => window.__lf3dz.computeMetrics(u), dataUrl);
    result.shots[`${w}x${h}`] = {
      png,
      bytes: dataUrl.length,
      lumaMean: metrics.lumaMean,
      metrics,
    };
  }

  // Sichtbarkeits-Zähler je Evo-Signatur (Frustum-Test, exponiert vom Renderer).
  result.evoVisibility = await page.evaluate(() => window.__lf3dz.evoVisibility());
  result.evoVisibleCount = result.evoVisibility.filter((e) => e.visible).length;

  // Gegnerzahl gerendert: Billboard mesh.count (wächst mit sim.enemyCount).
  result.enemyRenderedCount = await page.evaluate(
    () => window.__lf3dBillboards?.mesh?.count ?? -1,
  );

  // Inventar-Kriterium (rc=0): 300 Gegner gerendert, 6/6 Evo-Signaturen sichtbar.
  const inv = result.inventory;
  result.inventoryOk =
    inv && inv.mode === "m25" && inv.enemyCount === 300 &&
    result.enemyRenderedCount === 300 &&
    result.evoVisibleCount === 6 &&
    inv.vignetteMembers >= 1 && inv.pond.isWater === true && inv.mushroomCount >= 1;
  if (!result.inventoryOk) {
    result.errors.push(
      `Inventar unvollständig: enemyCount=${inv?.enemyCount} rendered=${result.enemyRenderedCount} ` +
      `evoVisible=${result.evoVisibleCount} inv=${JSON.stringify(inv)}`,
    );
  }

  // Kontaktbogen: REF-minute25 | 1280×720 | 2560×1600 — vertikal gestapelt
  // (je 800 px Breite), ImageMagick wenn vorhanden.
  if (existsSync(REF)) {
    mkdirSync(TMP, { recursive: true });
    const bow = resolve(OUT, `zielszene-m25-${LABEL}-kontaktbogen.png`);
    const a = result.shots["1280x720"].png;
    const b = result.shots["2560x1600"].png;
    const conv = spawn("convert", [
      "(", REF, "-resize", "800x800", ")",
      "(", a, "-resize", "800x450", ")",
      "(", b, "-resize", "800x500", ")",
      "-append", bow,
    ], { stdio: ["ignore", "ignore", "pipe"] });
    let convErr = "";
    conv.stderr.on("data", (d) => { convErr += d; });
    await new Promise((res) => conv.on("close", res));
    if (existsSync(bow)) result.kontaktbogen = bow;
    else result.errors.push(`Kontaktbogen fehlgeschlagen: ${convErr.trim()}`);
  } else {
    result.errors.push(`Referenzbild fehlt: ${REF}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
  // Nit (Reviewer): kurz auf Exit warten, kein Vite-Orphan.
  await new Promise((res) => {
    if (vite.exitCode !== null) return res(undefined);
    const t = setTimeout(() => res(undefined), 2000);
    vite.once("close", () => { clearTimeout(t); res(undefined); });
  });
}

result.pass =
  result.errors.length === 0 && result.rendererValid &&
  result.inventoryOk === true &&
  ["1280x720", "2560x1600"].every((k) => result.shots[k]?.lumaMean !== undefined);

const jsonPath = resolve(OUT, `zielszene-m25-${LABEL}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  rendererString: result.rendererString,
  enemyRenderedCount: result.enemyRenderedCount,
  evoVisibleCount: result.evoVisibleCount,
  evoVisibility: result.evoVisibility,
  luma: Object.fromEntries(Object.entries(result.shots).map(([k, v]) => [k, v.lumaMean])),
  shots: Object.fromEntries(Object.entries(result.shots).map(([k, v]) => [k, v.png])),
  kontaktbogen: result.kontaktbogen ?? null,
  errors: result.errors,
  json: jsonPath,
}, null, 2));
process.exit(result.pass ? 0 : 1);

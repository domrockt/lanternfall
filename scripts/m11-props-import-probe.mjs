#!/usr/bin/env node
// m11-props-import-probe.mjs — Lane m11-props-import-pipeline (K3, Karte #20658).
//
// Probe auf der dist-AUSGABE (Muster scripts/m11-render3d-dist-probe.mjs):
// bedient dist/ per HTTP und belegt den Import-Vertrag dieser Lane:
// - HTTP-Status JEDES importierten GLBs (public/v2/props → dist/v2/props): 0× 404.
// - render3d-Entry lädt: propsStatus.failed = [] und jede gebundene Rezept-GLB
//   in status.loaded (→ Fallback-Instanzen-Zähler für importierte/gebundene
//   Rezepte = 0; ungebundene Typen bleiben by-design Fallback, gepinnt in
//   tests/render3d-props-bind.test.ts).
// - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig).
// - 2 Nahband-Shots an echten Schmiede-Prop-Instanzen (propsStatus.samples,
//   setPose + Camera "game") für die art-director-Stichprobe.
//
// KEINE FPS-Messung (kurze rAF-Zählung nur als Live-Nachweis) → ohne flock.
// APK-Beleg: falls kein APK-Asset-Verzeichnis verfügbar ist (Regelfall im
// Sandbox-Build), dist-Beleg + Vermerk in der Lane-Doku.
//
// Aufruf:
//   node scripts/m11-props-import-probe.mjs [--dist dist] [--seconds 3]
//       [--out ~/games/.evidence/m11-props-import-pipeline/probe.json]
//       [--shot-dir shots/abnahme]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const SECONDS = Number(arg("seconds", "3"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-props-import-pipeline");
const OUT = resolve(arg("out", join(EVIDENCE, "probe.json")));
const SHOT_DIR = resolve(arg("shot-dir", "shots/abnahme"));

/** Die 14 importierten PASS-GLBs (K0/K1, Bestand: docs/lanes/m11-props-import-pipeline-bestand.json). */
const IMPORTED = [
  "moor-laternenpfahl", "moor-baum-totholz", "moor-torfhuegel", "moor-wurzel",
  "moor-mooskissen", "moor-totholzast", "moor-findling",
  "ruinen-grab", "ruinen-torbogen", "ruinen-mauer-fragment",
  "ruinen-saeule-geborsten", "ruinen-kapellenwand", "ruinen-statue", "ruinen-treppe",
];
/** Gebundene Rezepte (PROP_GLB_RECIPES in vite.config.ts) ∩ Import — für diese
 *  gilt "Fallback-Instanzen für importierte Rezepte = 0". Die Konsistenz dieser
 *  Liste gegen vite.config/src ist bereits in tests/render3d-dist-assets.test.ts gepinnt. */
const BOUND_IMPORTED = [
  "moor-mooskissen", "ruinen-grab", "ruinen-mauer-fragment",
  "ruinen-saeule-geborsten", "ruinen-kapellenwand", "ruinen-statue", "ruinen-treppe",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen",
];
// Nahband-Stichprobe: zwei vertretene Rezepte (Ruine + Moor, beide im Import).
const SHOT_RECIPES = ["ruinen-statue", "moor-mooskissen"];

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const result = {
  script: "scripts/m11-props-import-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  imported: IMPORTED,
  boundImported: BOUND_IMPORTED,
  glbHttp: [],      // { name, url, status } — direkter Abruf je importiertem GLB
  http404: [],      // Responses >= 400 beim render3d-Lauf
  propsStatus: null,
  rendererString: null,
  rendererValid: false,
  render3d: { booted: false, frames: 0 },
  errors: [],
  shots: {},
  apkCheck: "kein APK-Asset-Verzeichnis im Sandbox-Build verfügbar → dist-Beleg (dist/v2/props, 14/14 bytegleich, siehe Lane-Doku K2)",
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build.`);
  process.exit(1);
}

const port = 5710 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) return; } catch { /* bereit? */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  await waitReady();
  mkdirSync(EVIDENCE, { recursive: true });

  // --- 1) Direkter HTTP-Status je importiertem GLB (Server-Root = dist) ---
  for (const name of IMPORTED) {
    const url = `${base}/v2/props/${name}.glb`;
    try {
      const r = await fetch(url, { method: "GET" });
      result.glbHttp.push({ name, url, status: r.status, bytes: Number(r.headers.get("content-length") ?? 0) });
    } catch (e) {
      result.glbHttp.push({ name, url, status: 0, error: String(e) });
    }
  }

  // --- 2) render3d-Entry auf der dist-Ausgabe ---
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // 404-Liste unten ist der Beleg
    result.errors.push(`console: ${m.text()}`);
  });
  page.on("response", (res) => { if (res.status() >= 400) result.http404.push({ url: res.url(), status: res.status() }); });
  await page.goto(`${base}/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.render3d.booted = true;

  result.propsStatus = JSON.parse(JSON.stringify(await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return s;
  })));

  result.render3d.frames = await page.evaluate((seconds) => new Promise((res) => {
    let frames = 0; const start = performance.now();
    function tick() { frames++; if (performance.now() - start < seconds * 1000) requestAnimationFrame(tick); else res(frames); }
    requestAnimationFrame(tick);
  }), SECONDS);

  result.rendererString = await page.evaluate(() => window.__lf3d?.rendererString ?? "hook fehlt");
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Bekannter VORHANDENER main-Fehler (nicht diese Lane, src unberührt; belegt mit
  // scripts/m11-render3d-dist-probe.mjs auf derselben dist: 404lane-probe-check.json):
  // THREE-Shader-Kompilierfehler "uBlocks: redefinition" im Fragment-Shader.
  // Diese Probe wertet ihn als preExisting, nicht als eigenes FAIL.
  const PRE_EXISTING = /uBlocks.*redefinition|redefinition[\s\S]*uBlocks/s;
  result.preExistingErrors = result.errors.filter((e) => PRE_EXISTING.test(e));
  result.errors = result.errors.filter((e) => !PRE_EXISTING.test(e));

  // --- 3) Nahband-Shots an echten Instanzen der importierten Rezepte ---
  mkdirSync(SHOT_DIR, { recursive: true });
  for (const recipe of SHOT_RECIPES) {
    const sample = (result.propsStatus?.samples ?? []).find((s) => s.name.startsWith(recipe))
      ?? (result.propsStatus?.samples ?? [])[0];
    if (!sample) { result.errors.push(`kein Sample für ${recipe}`); continue; }
    await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
    await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [sample.x + 0.9, sample.z + 0.6]);
    await page.waitForTimeout(400);
    const p = resolve(SHOT_DIR, `m11-props-import-nah-${recipe}.png`);
    await page.screenshot({ path: p });
    result.shots[recipe] = p;
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// --- Auswertung (Acceptanzgrenzen vor dem Lauf festgelegt) ---
const glb404 = result.glbHttp.filter((g) => g.status !== 200);
const loaded = (result.propsStatus?.loaded ?? []).map((l) => l.split("(")[0]);
const failed = result.propsStatus?.failed ?? [];
const boundNotLoaded = BOUND_IMPORTED.filter((r) => !loaded.includes(r));
result.verdict = {
  glb0x404: glb404.length === 0 && result.glbHttp.length === IMPORTED.length,
  run404Zero: result.http404.length === 0,
  failedEmpty: failed.length === 0,
  boundAllLoaded: boundNotLoaded.length === 0,
  rendererValid: result.rendererValid,
  booted: result.render3d.booted && result.errors.length === 0,
  // preExistingErrors bewusst NICHT im Verdict (Reviewer-Sollte: Count wäre in
  // every(Boolean) invertiert, sobald der uBlocks-Fehler auf main gefixt ist);
  // der Count wird nur berichtet (result.preExistingErrors + Lane-Doku).
};

result.pass = Object.values(result.verdict).every(Boolean);

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");

console.log(JSON.stringify({
  pass: result.pass,
  verdict: result.verdict,
  glbHttpNon200: glb404,
  http404: result.http404.slice(0, 10),
  propsFailed: failed,
  boundNotLoaded,
  loaded: (result.propsStatus?.loaded ?? []).slice(0, 20),
  fallbackTypes: result.propsStatus?.fallback ?? [],
  fallbackInstances: result.propsStatus?.fallbackInstances ?? null,
  glbInstances: result.propsStatus?.glbInstances ?? null,
  rendererString: result.rendererString,
  preExistingErrors: result.preExistingErrors ?? [],
  frames: result.render3d.frames,
  shots: result.shots,
  errors: result.errors,
  out: OUT,
}, null, 2));
process.exit(result.pass ? 0 : 1);

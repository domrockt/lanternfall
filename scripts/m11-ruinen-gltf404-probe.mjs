/**
 * m11-ruinen-gltf404-probe.mjs — Lane m11-props-ruinen-gltf-404 (K0/K2).
 *
 * Repro/Abnahme für HTTP-404 auf Ruinen-Prop-GLBs im dist-Lauf (APK-Build
 * bb995f7c meldete 404 für 7 Ruinen-Rezepte → 75 Fallback-Instanzen statt
 * Schmiede-Props). Anders als scene-probe/props-probe NICHTS intercepten:
 * der dist-Baum wird exakt so bedient, wie der APK-Server ihn ausliefert —
 * jede 404 ist echt sichtbar.
 *
 * JSON: je Rezept der 7 Ruinen-GLBs — 404-Zähler (Network), GLB-Instanzen
 * (propsReady.instances), Fallback-Status, Nahband-Shot. Plus dist-Inventar
 * (welche Rezepte liegen in dist/v2/props) und Repo-Inventar (liegen die
 * GLBs im Repo?). Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-ruinen-gltf404-probe.mjs [--label ruinen-gltf404]
 *       [--out ~/games/.evidence/m11-props-ruinen-gltf-404] [--dist dist]
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "ruinen-gltf404");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-props-ruinen-gltf-404")));
const VW = 1280;
const VH = 720;

/** Die 7 gemeldeten Ruinen-Rezepte (404-Stichprobe Claude 2026-11-29T13:05Z). */
const RUINEN_RECIPES = [
  "ruinen-kapellenwand",
  "ruinen-saeule-geborsten",
  "ruinen-bogen-gestuerzt",
  "ruinen-treppe",
  "ruinen-statue",
  "ruinen-mauer-fragment",
  "ruinen-brunnen",
];

/** typeId → Rezept (PROP_GLB_BINDINGS, src/render3d/propsGltf.ts). */
const TYPEID_RECIPE = {
  ruin_wall: "ruinen-mauer-fragment",
  ruin_column: "ruinen-saeule-geborsten",
  ruin_chapel_wall: "ruinen-kapellenwand",
  ruin_statue: "ruinen-statue",
  ruin_well: "ruinen-brunnen",
  ruin_stairs: "ruinen-treppe",
  ruin_fallen_arch: "ruinen-bogen-gestuerzt",
};

const result = {
  script: "scripts/m11-ruinen-gltf404-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, fester Seed 90210)",
  interception: "none — dist wird roh bedient (APK-faithful), 404s sind echt",
  glbRequests: {}, // url → { status }
  recipes: {}, // rezept → { distFile, http404, glbInstances, shot }
  fallbackTypeIds: [],
  fallbackInstancesTotal: null,
  rendererString: null,
  rendererValid: false,
  errors: [],
  shots: {},
  pass: false,
};

// Inventare: was liegt im dist-Baum / im Repo?
result.distInventory = {};
for (const r of RUINEN_RECIPES) {
  result.distInventory[r] = existsSync(join(DIST, "v2/props", `${r}.glb`));
}
result.repoPublicV2PropsExists = existsSync("public/v2/props");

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
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // 404s zählt der response-Listener
    // Bekannter FREMD-Bug auf main (nicht diese Lane): billboards.ts declares
    // `uniform float uBlocks;` doppelt (Merge-Kollision billboard-licht ×
    // atlas-compress) → Shader-Compile-Fehler. Betrifft Billboard-Material,
    // NICHT die Prop-GLBs dieser Lane. Befund in docs/lanes/m11-props-ruinen-gltf-404.md.
    if (/uBlocks' : redefinition|Fragment shader is not compiled/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  page.on("response", (res) => {
    const url = res.url();
    if (!/\/v2\/props\/[^/]+\.glb$/.test(url)) return;
    const name = url.split("/").pop().replace(".glb", "");
    const st = res.status();
    result.glbRequests[name] ??= { statusCounts: {} };
    result.glbRequests[name].statusCounts[st] = (result.glbRequests[name].statusCounts[st] ?? 0) + 1;
  });

  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  const propsStatus = JSON.parse(await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.stringify(s);
  }));
  result.fallbackTypeIds = propsStatus.fallback ?? [];
  result.fallbackInstancesTotal = propsStatus.fallbackInstances ?? null;
  result.propsLoaded = propsStatus.loaded ?? [];
  result.propsFailed = propsStatus.failed ?? [];

  // Instanzen je Rezept (GLB-Instanzen, propsReady.instances = Positionslisten)
  const samples = propsStatus.samples ?? [];
  const settle = (frames) => page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);

  await page.evaluate((res) => { window.__lf3d.setResolution(res[0], res[1]); window.__lf3d.sight.setCamera("game"); }, [VW, VH]);
  await settle(90);

  for (const r of RUINEN_RECIPES) {
    const insts = propsStatus.instances?.[r] ?? null;
    const req = result.glbRequests[r];
    const http404 = req?.statusCounts?.[404] ?? 0;
    const entry = {
      distFile: result.distInventory[r],
      http404,
      httpStatusCounts: req?.statusCounts ?? {},
      glbInstances: Array.isArray(insts) ? insts.length : 0,
      fallback: result.fallbackTypeIds.includes(
        Object.keys(TYPEID_RECIPE).find((t) => TYPEID_RECIPE[t] === r) ?? "",
      ),
    };
    result.recipes[r] = entry;

    // Nahband-Shot: closeup-Kamera (7,5 m) nahe einer Sample-Position des
    // Rezepts, damit die GLB-Form groß im Bild belegbar ist (Muster
    // m11-render3d-props-probe.mjs K5-Korrektur).
    const s = samples.find((x) => x.name === r);
    if (s) {
      await page.evaluate(([x, z]) => {
        window.__lf3d.sight.setCamera("closeup");
        window.__lf3d.sight.setPose(x, z);
      }, [s.x + 0.7, s.z + 0.4]);
      await settle(90);
      const p = resolve(OUT, `ruinen404-${LABEL}-${r}.png`);
      await page.screenshot({ path: p });
      result.shots[r] = p;
      entry.shot = p;
      await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
    }
  }
  result.sampleCount = samples.length;

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// PASS: kein 404 auf den 7 Rezepten, jedes Rezept mit GLB-Instanzen gerendert,
// kein Fallback-Eintrag der 7 TypeIds, valider Renderer.
const allNo404 = RUINEN_RECIPES.every((r) => (result.recipes[r]?.http404 ?? 1) === 0);
const allLoaded = RUINEN_RECIPES.every((r) => (result.recipes[r]?.glbInstances ?? 0) > 0);
const noFallback = RUINEN_RECIPES.every((r) => !result.recipes[r]?.fallback);
result.pass = allNo404 && allLoaded && noFallback && result.rendererValid && result.errors.length === 0;
result.summary = { allNo404, allLoaded, noFallback };

const jsonPath = join(OUT, `ruinen404-${LABEL}.json`);
writeFileSync(jsonPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, summary: result.summary, json: jsonPath }, null, 2));
process.exit(result.pass ? 0 : 1);

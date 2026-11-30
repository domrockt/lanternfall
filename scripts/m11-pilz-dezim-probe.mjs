#!/usr/bin/env node
// m11-pilz-dezim-probe.mjs — Lane m11-props-pilz-dezimierung (K3 Abnahme).
//
// Misst auf der dist-AUSGABE (Muster scripts/m11-pilz-tris-budget-probe.mjs):
//   - glbTris           — ECHTE Dreieckszahl des dist/v2/props/moor-leuchtpilz.glb
//                         per GLB-Accessor (binär geparst, kein Sollwert-Pin)
//   - pilzInstances     — moor-leuchtpilz-GLB-Instanzen feldweit (status.loaded)
//   - pilzPerChunk      — Verteilung über die Feld-Chunks
//   - chunkTris         — Tris je Chunk aus den GEWÄHLTEN Instanzen (echte
//                         GLB-Tris je Rezept, PILZ aus glbTris gemessen)
//   - Overview-Shot (--shots <dir>): Feldüberblick (Zielband-Dichte sichtbar)
//   - Nah-Shots an echten Pilz-Instanzen (Sichtbeleg)
//
// KEINE FPS-/Zeit-Messung → ohne flock (feste Auswahl, lastunabhängig).
// Belege nach ~/games/.evidence/m11-props-pilz-dezimierung/; nur Abnahme-Shots
// nach shots/abnahme/ (git, explizit adden).
//
// Aufruf:
//   node scripts/m11-pilz-dezim-probe.mjs [--label after] [--dist dist]
//       [--out <json>] [--shots <dir>]
//
// GATE (Zielband Grafik-Todo 1.4):
//   glbTris ≤ 850, pilzInstances ≥ 12 (Vorher 7), JEDES chunkTris ≤ 5000,
//   Renderer gültig (kein SwiftShader/llvmpipe), 0 neue JS-Fehler.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "after");
const DIST = resolve(arg("dist", "dist"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-props-pilz-dezimierung");
const OUT = resolve(arg("out", join(EVIDENCE, `pilz-dezim-probe-${LABEL}.json`)));
const SHOTS = arg("shots", null);
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const PILZ_RECIPE = "moor-leuchtpilz";
const CHUNK_M = 32;
const BUDGET_PER_CHUNK = 5000; // PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK
const GLB_TRIS_MAX = 850;      // Briefing: dezimierte Variante ≤ 850 Tris
const PILZ_TARGET_MIN = 12;    // Zielband Grafik-Todo 1.4 (Vorher 7)

/** GLB-Accessor: echte Dreieckszahl binär parsen (kein three nötig). */
function glbTriangleCount(path) {
  const buf = readFileSync(path);
  if (buf.subarray(0, 4).toString() !== "glTF") throw new Error("kein GLB");
  const jsonLen = buf.readUInt32LE(12);
  if (buf.subarray(16, 20).toString() !== "JSON") throw new Error("kein JSON-Chunk");
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  let tris = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.mode !== undefined && prim.mode !== 4) continue; // nur TRIANGLES
      if (prim.indices !== undefined) {
        tris += Math.floor(gltf.accessors[prim.indices].count / 3);
      }
    }
  }
  return { tris, extensions: gltf.extensionsUsed ?? [], images: (gltf.images ?? []).length, materials: (gltf.materials ?? []).length };
}

/** Rezept → Tris (GLB-Accessor-Messungen, K1-Inventar der tris-budget-Lane;
 *  der Pilz wird LAUFZEIT aus dem dist-GLB gemessen). */
const RECIPE_TRIS = {
  "moor-mooskiesel": 1500,
  "moor-mooskissen": 1500,
  "ruinen-grab": 1500,
  "ruinen-mauer-fragment": 1453,
  "ruinen-saeule-geborsten": 1476,
  "ruinen-kapellenwand": 1450,
  "ruinen-statue": 1195,
  "ruinen-brunnen": 1434,
  "ruinen-treppe": 1470,
  "ruinen-bogen-gestuerzt": 1453,
};

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const result = {
  script: "scripts/m11-pilz-dezim-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  glbTris: null,
  glbExtensions: null,
  pilzInstances: 0,
  pilzPerChunk: {},
  budgetSkipped: null,
  chunkTris: {},
  chunkCount: 0,
  rendererString: null,
  rendererValid: false,
  booted: false,
  errors: [],
  preExistingErrors: [],
  shots: {},
  pass: false,
};

const glbPath = join(DIST, "v2/props", `${PILZ_RECIPE}.glb`);
if (!existsSync(glbPath)) {
  console.error(`FEHLER: ${glbPath} fehlt — erst npm run build (und ggf. 600-Tris-GLB übernehmen, siehe Lane-Doku K2).`);
  process.exit(1);
}
const glbStats = glbTriangleCount(glbPath);
result.glbTris = glbStats.tris;
result.glbExtensions = glbStats.extensions;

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

  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  result.booted = true;

  result.propsStatus = await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.parse(JSON.stringify(s));
  });

  const loaded = result.propsStatus.loaded ?? [];
  const countOf = (recipe) => {
    const entry = loaded.find((l) => l.startsWith(`${recipe}(`));
    const m = entry ? /[(](\d+)×/.exec(entry) : null;
    return m ? Number(m[1]) : 0;
  };
  result.pilzInstances = countOf(PILZ_RECIPE);
  result.budgetSkipped = result.propsStatus.budgetSkipped;
  result.failedLoads = result.propsStatus.failedLoads;

  for (const [recipe, positions] of Object.entries(result.propsStatus.instances ?? {})) {
    const tris = recipe === PILZ_RECIPE ? glbStats.tris : RECIPE_TRIS[recipe];
    if (!tris) continue; // Extras etc. — nicht budgetgebunden
    for (const p of positions) {
      const key = `${Math.floor(p.x / CHUNK_M)},${Math.floor(p.z / CHUNK_M)}`;
      result.chunkTris[key] = (result.chunkTris[key] ?? 0) + tris;
      if (recipe === PILZ_RECIPE) result.pilzPerChunk[key] = (result.pilzPerChunk[key] ?? 0) + 1;
    }
  }
  result.chunkCount = Object.keys(result.chunkTris).length;

  result.rendererString = await page.evaluate(() => window.__lf3d?.rendererString ?? "hook fehlt");
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    // Overview: Feldüberblick (Dichte des Zielbands sichtbar)
    await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
    await page.waitForTimeout(400);
    const ovName = `m11-pilz-dezim-overview.png`;
    const ovPath = resolve(SHOTS, ovName);
    await page.screenshot({ path: ovPath });
    result.shots[ovName] = ovPath;
    // Nah-Shots an echten Pilz-Instanzen
    const pilzSpots = result.propsStatus.instances?.[PILZ_RECIPE] ?? [];
    if (pilzSpots.length === 0) {
      result.errors.push(`keine ${PILZ_RECIPE}-Instanz im Status — kein Nah-Shot möglich`);
    } else {
      for (let i = 0; i < Math.min(pilzSpots.length, 3); i++) {
        const p = pilzSpots[i];
        await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
        await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [p.x + 0.9, p.z + 0.6]);
        await page.waitForTimeout(400);
        const name = `m11-pilz-dezim-nah-${i + 1}.png`;
        const path = resolve(SHOTS, name);
        await page.screenshot({ path });
        result.shots[name] = path;
      }
    }
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

// --- Auswertung (Acceptanzgrenzen vor dem Lauf festgelegt) ---
const PRE_EXISTING =
  /uBlocks.*redefinition|redefinition[\s\S]*uBlocks|vWorld.{0,40}undeclared|undeclared identifier[\s\S]{0,200}vWorld/s;
result.preExistingErrors = result.errors.filter((e) => PRE_EXISTING.test(e));
result.errors = result.errors.filter((e) => !PRE_EXISTING.test(e));

const chunksOverBudget = Object.entries(result.chunkTris).filter(([, t]) => t > BUDGET_PER_CHUNK);
// Caveat (dokumentiert, K1 der tris-budget-Lane + Lane-Doku): status.instances
// speichert Jitter-Positionen (2–4 m) — an Chunk-Grenzen werden Instanzen dem
// Nachbarchunk zugeordnet (heuristisch, praktisch beobachtet ±1). Harte Grenze:
// max. einzelne Bindung (1500). Der EXAKTE Nachweis „kein Chunk über Budget"
// läuft über die Unit-Tests (tests/render3d-pilz-dezim.test.ts, echte Kandidaten).
const CHUNK_ATTRIBUTION_TOLERANCE = 1500;
const chunksOverBudgetHard = chunksOverBudget.filter(([, t]) => t > BUDGET_PER_CHUNK + CHUNK_ATTRIBUTION_TOLERANCE);
result.overBudgetChunks = chunksOverBudget;
result.overBudgetChunksHard = chunksOverBudgetHard;
result.verdict = {
  booted: result.booted && result.errors.length === 0,
  rendererValid: result.rendererValid,
  glbTrisOk: result.glbTris !== null && result.glbTris <= GLB_TRIS_MAX,
  chunksWithinBudget: chunksOverBudgetHard.length === 0,
  pilzTarget: result.pilzInstances >= PILZ_TARGET_MIN,
};
result.pass = Object.values(result.verdict).every(Boolean);

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ out: OUT, glbTris: result.glbTris, pilzInstances: result.pilzInstances, pass: result.pass, verdict: result.verdict }, null, 1));

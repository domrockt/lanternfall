#!/usr/bin/env node
// m11-pilz-tris-budget-probe.mjs — Lane m11-render3d-pilz-tris-budget (K1 Baseline, K4 Verification).
//
// Misst die Pilz-Budget-Situation auf der dist-AUSGABE (Muster
// scripts/m11-props-import-probe.mjs): render3d-Entry booten, PropsStatus über
// den BESTEHENDEN Status-Mechanismus lesen (window.__lf3d.propsReady bzw.
// globalThis.__lf3dProps.status — budgetSkipped, Z. 257/497 in propsGltf.ts)
// und daraus ableiten:
//   - pilzInstances      — moor-leuchtpilz-GLB-Instanzen feldweit (aus status.loaded)
//   - budgetSkipped      — Überslauf-Positionen (Dreiecksbudget, statisch)
//   - chunkTris          — Tris-Gesamt je Feld-Chunk aus den GEWÄHLTEN (chosen)
//                          Instanz-Positionen (status.instances, Rezept→Tris
//                          Tabelle gepinnt = PROP_GLB_BINDINGS) — Caveat:
//                          Positionen sind die Jitter-Positionen (2–4 m),
//                          Chunk-Grenzfälle können um ±1 Instanz abweichen.
//   - Nah-Shot an einer echten Pilz-Instanz (--shots <dir>): setPose + Kamera
//     "game" (Muster Import-Probe) — Sichtbeleg für die Abnahme.
//
// KEINE FPS-/Zeit-Messung → ohne flock (feste Auswahl, lastunabhängig).
// Belege nach ~/games/.evidence/m11-render3d-pilz-tris-budget/ (kein
// Deliverable); nur Abnahme-Shots nach shots/abnahme/ (git, explizit adden).
//
// Aufruf:
//   node scripts/m11-pilz-tris-budget-probe.mjs [--label before|after]
//       [--dist dist] [--out <json>] [--shots <dir>]
//
// GATE (nur label=after, vor dem Fix gepinnt — Lane-Briefing K4):
//   pilzInstances ≥ 12 (Zielband, 4 vorher), JEDES chunkTris ≤ 5000 (hartes
//   Chunk-Budget), Renderer gültig (kein SwiftShader/llvmpipe), 0 neue
//   JS-Fehler (bekannter uBlocks-redefinition-Fehler = preExisting).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const DIST = resolve(arg("dist", "dist"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-pilz-tris-budget");
const OUT = resolve(arg("out", join(EVIDENCE, `probe-${LABEL}.json`)));
const SHOTS = arg("shots", null);
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Rezept → gemessene Dreiecke (SSOT: PROP_GLB_BINDINGS in src/render3d/propsGltf.ts, K1-Inventar).
 *  Extras (baum/laternenpfahl/obelisk/torbogen) sind NICHT budgetgebunden → absichtlich nicht enthalten. */
const RECIPE_TRIS = {
  "moor-mooskiesel": 1500,
  "moor-leuchtpilz": 1500,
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
const PILZ_RECIPE = "moor-leuchtpilz";
const CHUNK_M = 32;
const BUDGET_PER_CHUNK = 5000; // PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK
const PILZ_TARGET_MIN = 12; // Zielband K4 (4 vorher), keine harte Marke

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const result = {
  script: "scripts/m11-pilz-tris-budget-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  propsStatus: null,
  pilzInstances: 0,
  pilzPerChunk: {},
  budgetSkipped: null,
  chunkTris: {},        // "cx,cz" → Summe der gewählten GLB-Tris (Bound-Types, ohne Extras)
  chunkCount: 0,
  rendererString: null,
  rendererValid: false,
  booted: false,
  errors: [],
  preExistingErrors: [],
  shots: {},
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
  // ?sim=bind (Muster m11-leuchtpilz-glow-probe): Entry bootet ohne Quelle,
  // wenn weder ?sim=bind (echte Sim-Kette) noch ?mock=1 gesetzt ist.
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

  // --- Auswertung aus dem BESTEHENDEN Status ---
  const loaded = result.propsStatus.loaded ?? []; // z. B. "moor-leuchtpilz(4×, h=...)"
  const countOf = (recipe) => {
    const entry = loaded.find((l) => l.startsWith(`${recipe}(`));
    const m = entry ? /[(](\d+)×/.exec(entry) : null;
    return m ? Number(m[1]) : 0;
  };
  result.pilzInstances = countOf(PILZ_RECIPE);
  result.budgetSkipped = result.propsStatus.budgetSkipped;

  for (const [recipe, positions] of Object.entries(result.propsStatus.instances ?? {})) {
    const tris = RECIPE_TRIS[recipe];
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

  // --- Nah-Shot an einer echten Pilz-Instanz (Sichtbeleg) ---
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    const pilzSpots = result.propsStatus.instances?.[PILZ_RECIPE] ?? [];
    if (pilzSpots.length === 0) {
      result.errors.push(`keine ${PILZ_RECIPE}-Instanz im Status — kein Nah-Shot möglich`);
    } else {
      for (let i = 0; i < Math.min(pilzSpots.length, 3); i++) {
        const p = pilzSpots[i];
        await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
        await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [p.x + 0.9, p.z + 0.6]);
        await page.waitForTimeout(400);
        const name = `m11-pilz-tris-budget-${LABEL}-${i + 1}.png`;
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
// Filter der bekannten VORHANDENEN main-Fehler (Muster Import-Probe) — erst
// NACH den Shots: die Laternen-Hook-Shader kompilieren lazy beim ersten
// Shot-Render, ihre Kompilierfehler ("uBlocks redefinition" alt / "vWorld
// undeclared" seit m11-render3d-props-matband K2) treffen verspätet ein.
// K1-Baseline belegt dieselben 2 Fehler im Vorher-Lauf — preExisting, nicht
// diese Lane.
const PRE_EXISTING =
  /uBlocks.*redefinition|redefinition[\s\S]*uBlocks|vWorld.{0,40}undeclared|undeclared identifier[\s\S]{0,200}vWorld/s;
result.preExistingErrors = result.errors.filter((e) => PRE_EXISTING.test(e));
result.errors = result.errors.filter((e) => !PRE_EXISTING.test(e));

const chunksOverBudget = Object.entries(result.chunkTris).filter(([, t]) => t > BUDGET_PER_CHUNK);
result.verdict = {
  booted: result.booted && result.errors.length === 0,
  rendererValid: result.rendererValid,
  chunksWithinBudget: chunksOverBudget.length === 0,
};
if (LABEL === "after") {
  // GATE nur für den Nachher-Lauf (Baseline informativ).
  result.verdict.pilzTarget = result.pilzInstances >= PILZ_TARGET_MIN;
}
result.overBudgetChunks = chunksOverBudget;
result.pass = Object.values(result.verdict).every(Boolean);

mkdirSync(resolve(OUT, ".."), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");

console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  pilzInstances: result.pilzInstances,
  pilzPerChunk: result.pilzPerChunk,
  budgetSkipped: result.budgetSkipped,
  chunkTris: result.chunkTris,
  overBudgetChunks: chunksOverBudget,
  renderer: result.rendererString,
  errors: result.errors,
  shots: result.shots,
  out: OUT,
}, null, 2));

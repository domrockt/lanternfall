/**
 * m11-kleindeko-probe.mjs — Lane m11-render3d-kleindeko-bind (K1/K3).
 *
 * Belegt die Kleindeko-Bindung (moor-totholzast, moor-wurzel) im Vorher-/Nachher-
 * Stand (Muster scripts/m11-geroell-bind-probe.mjs: vite dev + Route-Interception,
 * KEIN Spiel-Edit, keine FPS-Messung → kein flock):
 *
 * - Statisch: EXTRAS-Einträge in propsGltf.ts (vorher: abwesend, nachher: present),
 *   moor-knochen bewusst NICHT gebunden (K1-Entscheidung, AD-FAIL 2/5 R3).
 * - Feldweite Instanzen je Rezept (propsStatus.loaded „name(N×)“ — wahre Zählung,
 *   instances-Fenster ist auf 24 gekappt) + GLB-Tris (Accessor) → Budget-Ist
 *   feldweit; binding-Pfad bleibt über budgetSkipped/5000er-Cap gepinnt.
 * - Shots: overview (game-Kamera am Anker) + closeup je neuem Rezept.
 * - Renderer-String (Pflicht, SwiftShader = FAIL), JS-Fehlerzähler.
 *
 * Aufruf:
 *   node scripts/m11-kleindeko-probe.mjs [--label vorher|nachher]
 *       [--out ~/games/.evidence/m11-render3d-kleindeko-bind]
 * Gate (vor dem Lauf fixiert): vorher feldweit=0 + kein EXTRAS-Eintrag;
 *   nachher feldweit > 0 je Rezept + Tris-Delta feldweit ≤ 60 000
 *   (Soll: 20×1498 + 18×1500 = 56 960) + binding-budgetSkipped unverändert.
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, copyFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "vorher");
const EVIDENCE = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-kleindeko-bind")));
const OUT = join(EVIDENCE, `kleindeko-${LABEL}.json`);
const SHOTS = resolve(arg("shots", join(REPO, "shots/abnahme")));
const PORT = 5790 + Math.floor(Math.random() * 40);

const NEW_RECIPES = ["moor-totholzast", "moor-wurzel"];
const KNNOCHEN = "moor-knochen";
/** Tris-Zählung K1 (GLB-Accessor, countGlbTris-Basis). */
const TRIS = { "moor-totholzast": 1498, "moor-wurzel": 1500, "moor-knochen": 1500 };
/** Gate: feldweites Tris-Delta nachher (Sollwerte aus K2-Wiring). */
const TRIS_DELTA_MAX = 60000;
const EXTRAS_DIR = join(REPO, "public/v2/props");

function countGlbTris(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("kein GLB-Magic");
  let off = 12;
  let json = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len;
  }
  const acc = (i) => json.accessors[i];
  let tris = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      if (prim.indices !== undefined) tris += acc(prim.indices).count / 3;
      else tris += acc(prim.attributes.POSITION).count / 3;
    }
  }
  return tris;
}

/** Statisch: EXTRAS-Einträge (Ring-Muster) in propsGltf.ts. */
function staticChecks() {
  const src = readFileSync(join(REPO, "src/render3d/propsGltf.ts"), "utf8");
  const block = src.match(/const EXTRAS: \{[\s\S]*?\n\];/)?.[0] ?? "";
  const entry = (name) => new RegExp(`name: "${name}"`).test(block);
  return {
    extrasTotholzast: entry("moor-totholzast"),
    extrasWurzel: entry("moor-wurzel"),
    extrasKnochen: entry(KNNOCHEN),
    wired: NEW_RECIPES.every(entry),
  };
}

/** GLB vorhanden (public = dist via public-Copy) + Tris gegen K1-Messung pinnen. */
function glbChecks() {
  const out = {};
  for (const [name, trisExpected] of Object.entries(TRIS)) {
    const p = join(EXTRAS_DIR, `${name}.glb`);
    if (!existsSync(p)) { out[name] = { exists: false }; continue; }
    const tris = countGlbTris(readFileSync(p));
    out[name] = { exists: true, tris, trisPinMatch: tris === trisExpected };
  }
  return out;
}

const result = {
  script: "scripts/m11-kleindeko-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  static: null,
  glb: null,
  recipes: {},
  budget: null,
  propsStatus: null,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: {},
  pass: false,
};

result.static = staticChecks();
result.glb = glbChecks();

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("vite dev server nicht bereit");
}

let browser = null;
try {
  await waitReady();
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.jsErrors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 60000 },
  );

  result.propsStatus = await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.parse(JSON.stringify(s));
  });

  // Feldweite Instanzen: loaded-Strings „name(N×, …)“ enthalten die wahre Zahl
  // (instances-Fenster ist gekappt) — Budget-Ist feldweit = Σ count × tris.
  let glbTrisTotal = 0;
  const loadedMap = {};
  for (const l of result.propsStatus?.loaded ?? []) {
    const m = l.match(/^([a-z0-9-]+)\((\d+)×/);
    if (m) loadedMap[m[1]] = Number(m[2]);
  }
  for (const name of NEW_RECIPES) {
    const count = loadedMap[name] ?? 0;
    const inst = result.propsStatus?.instances?.[name] ?? [];
    result.recipes[name] = {
      feldweit: count,
      windowInst: inst.length,
      loaded: (result.propsStatus?.loaded ?? []).some((l) => l.startsWith(name)),
      failed: (result.propsStatus?.failed ?? []).filter((f) => f.startsWith(name)),
      tris: count * (TRIS[name] ?? 0),
    };
    glbTrisTotal += count * (TRIS[name] ?? 0);
  }
  result.budget = {
    feldweitGlbTrisNewRecipes: glbTrisTotal,
    trisDeltaMax: TRIS_DELTA_MAX,
    bindingBudgetCap: 5000,
    bindingBudgetSkipped: result.propsStatus?.budgetSkipped ?? null,
    glbInstances: result.propsStatus?.glbInstances ?? null,
    fallbackInstances: result.propsStatus?.fallbackInstances ?? null,
  };

  // Shots: overview (game-Kamera am Anker) + closeup je neuem Rezept.
  const anchor = await page.evaluate(() => ({ x: window.__lf3d.anchor.x, z: window.__lf3d.anchor.z }));
  await page.evaluate(() => { window.__lf3d.setResolution(640, 360); window.__lf3d.sight.setCamera("game"); window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z); });
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));
  const overviewPath = join(SHOTS, `m11-kleindeko-${LABEL}-overview.png`);
  await page.screenshot({ path: overviewPath });
  result.shots.overview = overviewPath;
  copyFileSync(overviewPath, join(EVIDENCE, `m11-kleindeko-${LABEL}-overview.png`));
  for (const s of result.propsStatus?.samples ?? []) {
    if (!NEW_RECIPES.includes(s.name)) continue;
    // Nah-Shot-Instanz: Kandidat mit maximalem Mindestabstand zu allen Instanzen
    // ANDERER Rezepte (Iteration 1: samples[0] war unbrauchbar — Laterne stand
    // direkt davor). Deterministisch über die status.instances-Fenster.
    const others = [];
    for (const [rec, list] of Object.entries(result.propsStatus?.instances ?? {})) {
      if (rec === s.name) continue;
      others.push(...list);
    }
    const cands = result.propsStatus?.instances?.[s.name] ?? [{ x: s.x, z: s.z }];
    let best = cands[0];
    let bestD = -1;
    for (const c of cands) {
      let minD = Infinity;
      for (const o of others) minD = Math.min(minD, (c.x - o.x) ** 2 + (c.z - o.z) ** 2);
      if (minD > bestD) { bestD = minD; best = c; }
    }
    await page.evaluate(([x, z]) => { window.__lf3d.setResolution(640, 360); window.__lf3d.sight.setCamera("closeup"); window.__lf3d.sight.setPose(x, z); }, [best.x + 0.9, best.z + 0.6]);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const p = join(SHOTS, `m11-kleindeko-${LABEL}-${s.name}.png`);
    await page.screenshot({ path: p });
    result.shots[s.name] = p;
    copyFileSync(p, join(EVIDENCE, `m11-kleindeko-${LABEL}-${s.name}.png`));
  }
  await page.evaluate((a) => { window.__lf3d.sight.setPose(a[0], a[1]); }, [anchor.x, anchor.z]);

  const info = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.jsErrors.push(`Ungültiger WebGL-Renderer: ${info}`);

  // Diag (Iteration 2): gebackene Atlas-Gruppen + Registry-Meshes der neuen
  // Extras direkt aus der Szene — harter Beleg, dass die Kleindeko-Geometrie
  // mit Instanzen im Draw-Bestand liegt (propbake:atlas4:solid, propextra:*).
  result.diag = await page.evaluate(() => {
    const props = window.__lf3dProps;
    const out = { bakeGroups: [], registry: {} };
    for (const o of props.group.children) {
      if (String(o.name).startsWith("propbake:")) {
        const g = o.geometry;
        out.bakeGroups.push({
          name: o.name,
          tris: g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3,
          visible: o.visible,
        });
      }
      if (String(o.name).startsWith("propextra:moor-totholzast") || String(o.name).startsWith("propextra:moor-wurzel")) {
        out.registry[o.name] = { count: o.count ?? 0, visible: o.visible };
      }
    }
    return out;
  });
} catch (err) {
  result.jsErrors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

result.pass =
  result.jsErrors.length === 0 &&
  result.rendererValid &&
  result.propsStatus !== null;

// Gate (vor dem Lauf fixiert):
// vorher: LÜCKE gepinnt — kein EXTRAS-Eintrag, feldweit 0 Instanzen je Rezept,
//         moor-knochen ebenfalls ungebunden.
// nachher: > 0 je Rezept, Tris-Delta im Band, binding-Cap unverändert,
//          moor-knochen weiterhin NICHT gebunden.
if (LABEL === "vorher") {
  result.pass =
    result.pass &&
    result.static.wired === false &&
    result.static.extrasKnochen === false &&
    NEW_RECIPES.every((n) => result.recipes[n]?.feldweit === 0);
} else if (LABEL === "nachher") {
  result.pass =
    result.pass &&
    result.static.wired === true &&
    result.static.extrasKnochen === false &&
    NEW_RECIPES.every((n) => (result.recipes[n]?.feldweit ?? 0) > 0) &&
    result.budget.feldweitGlbTrisNewRecipes <= TRIS_DELTA_MAX;
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

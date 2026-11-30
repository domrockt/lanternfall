/**
 * m11-geroell-bind-probe.mjs — Lane m11-render3d-geroell-bindung (K1/K4).
 *
 * Belegt die Geröll-Bindung im Ist-/Nachher-Stand (Muster
 * scripts/m11-render3d-props-probe.mjs: vite dev + Route-Interception, KEIN
 * Spiel-Edit, keine FPS-Messung → kein flock):
 *
 * - Zählt sichtbare geroell-Instanzen feldweit (window.__lf3dProps.status,
 *   instances je Rezept) — Vorher: 0/abwesend, Nachher: > 0 je Typ.
 * - Belegt die Import-Lücke: die Route-Planung spiegelt 1:1
 *   PROP_GLB_RECIPES (vite.config.ts, glbJobDir-Mechanismus + Overrides wie
 *   planPropsGlbCopy) — was dort fehlt, liefert die Probe als 404 (wie der
 *   dist-Lauf). Ein expliziter Fetch der beiden geroell-GLBs dokumentiert
 *   den Status (Vorher: 404, Nachher: 200).
 * - Statische Prüfung: PROP_GLB_RECIPES (Import) + PROP_GLB_BINDINGS-Keys
 *   (Bindung) aus dem Quelltext.
 * - Erhalt-Pflicht (m11-build-glb-copy-override): md5 des Pilz-Overrides
 *   public/v2/props/override/moor-leuchtpilz.glb (Vorgabe 8a41f3da…);
 *   mit --dist zusätzlich md5 der dist/v2/props/*.glb inkl. Bytegleichheit
 *   Override ↔ dist.
 * - Shots game/fern nach shots/abnahme/m11-geroell-bind-<label>-*.png
 *   (+ Kopien ins Evidence-Verzeichnis), Renderer-String (Pflicht,
 *   SwiftShader = FAIL), JS-Fehlerzähler.
 *
 * Aufruf:
 *   node scripts/m11-geroell-bind-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-geroell-bindung]
 *       [--dist dist]   (md5-Belege aus dem Build-Output)
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const EVIDENCE = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-geroell-bindung")));
const OUT = join(EVIDENCE, `geroell-bind-${LABEL}.json`);
const SHOTS = resolve(arg("shots", join(REPO, "shots/abnahme")));
const DIST_DIR = arg("dist", null);
const PORT = 5770 + Math.floor(Math.random() * 40);

const GEROELL = ["geroell-steine", "geroell-platte"];
const FORGE = join(homedir(), "games/.assetforge/done");
const PILZ_OVERRIDE = join(REPO, "public/v2/props/override/moor-leuchtpilz.glb");
const PILZ_MD5_PREFIX = "8a41f3da"; // Vorgabe m11-build-glb-copy-override

/** Neuestes Schmiede-Job-Verzeichnis für ein Rezept (glbJobDir-Mechanismus). */
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hits = readdirSync(FORGE).filter((d) => d.includes(`-${name}-`)).sort();
  return hits.at(-1) ?? null;
}

function md5(p) {
  return createHash("md5").update(readFileSync(p)).digest("hex");
}

/** GLB-Dreiecke (JSON-Chunk, Accessoren, mode 4) — gleiche Zählbasis wie
 *  scripts/m11-geroell-probe.mjs (countGlbTris). */
export function countGlbTris(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("kein GLB-Magic");
  let off = 12;
  let json = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len;
  }
  if (!json) throw new Error("kein JSON-Chunk");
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

/** Statische Quelltext-Prüfung: Import-Freischaltung + Bindung (Ist-Stand). */
function staticChecks() {
  const viteSrc = readFileSync(join(REPO, "vite.config.ts"), "utf8");
  const m = viteSrc.match(/export const PROP_GLB_RECIPES = \[([\s\S]*?)\];/);
  const recipes = m ? [...m[1].matchAll(/"([a-z0-9-]+)"/g)].map((x) => x[1]) : [];
  const propsSrc = readFileSync(join(REPO, "src/render3d/propsGltf.ts"), "utf8");
  const b = propsSrc.match(/export const PROP_GLB_BINDINGS: Record<string, PropGlbBinding> = \{([\s\S]*?)\n\};/);
  const bindingTypeIds = b ? [...b[1].matchAll(/^\s{2}([a-z_]+): \{ recipe:/gm)].map((x) => x[1]) : [];
  const block = b ? b[1] : "";
  return {
    importRecipes: recipes,
    importEnabled: GEROELL.every((r) => recipes.includes(r)),
    bindingTypeIds,
    bindingPresent: GEROELL.every((r) => new RegExp(`recipe: "${r}"`).test(block)),
  };
}

const result = {
  script: "scripts/m11-geroell-bind-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  static: null,
  forge: {},
  http: {},
  geroell: {},
  propsStatus: null,
  pilzOverride: null,
  dist: null,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: {},
  pass: false,
};

result.static = staticChecks();

// Forge-Seite: Job, Tris, Bytes, md5 je geroell-Rezept (ehrlicher tris-Eintrag
// für die Bindung, K3).
for (const name of GEROELL) {
  const job = glbJobDir(name);
  const p = job ? join(FORGE, job, `${name}.glb`) : null;
  if (!p || !existsSync(p)) {
    result.forge[name] = { job, error: "GLB fehlt in der Schmiede" };
    continue;
  }
  const buf = readFileSync(p);
  result.forge[name] = { job, tris: countGlbTris(buf), bytes: buf.length, md5: md5(p) };
}

// Route-Plan spiegelt planPropsGlbCopy: Override gewinnt, sonst neuester
// Schmiede-Job — aber NUR für Rezepte, die in PROP_GLB_RECIPES freigeschaltet
// sind (Import-Lücke im Vorher-Stand → 404 wie im dist-Lauf).
function routeSrc(name) {
  if (!result.static.importRecipes.includes(name)) return null;
  // Override gewinnt (planPropsGlbCopy, Lane m11-build-glb-copy-override).
  const ov = join(REPO, "public/v2/props/override", `${name}.glb`);
  if (existsSync(ov)) return ov;
  const job = glbJobDir(name);
  const f = job ? join(FORGE, job, `${name}.glb`) : null;
  return f && existsSync(f) ? f : null;
}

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
  await ctx.route("**/v2/props/*.glb", async (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const src = routeSrc(name);
    if (!src) return route.fulfill({ status: 404, body: "nicht freigeschaltet/fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(src) });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // erwartete 404s sind messneutral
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

  // Feldweite geroell-Zählung (Vorher: 0 — Key abwesend; Nachher: > 0 je Typ).
  for (const name of GEROELL) {
    const inst = result.propsStatus?.instances?.[name] ?? [];
    result.geroell[name] = {
      feldweit: inst.length,
      loaded: (result.propsStatus?.loaded ?? []).some((l) => l.startsWith(name)),
      failed: (result.propsStatus?.failed ?? []).filter((f) => f.startsWith(name)),
    };
  }

  // Expliziter Import-Beleg: HTTP-Status der beiden GLB-URLs (wie der
  // dist-Lauf sie liefern würde).
  for (const name of GEROELL) {
    result.http[name] = await page.evaluate(async (n) => {
      const r = await fetch(`/v2/props/${n}.glb`);
      return r.status;
    }, name);
  }

  // Erhalt-Pflicht Pilz-Override (md5 8a41f3da…).
  if (existsSync(PILZ_OVERRIDE)) {
    const h = md5(PILZ_OVERRIDE);
    result.pilzOverride = { path: "public/v2/props/override/moor-leuchtpilz.glb", md5: h, matchesExpected: h.startsWith(PILZ_MD5_PREFIX) };
  } else {
    result.pilzOverride = { error: "Override-GLB fehlt" };
  }

  // Kontaktbogen: game + fern (Kopien ins Evidence-Verzeichnis).
  const anchor = await page.evaluate(() => ({ x: window.__lf3d.anchor.x, z: window.__lf3d.anchor.z }));
  for (const [cam, file] of [["game", "game"], ["overview", "fern"]]) {
    await page.evaluate((c) => { window.__lf3d.setResolution(640, 360); window.__lf3d.sight.setCamera(c); window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z); }, cam);
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), file);
    const p = join(SHOTS, `m11-geroell-bind-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    result.shots[file] = p;
    copyFileSync(p, join(EVIDENCE, `m11-geroell-bind-${LABEL}-${file}.png`));
  }
  // Nah-Shots an den Sample-Positionen der geroell-Rezepte (Muster
  // m11-render3d-props-probe.mjs K5 — die GLB-Formen groß im Bild belegbar).
  for (const s of result.propsStatus?.samples ?? []) {
    if (!GEROELL.includes(s.name)) continue;
    await page.evaluate(([x, z]) => { window.__lf3d.setResolution(640, 360); window.__lf3d.sight.setCamera("closeup"); window.__lf3d.sight.setPose(x, z); }, [s.x + 0.9, s.z + 0.6]);
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), s.name);
    const p = join(SHOTS, `m11-geroell-bind-${LABEL}-${s.name}.png`);
    await page.screenshot({ path: p });
    result.shots[s.name] = p;
    copyFileSync(p, join(EVIDENCE, `m11-geroell-bind-${LABEL}-${s.name}.png`));
  }
  await page.evaluate((a) => { window.__lf3d.sight.setPose(a[0], a[1]); }, [anchor.x, anchor.z]);

  const info = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.jsErrors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.jsErrors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

// Optional: dist-Belege (K2/K4 — nach npm run build mit --dist dist aufrufen).
if (DIST_DIR) {
  const d = resolve(REPO, DIST_DIR, "v2/props");
  const dist = {};
  for (const name of [...GEROELL, "moor-leuchtpilz"]) {
    const p = join(d, `${name}.glb`);
    if (!existsSync(p)) { dist[name] = { exists: false }; continue; }
    const entry = { exists: true, bytes: statSync(p).size, md5: md5(p) };
    if (name === "moor-leuchtpilz" && result.pilzOverride?.md5) entry.bytegleichOverride = entry.md5 === result.pilzOverride.md5;
    dist[name] = entry;
  }
  result.dist = dist;
}

result.pass =
  result.jsErrors.length === 0 &&
  result.rendererValid &&
  result.propsStatus !== null &&
  result.static !== null &&
  (result.pilzOverride?.matchesExpected ?? false);

// Label-abhängiges Messziel (Review S1, Lane m11-render3d-geroell-bindung):
// "vorher" pinnt die LÜCKE (0 Instanzen, 404, keine Bindung) — "nachher" pinnt
// das Zielband (> 0 je Typ feldweit, Import 200). Andere Labels (z. B.
// "import", K2-Zwischenstand) prüfen nur die Basis-Gates.
if (LABEL === "vorher") {
  result.pass =
    result.pass &&
    result.static.importEnabled === false &&
    result.static.bindingPresent === false &&
    GEROELL.every((name) => result.geroell[name]?.feldweit === 0) &&
    GEROELL.every((name) => result.http[name] === 404);
} else if (LABEL === "nachher") {
  result.pass =
    result.pass &&
    result.static.importEnabled === true &&
    result.static.bindingPresent === true &&
    GEROELL.every((name) => (result.geroell[name]?.feldweit ?? 0) > 0) &&
    GEROELL.every((name) => result.http[name] === 200);
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

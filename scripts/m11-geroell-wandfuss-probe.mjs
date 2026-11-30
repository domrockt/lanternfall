/**
 * m11-geroell-wandfuss-probe.mjs — Lane m11-render3d-geroell-wandfuss (K1/K4/K5).
 *
 * Belegt die Geröll-Wandfuß-Platzierung (Muster scripts/m11-geroell-bind-probe.mjs:
 * vite dev + Route-Interception, KEIN Spiel-Edit, keine FPS-Messung → kein flock):
 *
 * - Wandfuß-Abstand je geroell-Instanz (window.__lf3dProps.status, instances je
 *   Rezept): Abstand zur nächsten Wandfuß-Linie = min(x, z, FIELD_M−x, FIELD_M−z).
 *   Vorher (Ring-Extras): alle Instanzen >> 1 m (pinnt die LÜCKE).
 *   Nachher (Wandfuß-Platzierung): alle Instanzen ≤ 1,0 m.
 * - Wandseiten-Attribution über die nächste Kante (nord/ost/sued/west);
 *   Tor: Instanz-Zahl > 0 je Wandseite (nachher).
 * - Marge-Check: 0 Instanzen außerhalb des Felds, 0 Verstöße gegen die Marge
 *   (1,5 m, PROP_FELDRAND_MARGE_M) gegenüber den 3 FREMDEN Kanten je Instanz —
 *   die eigene Wand trägt das Wandfuß-Band (Owner-Entscheidung, Lane-Doku).
 *   Zusätzlich transparent gemeldet: Verstöße gegen die LITERALE 1,5-m-Marge
 *   (vorher 0 — Ring; nachher > 0 by design, Wandkontakt ist der Auftrag).
 * - Shots Spiel-Kamera an der stein-Cluster-Position je Wandseite
 *   (nord/ost/sued) + overview → shots/abnahme/m11-geroell-wandfuss-<label>-*.png
 *   (+ Kopien ins Evidence-Verzeichnis), Renderer-String (Pflicht,
 *   SwiftShader = FAIL), JS-Fehlerzähler.
 *
 * Aufruf:
 *   node scripts/m11-geroell-wandfuss-probe.mjs [--label vorher|nachher]
 *       [--out ~/games/.evidence/m11-render3d-geroell-wandfuss]
 *       [--shots shots/abnahme]
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "vorher");
const EVIDENCE = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-geroell-wandfuss")));
const OUT = join(EVIDENCE, `geroell-wandfuss-${LABEL}.json`);
const SHOTS = resolve(arg("shots", join(REPO, "shots/abnahme")));
const PORT = 5770 + Math.floor(Math.random() * 40);

const GEROELL = ["geroell-steine", "geroell-platte"];
const FORGE = join(homedir(), "games/.assetforge/done");

/** Vertragskonstanten (Lane-Doku; SSOT im Test tests/render3d-geroell-wandfuss.test.ts). */
const FIELD_M = 128;
const MARGE_M = 1.5;
const WANDFUSS_MAX_M = 1.0;

/** Abstand zur nächsten Wandfuß-Linie (N z=F, O x=F, S z=0, W x=0). */
function wandfussAbstand(x, z) {
  return Math.min(x, z, FIELD_M - x, FIELD_M - z);
}

/** Nächste Wandseite (Ties → erste in der Liste). */
function wandseite(x, z) {
  const d = { sued: z, west: x, nord: FIELD_M - z, ost: FIELD_M - x };
  return Object.entries(d).sort((a, b) => a[1] - b[1])[0][0];
}

/** GLB-Rezeptquelle für die Route (Override gewinnt, sonst neuester Schmiede-Job). */
function routeSrc(name) {
  const ov = join(REPO, "public/v2/props/override", `${name}.glb`);
  if (existsSync(ov)) return ov;
  if (!existsSync(FORGE)) return null;
  const hits = readdirSync(FORGE).filter((d) => d.includes(`-${name}-`)).sort();
  const job = hits.at(-1);
  const f = job ? join(FORGE, job, `${name}.glb`) : null;
  return f && existsSync(f) ? f : null;
}

const result = {
  script: "scripts/m11-geroell-wandfuss-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  propsStatus: null,
  geroell: {},
  wandseiten: {},
  marge: null,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: {},
  pass: false,
};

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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route("**/v2/props/*.glb", async (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const src = routeSrc(name);
    if (!src) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(src) });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // erwartete 404s sind messneutral
    result.jsErrors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host&mock=1&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 60000 },
  );

  result.propsStatus = await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.parse(JSON.stringify(s));
  });

  // Wandfuß-Analyse je Typ: Abstände, Seiten-Attribution, Marge-Checks.
  let maxAbstand = 0;
  let margeFremdVerstoesse = 0;
  let margeLiteralVerstoesse = 0;
  let ausserhalb = 0;
  const seiten = { nord: 0, ost: 0, sued: 0, west: 0 };
  const seitenJeTyp = { "geroell-steine": { nord: 0, ost: 0, sued: 0, west: 0 }, "geroell-platte": { nord: 0, ost: 0, sued: 0, west: 0 } };
  for (const name of GEROELL) {
    const inst = result.propsStatus?.instances?.[name] ?? [];
    const abstaende = inst.map((p) => Math.round(wandfussAbstand(p.x, p.z) * 1000) / 1000);
    for (const p of inst) {
      const d = wandfussAbstand(p.x, p.z);
      maxAbstand = Math.max(maxAbstand, d);
      const side = wandseite(p.x, p.z);
      seiten[side]++;
      seitenJeTyp[name][side]++;
      if (p.x < 0 || p.z < 0 || p.x > FIELD_M || p.z > FIELD_M) ausserhalb++;
      // Marge gegenüber den 3 FREMDEN Kanten (eigene Wand = Wandfuß-Band).
      // Kanten-Distanz: nord = FIELD_M − z, sued = z, west = x, ost = FIELD_M − x.
      const fremd = { nord: FIELD_M - p.z, sued: p.z, west: p.x, ost: FIELD_M - p.x };
      delete fremd[side];
      if (Math.min(...Object.values(fremd)) < MARGE_M) margeFremdVerstoesse++;
      if (d < MARGE_M) margeLiteralVerstoesse++;
    }
    result.geroell[name] = {
      feldweit: inst.length,
      maxWandfussAbstand: inst.length ? Math.max(...abstaende) : null,
      minWandfussAbstand: inst.length ? Math.min(...abstaende) : null,
      wandseiten: seitenJeTyp[name],
      loaded: (result.propsStatus?.loaded ?? []).some((l) => l.startsWith(name)),
      failed: (result.propsStatus?.failed ?? []).filter((f) => f.startsWith(name)),
    };
  }
  result.wandseiten = seiten;
  result.marge = { margeFremdVerstoesse, margeLiteralVerstoesse, ausserhalb, wandfussMaxAlle: Math.round(maxAbstand * 1000) / 1000 };

  // Shots: Spiel-Kamera an steine-Position je Wandseite (nächste zur Wandmitte
  // t=64), pose 5 m vor der Wand entlang der Inward-Achse.
  const POSES = {
    nord: (p) => [p.x, p.z - 5],
    ost: (p) => [p.x - 5, p.z],
    // 2 m nördlich des Steins → Kamera (16 m S) steht vor der Klippen-Flucht,
    // Lip + Fuß + Geröll im Depressionsband der Spiel-Kamera (Muster
    // fels-sued-Pose [64, 2] des fels-wiring-Probes).
    sued: (p) => [p.x, p.z + 2],
    west: (p) => [p.x + 5, p.z],
  };
  const steine = (result.propsStatus?.instances?.["geroell-steine"] ?? []).map((p) => ({ ...p, side: wandseite(p.x, p.z) }));
  for (const side of ["nord", "ost", "sued"]) {
    const kandidaten = steine.filter((p) => p.side === side);
    if (kandidaten.length === 0) { result.shots[side] = "keine Instanz"; continue; }
    const tOf = (p) => (side === "nord" || side === "sued" ? p.x : p.z);
    const pick = kandidaten.sort((a, b) => Math.abs(tOf(a) - 64) - Math.abs(tOf(b) - 64))[0];
    const [px, pz] = POSES[side](pick);
    await page.evaluate(([x, z]) => { window.__lf3d.setResolution(1280, 720); window.__lf3d.sight.setCamera("game"); window.__lf3d.sight.setPose(x, z); }, [px, pz]);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const p = join(SHOTS, `m11-geroell-wandfuss-${LABEL}-${side}.png`);
    await page.screenshot({ path: p });
    result.shots[side] = p;
    copyFileSync(p, join(EVIDENCE, `m11-geroell-wandfuss-${LABEL}-${side}.png`));
  }
  // Overview-Kontextshot.
  await page.evaluate(() => { window.__lf3d.setResolution(1280, 720); window.__lf3d.sight.setCamera("overview"); });
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 60) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));
  const po = join(SHOTS, `m11-geroell-wandfuss-${LABEL}-overview.png`);
  await page.screenshot({ path: po });
  result.shots.overview = po;
  copyFileSync(po, join(EVIDENCE, `m11-geroell-wandfuss-${LABEL}-overview.png`));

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

// Basis-Gates (beide Labels).
result.pass =
  result.jsErrors.length === 0 &&
  result.rendererValid &&
  result.propsStatus !== null &&
  result.propsStatus?.ready === true;

// Label-Tore:
// vorher pinnt die LÜCKE: Ring-Instanzen > 0 je Typ, aber ALLE > 1 m vom Wandfuß,
// literale Marge eingehalten (0 Verstöße) — die Wandfuß-Lücke ist der Befund.
if (LABEL === "vorher") {
  result.pass =
    result.pass &&
    GEROELL.every((n) => (result.geroell[n]?.feldweit ?? 0) > 0) &&
    (result.marge?.wandfussMaxAlle ?? 99) > WANDFUSS_MAX_M &&
    (result.marge?.margeLiteralVerstoesse ?? 99) === 0 &&
    (result.marge?.ausserhalb ?? 99) === 0;
} else if (LABEL === "nachher") {
  result.pass =
    result.pass &&
    GEROELL.every((n) => (result.geroell[n]?.feldweit ?? 0) > 0) &&
    Object.values(result.wandseiten ?? {}).every((v) => v > 0) &&
    GEROELL.every((n) => (result.geroell[n]?.maxWandfussAbstand ?? 99) <= WANDFUSS_MAX_M) &&
    (result.marge?.margeFremdVerstoesse ?? 99) === 0 &&
    (result.marge?.ausserhalb ?? 99) === 0;
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

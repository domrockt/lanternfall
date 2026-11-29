/**
 * m11-ruinen-bind-probe.mjs — Lane m11-render3d-ruinen-bind (K4).
 *
 * Probe auf der dist-AUSGABE (Muster scripts/m11-render3d-dist-probe.mjs):
 * bedient dist/ per HTTP, lädt dist/render3d/index.html und belegt die
 * Worldgen-Bindung der 6 neuen Ruinen-Rezepte (Lane m11-assets-ruinen-props-r2):
 * - propsReady-Status: JEDES der 6 neuen Rezepte mit ≥ 1 geladener GLB-Instanz
 *   (loaded "rezept(N×, …)") und ≥ 1 Eintrag in status.instances (K4-Abnahme).
 * - Shots: game/fern + je neuem Rezept eine Nahaufnahme an der Instanz nahe dem
 *   Anchor (Biome-Konsistenz, Muster m11-render3d-ruinen-probe.mjs R4: game-Cam).
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig).
 *
 * KEIN FPS-Budget → kein flock. Aufruf:
 *   node scripts/m11-ruinen-bind-probe.mjs [--label after]
 *       [--out ~/games/.evidence/m11-render3d-ruinen-bind]
 * dist/render3d muss existieren (npm run build, zweiter Pass kopiert die GLBs).
 */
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

const LABEL = arg("label", "after");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-ruinen-bind")));
const DIST = resolve("dist");

// Die 6 neuen Rezepte (Lane m11-render3d-ruinen-bind K2, Bindungstabelle).
const NEU = [
  "ruinen-saeule-geborsten",
  "ruinen-kapellenwand",
  "ruinen-statue",
  "ruinen-brunnen",
  "ruinen-treppe",
  "ruinen-bogen-gestuerzt",
];

const result = {
  script: "scripts/m11-ruinen-bind-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  /** rezept → { geladen: N, instances: M } für die 6 neuen Typen. */
  neueTypen: {},
  fehlendeTypen: [],
  cameras: {},
  shots: {},
  errors: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error("FEHLER: dist/render3d/index.html fehlt — erst npm run build (zweiter Pass kopiert die GLBs).");
  process.exit(1);
}

const port = 5560 + Math.floor(Math.random() * 300);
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
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await require("playwright");
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message ?? e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 60000 },
  );
  result.propsStatus = await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.parse(JSON.stringify(s));
  });

  // K4-Kern: jedes neue Rezept ≥ 1 geladene GLB-Instanz im Worldgen.
  for (const recipe of NEU) {
    const loaded = (result.propsStatus.loaded ?? []).find((l) => l.startsWith(recipe));
    const instances = (result.propsStatus.instances ?? {})[recipe] ?? [];
    result.neueTypen[recipe] = {
      geladen: loaded ? Number((loaded.match(/\((\d+)×/) ?? [0, 0])[1]) : 0,
      status: loaded ?? null,
      instances: instances.length,
    };
    if (!loaded || result.neueTypen[recipe].geladen < 1 || instances.length < 1) {
      result.fehlendeTypen.push(recipe);
    }
  }
  if (result.fehlendeTypen.length > 0) {
    result.errors.push(`K4 verfehlt — neue Typen ohne geladene Worldgen-Instanz: ${result.fehlendeTypen.join(", ")}`);
  }
  if ((result.propsStatus.failed ?? []).length > 0) {
    result.errors.push(`GLB-Ladefehler: ${result.propsStatus.failed.join("; ")}`);
  }

  const settle = (frames) => page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);

  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });

  async function shoot(cam, file) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, cam);
    await settle(90);
    const p = resolve(OUT, `ruinen-bind-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    result.shots[file] = p;
    result.cameras[file] = await page.evaluate(() => {
      const r = window.__lf3d.info.render;
      return { calls: r.calls, triangles: r.triangles };
    });
  }

  await shoot("game", "game");
  await shoot("overview", "fern");

  // Nahaufnahmen: Instanz nahe dem Anchor (Muster m11-render3d-ruinen-probe.mjs
  // R4 — EINE Kamera (game, dist 14) für alle Nah-Shots, Biome-Konsistenz).
  const anchor = await page.evaluate(() => ({ x: window.__lf3d.anchor.x, z: window.__lf3d.anchor.z }));
  const dist2 = (p) => (p.x - anchor.x) ** 2 + (p.z - anchor.z) ** 2;
  for (const recipe of NEU) {
    const list = result.propsStatus?.instances?.[recipe] ?? [];
    if (list.length === 0) continue;
    const s = list.reduce((a, b) => (dist2(b) < dist2(a) ? b : a));
    await page.evaluate(() => { window.__lf3d.sight.setCamera("game"); });
    await settle(30);
    await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [s.x + 0.9, s.z + 0.6]);
    await settle(60);
    const p = resolve(OUT, `ruinen-bind-${LABEL}-${recipe}.png`);
    await page.screenshot({ path: p });
    result.shots[recipe] = p;
  }
  await page.evaluate((a) => { window.__lf3d.sight.setPose(a[0], a[1]); }, [anchor.x, anchor.z]);

  const info = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && result.propsStatus !== null;
writeFileSync(join(OUT, `ruinen-bind-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ pass: result.pass, neueTypen: result.neueTypen, errors: result.errors, shots: result.shots }, null, 2));
process.exit(result.pass ? 0 : 1);

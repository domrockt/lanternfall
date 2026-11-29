/**
 * m11-render3d-props-probe.mjs — Lane m11-render3d-props-gltf-bind (K1/K5).
 *
 * Rendert die Standard-Welt des render3d-Prototyps (vite dev, ?res=host) und
 * liefert before/after-Belege zur Prop-Bindung:
 * - Shots: game (nah), overview (fern), closeup (Spieler-Nähe) — 640x360 Stufe A
 *   plus fern in 960x540 für die Sichtprüfung.
 * - JSON: Renderer-String (Pflicht, SwiftShader = FAIL), propsReady-Status
 *   (geladene Rezepte, Fallbacks), renderer.info.render (Draw-Calls/Dreiecke,
 *   je Kamera nach 90 Frames), Prop-Instanzzahlen.
 *
 * GLBs werden per Route-Interception aus .assetforge/done serviert (keine Kopie
 * ins Repo; Muster scripts/m11-proto-sight-shots.mjs). Keine FPS-Messung →
 * kein flock. Aufruf:
 *   node scripts/m11-render3d-props-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-props-gltf-bind]
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-props-gltf-bind")));
const PORT = 5730 + Math.floor(Math.random() * 40);

// Rezept -> Schmiede-Job (GLB-Quelle). Identisch zur Bindungstabelle in propsGltf.ts.
const GLB_JOBS = {
  "moor-baum-totholz": "20261128-225442-moor-baum-totholz-1779",
  "moor-laternenpfahl": "20261128-223354-moor-laternenpfahl-55c9",
  "ruinen-grab": "20261128-223354-ruinen-grab-2982",
  "ruinen-torbogen": "20261128-231731-ruinen-torbogen-dd1a",
  "moor-mooskiesel": "20261129-012946-moor-mooskiesel-ff44",
  "moor-leuchtpilz": "20261129-012946-moor-leuchtpilz-c80f",
  "moor-mooskissen": "20261128-235430-moor-mooskissen-da44",
};
const FORGE = join(process.env.HOME, "games/.assetforge/done");

const result = {
  script: "scripts/m11-render3d-props-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  cameras: {},
  errors: [],
  shots: {},
  pass: false,
};

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { stdio: ["ignore", "ignore", "inherit"] },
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
  mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.route("**/v2/props/*.glb", async (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = GLB_JOBS[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
  const page = await ctx.newPage();
  const windowAnchor = { x: 0, z: 0 }; // Anchor aus __lf3d (nach Load gesetzt)
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Bekannter Zustand: GLB-Routen, die der Probe absichtlich NICHT serviert
    // (Fallback-Demo), loggen Failed to load resource — messneutral.
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 60000 },
  );
  result.propsStatus = await page.evaluate(async () => {
    const s = await window.__lf3d.propsReady;
    return JSON.parse(JSON.stringify(s));
  });
  windowAnchor.x = await page.evaluate(() => window.__lf3d.anchor.x);
  windowAnchor.z = await page.evaluate(() => window.__lf3d.anchor.z);

  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });

  const settle = (frames) => page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);

  async function shoot(cam, file, big = false) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, cam);
    await settle(90);
    const p = resolve(OUT, `props-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    result.shots[file] = p;
    const info = await page.evaluate(() => {
      const r = window.__lf3d.info.render;
      return { calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines };
    });
    result.cameras[file] = info;
    if (big) {
      await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [960, 540]);
      await settle(45);
      const pb = resolve(OUT, `props-${LABEL}-${file}-960x540.png`);
      await page.screenshot({ path: pb });
      result.shots[`${file}-960x540`] = pb;
      await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [640, 360]);
      await settle(45);
    }
  }

  await shoot("game", "game", true);
  await shoot("overview", "fern", true);
  await shoot("closeup", "nah");

  // K5-Korrektur (art-director FAIL 3/5): Nahaufnahmen an den Sample-Positionen
  // der gebundenen Rezepte (Laterne beleuchtet den Nahbereich) — damit sind die
  // GLB-Formen (Mooskissen, Kiesel) groß im Bild belegbar.
  for (const s of result.propsStatus?.samples ?? []) {
    if (!["moor-mooskissen", "moor-mooskiesel", "ruinen-grab"].includes(s.name)) continue;
    await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [s.x + 0.9, s.z + 0.6]);
    await settle(60);
    const p = resolve(OUT, `props-${LABEL}-${s.name}.png`);
    await page.screenshot({ path: p });
    result.shots[s.name] = p;
  }
  await page.evaluate((a) => { window.__lf3d.sight.setPose(a[0], a[1]); }, [windowAnchor.x, windowAnchor.z]);

  const info = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && result.propsStatus !== null;
writeFileSync(join(OUT, `props-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

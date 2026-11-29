/**
 * m11-render3d-ruinen-probe.mjs — Lane m11-render3d-propsgltf-ruinen (K5).
 *
 * Rendert die Standard-Welt des render3d-Prototyps (vite dev, ?res=host) und
 * belegt die Ruinen-Bindungen (K2) + Variation (K3) + Budget (K4):
 * - Shots: game/fern/nah + Nahaufnahmen an den Sample-Positionen der
 *   Ruinen-Rezepte (grab, mauer-fragment, obelisk, torbogen).
 * - JSON: Renderer-String (Pflicht, SwiftShader = FAIL), propsReady-Status,
 *   renderer.info je Kamera, Ruinen-Sichtbarkeits-Zähler.
 * Abnahme: ≥ 3 Ruinen-GLB-Typen geladen, Dreiecke ≤ RUINEN_TRI_GATE (206 060 =
 * Baseline 164 840 + 25 %, Lane-Doku m11-render3d-props-gltf-bind K5).
 *
 * GLBs per Route-Interception aus .assetforge/done (keine Kopie ins Repo).
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-render3d-ruinen-probe.mjs [--label after]
 *       [--out ~/games/.evidence/m11-render3d-propsgltf-ruinen]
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

const LABEL = arg("label", "after");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-propsgltf-ruinen")));
const PORT = 5770 + Math.floor(Math.random() * 40);

// Rezept -> Schmiede-Job (GLB-Quelle). Identisch zur Bindungstabelle in
// propsGltf.ts + Lane-Doku K1 (mauer-fragment c7e7, obelisk 2bc4).
const GLB_JOBS = {
  "moor-baum-totholz": "20261128-225442-moor-baum-totholz-1779",
  "moor-laternenpfahl": "20261128-223354-moor-laternenpfahl-55c9",
  "ruinen-grab": "20261128-223354-ruinen-grab-2982",
  "ruinen-torbogen": "20261128-231731-ruinen-torbogen-dd1a",
  "ruinen-obelisk": "20261129-033630-ruinen-obelisk-2bc4",
  "ruinen-mauer-fragment": "20261129-022225-ruinen-mauer-fragment-c7e7",
  "moor-mooskiesel": "20261129-012946-moor-mooskiesel-ff44",
  "moor-leuchtpilz": "20261129-012946-moor-leuchtpilz-c80f",
  "moor-mooskissen": "20261128-235430-moor-mooskissen-da44",
};
const FORGE = join(process.env.HOME, "games/.assetforge/done");
const RUINEN_RECIPES = ["ruinen-grab", "ruinen-mauer-fragment", "ruinen-obelisk", "ruinen-torbogen"];
const RUINEN_TRI_GATE = 206060; // Baseline 164 840 + 25 % (Gate Lane-Doku props-gltf-bind)

const result = {
  script: "scripts/m11-render3d-ruinen-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  ruinenGeladen: [],
  ruinenTypenSichtbar: 0,
  triGate: RUINEN_TRI_GATE,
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
  const windowAnchor = { x: 0, z: 0 };
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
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
  result.ruinenGeladen = (result.propsStatus?.loaded ?? [])
    .filter((l) => RUINEN_RECIPES.some((r) => l.startsWith(r)));
  result.ruinenTypenSichtbar = result.ruinenGeladen.length;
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
    const p = resolve(OUT, `ruinen-${LABEL}-${file}.png`);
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
      const pb = resolve(OUT, `ruinen-${LABEL}-${file}-960x540.png`);
      await page.screenshot({ path: pb });
      result.shots[`${file}-960x540`] = pb;
      await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [640, 360]);
      await settle(45);
    }
  }

  await shoot("game", "game", true);
  await shoot("overview", "fern", true);
  await shoot("closeup", "nah");

  // Nahaufnahmen an den Ruinen-Instanzen (Status.instances, K5 Versuch 2):
  // - Pro Rezept die Instanz NAHE dem Anchor wählen — Stimmung (Fog/Biome) wird
  //   an der Spielerpose gewichtet (main.ts lights.setBiome), Sample-Instanzen in
  //   fremder Zone erzeugten den Beleuchtungs-Bruch (AD-FAIL R1 Befund 1).
  // - Kamera je Objektgröße: closeup (dist 7.5, ~3.3 m Bildhöhe) reicht für
  //   Grab/Mauer; Obelisk (3.2 m) + Torbogen (2.6 m) brauchen die game-Cam
  //   (dist 14, ~6.2 m) — AD-FAIL R1 Befund 3 (Spitze beschnitten) hatte die
  //   Ursache im weiterlaufenden closeup-Cam, nicht in der Pose.
  // R4: EINE Kamera für alle Nah-Shots (game, dist 14, ~6.2 m Bildhöhe) —
  // einheitliche Stimmung/Perspektive, Obelisk/Torbogen passen komplett,
  // Grab/Mauer mit kleineren Offszenen-Offsets zentriert.
  const NEAR_CAM = { "ruinen-grab": "game", "ruinen-mauer-fragment": "game", "ruinen-torbogen": "game", "ruinen-obelisk": "game" };
  const OFFS = { "ruinen-grab": [0.5, 0.35], "ruinen-mauer-fragment": [0.5, 0.35], "ruinen-torbogen": [1.2, 0.8], "ruinen-obelisk": [1.2, 0.8] };
  const dist2 = (p) => (p.x - windowAnchor.x) ** 2 + (p.z - windowAnchor.z) ** 2;
  const nearInstance = (name) => {
    const list = result.propsStatus?.instances?.[name] ?? [];
    if (list.length === 0) return null;
    return list.reduce((a, b) => (dist2(b) < dist2(a) ? b : a));
  };
  for (const name of RUINEN_RECIPES) {
    const s = nearInstance(name) ?? (result.propsStatus?.samples ?? []).find((x) => x.name === name);
    if (!s) { result.errors.push(`Keine Instanz für ${name} (weder instances noch samples)`); continue; }
    const [dx, dz] = OFFS[name] ?? [0.9, 0.6];
    await page.evaluate((cam) => { window.__lf3d.sight.setCamera(cam); }, NEAR_CAM[name] ?? "game");
    await settle(30);
    await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [s.x + dx, s.z + dz]);
    await settle(60);
    const p = resolve(OUT, `ruinen-${LABEL}-${name}.png`);
    await page.screenshot({ path: p });
    result.shots[name] = p;
    // Abnahme-Auflösung: große Variante je Ruinen-Nahaufnahme (Beleg shots/abnahme).
    await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [960, 540]);
    await settle(45);
    const pb = resolve(OUT, `ruinen-${LABEL}-${name}-960x540.png`);
    await page.screenshot({ path: pb });
    result.shots[`${name}-960x540`] = pb;
    await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [640, 360]);
    await settle(45);
  }
  await page.evaluate((a) => { window.__lf3d.sight.setPose(a[0], a[1]); }, [windowAnchor.x, windowAnchor.z]);

  const info = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererString = info;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
  if (result.ruinenTypenSichtbar < 3) {
    result.errors.push(`Abnahme verfehlt: nur ${result.ruinenTypenSichtbar} Ruinen-GLB-Typen geladen (Ziel ≥ 3): ${result.ruinenGeladen.join(", ")}`);
  }
  const tris = result.cameras.game?.triangles ?? 0;
  if (tris > RUINEN_TRI_GATE) {
    result.errors.push(`Dreiecksbudget verfehlt: ${tris} > ${RUINEN_TRI_GATE}`);
  }
  if ((result.propsStatus?.failed ?? []).length > 0) {
    result.errors.push(`GLB-Ladefehler: ${result.propsStatus.failed.join("; ")}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && result.propsStatus !== null;
writeFileSync(join(OUT, `ruinen-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

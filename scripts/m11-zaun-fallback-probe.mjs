#!/usr/bin/env node
/**
 * m11-zaun-fallback-probe — Lane m11-render3d-zaun-fallback (K1/K4).
 *
 * Nah-Shot des ruin_fence-Fallbacks (fallbackPropFor, src/render3d/props.ts):
 * rendert die Standard-Welt (vite dev, ?res=host), wählt die dem Anchor nächste
 * ruin_fence-Instanz (deterministische Worldgen-Platzierung, Seed 1234) und
 * schießt closeup-Cam (dist 7.5, ~3,3 m Bildhöhe) + 960x540-Abnahme-Variante.
 *
 * JSON: Renderer-String (Pflicht, SwiftShader = FAIL), propsReady-Status,
 * Fallback-Liste (muss ruin_fence enthalten), gewählte Instanz, renderer.info.
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-zaun-fallback-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-zaun-fallback]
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
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-zaun-fallback")));
const PORT = 5770 + Math.floor(Math.random() * 40);

// GLB-Quellen wie im Ruinen-Probe (Produktionsnähe; der Zaun selbst bleibt
// Fallback — ruin_fence hat bewusst kein GLB-Binding).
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

const result = {
  script: "scripts/m11-zaun-fallback-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  fenceInFallback: false,
  fenceColor: null,
  fenceInstances: 0,
  chosen: null,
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
  result.fenceInFallback = (result.propsStatus?.fallback ?? []).includes("ruin_fence");
  if (!result.fenceInFallback) result.errors.push("ruin_fence nicht im Fallback-Pfad (propsStatus.fallback)");

  // Fallback-Farbe (SSOT: src/render3d/props.ts) — für Vorher/Nachher-Vergleich.
  result.fenceColor = await page.evaluate(async () => {
    const m = await import("/src/render3d/props.ts");
    return m.fallbackPropFor("ruin_fence")?.color ?? null;
  });

  // Dem Anchor nächste Zaun-Instanz (deterministische Worldgen-Platzierung).
  const anchor = await page.evaluate(() => ({ x: window.__lf3d.anchor.x, z: window.__lf3d.anchor.z }));
  const fences = await page.evaluate(async () => {
    const { placeProps } = await import("/src/worldgen/props.ts");
    const { RUINS_SET } = await import("/assets/world/ruins-set.ts");
    const { FIELD } = await import("/src/render3d/worldfield.ts");
    const { PROP_WORLDGEN_SEED } = await import("/src/render3d/propsGltf.ts");
    return placeProps(FIELD, PROP_WORLDGEN_SEED, RUINS_SET)
      .filter((i) => i.typeId === "ruin_fence")
      .map((i) => ({ x: i.x, z: i.y }));
  });
  result.fenceInstances = fences.length;
  if (fences.length === 0) {
    result.errors.push("Keine ruin_fence-Instanzen in der Worldgen-Platzierung");
  } else {
    const chosen = fences.reduce((a, b) =>
      ((b.x - anchor.x) ** 2 + (b.z - anchor.z) ** 2) < ((a.x - anchor.x) ** 2 + (a.z - anchor.z) ** 2) ? b : a);
    result.chosen = chosen;

    await page.evaluate(() => {
      window.__lf3d.setResolution(640, 360);
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    });
    const settle = (frames) => page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
    await settle(90);
    // Pose leicht versetzt, damit der Zaun (1,8 m breit) mittig im Bild steht.
    await page.evaluate(([x, z]) => { window.__lf3d.sight.setPose(x, z); }, [chosen.x + 1.1, chosen.z + 0.8]);
    await settle(60);
    const p = resolve(OUT, `zaun-${LABEL}-nah.png`);
    await page.screenshot({ path: p });
    result.shots.nah = p;
    result.cameras = await page.evaluate(() => {
      const r = window.__lf3d.info.render;
      return { calls: r.calls, triangles: r.triangles };
    });
    if (LABEL === "after") {
      await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [960, 540]);
      await settle(45);
      const pb = resolve(OUT, "m11-zaun-fallback-after-960x540.png");
      await page.screenshot({ path: pb });
      result.shots.abnahme = pb;
    }
  }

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

result.pass = result.errors.length === 0 && result.rendererValid && result.fenceInFallback;
writeFileSync(join(OUT, `zaun-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

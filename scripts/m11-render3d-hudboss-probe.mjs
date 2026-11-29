/**
 * m11-render3d-hudboss-probe.mjs — Lane m11-render3d-hud-boss-banner (K4).
 *
 * Headless-Render des 3D-HUD-Boss-Banners (Boss-HP-Leiste + Ankündigungs-
 * Banner + Countdown) für alle 3 Phasen. Die ECHTE Quelle (BossMirror,
 * Verkabelung in main.ts) ist NICHT Teil dieser Lane — daher rendert der
 * Probe das HUD isoliert: reiner Plan-Pfad (demoHudCoreState(t, phase) ->
 * hudViewModelWithBoss -> planHudOverlay -> applyHudOps -> Canvas) mit dem
 * echten Glyph-Raster aus src/render3d/hud.ts, geladen über den Vite-Dev-
 * Server (TS-Transform, kein Repo-Build-Eingriff).
 *
 * Prüft je Phase × Format:
 * - WebGL-Renderer-String der Page (SwiftShader/llvmpipe = ungültig)
 * - Plan ganzzahlig (rect x/y/w/h, text x/y)
 * - auditHudOps leer (0 fraktionale Kanten)
 * - 0 Überlappungen der Boss-Ops mit den Kern-HUD-Zonen (hudAnchorBoxes)
 * Screenshots (Abnahme, git-tracked):
 *   shots/abnahme/m11-render3d-hud-boss-banner-<phase>-<format>.png
 *   + Kopie nach ~/games/.evidence/m11-render3d-hud-boss-banner/
 * Rohdaten: ~/games/.evidence/m11-render3d-hud-boss-banner/hudboss-probe.json
 *
 * Aufruf: node scripts/m11-render3d-hudboss-probe.mjs
 *   (kein flock: kein FPS-Budget, Screenshots + Ganzzahl-Prüfung sind
 *   lastunabhängig)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-boss-banner");
const SHOTS = resolve("shots/abnahme");

/** HUD-Logik-Auflösung (640×360-Referenz wie m11-render3d-hud-bind). */
const HUD_W = 640;
const HUD_H = 360;

const PHASES = ["none", "announce", "active"];

const FORMATS = [
  { name: "640x360", vw: 640, vh: 360, dsf: 1 },
  { name: "780x360x3", vw: 780, vh: 360, dsf: 3 },
  { name: "1080p", vw: 1920, vh: 1080, dsf: 1, upscale: 3 },
];

const result = {
  script: "scripts/m11-render3d-hudboss-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  combos: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- Vite-Dev-Server als TS-Modulquelle (kein Build-Eingriff im Repo) -------

const port = 5900 + Math.floor(Math.random() * 90);
const vite = spawn("npx", ["vite", "--port", String(port), "--strictPort", "--logLevel", "warn"], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`${base}/src/render3d/hud.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Vite-Dev-Server nicht bereit");
}

// --- In-Page-Prüfung + Render ------------------------------------------------

const PAGE_MAIN = `
  (async () => {
    const hud = await import("${base}/src/render3d/hud.ts");
    const core = await import("${base}/src/ui/hud-core.ts");
    window.__probe = { hud, core };

    // WebGL-Renderer-String (Test-Chrome muss auf der iGPU rendern).
    const glCanvas = document.createElement("canvas");
    const gl = glCanvas.getContext("webgl2");
    let rstring = "unknown";
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      rstring = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    }
    window.__rstring = rstring;

    const stage = document.getElementById("stage");
    const canvas = document.createElement("canvas");
    canvas.width = ${HUD_W};
    canvas.height = ${HUD_H};
    canvas.style.imageRendering = "pixelated";
    stage.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    window.__renderPhase = (phase, time) => {
      const cache = hud.createHudTextCache();
      const state = hud.demoHudCoreState(time, phase);
      const vm = hud.hudViewModelWithBoss(${HUD_W}, ${HUD_H}, state);
      const ops = hud.planHudOverlay(vm, cache);
      hud.applyHudOps(ctx, ops, cache);

      const nonInt = ops.filter((o) =>
        (o.kind === "rect" && !(Number.isInteger(o.x) && Number.isInteger(o.y)
          && Number.isInteger(o.w) && Number.isInteger(o.h)))
        || (o.kind === "text" && !(Number.isInteger(o.x) && Number.isInteger(o.y)))
      ).length;
      const audit = hud.auditHudOps(ops, ${HUD_W}, ${HUD_H});

      // Boss-Ops (y >= Platte) gegen Kern-HUD-Zonen — AC K3.
      const plateY = 30;
      const zones = Object.values(
        core.hudAnchorBoxes(${HUD_W}, ${HUD_H}, { iconCount: 4 }),
      );
      const bossOps = ops.filter((o) => (o.kind === "rect" ? o.y >= plateY : o.y >= plateY));
      const rectOf = (o) => o.kind === "rect"
        ? { x: o.x, y: o.y, w: o.w, h: o.h }
        : { x: o.x, y: o.y, w: o.text.length * 6, h: 7 };
      let overlaps = 0;
      for (const o of bossOps) {
        const r = rectOf(o);
        for (const z of zones) {
          if (r.x < z.x + z.w && z.x < r.x + r.w && r.y < z.y + z.h && z.y < r.y + r.h) overlaps++;
        }
      }
      const bossTexts = ops.filter((o) => o.kind === "text" && o.y >= plateY).map((o) => o.text);
      return { opsCount: ops.length, nonInt, auditLen: audit.length, overlaps, bossTexts };
    };
    return { rstring };
  })()
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const fmt of FORMATS) {
    const context = await browser.newContext({
      viewport: { width: fmt.vw, height: fmt.vh },
      deviceScaleFactor: fmt.dsf,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`[${fmt.name}] pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.errors.push(`[${fmt.name}] console: ${m.text()}`);
    });
    await page.setContent(
      `<body style="margin:0;background:#000"><div id="stage" style="width:${HUD_W * (fmt.upscale ?? 1)}px;height:${HUD_H * (fmt.upscale ?? 1)}px"></div></body>`,
    );
    const { rstring } = await page.evaluate(`(${PAGE_MAIN})()`);
    if (!result.rendererString) {
      result.rendererString = rstring;
      const r = (rstring || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }

    for (const phase of PHASES) {
      const check = await page.evaluate(`((f) => window.__renderPhase(f, 120.5))("${phase}")`);
      check.ok = check.nonInt === 0 && check.auditLen === 0 && check.overlaps === 0;
      const shot = `m11-render3d-hud-boss-banner-${phase}-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shot);
      await page.screenshot({ path: shotAbs, clip: {
        x: 0, y: 0,
        width: HUD_W * (fmt.upscale ?? 1),
        height: HUD_H * (fmt.upscale ?? 1),
      } });
      copyFileSync(shotAbs, resolve(EVIDENCE, shot));
      result.combos[`${phase}/${fmt.name}`] = { shot: `shots/abnahme/${shot}`, check };
    }
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && Object.values(result.combos).every((c) => c.check.ok)
    && result.errors.length === 0;
  writeFileSync(resolve(EVIDENCE, "hudboss-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  writeFileSync(resolve(EVIDENCE, "hudboss-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}

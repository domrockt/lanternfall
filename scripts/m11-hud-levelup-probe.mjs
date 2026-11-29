/**
 * m11-hud-levelup-probe.mjs — Lane m11-render3d-hud-levelup-panel (K2).
 *
 * Headless-iGPU-Render des HD-2D-Entry (dist/render3d) MIT HUD-Overlay und
 * Level-up-Panel (Demo-Quelle: Panel im ersten 12 s des 20-s-Level-Rasters ab
 * Level 2 — deterministisch, tests/render3d-hud-levelup-panel.test.ts).
 * Prüft je Format (1280×720, 2560×1600):
 * - WebGL-Renderer-String (SwiftShader/llvmpipe = ungültig; Pflicht: Mesa Intel iGPU)
 * - 0 JS-Fehler (pageerror/console.error)
 * - Panel sichtbar (textScaled-Op "LEVEL UP" — nur das Panel nutzt textScaled)
 * - Glyph-Messung: Glyphgröße px == Ganzzahl × GLYPH_H, 0 Subpixel (Op-basiert)
 * - Überlappungs-Check Panel vs. HUD-Block: 0 überschneidende Rechtecke
 *   (Op-Trennung am Dim-Scrim alpha 0.86; Scrim selbst ausgenommen — v1-Vertrag)
 * - Screenshots + Panel-Krop-Shots (nearest hochskaliert — art-director-fähig)
 *
 * Belege: ~/games/.evidence/m11-render3d-hud-levelup-panel/ (JSON + Shots)
 * Abnahme: shots/abnahme/m11-hud-levelup-*.png (explizit git-adden)
 *
 * Aufruf: node scripts/m11-hud-levelup-probe.mjs   (kein flock: Screenshots +
 * Pixelprüfung sind lastunabhängig)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-levelup-panel");
const SHOTS = resolve("shots/abnahme");

const FORMATS = [
  { name: "1280x720", vw: 1280, vh: 720, dsf: 1, resW: 1280, resH: 720 },
  { name: "2560x1600", vw: 2560, vh: 1600, dsf: 1, resW: 2560, resH: 1600 },
];

const GLYPH_H = 7; // Spiegel GLYPH_H (src/render3d/hud.ts)
const PANEL_DIM_ALPHA = 0.86; // Spiegel LEVELUP_PANEL_DIM_ALPHA

const result = {
  script: "scripts/m11-hud-levelup-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  formats: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 5900 + Math.floor(Math.random() * 200);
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

/** In-Page: Panel-Ops messen (Marker textScaled), Glyphen, Überlappungen. */
const PANEL_CHECK_FN = `
  () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud) return { ok: false, reason: "kein __lf3d.hud" };
    const ops = lf.hud.ops();
    const GLYPH_H = 7, GLYPH_ADVANCE = 6;
    const panelIdx = ops.findIndex((o) =>
      o.kind === "rect" && Math.abs(o.alpha - ${PANEL_DIM_ALPHA}) < 1e-9);
    if (panelIdx < 0) return { ok: false, reason: "kein Panel-Dim-Op (Panel geschlossen)" };
    const core = ops.slice(0, panelIdx);
    const panel = ops.slice(panelIdx);
    const title = panel.find((o) => o.kind === "textScaled");
    if (!title || title.text !== "LEVEL UP") {
      return { ok: false, reason: "kein LEVEL UP-Titel-Op" };
    }

    // Glyph-Messung: Op-basiert — Höhe ganzzahliges Vielfaches von GLYPH_H.
    const texts = ops.filter((o) => o.kind === "text" || o.kind === "textScaled");
    const badGlyphs = texts.filter((o) => {
      const h = o.kind === "textScaled" ? GLYPH_H * o.scale : GLYPH_H;
      return !Number.isInteger(h) || h % GLYPH_H !== 0
        || !Number.isInteger(o.x) || !Number.isInteger(o.y);
    }).map((o) => o.text);

    // Overlap: solide Rechtecke (rect alpha 1) + Text-Bounds, Kern vs. Panel.
    const bounds = (o) => {
      if (o.kind === "rect") return { x: o.x, y: o.y, w: o.w, h: o.h };
      if (o.kind === "icon") return { x: o.x, y: o.y, w: o.w, h: o.h };
      if (o.kind === "textScaled") {
        return { x: o.x, y: o.y, w: o.text.length * GLYPH_ADVANCE * o.scale, h: GLYPH_H * o.scale };
      }
      return { x: o.x, y: o.y, w: o.text.length * GLYPH_ADVANCE, h: GLYPH_H };
    };
    const solid = (list) => list.filter((o) =>
      o.kind === "rect" ? o.alpha === 1 : o.kind !== "rect" || true).filter((o) =>
      o.kind === "rect" ? o.alpha === 1 : true);
    const hit = (a, b) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const coreB = solid(core).map(bounds);
    const panelB = solid(panel).map(bounds);
    const overlaps = [];
    for (let i = 0; i < panelB.length; i++) {
      for (let j = 0; j < coreB.length; j++) {
        if (hit(panelB[i], coreB[j])) overlaps.push({ panel: i, core: j });
      }
    }

    // HUD-Overlay-Canvas finden (Krop-Maßstab)
    const cv = [...document.querySelectorAll("canvas")].find((c) => {
      try { return c.getContext("2d") !== null; } catch { return false; }
    });
    const frame = bounds(panel.find((o) => o.kind === "rect" && o.alpha === 1
      && o.h === 220) ?? panel[1]);
    return {
      ok: badGlyphs.length === 0 && overlaps.length === 0,
      reason: badGlyphs.length ? "fraktionale Glyphen" : overlaps.length ? "Ueberlappungen" : "",
      panelOpCount: panel.length,
      coreOpCount: core.length,
      title: { text: title.text, x: title.x, y: title.y, scale: title.scale,
        glyphPx: GLYPH_H * title.scale },
      glyphOps: texts.length,
      badGlyphs,
      overlaps,
      frame,
      hudCssW: cv ? (parseFloat(cv.style.width) || cv.width) : null,
      hudBackingW: cv ? cv.width : null,
      hudBackingH: cv ? cv.height : null,
    };
  }
`;

function upscaleNearest(src, dst, factor) {
  execFileSync("python3", [
    "-c",
    "import sys;from PIL import Image;" +
    "im=Image.open(sys.argv[1]);im=im.resize((im.width*int(sys.argv[3]),im.height*int(sys.argv[3])),Image.NEAREST);im.save(sys.argv[2])",
    src, dst, String(factor),
  ]);
}

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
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
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.errors.push(`[${fmt.name}] console: ${m.text()}`);
      }
    });
    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), {
      w: fmt.resW, h: fmt.resH,
    });
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());

    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }

    // Panel abwarten (Demo-Fenster: ab t=20 s, 12 s je 20-s-Fenster — deterministisch)
    await page.waitForFunction(
      () => (window.__lf3d?.hud?.ops() ?? []).some((o) => o.kind === "textScaled"),
      { timeout: 45000, polling: 250 },
    );

    const check = await page.evaluate(`(${PANEL_CHECK_FN})()`);
    check.ok = check.ok === true;

    // Run-Szene-Shot (Abnahme + Beleg)
    const shotName = `m11-hud-levelup-${fmt.name}.png`;
    const shotAbs = resolve(SHOTS, shotName);
    await page.screenshot({ path: shotAbs });
    copyFileSync(shotAbs, resolve(EVIDENCE, shotName));

    // Panel-Krop-Shot (4x nearest — art-director-fähig, nie verzerrt)
    if (check.ok) {
      const scale = (check.hudCssW ?? fmt.resW) / check.hudBackingW;
      const f = check.frame;
      const pad = 6;
      const cropName = `m11-hud-levelup-${fmt.name}-panel-4x.png`;
      const crop1x = cropName.replace(".png", "-1x.png");
      await page.screenshot({
        path: resolve(EVIDENCE, crop1x),
        clip: {
          x: Math.max(0, (f.x - pad) * scale),
          y: Math.max(0, (f.y - pad) * scale),
          width: (f.w + 2 * pad) * scale,
          height: (f.h + 2 * pad) * scale,
        },
      });
      upscaleNearest(resolve(EVIDENCE, crop1x), resolve(SHOTS, cropName), 4);
      copyFileSync(resolve(SHOTS, cropName), resolve(EVIDENCE, cropName));
      check.crops = { panel: `shots/abnahme/${cropName}` };
    }

    result.formats[fmt.name] = {
      viewport: `${fmt.vw}x${fmt.vh}@${fmt.dsf}`,
      renderRes: `${fmt.resW}x${fmt.resH}`,
      shot: `shots/abnahme/${shotName}`,
      check,
    };
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && Object.values(result.formats).every((f) => f.check.ok)
    && result.errors.length === 0;
  writeFileSync(resolve(EVIDENCE, "hud-levelup-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  writeFileSync(resolve(EVIDENCE, "hud-levelup-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

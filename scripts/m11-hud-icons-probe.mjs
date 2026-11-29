/**
 * m11-hud-icons-probe.mjs — Lane m11-render3d-hud-icons-bind (K4).
 *
 * Headless-iGPU-Render des HD-2D-Entry (dist/render3d) MIT HUD-Overlay und
 * gebundenem Icon-Atlas. Prüft je Format (640×360, 960×540):
 * - WebGL-Renderer-String (SwiftShader/llvmpipe = ungültig)
 * - 0 JS-Fehler (pageerror/console.error)
 * - HUD-Icon-Quads: Icon-Ops mit SSOT-Keys vorhanden, ganzzahlig
 * - KEIN Platzhalter-Rest: die Pixel in der Icon-Reihe enthalten
 *   Palettenfarben JENSEITS von (transparent, nightDeep, ink, nightSlate)
 * - Screenshots + Krop-Shots je HUD-Region (Icon-Reihe 4x nearest
 *   hochskaliert — art-director-fähig, nie verzerrt)
 *
 * Belege: ~/games/.evidence/m11-render3d-hud-icons-bind/ (JSON + Shots)
 * Abnahme: shots/abnahme/m11-hud-icons-*.png (explizit git-adden)
 *
 * Aufruf: node scripts/m11-hud-icons-probe.mjs   (kein flock: Screenshots +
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
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-icons-bind");
const SHOTS = resolve("shots/abnahme");

const FORMATS = [
  { name: "640x360", vw: 640, vh: 360, dsf: 1, resW: 640, resH: 360 },
  { name: "960x540", vw: 960, vh: 540, dsf: 1, resW: 960, resH: 540 },
];

/** Palette-Indizes (Spiegel src/palette.ts) — Platzhalter-Familie. */
const PLACEHOLDER_COLORS = new Set(["090c10", "1a2130", "232a3a"]); // ink, nightDeep, nightSlate

const result = {
  script: "scripts/m11-hud-icons-probe.mjs",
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

/** In-Page: HUD-Overlay-Canvas finden, Icon-Ops + Pixelbefund der Icon-Reihe. */
const ICONS_CHECK_FN = `
  () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud) return { ok: false, reason: "kein __lf3d.hud" };
    const ops = lf.hud.ops();
    const icons = ops.filter((o) => o.kind === "icon");
    if (icons.length === 0) return { ok: false, reason: "0 Icon-Ops" };
    const nonInt = icons.filter((o) =>
      !(Number.isInteger(o.x) && Number.isInteger(o.y)
        && o.w === 16 && o.h === 16)).length;

    // HUD-Overlay-Canvas (2d-Kontext) finden
    const cv = [...document.querySelectorAll("canvas")].find((c) => {
      try { return c.getContext("2d") !== null; } catch { return false; }
    });
    if (!cv) return { ok: false, reason: "kein HUD-Overlay-Canvas" };
    const ctx = cv.getContext("2d");
    const minX = Math.min(...icons.map((o) => o.x));
    const minY = Math.min(...icons.map((o) => o.y));
    const maxX = Math.max(...icons.map((o) => o.x + o.w));
    const maxY = Math.max(...icons.map((o) => o.y + o.h));
    const data = ctx.getImageData(minX, minY, maxX - minX, maxY - minY).data;
    const colors = new Set();
    let opaque = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      opaque++;
      colors.add(((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
        .toString(16).padStart(6, "0"));
    }
    // Platzhalter-Rest = NUR transparent + nightDeep/ink/nightSlate
    const placeholderOnly = [...colors].every((c) =>
      ["090c10", "1a2130", "232a3a"].includes(c));
    return {
      ok: nonInt === 0 && !placeholderOnly && colors.size > 3 && opaque > 0,
      iconOps: icons.map((o) => ({ key: o.key, x: o.x, y: o.y })),
      nonInt,
      distinctColors: colors.size,
      opaquePixels: opaque,
      placeholderOnly,
      iconRow: { minX, minY, maxX, maxY },
      hudCssW: parseFloat(cv.style.width) || cv.width,
      hudBackingW: cv.width,
      hudBackingH: cv.height,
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

function cropPng(src, dst, box) {
  execFileSync("python3", [
    "-c",
    "import sys;from PIL import Image;" +
    "im=Image.open(sys.argv[1]);" +
    "im.crop((int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]))).save(sys.argv[6])",
    src, box.left, box.top, box.right, box.bottom, dst,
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
    await page.waitForTimeout(1200); // Sim läuft → HUD zeigt echte Werte
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    await page.waitForTimeout(80);

    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }

    const check = await page.evaluate(`(${ICONS_CHECK_FN})()`);
    check.ok = check.ok === true && check.nonInt === 0 && !check.placeholderOnly;

    // Run-Szene-Shot (Abnahme + Beleg)
    const shotName = `m11-hud-icons-${fmt.name}.png`;
    const shotAbs = resolve(SHOTS, shotName);
    await page.screenshot({ path: shotAbs });
    copyFileSync(shotAbs, resolve(EVIDENCE, shotName));

    // Krop-Shots je HUD-Region (CSS-Pixel = Backing × Anzeige-Skala)
    if (check.ok) {
      const scale = check.hudCssW / check.hudBackingW;
      const iconRow = check.iconRow;
      const pad = 4;
      const regions = {
        "iconrow-4x": {
          left: Math.max(0, (iconRow.minX - pad) * scale),
          top: Math.max(0, (iconRow.minY - pad) * scale),
          right: (iconRow.maxX + pad) * scale,
          bottom: (iconRow.maxY + pad) * scale,
          zoom: 4,
        },
        "topline-3x": {
          left: 0,
          top: 0,
          right: fmt.resW * scale,
          bottom: 12 * scale,
          zoom: 3,
        },
        "vitals-3x": {
          left: 0,
          top: 12 * scale,
          right: 200 * scale,
          bottom: 48 * scale,
          zoom: 3,
        },
      };
      check.crops = {};
      for (const [name, box] of Object.entries(regions)) {
        const cropName = `m11-hud-icons-${fmt.name}-${name}.png`;
        const zoom = box.zoom;
        const crop1x = cropName.replace(".png", "-1x.png");
        await page.screenshot({
          path: resolve(EVIDENCE, crop1x),
          clip: {
            x: box.left, y: box.top,
            width: box.right - box.left, height: box.bottom - box.top,
          },
        });
        upscaleNearest(resolve(EVIDENCE, crop1x), resolve(SHOTS, cropName), zoom);
        copyFileSync(resolve(SHOTS, cropName), resolve(EVIDENCE, cropName));
        check.crops[name] = `shots/abnahme/${cropName}`;
      }
    }

    result.formats[fmt.name] = {
      viewport: `${fmt.vw}x${fmt.vh}@${fmt.dsf}`,
      renderRes: `${fmt.resW}x${fmt.resH}`,
      shot: `shots/abnahme/m11-hud-icons-${fmt.name}.png`,
      check,
    };
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && Object.values(result.formats).every((f) => f.check.ok)
    && result.errors.length === 0;
  writeFileSync(resolve(EVIDENCE, "hud-icons-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  writeFileSync(resolve(EVIDENCE, "hud-icons-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

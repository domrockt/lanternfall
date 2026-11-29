// m11-ublocks-fix-probe.mjs — Lane m11-render3d-billboards-ublocks-fix.
//
// P9-Blocker: BILLBOARD_FRAG enthielt `uniform float uBlocks;` DOPPELT
// (Zeilen ~370/371, eingeführt in 82ff74a2) → Fragment-Shader kompiliert
// nicht ("redefinition"), Billboards sind auf main unsichtbar.
//
// Dieses Probe misst VORHER/NACHHER mit denselben Kriterien:
//   1. shaderErrors — Console-/Page-Fehler, die auf Shader-Kompilierung
//      gehen (redefinition, VALIDATE_STATUS, THREE.WebGLProgram).
//   2. instanceCount — Billboard-Instanzen laut Instanz-Attribut (mesh.count).
//   3. visibleBillboardPixels — echter Pixel-Readback (?probe=1 →
//      preserveDrawingBuffer): ein Frame MIT Billboards minus derselbe Frame
//      OHNE (mesh.visible = false). Differenz-Pixel = sichtbare Billboard-
//      Fläche. 0 Pixel = unsichtbar, egal was mesh.count behauptet.
//
// AK (Briefing): Nachher → 0 Shader-Fehler UND visibleBillboardPixels > 0;
// Vorher (Duplikat vorhanden) → Compile-Fehler UND 0 sichtbare Pixel.
//
// KEINE rAF/FPS-Zählung → kein flock (Mess-Sperre nur für FPS/Echtzeit).
//
// Aufruf:
//   node scripts/m11-ublocks-fix-probe.mjs [--dist dist] [--tag before|after]
//       [--wait-ms 55000] [--out shots/abnahme/m11-ublocks-<tag>.json]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "after");
const WAIT_MS = Number(arg("wait-ms", "55000"));
const OUT = resolve(arg("out", `shots/abnahme/m11-ublocks-${TAG}.json`));
const SHOT = arg("shot", null); // natürlicher Lauf (Gegner nahe am Spieler) als PNG-Beleg

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const SHADER_ERROR_RE = /shader|redefinition|uBlocks|VALIDATE_STATUS|WebGLProgram|GLSL/i;

const result = {
  script: "scripts/m11-ublocks-fix-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shaderErrors: [],
  instanceCount: null,
  visibleBillboardPixels: null,
  manualRenderError: null,
  shot: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 6240 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    mkdirSync(resolve(OUT, ".."), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const text = `console: ${m.text()}`;
      result.jsErrors.push(text);
      if (SHADER_ERROR_RE.test(m.text())) result.shaderErrors.push(text);
    });

    // probe=1 → preserveDrawingBuffer: Pixel-Readback im Page-Kontext möglich.
    await page.goto(`${base}/render3d/index.html?sim=bind&res=host&probe=1`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Echte Sim-Kette hochfahren lassen (Muster m11-billboard-block0-probe).
    await page.waitForFunction("window.__lf3d && window.__lf3d.simSource.count() > 100", null, {
      timeout: 30000,
    });
    await page.evaluate(() => { (window).__lf3d.sight.setCamera("closeup"); });

    // Gegner an den Spieler heranlaufen lassen (Muster block0-probe), damit
    // Billboards tatsächlich im Frustum stehen.
    await page.waitForTimeout(WAIT_MS);

    result.instanceCount = await page.evaluate(() => (window).__lf3dBillboards.mesh.count);

    // Pixel-Truth: ein Frame MIT vs. OHNE Billboard-Mesh, Differenz zählen.
    const px = await page.evaluate(() => {
      const D = (window).__lf3dBillboardAtlasDebug;
      const r = D.renderer();
      const scene = D.scene();
      const camera = D.camera();
      const mesh = (window).__lf3dBillboards.mesh;
      const gl = r.getContext();
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const read = (visible) => {
        mesh.visible = visible;
        r.render(scene, camera);
        const buf = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        return buf;
      };
      let err = null;
      let off;
      let on;
      try {
        off = read(false);
        on = read(true);
      } catch (e) {
        err = String(e);
      } finally {
        mesh.visible = true;
      }
      if (err) return { error: err, diff: -1 };
      let diff = 0;
      for (let i = 0; i < on.length; i += 4) {
        if (
          Math.abs(on[i] - off[i]) > 8 ||
          Math.abs(on[i + 1] - off[i + 1]) > 8 ||
          Math.abs(on[i + 2] - off[i + 2]) > 8
        ) {
          diff++;
        }
      }
      return { error: null, diff };
    });
    result.visibleBillboardPixels = px.diff;
    result.manualRenderError = px.error;

    // Natürlicher Lauf als Bild-Beleg (rAF-Loop rendert live; mesh.visible
    // ist wieder true). Vergrößern mit nearest, nie verzerren.
    if (SHOT) {
      await page.waitForTimeout(500);
      await page.screenshot({ path: SHOT });
      result.shot = SHOT;
      console.log(`[ublocks-probe] shot: ${SHOT}`);
    }

    result.pass =
      result.rendererValid &&
      result.shaderErrors.length === 0 &&
      result.visibleBillboardPixels > 0 &&
      result.instanceCount > 0;

    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[ublocks-probe] renderer: ${result.rendererString}`);
    console.log(`[ublocks-probe] shaderErrors: ${result.shaderErrors.length}${result.shaderErrors.length ? " → " + result.shaderErrors[0] : ""}`);
    console.log(`[ublocks-probe] instanceCount: ${result.instanceCount}`);
    console.log(`[ublocks-probe] visibleBillboardPixels: ${result.visibleBillboardPixels}`);
    if (result.manualRenderError) console.log(`[ublocks-probe] manualRenderError: ${result.manualRenderError}`);
    console.log(`[ublocks-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);

/**
 * m11-render3d-terrain-probe.mjs — Lane m11-render3d-terrain-filter (K1/K3).
 *
 * Misst das Terrain-Minification-Rauschen (Befund aus m11-proto-atlas-512:
 * terrain.ts sampelt mit NearestMipmapLinearFilter → blockiges Rauschen in fern).
 * Rendert die dist/render3d-Szene in Stufe A (640×360 @ 32 Texel/m) in drei
 * Kameras (game/overview-fern/closeup-nah) und misst mean |Laplacian|
 * (Hochfrequenz-Energie) auf dem Stufe-A-Puffer — Methode wie m11-proto-atlas-512
 * (In-Page-2D-Canvas, Schrittweite 2, ferne Bildhälfte = oberes Drittel/Hälfte).
 *
 * KEIN Budget-/FPS-Messskript im engeren Sinn, aber es rendert live und liest
 * Frames → trotzdem unter der Mess-Sperre fahren:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-terrain-probe.mjs
 *
 * Aufruf:
 *   node scripts/m11-render3d-terrain-probe.mjs [--dist dist] [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-terrain-filter]
 *
 * Ergebnis: <out>/terrain-<label>.json + terrain-<label>-{game,fern,nah}.png.
 * Die Screenshots sind 1:1-Pufferpixel (Viewport 640×360, Skalierung 1).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-terrain-filter")));
const VW = 640; // Stufe A: 640×360 @ 32 Texel/m
const VH = 360;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-render3d-terrain-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  stage: "A (Buffer 640x360 @ 32 Texel/m, Viewport 1:1)",
  cameras: { game: "Spiel-Kamera (nah, dist 14)", fern: "overview (fern, Welt-Kamera)", nah: "closeup (dist 7.5)" },
  metric: "mean |Laplacian| (|4c - links - rechts - oben - unten|, Graustufe, Sampling-Schritt 2)",
  errors: [],
  rendererString: null,
  rendererValid: false,
  propsStatus: null,
  shots: {},
  laplacian: {},
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5700 + Math.floor(Math.random() * 300);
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

// mean |Laplacian| auf einem PNG-Data-URL, im Page-2D-Canvas (wie m11-proto-atlas-512).
const LAPLACIAN_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    const lum = (x, y) => {
      const i = (y * w + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };
    // Regionen: fern = obere Bildhälfte (Kamera schaut nach unten/fern oben),
    // nah = untere Bildhälfte. Sampling-Schrittweite 2 wie m11-proto-atlas-512.
    function meanLap(y0, y1) {
      let sum = 0, n = 0;
      for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y += 2) {
        for (let x = 1; x < w - 1; x += 2) {
          const c = lum(x, y);
          const lap = Math.abs(4 * c - lum(x - 1, y) - lum(x + 1, y) - lum(x, y - 1) - lum(x, y + 1));
          sum += lap; n++;
        }
      }
      return n > 0 ? sum / n : 0;
    }
    return { width: w, height: h, full: meanLap(0, h), fern: meanLap(0, h / 2), nah: meanLap(h / 2, h) };
  }
`;

let browser = null;
try {
  await waitReady();
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Bekannter Zustand dieses Worktrees: die Schmiede-GLBs (/v2/props/*.glb)
    // fehlen (Assets kommen aus m11-assets-*) → Props fallen auf Platzhalter
    // zurück. Identisch vor/nach, also messneutral → nicht als Fehler zählen.
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Requisiten laden (GLTF) — sonst unterscheiden sich before/after im Szenenzustand.
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? JSON.stringify(s) : String(s);
    } catch (e) {
      return `propsReady-Fehler: ${e}`;
    }
  });

  // Stufe A + Spieler einfrieren (deterministische Kameraposition).
  await page.evaluate(() => {
    window.__lf3d.setResolution(640, 360);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  });

  // Szenenzustand settle lassen (echtes Rendern, ~90 Frames).
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < 90) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }));

  async function shoot(camName, file) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await page.evaluate(() => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < 30) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }));
    const p = resolve(OUT, `terrain-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    result.shots[file] = p;
    // PNG in Node lesen → Data-URL → In-Page-2D-Canvas-Metrik (Screenshot liegt
    // außerhalb des dist-Webspace, ein in-page fetch wäre leer).
    const dataUrl = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    // String-Expression explizit aufrufen (page.evaluate(str) wertet sonst nur
    // die Funktionsdefinition aus und liefert undefined).
    result.laplacian[file] = await page.evaluate(
      `(${LAPLACIAN_FN})(${JSON.stringify(dataUrl)})`,
    );
  }

  await shoot("game", "game");
  await shoot("overview", "fern");
  await shoot("closeup", "nah");

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    resStage: window.__lf3d.resStage,
    lowRes: { ...window.__lf3d.lowRes },
  }));
  result.rendererString = info.rendererString;
  result.resStage = info.resStage;
  result.lowRes = info.lowRes;
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info.rendererString));
  if (!result.rendererValid) {
    result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid
  && ["game", "fern", "nah"].every((k) => result.laplacian[k])
  && result.propsStatus !== null;

writeFileSync(resolve(OUT, `terrain-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

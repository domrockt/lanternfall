/**
 * m11-render3d-details-probe.mjs — Lane m11-render3d-details-filter (K1/K3).
 *
 * Misst das Rest-Rauschen im Stufe-A-/fern-Bereich des render3d-Prototyps
 * (Folge-Befund aus m11-render3d-terrain-filter: terrain.ts war toter Code,
 * verbleibender Verdächtiger ist der Detail-Atlas src/render3d/details.ts
 * Z. 185/186 mit magFilter = minFilter = NearestFilter).
 *
 * Methode IDENTISCH zu scripts/m11-render3d-terrain-probe.mjs (nicht ändern!):
 * Stufe A (640×360 @ 32 Texel/m, Viewport 1:1 → Screenshot = Bufferpixel),
 * drei Kameras (game/overview-fern/closeup-nah), Metrik mean |Laplacian|
 * (Graustufe, Schrittweite 2, ferne Bildhälfte = oberes Halbbild) — damit die
 * before/after-Zahlen mit der terrain-filter-Lane vergleichbar sind.
 *
 * Zusätzlich (für die art-director-Sicht in K5): overview-Fern-Shots bei
 * 960×540 und 1280×720 (Viewport-Pixel, kein Metrik-Lauf).
 *
 * KEIN Budget-/FPS-Messskript im engeren Sinn, aber es rendert live und liest
 * Frames → trotzdem unter der Mess-Sperre fahren:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-details-probe.mjs
 *
 * Aufruf:
 *   node scripts/m11-render3d-details-probe.mjs [--dist dist] [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-details-filter]
 *
 * Ergebnis: <out>/details-<label>.json + details-<label>-{game,fern,nah}.png
 * + details-<label>-fern-960x540.png + details-<label>-fern-1280x720.png.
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
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-details-filter")));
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
  script: "scripts/m11-render3d-details-probe.mjs",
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

  async function settle(frames = 30) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(camName, file, w = VW, h = VH) {
    await page.evaluate((name) => { window.__lf3d.sight.setCamera(name); }, camName);
    await settle();
    const p = resolve(OUT, `details-${LABEL}-${file}.png`);
    await page.screenshot({ path: p });
    result.shots[file] = p;
    if (w !== VW || h !== VH) return; // große Shots nur für die Sicht, keine Metrik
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

  // Zusatz-Shots für die art-director-Sicht (fern in 960×540 und 1280×720).
  const big = await page.evaluate(() => {
    window.__lf3d.sight.setCamera("overview");
    return true;
  });
  void big;
  for (const [w, h] of [[960, 540], [1280, 720]]) {
    await page.evaluate((size) => { window.__lf3d.setResolution(size[0], size[1]); }, [w, h]);
    await settle(45);
    const p = resolve(OUT, `details-${LABEL}-fern-${w}x${h}.png`);
    await page.screenshot({ path: p });
    result.shots[`fern-${w}x${h}`] = p;
  }

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    resStage: window.__lf3d.resStage,
    lowRes: { ...window.__lf3d.lowRes },
  }));
  result.rendererString = info.rendererString;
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

writeFileSync(resolve(OUT, `details-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

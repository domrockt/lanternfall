/**
 * scripts/m11-boden-flatgreen-probe.mjs — Lane m11-render3d-boden-flatgreen.
 *
 * AD-Nebenfund (m11-render3d-kartenrand-kulisse-ad): Spielfeld-Grün liest sich in
 * N/O-Nähe flächig-hell (flatGreenPct 12–27 % im scene-vs-target-Messlauf) und ist
 * heller als der torfige Dunkelboden des ZIELBILD. Zuständigkeit: Boden-/Moor-Palette.
 *
 * Misst auf der ECHTEN Dev-Page (render3d/index.html?res=host&mock=1&probe=1,
 * Kamera-Replik nach main.ts CAM_SETUP.game — 1:1 aus
 * scripts/m11-kulisse-kante-sued-probe.mjs übernommen):
 *
 *   - flatGreenPct: Anteil grün-dominanter Pixel (g > r+3 && g > b+3, 8-bit) im
 *     Ganzbild — „flächiges Grün“ je Kanten-Sicht (nord/ost).
 *   - greenLumaMean: mittlere Luma (0..1) genau dieser grünen Pixel — „hell“.
 *   - groundBand: unteres Bild-Drittel (nächster Boden 6–15 m) — flatGreenPct,
 *     lumaMean, R/G/B-Mittel, cool (B−R) des Bodenbands.
 *
 * ZIELBILD-Referenz (worldfield.ts-Kommentar boden-licht-zielbild): unbelichteter
 * Boden #2d3326–#4e392b, Luma 15–25 %, R > B. Ziel dieser Lane: flatGreenPct N/O
 * deutlich unter der Baseline-Spanne (Korridor nach K1-Messung pinnen, in der
 * Lane-Doku dokumentiert).
 *
 * Nebel-Metrik (Senke/Kuppe/Prop-Umfeld) misst SEPARAT das unveränderte, bewährte
 * scripts/m11-nebel-senken-probe.mjs (frozen, dist-basiert) mit --out in das
 * Evidence-Verzeichnis dieser Lane — hier NICHT dupliziert.
 *
 * KEIN FPS-/Echtzeit-Skript → OHNE flock:
 *   node scripts/m11-boden-flatgreen-probe.mjs --tag=vorher
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-boden-flatgreen/flatgreen-<tag>.json
 *           …/flatgreen-<tag>-<view>.png
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) return argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-boden-flatgreen")));
const VW = 1280;
const VH = 720;
/** Kanten-Sichten wie im scene-vs-target-Messlauf der AD-Lane (N/O-Nähe). */
const VIEWS = [
  { name: "kante-nord", cam: "game", pose: [64, 125.5] },
  { name: "kante-ost", cam: "game", pose: [125.5, 8.0] },
];

const result = {
  script: "scripts/m11-boden-flatgreen-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  stage: `flatGreenPct N/O + Bodenband (tag=${TAG})`,
  errors: [],
  rendererString: null,
  rendererValid: false,
  views: {},
  pass: false,
};

if (!existsSync("src/render3d/worldfield.ts")) {
  console.error("FEHLER: src/render3d/worldfield.ts fehlt — im Projekt-Root ausführen.");
  process.exit(1);
}

// ---------- Dev-Page über Vite-Middleware + statischer HTTP-Host --------------

const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const DEV_PAGE = "/src/render3d/index.html";
const server = http.createServer((req, res) => {
  viteServer.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end();
  });
});

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const base = `http://127.0.0.1:${server.address().port}`;

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH } });
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error") result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}${DEV_PAGE}?res=host&mock=1&probe=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__lf3d && window.__lf3d.sight), { timeout: 60000 });
  await page.waitForFunction(() => window.__lf3d.rendererString !== "unknown", { timeout: 15000 });

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Pixel-Statistik im Page-Canvas: flatGreen-Klassifikation + Bodenband.
  const STATS_FN = (r) => {
    const cv = document.querySelectorAll("canvas")[0];
    const w = cv.width, h = cv.height;
    const c2 = document.createElement("canvas");
    c2.width = w; c2.height = h;
    const ctx = c2.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(cv, 0, 0);
    const px = ctx.getImageData(0, 0, w, h).data;
    const bandY = Math.floor(h * r.groundFrom); // Bodenband ab hier (nächster Boden)
    let g = 0, n = 0, gLumaSum = 0;
    let bN = 0, bLuma = 0, bR = 0, bG = 0, bB = 0, bCool = 0, bGreen = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const o = (y * w + x) * 4;
        const R = px[o], G = px[o + 1], B = px[o + 2];
        const luma = 0.299 * R + 0.587 * G + 0.114 * B;
        n++;
        const isGreen = G > R + 3 && G > B + 3;
        if (isGreen) { g++; gLumaSum += luma; }
        if (y >= bandY) {
          bN++; bLuma += luma; bR += R; bG += G; bB += B; bCool += B - R;
          if (isGreen) bGreen++;
        }
      }
    }
    const f = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
    return {
      canvas: { w, h },
      flatGreenPct: f((g / n) * 100),
      greenLumaMean: g ? f(gLumaSum / g / 255) : null,
      groundBand: {
        flatGreenPct: f((bGreen / bN) * 100),
        lumaMean: f(bLuma / bN / 255),
        r: f(bR / bN, 2), g: f(bG / bN, 2), b: f(bB / bN, 2),
        cool: f(bCool / bN, 2),
      },
    };
  };

  for (const view of VIEWS) {
    await page.evaluate(([cam, pose]) => {
      window.__lf3d.sight.setCamera(cam);
      window.__lf3d.sight.setPose(pose[0], pose[1]);
    }, [view.cam, view.pose]);
    await page.waitForTimeout(700); // Frames für Kamera/Sim-Update

    const groundY = await page.evaluate(([x, z]) => window.__lf3d.fieldProbe(x, z).h, view.pose);

    const stats = await page.evaluate(STATS_FN, { groundFrom: 0.55 });
    stats.pose = view.pose;
    stats.groundY = Math.round(groundY * 100) / 100;
    result.views[view.name] = stats;

    // Beleg-Shot (Belege nach .evidence)
    const data = await page.evaluate(() => document.querySelectorAll("canvas")[0].toDataURL("image/png"));
    writeFileSync(resolve(OUT, `flatgreen-${TAG}-${view.name}.png`), Buffer.from(data.split(",")[1], "base64"));
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

writeFileSync(resolve(OUT, `flatgreen-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ views: result.views, errors: result.errors, renderer: result.rendererString }, null, 2));
process.exit(result.errors.length === 0 && result.rendererValid ? 0 : 1);

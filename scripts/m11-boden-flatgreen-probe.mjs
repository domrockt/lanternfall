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
 *   - Nebel-Metrik (Restbedarf m11-render3d-nebel-senken): deterministischer
 *     Feld-Scan (fieldProbe, GANZES Feld) → tiefste Zelle (Senke) + höchste
 *     (Kuppe) + Sim-Anker (Prop-Umfeld, y ≈ 0); je Pose groundBand cool/luma —
 *     Kühlheit (B−R) steigt mit Mist-Anteil (uMist = kühles Blaugrau).
 *     Erwartung nach K3 (Mist-Band -0.15/0.55): cool(senke) − cool(kuppe) ↑,
 *     cool(anchor) ↓ Richtung cool(kuppe) — vorher (Kurve 0.5/0.7) ist der
 *     Anker fast so kühl wie die Senke.
 *
 * ZIELBILD-Referenz (worldfield.ts-Kommentar boden-licht-zielbild): unbelichteter
 * Boden #2d3326–#4e392b, Luma 15–25 %, R > B. Ziel dieser Lane: flatGreenPct N/O
 * deutlich unter der Baseline-Spanne (Korridor nach K1-Messung pinnen, in der
 * Lane-Doku dokumentiert).
 *
 * Nebel-Metrik (Senke/Kuppe/Prop-Umfeld) läuft HIER integriert (eigener Feld-Scan),
 * damit der Scan deterministisch über das GANZE Feld geht — das fremde
 * scripts/m11-nebel-senken-probe.mjs scannt nur ±32 m um den wandernden Sim-Anker
 * und hat die Senke bei diesem Stand verfehlt (Beleg K1, min h = 0,038 statt −1,07).
 *
 * KEIN FPS-/Echtzeit-Skript → OHNE flock:
 *   node scripts/m11-boden-flatgreen-probe.mjs --tag=vorher
 * Parametersweep (K2, festes Iterationslimit — Supervisor 30.11.): 
 *   node scripts/m11-boden-flatgreen-probe.mjs --sweep
 *   patched MOOR_CHROMA_KEEP / MOOR_NEAR_M / MOOR_FAR_M in worldfield.ts je
 *   Kombination, misst je Run den groundBand-Korridor und wählt den Besten;
 *   worldfield.ts wird auf die Best-Kombination gesetzt (+ Protokoll-Kommentar),
 *   Original-Stand wird vorher gesichert und bei Abbruch notfalls zurückgespielt.
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-boden-flatgreen/flatgreen-<tag>.json
 *           …/flatgreen-<tag>-<view>.png
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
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
/** Kanten-Sichten wie im scene-vs-target-Messlauf der AD-Lane (N/O-Nähe) —
 *  senke/kuppe/anchor werden dynamisch per Feld-Scan ergänzt. */
const VIEWS = [
  { name: "kante-nord", cam: "game", pose: [64, 125.5] },
  { name: "kante-ost", cam: "game", pose: [125.5, 8.0] },
];

/** Nebel-Scan: Feld-Innenbereich (Kartenrand-Kulisse-Band außen vor gelassen —
 *  deren Graben/Cliffs dominieren die Extrema, K1-Befund: min −1,57 @ z=4;
 *  natürliche Feld-Senke ≈ −1,07 liegt im Innenraum). */
const SCAN_FROM = 12;
const SCAN_TO = 116;
const SCAN_STEP = 2;

// ---- K2-Zielkorridor (VOR dem Sweep gepinnt, Supervisor 30.11.) -------------
// groundBand flatGreenPct: „deutlich unter" Baseline 86,9 %/36,2 %; luma im/nähe
// ZIELBILD-Band 15–25 %. Score = Strafpunkte (0 = beide im Korridor).
const CORRIDOR = {
  nordMax: 45,
  ostMax: 25,
  lumaMin: 0.13,
  lumaMax: 0.25,
};

/** Sweep-Raum (Supervisor-Limit 20, hier 6 Kombinationen): Rampe (Haupt-Hebel,
 *  Game-Sicht-Geometrie: nächster sichtbarer Boden ~25 m, Fernkante ~60 m) ×
 *  Chroma-Anteil. FAR < 100 m → Overview bitgleich (Guard-Test). */
const SWEEP = [
  { keep: 0.65, near: 36, far: 88 },
  { keep: 1.0, near: 36, far: 88 },
  { keep: 0.65, near: 24, far: 64 },
  { keep: 1.0, near: 24, far: 64 },
  { keep: 0.85, near: 36, far: 88 },
  { keep: 1.0, near: 30, far: 76 },
];

const WF_PATH = "src/render3d/worldfield.ts";
function patchWorldfield({ keep, near, far }) {
  let src = readFileSync(WF_PATH, "utf8");
  src = src.replace(/export const MOOR_CHROMA_KEEP = [0-9.]+;/, `export const MOOR_CHROMA_KEEP = ${keep};`);
  src = src.replace(/export const MOOR_NEAR_M = [0-9.]+;/, `export const MOOR_NEAR_M = ${near};`);
  src = src.replace(/export const MOOR_FAR_M = [0-9.]+;/, `export const MOOR_FAR_M = ${far};`);
  writeFileSync(WF_PATH, src);
}

function score(json) {
  const n = json.views["kante-nord"]?.groundBand;
  const o = json.views["kante-ost"]?.groundBand;
  if (!n || !o) return { penalty: Infinity, detail: null };
  const pen =
    Math.max(0, n.flatGreenPct - CORRIDOR.nordMax) +
    Math.max(0, o.flatGreenPct - CORRIDOR.ostMax) +
    Math.max(0, CORRIDOR.lumaMin - n.lumaMean) * 100 + Math.max(0, n.lumaMean - CORRIDOR.lumaMax) * 100 +
    Math.max(0, CORRIDOR.lumaMin - o.lumaMean) * 100 + Math.max(0, o.lumaMean - CORRIDOR.lumaMax) * 100;
  return {
    penalty: Math.round(pen * 100) / 100,
    detail: {
      nord: Math.round(n.flatGreenPct * 10) / 10, ost: Math.round(o.flatGreenPct * 10) / 10,
      lumaNord: n.lumaMean, lumaOst: o.lumaMean,
      nordOK: n.flatGreenPct <= CORRIDOR.nordMax, ostOK: o.flatGreenPct <= CORRIDOR.ostMax,
      lumaOK: n.lumaMean >= CORRIDOR.lumaMin && n.lumaMean <= CORRIDOR.lumaMax && o.lumaMean >= CORRIDOR.lumaMin && o.lumaMean <= CORRIDOR.lumaMax,
    },
  };
}

/** --sweep: begrenzter Parametersweep (Supervisor 30.11., statt Hand-Loop). */
async function runSweep() {
  const original = readFileSync(WF_PATH, "utf8");
  const results = [];
  try {
    for (let i = 0; i < SWEEP.length; i++) {
      const combo = SWEEP[i];
      patchWorldfield(combo);
      const tag = `sweep${i}`;
      spawnSync("node", ["scripts/m11-boden-flatgreen-probe.mjs", `--tag=${tag}`], {
        encoding: "utf8", timeout: 420000,
      });
      let json = null;
      try {
        json = JSON.parse(readFileSync(resolve(OUT, `flatgreen-${tag}.json`), "utf8"));
      } catch { /* fehlgeschlagener Run */ }
      const s = json ? score(json) : { penalty: Infinity, detail: null };
      results.push({ i, combo, penalty: s.penalty, detail: s.detail, errors: json?.errors ?? ["probe-fehler"] });
      console.log(`sweep ${i}:`, JSON.stringify(combo), "penalty", s.penalty, JSON.stringify(s.detail));
    }
  } finally {
    // Best-Kombination setzen (bei allem-fehlgeschlagen: Original zurück).
    const ok = results.filter((r) => Number.isFinite(r.penalty));
    const best = ok.length ? ok.reduce((a, b) => (a.penalty <= b.penalty ? a : b)) : null;
    if (best) patchWorldfield(best.combo);
    else writeFileSync(WF_PATH, original);
    writeFileSync(
      resolve(OUT, "flatgreen-sweep.json"),
      JSON.stringify({ corridor: CORRIDOR, sweep: SWEEP, results, best: best ? { ...best.combo, penalty: best.penalty } : null, at: new Date().toISOString() }, null, 2),
    );
    console.log("BEST:", best ? JSON.stringify(best.combo) : "kein Run — Original restauriert", "penalty", best?.penalty);
    if (!best) process.exit(1);
  }
}

if (process.argv.includes("--sweep")) {
  await runSweep();
  process.exit(0);
}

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

  // ---- Nebel-Metrik: Feld-Scan → senke/kuppe/anchor -------------------------
  const scan = await page.evaluate(({ from, to, step }) => {
    let min = { h: Infinity, x: 0, z: 0 };
    let max = { h: -Infinity, x: 0, z: 0 };
    let n = 0;
    for (let z = from; z <= to; z += step) {
      for (let x = from; x <= to; x += step) {
        const h = window.__lf3d.fieldProbe(x, z).h;
        n++;
        if (h < min.h) min = { h, x, z };
        if (h > max.h) max = { h, x, z };
      }
    }
    return { min, max, cells: n };
  }, { from: SCAN_FROM, to: SCAN_TO, step: SCAN_STEP });
  result.heightScan = scan;

  const anchor = await page.evaluate(() => {
    const a = window.__lf3d.anchor;
    return a ? { x: a.x, z: a.z } : { x: 64, z: 64 };
  });

  const mistViews = [
    { name: "mist-senke", pose: [scan.min.x, scan.min.z] },
    { name: "mist-kuppe", pose: [scan.max.x, scan.max.z] },
    { name: "mist-anchor", pose: [anchor.x, anchor.z] },
  ];
  for (const view of mistViews) {
    await page.evaluate(([cam, pose]) => {
      window.__lf3d.sight.setCamera(cam);
      window.__lf3d.sight.setPose(pose[0], pose[1]);
    }, [view.cam ?? "game", view.pose]);
    await page.waitForTimeout(700);

    const groundY = await page.evaluate(([x, z]) => window.__lf3d.fieldProbe(x, z).h, view.pose);
    const stats = await page.evaluate(STATS_FN, { groundFrom: 0.55 });
    stats.pose = view.pose;
    stats.groundY = Math.round(groundY * 100) / 100;
    result.views[view.name] = stats;

    const data = await page.evaluate(() => document.querySelectorAll("canvas")[0].toDataURL("image/png"));
    writeFileSync(resolve(OUT, `flatgreen-${TAG}-${view.name}.png`), Buffer.from(data.split(",")[1], "base64"));
  }

  // Nebel-Gegenprobe: Kühlheits-Delta Senke−Kuppe und Anker-Nähe an Kuppe.
  const gb = (n) => result.views[n]?.groundBand ?? {};
  result.mistGates = {
    senkeKuppeCoolDelta: gb("mist-senke").cool != null && gb("mist-kuppe").cool != null
      ? Math.round((gb("mist-senke").cool - gb("mist-kuppe").cool) * 100) / 100 : null,
    anchorKuppeCoolDelta: gb("mist-anchor").cool != null && gb("mist-kuppe").cool != null
      ? Math.round((gb("mist-anchor").cool - gb("mist-kuppe").cool) * 100) / 100 : null,
  };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

writeFileSync(resolve(OUT, `flatgreen-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ views: result.views, heightScan: result.heightScan, mistGates: result.mistGates, errors: result.errors, renderer: result.rendererString }, null, 2));
process.exit(result.errors.length === 0 && result.rendererValid ? 0 : 1);

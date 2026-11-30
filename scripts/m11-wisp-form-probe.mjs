/**
 * m11-wisp-form-probe.mjs — Lane m11-render3d-wisp-form-details (K1 Baseline, K2–K5 Verification).
 *
 * Misst den türkis-Leuchtakzent-Anteil der Bildfläche (Korridor 3–12 %) UND
 * die Near-White-Fläche (ChaOS-worst-Grenze < 4 %). Definitionen GEPINNT
 * (Vorgänger-Lane m11-render3d-tuerkis-irrlichter K1, an ZIELBILD verifiziert;
 * Near-White wie m11-render3d-palette-probe.mjs, ACCEPTANCE-Kalibrierung):
 *   türkis-Pixel    = HSV-Hue 165–200°, Sättigung ≥ 0.25, Value ≥ 50
 *   near-white-Pixel = min(R, G, B) ≥ 200
 *
 * Modus:
 *   node scripts/m11-wisp-form-probe.mjs [--label before|after] [--gate] [--shots dir]
 *     Echter Game-Entry (render3d/index.html?res=host&sim=bind), 1280x720 nativ.
 *     Frames: game (Sim-Kamera, Zusatz-Blick) → ground (welt-feste Referenz-
 *     Kamera, PRIMÄRER Mess-Frame — deterministisch, ZIELBILD-Familie) →
 *     overview. Metrik je Frame; Gate auf dem ground-Frame + Near-White-worst
 *     über alle Frames ("Chaos-worst").
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-tuerkis-dichte/ (kein Deliverable).
 * Mess-Skript-Regel (Argus): EINMAL bauen, laufen lassen, einfrieren — max. 2
 * Edit-Iterationen, danach verbindlich auswerten.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const LABEL = arg("label", "before");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-wisp-form-details")));
const SHOTS = arg("shots", null);
const GATE = hasFlag("gate");
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  turkis: {
    hueDeg: [165, 200],
    satMin: 0.25,
    valMin: 50,
    zielbildSharePct: 8.39,
    corridorPct: [3, 12], // Zielband fürs Spiel (Gate-Check "corridor-3-12")
  },
  nearWhite: {
    minRgbMin: 200, // min(R,G,B) ≥ 200 gilt als near-white
    worstMaxPct: 4.0, // Chaos-worst-Grenze (ACCEPTANCE-Kalibrierung < 4,16 %)
  },
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

// ---------- Metrik im Browser (alle Frames, gleiche Funktion) ----------------
const METRIC_FN_SRC = `
  (dataUrl) => new Promise((res) => {
    const img = new Image();
    img.src = dataUrl;
    img.decode().then(() => {
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
      const H = [165, 200], SAT = 0.25, VAL = 50, NW = 200;
      let n = 0; let mr = 0, mg = 0, mb = 0; let nw = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.min(r, g, b) >= NW) nw++;
        const mx = Math.max(r, g, b);
        if (mx < VAL) continue;
        const d = mx - Math.min(r, g, b);
        if (mx === 0 || d / mx < SAT) continue;
        const hu = mx === r ? ((g - b) / d * 60 + 360) % 360 : mx === g ? (b - r) / d * 60 + 120 : (r - g) / d * 60 + 240;
        if (hu < H[0] || hu > H[1]) continue;
        n++; mr += r; mg += g; mb += b;
      }
      const tot = w * h;
      res({ sharePct: Math.round((100 * n / tot) * 100) / 100, pixel: n,
        nearWhitePct: Math.round((100 * nw / tot) * 10000) / 100,
        meanHex: n > 0 ? "#" + [mr, mg, mb].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : null });
    });
  })
`;

const result = {
  script: "scripts/m11-wisp-form-probe.mjs",
  label: LABEL,
  gate: GATE,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, createRenderer, Overlay lf3d-status)",
  pinned: PINNED,
  shots: {},
  metricsByFrame: {}, // name → { sharePct, nearWhitePct, meanHex, pixel }
  gateFrame: "ground", // PRIMÄRER Mess-Frame (deterministisch, welt-fest)
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

/** GLB-Job-Verzeichnisse dynamisch finden (Suffix-Hash variiert je Lauf). */
const FORGE = join(homedir(), "games/.assetforge/done");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  try {
    return readdirSync(FORGE).find((d) => d.includes(`-${name}-`)) ?? null;
  } catch {
    return null;
  }
}
const GLB_NAMES = [
  "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "ruinen-grab",
  "moor-baum-totholz", "moor-laternenpfahl", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
];

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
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

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  result.glbJobs = Object.fromEntries(GLB_NAMES.map((n) => [n, glbJobDir(n)]));
  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = result.glbJobs[name];
    if (!dir) return route.fulfill({ status: 404, body: "unbekannt" });
    const p = join(FORGE, dir, `${name}.glb`);
    if (!existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shoot(name, file, dirs) {
    await settle();
    const written = [];
    for (const dir of dirs) {
      const p = resolve(dir, file);
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: p });
      written.push(p);
    }
    result.shots[name] = written;
    return written[0];
  }

  const abnahmePaths = SHOTS ? [SHOTS] : [];

  // game — Game-Kamera am Sim-Spieler (Zusatz-Blick, NICHT deterministisch).
  await page.evaluate((res) => {
    window.__lf3d.setResolution(res[0], res[1]);
    window.__lf3d.sight.setCamera("game");
    window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
  }, [VW, VH]);
  const gameShot = await shoot("game", `m11-wisp-form-${LABEL}-game.png`, [OUT, ...abnahmePaths]);

  // ground — welt-feste Referenz-Kamera (CAM_SETUP.ground): PRIMÄRER Mess-Frame.
  await page.evaluate(() => { window.__lf3d.sight.setCamera("ground"); });
  const groundShot = await shoot("ground", `m11-wisp-form-${LABEL}-ground.png`, [OUT, ...abnahmePaths]);

  // WISP-Nahband (Abnahme): Center-Crop der ground-Sicht, 4x nearest vergrößert
  // im Browser-Canvas (Dom-Regel: vergrößern, nie verzerren) — Kern-/Halo-Optik lesbar.
  const nahbandShot = resolve(OUT, `m11-wisp-form-${LABEL}-nahband.png`);
  {
    const crop = { x: Math.round(VW * 0.34), y: Math.round(VH * 0.29), width: 420, height: 315 };
    await page.screenshot({ path: nahbandShot, clip: crop });
    const up = await page.evaluate(async (args) => {
      const img = new Image();
      img.src = args.dataUrl;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width * 4; cv.height = img.height * 4;
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = false; // nearest
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/png");
    }, { dataUrl: `data:image/png;base64,${readFileSync(nahbandShot).toString("base64")}` });
    writeFileSync(nahbandShot, Buffer.from(up.split(",")[1], "base64"));
    result.shots["wispclose"] = [nahbandShot];
  }

  // overview — zweite Referenz-Kamera (Abnahme: Übersicht + Nahaufnahme).
  await page.evaluate(() => { window.__lf3d.sight.setCamera("overview"); });
  const overviewShot = await shoot("overview", `m11-wisp-form-${LABEL}-overview.png`, [OUT, ...abnahmePaths]);

  // Metrik je Frame (im Browser, gepinnte Definitionen).
  for (const [name, shot] of [["game", gameShot], ["ground", groundShot], ["overview", overviewShot]]) {
    const dataUrl = `data:image/png;base64,${readFileSync(shot).toString("base64")}`;
    result.metricsByFrame[name] = await page.evaluate(`(${METRIC_FN_SRC})(${JSON.stringify(dataUrl)})`);
  }

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // Debug: Irrlichter-Instanzen + Kamera (Sichtbarkeit im Frustum prüfen).
  result.debug = await page.evaluate(() => {
    const layer = window.__lf3dDetails;
    if (!layer) return null;
    const cam = layer.mood.uCamPos.value;
    return { counts: layer.countsByKind, camPos: [cam.x, cam.y, cam.z], wisp: layer.countsByKind?.wisp ?? 0 };
  });

  // Gate (K1-Baseline: ehrlich messen; K2/K3-Verification): Korridor 3–12 % auf
  // dem ground-Frame + Near-White-Chaos-worst < 4 % über ALLE Frames.
  if (GATE) {
    const ground = result.metricsByFrame.ground;
    const worstNw = Math.max(...Object.values(result.metricsByFrame).map((m) => m.nearWhitePct));
    result.nearWhiteWorstPct = worstNw;
    const checks = [
      {
        check: "corridor-3-12",
        pass: ground.sharePct >= PINNED.turkis.corridorPct[0] && ground.sharePct <= PINNED.turkis.corridorPct[1],
        detail: `ground ${ground.sharePct} % Bildfläche (Zielband ${PINNED.turkis.corridorPct.join("–")} %)`,
      },
      {
        check: "near-white-chaos-worst",
        pass: worstNw < PINNED.nearWhite.worstMaxPct,
        detail: `worst ${worstNw} % < ${PINNED.nearWhite.worstMaxPct} % (minRGB ≥ ${PINNED.nearWhite.minRgbMin})`,
      },
      {
        check: "renderer-valid",
        pass: result.rendererValid,
        detail: String(result.rendererString),
      },
    ];
    result.gateResults = checks;
    if (checks.some((x) => !x.pass)) result.errors.push("wisp-form-Gate FAIL");
  }
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && !!result.metricsByFrame.ground;
writeFileSync(resolve(OUT, `wisp-form-${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  metricsByFrame: result.metricsByFrame,
  nearWhiteWorstPct: result.nearWhiteWorstPct,
  rendererString: result.rendererString,
  gateResults: result.gateResults,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

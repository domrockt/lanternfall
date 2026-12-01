/**
 * m11-ground-chunks-1280-probe.mjs — Lane m11-render3d-ground-chunks-1280 (K1/K4)
 *
 * Board-Karte #12969: bei Viewport 1280x720 bleiben Regionen rechts/unten vom
 * Spieler dunkel (Ground fehlt). Die Probe rendert DENSELBEN Sim-Moment
 * (Mock-Sim ?sim=mock&mock=1 + feste Spieler-Pose, Kamera "game") bei
 * 640x360, 960x540 und 1280x720 und misst je Bildregion:
 *
 *   - darkShare: Anteil Pixel mit Luma < LUMA_DARK (Luecke/Void),
 *     Regionen: ganz / rechts vom Spieler / unter dem Spieler / Quadrant
 *     rechts-unten (jeweils ab der projizierten Spieler-Pixelposition).
 *   - lumaMean/lumaP10 je Region (Vergleich 1280 vs. 960, Toleranz 5 %).
 *   - smoothShare: Anteil Pixel mit lokaler Gradient-Magnitude < SMOOTH_GRAD
 *     (Void ist glatt, Boden hat Textur) — Robustheits-Metrik zur Luma-Schwelle.
 *
 * Gates sind VOR der Messung festgelegt (Briefing K4):
 *   LUMA_DARK = 14 (Nacht-Boden %PAL28 Luma ~32, Void < 12), SMOOTH_GRAD = 2,
 *   darkShare rechts/unten = 0 %, Luma-Parität 1280 vs. 960 <= 5 %.
 *
 * KEINE FPS-/Echtzeit-Messung → ohne flock.
 * Belege: ~/games/.evidence/m11-render3d-ground-chunks-1280/<label>-*.png|json
 * Aufruf:
 *   node scripts/m11-ground-chunks-1280-probe.mjs --label before
 *     [--out ~/games/.evidence/m11-render3d-ground-chunks-1280]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = String(arg("label", "before"));
const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-ground-chunks-1280")));

// ---------- Mess-Auflösungen (Briefing K1) ----------
const RESOLUTIONS = [
  { name: "640x360", w: 640, h: 360 },
  { name: "960x540", w: 960, h: 540 },
  { name: "1280x720", w: 1280, h: 720 },
];
// Zwei feste Spieler-Posen: Feldmitte (Mock-Anker) + Feldrand (Sued-Ost-Ecke).
// Der Rand-Fall macht sichtbar, ob die dunkle Region eine Kontur-, Feldrand-
// oder Radius-Frage ist.
const POSES = {
  center: { x: 64, z: 64 },
  edge: { x: 112, z: 112 },
};

// Gepinnte Gates (VOR der Messung festgelegt, nicht nachjustieren).
const PINNED = {
  lumaDark: 14,
  smoothGrad: 2,
  gateDarkSharePct: 0,
  gateLumaTolerancePct: 5,
  settleFrames: 120,
};

const result = {
  script: "scripts/m11-ground-chunks-1280-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entryPath: "render3d/index.html?res=host&sim=mock&mock=1 (Mock-Sim, Pose fest)",
  pinned: PINNED,
  poses: POSES,
  runs: {},
  errors: [],
  rendererString: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

/** Region-Metriken im Seitenkontext (Screenshot-DataURL → Luma-Karte). */
const METRIC_FN = `
  async (args) => {
    const { dataUrl, playerX, playerY, lumaDark, smoothGrad } = args;
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const W = img.width, H = img.height;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, W, H).data;
    const lum = new Float32Array(W * H);
    for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
      lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }
    // Gradient-Magnitude (zentrale Differenz, 1 px) → Glattheit (Void = glatt).
    const smooth = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const gx = lum[i + 1] - lum[i - 1];
        const gy = lum[i + W] - lum[i - W];
        smooth[i] = Math.hypot(gx, gy) < smoothGrad ? 1 : 0;
      }
    }
    const stat = (x0, y0, x1, y1) => {
      const lums = [];
      let dark = 0, sm = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * W + x;
          lums.push(lum[i]);
          if (lum[i] < lumaDark) dark++;
          sm += smooth[i];
        }
      }
      const n = Math.max(1, lums.length);
      lums.sort((a, b) => a - b);
      const mean = lums.reduce((a, b) => a + b, 0) / n;
      return {
        px: n,
        darkSharePct: Math.round((dark / n) * 1000) / 10,
        smoothSharePct: Math.round((sm / n) * 1000) / 10,
        lumaMean: Math.round(mean * 10) / 10,
        lumaP10: Math.round(lums[Math.floor(n * 0.1)] * 10) / 10,
        lumaP50: Math.round(lums[Math.floor(n * 0.5)] * 10) / 10,
        lumaP90: Math.round(lums[Math.floor(n * 0.9)] * 10) / 10,
      };
    };
    const px = Math.max(0, Math.min(W, Math.round(playerX)));
    const py = Math.max(0, Math.min(H, Math.round(playerY)));
    return {
      size: { w: W, h: H },
      playerPx: { x: px, y: py },
      regions: {
        all: stat(0, 0, W, H),
        right: stat(px, 0, W, H), // rechts vom Spieler (volle Hoehe)
        below: stat(0, py, W, H), // unter dem Spieler (volle Breite)
        bottomRightQuadrant: stat(px, py, W, H),
      },
    };
  }
`;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 5900 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* noch nicht bereit */
    }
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

  for (const pose of Object.keys(POSES)) {
    for (const res of RESOLUTIONS) {
      const key = `${pose}-${res.name}`;
      const context = await browser.newContext({ viewport: { width: res.w, height: res.h } });
      const page = await context.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        if (/Failed to load resource/.test(m.text())) return;
        errs.push(`console: ${m.text()}`);
      });
      await page.goto(`${base}/render3d/index.html?res=host&sim=mock&mock=1`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 30000 },
      );
      // Kamera + Pose festnageln (Mock-Debug-Pfad, kein Spielverhalten).
      const state = await page.evaluate(
        async ({ p, settleFrames }) => {
          const lf = window.__lf3d;
          lf.setResolution(window.innerWidth, window.innerHeight);
          lf.sight.setCamera("game");
          lf.sight.setPose(p.x, p.z);
          await new Promise((res) => {
            let n = 0;
            function tick() {
              if (++n < settleFrames) requestAnimationFrame(tick);
              else res(n);
            }
            requestAnimationFrame(tick);
          });
          const anchor = lf.anchor;
          const cam = window.__lf3dBillboardAtlasDebug?.camera?.();
          const THREEc = window.__lf3dBillboardAtlasDebug?.THREE;
          let proj = null;
          if (cam && THREEc) {
            const v = new THREEc.Vector3(p.x, 0, p.z).project(cam);
            const lowRes = lf.lowRes;
            proj = {
              ndc: [v.x, v.y, v.z],
              // NDC → Pixel im Screenshot (Screenshot = Canvas = lowRes * CSS-Skalierung)
              px: ((v.x * 0.5 + 0.5) * window.innerWidth),
              py: ((0.5 - v.y * 0.5) * window.innerHeight),
              camera: { fov: cam.fov, pos: [cam.position.x, cam.position.y, cam.position.z] },
            };
          }
          return {
            lowRes: { w: lf.lowRes.w, h: lf.lowRes.h },
            viewport: { w: window.innerWidth, h: window.innerHeight },
            dpr: window.devicePixelRatio,
            rendererString: lf.rendererString,
            drawCalls: lf.info?.render?.calls ?? null,
            triangles: lf.info?.render?.triangles ?? null,
            player: lf.simSource.player(),
            projection: proj,
          };
        },
        { p: POSES[pose], settleFrames: PINNED.settleFrames },
      );
      const pngPath = join(OUT, `${LABEL}-${key}.png`);
      const buf = await page.screenshot({ path: pngPath });
      if (!result.rendererString) result.rendererString = state.rendererString;
      const dataUrl = `data:image/png;base64,${buf.toString("base64")}`;
      const metrics = await page.evaluate(
        `(${METRIC_FN})(${JSON.stringify({
          dataUrl,
          playerX: state.projection?.px ?? res.w / 2,
          playerY: state.projection?.py ?? res.h / 2,
          lumaDark: PINNED.lumaDark,
          smoothGrad: PINNED.smoothGrad,
        })})`,
      );
      result.runs[key] = {
        ...state,
        shot: pngPath,
        regions: metrics.regions,
        jsErrors: errs,
      };
      if (errs.length) result.errors.push(...errs.map((e) => `${key}: ${e}`));
      await context.close();
    }
  }

  // ---------- Auswertung (Gates VOR der Messung festgelegt) ----------
  const verdict = {};
  for (const pose of Object.keys(POSES)) {
    const at = (res) => result.runs[`${pose}-${res}`]?.regions ?? null;
    const r1280 = at("1280x720");
    const r960 = at("960x540");
    const r640 = at("640x360");
    const row = { pose };
    if (r1280) {
      row.darkShareRightPct = r1280.right.darkSharePct;
      row.darkShareBelowPct = r1280.below.darkSharePct;
      row.darkShareQuadrantPct = r1280.bottomRightQuadrant.darkSharePct;
      row.gateDarkOk =
        r1280.right.darkSharePct <= PINNED.gateDarkSharePct &&
        r1280.below.darkSharePct <= PINNED.gateDarkSharePct;
    }
    if (r1280 && r960) {
      const rel = (a, b) => (b === 0 ? (a === 0 ? 0 : 100) : Math.abs(a - b) / b);
      const pct = (v) => Math.round(v * 1000) / 10;
      row.lumaDeltaPct = {
        rightMean: pct(rel(r1280.right.lumaMean, r960.right.lumaMean)),
        belowMean: pct(rel(r1280.below.lumaMean, r960.below.lumaMean)),
        allMean: pct(rel(r1280.all.lumaMean, r960.all.lumaMean)),
      };
      row.gateLumaOk =
        row.lumaDeltaPct.rightMean <= PINNED.gateLumaTolerancePct &&
        row.lumaDeltaPct.belowMean <= PINNED.gateLumaTolerancePct &&
        row.lumaDeltaPct.allMean <= PINNED.gateLumaTolerancePct;
    }
    if (r640) row.darkShareRight640 = r640.right.darkSharePct;
    verdict[pose] = row;
  }
  result.verdict = verdict;
  result.jsErrors = result.errors.length;
  result.pass = Object.values(verdict).every((v) => v.gateDarkOk && v.gateLumaOk) && result.errors.length === 0;

  const jsonPath = join(OUT, `${LABEL}-ground-chunks.json`);
  writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ label: LABEL, json: jsonPath, verdict, jsErrors: result.jsErrors, pass: result.pass }, null, 2));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

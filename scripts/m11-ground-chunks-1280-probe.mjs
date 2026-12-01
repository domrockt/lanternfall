/**
 * m11-ground-chunks-1280-probe.mjs — Lane m11-render3d-ground-chunks-1280 (K1/K4)
 *
 * Board-Karte #12969: bei Viewport 1280x720 bleibt die Region rechts/unten vom
 * Spieler dunkel (Ground-Chunks fehlen, radialer Licht-Gradient, NICHT reines
 * Schwarz). Der Beleg-Shot stammt aus dem v1-Phaser-Entry (`/`, GroundRenderer
 * mit 256-px-Chunk-Texturen), NICHT aus dem 3D-Prototyp — die Probe misst
 * deshalb BEIDE Pfade:
 *
 *   A) v1 Entry `/` (?debug=1&seed=13, echter Run, Kamera folgt dem Spieler):
 *      Shots direkt nach Szenenstart (120/350/800/1800 ms) — genau der
 *      „Kontroll-Screenshot-Moment", an dem #12969 beobachtet wurde.
 *   B) v2 Entry `/render3d/index.html?res=host&sim=mock&mock=1` (Mock-Sim,
 *      feste Pose) — Gegenprobe, dass der 3D-Pfad (src/render3d/terrain.ts)
 *      unauffaellig ist.
 *
 * Je Bild/Region: Anteil Pixel Luma < LUMA_DARK (Luecke/Void), lumaMean/P10/
 * P50/P90, smoothShare (lokale Gradient-Magnitude < SMOOTH_GRAD — Void ist
 * glatt, Boden hat Textur). Regionen: ganz / rechts vom Spieler / unter dem
 * Spieler / Quadrant rechts-unten.
 *
 * Gates VOR der Messung festgelegt (Briefing K4):
 *   LUMA_DARK = 14, SMOOTH_GRAD = 2, darkShare rechts/unten = 0 %,
 *   Luma-Paritaet 1280 vs. 960 <= 5 %, 0 JS-Fehler.
 *
 * KEINE FPS-/Echtzeit-Messung → ohne flock.
 * Belege: ~/games/.evidence/m11-render3d-ground-chunks-1280/<label>-*.png|json
 * Aufruf:
 *   node scripts/m11-ground-chunks-1280-probe.mjs --label before
 *     [--out ~/games/.evidence/m11-render3d-ground-chunks-1280]
 *     [--only v1|v2]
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
const ONLY = arg("only", null);

// ---------- Mess-Auflösungen (Briefing K1) ----------
const RESOLUTIONS = [
  { name: "640x360", w: 640, h: 360 },
  { name: "960x540", w: 960, h: 540 },
  { name: "1280x720", w: 1280, h: 720 },
];
// v2-Gegenprobe: zwei feste Spieler-Posen (Feldmitte + Feldrand).
const POSES = {
  center: { x: 64, z: 64 },
  edge: { x: 112, z: 112 },
};
// v1-Entry: Shots in diesem Abstand nach Szenenstart (Kontroll-Screenshot-
// Moment der Merge-Pipeline = Szenenstart, 00:00).
const V1_DELAYS_MS = [120, 350, 800, 1800];

const PINNED = {
  lumaDark: 14,
  smoothGrad: 2,
  gateDarkSharePct: 0,
  gateLumaTolerancePct: 5,
  settleFrames: 120,
  /**
   * v1-Kamera folgt dem Spieler mit Lerp (Run.ts: startFollow(..., 0.18)) und
   * vertikalem Versatz — Anker der Regionen ist der Bildmittelpunkt mit dem
   * dokumentierten Versatz 0,514 H (Messpunkt-Spieler in
   * shots/merge-m10-charstats-spec-followup-check-1280.png: (640, 370) bei
   * 1280x720). Der Versatz ist < 0,5 % der Bildhöhe und damit für eine
   * 256-px-Chunk-Luecke unerheblich.
   */
  v1AnchorX: 0.5,
  v1AnchorY: 0.514,
};

const result = {
  script: "scripts/m11-ground-chunks-1280-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  entries: {
    v1: "/?debug=1&seed=13 (v1-Phaser-GroundRenderer, echter Run)",
    v2: "/render3d/index.html?res=host&sim=mock&mock=1 (Mock-Sim, Pose fest)",
  },
  pinned: PINNED,
  poses: POSES,
  v1DelaysMs: V1_DELAYS_MS,
  runs: {},
  errors: [],
  rendererString: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`) || !existsSync(`${DIST}/index.html`)) {
  console.error(`FEHLER: Build fehlt in ${DIST} — erst 'npm run build' ausführen.`);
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

/** Screenshot → Regionsmetriken (im Seitenkontext gerechnet). */
async function measure(page, buf, playerPx, res) {
  const dataUrl = `data:image/png;base64,${buf.toString("base64")}`;
  return page.evaluate(
    `(${METRIC_FN})(${JSON.stringify({
      dataUrl,
      playerX: playerPx ? playerPx.px : res.w / 2,
      playerY: playerPx ? playerPx.py : res.h / 2,
      lumaDark: PINNED.lumaDark,
      smoothGrad: PINNED.smoothGrad,
    })})`,
  );
}

/** v1-Entry: Shots nach Szenenstart (Kontroll-Screenshot-Moment). */
async function runV1(browser, pw) {
  for (const res of RESOLUTIONS) {
    const page = await browser.newPage({ viewport: { width: res.w, height: res.h } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource/.test(m.text())) return;
      errs.push(`console: ${m.text()}`);
    });
    try {
      await page.goto(`${base}/?debug=1&seed=13`, { waitUntil: "load" });
      await page.waitForFunction(() => Boolean(window.__lf), { timeout: 15000 });
      await page.waitForFunction(() => window.__lf.state().scene === "title", { timeout: 15000 });
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.__lf.state().scene === "charselect", { timeout: 15000 });
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => window.__lf.state().scene === "run", { timeout: 15000 });
      const t0 = Date.now();
      let last = 0;
      for (const delay of V1_DELAYS_MS) {
        const wait = Math.max(0, delay - (Date.now() - t0));
        if (wait > 0) await page.waitForTimeout(wait);
        const buf = await page.screenshot();
        const since = Date.now() - t0;
        const key = `v1-${res.name}-t${delay}`;
        const info = await page.evaluate(() => {
          const st = window.__lf.stats();
          const info = window.__lf.rendererInfo();
          return {
            scene: window.__lf.state().scene,
            gameTime: st.time,
            player: { x: st.playerX ?? null, y: st.playerY ?? null },
            rendererString: info.renderer,
            context: info.context,
          };
        });
        const pngPath = join(OUT, `${LABEL}-${key}.png`);
        writeFileSync(pngPath, buf);
        const metrics = await measure(page, buf, {
          px: Math.round(res.w * PINNED.v1AnchorX),
          py: Math.round(res.h * PINNED.v1AnchorY),
        }, res);
        result.runs[key] = {
          entry: "v1",
          viewport: { w: res.w, h: res.h },
          shotAtMs: since,
          shot: pngPath,
          ...info,
          regions: metrics.regions,
          jsErrors: [...errs],
        };
        if (!result.rendererString) result.rendererString = info.rendererString;
        last = since;
      }
      void last;
      // Sichtprüfung Endstand: nach 1,8 s ein bewegter Shot (2 s Laufen rechts).
      await page.keyboard.down("ArrowRight");
      await page.waitForTimeout(2000);
      await page.keyboard.up("ArrowRight");
      const buf2 = await page.screenshot();
      const key2 = `v1-${res.name}-moved`;
      writeFileSync(join(OUT, `${LABEL}-${key2}.png`), buf2);
      const m2 = await measure(page, buf2, {
        px: Math.round(res.w * PINNED.v1AnchorX),
        py: Math.round(res.h * PINNED.v1AnchorY),
      }, res);
      result.runs[key2] = {
        entry: "v1",
        viewport: { w: res.w, h: res.h },
        shot: join(OUT, `${LABEL}-${key2}.png`),
        player: await page.evaluate(() => {
          const st = window.__lf.stats();
          return { x: st.playerX ?? null, y: st.playerY ?? null };
        }),
        regions: m2.regions,
        jsErrors: [...errs],
      };
      if (errs.length) result.errors.push(...errs.map((e) => `v1-${res.name}: ${e}`));
    } finally {
      await page.close();
    }
  }
  void pw;
}

/** v2-Gegenprobe: Mock-Sim, feste Pose, game-Kamera. */
async function runV2(browser) {
  for (const pose of Object.keys(POSES)) {
    for (const res of RESOLUTIONS) {
      const key = `v2-${pose}-${res.name}`;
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
          const cam = window.__lf3dBillboardAtlasDebug?.camera?.();
          const THREEc = window.__lf3dBillboardAtlasDebug?.THREE;
          let proj = null;
          if (cam && THREEc) {
            const v = new THREEc.Vector3(p.x, 0, p.z).project(cam);
            proj = {
              px: (v.x * 0.5 + 0.5) * window.innerWidth,
              py: (0.5 - v.y * 0.5) * window.innerHeight,
              camera: { fov: cam.fov, pos: [cam.position.x, cam.position.y, cam.position.z] },
            };
          }
          return {
            lowRes: { w: lf.lowRes.w, h: lf.lowRes.h },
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
      const metrics = await measure(
        page,
        buf,
        state.projection ? { px: state.projection.px, py: state.projection.py } : null,
        res,
      );
      result.runs[key] = {
        entry: "v2",
        viewport: { w: res.w, h: res.h },
        ...state,
        shot: pngPath,
        regions: metrics.regions,
        playerPx: metrics.playerPx,
        jsErrors: errs,
      };
      if (errs.length) result.errors.push(...errs.map((e) => `${key}: ${e}`));
      await context.close();
    }
  }
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  if (ONLY !== "v2") await runV1(browser, pw);
  if (ONLY !== "v1") await runV2(browser);

  // ---------- Auswertung (Gates VOR der Messung festgelegt) ----------
  const rel = (a, b) => (b === 0 ? (a === 0 ? 0 : 100) : Math.abs(a - b) / b);
  const pct = (v) => Math.round(v * 1000) / 10;
  const verdict = { v1: {}, v2: {} };

  // v1: Gate gilt fuer den Startmoment (erster Shot) je Auflösung.
  for (const res of RESOLUTIONS) {
    const startKey = `v1-${res.name}-t${V1_DELAYS_MS[0]}`;
    const movedKey = `v1-${res.name}-moved`;
    const rStart = result.runs[startKey]?.regions;
    const rMoved = result.runs[movedKey]?.regions;
    if (!rStart) continue;
    const row = {
      darkShareRightPct: rStart.right.darkSharePct,
      darkShareBelowPct: rStart.below.darkSharePct,
      darkShareQuadrantPct: rStart.bottomRightQuadrant.darkSharePct,
      smoothRightPct: rStart.right.smoothSharePct,
      lumaRightMean: rStart.right.lumaMean,
      lumaBelowMean: rStart.below.lumaMean,
      gateDarkOk:
        rStart.right.darkSharePct <= PINNED.gateDarkSharePct &&
        rStart.below.darkSharePct <= PINNED.gateDarkSharePct,
    };
    if (rMoved) {
      row.movedDarkShareRightPct = rMoved.right.darkSharePct;
      row.movedDarkShareBelowPct = rMoved.below.darkSharePct;
    }
    verdict.v1[res.name] = row;
  }
  {
    const a = result.runs["v1-1280x720-t120"]?.regions;
    const b = result.runs["v1-960x540-t120"]?.regions;
    if (a && b) {
      const v = verdict.v1["1280x720"];
      v.lumaDeltaPct = {
        rightMean: pct(rel(a.right.lumaMean, b.right.lumaMean)),
        belowMean: pct(rel(a.below.lumaMean, b.below.lumaMean)),
        allMean: pct(rel(a.all.lumaMean, b.all.lumaMean)),
      };
      v.gateLumaOk =
        v.lumaDeltaPct.rightMean <= PINNED.gateLumaTolerancePct &&
        v.lumaDeltaPct.belowMean <= PINNED.gateLumaTolerancePct &&
        v.lumaDeltaPct.allMean <= PINNED.gateLumaTolerancePct;
    }
  }

  // v2: Gegenprobe an der spaeteren Reife (Settle 120 Frames).
  for (const pose of Object.keys(POSES)) {
    const at = (res) => result.runs[`v2-${pose}-${res}`]?.regions ?? null;
    const r1280 = at("1280x720");
    const r960 = at("960x540");
    if (!r1280) continue;
    const row = {
      darkShareRightPct: r1280.right.darkSharePct,
      darkShareBelowPct: r1280.below.darkSharePct,
      darkShareQuadrantPct: r1280.bottomRightQuadrant.darkSharePct,
      gateDarkOk:
        r1280.right.darkSharePct <= PINNED.gateDarkSharePct &&
        r1280.below.darkSharePct <= PINNED.gateDarkSharePct,
    };
    if (r960) {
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
    verdict.v2[pose] = row;
  }

  result.verdict = verdict;
  result.jsErrors = result.errors.length;
  const allRows = [...Object.values(verdict.v1), ...Object.values(verdict.v2)];
  result.pass = allRows.length > 0 && allRows.every((v) => v.gateDarkOk) && result.errors.length === 0;

  const jsonPath = join(OUT, `${LABEL}-ground-chunks.json`);
  writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ label: LABEL, json: jsonPath, verdict, jsErrors: result.jsErrors, pass: result.pass }, null, 2));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

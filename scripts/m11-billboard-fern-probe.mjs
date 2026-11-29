/**
 * m11-billboard-fern-probe.mjs — Lane m11-render3d-billboard-fern-lesbar (K1).
 *
 * Muss 4 der Folgeabnahme (docs/lanes/m11-scene-folgeabnahme.md K2, art-director
 * R2): In Übersicht/Ufer sind trotz 1024 Billboard-Instanzen < 10 Gegner
 * erkennbar. Dieses Probe misst das ZAHLENBASIERT:
 *
 *  - Weit-Shots "uebersicht" + "ufer" (Kameras wie m11-scene-folgeabnahme-
 *    probe.mjs, 1280×720 nativ, echter Game-Entry ?res=host&sim=bind, Seed 90210).
 *  - Für JEDE Billboard-Instanz (Instanz-Matrix aus __lf3dBillboards.mesh,
 *    Kamera aus __lf3dBillboardAtlasDebug, LowRes aus __lf3d.lowRes):
 *      * projizierte Pixel-Höhe: h * (H/2) / (tan(fov/2) * dist)
 *      * on-screen (NDC in [-1,1], z < 1)
 *      * "erkennbar" = on-screen UND pxHöhe >= 2,5 UND im Sprite-Fenster des
 *        Screenshots >= 3 Pixel mit |Luminanz − Fenster-Median| >= 25
 *        (Kontrast-Check gegen Verdeckung/Fog — echte Sichtbarkeit im Bild).
 *  - JS-Frame-Zeit: rAF-Callback-Dauer (init-script wrapper, vor App-Load
 *    installiert) → p50/p95/max je Shot-Settle + __lf3d.jsMs() (avg/max CPU).
 *  - Pflicht je Beleg: WebGL-Renderer-String (gültig = Mesa Intel RPL-S,
 *    SwiftShader/llvmpipe = FAIL) + 0 JS-Fehler (pageerror/console-error).
 *
 * KEINE FPS-/Echtzeit-Laufzeit-Messung über npm run perf → ohne flock (die
 * rAF-Sampler-Messung hier ist lastunabhängig kurz und kein perf-Run).
 * Aufruf:
 *   node scripts/m11-billboard-fern-probe.mjs --label before
 *     [--out ~/games/.evidence/m11-render3d-billboard-fern-lesbar]
 *     [--shots <dir>]   (leer = keine Shots schreiben)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = String(arg("label", "before"));
const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-billboard-fern-lesbar")));
const SHOTS = arg("shots", null) ? resolve(arg("shots")) : null;
const VW = 1280; // native Fensterauflösung (wie Folgeabnahme R2)
const VH = 720;

/** rAF-Wrapper: misst die JS-Dauer jedes Frame-Callbacks (App frame()). */
const RAF_SAMPLER = `
  (() => {
    const orig = window.requestAnimationFrame.bind(window);
    const times = [];
    window.requestAnimationFrame = (cb) => orig((t) => {
      const t0 = performance.now();
      cb(t);
      times.push(performance.now() - t0);
      if (times.length > 60000) times.splice(0, 10000);
    });
    window.__fernRafTimes = times;
  })();
`;

/** Gegner-Zählung + Kontrast-Check im Seitenkontext (nach dem Screenshot). */
const COUNT_FN = `
  async (dataUrl) => {
    const dbg = window.__lf3dBillboardAtlasDebug;
    const bb = window.__lf3dBillboards;
    const lowRes = window.__lf3d.lowRes;
    const camera = dbg?.camera?.();
    const THREEc = dbg?.THREE;
    if (!camera || !THREEc || !bb?.mesh) return { error: "hooks fehlen" };

    // Screenshot in Canvas (Luminanz-Fenster-Checks)
    let imgData = null, W = 0, H = 0;
    if (dataUrl) {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      imgData = ctx.getImageData(0, 0, img.width, img.height).data;
      W = img.width; H = img.height;
    }
    const lumAt = (x, y) => {
      x = Math.max(0, Math.min(W - 1, x | 0));
      y = Math.max(0, Math.min(H - 1, y | 0));
      const i = (y * W + x) * 4;
      return 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
    };

    const arr = bb.mesh.instanceMatrix.array;
    const n = bb.mesh.count;
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    const v = new THREEc.Vector3();
    let onScreen = 0, px25 = 0, recognizable = 0, alive = 0;
    const buckets = { under1: 0, b1_2: 0, b2_3: 0, b3_5: 0, b5_10: 0, over10: 0 };
    let maxPx = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      v.set(arr[o + 12], arr[o + 13], arr[o + 14]);
      if (v.x <= -999) continue; // geparkter Slot (PARK_M, kein Geister)
      alive++;
      const dist = camera.position.distanceTo(v);
      if (dist < 0.5) continue;
      const pxHeight = (arr[o + 5] * (lowRes.h * 0.5)) / (tanHalf * dist);
      v.project(camera);
      if (v.z >= 1 || v.z < -1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      onScreen++;
      maxPx = Math.max(maxPx, pxHeight);
      if (pxHeight < 1) buckets.under1++;
      else if (pxHeight < 2) buckets.b1_2++;
      else if (pxHeight < 3) buckets.b2_3++;
      else if (pxHeight < 5) buckets.b3_5++;
      else if (pxHeight < 10) buckets.b5_10++;
      else buckets.over10++;
      if (pxHeight >= 2.5) px25++;
      // Kontrast-Check: Sprite-Fenster über den Füßen
      if (imgData && pxHeight >= 2.5) {
        const sx = Math.round((v.x * 0.5 + 0.5) * W);
        const sy = Math.round((0.5 - v.y * 0.5) * H);
        const w = Math.max(3, Math.ceil(pxHeight));
        const h = Math.max(5, Math.ceil(pxHeight * 1.4));
        const lums = [];
        for (let y = Math.max(0, sy - h); y <= Math.min(H - 1, sy); y++) {
          for (let x = Math.max(0, sx - (w >> 1)); x <= Math.min(W - 1, sx + (w >> 1)); x++) {
            lums.push(lumAt(x, y));
          }
        }
        if (lums.length > 0) {
          lums.sort((a, b) => a - b);
          const med = lums[lums.length >> 1];
          let dev = 0;
          for (const l of lums) if (Math.abs(l - med) >= 25) dev++;
          if (dev >= 3) recognizable++;
        }
      }
    }
    return {
      instances: n, alive, onScreen, px25, recognizable, maxPxHeight: Math.round(maxPx * 10) / 10,
      buckets,
      camera: { fov: camera.fov, pos: [camera.position.x, camera.position.y, camera.position.z] },
      lowRes: { w: lowRes.w, h: lowRes.h },
    };
  }
`;

/** Luminanz-Großmetrik (wie Folgeabnahme, zur Einordnung). */
const METRIC_FN = `
  async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);
    let n = 0, sum = 0;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        n++;
      }
    }
    return { lumaMean: Math.round((sum / n) * 100) / 100 };
  }
`;

const result = {
  script: "scripts/m11-billboard-fern-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1 (wie Folgeabnahme R2)" },
  entryPath: "render3d/index.html?res=host&sim=bind (echter Game-Entry, Overlay lf3d-status)",
  shots: {},
  counts: {},
  frameTime: {},
  errors: [],
  rendererString: null,
  rendererValid: false,
  atlasStatus: null,
  billboardCount: null,
  jsMs: null,
  pass: false,
};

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
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  await context.addInitScript(RAF_SAMPLER);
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
  result.atlasStatus = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return a ? { baked: a.baked, real: a.real?.length ?? 0, fallback: a.fallback?.length ?? 0, blocks: a.blocks } : null;
  });
  // Humanoid-Sheets binden ASYNC (bindSheets) — Erstbefund K1: der Probe liest
  // den Atlas-Status zu früh (real 14/fallback 16). Warten auf real=30
  // (Timeout 15 s → ehrlich notieren, kein Abbruch).
  result.atlasSheetsWait = await page.evaluate(async () => {
    for (let t = 0; t < 150; t++) {
      const a = window.__lf3dBillboardAtlas;
      if (a && (a.real?.length ?? 0) >= 30) return { ready: true, waitedMs: t * 100 };
      await new Promise((res) => setTimeout(res, 100));
    }
    const a = window.__lf3dBillboardAtlas;
    return { ready: false, waitedMs: 15000, real: a?.real?.length ?? 0, fallback: a?.fallback?.length ?? 0 };
  });
  result.atlasStatus = await page.evaluate(() => {
    const a = window.__lf3dBillboardAtlas;
    return a ? { baked: a.baked, real: a.real?.length ?? 0, fallback: a.fallback?.length ?? 0, blocks: a.blocks } : null;
  });
  result.billboardCount = await page.evaluate(() => window.__lf3dBillboards?.mesh?.count ?? -1);

  async function settle(frames = 90) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  /** Shot + Zählung + Frame-Zeiten für einen Kamera-Namen.
   *  K1-Befund: nach 90 Frames leben erst ~3 Gegner; und das Gegner-Cluster
   *  (Konvergenz am Spieler) schwenkt erst zu späterer Sim-Zeit in das
   *  Shore-Frustum. Daher: Sim-Echtzeit laufen lassen, BIS >= waitOnScreen
   *  Gegner im Frustum sind (Polling alle 60 rAF, Obergrenze maxWaits*60
   *  Frames), DANN Shot. Gleiche Kondition vor/nach → vergleichbar. */
  async function shot(name, file, setup, waitOnScreen = 10, maxWaits = 180) {
    const t0 = await page.evaluate(() => window.__fernRafTimes.length);
    await page.evaluate((s) => {
      window.__lf3d.setResolution(1280, 720);
      window.__lf3d.sight.setCamera(s.cam);
      if (s.pose) window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    }, setup);
    let waits = 0, onScr = 0;
    for (; waits < maxWaits; waits++) {
      await settle(60);
      onScr = (await page.evaluate(`(${COUNT_FN})(null)`)).onScreen ?? 0;
      if (onScr >= waitOnScreen) break;
    }
    result.counts[`${name}Wait`] = { waits, settleSeconds: waits, onScreen: onScr };
    const p = SHOTS ? resolve(SHOTS, file) : null;
    if (p) {
      await page.screenshot({ path: p });
      result.shots[name] = p;
    }
    const dataUrl = SHOTS
      ? `data:image/png;base64,${readFileSync(p).toString("base64")}`
      : `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
    result.counts[name] = await page.evaluate(`(${COUNT_FN})(${JSON.stringify(dataUrl)})`);
    result.counts[name].lumaMean = (await page.evaluate(`(${METRIC_FN})(${JSON.stringify(dataUrl)})`)).lumaMean;
    const times = await page.evaluate((t0) => {
      const arr = window.__fernRafTimes.slice(t0);
      const s = [...arr].sort((a, b) => a - b);
      const q = (p) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
      return { n: s.length, p50: Math.round(q(0.5) * 100) / 100, p95: Math.round(q(0.95) * 100) / 100, max: Math.round(s[s.length - 1] * 100) / 100 };
    }, t0);
    result.frameTime[name] = times;
  }

  // (i) uebersicht — Welt-Kamera (wie Folgeabnahme: Boss-Spawns davor).
  await page.evaluate(async () => {
    const b = window.__lf3d?.bosses;
    if (b && typeof b.spawn === "function") [0, 1, 3].map((i) => b.spawn(i));
  });
  await shot("uebersicht", `m11-billboard-fern-${LABEL}-uebersicht.png`, { cam: "overview" });

  // (ii) ufer — Welt-Kamera shore am Anker.
  await shot("ufer", `m11-billboard-fern-${LABEL}-ufer.png`, { cam: "shore", pose: true });

  result.jsMs = await page.evaluate(() => window.__lf3d?.jsMs?.() ?? null);
  const info = await page.evaluate(() => ({ rendererString: window.__lf3d.rendererString }));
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
  && result.atlasStatus !== null
  && ["uebersicht", "ufer"].every((k) => result.counts[k] && !result.counts[k].error);

mkdirSync(OUT, { recursive: true });
const outFile = resolve(OUT, `fern-probe-${LABEL}.json`);
writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass,
  label: LABEL,
  counts: result.counts,
  frameTime: result.frameTime,
  jsMs: result.jsMs,
  rendererString: result.rendererString,
  atlasStatus: result.atlasStatus,
  billboardCount: result.billboardCount,
  errors: result.errors,
  out: outFile,
}, null, 2));
process.exit(result.pass ? 0 : 1);

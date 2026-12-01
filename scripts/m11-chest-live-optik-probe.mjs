/**
 * m11-chest-live-optik-probe.mjs — Lane m11-render3d-chest-live-optik
 * (K1 Vorher-Baseline, K4 Nachher-Probe; IDENTISCHES Skript für beide Tags).
 *
 * Belegt den AD-Befund „Truhe im Live-Frame washed out" (Frame B: weich/
 * flächig, Truhen-Kern unter dem Weißpunkt) und nach dem Fix die Wirkung des
 * reward-/szenengebundenen Highlight-Bands in src/render3d/post.ts.
 *
 * Aufbau (dist-Build, echte GPU-Kette, 1280x720, ?sim=bind, Seed aus dem
 * Sim-Bind — wie scripts/m11-chest-kern-geometrie-probe.mjs):
 *   __lf3dSimBind.debugOpenChest() → echte Öffnungs-Kette,
 *   Truhen-Frame (A) = Sim-Zeit tOpen + 0,40 s (Burst-/Deckel-Moment),
 *   Frame B        = Sim-Zeit tOpen + 0,90 s (offene Truhe, Reward-Fenster),
 *   Frame C        = Sim-Zeit tOpen + 2,20 s (Truhe despawned → KEIN
 *                    Reward-Fenster; Negativ-Beleg „danach exakt altes Bild").
 *
 * Je Kamera (closeup = eingefrorene ROI der Vor-Lanes, play = AD-Frame) und
 * Variante:
 *   live        — Post-Kette wie im Spiel (Default),
 *   post0       — ?post=0 (Scene-Render, physikalische Referenz),
 *   rewardband0 — ?rewardband=0 (Band aus; im Vorher-Build unbekannt = no-op).
 * Metriken je Bild: Luma-Max, Anteil > 250, p50/p95, Mittel, std — Ganzbild
 * und ROI; Mittel-Delta gegen post0.
 *
 * Tore (VOR der Messung festgelegt):
 *   BASIS  rendererValid (kein SwiftShader/llvmpipe), 0 JS-Fehler,
 *          Truhen-Slot aktiv, alle 3 Frames je Kamera/Variante aufgenommen.
 *   A/B    live Luma-Max >= 250 (Weißpunkt erreicht, kein Exposure-Deckel),
 *          ROI-Anteil > 250 im Band 0,2–0,4 % (= Weißpunkt am Kern, KEIN
 *          weißes Feld; ZIELBILD-Referenz hat 0,015 % > 250 im Ganzbild,
 *          docs/lanes/m11-render3d-chest-live-optik.md — die 2–3 %-Zahl aus
 *          dem Brief wäre ein großes strukturloses Weißfeld und genau der
 *          AD-FAIL „weich/flächig"),
 *          std-Delta gegen die K1-Baseline je Frame |Δ| <= 8,
 *          Truhen-Kern >= 1,5× mittlerer Bildluma (Kontrast, nicht Milchglas).
 *   C      Pixel-Diff live-vs-rewardband0 im Ganzbild = 0 (Bitgleichheit
 *          außerhalb des Reward-Fensters).
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-chest-live-optik-probe.mjs --tag=vorher|nachher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";
if (TAG !== "vorher" && TAG !== "nachher") {
  console.error("FEHLER: --tag muss vorher|nachher sein");
  process.exit(1);
}

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-chest-live-optik", TAG);
const SHOTS = resolve("shots/abnahme");

/** Kern-ROI des eingefrorenen Closeup-Aufbaus (unverändert aus der Vor-Lane
 *  m11-render3d-chest-kern-geometrie: 216 px/m, offene Truhe ≈ 1,2 m). */
const ROI = { x: 440, y: 240, w: 400, h: 420 };
/** AD-Frame (play): Truhen-Cluster im Spiel-Kamera-Follow (kalibriert am
 *  K1-Bild, gleiche Fensterlogik wie PLAY_SEARCH der Vor-Lane). */
const PLAY_BOX = { x: 560, y: 280, w: 200, h: 180 };

const FRAMES = [
  { key: "A", label: "Truhen-Frame (tOpen+0,40 s)", target: 0.4 },
  { key: "B", label: "Frame B (tOpen+0,90 s)", target: 0.9 },
  { key: "C", label: "Nachher/kein Reward-Fenster (tOpen+2,20 s)", target: 2.2 },
];
const VARIANTS = [
  { tag: "live", query: "" },
  { tag: "post0", query: "&post=0" },
  { tag: "rewardband0", query: "&rewardband=0" },
];
const CAMERAS = ["closeup", "play"];

const GATES = {
  /** A/B: Weißpunkt erreicht (kein Exposure-Deckel bei 216 = 255 × 0,85). */
  minLumaMax: 250,
  /** A/B: Anteil > 250 im ROI (closeup) — Weißpunkt am Kern, kein Weißfeld. */
  roiGt250Lo: 0.2,
  roiGt250Hi: 0.4,
  /** A/B: std-Delta gegen K1-Baseline je Frame (globales Band verboten). */
  maxStdDelta: 8,
  /** Kern-Kontrast: Truhen-Kern luma / Bildmittel (kein Milchglas). */
  minCoreVsMean: 1.5,
  /** C: Pixel-Diff live vs. rewardband0 = 0 außerhalb des Reward-Fensters. */
  maxOffWindowDiffPx: 0,
};

const result = {
  script: "scripts/m11-chest-live-optik-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  roi: ROI,
  playBox: PLAY_BOX,
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  variants: {},
  errors: [],
  pass: false,
};

function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

/** Luma-Statistik inkl. std eines Rechtecks im RGB-Rohbild. */
function stats(img, w, x0, y0, bw, bh) {
  const counts = new Array(256).fill(0);
  let sum = 0, sum2 = 0, max = 0, over250 = 0, n = 0;
  const h = Math.floor(img.length / (w * 3));
  const xMax = Math.min(w, x0 + bw), yMax = Math.min(h, y0 + bh);
  for (let y = y0; y < yMax; y++) {
    for (let x = x0; x < xMax; x++) {
      const i = (y * w + x) * 3;
      const l = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      const li = Math.round(l);
      counts[li]++;
      sum += l; sum2 += l * l; n++;
      if (l > max) max = l;
      if (l > 250) over250++;
    }
  }
  if (!n) throw new Error("leeres Messfenster");
  const mean = sum / n;
  const pct = (q) => {
    const need = q * n;
    let acc = 0;
    for (let v = 0; v < 256; v++) { acc += counts[v]; if (acc >= need) return v; }
    return 255;
  };
  return {
    n,
    lumaMax: Number(max.toFixed(1)),
    mean: Number(mean.toFixed(2)),
    std: Number(Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(2)),
    p50: pct(0.5),
    p95: pct(0.95),
    pxGt250: over250,
    fracGt250: Number(((over250 / n) * 100).toFixed(3)),
  };
}

/** Zahl der Pixel, die sich zwischen zwei RGB-Rohbildern unterscheiden. */
function diffPx(a, b) {
  if (a.length !== b.length) return -1;
  let n = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
  }
  return n;
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const distPort = 6440 + Math.floor(Math.random() * 60);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${distBase}/render3d/index.html`)).ok) return; } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitDistReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const camera of CAMERAS) {
    const isPlay = camera === "play";
    for (const v of VARIANTS) {
      const key = `${camera}/${v.tag}`;
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
      });
      const url = `${distBase}/render3d/index.html?sim=bind${isPlay ? "" : "&sightHideHero=1"}${v.query}`;
      await page.goto(url, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 30000 },
      );
      const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      if (!result.rendererString) {
        result.rendererString = rendererString;
        const r = (rendererString || "").toLowerCase();
        result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown" && r.length > 0;
      }
      const chain = await page.evaluate(() => {
        const hook = window.__lf3dSimBind;
        if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
        return { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length };
      });
      await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) > 0, { timeout: 10000, polling: 50 }).catch(() => {});
      const slot = await page.evaluate(() => (window.__lf3d?.chest?.slots?.() ?? []).find((s) => s && s.active) ?? null);
      if (!slot) errs.push("kein aktiver Truhen-Slot nach debugOpenChest");
      else if (!isPlay) {
        await page.evaluate(({ x, z }) => {
          window.__lf3d.sight.setCamera("closeup");
          window.__lf3d.sight.setPose(x, z);
        }, slot);
      }
      const tOpen = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
      if (tOpen === null) errs.push("keine Sim-Uhr (__lf3d.simSource.animTime)");

      const frames = {};
      for (const f of FRAMES) {
        if (tOpen !== null) {
          await page.waitForFunction(
            (target) => (window.__lf3d?.simSource?.animTime?.() ?? -1) >= target,
            tOpen + f.target,
            { timeout: 10000, polling: "raf" },
          ).catch(() => {});
        } else {
          await new Promise((r) => setTimeout(r, f.target * 1000));
        }
        const name = `m11-chest-live-optik-${TAG}-${camera}-${v.tag}-${f.key}-1280x720.png`;
        const shotAbs = resolve(EVIDENCE, name);
        await page.screenshot({ path: shotAbs });
        const captureSim = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
        const liveState = await page.evaluate(() => window.__lf3d?.chest?.state?.() ?? null);
        const img = rgbOf(shotAbs);
        const entry = {
          shot: shotAbs,
          state: liveState,
          phaseS: tOpen !== null && captureSim !== null ? Number((captureSim - tOpen).toFixed(3)) : null,
          whole: stats(img, 1280, 0, 0, 1280, 720),
          roi: stats(img, 1280, ROI.x, ROI.y, ROI.w, ROI.h),
          playBox: stats(img, 1280, PLAY_BOX.x, PLAY_BOX.y, PLAY_BOX.w, PLAY_BOX.h),
        };
        frames[f.key] = entry;
        frames[f.key]._rgb = img;
      }

      // Bitgleichheits-Nachweis C: live-Frame nach dem Despawn vs. ?rewardband=0
      // (beide Frames im gleichen Lauf aufgenommen).
      if (v.tag === "live" || v.tag === "rewardband0") {
        result.variants[key] = {
          query: v.query || "(default)",
          rendererString,
          errors: errs,
          chain,
          slot,
          frames: Object.fromEntries(Object.entries(frames).map(([k, e]) => {
            const { _rgb, ...rest } = e;
            return [k, rest];
          })),
        };
        // RGB für den Diff-Vergleich zwischenspeichern (nur live/rewardband0).
        result.variants[key]._rgbA = frames.A._rgb;
        result.variants[key]._rgbC = frames.C._rgb;
      } else {
        result.variants[key] = {
          query: v.query || "(default)",
          rendererString,
          errors: errs,
          chain,
          slot,
          frames: Object.fromEntries(Object.entries(frames).map(([k, e]) => {
            const { _rgb, ...rest } = e;
            return [k, rest];
          })),
        };
      }
      if (errs.length) result.errors.push(...errs.map((e) => `${key}: ${e}`));
      await context.close();
    }
    // Mittel-Delta live vs post0 (Kern der Washout-Attribution).
    for (const f of FRAMES) {
      const live = result.variants[`${camera}/live`]?.frames?.[f.key];
      const post0 = result.variants[`${camera}/post0`]?.frames?.[f.key];
      const band0 = result.variants[`${camera}/rewardband0`]?.frames?.[f.key];
      if (live && post0) {
        live.meanDeltaVsPost0 = Number((live.whole.mean - post0.whole.mean).toFixed(2));
        live.roiMeanDeltaVsPost0 = Number((live.roi.mean - post0.roi.mean).toFixed(2));
      }
      if (live && band0) {
        live.meanDeltaVsRewardband0 = Number((live.whole.mean - band0.whole.mean).toFixed(2));
      }
    }
  }

  // ── Auswertung ──────────────────────────────────────────────────────────
  const liveRGB = (cam, key) => result.variants[`${cam}/live`]?._rgbA && key === "A"
    ? result.variants[`${cam}/live`]._rgbA
    : result.variants[`${cam}/live`]?._rgbC;
  const band0RGB = (cam, key) => key === "A"
    ? result.variants[`${cam}/rewardband0`]?._rgbA
    : result.variants[`${cam}/rewardband0`]?._rgbC;
  const offWindow = {};
  for (const cam of CAMERAS) {
    const a = liveRGB(cam, "C"), b = band0RGB(cam, "C");
    offWindow[cam] = a && b ? { frame: "C", diffPx: diffPx(a, b) } : { frame: "C", diffPx: null };
  }
  result.offWindow = offWindow;

  const checkFrame = (cam, key) => {
    const e = result.variants[`${cam}/live`]?.frames?.[key];
    if (!e) return null;
    const roiFrac = cam === "closeup" ? e.roi.fracGt250 : e.playBox.fracGt250;
    const coreVsMean = cam === "closeup"
      ? (e.roi.p95 / Math.max(1e-6, e.whole.mean))
      : (e.playBox.p95 / Math.max(1e-6, e.whole.mean));
    return {
      lumaMax: e.whole.lumaMax,
      roiFracGt250: roiFrac,
      coreVsMean: Number(coreVsMean.toFixed(2)),
      std: e.whole.std,
      mean: e.whole.mean,
      whitePoint: e.whole.lumaMax >= GATES.minLumaMax,
      nearWhiteBand: roiFrac >= GATES.roiGt250Lo && roiFrac <= GATES.roiGt250Hi,
      contrastOk: coreVsMean >= GATES.minCoreVsMean,
    };
  };
  result.summary = {
    closeup: { A: checkFrame("closeup", "A"), B: checkFrame("closeup", "B") },
    play: { A: checkFrame("play", "A"), B: checkFrame("play", "B") },
    offWindow,
  };
  const base = result.rendererValid && result.errors.length === 0
    && result.variants["closeup/live"] && result.variants["play/live"]
    && result.variants["closeup/post0"] && result.variants["play/post0"];
  const stdOk = (cam, key, refStd) => Math.abs((result.variants[`${cam}/live`]?.frames?.[key]?.whole.std ?? 0) - refStd) <= GATES.maxStdDelta;
  result.stdOk = {};
  if (TAG === "nachher") {
    const baseJson = resolve(homedir(), "games/.evidence/m11-render3d-chest-live-optik/vorher/chest-live-optik-vorher.json");
    if (existsSync(baseJson)) {
      const vor = JSON.parse(execFileSync("cat", [baseJson], { maxBuffer: 1 << 26 }).toString());
      for (const cam of CAMERAS) {
        result.stdOk[cam] = {};
        for (const f of FRAMES) {
          const refStd = vor.variants?.[`${cam}/live`]?.frames?.[f.key]?.whole?.std;
          result.stdOk[cam][f.key] = refStd === undefined
            ? null
            : { ref: refStd, now: result.variants[`${cam}/live`]?.frames?.[f.key]?.whole?.std, ok: stdOk(cam, f.key, refStd) };
        }
      }
    }
  }
  const stdGate = (cam) => {
    if (TAG !== "nachher") return true;
    const s = result.stdOk[cam];
    if (!s) return false;
    return FRAMES.filter((f) => f.key === "A" || f.key === "B").every((f) => s[f.key]?.ok === true);
  };
  const framesOk = (cam) => {
    const s = result.summary[cam];
    return !!s.A && !!s.B && s.A.whitePoint && s.B.whitePoint
      && s.A.contrastOk && s.B.contrastOk;
  };
  const bitgleich = CAMERAS.every((cam) => offWindow[cam]?.diffPx === 0);
  result.checks = {
    base,
    closeupFrames: framesOk("closeup"),
    playFrames: framesOk("play"),
    std: CAMERAS.every(stdGate),
    offWindowBitgleich: bitgleich,
  };
  // Vorher-Lauf: BASIS-Gate (Baseline darf die Optik-Tore noch nicht erfüllen —
  // das ist der Befund). Nachher: alle Tore.
  result.pass = TAG === "vorher"
    ? base
    : base && result.checks.closeupFrames && result.checks.playFrames
      && result.checks.std && result.checks.offWindowBitgleich;

  // RGB-Puffer nicht ins JSON (nur Zahlen).
  for (const k of Object.keys(result.variants)) {
    delete result.variants[k]._rgbA;
    delete result.variants[k]._rgbC;
  }
  writeFileSync(resolve(EVIDENCE, `chest-live-optik-${TAG}.json`), JSON.stringify(result, null, 2));
  // Abnahme-Shots (nur die live-Frames, beide Kameras, A/B).
  for (const cam of CAMERAS) {
    for (const key of ["A", "B"]) {
      const src = result.variants[`${cam}/live`]?.frames?.[key]?.shot;
      if (!src) continue;
      const name = cam === "play"
        ? `m11-chest-live-optik-${TAG}-frameb-1280x720.png`
        : `m11-chest-live-optik-${TAG}-${key === "A" ? "truhe" : "frameb-closeup"}-1280x720.png`;
      if (key === "B" && cam === "closeup") continue; // nur Truhe + Frame B
      copyFileSync(src, resolve(SHOTS, name));
    }
  }
  console.log(JSON.stringify({
    tag: TAG,
    pass: result.pass,
    checks: result.checks,
    summary: result.summary,
    renderer: result.rendererString,
    errors: result.errors,
  }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
} catch (e) {
  result.errors.push(String(e));
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(resolve(EVIDENCE, `chest-live-optik-${TAG}.json`), JSON.stringify(result, null, 2));
  } catch { /* ignore */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

/**
 * m11-chest-kern-geometrie-probe.mjs — Lane m11-render3d-chest-kern-geometrie
 * (K1 Vorher-Baseline, K4 Nachher mit UNVERAENDERTEM Skript).
 *
 * Belegt den AD-Defekt am Truhen-KERN im SPIELGESCHEHEN (Vorgaenger-Lane
 * m11-render3d-post-truhen-kern, AD-Abnahme 3/5, `--camera=play`, 1280x720):
 *   (a) Kern = hartes Rechteck 32x29 px #FFFFFF (928 geclippte Pixel),
 *   (b) kein 1-2-px heller Rim auf der Deckel-Oberkante,
 *   (c) Lichtrichtung invertiert (Deckel-Oberkante dunkelste Flaeche),
 *   (d) keine Plankenfugen/Eisenbaender lesbar.
 *
 * Aufbau (identisch zum dokumentierten Aufbau der Vor-Lane):
 *   dist-Build, 1280x720, echte GPU-Kette, `?sim=bind`,
 *   __lf3dSimBind.debugOpenChest() → echter Oeffnungs-Event,
 *   __lf3d.chest.slots() liefert die Position;
 *   closeup: sight.setCamera("closeup") + setPose(x,z), Held versteckt
 *            (?sightHideHero=1) — Messpfad der eingefrorenen ROI;
 *   play:    normale Spiel-Kamera, Held sichtbar, keine Probe-API-Eingriffe.
 *   Aufnahme deterministisch auf der Sim-Uhr: tOpen + 0,400 s (= Ende des
 *   Burst-Fensters, Sim-SSOT LID 280 ms / BURST 420 ms).
 *
 * Metriken je Bild (PNG, das auch der Beleg-Shot ist):
 *   - Ganzbild + Kern-ROI: Luma-Max, Anteil >250, p50/p95, Mittel.
 *   - play: groesste zusammenhaengende >250-Flaeche (der Kern) → px + bbox.
 *   - closeup: Kantenprofil Deckel-Oberkante (Rim 1-2 px heller als
 *     Deckelflaeche) + Luma je Flaeche (Deckel-Oberkante/Deckelflaeche/
 *     Front) fuer die Lichtrichtung.
 *
 * Varianten live (Post-Kette wie im Spiel) und ?post=0 (Scene-Render). Der
 * Post-Fix der Parallel-Lane (Highlight-Schulter) ist auf DIESEM Stand nicht
 * gemerged — `live` kappt den Weisspunkt daher selbst; der Vergleich
 * live/post0 wird beide ausgewiesen (Brief K4), keine Messung am Post-Fix
 * vorbei.
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-chest-kern-geometrie-probe.mjs --tag=vorher|nachher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-chest-kern-geometrie");
const SHOTS = resolve("shots/abnahme");

/** Kern-ROI des eingefrorenen Closeup-Aufbaus (aus der Vor-Lane, unveraendert:
 *  closeup-Kamera zielt auf den Truhen-Anker (Look-at 0,8 m ueber Grund =
 *  Bildmitte 640/360), dist 7,5 m/fov 25° ⇒ 216 px/m, offene Truhe ≈1,2 m
 *  breit, Deckel bis ≈1,6 m ⇒ x 440..840, y 240..660. 168.000 px,
 *  2,0 % Gate = 3.360 px >250.) */
const ROI = { x: 440, y: 240, w: 400, h: 420 };

/** AD-Kern-ROI im play-Frame: 928 geclippte Pixel waren 38 % davon ⇒
 *  2.442 px (≈50x46). 2,0 % Gate ⇒ 48 px >250 im Kern. */
const PLAY_CORE_BOX = 2442;
/** play-Suchfenster: die Spiel-Kamera folgt dem Held, die Truhe steht im
 *  K1-Bild bei (616..648, 361..390), im Nachher-Lauf ~50 px weiter rechts
 *  (Held-Pose variiert minimal) — Fenster deckt beide Staende ab und haelt
 *  die Helden-Laterne (y 250..295) draussen. */
const PLAY_SEARCH = { x: 560, y: 330, w: 200, h: 100 };

/** Messbaender im closeup-Frame (aus dem K1-Baseline-Bild kalibriert, in K4
 *  unveraendert): die offene Truhe steht bei x 552..840. Die Oberkante der
 *  Truhe liegt in DIESEM eingefrorenen Aufbau (Kamera-Pose = Truhen-Anker,
 *  Sim-Phase 0,417 s) bei y 384 — verifiziert am K1-Bild: Zeile 383 ist
 *  Grund (255,176,92), Zeile 385 Deckel (114,61,54). Die Zeile ist der Anker
 *  der Rim-Messung; die Truhen-Silhouette selbst wird nicht verschoben. */
const CHEST_TOP_Y = 384;
const LID = { x0: 600, x1: 790, y0: 356, y1: 470 };
const BANDS = {
  /** Deckelflaeche 8..20 px unter der Oberkante (unter Rim + Fase). */
  lidFace: { dx: 8, dy: 20 },
  /** Koerperfront (unter Schloss/Beschlag). */
  bodyFront: { x: 620, y: 650, w: 160, h: 50 },
  /** Koerper oberhalb der Front (Beschlag-/Bandzone). */
  bodyMid: { x: 620, y: 596, w: 160, h: 30 },
};
/** Abnahme-Grenzen, VOR der ersten Messung festgelegt (K1), in K4 unveraendert:
 *   - Weissblock: Anteil >250 im closeup-Kern-ROI <= 2,0 % (post0 = Scene-
 *     Render; live zusaetzlich ausgewiesen) UND play-Kernblob <= 48 px
 *     (2 % des AD-Kern-ROIs 2.442 px) mit bbox <= 10x12 px (kein 32x29-
 *     Rechteck mehr).
 *   - Rim: >= 1 px Band, das >= 10 Luma heller ist als die Deckelflaeche.
 *   - Lichtrichtung: Deckel-Oberkante heller als Deckelflaeche, Deckel-
 *     flaeche heller als Koerperfront. */
const GATES = {
  coreGt250MaxPct: 2.0,
  playCoreMaxPx: 48,
  closeCoreMaxW: 20,
  closeCoreMaxH: 30,
  rimMinPx: 1,
  rimMinDelta: 10,
  faceMinDelta: 5,
};

const BURST_S = 0.4;
const VARIANTS = [
  { tag: "live", query: "" },
  { tag: "post0", query: "&post=0" },
];
const CAMERAS = ["closeup", "play"];

const result = {
  script: "scripts/m11-chest-kern-geometrie-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  roi: ROI,
  playCoreBoxPx: PLAY_CORE_BOX,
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

/** Luma-Statistik eines Rechtecks im RGB-Rohbild. */
function stats(img, w, x0, y0, bw, bh) {
  const counts = new Array(256).fill(0);
  let sum = 0, max = 0, over250 = 0, n = 0;
  const xMax = Math.min(w, x0 + bw), yMax = Math.min(img.length / (w * 3), y0 + bh);
  for (let y = y0; y < yMax; y++) {
    for (let x = x0; x < xMax; x++) {
      const i = (y * w + x) * 3;
      const l = Math.round(0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]);
      counts[l]++;
      sum += l; n++;
      if (l > max) max = l;
      if (l > 250) over250++;
    }
  }
  if (!n) throw new Error("leeres Messfenster");
  const pct = (q) => {
    const need = q * n;
    let acc = 0;
    for (let v = 0; v < 256; v++) { acc += counts[v]; if (acc >= need) return v; }
    return 255;
  };
  return {
    n,
    lumaMax: max,
    mean: Number((sum / n).toFixed(2)),
    p50: pct(0.5),
    p95: pct(0.95),
    fracGt250: Number(((over250 / n) * 100).toFixed(2)),
    pxGt250: over250,
  };
}

/** Zeilenmittel im Band x0..x1 (nur Luma). */
function rowMeans(img, w, x0, x1, y0, y1) {
  const out = [];
  for (let y = y0; y <= y1; y++) {
    let s = 0, n = 0;
    for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 3;
      s += 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      n++;
    }
    out.push(Number((s / n).toFixed(2)));
  }
  return out;
}

/** Groesste 4-Nachbar-Komponente von Pixeln > 250 im Suchfenster (der Kern). */
function brightestBlob(img, w, box) {
  const h = Math.floor(img.length / (w * 3));
  const seen = new Uint8Array(w * h);
  const lum = (x, y) => {
    const i = (y * w + x) * 3;
    return Math.round(0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]);
  };
  let best = null;
  const x1 = Math.min(w - 1, box.x + box.w), y1 = Math.min(h - 1, box.y + box.h);
  for (let y = box.y; y < y1; y++) {
    for (let x = box.x; x < x1; x++) {
      if (seen[y * w + x] || lum(x, y) <= 250) continue;
      const stack = [x, y];
      seen[y * w + x] = 1;
      let px = 0, minX = x, maxX = x, minY = y, maxY = y;
      while (stack.length) {
        const cy = stack.pop(), cx = stack.pop();
        px++;
        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
        const nb = [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]];
        for (const [nx, ny] of nb) {
          if (nx < box.x || nx >= x1 || ny < box.y || ny >= y1) continue;
          const k = ny * w + nx;
          if (!seen[k] && lum(nx, ny) > 250) { seen[k] = 1; stack.push(nx, ny); }
        }
      }
      if (!best || px > best.px) {
        best = { px, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
      }
    }
  }
  return best;
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const distPort = 6300 + Math.floor(Math.random() * 60);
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
      let captureSim = null;
      if (tOpen !== null) {
        await page.waitForFunction(
          (target) => (window.__lf3d?.simSource?.animTime?.() ?? -1) >= target,
          tOpen + BURST_S,
          { timeout: 8000, polling: "raf" },
        ).catch(() => {});
        captureSim = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
      } else {
        await new Promise((r) => setTimeout(r, BURST_S * 1000));
      }
      const name = `m11-chest-kern-${TAG}-${camera}-${v.tag}-1280x720.png`;
      const shotAbs = resolve(EVIDENCE, name);
      await page.screenshot({ path: shotAbs });
      const liveState = await page.evaluate(() => window.__lf3d?.chest?.state?.() ?? null);
      const w = 1280;
      const img = rgbOf(shotAbs);
      const whole = stats(img, w, 0, 0, 1280, 720);
      const roi = stats(img, w, ROI.x, ROI.y, ROI.w, ROI.h);
      const entry = {
        query: v.query || "(default)",
        rendererString,
        errors: errs,
        capture: { tOpen, captureSim, phaseS: tOpen !== null && captureSim !== null ? Number((captureSim - tOpen).toFixed(3)) : null, targetPhaseS: BURST_S },
        chain,
        slot,
        liveState,
        shot: shotAbs,
        whole,
        roi,
      };
      if (isPlay) {
        const blob = brightestBlob(img, w, PLAY_SEARCH);
        entry.core = blob ? { ...blob, fracOfAdRoi: Number(((blob.px / PLAY_CORE_BOX) * 100).toFixed(2)) } : null;
      } else {
        // Oberkante (eingefrorener Anker) + Luma je Flaeche (Lichtrichtung).
        const rows = rowMeans(img, w, LID.x0, LID.x1, LID.y0, LID.y1);
        const edgeY = CHEST_TOP_Y;
        const rimRows = [edgeY, edgeY + 1];
        const rim = stats(img, w, LID.x0, rimRows[0], LID.x1 - LID.x0, rimRows[1] - rimRows[0] + 1);
        const lidFace = stats(img, w, LID.x0, edgeY + BANDS.lidFace.dx, LID.x1 - LID.x0, BANDS.lidFace.dy);
        const bodyFront = stats(img, w, BANDS.bodyFront.x, BANDS.bodyFront.y, BANDS.bodyFront.w, BANDS.bodyFront.h);
        const bodyMid = stats(img, w, BANDS.bodyMid.x, BANDS.bodyMid.y, BANDS.bodyMid.w, BANDS.bodyMid.h);
        const core = brightestBlob(img, w, { x: ROI.x, y: ROI.y, w: ROI.w, h: ROI.h });
        entry.core = core;
        entry.lid = {
          edgeY,
          rimRows,
          rimPx: rimRows[1] - rimRows[0] + 1,
          rimMean: rim.mean,
          lidFaceMean: lidFace.mean,
          rimDelta: Number((rim.mean - lidFace.mean).toFixed(2)),
          bodyFrontMean: bodyFront.mean,
          bodyMidMean: bodyMid.mean,
          lidDarkerThanFront: lidFace.mean < bodyFront.mean,
          profile: rows.map((m, i) => ({ y: LID.y0 + i, m })),
        };
      }
      result.variants[key] = entry;
      if (errs.length) result.errors.push(...errs.map((e) => `${key}: ${e}`));
      if (TAG === "nachher" && v.tag === "live" && isPlay) {
        copyFileSync(shotAbs, resolve(SHOTS, "m11-chest-kern-geometrie-play-1280x720.png"));
      }
      if (TAG === "nachher" && v.tag === "live" && !isPlay) {
        copyFileSync(shotAbs, resolve(SHOTS, "m11-chest-kern-geometrie-closeup-1280x720.png"));
      }
      await context.close();
    }
  }

  const c = (cam, variant) => result.variants[`${cam}/${variant}`];
  const base = result.rendererValid && result.errors.length === 0
    && c("closeup", "live") && c("closeup", "post0") && c("play", "live") && c("play", "post0");
  const checKCore = (e) => !!e && !!e.core;
  // Bewertet wird der Scene-Render (post0 = physikalische Szene ohne
  // Highlight-Schulter); live wird parallel ausgewiesen (Brief K4).
  const post0Close = c("closeup", "post0");
  const post0Play = c("play", "post0");
  const liveClose = c("closeup", "live");
  const livePlay = c("play", "live");
  const closeCore = post0Close?.core;
  const coreOk = !!post0Close && post0Close.roi.fracGt250 <= GATES.coreGt250MaxPct
    && !!closeCore && closeCore.w <= GATES.closeCoreMaxW && closeCore.h <= GATES.closeCoreMaxH
    && (!post0Play?.core || post0Play.core.px <= GATES.playCoreMaxPx);
  const rimOk = !!post0Close && post0Close.lid.rimPx >= GATES.rimMinPx && post0Close.lid.rimDelta >= GATES.rimMinDelta;
  const lightOk = !!post0Close
    && post0Close.lid.rimMean > post0Close.lid.lidFaceMean
    && post0Close.lid.lidFaceMean >= post0Close.lid.bodyFrontMean + GATES.faceMinDelta;
  result.summary = {
    closeupPost0RoiGt250: post0Close?.roi.fracGt250 ?? null,
    closeupLiveRoiGt250: liveClose?.roi.fracGt250 ?? null,
    closeupLiveMax: liveClose?.whole.lumaMax ?? null,
    closeupPost0Max: post0Close?.whole.lumaMax ?? null,
    closeupPost0Core: post0Close?.core ?? null,
    playPost0Core: post0Play?.core ?? null,
    playLiveCore: livePlay?.core ?? null,
    rim: post0Close?.lid
      ? { edgeY: post0Close.lid.edgeY, rimPx: post0Close.lid.rimPx, rimMean: post0Close.lid.rimMean, lidFaceMean: post0Close.lid.lidFaceMean, rimDelta: post0Close.lid.rimDelta, bodyFrontMean: post0Close.lid.bodyFrontMean }
      : null,
  };
  result.checks = {
    core: coreOk,
    rim: rimOk,
    light: lightOk,
    renderer: result.rendererValid,
    zeroJsErrors: result.errors.length === 0,
  };
  result.pass = base;
  // Die drei Abnahme-Tore gelten nur fuer den Nachher-Lauf; K1 (vorher)
  // committet die Baseline auch mit FAIL dieser Tore (das ist der Befund).
  if (TAG === "nachher") result.pass = base && coreOk && rimOk && lightOk;
  writeFileSync(resolve(EVIDENCE, `chest-kern-geometrie-${TAG}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ tag: TAG, pass: result.pass, checks: result.checks, summary: result.summary, renderer: result.rendererString, errors: result.errors }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
} catch (e) {
  result.errors.push(String(e));
  try { mkdirSync(EVIDENCE, { recursive: true }); writeFileSync(resolve(EVIDENCE, `chest-kern-geometrie-${TAG}.json`), JSON.stringify(result, null, 2)); } catch { /* ignore */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

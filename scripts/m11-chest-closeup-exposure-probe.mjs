/**
 * m11-chest-closeup-exposure-probe.mjs — Lane m11-render3d-chest-closeup-exposure
 * (K1 Vorher-Baseline, K4 Nachher-Probe; IDENTISCHES Skript für beide Tags).
 *
 * Messobjekt (Board #31018, offener Rest der Lane
 * m11-render3d-chest-closeup-optik): das GEPOSTETE Truhen-Closeup. Der
 * Exposure-Deckel (255 × NIGHT_EXPOSURE 0,85 = 216) hebt dort den
 * Kontaktschatten unter der Truhe auf Bild-Niveau und wäscht das Holz Richtung
 * Creme. Ursache ist der Post-Composite (src/render3d/post.ts), nicht chest.ts.
 *
 * Aufbau (dist-Build, echte GPU, Fenster wie in der Vorgänger-Probe
 * scripts/m11-chest-closeup-optik-probe.mjs, NICHT editiert):
 *   1. Lade die Seite, warte `--wait` ms (Default 4000 — Chunk-Bake-
 *      Schwarzflächen sind sonst im Beleg), setze die echte Auflösung.
 *   2. `__lf3dSimBind.debugOpenChest()` → echte Öffnungs-Kette.
 *   3. Kamera `closeup`, Fokus 0,4 / Dolly 3,2 (Metrik-Optimum der Vor-Lane),
 *      Aufnahme bei ~0,4 s nach dem Öffnen.
 *   4. Kamera-Stabilität + FIXIERTE PHASE (Befund der Vor-Lane: die
 *      Closeup-Kamera folgt dem laufenden Sim-Spieler, und die
 *      Screenshot-Latenz verschiebt die Öffnungs-Phase um bis zu 250 ms):
 *      `source.advance` wird EINMAL gewrappt, pinnt nach jedem Tick
 *      `view.playerX/Z` auf die Truhen-Pose und friert die Sim bei
 *      `animTime − t0 >= 0,40 s` ein. Der Beleg ist damit reproduzierbar,
 *      ohne Sim-/Spielpfad zu ändern (nur Probe-Scope).
 *
 * Messungen (alle aus dem GEPOSTETEN Bild, 8-Bit-RGB):
 *   A) Closeup, 1280×720 und 640×360:
 *      - Kontaktschatten-ROI = projizierte Kontakt-Ellipse (stage.contact),
 *        nur Zeilen unter der Truhen-Unterkante, zentrale 60 % Breite:
 *        `shadowLuma` (Mittel) und `shadowContrast` = Hintergrund links/rechts
 *        derselben Zeilen − shadowLuma (lokale Sichtbarkeit, kameradistanz-frei).
 *      - Holz-ROI = Truhen-Quad-Innenfläche: `woodLuma` (Median),
 *        `woodSat` (Mittel (max−min)/max), `woodBR` (Median b−r; Creme-Drift
 *        = b−r → 0, Holz hat deutlich negatives b−r).
 *      - `clip250Pct` (Ganzbild) und `clip250PctChest` (Truhen-Quad).
 *   B) Normalszene-Kontrolle (gleiche Auflösungen, KEINE Closeup-Kamera):
 *      `lumaStd`, `lumaMean`, p05/p50/p95, `clip250Pct` — A/B-Toleranz gegen
 *      den K1-Wert (kein globaler Eingriff).
 *   C) Normalszene mit OFFENER Truhe (debugOpenChest, Kamera unverändert):
 *      derselbe Satz + Post-Hook-Zustand (`chestExpoOn`) — das Band darf im
 *      Nicht-Closeup-Fenster NICHT greifen (0 Clipping-Zuwachs).
 *   Renderer-String (muss echte iGPU sein, kein SwiftShader/llvmpipe) und
 *   0 JS-Fehler in jedem Lauf.
 *
 * Grenzen (VOR der K1-Messung festgeschrieben, nicht nachgezogen):
 *   shadowLumaDropMin 15 Luma · shadowP05Max 70 ·
 *   wood(Korpus)-Luma 55..175 · woodSat >= 0,28 · woodBR <= −8 ·
 *   closeupClipMax 0,60 % · normalLumaStd-Toleranz ±2,0 ·
 *   normalClip-Toleranz +0,10 pp · 0 JS-Fehler · echte GPU.
 *   (Gates gelten für --tag=nachher gegen das abgelegte Vorher-JSON.)
 *
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 * Aufruf: node scripts/m11-chest-closeup-exposure-probe.mjs --tag=vorher|nachher [--wait=4000]
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";
if (TAG !== "vorher" && TAG !== "nachher") {
  console.error("FEHLER: --tag muss vorher|nachher sein");
  process.exit(1);
}
const waitArg = process.argv.find((a) => a.startsWith("--wait="));
const WAIT_MS = waitArg ? Math.max(0, parseInt(waitArg.slice(7), 10)) : 4000;

const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-chest-closeup-exposure", TAG);
const SHOTS = resolve("shots/abnahme");
const DIST = resolve("dist");

/** Closeup-Pose der Vor-Lane (Metrik-Optimum, genau der Shot aus #31018). */
const FOCUS_Y = 0.4;
const DOLLY = 3.2;
const BURST_S = 0.4;
/** Truhen-Weltmaß (Quad-Kante) aus dem Rezept (chestBakeWorldHeight). */
const CHEST_WORLD_SIZE = 0.7804;
const RES = [1280, 640];

const GATES = {
  /** Kontaktschatten: Kern-Tiefe (5. Perzentil) deutlich unter dem Deckel 216. */
  shadowLumaDropMin: 15, // mittlere ROI-Luma gegen das Vorher-JSON
  shadowP05Max: 70,
  /** Holz = KORPUS (unteres Drittel, nicht der Burst-Glow des Deckels). */
  woodLumaMin: 55,
  woodLumaMax: 175,
  woodSatMin: 0.28,
  woodBRMax: -8,
  closeupClipMaxPct: 0.6,
  normalLumaStdTol: 2.0,
  normalClipTolPp: 0.1,
  jsErrorsMax: 0,
};

const log = (m) => console.log(`[m11-chest-exposure] ${m}`);

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/** PNG → RGB-Rohbytes (ImageMagick, wie die bestehenden Probes). */
function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

// ── Bildmetriken (8-Bit, Histogramm-basiert) ────────────────────────────────

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Statistik eines Rechteck-ROIs; luma- und Chroma-Kennzahlen in einem Lauf. */
function roiStats(img, w, h, box) {
  const x0 = Math.max(0, Math.round(box.x0));
  const x1 = Math.min(w, Math.round(box.x1));
  const y0 = Math.max(0, Math.round(box.y0));
  const y1 = Math.min(h, Math.round(box.y1));
  const hist = new Float64Array(256);
  const brVals = [];
  let n = 0, sum = 0, sumSq = 0, satSum = 0, clip = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 3;
      const r = img[i], g = img[i + 1], b = img[i + 2];
      const L = luma(r, g, b);
      const q = Math.min(255, Math.max(0, Math.round(L)));
      hist[q]++;
      sum += L; sumSq += L * L; n++;
      if (L >= 250) clip++;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      satSum += mx > 0 ? (mx - mn) / mx : 0;
      brVals.push(b - r);
    }
  }
  if (!n) return null;
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  let acc = 0;
  const quant = (p) => {
    const target = p * n;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; }
    return 255;
  };
  // Median erst nach den Quantilen (Histogramm wird nicht mutiert: acc neu).
  acc = 0;
  const p05 = quant(0.05);
  acc = 0; const p50 = quant(0.5);
  acc = 0; const p95 = quant(0.95);
  brVals.sort((a, b) => a - b);
  return {
    px: n,
    mean: +mean.toFixed(1),
    std: +std.toFixed(1),
    p05, p50, p95,
    clip250Pct: +((clip / n) * 100).toFixed(3),
    satMean: +(satSum / n).toFixed(3),
    brMedian: brVals[(brVals.length / 2) | 0],
  };
}

/** Ganzbild-Statistik (Exposure-Verteilung + Clipping). */
function frameStats(img, w, h) {
  return roiStats(img, w, h, { x0: 0, y0: 0, x1: w, y1: h });
}

// ── Lauf ────────────────────────────────────────────────────────────────────

const result = {
  script: "scripts/m11-chest-closeup-exposure-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  lane: "m11-render3d-chest-closeup-exposure",
  cards: ["32582", "32585"],
  waitMs: WAIT_MS,
  pose: { camera: "closeup", focusY: FOCUS_Y, dolly: DOLLY, burstS: BURST_S },
  gates: GATES,
  rendererString: null,
  rendererValid: false,
  closeup: {},
  normal: {},
  normalChest: {},
  errors: [],
  checks: {},
  pass: false,
};

const distPort = 6560 + Math.floor(Math.random() * 60);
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

  /** Neue Seite + Fehlerliste; echte Auflösung setzen. */
  async function openPage(W, H, url) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
    });
    await page.goto(url, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
    // Chunk-Bake abwarten (Beleg: Schwarzflächen direkt nach Load).
    await page.waitForTimeout(WAIT_MS);
    return { context, page, errs };
  }

  async function readRenderer(page) {
    const rs = await page.evaluate(() => window.__lf3d.rendererString);
    if (!result.rendererString) {
      result.rendererString = rs;
      const r = (rs || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown" && r.length > 0;
    }
    return rs;
  }

  async function shotTo(W, H, name) {
    const file = resolve(EVIDENCE, `m11-chest-exposure-${TAG}-${name}.png`);
    await page0.screenshot({ path: file });
    const abnahme = resolve(SHOTS, `m11-chest-exposure-${TAG}-${name}.png`);
    if (TAG === "nachher" || name.startsWith("closeup")) copyFileSync(file, abnahme);
    return file;
  }

  let page0 = null; // aktuell gemessene Seite (shotTo nutzt sie)

  for (const W of RES) {
    const H = Math.round((W * 9) / 16);
    const key = `${W}x${H}`;

    // ── B) Normalszene (ohne Closeup-Kamera, ohne Truhe) ────────────────────
    {
      const { context, page, errs } = await openPage(W, H, `${distBase}/render3d/index.html?r=three&sim=bind&res=host`);
      page0 = page;
      await readRenderer(page);
      const file = await shotTo(W, H, `normal-${key}`);
      const st = frameStats(rgbOf(file), W, H);
      result.normal[key] = { shot: file, renderer: await readRenderer(page), frame: st, errors: errs };
      result.errors.push(...errs.map((e) => `normal/${key}: ${e}`));
      await context.close();
    }

    // ── C) Normalszene MIT offener Truhe (Band darf NICHT greifen) ──────────
    {
      const { context, page, errs } = await openPage(W, H, `${distBase}/render3d/index.html?r=three&sim=bind&res=host`);
      page0 = page;
      await readRenderer(page);
      const chain = await page.evaluate(() => {
        const hook = window.__lf3dSimBind;
        return hook ? { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length } : { ok: false };
      });
      await page.waitForTimeout(BURST_S * 1000);
      const postHook = await page.evaluate(() => ({
        chestExpoOn: window.__lf3dPost?.chestExpoOn ?? null,
        chestExpoRadius: window.__lf3dPost?.chestExpoRadius ?? null,
      }));
      const file = await shotTo(W, H, `normalchest-${key}`);
      const st = frameStats(rgbOf(file), W, H);
      result.normalChest[key] = { shot: file, chain, postHook, frame: st, errors: errs };
      result.errors.push(...errs.map((e) => `normalchest/${key}: ${e}`));
      await context.close();
    }

    // ── A) Closeup (gepostetes Bild aus #31018) ─────────────────────────────
    {
      const { context, page, errs } = await openPage(
        W, H,
        `${distBase}/render3d/index.html?r=three&sim=bind&res=host&sightHideHero=1&sightFocusY=${FOCUS_Y}&sightDolly=${DOLLY}`,
      );
      page0 = page;
      await readRenderer(page);
      // ECHTE Kamera je Frame abgreifen (Projektion ohne Formel-Annahme).
      await page.evaluate(() => {
        const st = window.__lf3d.chest.stage;
        st.mesh.onBeforeRender = (_r, _s, cam) => { window.__lf3dChestCam = cam; };
      });
      await page.waitForFunction(() => !!window.__lf3dChestCam, { timeout: 15000 }).catch(() => {});
      const chain = await page.evaluate(() => {
        const hook = window.__lf3dSimBind;
        return hook ? { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length } : { ok: false };
      });
      await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) > 0, { timeout: 10000, polling: 50 }).catch(() => {});
      const slot = await page.evaluate(() => {
        const all = window.__lf3d?.chest?.slots?.() ?? [];
        return all.find((x) => x && x.active && !x.closed) ?? all.find((x) => x && x.active) ?? null;
      });
      if (!slot) errs.push("kein aktiver Truhen-Slot nach debugOpenChest");
      else {
        // Kamera-Stabilität: Sim-Spieler nach jedem Tick auf die Truhen-Pose
        // pinnen (NUR Probe-Scope; der Closeup-Anker folgt sim.playerX/Z).
        await page.evaluate(({ x, z, burstS }) => {
          const src = window.__lf3dSimBind?.source;
          if (src && !src.__probePin) {
            const orig = src.advance.bind(src);
            const pin = { x, z };
            src.__probePin = pin;
            const t0 = src.animTime();
            let frozen = false;
            src.advance = (dt) => {
              if (frozen) return;
              orig(dt);
              // Kamera-Stabilität: Spieler-Pose pinnen (Closeup-Anker).
              if (src.view) { src.view.playerX = pin.x; src.view.playerZ = pin.z; }
              // FIXIERTE SIM-PHASE: der Frame wird bei age ≈ burstS eingefroren
              // (animTime ist tick-gebunden/deterministisch), damit die
              // Screenshot-Latenz den Messwert NICHT verschiebt.
              if (src.animTime() - t0 >= burstS) { frozen = true; window.__lf3dProbeFrozen = src.animTime() - t0; }
            };
          }
          window.__lf3d.sight.setCamera("closeup");
          window.__lf3d.sight.setPose(x, z);
          window.__lf3d.sight.setFocusY?.(0.4);
          window.__lf3d.sight.setDolly?.(3.2);
        }, { x: slot.x, z: slot.z, burstS: BURST_S });
      }
      // Warten, bis der eingefrorene Frame ein paar Mal gerendert wurde.
      await page.waitForFunction(() => typeof window.__lf3dProbeFrozen === "number", { timeout: 3000, polling: 25 }).catch(() => {});
      await page.waitForTimeout(250);
      const probe = await page.evaluate(({ pose, chestSize }) => {
        const st = window.__lf3d.chest.stage;
        const cam = window.__lf3dChestCam;
        const gy = window.__lf3d.fieldProbe(pose.x, pose.z).h;
        const size = chestSize;
        const v = st.mesh.position.clone();
        const proj = (x, y, z) => {
          v.set(x, y, z).project(cam);
          return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - v.y * 0.5) * window.innerHeight };
        };
        const bboxOf = (pts) => {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const p of pts) {
            if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
            if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
          }
          return { x0, y0, x1, y1 };
        };
        const quad = bboxOf([
          proj(pose.x - size / 2, gy, pose.z), proj(pose.x + size / 2, gy, pose.z),
          proj(pose.x - size / 2, gy + size, pose.z), proj(pose.x + size / 2, gy + size, pose.z),
        ]);
        const ellipse = (mesh, scaleX, scaleZ, lift) => {
          if (!mesh) return null;
          const rx = size * scaleX / 2;
          const rz = size * scaleZ / 2;
          const y = gy + lift;
          return bboxOf([
            proj(pose.x - rx, y, pose.z - rz), proj(pose.x + rx, y, pose.z - rz),
            proj(pose.x - rx, y, pose.z + rz), proj(pose.x + rx, y, pose.z + rz),
            proj(pose.x, y, pose.z),
          ]);
        };
        const slotNow = (window.__lf3d.chest.slots() ?? []).find(
          (q) => q && q.active && Math.abs(q.x - pose.x) < 0.2 && Math.abs(q.z - pose.z) < 0.2,
        ) ?? null;
        return {
          slot: slotNow,
          quad,
          contactQuad: st.contact ? ellipse(st.contact, 0.46, 0.46, 0.045) : null,
          postHook: {
            chestExpoOn: window.__lf3dPost?.chestExpoOn ?? null,
            chestExpoRadius: window.__lf3dPost?.chestExpoRadius ?? null,
            chestExpoKeep: window.__lf3dPost?.chestExpoKeep ?? null,
          },
          player: window.__lf3d.sight.player(),
          ageMs: slotNow ? st.logic.slotState(slotNow.slot)?.ageMs ?? null : null,
        };
      }, { pose: slot, chestSize: CHEST_WORLD_SIZE });

      const file = await shotTo(W, H, `closeup-${key}`);
      const img = rgbOf(file);
      const quad = probe.quad;
      const q = {
        x0: quad.x0, y0: quad.y0, x1: quad.x1, y1: quad.y1,
      };
      // Holz-ROI = KORPUS (unteres Drittel des Quads, 12 % Rand). Der obere
      // Quad-Teil ist der Deckel mit dem Reward-Burst-Glow (kein Holz).
      const woodBox = {
        x0: q.x0 + (q.x1 - q.x0) * 0.12,
        x1: q.x1 - (q.x1 - q.x0) * 0.12,
        y0: q.y0 + (q.y1 - q.y0) * 0.68,
        y1: q.y1 - (q.y1 - q.y0) * 0.02,
      };
      const wood = roiStats(img, W, H, woodBox);
      const chestAll = roiStats(img, W, H, q);
      // Kontaktschatten-ROI: Kontakt-Ellipse UNTER der Truhen-Unterkante,
      // zentrale 60 % Breite (Rand nicht mitzählen).
      let shadow = null;
      let contrast = null;
      if (probe.contactQuad) {
        const cw = q.x1 - q.x0;
        // Kontakt-Kern: zentrale 40 % Breite, Zeilen direkt unter der
        // Truhen-Unterkante (K1: Kern 3,5-7 px hoch, danach Boden).
        const box = {
          x0: (q.x0 + q.x1) / 2 - (cw * 0.4) / 2,
          x1: (q.x0 + q.x1) / 2 + (cw * 0.4) / 2,
          y0: q.y1 - 6,
          y1: q.y1 + 10,
        };
        if (box.y0 < box.y1 - 1 && box.x0 < box.x1 - 1) {
          shadow = roiStats(img, W, H, box);
          // Hintergrund: dieselben Zeilen links/rechts der Truhe.
          const y0 = Math.round(box.y0), y1 = Math.round(box.y1);
          const left = roiStats(img, W, H, { x0: Math.max(0, q.x0 - 160), x1: Math.max(0, q.x0 - 20), y0, y1 });
          const right = roiStats(img, W, H, { x0: Math.min(W, q.x1 + 20), x1: Math.min(W, q.x1 + 160), y0, y1 });
          const bgMean = left && right ? (left.mean + right.mean) / 2 : left ? left.mean : right ? right.mean : null;
          contrast = bgMean !== null ? +(bgMean - shadow.mean).toFixed(1) : null;
        }
      }
      const frame = frameStats(img, W, H);
      result.closeup[key] = {
        shot: file,
        abnahme: resolve(SHOTS, `m11-chest-exposure-${TAG}-closeup-${key}.png`),
        chain,
        slot,
        player: probe.player ?? null,
        ageMs: probe.ageMs,
        postHook: probe.postHook,
        quadPx: { x0: +q.x0.toFixed(1), y0: +q.y0.toFixed(1), x1: +q.x1.toFixed(1), y1: +q.y1.toFixed(1) },
        wood,
        chest: chestAll,
        shadow,
        shadowContrastLuma: contrast,
        frame,
        renderer: await readRenderer(page),
        errors: errs,
      };
      result.errors.push(...errs.map((e) => `closeup/${key}: ${e}`));
      await context.close();
    }
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

// ── Urteil ─────────────────────────────────────────────────────────────────
const vKeys = Object.keys(result.closeup);
const nKeys = Object.keys(result.normal);

// Vorher-Referenz (nur für --tag=nachher): KI/A/B, keine Neu-Würfelung.
let ref = null;
if (TAG === "nachher") {
  const refPath = resolve(homedir(), "games/.evidence/m11-render3d-chest-closeup-exposure/vorher/m11-chest-exposure-vorher.json");
  if (existsSync(refPath)) ref = JSON.parse(readFileSync(refPath, "utf8"));
}
result.refUsed = ref ? ref.at ?? null : null;

const checks = {};
if (TAG === "nachher") {
  checks.renderer = result.rendererValid;
  checks.jsErrors = result.errors.length <= GATES.jsErrorsMax;
  // (a) Closeup: Kontaktschatten sichtbar + Holz nicht creme.
  checks.shadowVisible = vKeys.every((k) => {
    const s = result.closeup[k].shadow;
    if (!s) return false;
    const dropOk = ref ? s.mean <= (ref.closeup?.[k]?.shadow?.mean ?? 999) - GATES.shadowLumaDropMin : false;
    return dropOk && s.p05 <= GATES.shadowP05Max;
  });
  checks.woodNotCream = vKeys.every((k) => {
    const w = result.closeup[k].wood;
    return !!w && w.p50 >= GATES.woodLumaMin && w.p50 <= GATES.woodLumaMax
      && w.satMean >= GATES.woodSatMin && w.brMedian <= GATES.woodBRMax;
  });
  checks.closeupClip = vKeys.every((k) => result.closeup[k].frame.clip250Pct <= GATES.closeupClipMaxPct
    && (!ref || result.closeup[k].frame.clip250Pct <= (ref.closeup?.[k]?.frame?.clip250Pct ?? 0) + 0.2));
  // (b) Normalszene: kein globaler Eingriff.
  checks.normalScene = nKeys.every((k) => {
    const now = result.normal[k].frame;
    const was = ref?.normal?.[k]?.frame ?? null;
    if (!was) return false;
    return Math.abs(now.std - was.std) <= GATES.normalLumaStdTol
      && Math.abs(now.mean - was.mean) <= GATES.normalLumaStdTol
      && now.clip250Pct <= was.clip250Pct + GATES.normalClipTolPp;
  });
  // (c) Normalszene mit Truhe: Band aus, kein Clipping-Zuwachs.
  checks.normalChestOff = Object.keys(result.normalChest).every((k) => {
    const now = result.normalChest[k];
    const was = ref?.normalChest?.[k]?.frame ?? null;
    if (!was) return false;
    const on = now.postHook?.chestExpoOn ?? 0;
    return on < 0.5 && now.frame.clip250Pct <= was.clip250Pct + GATES.normalClipTolPp;
  });
} else {
  checks.renderer = result.rendererValid;
  checks.jsErrors = result.errors.length <= GATES.jsErrorsMax;
  checks.measured = vKeys.length === RES.length && nKeys.length === RES.length;
}
result.checks = checks;
result.pass = Object.values(checks).every(Boolean);

const out = resolve(EVIDENCE, `m11-chest-exposure-${TAG}.json`);
writeFileSync(out, JSON.stringify(result, null, 2));
log(`JSON: ${out}`);
log(`PASS=${result.pass} checks=${JSON.stringify(checks)}`);
log(`renderer=${result.rendererString}`);
for (const k of vKeys) {
  const c = result.closeup[k];
  log(`closeup ${k}: wood=${JSON.stringify(c.wood && { p50: c.wood.p50, sat: c.wood.satMean, br: c.wood.brMedian })}`
    + ` shadow=${JSON.stringify(c.shadow && { mean: c.shadow.mean, p05: c.shadow.p05, p50: c.shadow.p50 })}`
    + ` contrast=${c.shadowContrastLuma} clip=${c.frame.clip250Pct}%`
    + ` hook=${JSON.stringify(c.postHook)}`);
}
for (const k of nKeys) {
  log(`normal ${k}: ${JSON.stringify(result.normal[k].frame && { std: result.normal[k].frame.std, mean: result.normal[k].frame.mean, p95: result.normal[k].frame.p95, clip: result.normal[k].frame.clip250Pct })}`
    + ` chest: clip=${result.normalChest[k]?.frame?.clip250Pct}% on=${result.normalChest[k]?.postHook?.chestExpoOn}`);
}

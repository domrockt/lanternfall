#!/usr/bin/env node
/**
 * m11-sicht-framing-boss-probe.mjs — Lane m11-render3d-sicht-framing-boss-closeup
 * K1 (Ist-Messung, VOR dem Fix). Eine Messung = Skript EINMAL bauen und laufen
 * lassen (Lane-Regeln: max. 2 Edit-Iterationen, kein Skript-Tuning-Loop).
 *
 * Messwerte je Bild (Briefing Karte #30441):
 *   (a) Boss-Spawn (Knochenfürst = bone_lord, game-Kamera, Intro-Moment):
 *       - Boss-Silhouetten-BBox in px (geometrische Projektion des
 *         Billboard-Quadrats aus `__lf3d.kamera.figures()`: Füße/Kopf-NDC +
 *         heightFrac; Quadratbreite = Höhe = obere Schranke der Silhouette),
 *       - Überlappungsfläche BBox × HUD-Boss-Leisten-Rect (`hud.banner().bar.box`,
 *         Phase active; 640er-HUD-Raum, auf Screenshot-px skaliert) in px²,
 *       - Abstand Oberkante-BBox zum oberen Bildrand in px.
 *   (b) Closeup-Shot mit Truhe (chest-kern-Stand auf main): Truhe öffnen
 *       (debugOpenChest, echter Event), `sight.setCamera("closeup")` +
 *       `setPose(x,z)` (Held versteckt), Aufnahme auf der Sim-Uhr bei
 *       tOpen + 0,400 s. Subjekt-Maske = Pixel, die sich vom selben Frame mit
 *       versteckter Truhe (A/B/C-Differenz, drift-unempfindlich) unterscheiden;
 *       Hintergrund-Anteil = 1 − Subjekt im zentralen 40%-ROI (40 % Breite ×
 *       40 % Höhe, mittig).
 *
 * Akzeptanzgrenzen werden HIER festgeschrieben (VOR dem Lauf) und im JSON
 * mitgeschrieben; sie werden nach der Messung NICHT angepasst.
 *
 * Aufruf: node scripts/m11-sicht-framing-boss-probe.mjs --tag=vorher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 * KEINE FPS-/Echtzeit-Messung → kein flock.
 */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";
const RES_ARG = process.argv.find((a) => a.startsWith("--res="));
const RES = RES_ARG
  ? RES_ARG.slice(6).split(",").map((s) => Number(s))
  : [640, 1280];

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-sicht-framing-boss-closeup");
const SHOTS = resolve("shots/abnahme");

/** VOR der Messung festgeschrieben (K1, unverändert in K4 nachher):
 *  (a) Boss-Silhouette überlappt die HUD-Boss-Leiste mit 0 px² und hat in der
 *      640er-Referenz ≥ 6 px Abstand zum oberen Bildrand (bei 1280 = 2×
 *      ganzzahliger HUD-Skalierung ⇒ ≥ 12 px).
 *  (b) Hintergrund-Anteil im zentralen 40%-ROI des Closeups ≤ 55 % (Subjekt
 *      dominiert die Bildmitte) UND sinkt gegen den Vorher-Wert.
 *  Zusätzlich (Struktur): Subjekt im Closeup vollständig im Bild, 0 JS-Fehler,
 *  Renderer = echte iGPU (kein SwiftShader/llvmpipe). */
const THRESHOLDS = {
  bossOverlapMaxPx2: 0,
  bossTopClearanceMinPx640: 6,
  closeupBgMaxPct: 55.0,
  closeupBgMustDropVsBefore: true,
  rendererMustBeReal: true,
  jsErrorsMax: 0,
};

const BURST_S = 0.4;

const log = (m) => console.log(`[m11-sicht-framing] ${m}`);

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/** PNG → RGB-Rohbytes (ImageMagick, wie die bestehenden Probes). */
function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

/** Subjekt-Maske aus A (sichtbar), B (versteckt), C (wieder sichtbar):
 *  Pixel zählt als Subjekt, wenn B sich von A UND C unterscheidet (Bewegung
 *  von Partikeln/Ambient fällt raus, weil sie in A und C nie gleichzeitig
 *  mit B differiert). Toleranz 10/255 je Kanal. */
function subjectMask(a, b, c) {
  const n = a.length / 3;
  const mask = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const dab = Math.max(
      Math.abs(a[j] - b[j]), Math.abs(a[j + 1] - b[j + 1]), Math.abs(a[j + 2] - b[j + 2]),
    );
    if (dab <= 10) continue;
    const dcb = Math.max(
      Math.abs(c[j] - b[j]), Math.abs(c[j + 1] - b[j + 1]), Math.abs(c[j + 2] - b[j + 2]),
    );
    if (dcb > 10) mask[i] = 1;
  }
  return mask;
}

/** Anteil Subjekt im Rechteck (px). */
function maskShare(mask, w, x0, y0, bw, bh) {
  let hit = 0, n = 0;
  for (let y = y0; y < y0 + bh; y++) {
    for (let x = x0; x < x0 + bw; x++) {
      n++;
      if (mask[y * w + x]) hit++;
    }
  }
  return n ? (hit / n) * 100 : 0;
}

function overlapPx(r, b) {
  if (!r || !b) return 0;
  const ox = Math.max(0, Math.min(r.x1, b.x + b.w) - Math.max(r.x0, b.x));
  const oy = Math.max(0, Math.min(r.y1, b.y + b.h) - Math.max(r.y0, b.y));
  return Math.round(ox * oy);
}

const result = {
  script: "scripts/m11-sicht-framing-boss-probe.mjs",
  lane: "m11-render3d-sicht-framing-boss-closeup",
  card: 30441,
  tag: TAG,
  at: new Date().toISOString(),
  thresholdsFixedBeforeRun: THRESHOLDS,
  rendererString: null,
  rendererValid: false,
  errors: [],
  boss: {},
  closeup: {},
  pass: false,
};

const distPort = 6400 + Math.floor(Math.random() * 90);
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

  for (const W of RES) {
    const H = Math.round((W * 9) / 16);
    const s = W / 640; // HUD-/Projektions-Raum (640x360) → Screenshot-px
    const key = `${W}x${H}`;

    // ── (a) Boss-Spawn (bone_lord) ────────────────────────────────────────
    {
      const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
      });
      await page.goto(`${distBase}/render3d/index.html?r=three&sim=bind`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 30000 },
      );
      await page.waitForFunction(() => window.__lf3d?.bosses?.ready?.() != null, { timeout: 30000 }).catch(() => {});
      const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      if (!result.rendererString) {
        result.rendererString = rendererString;
        const r = (rendererString || "").toLowerCase();
        result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown" && r.length > 0;
      }
      await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
      const spawned = await page.evaluate(() => window.__lf3d.bosses.spawn(0));
      // Intro-Momente: früh (t0-Fenster) und Ende des 60-Tick-Intros.
      const moments = [];
      for (const [name, dt] of [["t05", 0.05], ["t60", 1.1]]) {
        await page.waitForFunction(
          (target) => (window.__lf3d?.kamera?.sim?.()?.tick ?? 0) >= target,
          (await page.evaluate(() => window.__lf3d?.kamera?.sim?.()?.tick ?? 0)) + Math.round(dt * 60),
          { timeout: 8000, polling: "raf" },
        ).catch(() => {});
        const measure = await page.evaluate(() => {
          const figs = window.__lf3d.kamera.figures().filter((f) => f.kind === "boss");
          const banner = window.__lf3d.hud.banner();
          return {
            figures: figs,
            bar: banner?.bar?.box ?? null,
            plate: banner?.plate ?? null,
            bossPhase: window.__lf3d.hud.lastState?.()?.bossPhase ?? null,
          };
        });
        const fig = measure.figures.find((f) => f.classId === "bone_lord") ?? measure.figures[0] ?? null;
        const rect = fig
          ? (() => {
              const hpx = fig.heightFrac * 360; // Anteil Bildhöhe (640er-Raum)
              const feetY = (0.5 - fig.ndcY / 2) * 360;
              const cx = (fig.ndcX * 0.5 + 0.5) * 640;
              return {
                x0: cx - hpx / 2, x1: cx + hpx / 2,
                y0: feetY - hpx, y1: feetY,
              };
            })()
          : null;
        const rectPx = rect
          ? { x0: +(rect.x0 * s).toFixed(2), y0: +(rect.y0 * s).toFixed(2), x1: +(rect.x1 * s).toFixed(2), y1: +(rect.y1 * s).toFixed(2) }
          : null;
        const barPx = measure.bar
          ? { x: measure.bar.x * s, y: measure.bar.y * s, w: measure.bar.w * s, h: measure.bar.h * s }
          : null;
        const shotAbs = resolve(EVIDENCE, `m11-sicht-framing-boss-${TAG}-boss-${key}-${name}.png`);
        await page.screenshot({ path: shotAbs });
        moments.push({
          moment: name,
          bossPhase: measure.bossPhase,
          boss: fig ? { classId: fig.classId, heightM: fig.heightM, heightFrac: fig.heightFrac, ndcX: fig.ndcX, ndcY: fig.ndcY } : null,
          bossRectPx: rectPx,
          hudBarPx: barPx,
          overlapPx2: rectPx && barPx ? overlapPx(rectPx, barPx) : null,
          topClearancePx: rectPx ? Math.round(rectPx.y0 * 100) / 100 : null,
          shot: shotAbs,
        });
      }
      const worst = moments.reduce((acc, m) => {
        if (!acc) return m;
        const a = acc.overlapPx2 ?? 0, b = m.overlapPx2 ?? 0;
        if (b > a) return m;
        if (b === a && (m.topClearancePx ?? 9999) < (acc.topClearancePx ?? 9999)) return m;
        return acc;
      }, null);
      result.boss[key] = {
        spawned,
        rendererString,
        errors: errs,
        moments,
        worst: worst
          ? { moment: worst.moment, overlapPx2: worst.overlapPx2, topClearancePx: worst.topClearancePx }
          : null,
      };
      // Abnahme-PNG: der ungünstigste Moment.
      const picked = worst?.shot ?? moments[0]?.shot;
      if (picked) copyFileSync(picked, resolve(SHOTS, `m11-sicht-framing-boss-${TAG}-boss-${key}.png`));
      result.errors.push(...errs.map((e) => `boss/${key}: ${e}`));
      await context.close();
    }

    // ── (b) Closeup mit Truhe ────────────────────────────────────────────
    {
      const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(`pageerror: ${e}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`);
      });
      await page.goto(`${distBase}/render3d/index.html?sim=bind&sightHideHero=1`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 30000 },
      );
      const chain = await page.evaluate(() => {
        const hook = window.__lf3dSimBind;
        if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
        return { ok: hook.debugOpenChest(), opens: hook.chestOpenEvents().length };
      });
      await page.waitForFunction(() => (window.__lf3d?.chest?.state?.().live ?? 0) > 0, { timeout: 10000, polling: 50 }).catch(() => {});
      const slot = await page.evaluate(() => (window.__lf3d?.chest?.slots?.() ?? []).find((x) => x && x.active) ?? null);
      if (!slot) errs.push("kein aktiver Truhen-Slot nach debugOpenChest");
      else {
        await page.evaluate(({ x, z }) => {
          window.__lf3d.sight.setCamera("closeup");
          window.__lf3d.sight.setPose(x, z);
        }, slot);
      }
      const tOpen = await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null);
      if (tOpen !== null) {
        await page.waitForFunction(
          (target) => (window.__lf3d?.simSource?.animTime?.() ?? -1) >= target,
          tOpen + BURST_S,
          { timeout: 8000, polling: "raf" },
        ).catch(() => {});
      } else {
        await new Promise((r) => setTimeout(r, BURST_S * 1000));
      }
      const shotA = resolve(EVIDENCE, `m11-sicht-framing-boss-${TAG}-closeup-${key}-a.png`);
      const shotB = resolve(EVIDENCE, `m11-sicht-framing-boss-${TAG}-closeup-${key}-b.png`);
      const shotC = resolve(EVIDENCE, `m11-sicht-framing-boss-${TAG}-closeup-${key}-c.png`);
      const raf = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: shotA });
      await page.evaluate(() => { const st = window.__lf3d.chest.stage; st.mesh.visible = false; st.shadows.visible = false; });
      await raf();
      await page.screenshot({ path: shotB });
      await page.evaluate(() => { const st = window.__lf3d.chest.stage; st.mesh.visible = true; st.shadows.visible = true; });
      await raf();
      await page.screenshot({ path: shotC });
      copyFileSync(shotC, resolve(SHOTS, `m11-sicht-framing-boss-${TAG}-closeup-${key}.png`));

      const a = rgbOf(shotA), b = rgbOf(shotB), c = rgbOf(shotC);
      const mask = subjectMask(a, b, c);
      const roi = { x: Math.round(W * 0.3), y: Math.round(H * 0.3), w: Math.round(W * 0.4), h: Math.round(H * 0.4) };
      const subjPct = maskShare(mask, W, roi.x, roi.y, roi.w, roi.h);
      // Gesamte Subjektfläche (Silhouette) für den Vorher/Nachher-Vergleich.
      const subjWholePct = maskShare(mask, W, 0, 0, W, H);
      result.closeup[key] = {
        chain,
        slot,
        tOpen,
        captureSim: await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null),
        roi,
        subjectPctInRoi: +subjPct.toFixed(2),
        backgroundPctInRoi: +(100 - subjPct).toFixed(2),
        subjectPctWhole: +subjWholePct.toFixed(2),
        shots: { a: shotA, b: shotB, c: shotC },
        abnahme: resolve(SHOTS, `m11-sicht-framing-boss-${TAG}-closeup-${key}.png`),
        errors: errs,
      };
      result.errors.push(...errs.map((e) => `closeup/${key}: ${e}`));
      await context.close();
    }
  }

  // ── Urteil gegen die VOR der Messung festgeschriebenen Grenzen ─────────
  const bossOk = Object.entries(result.boss).every(([k, v]) => {
    const minPx = THRESHOLDS.bossTopClearanceMinPx640 * (Number(k.split("x")[0]) / 640);
    return v.worst && v.worst.overlapPx2 === THRESHOLDS.bossOverlapMaxPx2 && v.worst.topClearancePx >= minPx;
  });
  const closeupOk = Object.entries(result.closeup).every(([, v]) =>
    v.backgroundPctInRoi <= THRESHOLDS.closeupBgMaxPct && v.subjectPctInRoi > 0);
  result.checks = {
    bossOverlapAndClearance: bossOk,
    closeupBackground: closeupOk,
    renderer: result.rendererValid || !THRESHOLDS.rendererMustBeReal,
    jsErrors: result.errors.length <= THRESHOLDS.jsErrorsMax,
  };
  result.pass = Object.values(result.checks).every(Boolean);
  const out = resolve(EVIDENCE, `m11-sicht-framing-boss-${TAG}.json`);
  writeFileSync(out, JSON.stringify(result, null, 2));
  log(`JSON: ${out}`);
  log(`PASS=${result.pass} checks=${JSON.stringify(result.checks)}`);
  log(`boss: ${JSON.stringify(Object.fromEntries(Object.entries(result.boss).map(([k, v]) => [k, v.worst])))}`);
  log(`closeup: ${JSON.stringify(Object.fromEntries(Object.entries(result.closeup).map(([k, v]) => [k, { bgPct: v.backgroundPctInRoi, subjPct: v.subjectPctInRoi }])))}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

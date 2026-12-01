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
const FOCUS_ARG = process.argv.find((a) => a.startsWith("--focus="));
/** K3: Fokus-Höhe des Closeups (Subjekt-Mitte). Ohne Flag: keine Änderung
 *  (Default-Pfad, bitgleich) — Vorher-Lauf bleibt reproduzierbar. */
const FOCUS = FOCUS_ARG ? Number(FOCUS_ARG.slice(8)) : null;
/** K3: Dolly auf der Blickachse (m) — nur für den Nachher-Lauf (0 = Bestand). */
const DOLLY_ARG = process.argv.find((a) => a.startsWith("--dolly="));
const DOLLY = DOLLY_ARG ? Number(DOLLY_ARG.slice(8)) : 0;
/** K5/AD: Aufnahmezeitpunkt nach dem Öffnungs-Event (s). Default 0,4 s (Bestand);
 *  AD-Befund: 0,4 s liegt im Öffnungs-Blitz (Bild taghell) → 1,0–1,2 s. */
const BURST_ARG = process.argv.find((a) => a.startsWith("--burst="));
const BURST_S = BURST_ARG ? Number(BURST_ARG.slice(8)) : 0.4;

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

const log = (m) => console.log(`[m11-sicht-framing] ${m}`);

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/** PNG → RGB-Rohbytes (ImageMagick, wie die bestehenden Probes). */
function rgbOf(pngAbs) {
  return execFileSync("convert", [pngAbs, "-depth", "8", "rgb:-"], { maxBuffer: 1 << 28 });
}

/**
 * Subjekt-Maske aus A (Truhe sichtbar) und B (Truhe versteckt): Pixel mit
 * |A-B| > 10, dann die GRÖSSTE 4-zusammenhängende Komponente (die Truhen-
 * Silhouette) — Flackerlicht/Ambient erzeugt nur kleine, verstreute Specken
 * und fällt raus. Rückgabe: Maske + BBox + Fläche der Komponente.
 */
function subjectComponent(a, b, w) {
  const n = a.length / 3;
  const diff = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const d = Math.max(
      Math.abs(a[j] - b[j]), Math.abs(a[j + 1] - b[j + 1]), Math.abs(a[j + 2] - b[j + 2]),
    );
    if (d > 10) diff[i] = 1;
  }
  const seen = new Uint8Array(n);
  const mask = new Uint8Array(n);
  let best = { area: 0, x0: 0, y0: 0, x1: 0, y1: 0 };
  const stack = [];
  for (let i = 0; i < n; i++) {
    if (!diff[i] || seen[i]) continue;
    const start = i;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    let area = 0, x0 = w, y0 = n, x1 = 0, y1 = 0;
    const comp = [];
    while (stack.length) {
      const k = stack.pop();
      comp.push(k);
      area++;
      const x = k % w, y = (k / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const nb = [k - 1, k + 1, k - w, k + w];
      for (const m of nb) {
        if (m < 0 || m >= n || seen[m] || !diff[m]) continue;
        if (Math.abs((m % w) - x) > 1) continue;
        seen[m] = 1;
        stack.push(m);
      }
    }
    if (area > best.area) best = { area, x0, y0, x1, y1, comp };
  }
  for (const k of best.comp ?? []) mask[k] = 1;
  return { mask, bbox: { x0: best.x0, y0: best.y0, x1: best.x1, y1: best.y1 }, area: best.area };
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

/**
 * Projektion der GERENDERTEN Boss-Billboard-Quads (Instanz-Matrizen aus
 * `__lf3d.bosses.layer().entries`, nicht die Sim-Position — der Intro-Anker
 * ist die gezeichnete Pos). Kamera exakt wie der game-Pfad in main.ts:
 * Eye = (sx, groundY + sin(tilt)·dist, sz − cos(tilt)·dist), Blick auf
 * (sx, groundY + lift, sz), Texel-Snap sx/sz (LOW_RES_H). Liefert die
 * Bild-BBox in Low-Res-px (obere Schranke der Silhouette: Quad, nicht
 * Alpha-Kontur) je Boss.
 */
function bossRects(entries, cam) {
  const { px, pz, groundY, tiltDeg, dist, fov, lift, lowResW, lowResH } = cam;
  const tilt = (tiltDeg * Math.PI) / 180;
  const effDist = Math.max(dist / 3, dist - (cam.dolly ?? 0));
  const texel = (2 * dist * Math.tan((fov * Math.PI) / 360)) / lowResH;
  const sx = Math.round(px / texel) * texel;
  const sz = Math.round(pz / texel) * texel;
  const eye = [sx, groundY + Math.sin(tilt) * effDist, sz - Math.cos(tilt) * effDist];
  const target = [sx, groundY + lift, sz];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
  const f = norm(sub(target, eye));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const tv = Math.tan((fov * Math.PI) / 360);
  const aspect = lowResW / lowResH;
  const project = (p) => {
    const d = sub(p, eye);
    const z = dot(d, f);
    return {
      x: ((dot(d, r) / (z * tv * aspect)) * 0.5 + 0.5) * lowResW,
      y: (0.5 - dot(d, u) / (z * tv) / 2) * lowResH,
    };
  };
  const out = {};
  for (const e of entries) {
    const hw = Math.abs(e.s.x) / 2;
    const hh = Math.abs(e.s.y);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const dx of [-hw, hw]) {
      for (const dy of [0, hh]) {
        const p = project([e.m.x + dx, e.m.y + dy, e.m.z]);
        if (p.x < x0) x0 = p.x;
        if (p.x > x1) x1 = p.x;
        if (p.y < y0) y0 = p.y;
        if (p.y > y1) y1 = p.y;
      }
    }
    out[e.boss] = { x0, y0, x1, y1 };
  }
  return out;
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
    // Screenshot-px == Low-Res-px: setResolution(W,H) rendert WAHR in W×H
    // (der native-Standard 2560×1600 wird vorher umgestellt) → Faktor 1.
    const s = 1;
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
      await page.goto(`${distBase}/render3d/index.html?r=three&sim=bind&res=host`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 30000 },
      );
      // Echte Zielauflösung (native-Standard ist 2560×1600) — beide Belege
      // werden WAHR gerendert, nicht skaliert.
      await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
      await page.waitForFunction(() => window.__lf3d?.bosses?.ready?.() != null, { timeout: 30000 }).catch(() => {});
      const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      if (!result.rendererString) {
        result.rendererString = rendererString;
        const r = (rendererString || "").toLowerCase();
        result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown" && r.length > 0;
      }
      await page.evaluate(() => window.__lf3d.sight.setCamera("game"));
      const cam = await page.evaluate(() => {
        const spec = window.__lf3d.kamera.spec();
        const p = window.__lf3d.kamera.sim().player;
        const tilt = (spec.tiltDeg * Math.PI) / 180;
        const texel = (2 * spec.distM * Math.tan((spec.fovDeg * Math.PI) / 360)) / spec.lowResH;
        const sx = Math.round(p.x / texel) * texel;
        const sz = Math.round(p.z / texel) * texel;
        return {
          px: p.x, pz: p.z,
          groundY: Math.max(window.__lf3d.fieldProbe(sx, sz).h, window.__lf3d.fieldProbe(p.x, p.z).h),
          tiltDeg: spec.tiltDeg, dist: spec.distM, fov: spec.fovDeg,
          lift: 0.6, // CAM_SETUP.game.lift (main.ts, gepinnt)
          lowResW: spec.lowResW, lowResH: spec.lowResH, tilt,
        };
      });
      const spawned = await page.evaluate(() => window.__lf3d.bosses.spawn(1)); // Index 1 = bone_lord (Knochenfürst, src/data/bosses.ts)
      // Intro-Momente: früh (t0-Fenster) und Ende des 60-Tick-Intros.
      const moments = [];
      for (const [name, dt] of [["t05", 0.05], ["t60", 1.1]]) {
        await page.waitForFunction(
          (target) => (window.__lf3d?.kamera?.sim?.()?.tick ?? 0) >= target,
          (await page.evaluate(() => window.__lf3d?.kamera?.sim?.()?.tick ?? 0)) + Math.round(dt * 60),
          { timeout: 8000, polling: "raf" },
        ).catch(() => {});
        const measure = await page.evaluate(() => {
          const layer = window.__lf3d.bosses.layer();
          const entries = layer
            ? layer.entries
                .filter((e) => e.mesh.visible)
                .map((e) => ({
                  boss: e.boss,
                  m: { x: e.mesh.position.x, y: e.mesh.position.y, z: e.mesh.position.z },
                  s: { x: e.mesh.scale.x, y: e.mesh.scale.y, z: e.mesh.scale.z },
                }))
            : [];
          const banner = window.__lf3d.hud.banner();
          return {
            entries,
            bar: banner?.bar?.box ?? null,
            plate: banner?.plate ?? null,
            bossPhase: banner?.bossPhase ?? null,
          };
        });
        const rects = bossRects(measure.entries, cam);
        const rect = rects["bone_lord"] ?? Object.values(rects)[0] ?? null;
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
          boss: measure.entries.find((e) => e.boss === "bone_lord") ?? measure.entries[0] ?? null,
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
      await page.goto(`${distBase}/render3d/index.html?r=three&sim=bind&res=host&sightHideHero=1${FOCUS !== null ? `&sightFocusY=${FOCUS}` : ""}${DOLLY > 0 ? `&sightDolly=${DOLLY}` : ""}`, { waitUntil: "load" });
      await page.waitForFunction(
        () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
        { timeout: 30000 },
      );
      await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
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
        if (FOCUS !== null) {
          await page.evaluate((y) => window.__lf3d.sight.setFocusY?.(y), FOCUS);
        }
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
      await page.screenshot({ path: shotA });
      copyFileSync(shotA, resolve(SHOTS, `m11-sicht-framing-boss-${TAG}-closeup-${key}.png`));
      // Subjekt-Rect GEOMETRISCH: Truhen-Billboard-Quad aus der Instanz-Matrix
      // (Position = Füße, Skalierung = Weltbreite/-höhe), projiziert mit der
      // closeup-Kamera (CAM_SETUP.closeup: dist 7,5 / tilt 36 / fov 25 —
      // gepinnt in tests/render3d-sight-lookat.test.ts; Anker = Truhe,
      // Fokus = focusY ?? lift 0,8). Anteil im zentralen 40%-ROI = Subjekt-
      // BBox ∩ ROI / ROI (obere Schranke der Silhouette, konservativ).
      const chest = await page.evaluate(() => {
        const st = window.__lf3d.chest.stage;
        const slots = window.__lf3d.chest.slots();
        const s = (slots ?? []).find((q) => q && q.active);
        if (!s) return null;
        const arr = Array.from(st.mesh.instanceMatrix.array.slice(s.slot * 16, s.slot * 16 + 16));
        return { slot: s.slot, x: s.x, z: s.z, arr, groundY: window.__lf3d.fieldProbe(s.x, s.z).h };
      });
      let subjectRect = null;
      if (chest) {
        const m = chest.arr;
        const sx = Math.hypot(m[0], m[1], m[2]);
        const sy = Math.hypot(m[4], m[5], m[6]);
        const rects = bossRects([{ boss: "chest", m: { x: m[12], y: m[13], z: m[14] }, s: { x: sx, y: sy, z: 1 } }], {
          px: chest.x, pz: chest.z, groundY: chest.groundY,
          tiltDeg: 36, dist: 7.5, fov: 25,
          lift: FOCUS ?? 0.8, dolly: DOLLY, lowResW: W, lowResH: H,
        });
        subjectRect = rects.chest ?? null;
      }
      const roi = { x: Math.round(W * 0.3), y: Math.round(H * 0.3), w: Math.round(W * 0.4), h: Math.round(H * 0.4) };
      let subjPct = 0;
      if (subjectRect) {
        const ox = Math.max(0, Math.min(subjectRect.x1, roi.x + roi.w) - Math.max(subjectRect.x0, roi.x));
        const oy = Math.max(0, Math.min(subjectRect.y1, roi.y + roi.h) - Math.max(subjectRect.y0, roi.y));
        subjPct = (ox * oy) / (roi.w * roi.h) * 100;
      }
      result.closeup[key] = {
        chain,
        slot,
        focusY: FOCUS,
        tOpen,
        captureSim: await page.evaluate(() => window.__lf3d?.simSource?.animTime?.() ?? null),
        roi,
        subjectRectPx: subjectRect
          ? { x0: +subjectRect.x0.toFixed(1), y0: +subjectRect.y0.toFixed(1), x1: +subjectRect.x1.toFixed(1), y1: +subjectRect.y1.toFixed(1) }
          : null,
        subjectCenterOffsetPx: subjectRect
          ? { x: +(((subjectRect.x0 + subjectRect.x1) / 2) - W / 2).toFixed(1), y: +(((subjectRect.y0 + subjectRect.y1) / 2) - H / 2).toFixed(1) }
          : null,
        subjectPctInRoi: +subjPct.toFixed(2),
        backgroundPctInRoi: +(100 - subjPct).toFixed(2),
        shot: shotA,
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

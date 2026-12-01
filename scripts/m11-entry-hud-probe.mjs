#!/usr/bin/env node
/**
 * m11-render3d-entry-hud — HUD-Kern im Bind-Entry (K0/K3-Messwerkzeug).
 *
 * Öffnet `?sim=bind&combatMode=player` im echten Chromium (iGPU) und misst je
 * Format:
 *  - Renderer-String (SwiftShader/llvmpipe = ungültig),
 *  - JS-Fehler (pageerror + console.error),
 *  - HUD-Ops (Plan): Anzahl, Texte, Rechteck-Zonen des Kerns (Strip/XP/HP/
 *    Level/Timer), Boss-Banner, Level-up-Panel,
 *  - HUD-Canvas: Backing-Maße, CSS-Rechteck, Alpha-Pixel je Zone (Pixel-Scan),
 *  - Composite-Screenshot (das, was der Spieler sieht) + HUD-only-Screenshot
 *    (WebGL-Canvas ausgeblendet) für die Sichtprüfung,
 *  - Draw-Calls (renderer.info.render.calls) + p95 Frame-Zeit aus einem
 *    rAF-Sampler (60 Frames) — NUR Messung, keine Sperre (keine FPS-Karte).
 *
 * Grenzen (vor der Messung fixiert): Sichtbarkeit = Alpha-Pixel > 0 in der
 * Zone; K3 vergleicht dieselben Zahlen + Schwellen gegen das K0-JSON.
 *
 * Aufruf: node scripts/m11-entry-hud-probe.mjs [--tag vorher|nachher]
 * Belege: ~/games/.evidence/m11-render3d-entry-hud/<tag>.json + PNGs
 * Abnahme-Shots (git): shots/abnahme/m11-entry-hud-<tag>-<format>.png
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd();
const TAG = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "vorher";
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-render3d-entry-hud");
const SHOTS = join(REPO, "shots/abnahme");
const PORT = Number(process.env.LF_PROBE_PORT ?? 5401);

const FORMATS = [
  { name: "1280x720", vw: 1280, vh: 720 },
  { name: "640x360", vw: 640, vh: 360 },
];
/** Default-res (native) ist der Gerätestandard; host=1280x720 für Host-Shots. */
const STAGES = [
  { name: "native", param: "" },
  { name: "host", param: "&res=host" },
];

const result = {
  script: "scripts/m11-entry-hud-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  renderers: {},
  jsErrors: [],
  runs: {},
  pass: false,
};

async function scanHudCanvas(page) {
  return page.evaluate(() => {
    const canvases = Array.from(document.querySelectorAll("canvas"));
    const idx = canvases.findIndex((c) => {
      try {
        return c.getContext("2d") !== null;
      } catch {
        return false;
      }
    });
    const c = canvases[idx];
    if (!c) return { error: "kein 2D-Canvas" };
    const ctx = c.getContext("2d");
    const r = c.getBoundingClientRect();
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const count = (x0, y0, x1, y1) => {
      let n = 0;
      const xa = Math.max(0, Math.floor(x0));
      const ya = Math.max(0, Math.floor(y0));
      const xb = Math.min(c.width, Math.ceil(x1));
      const yb = Math.min(c.height, Math.ceil(y1));
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          if (data[(y * c.width + x) * 4 + 3] > 0) n++;
        }
      }
      return n;
    };
    const info = window.__lf3d.hud.ops();
    const rects = info.filter((o) => o.kind === "rect");
    const texts = info.filter((o) => o.kind === "text" || o.kind === "textScaled");
    const strip = rects.find((q) => q.x === 0 && q.y <= 2 && q.h === 12);
    // Plan-Koordinaten = INHALTS-Pixel; Backing ist k-fach (hudContentScaleStep).
    const k = strip ? c.width / strip.w : 1;
    const contentW = strip ? strip.w : c.width;
    const hp = rects.find((q) => q.h === 9 && q.w >= 100 && q.y <= 20);
    const xp = rects.find((q) => q.h === 4 && q.w > contentW * 0.5 && q.y <= 12);
    const level = texts.find((q) => /^LV/.test(q.text));
    const timer = texts.find((q) => /^\d+:\d+$/.test(q.text));
    const box = (b, pad = 1) =>
      b ? count((b.x - pad) * k, (b.y - pad) * k, (b.x + b.w + pad) * k, (b.y + b.h + pad) * k) : 0;
    return {
      canvasIndex: idx,
      canvasCount: canvases.length,
      contentScale: k,
      contentW,
      backing: { w: c.width, h: c.height },
      css: { w: +r.width.toFixed(2), h: +r.height.toFixed(2), x: +r.x.toFixed(2), y: +r.y.toFixed(2) },
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
      lowRes: window.__lf3d.lowRes,
      pixelCounts: {
        total: count(0, 0, c.width, c.height),
        topBand40: count(0, 0, c.width, 40),
        strip: box(strip),
        hp: box(hp),
        xp: box(xp),
        level: level ? count(level.x * k, level.y * k, (level.x + level.text.length * 6) * k, (level.y + 7) * k) : 0,
        timer: timer ? count(timer.x * k, timer.y * k, (timer.x + timer.text.length * 6) * k, (timer.y + 7) * k) : 0,
      },
      plan: {
        opsCount: info.length,
        texts: texts.map((q) => ({ text: q.text, x: q.x, y: q.y })),
        strip: strip ?? null,
        hp: hp ?? null,
        xp: xp ?? null,
        level: level ? { x: level.x, y: level.y, w: level.text.length * 6, h: 7 } : null,
        timer: timer ? { x: timer.x, y: timer.y, w: timer.text.length * 6, h: 7 } : null,
        levelupOpen: rects.some((q) => q.alpha < 1 && q.w >= c.width * 0.9 && q.h >= c.height * 0.9),
      },
      rects: canvases.map((q) => {
        const rr = q.getBoundingClientRect();
        return {
          w: q.width, h: q.height,
          css: { x: +rr.x.toFixed(1), y: +rr.y.toFixed(1), w: +rr.width.toFixed(1), h: +rr.height.toFixed(1) },
          inViewport: rr.x < window.innerWidth && rr.y < window.innerHeight
            && rr.x + rr.width > 0 && rr.y + rr.height > 0,
        };
      }),
      stageRect: (() => {
        const st = document.querySelector("div");
        if (!st) return null;
        const rr = st.getBoundingClientRect();
        return { x: +rr.x.toFixed(1), y: +rr.y.toFixed(1), w: +rr.width.toFixed(1), h: +rr.height.toFixed(1) };
      })(),
    };
  });
}

/**
 * Kern-Messung „was sieht der Spieler": WebGL-Canvas und HUD-Canvas in einen
 * Viewport-großen Offscreen-Puffer kopieren (probe=1 hält den WebGL-Buffer;
 * Position/Größe = CSS-Rechtecke wie im Screenshot) und je Kern-Zone die
 * Pixel zählen, die das HUD im Composite VERÄNDERT. 0 = Zone auf dem Schirm
 * unsichtbar, egal wie viele Ops der Plan enthält (Kette Quelle→draw→Anzeige).
 * `contentW` = Plan-Inhaltsbreite (Streifen) für die Umrechnung Plan → CSS.
 */
async function measureComposite(page, zones, contentW) {
  return page.evaluate(({ zs, contentW }) => {
    const canvases = Array.from(document.querySelectorAll("canvas"));
    const glC = canvases[0];
    const hudC = canvases.find((c, i) => i > 0 && c.getContext("2d"));
    const glR = glC.getBoundingClientRect();
    const hudR = hudC.getBoundingClientRect();
    const W = Math.max(1, Math.floor(window.innerWidth));
    const H = Math.max(1, Math.floor(window.innerHeight));
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const ctx = off.getContext("2d");
    ctx.drawImage(glC, glR.x, glR.y, glR.width, glR.height);
    const base = ctx.getImageData(0, 0, W, H).data;
    ctx.drawImage(hudC, hudR.x, hudR.y, hudR.width, hudR.height);
    const comp = ctx.getImageData(0, 0, W, H).data;
    const scale = hudR.width / contentW;
    const out = {};
    for (const [name, z] of Object.entries(zs)) {
      if (!z) {
        out[name] = null;
        continue;
      }
      const sx = hudR.x + z.x * scale;
      const sy = hudR.y + z.y * scale;
      const xa = Math.max(0, Math.round(sx));
      const ya = Math.max(0, Math.round(sy));
      const xb = Math.min(W, Math.round(sx + z.w * scale));
      const yb = Math.min(H, Math.round(sy + z.h * scale));
      let changed = 0;
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          const i = (y * W + x) * 4;
          if (base[i] !== comp[i] || base[i + 1] !== comp[i + 1] || base[i + 2] !== comp[i + 2]) changed++;
        }
      }
      out[name] = {
        onScreen: { x: xa, y: ya, w: Math.max(0, xb - xa), h: Math.max(0, yb - ya) },
        areaPx: Math.max(0, xb - xa) * Math.max(0, yb - ya),
        changedPx: changed,
      };
    }
    return out;
  }, { zs: zones, contentW });
}

async function samplePerf(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames = [];
        let last = performance.now();
        const loop = () => {
          const now = performance.now();
          frames.push(now - last);
          last = now;
          if (frames.length < 60) requestAnimationFrame(loop);
          else {
            const sorted = frames.slice(5).sort((a, b) => a - b);
            resolve({
              p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
              calls: window.__lf3d.info?.render?.calls ?? null,
            });
          }
        };
        requestAnimationFrame(loop);
      }),
  );
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    try {
      ready = (await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`)).ok;
    } catch {
      /* wartet */
    }
    if (!ready) await new Promise((res) => setTimeout(res, 250));
  }
  if (!ready) {
    vite.kill();
    throw new Error("dev server nicht bereit");
  }

  const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  try {
    for (const stage of STAGES) {
      for (const f of FORMATS) {
        const key = `${stage.name}-${f.name}`;
        const ctx = await browser.newContext({ viewport: { width: f.vw, height: f.vh }, deviceScaleFactor: 1 });
        const page = await ctx.newPage();
        const errs = [];
        page.on("pageerror", (e) => errs.push(`pageerror: ${e.message}`));
        page.on("console", (m) => {
          if (m.type() === "error") errs.push(`console: ${m.text()}`);
        });
        const url = `http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&combatMode=player&probe=1${stage.param}`;
        await page.goto(url, { waitUntil: "load" });
        await page.waitForFunction(() => window.__lf3d && window.__lf3dSimBind, null, { timeout: 60000 });
        // Pose/Seed fix: bis Tick 240 laufen lassen (gleiche Sim-Sekunde in K0/K3).
        await page.waitForFunction(() => window.__lf3d.simSource.tick() >= 240, null, { timeout: 60000 });
        await new Promise((res) => setTimeout(res, 700)); // Assets/Schatten einschwingen
        // Debug-Status (#lf3d-status, fixes DOM-Element ueber dem HUD) fuer die
        // Sicht-Belege ausblenden — Muster m11-render3d-hudboss-probe. Er
        // ueberdeckt sonst die linke HUD-Ecke (LV/HP); der HUD-Canvas und die
        // Composite-Messung sind davon unberuehrt (nur DOM, kein Canvas).
        await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
        const renderer = await page.evaluate(() => window.__lf3d.rendererString);
        result.renderers[key] = renderer;
        const scan = await scanHudCanvas(page);
        const compositePx = await measureComposite(page, {
          strip: scan.plan.strip,
          hp: scan.plan.hp,
          xp: scan.plan.xp,
          level: scan.plan.level,
          timer: scan.plan.timer,
        }, scan.contentW);
        const perf = await samplePerf(page);
        const tick = await page.evaluate(() => window.__lf3d.simSource.tick());
        const composite = join(EVIDENCE, `${TAG}-${key}-composite.png`);
        await page.screenshot({ path: composite });
        // HUD-only: WebGL-Canvas ausblenden → beweist, was das HUD allein malt.
        await page.evaluate(() => {
          const c = document.querySelector("canvas");
          if (c) c.style.visibility = "hidden";
        });
        await new Promise((res) => setTimeout(res, 250));
        const hudOnly = join(EVIDENCE, `${TAG}-${key}-hudonly.png`);
        await page.screenshot({ path: hudOnly });
        result.runs[key] = { url, tick, renderer, scan, compositePx, perf, errors: errs, composite, hudOnly };
        if (errs.length) result.jsErrors.push({ key, errors: errs });
        await ctx.close();
      }
    }
    // Abnahme-Shots (nur die Default-native-Composites, git-tracked).
    result.pass = result.jsErrors.length === 0
      && Object.values(result.renderers).every((r) => !/SwiftShader|llvmpipe|Software/i.test(r));
  } finally {
    await browser.close();
    vite.kill();
  }
  writeFileSync(join(EVIDENCE, `${TAG}.json`), JSON.stringify(result, null, 2));
  const brief = Object.fromEntries(
    Object.entries(result.runs).map(([k, v]) => [k, {
      tick: v.tick,
      lowRes: v.scan.lowRes,
      backing: v.scan.backing,
      css: v.scan.css,
      px: v.scan.pixelCounts,
      ops: v.scan.plan.opsCount,
      texts: v.scan.plan.texts.map((t) => t.text),
      levelupOpen: v.scan.plan.levelupOpen,
      rects: v.scan.rects,
      stageRect: v.scan.stageRect,
      seenPx: Object.fromEntries(Object.entries(v.compositePx).map(([n, z]) => [n, z ? z.changedPx : null])),
      zoneOnScreen: Object.fromEntries(Object.entries(v.compositePx).map(([n, z]) => [n, z ? z.onScreen : null])),
      contentScale: v.scan.contentScale,
      p95Ms: v.perf.p95Ms,
      calls: v.perf.calls,
      errors: v.errors.length,
    }]),
  );
  console.log(JSON.stringify({ tag: TAG, pass: result.pass, renderers: result.renderers, brief }, null, 2));
  if (!result.pass) process.exitCode = 2;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

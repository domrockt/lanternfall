#!/usr/bin/env node
/**
 * m11-render3d-res-stufen-auto — HUD-Kern-Groesse je Render-Stufe (K0/K3).
 *
 * Misst in echtem Chromium (iGPU, Mesa/ANGLE; SwiftShader = ungueltig) je Lauf:
 *  - ?res-Echo (__lf3d.resStage + lowRes = tatsaechliches Backing),
 *  - Content-Skala k (HUD-Plan → Backing) und Anzeigeskala (CSS px je Backing px),
 *  - HUD-Kern-Zonen aus dem ECHTEN Op-Plan (Strip/HP/XP/Level/Timer) in
 *    Content-px → umgerechnet in CSS-px (Hoehe je Zone + Kern-BBox),
 *  - #lf3d-status: computed display, BBox, Ueberlappung mit der linken
 *    HUD-Kern-Ecke (in CSS-px),
 *  - Sicht-Composite als PNG, Draw-Calls, JS-Fehler.
 *
 * Keine FPS-/Echtzeit-Messung (p95 nur als Nebenwert) → laeuft OHNE flock.
 * Aufruf: node scripts/m11-res-stufen-probe.mjs --tag vorher|nachher
 * Belege: ~/games/.evidence/m11-render3d-res-stufen-auto/<tag>.json + PNGs
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd();
const TAG = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "vorher";
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-render3d-res-stufen-auto");
const PORT = Number(process.env.LF_PROBE_PORT ?? 5411);

/** 4 Fenstergroessen laut Abnahme + Zielgeraet (1280 CSS, dpr 2). */
const FORMATS = [
  { name: "640x360", vw: 640, vh: 360, dpr: 1 },
  { name: "960x540", vw: 960, vh: 540, dpr: 1 },
  { name: "1280x720", vw: 1280, vh: 720, dpr: 1 },
  { name: "2560x1600", vw: 2560, vh: 1600, dpr: 1 },
  { name: "pad1280x800dpr2", vw: 1280, vh: 800, dpr: 2 },
];
/** Default (kein ?res) vs. explizit host (Bestands-Hostaufnahme). */
const MODES = [
  { name: "auto", param: "" },
  { name: "host", param: "&res=host" },
];

const result = {
  script: "scripts/m11-res-stufen-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  renderers: {},
  jsErrors: [],
  runs: {},
  pass: false,
};

async function scan(page) {
  return page.evaluate(() => {
    const canvases = Array.from(document.querySelectorAll("canvas"));
    const hudC = canvases.find((c) => {
      try {
        return c.getContext("2d") !== null;
      } catch {
        return false;
      }
    });
    if (!hudC) return { error: "kein HUD-2D-Canvas" };
    const r = hudC.getBoundingClientRect();
    const info = window.__lf3d.hud.ops();
    const rects = info.filter((o) => o.kind === "rect");
    const texts = info.filter((o) => o.kind === "text" || o.kind === "textScaled");
    const strip = rects.find((q) => q.x === 0 && q.y <= 2 && q.h === 12);
    const contentW = strip ? strip.w : hudC.width;
    const k = strip ? hudC.width / strip.w : 1;
    const hp = rects.find((q) => q.h === 9 && q.w >= 100 && q.y <= 20);
    const xp = rects.find((q) => q.h === 4 && q.w > contentW * 0.5 && q.y <= 12);
    const level = texts.find((q) => /^LV/.test(q.text));
    const timer = texts.find((q) => /^\d+:\d+$/.test(q.text));
    const zone = (b, pad = 1) => b
      ? { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }
      : null;
    const zones = {
      strip: zone(strip, 0),
      hp: zone(hp),
      xp: zone(xp, 0),
      level: level ? { x: level.x - 1, y: level.y - 1, w: level.text.length * 6 + 2, h: 7 + 2 } : null,
      timer: timer ? { x: timer.x - 1, y: timer.y - 1, w: timer.text.length * 6 + 2, h: 7 + 2 } : null,
    };
    const core = (() => {
      const zs = Object.values(zones).filter(Boolean);
      if (!zs.length) return null;
      const x0 = Math.min(...zs.map((z) => z.x));
      const y0 = Math.min(...zs.map((z) => z.y));
      const x1 = Math.max(...zs.map((z) => z.x + z.w));
      const y1 = Math.max(...zs.map((z) => z.y + z.h));
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    })();
    const shown = r.width > 0 ? r.width / hudC.width : 0;
    const st = document.getElementById("lf3d-status");
    const stBox = st ? st.getBoundingClientRect() : null;
    // DOMRect hat width/height (kein w/h) — fuer overlap() normalisieren.
    const stR = stBox ? { x: stBox.x, y: stBox.y, w: stBox.width, h: stBox.height } : null;
    const stStyle = st ? getComputedStyle(st) : null;
    // Linke HUD-Ecke: HP-Box + Level, in CSS-px (Content × k × Anzeigeskala).
    const corner = (() => {
      const zs = [zones.hp, zones.level].filter(Boolean);
      if (!zs.length) return null;
      const x0 = Math.min(...zs.map((z) => z.x));
      const y0 = Math.min(...zs.map((z) => z.y));
      const x1 = Math.max(...zs.map((z) => z.x + z.w));
      const y1 = Math.max(...zs.map((z) => z.y + z.h));
      return {
        x: +r.x.toFixed(1) + x0 * k * shown,
        y: +r.y.toFixed(1) + y0 * k * shown,
        w: (x1 - x0) * k * shown,
        h: (y1 - y0) * k * shown,
      };
    })();
    const overlap = (a, b) => {
      if (!a || !b) return 0;
      const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      return +(w * h).toFixed(1);
    };
    const css = (z) => z ? {
      x: +(r.x + z.x * k * shown).toFixed(1),
      y: +(r.y + z.y * k * shown).toFixed(1),
      w: +(z.w * k * shown).toFixed(2),
      h: +(z.h * k * shown).toFixed(2),
    } : null;
    return {
      resStage: window.__lf3d.resStage ?? null,
      lowRes: window.__lf3d.lowRes,
      contentScale: +k.toFixed(3),
      shownScale: +shown.toFixed(5),
      backing: { w: hudC.width, h: hudC.height },
      hudCss: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(2), h: +r.height.toFixed(2) },
      viewport: {
        w: window.innerWidth, h: window.innerHeight,
        dpr: window.devicePixelRatio,
      },
      zonesContent: zones,
      coreContent: core,
      // CSS-Hoehen der Kern-Elemente = das, was der Spieler sieht.
      coreCss: css(core),
      hpCss: css(zones.hp),
      stripCss: css(zones.strip),
      levelCss: css(zones.level),
      timerCss: css(zones.timer),
      xpCss: css(zones.xp),
      cornerCss: corner,
      status: st ? {
        display: stStyle.display,
        visibility: stStyle.visibility,
        opacity: stStyle.opacity,
        rect: stR ? {
          x: +stR.x.toFixed(1), y: +stR.y.toFixed(1),
          w: +stR.w.toFixed(1), h: +stR.h.toFixed(1),
        } : null,
        text: (st.textContent ?? "").slice(0, 40),
        overlapsCornerPx: overlap(stR, corner),
      } : null,
      opsCount: info.length,
      texts: texts.map((t) => t.text),
      calls: window.__lf3d.info?.render?.calls ?? null,
    };
  });
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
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
    for (const mode of MODES) {
      for (const f of FORMATS) {
        const key = `${mode.name}-${f.name}`;
        const ctx = await browser.newContext({
          viewport: { width: f.vw, height: f.vh },
          deviceScaleFactor: f.dpr,
        });
        const page = await ctx.newPage();
        const errs = [];
        page.on("pageerror", (e) => errs.push(`pageerror: ${e.message}`));
        page.on("console", (m) => {
          if (m.type() === "error") errs.push(`console: ${m.text()}`);
        });
        const url = `http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&combatMode=player&probe=1${mode.param}`;
        await page.goto(url, { waitUntil: "load" });
        await page.waitForFunction(() => window.__lf3d && window.__lf3dSimBind, null, { timeout: 60000 });
        await page.waitForFunction(() => window.__lf3d.simSource.tick() >= 240, null, { timeout: 60000 });
        await new Promise((res) => setTimeout(res, 700));
        const renderer = await page.evaluate(() => window.__lf3d.rendererString);
        result.renderers[key] = renderer;
        const s = await scan(page);
        const png = join(EVIDENCE, `${TAG}-${key}.png`);
        await page.screenshot({ path: png });
        result.runs[key] = {
          url, format: { ...f }, mode: mode.name, renderer, ...s, errors: errs, png,
        };
        if (errs.length) result.jsErrors.push({ key, errors: errs });
        await ctx.close();
      }
    }
    result.pass = result.jsErrors.length === 0
      && Object.values(result.renderers).every((r) => !/SwiftShader|llvmpipe|Software/i.test(r));
  } finally {
    await browser.close();
    vite.kill();
  }
  writeFileSync(join(EVIDENCE, `${TAG}.json`), JSON.stringify(result, null, 2));
  const brief = Object.fromEntries(
    Object.entries(result.runs).map(([k, v]) => [k, {
      resStage: v.resStage,
      lowRes: v.lowRes,
      k: v.contentScale,
      shown: v.shownScale,
      hudCss: v.hudCss,
      hpCssH: v.hpCss?.h ?? null,
      stripCssH: v.stripCss?.h ?? null,
      levelCssH: v.levelCss?.h ?? null,
      coreCssH: v.coreCss?.h ?? null,
      status: v.status,
      texts: v.texts,
      calls: v.calls,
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

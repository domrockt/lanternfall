#!/usr/bin/env node
/**
 * m11-kamera-zielbild-probe.mjs — Lane m11-render3d-kamera-zielbild (K1/K3).
 *
 * Misst die GRÖSSEN-Bänder des ZIELBILD-Auftrags (Dom 2026-11-29 09:45Z) am
 * echten Game-Entry (src/render3d/index.html?sim=bind — main.ts, keine
 * Probe-Doppelbau):
 * - Je Figurentyp der GERENDERTEN Billboard-Quadrate: Pixel-Höhe / Bildhöhe
 *   (NDC-Projektion über __lf3d.kamera.figures(), Instanz-Matrizen = Render-
 *   Wahrheit) + Querverweis über echte Pixel-Bounding-Boxen im Framebuffer
 *   (2d-Canvas-Readback, ?probe=1 → preserveDrawingBuffer).
 * - Sichtfeld in Metern an der Spieler-Ebene (__lf3d.kamera.spec()).
 * - Held: ehrlicher Status (Hero-Billboard im Game-Entry noch nicht verkabelt).
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig).
 * - Screenshots 1280x720 und 960x540 (evidence, keine Abnahme-Shots).
 *
 * KEIN FPS-Budget → kein flock. Aufruf:
 *   node scripts/m11-kamera-zielbild-probe.mjs [--label before|after]
 *       [--out ~/games/.evidence/m11-render3d-kamera-zielbild/<label>.json]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-render3d-kamera-zielbild");
const OUT = resolve(arg("out", join(EVIDENCE_DIR, `${LABEL}.json`)));
const PORT = 5390 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-kamera-zielbild] ${m}`);

const result = {
  script: "scripts/m11-kamera-zielbild-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host&probe=1",
  rendererString: null,
  rendererValid: false,
  errors: [],
  // Zielbänder (Dom 09:45Z, verbindlich): Held 8-10 %, Gegner 6-8 %,
  // klein (Fledermaus/Schleim) >= 4 %, Boss 15-25 %, Sichtfeld 18-22 m breit.
  bands: { heroPct: [8, 10], enemyPct: [6, 8], smallPctMin: 4, bossPct: [15, 25], widthM: [18, 22] },
  viewports: [],
  pass: false,
};

/** Aggregation je Klasse: min/median/max der Bildhöhen-Anteile (in %). */
function aggregate(figures) {
  const byClass = new Map();
  for (const f of figures) {
    if (!byClass.has(f.classId)) byClass.set(f.classId, []);
    byClass.get(f.classId).push(f);
  }
  const out = {};
  for (const [classId, list] of byClass) {
    const fr = list.map((f) => f.heightFrac * 100).sort((a, b) => a - b);
    const med = fr[Math.floor(fr.length / 2)];
    out[classId] = {
      n: list.length,
      minPct: Number(fr[0].toFixed(2)),
      medPct: Number(med.toFixed(2)),
      maxPct: Number(fr[fr.length - 1].toFixed(2)),
      // Nähe-Filter: Figuren nahe der Spieler-Ebene (Kameradistanz ±35 %) —
      // dort sind die Bänder definiert (Lichtkreis).
      nearN: list.filter((f) => f.camDistM <= 1.35 * 20).length,
      camDistMinM: Number(Math.min(...list.map((f) => f.camDistM)).toFixed(2)),
      camDistMedM: Number(list.map((f) => f.camDistM).sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(2)),
    };
  }
  return out;
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  for (const [VW, VH] of [
    [1280, 720],
    [960, 540],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror@${VW}: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console@${VW}: ${m.text()}`); });

    await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host&probe=1`, {
      waitUntil: "load",
    });
    await page.waitForFunction(() => window.__lf3d && window.__lf3d.simSource?.injected, null, {
      timeout: 60000,
    });
    if (result.rendererString === null) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
      log(`Renderer: ${result.rendererString}`);
      if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);
    }

    // Warten, bis die Sim genug Figurentypen zeigt (Tier-1 ab Minute 1:
    // skeleton/bat/slime — Fledermaus/Schleim sind die "kleinen Typen").
    const have = await page.waitForFunction(
      () => {
        const figs = window.__lf3d.kamera.figures();
        const classes = new Set(figs.filter((f) => f.kind === "enemy").map((f) => f.classId));
        return classes.has("bat") || classes.has("slime") ? classes.size : false;
      },
      null,
      { timeout: 150000, polling: 2000 },
    );
    log(`Viewport ${VW}x${VH}: ${have} Gegner-Klassen sichtbar (inkl. klein)`);

    // Boss 0 (Moorkönigin) spawnen für das Boss-Band.
    const bossAlive = await page.evaluate(() => window.__lf3d.bosses?.spawn(0));
    await new Promise((r) => setTimeout(r, 2500));

    // Stichproben: 10 Frames über ~2 s (Gegner bewegen sich → Streuung).
    const samples = [];
    for (let i = 0; i < 10; i++) {
      samples.push(
        await page.evaluate(() => ({
          spec: window.__lf3d.kamera.spec(),
          hero: window.__lf3d.kamera.hero(),
          figures: window.__lf3d.kamera.figures(),
        })),
      );
      await new Promise((r) => setTimeout(r, 200));
    }
    const last = samples[samples.length - 1];

    // Querverweis: echte Pixel-Bounding-Boxen im Framebuffer für die dem
    // Spieler nächste Figur je Repräsentant (skeleton + klein + boss).
    const scan = await page.evaluate(() => {
      const src = document.querySelector("canvas");
      const w = src.width;
      const h = src.height;
      const c2 = document.createElement("canvas");
      c2.width = w;
      c2.height = h;
      const g = c2.getContext("2d", { willReadFrequently: true });
      g.drawImage(src, 0, 0);
      const img = g.getImageData(0, 0, w, h).data;
      const px = (x, y) => {
        const i = (Math.min(Math.max(y, 0), h - 1) * w + Math.min(Math.max(x, 0), w - 1)) * 4;
        return [img[i], img[i + 1], img[i + 2]];
      };
      const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
      // Bounding-Box um eine NDC-Position: Fenster, Hintergrund = Rahmen-
      // Median, Figur = Pixel mit Farbabstand > 60.
      const scanAt = (ndcX, ndcY, halfPx) => {
        const cx = Math.round(((ndcX + 1) / 2) * w);
        const cy = Math.round(((1 - ndcY) / 2) * h);
        const r = Math.max(Math.round(halfPx * 1.6), 20);
        const border = [];
        for (let x = cx - r; x <= cx + r; x += 2) {
          border.push(px(x, cy - r), px(x, cy + r));
        }
        for (let y = cy - r; y <= cy + r; y += 2) {
          border.push(px(cx - r, y), px(cx + r, y));
        }
        border.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
        const bg = border[Math.floor(border.length / 2)];
        let x0 = w;
        let x1 = -1;
        let y0 = h;
        let y1 = -1;
        for (let y = cy - r; y <= cy + r; y++) {
          for (let x = cx - r; x <= cx + r; x++) {
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            if (dist2(px(x, y), bg) > 60 * 60) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
          }
        }
        if (x1 < 0) return null;
        return {
          wPx: x1 - x0 + 1,
          hPx: y1 - y0 + 1,
          hPct: Number((((y1 - y0 + 1) / h) * 100).toFixed(2)),
        };
      };
      const figs = window.__lf3d.kamera.figures();
      const pick = (pred) =>
        figs
          .filter(pred)
          .sort((a, b) => a.camDistM - b.camDistM)[0] ?? null;
      const reps = [];
      const skeleton = pick((f) => f.kind === "enemy" && f.classId === "skeleton");
      if (skeleton) reps.push(["skeleton", skeleton]);
      const small = pick((f) => f.kind === "enemy" && (f.classId === "bat" || f.classId === "slime"));
      if (small) reps.push([small.classId, small]);
      const boss = pick((f) => f.kind === "boss");
      if (boss) reps.push([boss.classId, boss]);
      return reps.map(([name, f]) => {
        const expected = f.heightFrac * h; // Quad-Höhe in Framebuffer-px
        const bbox = scanAt(f.ndcX, f.ndcY, expected / 2);
        return { name, quadHpx: Number(expected.toFixed(1)), pixelBBox: bbox };
      });
    });

    // Screenshot (evidence — Baseline/After, NICHT Abnahme).
    const shot = join(EVIDENCE_DIR, `${LABEL}-${VW}x${VH}.png`);
    await page.screenshot({ path: shot });
    log(`Shot: ${shot}`);

    result.viewports.push({
      viewport: `${VW}x${VH}`,
      spec: last.spec,
      hero: last.hero,
      classes: aggregate(last.figures.flatMap((f) => [f])),
      // Streuung über die Stichproben (Median je Sample, dann min/max):
      sampleMedians: samples.map((s) => {
        const fr = s.figures.filter((f) => f.kind === "enemy").map((f) => f.heightFrac * 100).sort((a, b) => a - b);
        return fr.length ? Number(fr[Math.floor(fr.length / 2)].toFixed(2)) : null;
      }),
      bossAlive,
      pixelScan: scan,
      shot,
    });
    log(
      `Viewport ${VW}x${VH}: widthM=${last.spec.widthM.toFixed(1)} heightM=${last.spec.heightM.toFixed(1)} ` +
        `klassen=${Object.keys(aggregate(last.figures)).join(",")}`,
    );
    await ctx.close();
  }

  result.pass =
    result.rendererValid &&
    result.errors.length === 0 &&
    result.viewports.length === 2 &&
    result.viewports.every((v) => Object.keys(v.classes).length >= 3 && v.bossAlive > 0);

  writeFileSync(OUT, JSON.stringify(result, null, 2));
  log(`Beleg: ${OUT}`);
  log(`PASS=${result.pass} (errors=${result.errors.length})`);
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  try {
    writeFileSync(OUT, JSON.stringify(result, null, 2));
  } catch { /* ignorance */ }
  console.error(`[m11-kamera-zielbild] FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  vite.kill("SIGTERM");
}

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/main.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

async function loadPlaywright() {
  try {
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    return require("playwright");
  } catch {
    return await import("/usr/lib/node_modules/playwright/index.mjs");
  }
}

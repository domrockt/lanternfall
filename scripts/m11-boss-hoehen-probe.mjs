#!/usr/bin/env node
/**
 * m11-boss-hoehen-probe.mjs — Lane m11-render3d-boss-hoehen (K1/K4).
 *
 * Misst alle 6 Bosse am echten Game-Entry (src/render3d/index.html?sim=bind —
 * main.ts, kein Probe-Doppelbau):
 * - Je Boss: Welthöhe (heightM der gerenderten Billboard-Quadrate =
 *   Render-Wahrheit aus dem Atlas-Manifest) + Bildhöhe-% (NDC-Projektion
 *   über __lf3d.kamera.figures()) bei dist ~25 (Bosse spawnen am
 *   Spieler-Ring, Beleg m11-render3d-kamera-zielbild after.json:
 *   moor_queen camDistMed 24,99 m).
 * - K4 (nur messen): sichtbare Sprite-Pixelgröße im Framebuffer
 *   (2d-Canvas-Readback, ?probe=1 → preserveDrawingBuffer) vs. CELL_PX 96
 *   (forge-Manifest 96 px/8×8) — sichtbares Pixelieren bei der neuen
 *   Screen-Größe?
 * - WebGL-Renderer-String (Pflicht; SwiftShader/llvmpipe = ungültig).
 *
 * KEIN FPS-Budget → kein flock. Aufruf:
 *   node scripts/m11-boss-hoehen-probe.mjs [--label ist|soll]
 *       [--out ~/games/.evidence/m11-render3d-boss-hoehen/<label>.json]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "ist");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-render3d-boss-hoehen");
const OUT = resolve(arg("out", join(EVIDENCE_DIR, `${LABEL}.json`)));
const PORT = 5450 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-boss-hoehen] ${m}`);

// Boss-Reihenfolge = BOSSES-Index (src/data/bosses.ts) = spawn(i).
const BOSS_ORDER = [
  "moor_queen",
  "bone_lord",
  "pale_shepherd",
  "bell_golem",
  "coven",
  "hollow_king",
];

const result = {
  script: "scripts/m11-boss-hoehen-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host&probe=1",
  rendererString: null,
  rendererValid: false,
  errors: [],
  bossOrder: BOSS_ORDER,
  viewports: [],
  pass: false,
};

/** Aggregation je Boss-Klasse: min/median/max Bildhöhe-% + camDist. */
function aggregateBosses(figures) {
  const byBoss = new Map();
  for (const f of figures) {
    if (f.kind !== "boss") continue;
    if (!byBoss.has(f.classId)) byBoss.set(f.classId, []);
    byBoss.get(f.classId).push(f);
  }
  const out = {};
  for (const [classId, list] of byBoss) {
    const fr = list.map((f) => f.heightFrac * 100).sort((a, b) => a - b);
    const dm = list.map((f) => f.camDistM).sort((a, b) => a - b);
    out[classId] = {
      n: list.length,
      heightM: Number(list[0].heightM.toFixed(3)),
      minPct: Number(fr[0].toFixed(2)),
      medPct: Number(fr[Math.floor(fr.length / 2)].toFixed(2)),
      maxPct: Number(fr[fr.length - 1].toFixed(2)),
      camDistMedM: Number(dm[Math.floor(dm.length / 2)].toFixed(2)),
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host&probe=1`, {
    waitUntil: "load",
  });
  await page.waitForFunction(() => window.__lf3d && window.__lf3d.simSource?.injected, null, {
    timeout: 60000,
  });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  // Alle 6 Bosse nacheinander spawnen (Slots 0..5, Debug-Hook v1) und kurz
  // anlaufen lassen — sie spawnen am Spieler-Ring (dist ~25).
  const spawned = [];
  for (let i = 0; i < BOSS_ORDER.length; i++) {
    const alive = await page.evaluate((idx) => window.__lf3d.bosses?.spawn(idx) ?? -1, i);
    spawned.push({ index: i, id: BOSS_ORDER[i], aliveAfterSpawn: alive });
    await new Promise((r) => setTimeout(r, 800));
  }
  result.spawned = spawned;
  await new Promise((r) => setTimeout(r, 3000));
  log(`Bosse gespawnt: ${spawned.map((s) => `${s.id}=${s.aliveAfterSpawn}`).join(",")}`);

  for (const [VW, VH] of [
    [1280, 720],
    [960, 540],
  ]) {
    await page.setViewportSize({ width: VW, height: VH });
    await new Promise((r) => setTimeout(r, 1500)); // Resize-Handler

    // Stichproben: 10 Frames über ~2 s (Bosse bewegen sich → Streuung).
    const samples = [];
    for (let i = 0; i < 10; i++) {
      samples.push(
        await page.evaluate(() => ({
          spec: window.__lf3d.kamera.spec(),
          figures: window.__lf3d.kamera.figures(),
        })),
      );
      await new Promise((r) => setTimeout(r, 200));
    }
    const last = samples[samples.length - 1];

    // K4-Beleg: echte Pixel-Bounding-Box im Framebuffer für den dem Spieler
    // nächsten Boss — Quad-Pixelhöhe (NDC-Projektion) vs. sichtbare Pixel.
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
      const boss = figs
        .filter((f) => f.kind === "boss" && f.camDistM < 150)
        .sort((a, b) => a.camDistM - b.camDistM)[0] ?? null;
      if (!boss) return [];
      const expected = boss.heightFrac * h; // Quad-Höhe in Framebuffer-px
      const bbox = scanAt(boss.ndcX, boss.ndcY, expected / 2);
      return [{ name: boss.classId, quadHpx: Number(expected.toFixed(1)), pixelBBox: bbox }];
    });

    // Screenshot (evidence — Baseline/After, NICHT Abnahme).
    const shot = join(EVIDENCE_DIR, `${LABEL}-${VW}x${VH}.png`);
    await page.screenshot({ path: shot });
    log(`Shot: ${shot}`);

    result.viewports.push({
      viewport: `${VW}x${VH}`,
      spec: last.spec,
      bosses: aggregateBosses(last.figures),
      pixelScan: scan,
      shot,
    });
    log(
      `Viewport ${VW}x${VH}: bosse=` +
        Object.entries(aggregateBosses(last.figures))
          .map(([k, v]) => `${k}:${v.medPct}%@${v.camDistMedM}m`)
          .join(" "),
    );
  }

  const finalBosses = result.viewports[0]?.bosses ?? {};
  result.pass =
    result.rendererValid &&
    result.errors.length === 0 &&
    result.viewports.length === 2 &&
    BOSS_ORDER.every((id) => finalBosses[id]?.n >= 1);

  writeFileSync(OUT, JSON.stringify(result, null, 2));
  log(`Beleg: ${OUT}`);
  log(`PASS=${result.pass} (errors=${result.errors.length})`);
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  try {
    writeFileSync(OUT, JSON.stringify(result, null, 2));
  } catch { /* ignorieren */ }
  console.error(`[m11-boss-hoehen] FAIL: ${e?.message ?? e}`);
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

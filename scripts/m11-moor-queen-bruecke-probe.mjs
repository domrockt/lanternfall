#!/usr/bin/env node
/**
 * m11-assets-moor-queen-bruecke — Ist-/Nachher-Messung der moor_queen-Anzeige.
 *
 *   node scripts/m11-moor-queen-bruecke-probe.mjs --label before   # x2-v1-Bruecke
 *   node scripts/m11-moor-queen-bruecke-probe.mjs --label after    # Forge-Atlas
 *
 * Misst am ECHTEN Game-Entry (src/render3d/index.html?sim=bind&probe=1, main.ts):
 * - moor_queen (Boss-Slot 0) wird per Debug-Hook gespawnt, Bildhöhe-% kommt aus
 *   __lf3d.kamera.figures() (NDC-Projektion des Billboard-Quadrats).
 * - quadHpx = heightFrac × Framebuffer-Höhe (720p res=host, 1600p res=native).
 * - Faktor vs. Zelle (manifest.cellPx) UND vs. effektivem Quelltexel
 *   (v1-Brücke: cellPx/2 = 56-px-Original, Forge: cellPx) — die x2-Brücke
 *   wird erst über den Quelltexel sichtbar.
 * - Pixel-Bounding-Box als Gegenprobe (Canvas-Readback, ?probe=1).
 * - rendererString-Pflicht (SwiftShader/llvmpipe = ungültig), 0 JS-Fehler.
 *
 * Screenshots + JSON sind Belege (NICHT Abnahme) → ~/games/.evidence/...
 * Kein FPS-Lauf → kein flock.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE_DIR = join(homedir(), "games/.evidence/m11-assets-moor-queen-bruecke");
const OUT = resolve(arg("out", join(EVIDENCE_DIR, `${LABEL}.json`)));
const PORT = 5510 + Math.floor(Math.random() * 60);
const BOSS_INDEX = 0; // BOSS_IDS[0] = moor_queen
const BOSS_ID = "moor_queen";

const log = (m) => console.log(`[moor-queen-bruecke] ${m}`);

const manifestPath = join(REPO, "public/v2/bosses", BOSS_ID, "boss.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
/** Effektives Quelltexel: die v1-Brücke liegt als ×2-nearest-Atlas (cellPx 112 = 2×56). */
const SOURCE_TEXEL_PX = manifest.source === "v1-sprite" ? manifest.cellPx / 2 : manifest.cellPx;

const result = {
  script: "scripts/m11-moor-queen-bruecke-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  boss: BOSS_ID,
  manifest: {
    source: manifest.source,
    cellPx: manifest.cellPx,
    cols: manifest.cols,
    rows: manifest.rows,
    framesPerDir: manifest.framesPerDir,
    job: manifest.job ?? null,
  },
  sourceTexelPx: SOURCE_TEXEL_PX,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  viewports: [],
  pass: false,
};

/** Median einer Zahlliste (sortiert, gerade Länge = Mittel der zwei Mittleren). */
function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

/** Sicht-Beleg: der Boss-Layer im Probe-Boot (WorldField + LightsRig, Kamera
 * rahmt moor_queen) — derselbe Renderer/Shader wie im Spiel, ohne dass der
 * Game-Kamera-Winkel (Spawn-Ring seitlich) den Boss aus dem Frame schiebt. */
const VISUAL_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { bootBossesProbe } from "/src/render3d/bosses.ts";
bootBossesProbe();
</script></body></html>`;

async function captureVisual() {
  const { chromium } = await import("/usr/lib/node_modules/playwright/index.mjs");
  const browser2 = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const errors = [];
  try {
    for (const [W, H] of [
      [1280, 720],
      [2560, 1600],
    ]) {
      const ctx = await browser2.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      await ctx.route("**/src/render3d/index.html*", (route) =>
        route.fulfill({ status: 200, contentType: "text/html", body: VISUAL_HTML }),
      );
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(`console: ${m.text()}`);
      });
      await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
      await page.waitForFunction(() => window.__lf3d && window.__lf3d.bossReady, null, { timeout: 60000 });
      const ready = await page.evaluate(() => window.__lf3d.bossReady);
      if (!ready.loaded.includes(BOSS_ID)) throw new Error(`${BOSS_ID} fehlt in bossReady: ${ready.loaded.join(",")}`);
      await page.evaluate((id) => window.__lf3d.setView(id), BOSS_ID);
      await new Promise((r) => setTimeout(r, 1200));
      const shot = join(EVIDENCE_DIR, `${LABEL}-visual-${BOSS_ID}-${W}x${H}.png`);
      await page.screenshot({ path: shot });
      log(`Visual: ${shot}`);
      await ctx.close();
    }
  } finally {
    await browser2.close();
  }
  result.visualJsErrors = errors;
}


async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`);
      if (r.ok) return;
    } catch {
      /* warten */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite nicht erreichbar");
}

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  const { chromium } = await import("/usr/lib/node_modules/playwright/index.mjs");
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });

  // 720p = Host-Stufe, 1600p = Geräte-/Native-Stufe (Redmi Pad 2560×1600).
  for (const [W, H, resStage] of [
    [1280, 720, "host"],
    [2560, 1600, "native"],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=${resStage}&probe=1`, {
      waitUntil: "load",
    });
    await page.waitForFunction(() => window.__lf3d && window.__lf3d.simSource?.injected, null, {
      timeout: 60000,
    });
    if (W === 1280) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
      log(`Renderer: ${result.rendererString}`);
    }

    await page.evaluate((i) => window.__lf3d.bosses?.spawn(i), BOSS_INDEX);
    await new Promise((r) => setTimeout(r, 2500));

    // 5 Stichproben über ~1 s (Boss bewegt sich → Streuung dokumentieren).
    const samples = [];
    for (let i = 0; i < 5; i++) {
      samples.push(
        await page.evaluate((id) => {
          const figs = window.__lf3d.kamera.figures();
          const b = figs.filter((f) => f.kind === "boss" && f.classId === id).sort((a, c) => a.camDistM - c.camDistM)[0];
          if (!b) return null;
          return {
            heightFrac: b.heightFrac,
            heightM: b.heightM,
            ndcX: b.ndcX,
            ndcY: b.ndcY,
            camDistM: b.camDistM,
          };
        }, BOSS_ID),
      );
      await new Promise((r) => setTimeout(r, 200));
    }
    const valid = samples.filter(Boolean);
    if (!valid.length) throw new Error(`${BOSS_ID} nicht in figures() (Slot ${BOSS_INDEX})`);
    const last = valid[valid.length - 1];

    // Gegenprobe: sichtbare Pixel-Bounding-Box um die erwartete Quad-Mitte.
    const pixelBBox = await page.evaluate(
      ({ ndcX, ndcY, halfPx }) => {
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
        const cx = Math.round(((ndcX + 1) / 2) * w);
        const cy = Math.round(((1 - ndcY) / 2) * h);
        const r = Math.max(Math.round(halfPx * 1.6), 20);
        const border = [];
        for (let x = cx - r; x <= cx + r; x += 2) border.push(px(x, cy - r), px(x, cy + r));
        for (let y = cy - r; y <= cy + r; y += 2) border.push(px(cx - r, y), px(cx + r, y));
        border.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
        const bg = border[Math.floor(border.length / 2)];
        let x0 = w;
        let x1 = -1;
        let y0 = h;
        let y1 = -1;
        for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
          for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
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
          x0,
          y0,
          x1,
          y1,
          cx,
          cy,
          wPx: x1 - x0 + 1,
          hPx: y1 - y0 + 1,
          hPct: Number((((y1 - y0 + 1) / h) * 100).toFixed(2)),
        };
      },
      { ndcX: last.ndcX, ndcY: last.ndcY, halfPx: (last.heightFrac * H) / 2 },
    );

    const shot = join(EVIDENCE_DIR, `${LABEL}-${W}x${H}.png`);
    await page.screenshot({ path: shot });
    log(`Shot: ${shot}`);

    const pcts = valid.map((s) => s.heightFrac * 100);
    const quadHpxMed = Number((median(pcts) / 100 * H).toFixed(1));
    const entry = {
      viewport: `${W}x${H}`,
      resStage,
      framebuffer: [W, H],
      heightPctSamples: pcts.map((p) => Number(p.toFixed(3))),
      heightM: last.heightM,
      camDistM: Number(last.camDistM.toFixed(2)),
      quadHpx: quadHpxMed,
      factorVsCell: Number((quadHpxMed / manifest.cellPx).toFixed(3)),
      sourceTexelPx: SOURCE_TEXEL_PX,
      factorVsSourceTexel: Number((quadHpxMed / SOURCE_TEXEL_PX).toFixed(3)),
      pixelBBox,
      shot,
    };
    result.viewports.push(entry);
    log(
      `${W}x${H} (${resStage}): quad ${entry.quadHpx}px, Faktor/Zelle(${manifest.cellPx}) ${entry.factorVsCell}×, ` +
        `Faktor/Quelltexel(${SOURCE_TEXEL_PX}) ${entry.factorVsSourceTexel}×, bbox ${pixelBBox?.hPx ?? "-"}px`,
    );
    result.jsErrors.push(...errors);
    await ctx.close();
  }

  await captureVisual();

  result.pass =
    result.rendererValid &&
    result.jsErrors.length === 0 &&
    (result.visualJsErrors ?? []).length === 0 &&
    result.viewports.length === 2 &&
    result.viewports.every((v) => v.quadHpx > 0);

  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${OUT}`);
  log(`PASS=${result.pass} (errors=${result.jsErrors.length})`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);
  if (result.jsErrors.length) throw new Error(`JS-Fehler: ${result.jsErrors.join(" | ")}`);
} finally {
  if (browser) await browser.close();
  vite.kill();
}

#!/usr/bin/env node
/**
 * Lane m11-ladezeit-atlasbake — host-seitige Stufen-Probe (K1/K5).
 *
 *   node scripts/m11-ladezeit-atlasbake-probe.mjs --tag before
 *   node scripts/m11-ladezeit-atlasbake-probe.mjs --tag after
 *
 * Bootet das Spiel (statischer dist-Build, Desktop-Chrome) 3x frisch, wartet
 * bis der Ladescreen durch ist (titleRendered) und misst je Lauf:
 *   - Stufen-Dauern "fx" (createFxTextures) und "runtime-atlas"
 *     (buildRuntimeAtlas) aus window.__bootTimings.tasks (gleiche Quelle wie
 *     das Geraet-Probe scripts/m11-ladezeit-probe.mjs),
 *   - die Phasen-Zerlegung aus den Breakdown-Hooks
 *     (globalThis.__lfFxBreakdown / __lfAtlasBreakdown),
 *   - Bitgleich-Anker: Pixel-Hash JEDES hot-key-Frames, einmal gelesen an der
 *     QUELL-Textur und einmal an seiner Region im gebauten runtime_atlas
 *     (vorher/nachher vergleichbar, auch wenn sich das Layout verschiebt),
 *     plus ein Aggregat-Hash ueber beide Listen.
 * Ergebnis: Median/p95 ueber 3 Laeufe als JSON nach
 * ~/games/.evidence/m11-ladezeit-atlasbake/<tag>.json. Deterministisch bis auf
 * die Zeitmessung (kein Zeitstempel im Anker, sortierte Arrays).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const RUNS = Number(argOf("runs", "3"));
const TAG = argOf("tag", "before");
const OUT = argOf("out", join(homedir(), "games/.evidence/m11-ladezeit-atlasbake"));
mkdirSync(OUT, { recursive: true });

ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();

/** Ein Lauf: frische Seite, booten, messen. */
async function oneRun(n) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });
  let r = null;
  try {
    await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=1&run=${n}`);
    await page.waitForFunction(() => Boolean(window.__game), { timeout: 20000 });
    await waitForScene(page, "title");
    await page.waitForFunction(
      () => Boolean(window.__bootTimings && window.__bootTimings.titleRendered),
      { timeout: 60000 },
    );
    // Settle-Wait: Der Atlas-Canvas ist GPU-backed; ein sofortiger
    // getImageData-Readback kann einen un-committed Raster-Zustand treffen
    // (Beleg K2: telegraph_disc-Zelle liest sich frueher anders als 2 s
    // spaeter, settled == Vorher-Wert). 2 s warten, dann hashen.
    await new Promise((r) => setTimeout(r, 2000));
    r = await page.evaluate(() => {
      // djb2-artiger Hash ueber eine Zeichenkette (wie src/gfx/gen-fx.ts).
      const strHash = (s) => {
        let h1 = 5381;
        let h2 = 52711;
        for (let i = 0; i < s.length; i++) {
          h1 = ((h1 << 5) + h1 + s.charCodeAt(i)) | 0;
          h2 = ((h2 << 5) + h2 + s.charCodeAt(i) * 31) | 0;
        }
        return `${h1 >>> 0}:${h2 >>> 0}`;
      };
      // Pixel-Hash einer Frame-Region eines Canvas (getImageData EINMAL je Canvas).
      const dataCache = new WeakMap();
      const regionHash = (canvas, cutX, cutY, w, h) => {
        if (!canvas || !(canvas instanceof HTMLCanvasElement)) return null;
        let d = dataCache.get(canvas);
        if (!d) {
          const ctx = canvas.getContext("2d");
          if (!ctx || canvas.width <= 0 || canvas.height <= 0) return null;
          d = ctx.getImageData(0, 0, canvas.width, canvas.height);
          dataCache.set(canvas, d);
        }
        if (w <= 0 || h <= 0) return null;
        let h1 = 5381;
        let h2 = 52711;
        for (let y = cutY; y < cutY + h; y++) {
          let i = (y * canvas.width + cutX) * 4;
          for (let x = 0; x < w; x++, i += 4) {
            h1 = ((h1 << 5) + h1 + d.data[i]) | 0;
            h1 = ((h1 << 5) + h1 + d.data[i + 1]) | 0;
            h1 = ((h1 << 5) + h1 + d.data[i + 2]) | 0;
            h1 = ((h1 << 5) + h1 + d.data[i + 3]) | 0;
            h2 = ((h2 << 5) + h2 + (d.data[i] * 31 + d.data[i + 1] * 7 + d.data[i + 2] * 3 + d.data[i + 3])) | 0;
          }
        }
        return `${w}x${h}:${h1 >>> 0}:${h2 >>> 0}`;
      };

      const tm = window.__game.textures;
      const tasks = (window.__bootTimings?.tasks ?? []).map((t) => ({ label: t.label, ms: t.ms }));
      const fxTask = tasks.find((t) => t.label === "fx") ?? null;
      const atlasTask = tasks.find((t) => t.label === "runtime-atlas") ?? null;

      const fx = window.__lfFxBreakdown ?? null;
      const at = window.__lfAtlasBreakdown ?? null;

      // Bitgleich-Anker: hot keys = Atlas-Frame-Keys. Je Key Quelle-Region
      // UND Atlas-Region hashen; Aggregat ueber sortierte Listen.
      const atlas = tm.get("runtime_atlas");
      const frames = atlas
        ? Object.entries(atlas.frames)
            .filter(([name]) => name !== "__BASE")
            .map(([name, f]) => ({
              key: name,
              x: f.cutX ?? f.x, y: f.cutY ?? f.y,
              w: f.cutWidth ?? f.width, h: f.cutHeight ?? f.height,
            }))
            .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        : [];
      const atlasCanvas0 = atlas ? atlas.getSourceImage() : null;
      // WebGL-Registrierungspfad (K2 atlasbake): Quelle ist ein GL-Wrapper,
      // der CPU-Canvas haengt an __lfAtlasCanvas (Probe-Hook in atlas.ts).
      const atlasCanvas = (atlasCanvas0 && atlasCanvas0 instanceof HTMLCanvasElement)
        ? atlasCanvas0
        : ((window.__lfAtlasCanvas ?? null));
      // Doppel-Leselauf: der ERSTE getImageData-Readback eines GPU-backed
      // Canvas kann einen veralteten Raster-Snapshot liefern (K2-Beleg:
      // ohne den Flush des alten CanvasTexture-Konstruktors las sich die
      // telegraph_disc-Zelle im ersten Read anders als 2 s spaeter). Erster
      // Read = Flush, zweiter Read = gueltiger Zustand.
      if (atlasCanvas) atlasCanvas.getContext("2d").getImageData(0, 0, atlasCanvas.width, atlasCanvas.height);
      const sourceHashes = [];
      const atlasHashes = [];
      for (const f of frames) {
        const tex = tm.get(f.key);
        const src = tex ? tex.getSourceImage() : null;
        const frame = tex ? tex.get() : null;
        sourceHashes.push(`${f.key}:${frame ? regionHash(src, frame.cutX, frame.cutY, frame.width, frame.height) : "none"}`);
        atlasHashes.push(`${f.key}:${regionHash(atlasCanvas, f.x, f.y, f.w, f.h)}`);
      }
      return {
        stageMs: {
          fx: fxTask ? fxTask.ms : -1,
          "runtime-atlas": atlasTask ? atlasTask.ms : -1,
        },
        fx,
        atlas: at,
        anchor: {
          hotKeys: frames.length,
          sourceAggregate: strHash(sourceHashes.join("|")),
          atlasAggregate: strHash(atlasHashes.join("|")),
          sourceHashes,
          atlasHashes,
        },
        atlasSize: atlasCanvas ? { w: atlasCanvas.width, h: atlasCanvas.height } : null,
        textureCount: tm.getTextureKeys().length,
        titleRendered: window.__bootTimings?.titleRendered ?? -1,
        renderer: (() => {
          const gl = document.createElement("canvas").getContext("webgl");
          if (!gl) return "none";
          const ext = gl.getExtension("WEBGL_debug_renderer_info");
          return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
        })(),
      };
    });
  } finally {
    await page.close();
  }
  return { ...r, jsErrors };
}

const runs = [];
for (let n = 1; n <= RUNS; n++) {
  const r = await oneRun(n);
  runs.push(r);
  console.log(`[probe] Lauf ${n}/${RUNS}: fx ${r.stageMs.fx.toFixed(1)} ms | runtime-atlas ${r.stageMs["runtime-atlas"].toFixed(1)} ms | hotKeys ${r.anchor.hotKeys} | src ${r.anchor.sourceAggregate} | atlas ${r.anchor.atlasAggregate} | jsErrors ${r.jsErrors.length}`);
}
await browser.close();
server.stop?.();

// --- Median + p95 (max bei n=3) --------------------------------------------
const stat = (values) => {
  const v = [...values].sort((a, b) => a - b);
  const median = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return { median, p95: v[Math.min(v.length - 1, Math.ceil(v.length * 0.95) - 1)], max: v[v.length - 1], runs: v };
};

const anchorsIdentical = runs.every(
  (r) => r.anchor.sourceAggregate === runs[0].anchor.sourceAggregate
      && r.anchor.atlasAggregate === runs[0].anchor.atlasAggregate,
);

const report = {
  tag: TAG,
  ts: new Date().toISOString(),
  protocol: "K1 m11-ladezeit-atlasbake: host-seitig (Desktop-Chrome, dist-Build), 3 frische Boote, Stufen aus __bootTimings.tasks, Breakdown-Hooks, Bitgleich-Anker = Pixel-Hash aller hot-key-Frames (Quelle + Atlas-Region).",
  runs,
  summary: {
    fx: stat(runs.map((r) => r.stageMs.fx)),
    "runtime-atlas": stat(runs.map((r) => r.stageMs["runtime-atlas"])),
    anchors_identical_across_runs: anchorsIdentical,
    js_errors_total: runs.reduce((s, r) => s + r.jsErrors.length, 0),
    textureCount: runs[0].textureCount,
    atlasSize: runs[0].atlasSize,
    renderer: runs[0].renderer,
  },
};

const outPath = join(OUT, `${TAG}.json`);
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`[probe] Bericht: ${outPath}`);
console.log(`[probe] fx        median ${report.summary.fx.median.toFixed(1)} ms, p95 ${report.summary.fx.p95.toFixed(1)} ms`);
console.log(`[probe] runtime-atlas median ${report.summary["runtime-atlas"].median.toFixed(1)} ms, p95 ${report.summary["runtime-atlas"].p95.toFixed(1)} ms`);
console.log(`[probe] Anker identisch ueber Laeufe: ${anchorsIdentical} | jsErrors ${report.summary.js_errors_total} | renderer ${report.summary.renderer}`);

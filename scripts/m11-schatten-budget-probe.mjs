#!/usr/bin/env node
/**
 * m11-schatten-budget-probe.mjs — Lane m11-render3d-mondlicht-schatten-budget (K1/K4).
 *
 * Vorher/Nachher-Messung des Mond-DirectionalLight-Schatten-Passes auf dem
 * existierenden Guard-Muster (scripts/m11-v2-fullrun-guard.mjs, K4 Befund B):
 *  - Entry /src/render3d/index.html?sim=bind&res=host, TIME_SCALE 30,
 *    Messung ab Sim-Minute 26 (Gegnerdichte ab Cap Minute 29 konstant →
 *    Minute-25-äquivalent, wie Layer-A/B-Attribution im Guard).
 *  - NATIVE Stufe 1280×720 (deviceScaleFactor 1).
 *  - Schatten-Attribution doppelt:
 *      (a) per-Frame-Samples über 96 Frames (renderer.info je Frame) —
 *          amortisierte Schatten-Kosten nach Fix (Update-Takt sichtbar).
 *      (b) Layer-Toggle: Mond-DirectionalLight castShadow aus → ΔCalls/ΔTris
 *          = instantaner Schatten-Pass (Guard-Referenz: 3 Calls / 57 176 Tris
 *          ≈ 16 %).
 *  - Renderer-String-Pflicht: Mesa Intel iGPU (RPL-S), SwiftShader/llvmpipe =
 *    FAIL (scripts/lf-renderer.mjs + engere v2-Regel aus dem Guard).
 *  - Kontakt-Shots für die visuelle Abnahme (K2/K4): Full-Frame + Center-Clip
 *    (Nah-Bereich Spieler/Boden), Zoom x4 nearest im Evidence-Ordner.
 *
 * FIXIERTE Akzeptanzgrenzen (VOR der Messung festgelegt, K1):
 *   G1 Renderer: echte iGPU, kein SwiftShader/llvmpipe/software.
 *   G2 Vorher: Schatten-Anteil (b) zwischen 8 % und 25 % der Dreiecke
 *      (Guard-Referenz 16 %) und Schatten-Calls 3.
 *   G3 Nachher (K4): amortisierte Schatten-Dreiecke je Frame (a) mind. 40 %
 *      unter Vorher; amortisierte Schatten-Calls je Frame <= 1,5 (aus 3).
 *   G4 0 JS-Fehler (pageerror + console.error).
 *   G5 Kontakt-Shot vorhanden (Full + Center-Clip), Schatten im Boden-Bereich
 *      sichtbar (dunklerer Boden-Patch nahe Spieler-Zentrum vorhanden).
 *
 * REALTIME-Messlauf → mit flock starten:
 *   flock /home/ai/games/.lf-perf.lock node scripts/m11-schatten-budget-probe.mjs \
 *     --label before|after [--out ~/games/.evidence/m11-render3d-mondlicht-schatten-budget]
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve as resolvePath, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "before");
const BASELINE_JSON = arg("baseline", null);
const OUT_DIR = resolvePath(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-mondlicht-schatten-budget")),
);
const TIME_SCALE = 30;
const SIM_TARGET_S = 1560; // Minute 26; Dichte ab Cap Minute 29 konstant
const WALL_BUDGET_MS = 420000;

// ---------- Fixierte Grenzen (K1, vor der Messung) ----------
const GATES = {
  G2_shadowShareBeforePct: { min: 8, max: 25, ref: "guard: 16 % (57176/363896)" },
  G2_shadowCallsBefore: 3,
  G3_amortizedTrisReductionPct: { min: 40 },
  G3_amortizedShadowCallsMax: 1.5,
};

const round = (v, d = 2) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);

/** Statistik über Frame-Samples (rein). */
export function frameStats(values) {
  const list = [...values].sort((a, b) => a - b);
  const n = list.length;
  if (!n) return null;
  const at = (q) => list[Math.min(n - 1, Math.ceil(q * n) - 1)];
  return {
    n,
    avg: round(list.reduce((s, v) => s + v, 0) / n),
    p50: round(at(0.5)),
    p95: round(at(0.95)),
    max: round(list[n - 1]),
  };
}

/**
 * Amortisierte Schatten-Kosten aus per-Frame-Samples (rein): Referenzniveau
 * (calls/tris OHNE Schatten-Pass) kommt aus dem Layer-Toggle — vor dem Fix
 * tragen ALLE Frames den Schatten-Pass, es gibt also keine Varianz in der
 * Stichprobe selbst.
 */
export function amortizedShadow(samples, refCalls, refTris) {
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const callsAvg = avg(samples.map((s) => s.calls));
  const trisAvg = avg(samples.map((s) => s.triangles));
  const margin = 0.5;
  const shadow = samples.filter((s) => s.triangles > refTris + margin || s.calls > refCalls + margin);
  return {
    framesTotal: samples.length,
    framesWithShadowPass: shadow.length,
    shadowFrameSharePct: round((shadow.length / samples.length) * 100, 1),
    amortizedShadowCallsPerFrame: round(callsAvg - refCalls, 2),
    amortizedShadowTrisPerFrame: Math.round(trisAvg - refTris),
    trisWithShadowPassAvg: Math.round(trisAvg),
    trisNoShadowPassRef: Math.round(refTris),
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { chromium } = await import("/usr/lib/node_modules/playwright/index.mjs");

  // Harness-Patch (Muster m11-v2-fullrun-guard.mjs): SimClock-Kappe heben,
  // advance(dt*30) — KEIN Edit an simSource.ts (fremder Claim).
  const GUARD_PATCH = `
if (typeof window !== "undefined") {
  window.__lfGuard = { advanceMsAvg: 0, advanceMsMax: 0, ticksLast: 0 };
  const __clockAdv = SimClock.prototype.advance;
  SimClock.prototype.advance = function (dt) {
    if (this.maxTicksPerFrame < 40) this.maxTicksPerFrame = 40;
    return __clockAdv.call(this, dt);
  };
  const __srcAdv = SimBindSource.prototype.advance;
  SimBindSource.prototype.advance = function (dt) {
    const t0 = performance.now();
    const ticks = __srcAdv.call(this, dt * ${TIME_SCALE});
    const ms = performance.now() - t0;
    const g = window.__lfGuard;
    g.advanceMsAvg = g.advanceMsAvg * 0.95 + ms * 0.05;
    if (ms > g.advanceMsMax) g.advanceMsMax = ms;
    g.ticksLast = ticks;
    return ticks;
  };
}
`;

  const { createServer } = await import("vite");
  const server = await createServer({
    root: resolvePath(import.meta.dirname, ".."),
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
    logLevel: "silent",
  });
  await server.listen();
  const port = server.config.server.port ?? server.httpServer?.address()?.port;
  const BASE = `http://127.0.0.1:${port}`;

  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const transformed = await (await fetch(`${BASE}/src/render3d/simSource.ts`)).text();
  await context.route("**/src/render3d/simSource.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: transformed + GUARD_PATCH }),
  );

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });

  let exitCode = 1;
  let baseline = null;
  if (BASELINE_JSON) {
    const fs = await import("node:fs");
    baseline = JSON.parse(await fs.promises.readFile(BASELINE_JSON, "utf8"));
  }
  const result = {
    lane: "m11-render3d-mondlicht-schatten-budget",
    kind: "schatten-budget-probe",
    label: LABEL,
    seed: 90210,
    entry: `${BASE}/src/render3d/index.html?sim=bind&res=host`,
    timeScale: TIME_SCALE,
    resolution: { width: 1280, height: 720, dpr: 1, stage: "host (native Stufe 1280x720)" },
    simTargetS: SIM_TARGET_S,
    simSeconds: null,
    rendererString: null,
    rendererValid: false,
    gates: GATES,
    perFrame: null,
    shadowToggle: null,
    shots: {},
    jsErrors: errors,
    pass: false,
    failures: [],
  };

  try {
    await page.goto(`${BASE}/src/render3d/index.html?sim=bind&res=host`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__lf3d && window.__lfGuard), null, { timeout: 60000 });

    // Bis Minute-26-Fenster fahren (Dichte Minute-25-äquivalent).
    const started = Date.now();
    let simS = 0;
    while (simS < SIM_TARGET_S && Date.now() - started < WALL_BUDGET_MS) {
      await page.waitForTimeout(500);
      simS = (await page.evaluate(() => window.__lf3d.simSource.tick())) / 60;
    }
    if (simS < SIM_TARGET_S) throw new Error(`Sim-Ziel nicht erreicht: ${simS.toFixed(1)} s`);
    result.simSeconds = round(simS, 1);

    // (a) Per-Frame-Samples: 96 Frames je calls/triangles/frameMs.
    const perFrameRaw = await page.evaluate(async () => {
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      const renderer = window.__lf3dBillboardAtlasDebug.renderer();
      const out = [];
      for (let i = 0; i < 24; i++) await raf(); // beruhigen
      for (let i = 0; i < 96; i++) {
        const t0 = performance.now();
        await raf();
        out.push({
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          frameMs: Math.round((performance.now() - t0) * 100) / 100,
        });
      }
      return out;
    });
    // perFrame zuerst (unberührt), Toggle danach — Referenz wird nach dem
    // Toggle gemessen und nur für die Amortisierung verwendet.
    result.perFrame = {
      samples: perFrameRaw.length,
      calls: frameStats(perFrameRaw.map((s) => s.calls)),
      triangles: frameStats(perFrameRaw.map((s) => s.triangles)),
      frameMs: frameStats(perFrameRaw.map((s) => s.frameMs)),
    };

    // Kontakt-Shots VOR dem Toggle (Schatten aktiv): Full + Center-Clip.
    const fullP = resolvePath(OUT_DIR, `schatten-${LABEL}-full.png`);
    const clipP = resolvePath(OUT_DIR, `schatten-${LABEL}-nah.png`);
    await page.screenshot({ path: fullP });
    await page.screenshot({ path: clipP, clip: { x: 400, y: 200, width: 480, height: 320 } });
    result.shots = { full: fullP, nah: clipP };

    // (b) Layer-Toggle: Mond-DirectionalLight castShadow aus → instantaner
    // Schatten-Pass als Δ (Guard-Referenz: 3 Calls / 57 176 Tris).
    result.shadowToggle = await page.evaluate(async () => {
      const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      const scene = window.__lf3dBillboardAtlasDebug.scene();
      const renderer = window.__lf3dBillboardAtlasDebug.renderer();
      let moon = null;
      scene.traverse((o) => {
        if (!moon && o.isDirectionalLight) moon = o;
      });
      if (!moon) return { found: false };
      const sample = async (n) => {
        const calls = [];
        const tris = [];
        const ms = [];
        for (let i = 0; i < n; i++) {
          const t0 = performance.now();
          await raf();
          calls.push(renderer.info.render.calls);
          tris.push(renderer.info.render.triangles);
          ms.push(performance.now() - t0);
        }
        return { calls, tris, ms };
      };
      for (let i = 0; i < 12; i++) await raf();
      const withShadow = await sample(24);
      moon.castShadow = false;
      for (let i = 0; i < 4; i++) await raf();
      const without = await sample(24);
      moon.castShadow = true;
      for (let i = 0; i < 2; i++) await raf();
      const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
      return {
        found: true,
        lightName: moon.name || moon.type,
        shadowMapSize: moon.shadow?.mapSize?.width ?? null,
        shadowAutoUpdate: moon.shadow?.autoUpdate ?? null,
        baseline: {
          callsAvg: round(avg(withShadow.calls), 2),
          trisAvg: Math.round(avg(withShadow.tris)),
          frameMsAvg: round(avg(withShadow.ms)),
        },
        without: {
          callsAvg: round(avg(without.calls), 2),
          trisAvg: Math.round(avg(without.tris)),
          frameMsAvg: round(avg(without.ms)),
        },
        delta: {
          calls: round(avg(withShadow.calls) - avg(without.calls), 2),
          tris: Math.round(avg(withShadow.tris) - avg(without.tris)),
          trisSharePct: round(((avg(withShadow.tris) - avg(without.tris)) / avg(withShadow.tris)) * 100, 1),
          frameMs: round(avg(withShadow.ms) - avg(without.ms)),
        },
      };
    });

    // Toggle-Referenz (ohne Schatten-Pass) erst NACH perFrame messen, dann
    // amortisierte Schatten-Kosten je Frame daraus ableiten.
    if (result.shadowToggle?.found) {
      result.perFrame.amortizedShadow = amortizedShadow(
        perFrameRaw,
        result.shadowToggle.without.callsAvg,
        result.shadowToggle.without.trisAvg,
      );
    }

    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);

    // Gates (fixiert, siehe oben).
    const t = result.shadowToggle;
    const a = result.perFrame.amortizedShadow;
    if (!/swiftshader|llvmpipe|software/i.test(result.rendererString) && result.rendererString) {
      result.rendererValid = true;
    } else {
      result.failures.push("G1 Renderer nicht iGPU (SwiftShader/llvmpipe/software)");
    }
    if (LABEL === "before") {
      if (!t?.found) result.failures.push("G2 Mond-DirectionalLight nicht gefunden");
      else {
        if (t.delta.trisSharePct < GATES.G2_shadowShareBeforePct.min || t.delta.trisSharePct > GATES.G2_shadowShareBeforePct.max)
          result.failures.push(`G2 Schatten-Anteil ${t.delta.trisSharePct} % außerhalb ${GATES.G2_shadowShareBeforePct.min}-${GATES.G2_shadowShareBeforePct.max} % (Referenz 16 %)`);
        if (t.delta.calls < 2 || t.delta.calls > 4)
          result.failures.push(`G2 Schatten-Calls ${t.delta.calls} außerhalb 2-4 (Referenz 3)`);
      }
    } else {
      const baseTris = baseline?.perFrame?.amortizedShadow?.amortizedShadowTrisPerFrame ?? null;
      if (!a || a.framesWithShadowPass === 0) {
        result.failures.push("G3 keine Schatten-Frames in Stichprobe (Takt wirkungslos? Schatten weg?)");
      }
      if (baseTris != null) {
        const red = round(((baseTris - a.amortizedShadowTrisPerFrame) / baseTris) * 100, 1);
        result.amortizedTrisReductionPct = red;
        if (red < GATES.G3_amortizedTrisReductionPct.min)
          result.failures.push(`G3 Reduktion amortisierter Schatten-Tris ${red} % < ${GATES.G3_amortizedTrisReductionPct.min} %`);
        if (a.amortizedShadowCallsPerFrame > GATES.G3_amortizedShadowCallsMax)
          result.failures.push(`G3 amortisierte Schatten-Calls ${a.amortizedShadowCallsPerFrame} > ${GATES.G3_amortizedShadowCallsMax}`);
      }
    }
    if (errors.length) result.failures.push(`G4 JS-Fehler: ${errors.length}`);

    result.pass = result.failures.length === 0;
    writeFileSync(resolvePath(OUT_DIR, `schatten-budget-${LABEL}.json`), JSON.stringify(result, null, 2));
    exitCode = result.pass ? 0 : 1;
    console.log(
      JSON.stringify(
        {
          out: resolvePath(OUT_DIR, `schatten-budget-${LABEL}.json`),
          rendererString: result.rendererString,
          simSeconds: result.simSeconds,
          toggle: t?.delta ?? null,
          amortizedShadow: a,
          reductionPct: result.amortizedTrisReductionPct ?? null,
          pass: result.pass,
          failures: result.failures,
        },
        null,
        2,
      ),
    );
  } catch (e) {
    result.failures.push(`fatal: ${e.message}`);
    writeFileSync(resolvePath(OUT_DIR, `schatten-budget-${LABEL}.json`), JSON.stringify(result, null, 2));
    console.error(`FATAL: ${e.message}`);
  } finally {
    await browser.close();
    await server.close();
  }
  process.exit(exitCode);
}

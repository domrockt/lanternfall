#!/usr/bin/env node
/**
 * m11-worldfield-nan-probe.mjs — Lane m11-render3d-worldfield-nan-halt (K1/K4).
 *
 * Belegt den Robustheits-Defekt aus `heightNearest`/`chunkAt`
 * (src/render3d/worldfield.ts): nicht-finite Weltpositionen (NaN, ±Infinity,
 * 1e30) landen als Index in `field[]` → `undefined.cx` → TypeError und der
 * Frame-Loop stirbt (main.ts frame() ruft rAF erst am Ende erneut).
 *
 * ZWEI PHASEN, KEINE SHIMS (kein route-Patch, keine Wert-Ersetzung):
 *   1) `direct` — importiert das echte Modul im Vite-Server und speist die
 *      nicht-finiten Werte direkt in heightNearest/cellAt. Beleg: Exception
 *      + Stack mit Datei/Zeile (Vite-served) je Fall.
 *   2) `drift` — echter v2-Entry (src/render3d/index.html?sim=bind) mit
 *      Bot-Drift, Fix-Seed; alle 500 ms Tick/Frame-Zähler. Stirbt der
 *      Frame-Loop (Tick + renderer.info.render.frame stehen), ist der
 *      laufende Frame-Count eingefroren = Loop-Kill-Beleg.
 *   `repro` = direct + loopkill (Beleg-Modus dieses Fixes, Default), `both` = direct + loopkill + drift.
 *
 * Aufruf:
 *   node scripts/m11-worldfield-nan-probe.mjs --tag vorher --phase both
 *   node scripts/m11-worldfield-nan-probe.mjs --tag nachher --phase drift --minutes 10
 *   (FPS wird hier NICHT gemessen — kein flock nötig.)
 *
 * Ergebnis: ~/games/.evidence/m11-render3d-worldfield-nan-halt/<tag>.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const prefix = `--${name}=`;
  const inline = argv.find((a) => a.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};

const TAG = String(argOf("tag", "vorher"));
const OUT = resolve(argOf("out", join(homedir(), "games/.evidence/m11-render3d-worldfield-nan-halt")));
const PHASE = String(argOf("phase", "repro"));
const MINUTES = Number(argOf("minutes", "10")) || 10;
const W = Number(argOf("w", "2560")) || 2560;
const H = Number(argOf("h", "1600")) || 1600;
const OUT_JSON = join(OUT, `${TAG}.json`);

mkdirSync(OUT, { recursive: true });

// Nicht-finite Eingaben laut Briefing + zwei Grenzfälle (groß aber finit).
const CASES = [
  { name: "NaN", wx: Number.NaN, wz: 10 },
  { name: "NaN/NaN", wx: Number.NaN, wz: Number.NaN },
  { name: "+Infinity", wx: Number.POSITIVE_INFINITY, wz: 10 },
  { name: "-Infinity", wx: -40, wz: Number.NEGATIVE_INFINITY },
  { name: "1e30", wx: 1e30, wz: 1e30 },
  { name: "-1e30", wx: -1e30, wz: 1e30 },
  { name: "Kontrolle-mitte", wx: 64.2, wz: 63.7 },
];

const result = {
  script: "scripts/m11-worldfield-nan-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  phase: PHASE,
  shims: [],
  renderer: null,
  rendererValid: null,
  direct: null,
  loopkill: null,
  drift: null,
  jsErrors: [],
};

const server = await createServer({
  root: process.cwd(),
  server: { port: 0, strictPort: false, host: "127.0.0.1" },
  logLevel: "silent",
});
await server.listen();
const port = server.config.server.port ?? server.httpServer?.address()?.port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  args: [
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--use-angle=gles-egl",
    "--disable-gpu-sandbox",
  ],
});

try {
  const context = await browser.newContext({
    viewport: { width: Math.min(W, 1280), height: Math.min(H, 720) },
    deviceScaleFactor: 1,
  });
  // KEINE context.route(...) — der Messpfad ist ungeschminkt (Briefing K1).
  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(String(e.stack ?? e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.jsErrors.push(m.text());
  });

  await page.goto(`${BASE}/src/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  result.renderer = await page.evaluate(() => window.__lf3d?.rendererString ?? "unknown");
  result.rendererValid = !/SwiftShader/i.test(result.renderer);
  await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), { w: W, h: H });
  await page.waitForTimeout(600);

  if (PHASE === "both" || PHASE === "repro" || PHASE === "direct") {
    result.direct = await page.evaluate(async (cases) => {
      const mod = await import("/src/render3d/worldfield.ts");
      const rows = [];
      for (const c of cases) {
        const row = { case: c.name, wx: String(c.wx), wz: String(c.wz) };
        try {
          const h = mod.heightNearest(c.wx, c.wz);
          row.height = h;
          row.heightFinite = Number.isFinite(h);
        } catch (e) {
          row.heightThrew = String(e && e.message ? e.message : e);
          row.heightStack = String(e && e.stack ? e.stack : e)
            .split("\n")
            .slice(0, 4)
            .join(" | ");
        }
        try {
          const k = mod.cellAt(c.wx, c.wz);
          row.cell = k;
        } catch (e) {
          row.cellThrew = String(e && e.message ? e.message : e);
        }
        rows.push(row);
      }
      return rows;
    }, CASES);
  }

  if (PHASE === "both" || PHASE === "repro" || PHASE === "loopkill") {
    // Loop-Kill über den ECHTEN Frame-Pfad: billboards.ts:1435 sampelt
    // heightNearest(sim.x[i], sim.z[i]) je Entität und Frame. Eine Sim-Entität
    // mit nicht-finiter Position genügt also — über die öffentliche Debug-API
    // (src.spawnAt, wie im burst-Probe), KEIN Shim.
    const before = await page.evaluate(() => ({
      frame: window.__lf3d.info.render.frame,
      tick: globalThis.__lf3dSimBind?.source?.tickNow?.() ?? null,
      alive: globalThis.__lf3dSimBind?.source?.aliveCount ?? null,
    }));
    const inject = await page.evaluate(() => {
      const src = globalThis.__lf3dSimBind?.source;
      if (!src?.spawnAt) return { error: "kein spawnAt" };
      try {
        const n = src.spawnAt("bog_rat", Number.NaN, src.py + 40);
        return { spawned: n ?? true, alive: src.aliveCount };
      } catch (e) {
        return { error: String(e && e.message ? e.message : e) };
      }
    });
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => ({
      frame: window.__lf3d.info.render.frame,
      tick: globalThis.__lf3dSimBind?.source?.tickNow?.() ?? null,
      alive: globalThis.__lf3dSimBind?.source?.aliveCount ?? null,
    })).catch((e) => ({ error: String(e) }));
    // Zweite Probe 1,5 s später: wächst der Frame-Zähler weiter?
    await page.waitForTimeout(1500);
    const later = await page.evaluate(() => ({
      frame: window.__lf3d.info.render.frame,
      tick: globalThis.__lf3dSimBind?.source?.tickNow?.() ?? null,
    })).catch((e) => ({ error: String(e) }));
    const err = result.jsErrors[0] ?? null;
    result.loopkill = {
      inject,
      before,
      after,
      later,
      framesAdded: (after.frame ?? 0) - before.frame,
      loopAlive: (later.frame ?? 0) > (after.frame ?? 0),
      error: err,
    };
  }

  if (PHASE === "both" || PHASE === "drift") {
    // Bot-Drift: der Entry läuft mit echter Sim-Time; KEINE Pose-Pin, keine
    // Skalierung, keine Shims. Alle 500 ms Tick + Render-Frame-Zähler.
    const t0 = Date.now();
    const limit = MINUTES * 60 * 1000;
    const samples = [];
    let prev = null;
    let killed = null;
    let lastLoopFrame = 0;
    while (Date.now() - t0 < limit) {
      const s = await page.evaluate(async () => {
        const src = globalThis.__lf3dSimBind?.source;
        // Höhen-Korridor im Live-Pfad: heightNearest an Spielerposition + Umfeld.
        if (!globalThis.__lfWF) globalThis.__lfWF = await import("/src/render3d/worldfield.ts");
        const wf = globalThis.__lfWF;
        // Sim-Positionen sind PIXEL (32 px/m) — worldfield erwartet METER.
        const px = (src?.px ?? 0) / 32, py = (src?.py ?? 0) / 32;
        const hs = [0, 1, 2, 3, 4, 5].map((i) => {
          const dx = [0, 1, -1, 0, 0, 2][i];
          const dz = [0, 0, 0, 1, -1, -2][i];
          return wf.heightNearest(px + dx, py + dz);
        });
        return {
          hMin: Math.min(...hs),
          hMax: Math.max(...hs),
          hFinite: hs.every((v) => Number.isFinite(v)),
          tick: src?.tickNow?.() ?? null,
          frame: window.__lf3d?.info?.render?.frame ?? null,
          alive: src?.aliveCount ?? null,
          px: src?.px ?? null,
          py: src?.py ?? null,
          t: Math.round(performance.now()),
        };
      }).catch((e) => ({ error: String(e) }));
      samples.push(s);
      if (result.jsErrors.length > 0) {
        killed = { reason: "jsError", at: s, error: result.jsErrors[0] };
        break;
      }
      if (prev && s.frame !== null && s.frame === prev.frame && s.tick === prev.tick) {
        killed = { reason: "loopFrozen", at: s, prev };
        break;
      }
      prev = s;
      if (s.frame !== null) lastLoopFrame = s.frame;
      await page.waitForTimeout(500);
    }
    const s0 = samples[0] ?? {};
    const s1 = samples[samples.length - 1] ?? {};
    const finite = (v) => typeof v === "number" && Number.isFinite(v);
    result.drift = {
      minutes: MINUTES,
      samples: samples.length,
      elapsedS: Math.round((Date.now() - t0) / 1000),
      killed,
      frameStart: s0.frame ?? null,
      frameEnd: s1.frame ?? null,
      tickStart: s0.tick ?? null,
      tickEnd: s1.tick ?? null,
      pxRange: [s0.px ?? null, s1.px ?? null],
      nonFinitePlayerSamples: samples.filter((s) => !finite(s.px) || !finite(s.py)).length,
      nonFiniteHeightSamples: samples.filter((s) => s.hFinite === false).length,
      heightCorridor: (() => {
        const hs = samples.filter((s) => finite(s.hMin) && finite(s.hMax));
        if (!hs.length) return null;
        const r3 = (v) => Math.round(v * 1000) / 1000;
        return { min: r3(Math.min(...hs.map((s) => s.hMin))), max: r3(Math.max(...hs.map((s) => s.hMax))) };
      })(),
      firstSample: s0,
      lastSample: s1,
      trail: samples.filter((_, i) => i % 20 === 0).slice(-40),
    };
  }
} catch (e) {
  result.probeError = String(e);
} finally {
  writeFileSync(OUT_JSON, `${JSON.stringify(result, null, 2)}\n`);
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}

const failing = (result.direct ?? []).filter((r) => r.heightThrew || r.heightFinite === false);
console.log(
  JSON.stringify(
    {
      out: OUT_JSON,
      renderer: result.renderer,
      rendererValid: result.rendererValid,
      direct: (result.direct ?? []).map((r) => ({
        case: r.case,
        height: r.height,
        finite: r.heightFinite,
        threw: r.heightThrew ?? null,
        stack: r.heightStack ?? null,
      })),
      directFailing: failing.length,
      loopkill: result.loopkill
        ? {
            inject: result.loopkill.inject,
            framesAdded: result.loopkill.framesAdded,
            loopAlive: result.loopkill.loopAlive,
            error: result.loopkill.error ? String(result.loopkill.error).split("\n")[0] : null,
          }
        : null,
      drift: result.drift
        ? {
            killed: result.drift.killed,
            elapsedS: result.drift.elapsedS,
            frame: [result.drift.frameStart, result.drift.frameEnd],
            tick: [result.drift.tickStart, result.drift.tickEnd],
            nonFinitePlayerSamples: result.drift.nonFinitePlayerSamples,
            nonFiniteHeightSamples: result.drift.nonFiniteHeightSamples,
            heightCorridor: result.drift.heightCorridor,
          }
        : null,
      jsErrors: result.jsErrors.length,
      probeError: result.probeError ?? null,
    },
    null,
    2,
  ),
);
if (
  (result.direct && failing.length > 0) ||
  (result.loopkill && !result.loopkill.loopAlive) ||
  result.drift?.killed ||
  result.jsErrors.length > 0 ||
  result.probeError
) {
  process.exitCode = 1;
}

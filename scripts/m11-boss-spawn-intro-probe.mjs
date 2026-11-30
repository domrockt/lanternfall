#!/usr/bin/env node
/**
 * m11-boss-spawn-intro-probe.mjs — Lane m11-render3d-boss-spawn-intro (K3).
 *
 * Kontaktbogen am ECHTEN Game-Entry (src/render3d/index.html?sim=bind — main.ts,
 * echte SimBindSource-Kette, frozen Probe-Pattern von m11-main-bossmirror-probe):
 * Spawn-Moment je 6/6 Bosse VOR (spawnIntro=false, Ring 11,9 m) und NACH
 * (spawnIntro=true, Anker front 0,5/side 2,6 — main.ts-Anbindung #25205).
 * Frischer Page-Load je Boss×Modus (debugSpawnBoss respawnt geparkte Slots
 * nicht, simSource.ts:763 — Lehre aus m11-render3d-boss-spawn-komposition).
 *
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-boss-spawn-intro-probe.mjs [--out <json>] [--shots <dir>]
 */
import { spawn } from "node:child_process";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = resolve(
  arg("out", join(homedir(), "games/.evidence/m11-render3d-boss-spawn-intro/probe.json")),
);
const SHOTS = resolve(arg("shots", join(REPO, "shots/abnahme")));
const PORT = 5700 + Math.floor(Math.random() * 200);

const log = (m) => console.log(`[m11-boss-spawn-intro] ${m}`);

const BOSS_IDS = ["moor_queen", "bone_lord", "pale_shepherd", "bell_golem", "coven", "hollow_king"];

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

const result = {
  script: "scripts/m11-boss-spawn-intro-probe.mjs",
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host (echtes Game-Entry, main.ts)",
  rendererString: null,
  rendererValid: false,
  errors: [],
  runs: [],
  pass: false,
};

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

let browser = null;
try {
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(resolve(EVIDENCE, ".."), { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  for (const mode of ["vor", "nach"]) {
    for (const [i, id] of BOSS_IDS.entries()) {
      const page = await ctx.newPage();
      const runErrors = [];
      page.on("pageerror", (e) => runErrors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => { if (m.type() === "error") runErrors.push(`console: ${m.text()}`); });
      try {
        await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host`, {
          waitUntil: "load",
        });
        await page.waitForFunction(() => window.__lf3d?.simSource?.injected, null, { timeout: 60000 });
        // bossLayer ist async (loadBossTextures) — auf den LAYER warten, nicht
        // auf bosses.ready (= die Promise selbst, immer truthy).
        await page.waitForFunction(() => !!window.__lf3d?.bosses?.layer(), null, { timeout: 60000 });

        // Modus: VOR = Bestand (spawnIntro aus), NACH = main.ts-Anbindung (#25205).
        // Umlegung VOR dem Spawn (Intro-State entsteht beim ersten Sichten).
        const introAfterWire = await page.evaluate((m) => {
          const layer = window.__lf3d.bosses.layer();
          if (!layer) return null;
          if (m === "vor") layer.spawnIntro = false;
          return layer.spawnIntro;
        }, mode);

        const alive = await page.evaluate((idx) => window.__lf3d.bosses.spawn(idx), i);

        // Spawn-Moment: Mitte des 1-s-Intros (~0,45 s) — Boss als Gestalt sichtbar.
        await new Promise((r) => setTimeout(r, 450));
        const shot = join(SHOTS, `m11-boss-spawn-intro-${mode}-${id}-t045.png`);
        await page.screenshot({ path: shot });

        const state = await page.evaluate(() => ({
          phase: window.__lf3d.hud.lastState()?.bossPhase ?? null,
          hp: window.__lf3d.hud.lastState()?.bossHpRatio ?? null,
          visible: window.__lf3d.bosses.visible(),
        }));
        result.runs.push({
          mode, boss: id, introAfterWire, alive, visible: state.visible,
          phase: state.phase, hp: state.hp, shot,
          errors: runErrors,
        });
        result.errors.push(...runErrors);
        log(`${mode} ${id}: alive=${alive} visible=${state.visible} phase=${state.phase} hp=${state.hp?.toFixed?.(3)}`);
      } catch (e) {
        result.errors.push(`${mode}/${id}: ${String(e?.message ?? e)}`);
        log(`FAIL ${mode} ${id}: ${e?.message ?? e}`);
      } finally {
        await page.close().catch(() => {});
      }
    }
  }

  result.rendererString = await (async () => {
    const page = await ctx.newPage();
    try {
      await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host`, { waitUntil: "load" });
      await page.waitForFunction(() => window.__lf3d?.rendererString, null, { timeout: 60000 });
      return await page.evaluate(() => window.__lf3d.rendererString);
    } finally {
      await page.close().catch(() => {});
    }
  })();
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  log(`Renderer: ${result.rendererString}`);

  const ok = (r) =>
    r.alive === 1 && r.visible >= 1 && r.errors.length === 0 &&
    (r.mode === "vor" ? r.introAfterWire === false : r.introAfterWire === true);
  result.pass =
    result.rendererValid &&
    result.errors.length === 0 &&
    result.runs.length === 12 &&
    result.runs.every(ok);

  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2));
  log(`Beleg: ${EVIDENCE}`);
  log(`PASS=${result.pass} (runs=${result.runs.length}, errors=${result.errors.length})`);
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e?.message ?? e));
  writeFileSync(EVIDENCE, JSON.stringify(result, null, 2));
  console.error(`[m11-boss-spawn-intro] FAIL: ${e?.message ?? e}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  vite.kill("SIGTERM");
}

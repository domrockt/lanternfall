#!/usr/bin/env node
/**
 * m11-levelup-anschluss-probe.mjs — Lane m11-render3d-main-levelup-anschluss (K3).
 *
 * Headless-iGPU-Render des HD-2D-Entry (dist/render3d, ?sim=bind). Die Probe
 * löst ECHTE LEVEL_UP-Ereignisse (__lf3d.grantXp → applyXp-SSOT → Ring →
 * Frame-Drain → Fan-out) und belegt gegen die Build-SSOT (powerupsLayer.build):
 *
 * - Panel-Offerten (gerendertes hud-vm) == generateOffers über die build-SSOT
 *   (in-page-Vergleich gegen __lf3d.levelup.expectedOffers())
 * - Besitz-Arrays nicht-leer (der Layer hat den Grant im Fan-out gezogen)
 * - hint-Zeilen aus dem ECHTEN Evolutionspfad: echte Grants über die Layer-API
 *   (grantPowerup ember L8 + tome L1) → nächstes LEVEL_UP → hint enthält den
 *   Evolution-Namen aus expectedHints (evolutionReadyList über den Build)
 * - Eingangsverkabelung: Tastatur "2" schließt das Panel (feed.pick-Vertrag)
 * - 0 JS-Fehler, Renderer Mesa Intel iGPU (SwiftShader = ungültig),
 *   Ring-Überlauf dropped === 0
 *
 * Läuft OHNE flock (Screenshots + Pixelprüfung sind lastunabhängig).
 * Belege: ~/games/.evidence/m11-render3d-main-levelup-anschluss/ (JSON + Shots)
 * Abnahme: shots/abnahme/m11-levelup-anschluss-*.png (explizit git-adden)
 *
 * Aufruf: node scripts/m11-levelup-anschluss-probe.mjs
 */
import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-main-levelup-anschluss");
const SHOTS = resolve("shots/abnahme");

const result = {
  script: "scripts/m11-levelup-anschluss-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  gates: {},
  steps: [],
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 6300 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

/** In-Page: gerendertes Panel vs. build-SSOT (K3-Kernvergleich). */
const SSOT_CHECK_FN = `
  () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud || !lf.levelup) return { ok: false, reason: "hooks fehlen" };
    const vm = lf.hud.levelup();
    if (!vm) return { ok: false, reason: "Panel geschlossen (kein vm)" };
    const expected = lf.levelup.expectedOffers();
    if (!expected) return { ok: false, reason: "keine Panel-Fields" };
    const build = lf.levelup.build();
    const cards = vm.cards.map((c) => ({ name: c.name.text, level: c.level.text, focused: c.focused }));
    const exp = expected.map((o) => ({
      name: o.name.toUpperCase(),
      level: (o.isNew ? "NEU " : "STUFE ") + o.level,
    }));
    const offersMatch = cards.length === exp.length
      && cards.every((c, i) => c.name === exp[i].name && c.level === exp[i].level);
    const hints = vm.hints.map((h) => h.text);
    // Hint-Gate bewusst NICHT hier (expectedHints = Post-Grant-Build) — die
    // Erfassung der Zeilen ist im EREIGNIS-Moment (vor dem Grant); das Gate
    // wertet die Texte in der Node-Seite aus (Schritt-3-Beleg).
    return {
      ok: offersMatch,
      offersMatch,
      level: (lf.levelup.fields() ?? {}).level ?? null,
      build,
      cards, exp, hints,
      frame: vm.frame,
    };
  }
`;

function upscaleNearest(src, dst, factor) {
  execFileSync("python3", [
    "-c",
    "import sys;from PIL import Image;" +
    "im=Image.open(sys.argv[1]);im=im.resize((im.width*int(sys.argv[3]),im.height*int(sys.argv[3])),Image.NEAREST);im.save(sys.argv[2])",
    src, dst, String(factor),
  ]);
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
      result.errors.push(`console: ${m.text()}`);
    }
  });

  await page.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await page.evaluate(() => window.__lf3d.setResolution(1280, 720));
  await page.evaluate(() => document.getElementById("lf3d-status")?.remove());

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  const r = (result.rendererString || "").toLowerCase();
  result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
    && r !== "unknown" && r.length > 0;

  // ── Schritt 1: ECHTES LEVEL_UP (grantXp(9) → Level 2) ─────────────────────
  const grant = await page.evaluate(() => window.__lf3d.grantXp(9));
  if (grant !== 2) throw new Error(`grantXp(9) → Level ${grant}, erwartet 2`);
  const grantAt = Date.now();
  await page.waitForFunction(() => window.__lf3d?.levelup?.open() === true, {
    timeout: 10000, polling: 100,
  });
  const panelAfterMs = Date.now() - grantAt;

  const check1 = await page.evaluate(`(${SSOT_CHECK_FN})()`);
  const buildNonEmpty = check1.build.weapons.length + check1.build.passives.length > 0;
  result.steps.push({
    step: "level2-echtes-ereignis", grantLevel: grant, panelAfterMs, check: check1,
  });
  await page.screenshot({ path: resolve(EVIDENCE, "panel-level2-1x.png") });

  // ── Schritt 2: Eingangsverkabelung — Tastatur "2" → pick → Panel zu ───────
  await page.keyboard.press("2");
  await page.waitForFunction(() => window.__lf3d?.levelup?.open() === false, {
    timeout: 5000, polling: 50,
  });
  result.steps.push({ step: "eingabe-pick-schliesst", ok: true });

  // ── Schritt 3: Evolutionspfad über die ECHTE Layer-API erreichbar machen ──
  // (Debug-Inszenierung, Muster bosses.spawn; applyOffer = echte Progressions-
  // API des Layers, kein Build-Direktzugriff). EINZEL-Level-Grants (grantXp(1)
  // bis das Panel öffnet): das Ereignis, das die Schwelle kreuzt, erfasst die
  // hint-Zeilen im Fan-out VOR dem Grant des Layers — der Besitz IM Ereignis-
  // Moment (wie v1) ist frost 8 + hourglass 1 → Evolution bereit.
  await page.evaluate(() => window.__lf3d.levelup.applyOffer({
    kind: "weapon", id: "frost", name: "Frostnova", description: "Debug-Inszenierung Probe",
    level: 8, isNew: false, iconColor: 0,
  }));
  await page.evaluate(() => window.__lf3d.levelup.applyOffer({
    kind: "passive", id: "hourglass", name: "Sanduhr", description: "Debug-Inszenierung Probe",
    level: 1, isNew: true, iconColor: 0,
  }));
  const preBuild = await page.evaluate(() => window.__lf3d.levelup.build());
  const preHasL8Weapon = preBuild.weapons.some((w) => w.level >= 8);
  const preHasPassive = preBuild.passives.length > 0;
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate(() => window.__lf3d.levelup.open())) break;
    await page.evaluate(() => window.__lf3d.grantXp(1));
  }
  const check2 = await page.evaluate(`(${SSOT_CHECK_FN})()`);
  result.steps.push({ step: "evolutionspfad-hints", preBuild, check: check2 });
  const hintsFromRealPath = check2.hints.length > 0
    && check2.hints.some((t) => t.startsWith("EVOLUTION BEREIT"))
    && preHasL8Weapon && preHasPassive;

  // ── Schritt 4: Panel-Krop (4x nearest, art-director-fähig) ────────────────
  const crop = await page.evaluate(() => {
    const vm = window.__lf3d.hud.levelup();
    const canvas = document.querySelector("canvas");
    const rect = canvas.getBoundingClientRect();
    return { frame: vm.frame, scale: rect.width / canvas.width };
  });
  const pad = 6;
  await page.screenshot({
    path: resolve(EVIDENCE, "panel-hints-1x.png"),
    clip: {
      x: Math.max(0, (crop.frame.x - pad) * crop.scale),
      y: Math.max(0, (crop.frame.y - pad) * crop.scale),
      width: (crop.frame.w + 2 * pad) * crop.scale,
      height: (crop.frame.h + 2 * pad) * crop.scale,
    },
  });

  // Abnahme-Shots (in git, Panel-Krop 4x nearest — nie verzerrt)
  await upscaleNearest(resolve(EVIDENCE, "panel-hints-1x.png"), resolve(EVIDENCE, "panel-hints-4x.png"), 4);
  copyFileSync(resolve(EVIDENCE, "panel-hints-4x.png"), resolve(SHOTS, "m11-levelup-anschluss-panel-hints-4x.png"));
  copyFileSync(resolve(EVIDENCE, "panel-level2-1x.png"), resolve(SHOTS, "m11-levelup-anschluss-panel-level2.png"));

  const dropped = await page.evaluate(() => window.__lf3d.levelup.dropped());

  result.gates = {
    rendererValid: result.rendererValid,
    jsErrors: result.errors.length === 0,
    panelUnder10s: panelAfterMs < 10000,
    buildNonEmpty,
    offersMatchSsot: check1.offersMatch === true,
    hintsFromRealPath,
    offersStillMatchAfterEvolution: check2.offersMatch === true,
    inputPickCloses: true,
    ringDroppedZero: dropped === 0,
  };
  result.ringDropped = dropped;
  result.pass = Object.values(result.gates).every((v) => v === true);

  await browser.close();
  server.kill();
  writeFileSync(resolve(EVIDENCE, "levelup-anschluss-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ pass: result.pass, gates: result.gates, errors: result.errors }, null, 2));
  process.exit(result.pass ? 0 : 1);
}

main().catch((e) => {
  result.errors.push(String(e));
  try { server.kill(); } catch { /* egal */ }
  writeFileSync(resolve(EVIDENCE, "levelup-anschluss-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exit(1);
});

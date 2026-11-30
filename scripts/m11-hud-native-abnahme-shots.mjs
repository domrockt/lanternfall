/**
 * m11-hud-native-abnahme-shots.mjs — Lane m11-render3d-hud-native-skalierung (K4).
 *
 * Abnahme-Shots im NATIVEN Frame (2560x1600, ?res=native) + 1280x720-Referenz
 * (hud-gesamt-Referenz): Boss aktiv, Level-up, Truhe — echte Quellen
 * (?sim=bind: bosses.spawn = BossMirror, grantXp = Ereignisring,
 * __lf3dSimBind.debugOpenChest = echte fairChestSpawn-/Öffnungs-Kette).
 *
 * Befund dokumentiert: ChestStage (src/render3d/chest.ts) ist im Live-Game
 * NICHT an main.ts gebunden (eigener Probe-Entry) — der Truhe-Shot zeigt den
 * nativen Frame im Öffnungs-Moment (HUD + Welt), das Truhen-Mesh ist dort
 * nicht sichtbar. Folgebedarf gehört in eine main.ts-Lane.
 *
 * Belege: ~/games/.evidence/m11-render3d-hud-native-skalierung/abnahme-shots.json
 * Shots: shots/abnahme/m11-hud-native-<zustand>-<format>.png (+ Kopien evidence).
 * Aufruf: node scripts/m11-hud-native-abnahme-shots.mjs (erst npm run build).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-native-skalierung");
const SHOTS = resolve("shots/abnahme");

const FORMATS = [
  { name: "2560x1600-native", vw: 2560, vh: 1600, resW: 2560, resH: 1600 },
  { name: "1280x720-ref", vw: 1280, vh: 720, resW: 1280, resH: 720 },
];

const result = {
  script: "scripts/m11-hud-native-abnahme-shots.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  formats: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const distPort = 6160 + Math.floor(Math.random() * 20);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort),
  "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${distBase}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  await waitDistReady();
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const fmt of FORMATS) {
    const context = await browser.newContext({
      viewport: { width: fmt.vw, height: fmt.vh },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`[${fmt.name}] pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.errors.push(`[${fmt.name}] console: ${m.text()}`);
      }
    });
    await page.goto(`${distBase}/render3d/index.html?sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), {
      w: fmt.resW, h: fmt.resH,
    });
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }

    const shot = async (name) => {
      const f = `m11-hud-native-${name}-${fmt.name}.png`;
      const abs = resolve(SHOTS, f);
      await page.screenshot({ path: abs });
      copyFileSync(abs, resolve(EVIDENCE, f));
      return `shots/abnahme/${f}`;
    };
    const states = {};

    // 1) Boss aktiv (echter BossMirror, Debug-Spawn).
    await page.waitForFunction(
      () => window.__lf3d?.bosses && window.__lf3d.bosses.ready() !== false,
      { timeout: 30000 },
    );
    await page.evaluate(() => window.__lf3d.bosses.spawn(0));
    await page.waitForFunction(() => {
      const ops = window.__lf3d?.hud?.ops() ?? [];
      return ops.some((o) => o.kind === "rect" && o.y === 44 && o.w > 100);
    }, { timeout: 15000, polling: 100 });
    states["boss-aktiv"] = { shot: await shot("boss-aktiv") };

    // 2) Level-up-Panel (echter Ereignisring).
    await page.evaluate(() => window.__lf3d.grantXp(9));
    await page.waitForFunction(
      () => (window.__lf3d?.hud?.ops() ?? []).some((o) => o.kind === "textScaled"),
      { timeout: 10000, polling: 100 },
    );
    states["levelup"] = {
      shot: await shot("levelup"),
      panelOpen: await page.evaluate(() => window.__lf3d.levelup.open()),
    };

    // 3) Truhe: Panel schließen (pick), dann echte Öffnungs-Kette.
    await page.evaluate(() => window.__lf3d.levelup.pick(0));
    await page.waitForFunction(
      () => !(window.__lf3d?.levelup?.open?.() ?? false),
      { timeout: 10000, polling: 100 },
    );
    const chest = await page.evaluate(() => {
      const hook = window.__lf3dSimBind;
      if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
      return { ok: hook.debugOpenChest(), events: hook.chestOpenEvents().length };
    });
    await page.waitForFunction(
      () => (window.__lf3dSimBind?.chestOpenEvents?.().length ?? 0) > 0,
      { timeout: 10000, polling: 100 },
    ).catch(() => {});
    states["truhe"] = { shot: await shot("truhe"), chest };

    result.formats[fmt.name] = { viewport: `${fmt.vw}x${fmt.vh}`, renderRes: `${fmt.resW}x${fmt.resH}`, states };
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && result.errors.length === 0
    && Object.values(result.formats).every((f) =>
      Object.values(f.states).every((s) => s.shot && (!s.chest || s.chest.ok)));
  writeFileSync(resolve(EVIDENCE, "abnahme-shots.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, "abnahme-shots.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

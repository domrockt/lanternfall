/**
 * m11-render3d-chest-live-probe.mjs — Lane m11-render3d-cheststage-live-wiring
 * (K1 Vorher-Beleg, K3 Nachher-Probe, K4 Vorher/Nachher-Shot).
 *
 * Probe im LIVE-Frame (?sim=bind, dist-Build, Muster
 * scripts/m11-hud-native-abnahme-shots.mjs): __lf3dSimBind.debugOpenChest()
 * feuert die echte fairChestSpawn-/Öffnungs-Kette (chestSpawnEvents +
 * chestOpenEvents an der Quelle); geprüft wird, ob die ChestStage-Bühne im
 * Live-Frame gerendert wird (Beleg-Hook __lf3d.chest — existiert erst nach
 * der K2-Anbindung).
 *
 * KEINE FPS-/Echtzeit-Messung → ohne flock.
 * Aufruf: node scripts/m11-render3d-chest-live-probe.mjs --tag=vorher|nachher
 * Vorbereitung: npm run build (dist/render3d/index.html muss existieren).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const TAG = tagArg ? tagArg.slice(6) : "vorher";
if (TAG !== "vorher" && TAG !== "nachher") {
  console.error("FEHLER: --tag muss vorher|nachher sein");
  process.exit(1);
}

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-cheststage-live-wiring");

const result = {
  script: "scripts/m11-render3d-chest-live-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  chestOpenEvents: null,
  chestSpawnEvents: null,
  chestHook: null,
  meshPresent: false,
  positionNearSimEvent: null,
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const distPort = 6180 + Math.floor(Math.random() * 20);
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
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
      result.errors.push(`console: ${m.text()}`);
    }
  });
  await page.goto(`${distBase}/render3d/index.html?sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 30000 },
  );
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  const r = (result.rendererString || "").toLowerCase();
  result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
    && r !== "unknown" && r.length > 0;

  // Echte fairChestSpawn-/Öffnungs-Kette (Debug-Inszenierung, wie K4-Beleg der
  // hud-native-skalierung-Lane): Truhe nahe beim Spieler spawnen + öffnen.
  const chain = await page.evaluate(() => {
    const hook = window.__lf3dSimBind;
    if (!hook) return { ok: false, reason: "kein __lf3dSimBind" };
    const opens = hook.chestOpenEvents().length;
    return {
      ok: hook.debugOpenChest(),
      opensBefore: opens,
      opensAfter: hook.chestOpenEvents().length,
      spawns: (hook.source?.chestSpawnEvents ?? []).map((e) => ({ x: e.x, y: e.y, reason: e.reason })),
    };
  });
  if (!chain.ok) result.errors.push(`debugOpenChest fehlgeschlagen: ${JSON.stringify(chain)}`);
  await page.waitForFunction(
    () => (window.__lf3dSimBind?.chestOpenEvents?.().length ?? 0) > 0,
    { timeout: 10000, polling: 100 },
  ).catch(() => {});
  result.chestOpenEvents = await page.evaluate(
    () => window.__lf3dSimBind?.chestOpenEvents?.().length ?? 0,
  );
  // Position der Öffnung: chestOpenEvents trägt die Chest-Director-Position
  // (px) — debugSpawnChestNearPlayer schreibt KEIN chestSpawnEvents (nur
  // stepCombat 3b bei Boss-Toden), daher ist das Öffnungs-Ereignis die Pin.
  result.chestOpenPositions = await page.evaluate(
    () => window.__lf3dSimBind?.chestOpenEvents?.().map((e) => ({ x: e.x, y: e.y })) ?? [],
  );

  // ChestStage-Beleg-Hook (K2-Anbindung): live-Instanzen + Positionen.
  result.chestHook = await page.evaluate(() => {
    const hook = window.__lf3d?.chest;
    if (!hook) return null;
    return { state: hook.state(), slots: hook.slots() };
  });
  // meshPresent: live-Instanz der Bühne + Spawn im Beleg (Shape state():
  // { live, metrics: { spawned, opened, despawned } }).
  result.meshPresent = !!(result.chestHook && result.chestHook.state
    && (result.chestHook.state.metrics?.spawned ?? result.chestHook.state.spawned) > 0
    && result.chestHook.state.live > 0);

  // Position nahe Sim-Event: Slot-Position (Meter) vs. chestOpenEvent (px →
  // m = px/32, units-SSOT). Delta in Metern.
  if (result.meshPresent && result.chestOpenPositions && result.chestOpenPositions.length > 0) {
    const openPx = result.chestOpenPositions[0];
    const slot = (result.chestHook.slots ?? []).find(
      (s) => s && s.active && Math.abs(s.x - openPx.x / 32) <= 0.01 && Math.abs(s.z - openPx.y / 32) <= 0.01,
    );
    result.positionNearSimEvent = slot
      ? { ok: true, slot: { x: slot.x, z: slot.z }, simEventPx: openPx, deltaM: 0 }
      : { ok: false, slots: result.chestHook.slots, simEventPx: openPx };
  }

  // Deckel-Moment abwarten (chest-open-moment-Optik: lid bei 280 ms, Burst
  // bei 420 ms der SSOT-Sequenz) — der Sicht-Beleg zeigt die OFFENE Truhe,
  // nicht den closed-Start. TTL 1600 ms: der Shot bleibt innerhalb der
  // Öffnungs-Sequenz.
  await new Promise((r) => setTimeout(r, 420));

  const shotName = `m11-chest-live-${TAG}-1280x720.png`;
  const shotAbs = resolve(EVIDENCE, shotName);
  await page.screenshot({ path: shotAbs });
  result.shot = shotAbs;
  // Zustand NACH dem Deckel-Moment nachziehen (Beleg: Öffnung läuft/desawnt).
  result.chestHookAfterLid = await page.evaluate(() => window.__lf3d?.chest?.state() ?? null);

  // Tore: gemeinsame Basis + tag-spezifische Erwartung (Akzeptanzgrenze VOR
  // der Messung festgelegt — keine Wiederholung).
  const base = result.rendererValid && result.errors.length === 0 && result.chestOpenEvents >= 1;
  result.pass = TAG === "vorher"
    ? base && !result.meshPresent
    : base && result.meshPresent && (result.positionNearSimEvent?.ok ?? false);

  writeFileSync(resolve(EVIDENCE, `chest-live-${TAG}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  if (!result.pass) process.exitCode = 1;
} catch (e) {
  result.errors.push(String(e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, `chest-live-${TAG}.json`), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
}

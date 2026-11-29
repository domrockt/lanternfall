#!/usr/bin/env node
/**
 * m11-simsource-humanoid-spawn-probe.mjs — Lane m11-render3d-simsource-humanoid-spawn.
 *
 * Belegt die beiden Wurzeln aus der Bedarfsmeldung (m11-sim-humanoid-spawn,
 * Karte #18547) und deren Fix in src/render3d/simSource.ts:
 *
 * Phase A (devserver, deterministisch, fast-forward über stepTick — Muster
 *   scripts/m11-sim-humanoid-probe.mjs): Spawn-Monitor zählt nur
 *   MATERIALIZIERTE Spawns (Längen-Delta an spawnAt); je Sim-Minute alive-
 *   Kurve; am Ende: defHist (lebend je defIndex), typeHist der LEBENDEN
 *   Slots (view.type), Passthrough-Verstoßzahl (view.type[i] != defIndex am
 *   lebenden Slot) und Cap-Vergleich gegen maxActiveEnemies().
 *   - VORHER (Bug): entities saturieren bei ENEMY_SOA_CAPACITY 1024, Tier-4
 *     (defIndex 24-29) materialisieren nie, typeHist = {0,1,2} (atlasRowForDef).
 *   - NACHHER (Fix): alle Humanoid-defIndex 4-29 materialisiert, Cap geführt
 *     (Late-Deckel 200), view.type == defIndex (Passthrough, Blöcke 14-29).
 *
 * Phase B (dist, ?sim=bind — Muster scripts/m11-render3d-atlas-humanoid-probe.mjs):
 *   echter main.ts-Renderpfad auf der iGPU. Bind-Lauf in Echtzeit bis
 *   --wait-minutes, dann: aData-Block-Histogramm der LEBENDEN Instanzen
 *   (Instanz-Position != PARK_M), Frustum-Sichtprüfung über die gefangene
 *   Kamera (projizierte Instanz-Positionen), Overlay-Zahl aus lf3d-status,
 *   Renderer-String (SwiftShader/llvmpipe = FAIL), Screenshots.
 *
 * KEINE FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-simsource-humanoid-spawn-probe.mjs [--minutes 30]
 *     [--phase both] [--wait-minutes 7] [--dist dist] [--viewport 1280x720]
 *     [--tag after] [--out ~/games/.evidence/m11-render3d-simsource-humanoid-spawn/spawn-probe-<tag>.json]
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const REPO = resolve(import.meta.dirname, "..");
const MINUTES = Number(arg("minutes", "30"));
const PHASE = arg("phase", "both"); // a | b | both
const WAIT_MINUTES = Number(arg("wait-minutes", "7"));
const DIST = resolve(arg("dist", "dist"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const TAG = arg("tag", "after");
const OUT = resolve(
  arg(
    "out",
    join(homedir(), `games/.evidence/m11-render3d-simsource-humanoid-spawn/spawn-probe-${TAG}.json`),
  ),
);
const SHOTS_DIR = resolve(OUT, "..");
const VITE_PORT = 5360 + Math.floor(Math.random() * 120);
const DIST_PORT = 5520 + Math.floor(Math.random() * 120);

const log = (m) => console.log(`[simsource-humanoid-spawn-probe] ${m}`);

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// Phase-A-Seite: SimBindSource + Spawn-Monitor, KEIN Render (Phase B = dist).
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { ENEMIES, ENEMY_LIST } from "/src/data/enemies.ts";
import { maxActiveEnemies } from "/src/logic/scaling.ts";

const src = createSimBindSource();

// Spawn-Monitor: zählt nur MATERIALISIERTE Spawns (Längen-Delta) — abgewiesene
// Calls am Pool-Deckel (spawnAt early-return) zählen nicht.
const spawnCounts = new Array(ENEMY_LIST.length).fill(0);
const firstSpawnTick = new Array(ENEMY_LIST.length).fill(-1);
const origSpawnAt = src.spawnAt.bind(src);
src.spawnAt = (id, x, y, elite = false) => {
  const before = src.entities.length;
  const r = origSpawnAt(id, x, y, elite);
  if (src.entities.length > before) {
    const di = ENEMY_LIST.indexOf(ENEMIES[id]);
    spawnCounts[di] = (spawnCounts[di] ?? 0) + 1;
    if (firstSpawnTick[di] < 0) firstSpawnTick[di] = src.tick.value;
  }
  return r;
};

// Lebende Slots (view.x != PARK) + Histogramme + Passthrough-Prüfung.
function state() {
  const v = src.view;
  const aliveIdx = [];
  for (let i = 0; i < v.count; i++) if (v.x[i] > -500) aliveIdx.push(i);
  const typeHist = {};
  for (const i of aliveIdx) typeHist[v.type[i]] = (typeHist[v.type[i]] ?? 0) + 1;
  const defHist = {};
  for (const e of src.entities) defHist[e.defIndex] = (defHist[e.defIndex] ?? 0) + 1;
  // Passthrough-Vertrag: lebender Slot i → view.type[i] == entities[i].defIndex
  // (gleiche Kompakt-Ordnung, siehe mirrorRenderView/refreshFrom).
  let passthroughMismatches = 0;
  for (const i of aliveIdx) {
    if (src.entities[i] && v.type[i] !== src.entities[i].defIndex) passthroughMismatches++;
  }
  return {
    tick: src.tick.value,
    elapsed: src.tick.value / 60,
    aliveCount: src.enemyCount(),
    entitiesLen: src.entities.length,
    cap: maxActiveEnemies(src.tick.value / 60, 640, 360),
    defHist,
    typeHist,
    passthroughMismatches,
    player: { x: src.view.playerX, z: src.view.playerZ },
  };
}

window.__lf3d = {
  fastForward: (seconds) => {
    // Direkt stepTick (SimClock.advance hat Realzeit-Fuse) — deterministisch.
    for (let i = 0; i < seconds * 60; i++) src.stepTick();
    return state();
  },
  spawns: () => ({ counts: spawnCounts, firstTick: firstSpawnTick }),
  state: () => state(),
};
</script></body></html>`;

const result = {
  script: "scripts/m11-simsource-humanoid-spawn-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  minutes: MINUTES,
  phase: PHASE,
  seed: 90210,
  viewport: `${VW}x${VH}`,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: [],
  pass: false,
};

async function waitFor(url, tries, ms) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error(`nicht bereit: ${url}`);
}

let browser = null;
let vite = null;
let server = null;
try {
  const { chromium } = await loadPlaywright();

  if (PHASE !== "b") {
    // ── Phase A: Spawn-Abdeckung + type-Passthrough (dev, fast-forward) ─────
    vite = spawn(
      process.execPath,
      ["node_modules/vite/bin/vite.js", "--port", String(VITE_PORT), "--strictPort", "--host", "127.0.0.1"],
      { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
    );
    await waitFor(`http://127.0.0.1:${VITE_PORT}/src/render3d/simSource.ts`, 120, 250);
    log(`vite auf :${VITE_PORT}`);
    mkdirSync(SHOTS_DIR, { recursive: true });
    browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    await ctx.route("**/src/render3d/index.html*", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`); });

    await page.goto(`http://127.0.0.1:${VITE_PORT}/src/render3d/index.html`, { waitUntil: "load" });
    await page.waitForFunction("window.__lf3d", null, { timeout: 60000 });

    result.aliveCurve = [];
    for (let m = 1; m <= MINUTES; m++) {
      const st = await page.evaluate((s) => window.__lf3d.fastForward(s), 60);
      result.aliveCurve.push({
        minute: m, alive: st.aliveCount, entities: st.entitiesLen, cap: st.cap,
      });
      if (m % 5 === 0 || m === MINUTES) {
        log(`Minute ${m}: alive=${st.aliveCount} entities=${st.entitiesLen} cap=${st.cap} typen=${Object.keys(st.defHist).length}`);
      }
    }
    result.end = await page.evaluate("window.__lf3d.state()");
    result.spawns = await page.evaluate("window.__lf3d.spawns()");

    // Urteil Phase A
    const humanoid = [];
    for (let d = 4; d <= 29; d++) {
      humanoid.push({ defIndex: d, id: null, spawns: result.spawns.counts[d] ?? 0 });
    }
    result.humanoidCoverage = humanoid;
    result.humanoidAllMaterialized = humanoid.every((h) => h.spawns >= 1);
    result.passthroughOk = result.end.passthroughMismatches === 0;
    result.liveTypeHistHasHumanoidBlock =
      Object.keys(result.end.typeHist).some((t) => Number(t) >= 14 && Number(t) <= 29);
    result.capLed = result.aliveCurve.every((c) => c.entities <= Math.max(c.cap, 0) + 24); // Marge Sonderwellen
    result.phaseAOk =
      result.humanoidAllMaterialized && result.passthroughOk &&
      result.liveTypeHistHasHumanoidBlock && result.capLed;
    log(`Phase A: humanoidAll=${result.humanoidAllMaterialized} passthroughOk=${result.passthroughOk} typeHist=${JSON.stringify(result.end.typeHist)} capLed=${result.capLed}`);
    await browser.close();
    browser = null;
  }

  if (PHASE !== "a") {
    // ── Phase B: echter main.ts-Renderpfad (dist, ?sim=bind, Echtzeit) ──────
    if (!existsSync(`${DIST}/render3d/index.html`)) {
      throw new Error(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
    }
    server = spawn("python3", ["-m", "http.server", String(DIST_PORT), "--bind", "127.0.0.1", "-d", DIST], {
      stdio: "ignore",
    });
    const base = `http://127.0.0.1:${DIST_PORT}`;
    await waitFor(`${base}/render3d/index.html`, 50, 200);
    browser = await chromium.launch({
      args: [
        "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen)
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
      ],
    });
    const ctx2 = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page2 = await ctx2.newPage();
    page2.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
    page2.on("console", (m) => { if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`); });

    await page2.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load", timeout: 30000 });
    await page2.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 120000 });
    result.rendererString = await page2.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    log(`Renderer: ${result.rendererString} (valid=${result.rendererValid})`);
    if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

    // Humanoid-Sheets gebunden (Blöcke 14-29), bevor gezählt wird.
    await page2.waitForFunction(
      "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
      null, { timeout: 60000 },
    ).catch(() => result.jsErrors.push("console: sheetsReady timeout (Humanoid-Sheets nicht geladen)"));
    result.atlasStatus = await page2.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      return { ...A, texture: undefined, canvas: undefined };
    });
    log(`Atlas: blocks=${result.atlasStatus.blocks} sheetsReady=${result.atlasStatus.sheetsReady}`);

    // Bind-Lauf in Echtzeit bis Minute WAIT_MINUTES.
    const targetTick = WAIT_MINUTES * 60 * 60;
    await page2.waitForFunction(
      (t) => window.__lf3d.simSource.tick && window.__lf3d.simSource.tick() >= t,
      targetTick, { timeout: (WAIT_MINUTES + 2) * 60 * 1000, polling: 5000 },
    );
    log(`Bind-Lauf bei Tick >= ${targetTick} (≈ Minute ${WAIT_MINUTES})`);

    // Beleg: Blocks + Frustum-Sicht der LEBENDEN Instanzen (Position != PARK_M).
    result.renderProof = await page2.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      const D = window.__lf3dBillboardAtlasDebug;
      const mesh = window.__lf3dBillboards.mesh;
      const aData = mesh.geometry.getAttribute("aData").array;
      const im = mesh.instanceMatrix.array;
      const cam = D?.camera?.() ?? null;
      const THREE = D?.THREE;
      const pv = THREE ? new THREE.Vector3() : null;
      const [W, H] = [
        window.__lf3d.lowRes?.w ?? 1280,
        window.__lf3d.lowRes?.h ?? 720,
      ];
      const blockHist = {};
      const visibleBlockHist = {};
      let aliveInstances = 0;
      let visibleInstances = 0;
      for (let i = 0; i < mesh.count; i++) {
        const x = im[i * 16 + 12];
        if (x <= -500) continue; // geparkter Slot
        aliveInstances++;
        const b = aData[i * 3];
        blockHist[b] = (blockHist[b] ?? 0) + 1;
        if (cam && pv) {
          pv.set(x, im[i * 16 + 13], im[i * 16 + 14]).project(cam);
          if (pv.z <= 1 && Math.abs(pv.x) <= 1 && Math.abs(pv.y) <= 1) {
            visibleInstances++;
            visibleBlockHist[b] = (visibleBlockHist[b] ?? 0) + 1;
          }
        }
      }
      const statusText = document.getElementById("lf3d-status")?.textContent ?? "";
      const m = statusText.match(/(\d+) enemies/);
      return {
        blocksPerType: A.blocksPerType,
        sheetsReady: A.sheetsReady,
        drawn: mesh.count,
        aliveInstances,
        visibleInstances,
        blockHist,
        visibleBlockHist,
        overlay: { text: statusText, enemies: m ? Number(m[1]) : null },
      };
    });
    const sheetBlocksAlive = Object.keys(result.renderProof.blockHist)
      .map(Number).filter((b) => b >= 14 && b <= 29);
    result.sheetBlocksAlive = sheetBlocksAlive;
    const sheetBlocksVisible = Object.keys(result.renderProof.visibleBlockHist)
      .map(Number).filter((b) => b >= 14 && b <= 29);
    result.sheetBlocksVisible = sheetBlocksVisible;
    log(`Lebende Instanzen mit Sheet-Block (14-29): ${sheetBlocksAlive.join(", ")}`);
    log(`Sichtbar im Frustum: ${result.renderProof.visibleInstances} Instanzen, Sheet-Blocks: ${sheetBlocksVisible.join(", ")}`);
    log(`Overlay: "${result.renderProof.overlay.text}"`);

    // Screenshots (2, bewegt): Mid + End.
    await page2.waitForTimeout(4000);
    const midShot = join(SHOTS_DIR, `simsource-humanoid-mid-${TAG}.png`);
    await page2.screenshot({ path: midShot });
    result.shots.push(midShot);
    await page2.waitForTimeout(2500);
    const endShot = join(SHOTS_DIR, `simsource-humanoid-contact-${TAG}-${VW}x${VH}.png`);
    await page2.screenshot({ path: endShot });
    result.shots.push(endShot);
    log(`Shots: ${result.shots.join(", ")}`);

    result.phaseBOk =
      result.rendererValid &&
      result.renderProof.sheetsReady === true &&
      sheetBlocksAlive.length >= 3 &&
      sheetBlocksVisible.length >= 1 &&
      result.renderProof.visibleInstances > 0 &&
      result.renderProof.aliveInstances > 0 &&
      result.renderProof.overlay.enemies !== null &&
      result.renderProof.overlay.enemies >= result.renderProof.visibleInstances;
  }

  const errors = result.jsErrors.filter((e) => !/Failed to load resource|404/.test(e));
  result.pass =
    errors.length === 0 &&
    (PHASE === "b" || result.phaseAOk === true) &&
    (PHASE === "a" || result.phaseBOk === true);
} catch (e) {
  result.errors = [...(result.errors ?? []), String(e && e.message ? e.message : e)];
  result.pass = false;
} finally {
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${OUT}`);
  if (browser) await browser.close().catch(() => {});
  if (vite) vite.kill();
  if (server) server.kill();
}
process.exit(result.pass ? 0 : 1);

#!/usr/bin/env node
/**
 * m11-sim-humanoid-probe.mjs — Lane m11-sim-humanoid-spawn.
 *
 * Phase A (immer): Spawn-Abdeckung der Humanoid-Typen (defIndex 4–29) im
 *   Bind-Lauf (SimBindSource, Seed 90210) über Vite-Devserver + fast-forward
 *   (Realzeit-Fuse der SimClock umgangen via stepTick, Muster
 *   m11-render3d-bosssim-probe). Je defIndex materialisierte Real-Spawns
 *   (spawnAt-Monitor: Längen-Delta — am Pool-Deckel abgewiesene Calls zählen
 *   nicht) + view.type-Histogramm der LEBENDEN Slots (Kontrakt: view.type =
 *   defIndex, damit BillboardLayer.blockForType → TYPE_CLASS_IDS).
 *
 * Phase B (--shots): Kontakt-Shots im ECHTEN 3D-Szenen-Render — dist-Build
 *   (npm run build) + main.ts-Szene mit ?sim=bind. Der Bind-Lauf läuft dort
 *   in Echtzeit (60-Hz-Takt); gewartet wird bis --wait-minutes Sim-Minuten
 *   (ab Minute 5 leben mehrere Humanoid-Sheet-Typen: Tier-1-Mix). Belegt:
 *   ≥ 3 Humanoid-Typen aus Atlas-Blöcken 14–29 (Humanoid-Sheet-Blöcke; Mock-
 *   Fallback-Blöcke liegen bei ≥ 30), rendererValid (SwiftShader/llvmpipe =
 *   FAIL), 0 JS-Fehler.
 *
 * Keine FPS-Messung → kein flock. Aufruf:
 *   node scripts/m11-sim-humanoid-probe.mjs [--minutes 30] [--tag after]
 *       [--shots] [--wait-minutes 7] [--dist dist]
 *       [--out ~/games/.evidence/m11-sim-humanoid-spawn/spawn-probe-<tag>.json]
 */
import { spawn } from "node:child_process";
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const hasFlag = (name) => process.argv.includes(`--${name}`);

const REPO = resolve(import.meta.dirname, "..");
const MINUTES = Number(arg("minutes", "30"));
const TAG = arg("tag", "after");
const SHOTS = hasFlag("shots");
const WAIT_MINUTES = Number(arg("wait-minutes", "7"));
const DIST = resolve(arg("dist", "dist"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const OUT = resolve(
  arg(
    "out",
    join(homedir(), `games/.evidence/m11-sim-humanoid-spawn/spawn-probe-${TAG}.json`),
  ),
);
const SHOTS_DIR = resolve(
  arg("shots-dir", join(homedir(), "games/.evidence/m11-sim-humanoid-spawn")),
);
const PORT = 5350 + Math.floor(Math.random() * 60);

const log = (m) => console.log(`[m11-sim-humanoid-probe] ${m}`);

// Phase-A-Probe-Seite: eigene Assembly (SimBindSource + Spawn-Monitor), KEIN
// Render — die Szene-Shots laufen über Phase B (echter main.ts-Pfad).
const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { ENEMIES, ENEMY_LIST } from "/src/data/enemies.ts";

const src = createSimBindSource();

// Spawn-Monitor: zählt nur MATERIALISIERTE Spawns (Längen-Delta) —
// abgewiesene Calls am Pool-Deckel (spawnAt early-return) zählen nicht.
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

// Lebende Slots (x != PARK) + Histogramme im Page-Kontext lesen.
function state() {
  const v = src.view;
  const alive = [];
  for (let i = 0; i < v.count; i++) if (v.x[i] > -500) alive.push(i);
  const typeHist = {};
  for (const i of alive) typeHist[v.type[i]] = (typeHist[v.type[i]] ?? 0) + 1;
  const defHist = {};
  for (const e of src.entities) defHist[e.defIndex] = (defHist[e.defIndex] ?? 0) + 1;
  return {
    tick: src.tick.value,
    aliveCount: src.enemyCount(),
    entitiesLen: src.entities.length,
    defHist,
    typeHist,
    player: { x: src.view.playerX, z: src.view.playerZ },
  };
}

window.__lf3d = {
  fastForward: (seconds) => {
    // Direkt stepTick (SimClock.advance hat eine Realzeit-Fuse je Aufruf —
    // bosssim-probe-Muster): deterministischer Takt bleibt erhalten.
    for (let i = 0; i < seconds * 60; i++) src.stepTick();
    return state();
  },
  spawns: () => ({ counts: spawnCounts, firstTick: firstSpawnTick }),
  state: () => state(),
};
</script></body></html>`;

const result = {
  script: "scripts/m11-sim-humanoid-probe.mjs",
  at: new Date().toISOString(),
  tag: TAG,
  minutes: MINUTES,
  seed: 90210,
  viewport: `${VW}x${VH}`,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shots: [],
  pass: false,
};

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/simSource.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("vite devserver nicht bereit");
}

let browser = null;
let vite = null;
let server = null;
try {
  // ── Phase A: Spawn-Abdeckung im Bind-Lauf (dev + fast-forward) ──────────
  vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );
  await waitForVite();
  log(`vite auf :${PORT}`);
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  mkdirSync(SHOTS_DIR, { recursive: true });
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  await ctx.route("**/src/render3d/index.html*", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: PROBE_HTML }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html`, { waitUntil: "load" });
  await page.waitForFunction("window.__lf3d", null, { timeout: 60000 });

  for (let m = 1; m <= MINUTES; m++) {
    const st = await page.evaluate((s) => window.__lf3d.fastForward(s), 60);
    if (m % 5 === 0 || m === MINUTES) {
      log(`Minute ${m}: tick=${st.tick}, alive=${st.aliveCount}, entities=${st.entitiesLen}, typen=(${Object.keys(st.defHist).length})`);
    }
  }
  result.end = await page.evaluate("window.__lf3d.state()");
  result.spawns = await page.evaluate("window.__lf3d.spawns()");
  log(`Phase A ok: ${Object.values(result.spawns.counts).reduce((a, b) => a + b, 0)} materialisierte Spawns`);

  if (SHOTS) {
    // ── Phase B: Kontakt-Shots im ECHTEN Szenen-Render (dist, ?sim=bind) ──
    if (!existsSync(`${DIST}/render3d/index.html`)) {
      throw new Error(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
    }
    await browser.close();
    const port2 = 5450 + Math.floor(Math.random() * 60);
    server = spawn("python3", ["-m", "http.server", String(port2), "--bind", "127.0.0.1", "-d", DIST], {
      stdio: "ignore",
    });
    const base = `http://127.0.0.1:${port2}`;
    await new Promise((r) => setTimeout(r, 800));
    browser = await chromium.launch({
      args: [
        "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
      ],
    });
    const ctx2 = await browser.newContext({ viewport: { width: VW, height: VH } });
    const page2 = await ctx2.newPage();
    page2.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
    page2.on("console", (m) => { if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`); });
    page2.on("response", (r) => { if (r.status() >= 400) log(`HTTP ${r.status()}: ${r.url()}`); });

    await page2.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load", timeout: 30000 });
    await page2.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 120000 });
    result.rendererString = await page2.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    log(`Renderer: ${result.rendererString} (valid=${result.rendererValid})`);
    if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

    // Humanoid-Sheets müssen gebunden sein (Blöcke 14–29), bevor gezählt wird.
    await page2.waitForFunction(
      "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
      null, { timeout: 60000 },
    ).catch(() => result.jsErrors.push("console: sheetsReady timeout (Humanoid-Sheets nicht geladen)"));
    result.atlasStatus = await page2.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      return { ...A, texture: undefined, canvas: undefined };
    });
    log(`Atlas: blocks=${result.atlasStatus.blocks}, sheetsReady=${result.atlasStatus.sheetsReady}, real=${result.atlasStatus.real.length} Klassen`);

    // Bind-Lauf in Echtzeit bis --wait-minutes (Tick über __lf3d.simSource).
    const targetTick = WAIT_MINUTES * 60 * 60;
    await page2.waitForFunction(
      (t) => window.__lf3d.simSource.tick && window.__lf3d.simSource.tick() >= t,
      targetTick, { timeout: (WAIT_MINUTES + 2) * 60 * 1000, polling: 5000 },
    );
    log(`Bind-Lauf bei Tick ≥ ${targetTick} (≈ Minute ${WAIT_MINUTES})`);

    // Beleg: Blocks der LEBENDEN Instanzen (Instanz-Position != PARK_M).
    result.renderProof = await page2.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      const mesh = window.__lf3dBillboards.mesh;
      const aData = mesh.geometry.getAttribute("aData").array;
      const im = mesh.instanceMatrix.array;
      const typeHist = {};
      let alive = 0;
      for (let i = 0; i < mesh.count; i++) {
        if (im[i * 16 + 12] > -500) {
          alive++;
          const t = window.__lf3dProbeType?.[i];
          if (t !== undefined) typeHist[t] = (typeHist[t] ?? 0) + 1;
        }
      }
      const blockHist = {};
      for (let i = 0; i < mesh.count; i++) {
        if (im[i * 16 + 12] > -500) {
          const b = aData[i * 3];
          blockHist[b] = (blockHist[b] ?? 0) + 1;
        }
      }
      return {
        blocksPerType: A.blocksPerType,
        realClasses: A.real,
        sheetsReady: A.sheetsReady,
        drawn: mesh.count,
        aliveInstances: alive,
        blockHist,
      };
    });
    const sheetBlocks = Object.keys(result.renderProof.blockHist)
      .map(Number).filter((b) => b >= 14 && b <= 29);
    result.sheetBlocksAlive = sheetBlocks;
    log(`Lebende Instanzen mit Sheet-Block (14–29): ${sheetBlocks.join(", ")}`);
    if (sheetBlocks.length < 3) {
      throw new Error(`NUR ${sheetBlocks.length} Humanoid-Sheet-Blocks lebend (>=3 gefordert)`);
    }

    const shotPath = join(SHOTS_DIR, `m11-sim-humanoid-contact-${TAG}-${VW}x${VH}.png`);
    await new Promise((r) => setTimeout(r, 500));
    await page2.screenshot({ path: shotPath });
    result.shots.push(shotPath);
    log(`Kontakt-Shot: ${shotPath}`);
  }

  result.pass =
    result.rendererValid &&
    result.jsErrors.length === 0 &&
    !!result.spawns?.counts &&
    (!SHOTS || (result.sheetBlocksAlive?.length ?? 0) >= 3);
} catch (e) {
  result.errors = [...(result.errors ?? []), String(e && e.message ? e.message : e)];
  result.pass = false;
} finally {
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${OUT}`);
  if (browser) await browser.close();
  if (vite) vite.kill();
  if (server) server.kill();
}
process.exit(result.pass ? 0 : 1);

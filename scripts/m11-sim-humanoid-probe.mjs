#!/usr/bin/env node
/**
 * m11-sim-humanoid-probe.mjs — Lane m11-sim-humanoid-spawn.
 *
 * Misst die Spawn-Abdeckung der Humanoid-Typen (defIndex 4–29) im Bind-Lauf
 * (SimBindSource, Seed 90210) und liefert Kontakt-Shots im 3D-Szenen-Render.
 *
 * Phase A (immer): Bind-Lauf fast-forward auf --minutes Sim-Minuten; je
 *   defIndex werden Real-Spawns gezählt (spawnAt-Monitor im Page-Kontext) und
 *   das view.type-Histogramm der LEBENDEN Slots aufgezeichnet (Kontrakt:
 *   view.type = defIndex, damit BillboardLayer.blockForType → TYPE_CLASS_IDS).
 * Phase B (--shots): Szene (WorldField + LightsRig + BillboardLayer) rendert
 *   den Lauf ab Minute ≥ 20; ≥ 3 Humanoid-Typen aus Atlas-Blöcken 14–29
 *   sichtbar, Block-Beleg über aData + blocksPerType geprüft.
 *
 * Muster: scripts/m11-render3d-bosssim-probe.mjs — Vite-Devserver, Probe-HTML
 * per Route eingespielt, Playwright-Chromium mit --use-angle=gles-egl
 * (Intel-iGPU, SwiftShader/llvmpipe = FAIL). KEINE FPS-Messung → kein flock.
 *
 * Aufruf:
 *   node scripts/m11-sim-humanoid-probe.mjs [--minutes 30] [--tag baseline]
 *       [--shots] [--viewport 1280x720]
 *       [--out ~/games/.evidence/m11-sim-humanoid-spawn/spawn-probe-<tag>.json]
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
const hasFlag = (name) => process.argv.includes(`--${name}`);

const REPO = resolve(import.meta.dirname, "..");
const MINUTES = Number(arg("minutes", "30"));
const TAG = arg("tag", "after");
const SHOTS = hasFlag("shots");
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

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style>
</head><body><script type="module">
import { createSimBindSource } from "/src/render3d/simSource.ts";
import { BillboardLayer } from "/src/render3d/billboards.ts";
import { LightsRig } from "/src/render3d/lights.ts";
import { WorldField, heightNearest } from "/src/render3d/worldfield.ts";
import { ENEMIES, ENEMY_LIST } from "/src/data/enemies.ts";

// Kein bare-"three"-Import möglich (route-fulfilled HTML wird von Vite nicht
// transformiert) — THREE kommt aus dem BillboardLayer-Debug-Hook.
const PARK_M = -1000;
const src = createSimBindSource();

// Spawn-Monitor: spawnAt wrapper (RNG-Strom unverändert — nur Zählung).
// Zählt nur MATERIALISIERTE Spawns (Längen-Delta) — abgewiesene Calls am
// Pool-Deckel (spawnAt early-return) zählen nicht als Spawn.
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

// BillboardLayer an eine Dummy-Scene hängen, dann THREE aus dem Hook lesen
// und die echte Szene bauen (Muster bosssim-probe / main.ts-Verkabelung).
const dummyScene = { add() {}, remove() {} };
const billboards = new BillboardLayer(src.view, dummyScene);
const THREE = window.__lf3dBillboardAtlasDebug.THREE;

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
const scene = new THREE.Scene();
scene.add(billboards.mesh);
scene.add(billboards.shadows);
const camera = new THREE.PerspectiveCamera(25, 1, 0.5, 300);
const lights = new LightsRig(scene);
const world = new WorldField(null);
scene.add(world.group);

let lastNow;
let running = false;
function frame(now) {
  const dt = Math.min(0.1, (now - (lastNow ?? now)) / 1000);
  lastNow = now;
  lights.update(src.view.playerX, src.view.playerZ, now / 1000);
  if (running) src.advance(dt);
  billboards.update(src.view, lights.lantern.position, now / 1000);
  renderer.render(scene, camera);
  window.requestAnimationFrame(frame);
}

// Lebende Slots (x != PARK) + Histogramme im Page-Kontext lesen.
function state() {
  const v = src.view;
  const alive = [];
  for (let i = 0; i < v.count; i++) if (v.x[i] > PARK_M / 2) alive.push(i);
  const typeHist = {};
  for (const i of alive) typeHist[v.type[i]] = (typeHist[v.type[i]] ?? 0) + 1;
  const defHist = {};
  for (const e of src.entities) defHist[e.defIndex] = (defHist[e.defIndex] ?? 0) + 1;
  // Blocks der Instanz-Attribute (aData: block, frame, facing).
  const aData = billboards.mesh.geometry.getAttribute("aData").array;
  const blockHist = {};
  for (const i of alive) {
    const b = aData[i * 3];
    blockHist[b] = (blockHist[b] ?? 0) + 1;
  }
  return {
    tick: src.tick.value,
    aliveCount: src.enemyCount(),
    entitiesLen: src.entities.length,
    defHist,
    typeHist,
    blockHist,
    player: { x: src.view.playerX, z: src.view.playerZ },
  };
}

// Humanoid-Typen (Block >= 14 = Humanoid-Sheet-Block) nahe dem Spieler finden.
function humanoidTargets(minBlock) {
  const A = window.__lf3dBillboardAtlas;
  const v = src.view;
  const px = v.playerX, pz = v.playerZ;
  const cand = [];
  for (let i = 0; i < v.count; i++) {
    if (v.x[i] <= PARK_M / 2) continue;
    const block = A.blocksPerType[v.type[i]];
    if (block >= minBlock) {
      cand.push({ i, type: v.type[i], block, d: Math.hypot(v.x[i] - px, v.z[i] - pz) });
    }
  }
  // pro Typ der nächste
  const byType = new Map();
  for (const c of cand) {
    if (!byType.has(c.type) || byType.get(c.type).d > c.d) byType.set(c.type, c);
  }
  return [...byType.values()].sort((a, b) => a.d - b.d);
}

window.__lf3d = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  info: renderer.info,
  spawns: () => ({ counts: spawnCounts, firstTick: firstSpawnTick }),
  atlasReady: () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady,
  fastForward: (seconds) => {
    // Direkt stepTick (SimClock.advance hat eine Realzeit-Fuse je Aufruf —
    // bosssim-probe-Muster): deterministischer Takt bleibt erhalten.
    for (let i = 0; i < seconds * 60; i++) src.stepTick();
    return state();
  },
  start: () => { running = true; window.requestAnimationFrame(frame); resize(); return true; },
  state: () => state(),
  targets: (minBlock) => humanoidTargets(minBlock),
  // Kamera auf eine Ziel-Gruppe setzen (Kontaktshot).
  frameTargets: (targets) => {
    const v = src.view;
    let cx = 0, cz = 0, r = 4;
    for (const t of targets) { cx += v.x[t.i]; cz += v.z[t.i]; }
    cx /= targets.length; cz /= targets.length;
    let maxD = 0;
    for (const t of targets) maxD = Math.max(maxD, Math.hypot(v.x[t.i] - cx, v.z[t.i] - cz));
    r = Math.max(3.5, maxD * 1.6);
    const gy = heightNearest(cx, cz);
    camera.position.set(cx + r * 1.4, gy + r * 0.9, cz + r * 1.4);
    camera.lookAt(cx, gy + 0.8, cz);
    return { cx, cz, r, n: targets.length };
  },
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

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

let browser = null;
try {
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
  await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 60000 });

  result.rendererString = await page.evaluate("window.__lf3d.rendererString");
  result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
  log(`Renderer: ${result.rendererString} (valid=${result.rendererValid})`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  // Phase A: Bind-Lauf fast-forward (Stücke je 60 s Sim-Zeit, Fortschritt im Log).
  for (let m = 1; m <= MINUTES; m++) {
    const st = await page.evaluate((s) => window.__lf3d.fastForward(s), 60);
    if (m % 5 === 0 || m === MINUTES) {
      log(`Minute ${m}: tick=${st.tick}, alive=${st.aliveCount}, entities=${st.entitiesLen}, typen=(${Object.keys(st.defHist).length})`);
    }
  }
  const end = await page.evaluate("window.__lf3d.state()");
  result.end = end;
  result.spawns = await page.evaluate("window.__lf3d.spawns()");

  // Phase B: Kontakt-Shots (nur wenn angefordert — Braucht gebundene Sheets).
  if (SHOTS) {
    await page.waitForFunction("window.__lf3d.atlasReady && window.__lf3d.atlasReady()", null, { timeout: 30000 })
      .catch(() => result.jsErrors.push("console: sheetsReady timeout (Humanoid-Sheets nicht geladen)"));
    result.atlasStatus = await page.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      return { ...A, texture: undefined, canvas: undefined };
    });
    await page.evaluate("window.__lf3d.start()");
    await new Promise((r) => setTimeout(r, 800));

    // >= 3 Humanoid-Typen (Block >= 14) nahe beieinander suchen und framen.
    let targets = await page.evaluate("window.__lf3d.targets(14)");
    log(`Humanoid-Kandidaten (Block>=14): ${targets.map((t) => `type${t.type}/block${t.block}`).join(", ")}`);
    if (targets.length < 3) {
      // Weitere Humanoiden herbeiziehen: weiter fast-forwarden (Minute läuft weiter).
      for (let k = 0; k < 6 && targets.length < 3; k++) {
        await page.evaluate((s) => window.__lf3d.fastForward(s), 30);
        targets = await page.evaluate("window.__lf3d.targets(14)");
      }
    }
    result.targets = targets;
    if (targets.length < 3) throw new Error(`NUR ${targets.length} Humanoid-Typen sichtbar (Block>=14) — K2 nicht erfüllbar`);

    const framed = await page.evaluate((t) => window.__lf3d.frameTargets(t), targets);
    log(`Kamera gerahmt: ${JSON.stringify(framed)}`);
    await new Promise((r) => setTimeout(r, 900));
    const shotPath = join(SHOTS_DIR, `m11-sim-humanoid-contact-${TAG}-${VW}x${VH}.png`);
    await page.screenshot({ path: shotPath });
    result.shots.push(shotPath);

    // Block-Beleg NACH dem Render: aData block je gerahmtem Slot + sichtbar.
    result.renderProof = await page.evaluate((t) => {
      const A = window.__lf3dBillboardAtlas;
      const mesh = window.__lf3dBillboards.mesh;
      const aData = mesh.geometry.getAttribute("aData").array;
      const srcState = window.__lf3d.state();
      return {
        blocksPerType: A.blocksPerType,
        real: A.real,
        sheetsReady: A.sheetsReady,
        drawn: mesh.count,
        targets: t.map((x) => ({ type: x.type, expectedBlock: A.blocksPerType[x.type] })),
        blockHist: srcState.blockHist,
        typeHist: srcState.typeHist,
      };
    }, targets);
  }

  result.pass =
    result.rendererValid &&
    result.jsErrors.length === 0 &&
    !!result.spawns?.counts;
} catch (e) {
  result.errors = [...(result.errors ?? []), String(e && e.message ? e.message : e)];
  result.pass = false;
} finally {
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
  log(`Beleg: ${OUT}`);
  if (browser) await browser.close();
  vite.kill();
}
process.exit(result.pass ? 0 : 1);

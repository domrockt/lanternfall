/**
 * m11-weapon-vfx-live-probe.mjs — Lane m11-render3d-weapon-vfx-live (K1/K4).
 *
 * Beleg am ECHTEN Game-Entry (dist/render3d/index.html?sim=bind&probe=1&res=host&combat=bot
 * — main.ts, NICHT ein Probe-Harness): die gemalten Waffen-Shot-Sprites werden
 * im Frame-Pfad über `spawnWeaponFx(weaponVfxPlan(id), x, z, seedSalt)` aus dem
 * echten Waffenfeuer der Bind-Quelle gespawnt (K2). Die Probe misst:
 * - `__lf3d.weaponVfx.spawns` (echte spawnWeaponFx-Aufrufe im Frame-Loop),
 * - den beobachteten Projektilsatz (Waffenfeuer-Quelle, K1),
 * - Renderer-String (iGPU, kein SwiftShader), 0 JS-Fehler,
 * - 1 Shot 960x540 und 1 Shot 1280x720 im Spielgeschehen (>= 100 Gegner).
 *
 * Vorher-Baseline (K1, ohne K2): main.ts enthielt KEINEN spawnWeaponFx-Aufruf
 * (grep 0, Beleg im Brief) und `bindCombatEnabled=false` → 0 Schüsse/0 Spawns.
 *
 * KEINE FPS-/Echtzeitmessung → ohne flock (JS-Zähler, keine Wall-Clock-Gates).
 * Aufruf: npm run build && node scripts/m11-weapon-vfx-live-probe.mjs \
 *   [--out <dir>] [--shots <dir>] [--min-enemies 100]
 * Ergebnisse: $OUT/nachher.json + Shots in $SHOTS (Default vorhandenes shots/abnahme).
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-weapon-vfx-live")));
const SHOTS = resolve(arg("shots", resolve("shots/abnahme")));
const MIN_ENEMIES = Number(arg("min-enemies", "100"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const TAG = arg("tag", "nachher");

const result = {
  script: "scripts/m11-weapon-vfx-live-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&probe=1&res=host&combat=bot (ECHTER Game-Entry, main.ts)",
  rendererString: null,
  rendererValid: false,
  warmup: { ticksRun: 0, aliveStart: 0, aliveEnd: 0, minEnemies: MIN_ENEMIES },
  measure: { spawns: 0, skipped: 0, projectiles: 0, liveQuads: 0, quadKinds: [], fxSpawnsTotal: 0 },
  shots: [],
  errors: [],
  gates: {},
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

const port = 6100 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

let browser = null;
let lastFailedUrl = "";
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Bekannte props-GLB-404s sind Fallback, kein Renderer-Fehler.
    if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(lastFailedUrl)) return;
    result.errors.push(`console: ${t}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) lastFailedUrl = r.url();
  });

  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=bot`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lf3d, { timeout: 25000 });
  await page.waitForFunction(() => window.__lf3d.simSource.injected === true, { timeout: 10000 });

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));

  // Warmup: den echten Sim-Tick direkt vorspulen (Tick-Schleife, kein Harness-
  // Modul). Der Frame-Loop läuft dabei weiter und spawnt die Waffen-VFX selbst.
  // Combat hält den Schwarm klein (~30 lebende); für den K4-Beleg (>= 100
  // Gegner, AGENTS-Regel „Gegner nachspawnen“) füllt die Probe danach über den
  // dokumentierten Spawn-Helfer der Quelle auf — reine Debug-Inszenierung.
  const warm = await page.evaluate(async (minEnemies) => {
    const src = window.__lf3dSimBind?.source;
    if (!src) return { ticksRun: 0, aliveStart: 0, aliveEnd: 0, injected: 0, error: "kein __lf3dSimBind" };
    const start = src.enemyCount();
    let ticks = 0;
    const MAX = 24000; // ~6,7 Sim-Minuten
    while (src.enemyCount() < 40 && ticks < MAX) {
      for (let i = 0; i < 300; i++) { src.stepTick(); ticks++; }
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    // Debug-Nachspawn für den dichten Beleg (kein Spielverhalten, nur Probe).
    // Die Zusatz-Gegner bekommen „god mode“-HP (AGENTS: Gegner nachspawnen),
    // sonst räumt der L8-Bot die 160 in unter einer Sekunde ab — der Beleg soll
    // das Waffen-VFX im dichten Schwarm zeigen, nicht nach dem Kampf.
    let injected = 0;
    const mix = ["skeleton", "bogzombie", "skeleton", "mudling", "skeleton", "bat"];
    if (typeof src.spawnOnRing === "function") {
      const before = src.entities.length;
      while (src.enemyCount() < minEnemies + 40 && injected < 400) {
        src.spawnOnRing(mix[injected % mix.length]);
        injected++;
      }
      for (let i = before; i < src.entities.length; i++) src.entities[i].hp = 1e9;
      for (let i = 0; i < src.entities.length; i++) src.entities[i].hp = 1e9;
    }
    // Ein Frame rendern lassen, damit der neue Schwarm in der SoA-Sicht steht.
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    return { ticksRun: ticks, aliveStart: start, aliveEnd: src.enemyCount(), injected };
  }, MIN_ENEMIES);
  result.warmup.ticksRun = warm.ticksRun ?? 0;
  result.warmup.aliveStart = warm.aliveStart ?? 0;
  result.warmup.aliveEnd = warm.aliveEnd ?? 0;
  result.warmup.injected = warm.injected ?? 0;
  if (warm.error) result.errors.push(warm.error);

  // Messfenster: Zähler nullen, dann ~1,6 s echte Frames (der Bot feuert weiter).
  await page.evaluate(() => window.__lf3d.weaponVfx.resetCounters());
  const samples = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(200);
    samples.push(await page.evaluate(() => ({
      spawns: window.__lf3d.weaponVfx.spawns(),
      skipped: window.__lf3d.weaponVfx.skipped(),
      projectiles: window.__lf3d.weaponVfx.projectiles(),
      evoSpawns: window.__lf3d.weaponVfx.evoSpawns(),
      liveQuads: window.__lf3d.fx.metrics.liveQuads,
      kinds: window.__lf3d.fx.state().quadKinds,
      enemies: window.__lf3dSimBind?.source?.enemyCount?.() ?? -1,
      enabled: window.__lf3d.weaponVfx.enabled(),
    })));
  }
  const last = samples[samples.length - 1];
  result.measure.spawns = last.spawns;
  result.measure.evoSpawns = last.evoSpawns;
  result.measure.skipped = last.skipped;
  result.measure.projectiles = last.projectiles;
  result.measure.liveQuads = last.liveQuads;
  result.measure.enabled = last.enabled;
  result.measure.samples = samples;
  // Quad-Arten aus dem Fx-Zustand (Waffen-Kinds sind die plan-getriebenen).
  result.measure.quadKinds = await page.evaluate(() => {
    const st = window.__lf3d.fx.state();
    return { kinds: st.quadKinds, liveQuads: st.liveQuads, liveRings: st.liveRings, consumed: st.consumed };
  });
  // Positions-Beleg (Reviewer/AD): FX müssen AM SPIELER liegen, nicht am
  // Ursprung — Meter-Vergleich, Radius 8 m.
  result.measure.near = await page.evaluate(() => {
    const p = window.__lf3d.simSource.player();
    const near = window.__lf3d.weaponVfx.quads().filter(
      (q) => Math.hypot(q.x - p.x, q.z - p.z) < 8,
    );
    return {
      player: p,
      nearCount: near.length,
      nearKinds: [...new Set(near.map((q) => q.kind))],
      sample: near.slice(0, 6),
      atlas: (() => { const a = window.__lf3d.weaponVfx.atlas(); return a ? { loaded: a.loaded, total: a.total, ready: a.ready, failed: a.failed } : null; })(),
    };
  });

  // Beleg-Shots 960 + 1280: Auflösung setzen, auf einen frischen Waffen-Spawn
  // warten (TTL 0.14 s) und sofort aufnehmen. Burst + Auswahl mit max. Beleg.
  async function shotAt(w, h, name) {
    await page.evaluate(([a, b]) => window.__lf3d.setResolution(a, b), [w, h]);
    await page.waitForTimeout(350);
    const file = resolve(SHOTS, name);
    let state = null;
    // Bis zu 8 Versuche: auf einen frischen Waffen-Spawn warten (TTL 0.14 s)
    // und SOFORT aufnehmen — der Beleg muss die Waffe WÄHREND der Wirkung
    // zeigen (AGENTS). Nach der Aufnahme prüfen, ob kind 100 live war; sonst
    // (Screenshot-Latenz > TTL) wiederholen.
    for (let attempt = 0; attempt < 8; attempt++) {
      const before = await page.evaluate(() => window.__lf3d.weaponVfx.spawns());
      await page.waitForFunction(
        (b) => window.__lf3d.weaponVfx.spawns() > b,
        before,
        { timeout: 3000 },
      ).catch(() => { /* TTL kurz: Versuch zählt trotzdem */ });
      const pre = await page.evaluate(() => {
        const p = window.__lf3d.simSource.player();
        const near = window.__lf3d.weaponVfx.quads().filter(
          (q) => Math.hypot(q.x - p.x, q.z - p.z) < 8,
        );
        // Signatur im PEAK (frisch gespawnt) — sonst zeigt der Shot nur den
        // ausgebrannten Rest (AD-Befund R2).
        const sig = near.filter((q) => q.kind === 101);
        return {
          fx: window.__lf3d.fx.state(),
          nearKinds: [...new Set(near.map((q) => q.kind))],
          nearCount: near.length,
          freshSigAge: sig.length ? Math.min(...sig.map((q) => q.age)) : null,
        };
      });
      await page.screenshot({ path: file });
      state = await page.evaluate(() => ({
        spawns: window.__lf3d.weaponVfx.spawns(),
        projectiles: window.__lf3d.weaponVfx.projectiles(),
        fx: window.__lf3d.fx.state(),
        enemies: window.__lf3dSimBind?.source?.enemyCount?.() ?? -1,
      }));
      state.pre = pre;
      // Beleg gilt nur, wenn die Signatur (101, TTL 0.24-0.75 s) VOR dem
      // Screenshot am Spieler lag; Schuss (100, 0.14 s) als Bonus.
      if (pre.nearKinds.includes(101) && pre.freshSigAge !== null && pre.freshSigAge < 0.15
        && (pre.nearKinds.includes(100) || (pre.fx.quadKinds ?? []).includes(100))) break;
      await page.waitForTimeout(120);
    }
    result.shots.push({ path: file, width: w, height: h, state });
  }
  await shotAt(960, 540, `m11-weapon-vfx-live-960-${TAG}.png`);
  await shotAt(1280, 720, `m11-weapon-vfx-live-1280-${TAG}.png`);
  await page.evaluate(() => window.__lf3d.setResolution(1280, 720));

  // Tore
  const kindsSeen = new Set(samples.flatMap((s) => s.kinds ?? []));
  const maxEnemies = Math.max(...samples.map((s) => s.enemies ?? 0));
  result.measure.kindsSeen = [...kindsSeen];
  result.measure.maxEnemiesSeen = maxEnemies;
  result.gates = {
    renderer: result.rendererValid,
    warmupEnemies: maxEnemies >= MIN_ENEMIES,
    weaponSpawns: result.measure.spawns >= 1,
    weaponQuads: kindsSeen.has(100),
    signatureQuads: kindsSeen.has(101),
    evoSpawns: result.measure.evoSpawns >= 1,
    shotWeaponQuads: result.shots.length === 2
      && result.shots.every((s) => (s.state?.pre?.nearKinds ?? []).includes(100)),
    shotSignatureQuads: result.shots.length === 2
      && result.shots.every((s) => (s.state?.pre?.nearKinds ?? []).includes(101)),
    projectiles: result.measure.projectiles >= 1,
    fxNearPlayer: (result.measure.near?.nearCount ?? 0) >= 1
      && (result.measure.near?.nearKinds ?? []).includes(101),
    atlasLoaded: result.measure.near?.atlas?.ready === true
      && result.measure.near?.atlas?.failed === false,
    jsErrors: result.errors.length === 0,
    shots: result.shots.length === 2 && result.shots.every((s) => existsSync(s.path)),
  };
  result.pass = Object.values(result.gates).every(Boolean);
} catch (e) {
  result.errors.push(`probe: ${e?.stack ?? e}`);
  result.pass = false;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

writeFileSync(resolve(OUT, `m11-weapon-vfx-live-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass, gates: result.gates, errors: result.errors,
  renderer: result.rendererString,
  warmup: result.warmup,
  measure: {
    spawns: result.measure.spawns, evoSpawns: result.measure.evoSpawns, skipped: result.measure.skipped,
    projectiles: result.measure.projectiles, liveQuads: result.measure.liveQuads,
    quadKinds: result.measure.quadKinds,
    near: result.measure.near,
  },
  shots: result.shots.map((s) => s.path),
}, null, 2));
process.exit(result.pass ? 0 : 1);

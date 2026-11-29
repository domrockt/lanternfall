/**
 * m11-render3d-fxmain-probe.mjs — Lane m11-render3d-fx-main-anschluss (K4).
 *
 * Probe auf der dist-AUSGABE über den ECHTEN Game-Entry-Pfad
 * (dist/render3d/index.html?sim=bind&probe=1&res=host — main.ts, nicht der
 * Probe-Harness der fx-layer-Lane): die Effekt-Ebene ist dort im Boot
 * instanziiert (K1), an der S2-Brücke der Sim-Bindung (K2) und am
 * LEVEL_UP-Anker (K3). Der Probe pusht sein Szenario an den VERTRAGSRAND —
 * in den echten SimEventRing (__lf3d.fx.ring), den die FxLayer je Frame im
 * echten Frame-Loop drainiert — und belegt:
 * - mindestens EINEN Shot mit ≥ 2 sichtbaren Effekttypen (HIT-Funken +
 *   CHEST-Glow + BOSS-Ring + LEVEL_UP-Ring am Anker),
 * - Tore wie in der fx-layer-Lane: Draw-Calls-Delta ≤ 2, fx-JS < 0.5 ms,
 * - WebGL-Renderer-String (iGPU, kein SwiftShader) im Beleg,
 * - 0 JS-Fehler (Seite/Console; bekannte props-404s ausgenommen).
 *
 * KEINE FPS-/Echtzeit-Messung (JS-Zeiten in-page via __lf3d.fx.jsMs, feste
 * Tore) → ohne flock. Aufruf:
 *   node scripts/m11-render3d-fxmain-probe.mjs [--dist dist] [--viewport 1280x720]
 * Ergebnis: ~/games/.evidence/m11-render3d-fx-main-anschluss/fxmain-probe.json
 *           fxmain-game-entry-peak.png / fxmain-game-entry-late.png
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
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const OUT = resolve(homedir(), "games/.evidence/m11-render3d-fx-main-anschluss");
const SHOT_PEAK = "fxmain-game-entry-peak.png";
const SHOT_LATE = "fxmain-game-entry-late.png";

const result = {
  script: "scripts/m11-render3d-fxmain-probe.mjs",
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&probe=1&res=host (ECHTER Game-Entry, main.ts)",
  budget: { drawCallsDelta: "≤ 2 (EIN Aufruf je Attribut-Gruppe je Layer)", fxJs: "< 0.5 ms je Frame" },
  simSource: { injected: false, kind: null, label: null },
  errors: [],
  rendererString: null,
  rendererValid: false,
  before: null,
  during: null,
  late: null,
  gates: {},
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen.`);
  process.exit(1);
}

const port = 5900 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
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
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    const t = m.text();
    if (m.type() !== "error") return;
    // Bekannte 404s der .glb-Requisiten sind kein Renderer-Fehler (Muster
    // simbind-probe: propsGltf fällt auf Prozedural-Fallbacks zurück).
    if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(lastFailedUrl)) return;
    result.errors.push(`console: ${t}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) lastFailedUrl = r.url();
  });
  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host`, { waitUntil: "load" });

  // Boot: __lf3d + gebundene Quelle (K2: FxLayer hängt an der Sim-Bindung).
  await page.waitForFunction(() => !!window.__lf3d, { timeout: 20000 });
  await page.waitForFunction(
    () => window.__lf3d.simSource.injected === true,
    { timeout: 10000 },
  );
  result.simSource = await page.evaluate(() => ({
    injected: window.__lf3d.simSource.injected,
    kind: window.__lf3d.simSource.kind,
    label: window.__lf3d.simSource.label,
  }));

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  // Warmup (Boot, Wellen-Start, Shaders kompiliert), dann Baseline lesen:
  // der Ring ist in dieser Phase leer (Brücke emittiert nur SPAWN → kein
  // Licht) — baseline = MIN über Samples (konservativ fürs Delta).
  await page.waitForTimeout(2000);
  const readInfo = () => page.evaluate(() => ({
    calls: window.__lf3d.info.render.calls,
    tris: window.__lf3d.info.render.triangles,
    fx: window.__lf3d.fx.state(),
    fxJsMs: window.__lf3d.fx.jsMs(),
    frameJsMs: window.__lf3d.jsMs(),
  }));
  const beforeSamples = [];
  for (let i = 0; i < 8; i++) {
    beforeSamples.push(await readInfo());
    await page.waitForTimeout(100);
  }
  result.before = {
    callsMin: Math.min(...beforeSamples.map((s) => s.calls)),
    trisMin: Math.min(...beforeSamples.map((s) => s.tris)),
    fx: beforeSamples[beforeSamples.length - 1].fx,
    samples: beforeSamples.length,
  };

  // Szenario an den VERTRAGSRAND pushen (echter Ring des Game-Entry): 10 HIT
  // um den Spieler + CHEST-Glow + BOSS-Ring + LEVEL_UP-Ring am Anker.
  const pushed = await page.evaluate(() => {
    const p = window.__lf3d.probePos();
    const PX = 32; // v1-Pixel pro Meter (units.ts PX_PER_METER)
    const ring = window.__lf3d.fx.ring;
    const px = (dx) => Math.round((p.x + dx) * PX);
    const pz = (dz) => Math.round((p.z + dz) * PX);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ring.pushHit(0, i, px(Math.cos(a) * (1.1 + (i % 2) * 0.5)), pz(Math.sin(a) * (1.1 + (i % 2) * 0.5)), 8 + i * 5);
    }
    ring.pushChest(1, px(-1.6), pz(1.2));
    ring.pushBoss(2, 0, px(1.0), pz(-0.6));
    ring.pushLevelUp(3, 5);
    return p;
  });
  result.playerAtPush = pushed;

  // PEAK: sofort Shot + Info lesen (HIT/CHEST/BOSS/LEVEL_UP alle lebendig).
  result.during = await readInfo();
  await page.screenshot({ path: resolve(OUT, SHOT_PEAK) });

  // LATE: ~0.45 s später (Chest-Glow + Ringe leben, HIT verklungen) —
  // Level-Up-Ring sitzt am Spieler-Anker (K3-Beleg im Bild).
  await page.waitForTimeout(450);
  result.late = await readInfo();
  await page.screenshot({ path: resolve(OUT, SHOT_LATE) });

  /* Tore (§10, wie fx-layer-Lane) ------------------------------------------ */
  const callsMax = Math.max(result.during.calls, result.late.calls);
  const dcDelta = callsMax - result.before.callsMin;
  const fxJsMax = Math.max(result.during.fxJsMs.max, result.late.fxJsMs.max);
  const effectKinds = Array.from(
    new Set([...result.during.fx.quadKinds, ...result.during.fx.ringKinds]),
  );
  result.gates = {
    drawCallsDelta: { value: dcDelta, limit: 2, pass: dcDelta <= 2, note: "EIN Aufruf je Attribut-Gruppe je Layer (Billboard + Ring)" },
    fxJs: { value: +fxJsMax.toFixed(4), limit: 0.5, pass: fxJsMax < 0.5, note: "fx.update je Frame (Game-Entry, __lf3d.fx.jsMs.max)" },
    effectTypes: { value: effectKinds, min: 2, pass: effectKinds.length >= 2, note: "≥ 2 Effektarten im echten Rendepfad lebendig (SIM_EVENT-Kind-Werte)" },
    liveFx: { value: { liveQuads: result.during.fx.liveQuads, liveRings: result.during.fx.liveRings }, pass: result.during.fx.liveQuads > 0 && result.during.fx.liveRings > 0 },
    renderer: { pass: result.rendererValid, value: result.rendererString },
    jsErrors: { value: result.errors.length, limit: 0, pass: result.errors.length === 0 },
  };
  result.pass = Object.values(result.gates).every((g) => g.pass);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

writeFileSync(resolve(OUT, "fxmain-probe.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

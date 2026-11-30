/**
 * m11-pickups-wiring-probe.mjs — Lane m11-render3d-pickups-live-wiring (K4).
 *
 * Live-Probe am ECHTEN Spiel-Frame (dist/render3d/?sim=bind, NICHT Probe-Entry):
 * der in main.ts verdrahtete PickupsLayer bekommt über die Probe-API
 * __lf3dPickups.layer ein DEATH-Ereignis nahe dem Held (Eigener Minimal-Ring,
 * Vertrag PickupEventSource) und der Frame-Loop (drainEvents → stepSim →
 * render) spiegelt den Gem ins Bild.
 *
 * Gates:
 * - Wiring: __lf3dPickups im Live-Entry definiert (mesh.name "pickups",
 *   layer.director.gems ≥ 1 nach dem DEATH-Feed) — Konsolen-Beleg.
 * - Sicht: Gem-Körper-Pixel (Palettenfarben bone/boneLight/amber/crimson/
 *   hotRed) im Closeup-Frame UND 1-px-Sparkle (candleWhite/lanternWhite,
 *   ~30 % Duty → Blink über 8 Samples) — Vorher/Nachher-Vergleich im selben
 *   Bildraum (Vorher = vor dem DEATH-Feed, Falsch-Positive der Szene raus).
 * - 0 JS-Fehler, WebGL-Renderer iGPU (kein SwiftShader/llvmpipe).
 *
 * Belege: ~/games/.evidence/m11-render3d-pickups-live-wiring/probe.json + PNGs
 * Abnahme: shots/abnahme/m11-pickups-live-wiring-game*.png (explizit git-adden)
 *
 * Aufruf: node scripts/m11-pickups-wiring-probe.mjs  (erst npm run build;
 * kein flock — Screenshots sind lastunabhängig)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-pickups-live-wiring");
const SHOTS = resolve("shots/abnahme");

const result = {
  script: "scripts/m11-pickups-wiring-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  wiring: null,
  errors: [],
  before: [],
  after: [],
  gates: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- Statischer Build-Server ---------------------------------------------------
const distPort = 5940 + Math.floor(Math.random() * 20);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort),
  "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;
for (let i = 0; i < 100; i++) {
  try {
    const r = await fetch(`${distBase}/render3d/index.html`);
    if (r.ok) break;
  } catch { /* noch nicht bereit */ }
  await new Promise((r) => setTimeout(r, 100));
}

// --- Palette (Spiegel src/palette.ts, Muster m11-evo-hint-probe) ----------------
const PAL = (() => {
  const text = execFileSync("node", ["-e", `
    const t = require("fs").readFileSync("src/palette.ts", "utf8");
    const idx = {}; const name = {};
    for (const m of t.matchAll(/0x([0-9a-fA-F]{6}),\\s*\\/\\/\\s*(\\d+)\\s+(\\w+)/g)) {
      idx[m[2]] = m[1]; name[m[3]] = parseInt(m[2], 10);
    }
    console.log(JSON.stringify({ idx, name }));
  `], { encoding: "utf8" });
  return JSON.parse(text);
})();
const BODY_NAMES = ["bone", "boneLight", "amber", "crimson", "hotRed"];
const SPARK_NAMES = ["candleWhite", "lanternWhite"];
const bodyRgb = BODY_NAMES.map((n) => parseInt(PAL.idx[PAL.name[n]], 16));
const sparkRgb = SPARK_NAMES.map((n) => parseInt(PAL.idx[PAL.name[n]], 16));

// --- Pixel-Messung (PIL, After-before im selben Bildraum) -----------------------
// Es zählen nur Pixel DER Ziel-Farben mit kleinem Toleranzradius (Post-Pipeline
// verschiebt Farben leicht). Region: Spielfeld-Mitte (Closeup frammt den Held).
const PY_MEASURE = `
import json, sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
W, H = im.size
x0, y0, x1, y1 = int(W*0.25), int(H*0.2), int(W*0.95), int(H*0.85)
body = json.loads(sys.argv[2]); spark = json.loads(sys.argv[3])
TOL = 56
px = im.load()
nb = ns = 0
bmin = None; smin = None
for y in range(y0, y1):
    for x in range(x0, x1):
        r, g, b = px[x, y]
        for c in body:
            if abs(r-(c>>16))<=TOL and abs(g-((c>>8)&255))<=TOL and abs(b-(c&255))<=TOL:
                nb += 1
                if bmin is None or (r,g,b) not in []: pass
                break
        else:
            for c in spark:
                if abs(r-(c>>16))<=TOL and abs(g-((c>>8)&255))<=TOL and abs(b-(c&255))<=TOL:
                    ns += 1
                    break
# Cluster-Kasten der Körper-Pixel (für Zoom-Crop)
box = None
if nb > 0:
    xs = []; ys = []
    for y in range(y0, y1, 2):
        for x in range(x0, x1, 2):
            r, g, b = px[x, y]
            for c in body:
                if abs(r-(c>>16))<=TOL and abs(g-((c>>8)&255))<=TOL and abs(b-(c&255))<=TOL:
                    xs.append(x); ys.append(y); break
    if xs:
        pad = 24
        box = [max(0,min(xs)-pad), max(0,min(ys)-pad), min(W,max(xs)+pad), min(H,max(ys)+pad)]
print(json.dumps({"body": nb, "sparkle": ns, "box": box}))
`;

function measure(path) {
  const out = execFileSync("python3", ["-c", PY_MEASURE, path,
    JSON.stringify(bodyRgb), JSON.stringify(sparkRgb)], { encoding: "utf8" });
  return JSON.parse(out);
}

// --- Ablauf ----------------------------------------------------------------------
let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({
    viewport: { width: 640, height: 360 }, deviceScaleFactor: 1,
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
  await page.evaluate(() => window.__lf3d.setResolution(640, 360));
  await page.evaluate(() => document.getElementById("lf3d-status")?.remove());

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  const r = (result.rendererString || "").toLowerCase();
  result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
    && r !== "unknown" && r.length > 0;

  // Wiring-Beleg (Konsolen-Beleg Abnahme): Hook im Live-Entry definiert.
  result.wiring = await page.evaluate(() => {
    const hook = window.__lf3dPickups;
    if (!hook) return { defined: false };
    return {
      defined: true,
      meshName: hook.mesh?.name ?? null,
      activeCount: hook.layer?.activeCount ?? -1,
      meshCount: hook.mesh?.count ?? -1,
    };
  });

  // Closeup-Kamera auf den Held (Anker), Spieler anhalten.
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("closeup");
    const a = window.__lf3d.anchor;
    window.__lf3d.sight.setPose(a.x, a.z);
  });
  await new Promise((r2) => setTimeout(r2, 600));

  // Vorher: 3 Frames (Szene ohne injizierten Gem — Baseline für Strichel).
  for (let i = 0; i < 3; i++) {
    const p = resolve(EVIDENCE, `vorher-${i}.png`);
    await page.screenshot({ path: p });
    result.before.push(measure(p));
    await new Promise((r2) => setTimeout(r2, 180));
  }
  const beforeSparkMax = Math.max(...result.before.map((b) => b.sparkle));

  // DEATH nahe dem Held füttern (2,1 m ost, 0,4 m süd — außerhalb des Magnet-
  // radius 48 px bei ~67 px Distanz, damit der Gem sichtbar bleibt).
  const feed = await page.evaluate(() => {
    const hook = window.__lf3dPickups;
    if (!hook?.layer) return { ok: false };
    const PX_PER_M = 32;
    const a = window.__lf3d.anchor;
    const x = Math.round((a.x + 2.1) * PX_PER_M);
    const y = Math.round((a.z + 0.4) * PX_PER_M);
    const ev = { kind: 1, tick: 0, index: -1, x, y, aux: 0 };
    const ring = { count: 1, peek: () => ev, drain: () => {} };
    hook.layer.drainEvents(ring);
    return { ok: true, gems: hook.layer.director.gems.length, x, y };
  });
  result.feed = feed;

  // Nachher: 8 Frames über ~1,8 s (Blink ~30 % Duty → mehrere On-Fenster).
  let bestIdx = -1; let bestSpark = -1;
  for (let i = 0; i < 8; i++) {
    const p = resolve(EVIDENCE, `nachher-${i}.png`);
    await page.screenshot({ path: p });
    const m = measure(p);
    result.after.push(m);
    if (m.sparkle > bestSpark) { bestSpark = m.sparkle; bestIdx = i; }
    await new Promise((r2) => setTimeout(r2, 220));
  }
  const afterBodyMax = Math.max(...result.after.map((a) => a.body));
  const afterSparkMax = Math.max(...result.after.map((a) => a.sparkle));

  // Abnahme-Shot: bester Nachher-Frame + 4x-nearest Zoom-Crop der Gem-Region.
  const best = resolve(EVIDENCE, `nachher-${bestIdx}.png`);
  const bestBox = result.after[bestIdx]?.box;
  const abnahme = resolve(SHOTS, "m11-pickups-live-wiring-game.png");
  const zoom = resolve(SHOTS, "m11-pickups-live-wiring-game-zoom.png");
  execFileSync("python3", ["-c", `
import sys
import json
from PIL import Image
im = Image.open(sys.argv[1])
im.save(sys.argv[2])
box = json.loads(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4] != "null" else None
if box:
    crop = im.crop(tuple(box))
    crop = crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST)
    crop.save(sys.argv[3])
`, best, abnahme, zoom, JSON.stringify(bestBox)]);

  // Gates
  result.gates = {
    wiringDefined: result.wiring?.defined === true,
    meshNamed: result.wiring?.meshName === "pickups",
    gemFed: feed?.ok === true && feed?.gems >= 1,
    gemVisible: afterBodyMax >= 8,
    sparkleVisible: afterSparkMax >= 1 && afterSparkMax > beforeSparkMax,
    rendererValid: result.rendererValid,
    zeroJsErrors: result.errors.length === 0,
  };
  result.pass = Object.values(result.gates).every(Boolean);

  writeFileSync(resolve(EVIDENCE, "probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ pass: result.pass, gates: result.gates,
    before: result.before, after: result.after,
    renderer: result.rendererString, errors: result.errors }, null, 2));
} finally {
  if (browser) await browser.close();
  distSrv.kill();
}
process.exit(result.pass ? 0 : 1);

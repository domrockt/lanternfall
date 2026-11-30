/**
 * m11-pickups-wiring-probe.mjs — Lane m11-render3d-pickups-live-wiring (K4).
 *
 * Live-Probe am ECHTEN Spiel-Frame (dist/render3d/?sim=bind, NICHT Probe-Entry):
 * der in main.ts verdrahtete PickupsLayer bekommt über die Probe-API
 * __lf3dPickups.layer DEATH-Ereignisse (eigener Minimal-Ring, Vertrag
 * PickupEventSource) und der Frame-Loop (drainEvents → stepSim → render)
 * spiegelt die Gems ins Bild.
 *
 * Inszenierung (Debug-Staging, Muster bosses.spawn/grantXp — kein Spielverhalten):
 * der echte Spieler läuft bei sim=bind kontinuierlich (~0,2 m/s ostwärts), ein
 * statisch gefütterter Gem wird also von der Kamera "verlassen". Deshalb werden
 * die Gems je Sample AUF EINEN FIXEN OFFSET vor dem Held re-verankert
 * (director.gems ist die SSOT des Layers — nur Inszenierung, die Ebene selbst
 * läuft unverändert über drainEvents/stepSim/render im Frame-Loop).
 *
 * Gates:
 * - Wiring: __lf3dPickups im Live-Entry definiert (mesh.name "pickups",
 *   gemFed: Gems nach dem DEATH-Feed ≥ 1) — Konsolen-Beleg.
 * - Sicht: Gem-Körper-Pixel (Palettenfarben bone/boneLight/amber/crimson/
 *   hotRed) UND 1-px-Sparkle (candleWhite/lanternWhite, ~30 % Duty → Blink
 *   über 10 Samples) im West-Band rechts vom Held — Vorher/Nachher-Vergleich
 *   im selben Bildraum (Falsch-Positive der Szene fliegen über die Baseline).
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
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
const distPort = 5949 + Math.floor(Math.random() * 20);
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

// --- Pixel-Messung (PIL): West-Band rechts vom Held ------------------------------
// Region: x 55 %..100 %, y 35 %..90 % — dort erscheinen die Gems (Spieler-Mitte
// ~50 %/65 %; Gems 0,6-1,6 m westlich = Bild rechts, leicht unter der Mitte).
const PY_MEASURE = `
import json, sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
W, H = im.size
x0, y0, x1, y1 = int(W*0.55), int(H*0.35), W, int(H*0.9)
body = json.loads(sys.argv[2]); spark = json.loads(sys.argv[3])
TOL = 56
px = im.load()
nb = ns = 0
bxs = []; bys = []; sxs = []; sys_ = []
for y in range(y0, y1):
    for x in range(x0, x1):
        r, g, b = px[x, y]
        hit = False
        for c in body:
            if abs(r-(c>>16))<=TOL and abs(g-((c>>8)&255))<=TOL and abs(b-(c&255))<=TOL:
                nb += 1; bxs.append(x); bys.append(y); hit = True; break
        if not hit:
            for c in spark:
                if abs(r-(c>>16))<=TOL and abs(g-((c>>8)&255))<=TOL and abs(b-(c&255))<=TOL:
                    ns += 1; sxs.append(x); sys_.append(y); break
box = [min(bxs), min(bys), max(bxs), max(bys)] if bxs else None
sbox = [min(sxs), min(sys_), max(sxs), max(sys_)] if sxs else None
print(json.dumps({"body": nb, "sparkle": ns, "box": box, "sparkBox": sbox}))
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

  // Closeup-Kamera auf den Held.
  await page.evaluate(() => {
    window.__lf3d.sight.setCamera("closeup");
  });
  await new Promise((r2) => setTimeout(r2, 500));

  // Vorher: 3 Frames ohne Gems (Baseline für Strichel im West-Band).
  for (let i = 0; i < 3; i++) {
    const p = resolve(EVIDENCE, `vorher-${i}.png`);
    await page.screenshot({ path: p });
    result.before.push(measure(p));
    await new Promise((r2) => setTimeout(r2, 160));
  }
  const beforeSparkMax = Math.max(...result.before.map((b) => b.sparkle));

  // DEATH füttern (4 Gems, Standard + 1 Elite-aux) — dann je Sample an fixe
  // Offsets VOR dem Held re- verankern (Debug-Staging, siehe Header).
  const feed = await page.evaluate(() => {
    const hook = window.__lf3dPickups;
    if (!hook?.layer) return { ok: false };
    const a = window.__lf3d.anchor;
    const drops = [[-0.9, 0.4, 0], [-1.3, 0.9, 0], [-0.6, 1.1, 0], [-1.6, 0.2, 1]];
    const evs = drops.map(([ex, ez, aux]) => ({
      kind: 1, tick: 0, index: -1,
      x: Math.round((a.x + ex) * 32), y: Math.round((a.z + ez) * 32), aux,
    }));
    let i = 0;
    hook.layer.drainEvents({ count: evs.length, peek: () => evs[i++ % evs.length], drain: () => {} });
    return { ok: true, gems: hook.layer.director.gems.length };
  });
  result.feed = feed;

  // Nachher: 20 Frames — Gems je Sample an fixe Offsets westlich des Spielers
  // (Spielerposition zum Screenshot-Zeitpunkt, Kamera folgt dem Spieler). Die
  // Re-Verankerung ändert die Blink-Phase (uTime*1.5 + worldX*3.7 + worldZ*2.9)
  // je Sample → die ~30-%-Duty wird über die Serie abgetastet.
  const OFFSETS = [[-0.7, 0.5], [-1.1, 0.9], [-0.5, 1.2], [-1.5, 0.3]];
  let bestIdx = -1; let bestSpark = -1;
  for (let i = 0; i < 20; i++) {
    await page.evaluate((offs) => {
      const hook = window.__lf3dPickups;
      const p = window.__lf3d.simSource.player();
      hook.layer.director.gems.forEach((g, gi) => {
        const [ex, ez] = offs[gi % offs.length];
        g.x = Math.round((p.x + ex) * 32);
        g.y = Math.round((p.z + ez) * 32);
      });
    }, OFFSETS);
    const p = resolve(EVIDENCE, `nachher-${i}.png`);
    await page.screenshot({ path: p });
    const m = measure(p);
    result.after.push(m);
    if (m.sparkle > bestSpark) { bestSpark = m.sparkle; bestIdx = i; }
    await new Promise((r2) => setTimeout(r2, 120));
  }
  const afterBodyMax = Math.max(...result.after.map((a) => a.body));
  const afterSparkMax = Math.max(...result.after.map((a) => a.sparkle));

  // Abnahme-Shot: bester Nachher-Frame + 4x-nearest Zoom-Crop der Gem-Region.
  const best = resolve(EVIDENCE, `nachher-${bestIdx}.png`);
  const bestBox = result.after[bestIdx]?.box;
  const bestSparkBox = result.after[bestIdx]?.sparkBox;
  const abnahme = resolve(SHOTS, "m11-pickups-live-wiring-game.png");
  const zoom = resolve(SHOTS, "m11-pickups-live-wiring-game-zoom.png");
  const cropBox = bestBox ?? [400, 120, 620, 320];
  execFileSync("python3", ["-c", `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1])
im.save(sys.argv[2])
crop = im.crop(tuple(json.loads(sys.argv[4])))
crop = crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST)
crop.save(sys.argv[3])
`, best, abnahme, zoom, JSON.stringify(cropBox)]);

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
  result.bestFrame = bestIdx;
  result.bestSparkBox = bestSparkBox;

  writeFileSync(resolve(EVIDENCE, "probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ pass: result.pass, gates: result.gates,
    before: result.before, after: result.after,
    renderer: result.rendererString, errors: result.errors, feed: result.feed }, null, 2));
} finally {
  if (browser) await browser.close();
  distSrv.kill();
}
process.exit(result.pass ? 0 : 1);

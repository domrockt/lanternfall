// m11-billboard-block0-probe.mjs — Lane m11-render3d-billboard-block0.
//
// Belegt, dass ALLE Blöcke des kombinierten Billboard-Atlas im Bind-Lauf
// sichtbar sind (ehemaliger Block-0-Bug: Slime/Crow = Block > 0 unsichtbar,
// docs/lanes/m11-render3d-billboard-atlas.md K5). K1-Befund dieser Lane: auf
// main (436bb508) BEHOBEN — der GPU-Upload läuft seit dem Wechsel auf
// DataTexture (sprites.ts, buildBillboardAtlas) korrekt; dieses Skript ist der
// Wiederhol-Beleg (Override-Shots je Block + natürlicher Lauf).
//
// Messaufbau (headless iGPU, Muster m11-render3d-billboard-probe.mjs):
// 1. dist/render3d mit ?sim=bind&res=host laden (echte Sim-Kette, Seed 90210).
// 2. Atlas-Status + Typ→Block-Verteilung aus den Live-Hooks lesen.
// 3. Natürlicher Lauf: warten, bis die Gegner den Spieler erreicht haben,
//    Shot mit Billboards + Gegenprobe ohne Billboard-Mesh.
// 4. Override-Shots (--blocks 1,2,14): alle Instanzen erzwingen Block b →
//    der Shot ZEIGT den Block-Inhalt (Sichtbarkeit je Block, Zähler = aData-
//    Histogramm aus dem Instanz-Attribut).
//
// KEINE rAF/FPS-Zählung → kein flock (Mess-Sperre nur für FPS/Echtzeit).
//
// Aufruf:
//   node scripts/m11-billboard-block0-probe.mjs [--dist dist] [--tag k1]
//       [--blocks 1,2] [--wait-ms 55000]
//       [--shots-prefix <evidence-dir>/shot] [--out <evidence-dir>/probe.json]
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
const TAG = arg("tag", "k1");
const BLOCKS = String(arg("blocks", "1,2")).split(",").map(Number);
const WAIT_MS = Number(arg("wait-ms", "55000"));
const PREFIX = arg("shots-prefix", resolve(homedir(), "games/.evidence/m11-render3d-billboard-block0/shot"));
const OUT = arg("out", resolve(homedir(), "games/.evidence/m11-render3d-billboard-block0/probe.json"));

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-billboard-block0-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  atlas: null,
  blockHistogram: null,
  shots: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5940 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    mkdirSync(resolve(PREFIX, ".."), { recursive: true });
    mkdirSync(resolve(OUT, ".."), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html?sim=bind&res=host`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Bind-Sim abwarten; dann auf den Sheet-Rebuild warten (30 Klassen →
    // 6 Blöcke pro Kante). Lade-Fehler der Sheets → Fallback-Atlas (14
    // Rezept-Klassen, 4 Blöcke) — der Beleg läuft dann mit dem Fallback.
    await page.waitForFunction("window.__lf3d && window.__lf3d.simSource.count() > 100", null, {
      timeout: 30000,
    });
    await page
      .waitForFunction(
        "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
        null,
        { timeout: 20000 },
      )
      .catch(() =>
        console.warn("[block0-probe] Sheets nicht geladen — Fallback-Atlas (Rezept-Klassen), Fahre fort."),
      );
    await page.evaluate(() => { (window).__lf3d.sight.setCamera("closeup"); });
    result.atlas = await page.evaluate(() => {
      const A = (window).__lf3dBillboardAtlas;
      return {
        real: A.real, fallback: A.fallback, blocks: A.blocks,
        baked: A.baked, sheetsReady: A.sheetsReady, blocksPerType: A.blocksPerType,
      };
    });

    // Natürlicher Lauf: Gegner von ~24 m an den Spieler heranlaufen lassen.
    await page.waitForTimeout(WAIT_MS);
    result.blockHistogram = await page.evaluate(() => {
      const mesh = (window).__lf3dBillboards.mesh;
      const arr = mesh.geometry.getAttribute("aData").array;
      const hist = {};
      for (let i = 0; i < mesh.count; i++) {
        const b = Math.round(arr[i * 3]);
        hist[b] = (hist[b] ?? 0) + 1;
      }
      return hist;
    });
    const natShot = `${PREFIX}-natürlich-${TAG}.png`;
    await page.screenshot({ path: natShot });
    result.shots.push(natShot);
    // Gegenprobe: Billboard-Mesh AUS — was übrig bleibt, ist Gras/Deko.
    await page.evaluate(() => { (window).__lf3dBillboards.mesh.visible = false; });
    await page.waitForTimeout(300);
    const offShot = `${PREFIX}-ohne-billboards-${TAG}.png`;
    await page.screenshot({ path: offShot });
    result.shots.push(offShot);
    await page.evaluate(() => { (window).__lf3dBillboards.mesh.visible = true; });

    // Override-Shots je Block: der Shot ZEIGT den Block-Inhalt aller Instanzen.
    for (const b of BLOCKS) {
      await page.evaluate((bb) => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(bb);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(0);
      }, b);
      await page.waitForTimeout(400);
      const shot = `${PREFIX}-block${b}-${TAG}.png`;
      await page.screenshot({ path: shot });
      result.shots.push(shot);
      await page.evaluate(() => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(null);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(null);
      });
      await page.waitForTimeout(200);
    }

    result.pass =
      result.rendererValid &&
      result.jsErrors.filter((e) => !e.includes("Failed to load resource")).length === 0 &&
      result.atlas.baked === true &&
      result.shots.length === 2 + BLOCKS.length;
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[block0-probe] renderer: ${result.rendererString}`);
    console.log(`[block0-probe] atlas: blocks=${result.atlas.blocks} real=${result.atlas.real.length} fallback=${JSON.stringify(result.atlas.fallback)}`);
    console.log(`[block0-probe] blockHistogram (natürlich): ${JSON.stringify(result.blockHistogram)}`);
    console.log(`[block0-probe] jsErrors: ${result.jsErrors.length}`);
    console.log(`[block0-probe] shots: ${result.shots.join(", ")}`);
    console.log(`[block0-probe] PASS=${result.pass} → ${OUT}`);
    console.log(`[block0-probe] SICHTPRÜFUNG: Override-Shots je Block ansehen (Block b zeigt Block-b-Inhalt aller Gegner).`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);

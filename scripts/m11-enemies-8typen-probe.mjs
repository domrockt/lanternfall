// m11-enemies-8typen-probe.mjs — Lane m11-assets-gegner-8typen-import.
//
// K1 Verify-first (Muster m11-billboard-block0-probe.mjs): belegt, WIE die 8
// Typen ohne Typ-Dir im public/v2/enemies/-Build (bomber, centipede,
// horror, mudling, slime, toad, treant, wolf) aktuell gerendert werden —
// Rezept-/Proc-Atlas-Klasse (Runtime-Bake aus assets/recipes/enemies/
// <id>-prop.json) vs. v1-Mock-Fallback. Belegquellen im Live-Frame:
//   1. __lf3dBillboardAtlas: real/fallback/blocks/baked/sheetsReady.
//   2. GPU-Truth: RGBA-Bytes der Atlas-DataTexture (?noastc=1) — je Typ
//      Block-Statistik (Alpha-Pixel, Farbvielfalt, Luma) + Vergleich mit
//      einem Mock-Block (leer/Mock = Fallback-Beweis).
//   3. Natural-Run: aData-Block-Histogramm = Gegner-Inventar im Frame;
//      welche der 8 Typen live gerendert werden.
//   4. Override-Shots je Typ: alle Instanzen zeigen den Block des Typs.
//
// KEINE rAF/FPS-Zählung → kein flock (Mess-Sperre nur für FPS/Echtzeit).
//
// Aufruf:
//   node scripts/m11-enemies-8typen-probe.mjs [--dist dist] [--tag k1]
//       [--wait-ms 55000] [--out <evidence>/probe-k1.json]
//       [--shots-prefix <evidence>/shot]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "k1");
const WAIT_MS = Number(arg("wait-ms", "55000"));
const PREFIX = arg(
  "shots-prefix",
  resolve(homedir(), "games/.evidence/m11-assets-gegner-8typen-import/shot"),
);
const OUT = arg(
  "out",
  resolve(homedir(), "games/.evidence/m11-assets-gegner-8typen-import/probe-k1.json"),
);

/** Die 8 Typen ohne Typ-Dir (Beleg `ls public/v2/enemies` 2026-11-30). */
const TYPEN8 = ["bomber", "centipede", "horror", "mudling", "slime", "toad", "treant", "wolf"];

/** defIndex-Order (ENEMY_LIST) aus src/data/enemies.ts parsen — Probe bleibt
 *  am SSOT hängend statt eine Kopie zu pflegen (Test-Pin siehe tests/). */
function enemyIdsFromSource() {
  const src = readFileSync(resolve("src/data/enemies.ts"), "utf8");
  const ids = [];
  for (const m of src.matchAll(/^\s*([a-z_]+):\s*\{\s*id:\s*"([a-z_]+)"/gm)) {
    if (m[1] === m[2]) ids.push(m[1]);
  }
  return ids;
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-enemies-8typen-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  atlas: null,
  types: {}, // id → { defIndex, block, real, alphaPx, distinct, meanLuma }
  mockBlockStats: null,
  inventory: null, // blockHistogram + im Frame gesehene Typen
  shots: [],
  pass: false,
  retries: 0,
};

const IDS = enemyIdsFromSource();
if (IDS.length < 30) {
  console.error(`FEHLER: nur ${IDS.length} Gegner-Ids aus src/data/enemies.ts geparst.`);
  process.exit(1);
}

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 6180 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;
const URL_APP = `${base}/render3d/index.html?sim=bind&res=host&noastc=1`;

// Injektierter Ids-Order (defIndex = ENEMY_LIST-Order, aus src/data/enemies.ts).
const IDS_JSON = JSON.stringify(IDS);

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

    const loadApp = async () => {
      // noastc=1: RGBA8-DataTexture erzwingen → GPU-Bytes direkt lesbar.
      await page.goto(URL_APP, { waitUntil: "load", timeout: 30000 });
      await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, {
        timeout: 15000,
      });
      result.rendererString = await page.evaluate("window.__lf3d.rendererString");
      result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(
        result.rendererString ?? "",
      );
      await page.waitForFunction("window.__lf3d && window.__lf3d.simSource.count() > 100", null, {
        timeout: 30000,
      });
      await page.waitForFunction(
        "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
        null,
        { timeout: 20000 },
      );
      await page.evaluate(() => { (window).__lf3d.sight.setCamera("closeup"); });
      result.atlas = await page.evaluate(() => {
        const A = (window).__lf3dBillboardAtlas;
        return {
          real: A.real, fallback: A.fallback, blocks: A.blocks,
          baked: A.baked, sheetsReady: A.sheetsReady, blocksPerType: A.blocksPerType,
        };
      });
    };

    await loadApp();

    // EIN Durchlauf über die Atlas-Bytes (~5 M px) mit Akkumulatoren je
    // Block — kein mehrfacher Block-Scan im Live-Kontext. Der iGPU-Kontext
    // crasht flaky genau in diesem evaluate → bei Crash EIN Reload +
    // Wiederholung (Statistik ist deterministisch aus dem gebackenen Atlas,
    // keine Messwiederholung).
    const collectTypes = async () =>
      page.evaluate(`(() => {
        const ids = ${IDS_JSON};
        const A = (window).__lf3dBillboardAtlas;
        const img = A.texture.image; // DataTexture RGBA (noastc=1)
        if (!img || !img.data) return null;
        const W = img.width;
        const cell = Math.round(W / A.blocks); // px pro Block-Kante (blocks * 384)
        const mockBlock = A.real.length; // erster Mock-Block (plan.mockBlock)
        const wantBlocks = new Set([...A.blocksPerType, mockBlock]);
        const acc = {};
        for (const b of wantBlocks) acc[b] = { alphaPx: 0, lumaSum: 0, colors: new Set() };
        const d = img.data;
        for (const b of wantBlocks) {
          const a = acc[b];
          const x0 = (b % A.blocks) * cell;
          const y0 = Math.floor(b / A.blocks) * cell;
          for (let y = y0; y < y0 + cell; y++) {
            let i = (y * W + x0) * 4;
            for (let x = x0; x < x0 + cell; x++, i += 4) {
              if (d[i + 3] < 8) continue;
              a.alphaPx++;
              a.lumaSum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
              a.colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
            }
          }
        }
        const stat = (b) => {
          const a = acc[b];
          return {
            alphaPx: a.alphaPx,
            distinct: a.colors.size,
            meanLuma: a.alphaPx ? +(a.lumaSum / a.alphaPx).toFixed(1) : 0,
          };
        };
        const out = { mockBlock, mockStats: stat(mockBlock), map: {} };
        ids.forEach((id, defIndex) => {
          const block = A.blocksPerType[defIndex];
          const isReal = A.real.includes(id) && !A.fallback.includes("type" + defIndex);
          out.map[id] = { defIndex, block, real: isReal, ...stat(block) };
        });
        return out;
      })()`);
    result.types = null;
    for (let attempt = 1; attempt <= 2 && !result.types; attempt++) {
      try {
        result.types = await collectTypes();
        if (!result.types) throw new Error("image.data fehlt (null zurück)");
      } catch (e) {
        if (attempt === 2) throw e;
        result.retries++;
        console.warn("[8typen-probe] Atlas-Scan fehlgeschlagen (flaky), EIN Reload + Wiederholung:", String(e).slice(0, 100));
        await loadApp();
      }
    }
    result.mockBlockStats = result.types.mockStats;
    result.types = result.types.map;

    // Natural-Run: Gegner-Inventar im Frame (Block-Histogramm = aData).
    await page.waitForTimeout(WAIT_MS);
    result.inventory = await page.evaluate(`(() => {
      const ids = ${IDS_JSON};
      const mesh = (window).__lf3dBillboards.mesh;
      const arr = mesh.geometry.getAttribute("aData").array;
      const hist = {};
      for (let i = 0; i < mesh.count; i++) {
        const b = Math.round(arr[i * 3]);
        hist[b] = (hist[b] ?? 0) + 1;
      }
      const A = (window).__lf3dBillboardAtlas;
      const byBlock = {};
      ids.forEach((id, t) => { (byBlock[A.blocksPerType[t]] ??= []).push(id); });
      const seen = {};
      for (const [b, n] of Object.entries(hist)) {
        for (const id of byBlock[b] ?? []) seen[id] = n;
      }
      return { aliveCount: mesh.count, histogram: hist, seenTypes: seen };
    })()`);

    const natShot = `${PREFIX}-natuerlich-${TAG}.png`;
    await page.screenshot({ path: natShot });
    result.shots.push(natShot);

    // Override-Shots je der 8 Typen: alle Instanzen zeigen den Block.
    for (const id of TYPEN8) {
      const b = result.types[id]?.block;
      if (b === undefined) continue;
      await page.evaluate((bb) => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(bb);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(0);
      }, b);
      await page.waitForTimeout(400);
      const shot = `${PREFIX}-typ-${id}-${TAG}.png`;
      await page.screenshot({ path: shot });
      result.shots.push(shot);
      await page.evaluate(() => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(null);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(null);
      });
      await page.waitForTimeout(200);
    }

    // Tore K1: Renderer echt, keine JS-Fehler (Ressourcen-404 zählen nicht —
    // fremde Lücke fx-bake.json, siehe Lane-Doku), Bake + Sheets gebunden,
    // je Typ: echte Klasse (fallback-Array leer an der Stelle, Block <
    // plan.mockBlock) und Block-Inhalt nicht leer. `distinct` bleibt
    // INFORMATIV (Toon-Rezepte haben legitim 5–8 Farben; Mock-Trennung läuft
    // über Block-Index + fallback + Override-Shots, nicht über Farbzahl).
    const non404 = result.jsErrors.filter(
      (e) => !e.includes("Failed to load resource") && !e.includes("404"),
    );
    result.pass =
      result.rendererValid &&
      non404.length === 0 &&
      result.atlas.baked === true &&
      result.atlas.sheetsReady === true &&
      TYPEN8.every((id) => {
        const t = result.types[id];
        return t && t.real && t.alphaPx > 0;
      });
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[8typen-probe] renderer: ${result.rendererString}`);
    console.log(
      `[8typen-probe] atlas: blocks=${result.atlas.blocks} real=${result.atlas.real.length} fallback=${JSON.stringify(result.atlas.fallback)} sheetsReady=${result.atlas.sheetsReady}`,
    );
    for (const id of TYPEN8) console.log(`[8typen-probe] ${id}: ${JSON.stringify(result.types[id])}`);
    console.log(`[8typen-probe] mockBlock: ${JSON.stringify(result.mockBlockStats)}`);
    console.log(`[8typen-probe] inventar: alive=${result.inventory.aliveCount} seen=${JSON.stringify(result.inventory.seenTypes)}`);
    console.log(`[8typen-probe] jsErrors: ${result.jsErrors.length} retries: ${result.retries}`);
    console.log(`[8typen-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);

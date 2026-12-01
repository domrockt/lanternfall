#!/usr/bin/env node
/**
 * m11-gegner-klassen-bind-rest-probe.mjs — Lane m11-render3d-gegner-klassen-bind-rest (K1/K2/K4).
 *
 * Bindungs-Probe: faehrt das gebaute Spiel headless (dist/, 1280x720,
 * ?sim=bind, iGPU Mesa RPL-S via --use-angle=gles-egl) bis der kombinierte
 * Billboard-Atlas gebunden ist (window.__lf3dBillboardAtlas.sheetsReady),
 * und protokolliert genau die Felder, die die Bindung belegen:
 *   renderer, blocks, fallback, blocksPerType, compressed (od. null),
 *   alle Konsolenzeilen mit "[sprites]"/"[billboards]", jsErrors.
 *
 * Zusaetzlich OHNE Browser (Node, PNG-Header): je der 22 Ziel-Sheet-Klassen
 * atlas.png Breite/Hoehe/Farbtyp, sheet.json.worldHeightM, in SHEET_CLASSES?
 * in RECIPE_CLASS_IDS? — plus Bestand der 6 Forge-Dirs und der 2 AD-PASS-
 * Albedos (sha256-Praefix).
 *
 * Aufruf:
 *   npm run build
 *   node scripts/m11-gegner-klassen-bind-rest-probe.mjs --tag vorher|k2|k4
 *
 * Kein FPS-Budget → kein flock. Belege: ~/games/.evidence/<lane>/<tag>.json
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANE = "m11-render3d-gegner-klassen-bind-rest";
const EVIDENCE = join(homedir(), "games/.evidence", LANE);
const DIST = resolve(ROOT, "dist");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", join(EVIDENCE, `${TAG}.json`)));

/** Ziel-Sheet-Klassen dieser Lane: 16 Humanoide + 6 Forge-Sheets. */
const HUMANOID_16 = [
  "ghoul", "cultist", "knight", "imp", "skeleton", "bogzombie", "witchling",
  "scarecrow", "banshee", "golem", "harpy", "lich", "wraith", "gargoyle",
  "abom", "voidcaller",
];
const FORGE_6 = ["bat", "bog_rat", "crow", "reaper_bat", "spider", "wisp"];
const EXPECTED_22 = [...HUMANOID_16, ...FORGE_6];

/** AD-PASS-Quellen ghoul/wraith (sha256-Praefix bereits im Briefing geprueft). */
const AD_SOURCES = [
  {
    id: "ghoul",
    path: join(homedir(), "games/.assetforge/done/20261129-143945-ghoul-b130/ghoul_albedo.png"),
    sha16: "37022eaae8dd58ed",
  },
  {
    id: "wraith",
    path: join(homedir(), "games/.assetforge/done/20261129-143945-wraith-b06f/wraith_albedo.png"),
    sha16: "2671399ecc3909ba",
  },
];

/** Bindung-Arrays aus der Quelle lesen (SHEET_CLASSES / RECIPE_CLASS_IDS). */
function readBindingArrays() {
  const src = readFileSync(resolve(ROOT, "src/render3d/billboards.ts"), "utf8");
  function block(startMarker) {
    const i = src.indexOf(startMarker);
    if (i < 0) return "";
    const j = src.indexOf("];", i);
    return j < 0 ? "" : src.slice(i, j);
  }
  const sheetBlock = block("export const SHEET_CLASSES");
  const recipeBlock = block("const RECIPE_CLASS_IDS");
  const sheet = [...sheetBlock.matchAll(/classId:\s*"([^"]+)"/g)].map((m) => m[1]);
  const recipe = [...recipeBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return { sheet, recipe };
}

/** PNG-Header (8-bit RGB/RGBA, non-interlaced) ohne Dekompression. */
function pngHeader(path) {
  if (!existsSync(path)) return null;
  const d = readFileSync(path);
  if (d.readUInt32BE(0) !== 0x89504e47) return { error: "keine PNG-Signatur" };
  return {
    width: d.readUInt32BE(16),
    height: d.readUInt32BE(20),
    bitDepth: d[24],
    colorType: d[25],
    interlace: d[28],
  };
}

function nodeSide() {
  const { sheet, recipe } = readBindingArrays();
  const sheetSet = new Set(sheet);
  const recipeSet = new Set(recipe);
  const classes = EXPECTED_22.map((id) => {
    const dir = resolve(ROOT, "public/v2/enemies", id);
    const png = pngHeader(join(dir, "atlas.png"));
    let sheetJson = null;
    try {
      sheetJson = JSON.parse(readFileSync(join(dir, "sheet.json"), "utf8"));
    } catch {
      sheetJson = null;
    }
    return {
      id,
      atlasExists: existsSync(join(dir, "atlas.png")),
      atlas: png,
      sheetJsonExists: existsSync(join(dir, "sheet.json")),
      worldHeightM: sheetJson?.worldHeightM ?? null,
      inSheetClasses: sheetSet.has(id),
      inRecipeClassIds: recipeSet.has(id),
    };
  });
  const adSources = AD_SOURCES.map((s) => {
    if (!existsSync(s.path)) return { id: s.id, path: s.path, exists: false };
    const sha16 = createHash("sha256").update(readFileSync(s.path)).digest("hex").slice(0, 16);
    return { id: s.id, path: s.path, exists: true, sha16, expectedSha16: s.sha16, shaOk: sha16 === s.sha16 };
  });
  return {
    sheetClasses: sheet,
    recipeClassIds: recipe,
    classes,
    adSources,
    gates: {
      sixDirs: FORGE_6.every((id) => existsSync(resolve(ROOT, "public/v2/enemies", id, "atlas.png"))),
      twoAdSources: adSources.every((s) => s.exists && s.shaOk),
      all22Atlas384Rgba: classes.every(
        (c) => c.atlas && c.atlas.width === 384 && c.atlas.height === 384 && c.atlas.colorType === 6,
      ),
    },
  };
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

async function browserSide() {
  if (!existsSync(join(DIST, "render3d/index.html"))) {
    throw new Error(`${DIST}/render3d/index.html fehlt — erst 'npm run build'.`);
  }
  const port = 6580 + Math.floor(Math.random() * 60); // 6580-6639 (Chromium-Safe-Ports)
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
    stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;
  const { chromium } = await loadPlaywright();
  const jsErrors = [];
  const consoleLines = [];
  let browser;
  try {
    browser = await chromium.launch({
      args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      const text = m.text();
      if (/\[sprites\]|\[billboards\]/.test(text)) consoleLines.push(`${m.type()}: ${text}`);
      if (m.type() === "error" && !text.includes("Failed to load resource")) jsErrors.push(`console: ${text}`);
    });
    await page.goto(`${base}/render3d/index.html?sim=bind`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    const rendererString = await page.evaluate("window.__lf3d.rendererString");
    await page.waitForFunction(
      () => {
        const A = window.__lf3dBillboardAtlas;
        return A && A.sheetsReady === true;
      },
      null,
      { timeout: 60000 },
    );
    const readHook = () =>
      page.evaluate(() => {
        const A = window.__lf3dBillboardAtlas;
        return {
          sheetsReady: A.sheetsReady,
          blocks: A.blocks ?? null,
          real: A.real ?? null,
          fallback: A.fallback ?? null,
          blocksPerType: A.blocksPerType ?? null,
          compressed: A.compressed ?? null,
          baked: A.baked ?? null,
        };
      });
    const hook = await readHook();
    // ASTC-Upgrade ist asynchron (KTX2-Fetch + Waitschleife). Bis zu 12 s auf
    // das Ergebnis warten, damit compressed/Konsolenzeile den Endzustand zeigt.
    let settleMs = 0;
    for (let i = 0; i < 48; i++) {
      if (hook.compressed) break;
      if (consoleLines.some((l) => /ASTC-Atlas (veraltet|gebunden|nicht verfügbar|nicht angeboten)/.test(l))) break;
      await page.waitForTimeout(250);
      settleMs += 250;
      const h = await readHook();
      if (h.compressed) hook.compressed = h.compressed;
    }
    hook.settleMs = settleMs;
    return { rendererString, hook, consoleLines, jsErrors };
  } finally {
    if (browser) await browser.close();
    server.kill("SIGTERM");
  }
}

const result = {
  script: "scripts/m11-gegner-klassen-bind-rest-probe.mjs",
  lane: LANE,
  tag: TAG,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind (1280x720, --use-angle=gles-egl)",
  node: nodeSide(),
  browser: null,
  error: null,
};

try {
  result.browser = await browserSide();
} catch (e) {
  result.error = String(e?.stack ?? e);
}

const b = result.browser;
result.summary = {
  rendererString: b?.rendererString ?? null,
  sheetsReady: b?.hook.sheetsReady ?? false,
  blocks: b?.hook.blocks ?? null,
  fallbackCount: b?.hook.fallback?.length ?? null,
  blocksPerTypeDistinct: b?.hook.blocksPerType ? [...new Set(b.hook.blocksPerType)].length : null,
  compressedFormat: b?.hook.compressed?.format ?? null,
  consoleLines: b?.consoleLines.length ?? 0,
  jsErrors: b?.jsErrors.length ?? null,
};

mkdirSync(EVIDENCE, { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 1) + "\n");
console.log(
  `Probe ${TAG}: renderer=${result.summary.rendererString} sheetsReady=${result.summary.sheetsReady} ` +
    `blocks=${result.summary.blocks} fallback=${result.summary.fallbackCount} ` +
    `blocksPerType=${result.summary.blocksPerTypeDistinct} compressed=${result.summary.compressedFormat} ` +
    `console=${result.summary.consoleLines} jsErrors=${result.summary.jsErrors} -> ${OUT}`,
);
console.log(
  `Node: 6Dirs=${result.node.gates.sixDirs} 2AD=${result.node.gates.twoAdSources} ` +
    `22x384RGBA=${result.node.gates.all22Atlas384Rgba} ` +
    `SHEET=${result.node.sheetClasses.length} RECIPE=${result.node.recipeClassIds.length}`,
);
if (result.error) {
  console.error(result.error);
  process.exitCode = 2;
}

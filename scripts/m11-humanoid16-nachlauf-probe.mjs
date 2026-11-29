// m11-humanoid16-nachlauf-probe.mjs — Lane m11-enemies-humanoid16-nachlauf.
//
// Belegt, dass die neu geschmiedeten FAIL-Typen (Re-Forge, K2) im gebauten
// Spiel die NEU gebaketen Atlas-Zellen aus den Re-Forge-done-Dirs zeigen:
// - kombinierten Billboard-Atlas (CPU-DataTexture-Truth) als PNG dumpen
// - je Typ ≥ 1 der 16 Zellen nicht-leer (≥ 5 % der Pixel alpha > 0,5)
// - WebGL-Renderer-String im Beleg (Mesa Intel iGPU, SwiftShader = FAIL)
// - 2 Szene-Shots als Sichtbeleg (Spiel-Szene mit Billboards)
//
// Muster: scripts/m11-render3d-atlas-humanoid-probe.mjs — statischer Server
// auf dist, Playwright-Chromium mit --use-angle=gles-egl. KEINE FPS-Zählung
// → kein flock.
//
// Aufruf:
//   node scripts/m11-humanoid16-nachlauf-probe.mjs [--dist dist]
//       [--types ghoul ...] [--qa-protokoll <k3-gate.json>]
//       [--out ~/games/.evidence/m11-enemies-humanoid16-nachlauf/probe.json]
//       [--atlas-png <pfad>] [--scene-shots <prefix>]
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
const OUT = arg(
  "out",
  resolve(homedir(), "games/.evidence/m11-enemies-humanoid16-nachlauf/probe.json"),
);
const ATLAS_PNG = arg(
  "atlas-png",
  resolve(homedir(), "games/.evidence/m11-enemies-humanoid16-nachlauf/probe-atlas-cpu.png"),
);
const SCENE_PREFIX = arg(
  "scene-shots",
  resolve(homedir(), "games/.evidence/m11-enemies-humanoid16-nachlauf/probe-szene"),
);

// QA-Hartgate-Protokoll des Bakes (scripts/m11-humanoid16-nachlauf-bake.py):
// je Typ hartgate.ok == true PFLICHT, sonst FAIL des Probes (Claude 11:30Z).
const QA_PROTOKOLL = arg("qa-protokoll", null);

// Die in dieser Lane neu gebundenen Typen (Re-Forge-Nachlauf; Default: die 7
// FAIL-Typen des repost-Urteils, per --types überschreibbar).
const TYPE_ARG = arg("types", null);
const TYPES = TYPE_ARG
  ? TYPE_ARG.split(/[,\s]+/).filter(Boolean)
  : [
      "cultist", "ghoul", "wraith", "banshee", "witchling", "lich", "voidcaller",
    ];

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-humanoid16-nachlauf-probe.mjs",
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  types: {},
  sceneShots: [],
  atlasPng: null,
  qaGate: null,
  pass: false,
};

let qaGate = null;
if (QA_PROTOKOLL) {
  if (!existsSync(QA_PROTOKOLL)) {
    console.error(`FEHLER: QA-Protokoll ${QA_PROTOKOLL} fehlt (Bake zuerst laufen lassen).`);
    process.exit(1);
  }
  const proto = JSON.parse(readFileSync(QA_PROTOKOLL, "utf8"));
  qaGate = {};
  for (const t of TYPES) {
    const e = proto.typen?.[t];
    qaGate[t] = { present: !!e?.hartgate, ok: e?.hartgate?.ok === true, qa: e?.qa ?? null };
  }
}

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 6640 + Math.floor(Math.random() * 200);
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
    mkdirSync(resolve(OUT, ".."), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = /mesa intel/i.test(result.rendererString ?? "") &&
      !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Sheet-Rebuild abwarten (Humanoid-Atlas asynchron gebunden)
    await page.waitForFunction(
      "window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
      null,
      { timeout: 20000 },
    ).catch(() => result.jsErrors.push("console: sheetsReady timeout (Sheets nicht geladen)"));

    // CPU-Truth: DataTexture-Image je Klassen-Block (Block = Index in status.real,
    // plan.blockOf = Identität) prüfen — 4×4 Zellen à 96px im 384²-Block.
    const rep = await page.evaluate((types) => {
      const A = (window).__lf3dBillboardAtlas;
      const img = A.texture.image; // {data,width,height}, Reihe 0 = Canvas-oben
      const size = img.width;
      const data = img.data;
      const blocks = A.blocks;
      const BLOCK = size / blocks; // 384 bei 96px-Zellen
      const CELL = BLOCK / 4;
      const out = { size, blocks, blockPx: BLOCK, cellPx: CELL, perType: {} };
      for (const cls of types) {
        const b = A.real.indexOf(cls);
        if (b < 0) { out.perType[cls] = { bound: false }; continue; }
        const bx = b % blocks;
        const by = Math.floor(b / blocks);
        const cells = [];
        for (let dir = 0; dir < 4; dir++) {
          for (let frame = 0; frame < 4; frame++) {
            let opaque = 0;
            const samples = 24;
            for (let s = 0; s < samples; s++) {
              const y = dir * CELL + Math.floor((s / 6) * (CELL / 4)) * 4 + 2;
              const x = frame * CELL + (s % 6) * (CELL / 6) + 2;
              const i = ((by * BLOCK + y) * size + bx * BLOCK + x) * 4;
              if (data[i + 3] > 128) opaque++;
            }
            cells.push(opaque);
          }
        }
        const nonEmpty = cells.filter((c) => c >= 2).length; // >=2/24 Samples alpha>0.5
        out.perType[cls] = {
          bound: true, block: b, cellsOpaqueSamples: cells,
          nonEmptyCells: nonEmpty,
          pass: nonEmpty >= 1,
        };
      }
      return out;
    }, TYPES);
    result.types = rep.perType;
    result.atlasInfo = { size: rep.size, blocks: rep.blocks, blockPx: rep.blockPx, cellPx: rep.cellPx };

    // kombinierten Atlas als PNG dumpen (Sicht-Truth, Reihe 0 = oben)
    const png = await page.evaluate(() => {
      const img = (window).__lf3dBillboardAtlas.texture.image;
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      return cv.toDataURL("image/png");
    });
    writeFileSync(ATLAS_PNG, Buffer.from(png.split(",")[1], "base64"));
    result.atlasPng = ATLAS_PNG;

    // Szene-Shots (Sichtbeleg: Billboards in der Spielszene)
    await page.waitForTimeout(2500);
    for (const [i, wait] of [[1, 0], [2, 1500]]) {
      if (wait) await page.waitForTimeout(wait);
      const shot = `${SCENE_PREFIX}-${i}.png`;
      await page.screenshot({ path: shot });
      result.sceneShots.push(shot);
    }

    // Sichtbeleg je PASS-Stichprobe: alle Instanzen auf den Klassen-Block
    // zwingen (setBlockOverride, Debug-Hook) — die Szene MUSS dann die
    // humanoiden Frames zeigen (knight/imp/gargoyle).
    result.blockShots = {};
    for (const cls of TYPES.slice(0, 3)) {
      const block = rep.perType[cls]?.block;
      if (typeof block !== "number") continue;
      await page.evaluate((b) => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(b);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(0);
      }, block);
      await page.waitForTimeout(600);
      const shot = `${SCENE_PREFIX}-${cls}.png`;
      await page.screenshot({ path: shot });
      result.sceneShots.push(shot);
      result.blockShots[cls] = shot;
    }
    await page.evaluate(() => {
      (window).__lf3dBillboardAtlasDebug.setBlockOverride(null);
      (window).__lf3dBillboardAtlasDebug.setFacingOverride(null);
    });

    const allBound = TYPES.every((t) => result.types[t]?.bound);
    const allNonEmpty = TYPES.every((t) => (result.types[t]?.nonEmptyCells ?? 0) >= 1);
    const qaGateOk = !qaGate || TYPES.every((t) => qaGate[t]?.ok === true);
    result.pass = result.rendererValid && allBound && allNonEmpty && qaGateOk &&
      result.jsErrors.filter((e) => !e.includes("Failed to load resource")).length === 0; // 404s: bekannte propsGltf-/v2-Fetches (vorbestehend)
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[humanoid16-nachlauf-probe] renderer: ${result.rendererString}`);
    console.log(`[humanoid16-nachlauf-probe] atlas: ${rep.size}² blocks=${rep.blocks} blockPx=${rep.blockPx}`);
    for (const t of TYPES) {
      const r = result.types[t];
      const g = qaGate ? qaGate[t] : null;
      console.log(`  ${t}: bound=${r.bound} block=${r.block} nonEmptyCells=${r.nonEmptyCells} pass=${r.pass}` +
        (g ? ` hartgate=${g.ok}` : ""));
    }
    console.log(`[humanoid16-nachlauf-probe] jsErrors: ${result.jsErrors.length}`);
    console.log(`[humanoid16-nachlauf-probe] shots: ${result.sceneShots.join(", ")}`);
    console.log(`[humanoid16-nachlauf-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);

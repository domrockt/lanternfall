// m11-enforced-sheets-probe.mjs — Lane m11-assets-enforced-sheets-bind (K0/K2).
//
// Belegt im 3D-Bind-Pfad (?sim=bind, fester Seed 90210 aus simSource.ts), ob
// die 4 enforced Sheets aus Runde 3 (horror, toad, wolf, mudling) als ECHTES
// Sheet-Atlas geladen sind oder als Proc-Bake laufen. Beweiskette je Typ:
//   1. Statik: src/render3d/billboards.ts → SHEET_CLASSES / RECIPE_CLASS_IDS
//      (erwartete heightM / hover / Mitgliedschaft) — a-priori-Vertrag.
//   2. Atlas-Block: __lf3dBillboardAtlas.blocksPerType[defIndex] + GPU-Truth
//      der Atlas-DataTexture (noastc=1): Alpha-Pixel, Farben, Luma.
//   3. Sheet-Beweis: die Block-Farben ⊆ Palette aus public/v2/enemies/<id>/
//      sheet.json. Proc-Bake-Farben liegen NICHT in dieser Palette.
//   4. Höhe/Hover: __lf3dBillboards.billboardHeightForType / isHoverType.
//   5. Draw-Calls: __lf3d.info.render.calls im GEPINNTEN Frame
//      (setInstanceOverride, alle Felder gepinnt) → 2 Läufe bitgleich.
//
// KEINE rAF/FPS-Zählung → kein flock (Mess-Sperre nur für FPS/Echtzeit).
//
// Aufruf (Pflicht: vorher `npm run build`):
//   node scripts/m11-enforced-sheets-probe.mjs --tag k0 --width 1280 --height 720
//       [--out <json>] [--shots-prefix <pfad>]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "k0");
const WIDTH = Number(arg("width", "1280"));
const HEIGHT = Number(arg("height", "720"));
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-assets-enforced-sheets-bind");
const OUT = resolve(arg("out", `${EVIDENCE}/probe-${TAG}-${WIDTH}x${HEIGHT}.json`));
const PREFIX = resolve(arg("shots-prefix", `${EVIDENCE}/probe-${TAG}-${WIDTH}x${HEIGHT}`));

/** Die 4 Typen dieser Lane. */
const TYPEN = ["horror", "toad", "wolf", "mudling"];
/** Vorab fixierte Erwartung (Briefing; heightM = -prop-Rezept, SSOT). */
const EXPECT = {
  horror: { heightM: 1.35, hover: true },
  toad: { heightM: 0.74, hover: false },
  wolf: { heightM: 0.72, hover: false },
  mudling: { heightM: 0.94, hover: false },
};

/** Reihenfolge der Gegner-Ids (= defIndex) aus src/data/enemies.ts. */
function enemyIdsFromSource() {
  const src = readFileSync(resolve("src/data/enemies.ts"), "utf8");
  const ids = [];
  for (const m of src.matchAll(/^\s*([a-z_]+):\s*\{\s*id:\s*"([a-z_]+)"/gm)) {
    if (m[1] === m[2]) ids.push(m[1]);
  }
  return ids;
}

/** SHEET_CLASSES / RECIPE_CLASS_IDS aus billboards.ts (Statik-Vertrag). */
function classListsFromSource() {
  const src = readFileSync(resolve("src/render3d/billboards.ts"), "utf8");
  const sheetBlock = src.slice(src.indexOf("export const SHEET_CLASSES"));
  const sheetBody = sheetBlock.slice(0, sheetBlock.indexOf("];"));
  const sheet = {};
  for (const m of sheetBody.matchAll(
    /\{\s*classId:\s*"([a-z_]+)",\s*heightM:\s*([\d.]+)(,\s*hover:\s*true)?\s*\}/g,
  )) {
    sheet[m[1]] = { heightM: Number(m[2]), hover: Boolean(m[3]) };
  }
  const recipeBlock = src.slice(src.indexOf("export const RECIPE_CLASS_IDS"));
  const recipeBody = recipeBlock.slice(0, recipeBlock.indexOf("];"));
  const recipe = [...recipeBody.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  return { sheet, recipe };
}

/** Palette eines importierten Sheets (hex) → RGB-Set. */
function sheetPalette(id) {
  const p = resolve(`public/v2/enemies/${id}/sheet.json`);
  if (!existsSync(p)) return null;
  const j = JSON.parse(readFileSync(p, "utf8"));
  const hexes = j.quelle?.paletteReSnap?.colors ?? j.palette ?? [];
  return hexes.map((h) => {
    const v = parseInt(h.replace("#", ""), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  });
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const IDS = enemyIdsFromSource();
if (IDS.length < 30) {
  console.error(`FEHLER: nur ${IDS.length} Gegner-Ids aus src/data/enemies.ts geparst.`);
  process.exit(1);
}
const CLASSES = classListsFromSource();
if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const result = {
  script: "scripts/m11-enforced-sheets-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  viewport: { width: WIDTH, height: HEIGHT },
  url: "?sim=bind&res=host&noastc=1 (Seed 90210 fest in simSource.ts)",
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  statik: {
    sheetClasses: Object.fromEntries(TYPEN.map((id) => [id, CLASSES.sheet[id] ?? null])),
    inRecipeClassIds: TYPEN.filter((id) => CLASSES.recipe.includes(id)),
  },
  atlas: null,
  types: {},
  frame: null,
  shot: null,
  shotSha256: null,
  pass: false,
};

const port = 6380 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;
const URL_APP = `${base}/render3d/index.html?sim=bind&res=host&noastc=1`;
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
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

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

    result.atlas = await page.evaluate(() => {
      const A = window.__lf3dBillboardAtlas;
      return {
        real: A.real,
        fallback: A.fallback,
        blocks: A.blocks,
        baked: A.baked,
        sheetsReady: A.sheetsReady,
        blocksPerType: A.blocksPerType,
      };
    });

    // Gepinnter Frame: deterministische Instanzen aller 4 Typen (Position,
    // facing, frame fix) → Draw-Calls/Bild in 2 Läufen bitgleich.
    const pinned = TYPEN.map((id, i) => {
      const t = IDS.indexOf(id);
      return [
        { x: -2.4 + i * 1.6, z: 0.6, type: t, facing: 0, frame: 0 },
        { x: -2.4 + i * 1.6, z: 2.2, type: t, facing: 4, frame: 0 },
      ];
    }).flat();
    await page.evaluate((list) => {
      window.__lf3dBillboards.setInstanceOverride(list);
      window.__lf3d.sight.setCamera("closeup");
    }, pinned);
    await page.waitForTimeout(900);

    // GPU-Truth des Atlas (RGBA8, noastc=1) + Höhen/Hover/Draw-Calls.
    const collect = () =>
      page.evaluate(`(() => {
        const ids = ${IDS_JSON};
        const A = window.__lf3dBillboardAtlas;
        const B = window.__lf3dBillboards;
        const img = A.texture.image;
        const out = { blockStats: {}, perType: {}, draw: null };
        if (!img || !img.data) return out;
        const W = img.width;
        const cell = Math.round(W / A.blocks);
        const want = new Set(ids.map((_, t) => A.blocksPerType[t]));
        const acc = {};
        for (const b of want) acc[b] = { alphaPx: 0, lumaSum: 0, colors: new Set() };
        const d = img.data;
        for (const b of want) {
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
        for (const b of want) {
          const a = acc[b];
          out.blockStats[b] = {
            alphaPx: a.alphaPx,
            distinct: a.colors.size,
            meanLuma: a.alphaPx ? +(a.lumaSum / a.alphaPx).toFixed(1) : 0,
            colors: [...a.colors],
          };
        }
        for (const id of ${JSON.stringify(TYPEN)}) {
          const t = ids.indexOf(id);
          if (t < 0) continue;
          const heightEff = B.billboardHeightForType(t);
          out.perType[id] = {
            defIndex: t,
            block: A.blocksPerType[t],
            // Klassenhöhe direkt aus dem Atlas-Lookup (SHEET_CLASSES-heightM
            // bzw. Rezept-heightM, SSOT = Sheet-/Prop-JSON).
            heightM: +B.worldHeightForType(t).toFixed(4),
            // Effektive Quad-Höhe (mit 1,06-Hüllkurve + Zellfüllung) — Info.
            heightMEff: +heightEff.toFixed(4),
            contentFill: +B.contentFillForType(t).toFixed(4),
            hover: B.isHoverType(t),
            bottomPad: +B.bottomPadForType(t).toFixed(4),
            groundOffset: +B.groundOffsetForType(t).toFixed(4),
          };
        }
        const info = window.__lf3d.info;
        out.draw = {
          calls: info.render.calls,
          triangles: info.render.triangles,
          points: info.render.points,
        };
        return out;
      })()`);

    const raw = await collect();
    // Draw-Call-Attribution: der Billboard-Layer ist per Konstruktion EIN
    // InstancedMesh + EIN Shadow-InstancedMesh. Gemessen wird die Differenz
    // „sichtbar − versteckt" im gepinnten Frame (2 angrenzende Frames), weil
    // die Gesamt-Calls der übrigen Welt mit der Culling-Lage schwanken.
    const billboardCalls = await page.evaluate(async () => {
      const b = window.__lf3dBillboards;
      const info = window.__lf3d.info;
      // renderer.info.autoReset=false (main.ts): die Zahl gilt für den Frame
      // zwischen reset und render. Deshalb erst nach rAF+Timeout lesen = Ende
      // des Frames, dann ist der Wert der volle Frame.
      const sample = () =>
        new Promise((res) => {
          requestAnimationFrame(() => setTimeout(() => res(info.render.calls), 0));
        });
      const frames = async (n) => {
        for (let i = 0; i < n; i++) await sample();
      };
      await frames(2);
      const on = await sample();
      b.mesh.visible = false;
      b.shadows.visible = false;
      await frames(3);
      const off = await sample();
      b.mesh.visible = true;
      b.shadows.visible = true;
      await frames(2);
      return { on, off, delta: on - off, meshes: "1 InstancedMesh + 1 Shadow-InstancedMesh" };
    });
    raw.draw.billboardLayer = billboardCalls;
    const shot = `${PREFIX}.png`;
    await page.screenshot({ path: shot });
    result.shot = shot;
    result.shotSha256 = createHash("sha256").update(readFileSync(shot)).digest("hex").slice(0, 16);
    result.frame = raw.draw;

    for (const id of TYPEN) {
      const p = raw.perType[id];
      const st = p ? raw.blockStats[p.block] : null;
      const pal = sheetPalette(id);
      const offPalette = st && pal
        ? st.colors.filter((c) => {
            const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
            return !pal.some((q) => q[0] === r && q[1] === g && q[2] === b);
          }).length
        : null;
      const exp = EXPECT[id];
      const sheetClass = CLASSES.sheet[id] ?? null;
      result.types[id] = {
        ...p,
        real: result.atlas.real.includes(id),
        blockAlphaPx: st?.alphaPx ?? 0,
        blockDistinct: st?.distinct ?? 0,
        blockMeanLuma: st?.meanLuma ?? 0,
        sheetPaletteSize: pal?.length ?? 0,
        offSheetPalette: offPalette,
        // Sheet-Atlas-Beweis: Block-Farben liegen ALLE in der importierten
        // Sheet-Palette (Proc-Bake braucht dafür Zufallstreffer).
        sheetAtlas: offPalette === 0 && (st?.alphaPx ?? 0) > 0,
        expect: exp,
        sheetClass,
        heightM_ok: p ? Math.abs(p.heightM - exp.heightM) < 0.005 : false,
        hover_ok: p ? p.hover === exp.hover : false,
      };
    }

    const non404 = result.jsErrors.filter(
      (e) => !e.includes("Failed to load resource") && !e.includes("404"),
    );
    result.jsErrors = non404;
    result.pass =
      result.rendererValid &&
      non404.length === 0 &&
      result.atlas.baked === true &&
      result.atlas.sheetsReady === true &&
      result.statik.inRecipeClassIds.length === 0 &&
      TYPEN.every((id) => {
        const t = result.types[id];
        return t && t.sheetAtlas && t.heightM_ok && t.hover_ok;
      });

    writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
    console.log(`[enforced-probe] ${WIDTH}x${HEIGHT} renderer: ${result.rendererString}`);
    console.log(
      `[enforced-probe] atlas: blocks=${result.atlas.blocks} real=${result.atlas.real.length} fallback=${JSON.stringify(result.atlas.fallback)} sheetsReady=${result.atlas.sheetsReady}`,
    );
    for (const id of TYPEN) {
      const t = result.types[id];
      console.log(
        `[enforced-probe] ${id}: block=${t.block} sheetAtlas=${t.sheetAtlas} offPalette=${t.offSheetPalette}/px=${t.blockAlphaPx} distinct=${t.blockDistinct} h=${t.heightM} (soll ${t.expect.heightM}) hover=${t.hover} draw=${JSON.stringify(result.frame)}`,
      );
    }
    console.log(`[enforced-probe] billboardDraw=${JSON.stringify(result.frame.billboardLayer)} jsErrors: ${non404.length} PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);

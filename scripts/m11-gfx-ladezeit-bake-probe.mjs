#!/usr/bin/env node
// Lane m11-gfx-ladezeit-bake — K2-Analyse + Layout-Diff-Probe.
//
//   node scripts/m11-gfx-ladezeit-bake-probe.mjs --tag <name> [--out <dir>]
//
// Bootet das Spiel (statischer dist-Build, Desktop-Chrome), wartet bis der
// Runtime-Atlas steht und schreibt EIN JSON mit:
//   - Atlas-Layout (Breite, Hoehe, Frame-Rects je Key, sortiert) -> Diff
//     vorher/nachher zwischen zwei Laeufen (K2-Abnahme: diff = 0 oder begruendet),
//   - je heissem Key: Quell-Art, Inventar-Hash (Quell-Identitaet + Cut-Rect)
//     und Pixel-Hash (getImageData, = alte sourceHash-Logik),
//   - Duplikat-Gruppen unter BEIDEN Schemata (im selben Lauf,selbes  Textur-Inventar):
//     "pixel" = alter byHash-Alias-Pfad, "inventory" = K2-Ersatz.
//
// Deterministisch: kein Zeitstempel, sortierte Arrays. Beleg:
//   ~/games/.evidence/m11-gfx-ladezeit-bake/<tag>-atlas.json
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const TAG = argOf("tag", "analyse");
const OUT = argOf("out", join(homedir(), "games/.evidence/m11-gfx-ladezeit-bake"));
mkdirSync(OUT, { recursive: true });

ensureBuild();
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const jsErrors = [];
page.on("pageerror", (e) => jsErrors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });

let result;
try {
  await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=1`);
  await page.waitForFunction(() => Boolean(window.__game), { timeout: 10000 });
  await waitForScene(page, "title");
  await page.waitForFunction(
    () => Boolean(window.__game?.textures?.exists?.("runtime_atlas")),
    { timeout: 20000 },
  );
  // hd-shots/gpu-warmup hängen späte Keys an — kurz warten bis der Task-Plan
  // durch ist (titleRendered gesetzt).
  await page.waitForFunction(
    () => Boolean(window.__bootTimings && window.__bootTimings.titleRendered),
    { timeout: 30000 },
  );

  result = await page.evaluate(() => {
    const tm = window.__game.textures;
    const ATLAS_KEY = "runtime_atlas";
    const atlas = tm.get(ATLAS_KEY);
    const source = atlas.getSourceImage();

    // --- Layout: alle Atlas-Frames (kanonisch + Aliase), sortiert.
    const frames = Object.entries(atlas.frames)
      .filter(([n]) => n !== "__BASE")
      .map(([name, f]) => ({
        key: name,
        x: f.cutX ?? f.x, y: f.cutY ?? f.y,
        w: f.cutWidth ?? f.width, h: f.cutHeight ?? f.height,
      }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    // --- Heisse Keys = Atlas-Frame-Keys. Je Key Quelle + Cut + Hashes.
    let invId = 0;
    const canvasIds = new WeakMap();
    const pxCache = new WeakMap(); // canvas -> ImageData (ein Lesevorgang je Canvas)
    const keys = frames.map(({ key }) => {
      const tex = tm.get(key);
      const src = tex?.getSourceImage();
      const frame = tex?.get();
      const isCanvas = src instanceof HTMLCanvasElement;
      let srcId = null;
      if (isCanvas) {
        if (!canvasIds.has(src)) canvasIds.set(src, `c${++invId}`);
        srcId = canvasIds.get(src);
      } else if (src instanceof HTMLImageElement) {
        srcId = src.currentSrc || src.src || "img:?";
      }
      // Pixel-Hash ueber die Frame-Region ( alte sourceHash-Logik, aber ein
      // getImageData je CANVAS statt je Key — gleiche Bytes, billiger im Probe).
      let pxHash = null;
      if (isCanvas && frame && frame.width > 0 && frame.height > 0) {
        try {
          let d = pxCache.get(src);
          if (!d) {
            d = src.getContext("2d").getImageData(0, 0, src.width, src.height);
            pxCache.set(src, d);
          }
          let h1 = 5381, h2 = 52711;
          for (let y = frame.cutY; y < frame.cutY + frame.height; y++) {
            let i = (y * src.width + frame.cutX) * 4;
            for (let x = 0; x < frame.width; x++, i += 4) {
              h1 = ((h1 << 5) + h1 + d.data[i]) | 0;
              h1 = ((h1 << 5) + h1 + d.data[i + 1]) | 0;
              h1 = ((h1 << 5) + h1 + d.data[i + 2]) | 0;
              h1 = ((h1 << 5) + h1 + d.data[i + 3]) | 0;
              h2 = ((h2 << 5) + h2 + (d.data[i] * 31 + d.data[i + 1] * 7 + d.data[i + 2] * 3 + d.data[i + 3])) | 0;
            }
          }
          pxHash = `${frame.width}x${frame.height}:${h1 >>> 0}:${h2 >>> 0}`;
        } catch { pxHash = null; }
      }
      return {
        key,
        srcKind: isCanvas ? "canvas" : src instanceof HTMLImageElement ? "img" : "other",
        srcId,
        cutX: frame?.cutX ?? -1, cutY: frame?.cutY ?? -1,
        w: frame?.width ?? -1, h: frame?.height ?? -1,
        pxHash,
        invHash: srcId ? `${srcId}|${frame?.cutX ?? -1},${frame?.cutY ?? -1},${frame?.width ?? -1}x${frame?.height ?? -1}` : null,
      };
    });

    return {
      atlas: { width: source.width, height: source.height, frameCount: frames.length },
      frames,
      keys,
      textureCount: tm.getTextureKeys().length,
    };
  });
} finally {
  await browser.close();
  server.stop?.();
}

// --- Duplikat-Gruppen unter beiden Schemata (node-seitig, deterministisch).
function dupGroups(keys, field) {
  const by = new Map();
  for (const k of keys) {
    const h = k[field];
    if (!h) continue;
    if (!by.has(h)) by.set(h, []);
    by.get(h).push(k.key);
  }
  return [...by.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
function aliasCount(groups) {
  return groups.reduce((s, g) => s + g.length - 1, 0);
}

// Live-Aliase: Keys, die sich im gebauten Atlas ein Rect teilen.
const rectOf = new Map();
for (const f of result.frames) rectOf.set(f.key, `${f.x},${f.y},${f.w}x${f.h}`);
const byRect = new Map();
for (const [key, r] of [...rectOf.entries()].sort()) {
  if (!byRect.has(r)) byRect.set(r, []);
  byRect.get(r).push(key);
}
const liveAliasGroups = [...byRect.values()].filter((g) => g.length > 1);

const pixelGroups = dupGroups(result.keys, "pxHash");
const invGroups = dupGroups(result.keys, "invHash");

const report = {
  tag: TAG,
  atlas: result.atlas,
  textureCount: result.textureCount,
  hotKeyCount: result.keys.length,
  srcKinds: result.keys.reduce((m, k) => { m[k.srcKind] = (m[k.srcKind] ?? 0) + 1; return m; }, {}),
  duplicates: {
    live_alias_groups: liveAliasGroups,
    live_alias_count: liveAliasGroups.reduce((s, g) => s + g.length - 1, 0),
    pixel_groups: pixelGroups,
    pixel_alias_count: aliasCount(pixelGroups),
    inventory_groups: invGroups,
    inventory_alias_count: aliasCount(invGroups),
  },
  frames: result.frames,
  keys: result.keys,
  jsErrors,
};

const outPath = join(OUT, `${TAG}-atlas.json`);
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`[bake-probe] Bericht: ${outPath}`);
console.log(`[bake-probe] Atlas ${result.atlas.width}x${result.atlas.height}, Frames ${result.atlas.frameCount}, hotKeys ${result.hotKeyCount}, Texturen ${result.textureCount}`);
console.log(`[bake-probe] Aliase live=${report.duplicates.live_alias_count} | Pixel-Hash=${report.duplicates.pixel_alias_count} | Inventar-Hash=${report.duplicates.inventory_alias_count}`);
console.log(`[bake-probe] JS-Fehler: ${jsErrors.length}`);

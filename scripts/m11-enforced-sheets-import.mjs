#!/usr/bin/env node
/**
 * m11-enforced-sheets-import.mjs — Lane m11-assets-enforced-sheets-import-ad.
 *
 * Importiert die enforced Forge-Sheets der Runde 3 (8x8-Kontaktbogen aus dem
 * done-Dir) in den 3D-Billboard-Pfad: 96-px-Zellen (4x4: S/W/N/mirror(W),
 * Frames [0,2,4,6]), danach Palette-Re-Snap auf `palette_out` aus
 * `result.json` und harte Alpha (a>=128 -> 255, sonst 0).
 *
 * Begruendung Re-Snap NACH dem Downscale (Claude 2026-12-01T16:22Z): der
 * Lanczos-Resample mischt Nachbar-Toene, dadurch entstehen Farben ausserhalb
 * der Forge-Palette (Drift). Die Forge selbst hat enforced (offpalette 0 %,
 * qa.snap=enforce); erst der zweite Snap stellt das auf der 96-px-Zelle wieder
 * her.
 *
 * Aufrufe:
 *   node scripts/m11-enforced-sheets-import.mjs --probe
 *        Messung ALLER Varianten -> ~/games/.evidence/.../probe.json
 *   node scripts/m11-enforced-sheets-import.mjs --variants
 *        Kontaktboegen (4x) aller Varianten -> ~/games/.evidence/.../varianten/
 *   node scripts/m11-enforced-sheets-import.mjs --import
 *        schreibt public/v2/enemies/<id>/{atlas.png,sheet.json} + Kontaktbogen
 *
 * Kein FPS/Zeit-Anteil -> ohne flock.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  countCellEdges,
  decodePng,
  encodePngRgba,
  importAtlas,
  sourceInfo,
} from "./m11-enemy-zellframing-rest-b.mjs";

// Re-Export fuer den Test (Tests importieren nur dieses Werkzeug).
export { decodePng, encodePngRgba, countCellEdges };

const ROOT = resolve(import.meta.dirname, "..");
const LANE = "m11-assets-enforced-sheets-import-ad";
// Beleg-Pfad wie im Briefing fixiert (ohne Lane-Suffix).
const EVIDENCE = join(homedir(), "games/.evidence", "m11-enforced-sheets-import");
const DONE = join(homedir(), "games/.assetforge/done");
const CELL = 96;
const HARD_ALPHA = 128;

/**
 * Bake-Kandidaten je Typ (Reihenfolge = Kandidaten A/B fuer das AD-Urteil).
 * `chosen` wird nach der AD-Sicht gesetzt; nur die gewaehlte Variante landet
 * in public/v2/enemies/<id>/. worldHeightM = SSOT aus dem -prop-Rezept.
 */
export const VARIANTS = [
  { id: "horror", tag: "5390", dir: "20261201-124651-horror-5390", albedo: "horror_albedo.png", worldHeightM: 1.35, hover: true },
  { id: "horror", tag: "8d16", dir: "20261201-131830-horror-8d16", albedo: "horror_albedo.png", worldHeightM: 1.35, hover: true },
  { id: "toad", tag: "de5c", dir: "20261201-131830-toad-de5c", albedo: "toad_albedo.png", worldHeightM: 0.74 },
  { id: "wolf", tag: "7f77", dir: "20261201-125812-wolf-7f77", albedo: "wolf_albedo.png", worldHeightM: 0.72 },
  { id: "wolf", tag: "a3f4", dir: "20261201-131830-wolf-a3f4", albedo: "wolf_albedo.png", worldHeightM: 0.72 },
  { id: "mudling", tag: "bd19", dir: "20261201-125135-mudling-bd19", albedo: "mudling_albedo.png", worldHeightM: 0.94 },
];

/** AD-Wahl (K2): je Typ genau eine Bake-ID. Wird nach dem Kontaktbogen-Urteil gesetzt. */
export const CHOSEN = { horror: "5390", toad: "de5c", wolf: "a3f4", mudling: "bd19" };

export const FAMILIE = {
  horror: "nicht-humanoid (Schweber-Klasse, Augenhorror)",
  toad: "nicht-humanoid (Kriecher/Blob-Klasse, Kroetenmensch)",
  wolf: "nicht-humanoid (Laeufer-Klasse, Wolfsmensch)",
  mudling: "nicht-humanoid (Blob-Klasse, Schlammling)",
};

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}
const sha16 = (buf) => sha256(buf).slice(0, 16);

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Palette-Re-Snap + harte Alpha auf dem fertigen 96-px-Atlas. */
export function snapToPalette(img, palette) {
  const pal = palette.map(hexToRgb);
  const out = Buffer.alloc(img.rgba.length);
  let opaque = 0, exact = 0, snapped = 0;
  for (let i = 0; i < img.rgba.length; i += 4) {
    const a = img.rgba[i + 3];
    if (a < HARD_ALPHA) continue; // bleibt transparent (a=0, RGB=0)
    opaque++;
    const r = img.rgba[i], g = img.rgba[i + 1], b = img.rgba[i + 2];
    let best = 0, bestD = Infinity;
    for (let p = 0; p < pal.length; p++) {
      const dr = r - pal[p][0], dg = g - pal[p][1], db = b - pal[p][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestD) { bestD = d; best = p; }
    }
    const [pr, pg, pb] = pal[best];
    if (pr === r && pg === g && pb === b) exact++;
    else snapped++;
    out[i] = pr; out[i + 1] = pg; out[i + 2] = pb; out[i + 3] = 255;
  }
  return {
    width: img.width,
    height: img.height,
    rgba: out,
    stats: {
      opaquePx: opaque,
      exactBeforePx: exact,
      snappedPx: snapped,
      exactBeforePct: opaque ? +(100 * exact / opaque).toFixed(2) : 0,
      transparentPx: img.rgba.length / 4 - opaque,
    },
  };
}

function luma(rgb) {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

/**
 * AD-R1-Nachpass (Import-Ebene, kein Re-Forge):
 *  1. Speckle-Cleanup: opake Einzelpixel ohne opaken 8-Nachbarn entfernen
 *     (Lanczos-Reste des 5,3x-Downscales).
 *  2. 1-px-Kontur: jeder opake Texel mit transparentem 4-Nachbarn bekommt den
 *     dunkelsten Palettenton -> die Sheet-Kontur ueberlebt den Shader-Rim und
 *     die Silhouette "frisst" nicht aus (AD-R1: Wolf nur 22 % dunkler Rand).
 * Zellweise, damit keine Zellkante "verloetet".
 */
export function cleanAndContour(img, palette) {
  const pal = palette.map(hexToRgb);
  const dark = pal.reduce((a, b) => (luma(b) < luma(a) ? b : a));
  const w = img.width, h = img.height;
  const src = img.rgba;
  const mask = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < src.length; i += 4, p++) mask[p] = src[i + 3] >= HARD_ALPHA ? 1 : 0;
  const cleaned = new Uint8Array(mask);
  let speckles = 0;
  for (let cy = 0; cy < h; cy += CELL) {
    for (let cx = 0; cx < w; cx += CELL) {
      for (let y = cy; y < cy + CELL; y++) {
        for (let x = cx; x < cx + CELL; x++) {
          const p = y * w + x;
          if (!mask[p]) continue;
          let n = 0;
          for (let dy = -1; dy <= 1 && !n; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!dx && !dy) continue;
              const xx = x + dx, yy = y + dy;
              if (xx < cx || xx >= cx + CELL || yy < cy || yy >= cy + CELL) continue;
              if (mask[yy * w + xx]) { n = 1; break; }
            }
          }
          if (!n) { cleaned[p] = 0; speckles++; }
        }
      }
    }
  }
  const out = Buffer.alloc(src.length);
  let contour = 0, boundary = 0, boundaryDark = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const o = p * 4;
      if (!cleaned[p]) continue;
      const cx = Math.floor(x / CELL) * CELL, cy = Math.floor(y / CELL) * CELL;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < cx || xx >= cx + CELL || yy < cy || yy >= cy + CELL) continue;
        if (!cleaned[yy * w + xx]) { edge = true; break; }
      }
      if (edge) {
        boundary++;
        out[o] = dark[0]; out[o + 1] = dark[1]; out[o + 2] = dark[2]; out[o + 3] = 255;
        contour++;
        boundaryDark++;
      } else {
        out[o] = src[o]; out[o + 1] = src[o + 1]; out[o + 2] = src[o + 2]; out[o + 3] = 255;
      }
    }
  }
  return {
    width: w,
    height: h,
    rgba: out,
    stats: {
      specklesRemoved: speckles,
      contourPx: contour,
      boundaryPx: boundary,
      boundaryDarkPct: boundary ? +(100 * boundaryDark / boundary).toFixed(1) : 0,
      darkHex: "#" + dark.map((v) => v.toString(16).padStart(2, "0")).join(""),
    },
  };
}

/** Kennzahlen einer Zelle-Tabelle (Naht/Bleed, Fuellung, Farben). */
export function atlasMetrics(img) {
  const edges = countCellEdges(img, CELL);
  const cols = Math.floor(img.width / CELL);
  const rows = Math.floor(img.height / CELL);
  const colours = new Set();
  const cellFill = [];
  let left = 0, right = 0, softAlpha = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let n = 0;
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          const o = ((r * CELL + y) * img.width + c * CELL + x) * 4;
          const a = img.rgba[o + 3];
          if (a > 0 && a < 255) softAlpha++;
          if (a >= HARD_ALPHA) {
            n++;
            colours.add(`${img.rgba[o]},${img.rgba[o + 1]},${img.rgba[o + 2]}`);
          }
          if (a >= HARD_ALPHA && x === 0) left++;
          if (a >= HARD_ALPHA && x === CELL - 1) right++;
        }
      }
      cellFill.push(n);
    }
  }
  return {
    cells: edges.cells.length,
    filledCells: cellFill.filter((n) => n > 0).length,
    topEdgeCells: edges.cells.filter((x) => x.top > 0).length,
    bottomEdgeCells: edges.cells.filter((x) => x.bottom > 0).length,
    leftEdgeOpaquePx: left,
    rightEdgeOpaquePx: right,
    softAlphaPx: softAlpha,
    distinctColours: colours.size,
    fillMin: Math.min(...cellFill),
    fillMax: Math.max(...cellFill),
    fillAvg: +(cellFill.reduce((a, b) => a + b, 0) / cellFill.length).toFixed(1),
  };
}

function lighten(rgba, w, h, bg = [24, 28, 38]) {
  // Alpha auf dunklen Grund legen (Kontaktbogen lesbar), NICHT fuer das Asset.
  const out = Buffer.alloc(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255;
    out[i] = Math.round(rgba[i] * a + bg[0] * (1 - a));
    out[i + 1] = Math.round(rgba[i + 1] * a + bg[1] * (1 - a));
    out[i + 2] = Math.round(rgba[i + 2] * a + bg[2] * (1 - a));
    out[i + 3] = 255;
  }
  return out;
}

/** Kontaktbogen: 2x-Upscale des 384er-Atlasses, 1-px-Zellgitter. */
export function contactSheet(img, scale = 2) {
  const w = img.width * scale;
  const h = img.height * scale;
  const lit = lighten(img.rgba, img.width, img.height);
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.floor(x / scale), sy = Math.floor(y / scale);
      const s = (sy * img.width + sx) * 4;
      const grid = x % (CELL * scale) === 0 || y % (CELL * scale) === 0;
      const o = (y * w + x) * 4;
      const k = grid ? 0.55 : 1;
      out[o] = Math.round(lit[s] * k);
      out[o + 1] = Math.round(lit[s + 1] * k);
      out[o + 2] = Math.round(lit[s + 2] * k);
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, rgba: out };
}

function readResult(v) {
  return JSON.parse(readFileSync(join(DONE, v.dir, "result.json"), "utf8"));
}

/** Eine Variante bis zum fertigen 96-px-Atlas (ohne Schreiben). */
export function buildVariant(v) {
  const res = readResult(v);
  if (res.status !== "done") throw new Error(`${v.id}/${v.tag}: result.status=${res.status}`);
  const buf = readFileSync(join(DONE, v.dir, v.albedo));
  const src = decodePng(buf);
  const info = sourceInfo(src);
  const built = importAtlas({ src, srcCell: info.srcCell, atlasCell: CELL, marginPx: 4 });
  if (built.width !== 384 || built.height !== 384) {
    throw new Error(`${v.id}/${v.tag}: Atlas ${built.width}x${built.height} != 384x384`);
  }
  const snapped = snapToPalette(built, res.palette_out);
  const polished = cleanAndContour(snapped, res.palette_out);
  const metrics = atlasMetrics(polished);
  return {
    variant: v,
    result: res,
    albedoBuf: buf,
    srcInfo: info,
    geometry: built.geometry,
    raw: { width: built.width, height: built.height, rgba: built.rgba },
    snapped: { width: polished.width, height: polished.height, rgba: polished.rgba },
    snapStats: snapped.stats,
    polishStats: polished.stats,
    metrics,
  };
}

function probe() {
  mkdirSync(EVIDENCE, { recursive: true });
  const rows = [];
  for (const v of VARIANTS) {
    const b = buildVariant(v);
    rows.push({
      id: v.id,
      tag: v.tag,
      doneDir: v.dir,
      status: b.result.status,
      srcCell: b.srcInfo.srcCell,
      srcEdgeTouch: b.srcInfo.edgeTouch.length,
      paletteOut: b.result.palette_out,
      pins: (b.result.pins_detail ?? []).map((p) => ({ hex: p.hex, name: p.name, sharePct: p.share_pct, exactPct: p.exact_pct })),
      qa: b.result.qa ? { snap: b.result.qa.snap, offpalette_pct: b.result.qa.offpalette_pct } : null,
      window: b.geometry.window,
      snap: b.snapStats,
      polish: b.polishStats,
      atlas: b.metrics,
      albedoSha16: sha16(b.albedoBuf),
    });
  }
  const out = {
    lane: LANE,
    at: new Date().toISOString(),
    before: {
      enemyDirsPresent: Object.fromEntries(
        ["horror", "toad", "wolf", "mudling"].map((t) => [t, existsSync(resolve(ROOT, "public/v2/enemies", t, "atlas.png"))]),
      ),
      hinweis: "keine public/v2/enemies/<typ>/ -> Billboard laeuft als Proc-Bake (RECIPE_CLASS_IDS) = Mock/Klotz-Ersatz",
    },
    variants: rows,
  };
  writeFileSync(join(EVIDENCE, "probe.json"), JSON.stringify(out, null, 2) + "\n");
  for (const r of rows) {
    console.log(`${r.id}-${r.tag}: cells ${r.atlas.filledCells}/${r.atlas.cells} top ${r.atlas.topEdgeCells} bot ${r.atlas.bottomEdgeCells} softA ${r.atlas.softAlphaPx} colours ${r.atlas.distinctColours} exactBefore ${r.snap.exactBeforePct}% offPalAfter 0%`);
  }
  return out;
}

function variants() {
  const dir = join(EVIDENCE, "varianten");
  mkdirSync(dir, { recursive: true });
  for (const v of VARIANTS) {
    const b = buildVariant(v);
    const cs = contactSheet(b.snapped, 2);
    const p = join(dir, `${v.id}-${v.tag}-kontakt.png`);
    writeFileSync(p, encodePngRgba(cs.width, cs.height, cs.rgba));
    console.log(`${v.id}-${v.tag} -> ${p}`);
  }
}

function sheetJson(b) {
  const v = b.variant;
  return {
    id: v.id,
    familie: FAMILIE[v.id] ?? "nicht-humanoid",
    cellPx: CELL,
    cols: 4,
    rows: 4,
    worldHeightM: v.worldHeightM,
    ...(v.hover ? { hover: true } : {}),
    dirs: "Reihe 0=S(front), 1=W(Seite), 2=N(hinten), 3=gespiegeltes W — Shader-Flip liefert facings 4-7 (Vertrag Billboard-Atlas)",
    framesSource: [0, 2, 4, 6],
    dirsSource: [0, 2, 4, "mirror(2)"],
    herleitung:
      `Enforced Forge-Sheet (Runde 3) ${v.dir}/${v.albedo} (8x8-Kontaktbogen, ${b.srcInfo.srcCell}px-Quellzellen) -> Union-Bbox-Crop + 4 px Rand -> LANCZOS auf 96-px-Zellen (4x4, Zeile 3 = Spiegel Zeile 1), danach Palette-Re-Snap auf result.json.palette_out (${b.result.palette_out.join(", ")}) und harte Alpha (Schwelle ${HARD_ALPHA}). Lane ${LANE}.`,
    quelle: {
      doneDir: v.dir,
      albedo: v.albedo,
      albedoSha256_16: sha16(b.albedoBuf),
      bakeId: `${v.id}-${v.tag}`,
      atlasSha256: sha256(encodePngRgba(b.snapped.width, b.snapped.height, b.snapped.rgba)),
      paletteReSnap: {
        colors: b.result.palette_out,
        exactBeforePct: b.snapStats.exactBeforePct,
        snappedPx: b.snapStats.snappedPx,
        hardAlphaByte: HARD_ALPHA,
      },
      nachpass: {
        art: "AD-R1: 1-px-Kontur im dunkelsten Palettenton auf allen Randtexeln + Alpha-Speckle-Cleanup (8-Nachbarn)",
        darkHex: b.polishStats.darkHex,
        boundaryDarkPct: b.polishStats.boundaryDarkPct,
        contourPx: b.polishStats.contourPx,
        specklesRemoved: b.polishStats.specklesRemoved,
      },
    },
    zellframing: {
      lane: LANE,
      art: "Union-Bbox-Crop + Rand-Inset aus dem 8x8-Forge-Kontaktbogen, 384²/4×4 à 96 px",
      srcCell: b.srcInfo.srcCell,
      window: b.geometry.window,
      marginPx: 4,
      quelle: `${v.dir}/${v.albedo}`,
      beruehrt: { top: b.metrics.topEdgeCells, bottom: b.metrics.bottomEdgeCells },
      zellen: { gefuellt: b.metrics.filledCells, gesamt: b.metrics.cells },
    },
  };
}

function doImport() {
  mkdirSync(EVIDENCE, { recursive: true });
  const report = { lane: LANE, at: new Date().toISOString(), chosen: CHOSEN, types: {} };
  for (const id of Object.keys(CHOSEN)) {
    const tag = CHOSEN[id];
    const v = VARIANTS.find((x) => x.id === id && x.tag === tag);
    if (!v) throw new Error(`unbekannte Wahl ${id}=${tag}`);
    const b = buildVariant(v);
    const acc = atlasMetrics(b.snapped);
    if (acc.filledCells !== 16) throw new Error(`${id}: nur ${acc.filledCells}/16 Zellen gefuellt`);
    if (acc.topEdgeCells > 0 || acc.bottomEdgeCells > 0) {
      throw new Error(`${id}: Zellkante beruehrt (top ${acc.topEdgeCells}, bottom ${acc.bottomEdgeCells})`);
    }
    if (acc.softAlphaPx !== 0) throw new Error(`${id}: weiche Alpha-Texel ${acc.softAlphaPx}`);
    const dir = resolve(ROOT, "public/v2/enemies", id);
    mkdirSync(dir, { recursive: true });
    const png = encodePngRgba(b.snapped.width, b.snapped.height, b.snapped.rgba);
    writeFileSync(join(dir, "atlas.png"), png);
    const meta = sheetJson(b);
    writeFileSync(join(dir, "sheet.json"), JSON.stringify(meta, null, 2) + "\n");
    const cs = contactSheet(b.snapped, 2);
    const csPath = join(EVIDENCE, `${id}-${tag}-kontakt.png`);
    writeFileSync(csPath, encodePngRgba(cs.width, cs.height, cs.rgba));
    report.types[id] = {
      bakeId: `${id}-${tag}`,
      doneDir: v.dir,
      atlasSha256: meta.quelle.atlasSha256,
      atlas: acc,
      snap: b.snapStats,
      palette: b.result.palette_out,
      kontaktbogen: csPath,
    };
    console.log(`${id} <- ${tag}: ${acc.filledCells}/16 Zellen, ${acc.distinctColours} Farben, softA ${acc.softAlphaPx}, sha ${meta.quelle.atlasSha256.slice(0, 16)}`);
  }
  writeFileSync(join(EVIDENCE, "import.json"), JSON.stringify(report, null, 2) + "\n");
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const mode = process.argv.includes("--probe")
    ? "probe"
    : process.argv.includes("--variants")
      ? "variants"
      : process.argv.includes("--import")
        ? "import"
        : null;
  if (mode === "probe") probe();
  else if (mode === "variants") variants();
  else if (mode === "import") doImport();
  else {
    console.error("Aufruf: --probe | --variants | --import");
    process.exit(2);
  }
}

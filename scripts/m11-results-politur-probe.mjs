#!/usr/bin/env node
// m11-ui-results-politur (Karte #30967/K5): AD-Politur M1-M5 am Ergebnis-Screen
// als ZAHLEN belegen. Vorher/Nachher dieselbe Probe:
//
//   node scripts/m11-results-politur-probe.mjs --tag before|nachher
//
// Gerendert wird der ECHTE Screen mit festen Synthetik-Stats (6 Basen +
// 6 Entwicklungen, Summe 3.700.000, laengster Name SEELENLEUCHTFEUER) bei
// 640x360 und 1280x720 (logisch beide 640x360) plus die stress12-Variante.
// Gemessen wird aus den gerenderten Elementen (nicht aus dem Bild):
//   1 Raster   : Top von Header / Total / Zeile 1 und der Zeilenpitch
//   2 Anker    : Wertspalte (reserviert 30 px) vs. Balkenende und Panel-Innenkante
//   3 Legende  : Swatch-Draws in den Balkenfarben + Labels
//   4 Einheit  : Regex auf alle gerenderten Schadenswerte
//   5 Name     : Abstand laengster Name -> Balken
// Nebengates: Overlaps, Clipping, JS-Fehler, Zeilenzahl, Renderer-String.
//
// Kein FPS-Gate, kein flock: reine Geometrie-/Anzeige-Messung.
import { mkdirSync, writeFileSync } from "node:fs";
import { ensureBuild, startServer, loadPlaywright } from "./harness.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const TAG = String(argOf("tag", "before"));
const ROOT = `${process.env.HOME ?? "~"}/games/.evidence/m11-ui-results-politur`;
const PIC_DIR = String(argOf("pics", `${ROOT}/${TAG}`));
const JSON_PATH = String(argOf("json", `${ROOT}/probe-${TAG}.json`));

// Akzeptanzgrenzen — stehen VOR der Messung in docs/lanes/m11-ui-results-politur.md.
const TH = {
  rhythmPx: 8,        // M1: Header->Total und Total->Zeile1 exakt 8 px
  rhythmTol: 0,
  anchorDiffMax: 2,   // M2: |links - rechts|
  anchorMin: 6,       // M2: minimale Luft
  legendDraws: 2,     // M3
  unitM: 0,           // M4: 0x "M", 100 % "K"
  nameGapMin: 6,      // M5
};
const VALUE_COL_W = 30; // reservierte Wertspalte (RESULTS_GRID.valueColumnW)
const ROWS_TOP = 68;    // Results.ts rowsTop
const OY = 45;          // 640x360: round((360-270)/2)
const PANEL_INNER_RIGHT = 640 / 2 + 219; // 539 = Panel rechts (540) minus 1 px Rahmen

const VIEWS = [
  { view: "640x360", width: 640, height: 360, dpr: 1, stress12: false },
  { view: "1280x720", width: 1280, height: 720, dpr: 1, stress12: false },
  { view: "640x360-stress12", width: 640, height: 360, dpr: 1, stress12: true },
];

// Synthetische Stats: 6 Basen + 6 Entwicklungen, Summe exakt 3.700.000.
const DAMAGE = {
  ember: 400000, flail: 320000, frost: 250000, thorn: 210000, storm: 170000, lantern: 70000,
  phoenix: 600000, wrath_pendulum: 460000, eternal_winter: 380000,
  thorn_storm: 340000, thunder_seal: 290000, soul_beacon: 210000,
};
const RESULT = {
  reason: "dawn", elapsed: 1830, kills: 3603, level: 34,
  character: "mira", damageByWeapon: DAMAGE, god: false, seed: 7, debug: true,
};

ensureBuild();
mkdirSync(PIC_DIR, { recursive: true });
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch({
  args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding", "--autoplay-policy=no-user-gesture-required"],
});
const errors = [];

// Echte Bounding-Boxen aller sichtbaren Kinder (Klassennamen sind im Bundle
// minified -> Struktur-Erkennung). Container-Skalierung (Titel x2) wird aufgeloest.
async function collect(page) {
  return page.evaluate(() => {
    const sc = window.__game.scene.getScene("results");
    const round = (v) => Math.round(v * 10) / 10;
    const union = (a, b) => ({
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
      w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x),
      h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y),
    });
    function boundsOf(o, px, py, psx, psy) {
      if (!o.list && o.texture === undefined && o.geom === undefined && o.fillColor === undefined) return null;
      if (o.list) {
        const cx = px + psx * o.x, cy = py + psy * o.y;
        const csx = psx * (o.scaleX ?? 1), csy = psy * (o.scaleY ?? 1);
        let b = null;
        for (const c of o.list) {
          if (c.visible === false) continue;
          const r = boundsOf(c, cx, cy, csx, csy);
          if (r) b = b ? union(b, r) : r;
        }
        return b;
      }
      const w = (o.displayWidth ?? o.width ?? 0) * psx;
      const h = (o.displayHeight ?? o.height ?? 0) * psy;
      if (w <= 0 || h <= 0) return null;
      const ox = o.originX ?? 0.5, oy = o.originY ?? 0.5;
      return { x: px + psx * o.x - ox * w, y: py + psy * o.y - oy * h, w, h };
    }
    const items = [];
    for (const o of sc.children.list) {
      if (o.visible === false) continue;
      const b = boundsOf(o, 0, 0, 1, 1);
      if (!b) continue;
      const kind = o.list
        ? (typeof o.valueText === "string" ? "pixeltext" : "container")
        : (o.geom !== undefined || o.fillColor !== undefined ? "rect" : "image");
      items.push({
        kind, depth: o.depth ?? 0,
        text: kind === "pixeltext" ? o.valueText : undefined,
        key: o.texture?.key ?? undefined,
        fill: kind === "rect" && typeof o.fillColor === "number" ? o.fillColor : undefined,
        x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h),
      });
    }
    const proof = typeof sc.proof === "function" ? sc.proof() : null;
    let renderer = null;
    try {
      const r = window.__game.renderer;
      const gl = r.gl ?? (r.canvas && r.canvas.getContext("webgl2")) ?? null;
      if (gl) {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      }
    } catch { renderer = "unavailable"; }
    return {
      items, proof, renderer,
      logical: { w: sc.viewW ?? sc.scale.width, h: sc.viewH ?? sc.scale.height },
      canvas: { w: sc.scale.width, h: sc.scale.height },
    };
  });
}

function classify(it) {
  if (it.kind === "image" && it.key === "vignette") return "background";
  if (it.kind === "rect" && it.w >= 400 && it.h >= 200) return "panel";
  if (it.kind === "pixeltext") return "text";
  if (it.kind === "image") return "icon";
  if (it.kind === "rect" && it.h <= 8 && it.w <= 90) return "bar";
  if (it.kind === "rect" && it.w <= 2) return "divider";
  if (it.kind === "rect" && it.w <= 200 && it.h <= 24) return "box";
  if (it.kind === "container") return "button";
  return "other";
}

function intersects(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function contained(small, big) {
  return small.x >= big.x - 0.5 && small.y >= big.y - 0.5 &&
    small.x + small.w <= big.x + big.w + 0.5 && small.y + small.h <= big.y + big.h + 0.5;
}

const isNumber = (t) => /^[0-9]+(\.[0-9]+)?[KM]?$/.test(t ?? "");

/**
 * Fuenf Messungen aus dem gerenderten Screen plus die Nebengates.
 * Panel-Innenkante: 640er Panel (cx+-220, 2 px Rahmen) -> cx+219 = 539.
 */
function measure(items, proof) {
  const texts = items.filter((it) => it.kind === "pixeltext");
  const rects = items.filter((it) => it.kind === "rect");
  const panel = rects.find((it) => it.w >= 400 && it.h >= 200);
  const panelInnerRight = panel ? Math.round(panel.x + panel.w - 1) : PANEL_INNER_RIGHT;

  const headerText = texts.find((t) => t.text === "SCHADEN PRO WAFFE");
  const totalText = texts.find((t) => String(t.text).startsWith("GESAMT"));
  // Balken: h=5, beginnen alle an DERSELBEN x (cx+112). Die x-Kante wird aus den
  // breiten Balken bestimmt, damit die 6 px schmalen Legenden-Swatches (gleiche
  // Hoehe, andere x) nicht als Balken zaehlen.
  const wideBars = rects.filter((it) => it.h === 5 && it.w >= 10);
  const barX = wideBars.length ? Math.min(...wideBars.map((b) => b.x)) : null;
  const bars = barX == null ? [] : rects.filter((it) => it.h === 5 && it.x === barX)
    .sort((a, b) => a.y - b.y);
  const firstBarY = bars.length ? bars[0].y : null;
  const row1 = firstBarY != null ? firstBarY - 3 : null; // barBg.y = row.y + 3
  // Namenszeilen: rechte Tabellenhaelfte (x >= cx), ab Zeile 1, links vom Balken.
  const cx = 320;
  const names = texts.filter((t) => !isNumber(t.text) && t.y >= (row1 ?? 0) - 1 &&
    t.x >= cx && barX != null && t.x < barX);
  // Werte: rechts vom Balken, reines Zahlenmuster (K/M optional).
  const valueTexts = texts.filter((t) => isNumber(t.text) && barX != null && t.x > barX + 20);
  const valueRight = valueTexts.reduce((m, t) => Math.max(m, t.x + t.w), 0);
  const barRight = bars.reduce((m, b) => Math.max(m, b.x + b.w), 0);

  // M1: Raster aus den drei Bloecken.
  const headerTop = headerText?.y ?? null;
  const totalTop = totalText?.y ?? null;
  const row1Top = names.length ? Math.min(...names.map((n) => n.y)) : row1;
  const rhythm = {
    headerTop, totalTop, row1Top,
    headerToTotal: headerTop != null && totalTop != null ? Math.round((totalTop - headerTop) * 10) / 10 : null,
    totalToRow1: totalTop != null && row1Top != null ? Math.round((row1Top - totalTop) * 10) / 10 : null,
  };

  // M2: Wertspaltenband (reserviert 30 px) im Korridor Balkenende .. Panel-Innenkante.
  const valueColumnLeft = valueRight - VALUE_COL_W;
  const anchor = {
    valueRight, barRight, panelInnerRight,
    valueColumnW: VALUE_COL_W,
    leftGap: Math.round((valueColumnLeft - barRight) * 10) / 10,
    rightGap: Math.round((panelInnerRight - valueRight) * 10) / 10,
  };

  // M3: Legenden-Swatches (kleine Rechtecke ueber der ersten Zeile) + Labels.
  const legendSwatches = rects.filter((it) => it.h <= 7 && it.w <= 8 && it.w >= 3 &&
    row1 != null && it.y < row1 - 2 && it.fill != null && it.fill !== 0x17202e);
  const legendLabels = texts.filter((t) => /^(BASIS|EVOLUTION)$/.test(String(t.text)));
  const legend = {
    draws: legendSwatches.length,
    colors: legendSwatches.map((s) => `#${Number(s.fill).toString(16).padStart(6, "0")}`),
    labels: legendLabels.map((l) => l.text),
    positions: legendSwatches.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h })),
  };

  // M4: Einheiten aller gerenderten Schadenswerte (Zeilen + Total).
  const unitValues = [...valueTexts.map((t) => t.text), ...(totalText ? [totalText.text.replace(/^GESAMT:\s*/, "")] : [])];
  const unit = {
    values: unitValues,
    endsWithK: unitValues.filter((v) => /K$/.test(v)).length,
    endsWithM: unitValues.filter((v) => /M$/.test(v)).length,
    plainNumbers: unitValues.filter((v) => /^[0-9]+$/.test(v)).length,
    consistent: unitValues.length > 0 &&
      unitValues.every((v) => /K$/.test(v)) && unitValues.every((v) => !/M$/.test(v)),
  };

  // M5: laengster Name gegen den Balken seiner Zeile.
  const longest = (proof?.rows ?? []).reduce((best, row) => {
    const len = String(row.name ?? "").length;
    return listLen(best) < len ? row : best;
    function listLen(o) { return o ? String(o.name ?? "").length : 0; }
  }, null);
  const nameTexts = names;
  const longestNameEnd = nameTexts.reduce((m, t) => Math.max(m, t.x + t.w), 0);
  const nameGap = {
    name: longest?.name ?? null,
    chars: longest ? String(longest.name).length : null,
    nameEnd: longestNameEnd,
    barX: barX,
    gap: barX != null ? Math.round((barX - longestNameEnd) * 10) / 10 : null,
  };

  // Nebengates: Overlaps (BBox) und Clipping.
  const elems = items
    .map((it) => ({ ...it, cls: classify(it) }))
    .filter((it) => !["background", "panel", "other"].includes(it.cls))
    .map((it, i) => ({ ...it, id: `${it.cls}#${i}${it.text ? ":" + it.text.slice(0, 22) : ""}` }));
  const overlaps = [];
  for (let i = 0; i < elems.length; i++) {
    for (let j = i + 1; j < elems.length; j++) {
      const a = elems[i], b = elems[j];
      if (!intersects(a, b)) continue;
      if (a.cls === "bar" && b.cls === "bar") continue; // Fuellung auf Hintergrund
      if ((a.cls === "box" && b.cls === "text" && contained(b, a)) ||
          (b.cls === "box" && a.cls === "text" && contained(a, b))) continue;
      // Legenden-Swatch direkt neben seinem Label ist Absicht.
      if (a.cls === "bar" && b.cls === "text" || a.cls === "text" && b.cls === "bar") {
        const sw = a.cls === "bar" ? a : b;
        if (sw.y < (row1Top ?? 0) - 2) continue;
      }
      overlaps.push({ a: a.id, b: b.id, cls: `${a.cls}|${b.cls}` });
    }
  }
  const clipped = [];
  for (const it of elems) {
    if (panel && intersects(it, panel) && !contained(it, panel)) clipped.push({ id: it.id, edge: "panel" });
  }

  return {
    panelInnerRight,
    rhythm, anchor, legend, unit, nameGap,
    rowCount: proof?.rowCount ?? 0,
    sceneOverlaps: proof?.overlaps ?? null,
    overlaps, clipped,
  };
}

const results = [];
try {
  for (const v of VIEWS) {
    const context = await browser.newContext({
      viewport: { width: v.width, height: v.height },
      deviceScaleFactor: v.dpr,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${v.view}: ${String(e)}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${v.view}: ${m.text()}`); });
    const query = v.stress12 ? "?debug=1&seed=7&stress12" : "?debug=1&seed=7";
    await page.goto(`http://127.0.0.1:${server.port}/${query}`);
    // Kein Tastatur-Durchlauf noetig: gewartet wird nur auf den fertigen Boot
    // (Titel-Szene aktiv + Debug-API da), dann startet die Probe Results direkt.
    await page.waitForFunction(() => {
      const g = window.__game;
      return Boolean(g?.scene?.isActive?.("title")) && Boolean(window.__lf);
    }, { timeout: 30000 });
    await page.evaluate((result) => {
      const game = window.__game;
      game.scene.stop("ui");
      game.scene.stop("run");
      game.scene.start("results", result);
    }, RESULT);
    await page.waitForFunction(() => {
      const sc = window.__game.scene.getScene("results");
      return window.__game.scene.isActive("results") && typeof sc?.proof === "function"
        && window.__game.registry.get("lf-results-proof");
    }, { timeout: 8000 });
    await page.waitForTimeout(300);
    const pic = `${PIC_DIR}/m11-results-politur-${v.view}-${TAG}.png`;
    await page.screenshot({ path: pic });
    const { items, proof, renderer, logical, canvas } = await collect(page);
    const m = measure(items, proof);
    for (const it of items) {
      if (it.x < -0.5 || it.y < -0.5 || it.x + it.w > canvas.w + 0.5 || it.y + it.h > canvas.h + 0.5) {
        m.clipped.push({ id: `${classify(it)}:${it.text ?? it.key ?? "_"}`, edge: "canvas" });
      }
    }
    results.push({
      view: v.view, stress12: v.stress12, shot: pic, renderer, logical, canvas,
      ...m,
      textItems: items.filter((it) => it.kind === "pixeltext")
        .map((it) => ({ text: it.text, x: it.x, y: it.y, w: it.w, h: it.h })),
    });
    await context.close();
  }
} finally {
  await browser.close();
  server.stop();
}

const soft = results.filter((r) => !r.stress12);
// proof().overlaps ist je nach Szene eine Zahl oder eine Liste.
const sceneOverlapCount = (r) =>
  typeof r.sceneOverlaps === "number" ? r.sceneOverlaps : (r.sceneOverlaps?.length ?? -1);
const gates = {
  rhythm: soft.every((r) => Math.abs((r.rhythm.headerToTotal ?? -99) - TH.rhythmPx) <= TH.rhythmTol &&
    Math.abs((r.rhythm.totalToRow1 ?? -99) - TH.rhythmPx) <= TH.rhythmTol),
  anchor: results.every((r) => Math.abs(r.anchor.leftGap - r.anchor.rightGap) <= TH.anchorDiffMax &&
    Math.min(r.anchor.leftGap, r.anchor.rightGap) >= TH.anchorMin),
  legend: soft.every((r) => r.legend.draws === TH.legendDraws && r.legend.labels.length === TH.legendDraws),
  unit: soft.every((r) => r.unit.consistent && r.unit.endsWithM === TH.unitM),
  nameGap: soft.every((r) => (r.nameGap.gap ?? -1) >= TH.nameGapMin),
  overlaps: results.reduce((s, r) => s + r.overlaps.length, 0) === 0 &&
    results.every((r) => sceneOverlapCount(r) === 0),
  clipped: results.reduce((s, r) => s + r.clipped.length, 0) === 0,
  rows: soft.every((r) => r.rowCount === 12),
  errors: errors.length === 0,
  renderer: results.every((r) => r.renderer && !/swiftshader|software|llvmpipe/i.test(String(r.renderer))),
};
const pass = Object.values(gates).every(Boolean);
const out = {
  tag: TAG, generated: new Date().toISOString(), panelInnerRight: PANEL_INNER_RIGHT,
  thresholds: { ...TH, valueColumnW: VALUE_COL_W, rowsTop: ROWS_TOP, oy: OY },
  stats: RESULT, results, gates, errors, pass,
};
mkdirSync(JSON_PATH.slice(0, JSON_PATH.lastIndexOf("/")), { recursive: true });
writeFileSync(JSON_PATH, JSON.stringify(out, null, 2));
for (const r of results) {
  console.log(`${r.view} ${TAG}: rhythm ${r.rhythm.headerTop}/${r.rhythm.totalTop}/${r.rhythm.row1Top} (${r.rhythm.headerToTotal}/${r.rhythm.totalToRow1}) ` +
    `anchor L=${r.anchor.leftGap} R=${r.anchor.rightGap} legend=${r.legend.draws}[${r.legend.labels.join(",")}] ` +
    `unitK=${r.unit.endsWithK} unitM=${r.unit.endsWithM} name=${r.nameGap.name}(${r.nameGap.chars}) gap=${r.nameGap.gap} ` +
    `rows=${r.rowCount} overlaps=${r.overlaps.length}/${sceneOverlapCount(r)} clipped=${r.clipped.length} renderer=${r.renderer}`);
  for (const o of r.overlaps) console.log(`  OVERLAP ${o.a} <-> ${o.b} (${o.cls})`);
  for (const cl of r.clipped) console.log(`  CLIPPED ${cl.id} @${cl.edge}`);
}
console.log(`RESULT ${pass ? "PASS" : "FAIL"} ${JSON.stringify(gates)} errors=${errors.length} json=${JSON_PATH}`);
process.exit(0);

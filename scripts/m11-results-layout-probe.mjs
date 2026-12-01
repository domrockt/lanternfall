#!/usr/bin/env node
// m11-ui-results-layout (Karte #30260/K4): Ergebnis-Screen mit SYNTHETISCHEN,
// reproduzierbaren Stats headless rendern und die echten Bounding-Boxen messen.
//
// Anders als m10-results-followup.mjs (Debug-Flag ?stress12, das den echten
// Tabellenpfad umgeht) startet diese Probe die Results-Szene direkt mit einem
// festen RunResult: 12 Eintraege (6 Waffen + 6 Entwicklungen), langer Name
// SEELENLEUCHTFEUER, Gesamtschaden 3.700.000 ("3.7M").
//
//   node scripts/m11-results-layout-probe.mjs --tag before|after \
//        [--pics <dir>] [--json <pfad>]
//
// Belege: PNG je Aufloesung (640x360, 1280x720) + JSON mit Text-BBoxen,
// Umbruchstellen, Overlaps, Zeilenzahl, Renderer-String und JS-Fehlern.
// Kein FPS-Gate, kein flock: reine Geometrie-/Anzeige-Messung.
import { mkdirSync, writeFileSync } from "node:fs";
import { ensureBuild, startServer, loadPlaywright, startRun } from "./harness.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const TAG = String(argOf("tag", "before"));
const PIC_DIR = String(argOf("pics", `~/games/.evidence/m11-ui-results-layout/${TAG}`)).replace(/^~/, process.env.HOME ?? "~");
const JSON_PATH = String(argOf("json", `${PIC_DIR}/probe-${TAG}.json`)).replace(/^~/, process.env.HOME ?? "~");

// Zwei Abnahme-Aufloesungen. Logisch sind beide 640x360 (View-Fill bzw. @2).
const VIEWS = [
  { view: "640x360", width: 640, height: 360, dpr: 1 },
  { view: "1280x720", width: 1280, height: 720, dpr: 1 },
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

// Echte Bounding-Boxen aller sichtbaren Kinder (Struktur-Erkennung; im Bundle
// sind Klassennamen minified). Container-Skalierung (Titel x2) wird aufgeloest.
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
  if (it.kind === "rect" && it.w <= 90 && it.h <= 8) return "bar";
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

function analyse(items, proof) {
  const elems = items
    .map((it) => ({ ...it, cls: classify(it) }))
    .filter((it) => !["background", "panel", "other"].includes(it.cls))
    .map((it, i) => ({ ...it, id: `${it.cls}#${i}${it.text ? ":" + it.text.slice(0, 22) : ""}` }));
  const overlaps = [];
  for (let i = 0; i < elems.length; i++) {
    for (let j = i + 1; j < elems.length; j++) {
      const a = elems[i], b = elems[j];
      if (!intersects(a, b)) continue;
      // Balken-Fuellung auf Balken-Hintergrund ist Absicht.
      if (a.cls === "bar" && b.cls === "bar") continue;
      // Text in seinem eigenen Rahmen (Bestwert-Banner) ist Absicht.
      if ((a.cls === "box" && b.cls === "text" && contained(b, a)) ||
          (b.cls === "box" && a.cls === "text" && contained(a, b))) continue;
      overlaps.push({ a: a.id, b: b.id, cls: `${a.cls}|${b.cls}` });
    }
  }
  // Panel-Clip: alles, was das Panel schneidet, muss ganz darin liegen;
  // Knoepfe/Fusszeile liegen bewusst unter dem Panel (nicht im Panel).
  const panel = items.find((it) => classify(it) === "panel");
  const clipped = [];
  for (const it of elems) {
    if (panel && intersects(it, panel) && !contained(it, panel)) clipped.push({ id: it.id, edge: "panel" });
  }
  // Umbruchpruefung: jeder wortinterne Bruch braucht einen Trennstrich.
  const rows = (proof?.rows ?? []).map((row) => {
    const name = String(row.name).toUpperCase();
    const lines = row.lines ?? [];
    const rebuilt = lines.join("|").replace(/-\|/g, "").replace(/\|/g, " ");
    return {
      id: row.id, name, lines,
      charsetOk: rebuilt.replace(/\s+/g, " ") === name.replace(/\s+/g, " "),
      hyphenOk: lines.length <= 1 || lines.slice(0, -1).every((line) => line.endsWith("-")),
    };
  });
  return { elems: elems.length, overlaps, clipped, rows };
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
    await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=7`);
    await startRun(page);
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
    const pic = `${PIC_DIR}/m11-results-layout-${v.view}-${TAG}.png`;
    await page.screenshot({ path: pic });
    const { items, proof, renderer, logical, canvas } = await collect(page);
    const m = analyse(items, proof);
    // Canvas-Clip separat (Elemente, die aus dem Bild ragen).
    for (const it of items) {
      if (it.x < -0.5 || it.y < -0.5 || it.x + it.w > canvas.w + 0.5 || it.y + it.h > canvas.h + 0.5) {
        m.clipped.push({ id: `${classify(it)}:${it.text ?? it.key ?? "_"}`, edge: "canvas" });
      }
    }
    results.push({
      view: v.view, shot: pic, renderer, logical, canvas,
      elements: m.elems,
      overlapCount: m.overlaps.length,
      overlaps: m.overlaps,
      clippedCount: m.clipped.length,
      clipped: m.clipped,
      rowCount: proof?.rowCount ?? 0,
      sceneOverlaps: proof?.overlaps ?? null,
      totalDamage: proof?.totalDamage ?? null,
      rows: m.rows,
      textItems: items.filter((it) => it.kind === "pixeltext")
        .map((it) => ({ text: it.text, x: it.x, y: it.y, w: it.w, h: it.h })),
    });
    await context.close();
  }
} finally {
  await browser.close();
  server.stop();
}

const totalOverlaps = results.reduce((s, r) => s + r.overlapCount, 0);
const totalClipped = results.reduce((s, r) => s + r.clippedCount, 0);
const allRows = results.every((r) => r.rowCount === 12);
const wrapsOk = results.every((r) => r.rows.every((row) => row.charsetOk && row.hyphenOk));
const software = results.some((r) => /swiftshader|software|llvmpipe/i.test(String(r.renderer)));
const pass = results.length === VIEWS.length && totalOverlaps === 0 && totalClipped === 0 &&
  allRows && wrapsOk && errors.length === 0 && !software;
const out = {
  tag: TAG, generated: new Date().toISOString(), stats: RESULT,
  rendererOk: results.length > 0 && !software,
  results, totalOverlaps, totalClipped, allRows, wrapsOk, errors, pass,
};
mkdirSync(JSON_PATH.slice(0, JSON_PATH.lastIndexOf("/")), { recursive: true });
writeFileSync(JSON_PATH, JSON.stringify(out, null, 2));
for (const r of results) {
  console.log(`${r.view} ${TAG}: logical=${r.logical.w}x${r.logical.h} rows=${r.rowCount} overlaps=${r.overlapCount} clipped=${r.clippedCount} renderer=${r.renderer}`);
  for (const o of r.overlaps) console.log(`  OVERLAP ${o.a} <-> ${o.b} (${o.cls})`);
  for (const cl of r.clipped) console.log(`  CLIPPED ${cl.id} @${cl.edge}`);
  for (const row of r.rows.filter((x) => x.lines.length > 1)) {
    console.log(`  WRAP ${row.name}: ${row.lines.join(" / ")} hyphenOk=${row.hyphenOk}`);
  }
}
console.log(`RESULT ${pass ? "PASS" : "FAIL"} overlaps=${totalOverlaps} clipped=${totalClipped} rows12=${allRows} wrapsOk=${wrapsOk} errors=${errors.length} software=${software} json=${JSON_PATH}`);
process.exit(pass ? 0 : 1);

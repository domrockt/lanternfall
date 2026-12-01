#!/usr/bin/env node
// m11-ui-results-kontrast K1/K5: Lesbarkeit des Ergebnis-Screens als ZAHLEN.
//
//   node scripts/m11-ui-results-kontrast-probe.mjs --tag before|nachher
//
// Gemessen wird OFFLINE aus den eingesetzten Palette-Tinten/Alpha-Werten
// (kein Pixelraten): WCAG-Kontrast der Fusszeile, der Spaltentrennlinie und
// des Balken-Tracks gegen die Panel-Flaeche, plus Balkenfuellung gegen die
// Track-Flaeche. Die Tinten kommen aus `proof().contrast` (Szene:
// src/logic/results.ts RESULTS_INK); die Probe rechnet dieselben Verhaeltnisse
// mit EIGENER WCAG-Implementierung nach (zwei Quellen, Abweichung <= 0,02).
//
// Zusaetzlich: echter Screen bei 640x360 und 1280x720 (Seed 7, Synthetik),
// Banner-Breite vs. 164-px-Box (A1/26-Zeichen-Vertrag), JS-Fehler, Renderer.
//
// GATES — VOR der Messung festgeschrieben, verbindlich:
//   surface = 3.0   Fusszeile, Spaltentrennlinie und sichtbare Track-Kante
//                   muessen >= 3:1 gegen die Panel-Flaeche haben
//   fill    = 4.5   Balkenfuellung (lantern UND paleMist) >= 4,5:1 gegen Track
//   Doku: docs/lanes/m11-ui-results-kontrast.md, Abschnitt "Gates".
// Kein FPS-Gate, kein flock: reine Geometrie-/Farb-Messung.
import { mkdirSync, writeFileSync } from "node:fs";
import { ensureBuild, startServer, loadPlaywright } from "./harness.mjs";

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const TAG = String(argOf("tag", "before"));
const ROOT = `${process.env.HOME ?? "~"}/games/.evidence/m11-ui-results-kontrast`;
const PIC_DIR = String(argOf("pics", `${ROOT}/${TAG}`));
const JSON_PATH = String(argOf("json", `${ROOT}/probe-${TAG}.json`));

const TH = { surface: 3.0, fill: 4.5 };
const BANNER_MAX_CHARS = 26;
const BANNER_BOX_W = 164;
const CHAR_W = 6; // GLYPH_ADVANCE (5-px-Glyphe + 1 px Luft)

const VIEWS = [
  { view: "640x360", width: 640, height: 360 },
  { view: "1280x720", width: 1280, height: 720 },
];

// Synthetische Stats (identisch zur politur-Probe): 6 Basen + 6 Entwicklungen,
// Summe 3.700.000, laengster Name SEELENLEUCHTFEUER.
const DAMAGE = {
  ember: 400000, flail: 320000, frost: 250000, thorn: 210000, storm: 170000, lantern: 70000,
  phoenix: 600000, wrath_pendulum: 460000, eternal_winter: 380000,
  thorn_storm: 340000, thunder_seal: 290000, soul_beacon: 210000,
};
const RESULT = {
  reason: "dawn", elapsed: 1830, kills: 3603, level: 34,
  character: "mira", damageByWeapon: DAMAGE, god: false, seed: 7, debug: true,
};

// --- unabhaengige WCAG-Implementierung der Probe (nicht der Produkt-Code) ---
const srgb = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const lum = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
const ratio = (a, b) => {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const rgbOf = (hex) => {
  if (typeof hex === "number") return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const h = String(hex).replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const over = (top, alpha, bottom) => top.map((c, i) => c * alpha + bottom[i] * (1 - alpha));
const r2 = (v) => Math.round(v * 100) / 100;

/** Rechnet den Report der Szene mit eigener Mathematik nach. */
function recompute(spec) {
  const panel = over(rgbOf(spec.panel), spec.panelAlpha, rgbOf(spec.backdrop));
  const track = over(rgbOf(spec.trackSurface), spec.trackSurfaceAlpha, panel);
  const footer = over(rgbOf(spec.footer), spec.footerAlpha, panel);
  const divider = over(rgbOf(spec.divider), spec.dividerAlpha, panel);
  const fill = (hex) => over(rgbOf(hex), spec.fillAlpha, track);
  return {
    footerOnPanel: r2(ratio(footer, panel)),
    footerOnBackdrop: r2(ratio(footer, rgbOf(spec.backdrop))),
    dividerOnPanel: r2(ratio(divider, panel)),
    trackOnPanel: r2(ratio(track, panel)),
    trackRimOnPanel: spec.trackRim ? r2(ratio(rgbOf(spec.trackRim), panel)) : null,
    fillBasisOnTrack: r2(ratio(fill(spec.fillBasis), track)),
    fillEvolutionOnTrack: r2(ratio(fill(spec.fillEvolution), track)),
  };
}

function gateOf(ratios) {
  const trackInk = ratios.trackRimOnPanel ?? ratios.trackOnPanel;
  return {
    footer: Math.min(ratios.footerOnPanel, ratios.footerOnBackdrop) >= TH.surface,
    divider: ratios.dividerOnPanel >= TH.surface,
    track: trackInk >= TH.surface,
    fill: Math.min(ratios.fillBasisOnTrack, ratios.fillEvolutionOnTrack) >= TH.fill,
  };
}

ensureBuild();
mkdirSync(PIC_DIR, { recursive: true });
const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch({
  args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding", "--autoplay-policy=no-user-gesture-required"],
});
const errors = [];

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
      // PixelText: Farbe steht im Glyph-Texture-Key "glyph_<index>_<code>".
      let tint = null;
      if (o.list && o.glyphs?.length) {
        const key = String(o.glyphs.find((g) => g.texture?.key && !/_32$/.test(g.texture.key))?.texture?.key ?? "");
        const m = key.match(/glyph_(\d+)_/);
        if (m) tint = Number(m[1]);
      }
      items.push({
        kind: o.list ? (typeof o.valueText === "string" ? "pixeltext" : "container")
          : (o.geom !== undefined || o.fillColor !== undefined ? "rect" : "image"),
        depth: o.depth ?? 0,
        text: o.list && typeof o.valueText === "string" ? o.valueText : undefined,
        tint,
        key: o.texture?.key ?? undefined,
        fill: o.fillColor ?? undefined,
        fillAlpha: o.fillAlpha,
        stroke: o.strokeColor ?? undefined,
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
    const camBg = sc.cameras?.main?.backgroundColor;
    return {
      items, proof, renderer,
      cameraBg: typeof camBg === "number" ? camBg : (camBg?.color ?? null),
      canvas: { w: sc.scale.width, h: sc.scale.height },
    };
  });
}

/** Banner-Geometrie aus Objektbounds (A1: laeuft der Text aus der 164-px-Box?). */
function measureBanner(items, proof) {
  const texts = items.filter((it) => it.kind === "pixeltext");
  const text = texts.find((t) => /^(NEUER BESTWERT|BESTWERTE BLEIBEN)/.test(String(t.text)));
  const box = items.find((it) => it.kind === "rect" && Math.round(it.h) === 17 &&
    Math.round(it.w) >= 160 && Math.round(it.w) <= 168);
  if (!text || !box) return { found: false, text: proof?.banner ?? null };
  const airLeft = Math.round((text.x - box.x) * 10) / 10;
  const airRight = Math.round((box.x + box.w - (text.x + text.w)) * 10) / 10;
  return {
    found: true,
    text: text.text,
    chars: String(text.text).length,
    maxChars: BANNER_MAX_CHARS,
    textW: Math.round(text.w),
    expectedTextW: String(text.text).length * CHAR_W - 1,
    box: { x: box.x, y: box.y, w: box.w, h: box.h },
    airLeft,
    airRight,
    overflowsBox: airLeft < 0 || airRight < 0,
    usesFullContract: String(text.text).length >= BANNER_MAX_CHARS - 3,
  };
}

const results = [];
try {
  for (const v of VIEWS) {
    const context = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${v.view}: ${String(e)}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${v.view}: ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=7`);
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
      return window.__game.scene.isActive("results") && typeof sc?.proof === "function" &&
        window.__game.registry.get("lf-results-proof");
    }, { timeout: 8000 });
    await page.waitForTimeout(300);
    const pic = `${PIC_DIR}/m11-results-kontrast-${v.view}-${TAG}.png`;
    await page.screenshot({ path: pic });
    const { items, proof, renderer, cameraBg, canvas } = await collect(page);
    const contrast = proof?.contrast ?? null;
    const recomputed = contrast ? recompute(contrast.spec) : null;
    const deltas = contrast && recomputed
      ? Object.fromEntries(Object.keys(recomputed).map((k) =>
        [k, recomputed[k] == null ? null : r2(Math.abs(recomputed[k] - contrast.ratios[k]))]))
      : null;
    const maxDelta = deltas
      ? Math.max(...Object.values(deltas).filter((d) => d != null))
      : null;
    const banner = measureBanner(items, proof);
    const rimHex = proof?.contrast?.spec?.trackRim ?? null;
    const rimInt = rimHex ? parseInt(String(rimHex).replace("#", ""), 16) : null;
    const rimRects = rimInt == null ? [] : items.filter((it) => it.kind === "rect" &&
      it.fill === rimInt && (Math.round(it.h) === 1 || Math.round(it.w) === 1));
    const barTracks = items.filter((it) => it.kind === "rect" && Math.round(it.h) === 5);
    results.push({
      view: v.view, shot: pic, renderer, cameraBg, canvas,
      contrast, recomputed, deltas, maxDelta,
      gates: recomputed ? gateOf(recomputed) : null,
      gatesProduct: contrast?.gates ?? null,
      banner,
      rimDraws: rimRects.length,
      barTrackDraws: barTracks.length,
      textItems: items.filter((it) => it.kind === "pixeltext")
        .map((it) => ({ text: it.text, tint: it.tint, x: it.x, y: it.y, w: it.w, h: it.h })),
    });
    await context.close();
  }
} finally {
  await browser.close();
  server.stop();
}

const gateKeys = ["footer", "divider", "track", "fill"];
const colorIdOf = (hex) => {
  if (!hex) return null;
  const PAL = {
    "0x06070c": "ink", "0x0a0e16": "nightDeep", "0x101724": "night", "0x17202e": "nightMid",
    "0x1e2a3a": "nightSlate", "0x2a3547": "blueGrey", "0x3a4a5c": "fogBlue", "0x4e5f6e": "fog",
    "0x6b7c86": "mist", "0x8fa0a6": "paleMist", "0xb8c4c2": "bone", "0xd9ddcd": "boneLight",
    "0xf2edd8": "candleWhite", "0xfff8e6": "lanternWhite", "0x2b1410": "emberShadow",
    "0x4d2214": "emberDark", "0x7a331a": "emberBrown", "0xa84a21": "emberOrange",
    "0xcf6b26": "flame", "0xef9130": "flameBright", "0xffb84d": "amber", "0xffd77a": "lantern",
    "0xffeeb0": "glow", "0x3d1220": "bloodNight", "0x7a1f2e": "blood", "0xb8303f": "crimson",
    "0xe4574d": "hotRed", "0xff8a6b": "fleshWarm", "0x16261e": "mossNight",
    "0x22382a": "mossDark", "0x3d5a38": "marsh", "0x6f9b58": "marshLight",
  };
  return PAL[`0x${String(hex).replace("#", "")}`] ?? hex;
};
const gates = {
  footer: results.every((r) => r.gates?.footer === true),
  divider: results.every((r) => r.gates?.divider === true),
  track: results.every((r) => r.gates?.track === true),
  fill: results.every((r) => r.gates?.fill === true),
  // Zwei unabhaengige Quellen: Szene-Report == Probe-Nachrechnung.
  twoSources: results.every((r) => r.maxDelta != null && r.maxDelta <= 0.02),
  productGatesAgree: results.every((r) => r.gatesProduct &&
    gateKeys.every((k) => r.gatesProduct[k] === r.gates[k])),
  bannerFound: results.every((r) => r.banner.found),
  bannerFits: results.every((r) => r.banner.found && r.banner.overflowsBox === false &&
    r.banner.textW <= BANNER_BOX_W),
  bannerWithinContract: results.every((r) => r.banner.found && r.banner.chars <= BANNER_MAX_CHARS),
  // Ist eine Track-Kante konfiguriert, muss sie auch gezeichnet sein (12 Zeilen
  // x mind. 1 Kante) — sonst misst der Report eine Tinte, die nicht im Bild ist.
  trackRimDrawn: results.every((r) => (r.contrast?.spec?.trackRim == null) || r.rimDraws >= 12),
  errors: errors.length === 0,
  renderer: results.every((r) => r.renderer && !/swiftshader|software|llvmpipe/i.test(String(r.renderer))),
};
const pass = Object.values(gates).every(Boolean);
const out = {
  tag: TAG, generated: new Date().toISOString(),
  thresholds: { ...TH, bannerMaxChars: BANNER_MAX_CHARS, bannerBoxW: BANNER_BOX_W, charAdvance: CHAR_W },
  stats: RESULT, results, gates, errors, pass,
};
mkdirSync(JSON_PATH.slice(0, JSON_PATH.lastIndexOf("/")), { recursive: true });
writeFileSync(JSON_PATH, JSON.stringify(out, null, 2));
for (const r of results) {
  const c = r.recomputed ?? {};
  const s = r.contrast?.spec ?? {};
  console.log(`${r.view} ${TAG}: footer ${s.footer ? colorIdOf(s.footer) : "?"} ` +
    `p ${c.footerOnPanel} bg ${c.footerOnBackdrop} | divider ${s.divider ? colorIdOf(s.divider) : "?"} ${c.dividerOnPanel} ` +
    `| track ${s.trackSurface ? colorIdOf(s.trackSurface) : "?"} ${c.trackOnPanel} rim ${s.trackRim ? colorIdOf(s.trackRim) : "-"} ${c.trackRimOnPanel} ` +
    `| fill ${c.fillBasisOnTrack}/${c.fillEvolutionOnTrack} ` +
    `| banner "${r.banner.text}" ${r.banner.chars}/${BANNER_MAX_CHARS} ${r.banner.textW}px/${BANNER_BOX_W}px air ${r.banner.airLeft}/${r.banner.airRight} ` +
    `| rimDraws ${r.rimDraws} | delta ${r.maxDelta} | renderer ${r.renderer}`);
}
console.log(`RESULT ${pass ? "PASS" : "FAIL"} ${JSON.stringify(gates)} errors=${errors.length} json=${JSON_PATH}`);
process.exit(0);

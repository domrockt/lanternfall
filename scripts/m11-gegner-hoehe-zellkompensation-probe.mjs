#!/usr/bin/env node
/**
 * m11-gegner-hoehe-zellkompensation-probe.mjs
 * Lane m11-render3d-gegner-hoehe-zellkompensation (K0 VERIFY-FIRST).
 *
 * ZWECK (Werkzeug, kein Deliverable): pruefen, ob die 21 Forge-Gegnertypen
 * nach dem Zellframing-Fix (rest-a/rest-b) im Groessen-Band liegen.
 *
 * Zwei unabhaengige Quellen, EINE Tabelle:
 *  1) ZELLINHALT — liest NUR `public/v2/enemies/<typ>/atlas.png` (396²/4x4/96),
 *     Alpha-BBox-Hoehe je Zelle mit zwei Schwellen:
 *       th 8   = Bake-/Kontakt-Schwelle (Inventar-Messung)
 *       th 127 = Shader-Alpha-Test (BILLBOARD_ALPHA_TEST_BYTE) — DAS ist die
 *                gezeichnete Silhouette, mit der die Kompensation rechnet.
 *     Kein Rebake, kein Schreiben in public/v2.
 *  2) GERENDERTE BILD-HOEHE — liest das Masken-Probe-JSON der bestehenden
 *     `scripts/m11-gegner-klassenband-probe.mjs` (silPct = Silhouetten-BBox in
 *     % der Buffer-Hoehe, gepinnte Instanz bei REF-Distanz 25 m, echte
 *     game-Kamera). Wird nicht neu gemessen (K0 ist read-only Werkzeug).
 *
 * Band (VOR der Messung fixiert, ACCEPTANCE 2026-11-29 12:15Z):
 *   6–8 % Bildhoehe bei 1,1 m, proportional ×heightM/1,1, ±0,3 pp.
 *
 * Aufruf:
 *   node scripts/m11-gegner-hoehe-zellkompensation-probe.mjs \
 *     [--render <klassenband-json>] [--out <json>] [--md <md>]
 *
 * Exit 0 = alle 21 Typen im Band; Exit 2 = mindestens ein Typ ausserhalb.
 * Kein FPS/Zeit-Anteil -> kein flock.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { decodePng, alphaBbox } from "./m11-wisp-zellbleed-import.mjs";

const LANE = "m11-render3d-gegner-hoehe-zellkompensation";
const EVIDENCE = join(homedir(), "games/.evidence", LANE);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const OUT = resolve(arg("out", join(EVIDENCE, "zellinhalt-vorher.json")));
const RENDER = resolve(arg("render", join(EVIDENCE, "probe-vorher.json")));
const MD = resolve(arg("md", join(EVIDENCE, "zellinhalt-vorher.md")));

const CELL = 96;
const COLS = 4;
const ROWS = 4;
const ATLAS_PX = 384;
/** Fixierte Bandgrenze (nicht nachtraeglich aendern). */
const BAND = { pctAt11Lo: 6, pctAt11Hi: 8, tolerancePp: 0.3, refDistM: 25 };

/**
 * Die 21 Forge-Sheet-Typen (16 Humanoid + 5 Forge-Bodenklassen; wisp ist
 * `hover` und wird separat gefuehrt, zaehlt nicht zur 21er-Normalklasse).
 * heightM = SSOT `SHEET_CLASSES` in src/render3d/billboards.ts (hier als
 * Mess-Pin kopiert, damit die Probe ohne Browser laeuft).
 */
const TYPES = [
  { id: "ghoul", heightM: 1.1 },
  { id: "cultist", heightM: 1.1 },
  { id: "knight", heightM: 1.25 },
  { id: "imp", heightM: 0.85 },
  { id: "skeleton", heightM: 1.1 },
  { id: "bogzombie", heightM: 1.05 },
  { id: "witchling", heightM: 0.9 },
  { id: "scarecrow", heightM: 1.3 },
  { id: "banshee", heightM: 1.2 },
  { id: "golem", heightM: 1.6 },
  { id: "harpy", heightM: 1.1 },
  { id: "lich", heightM: 1.4 },
  { id: "wraith", heightM: 1.2 },
  { id: "gargoyle", heightM: 1.3 },
  { id: "abom", heightM: 1.5 },
  { id: "voidcaller", heightM: 1.35 },
  { id: "bat", heightM: 1.0 },
  { id: "bog_rat", heightM: 0.72 },
  { id: "crow", heightM: 0.85 },
  { id: "reaper_bat", heightM: 1.15 },
  { id: "spider", heightM: 0.59 },
];
/** Flieger, nicht Teil der 21er-Normalklasse (Band separat pruefen). */
const HOVER_TYPES = [{ id: "wisp", heightM: 0.95, hover: true }];

function bandFor(heightM) {
  const lo = BAND.pctAt11Lo * (heightM / 1.1) - BAND.tolerancePp;
  const hi = BAND.pctAt11Hi * (heightM / 1.1) + BAND.tolerancePp;
  const mid = 7 * (heightM / 1.1);
  return { lo: Number(lo.toFixed(2)), hi: Number(hi.toFixed(2)), mid: Number(mid.toFixed(2)) };
}

function median(xs) {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Alpha-BBox je Zelle eines 384²/4x4-Atlasses; Rueckgabe in px/96er-Zelle. */
function measureAtlas(path, th) {
  const img = decodePng(readFileSync(path));
  if (img.width !== ATLAS_PX || img.height !== ATLAS_PX) {
    throw new Error(`${path}: ${img.width}x${img.height}, erwartet ${ATLAS_PX}x${ATLAS_PX}`);
  }
  const heights = [];
  const pads = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const b = alphaBbox(img.rgba, img.width, col * CELL, row * CELL, CELL, th);
      if (!b) continue;
      heights.push(b.maxy - b.miny + 1);
      pads.push(CELL - (b.maxy + 1));
    }
  }
  const maxH = heights.length ? Math.max(...heights) : 0;
  const minH = heights.length ? Math.min(...heights) : 0;
  const medH = median(heights);
  // Bodenrand der hoechsten Zelle (Huelle, wie computeContentFill).
  let padFrac = 0;
  if (maxH > 0) {
    const i = heights.indexOf(maxH);
    padFrac = pads[i] / CELL;
  }
  return {
    width: img.width,
    height: img.height,
    cellsWithContent: heights.length,
    maxContentHpx: maxH,
    minContentHpx: minH,
    medianContentHpx: Number(medH.toFixed(1)),
    maxFill: Number((maxH / CELL).toFixed(4)),
    minFill: Number((minH / CELL).toFixed(4)),
    medianFill: Number((medH / CELL).toFixed(4)),
    bottomPadFracMaxCell: Number(padFrac.toFixed(4)),
  };
}

/**
 * In-Game-Beleg (echter Renderpfad, mock-Quelle + Instance-Override wie
 * scripts/m11-enemy-zellframing-rest-b.mjs --ingame): beleuchteter Frame mit
 * 8 der im Bedarf genannten Typen, Closeup-Kamera, Sim-Zeit eingefroren.
 * Gate: Renderer != SwiftShader/Software, 0 JS-Fehler, >= 6 Typen im Frustum.
 */
const INGAME_ROWS = [
  { depth: 1.15, lat: [-1.85, -0.62, 0.62, 1.85], ids: ["spider", "bog_rat", "crow", "witchling"] },
  { depth: 2.55, lat: [-1.75, -0.58, 0.58, 1.75], ids: ["knight", "harpy", "voidcaller", "abom"] },
];

async function runIngame() {
  const { spawn } = await import("node:child_process");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const outPath = resolve(arg("out", join(EVIDENCE, "ingame.json")));
  const shotPath = resolve(arg("shot", "shots/abnahme/m11-gegner-hoehe-zellkompensation-ingame.png"));
  const port = 6900 + Math.floor(Math.random() * 80);
  const renderJson = existsSync(RENDER) ? JSON.parse(readFileSync(RENDER, "utf8")) : null;
  const typeByClass = {};
  for (const [id, v] of Object.entries(renderJson?.classes ?? {})) typeByClass[id] = v.type;
  const list = INGAME_ROWS.flatMap((r) => r.ids).map((id) => ({ id, type: typeByClass[id] }));
  const missing = list.filter((t) => t.type === undefined).map((t) => t.id);
  if (missing.length) throw new Error(`Sim-Typ unbekannt: ${missing.join(",")}`);

  const result = {
    script: "scripts/m11-gegner-hoehe-zellkompensation-probe.mjs",
    lane: LANE,
    mode: "ingame",
    at: new Date().toISOString(),
    entry: "src/render3d/index.html?mock=1&res=host (Instance-Override, Zeit-Freeze, closeup)",
    rendererString: null,
    rendererValid: false,
    types: list.map((t) => t.id),
    placements: [],
    visibleTypes: [],
    jsErrors: [],
    shot: shotPath,
    pass: false,
  };
  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
    { cwd: process.cwd(), stdio: ["ignore", "ignore", "inherit"] },
  );
  const base = `http://127.0.0.1:${port}`;
  let browser = null;
  try {
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${base}/src/render3d/index.html`)).ok) break;
      } catch { /* noch nicht bereit */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    const { chromium } = require("playwright");
    browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-background-timer-throttling"] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource|Atlas|Sheet|nicht ladbar/i.test(m.text())) return;
      result.jsErrors.push(`console: ${m.text()}`);
    });
    await page.goto(`${base}/src/render3d/index.html?mock=1&res=host`, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(
      () => window.__lf3d?.rendererString && window.__lf3dBillboardAtlas?.sheetsReady === true,
      null,
      { timeout: 60000 },
    );
    const settle = (f) => page.evaluate((n) => new Promise((res) => {
      let i = 0;
      const tick = () => (++i < n ? requestAnimationFrame(tick) : res(i));
      requestAnimationFrame(tick);
    }), f);
    await settle(30);
    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

    await page.evaluate(() => {
      if (!window.__lfProbeRealRaf) window.__lfProbeRealRaf = window.requestAnimationFrame.bind(window);
      const realRaf = window.__lfProbeRealRaf;
      const T = 100000.0;
      window.requestAnimationFrame = (cb) => realRaf(() => cb(T));
    });
    await settle(3);
    for (let i = 0; i < 40; i++) {
      const open = await page.evaluate(() => window.__lf3d.levelup?.open?.() ?? false);
      if (!open) break;
      await page.evaluate(() => window.__lf3d.levelup.pick(0));
      await settle(6);
    }
    await page.evaluate(() => {
      const p = window.__lf3d.sight.player();
      window.__lf3d.setResolution(1280, 720);
      window.__lf3d.sight.setCamera("closeup");
      window.__lf3d.sight.setPose(p.x, p.z);
      try { window.__lf3d.sight.setHideHero?.(true); } catch { /* optional */ }
    });
    await settle(4);
    const placements = await page.evaluate(({ rows, list }) => {
      const T = window.__lf3dBillboardAtlasDebug.THREE;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      const fwd = new T.Vector3();
      cam.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      const right = new T.Vector3(-fwd.z, 0, fwd.x);
      const p = window.__lf3d.sight.player();
      const byId = Object.fromEntries(list.map((t) => [t.id, t]));
      const out = [];
      for (const row of rows) {
        row.ids.forEach((id, i) => {
          const dx = fwd.x * row.depth + right.x * row.lat[i];
          const dz = fwd.z * row.depth + right.z * row.lat[i];
          out.push({ x: +(p.x + dx).toFixed(3), z: +(p.z + dz).toFixed(3), type: byId[id].type, id, facing: 0, frame: 1 });
        });
      }
      window.__lf3dBillboards.setInstanceOverride(out);
      return { pose: p, list: out };
    }, { rows: INGAME_ROWS, list });
    result.placements = placements.list;
    await settle(8);
    result.visibleTypes = await page.evaluate((lst) => {
      const T = window.__lf3dBillboardAtlasDebug.THREE;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      if (!cam) return [];
      const v = new T.Vector3();
      const seen = new Set();
      for (const p of lst) {
        v.set(p.x, 1.0, p.z).project(cam);
        if (v.z <= 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) seen.add(p.id);
      }
      return [...seen];
    }, placements.list);
    mkdirSync(dirname(shotPath), { recursive: true });
    await page.screenshot({ path: shotPath });
  } catch (e) {
    result.jsErrors.push(`fatal: ${e}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    vite.kill();
  }
  result.pass = result.rendererValid && result.visibleTypes.length >= 6 && result.jsErrors.length === 0;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(result, null, 1) + "\n");
  console.log(
    `[gegner-hoehe] ingame: Renderer ${result.rendererString} | sichtbar ${result.visibleTypes.length}/${list.length} | JS-Fehler ${result.jsErrors.length} | ${result.pass ? "PASS" : "FAIL"} | ${shotPath}`,
  );
  if (!result.pass) process.exitCode = 2;
}

function main() {
  const render = existsSync(RENDER) ? JSON.parse(readFileSync(RENDER, "utf8")) : null;
  const result = {
    script: "scripts/m11-gegner-hoehe-zellkompensation-probe.mjs",
    lane: LANE,
    at: new Date().toISOString(),
    method: {
      cell: "Alpha-BBox-Hoehe je 96er-Zelle aus public/v2/enemies/<typ>/atlas.png (nur gelesen)",
      thresholds: { bakeAndContact: 8, shaderAlphaTest: 127 },
      rendered: render
        ? `Masken-Silhouette aus ${RENDER} (REF ${BAND.refDistM} m, game-Kamera)`
        : "FEHLT (--render nicht gefunden) — Ist-Bildhoehe ungemessen",
    },
    band: BAND,
    rendererString: render?.rendererString ?? null,
    rendererValid: render?.rendererValid ?? false,
    errors: render?.errors ?? [],
    types: [],
    summary: null,
  };

  const check = (t) => {
    const atlasPath = join(process.cwd(), "public/v2/enemies", t.id, "atlas.png");
    if (!existsSync(atlasPath)) throw new Error(`Atlas fehlt: ${atlasPath}`);
    const a8 = measureAtlas(atlasPath, 8);
    const a127 = measureAtlas(atlasPath, 127);
    const r = render?.classes?.[t.id] ?? null;
    const band = bandFor(t.heightM);
    const silPct = r?.silPct ?? null;
    const inBand = silPct === null ? false : silPct >= band.lo && silPct <= band.hi;
    const deltaPp = silPct === null ? null : Number((silPct - band.mid).toFixed(2));
    return {
      id: t.id,
      heightM: t.heightM,
      hover: t.hover === true,
      atlas: a127,
      atlasContactAlpha: a8,
      // Wert, den billboards.ts::computeContentFill auf dem Bake-Atlas misst
      // (Alpha-Schwelle 127) — muss zur atlas.png-Messung passen.
      bakeFillHook: r?.hookFill ?? null,
      quadHeightHookM: r?.hookHeight ?? null,
      rendered: r
        ? {
            silPct,
            silMinPct: r.silMinPct,
            silPx: r.silPx,
            quadPct: r.quadPct,
            feetOffPx: r.feetOffPx,
            source: r.source,
          }
        : null,
      bandPct: [band.lo, band.hi],
      bandMidPct: band.mid,
      deltaFromMidPp: deltaPp,
      inBand,
    };
  };

  for (const t of TYPES) result.types.push(check(t));
  const hover = HOVER_TYPES.map(check);

  const fails = result.types.filter((t) => !t.inBand).map((t) => t.id);
  const deltas = result.types.map((t) => Math.abs(t.deltaFromMidPp ?? 99));
  result.summary = {
    classes: result.types.length,
    inBand: result.types.filter((t) => t.inBand).length,
    fails,
    maxAbsDeltaFromMidPp: Number(Math.max(...deltas).toFixed(2)),
    meanAbsDeltaFromMidPp: Number((deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(2)),
    maxAbsBakeVsAtlasFill: Number(
      Math.max(
        ...result.types.map((t) =>
          t.bakeFillHook === null ? 0 : Math.abs(t.bakeFillHook - t.atlas.maxFill),
        ),
      ).toFixed(4),
    ),
    hover: hover.map((h) => ({ id: h.id, silPct: h.rendered?.silPct, bandPct: h.bandPct, inBand: h.inBand })),
    errors: result.errors.length,
    pass: fails.length === 0 && result.errors.length === 0 && result.rendererValid,
  };

  // Markdown-Tabelle (Doku-Baustein, 3 Nachkommastellen wo noetig).
  const f = (v, d = 2) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
  const lines = [
    "| Typ | heightM | InhaltsH/ZellPx (th127) | Fuell (max/med) | Bake-Fill (127) | Ist-Bildhoehe | Soll-Band | dMid | im Band |",
    "|---|---|---|---|---|---|---|---|---|",
    ...result.types.map(
      (t) =>
        `| ${t.id} | ${f(t.heightM)} | ${t.atlas.maxContentHpx}/96 | ${f(t.atlas.maxFill, 3)}/${f(t.atlas.medianFill, 3)} | ${f(t.bakeFillHook, 3)} | ${f(t.rendered?.silPct)} % | ${f(t.bandPct[0])}–${f(t.bandPct[1])} % | ${t.deltaFromMidPp === null ? "—" : (t.deltaFromMidPp >= 0 ? "+" : "") + f(t.deltaFromMidPp)} | ${t.inBand ? "ja" : "NEIN"} |`,
    ),
    "",
    `Summe: **${result.summary.inBand}/${result.summary.classes} im Band**, max |dMid| = ${f(result.summary.maxAbsDeltaFromMidPp)} pp, Mittel ${f(result.summary.meanAbsDeltaFromMidPp)} pp, max |Bake-Fill − Atlas-Fill| = ${f(result.summary.maxAbsBakeVsAtlasFill, 3)}, Renderer: \`${result.rendererString}\` (${result.rendererValid ? "gueltig" : "UNGÜLTIG"}), JS-Fehler: ${result.summary.errors}.`,
    "",
    `Hover-Typ (nicht in der 21er-Normalklasse): ${hover.map((h) => `${h.id} ${f(h.rendered?.silPct)} % (Band ${f(h.bandPct[0])}–${f(h.bandPct[1])} %, ${h.inBand ? "im Band" : "ausserhalb"})`).join(", ")}.`,
  ];

  mkdirSync(dirname(OUT), { recursive: true });
  mkdirSync(dirname(MD), { recursive: true });
  writeFileSync(OUT, JSON.stringify(result, null, 1) + "\n");
  writeFileSync(MD, lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  console.log(`JSON: ${OUT}`);
  console.log(`MD:   ${MD}`);
  if (!result.summary.pass) process.exitCode = 2;
}

if (process.argv.includes("--ingame")) {
  await runIngame();
} else {
  main();
}

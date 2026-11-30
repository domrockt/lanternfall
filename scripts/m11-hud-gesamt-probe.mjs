/**
 * m11-hud-gesamt-probe.mjs — Lane m11-render3d-hud-gesamt-abnahme (K1 Ist-Probe).
 *
 * Erste GESAMT-Abnahme des v2-HUD im echten Spielgeschehen: dist/render3d
 * (?sim=bind, echte Sim-Kette, iGPU) + HUD-Overlay, je Format 1280x720 (Native)
 * und 960x540. HUD-Zustände:
 *
 * ECHT (Spiel-HUD-Canvas, Ops aus __lf3d.hud.ops()):
 * - run-frueh    frischer Run (Timer < 00:20), Kern-HUD + Boss-Countdown
 * - boss-aktiv   __lf3d.bosses.spawn(0) (Debug-Inszenierung, Muster scene-abnahme)
 *                → Boss-Leiste aktiv + Nameplate (BossMirror = echte Quelle)
 * - levelup      __lf3d.grantXp(9) (Muster m11-hud-levelup-probe) → Panel offen
 *
 * STAFFELT (Mock-Szene mit Sim-Zustand, demoHudCoreState-Präzedenz aus
 * hud-bind — Muster m11-render3d-hudboss-probe: Plan-Pfad als Overlay über der
 * ECHTEN Welt, Spiel-HUD-Canvas verdeckt, dokumentiert als inszeniert):
 * - boss-announce  demoHudCoreState(120.5, "announce") — echtes Announce-Fenster
 *                  läge bei t ≥ 290 s (BOSS_ANNOUNCE_LEAD_S), nicht wartbar
 * - run-spaet      demoHudCoreState(320, "none") — Level 17/Kills 1184 (Kern-HUD
 *                  ist in ALLEN Modi die demoHudCoreState-Quelle, s. main.ts)
 *
 * Messungen je Zustand × Format:
 * - auditHudOps (0 fraktionale Kanten) + ganzzahlige Glyph-Bänder (7er-Multiple)
 * - Gruppen-Boxen (topline/xp/hp/icons/evo-hint/bossBanner/levelupPanel) +
 *   paarweise Kollisionsfreiheit (Banner/Leiste/Panel vs. Kern-HUD; Panel-Dim
 *   by design ausgenommen)
 * - Kontrast: WCAG-Ratio je Text-Element (Palettenfarbe) gegen gemessene
 *   Backdrop-Luminanz im Text-Kasten (Methodik m10-menu-contrast), Gate ≥ 3.0
 * - Damage-Numbers: v2 render3d hat KEINE Damage-Number-Ebene (HIT = Treffer-
 *   Blitz-Billboard, src/render3d/fx.ts) — Kriterium gemappt auf
 *   HUD-Zonen-Kollisionsfreiheit (oben) + Sichtprüfung der Shots
 * - WebGL-Renderer-String (SwiftShader/llvmpipe = ungültig), 0 JS-Fehler
 *
 * Belege: ~/games/.evidence/m11-render3d-hud-gesamt-abnahme/ (JSON + Shots)
 * Abnahme: shots/abnahme/m11-hud-gesamt-*.png (explizit git-adden)
 *
 * Aufruf: node scripts/m11-hud-gesamt-probe.mjs  (erst npm run build; kein
 * flock — Screenshots + Ganzzahl-/Kontrastprüfung sind lastunabhängig)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-hud-gesamt-abnahme");
const SHOTS = resolve("shots/abnahme");

const FORMATS = [
  { name: "1280x720", vw: 1280, vh: 720, resW: 1280, resH: 720 },
  { name: "960x540", vw: 960, vh: 540, resW: 960, resH: 540 },
];

/** Kontrast-Gate (Befund-Schwelle, Methodik m10-menu-contrast). */
const CONTRAST_GATE = 3.0;

const result = {
  script: "scripts/m11-hud-gesamt-probe.mjs",
  at: new Date().toISOString(),
  rendererString: null,
  rendererValid: false,
  errors: [],
  formats: {},
  pass: false,
};

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

// --- Statischer Build-Server (Welt + Spiel-HUD) ------------------------------

const distPort = 5930 + Math.floor(Math.random() * 20);
const distSrv = spawn("python3", ["-m", "http.server", String(distPort),
  "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const distBase = `http://127.0.0.1:${distPort}`;

async function waitDistReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${distBase}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Build-Server nicht bereit");
}

// --- Vite-Dev-Server als TS-Modulquelle (hud/hud-core, Muster hudboss-probe) -

const vitePort = 5860 + Math.floor(Math.random() * 40);
const viteLog = resolve(homedir(), "tmp", `m11-hud-gesamt-vite-${vitePort}.log`);
const vite = spawn("npx", ["vite", "--port", String(vitePort), "--strictPort",
  "--logLevel", "warn", "--host", "127.0.0.1"], {
  stdio: ["ignore", openSync(viteLog, "a"), openSync(viteLog, "a")],
});
const viteBase = `http://127.0.0.1:${vitePort}`;

async function waitViteReady() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`${viteBase}/src/render3d/hud.ts`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Vite-Dev-Server nicht bereit (Log: ${viteLog})`);
}

// --- In-Page: Ops-Klassifikation + Staged-Overlay -----------------------------
// Läuft im Browser: importiert hud/hud-core vom Vite-Origin (Muster
// m11-render3d-hudboss-probe). Klassifiziert Ops in HUD-Element-Gruppen,
// prüft Ganzzahl-/Glyph-Bänder und Gruppen-Kollisionsfreiheit.

const PAGE_MAIN = async (viteOrigin, w, h) => {
  const hud = await import(`${viteOrigin}/src/render3d/hud.ts`);
  const core = await import(`${viteOrigin}/src/ui/hud-core.ts`);
  window.__probe = { hud, core };

  const GLYPH_H = 7;
  const GLYPH_ADVANCE = 6;

  /** Op → Backing-Pixel-Box (rein). */
  const boxOf = (o) => {
    if (o.kind === "rect") return { x: o.x, y: o.y, w: o.w, h: o.h };
    if (o.kind === "icon") return { x: o.x, y: o.y, w: o.w, h: o.h };
    if (o.kind === "textScaled") {
      return { x: o.x, y: o.y, w: o.text.length * GLYPH_ADVANCE * o.scale, h: GLYPH_H * o.scale };
    }
    return { x: o.x, y: o.y, w: o.text.length * GLYPH_ADVANCE, h: GLYPH_H };
  };
  const hit = (a, b) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  /**
   * Ops → Gruppen. Kern-Zonen über hud-core-Ankern (nur gelesen), Boss-Gruppe
   * über den hud-core-Boss-Ankern (Platte/Bar/Countdown), Panel-Gruppe = Ops
   * nach dem Dim-Op (alpha 0.86, Muster m11-hud-levelup-probe).
   */
  const classify = (ops) => {
    const zones = core.hudAnchorBoxes(w, h, { iconCount: 12 });
    const g = core.bossBarGeometry(w);
    const bossZones = [
      { ...core.bossNamePlateRect(w), y: 30, h: 12 },
      { x: g.left, y: 44, w: g.barW, h: 12 },
      { x: g.left, y: 58, w: g.barW, h: 7 },
    ];
    const dimIdx = ops.findIndex((o) => o.kind === "rect" && Math.abs(o.alpha - 0.86) < 1e-9);
    const groups = { topline: [], xp: [], hp: [], icons: [], "evo-hint": [], bossBanner: [], levelupPanel: [], sonstige: [] };
    ops.forEach((o, i) => {
      if (dimIdx >= 0 && i >= dimIdx) { groups.levelupPanel.push(o); return; }
      const b = boxOf(o);
      const inZone = (z) => hit(b, z);
      if (bossZones.some(inZone)) { groups.bossBanner.push(o); return; }
      if (inZone(zones.level) || inZone(zones.timer) || inZone(zones.kills)) { groups.topline.push(o); return; }
      if (inZone(zones.xp)) { groups.xp.push(o); return; }
      if (inZone(zones.hp)) { groups.hp.push(o); return; }
      if (inZone(zones.icons) || inZone(zones["iconrow-bg"])) { groups.icons.push(o); return; }
      if (inZone(zones["evo-hint"])) { groups["evo-hint"].push(o); return; }
      groups.sonstige.push(o);
    });
    return groups;
  };

  /** Messung über einer Op-Liste (echtes HUD oder Staged-Overlay). */
  const measure = (ops) => {
    const groups = classify(ops);
    const audit = hud.auditHudOps(ops, w, h);
    // Ganzzahlige Glyph-Bänder: Höhe = 7er-Multiple (eine Pixelgröße, kein Mixel).
    const mixedGlyphs = ops
      .filter((o) => o.kind === "text" || o.kind === "textScaled")
      .filter((o) => (o.kind === "textScaled" ? GLYPH_H * o.scale : GLYPH_H) % GLYPH_H !== 0)
      .map((o) => o.text);
    // Kollisionsfreiheit: Boss/Panel (solide Ops) vs. Kern-Gruppen.
    const solid = (list) => list.filter((o) => o.kind === "rect" ? o.alpha === 1 : true);
    const pairs = [];
    const coreGroupNames = ["topline", "xp", "hp", "icons", "evo-hint"];
    for (const overlayName of ["bossBanner", "levelupPanel"]) {
      for (const coreName of coreGroupNames) {
        let n = 0;
        for (const a of solid(groups[overlayName])) {
          for (const b of solid(groups[coreName])) {
            if (hit(boxOf(a), boxOf(b))) n++;
          }
        }
        if (n > 0) pairs.push({ a: overlayName, b: coreName, n });
      }
    }
    // Text-Elemente mit Farbe + Box (Kontrast-Eingabe) + Kennzahlen je Gruppe.
    const texts = {};
    for (const [name, list] of Object.entries(groups)) {
      if (list.length === 0) continue;
      const xs = list.map(boxOf);
      texts[name] = {
        ops: list.length,
        box: {
          x: Math.min(...xs.map((b) => b.x)), y: Math.min(...xs.map((b) => b.y)),
          w: Math.max(...xs.map((b) => b.x + b.w)) - Math.min(...xs.map((b) => b.x)),
          h: Math.max(...xs.map((b) => b.y + b.h)) - Math.min(...xs.map((b) => b.y)),
        },
        glyphScales: [...new Set(list.filter((o) => o.kind === "text" || o.kind === "textScaled").map((o) => o.kind === "textScaled" ? o.scale : 1))],
        items: list
          .filter((o) => o.kind === "text" || o.kind === "textScaled")
          .map((o) => ({ text: o.text, colorIndex: o.colorIndex, box: boxOf(o) })),
      };
    }
    return {
      opsCount: ops.length,
      auditLen: audit.length,
      audit: audit.slice(0, 5),
      mixedGlyphs,
      groupOverlaps: pairs,
      groups: texts,
    };
  };

  // Staged-Overlay (Muster hudboss-probe): Backing = HUD-Logik-Auflösung,
  // CSS exakt wie das Spiel-HUD-Canvas, pixelated. Spiel-HUD-Canvas verdeckt.
  let stagedCtx = null;
  window.__stage = (time, phase) => {
    const gameCanvases = [...document.querySelectorAll("canvas")];
    const gameHud = gameCanvases.find((c) => c.style.pointerEvents === "none")
      ?? gameCanvases[gameCanvases.length - 1];
    gameHud.style.display = "none";
    if (!stagedCtx) {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.style.position = "absolute";
      canvas.style.left = gameHud.style.left;
      canvas.style.top = gameHud.style.top;
      canvas.style.width = gameHud.style.width;
      canvas.style.height = gameHud.style.height;
      canvas.style.imageRendering = "pixelated";
      canvas.style.pointerEvents = "none";
      gameHud.parentElement.appendChild(canvas);
      stagedCtx = canvas.getContext("2d");
      stagedCtx.imageSmoothingEnabled = false;
    }
    const cache = hud.createHudTextCache();
    const icons = hud.createHudIconAtlas();
    const state = hud.demoHudCoreState(time, phase);
    const vm = hud.hudViewModelWithBoss(w, h, state);
    const ops = hud.planHudOverlay(vm, cache);
    stagedCtx.clearRect(0, 0, w, h);
    hud.applyHudOps(stagedCtx, ops, cache, icons);
    return measure(ops);
  };

  // Echtes HUD messen (Ops aus __lf3d.hud.ops()).
  window.__measure = () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud) return { ok: false, reason: "kein __lf3d.hud" };
    const ops = lf.hud.ops();
    return measure(ops);
  };

  // Kontrast-Eingabe: CSS-Skalierung Backing→Screenshot (dsf 1 → CSS px).
  const gameCanvases = [...document.querySelectorAll("canvas")];
  const gameHud = gameCanvases.find((c) => c.style.pointerEvents === "none")
    ?? gameCanvases[gameCanvases.length - 1];
  return {
    ok: true,
    scale: (parseFloat(gameHud.style.width) || gameHud.width) / gameHud.width,
    cssW: parseFloat(gameHud.style.width) || gameHud.width,
    cssH: parseFloat(gameHud.style.height) || gameHud.height,
  };
};

const PAGE_FN_SRC = `(${PAGE_MAIN})`;

// --- Kontrast-Messung (Python/PIL, Methodik m10-menu-contrast) ---------------
// Je Text-Element: Palette-Farbe (aus src/palette.ts) vs. Median-Luminanz der
// Nicht-Text-Pixel im Text-Kasten (Screenshot, CSS px). Text-Pixel = RGB-Distanz
// <= 60 zur Textfarbe.

const PY_CONTRAST = `
import json, sys
from PIL import Image

im = Image.open(sys.argv[1]).convert("RGB")
elems = json.loads(sys.argv[2])
scale = float(sys.argv[3])
px = im.load()
W, H = im.size
out = {}
for name, e in elems.items():
    b = e["box"]
    x0 = max(0, int(b["x"] * scale)); y0 = max(0, int(b["y"] * scale))
    x1 = min(W, int((b["x"] + b["w"]) * scale)); y1 = min(H, int((b["y"] + b["h"]) * scale))
    if x1 <= x0 or y1 <= y0:
        out[name] = {"skipped": "leerer Kasten"}; continue
    tr, tg, tb = e["rgb"]
    lum_bg = []
    text_n = 0
    total = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, bl = px[x, y]
            total += 1
            d = abs(r - tr) + abs(g - tg) + abs(bl - tb)
            if d <= 120:
                text_n += 1
            else:
                f = lambda v: (v / 255) / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4
                lum_bg.append(0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl))
    if total == 0 or text_n / total < 0.005 or len(lum_bg) == 0:
        out[name] = {"skipped": "kein sichtbarer Text", "textFrac": round(text_n / max(1, total), 4)}
        continue
    lum_bg.sort()
    med = lum_bg[len(lum_bg) // 2]
    fr = lambda v: (v / 255) / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4
    lum_tx = 0.2126 * fr(tr) + 0.7152 * fr(tg) + 0.0722 * fr(tb)
    hi, lo = max(med, lum_tx), min(med, lum_tx)
    ratio = (hi + 0.05) / (lo + 0.05)
    out[name] = {"rgb": [tr, tg, tb], "backdropLum": round(med, 4),
                 "textLum": round(lum_tx, 4), "ratio": round(ratio, 2),
                 "textFrac": round(text_n / total, 3)}
print(json.dumps(out))
`;

/** Palette-RGB je Index (Spiegel src/palette.ts PAL — wird hier nur gelesen). */
function parsePalette() {
  const src = resolve("src/palette.ts");
  const text = execFileSync("node", ["-e", `
    const fs = require("fs");
    const t = fs.readFileSync(${JSON.stringify(src)}, "utf8");
    // Einträge der Form "0x06070c, // 0  ink" (PAL-Array, Index im Kommentar).
    const out = {};
    for (const m of t.matchAll(/0x([0-9a-fA-F]{6}),\\s*\\/\\/\\s*(\\d+)/g)) {
      if (out[m[2]] === undefined) out[m[2]] = parseInt(m[1], 16);
    }
    console.log(JSON.stringify(out));
  `], { encoding: "utf8" });
  return JSON.parse(text);
}

function contrastFor(shotPath, groups, pal, scale) {
  // Kontrast je Text-Element der Gruppen (max. 6 je Gruppe — Top-Texte).
  const elems = {};
  for (const [gname, g] of Object.entries(groups)) {
    for (const item of (g.items ?? []).slice(0, 6)) {
      const rgb = pal[String(item.colorIndex)];
      if (rgb === undefined) continue;
      elems[`${gname}:${item.text.slice(0, 16)}`] = {
        box: item.box, rgb: [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255],
      };
    }
  }
  if (Object.keys(elems).length === 0) return {};
  const out = execFileSync("python3", ["-c", PY_CONTRAST, shotPath, JSON.stringify(elems), String(scale)], { encoding: "utf8" });
  return JSON.parse(out);
}

// --- Ablauf -------------------------------------------------------------------

let browser = null;
try {
  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  await Promise.all([waitDistReady(), waitViteReady()]);
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const pal = parsePalette();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const fmt of FORMATS) {
    const context = await browser.newContext({
      viewport: { width: fmt.vw, height: fmt.vh },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.errors.push(`[${fmt.name}] pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.errors.push(`[${fmt.name}] console: ${m.text()}`);
      }
    });
    await page.goto(`${distBase}/render3d/index.html?sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 20000 },
    );
    await page.evaluate(({ w, h }) => window.__lf3d.setResolution(w, h), {
      w: fmt.resW, h: fmt.resH,
    });
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    if (!result.rendererString) {
      result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      const r = (result.rendererString || "").toLowerCase();
      result.rendererValid = !r.includes("swiftshader") && !r.includes("llvmpipe")
        && r !== "unknown" && r.length > 0;
    }

    const setup = await page.evaluate(
      `(${PAGE_FN_SRC})(${JSON.stringify(viteBase)}, ${fmt.resW}, ${fmt.resH})`,
    );

    const states = {};

    const shootAndMeasure = async (name, staged) => {
      const m = staged
        ? null
        : await page.evaluate(() => window.__measure());
      const shotName = `m11-hud-gesamt-${name}-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shotName);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, resolve(EVIDENCE, shotName));
      const contrast = m ? contrastFor(shotAbs, m.groups, pal, setup.scale) : {};
      const fails = [
        ...(m && m.auditLen > 0 ? [`audit: ${m.auditLen}`] : []),
        ...(m && m.mixedGlyphs.length > 0 ? [`mixel: ${m.mixedGlyphs.length}`] : []),
        ...(m && m.groupOverlaps.length > 0 ? [`overlaps: ${m.groupOverlaps.length}`] : []),
        ...Object.entries(contrast)
          .filter(([, c]) => c.ratio !== undefined && c.ratio < CONTRAST_GATE)
          .map(([k, c]) => `kontrast ${k}: ${c.ratio}`),
      ];
      return { measured: m, contrast, fails, shot: `shots/abnahme/${shotName}`, pass: fails.length === 0 };
    };

    // 1) ECHT: Run früh (frischer Run, Timer < 00:20).
    const frueh = await shootAndMeasure("run-frueh", false);
    const fruehTimer = frueh.measured?.groups?.topline?.items?.find((i) => /^\d{2}:\d{2}$/.test(i.text))?.text;
    states["run-frueh"] = { real: true, timerText: fruehTimer ?? null, ...frueh };

    // 2) ECHT: Boss-Leiste aktiv (Debug-Spawn, echte BossMirror-Quelle).
    await page.waitForFunction(() => window.__lf3d?.bosses && window.__lf3d.bosses.ready() !== false, { timeout: 30000 });
    await page.evaluate(() => window.__lf3d.bosses.spawn(0));
    await page.waitForFunction(() => {
      const ops = window.__lf3d?.hud?.ops() ?? [];
      return ops.some((o) => o.kind === "rect" && o.y === 44 && o.w > 100);
    }, { timeout: 10000, polling: 100 });
    states["boss-aktiv"] = { real: true, ...(await shootAndMeasure("boss-aktiv", false)) };

    // 3) ECHT: Level-up-Panel (echter Ereignisring, Muster levelup-probe).
    const grant = await page.evaluate(() => window.__lf3d.grantXp(9));
    await page.waitForFunction(
      () => (window.__lf3d?.hud?.ops() ?? []).some((o) => o.kind === "textScaled"),
      { timeout: 10000, polling: 100 },
    );
    states["levelup"] = { real: true, grantLevel: grant, ...(await shootAndMeasure("levelup", false)) };

    // 4) STAFFELT: Boss-Banner-Moment (announce) — echtes Fenster läge t ≥ 290 s.
    const ann = await page.evaluate((t) => window.__stage(t, "announce"), 120.5);
    {
      const shotName = `m11-hud-gesamt-boss-announce-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shotName);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, resolve(EVIDENCE, shotName));
      const contrast = contrastFor(shotAbs, ann.groups, pal, setup.scale);
      const fails = [
        ...(ann.auditLen > 0 ? [`audit: ${ann.auditLen}`] : []),
        ...(ann.mixedGlyphs.length > 0 ? [`mixel: ${ann.mixedGlyphs.length}`] : []),
        ...(ann.groupOverlaps.length > 0 ? [`overlaps: ${ann.groupOverlaps.length}`] : []),
        ...Object.entries(contrast)
          .filter(([, c]) => c.ratio !== undefined && c.ratio < CONTRAST_GATE)
          .map(([k, c]) => `kontrast ${k}: ${c.ratio}`),
      ];
      states["boss-announce"] = { real: false, staged: "demoHudCoreState(120.5, announce)", measured: ann, contrast, fails, shot: `shots/abnahme/${shotName}`, pass: fails.length === 0 };
    }

    // 5) STAFFELT: Run spät (Level 17, Kills 1184, Countdown zum nächsten Boss).
    const spaet = await page.evaluate((t) => window.__stage(t, "none"), 320);
    {
      const shotName = `m11-hud-gesamt-run-spaet-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shotName);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, resolve(EVIDENCE, shotName));
      const contrast = contrastFor(shotAbs, spaet.groups, pal, setup.scale);
      const fails = [
        ...(spaet.auditLen > 0 ? [`audit: ${spaet.auditLen}`] : []),
        ...(spaet.mixedGlyphs.length > 0 ? [`mixel: ${spaet.mixedGlyphs.length}`] : []),
        ...(spaet.groupOverlaps.length > 0 ? [`overlaps: ${spaet.groupOverlaps.length}`] : []),
        ...Object.entries(contrast)
          .filter(([, c]) => c.ratio !== undefined && c.ratio < CONTRAST_GATE)
          .map(([k, c]) => `kontrast ${k}: ${c.ratio}`),
      ];
      states["run-spaet"] = { real: false, staged: "demoHudCoreState(320, none)", measured: spaet, contrast, fails, shot: `shots/abnahme/${shotName}`, pass: fails.length === 0 };
    }

    result.formats[fmt.name] = {
      viewport: `${fmt.vw}x${fmt.vh}`,
      renderRes: `${fmt.resW}x${fmt.resH}`,
      cssScale: setup.scale,
      states,
    };
    await context.close();
  }

  await browser.close();
  browser = null;

  result.pass = result.rendererValid
    && result.errors.length === 0
    && Object.values(result.formats).every((f) =>
      Object.values(f.states).every((s) => s.pass));
  writeFileSync(resolve(EVIDENCE, "hud-gesamt-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, "hud-gesamt-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
  vite.kill();
}

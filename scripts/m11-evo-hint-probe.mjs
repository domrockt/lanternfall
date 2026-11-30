/**
 * m11-evo-hint-probe.mjs — Lane m11-render3d-evo-hint-wiring (K3).
 *
 * Probe für die Evo-Hint-Zone im v2-HUD (K3 Beobachtung 2 + AD-Restpunkt 2 aus
 * m11-render3d-hud-gesamt-abnahme: Zone war stumm, evolutionReady erreichte das
 * HUD nie). Muster: scripts/m11-hud-gesamt-probe.mjs — dist/render3d
 * (?sim=bind, echte Sim-Kette, iGPU) + HUD-Overlay, je Format 1280x720 (Native)
 * und 960x540.
 *
 * Zustände (ECHTES HUD, Ops aus __lf3d.hud.ops()):
 * - evo-aus  frischer Run, leerer Build → evolutionReady leer → Zone LEER
 *            (Vertrag hud-core: fehlt/leer → keine Zeilen)
 * - evo-an   echter Pfad über die Progressions-API (__lf3d.levelup.applyOffer:
 *            Glutfunke auf Stufe 8 + Tom "tome" Stufe 1 → evolutionReadyList
 *            liefert "Phönixschwarm") → Hint-Band SICHTBAR
 *            ("EVOLUTION BEREIT" + "PHÖNIXSCHWARM")
 *            (Debug-Inszenierung über die echte API, Muster grantXp/bosses.spawn)
 *
 * Messungen je Zustand × Format:
 * - evo-hint-Gruppe (hud-core-Anker "evo-hint"): 0 Text-Ops (aus) bzw.
 *   "EVOLUTION BEREIT"-Zeile vorhanden (an)
 * - Kontrast: WCAG-Ratio je evo-hint-Text (Palettenfarbe) gegen gemessene
 *   Backdrop-Luminanz im Text-Kasten (Methodik m10-menu-contrast), Gate >= 3.0
 * - auditHudOps (0 fraktionale Kanten) + ganzzahlige Glyph-Bänder (Sanity)
 * - WebGL-Renderer-String (SwiftShader/llvmpipe = ungültig), 0 JS-Fehler
 * - __lf3d.evoHint.ready() je Zustand (Beleg-Hook dieser Lane)
 *
 * Belege: ~/games/.evidence/m11-render3d-evo-hint-wiring/ (JSON + Shots)
 * Abnahme: shots/abnahme/m11-evo-hint-<zustand>-<format>.png (explizit git-adden)
 *
 * Aufruf: node scripts/m11-evo-hint-probe.mjs  (erst npm run build; kein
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
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-evo-hint-wiring");
const SHOTS = resolve("shots/abnahme");

const FORMATS = [
  { name: "1280x720", vw: 1280, vh: 720, resW: 1280, resH: 720 },
  { name: "960x540", vw: 960, vh: 540, resW: 960, resH: 540 },
];

/** Kontrast-Gate (Befund-Schwelle, Methodik m10-menu-contrast). */
const CONTRAST_GATE = 3.0;

const result = {
  script: "scripts/m11-evo-hint-probe.mjs",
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

// --- Statischer Build-Server --------------------------------------------------

const distPort = 5970 + Math.floor(Math.random() * 20);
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

// --- Vite-Dev-Server als TS-Modulquelle (hud/hud-core, Muster hud-gesamt) ----

const vitePort = 5880 + Math.floor(Math.random() * 40);
const viteLog = resolve(homedir(), "tmp", `m11-evo-hint-vite-${vitePort}.log`);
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

// --- In-Page: Ops-Klassifikation (Muster m11-hud-gesamt-probe) ----------------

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

  /** Ops → Gruppen (Evo-Hint über den hud-core-Anker, Muster hud-gesamt). */
  const classify = (ops) => {
    const zones = core.hudAnchorBoxes(w, h, { iconCount: 12 });
    const groups = { topline: [], xp: [], hp: [], icons: [], "evo-hint": [], sonstige: [] };
    ops.forEach((o) => {
      const b = boxOf(o);
      const inZone = (z) => hit(b, z);
      if (inZone(zones.level) || inZone(zones.timer) || inZone(zones.kills)) { groups.topline.push(o); return; }
      if (inZone(zones.xp)) { groups.xp.push(o); return; }
      if (inZone(zones.hp)) { groups.hp.push(o); return; }
      if (inZone(zones.icons) || inZone(zones["iconrow-bg"])) { groups.icons.push(o); return; }
      if (inZone(zones["evo-hint"])) { groups["evo-hint"].push(o); return; }
      groups.sonstige.push(o);
    });
    return groups;
  };

  /** Messung über der Op-Liste des echten HUD. */
  const measure = (ops) => {
    const groups = classify(ops);
    const audit = hud.auditHudOps(ops, w, h);
    const mixedGlyphs = ops
      .filter((o) => o.kind === "text" || o.kind === "textScaled")
      .filter((o) => (o.kind === "textScaled" ? GLYPH_H * o.scale : GLYPH_H) % GLYPH_H !== 0)
      .map((o) => o.text);
    const evo = groups["evo-hint"];
    const evoTexts = evo
      .filter((o) => o.kind === "text" || o.kind === "textScaled")
      .map((o) => ({ text: o.text, colorIndex: o.colorIndex, box: boxOf(o) }));
    const evoBox = evo.length === 0 ? null : (() => {
      const bs = evo.map(boxOf);
      return {
        x: Math.min(...bs.map((b) => b.x)), y: Math.min(...bs.map((b) => b.y)),
        w: Math.max(...bs.map((b) => b.x + b.w)) - Math.min(...bs.map((b) => b.x)),
        h: Math.max(...bs.map((b) => b.y + b.h)) - Math.min(...bs.map((b) => b.y)),
      };
    })();
    return {
      opsCount: ops.length,
      auditLen: audit.length,
      audit: audit.slice(0, 5),
      mixedGlyphs,
      evoHint: { ops: evo.length, box: evoBox, texts: evoTexts },
      groups: { "evo-hint": evoTexts.length > 0 ? { items: evoTexts } : { items: [] } },
    };
  };

  window.__measure = () => {
    const lf = window.__lf3d;
    if (!lf || !lf.hud) return { ok: false, reason: "kein __lf3d.hud" };
    return measure(lf.hud.ops());
  };

  // Kontrast-Eingabe: CSS-Skalierung Backing→Screenshot (dsf 1 → CSS px).
  const gameCanvases = [...document.querySelectorAll("canvas")];
  const gameHud = gameCanvases.find((c) => c.style.pointerEvents === "none")
    ?? gameCanvases[gameCanvases.length - 1];
  return {
    ok: true,
    scale: (parseFloat(gameHud.style.width) || gameHud.width) / gameHud.width,
  };
};

const PAGE_FN_SRC = `(${PAGE_MAIN})`;

// --- Kontrast-Messung (Python/PIL, Methodik m10-menu-contrast) ---------------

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
    const out = {};
    for (const m of t.matchAll(/0x([0-9a-fA-F]{6}),\\s*\\/\\/\\s*(\\d+)/g)) {
      if (out[m[2]] === undefined) out[m[2]] = parseInt(m[1], 16);
    }
    console.log(JSON.stringify(out));
  `], { encoding: "utf8" });
  return JSON.parse(text);
}

function contrastFor(shotPath, items, pal, scale) {
  const elems = {};
  for (const item of items.slice(0, 6)) {
    const rgb = pal[String(item.colorIndex)];
    if (rgb === undefined) continue;
    elems[`${item.text.slice(0, 24)}`] = {
      box: item.box, rgb: [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255],
    };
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

    // 1) evo-aus: frischer Run, leerer Build → Zone LEER.
    {
      const m = await page.evaluate(() => window.__measure());
      const ready = await page.evaluate(() => window.__lf3d.evoHint.ready());
      const shotName = `m11-evo-hint-aus-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shotName);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, resolve(EVIDENCE, shotName));
      const fails = [
        ...(m.auditLen > 0 ? [`audit: ${m.auditLen}`] : []),
        ...(m.mixedGlyphs.length > 0 ? [`mixel: ${m.mixedGlyphs.length}`] : []),
        ...(m.evoHint.texts.length > 0 ? [`zone-nicht-leer: ${m.evoHint.texts.length} Texte`] : []),
        ...(ready.length > 0 ? [`ready-nicht-leer: ${ready.join(",")}`] : []),
      ];
      states["evo-aus"] = {
        real: true, ready, evoHint: m.evoHint, fails,
        shot: `shots/abnahme/${shotName}`, pass: fails.length === 0,
      };
    }

    // 2) evo-an: echter Pfad über die Progressions-API — Glutfunke Stufe 8 +
    //    Tome Stufe 1 → evolutionReadyList = [Phönixschwarm] → Band sichtbar.
    await page.evaluate(() => {
      window.__lf3d.levelup.applyOffer({
        kind: "weapon", id: "ember", name: "Glutfunke", description: "",
        level: 8, isNew: true, iconColor: 18,
      });
      window.__lf3d.levelup.applyOffer({
        kind: "passive", id: "tome", name: "Tome", description: "",
        level: 1, isNew: true, iconColor: 0,
      });
    });
    await page.waitForFunction(
      () => (window.__lf3d.evoHint?.ready() ?? []).length > 0,
      { timeout: 10000, polling: 100 },
    );
    await page.waitForFunction(() => {
      const ops = window.__lf3d?.hud?.ops() ?? [];
      return ops.some((o) => (o.kind === "text" || o.kind === "textScaled")
        && /EVOLUTION BEREIT/i.test(o.text));
    }, { timeout: 10000, polling: 100 });
    {
      const m = await page.evaluate(() => window.__measure());
      const ready = await page.evaluate(() => window.__lf3d.evoHint.ready());
      const shotName = `m11-evo-hint-an-${fmt.name}.png`;
      const shotAbs = resolve(SHOTS, shotName);
      await page.screenshot({ path: shotAbs });
      copyFileSync(shotAbs, resolve(EVIDENCE, shotName));
      const contrast = contrastFor(shotAbs, m.evoHint.texts, pal, setup.scale);
      const hasBereit = m.evoHint.texts.some((t) => /EVOLUTION BEREIT/i.test(t.text));
      const fails = [
        ...(m.auditLen > 0 ? [`audit: ${m.auditLen}`] : []),
        ...(m.mixedGlyphs.length > 0 ? [`mixel: ${m.mixedGlyphs.length}`] : []),
        ...(!hasBereit ? ["band-fehlt: keine 'EVOLUTION BEREIT'-Zeile"] : []),
        ...Object.entries(contrast)
          .filter(([, c]) => c.ratio !== undefined && c.ratio < CONTRAST_GATE)
          .map(([k, c]) => `kontrast ${k}: ${c.ratio}`),
      ];
      states["evo-an"] = {
        real: true, ready, evoHint: m.evoHint, contrast, fails,
        shot: `shots/abnahme/${shotName}`, pass: fails.length === 0,
      };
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
  writeFileSync(resolve(EVIDENCE, "m11-evo-hint-probe.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  result.errors.push(String(e));
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(resolve(EVIDENCE, "m11-evo-hint-probe.json"), JSON.stringify(result, null, 2));
  console.error(e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  distSrv.kill();
  vite.kill();
}

#!/usr/bin/env node
// Lane m11-ui-menu-kontrast-rest K1: Scan der 4 Menue-Restpunkte (Title,
// Options-Overlay, Credits, CharSelect) bei 640x360 und 1280x720 (+ 780x360@3
// als Zusatzprofil, weil die Menues breitenresponsiv sind).
//
// Pro Screen:
//  1. Text-Kontrast: fuer jeden sichtbaren PixelText wird die Glyph-Farbe aus
//     dem Texture-Key gelesen (glyph_<colorIdx>_<code>), der Text versteckt und
//     der ECHTE Hintergrund per renderer.snapshotArea gesampelt (Median + min/max
//     Luminanz, WCAG-Verhaeltnis >= 4.5:1 Ziel).
//  2. Overlap: alle Paare von Text-Rechtecken mit positivem Schnitt (px^2).
//  3. Title-Gap: Unterkante der KAEL-Zeile bis Oberkante des ui_frame-Rahmens
//     der Knopfreihe (START/OPTIONEN/CREDITS), >= 4 interne px Ziel.
//
// Akzeptanzgrenzen sind VOR der Messung fixiert (unten als Konstanten) und
// werden nicht nachtraeglich an das Ist angepasst.
// Ausgabe: ~/games/.evidence/<lane>/<tag>-<profil>-<screen>.png + <tag>-scan.json
// Lauft OHNE flock (keine FPS-/Echtzeitmessung: Screenshots + Pixelstatistik).
//   node scripts/m11-menu-kontrast-scan.mjs --tag=vorher
//   node scripts/m11-menu-kontrast-scan.mjs --tag=nachher
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ensureBuild, startServer, loadPlaywright, waitForScene } from "./harness.mjs";

const LANE = "m11-ui-menu-kontrast-rest";
const TAG = (() => {
  const m = /--tag=(\w+)/.exec(process.argv.join(" "));
  return m ? m[1] : "nachher";
})();
const EVIDENCE = join(homedir(), "games", ".evidence", LANE);
mkdirSync(EVIDENCE, { recursive: true });

// --- Akzeptanzgrenzen (vor der Messung fixiert) ---
const CONTRAST_MIN = 4.5;
const OVERLAP_MAX = 0;
const GAP_MIN = 4;

// Palette NICHT raten: Indizes aus src/palette.ts lesen.
const PALETTE_SRC = readFileSync(new URL("../src/palette.ts", import.meta.url), "utf8");
const PAL32 = [...PALETTE_SRC.matchAll(/^\s*0x([0-9a-fA-F]{6}),/gm)].map((m) => parseInt(m[1], 16));
if (PAL32.length !== 32) throw new Error(`Palette: ${PAL32.length} statt 32 Farben gelesen`);

const PROFILES = [
  { name: "640x360", viewport: { width: 640, height: 360 }, dpr: 1 },
  { name: "1280x720", viewport: { width: 1280, height: 720 }, dpr: 1 },
  { name: "780x360", viewport: { width: 780, height: 360 }, dpr: 1 },
];

// Scan-Code im Page-Kontext.
const SCAN_SRC = `
  const PAL32 = ${JSON.stringify(PAL32)};

  function lfRendererName(game) {
    const gl = game.renderer?.gl ?? null;
    if (!gl) return null;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? null) : null;
  }

  /** Sichtbare PixelText-Container (Glyph-Sprites mit Key glyph_<color>_<code>). */
  function lfCollectTexts(scene) {
    const out = [];
    const visit = (obj, parentVisible) => {
      if (obj == null) return;
      if (Array.isArray(obj)) { for (const c of obj) visit(c, parentVisible); return; }
      const visible = parentVisible && obj.visible !== false;
      if (obj.list) {
        const isText = visible && typeof obj.valueText === "string" && obj.valueText.length > 0
          && obj.list.some((c) => c && c.texture && /^glyph_/.test(String(c.texture.key)));
        if (isText) out.push(obj);
        for (const c of obj.list) visit(c, visible);
      }
    };
    visit(scene.children, true);
    return out;
  }

  function lfTextRect(text) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, colorIdx = -1;
    for (const g of text.list) {
      if (!g || !g.texture) continue;
      const key = String(g.texture.key);
      const m = /^glyph_(\\d+)_/.exec(key);
      if (m && colorIdx < 0) colorIdx = Number(m[1]);
      if (!/^glyph_/.test(key)) continue;
      const p = g.getWorldTransformMatrix().transformPoint(0, 0);
      const gw = 5 * (g.scaleX ?? 1), gh = 7 * (g.scaleY ?? 1);
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x + gw); y1 = Math.max(y1, p.y + gh);
    }
    if (x0 === Infinity) return null;
    return { x0, y0, x1, y1, colorIdx };
  }

  /** Oberkanten aller sichtbaren ui_frame-Rahmen (Menue-Knoepfe). */
  function lfFrameRects(scene) {
    const out = [];
    const visit = (obj, parentVisible) => {
      if (obj == null) return;
      if (Array.isArray(obj)) { for (const c of obj) visit(c, parentVisible); return; }
      const visible = parentVisible && obj.visible !== false;
      if (visible && obj.texture && String(obj.texture.key) === "ui_frame") {
        try { const b = obj.getBounds(); out.push({ top: b.top, bottom: b.bottom }); } catch { /* skip */ }
      }
      if (obj.list) for (const c of obj.list) visit(c, visible);
    };
    visit(scene.children, true);
    return out;
  }

  function lfIntersect(a, b) {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? w * h : 0;
  }

  function lfLum(r, g, b) {
    const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function lfRatio(a, b) { const hi = Math.max(a, b), lo = Math.min(a, b); return (hi + 0.05) / (lo + 0.05); }

  function lfBackdropStats(game, rect) {
    const R = 2;
    const sx = Math.max(0, Math.floor(rect.x0 - R));
    const sy = Math.max(0, Math.floor(rect.y0 - R));
    const sw = Math.min(game.scale.width - sx, Math.ceil(rect.x1 - rect.x0 + 2 * R));
    const sh = Math.min(game.scale.height - sy, Math.ceil(rect.y1 - rect.y0 + 2 * R));
    if (sw <= 0 || sh <= 0) return null;
    return new Promise((resolve) => {
      game.renderer.snapshotArea(sx, sy, sw, sh, (img) => {
        const c = document.createElement("canvas");
        c.width = sw; c.height = sh;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, sw, sh).data;
        const lums = [];
        for (let i = 0; i < data.length; i += 4) lums.push(lfLum(data[i], data[i + 1], data[i + 2]));
        lums.sort((a, b) => a - b);
        resolve({ median: lums[Math.floor(lums.length / 2)], min: lums[0], max: lums[lums.length - 1] });
      });
    });
  }

  window.__lfMenuKontrastScan = async function (sceneNames) {
    const game = window.__game;
    const result = { renderer: lfRendererName(game), scenes: {}, jsErrors: window.__lfScanErrors ?? [] };
    for (const sceneName of sceneNames) {
      const scene = game.scene.getScene(sceneName);
      if (!scene) { result.scenes[sceneName] = { error: "szene fehlt" }; continue; }

      const texts = lfCollectTexts(scene);
      const frames = lfFrameRects(scene);
      const textEntries = [];
      let kael = null;
      for (const t of texts) {
        const rect = lfTextRect(t);
        if (!rect) continue;
        t.setVisible(false);
        const backdrop = await lfBackdropStats(game, rect);
        t.setVisible(true);
        if (!backdrop) continue;
        const hex = rect.colorIdx >= 0 ? PAL32[rect.colorIdx] : 0;
        const tl = lfLum((hex >> 16) & 255, (hex >> 8) & 255, hex & 255);
        const medianRatio = lfRatio(tl, backdrop.median);
        const worstRatio = lfRatio(tl, tl > backdrop.median ? backdrop.max : backdrop.min);
        textEntries.push({
          text: String(t.valueText).slice(0, 44),
          colorIdx: rect.colorIdx,
          rect: [Math.round(rect.x0), Math.round(rect.y0), Math.round(rect.x1), Math.round(rect.y1)],
          bgMedianLum: Math.round(backdrop.median * 10000) / 10000,
          medianRatio: Math.round(medianRatio * 100) / 100,
          worstRatio: Math.round(worstRatio * 100) / 100,
        });
        if (/^KAEL\\s/.test(String(t.valueText))) kael = rect;
      }
      const textContrastFails = textEntries.filter((t) => t.medianRatio < ${CONTRAST_MIN});

      const overlaps = [];
      for (let i = 0; i < textEntries.length; i++) {
        for (let j = i + 1; j < textEntries.length; j++) {
          const a = textEntries[i], b = textEntries[j];
          const ar = { x0: a.rect[0], y0: a.rect[1], x1: a.rect[2], y1: a.rect[3] };
          const br = { x0: b.rect[0], y0: b.rect[1], x1: b.rect[2], y1: b.rect[3] };
          const area = lfIntersect(ar, br);
          if (area > 0) {
            overlaps.push({
              a: a.text, b: b.text,
              overlapPx: Math.round(area * 100) / 100,
            });
          }
        }
      }

      // Knopfrahmen direkt unter der KAEL-Zeile (0..40 px darunter) = Knopfreihe.
      let buttonTop = null;
      if (kael) {
        for (const f of frames) {
          if (f.top > kael.y1 - 2 && f.top < kael.y1 + 40) {
            if (buttonTop === null || f.top < buttonTop) buttonTop = f.top;
          }
        }
      }
      // Fallback, falls der Rahmen nicht als ui_frame erfasst wurde: Knopftext
      // sitzt bei menu.ts y=-3 im Container, Rahmenoberkante = Container-y-11.
      let buttonTopSource = buttonTop === null ? null : "frame";
      if (buttonTop === null) {
        for (const t of textEntries) {
          if (["START", "OPTIONEN", "CREDITS"].includes(t.text)) {
            const top = t.rect[1] + 3 - 11;
            if (buttonTop === null || top < buttonTop) buttonTop = top;
          }
        }
        if (buttonTop !== null) buttonTopSource = "buttontext-8";
      }
      const gap = (kael && buttonTop !== null)
        ? Math.round((buttonTop - kael.y1) * 100) / 100 : null;

      const ratios = textEntries.map((t) => t.medianRatio);
      result.scenes[sceneName] = {
        textCount: textEntries.length,
        minRatio: ratios.length ? Math.min(...ratios) : null,
        textContrastFails,
        textContrastFailCount: textContrastFails.length,
        overlaps,
        overlapCount: overlaps.length,
        kaelButtonGap: gap,
        buttonTopSource,
        frameCount: frames.length,
        texts: textEntries,
      };
    }
    return result;
  };
`;

// --- Navigation (Muster scripts/verify-menus.mjs / m10-menu-quality.mjs) ---
const NAV_SRC = `
  const walk = (obj, parentVisible, out) => {
    if (obj == null) return;
    if (Array.isArray(obj)) { for (const c of obj) walk(c, parentVisible, out); return; }
    const visible = parentVisible && obj.visible !== false;
    if (obj.list) for (const c of obj.list) walk(c, visible, out);
    if (visible && typeof obj.valueText === "string" && obj.valueText.length > 0) {
      try {
        const p = obj.getWorldTransformMatrix().transformPoint(0, 0);
        out.push({ text: obj.valueText, cx: p.x, cy: p.y });
      } catch { /* skip */ }
    }
  };
  window.__lfMenuTargets = () => {
    const out = [];
    for (const s of window.__game.scene.scenes) {
      if (!s.scene.isActive()) continue;
      walk(s.children, true, out);
    }
    return out;
  };
`;

const pickTarget = (targets, needle) => {
  const norm = (s) => s.toLowerCase();
  const n = norm(needle);
  const hits = targets.filter((t) => norm(t.text).includes(n));
  if (!hits.length) return null;
  const exact = hits.filter((t) => norm(t.text) === n);
  const byPrefix = hits.filter((t) => norm(t.text).startsWith(n));
  const pool = exact.length ? exact : (byPrefix.length ? byPrefix : hits);
  return pool.reduce((a, b) => (b.text.length < a.text.length ? b : a));
};

async function main() {
  ensureBuild();
  const { chromium } = await loadPlaywright();
  const server = await startServer();
  const browser = await chromium.launch();
  const report = {
    lane: LANE,
    tag: TAG,
    date: new Date().toISOString(),
    thresholds: { contrastMin: CONTRAST_MIN, overlapMax: OVERLAP_MAX, gapMin: GAP_MIN },
    palette: PAL32.map((v) => `#${v.toString(16).padStart(6, "0")}`),
    profiles: [],
  };

  for (const profile of PROFILES) {
    const context = await browser.newContext({
      viewport: profile.viewport,
      deviceScaleFactor: profile.dpr,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

    await page.addInitScript(() => {
      localStorage.setItem("lanternfall-meta-v1", JSON.stringify({
        mira: { time: 754, kills: 456, level: 12, victories: 0, runs: 2 },
        kael: { time: 512, kills: 301, level: 9, victories: 1, runs: 3 },
      }));
      localStorage.removeItem("lanternfall-options-v1");
    });

    await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=7`);
    await page.waitForFunction(() => Boolean(window.__lf), { timeout: 15000 });
    await waitForScene(page, "title");
    await page.waitForTimeout(600);
    await page.evaluate(NAV_SRC);

    const canvasBox = () => page.locator("canvas").boundingBox();
    const view = () => page.evaluate(() => ({ w: window.__game.scale.width, h: window.__game.scale.height }));
    const clickTarget = async (t) => {
      const box = await canvasBox();
      const v = await view();
      await page.mouse.click(box.x + (t.cx / v.w) * box.width, box.y + (t.cy / v.h) * box.height);
      await page.waitForTimeout(260);
    };
    const clickLabel = async (needle) => {
      const target = pickTarget(await page.evaluate(() => window.__lfMenuTargets()), needle);
      if (!target) throw new Error(`Klick-Ziel "${needle}" nicht gefunden`);
      await clickTarget(target);
    };
    const scan = async (screen, sceneNames) => {
      const res = await page.evaluate(
        `(async () => { ${SCAN_SRC}; return await window.__lfMenuKontrastScan(${JSON.stringify(sceneNames)}); })()`,
      );
      await page.screenshot({ path: join(EVIDENCE, `${TAG}-${profile.name}-${screen}.png`) });
      return { screen, view: await view(), ...res };
    };

    const screens = [];
    screens.push(await scan("title", ["title"]));

    await clickLabel("OPTIONEN");
    await page.waitForTimeout(220);
    screens.push(await scan("options", ["title"]));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(160);

    await clickLabel("CREDITS");
    await waitForScene(page, "credits");
    await page.waitForTimeout(300);
    screens.push(await scan("credits", ["credits"]));
    await clickLabel("ZURÜCK");
    await waitForScene(page, "title");

    await clickLabel("START");
    await waitForScene(page, "charselect");
    await page.waitForTimeout(320);
    await clickLabel("KAEL");
    await page.waitForTimeout(220);
    screens.push(await scan("charselect", ["charselect"]));

    const renderer = screens.find((s) => s.renderer)?.renderer ?? null;
    const totals = {};
    for (const s of screens) {
      totals[s.screen] = {
        view: s.view,
        textCount: Object.values(s.scenes).reduce((a, v) => a + (v.textCount ?? 0), 0),
        textContrastFailCount: Object.values(s.scenes).reduce((a, v) => a + (v.textContrastFailCount ?? 0), 0),
        minRatio: Math.min(...Object.values(s.scenes).map((v) => v.minRatio ?? 99)),
        overlapCount: Object.values(s.scenes).reduce((a, v) => a + (v.overlapCount ?? 0), 0),
        kaelButtonGap: Object.values(s.scenes).map((v) => v.kaelButtonGap).find((g) => g !== null) ?? null,
      };
    }
    report.profiles.push({ profile: profile.name, renderer, jsErrors: errors, totals, screens });
    await context.close();
  }

  await browser.close();
  server.stop();

  // Urteil gegen die vorab fixierten Grenzen.
  let pass = true;
  for (const p of report.profiles) {
    for (const [screen, t] of Object.entries(p.totals)) {
      if (t.textContrastFailCount > 0 || t.overlapCount > OVERLAP_MAX) pass = false;
      if (screen === "title" && (t.kaelButtonGap === null || t.kaelButtonGap < GAP_MIN)) pass = false;
    }
    if (p.jsErrors.length > 0) pass = false;
  }
  report.pass = pass;

  const out = join(EVIDENCE, `${TAG}-scan.json`);
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`[m11-menu-kontrast] ${TAG}: ${pass ? "PASS" : "FAIL"} -> ${out}`);
  for (const p of report.profiles) {
    console.log(`  Profil ${p.profile} (view ${p.totals.title.view.w}x${p.totals.title.view.h}) renderer=${p.renderer} jsErrors=${p.jsErrors.length}`);
    for (const [screen, t] of Object.entries(p.totals)) {
      console.log(`    ${screen}: labels=${t.textCount} minRatio=${t.minRatio} kontrastFails=${t.textContrastFailCount} overlaps=${t.overlapCount} gap=${t.kaelButtonGap}`);
    }
  }
  process.exit(pass ? 0 : 2);
}

main().catch((e) => { console.error(e); process.exit(1); });

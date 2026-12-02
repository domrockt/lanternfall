#!/usr/bin/env node
// m11-chest-arrow-randfall-r2, K0/K4: Randpfeil zur Truhe messen.
//
// Duenne Huelle um die Messlogik aus scripts/m10-chest-arrow.mjs; drei
// bewusste Unterschiede gegenueber dem m10-Lauf:
//
//  1) Sampling im POST_UPDATE der Run-Szene (kein rAF-Stale, Befund #5378).
//  2) Soll-Richtung gegen die TATSAECHLICHE Truhenposition NACH `fairChestSpawn`
//     (der m10-Lauf nahm die angeforderte Position: die wird bei Weltrand-
//     Truhen auf den 48-px-Margin geklemmt und von der Zellensuche bis 64 px
//     verschoben -> 13-19 Grad Scheinfehler in tr/bl, siehe Lane-Doku K1).
//  3) HUD-Invariante: das Pfeilrechteck (16 px Textur x scale 1.35 = 22 px)
//     darf den HUD-Topstreifen (y < 32) nicht schneiden. Die 32 stammen aus
//     `hudAnchorBoxes` (src/scenes/UI.ts: iconrow-bg 13 + 19); konservativ
//     ueber die volle Breite geprueft. Der Unit-Test
//     tests/chest-arrow-r2.test.ts pinnt dieselbe Invariante gegen ALLE
//     HUD-Boxen aus hudAnchorBoxes.
//
// Soll-Punkt = Schnitt des Strahls Kamera-Mitte -> Truhe mit dem sicheren
// Rechteck (links/rechts/unten CHEST_ARROW_MARGIN=24, oben HUD-Unterkante
// CHEST_ARROW_HUD_SAFE_TOP=44). So ist die Richtung exakt der Truchenrichtung
// und der Ort die naechste lesbare Kante.
//
// Aufruf:
//   node scripts/m11-chest-arrow-r2-probe.mjs --out <json> [--shots <dir>]
// Keine FPS-Messung -> kein flock.

import { mkdirSync, writeFileSync } from "node:fs";
import { ensureBuild, startServer, loadPlaywright, startRun } from "./harness.mjs";

const TOLERANCE_DEG = 5;
const MARGIN = 24;
/** HUD-Topstreifen-Unterkante in Spielpixeln (hudAnchorBoxes: 13 + 19). */
const HUD_BAND_BOTTOM = 32;
/** Halbe Render-Ausdehnung des Pfeils: 16 px Textur x scale 1.35 -> 22 px. */
const ARROW_HALF = 11;
/** Oberkante des sicheren Rechtecks (= Unterkante HUD + halber Pfeil + 1 px). */
const SAFE_TOP = HUD_BAND_BOTTOM + ARROW_HALF + 1; // 44
const FAR = 1500; // Distanz der Truhe hinter dem View-Rand (Eckfaelle entlarven die Klemme)

const FORMATS = [
  { label: "640x360", cssW: 640, cssH: 360 },
  { label: "780x360", cssW: 780, cssH: 360 },
  { label: "1280x720", cssW: 1280, cssH: 720 },
];

/** Faelle, fuer die ein 2x-PNG-Crop entsteht (Format + Fall). */
const CROP_CASES = [
  { label: "640x360", id: "top" },
  { label: "640x360", id: "tl" },
  { label: "1280x720", id: "br" },
];

function angleDiffDeg(a, b) {
  const d = Math.atan2(Math.sin(a - b), Math.cos(a - b));
  return Math.abs(d) * 180 / Math.PI;
}

/** Soll-Randpunkt: Strahl Mitte->Truhe geschnitten mit dem sicheren Rechteck. */
function edgePoint(cx, cy, dx, dy, width, height) {
  const tx = dx > 0 ? (width - MARGIN - cx) / dx : dx < 0 ? (MARGIN - cx) / dx : Infinity;
  const ty = dy > 0 ? (height - MARGIN - cy) / dy : dy < 0 ? (SAFE_TOP - cy) / dy : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
}

/** Schneidet das Pfeilrechteck den HUD-Topstreifen? */
function hudOverlap(x, y) {
  return y - ARROW_HALF < HUD_BAND_BOTTOM;
}

ensureBuild();
mkdirSync("shots", { recursive: true });
const args = process.argv.slice(2);
const argVal = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const outFile = argVal("--out", "shots/m11-chest-arrow-r2-probe.json");
const shotsDir = argVal("--shots", null);
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const { chromium } = await loadPlaywright();
const server = await startServer();
const browser = await chromium.launch({
  args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
});
const errors = [];
const formats = [];

try {
  for (const fmt of FORMATS) {
    const context = await browser.newContext({ viewport: { width: fmt.cssW, height: fmt.cssH }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${fmt.label}: ${String(e)}`));
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${fmt.label}: ${m.text()}`); });
    await page.goto(`http://127.0.0.1:${server.port}/?debug=1&seed=101`);
    await startRun(page);
    const webglRenderer = await page.evaluate(() => {
      const g = window.__game;
      const gl = g.renderer?.gl ?? g.canvas.getContext("webgl2") ?? g.canvas.getContext("webgl");
      if (!gl) return "no-webgl";
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      return dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    });
    await page.evaluate(() => {
      window.__lf.god(true);
      window.__lf.autoPlay(false);
      window.__game.scene.getScene("run").teleport(1000, 1000);
    });
    await page.waitForTimeout(200);

    const CASES = [
      { id: "left", ox: -1, oy: 0 }, { id: "right", ox: 1, oy: 0 },
      { id: "top", ox: 0, oy: -1 }, { id: "bottom", ox: 0, oy: 1 },
      { id: "tl", ox: -1, oy: -1 }, { id: "tr", ox: 1, oy: -1 },
      { id: "bl", ox: -1, oy: 1 }, { id: "br", ox: 1, oy: 1 },
    ];
    const cases = [];
    for (const c of CASES) {
      const spawn = await page.evaluate(({ ox, oy, FAR: far }) => {
        const run = window.__game.scene.getScene("run");
        const cam = run.cameras.main;
        run.chests.clear();
        const view = cam.worldView;
        const wantX = view.centerX + ox * (view.width / 2 + far);
        const wantY = view.centerY + oy * (view.height / 2 + far);
        run.teleport(view.centerX - ox * 60, view.centerY - oy * 60);
        const chest = run.chests.spawn(wantX, wantY);
        // Tatsaechliche Position nach fairChestSpawn (Klemme/Zellensuche).
        return { wantX, wantY, x: chest.x, y: chest.y };
      }, { ...c, FAR });
      const samples = await page.evaluate(() => new Promise((resolve) => {
        const run = window.__game.scene.getScene("run");
        const cam = run.cameras.main;
        const arrow = run.chests["arrow"];
        const out = [];
        const onPost = () => {
          out.push({
            visible: arrow.visible, x: arrow.x, y: arrow.y, rot: arrow.rotation,
            wx: cam.worldView.x, wy: cam.worldView.y, ww: cam.worldView.width, wh: cam.worldView.height,
            zoom: cam.zoom, cw: cam.width, ch: cam.height,
          });
          if (out.length >= 24) { run.events.off("postupdate", onPost); resolve(out); }
        };
        run.events.on("postupdate", onPost);
      }));
      let maxAngle = 0, maxPosErr = 0, visibleSamples = 0, edgeOkAll = true, hudOkAll = true;
      let arrowScreen = null;
      for (const s of samples) {
        if (!s.visible) continue;
        visibleSamples += 1;
        const cx = s.cw / 2, cy = s.ch / 2;
        const sx = cx + (spawn.x - (s.wx + s.ww / 2)) * s.zoom;
        const sy = cy + (spawn.y - (s.wy + s.wh / 2)) * s.zoom;
        const expAngle = Math.atan2(sy - cy, sx - cx);
        const rx = cx + (s.x - cx) * s.zoom;
        const ry = cy + (s.y - cy) * s.zoom;
        if (!arrowScreen) arrowScreen = { x: rx, y: ry };
        maxAngle = Math.max(maxAngle, angleDiffDeg(Math.atan2(ry - cy, rx - cx), expAngle));
        const ideal = edgePoint(cx, cy, sx - cx, sy - cy, s.cw, s.ch);
        maxPosErr = Math.max(maxPosErr, Math.hypot(rx - ideal.x, ry - ideal.y));
        edgeOkAll &&= rx >= MARGIN - 2 && rx <= s.cw - MARGIN + 2 && ry >= MARGIN - 2 && ry <= s.ch - MARGIN + 2;
        hudOkAll &&= !hudOverlap(rx, ry);
      }
      const ok = visibleSamples === samples.length && maxAngle <= TOLERANCE_DEG && maxPosErr <= MARGIN && edgeOkAll && hudOkAll;
      cases.push({
        id: c.id,
        requested: { x: Math.round(spawn.wantX), y: Math.round(spawn.wantY) },
        actualChest: { x: Math.round(spawn.x), y: Math.round(spawn.y) },
        visibleSamples,
        samples: samples.length,
        maxAngleDeg: Math.round(maxAngle * 100) / 100,
        maxPosErrPx: Math.round(maxPosErr * 10) / 10,
        edgeOk: edgeOkAll,
        hudOk: hudOkAll,
        ok,
      });
      if (shotsDir && CROP_CASES.some((cc) => cc.label === fmt.label && cc.id === c.id) && arrowScreen) {
        // Screenshot-clip ist in CSS-Pixeln, arrowScreen in Kamera-Pixeln.
        // Bei 1280x720 ist die Kamera logisch 640x360 (GAME_SCALE 2) — ohne
        // diesen Faktor lag der Crop neben dem Pfeil (Werkzeug-Defekt K4).
        const camW = samples[0]?.cw || fmt.cssW;
        const k = fmt.cssW / camW;
        const half = 40;
        const ax = arrowScreen.x * k;
        const ay = arrowScreen.y * k;
        const x = Math.max(0, Math.min(fmt.cssW - half * 2, Math.round(ax - half)));
        const y = Math.max(0, Math.min(fmt.cssH - half * 2, Math.round(ay - half)));
        await page.screenshot({ path: `${shotsDir}/${fmt.label}-${c.id}-2x.png`, clip: { x, y, width: half * 2, height: half * 2 } });
      }
    }

    // ---- Zoom-Fall: Boss-Intro-Puls 1.14, Truhe 10 px hinter dem sichtbaren Rand.
    await page.evaluate(() => window.__game.scene.getScene("run").cameras.main.setZoom(1.14));
    await page.waitForTimeout(80);
    const zoom = await page.evaluate(() => new Promise((resolve) => {
      const run = window.__game.scene.getScene("run");
      const cam = run.cameras.main;
      run.chests.clear();
      const view = cam.worldView;
      const chest = run.chests.spawn(view.x + view.width + 10, view.centerY);
      const arrow = run.chests["arrow"];
      const out = [];
      const onPost = () => {
        out.push({ visible: arrow.visible, x: arrow.x, y: arrow.y, rot: arrow.rotation,
          wx: cam.worldView.x, wy: cam.worldView.y, ww: cam.worldView.width, wh: cam.worldView.height,
          zoom: cam.zoom, cw: cam.width, ch: cam.height });
        if (out.length >= 12) { run.events.off("postupdate", onPost); cam.setZoom(1); resolve({ samples: out, chestX: chest.x, chestY: chest.y }); }
      };
      run.events.on("postupdate", onPost);
    }));
    {
      let vis = 0, angle = 0, posErr = 0, edgeOk = true, hudOk = true;
      for (const s of zoom.samples) {
        if (!s.visible) continue;
        vis += 1;
        const cx = s.cw / 2, cy = s.ch / 2;
        const sx = cx + (zoom.chestX - (s.wx + s.ww / 2)) * s.zoom;
        const sy = cy + (zoom.chestY - (s.wy + s.wh / 2)) * s.zoom;
        const expAngle = Math.atan2(sy - cy, sx - cx);
        const rx = cx + (s.x - cx) * s.zoom;
        const ry = cy + (s.y - cy) * s.zoom;
        angle = Math.max(angle, angleDiffDeg(Math.atan2(ry - cy, rx - cx), expAngle));
        const ideal = edgePoint(cx, cy, sx - cx, sy - cy, s.cw, s.ch);
        posErr = Math.max(posErr, Math.hypot(rx - ideal.x, ry - ideal.y));
        edgeOk &&= rx >= MARGIN - 2 && rx <= s.cw - MARGIN + 2 && ry >= MARGIN - 2 && ry <= s.ch - MARGIN + 2;
        hudOk &&= !hudOverlap(rx, ry);
      }
      cases.push({
        id: "zoom1.14",
        requested: { x: Math.round(zoom.chestX), y: Math.round(zoom.chestY) },
        actualChest: { x: Math.round(zoom.chestX), y: Math.round(zoom.chestY) },
        visibleSamples: vis,
        samples: zoom.samples.length,
        maxAngleDeg: Math.round(angle * 100) / 100,
        maxPosErrPx: Math.round(posErr * 10) / 10,
        edgeOk,
        hudOk,
        ok: vis >= 6 && angle <= TOLERANCE_DEG && posErr <= MARGIN && edgeOk && hudOk,
      });
    }

    // ---- Eintritts-Fall: Spieler laeuft zur Truhe, Pfeil muss im Inset ausgehen.
    const disappear = await page.evaluate(() => new Promise((resolve) => {
      const run = window.__game.scene.getScene("run");
      const cam = run.cameras.main;
      run.chests.clear();
      const view = cam.worldView;
      const chest = run.chests.spawn(view.x + view.width + 300, view.centerY);
      const cx = chest.x, cy = chest.y;
      const arrow = run.chests["arrow"];
      const out = [];
      let n = 0;
      const onPost = () => {
        const v = cam.worldView;
        const inside = cx > v.x + 8 && cx < v.x + v.width - 8 && cy > v.y + 8 && cy < v.y + v.height - 8;
        out.push({ visible: arrow.visible, inside });
        if (++n >= 14) { run.events.off("postupdate", onPost); resolve(out); }
        else run.teleport(run.posX + 40, run.posY);
      };
      run.events.on("postupdate", onPost);
    }));
    {
      const insideSamples = disappear.filter((s) => s.inside);
      const visibleWhileInside = insideSamples.filter((s) => s.visible).length;
      const ok = disappear[0]?.visible === true && visibleWhileInside <= 1 && insideSamples.length >= 2;
      cases.push({
        id: "disappear",
        requested: { x: 0, y: 0 },
        actualChest: { x: 0, y: 0 },
        visibleSamples: disappear[0]?.visible ? 1 : 0,
        samples: disappear.length,
        maxAngleDeg: null,
        maxPosErrPx: null,
        edgeOk: true,
        hudOk: true,
        insideSamples: insideSamples.length,
        visibleWhileInside,
        ok,
      });
    }

    formats.push({
      label: fmt.label,
      internal: `${fmt.cssW}x${fmt.cssH}`,
      webglRenderer,
      toleranceDeg: TOLERANCE_DEG,
      safeTopPx: SAFE_TOP,
      cases,
      ok: cases.every((c) => c.ok),
    });
    await context.close();
  }
} finally {
  await browser.close();
  server.stop();
}

const report = {
  schema: "m11-chest-arrow-r2/v1",
  sampling: "POST_UPDATE",
  generatedAt: new Date().toISOString(),
  toleranceDeg: TOLERANCE_DEG,
  marginPx: MARGIN,
  hudBandBottomPx: HUD_BAND_BOTTOM,
  safeTopPx: SAFE_TOP,
  formats,
  verdict: {
    allCasesOk: formats.every((f) => f.ok),
    jsErrors: errors.length,
    passed: formats.every((f) => f.ok) && errors.length === 0,
  },
  errors,
};
writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  outFile,
  passed: report.verdict.passed,
  formats: formats.map((f) => ({
    label: f.label,
    ok: f.ok,
    fails: f.cases.filter((c) => !c.ok).map((c) => ({
      id: c.id, vis: c.visibleSamples, ang: c.maxAngleDeg, pos: c.maxPosErrPx, edge: c.edgeOk, hud: c.hudOk,
    })),
  })),
  jsErrors: errors.length,
}));

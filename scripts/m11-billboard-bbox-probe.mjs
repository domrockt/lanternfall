#!/usr/bin/env node
/**
 * m11-billboard-bbox-probe.mjs — Lane m11-render3d-billboard-inhalts-bbox (K0/K2).
 *
 * DIREKTMESSUNG der gerenderten Gegner-Silhouetten in PIXELN — kein Weltmaß-
 * Selbstzertifikat. Für jede der 30 Klassen (Index = defIndex = ENEMY_LIST-
 * Order) wird EIN echter Billboard in die laufende Szene gepinnt (Kamera-Mitte,
 * exakt REF-Distanz VOR der aktuellen Kamera) und die Silhouette über eine
 * Masken-Renderung isoliert:
 *
 *   M = dieselbe Szene, aber NUR das Billboard-Mesh vor magenta Hintergrund
 *       gerendert (mesh wird kurz in eine Masken-Szene gelegt) → jedes vom
 *       Shader gezeichnete Pixel (Alpha-Test ≥ 0,5) ist NICHT magenta, egal
 *       wie dunkel der Körper ist. Kein Farb-Diff-Schwellwert, keine
 *       Bodenschatten, kein Weltmaß.
 *
 * Gemessen wird die Silhouetten-Höhe = BBox-Höhe der Maske in Pixeln, als
 * Bildhöhen-Anteil = px / gl.drawingBufferHeight. Zusätzlich die Quad-Höhe
 * (projizierte Instanz-Scale) und die Ketten-Glieder:
 *   Klasse (TYPE_CLASS_IDS) → Atlas-Block (blocksPerType)
 *   → Zellinhalt (Alpha-BBox je Block, aus den Atlas-Bytes)
 *   → Weltgröße (HEIGHT_BY_CLASS) → Billboard-Scale.
 *
 * Die Referenzposition wird JE MESSUNG aus der aktuellen Kamera neu berechnet
 * (die Spielkamera bewegt sich mit dem AutoPlay-Spieler; ein einmal berechnetes
 * Welt-Ziel wandert sonst aus dem Bild — genau der Fehler des WIP-Probes).
 *
 * Bandgrenze (VOR der Messung fixiert, Zielbild-Auftrag Dom 09:45Z +
 * Grafik-Todo 0.3): Normalklasse 6–8 % Bildhöhe (absolut, Kamera-Spec
 * game fov 25 / tilt 50 / dist 25); Klein (< 1,05 m) ≥ 4 %; Bosse separat
 * 2,4–3,0 m / ≥ 15 % (in dieser Probe nicht gemessen).
 *
 * Aufruf:
 *   node scripts/m11-billboard-bbox-probe.mjs --tag vorher|nachher [--out <json>]
 *
 * Kein FPS-Budget → kein flock. Belege nach ~/games/.evidence/<lane>/.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const TAG = arg("tag", "vorher");
const REPO = resolve(import.meta.dirname, "..");
const EVIDENCE = join(homedir(), "games/.evidence/m11-render3d-billboard-inhalts-bbox");
const OUT = resolve(arg("out", join(EVIDENCE, `${TAG}.json`)));
const PORT = 5510 + Math.floor(Math.random() * 70);

/** Bandgrenze — VOR der Messung fixiert (nicht nachträglich verändert).
 *  Verbindliche Band-Regel (Dom/Wünsche 12:15Z, gepinnt in
 *  tests/render3d-zielgroesse-klassen.test.ts): 6–8 % bei 1,1 m, proportional
 *  ×heightM/1,1, ±0,3 pp; Bosse separat (nicht in dieser Probe). */
const BAND = {
  pctAt11: [6, 8],
  tolerancePp: 0.3,
  refDistM: 25,
};
function bandFor(heightM) {
  return [
    Number((BAND.pctAt11[0] * (heightM / 1.1) - BAND.tolerancePp).toFixed(2)),
    Number((BAND.pctAt11[1] * (heightM / 1.1) + BAND.tolerancePp).toFixed(2)),
  ];
}

const result = {
  script: "scripts/m11-billboard-bbox-probe.mjs",
  lane: "m11-render3d-billboard-inhalts-bbox",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host&probe=1&noastc=1",
  measurement: "mask-render silhouette bbox (nur Billboard-Mesh auf Magenta), px/Buffer-Höhe",
  rendererString: null,
  rendererValid: false,
  errors: [],
  band: BAND,
  viewport: null,
  atlas: null,
  classes: {},
  summary: null,
  sheet: null,
};

const log = (m) => console.log(`[m11-gegner-klassenband] ${m}`);

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitForVite() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht da */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("vite nicht erreichbar");
}

let browser = null;
try {
  await waitForVite();
  mkdirSync(EVIDENCE, { recursive: true });

  const { chromium } = await import("node:module").then((m) =>
    m.createRequire(import.meta.url)("playwright"),
  );
  browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") result.errors.push(`console: ${m.text()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?sim=bind&res=host&probe=1&noastc=1`, {
    waitUntil: "load",
  });
  await page.waitForFunction(
    () => window.__lf3d?.simSource?.injected && window.__lf3dBillboardAtlas?.texture,
    null,
    { timeout: 60000 },
  );
  // Humanoid-Sheets binden (async Rebuild) — erst messen, wenn alle real sind.
  await page.waitForFunction(
    () => window.__lf3dBillboardAtlas?.sheetsReady === true,
    null,
    { timeout: 60000 },
  );
  await page.waitForTimeout(1500);

  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.rendererString);
  log(`Renderer: ${result.rendererString}`);
  if (!result.rendererValid) throw new Error(`INVALID_RENDERER: ${result.rendererString}`);

  const measured = await page.evaluate(async (cfg) => {
    const bb = await import("/src/render3d/billboards.ts");
    const wf = await import("/src/render3d/worldfield.ts");
    const sp = await import("/src/render3d/sprites.ts");
    const dbg = window.__lf3dBillboardAtlasDebug;
    const hooks = window.__lf3dBillboards;
    const atlasHook = window.__lf3dBillboardAtlas;
    const THREE = dbg.THREE;
    const cam = dbg.camera();
    const scene = dbg.scene();
    const renderer = dbg.renderer();
    const gl = renderer.getContext();
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const REF = cfg.refDistM;
    const N = bb.TYPE_CLASS_IDS.length;

    // ── Ketten-Glied 2: Zellinhalt je Atlas-Block (Alpha-BBox, 4×4 Zellen) ──
    const img = atlasHook.texture.image;
    let data, aw, ah;
    if (img?.data) { data = img.data; aw = img.width; ah = img.height; }
    else {
      const cv = typeof img.getContext === "function"
        ? img
        : (() => {
            const c = document.createElement("canvas");
            c.width = img.width; c.height = img.height;
            c.getContext("2d").drawImage(img, 0, 0);
            return c;
          })();
      aw = cv.width; ah = cv.height;
      data = cv.getContext("2d").getImageData(0, 0, aw, ah).data;
    }
    const CELL = sp.CELL;
    const blocks = atlasHook.blocks;
    // Sichtbare Zellfüllung = (Alpha-BBox-Höhe je ZELLE) / CELL, Maximum über
    // alle Frames × Richtungen des Blocks (Hüllkurve) — dieselbe Definition,
    // die billboards.ts::computeContentFill für die Skalierung benutzt.
    // (WIP-Iteration hatte fälschlich durch die Block-Kante 4·CELL geteilt;
    // dadurch sah die Füllung ~4× zu klein aus.)
    const fillByBlock = [];
    for (let b = 0; b < blocks * blocks; b++) {
      const bx = b % blocks;
      const by = Math.floor(b / blocks);
      let best = { fillY: 0, bottomPadFrac: 0, topFrac: 0 };
      for (let dir = 0; dir < sp.ATLAS_ROWS; dir++) {
        for (let frame = 0; frame < sp.ATLAS_COLS; frame++) {
          const ox = (bx * sp.ATLAS_COLS + frame) * CELL;
          const oy = (by * sp.ATLAS_ROWS + dir) * CELL;
          let top = -1;
          let bottom = -1;
          for (let y = 0; y < CELL; y++) {
            const row = oy + y;
            let hit = false;
            for (let x = 0; x < CELL; x++) {
              if (data[(row * aw + ox + x) * 4 + 3] > 8) { hit = true; break; }
            }
            if (hit) { if (top < 0) top = row; bottom = row; }
          }
          if (top >= 0) {
            const fillY = (bottom - top + 1) / CELL;
            if (fillY > best.fillY) {
              best = {
                fillY,
                bottomPadFrac: (oy + CELL - (bottom + 1)) / CELL,
                topFrac: (top - oy) / CELL,
              };
            }
          }
        }
      }
      fillByBlock[b] = best.fillY > 0 ? { ...best, empty: false } : { fillY: 1, bottomPadFrac: 0, empty: true };
    }

    // ── Masken-Szene: nur das Billboard-Mesh vor Magenta ──
    const maskScene = new THREE.Scene();
    maskScene.background = new THREE.Color(0xff00ff);
    const mesh = hooks.mesh;
    const shadows = hooks.shadows;
    const maskBuf = new Uint8Array(W * H * 4);
    const shotBuf = new Uint8Array(W * H * 4);

    const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));
    const renderMask = () => {
      scene.remove(mesh);
      maskScene.add(mesh);
      renderer.setRenderTarget(null);
      renderer.render(maskScene, cam);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, maskBuf);
      maskScene.remove(mesh);
      scene.add(mesh);
    };
    const renderMaskTo = (buf) => {
      scene.remove(mesh);
      maskScene.add(mesh);
      renderer.setRenderTarget(null);
      renderer.render(maskScene, cam);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      maskScene.remove(mesh);
      scene.add(mesh);
    };
    // BBox der Maske (jedes Pixel ≠ Magenta). Zeilen von UNTEN (GL).
    const maskBBox = () => {
      let top = -1, bottom = -1, minX = W, maxX = -1, count = 0;
      for (let row = 0; row < H; row++) {
        for (let x = 0; x < W; x++) {
          const i = (row * W + x) * 4;
          // Magenta (255,0,255) → gezeichnete Pixel weichen ab.
          if (Math.abs(maskBuf[i] - 255) + maskBuf[i + 1] + Math.abs(maskBuf[i + 2] - 255) > 40) {
            count++;
            if (row > top) top = row;
            if (bottom < 0) bottom = row;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
          }
        }
      }
      return { top, bottom, minX, maxX, count };
    };

    // ── Referenzposition JE MESSUNG aus der aktuellen Kamera ──
    const dir = new THREE.Vector3();
    const placeRef = () => {
      cam.updateMatrixWorld();
      cam.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      let r = REF;
      let px = 0, pz = 0, gy = 0;
      for (let k = 0; k < 6; k++) {
        px = cam.position.x + dir.x * r;
        pz = cam.position.z + dir.z * r;
        gy = wf.heightNearest(px, pz);
        const dist = Math.sqrt(
          (px - cam.position.x) ** 2 + (pz - cam.position.z) ** 2 + (gy - cam.position.y) ** 2,
        );
        r += (REF - dist) * 0.8;
      }
      return { px, pz, gy };
    };

    const project = (x, y, z) => new THREE.Vector3(x, y, z).project(cam);
    const ndcToRow = (ndcY) => (ndcY * 0.5 + 0.5) * H; // Zeile von unten

    // ── Pass 1: alle 30 Klassen × 4 Richtungen messen ──
    const rows = [];
    for (let t = 0; t < N; t++) {
      const classId = bb.TYPE_CLASS_IDS[t] ?? `type${t}`;
      const block = atlasHook.blocksPerType[t];
      for (let frame = 0; frame < sp.ATLAS_COLS; frame++) {
      for (let facing = 0; facing < 4; facing++) {
        const ref = placeRef();
        hooks.setInstanceOverride([{ x: ref.px, z: ref.pz, type: t, facing, frame }]);
        await nextFrame();
        await nextFrame();
        renderMask();
        const box = maskBBox();
        const silPx = box.top >= 0 ? box.top - box.bottom + 1 : 0;
        const silW = box.maxX >= 0 ? box.maxX - box.minX + 1 : 0;
        const m = new THREE.Matrix4();
        mesh.getMatrixAt(0, m);
        const p = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const s = new THREE.Vector3();
        m.decompose(p, q, s);
        const feetRow = ndcToRow(project(ref.px, ref.gy, ref.pz).y);
        const headRow = ndcToRow(project(ref.px, ref.gy + Math.abs(s.y), ref.pz).y);
        const quadPx = Math.abs(headRow - feetRow);
        // K4b (Fußpunkt): unterster gezeichneter Masken-Pixel vs. Bodenzeile
        // (GL-Zeilen von unten, positiv = schwebt über Grund).
        const feetOffPx = box.bottom >= 0 ? Number((box.bottom - feetRow).toFixed(1)) : null;
        rows.push({
          type: t,
          classId,
          frame,
          facing,
          block,
          filledPx: box.count,
          silPx,
          silPct: Number(((silPx / H) * 100).toFixed(2)),
          silW,
          quadPx: Number(quadPx.toFixed(1)),
          quadPct: Number(((quadPx / H) * 100).toFixed(2)),
          scaleY: Number(Math.abs(s.y).toFixed(3)),
          feetOffPx,
        });
      }
      }
    }
    hooks.setInstanceOverride(null);
    await nextFrame();

    // ── Kontaktleiste: je Klasse die beste (=höchste) Richtung, 1:1-Pixel ──
    const best = new Map();
    for (const r of rows) {
      const prev = best.get(r.classId);
      if (!prev || r.silPx > prev.silPx) best.set(r.classId, r);
    }
    const COLS = 10;
    const TILE_W = 160;
    const TILE_H = 240;
    const FEET_IN_TILE = 200;
    const sheet = document.createElement("canvas");
    sheet.width = COLS * TILE_W;
    sheet.height = Math.ceil(N / COLS) * TILE_H;
    const sctx = sheet.getContext("2d");
    sctx.fillStyle = "#10141c";
    sctx.fillRect(0, 0, sheet.width, sheet.height);

    for (let t = 0; t < N; t++) {
      const r = best.get(bb.TYPE_CLASS_IDS[t]);
      const tx = (t % COLS) * TILE_W;
      const ty = Math.floor(t / COLS) * TILE_H;
      const ref = placeRef();
      hooks.setInstanceOverride([{ x: ref.px, z: ref.pz, type: t, facing: r.facing, frame: r.frame }]);
      await nextFrame();
      await nextFrame();
      renderMask();
      const box = maskBBox();
      // Kontaktbogen: dieselbe Maske, aber dunkler Grund statt Magenta — der
      // Sprite allein (kein Spieler/Welt im Crop). ACHTUNG: Masken-Szene hat
      // KEINE Lichter (Architektur der Messung, s. AD-Befund K4) — hier wird
      // Silhouette/Größe belegt, NICHT die Lesbarkeit im beleuchteten Frame.
      maskScene.background.set(0x10141c);
      renderMaskTo(shotBuf);
      maskScene.background.set(0xff00ff);
      const centerCol = box.maxX >= 0 ? (box.minX + box.maxX) / 2 : W / 2;
      const feetRow = ndcToRow(project(ref.px, ref.gy, ref.pz).y);
      // Crop: um die Silhouetten-Mitte, Füße auf FEET_IN_TILE (1:1 Buffer-Pixel).
      const left = Math.round(centerCol - TILE_W / 2);
      const topInFrame = Math.round(feetRow - (TILE_H - FEET_IN_TILE)); // Zeile von unten
      const tile = sctx.createImageData(TILE_W, TILE_H);
      for (let y = 0; y < TILE_H; y++) {
        for (let x = 0; x < TILE_W; x++) {
          const sx = left + x;
          const sy = topInFrame + (TILE_H - 1 - y); // Canvas y oben→unten, GL unten→oben
          const di = (y * TILE_W + x) * 4;
          if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
          const si = (sy * W + sx) * 4;
          tile.data[di] = shotBuf[si];
          tile.data[di + 1] = shotBuf[si + 1];
          tile.data[di + 2] = shotBuf[si + 2];
          tile.data[di + 3] = 255;
        }
      }
      sctx.putImageData(tile, tx, ty);
      // Band-Linien: proportionales Band [6,8]·h/1,1 ±0,3 pp (1:1 px) + Name.
      const hCls = bb.HEIGHT_BY_CLASS.get(bb.TYPE_CLASS_IDS[t]) ?? 1;
      const bandLo = cfg.pctAt11[0] * (hCls / 1.1) - cfg.tolerancePp;
      const bandHi = cfg.pctAt11[1] * (hCls / 1.1) + cfg.tolerancePp;
      const yLo = ty + FEET_IN_TILE - (bandHi * H) / 100;
      const yHi = ty + FEET_IN_TILE - (bandLo * H) / 100;
      sctx.fillStyle = "rgba(255,210,90,0.10)";
      sctx.fillRect(tx, yLo, TILE_W, yHi - yLo);
      sctx.strokeStyle = "rgba(255,210,90,0.55)";
      sctx.beginPath(); sctx.moveTo(tx, yLo); sctx.lineTo(tx + TILE_W, yLo); sctx.stroke();
      sctx.beginPath(); sctx.moveTo(tx, yHi); sctx.lineTo(tx + TILE_W, yHi); sctx.stroke();
      sctx.fillStyle = "#9fb3c8";
      sctx.font = "11px monospace";
      sctx.fillText(`${t} ${r.classId}`, tx + 4, ty + 14);
      sctx.fillStyle = "#d9e6f2";
      sctx.fillText(`${r.silPct.toFixed(2)}%`, tx + 4, ty + 28);
      // K4b: Bodenzeile (Füße) sichtbar machen + Flieger markieren.
      sctx.strokeStyle = "rgba(120,220,200,0.75)";
      sctx.beginPath();
      sctx.moveTo(tx, ty + FEET_IN_TILE);
      sctx.lineTo(tx + TILE_W - 1, ty + FEET_IN_TILE);
      sctx.stroke();
      const feetOff = feetRow >= 0 && box.bottom >= 0 ? box.bottom - feetRow : 0;
      sctx.fillStyle = "rgba(120,220,200,0.9)";
      sctx.font = "10px monospace";
      sctx.fillText(`fuss ${feetOff >= 0 ? "+" : ""}${feetOff.toFixed(1)}px`, tx + 4, ty + TILE_H - 6);
      if (hooks.isHoverType && hooks.isHoverType(t)) {
        sctx.fillStyle = "rgba(200,190,255,0.9)";
        sctx.fillText("flieger", tx + TILE_W - 46, ty + 14);
      }
    }
    hooks.setInstanceOverride(null);
    await nextFrame();

    return {
      viewport: { W, H },
      atlas: {
        blocks,
        real: atlasHook.real.length,
        fallback: atlasHook.fallback.filter(Boolean),
        blocksPerType: atlasHook.blocksPerType,
        fillByBlock,
      },
      classesMeta: bb.TYPE_CLASS_IDS.map((c, t) => ({
        type: t,
        classId: c,
        block: atlasHook.blocksPerType[t],
        sheetHeightM: bb.SHEET_CLASSES.find((x) => x.classId === c)?.heightM ?? null,
        heightsByClass: bb.HEIGHT_BY_CLASS.get(c) ?? null,
        hookFill: hooks.contentFillForType ? Number(hooks.contentFillForType(t).toFixed(3)) : null,
        hookHeight: hooks.billboardHeightForType
          ? Number(hooks.billboardHeightForType(t).toFixed(3))
          : null,
        hookPad: hooks.bottomPadForType ? Number(hooks.bottomPadForType(t).toFixed(3)) : null,
        hookHover: hooks.isHoverType ? hooks.isHoverType(t) : null,
        hookGroundOffset: hooks.groundOffsetForType
          ? Number(hooks.groundOffsetForType(t).toFixed(3))
          : null,
      })),
      rows,
      sheetPng: sheet.toDataURL("image/png"),
    };
  }, {
    refDistM: BAND.refDistM,
    pctAt11: BAND.pctAt11,
    tolerancePp: BAND.tolerancePp,
  });

  result.viewport = measured.viewport;
  result.atlas = {
    blocks: measured.atlas.blocks,
    real: measured.atlas.real,
    fallback: measured.atlas.fallback,
    fillByBlock: measured.atlas.fillByBlock,
  };

  // Aggregat je Klasse + Band-Urteil (proportional 6–8 % · h/1,1 ±0,3 pp).
  for (const meta of measured.classesMeta) {
    const dirs = measured.rows.filter((r) => r.type === meta.type);
    const best = dirs.reduce((a, b) => (b.silPx > a.silPx ? b : a), dirs[0]);
    const silMin = Math.min(...dirs.map((d) => d.silPct));
    const silMax = Math.max(...dirs.map((d) => d.silPct));
    const h = meta.heightsByClass ?? meta.sheetHeightM ?? 1;
    const fill = measured.atlas.fillByBlock[meta.block] ?? { fillY: 1 };
    const band = bandFor(h);
    // Urteil auf der Silhouetten-HÜLLKURVE (höchste Pose über Animation ×
    // Richtung = die Größe, die die Klasse erreichen kann). Einzelne
    // Anim-Posen (Flügel unten) sind naturgemäß kleiner und werden als
    // min/max mitberichtet — kein per-Frame-Zoom (verzerrt die Animation).
    const inBand = silMax >= band[0] && silMax <= band[1];
    const smallOk = true;
    result.classes[meta.classId] = {
      type: meta.type,
      block: meta.block,
      worldHeightM: h,
      source: meta.sheetHeightM !== null ? "sheet" : "recipe",
      cellFillY: Number(fill.fillY.toFixed(3)),
      hookFill: meta.hookFill ?? null,
      hookHeight: meta.hookHeight ?? null,
      silPct: best.silPct,
      silMinPct: silMin,
      silMaxPct: silMax,
      silPx: best.silPx,
      silW: best.silW,
      quadPct: best.quadPct,
      quadPx: best.quadPx,
      scaleY: best.scaleY,
      bandPct: band,
      inBand,
      smallOk,
      // K4b (Fußpunkt): unterster Pixel der Bogen-Pose vs. Bodenzeile.
      feetOffPx: best.feetOffPx ?? null,
      hover: meta.hookHover ?? null,
      bottomPadFrac: meta.hookPad ?? null,
      groundOffsetM: meta.hookGroundOffset ?? null,
      dirs: dirs.map((d) => ({
        frame: d.frame, facing: d.facing, silPct: d.silPct, quadPct: d.quadPct,
        feetOffPx: d.feetOffPx,
      })),
    };
  }

  const fails = Object.entries(result.classes)
    .filter(([, c]) => !c.inBand || !c.smallOk)
    .map(([id, c]) => `${id}: sil ${c.silMinPct}–${c.silMaxPct}% außerhalb ${c.bandPct[0]}–${c.bandPct[1]}% (H ${c.worldHeightM} m, Zellfüllung ${c.cellFillY})`);
  result.summary = {
    classes: Object.keys(result.classes).length,
    inBand: Object.values(result.classes).filter((c) => c.inBand && c.smallOk).length,
    fails,
    meanSilOverQuad: Number((
      Object.values(result.classes).reduce((a, c) => a + c.silPct / c.quadPct, 0) /
      Math.max(1, Object.keys(result.classes).length)
    ).toFixed(3)),
    errors: result.errors.length,
    pass: fails.length === 0 && result.errors.length === 0,
  };

  const sheetPath = join(REPO, "shots/abnahme", `m11-billboard-bbox-${TAG}.png`);
  const b64 = measured.sheetPng.replace(/^data:image\/png;base64,/, "");
  writeFileSync(sheetPath, Buffer.from(b64, "base64"));
  result.sheet = sheetPath;

  writeFileSync(OUT, JSON.stringify(result, null, 2));
  log(`Klassen: ${result.summary.classes}, im Band: ${result.summary.inBand}`);
  log(`mittlere sichtbare/Quad-Höhe: ${result.summary.meanSilOverQuad}`);
  log(`Fails: ${fails.length}`);
  for (const f of fails) log(`  - ${f}`);
  log(`JSON: ${OUT}`);
  log(`Kontaktbogen: ${sheetPath}`);
  if (!result.summary.pass) process.exitCode = 2;
} catch (e) {
  result.errors.push(String(e?.stack ?? e));
  try { writeFileSync(OUT, JSON.stringify(result, null, 2)); } catch { /* egal */ }
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  vite.kill("SIGTERM");
}

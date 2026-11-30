#!/usr/bin/env node
/**
 * m11-gegner-klassenband-probe.mjs — Lane m11-render3d-gegner-klassenband (K1/K4).
 *
 * DIREKTMESSUNG der gerenderten Gegner-Silhouetten in PIXELN — kein Weltmaß-
 * Selbstzertifikat. Für jede der 30 Klassen (Index = defIndex = ENEMY_LIST-
 * Order, Seed der Sim fix) wird EIN echter Frame der laufenden Szene gerendert
 * (echte Kamera `game`, echter Renderer, echter Billboard-Atlas) und die
 * sichtbare Silhouette über Pixel-Diff isoliert:
 *
 *   A = render mit genau EINER gepinnten Instanz der Klasse (Kamera-Mitte,
 *       exakt REF-Distanz zur Kamera) — Muster wie die Klassenbogen-Probe;
 *   B = identischer Frame, NUR das Billboard-Mesh (inkl. Kontakt-Ellipse)
 *       auf count=0 → Differenz = exakt Silhouette (+ Bodenschatten).
 *
 * Beide Renders laufen synchron im selben JS-Task: Szene/Animation/Uhr sind
 * zwischen A und B bitgleich, der Diff enthält NUR die Klasse.
 *
 * Gemessen wird die Silhouettenhöhe in Pixeln = oberste Diff-Zeile − projizierte
 * Fuß-Zeile (Bodenschatten liegt UNTER den Füßen und zählt nicht mit), als
 * Bildhöhen-Anteil = px / gl.drawingBufferHeight. Zusätzlich die Quad-Höhe
 * (Instanz-Matrix) und die Ketten-Glieder:
 *   Klasse (TYPE_CLASS_IDS) → Atlas-Block (blocksPerType)
 *   → Zellinhalt (Alpha-BBox je Block, aus den Atlas-Bytes)
 *   → Weltgröße (HEIGHT_BY_CLASS) → Billboard-Scale.
 *
 * Bandgrenze (VOR der Messung fixiert, Wünsche 12:15Z / Lane
 * m11-render3d-zielgroesse-klassen, gemergt): proportionale Normalklasse
 * 6–8 % × heightM/1,1, Toleranz ±0,3 pp; Klein (<1,05 m) zusätzlich ≥ 4 %;
 * Bosse separat 2,4–3,0 m / ≥ 15 % (in dieser Probe nicht gemessen).
 *
 * Aufruf:
 *   node scripts/m11-gegner-klassenband-probe.mjs --tag vorher|nachher [--out <json>]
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
const EVIDENCE = join(homedir(), "games/.evidence/m11-render3d-gegner-klassenband");
const OUT = resolve(arg("out", join(EVIDENCE, `${TAG}.json`)));
const PORT = 5510 + Math.floor(Math.random() * 70);

/** Bandgrenze — VOR der Messung fixiert (nicht nachträglich verändert). */
const BAND = {
  pctAt11M: [6, 8],
  tolerancePp: 0.3,
  smallHeightM: 1.05,
  smallPctMin: 4,
  refDistM: 25,
};
function bandFor(heightM) {
  return [
    Number((BAND.pctAt11M[0] * (heightM / 1.1) - BAND.tolerancePp).toFixed(2)),
    Number((BAND.pctAt11M[1] * (heightM / 1.1) + BAND.tolerancePp).toFixed(2)),
  ];
}

const result = {
  script: "scripts/m11-gegner-klassenband-probe.mjs",
  lane: "m11-render3d-gegner-klassenband",
  tag: TAG,
  at: new Date().toISOString(),
  entry: "src/render3d/index.html?sim=bind&res=host&probe=1&noastc=1",
  measurement: "pixel-diff silhouette (A=1 Instanz, B=mesh.count 0), px/Buffer-Höhe",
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
      // ImageBitmap/HTMLImage/Canvas: einheitlich über ein 2D-Canvas lesen.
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
    const blockEdge = CELL * sp.ATLAS_COLS;
    const fillByBlock = [];
    for (let b = 0; b < blocks * blocks; b++) {
      const bx = b % blocks;
      const by = Math.floor(b / blocks);
      let top = Infinity;
      let bottom = -Infinity;
      for (let dir = 0; dir < sp.ATLAS_ROWS; dir++) {
        for (let frame = 0; frame < sp.ATLAS_COLS; frame++) {
          const ox = (bx * sp.ATLAS_COLS + frame) * CELL;
          const oy = (by * sp.ATLAS_ROWS + dir) * CELL;
          for (let y = 0; y < CELL; y++) {
            const row = oy + y;
            let hit = false;
            for (let x = 0; x < CELL; x++) {
              if (data[(row * aw + ox + x) * 4 + 3] > 8) { hit = true; break; }
            }
            if (hit) { if (row < top) top = row; if (row > bottom) bottom = row; }
          }
        }
      }
      const empty = !Number.isFinite(top);
      const blockTop = by * blockEdge;
      fillByBlock[b] = empty
        ? { fillY: 1, bottomPadFrac: 0, empty: true }
        : {
            fillY: (bottom - top + 1) / blockEdge,
            bottomPadFrac: (blockTop + blockEdge - (bottom + 1)) / blockEdge,
            topFrac: (top - blockTop) / blockEdge,
            empty: false,
          };
    }

    // ── Referenzposition: Kamera-Mitte, 3D-Distanz exakt REF ──
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    let r = REF;
    let px = 0;
    let pz = 0;
    let gy = 0;
    for (let k = 0; k < 5; k++) {
      px = cam.position.x + dir.x * r;
      pz = cam.position.z + dir.z * r;
      gy = wf.heightNearest(px, pz);
      const dist = Math.sqrt((px - cam.position.x) ** 2 + (pz - cam.position.z) ** 2 + (gy - cam.position.y) ** 2);
      r += (REF - dist) * 0.9;
    }

    const mesh = hooks.mesh;
    const shadows = hooks.shadows;
    const A = new Uint8Array(W * H * 4);
    const B = new Uint8Array(W * H * 4);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const project = (x, y, z) => new THREE.Vector3(x, y, z).project(cam);
    const ndcToRow = (ndcY) => (ndcY * 0.5 + 0.5) * H; // Zeile von unten
    const ndcToCol = (ndcX) => (ndcX * 0.5 + 0.5) * W;

    const renderInto = (buf) => {
      renderer.setRenderTarget(null);
      renderer.render(scene, cam);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    };
    const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));

    const rows = [];
    const FEET_NDC_Y = (() => {
      const f = project(px, gy, pz);
      return f.y;
    })();
    const feetRow = ndcToRow(FEET_NDC_Y);
    const col = ndcToCol(project(px, gy, pz).x);

    for (let t = 0; t < N; t++) {
      const classId = bb.TYPE_CLASS_IDS[t] ?? `type${t}`;
      const block = atlasHook.blocksPerType[t];
      // 4 Richtungen (frame 0) — die Klasse ist so hoch wie ihre höchste Pose.
      for (let facing = 0; facing < 4; facing++) {
        hooks.setInstanceOverride([
          { x: px, z: pz, type: t, facing, frame: 0 },
        ]);
        await nextFrame();
        await nextFrame();

        const cnt = mesh.count;
        const scnt = shadows.count;
        renderInto(A);
        mesh.count = 0;
        shadows.count = 0;
        renderInto(B);
        mesh.count = cnt;
        shadows.count = scnt;

        // Silhouette: oberste Diff-Zeile über den Füßen.
        let topRow = -1;
        let changed = 0;
        let minCol = W;
        let maxCol = -1;
        const yFrom = Math.max(0, Math.floor(feetRow) + 2); // Schatten liegt darunter
        for (let row = yFrom; row < H; row++) {
          for (let x = 0; x < W; x++) {
            const i = (row * W + x) * 4;
            if (
              Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) +
              Math.abs(A[i + 2] - B[i + 2]) > 24
            ) {
              changed++;
              if (row > topRow) topRow = row;
              if (x < minCol) minCol = x;
              if (x > maxCol) maxCol = x;
            }
          }
        }
        const silPx = topRow >= 0 ? topRow - feetRow : 0;
        mesh.getMatrixAt(0, m);
        m.decompose(p, q, s);
        const quadPx =
          (Math.abs(ndcToRow(project(px, gy + Math.abs(s.y), pz).y) - feetRow));
        rows.push({
          type: t,
          classId,
          facing,
          block,
          filledPx: changed,
          silPx: Number(silPx.toFixed(1)),
          silPct: Number(((silPx / H) * 100).toFixed(2)),
          quadPx: Number(quadPx.toFixed(1)),
          quadPct: Number(((quadPx / H) * 100).toFixed(2)),
          scaleY: Number(Math.abs(s.y).toFixed(3)),
          footY: Number((gy + Math.abs(s.y) - p.y).toFixed(3)),
          // Zeile 0 in Atlas = oben: sichtbare Weltspitze über projiziertem Fuß
          topColPx: maxCol >= 0 ? maxCol - minCol + 1 : 0,
        });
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
      hooks.setInstanceOverride([
        { x: px, z: pz, type: t, facing: r.facing, frame: 0 },
      ]);
      await nextFrame();
      await nextFrame();
      const cnt = mesh.count;
      const scnt = shadows.count;
      renderInto(A);
      mesh.count = 0;
      shadows.count = 0;
      renderInto(B);
      mesh.count = cnt;
      shadows.count = scnt;

      // 1:1-Crop: um die projizierte Mittellinie, Füße auf FEET_IN_TILE.
      const left = Math.round(col - TILE_W / 2);
      const topInFrame = Math.round(feetRow - (TILE_H - FEET_IN_TILE)); // Zeile von unten
      const tile = sctx.createImageData(TILE_W, TILE_H);
      for (let y = 0; y < TILE_H; y++) {
        for (let x = 0; x < TILE_W; x++) {
          const sx = left + x;
          const sy = topInFrame + (TILE_H - 1 - y); // Canvas y oben→unten, GL unten→oben
          if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
          const si = (sy * W + sx) * 4;
          const di = (y * TILE_W + x) * 4;
          tile.data[di] = A[si];
          tile.data[di + 1] = A[si + 1];
          tile.data[di + 2] = A[si + 2];
          tile.data[di + 3] = 255;
        }
      }
      sctx.putImageData(tile, tx, ty);
      // Band-Linien 6 % / 8 % der FRAME-Höhe (1:1 px) + Klassenname.
      const y6 = ty + FEET_IN_TILE - (cfg.pctAt11M[0] * H) / 100;
      const y8 = ty + FEET_IN_TILE - (cfg.pctAt11M[1] * H) / 100;
      sctx.strokeStyle = "rgba(255,255,255,0.22)";
      sctx.beginPath(); sctx.moveTo(tx, y6); sctx.lineTo(tx + TILE_W, y6); sctx.stroke();
      sctx.strokeStyle = "rgba(255,210,90,0.55)";
      sctx.beginPath(); sctx.moveTo(tx, y8); sctx.lineTo(tx + TILE_W, y8); sctx.stroke();
      sctx.fillStyle = "#9fb3c8";
      sctx.font = "11px monospace";
      sctx.fillText(`${t} ${r.classId}`, tx + 4, ty + 14);
      sctx.fillStyle = "#d9e6f2";
      sctx.fillText(`${r.silPct.toFixed(2)}%`, tx + 4, ty + 28);
    }
    hooks.setInstanceOverride(null);
    await nextFrame();

    return {
      viewport: { W, H },
      atlas: {
        blocks: atlasHook.blocks,
        real: atlasHook.real.length,
        fallback: atlasHook.fallback.filter(Boolean),
        blocksPerType: atlasHook.blocksPerType,
        fillByBlock,
      },
      refPos: {
        x: Number(px.toFixed(3)), z: Number(pz.toFixed(3)), groundY: Number(gy.toFixed(3)),
        camDistM: Number(cam.position.distanceTo(new THREE.Vector3(px, gy, pz)).toFixed(3)),
        feetRow: Number(feetRow.toFixed(1)),
        frameH: H,
      },
      classesMeta: bb.TYPE_CLASS_IDS.map((c, t) => ({
        type: t,
        classId: c,
        block: atlasHook.blocksPerType[t],
        sheetHeightM: bb.SHEET_CLASSES.find((x) => x.classId === c)?.heightM ?? null,
        heightsByClass: bb.HEIGHT_BY_CLASS.get(c) ?? null,
      })),
      rows,
      sheetPng: sheet.toDataURL("image/png"),
    };
  }, { refDistM: BAND.refDistM, pctAt11M: BAND.pctAt11M });

  result.viewport = measured.viewport;
  result.atlas = {
    blocks: measured.atlas.blocks,
    real: measured.atlas.real,
    fallback: measured.atlas.fallback,
    fillByBlock: measured.atlas.fillByBlock,
  };
  result.refPos = measured.refPos;

  // Aggregat je Klasse (höchste Richtung) + Band-Urteil.
  for (const meta of measured.classesMeta) {
    const dirs = measured.rows.filter((r) => r.type === meta.type);
    const best = dirs.reduce((a, b) => (b.silPx > a.silPx ? b : a), dirs[0]);
    const h = meta.heightsByClass ?? meta.sheetHeightM ?? 1;
    const band = bandFor(h);
    const fill = measured.atlas.fillByBlock[meta.block] ?? { fillY: 1 };
    const inBand = best.silPct >= band[0] && best.silPct <= band[1];
    const smallOk = h >= BAND.smallHeightM || best.silPct >= BAND.smallPctMin;
    result.classes[meta.classId] = {
      type: meta.type,
      block: meta.block,
      worldHeightM: h,
      source: meta.sheetHeightM !== null ? "sheet" : "recipe",
      cellFillY: Number(fill.fillY.toFixed(3)),
      bottomPadFrac: Number(fill.bottomPadFrac.toFixed(3)),
      silPct: best.silPct,
      silPx: best.silPx,
      quadPct: best.quadPct,
      quadPx: best.quadPx,
      scaleY: best.scaleY,
      footY: best.footY,
      bandPct: band,
      inBand,
      smallOk,
      dirs: dirs.map((d) => ({ facing: d.facing, silPct: d.silPct, quadPct: d.quadPct })),
    };
  }

  const fails = Object.entries(result.classes)
    .filter(([, c]) => !c.inBand || !c.smallOk)
    .map(([id, c]) => `${id}: sil ${c.silPct}% außerhalb ${c.bandPct} (Zellfüllung ${c.cellFillY})`);
  const shrinkage = Object.values(result.classes).map((c) => c.silPct / c.quadPct);
  result.summary = {
    classes: Object.keys(result.classes).length,
    inBand: Object.values(result.classes).filter((c) => c.inBand && c.smallOk).length,
    fails,
    meanSilOverQuad: Number((shrinkage.reduce((a, b) => a + b, 0) / shrinkage.length).toFixed(3)),
    errors: result.errors.length,
    pass: fails.length === 0 && result.errors.length === 0,
  };

  const sheetPath = join(EVIDENCE, `${TAG}-kontaktbogen.png`);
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

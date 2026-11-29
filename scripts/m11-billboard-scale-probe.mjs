// m11-billboard-scale-probe.mjs — Lane m11-render3d-billboard-scale-fix (K1).
//
// Beleg statt Vermutung (Zielbild-Umsetzung.md F3): misst die Billboard-
// Skalierungskette STUFENWEISE, damit die Ursache lokalisiert wird:
//  1. Alpha-Bounding-Box der Skeleton-Zelle im LIVE-Atlas (DataTexture-Bytes)
//     — füllt die Figur die 128er-Zelle?
//  2. Instanz-Skalierung h aus der Instanz-Matrix des Live-Mesh (update())
//     — rechnet update() heightM korrekt?
//  3. Erwartete Pixelhöhe per Kamera-Projektion (echte CAM_SETUP.game-Kamera)
//     vs. gemessene Pixelhöhe im Screenshot per HIDE-DIFF (Billboard-Mesh
//     sichtbar/versteckt, Differenzmaske im Crop) — kommt die Größe an?
//  4. Offscreen-Mikro-Render mit dem PRODUKTIONS-Shader/Material + echter
//     Atlas-Textur (deterministisch, 512², dist 14 m / fov 25°).
//
// Muster: scripts/m11-scene-folgeabnahme-probe.mjs (Headless-iGPU,
// --use-angle=gles-egl, SwiftShader = FAIL). KEINE rAF/FPS-Zählung → kein
// flock. sprites.ts/main.ts werden nur GELESEN (fremde Claims).
//
// Aufruf:
//   node scripts/m11-billboard-scale-probe.mjs [--dist dist] [--settle 25]
//     [--viewport 1280x720] [--out <evidence.json>] [--prefix <shot-prefix>]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const SETTLE_FRAMES = Math.round(Number(arg("settle", "25")) * 30); // ~30 fps-Budget
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const OUT = resolve(
  arg("out", resolve(homedir(), "games/.evidence/m11-render3d-billboard-scale-fix/probe-vorher.json")),
);
const PREFIX = arg(
  "prefix",
  resolve(homedir(), "games/.evidence/m11-render3d-billboard-scale-fix/probe-vorher"),
);

const result = {
  script: "scripts/m11-billboard-scale-probe.mjs",
  at: new Date().toISOString(),
  viewport: `${VW}x${VH}`,
  settleFrames: SETTLE_FRAMES,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  render: null,
  atlas: null,
  cellBBox: null,
  skeletonInstances: null,
  cameraMath: null,
  hideDiff: null,
  microRender: null,
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5950 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

/** rAF-Settle (Folgeabnahme-Muster). */
const SETTLE_FN = (frames) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  });

/** Mess-Block 1+2+3a: Atlas-Zell-BBox, Instanz-Skalierung, Kamera-Projektion. */
const MEASURE_FN = () => {
    try {
    const A = window.__lf3dBillboardAtlas;
    const D = window.__lf3dBillboardAtlasDebug;
    const B = window.__lf3dBillboards;
    const L = window.__lf3d;
    if (!A || !D || !B || !L) return { error: "Hooks fehlen" };
    const THREE = D.THREE;
    const mesh = B.mesh;
    const cam = D.camera();
    const renderer = D.renderer();
    const size = new THREE.Vector2();
    renderer.getSize(size);
    const bufW = size.x, bufH = size.y;
    const cssW = renderer.domElement.clientWidth, cssH = renderer.domElement.clientHeight;

    const out = {
      bufW, bufH, cssW, cssH, cssScale: cssH / bufH,
      camPos: cam.position.toArray(), camFov: cam.fov,
      meshCount: mesh.count,
      simCount: L.simSource?.count?.() ?? -1,
      player: L.sight.player(),
      atlasBlocks: A.blocks,
      atlasReal: A.real,
      atlasFallback: A.fallback,
      sheetsReady: A.sheetsReady,
    };

    // Skeleton-Block (Index in real = Block-Index, sprites.ts plan.blockOf)
    const skelBlock = A.real.indexOf("skeleton");
    out.skelBlock = skelBlock;
    if (skelBlock < 0) {
      const hist0 = {};
      for (let i = 0; i < mesh.count; i++) {
        const b = Math.round(mesh.geometry.getAttribute("aData").array[i * 3]);
        hist0[b] = (hist0[b] || 0) + 1;
      }
      out.blockHistogram = hist0;
      out.error = "skeleton nicht im Atlas gebunden";
      return out;
    }
    out.skelType = A.blocksPerType.findIndex((b) => b === skelBlock);

    // (1) Alpha-BBox der Skeleton-Zelle (frame 0, dir 0) aus DataTexture-Bytes.
    const img = A.texture.image;
    const CELL = 128, COLS = 4;
    const bx = skelBlock % A.blocks, by = Math.floor(skelBlock / A.blocks);
    const ox = bx * COLS * CELL, oy = by * COLS * CELL;
    let mnx = 1e9, mny = 1e9, mxx = -1, mxy = -1;
    for (let y = oy; y < oy + CELL; y++) {
      for (let x = ox; x < ox + CELL; x++) {
        if (img.data[(y * img.width + x) * 4 + 3] > 127) {
          if (x < mnx) mnx = x; if (x > mxx) mxx = x;
          if (y < mny) mny = y; if (y > mxy) mxy = y;
        }
      }
    }
    out.cellBBox = mxx < 0 ? null : {
      x: mnx, y: mny, w: mxx - mnx + 1, h: mxy - mny + 1,
      hFracOfCell: (mxy - mny + 1) / CELL,
    };
    out.cellBBoxOrigin = { ox, oy, cell: CELL, atlasW: img.width, atlasH: img.height };

    // (2) Skeleton-Instanzen: Skalierung aus der Instanz-Matrix (update()).
    const arr = mesh.instanceMatrix.array;
    const dataAttr = mesh.geometry.getAttribute("aData").array;
    const v = new THREE.Vector3();
    const cands = [];
    for (let i = 0; i < mesh.count; i++) {
      if (Math.round(dataAttr[i * 3]) !== skelBlock) continue;
      v.set(arr[i * 16 + 12], arr[i * 16 + 13], arr[i * 16 + 14]);
      cands.push({
        i, x: v.x, y: v.y, z: v.z,
        scaleX: arr[i * 16], scaleY: arr[i * 16 + 5], scaleZ: arr[i * 16 + 10],
        dCam: v.distanceTo(cam.position),
      });
    }
    cands.sort((a, b) => a.dCam - b.dCam);
    out.skeletonInstances = { n: cands.length, nearest: cands.slice(0, 5) };
    if (cands.length === 0) {
      // Diagnostik: welche Blöcke sind überhaupt instanziiert?
      const hist = {};
      for (let i = 0; i < mesh.count; i++) {
        const b = Math.round(dataAttr[i * 3]);
        hist[b] = (hist[b] || 0) + 1;
      }
      out.blockHistogram = hist;
      out.error = "keine Skeleton-Instanz im Mesh";
      return out;
    }

    // (3a) Erwartete Pixelhöhe: Projektion Fuß/Kopf durch die ECHTE Kamera.
    const proj = (x, y, z) => {
      v.set(x, y, z).project(cam);
      return { x: (v.x + 1) / 2 * bufW, y: (1 - v.y) / 2 * bufH, z: v.z };
    };
    const hM = 1.1; // SSOT billboards.ts SHEET_CLASSES skeleton (Test-Pin K3)
    const sk = cands[0] ?? null;
    const foot = proj(sk.x, sk.y, sk.z);
    const head = proj(sk.x, sk.y + hM, sk.z);
    const heroP = L.sight.player();
    const heroFoot = proj(heroP.x, sk.y, heroP.z);
    const heroHead = proj(heroP.x, sk.y + 1.3, heroP.z);
    out.cameraMath = sk ? {
      skeleton: {
        ...sk, footBuf: foot, headBuf: head,
        expectedPxBuffer: Math.abs(foot.y - head.y),
        expectedPxCss: Math.abs(foot.y - head.y) * (cssH / bufH),
      },
      hero: {
        world: heroP, footBuf: heroFoot, headBuf: heroHead,
        expectedPxBuffer: Math.abs(heroFoot.y - heroHead.y),
      },
      naiveF3Px: (hM * (bufH / 2)) / (Math.tan((cam.fov * Math.PI) / 360) * sk.dCam),
    } : { skeleton: null, hero: null, naiveF3Px: null };

    // Kandidaten für den Hide-Diff (CSS-Pixel im Screenshot): Fuß-Projektion +
    // erwartete Höhe je Kandidat (bis 8 nächste, Node wählt nach Freiraum).
    out.pick = cands.slice(0, 8).map((c) => {
      const f = proj(c.x, c.y, c.z);
      const h2 = proj(c.x, c.y + hM, c.z);
      return {
        i: c.i, dCam: c.dCam, h: c.scaleY,
        footXCss: f.x * (cssW / bufW), footYCss: f.y * (cssH / bufH),
        expectedPxCss: Math.abs(f.y - h2.y) * (cssH / bufH),
      };
    });
    return out;
    } catch (e) {
      return { error: "measure-Fehler: " + (e && e.message), hooks: {
        atlas: typeof window.__lf3dBillboardAtlas,
        debug: typeof window.__lf3dBillboardAtlasDebug,
        billboards: typeof window.__lf3dBillboards,
        lf3d: typeof window.__lf3d,
      } };
    }
  };

/** Kandidaten-Freiraum: kein anderes Instanz-Fußprojekt im erwarteten Crop. */
const CLEARANCE_FN = (picks) => {
    const D = window.__lf3dBillboardAtlasDebug;
    const THREE = D.THREE;
    const cam = D.camera();
    const B = window.__lf3dBillboards;
    const mesh = B.mesh;
    const arr = mesh.instanceMatrix.array;
    const v = new THREE.Vector3();
    const all = [];
    for (let i = 0; i < mesh.count; i++) {
      v.set(arr[i * 16 + 12], arr[i * 16 + 13], arr[i * 16 + 14]);
      const p = v.project(cam);
      all.push({ x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight });
    }
    return picks.map((p) => {
      let minD = 1e9;
      for (let j = 0; j < all.length; j++) {
        if (j === p.i) continue;
        const dx = all[j].x - p.footXCss, dy = all[j].y - p.footYCss;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < minD) minD = d;
      }
      return { ...p, clearancePx: Math.round(minD) };
    }).sort((a, b) => b.clearancePx - a.clearancePx).slice(0, 3);
  };

/** Hide-Diff-Auswertung im Page-Kontext: Differenzmaske je Kandidaten-Crop. */
const DIFF_FN = async ({ w: withUrl, o: withoutUrl, c: crops, m: margin }) => {
    const load = async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return { data: ctx.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
    };
    const A = await load(withUrl);
    const Bimg = await load(withoutUrl);
    const out = [];
    for (const c of crops) {
      const x0 = Math.max(0, Math.round(c.footXCss - margin));
      const x1 = Math.min(A.w - 1, Math.round(c.footXCss + margin));
      const y0 = Math.max(0, Math.round(c.footYCss - c.expectedPxCss - margin));
      const y1 = Math.min(A.h - 1, Math.round(c.footYCss + margin));
      let mnx = 1e9, mny = 1e9, mxx = -1, mxy = -1, n = 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = (y * A.w + x) * 4;
          const d = Math.max(
            Math.abs(A.data[i] - Bimg.data[i]),
            Math.abs(A.data[i + 1] - Bimg.data[i + 1]),
            Math.abs(A.data[i + 2] - Bimg.data[i + 2]),
          );
          if (d > 12) { n++; if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; }
        }
      }
      out.push({
        ...c,
        crop: { x0, y0, x1, y1 },
        diffPixels: n,
        measuredPx: mxy < 0 ? 0 : mxy - mny + 1,
        measuredW: mxx < 0 ? 0 : mxx - mnx + 1,
        bboxTopY: mny, bboxBottomY: mxy,
      });
    }
    return out;
  };

try {
  mkdirSync(resolve(OUT, ".."), { recursive: true });
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    const page = await browser.newPage({ viewport: { width: VW, height: VH } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.jsErrors.push(`console: ${m.text()}`);
      }
    });

    await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      null, { timeout: 20000 },
    );
    // Sheets async binden abwarten (sonst Mock-Fallback-Höhen)
    await page.waitForFunction(
      () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
      null, { timeout: 20000 },
    );
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Game-Kamera am Anker setzen, dann Sim konvergieren lassen (Gegner laufen
    // von selbst auf den Spieler — Folgeabnahme-Muster).
    await page.evaluate(() => {
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    });
    await page.evaluate(SETTLE_FN, SETTLE_FRAMES);

    // ── Mess-Blöcke 1+2+3a ────────────────────────────────────────────────
    const measure = await page.evaluate(MEASURE_FN);
    if (measure?.error) {
      result.jsErrors.push(`measure: ${measure.error}`);
    }
    if (measure) {
    result.render = {
      bufW: measure.bufW, bufH: measure.bufH, cssW: measure.cssW, cssH: measure.cssH,
      cssScale: measure.cssScale, meshCount: measure.meshCount, simCount: measure.simCount,
      camPos: measure.camPos, camFov: measure.camFov, player: measure.player,
      cellBBoxOrigin: measure.cellBBoxOrigin,
      blockHistogram: measure.blockHistogram,
    };
    result.atlas = {
      blocks: measure.atlasBlocks, real: measure.atlasReal, fallback: measure.atlasFallback,
      sheetsReady: measure.sheetsReady, skelBlock: measure.skelBlock, skelType: measure.skelType,
    };
    result.cellBBox = measure.cellBBox;
    result.skeletonInstances = measure.skeletonInstances;
    result.cameraMath = measure.cameraMath;
    }
    if (measure.error) result.jsErrors.push(`measure: ${measure.error}`);

    // ── Mess-Block 3b: Hide-Diff ─────────────────────────────────────────
    const candidates = measure.error ? [] : await page.evaluate(CLEARANCE_FN, measure.pick ?? []);
    const shotWith = `${PREFIX}-with.png`;
    await page.screenshot({ path: shotWith });
    await page.evaluate(() => {
      const B = window.__lf3dBillboards;
      B.mesh.visible = false;
      B.shadows.visible = false;
    });
    await page.evaluate(SETTLE_FN, 3);
    const shotWithout = `${PREFIX}-without.png`;
    await page.screenshot({ path: shotWithout });
    await page.evaluate(() => {
      const B = window.__lf3dBillboards;
      B.mesh.visible = true;
      B.shadows.visible = true;
    });
    const MARGIN = 32;
    const diffs = await page.evaluate(
      DIFF_FN,
      {
        w: `data:image/png;base64,${readFileSync(shotWith).toString("base64")}`,
        o: `data:image/png;base64,${readFileSync(shotWithout).toString("base64")}`,
        c: candidates,
        m: MARGIN,
      },
    );
    result.hideDiff = { shotWith, shotWithout, margin: MARGIN, candidates: diffs };

    // ── Mess-Block 4: Offscreen-Mikro-Render (Produktions-Shader + Atlas) ─
    result.microRender = await page.evaluate(() => {
        const D = window.__lf3dBillboardAtlasDebug;
        const THREE = D.THREE;
        const A = window.__lf3dBillboardAtlas;
        const B = window.__lf3dBillboards;
        const skelBlock = A.real.indexOf("skeleton");
        const hM = 1.1;
        const S = 512, DIST = 14, FOV = 25;
        const geo = B.mesh.geometry.clone();
        geo.deleteAttribute("aData");
        geo.setAttribute("aData", new THREE.BufferAttribute(new Float32Array([skelBlock, 0, 0]), 3));
        const mat = B.mesh.material.clone();
        mat.uniforms.uAtlas.value = A.texture;
        mat.uniforms.uBlocks.value = A.blocks;
        mat.uniforms.uLantern.value.set(0, 0, 0);
        mat.uniforms.uTime.value = 0;
        const inst = new THREE.InstancedMesh(geo, mat, 1);
        inst.frustumCulled = false;
        const m4 = new THREE.Matrix4();
        m4.compose(
          new THREE.Vector3(0, 0, 0),
          new THREE.Quaternion(),
          new THREE.Vector3(hM, hM, hM),
        );
        inst.setMatrixAt(0, m4);
        const scene = new THREE.Scene();
        scene.add(inst);
        const cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
        cam.position.set(0, hM / 2, DIST);
        cam.lookAt(0, hM / 2, 0);
        const r = new THREE.WebGLRenderer({
          canvas: document.createElement("canvas"),
          alpha: true, antialias: false, preserveDrawingBuffer: true,
        });
        r.setClearColor(0x000000, 0);
        r.setSize(S, S, false);
        r.render(scene, cam);
        const gl = r.getContext();
        const buf = new Uint8Array(S * S * 4);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        let mnx = 1e9, mny = 1e9, mxx = -1, mxy = -1, n = 0;
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            if (buf[(y * S + x) * 4 + 3] > 127) {
              n++;
              if (x < mnx) mnx = x; if (x > mxx) mxx = x;
              if (y < mny) mny = y; if (y > mxy) mxy = y;
            }
          }
        }
        const planePx = hM * (S / 2) / (Math.tan((FOV * Math.PI) / 360) * DIST);
        r.dispose();
        r.forceContextLoss();
        return {
          size: S, dist: DIST, fov: FOV,
          alphaPixels: n,
          figurePx: mxy < 0 ? 0 : mxy - mny + 1,
          figureW: mxx < 0 ? 0 : mxx - mnx + 1,
          planeExpectedPx: planePx,
          note: "Erwartung figurePx = cellBBox.hFracOfCell * planeExpectedPx (Block 1 liefert cellBBox)",
        };
  });

    result.pass =
      result.rendererValid &&
      !!result.cellBBox &&
      !!result.microRender && result.microRender.figurePx > 0 &&
      (result.hideDiff?.candidates ?? []).some((c) => c.diffPixels > 20) &&
      result.jsErrors.length === 0;
    console.log(`[scale-probe] renderer: ${result.rendererString}`);
    console.log(`[scale-probe] cellBBox: ${JSON.stringify(result.cellBBox)}`);
    console.log(`[scale-probe] skelNearest: ${JSON.stringify(result.skeletonInstances?.nearest?.[0])}`);
    console.log(`[scale-probe] cameraMath: ${JSON.stringify(result.cameraMath?.skeleton)}`);
    console.log(`[scale-probe] hideDiff: ${JSON.stringify(result.hideDiff?.candidates)}`);
    console.log(`[scale-probe] micro: ${JSON.stringify(result.microRender)}`);
    console.log(`[scale-probe] jsErrors: ${result.jsErrors.length}`);
    console.log(`[scale-probe] PASS=${result.pass} → ${OUT}`);
  } finally {
    await browser.close();
  }
} catch (err) {
  result.jsErrors.push(String(err));
  result.pass = false;
} finally {
  server.kill();
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
if (!result.pass) process.exit(1);

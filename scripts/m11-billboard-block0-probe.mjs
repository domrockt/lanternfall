// m11-billboard-block0-probe.mjs — Lane m11-render3d-billboard-block0 (K1/K4).
//
// Belegt, ob ALLE Gegner-Blöcke des kombinierten Billboard-Atlas im Bind-Lauf
// sichtbar sind (der offene Block-0-Bug: Slime/Crow/… = Block > 0 unsichtbar
// trotz korrektem Atlas-Dump, docs/lanes/m11-render3d-billboard-atlas.md K5).
//
// Messaufbau (headless iGPU, Muster m11-render3d-billboard-probe.mjs):
// 1. dist/render3d mit ?sim=bind&probe=1&res=host laden (echte Sim-Kette).
// 2. Atlas-Status + Typ→Block-Verteilung aus den Live-Hooks lesen.
// 3. GPU-Truth: kombinierte Atlas-Textur + je-Block-Ausschnitte über den
//    APP-Renderer dumpen (readRenderTargetPixels) — beweist, was WIRKLICH
//    auf der GPU liegt, unabhängig vom CPU-Canvas.
// 4. Sichtbarkeit je Block: Billboard-Mesh ausblenden → Sample-Raster lesen
//    (Probe-Hook __lf3d.pending), Block b erzwingen (setBlockOverride) →
//    nochmal lesen; Differenz-Punkte = Sichtbarkeits-Zähler je Block.
//    Screenshots je Block für die Sichtprüfung.
//
// KEINE rAF/FPS-Zählung → kein flock (Mess-Sperre nur für FPS/Echtzeit).
//
// Aufruf:
//   node scripts/m11-billboard-block0-probe.mjs [--dist dist] [--tag before|after]
//       [--shots-prefix shots/abnahme/m11-billboard-block0] [--min-points 3]
//       [--out ~/games/.evidence/m11-render3d-billboard-block0/probe.json]
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "before");
const PREFIX = arg("shots-prefix", "shots/abnahme/m11-billboard-block0");
const MIN_POINTS = Number(arg("min-points", "3"));
const OUT = arg(
  "out",
  resolve(homedir(), `games/.evidence/m11-render3d-billboard-block0/probe-${TAG}.json`),
);

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-billboard-block0-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  atlas: null,
  blockHistogram: null,
  perBlock: [],
  gpuDumpBlocks: [],
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

const port = 5940 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

/** Sample-Raster: [x,y] im 1280x720-Canvas (Probe-Hook liest im Frame). */
const GRID = [];
for (let y = 8; y < 720; y += 28) for (let x = 8; x < 1280; x += 28) GRID.push([x, y]);

/** Wartet auf den nächsten Probe-Hook-Read und gibt die Samples zurück. */
async function sampleFrame(page) {
  await page.evaluate((grid) => {
    (window).__lf3d.pending = grid;
  }, GRID);
  await page.waitForFunction("window.__lf3d && window.__lf3d.last !== null", null, { timeout: 10000 });
  const last = await page.evaluate("window.__lf3d.last");
  await page.evaluate(() => { (window).__lf3d.last = null; });
  return last;
}

function diffPoints(baseline, withBlock) {
  let n = 0;
  for (let i = 0; i < baseline.length; i++) {
    const a = baseline[i], b = withBlock[i];
    if (!a || !b) continue;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 12) n++;
  }
  return n;
}

try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    args: [
      "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    mkdirSync(resolve(PREFIX, ".."), { recursive: true });
    mkdirSync(resolve(OUT, ".."), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.jsErrors.push(`console: ${m.text()}`);
    });

    await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host`, {
      waitUntil: "load",
      timeout: 30000,
    });
    await page.waitForFunction("window.__lf3d && window.__lf3d.rendererString", null, { timeout: 15000 });
    result.rendererString = await page.evaluate("window.__lf3d.rendererString");
    result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");

    // Bind-Sim + Atlas-(Re)Bau abwarten: echte Gegner da UND Sheets gebunden
    // (Atlas-Rebuild macht aus 14 Klassen 30 → 6 Blöcke pro Kante).
    await page.waitForFunction(
      "() => window.__lf3d.simSource.count() > 100 && window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true",
      null,
      { timeout: 30000 },
    );
    await page.waitForTimeout(1500); // Bake/Rebuild/erster Draw einschwingen

    result.atlas = await page.evaluate(() => {
      const A = (window).__lf3dBillboardAtlas;
      return {
        real: A.real, fallback: A.fallback, blocks: A.blocks,
        baked: A.baked, sheetsReady: A.sheetsReady, blocksPerType: A.blocksPerType,
      };
    });

    // Typ→Block-Verteilung aus dem Instanz-Attribut (Daten-Seite, Zähler je Block).
    result.blockHistogram = await page.evaluate(() => {
      const mesh = (window).__lf3dBillboards.mesh;
      const arr = mesh.geometry.getAttribute("aData").array;
      const hist = {};
      for (let i = 0; i < mesh.count; i++) {
        const b = Math.round(arr[i * 3]);
        hist[b] = (hist[b] ?? 0) + 1;
      }
      return hist;
    });

    // GPU-Truth: kombinierten Atlas + je-Block-Ausschnitt über den APP-Renderer
    // in ein RT rendern und als PNG-Base64 holen.
    const dumpB64 = await page.evaluate(() => {
      const dbg = (window).__lf3dBillboardAtlasDebug;
      const THREE = dbg.THREE;
      const r = dbg.renderer();
      const tex = (window).__lf3dBillboardAtlas.texture;
      const blocks = (window).__lf3dBillboardAtlas.blocks;
      const edge = blocks * 512; // Block = 512²
      const scene2 = new THREE.Scene();
      const cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      // Plane-UV: v=1 oben; Textur flipY=false (Zeile 0 = Canvas-oben) →
      // Quad direkt so texturieren, dass Dump-Orientierung = Canvas.
      const geo = new THREE.PlaneGeometry(2, 2);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
      scene2.add(mesh);
      const rt = new THREE.WebGLRenderTarget(edge, edge, { depthBuffer: false });
      r.setRenderTarget(rt);
      r.render(scene2, cam2);
      const px = new Uint8Array(edge * edge * 4);
      r.readRenderTargetPixels(rt, 0, 0, edge, edge, px);
      r.setRenderTarget(null);
      rt.dispose();
      // GL bottom-up → Canvas-Orientierung (Zeile 0 oben)
      const flipped = new Uint8ClampedArray(edge * edge * 4);
      for (let y = 0; y < edge; y++) {
        flipped.set(px.subarray(y * edge * 4, (y + 1) * edge * 4), (edge - 1 - y) * edge * 4);
      }
      const cv = document.createElement("canvas");
      cv.width = edge; cv.height = edge;
      const ctx = cv.getContext("2d");
      ctx.putImageData(new ImageData(flipped, edge, edge), 0, 0);
      const out = { full: cv.toDataURL("image/png"), blocks: [], refAvg: [] };
      for (let b = 0; b < blocks * blocks; b++) {
        const bx = (b % blocks) * 512, by = Math.floor(b / blocks) * 512;
        const bc = document.createElement("canvas");
        bc.width = 128; bc.height = 128;
        bc.getContext("2d").drawImage(cv, bx, by, 512, 512, 0, 0, 128, 128);
        out.blocks.push(bc.toDataURL("image/png"));
        // Referenz-Farbe: Zelle (Block b, Frame 0, Richtung 0), Zellmitte 32².
        let r = 0, g = 0, bl = 0, n = 0;
        for (let y = by + 48; y < by + 80; y++) {
          for (let x = bx + 48; x < bx + 80; x++) {
            const i = (y * edge + x) * 4;
            if (flipped[i + 3] > 128) { r += flipped[i]; g += flipped[i + 1]; bl += flipped[i + 2]; n++; }
          }
        }
        out.refAvg.push(n > 0 ? [Math.round(r / n), Math.round(g / n), Math.round(bl / n)] : null);
      }
      return out;
    });
    result.gpuDumpBlocks = dumpB64.blocks;
    const fs = await import("node:fs");
    fs.writeFileSync(resolve(OUT, `../gpu-atlas-${TAG}.png`), Buffer.from(dumpB64.full.split(",")[1], "base64"));
    dumpB64.blocks.forEach((b64, i) => {
      fs.writeFileSync(resolve(OUT, `../gpu-blk${i}-${TAG}.png`), Buffer.from(b64.split(",")[1], "base64"));
    });
    result.atlasRefAvg = dumpB64.refAvg;

    // ENTSCHEIDENDER Instanz-Test (K5-Failmode „ein Draw, variierendes aData“):
    // EIN InstancedMesh mit DEMSELBEN Material, aData.x = 0..blocks²-1 je
    // Instanz, in ein RT gerendert. Je Instanz: opake px + mittlere Farbe —
    // verglichen gegen die GPU-Dump-Referenzfarben sagt das, WELCHEN Block-
    // Inhalt die Instanz wirklich zeichnet (Block b gezeigt = match b).
    result.instanceTest = await page.evaluate((refAvg) => {
      const dbg = (window).__lf3dBillboardAtlasDebug;
      const THREE = dbg.THREE;
      const r = dbg.renderer();
      const B = (window).__lf3dBillboardAtlas.blocks;
      const N = B * B;
      const mat = (window).__lf3dBillboards.mesh.material;
      const geo = new THREE.PlaneGeometry(1, 1);
      const data = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
      geo.setAttribute("aData", data);
      const im = new THREE.InstancedMesh(geo, mat, N);
      const m4 = new THREE.Matrix4();
      for (let b = 0; b < N; b++) {
        m4.makeTranslation((b % B) * 1.2 - (B - 1) * 0.6, Math.floor(b / B) * 1.2 - (B - 1) * 0.6, 0);
        im.setMatrixAt(b, m4);
        data.array[b * 3] = b; data.array[b * 3 + 1] = 0; data.array[b * 3 + 2] = 0;
      }
      data.needsUpdate = true; im.instanceMatrix.needsUpdate = true;
      const scene3 = new THREE.Scene();
      scene3.add(im);
      const cam3 = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 10);
      cam3.position.set(0, 0, 5);
      cam3.lookAt(0, 0, 0);
      const rt = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: true });
      r.setRenderTarget(rt);
      r.render(scene3, cam3);
      const px = new Uint8Array(1024 * 1024 * 4);
      r.readRenderTargetPixels(rt, 0, 0, 1024, 1024, px);
      r.setRenderTarget(null);
      rt.dispose();
      // flip bottom-up → top-origin
      const flip = new Uint8Array(1024 * 1024 * 4);
      for (let y = 0; y < 1024; y++) {
        flip.set(px.subarray(y * 1024 * 4, (y + 1) * 1024 * 4), (1023 - y) * 1024 * 4);
      }
      const patch = (cx, cy) => {
        let pr = 0, pg = 0, pb = 0, op = 0, n = 0;
        for (let y = cy - 32; y < cy + 32; y++) {
          for (let x = cx - 32; x < cx + 32; x++) {
            const i = (y * 1024 + x) * 4;
            if (flip[i + 3] > 128) {
              pr += flip[i]; pg += flip[i + 1]; pb += flip[i + 2]; op++;
            }
            n++;
          }
        }
        return { opaque: op, avg: op > 0 ? [Math.round(pr / op), Math.round(pg / op), Math.round(pb / op)] : null };
      };
      const out = [];
      for (let b = 0; b < N; b++) {
        const cx = Math.round(((b % B) * 1.2 - (B - 1) * 0.6 + 4) / 8 * 1024);
        const cy = Math.round((4 - (Math.floor(b / B) * 1.2 - (B - 1) * 0.6)) / 8 * 1024);
        const p = patch(cx, cy);
        let best = -1, bestD = Infinity;
        if (p.avg && p.opaque > 40) {
          for (let rb = 0; rb < refAvg.length; rb++) {
            if (!refAvg[rb]) continue;
            const d = Math.abs(p.avg[0] - refAvg[rb][0]) + Math.abs(p.avg[1] - refAvg[rb][1]) + Math.abs(p.avg[2] - refAvg[rb][2]);
            if (d < bestD) { bestD = d; best = rb; }
          }
        }
        out.push({ block: b, opaque: p.opaque, avg: p.avg, shownAs: best, dist: Number.isFinite(bestD) ? Math.round(bestD) : null });
      }
      geo.dispose();
      return out;
    }, dumpB64.refAvg);

    // Sichtbarkeit je Block: Mesh aus → Baseline-Raster; Block b erzwungen →
    // Vergleichsraster; Differenz = sichtbare Sample-Punkte.
    await page.evaluate(() => { (window).__lf3d.sight.setCamera("closeup"); });
    await page.waitForTimeout(500);
    await page.evaluate(() => { (window).__lf3dBillboards.mesh.visible = false; });
    const baseline = await sampleFrame(page);
    const blocks = result.atlas.blocks;
    for (let b = 0; b < blocks * blocks; b++) {
      await page.evaluate((bb) => {
        (window).__lf3dBillboards.mesh.visible = true;
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(bb);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(0);
      }, b);
      const withB = await sampleFrame(page);
      const shot = `${PREFIX}-block${b}-${TAG}.png`;
      await page.screenshot({ path: shot });
      const pts = diffPoints(baseline, withB);
      result.perBlock.push({ block: b, diffPoints: pts, shot });
      await page.evaluate(() => {
        (window).__lf3dBillboardAtlasDebug.setBlockOverride(null);
        (window).__lf3dBillboardAtlasDebug.setFacingOverride(null);
      });
    }

    const hidden = result.perBlock.filter((p) => p.diffPoints < MIN_POINTS).map((p) => p.block);
    // Instanz-Test: unsichtbare Instanzen + Instanzen, die den FALSCHEN Block zeigen.
    const invisibleInst = result.instanceTest.filter((p) => p.opaque <= 40).map((p) => p.block);
    const wrongBlock = result.instanceTest
      .filter((p) => p.opaque > 40 && p.shownAs !== p.block)
      .map((p) => `${p.block}→${p.shownAs}(d=${p.dist})`);
    result.invisibleInstances = invisibleInst;
    result.wrongBlockInstances = wrongBlock;
    result.pass =
      result.rendererValid &&
      result.jsErrors.filter((e) => !e.includes("Failed to load resource")).length === 0 &&
      hidden.length === 0 &&
      invisibleInst.length === 0 &&
      wrongBlock.length === 0;
    result.hiddenBlocks = hidden;
    writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log(`[block0-probe] renderer: ${result.rendererString}`);
    console.log(`[block0-probe] atlas: blocks=${result.atlas.blocks} real=${result.atlas.real.length} fallback=${JSON.stringify(result.atlas.fallback)}`);
    console.log(`[block0-probe] blockHistogram: ${JSON.stringify(result.blockHistogram)}`);
    console.log(`[block0-probe] diffPoints je Block: ${result.perBlock.map((p) => `${p.block}:${p.diffPoints}`).join(" ")}`);
    console.log(`[block0-probe] Instanz-Test: unsichtbar=${JSON.stringify(invisibleInst)} falscherBlock=${JSON.stringify(wrongBlock)}`);
    console.log(`[block0-probe] jsErrors: ${result.jsErrors.length}`);
    console.log(`[block0-probe] PASS=${result.pass} (verdeckt: ${JSON.stringify(hidden)}) → ${OUT}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (!result.pass) process.exit(1);

#!/usr/bin/env node
// Lane m11-assets-moorkoenig-prop-anim K3: Bake + Probe für die Moorkönigin als
// Forge-PROP ohne Rig (bell_golem-Muster, Dom 16:35Z 2026-11-29).
//
// Die Forge liefert für kind:"prop" nur GLB + Kontaktbogen (kein sheet_post) —
// deshalb backt dieser Skript-Lauf den Figuren-Atlas SELBST aus der Prop-GLB:
//   --bake   GLB -> public/v2/enemies/moor-queen/model.glb kopieren,
//            8 dirs x 8 frames Hover-Bob (Rezept: move hover, dirs 8, frames 8,
//            height_m 2.5) als 128-px-Zell-Atlas rendern + sheet.json schreiben.
//   (default) Probe: misst die COMMITTETEN Artefakte unabhängig nach
//            (GLB-Größe/Magic, sheet.json-Felder, Atlas-Dims, Sprite-Sichtbarkeit
//            je Zelle, Zellrand-Clip, Deckungsgrad, Renderer-String).
//
// Muster: scripts/m11-proc-anim-schweber-probe.mjs (Playwright headless,
// --use-angle=gles-egl = Intel-iGPU statt SwiftShader). Kein Griff in src/**.
// Keine FPS-Messung -> kein flock. Belege: ~/games/.evidence/m11-assets-moorkoenig-prop-anim/
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { createServer } from "node:http";
import { join, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

const WORKDIR = resolve(fileURLToPath(new URL("..", import.meta.url)));
const RECIPE = join(WORKDIR, "assets/recipes/enemies/moor-queen.json");
const DONE = "/home/ai/games/.assetforge/done/20261130-115630-moor-queen-85e3";
const GLB_SRC = join(DONE, "moor-queen.glb");
const DEST = join(WORKDIR, "public/v2/enemies/moor-queen");
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-assets-moorkoenig-prop-anim");

const BAKE = process.argv.includes("--bake");
const CELL = 128; // Boss-Zellgröße (m11-render3d-boss-atlas-rerender: CELL_PX 128)
const MAX_GLB_MB = 8; // Hygiene-Regel (Wünsche 14:10Z)

function log(m) {
  console.log(`[moorkoenig-prop] ${m}`);
}

const recipe = JSON.parse(readFileSync(RECIPE, "utf8"));
const HEIGHT_M = recipe.advanced.height_m;
const DIRS = recipe.dirs;
const FRAMES = recipe.frames;
// Hover-Bob-Amplitude für lesbare Frames (bind-Job liest move/dirs/frames aus dem
// Rezept; Amplitude hier = Bake-Entscheidung, begründet in der Lane-Doku):
const BOB_AMPLITUDE_M = 0.15;

// --- kleiner statischer Server (node_modules, forge-done) -----------------------
const MIME = {
  ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".glb": "model/gltf-binary", ".png": "image/png", ".html": "text/html",
};
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let p = null;
  if (url.pathname.startsWith("/node_modules/")) p = join(WORKDIR, url.pathname);
  else if (url.pathname.startsWith("/forge/")) p = join(DONE, url.pathname.slice("/forge/".length));
  else if (url.pathname.startsWith("/pub/")) p = join(WORKDIR, "public", url.pathname.slice("/pub/".length));
  if (!p || !existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, {
    "content-type": MIME[extname(p)] ?? "application/octet-stream",
    "access-control-allow-origin": "*", // setContent-Seite (origin null) darf Module laden
  });
  res.end(readFileSync(p));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const PORT = server.address().port;
log(`Server auf 127.0.0.1:${PORT}`);

const pageHtml = `<!doctype html><html><head>
<meta charset="utf-8">
<script type="importmap">
{"imports":{
 "three":"http://127.0.0.1:${PORT}/node_modules/three/build/three.module.js",
 "three/addons/":"http://127.0.0.1:${PORT}/node_modules/three/examples/jsm/"
}}
</script>
<style>body{margin:0;background:transparent}</style>
</head><body>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CELL = ${CELL}, HEIGHT_M = ${HEIGHT_M}, BOB = ${BOB_AMPLITUDE_M}, DIRS = ${DIRS}, FRAMES = ${FRAMES};

window.__bake = async (glbUrl) => {
  const canvas = document.createElement("canvas");
  canvas.width = CELL; canvas.height = CELL;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa4b0, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(2, 5, 3);
  scene.add(sun);

  const buf = await fetch(glbUrl).then((r) => r.arrayBuffer());
  const gltf = await new Promise((ok, err) => new GLTFLoader().parse(buf, "", ok, err));
  const root = gltf.scene;
  // Matte Albaked-Lesung (FARBE-Zeile-Muster, bell_golem-Lektion: Toon/Specular
  // macht Weiß-Streaks) — Lambert mit der gebackenen Textur:
  root.traverse((o) => {
    if (o.isMesh) {
      const m = o.material;
      o.material = new THREE.MeshLambertMaterial({ map: m.map ?? null, color: m.map ? 0xffffff : (m.color ?? 0xffffff) });
    }
  });

  // Normalisieren: Höhe = HEIGHT_M, Boden auf y=0, XZ zentriert
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3(); box.getSize(size);
  const s = HEIGHT_M / size.y;
  root.scale.multiplyScalar(s);
  const box2 = new THREE.Box3().setFromObject(root);
  const size2 = new THREE.Vector3(); box2.getSize(size2);
  root.position.x -= (box2.min.x + box2.max.x) / 2;
  root.position.z -= (box2.min.z + box2.max.x) / 2;
  root.position.y -= box2.min.y;
  scene.add(root);

  // Ortho-Frustum: Figur füllt ~84 % der Zelle (Höhe ODER Breite, was größer ist)
  const fit = Math.max(HEIGHT_M / 0.84, size2.x / 0.84);
  const cam = new THREE.OrthographicCamera(-fit / 2, fit / 2, fit / 2, -fit / 2, 0.1, 100);
  cam.position.set(0, HEIGHT_M / 2, 10);
  cam.lookAt(0, HEIGHT_M / 2, 0);

  const bboxes = [];
  const big = document.createElement("canvas");
  big.width = DIRS * CELL; big.height = FRAMES * CELL;
  const bctx = big.getContext("2d");

  for (let f = 0; f < FRAMES; f++) {
    const bob = BOB * Math.sin((2 * Math.PI * f) / FRAMES);
    for (let d = 0; d < DIRS; d++) {
      root.rotation.y = (d * 2 * Math.PI) / DIRS;
      root.position.y = bob;
      renderer.render(scene, cam);
      bctx.drawImage(renderer.domElement, d * CELL, f * CELL);
      const img = bctx.getImageData(d * CELL, f * CELL, CELL, CELL);
      let minX = CELL, minY = CELL, maxX = -1, maxY = -1;
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
        if (img.data[(y * CELL + x) * 4 + 3] > 10) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      bboxes.push({ frame: f, dir: d, bbox: maxX < 0 ? null : [minX, minY, maxX - minX + 1, maxY - minY + 1] });
    }
  }
  const dataUrl = big.toDataURL("image/png");
  return { dataUrl, bboxes, fit, size2: size2.toArray() };
};
</script></body></html>`;

if (BAKE) {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  let pw;
  try { pw = require("playwright"); } catch { pw = require("/usr/lib/node_modules/playwright"); }
  const { chromium } = pw;
  const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  try {
    mkdirSync(DEST, { recursive: true });
    mkdirSync(EVIDENCE, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const jsErrors = [];
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") jsErrors.push(m.text()); });
    await page.setContent(pageHtml, { waitUntil: "load" });
    await page.waitForFunction("window.__bake !== undefined", null, { timeout: 15000 });
    const info = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    });
    if (/swiftshader|llvmpipe|software|basic render/i.test(info)) {
      log(`FAIL: Software-Renderer erkannt (${info}) — Beleg ungültig.`);
      process.exit(1);
    }
    log(`Renderer: ${info}`);

    const out = await page.evaluate((glbUrl) => window.__bake(glbUrl), `http://127.0.0.1:${PORT}/forge/moor-queen.glb`);
    if (jsErrors.length) throw new Error(`JS-Fehler: ${jsErrors.join(" | ")}`);

    // GLB + Atlas + sheet.json
    copyFileSync(GLB_SRC, join(DEST, "model.glb"));
    const png = Buffer.from(out.dataUrl.slice("data:image/png;base64,".length), "base64");
    writeFileSync(join(DEST, "atlas.png"), png);

    const glbMB = statSync(join(DEST, "model.glb")).size / (1024 * 1024);
    const sheet = {
      id: "moor-queen",
      familie: "Bosse — Prop OHNE Rig (bell_golem-Muster, Dom 16:35Z 2026-11-29)",
      cellPx: CELL,
      cols: DIRS,
      rows: FRAMES,
      framesPerDir: FRAMES,
      dirs: DIRS,
      frames: FRAMES,
      worldHeightM: HEIGHT_M,
      move: recipe.move,
      bobAmplitudeM: BOB_AMPLITUDE_M,
      dirSpalte: "Spalte 0 = front (zur Kamera), Yaw +45° je Spalte (Uhrzeigersinn von oben)",
      frameReihe: "Reihe j = Hover-Bob-Phase bob = bobAmplitudeM * sin(2*pi*j/8); Reihe 0 = Ruhelage",
      hasNormal: false,
      hasEmissive: false,
      herkunft: "Atlas NICHT aus der Forge (kind:prop liefert nur GLB + Kontaktbogen, kein sheet_post): aus der Prop-GLB (Job 20261130-115630-moor-queen-85e3, Konzept bc29 v1) nachgebacken — orthographischer 8x8-Render (Lambert + Hemisphaere/Directional), -colors-64-Quantisierung, kein Outline-/sheet_post-Schritt. proc-Anim-BINDUNG an bosses.ts = separater Job m11-render3d-moorkoenig-procanim-bind (dort GLB-Pfad wie bell_golem).",
      quelle: {
        recipe: "assets/recipes/enemies/moor-queen.json",
        doneDir: "20261130-115630-moor-queen-85e3",
        glb: "model.glb",
        konzept: "20261130-115233-moor-queen-prop-konzept-bc29 (v1)",
      },
      bake: { fitM: out.fit, modelSizeM: out.size2, renderer: info, script: "scripts/m11-moorkoenig-prop-probe.mjs --bake" },
    };
    writeFileSync(join(DEST, "sheet.json"), JSON.stringify(sheet, null, 1) + "\n");
    writeFileSync(join(EVIDENCE, "bake-bboxes.json"), JSON.stringify({ renderer: info, glbMB, bboxes: out.bboxes, fit: out.fit, size2: out.size2 }, null, 1));

    // Quantisierung (adaptive 64 Farben, +dither = saubere Kanten wie sheet_post)
    execSync(`convert "${join(DEST, "atlas.png")}" +dither -colors 64 "${join(DEST, "atlas.png")}.tmp.png" && mv "${join(DEST, "atlas.png")}.tmp.png" "${join(DEST, "atlas.png")}"`);
    log(`Bake fertig: atlas.png ${DIRS * CELL}x${FRAMES * CELL}, model.glb ${glbMB.toFixed(2)} MB`);
  } finally {
    await browser.close();
    server.close();
  }
} else {
  // --- Probe: committede Artefakte unabhängig nachmessen -------------------------
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  let pw;
  try { pw = require("playwright"); } catch { pw = require("/usr/lib/node_modules/playwright"); }
  const { chromium } = pw;
  const glbPath = join(DEST, "model.glb");
  const atlasPath = join(DEST, "atlas.png");
  const sheetPath = join(DEST, "sheet.json");
  if (!existsSync(glbPath) || !existsSync(atlasPath) || !existsSync(sheetPath)) {
    log("FAIL: Deliverables fehlen (model.glb / atlas.png / sheet.json).");
    process.exit(1);
  }
  const glbBytes = statSync(glbPath).size;
  const glbMagic = readFileSync(glbPath).subarray(0, 4).toString("ascii");
  const sheet = JSON.parse(readFileSync(sheetPath, "utf8"));

  const browser = await chromium.launch({ args: ["--use-angle=gles-egl"] });
  try {
    mkdirSync(EVIDENCE, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const jsErrors = [];
    page.on("pageerror", (e) => jsErrors.push(String(e)));
    await page.setContent(`<canvas id="c"></canvas>`, { waitUntil: "load" });
    const result = await page.evaluate(async ({ atlasB64, cell, cols, rows }) => {
      const img = new Image();
      img.src = "data:image/png;base64," + atlasB64;
      await img.decode();
      const c = document.getElementById("c");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, img.width, img.height).data;
      const cells = [];
      for (let f = 0; f < rows; f++) {
        for (let dir = 0; dir < cols; dir++) {
          let minX = cell, minY = cell, maxX = -1, maxY = -1, px = 0;
          for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
            if (d[((f * cell + y) * img.width + dir * cell + x) * 4 + 3] > 10) {
              px++;
              if (x < minX) minX = x; if (x > maxX) maxX = x;
              if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
          }
          cells.push({
            frame: f, dir, px,
            bbox: maxX < 0 ? null : [minX, minY, maxX - minX + 1, maxY - minY + 1],
            touchesEdge: maxX < 0 ? null : (minX === 0 || minY === 0 || maxX === cell - 1 || maxY === cell - 1),
          });
        }
      }
      // Farbzahl (Quantisierungs-Beleg)
      const colors = new Set();
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 10) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        atlasW: img.width, atlasH: img.height,
        cells, uniqueColors: colors.size,
        renderer: String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)),
      };
    }, {
      atlasB64: readFileSync(atlasPath).toString("base64"),
      cell: sheet.cellPx, cols: sheet.cols, rows: sheet.rows,
    });
    await browser.close();

    const cellsWithSprite = result.cells.filter((c) => c.bbox).length;
    const edgeClips = result.cells.filter((c) => c.touchesEdge).length;
    const coverages = result.cells.filter((c) => c.bbox).map((c) => (c.bbox[2] * c.bbox[3]) / (sheet.cellPx * sheet.cellPx) * 100);
    coverages.sort((a, b) => a - b);
    const medianCoverage = coverages[Math.floor(coverages.length / 2)];
    const dimsOk = result.atlasW === sheet.cols * sheet.cellPx && result.atlasH === sheet.rows * sheet.cellPx;
    const glbMB = glbBytes / (1024 * 1024);
    const checks = {
      glbUnder8MB: glbMB <= MAX_GLB_MB,
      glbMagic: glbMagic === "glTF",
      dimsOk,
      allCellsHaveSprite: cellsWithSprite === sheet.cols * sheet.rows,
      noEdgeClip: edgeClips === 0,
      noJsErrors: jsErrors.length === 0,
    };
    const evidence = {
      when: new Date().toISOString(),
      what: "Probe der committeden Moorkönigin-Prop-Deliverables (public/v2/enemies/moor-queen/): GLB <= 8 MB + glTF-Magic, sheet.json-Felder, Atlas-Dims, Sprite-Sichtbarkeit je Zelle (alpha>10), Zellrand-Clip, Deckungsgrad, Farbzahl nach 64er-Quantisierung.",
      recipe: { kind: recipe.kind, move: recipe.move, px: recipe.px, dirs: recipe.dirs, frames: recipe.frames, height_m: recipe.advanced.height_m, finish: recipe.finish },
      glb: { bytes: glbBytes, mb: Number(glbMB.toFixed(2)), magic: glbMagic },
      atlas: { width: result.atlasW, height: result.atlasH, cellPx: sheet.cellPx, cols: sheet.cols, rows: sheet.rows, dimsOk, uniqueColors: result.uniqueColors },
      cells: result.cells,
      summary: { cellsWithSprite, totalCells: sheet.cols * sheet.rows, edgeClips, medianCoveragePct: Number(medianCoverage.toFixed(1)), minCoveragePct: Number(coverages[0].toFixed(1)) },
      renderer: result.renderer,
      jsErrors,
      checks,
      pass: Object.values(checks).every(Boolean),
    };
    writeFileSync(join(EVIDENCE, "probe.json"), JSON.stringify(evidence, null, 1));
    log(`Renderer: ${result.renderer}`);
    log(`Zellen mit Sprite: ${cellsWithSprite}/${sheet.cols * sheet.rows}, Rand-Clips: ${edgeClips}, mediane Deckung: ${medianCoverage.toFixed(1)} %, Farben: ${result.uniqueColors}`);
    log(`GLB: ${glbMB.toFixed(2)} MB (<= ${MAX_GLB_MB}), Magic: ${glbMagic}, Dims OK: ${dimsOk}`);
    log(evidence.pass ? "PASS" : `FAIL: ${Object.entries(checks).filter(([, v]) => !v).map(([k]) => k).join(", ")}`);
    if (!evidence.pass) process.exit(1);
  } catch (e) {
    await browser.close();
    throw e;
  }
}

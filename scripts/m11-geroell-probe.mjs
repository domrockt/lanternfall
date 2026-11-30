#!/usr/bin/env node
// m11-geroell-probe.mjs — Lane m11-assets-geroell-fuss (K2 Probe).
//
// Eigenes Harness (KEIN Spiel-Edit, propsGltf.ts/worldfield.ts unberührt —
// Disjunkt-Schnitt): für die beiden Geröll-Rezepte (geroell-steine,
// geroell-platte) aus der Schmiede (~/.assetforge/done/<job>/<name>.glb)
//   1. GLB-Dreiecke in Node zählen (GLB-JSON-Chunk, Accessor-Zählung —
//      gleiche Zählbasis wie "GLB-Accessor" in trisHerkunft des Pilz-Rezepts),
//   2. Nah-Shot je Rezept rendern (statisches Mini-Harness in ~/tmp/.../www/,
//      three.js GLTFLoader + Spiel-nah-Kamera leicht von oben, Playwright,
//      nicht-interaktiv) — Sichtbeleg für die art-director-Abnahme.
//
// KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
// ~/games/.evidence/m11-assets-geroell-fuss/ (geroell-probe.json + PNGs);
// nur die Abnahme-Nah-Shots zusätzlich nach shots/abnahme/m11-geroell-*.png
// (git, explizit adden — shots/* ist ignoriert).
//
// Aufruf:
//   node scripts/m11-geroell-probe.mjs [--out <json>] [--shots <dir>]
//
// Exit 0 = Probe gelaufen (pass-Feld im JSON urteilt: renderer gültig,
// Shots da, Tris je GLB <= GEROELL_TRIS_LIMIT).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import {
  copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RECIPES = ["geroell-steine", "geroell-platte"];
// Ziel nieder-dreistellig je GLB (Lehre Pilz-Budget-Fund: Chunk-Budget 5000
// Tris, viele Instanzen nötig). Pin = hartes Rezept-Budget im Test.
const GEROELL_TRIS_LIMIT = 1000;
const FORGE = join(homedir(), "games/.assetforge/done");
const EVIDENCE = resolve(arg("out", null) ?? join(homedir(), "games/.evidence/m11-assets-geroell-fuss"));
const OUT = join(EVIDENCE, "geroell-probe.json");
const SHOTS = arg("shots", join(REPO, "shots/abnahme"));
const TMP_WWW = join(homedir(), "tmp/m11-assets-geroell-fuss/www");
const VW = 960;
const VH = 540;

/** Neuestes Schmiede-Job-Verzeichnis für ein Rezept (Suffix-Hash variiert). */
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const hits = readdirSync(FORGE).filter((d) => d.includes(`-${name}-`)).sort();
  return hits.at(-1) ?? null;
}

/** Dreiecke aus einem GLB zählen (JSON-Chunk; je Primitive: Indices-Accessor
 *  /3 bzw. Positions-Accessor /3, nur mode 4 TRIANGLES). */
export function countGlbTris(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("kein GLB-Magic");
  let off = 12;
  let json = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len;
  }
  if (!json) throw new Error("kein JSON-Chunk");
  const acc = (i) => json.accessors[i];
  let tris = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      if (prim.indices !== undefined) tris += acc(prim.indices).count / 3;
      else tris += acc(prim.attributes.POSITION).count / 3;
    }
  }
  return tris;
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/** Mini-Render-Seite (three GLTFLoader, Spiel-nahe Kamera leicht von oben —
 *  Wandfuß-Perspektive, Top-Facetten lesbar). */
function harnessHtml() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;background:#b8b8b8;overflow:hidden}
    canvas{display:block}
  </style><script type="importmap">
    {"imports":{"three":"/three.module.js","three/addons/":"/addons/"}}
  </script></head><body><script type="module">
    import * as THREE from "/three.module.js";
    import { GLTFLoader } from "/GLTFLoader.js";
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setSize(${VW}, ${VH});
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);
    const gl = renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    window.__renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb8b8b8);
    const camera = new THREE.PerspectiveCamera(40, ${VW / VH}, 0.1, 1000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.2);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.35);
    fill.position.set(-4, 2, -3);
    scene.add(fill);
    window.__ready = false;
    const model = new URLSearchParams(location.search).get("model") || "model.glb";
    new GLTFLoader().load("/" + model, (gltf) => {
      const obj = gltf.scene;
      scene.add(obj);
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      camera.position.set(center.x + maxDim * 0.9, center.y + maxDim * 0.65, center.z + maxDim * 1.2);
      camera.lookAt(center);
      renderer.render(scene, camera);
      window.__ready = true;
    });
  </script></body></html>`;
}

const result = {
  script: "scripts/m11-geroell-probe.mjs",
  at: new Date().toISOString(),
  trisLimit: GEROELL_TRIS_LIMIT,
  recipes: {},
  rendererString: null,
  rendererValid: false,
  shotsDir: SHOTS,
  pass: false,
};

const found = {};
for (const name of RECIPES) {
  const job = glbJobDir(name);
  const glb = job ? join(FORGE, job, `${name}.glb`) : null;
  if (!glb || !existsSync(glb)) { result.recipes[name] = { job, glb, error: "GLB fehlt" }; continue; }
  const tris = countGlbTris(readFileSync(glb));
  found[name] = { job, glb, tris: Math.round(tris), bytes: readFileSync(glb).length };
  result.recipes[name] = { ...found[name], trisOk: tris <= GEROELL_TRIS_LIMIT };
}

mkdirSync(EVIDENCE, { recursive: true });
mkdirSync(TMP_WWW, { recursive: true });
copyFileSync(join(REPO, "node_modules/three/build/three.module.js"), join(TMP_WWW, "three.module.js"));
copyFileSync(join(REPO, "node_modules/three/build/three.core.js"), join(TMP_WWW, "three.core.js"));
copyFileSync(join(REPO, "node_modules/three/examples/jsm/loaders/GLTFLoader.js"), join(TMP_WWW, "GLTFLoader.js"));
mkdirSync(join(TMP_WWW, "utils"), { recursive: true });
for (const u of ["BufferGeometryUtils.js", "SkeletonUtils.js"]) {
  copyFileSync(join(REPO, "node_modules/three/examples/jsm/utils", u), join(TMP_WWW, "utils", u));
}
writeFileSync(join(TMP_WWW, "index.html"), harnessHtml());

const port = 5960 + Math.floor(Math.random() * 40);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", TMP_WWW], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

let browser = null;
try {
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  for (const name of RECIPES) {
    const f = found[name];
    if (!f) continue;
    copyFileSync(f.glb, join(TMP_WWW, `${name}.glb`));
    await page.goto(`${base}/index.html?model=${name}.glb&r=${Date.now()}`);
    await page.waitForFunction("window.__ready === true", null, { timeout: 20000 });
    await page.waitForTimeout(150);
    result.rendererString ??= await page.evaluate("window.__renderer");
    const shotPath = join(SHOTS, `m11-${name}.png`);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: shotPath });
    copyFileSync(shotPath, join(EVIDENCE, `m11-${name}.png`));
    result.recipes[name].shot = shotPath;
    result.recipes[name].shotEvidence = join(EVIDENCE, `m11-${name}.png`);
  }
  result.errors = errors;
  result.rendererValid = !!result.rendererString && !/swiftshader|llvmpipe/i.test(result.rendererString);
  result.pass = RECIPES.every((n) => {
    const r = result.recipes[n];
    return r && !r.error && r.trisOk && r.shot && errors.length === 0 && result.rendererValid;
  });
} finally {
  if (browser) await browser.close();
  server.kill();
}

writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);

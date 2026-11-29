/**
 * m11-shader-wrap-rest-probe.mjs — Lane m11-render3d-shader-wrap-rest (K1/K4).
 *
 * Prüft die Shader-Kompilier-Gesundheit der Reaktions-Wraps (Lantern/Firefly/
 * Pilz/Wisp an Welt-Materialien, src/render3d/materials.ts + lights.ts):
 *
 *  - jsErrors + THREE-Shader-Kompilierfehler im Harness (ZIELSZENE seed 90211,
 *    gefrorene Szene wie m11-fx-kern-sat-probe) — Ziel: 0.
 *  - Material-Audit im Page-Kontext: je Welt-ShaderMaterial, ob das Fragment
 *    `vWorld` referenziert (Wortgrenze, NICHT vWorldW) und ob es
 *    `varying vec3 vWorld;` deklariert — refs ohne decl = kaputter Shader
 *    (render schwarz/tot). Wrap-Flags je Material + void-main-Zählung.
 *  - Requisiten-Kontroll-Shot: Props einmal aus/blenden und diffen → Props
 *    rendern nicht schwarz (Diff-Pixel mit Luma > 16).
 *  - Node-seitiger Wrap-Guard-grep: alle Wrap-Sites nutzen LF_VWORLD_DECL_RE,
 *    kein `includes("varying vec3 vWorld")`-Substring-Match mehr.
 *
 * Aufruf: node scripts/m11-shader-wrap-rest-probe.mjs [--tag vorher|nachher]
 * Belege: ~/games/.evidence/m11-render3d-shader-wrap-rest/shader-wrap-<tag>.json
 * Abnahme-Bild: shots/abnahme/m11-shader-wrap-rest-<tag>.png (nur nachher)
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(homedir(), "games/.evidence/m11-render3d-shader-wrap-rest");
const PORT = 9800 + Math.floor(Math.random() * 190);
const BASE = `http://127.0.0.1:${PORT}`;

const argTag = process.argv.includes("--tag")
  ? process.argv[process.argv.indexOf("--tag") + 1]
  : "ist";

/** Tore (K4): 0 jsErrors, 0 kaputte Materialien, Props-Diff sichtbar + nicht schwarz. */
export const GATE_JS_ERRORS = 0;
export const GATE_BROKEN_MATERIALS = 0;
export const GATE_PROPS_DIFF_PX = 200;
export const GATE_PROPS_DIFF_LUMA_MIN = 16;

const FORGE = join(homedir(), "games/.assetforge/done");
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
function glbJobDir(name) {
  if (!existsSync(FORGE)) return null;
  const dirs = readDirSafe(FORGE);
  return dirs.find((d) => d.includes(`-${name}-`)) ?? null;
}
import { readdirSync } from "node:fs";
function readDirSafe(p) { try { return readdirSync(p); } catch { return []; } }

const result = {
  script: "scripts/m11-shader-wrap-rest-probe.mjs",
  at: new Date().toISOString(),
  tag: argTag,
  scenario: "ZIELSZENE (Nacht-Moor-Diorama, seed 90211) gefroren; LightsRig-Wraps angewandt; Shader-Audit + Requisiten-Diff",
  gates: { jsErrors: GATE_JS_ERRORS, brokenMaterials: GATE_BROKEN_MATERIALS, propsDiffPx: GATE_PROPS_DIFF_PX, propsDiffLumaMin: GATE_PROPS_DIFF_LUMA_MIN },
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  shaderErrors: [],
  materials: [],
  brokenMaterials: [],
  wrapGuard: null,
  propsDiff: null,
  stillSha256: null,
  checks: {},
  pass: false,
  errors: [],
};

/* 1) Node-seitiger Wrap-Guard-grep (Beleg: alle Sites nutzen den Grenz-Guard) - */

function wrapGuardGrep() {
  const files = ["src/render3d/materials.ts", "src/render3d/lights.ts"];
  const out = { sites: [], unguardedSubstringCheck: [], sharedGuard: "LF_VWORLD_DECL_RE" };
  for (const f of files) {
    const src = readFileSync(join(REPO, f), "utf8");
    const lines = src.split("\n");
    lines.forEach((l, i) => {
      const code = l.replace(/^[ \t]*[/*]+[ \t]*/, ""); // Dok-Kommentar-Zeilen ignorieren
      // Substring-Check ohne Grenz-Prüfung (der alte Bug):
      if (/^[ \t]*[/*]/.test(l)) return; // Kommentarzeile
      if (/includes\(\s*[`"']varying vec3 vWorld/.test(code)) {
        out.unguardedSubstringCheck.push(`${f}:${i + 1}: ${l.trim()}`);
      }
      // Wrap-Site: jede Funktion, die einen Reaktions-Wrap anhängt (heuristic:
      // Guard-Zeilen direkt mitzählen)
      if (/LF_VWORLD_DECL_RE\.test/.test(l)) out.sites.push(`${f}:${i + 1} guard ok`);
    });
    if (/export const LF_VWORLD_DECL_RE\b/.test(src) === false && f.endsWith("materials.ts")) {
      out.unguardedSubstringCheck.push(`${f}: LF_VWORLD_DECL_RE fehlt`);
    }
  }
  return out;
}
result.wrapGuard = wrapGuardGrep();

/* 2) Probe-Entry (Route-Interception statt main.ts — main.ts bleibt fremd) --- */

const body = `import * as THREE from "${BASE}/node_modules/three/build/three.module.js";
import {
  buildZielszeneLayout, createZielszeneSource, ZIELSZENE_CAM_GAME, ZIELSZENE_RES_W, ZIELSZENE_RES_H,
} from "${BASE}/src/render3d/zielszene.ts";
import { WorldField, heightNearest } from "${BASE}/src/render3d/worldfield";
import { LightsRig } from "${BASE}/src/render3d/lights";
import { PostPipeline } from "${BASE}/src/render3d/post";
import { BillboardLayer } from "${BASE}/src/render3d/billboards";
import { DetailLayer } from "${BASE}/src/render3d/details";
import { PropFieldGltf } from "${BASE}/src/render3d/propsGltf";
import { biomeWeights } from "${BASE}/src/worldgen/biome";
import { WORLD_SEED } from "${BASE}/src/render3d/terrain";

const W = ZIELSZENE_RES_W, H = ZIELSZENE_RES_H;
const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, W / H, 0.5, 300);

const layout = buildZielszeneLayout();
const source = createZielszeneSource(layout);
const sim = source.view;
const lights = new LightsRig(scene);
const post = new PostPipeline(renderer, W, H);
const world = new WorldField(null);
scene.add(world.group);
const details = new DetailLayer();
scene.add(details.group);
const props = new PropFieldGltf(sim.playerX, sim.playerZ);
scene.add(props.group);
const billboards = new BillboardLayer(sim, scene);

const biomeScratch = new Float32Array(3);

/* Shader-Kompilierfehler fangen: THREE logt via console.error ("THREE.WebGLProgram:
 * Shader Error ... 'vWorld' : undeclared identifier"). */
window.__shaderErrors = [];
{
  const origErr = console.error.bind(console);
  console.error = (...args) => {
    const s = args.map((a) => (typeof a === "string" ? a : "")).join(" ");
    if (/Shader Error|undeclared identifier|THREE\\.WebGLProgram/.test(s)) {
      const idents = [...s.matchAll(/'([A-Za-z_][A-Za-z0-9_]*)'\\s*:\\s*undeclared identifier/g)].map((m) => m[1]);
      window.__shaderErrors.push({ head: s.slice(0, 400), idents: [...new Set(idents)] });
    }
    origErr(...args);
  };
}

let running = true;
function poseCamera() {
  const groundY = heightNearest(sim.playerX, sim.playerZ);
  const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
  const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
  const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / H;
  const sx = Math.round(sim.playerX / texel) * texel;
  const sz = Math.round(sim.playerZ / texel) * texel;
  camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
  camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
  camera.updateProjectionMatrix();
  camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);
}
function composeScene() {
  source.advance(0); // Szene eingefroren
  lights.update(sim.playerX, sim.playerZ, 0);
  lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
  billboards.update(sim, lights.lantern.position, 0);
  poseCamera();
  world.update(camera.position, lights.lantern.position, 0);
  details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
}
function frame() {
  if (running) {
    composeScene();
    post.render(scene, camera, 0);
  }
  window.requestAnimationFrame(frame);
}

/** Material-Audit: refs(vWorld, Wortgrenze) ohne decl = kaputter Shader. */
const DECL_RE = /\\bvarying\\s+vec3\\s+vWorld\\s*;/;
function auditMaterials() {
  const out = [];
  scene.traverse((o) => {
    const mats = [];
    if (Array.isArray(o.material)) mats.push(...o.material);
    else if (o.material) mats.push(o.material);
    for (const mat of mats) {
      if (!mat.isShaderMaterial || !mat.fragmentShader) continue;
      const fs = mat.fragmentShader;
      const refs = (fs.match(/\\bvWorld\\b/g) || []).length;
      const decl = DECL_RE.test(fs);
      const wraps = {
        lantern: fs.includes("lfLanternOrigMain"),
        firefly: fs.includes("uFireflyLights"),
        pilz: fs.includes("uPilzLights"),
        wisp: fs.includes("uWispLights"),
      };
      const mains = fs.split("void main()").length - 1;
      let tag = mat.name || "";
      if (!tag) {
        if (fs.includes("uMist")) tag = "mist-mat";
        else if (fs.includes("uFireflyLights")) tag = "firefly-wrapped";
        else tag = "shadermat";
      }
      out.push({ id: tag + ":" + mat.uuid.slice(0, 8), refs, decl, wraps, mains, broken: refs > 0 && !decl });
    }
  });
  return out;
}

/** Requisiten-Diff: Props aus/blenden, kontrolliert rendern, diffen. */
async function propsDiff() {
  running = false;
  const grab = () => { post.render(scene, camera, 0); return canvas.toDataURL("image/png"); };
  props.group.visible = false;
  const a = grab();
  props.group.visible = true;
  const b = grab();
  running = true;  const load = (u) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u; });
  const ia = await load(a), ib = await load(b);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const cx = c.getContext("2d");
  cx.drawImage(ia, 0, 0);
  const d1 = cx.getImageData(0, 0, W, H).data;
  cx.clearRect(0, 0, W, H);
  cx.drawImage(ib, 0, 0);
  const d2 = cx.getImageData(0, 0, W, H).data;
  let diffPx = 0, lumaSum = 0, blackDiff = 0;
  for (let i = 0; i < d1.length; i += 4) {
    const dr = Math.abs(d2[i] - d1[i]), dg = Math.abs(d2[i + 1] - d1[i + 1]), db = Math.abs(d2[i + 2] - d1[i + 2]);
    const s = dr + dg + db;
    if (s > 12) {
      diffPx++;
      const luma = 0.299 * d2[i] + 0.587 * d2[i + 1] + 0.114 * d2[i + 2];
      lumaSum += luma;
      if (luma < 8) blackDiff++;
    }
  }
  return { diffPx, meanLuma: diffPx ? +(lumaSum / diffPx).toFixed(1) : 0, blackDiffPx: blackDiff };
}

/** Kontroll-Shot "Requisiten-Umfeld": Kamera zielt auf ein bekanntes Requisit
 *  (moor-laternenpfahl, dem Spieler nächste GLB-Instanz) — sonst ist kein
 *  Requisit im engen Kamera-Ausschnitt (fov 25°, dist 14) und ein Diff beweist
 *  nichts. Diff gegen props.group.visible=false isoliert die Requisiten-Pixel. */
const PROP_TARGET = { x: 70.05724615023749, z: 62.48354827715892, name: "moor-laternenpfahl" };
async function propShot() {
  running = false;
  const gy = heightNearest(PROP_TARGET.x, PROP_TARGET.z);
  camera.position.set(PROP_TARGET.x - 4.5, gy + 2.6, PROP_TARGET.z - 4.0);
  camera.fov = 30;
  camera.updateProjectionMatrix();
  camera.lookAt(PROP_TARGET.x, gy + 1.4, PROP_TARGET.z);
  const grab = () => { post.render(scene, camera, 0); return canvas.toDataURL("image/png"); };
  const b = grab();
  props.group.visible = false;
  const a = grab();
  props.group.visible = true;
  running = true;
  const load = (u) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u; });
  const ia = await load(a), ib = await load(b);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const cx = c.getContext("2d");
  cx.drawImage(ia, 0, 0);
  const d1 = cx.getImageData(0, 0, W, H).data;
  cx.clearRect(0, 0, W, H);
  cx.drawImage(ib, 0, 0);
  const d2 = cx.getImageData(0, 0, W, H).data;
  let diffPx = 0, lumaSum = 0, blackDiff = 0;
  for (let i = 0; i < d1.length; i += 4) {
    const dr = Math.abs(d2[i] - d1[i]), dg = Math.abs(d2[i + 1] - d1[i + 1]), db = Math.abs(d2[i + 2] - d1[i + 2]);
    const s = dr + dg + db;
    if (s > 12) {
      diffPx++;
      const luma = 0.299 * d2[i] + 0.587 * d2[i + 1] + 0.114 * d2[i + 2];
      lumaSum += luma;
      if (luma < 8) blackDiff++;
    }
  }
  return {
    target: PROP_TARGET, groundY: gy,
    diffPx, meanLuma: diffPx ? +(lumaSum / diffPx).toFixed(1) : 0, blackDiffPx: blackDiff,
    shot: b,
  };
}

window.__shaderwrap = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  propsReady: props.ready,
  propsStatus: () => props.status,
  propsGroupInfo: () => {
    let meshes = 0, mats = [];
    props.group.traverse((o) => {
      if (o.isMesh) { meshes++; const m = o.material; if (m && !mats.includes(m)) mats.push(m); }
    });
    return {
      children: props.group.children.length, meshes,
      matTypes: mats.map((m) => ({ type: m.type, name: m.name, broken: !!(m.__webglShader === undefined) })),
      visible: props.group.visible,
    };
  },
  capture: () => canvas.toDataURL("image/png"),
  auditMaterials,
  propsDiff,
  propShot,
};

window.requestAnimationFrame(frame);
`;

/* 3) Vite-Dev-Server + Playwright ------------------------------------------- */

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
);

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${BASE}/src/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error("dev server nicht bereit");
}
async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}
function saveDataUrl(dataUrl, path) {
  const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  writeFileSync(path, buf);
  return sha256(buf);
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  await context.route("**/v2/props/*.glb", (route) => {
    const name = route.request().url().split("/").pop().replace(".glb", "");
    const dir = glbJobDir(name);
    if (!dir || !existsSync(join(FORGE, dir, `${name}.glb`))) return route.fulfill({ status: 404, body: "unbekannt" });
    return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(join(FORGE, dir, `${name}.glb`)) });
  });

  await context.route("**/src/render3d/main.ts*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body }),
  );

  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.jsErrors.push(`console: ${m.text().slice(0, 400)}`);
  });

  await page.goto(`${BASE}/src/render3d/index.html?zielszene=1`, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__shaderwrap), null, { timeout: 60000 });

  result.rendererString = await page.evaluate(() => window.__shaderwrap.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);

  await page.evaluate(() => window.__shaderwrap.propsReady);

  // Patch-Lauf der LightsRig (patchMaterialsTick alle 60 Frames) sicher
  // durchlaufen lassen + Shader-Kompilierung auslösen.
  await page.waitForFunction(() => window.__shaderErrors !== undefined, null, { timeout: 5000 });
  await new Promise((res) => setTimeout(res, 4000));

  result.shaderErrors = await page.evaluate(() => window.__shaderErrors);
  result.materials = await page.evaluate(() => window.__shaderwrap.auditMaterials());
  result.brokenMaterials = result.materials.filter((m) => m.broken);
  result.propsStatus = await page.evaluate(() => window.__shaderwrap.propsStatus());
  result.propsGroupInfo = await page.evaluate(() => window.__shaderwrap.propsGroupInfo());

  const still = await page.evaluate(() => window.__shaderwrap.capture());
  result.propsDiff = await page.evaluate(() => window.__shaderwrap.propsDiff());
  result.propShot = await page.evaluate(async () => {
    const r = await window.__shaderwrap.propShot();
    return { target: r.target, groundY: r.groundY, diffPx: r.diffPx, meanLuma: r.meanLuma, blackDiffPx: r.blackDiffPx, shot: r.shot };
  });
  const propShotPath = argTag === "nachher"
    ? join(REPO, "shots/abnahme", `m11-shader-wrap-rest-props-${argTag}.png`)
    : join(OUT, `props-still-${argTag}.png`);
  result.propShotSha256 = saveDataUrl(result.propShot.shot, propShotPath);
  delete result.propShot.shot;
  result.propShotPath = propShotPath;
  const shotPath = argTag === "nachher"
    ? join(REPO, "shots/abnahme", `m11-shader-wrap-rest-${argTag}.png`)
    : join(OUT, `still-${argTag}.png`);
  mkdirSync(join(shotPath, ".."), { recursive: true });
  result.stillSha256 = saveDataUrl(still, shotPath);
  result.stillPath = shotPath;
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill("SIGTERM");
}

/* 4) Tore ------------------------------------------------------------------- */

result.checks = {
  renderer: { pass: result.rendererValid, value: result.rendererString },
  jsErrors: {
    pass: result.jsErrors.length === GATE_JS_ERRORS,
    value: result.jsErrors.length,
    limit: GATE_JS_ERRORS,
  },
  shaderErrors: {
    pass: result.shaderErrors.length === 0,
    value: result.shaderErrors.map((e) => ({ head: e.head.slice(0, 160), idents: e.idents })),
    limit: 0,
  },
  brokenMaterials: {
    pass: result.brokenMaterials.length === GATE_BROKEN_MATERIALS,
    value: result.brokenMaterials,
    limit: GATE_BROKEN_MATERIALS,
  },
  wrapGuard: {
    pass: result.wrapGuard.unguardedSubstringCheck.length === 0 && result.wrapGuard.sites.length >= 4,
    value: result.wrapGuard,
    note: "alle Wrap-Sites nutzen LF_VWORLD_DECL_RE, kein includes(\"varying vec3 vWorld\")-Substring-Match",
  },
  propsNotBlack: {
    pass: Boolean(result.propsDiff)
      && (result.propsDiff.diffPx >= GATE_PROPS_DIFF_PX || (result.propShot && result.propShot.diffPx >= GATE_PROPS_DIFF_PX))
      && (result.propsDiff.meanLuma >= GATE_PROPS_DIFF_LUMA_MIN || (result.propShot && result.propShot.meanLuma >= GATE_PROPS_DIFF_LUMA_MIN)),
    value: { playerView: result.propsDiff, propView: result.propShot ? { diffPx: result.propShot.diffPx, meanLuma: result.propShot.meanLuma, blackDiffPx: result.propShot.blackDiffPx } : null },
    limits: { diffPx: GATE_PROPS_DIFF_PX, meanLuma: GATE_PROPS_DIFF_LUMA_MIN },
    note: "Diff Requisiten an/aus; Prop-View zielt auf moor-laternenpfahl (Kontroll-Shot)",
  },
};
result.pass = Object.values(result.checks).every((c) => c.pass);

writeFileSync(join(OUT, `shader-wrap-${argTag}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  pass: result.pass, tag: argTag, renderer: result.rendererString,
  jsErrors: result.jsErrors.length, shaderErrors: result.shaderErrors,
  brokenMaterials: result.brokenMaterials, propsDiff: result.propsDiff,
  wrapGuard: result.wrapGuard, checks: result.checks, errors: result.errors,
}, null, 2));
process.exit(0);

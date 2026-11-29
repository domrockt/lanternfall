#!/usr/bin/env node
// K3-Beleg: Headless-iGPU-Render der Schweber-Gegner wisp + horror als Prop-Rezepte
// (assets/recipes/enemies/{wisp,horror}-prop.json, OHNE Rig) mit prozeduraler
// Schwebe-Animation aus der Rezept-Spec (procHover).
// Muster: scripts/m11-proc-anim-blob-probe.mjs (nur gelesen; eigene NEU-Anlage,
// Claims m11-proc-anim-palette-schweber — fremde Probe-Skripte unangetastet).
// Kein Griff in src/render3d/**: beide Typen werden aus den Rezept-Parts direkt
// als rohes WebGL2 gebaut (Box/Kegel/Zylinder-Meshes); Frames = hoverM + bodyBobM
// + bobPhaseDeg je NAMED Part aus der Spec (kein Renderer-Sonderwissen).
//   Abnahme-Shots: shots/abnahme/m11-proc-anim-schweber-{wisp,horror}-frame-<n>.png (+ .gif)
//   Belege:        ~/games/.evidence/m11-proc-anim-schweber/  (PNG + GIF + JSON mit Renderer-String)
// Keine FPS-Messung → kein flock.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, resolve } from "node:path";
import process from "node:process";

var PAGE_HTML; // (unten: pageHtml(), Funktions-Deklaration hoistet)
const WORKDIR = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-proc-anim-schweber");
const ABNAHME = join(WORKDIR, "shots/abnahme");
// Schatten-Ellipse je Typ: schwebend → deutlich kleiner als Blob/Wolf
// (Rollout-Offenpunkt aus dem Pilot: "weiche kleine Ellipse"), Horror-Masse
// groesser als Wisp-Kern. Weicher Aussenring nightDeep (Pilot-Lehre, opak).
const SHADOW = { wisp: { rx: 0.18, rz: 0.22 }, horror: { rx: 0.36, rz: 0.44 } };
const TYPES = [
  { id: "wisp", recipe: "assets/recipes/enemies/wisp-prop.json" },
  { id: "horror", recipe: "assets/recipes/enemies/horror-prop.json" },
];

function log(m) {
  console.log(`[schweber-proc-probe] ${m}`);
}

// --- Rezepte + Palette ---------------------------------------------------------

const paletteSrc = readFileSync(join(WORKDIR, "src/palette.ts"), "utf8");
const palette = {};
for (const m of paletteSrc.matchAll(/0x([0-9a-fA-F]{6}),\s*\/\/\s*(\d+)\s+([a-zA-Z]+)/g)) {
  palette[m[3]] = `#${m[1]}`;
}
function roleColor(colorRole) {
  const name = colorRole.split(/[\s(]/)[0];
  const hex = palette[name];
  if (!hex) throw new Error(`Unbekannte Palettenrolle: ${colorRole}`);
  return hex;
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const TRI_PER_SHAPE = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

const loaded = TYPES.map((t) => {
  const recipe = JSON.parse(readFileSync(join(WORKDIR, t.recipe), "utf8"));
  const triEstimate = recipe.parts.reduce((s, p) => s + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
  if (triEstimate > recipe.triangleBudget) throw new Error(`${t.id}: Tri-Schätzung ${triEstimate} > Budget ${recipe.triangleBudget}`);
  if (triEstimate > 1500) throw new Error(`${t.id}: Tri-Schätzung ${triEstimate} > Abnahme-Grenze 1500`);
  return { ...t, recipe, triEstimate };
});

// --- Playwright ----------------------------------------------------------------

const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("/usr/lib/node_modules/playwright");
}
const { chromium } = pw;

const browser = await chromium.launch({
  args: [
    "--use-angle=gles-egl", // Intel-iGPU statt SwiftShader (Stolperfallen 27.11.)
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
  ],
});
try {
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(ABNAHME, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const jsErrors = [];
  page.on("pageerror", (e) => jsErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") jsErrors.push(m.text());
  });
  await page.setContent(pageHtml(), { waitUntil: "load" });

  const info = await page.evaluate(() => {
    const gl = document.getElementById("gl").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)),
      vendor: String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)),
    };
  });
  if (/swiftshader|llvmpipe|software|basic render/i.test(info.renderer)) {
    log(`FAIL: Software-Renderer erkannt (${info.renderer}) — Beleg ungültig.`);
    process.exit(1);
  }
  log(`Renderer: ${info.vendor} — ${info.renderer}`);

  const perType = [];
  for (const t of loaded) {
    const shadow = SHADOW[t.id];
    const payload = {
      parts: t.recipe.parts.map((p) => ({
        ...p,
        color: rgb(roleColor(p.colorRole)),
        emissive: /emissive/.test(p.colorRole) ? 1 : 0,
      })),
      anim: t.recipe.animation,
      heightM: t.recipe.heightM,
      shadowRx: shadow.rx,
      shadowRz: shadow.rz,
    };
    await page.evaluate((data) => window.__init(data), payload);
    await page.waitForFunction("window.__probe && window.__probe.ready === true", null, { timeout: 10000 });

    const shots = [];
    for (let f = 0; f < t.recipe.animation.frames; f++) {
      await page.evaluate((frame) => window.__probe.renderFrame(frame), f);
      const evidencePath = join(EVIDENCE, `m11-proc-anim-schweber-${t.id}-frame-${f}.png`);
      const abnahmePath = join(ABNAHME, `m11-proc-anim-schweber-${t.id}-frame-${f}.png`);
      await page.screenshot({ path: evidencePath });
      await page.screenshot({ path: abnahmePath });
      shots.push({ frame: f, evidencePath, abnahmePath });
    }
    perType.push({ id: t.id, shots });
    log(`${t.id}: ${shots.length} Frames gerendert`);
  }

  // Exakter Palette-Snap (wie Pilot/Blobs, art-director-Korrektur 3): Frames auf
  // die 32 Farben aus src/palette.ts quantisieren — +dither -remap.
  const palettePpm = join(EVIDENCE, "palette-32.ppm");
  const hexes = Object.values(palette);
  writeFileSync(palettePpm, `P3\n32 1\n255\n${hexes.map((h) => `${parseInt(h.slice(1, 3), 16)} ${parseInt(h.slice(3, 5), 16)} ${parseInt(h.slice(5, 7), 16)}`).join("\n")}\n`);
  for (const t of perType) {
    for (const s of t.shots) {
      for (const p of [s.evidencePath, s.abnahmePath]) {
        execSync(`convert "${p}" +dither -remap "${palettePpm}" "${p}.tmp.png" && mv "${p}.tmp.png" "${p}"`);
      }
    }
  }
  log("Palette-Snap (remap, 32 Farben) auf allen Frames ausgeführt.");

  // GIFs als VOLLFRAMES (Pilot-Offenpunkt): 640x480, Tempo aus der Rezept-Spec.
  for (const t of loaded) {
    const fps = t.recipe.animation.fps;
    const delay = Math.round(1000 / fps / 10) * 10;
    const frames = perType.find((p) => p.id === t.id).shots.map((s) => s.evidencePath);
    const gifEvidence = join(EVIDENCE, `m11-proc-anim-schweber-${t.id}.gif`);
    const gifAbnahme = join(ABNAHME, `m11-proc-anim-schweber-${t.id}.gif`);
    const cmd = `convert -delay ${delay} -loop 0 ${frames.map((f) => `"${f}"`).join(" ")} "${gifEvidence}" && cp "${gifEvidence}" "${gifAbnahme}"`;
    execSync(cmd);
    log(`${t.id}: GIF (Vollframes, ${fps} fps) → ${gifEvidence}`);
  }

  const evidence = {
    when: new Date().toISOString(),
    what: "Schweber-Klasse (5/6 der 13 Nicht-Humanoide): wisp + horror als Prop-Rezepte OHNE Rig, prozedurale Schwebe-Animation (procHover) — 4 Frames je Typ direkt aus der Animationsspec im Rezept gerendert (hoverM + bodyBobM + bobPhaseDeg je Named Part, rohes WebGL2, Toon-Licht 3 Stufen, Palette src/palette.ts). Rollout-Offenpunkte übernommen: weiche kleine Schatten-Ellipse (kleiner als Blob/Wolf, Schatten folgt dem Bob aus der Spec), GIFs als Vollframes.",
    recipes: loaded.map((t) => ({
      id: t.id,
      class: t.recipe.class,
      rig: t.recipe.rig,
      parts: t.recipe.parts.length,
      triangleBudget: t.recipe.triangleBudget,
      triEstimate: t.triEstimate,
      heightM: t.recipe.heightM,
      castsShadow: t.recipe.castsShadow,
      texelDensity: t.recipe.texelDensity,
      shadowEllipse: SHADOW[t.id],
      animation: {
        kind: t.recipe.animation.kind,
        frames: t.recipe.animation.frames,
        fps: t.recipe.animation.fps,
        hoverM: t.recipe.animation.hoverM,
        bodyBobM: t.recipe.animation.bodyBobM,
        bobAmplitudeM: t.recipe.animation.bobAmplitudeM,
        bobPhaseDeg: t.recipe.animation.bobPhaseDeg,
      },
    })),
    renderer: { vendor: info.vendor, renderer: info.renderer },
    jsErrors,
    jsErrorCount: jsErrors.length,
  };
  const jsonPath = join(EVIDENCE, "m11-proc-anim-schweber-probe-evidence.json");
  writeFileSync(jsonPath, JSON.stringify(evidence, null, 2));
  log(`Evidence → ${jsonPath}`);

  if (jsErrors.length > 0) {
    log("JS-Fehler im Probe-Render: " + jsErrors.join(" | "));
    process.exit(1);
  }
  log("OK");
} finally {
  await browser.close();
}

// --- Inline-Seite: rohes WebGL2, Parts aus dem Rezept -------------------------
// (Im Seiten-Code bewusst keine Backticks/Template-Literals.)

function pageHtml() { return `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0}</style></head>
<body><canvas id="gl" width="640" height="480"></canvas>
<script>
"use strict";
var VSH = [
  "attribute vec3 aPos;",
  "attribute vec3 aNormal;",
  "attribute vec3 aColor;",
  "attribute float aE;",
  "uniform mat4 uProj, uView;",
  "varying vec3 vN, vC, vE;",
  "void main() {",
  "  vN = aNormal; vC = aColor; vE = vec3(aE);",
  "  gl_Position = uProj * uView * vec4(aPos, 1.0);",
  "}",
].join("\\n");
var FSH = [
  "precision mediump float;",
  "varying vec3 vN, vC, vE;",
  "uniform float uAlpha;",
  "void main() {",
  "  vec3 L = normalize(vec3(-0.15, 1.0, 0.95));", // stark von vorn (art-director-Korrektur): Front zeigt die Rezept-Farbe in der hellsten Toon-Stufe
  "  float d = max(dot(normalize(vN), L), 0.0);",
  "  float s = d < 0.25 ? 0.55 : (d < 0.66 ? 0.8 : 1.0);",
  "  vec3 c = vC * s;",
  "  if (vE.r > 0.5) c = vC;", // emissive (Augen/Herz) ungeschwaecht
  "  gl_FragColor = vec4(c, uAlpha);",
  "}",
].join("\\n");
function perspective(fovY, aspect, near, far) {
  var f = 1 / Math.tan(fovY / 2);
  var o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = (2 * far * near) / (near - far);
  return o;
}
function norm3(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function lookAt(eye, target, up) {
  var z = norm3(sub3(eye, target)), x = norm3(cross3(up, z)), y = cross3(z, x);
  var o = new Float32Array(16);
  o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
  o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
  o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
  o[12] = -dot3(x, eye); o[13] = -dot3(y, eye); o[14] = -dot3(z, eye); o[15] = 1;
  return o;
}
// Part-Meshes: Layout je Vertex [x,y,z, nx,ny,nz, r,g,b, emissive].
function pushTri(out, a, b, c) {
  var nx = (b[1]-a[1])*(c[2]-a[2]) - (b[2]-a[2])*(c[1]-a[1]);
  var ny = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
  var nz = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  var l = Math.hypot(nx, ny, nz) || 1;
  var tri = [a, b, c];
  for (var i = 0; i < 3; i++) {
    var p = tri[i];
    out.push(p[0], p[1], p[2], nx/l, ny/l, nz/l, p[3], p[4], p[5], p[6]);
  }
}
function box(s, off, col, em) {
  var sx = s[0]/2, sy = s[1]/2, sz = s[2]/2, ox = off[0], oy = off[1], oz = off[2];
  function P(x, y, z) { return [ox + x*sx, oy + y*sy, oz + z*sz, col[0], col[1], col[2], em]; }
  var v = [
    P(-1,-1,-1), P(1,-1,-1), P(1,1,-1), P(-1,1,-1),
    P(-1,-1, 1), P(1,-1, 1), P(1,1, 1), P(-1,1, 1),
  ];
  var o = [];
  pushTri(o, v[4], v[5], v[6]); pushTri(o, v[4], v[6], v[7]); // +z
  pushTri(o, v[1], v[0], v[3]); pushTri(o, v[1], v[3], v[2]); // -z
  pushTri(o, v[1], v[2], v[6]); pushTri(o, v[1], v[6], v[5]); // +x
  pushTri(o, v[0], v[4], v[7]); pushTri(o, v[0], v[7], v[3]); // -x
  pushTri(o, v[3], v[7], v[6]); pushTri(o, v[3], v[6], v[2]); // +y
  pushTri(o, v[0], v[1], v[5]); pushTri(o, v[0], v[5], v[4]); // -y
  return o;
}
function cone(s, off, col, em) {
  var r = s[0] / 2, h = s[1], ox = off[0], oy = off[1], oz = off[2];
  var apex = [ox, oy + h, oz, col[0], col[1], col[2], em];
  var o = [];
  for (var i = 0; i < 6; i++) {
    var a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2;
    var b0 = [ox + r * Math.cos(a0), oy, oz + r * Math.sin(a0), col[0], col[1], col[2], em];
    var b1 = [ox + r * Math.cos(a1), oy, oz + r * Math.sin(a1), col[0], col[1], col[2], em];
    pushTri(o, apex, b0, b1);
    pushTri(o, [ox, oy, oz, col[0], col[1], col[2], em], b1, b0);
  }
  return o;
}
function cylinder(s, off, col, em) {
  // offsetM = MITTE der Part-Box (prop-set-Konvention, wie box/cone? — box ist
  // zentriert); Zylinder von oy - h/2 (Unterkante) bis oy + h/2 (Oberkante).
  var r = s[0] / 2, h = s[1], ox = off[0], oy = off[1] - h / 2, oz = off[2];
  function C(a, y) { return [ox + r * Math.cos(a), oy + y, oz + r * Math.sin(a), col[0], col[1], col[2], em]; }
  var top = [ox, oy + h, oz, col[0], col[1], col[2], em], bot = [ox, oy, oz, col[0], col[1], col[2], em];
  var o = [];
  for (var i = 0; i < 6; i++) {
    var a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2;
    var t0 = C(a0, h), t1 = C(a1, h), b0 = C(a0, 0), b1 = C(a1, 0);
    pushTri(o, t0, b0, b1); pushTri(o, t0, b1, t1);
    pushTri(o, top, t1, t0);
    pushTri(o, bot, b0, b1);
  }
  return o;
}
function buildPart(p) {
  if (p.shape === "box") return box(p.sizeM, p.offsetM, p.color, p.emissive);
  if (p.shape === "cone") return cone(p.sizeM, p.offsetM, p.color, p.emissive);
  if (p.shape === "cylinder") return cylinder(p.sizeM, p.offsetM, p.color, p.emissive);
  throw new Error("shape nicht unterstuetzt: " + p.shape);
}

var gl = document.getElementById("gl").getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
function compile(type, src) {
  var sh = gl.createShader(type);
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}
var prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VSH));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FSH));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
var loc = {
  aPos: gl.getAttribLocation(prog, "aPos"),
  aNormal: gl.getAttribLocation(prog, "aNormal"),
  aColor: gl.getAttribLocation(prog, "aColor"),
  aE: gl.getAttribLocation(prog, "aE"),
  uProj: gl.getUniformLocation(prog, "uProj"),
  uView: gl.getUniformLocation(prog, "uView"),
  uAlpha: gl.getUniformLocation(prog, "uAlpha"),
};
gl.enable(gl.DEPTH_TEST);

var DATA = null, proj = null, view = null;
window.__init = function (data) {
  DATA = data;
  gl.clearColor(0.306, 0.373, 0.431, 1); // fog (0x4e5f6e) — Probe-Hintergrund
  proj = perspective(38 * Math.PI / 180, 640 / 480, 0.1, 20);
  var h = data.heightM || 0.8;
  var camTarget = [0, h * 0.75, 0.05];
  var camEye = [1.45 + h * 0.12, 0.75 + h * 0.35, 2.05 + h * 0.2];
  // Zoom-out entlang der Blickachse (art-director Re-Review 4-6): x1.25 —
  // Schatten-Bogen schliesst mit Luft im Frame, Stirn-Dach bleibt drin.
  var camEye2 = [
    camTarget[0] + (camEye[0] - camTarget[0]) * 1.25,
    camTarget[1] + (camEye[1] - camTarget[1]) * 1.25,
    camTarget[2] + (camEye[2] - camTarget[2]) * 1.25,
  ];
  view = lookAt(camEye2, camTarget, [0, 1, 0]);
  window.__probe = { ready: true, renderFrame: renderFrame };
};
// procHover: koerperweiter Bob (bodyBobM[f]) + Phase je NAMED Part (bobPhaseDeg,
// Grad in 90er-Schritten = zeitversetzt um 0..3 Frames). KEIN scalePulse —
// Schweber haben keinen Bodenkontakt, kein Squash (Spec im Rezept).
function partBob(name, f) {
  var anim = DATA.anim;
  var phases = anim.bobPhaseDeg || {};
  var deg = phases[name] || 0;
  var steps = Math.round(deg / 90) % 4;
  return anim.bodyBobM[(f + steps) % 4];
}
function frameVerts(f) {
  var anim = DATA.anim;
  var body = [], shadow = [];
  for (var i = 0; i < DATA.parts.length; i++) {
    var p = DATA.parts[i];
    var verts = buildPart(p);
    var dy = partBob(p.name, f); // Schwebe: Bob hebt/senkt JEDES Part (Phase aus der Spec)
    for (var k = 0; k < verts.length; k += 10) {
      verts[k + 1] += dy;
      for (var j = 0; j < 10; j++) body.push(verts[k + j]);
    }
  }
  // Bodenplatte (blueGrey 0x2a3547) — art-director-Korrektur: der Schatten braucht
  // >= 2 Farb-Stufen Kontrast (nacht-Boden machte die kleine Ellipse unsichtbar).
  var g = box([3, 0.02, 3], [0, -0.01, 0], [0.165, 0.208, 0.278], 0);
  for (var k3 = 0; k3 < g.length; k3++) body.push(g[k3]);
  // Kontaktschatten: schwebend → weiche KLEINE ELLIPSE mit gekruemmten Konturen
  // (art-director Re-Review: hartkantige Rauten-Quads = FAIL). 14-Segmente-
  // Ellipse, zwei Bänder: ink-Kern (0..0.62) + nightDeep-Ring (0.62..1.0) —
  // weiche 3-Stufen-Abstufung gegen den blueGrey-Boden, opak (Pilot-Lehre).
  // Groesse folgt dem Bob aus der Spec: Koerper hoch → Schatten kleiner.
  var rx = DATA.shadowRx * (1 - (anim.bodyBobM[f] / anim.hoverM) * 0.6);
  var rz = DATA.shadowRz * (1 - (anim.bodyBobM[f] / anim.hoverM) * 0.6);
  var NSEG = 14, INK = 0.62;
  var yRing = 0.004, yInk = 0.006;
  function ellipsePt(a, s, y) { return [s * rx * Math.cos(a), y, s * rz * Math.sin(a), 0, 1, 0]; }
  function band(verts, s0, s1, y0, y1, col) {
    for (var i = 0; i < NSEG; i++) {
      var a0 = (i / NSEG) * Math.PI * 2, a1 = ((i + 1) / NSEG) * Math.PI * 2;
      var p00 = ellipsePt(a0, s0, y0), p01 = ellipsePt(a1, s0, y0);
      var p10 = ellipsePt(a0, s1, y1), p11 = ellipsePt(a1, s1, y1);
      var q = [p00, p10, p11, p00, p11, p01];
      for (var k = 0; k < 6; k++) {
        verts.push(q[k][0], q[k][1], q[k][2], 0, 1, 0, col[0], col[1], col[2], 0);
      }
    }
  }
  band(shadow, INK, 1.0, yRing, yRing, [0.039, 0.055, 0.086]); // nightDeep-Ring 0x0a0e16
  band(shadow, 0.0, INK, yInk, yInk, [0.023, 0.027, 0.047]);   // ink-Kern 0x06070c
  return { body: new Float32Array(body), shadow: new Float32Array(shadow) };
}
function drawPass(verts, alpha, depthWrite) {
  gl.depthMask(depthWrite);
  gl.uniform1f(loc.uAlpha, alpha);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  var stride = 10 * 4;
  gl.enableVertexAttribArray(loc.aPos);
  gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(loc.aNormal);
  gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(loc.aColor);
  gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(loc.aE);
  gl.vertexAttribPointer(loc.aE, 1, gl.FLOAT, false, stride, 36);
  gl.uniformMatrix4fv(loc.uProj, false, proj);
  gl.uniformMatrix4fv(loc.uView, false, view);
  gl.drawArrays(gl.TRIANGLES, 0, verts.length / 10);
  gl.deleteBuffer(buf);
}
// Palette-Snap passiert NICHT in-page (Canvas-Alpha/Pre-Multiplikation macht getImageData
// unzuverlässig), sondern nach dem Screenshot in Node: execSync convert +dither -remap
// auf die exakte 32-Farben-Palette (art-director-Korrektur 3 aus dem Pilot).
function renderFrame(f) {
  var v = frameVerts(f);
  gl.viewport(0, 0, 640, 480);
  gl.depthMask(true); // State aus dem Schatten-Pass des Vorframes zuruecksetzen, sonst cleart DEPTH nicht
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawPass(v.body, 1.0, true); // opak zuerst (Depth-Write) …
  // Schatten opak statt Blending: Canvas-Alpha-Kompositing würde halbtransparente
  // Pixel beim Screenshot über den Seitenhintergrund (weiß) mischen und aufhellen.
  drawPass(v.shadow, 1.0, false); // wird vom Körper per Depth-Test verdeckt
}
</script></body></html>`;
}

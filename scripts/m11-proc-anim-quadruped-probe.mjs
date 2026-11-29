#!/usr/bin/env node
// K3-Beleg: Headless-iGPU-Render der Quadrupeden-Gegner bog_rat + toad als
// Prop-Rezepte (assets/recipes/enemies/{bog-rat,toad}-prop.json, OHNE Rig) mit
// prozeduralem 4-Bein-Walk aus der Rezept-Spec (procWalkQuadruped, Diagonalpaare).
// NEU — NICHT m11-proc-anim-blob-probe.mjs / m11-proc-anim-flyer-probe.mjs anfassen
// (Claims m11-proc-anim-palette-snap-fix). Muster: scripts/m11-proc-anim-blob-probe.mjs
// (Beleg-Pfad, Schatten-Rollout, Palette-Snap, Vollframe-GIFs) + Bein-/Schwanz-
// Transformation wie scripts/m11-wolf-proc-probe.mjs (eingefroren, nur gelesen).
// Kein Griff in src/render3d/**: die Tiere werden aus den Rezept-Parts (Box/Kegel/
// Zylinder) direkt als rohes WebGL2 gebaut; Beinwinkel + bodyBobM je Frame.
//   Abnahme-Shots: shots/abnahme/m11-proc-anim-quadruped-<typ>-frame-<n>.png (+ .gif)
//   Belege:        ~/games/.evidence/m11-proc-anim-quadrupede/  (PNG + GIF + JSON mit Renderer-String)
// Keine FPS-Messung → kein flock.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, resolve } from "node:path";
import process from "node:process";

var PAGE_HTML; // (unten: pageHtml(), Funktions-Deklaration hoistet)
const WORKDIR = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE_BASE = join(process.env.HOME, "games/.evidence");
const ABNAHME = join(WORKDIR, "shots/abnahme");
// Beleg-Pfade je Typ: bog_rat bleibt auf den Quadrupeden-Pfaden (Lane
// m11-proc-anim-quadrupede, unverändert als Vergleichsbeleg), toad schreibt in
// den eigenen Lane-Ordner m11-proc-anim-toad-polish (Lane m11-proc-anim-toad-polish).
// PROBE_ONLY=toad rendert nur den Toad (Mini-Fix-Lauf, bog_rat-Frames unberührt).
const TYPES = [
  { id: "bog_rat", recipe: "assets/recipes/enemies/bog-rat-prop.json", prefix: "m11-proc-anim-quadruped", evidence: "m11-proc-anim-quadrupede" },
  { id: "toad", recipe: "assets/recipes/enemies/toad-prop.json", prefix: "m11-proc-anim-toad", evidence: "m11-proc-anim-toad-polish" },
];

function log(m) {
  console.log(`[quadruped-proc-probe] ${m}`);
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
  return { ...t, recipe, triEstimate };
});
const ONLY = process.env.PROBE_ONLY;
const run = ONLY ? loaded.filter((t) => ONLY.split(",").includes(t.id)) : loaded;
if (run.length === 0) throw new Error(`PROBE_ONLY="${ONLY}" matcht keinen Typ (${loaded.map((t) => t.id).join(", ")})`);
for (const t of run) mkdirSync(join(EVIDENCE_BASE, t.evidence), { recursive: true });

// Beine = Parts, deren Versatz (x/z) mit einem Pivot aus der Animationsspec überein-
// stimmt (Wolf-Probe-Muster). Schwanz analog über tailPivotM (toad hat keinen).
const legMatcher = (recipe) => Object.entries(recipe.animation.pivotsM).map(([leg, p]) => ({ leg, p }));
function legOf(recipe, part) {
  return legMatcher(recipe).find(({ p }) => Math.abs(p[0] - part.offsetM[0]) < 1e-6 && Math.abs(p[2] - part.offsetM[2]) < 1e-6)?.leg ?? null;
}
function isTail(recipe, part) {
  const t = recipe.animation.tailPivotM;
  if (!t) return false;
  return Math.abs(t[0] - part.offsetM[0]) < 1e-6 && Math.abs(t[2] - part.offsetM[2]) < 1e-6;
}
// Kontaktschatten-Fußabdruck (Rollout aus dem Wolf-Re-Review: ~15 % kleiner/mittiger,
// weicher Außenring): aus dem Part-Footprint abgeleitet, Daten aus dem Rezept.
function shadowFootprint(recipe) {
  let ex = 0.1, ez = 0.1;
  for (const p of recipe.parts) {
    ex = Math.max(ex, Math.abs(p.offsetM[0]) + p.sizeM[0] / 2);
    ez = Math.max(ez, Math.abs(p.offsetM[2]) + p.sizeM[2] / 2);
  }
  return { rx: +(ex * 1.5).toFixed(3), rz: +Math.max(0.3, ez * 1.1).toFixed(3) };
}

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
  for (const t of run) {
    const evidenceDir = join(EVIDENCE_BASE, t.evidence);
    const payload = {
      parts: t.recipe.parts.map((p) => ({ ...p, color: rgb(roleColor(p.colorRole)) })),
      legOf: t.recipe.parts.map((p) => legOf(t.recipe, p)),
      isTail: t.recipe.parts.map((p) => isTail(t.recipe, p)),
      anim: t.recipe.animation,
      heightM: t.recipe.heightM,
      footprint: shadowFootprint(t.recipe),
      emissive: rgb(roleColor("glow (Auge)")),
    };
    await page.evaluate((data) => window.__init(data), payload);
    await page.waitForFunction("window.__probe && window.__probe.ready === true", null, { timeout: 10000 });

    const shots = [];
    for (let f = 0; f < t.recipe.animation.frames; f++) {
      await page.evaluate((frame) => window.__probe.renderFrame(frame), f);
      const evidencePath = join(evidenceDir, `${t.prefix}-${t.id}-frame-${f}.png`);
      const abnahmePath = join(ABNAHME, `${t.prefix}-${t.id}-frame-${f}.png`);
      await page.screenshot({ path: evidencePath });
      await page.screenshot({ path: abnahmePath });
      shots.push({ frame: f, evidencePath, abnahmePath });
    }
    perType.push({ id: t.id, shots });
    log(`${t.id}: ${shots.length} Frames gerendert`);
  }

  // Exakter Palette-Snap (wie Pilot/Blobs, art-director-Korrektur 3): Frames auf die
  // 32 Farben aus src/palette.ts quantisieren — +dither -remap.
  const palettePpm = join(EVIDENCE_BASE, run[0].evidence, "palette-32.ppm");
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

  // GIFs als VOLLFRAMES (Pilot-Offenpunkt): kein Crop, kein Zoom — volle 640x480-
  // Frames, Tempo aus der Rezept-Spec (fps je Typ: rat 10, toad 5).
  for (const t of run) {
    const fps = t.recipe.animation.fps;
    const delay = Math.round(1000 / fps / 10) * 10;
    const frames = perType.find((p) => p.id === t.id).shots.map((s) => s.evidencePath);
    const gifEvidence = join(EVIDENCE_BASE, t.evidence, `${t.prefix}-${t.id}.gif`);
    const gifAbnahme = join(ABNAHME, `${t.prefix}-${t.id}.gif`);
    const cmd = `convert -delay ${delay} -loop 0 ${frames.map((f) => `"${f}"`).join(" ")} "${gifEvidence}" && cp "${gifEvidence}" "${gifAbnahme}"`;
    execSync(cmd);
    log(`${t.id}: GIF (Vollframes, ${fps} fps) → ${gifEvidence}`);
  }

  const evidence = {
    when: new Date().toISOString(),
    what: "Quadrupeden-Klasse 3+4 nach dem Wolf-Pilot: bog_rat (Moorratte) + toad (Giftkröte) als Prop-Rezepte OHNE Rig, prozeduraler 4-Bein-Walk (procWalkQuadruped, Diagonalpaare; toad als dokumentierter Hopp-Bob) — 4 Frames je Typ direkt aus der Animationsspec im Rezept gerendert (rohes WebGL2, Toon-Licht 3 Stufen, Palette src/palette.ts). Rollout-Punkte aus dem Pilot übernommen: Kontaktschatten kleiner/mittiger mit weichem Außenring, GIFs als Vollframes. (Dieser Lauf: " + run.map((t) => t.id).join(" + ") + (ONLY ? ` — PROBE_ONLY=${ONLY}` : "") + ", toad mit den Restpunkt-Fixes aus Lane m11-proc-anim-toad-polish: Passing ±7°, Sprungfuesserei mossDark.)",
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
      shadowFootprint: shadowFootprint(t.recipe),
      animation: {
        kind: t.recipe.animation.kind,
        frames: t.recipe.animation.frames,
        fps: t.recipe.animation.fps,
        swingDeg: t.recipe.animation.swingDeg,
        bodyBobM: t.recipe.animation.bodyBobM,
      },
    })),
    renderer: { vendor: info.vendor, renderer: info.renderer },
    jsErrors,
    jsErrorCount: jsErrors.length,
  };
  const jsonPath = run.length === 1
    ? join(EVIDENCE_BASE, run[0].evidence, `${run[0].prefix}-probe-evidence.json`)
    : join(EVIDENCE_BASE, "m11-proc-anim-quadrupede", "m11-proc-anim-quadruped-probe-evidence.json");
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
  "uniform mat4 uProj, uView;",
  "uniform vec3 uEmissive;",
  "varying vec3 vN, vC, vE;",
  "void main() {",
  "  vN = aNormal; vC = aColor;",
  "  vE = (distance(aColor, uEmissive) < 0.02) ? vec3(1.0) : vec3(0.0);",
  "  gl_Position = uProj * uView * vec4(aPos, 1.0);",
  "}",
].join("\\n");
var FSH = [
  "precision mediump float;",
  "varying vec3 vN, vC, vE;",
  "uniform float uAlpha;",
  "void main() {",
  "  vec3 L = normalize(vec3(-0.3, 1.0, 0.75));", // mehr von vorn: Front/Gesicht = mittlere Toon-Stufe
  "  float d = max(dot(normalize(vN), L), 0.0);",
  "  float s = d < 0.25 ? 0.55 : (d < 0.66 ? 0.8 : 1.0);",
  "  vec3 c = vC * s;",
  "  if (vE.r > 0.5) c = vC;", // emissive (glow-Augen) ungeschwaecht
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
// Part-Meshes: Layout je Vertex [x,y,z, nx,ny,nz, r,g,b].
function pushTri(out, a, b, c) {
  var nx = (b[1]-a[1])*(c[2]-a[2]) - (b[2]-a[2])*(c[1]-a[1]);
  var ny = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
  var nz = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  var l = Math.hypot(nx, ny, nz) || 1;
  var tri = [a, b, c];
  for (var i = 0; i < 3; i++) {
    var p = tri[i];
    out.push(p[0], p[1], p[2], nx/l, ny/l, nz/l, p[3], p[4], p[5]);
  }
}
function box(s, off, col) {
  var sx = s[0]/2, sy = s[1]/2, sz = s[2]/2, ox = off[0], oy = off[1], oz = off[2];
  function P(x, y, z) { return [ox + x*sx, oy + y*sy, oz + z*sz, col[0], col[1], col[2]]; }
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
function cone(s, off, col) {
  var r = s[0] / 2, h = s[1], ox = off[0], oy = off[1], oz = off[2];
  var apex = [ox, oy + h, oz, col[0], col[1], col[2]];
  var o = [];
  for (var i = 0; i < 6; i++) {
    var a0 = (i / 6) * Math.PI * 2, a1 = ((i + 1) / 6) * Math.PI * 2;
    var b0 = [ox + r * Math.cos(a0), oy, oz + r * Math.sin(a0), col[0], col[1], col[2]];
    var b1 = [ox + r * Math.cos(a1), oy, oz + r * Math.sin(a1), col[0], col[1], col[2]];
    pushTri(o, apex, b0, b1);
    pushTri(o, [ox, oy, oz, col[0], col[1], col[2]], b1, b0);
  }
  return o;
}
function cylinder(s, off, col) {
  var r = s[0] / 2, h = s[1], ox = off[0], oy = off[1], oz = off[2];
  function C(a, y) { return [ox + r * Math.cos(a), oy + y, oz + r * Math.sin(a), col[0], col[1], col[2]]; }
  var top = [ox, oy + h, oz, col[0], col[1], col[2]], bot = [ox, oy, oz, col[0], col[1], col[2]];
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
  if (p.shape === "box") return box(p.sizeM, p.offsetM, p.color);
  if (p.shape === "cone") return cone(p.sizeM, p.offsetM, p.color);
  if (p.shape === "cylinder") return cylinder(p.sizeM, p.offsetM, p.color);
  throw new Error("shape nicht unterstuetzt: " + p.shape);
}
// Bein-Schwinge (x-Achse um Schulter-/Hueft-Pivot) + Schwanz (Ruheneigung + Yaw),
// Transformation wie im Wolf-Probe (eingefroren): Normalen werden mitgedreht.
function rotX(v, pivot, a) {
  var c = Math.cos(a), s = Math.sin(a);
  var y = v[1] - pivot[1], z = v[2] - pivot[2];
  var ny = pivot[1] + y * c - z * s, nz = pivot[2] + y * s + z * c;
  var rny = v[4] * c - v[5] * s, rnz = v[4] * s + v[5] * c;
  return [v[0], ny, nz, v[3], rny, rnz, v[6], v[7], v[8]];
}
function rotY(v, pivot, a) {
  var c = Math.cos(a), s = Math.sin(a);
  var x = v[0] - pivot[0], z = v[2] - pivot[2];
  var nx = pivot[0] + x * c + z * s, nz = pivot[2] - x * s + z * c;
  var rnx = v[3] * c + v[5] * s, rnz = -v[3] * s + v[5] * c;
  return [nx, v[1], nz, rnx, v[4], rnz, v[6], v[7], v[8]];
}

var gl = document.getElementById("gl").getContext("webgl2", { preserveDrawingBuffer: true });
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
  uProj: gl.getUniformLocation(prog, "uProj"),
  uView: gl.getUniformLocation(prog, "uView"),
  uEmissive: gl.getUniformLocation(prog, "uEmissive"),
  uAlpha: gl.getUniformLocation(prog, "uAlpha"),
};
gl.enable(gl.DEPTH_TEST);

var DATA = null, proj = null, view = null;
window.__init = function (data) {
  DATA = data;
  gl.clearColor(0.306, 0.373, 0.431, 1); // fog (0x4e5f6e) — Probe-Hintergrund
  proj = perspective(38 * Math.PI / 180, 640 / 480, 0.1, 20);
  var h = data.heightM || 0.8;
  view = lookAt([1.45 + h * 0.12, 0.9 + h * 0.1, 2.05 + h * 0.12], [0, h * 0.55, 0.05], [0, 1, 0]);
  gl.uniform3f(loc.uEmissive, data.emissive[0], data.emissive[1], data.emissive[2]);
  window.__probe = { ready: true, renderFrame: renderFrame };
};
function frameVerts(f) {
  var anim = DATA.anim;
  var bob = anim.bodyBobM[f];
  var animal = [], shadow = [];
  for (var i = 0; i < DATA.parts.length; i++) {
    var p = DATA.parts[i];
    var leg = DATA.legOf[i];
    var verts = buildPart(p);
    if (leg) {
      var a = anim.legAnglesDeg[f][leg] * Math.PI / 180;
      var pivot = anim.pivotsM[leg];
      for (var k = 0; k < verts.length; k += 9) {
        var r = rotX(verts.slice(k, k + 9), pivot, a);
        for (var j = 0; j < 9; j++) animal.push(r[j]);
      }
    } else if (DATA.isTail[i]) {
      // Schwanz: Ruheneigung nach hinten + Yaw-Phase je Frame (Wolf-Probe-Muster;
      // toad hat keinen Schwanz-Part — isTail bleibt false).
      var tilt = -(anim.tailRestTiltDeg || 0) * Math.PI / 180;
      var yaw = (anim.tailYawDeg ? anim.tailYawDeg[f] : 0) * Math.PI / 180;
      var tp = anim.tailPivotM;
      for (var k4 = 0; k4 < verts.length; k4 += 9) {
        var r2 = rotY(rotX(verts.slice(k4, k4 + 9), tp, tilt), tp, yaw);
        for (var j2 = 0; j2 < 9; j2++) animal.push(r2[j2]);
      }
    } else {
      for (var k2 = 0; k2 < verts.length; k2 += 9) {
        animal.push(verts[k2], verts[k2+1] + bob, verts[k2+2], verts[k2+3], verts[k2+4], verts[k2+5], verts[k2+6], verts[k2+7], verts[k2+8]);
      }
    }
  }
  // Bodenplatte (night 0x101724) zur Orientierung
  var g = box([3, 0.02, 3], [0, -0.01, 0], [0.063, 0.09, 0.141]);
  for (var k3 = 0; k3 < g.length; k3++) animal.push(g[k3]);
  // Kontaktschatten: Rollout aus dem Pilot (Re-Review): Ellipse ~15 % kleiner und
  // mittiger (cx 0 / cz 0.02) + weicher Außenring (nightDeep zwischen ink und night).
  // rx/rz je Typ aus dem Rezept-Footprint (siehe shadowFootprint in Node).
  var rx = DATA.footprint.rx, rz = DATA.footprint.rz, cx = 0, cz = 0.02;
  var ring = [
    [cx - rx - 0.06, 0.004, cz - rz - 0.06], [cx + rx + 0.06, 0.004, cz - rz - 0.06], [cx + rx + 0.06, 0.004, cz + rz + 0.06],
    [cx - rx - 0.06, 0.004, cz - rz - 0.06], [cx + rx + 0.06, 0.004, cz + rz + 0.06], [cx - rx - 0.06, 0.004, cz + rz + 0.06],
  ];
  for (var k6 = 0; k6 < ring.length; k6++) {
    shadow.push(ring[k6][0], ring[k6][1], ring[k6][2], 0, 1, 0, 0.039, 0.055, 0.086); // nightDeep 0x0a0e16
  }
  var e = [
    [cx - rx, 0.006, cz - rz], [cx + rx, 0.006, cz - rz], [cx + rx, 0.006, cz + rz],
    [cx - rx, 0.006, cz - rz], [cx + rx, 0.006, cz + rz], [cx - rx, 0.006, cz + rz],
  ];
  for (var k5 = 0; k5 < e.length; k5++) {
    shadow.push(e[k5][0], e[k5][1], e[k5][2], 0, 1, 0, 0.023, 0.027, 0.047); // ink 0x06070c
  }
  return { animal: new Float32Array(animal), shadow: new Float32Array(shadow) };
}
function drawPass(verts, alpha, depthWrite) {
  gl.depthMask(depthWrite);
  gl.uniform1f(loc.uAlpha, alpha);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  var stride = 9 * 4;
  gl.enableVertexAttribArray(loc.aPos);
  gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(loc.aNormal);
  gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(loc.aColor);
  gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, stride, 24);
  gl.uniformMatrix4fv(loc.uProj, false, proj);
  gl.uniformMatrix4fv(loc.uView, false, view);
  gl.drawArrays(gl.TRIANGLES, 0, verts.length / 9);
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
  drawPass(v.animal, 1.0, true); // opak zuerst (Depth-Write) …
  // Schatten opak statt Blending: Canvas-Alpha-Kompositing würde halbtransparente
  // Pixel beim Screenshot über den Seitenhintergrund (weiß) mischen und aufhellen.
  drawPass(v.shadow, 1.0, false); // wird vom Körper per Depth-Test verdeckt
}
</script></body></html>`;
}

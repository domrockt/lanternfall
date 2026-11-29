#!/usr/bin/env node
// K3-Beleg (Lane m11-proc-anim-quadrupede-w2): Headless-iGPU-Render der letzten
// beiden Quadrupeden spider (Grabspinne) + centipede (Knochenläufer) als Prop-
// Rezepte (assets/recipes/enemies/{spider,centipede}-prop.json, OHNE Rig) mit
// prozeduralem Walk aus der Rezept-Spec (procWalkQuadruped, walkM/legPhase).
// NEU — NICHT m11-proc-anim-blob-probe.mjs / m11-proc-anim-flyer-probe.mjs /
// m11-proc-anim-quadruped-probe.mjs anfassen (fremde Lane-Claims). Muster:
// scripts/m11-proc-anim-blob-probe.mjs (Beleg-Pfade, Schatten-Rollout, Palette-
// Snap, Vollframe-GIFs) + Bein-Transformation wie scripts/m11-wolf-proc-probe.mjs
// (eingefroren, nur gelesen). Kein Griff in src/render3d/**: beide Typen werden
// aus den Rezept-Parts (Boxen) direkt als rohes WebGL2 gebaut; Beinwinkel,
// Rest-Splay (tiltZDeg), Segment-Bob (bobScale gegenphasig zur Kopf-Phase) und
// bodyBobM je Frame aus der Rezept-Spec.
//   Abnahme-Shots: shots/abnahme/m11-proc-anim-quadrupede-w2-<typ>-frame-<n>.png (+ .gif)
//   Belege:        ~/games/.evidence/m11-proc-anim-quadrupede-w2/  (PNG + GIF + JSON mit Renderer-String)
// Keine FPS-Messung → kein flock.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, resolve } from "node:path";
import process from "node:process";

var PAGE_HTML; // (unten: pageHtml(), Funktions-Deklaration hoistet)
const WORKDIR = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-proc-anim-quadrupede-w2");
const ABNAHME = join(WORKDIR, "shots/abnahme");
const TYPES = [
  { id: "spider", recipe: "assets/recipes/enemies/spider-prop.json" },
  { id: "centipede", recipe: "assets/recipes/enemies/centipede-prop.json" },
];

function log(m) {
  console.log(`[quadrupede-w2-proc-probe] ${m}`);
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

// Beine = Parts, deren Versatz (x/z) mit einem Pivot aus der Animationsspec über-
// einstimmt (Wolf-Probe-Muster; spider: 8 Pivots = 4 Beinpaare, centipede: 4).
const legMatcher = (recipe) => Object.entries(recipe.animation.pivotsM).map(([leg, p]) => ({ leg, p }));
function legOf(recipe, part) {
  return legMatcher(recipe).find(({ p }) => Math.abs(p[0] - part.offsetM[0]) < 1e-6 && Math.abs(p[2] - part.offsetM[2]) < 1e-6)?.leg ?? null;
}
// Kontaktschatten-Fußabdruck (Rollout aus dem Wolf-Pilot: ~15 % kleiner/mittiger,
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
    const gl = document.getElementById("gl").getContext("webgl2", { antialias: false });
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
    const payload = {
      parts: t.recipe.parts.map((p) => ({ ...p, color: rgb(roleColor(p.colorRole)) })),
      legOf: t.recipe.parts.map((p) => legOf(t.recipe, p)),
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
      const evidencePath = join(EVIDENCE, `m11-proc-anim-quadrupede-w2-${t.id}-frame-${f}.png`);
      const abnahmePath = join(ABNAHME, `m11-proc-anim-quadrupede-w2-${t.id}-frame-${f}.png`);
      await page.screenshot({ path: evidencePath });
      await page.screenshot({ path: abnahmePath });
      shots.push({ frame: f, evidencePath, abnahmePath });
    }
    perType.push({ id: t.id, shots });
    log(`${t.id}: ${shots.length} Frames gerendert`);
  }

  // Exakter Palette-Snap (wie Pilot/Blobs/Quadrupede, art-director-Korrektur 3):
  // Frames auf die 32 Farben aus src/palette.ts quantisieren — +dither -remap.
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

  // GIFs als VOLLFRAMES (Pilot-Rollout): kein Crop, kein Zoom — volle 640x480-
  // Frames, Tempo aus der Rezept-Spec (walkM.fps je Typ: spider 9, centipede 11).
  for (const t of loaded) {
    const fps = t.recipe.animation.walkM.fps;
    const delay = Math.round(1000 / fps / 10) * 10;
    const frames = perType.find((p) => p.id === t.id).shots.map((s) => s.evidencePath);
    const gifEvidence = join(EVIDENCE, `m11-proc-anim-quadrupede-w2-${t.id}.gif`);
    const gifAbnahme = join(ABNAHME, `m11-proc-anim-quadrupede-w2-${t.id}.gif`);
    const cmd = `convert -delay ${delay} -loop 0 ${frames.map((f) => `"${f}"`).join(" ")} "${gifEvidence}" && cp "${gifEvidence}" "${gifAbnahme}"`;
    execSync(cmd);
    log(`${t.id}: GIF (Vollframes, ${fps} fps) → ${gifEvidence}`);
  }

  const evidence = {
    when: new Date().toISOString(),
    what: "Quadrupeden-Klasse abgeschlossen (Folgelane W2 nach bog_rat/toad): spider (Grabspinne, 8 Beine als 4 gegenphasige Beinpaare, hoch/beinig) + centipede (Knochenläufer, Segment-Kette lang/niedrig, Segment-Bob gegenphasig zur Kopf-Phase) als Prop-Rezepte OHNE Rig, prozeduraler 4-Frame-Walk (procWalkQuadruped, walkM/legPhase) — 4 Frames je Typ direkt aus der Animationsspec im Rezept gerendert (rohes WebGL2, Toon-Licht 3 Stufen, Palette src/palette.ts). Rollout-Punkte übernommen: Kontaktschatten kleiner/mittiger mit weichem Außenring (Probe-Bodenschattierung; castsShadow false ist rezeptkonform, da heightM ≤ SHADOW_HEIGHT_M 0.7), GIFs als Vollframes, Palette-Snap.",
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
        fps: t.recipe.animation.walkM.fps,
        swingDeg: t.recipe.animation.walkM.swingDeg,
        passingDeg: t.recipe.animation.walkM.passingDeg,
        bodyBobM: t.recipe.animation.walkM.bodyBobM,
        legs: Object.keys(t.recipe.animation.pivotsM).length,
        legPhase: t.recipe.animation.legPhase,
        segmentBobScale: t.recipe.animation.segmentBobScale ?? null,
      },
    })),
    renderer: { vendor: info.vendor, renderer: info.renderer },
    jsErrors,
    jsErrorCount: jsErrors.length,
  };
  const jsonPath = join(EVIDENCE, "m11-proc-anim-quadrupede-w2-probe-evidence.json");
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
function buildPart(p) {
  if (p.shape === "box") return box(p.sizeM, p.offsetM, p.color);
  throw new Error("shape nicht unterstuetzt: " + p.shape);
}
// Transformationen wie im Wolf-Probe (eingefroren): Normalen werden mitgedreht.
// rotX = Bein-Schwinge um Hueft-Pivot (x-Achse), rotZ = Rest-Splay (tiltZDeg,
// Beine nach aussen), beide um denselben Pivot.
function rotX(v, pivot, a) {
  var c = Math.cos(a), s = Math.sin(a);
  var y = v[1] - pivot[1], z = v[2] - pivot[2];
  var ny = pivot[1] + y * c - z * s, nz = pivot[2] + y * s + z * c;
  var rny = v[4] * c - v[5] * s, rnz = v[4] * s + v[5] * c;
  return [v[0], ny, nz, v[3], rny, rnz, v[6], v[7], v[8]];
}
function rotZ(v, pivot, a) {
  var c = Math.cos(a), s = Math.sin(a);
  var x = v[0] - pivot[0], y = v[1] - pivot[1];
  var nx = pivot[0] + x * c - y * s, ny = pivot[1] + x * s + y * c;
  var rnx = v[3] * c - v[4] * s, rny = v[3] * s + v[4] * c;
  return [nx, ny, v[2], rnx, rny, v[5], v[6], v[7], v[8]];
}

var gl = document.getElementById("gl").getContext("webgl2", { antialias: false, preserveDrawingBuffer: true }); // MSAA aus: AA-Fringe (art-director-Defekt beider Typen) an Glow-/Kanten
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
  proj = perspective(38 * Math.PI / 180, 640 / 480, 0.1, 30);
  var h = data.heightM || 0.8;
  // Kamera-Fit: Pseudo-3/4-Winkel wie im Quadruped-Pilot, Abstand nach Footprint
  // (Knochenlaeufer-Kette ist ~1,9 m lang — Pilot-Distanz wuerde beschneiden).
  var ext = Math.max(data.footprint.rx, data.footprint.rz, h);
  var dist = Math.max(2.55, ext * 2.7);
  var dir = norm3([1.45, 0.9, 2.05]);
  view = lookAt([dir[0] * dist, dir[1] * dist + 0.08, dir[2] * dist], [0, h * 0.55, 0.05], [0, 1, 0]);
  gl.uniform3f(loc.uEmissive, data.emissive[0], data.emissive[1], data.emissive[2]);
  window.__probe = { ready: true, renderFrame: renderFrame };
};
function frameVerts(f) {
  var anim = DATA.anim;
  var walk = anim.walkM;
  var bob = walk.bodyBobM[f];
  var animal = [], shadow = [];
  for (var i = 0; i < DATA.parts.length; i++) {
    var p = DATA.parts[i];
    var leg = DATA.legOf[i];
    var verts = buildPart(p);
    if (leg) {
      var a = walk.legAnglesDeg[f][leg] * Math.PI / 180;
      var pivot = anim.pivotsM[leg];
      var tilt = (p.tiltZDeg ? p.tiltZDeg : 0) * Math.PI / 180;
      for (var k = 0; k < verts.length; k += 9) {
        var r = rotX(tilt ? rotZ(verts.slice(k, k + 9), pivot, tilt) : verts.slice(k, k + 9), pivot, a);
        for (var j = 0; j < 9; j++) animal.push(r[j]);
      }
    } else {
      // Segment-Bob (centipede): bobScale gegenphasig/gedempft zur Kopf-Phase,
      // multipliziert mit bodyBobM; Part ohne bobScale bobbt voll (spider-Koerper).
      var s = p.bobScale;
      var b = bob * (s === undefined || s === null ? 1 : s);
      for (var k2 = 0; k2 < verts.length; k2 += 9) {
        animal.push(verts[k2], verts[k2+1] + b, verts[k2+2], verts[k2+3], verts[k2+4], verts[k2+5], verts[k2+6], verts[k2+7], verts[k2+8]);
      }
    }
  }
  // Bodenplatte (night 0x101724) zur Orientierung
  var g = box([4, 0.02, 4], [0, -0.01, 0], [0.063, 0.09, 0.141]);
  for (var k3 = 0; k3 < g.length; k3++) animal.push(g[k3]);
  // Kontaktschatten: Rollout aus dem Pilot (Re-Review): Ellipse ~15 % kleiner und
  // mittiger (cx 0 / cz 0.02) + weicher Außenring (nightDeep zwischen ink und night).
  // rx/rz je Typ aus dem Rezept-Footprint (siehe shadowFootprint in Node). Die
  // Bodenschattierung bleibt auch bei castsShadow false (Rezept-Regel heightM ≤
  // SHADOW_HEIGHT_M) — sie gründet die Kreatur im Probe-Render und ist kein
  // Schattenwurf-Pass.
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

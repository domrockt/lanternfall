#!/usr/bin/env node
// K3-Beleg: Headless-iGPU-Render des prozeduralen Fluegelschlags (crow + bat,
// Flieger-Prop-Rezepte assets/recipes/enemies/{crow,bat}-prop.json, OHNE Biped-Rig).
// Muster: scripts/m11-wolf-proc-probe.mjs (eingefroren, Commit 9328006d — nur gelesen).
// Kein Griff in src/render3d/**: beide Flieger werden aus den Rezept-Parts (Box/Kegel)
// direkt als rohes WebGL2 gebaut, Fluegelwinkel je Frame aus der Animationsspec im
// Rezept (procFlyFlap, wingAnglesDeg spiegelverkehrt, Renderer negiert links).
//   Abnahme-Shots: shots/abnahme/m11-proc-anim-flieger-<typ>-frame-<n>.png (+ GIF Vollframes)
//   Belege:        ~/games/.evidence/m11-proc-anim-flieger/  (PNG + GIF + JSON mit Renderer-String)
// Keine FPS-Messung → kein flock.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, resolve } from "node:path";
import process from "node:process";

var PAGE_HTML; // (unten: pageHtml(), Funktions-Deklaration hoistet)
const WORKDIR = resolve(new URL("..", import.meta.url).pathname);
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-proc-anim-flieger");
const ABNAHME = join(WORKDIR, "shots/abnahme");
const LANE = "m11-proc-anim-flieger";
const TYPES = ["crow", "bat"];
const FRAMES = 4;

function log(m) {
  console.log(`[flyer-probe] ${m}`);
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

const recipes = Object.fromEntries(
  TYPES.map((t) => [t, JSON.parse(readFileSync(join(WORKDIR, `assets/recipes/enemies/${t}-prop.json`), "utf8"))]),
);

// Fluegel = Parts mit name == Pivot-Schluessel (art-director-Korrektur: die alte
// offset==pivot-Heuristik des Wolf-Probe greift hier nicht — Fluegel sind bewusst
// vom Pivot nach aussen versetzt). Fehlt ein benannter Part, hart failen statt
// stumm statische Fluegel zu rendern.
function wingOf(recipe, part) {
  return part.name && recipe.animation.pivotsM[part.name] ? part.name : null;
}
for (const t of TYPES) {
  for (const w of Object.keys(recipes[t].animation.pivotsM)) {
    if (!recipes[t].parts.some((p) => p.name === w)) {
      throw new Error(`${t}-prop.json: Pivot "${w}" hat keinen Part mit name "${w}"`);
    }
  }
}
// Kontaktschatten ~15 % kleiner + mittiger als die natuerliche Grundflaeche
// (uebernommener Pilot-Offenpunkt aus m11-wolf-proc-pilot.md).
function shadowRadii(recipe) {
  let span = 0, len = 0;
  for (const p of recipe.parts) if (p.sizeM[0] > span) span = p.sizeM[0];
  for (const p of recipe.parts) if (p.sizeM[2] > len) len = p.sizeM[2];
  return [span * 0.425, len * 0.425]; // (halbe Ausdehnung) * 0.85
}

// --- Emissive-Kanten-Fix (Lane m11-proc-anim-palette-snap-fix, K1) -------------
// Der Palette-Snap (+dither -remap) quantisiert emissive-adjazente Anti-Aliasing-
// Kantenpixel (Glow × dunkle Kopffläche) ins Moor-Grün statt auf die Warm-Rampe —
// der belegte 1-px-Olivrand an den Glow-Augen (flieger-Lane "Offene Punkte",
// blobs-Lane "Glow-AA-Rand"). Deterministische Regel:
//   gesnapptes Pixel ∈ Grün-Familie (mossNight/mossDark/marsh/marshLight)
//   UND 8-nachbarschaftlich an ein Glow-Pixel (#ffeeb0)
//   UND Vor-Snap-Wert warm-dominant (g-r <= 12: Glow × Nacht-/Himmel-Blends haben g-r <= 12,
//       reines Körper-Grün hat g-r >= 16 — mudling-Marsh bleibt Grün)
//   → nächste Warm-Rampe-Farbe (emberShadow..glow) zum Vor-Snap-Wert.
// Alle übrigen Pixel bleiben bitgleich mit dem reinen Remap (Silhouetten-Regel).
function readP6(buf) {
  const s = buf.toString("latin1");
  if (!s.startsWith("P6")) throw new Error("kein P6");
  let i = 2; const f = [];
  while (f.length < 3) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (s[i] === "#") { while (s[i] !== "\n") i++; continue; }
    const st = i; while (i < s.length && !/\s/.test(s[i])) i++;
    f.push(parseInt(s.slice(st, i), 10));
  }
  i++;
  return { w: f[0], h: f[1], d: buf.subarray(i, i + f[0] * f[1] * 3) };
}
function pngP6(p) {
  return readP6(execSync(`convert "${p}" -depth 8 ppm:-`, { maxBuffer: 1 << 28 }));
}
function writeP6PNG(img, p) {
  execSync(`convert ppm:- -depth 8 "png:${p}"`, {
    input: Buffer.concat([Buffer.from(`P6\n${img.w} ${img.h}\n255\n`, "latin1"), img.d]),
  });
}
const rgb255 = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const GLOW_RGB = rgb255(palette["glow"]);
const GREEN_RGBS = ["mossNight", "mossDark", "marsh", "marshLight"].map((n) => rgb255(palette[n]));
const WARM_RGBS = ["emberShadow", "emberDark", "emberBrown", "emberOrange", "flame", "flameBright", "amber", "lantern", "glow"].map((n) => rgb255(palette[n]));
function fixEmissiveEdgePixels(pre, postPath) {
  const post = pngP6(postPath);
  if (post.w !== pre.w || post.h !== pre.h) throw new Error("pre/post-Größe differiert");
  const d = Buffer.from(post.d);
  const eq = (rgb, i) => d[i] === rgb[0] && d[i + 1] === rgb[1] && d[i + 2] === rgb[2];
  let fixed = 0;
  for (let y = 0; y < post.h; y++) {
    for (let x = 0; x < post.w; x++) {
      const i = (y * post.w + x) * 3;
      if (!GREEN_RGBS.some((g) => eq(g, i))) continue;
      let adj = false;
      for (let dy = -1; dy <= 1 && !adj; dy++) {
        for (let dx = -1; dx <= 1 && !adj; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < post.w && ny < post.h && eq(GLOW_RGB, (ny * post.w + nx) * 3)) adj = true;
        }
      }
      if (!adj) continue;
      if (pre.d[i + 1] - pre.d[i] > 12) continue; // nicht warm-dominant: Glow × Nacht-/Himmel-Blends haben g-r <= 12
      // und snappen eben ins Grün; reines Körper-Grün hat g-r >= 16 (mossNight) — Body-AA bleibt Grün
      let best = -1, bd = Infinity;
      for (let k = 0; k < WARM_RGBS.length; k++) {
        const c = WARM_RGBS[k];
        const dr = pre.d[i] - c[0], dg = pre.d[i + 1] - c[1], db = pre.d[i + 2] - c[2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bd) { bd = dist; best = k; }
      }
      d[i] = WARM_RGBS[best][0]; d[i + 1] = WARM_RGBS[best][1]; d[i + 2] = WARM_RGBS[best][2];
      fixed++;
    }
  }
  writeP6PNG({ w: post.w, h: post.h, d }, postPath);
  return fixed;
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
  await page.waitForFunction("typeof window.__init === 'function'", null, { timeout: 10000 });

  let rendererInfo = null;
  const shots = [];
  const edgeFix = [];
  for (const type of TYPES) {
    const recipe = recipes[type];
    const payload = {
      parts: recipe.parts.map((p) => ({ ...p, color: rgb(roleColor(p.colorRole)) })),
      wingOf: recipe.parts.map((p) => wingOf(recipe, p)),
      anim: recipe.animation,
      emissive: rgb(roleColor("glow (Auge)")),
      camTargetY: recipe.heightM * 0.72,
      shadowR: shadowRadii(recipe),
    };
    await page.evaluate((data) => window.__init(data), payload);
    await page.waitForFunction("window.__probe && window.__probe.ready === true", null, { timeout: 10000 });
    if (!rendererInfo) {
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
      rendererInfo = info;
      log(`Renderer: ${info.vendor} — ${info.renderer}`);
    }

    const framePaths = [];
    for (let f = 0; f < FRAMES; f++) {
      await page.evaluate((frame) => window.__probe.renderFrame(frame), f);
      const evidencePath = join(EVIDENCE, `${LANE}-${type}-frame-${f}.png`);
      const abnahmePath = join(ABNAHME, `${LANE}-${type}-frame-${f}.png`);
      await page.screenshot({ path: evidencePath });
      await page.screenshot({ path: abnahmePath });
      framePaths.push({ evidencePath, abnahmePath });
      shots.push({ type, frame: f, evidencePath, abnahmePath });
      log(`${type} Frame ${f} → ${evidencePath}`);
    }

    // Exakter Palette-Snap (art-director-Korrektur 3 des Pilot): Frames auf die 32 Farben
    // aus src/palette.ts quantisieren — +dither -remap mapt jeden Pixel auf die naechste Palettenfarbe.
    const palettePpm = join(EVIDENCE, "palette-32.ppm");
    const hexes = Object.values(palette);
    writeFileSync(palettePpm, `P3\n32 1\n255\n${hexes.map((h) => `${parseInt(h.slice(1, 3), 16)} ${parseInt(h.slice(3, 5), 16)} ${parseInt(h.slice(5, 7), 16)}`).join("\n")}\n`);
    // K1 Lane m11-proc-anim-palette-snap-fix: Vor-Snap-Pixel sichern, nach dem Remap
    // emissive-adjazente, ins Grün gesnappte Kantenpixel auf die Warm-Rampe umbetten.
    const preSnap = new Map();
    for (const fp of framePaths) for (const p of [fp.evidencePath, fp.abnahmePath]) preSnap.set(p, pngP6(p));
    for (const fp of framePaths) {
      for (const p of [fp.evidencePath, fp.abnahmePath]) {
        execSync(`convert "${p}" +dither -remap "${palettePpm}" "${p}.tmp.png" && mv "${p}.tmp.png" "${p}"`);
        edgeFix.push({ file: p, fixedPixels: fixEmissiveEdgePixels(preSnap.get(p), p) });
      }
    }
    // -delay ist Zentisekunden: 12 cs ≈ 8,3 fps (125 waeren 12,5 s/Frame — art-director-Fund).
    // -delay/-loop VOR den Input-Frames setzen, sonst gilt die Einstellung fuer kein Frame (delay 0).
    const gifEvidence = join(EVIDENCE, `${LANE}-${type}.gif`);
    const gifAbnahme = join(ABNAHME, `${LANE}-${type}.gif`);
    const inFiles = framePaths.map((fp) => `"${fp.evidencePath}"`).join(" ");
    execSync(`convert -delay 12 -loop 0 ${inFiles} -scale 200% -filter point "${gifEvidence}"`);
    execSync(`cp "${gifEvidence}" "${gifAbnahme}"`);
    log(`${type} GIF (Vollframes, 2x nearest) → ${gifEvidence}`);
  }

  // Tri-Schaetzung je Typ (Schmiede-Referenz wie wolf-prop.json).
  const TRI_PER_SHAPE = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };
  const tri = Object.fromEntries(
    TYPES.map((t) => {
      const sum = recipes[t].parts.reduce((s, p) => s + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
      return [t, { parts: recipes[t].parts.length, triSum: sum, triangleBudget: recipes[t].triangleBudget }];
    }),
  );

  const evidence = {
    when: new Date().toISOString(),
    what: "Flieger-Lane: crow + bat als Prop-Rezepte (ohne Biped-Rig), prozeduraler Fluegelschlag (procFlyFlap, 4 Frames, wingAnglesDeg spiegelverkehrt), Frames 0-3 je Typ aus der Animationsspec im Rezept gerendert (rohes WebGL2, Toon-Licht 3 Stufen, Palette src/palette.ts). GIFs als Vollframes, Schatten-Ellipse ~15 % kleiner/mittiger als Pilot (uebernommene Offenpunkte).",
    renderer: { vendor: rendererInfo.vendor, renderer: rendererInfo.renderer },
    triEstimate: tri,
    emissiveEdgeFix: {
      rule: "Grün-gesnappte Pixel (mossNight/mossDark/marsh/marshLight) 8-nachbarschaftlich an Glow (#ffeeb0) mit warm-dominantem Vor-Snap-Wert (g-r <= 12) → nächste Warm-Rampe-Farbe; alle übrigen Pixel bitgleich mit dem reinen Remap.",
      fixedPerFile: edgeFix,
    },
    shots,
    jsErrors,
    jsErrorCount: jsErrors.length,
  };
  const jsonPath = join(EVIDENCE, `${LANE}-probe-evidence.json`);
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
// (Im Seiten-Code bewusst keine Backticks/Template-Literals. Mesh-Geometrie wie
// im eingefrorenen Pilot-Skript; NEU: rotZ fuer den Fluegelschlag.)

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
  "  vec3 L = normalize(vec3(-0.5, 1.0, 0.35));",
  "  float d = max(dot(normalize(vN), L), 0.0);",
  "  float s = d < 0.25 ? 0.55 : (d < 0.7 ? 0.8 : 1.0);",
  "  vec3 c = vC * s;",
  "  if (vE.r > 0.5) c = vC;", // emissive (Glow-Augen) ungeschwaecht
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
function buildPart(p) {
  if (p.shape === "box") return box(p.sizeM, p.offsetM, p.color);
  if (p.shape === "cone") return cone(p.sizeM, p.offsetM, p.color);
  if (p.shape === "cylinder") return cylinder(p.sizeM, p.offsetM, p.color);
  throw new Error("shape nicht unterstuetzt: " + p.shape);
}
function rotZ(v, pivot, a) {
  var c = Math.cos(a), s = Math.sin(a);
  var x = v[0] - pivot[0], y = v[1] - pivot[1];
  var nx = pivot[0] + x * c - y * s, ny = pivot[1] + x * s + y * c;
  var rnx = v[3] * c - v[4] * s, rny = v[3] * s + v[4] * c;
  return [nx, ny, v[2], rnx, rny, v[5], v[6], v[7], v[8]];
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
  view = lookAt([1.25, data.camTargetY + 0.35, 1.75], [0, data.camTargetY, 0.05], [0, 1, 0]);
  gl.uniform3f(loc.uEmissive, data.emissive[0], data.emissive[1], data.emissive[2]);
  window.__probe = { ready: true, renderFrame: renderFrame };
};
function frameVerts(f) {
  var anim = DATA.anim;
  var bob = anim.bodyBobM[f];
  var body = [], shadow = [];
  for (var i = 0; i < DATA.parts.length; i++) {
    var p = DATA.parts[i];
    var wing = DATA.wingOf[i];
    var verts = buildPart(p);
    if (wing) {
      // Spec-nummern sind SPIEGELVERKEHRT (wingRight = -wingLeft); Renderer negiert
      // beide Seiten gleich (positiv = Aufschlag fuer beide), sonst Doppel-Spiegelung.
      var a = -anim.wingAnglesDeg[f][wing] * Math.PI / 180;
      var pivot = anim.pivotsM[wing];
      for (var k = 0; k < verts.length; k += 9) {
        var r = rotZ(verts.slice(k, k + 9), pivot, a);
        r[1] += bob; // Fluegel haengen am Rumpf; nur Position, nicht Normale/Farbe
        for (var j2 = 0; j2 < 9; j2++) body.push(r[j2]);
      }
    } else {
      for (var k2 = 0; k2 < verts.length; k2 += 9) {
        body.push(verts[k2], verts[k2+1] + bob, verts[k2+2], verts[k2+3], verts[k2+4], verts[k2+5], verts[k2+6], verts[k2+7], verts[k2+8]);
      }
    }
  }
  // Bodenplatte (night 0x101724) zur Orientierung
  var g = box([3, 0.02, 3], [0, -0.01, 0], [0.063, 0.09, 0.141]);
  for (var k3 = 0; k3 < g.length; k3++) body.push(g[k3]);
  // Kontaktschatten: kleine, mittige Ellipse (ink) am Boden — Verdeckung per Depth-Test,
  // opak statt Blending (Canvas-Alpha-Kompositing wuerde beim Screenshot aufhellen; Pilot-Korrektur).
  var rad = DATA.shadowR, sy = 0.006, cx = 0, cz = 0.02;
  var e = [
    [cx - rad[0], sy, cz - rad[1]], [cx + rad[0], sy, cz - rad[1]], [cx + rad[0], sy, cz + rad[1]],
    [cx - rad[0], sy, cz - rad[1]], [cx + rad[0], sy, cz + rad[1]], [cx - rad[0], sy, cz + rad[1]],
  ];
  for (var k5 = 0; k5 < e.length; k5++) {
    shadow.push(e[k5][0], e[k5][1], e[k5][2], 0, 1, 0, 0.023, 0.027, 0.047);
  }
  return { body: new Float32Array(body), shadow: new Float32Array(shadow) };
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
// unzuverlaessig), sondern nach dem Screenshot in Node: convert +dither -remap.
function renderFrame(f) {
  var v = frameVerts(f);
  gl.viewport(0, 0, 640, 480);
  gl.depthMask(true); // State aus dem Schatten-Pass des Vorframes zuruecksetzen, sonst cleart DEPTH nicht
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawPass(v.body, 1.0, true); // opak zuerst (Depth-Write) …
  drawPass(v.shadow, 1.0, false); // wird von nichts verdeckt (Flieger ueber dem Boden)
}
</script></body></html>`;
}

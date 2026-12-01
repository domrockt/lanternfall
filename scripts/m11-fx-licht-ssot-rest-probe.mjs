/**
 * scripts/m11-fx-licht-ssot-rest-probe.mjs — Lane
 * m11-render3d-fx-licht-ssot-rest (Folge der Lane m11-render3d-fx-licht-ssot).
 *
 * Werkzeug (kein Deliverable) für den Vorher/Nachher-Beleg der ZWEI
 * Rest-Kopien der Türkis-Licht-Ausnahme:
 *   - lights.ts: WISP_LIGHT_COLOR (3. Kopie), Glint-Kern 0x8fa0a6,
 *     FIREFLY_LIGHT_COLOR (schon PAL[C.amber], nur Modul-Zuordnung)
 *   - bosses.ts: MOOR_QUEEN_GLOW_COLOR (4. Kopie)
 * Ziel: alle vier an die bestehende SSOT (src/render3d/fxLights.ts) ziehen,
 * Optik BITGLEICH (Gate, nicht Ziel der Optik).
 *
 * Aufbau = Muster der Vorlane (gleiche Zielszene aus den Produktionsmodulen).
 * ZUSÄTZLICH zwei sichtbare Zeugen-Quads im Frame (WISP- und
 * MOOR_QUEEN-Glow-Farbe als echtes MeshBasicMaterial) + Wert-Pins im JSON,
 * damit ein versehentlicher Farbwechsel nicht nur im Test, sondern auch im
 * Pixel-Diff auffällt.
 *
 * VORAB FIXIERTE GATES (vor der ersten Messung geschrieben, nicht gelockert):
 *  G1 determinism       2× render( T ) → Rohpixel bitgleich.
 *  G2 regionDiff        Pixel-Diff je Region ≤ 0.05 % der Frame-Pixel
 *                       (dh. ≤ 0.0005 * W*H geänderte Pixel) UND
 *                       |ΔMittel-Luma| ≤ 0.5 (Luma in [0,1]).
 *  G3 frameDiff         dito über den ganzen Frame.
 *  G4 drawCalls         Draw-Calls/Frame Δ = 0 (Harness, feste Szene).
 *  G5 errors            0 JS-Fehler (pageerror/console.error), Renderer-String
 *                       gültig (kein SwiftShader/llvmpipe).
 *  G6 liveWerte         Laufzeit-Werte im ECHTEN Pfad (?r=three&sim=bind):
 *                       Geröll-Materialfarbe = {3.2,3.5,3.9}, Pilz-Emissive =
 *                       0x59ffe6 (+ Intensität 0.9) — MUSS in vorher UND
 *                       nachher identisch sein.
 *  G7 motif             Vorher-Messung muss das Geprüfte ZEIGEN (Türkis-Pixel
 *                       in Kappe/Spiegelung, Stein-Pixel in der Geröll-Region) —
 *                       sonst misst die Region nichts.
 *  G8 ssotWerte         Wert-Pins in VORHER und NACHHER identisch:
 *                       WISP_LIGHT_COLOR == MOOR_QUEEN_GLOW_COLOR ==
 *                       FX_LIGHT_V2.mushroomMirror, FIREFLY_LIGHT_COLOR ==
 *                       PAL[C.amber], Zeugen-Quads zeigen Türkis-px.
 *  G9 grepFrei          0 freie Hex-Literale der Licht-Ausnahme in
 *                       src/render3d/*.ts (nur fxLights.ts Doku-Kommentar
 *                       erlaubt). Wird im VORHER-Lauf ROT erwartet und im
 *                       JSON als Zähler festgehalten (nachher 0).
 *
 * Warum zwei Pfade:
 *  - Harness (`/__probe`): deterministischer Frame aus den PRODUKTIONS-Modulen
 *    (TerrainRing, LightsRig, Water, zielEmissive aus props.ts, MUSHROOM_
 *    MIRROR_COLOR aus water.ts, PROP_GEROELL_LICHT aus propsGltf.ts) bei
 *    fester Zeit T. Nur so ist ein Pixel-Diff überhaupt aussagekräftig — der
 *    Live-Bind-Pfad läuft in Echtzeit (Gegner/Bot/Animation) und ist nicht
 *    frame-deterministisch. Regionen werden aus projizierten Weltpunkten
 *    (Pilz-Kappe, Wasser-Spiegelpunkt, Geröll-Stein) gebildet und im
 *    VORHER-JSON eingefroren; NACHHER nutzt genau diese Rechtecke.
 *  - Live (`?r=three&sim=bind`, Kamera game): G6 + Sichtbeleg, dass die Werte
 *    im echten Renderpfad unverändert ankommen (Hook globalThis.__lf3dProps).
 *
 * Aufruf: node scripts/m11-fx-licht-ssot-probe.mjs --tag=vorher|nachher
 *   (--out <dir> überschreibt ~/games/.evidence/m11-render3d-fx-licht-ssot)
 * Ergebnis: <out>/<tag>-probe.json, <tag>-harness-<W>x<H>.png/.raw,
 *           <tag>-live-<W>x<H>.png
 * KEIN FPS-Skript → ohne flock (kurze gerenderte Messung, feste T).
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const argv = process.argv;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) return argv[i + 1] ?? fallback;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-fx-licht-ssot-rest")));
/** Feste Probe-Zeit (Determinismus: 2× bitgleich). */
const T = 7.25;
const SIZES = [
  [960, 540],
  [1280, 720],
];
/** Gates (Werte oben begründet) — als Zahlen, damit der Vergleich nicht driftet. */
const GATE = {
  regionDiffFracMax: 0.0005, // 0.05 % der Frame-Pixel
  frameDiffFracMax: 0.0005,
  regionLumaDeltaMax: 0.5,
  frameLumaDeltaMax: 0.5,
  drawCallDeltaMax: 0,
  motifCapTealMin: 30,
  motifMirrorTealMin: 10,
  motifGeroellStoneMin: 120,
  motifZeugeTealMin: 20,
};

for (const f of ["src/render3d/props.ts", "src/render3d/water.ts", "src/render3d/propsGltf.ts", "src/render3d/lights.ts", "src/render3d/bosses.ts"]) {
  if (!existsSync(f)) {
    console.error(`FEHLER: ${f} fehlt — im Projekt-Root ausführen.`);
    process.exit(1);
  }
}

/** G9: freie Hex-Literale der Türkis-Licht-Ausnahme außerhalb der SSOT
 *  (fxLights.ts). Kommentare zählen mit — "umformulieren oder referenzieren".
 *  VORHER wird ein Zähler > 0 ERWARTET (rote Baseline), NACHHER 0. */
function scanLichtKopien() {
  const dir = "src/render3d";
  const out = { total: 0, perFile: {}, allowed: "fxLights.ts (SSOT, Doku-Kommentar)" };
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith(".ts") || f === "fxLights.ts") continue;
    const txt = readFileSync(resolve(dir, f), "utf8");
    const tuerkis = (txt.match(/0x59ffe6/g) ?? []).length;
    const paleMist = (txt.match(/0x8fa0a6/g) ?? []).length;
    if (tuerkis + paleMist > 0) out.perFile[f] = { tuerkis, paleMist };
    out.total += tuerkis + paleMist;
  }
  return out;
}
const hexScan = scanLichtKopien();

// ---------------------------------------------------------------------------
// Harness-Seite (Inline-Modul, von Vite transformiert — echte Produktionsmodule)
// ---------------------------------------------------------------------------
const PAGE = (W, H) => `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#101724;overflow:hidden}canvas{display:block}</style></head>
<body>
<script type="module">
import * as THREE from "three";
import { TerrainRing, terrainHeight } from "/src/render3d/terrain.ts";
import { LightsRig, WISP_LIGHT_COLOR, FIREFLY_LIGHT_COLOR } from "/src/render3d/lights.ts";
import { zielEmissive, zielEmissiveIntensity } from "/src/render3d/props.ts";
import { MUSHROOM_MIRROR_COLOR } from "/src/render3d/water.ts";
import { PROP_GEROELL_LICHT } from "/src/render3d/propsGltf.ts";
import { FX_LIGHT_V2 } from "/src/render3d/fxLights.ts";
import { MOOR_QUEEN_GLOW_COLOR } from "/src/render3d/bosses.ts";
import { PAL, C } from "/src/palette.ts";

const W = ${W};
const H = ${H};
const T = ${T};

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.setClearColor(0x101724, 1);
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, W / H, 0.5, 400);
const lights = new LightsRig(scene);
lights.update(48, 48, T);
scene.fog = new THREE.Fog(0x17202e, 30, 200);

const ring = new TerrainRing();
ring.update(48, 48);
scene.add(ring.group);
const water = ring.water;
const fogCol = scene.fog ? scene.fog.color : null;
if (fogCol) water.uniforms.uFog.value.set(fogCol.r, fogCol.g, fogCol.b);
if (water.setDayNight) water.setDayNight(300);

function findShore() {
  for (let r = 18; r < 48; r++) {
    for (let a = 0; a < 24; a++) {
      const x = 48 + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = 48 + Math.sin((a / 24) * Math.PI * 2) * r;
      if (ring.cellAt(x, z) === 2 && ring.walkableAt(x + 1.5, z)) return { x, z };
    }
  }
  return { x: 48, z: 48 };
}
const shore = findShore();
const camRight = new THREE.Vector3();
const camY = terrainHeight(shore.x + 10, shore.z + 4) + 5;
camera.position.set(shore.x + 10, camY, shore.z + 4);
camera.lookAt(shore.x - 2, 0, shore.z - 1);
camera.updateProjectionMatrix();
camera.updateMatrixWorld();

const proj = (x, y, z) => {
  const v = new THREE.Vector3(x, y, z).project(camera);
  if (v.z < -1 || v.z > 1) return null;
  const sx = Math.floor((v.x * 0.5 + 0.5) * W);
  const sy = Math.floor((1 - (v.y * 0.5 + 0.5)) * H);
  if (sx < 1 || sy < 1 || sx >= W - 1 || sy >= H - 1) return null;
  return [sx, sy];
};

/** Anker-Punkt suchen, der GARANTIERT im Frame liegt (Region darf nicht ins
 *  Leere messen): Land-Punkt für Pilz/Geröll, Wasser-Punkt für die Spiegelung. */
function pickAnchor(wantWater) {
  let fallback = null;
  for (let r = 1.5; r <= 16; r += 0.5) {
    for (let a = 0; a < 32; a++) {
      const ang = (a / 32) * Math.PI * 2;
      const x = shore.x - 2 + Math.cos(ang) * r;
      const z = shore.z - 1 + Math.sin(ang) * r;
      const isWater = ring.cellAt(x, z) === 2;
      if (wantWater ? !isWater : (isWater || !ring.walkableAt(x, z))) continue;
      const y = wantWater ? 0.02 : terrainHeight(x, z) + 0.6;
      const p = proj(x, y, z);
      if (!p) continue;
      const fx = p[0] / W, fy = p[1] / H;
      if (fx > 0.3 && fx < 0.7 && fy > 0.5 && fy < 0.78) return { x, z, p };
      if (!fallback && fx > 0.15 && fx < 0.85 && fy > 0.3 && fy < 0.85) fallback = { x, z, p };
    }
  }
  return fallback ?? { x: shore.x, z: shore.z, p: proj(shore.x, 0.5, shore.z) ?? [W / 2, H / 2] };
}
const land = pickAnchor(false);
const waterPt = pickAnchor(true);

// --- Leuchtpilze (Ufergruppe am Anker): Kappenfarbe = PRODUKTIONS-Ableitung
//     zielEmissive("pilz") → PROP_PILZ_EMISSIVE; Intensität = SSOT derselben Lane
const CAP_COLOR = zielEmissive("pilz");
const CAP_INTENSITY = zielEmissiveIntensity("pilz");
const mushGroup = new THREE.Group();
const caps = [];
for (let k = 0; k < 5; k++) {
  const ang = (k / 5) * Math.PI * 2;
  const mx = land.x + Math.cos(ang) * 0.55;
  const mz = land.z + Math.sin(ang) * 0.55;
  const baseY = terrainHeight(mx, mz);
  const s = 1;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 0.3 * s, 5),
    new THREE.MeshBasicMaterial({ color: 0x16261e }),
  );
  stem.position.set(mx, baseY + 0.15 * s, mz);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.2 * s, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: CAP_COLOR }),
  );
  cap.position.set(mx, baseY + 0.32 * s, mz);
  mushGroup.add(stem, cap);
  caps.push({ x: mx, y: baseY + 0.32 * s, z: mz });
}
scene.add(mushGroup);

// Spiegelquelle im sichtbaren Wasser (echter uniform-Pfad: uMushroomCol =
// MUSHROOM_MIRROR_COLOR, setMushroomLights der Produktions-Water-Klasse)
const probeMush = { x: waterPt.x, z: waterPt.z };
if (water.setMushroomLights) {
  const list = caps.slice(0, 3).map((c) => ({ x: c.x, z: c.z, height: c.y, intensity: 1 }));
  list.unshift({ x: probeMush.x, z: probeMush.z, height: 0.5, intensity: 1 });
  water.setMushroomLights(list);
}

// --- Geröll: Materialfarbe = PRODUKTIONS-Gain PROP_GEROELL_LICHT (>1) ------
const geroellMat = new THREE.MeshToonMaterial({ vertexColors: true });
geroellMat.color.setRGB(PROP_GEROELL_LICHT.r, PROP_GEROELL_LICHT.g, PROP_GEROELL_LICHT.b);
const geroellGeo = new THREE.IcosahedronGeometry(0.42, 0);
{
  const col = [];
  const pos = geroellGeo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) col.push(0.32, 0.34, 0.36); // Stein-Albedo (VertexColor)
  geroellGeo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
}
const geroellGroup = new THREE.Group();
const geroellSpots = [
  { x: land.x + 0.9, z: land.z + 0.5 },
  { x: land.x + 1.35, z: land.z + 0.15 },
  { x: land.x + 0.65, z: land.z - 0.35 },
];
for (const g of geroellSpots) {
  const mesh = new THREE.Mesh(geroellGeo, geroellMat);
  mesh.position.set(g.x, terrainHeight(g.x, g.z) + 0.25, g.z);
  geroellGroup.add(mesh);
}
scene.add(geroellGroup);

// --- Zeugen-Quads: die beiden Rest-Kopien als SICHTBARE Fläche im Frame ------
// WISP_LIGHT_COLOR (lights.ts) und MOOR_QUEEN_GLOW_COLOR (bosses.ts) werden
// unverändert als MeshBasicMaterial gesetzt. Bei wertneutraler SSOT-Migration
// bleiben diese Pixel bitgleich; ein versehentlicher Farbwechsel wäre sofort
// im Frame-Diff UND in der Region "zeugen" sichtbar.
const witness = new THREE.Group();
const witnessSpots = [];
function addWitness(hex, dx, dz) {
  const geo = new THREE.PlaneGeometry(0.34, 0.34);
  const mat = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  const wx = land.x + dx;
  const wz = land.z + dz;
  mesh.position.set(wx, terrainHeight(wx, wz) + 1.15, wz);
  mesh.updateMatrixWorld();
  mesh.lookAt(camera.position);
  witness.add(mesh);
  witnessSpots.push({ x: wx, y: mesh.position.y, z: wz });
}
addWitness(WISP_LIGHT_COLOR, 0.55, 0.45);
addWitness(MOOR_QUEEN_GLOW_COLOR, 0.75, 0.25);
scene.add(witness);

function frameAt(t) {
  lights.update(shore.x + 16, shore.z + 10, t);
  camera.updateMatrixWorld();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  water.update(t, camera.position, camRight);
  water.setLights(
    lights.moon.position.clone().sub(lights.moon.target.position).normalize(),
    lights.lantern.position);
  renderer.render(scene, camera);
  return canvas.toDataURL("image/png");
}

frameAt(T);
const png1 = frameAt(T);
const raw2 = (() => {
  frameAt(T);
  const gl = renderer.getContext();
  const px = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
})();

// ---------- Bildmessung -----------------------------------------------------
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const hsvOf = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 1e-9) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: mx > 1e-9 ? d / mx : 0, v: mx };
};
const clampRect = (cx, cy, w, h) => {
  const x0 = Math.max(0, Math.min(W - 1, Math.round(cx - w / 2)));
  const y0 = Math.max(0, Math.min(H - 1, Math.round(cy - h / 2)));
  const x1 = Math.max(x0 + 1, Math.min(W, Math.round(cx + w / 2)));
  const y1 = Math.max(y0 + 1, Math.min(H, Math.round(cy + h / 2)));
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

// REGIONEN: aus projizierten Weltpunkten (nicht aus Pixeln geraten) -------------
let capPt = null;
for (const c of caps) {
  const p = proj(c.x, c.y, c.z);
  if (p && p[1] > H * 0.15 && p[1] < H * 0.85) { capPt = p; break; }
}
const mirrorPt = proj(probeMush.x, 0.02, probeMush.z);
const gerPt = proj(geroellSpots[0].x, terrainHeight(geroellSpots[0].x, geroellSpots[0].z) + 0.25, geroellSpots[0].z);
const zeugenPt = proj(witnessSpots[0].x, witnessSpots[0].y, witnessSpots[0].z);

const regions = {
  pilzKappe: capPt ? clampRect(capPt[0], capPt[1], 44, 36) : null,
  spiegelung: mirrorPt ? clampRect(mirrorPt[0], mirrorPt[1], 80, 48) : null,
  geroell: gerPt ? clampRect(gerPt[0], gerPt[1], 64, 44) : null,
  zeugen: zeugenPt ? clampRect(zeugenPt[0], zeugenPt[1], 40, 34) : null,
};

// Rohpixel kommen von readPixels → Zeile 0 = UNTEN. Für Messung auf Bild-Y spiegeln.
const at = (px, x, y) => {
  const o = ((H - 1 - y) * W + x) * 4;
  return [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255];
};
function measure(px, rect) {
  if (!rect) return null;
  let n = 0, lum = 0, teal = 0, stone = 0;
  for (let y = rect.y0; y < rect.y1; y++) {
    for (let x = rect.x0; x < rect.x1; x++) {
      const [r, g, b] = at(px, x, y);
      n++;
      lum += lumOf(r, g, b);
      const { h, s, v } = hsvOf(r, g, b);
      if (h >= 150 && h <= 200 && s >= 0.35 && v >= 0.5) teal++;
      if (s < 0.35 && lumOf(r, g, b) >= 0.12 && lumOf(r, g, b) <= 0.55) stone++;
    }
  }
  return { n, meanLum: n ? lum / n : null, tealPx: teal, stonePx: stone };
}
const measured = {
  pilzKappe: measure(raw2, regions.pilzKappe),
  spiegelung: measure(raw2, regions.spiegelung),
  geroell: measure(raw2, regions.geroell),
  zeugen: measure(raw2, regions.zeugen),
};
function frameMeanLum(px) {
  let s = 0;
  for (let i = 0; i < px.length; i += 4) s += lumOf(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255);
  return s / (px.length / 4);
}
const b64 = (u8) => {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};

window.__probe = {
  rendererString: (() => {
    const gl = renderer.getContext();
    const e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  })(),
  W, H, T,
  shore, land: { x: land.x, z: land.z }, waterPt: { x: waterPt.x, z: waterPt.z },
  clusterSize: caps.length,
  capColorHex: CAP_COLOR, capIntensity: CAP_INTENSITY,
  mushroomMirrorHex: MUSHROOM_MIRROR_COLOR,
  geroellLicht: { r: PROP_GEROELL_LICHT.r, g: PROP_GEROELL_LICHT.g, b: PROP_GEROELL_LICHT.b },
  // G8: die beiden Rest-Kopien + bereits zugeordnete Werte (unverändert erwartet)
  ssot: {
    wispLightHex: WISP_LIGHT_COLOR,
    moorQueenGlowHex: MOOR_QUEEN_GLOW_COLOR,
    fireflyLightHex: FIREFLY_LIGHT_COLOR,
    mushroomMirrorHex: FX_LIGHT_V2.mushroomMirror,
    pilzEmissiveHex: FX_LIGHT_V2.pilzEmissive,
    palPaleMistHex: PAL[C.paleMist],
    palAmberHex: PAL[C.amber],
  },
  regions, measured,
  frameMeanLum: frameMeanLum(raw2),
  drawCalls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  png: png1,
  raw: b64(raw2),
  /** 2. Render → gleiche Rohpixel? (Determinismus-Gate) */
  determinism: (() => {
    frameAt(T);
    const gl = renderer.getContext();
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (px.length !== raw2.length) return false;
    for (let i = 0; i < px.length; i++) if (px[i] !== raw2[i]) return false;
    return true;
  })(),
};
window.__probeReady = true;
</script>
</body></html>`;

// ---------- Vite-Dev-Server (Middleware) + statischer HTTP-Host ---------------
const vite = await import("vite");
const viteServer = await vite.createServer({
  root: process.cwd(),
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith("/__probe")) {
    const u = new URL(req.url, "http://127.0.0.1");
    const W = Number(u.searchParams.get("w") ?? 960);
    const H = Number(u.searchParams.get("h") ?? 540);
    viteServer
      .transformIndexHtml("/__probe", PAGE(W, H))
      .then((html) => {
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      })
      .catch((e) => {
        res.statusCode = 500;
        res.end(String(e));
      });
    return;
  }
  viteServer.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end();
  });
});

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const result = {
  script: "scripts/m11-fx-licht-ssot-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  T,
  gateFixed: GATE,
  errors: [],
  rendererString: null,
  rendererValid: false,
  hexScan,
  runs: {},
  live: {},
  compare: null,
  gates: null,
  pass: false,
};

await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });

  for (const [W, H] of SIZES) {
    const key = `${W}x${H}`;
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => result.errors.push(`${key} pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error") result.errors.push(`${key} console: ${m.text()}`);
    });

    // (1) Harness — deterministischer Frame aus echten Produktionsmodulen.
    await page.goto(`${base}/__probe?w=${W}&h=${H}`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__probeReady === true, null, { timeout: 60000 });
    const p = await page.evaluate(() => window.__probe);
    result.rendererString = result.rendererString ?? p.rendererString;
    const pngBuf = Buffer.from(p.png.split(",")[1], "base64");
    const rawBuf = Buffer.from(p.raw, "base64");
    writeFileSync(resolve(OUT, `${TAG}-harness-${key}.png`), pngBuf);
    writeFileSync(resolve(OUT, `${TAG}-harness-${key}.raw`), rawBuf);
    result.runs[key] = {
      shot: `${TAG}-harness-${key}.png`,
      raw: `${TAG}-harness-${key}.raw`,
      W, H,
      shore: p.shore,
      land: p.land,
      waterPt: p.waterPt,
      clusterSize: p.clusterSize,
      capColorHex: `0x${Number(p.capColorHex).toString(16).padStart(6, "0")}`,
      capIntensity: p.capIntensity,
      mushroomMirrorHex: `0x${Number(p.mushroomMirrorHex).toString(16).padStart(6, "0")}`,
      geroellLicht: p.geroellLicht,
      ssot: Object.fromEntries(Object.entries(p.ssot).map(([k, v]) => [k, `0x${Number(v).toString(16).padStart(6, "0")}`])),
      regions: p.regions,
      measured: p.measured,
      frameMeanLum: p.frameMeanLum,
      drawCalls: p.drawCalls,
      triangles: p.triangles,
      determinism: p.determinism,
    };

    // (2) Live-Pfad — echte Werte im Spiel-Renderer (v2-Entry, ?sim=bind).
    await page.goto(`${base}/src/render3d/index.html?sim=bind&probe=1`, { waitUntil: "load" });
    try {
      await page.waitForFunction(
        () => window.__lf3d && window.__lf3dProps && window.__lf3dProps.status && window.__lf3dProps.status.ready === true,
        null,
        { timeout: 120000 },
      );
      // 3 Frames abwarten (kein Zeit-Sleep: rAF-basiert).
      await page.evaluate(() => new Promise((res) => {
        let n = 0;
        const step = () => { if (++n >= 3) res(true); else requestAnimationFrame(step); };
        requestAnimationFrame(step);
      }));
      const live = await page.evaluate(() => {
        const props = window.__lf3dProps;
        const items = [];
        let geroell = null;
        props.group.traverse((o) => {
          const m = o.material;
          if (!m) return;
          const emissive = m.emissive && m.emissive.getHex ? m.emissive.getHex() : null;
          if (m.color && m.color.r > 1) geroell = { name: o.name, r: m.color.r, g: m.color.g, b: m.color.b };
          if (o.name && o.name.startsWith("prop:")) items.push({ name: o.name, emissive, emissiveIntensity: m.emissiveIntensity ?? null, count: o.count ?? 0 });
        });
        return {
          geroell,
          propMeshes: items,
          drawCalls: window.__lf3d.info.render.calls,
          frame: window.__lf3d.info.render.frame,
          sim: window.__lf3d.simSource ? window.__lf3d.simSource.kind : null,
          camName: window.__lf3d.kamera && window.__lf3d.kamera.spec ? window.__lf3d.kamera.spec().camName : null,
        };
      });
      const shot = await page.screenshot({ path: resolve(OUT, `${TAG}-live-${key}.png`) });
      result.live[key] = {
        ...live,
        shot: `${TAG}-live-${key}.png`,
        shotBytes: shot.length,
        emissivePilz: live.propMeshes.some((m) => m.emissive === 0x59ffe6),
        pilzIntensity: live.propMeshes.find((m) => m.emissive === 0x59ffe6)?.emissiveIntensity ?? null,
      };
    } catch (e) {
      result.errors.push(`${key} live: ${String(e).slice(0, 400)}`);
      result.live[key] = { error: String(e).slice(0, 400) };
    }
    await page.close();
  }

  const info = result.rendererString ?? "unknown";
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(info));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  viteServer.close().catch?.(() => {});
}

// ---------- Vergleich (nur nachher) -----------------------------------------
const VORHER = resolve(OUT, "vorher-probe.json");
function diffRaw(a, b) {
  if (!a || !b || a.length !== b.length) return { ok: false, diffPx: null, frac: null };
  let px = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) px++;
  }
  return { ok: true, diffPx: px, frac: px / (a.length / 4) };
}
function diffRawRect(a, b, rect, H) {
  if (!a || !b || !rect) return null;
  const W = Math.round(a.length / 4 / H);
  let px = 0, n = 0, lumA = 0, lumB = 0;
  const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  for (let y = rect.y0; y < rect.y1; y++) {
    for (let x = rect.x0; x < rect.x1; x++) {
      const o = ((H - 1 - y) * W + x) * 4;
      n++;
      if (a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2]) px++;
      lumA += lumOf(a[o] / 255, a[o + 1] / 255, a[o + 2] / 255);
      lumB += lumOf(b[o] / 255, b[o + 1] / 255, b[o + 2] / 255);
    }
  }
  return {
    n, diffPx: px, diffFrac: n ? px / n : null,
    meanLumVorher: n ? lumA / n : null,
    meanLumNachher: n ? lumB / n : null,
    dLuma: n ? Math.abs(lumA - lumB) / n : null,
  };
}

if (TAG !== "vorher" && existsSync(VORHER)) {
  const before = JSON.parse(readFileSync(VORHER, "utf8"));
  const cmp = { source: "vorher-probe.json", perSize: {} };
  for (const [W, H] of SIZES) {
    const key = `${W}x${H}`;
    const after = result.runs[key];
    const prev = before.runs?.[key];
    if (!after || !prev) { cmp.perSize[key] = { error: "Lauf fehlt" }; continue; }
    const rawA = readFileSync(resolve(OUT, prev.raw));
    const rawB = readFileSync(resolve(OUT, after.raw));
    const frame = diffRaw(rawA, rawB);
    const regions = {};
    for (const name of ["pilzKappe", "spiegelung", "geroell", "zeugen"]) {
      regions[name] = diffRawRect(rawA, rawB, prev.regions?.[name], H);
      regions[name].sameRect = JSON.stringify(prev.regions?.[name]) === JSON.stringify(after.regions?.[name]);
    }
    cmp.perSize[key] = {
      frame,
      regions,
      drawCalls: { vorher: prev.drawCalls, nachher: after.drawCalls, delta: after.drawCalls - prev.drawCalls },
      liveGeroellEqual: JSON.stringify(before.live?.[key]?.geroell) === JSON.stringify(result.live?.[key]?.geroell),
      liveEmissiveEqual: before.live?.[key]?.emissivePilz === result.live?.[key]?.emissivePilz,
      liveGeroellVorher: before.live?.[key]?.geroell ?? null,
      liveGeroellNachher: result.live?.[key]?.geroell ?? null,
      livePilzVorher: before.live?.[key]?.pilzIntensity ?? null,
      livePilzNachher: result.live?.[key]?.pilzIntensity ?? null,
    };
  }
  result.compare = cmp;
}

// ---------- Gates -----------------------------------------------------------
const gateResults = {};
const motifPass =
  result.runs["960x540"]?.measured?.pilzKappe?.tealPx >= GATE.motifCapTealMin &&
  result.runs["960x540"]?.measured?.spiegelung?.tealPx >= GATE.motifMirrorTealMin &&
  result.runs["960x540"]?.measured?.geroell?.stonePx >= GATE.motifGeroellStoneMin &&
  result.runs["960x540"]?.measured?.zeugen?.tealPx >= GATE.motifZeugeTealMin;
gateResults.G1_determinism = {
  gate: "2× render(T) bitgleich",
  value: SIZES.map(([W, H]) => result.runs[`${W}x${H}`]?.determinism ?? null),
  pass: SIZES.every(([W, H]) => result.runs[`${W}x${H}`]?.determinism === true),
};
gateResults.G5_errors = { gate: "0 JS-Fehler + gültiger Renderer", value: result.errors.length, renderer: result.rendererString, pass: result.errors.length === 0 && result.rendererValid };
gateResults.G6_liveWerte = {
  gate: "Geröll {3.2,3.5,3.9}, Pilz-Emissive 0x59ffe6, Intensität 0.9 (echter Pfad)",
  value: SIZES.map(([W, H]) => {
    const l = result.live[`${W}x${H}`] ?? {};
    return { key: `${W}x${H}`, geroell: l.geroell ?? null, emissivePilz: l.emissivePilz ?? null, pilzIntensity: l.pilzIntensity ?? null };
  }),
  pass: SIZES.every(([W, H]) => {
    const l = result.live[`${W}x${H}`] ?? {};
    const g = l.geroell;
    return !!g && Math.abs(g.r - 3.2) < 1e-6 && Math.abs(g.g - 3.5) < 1e-6 && Math.abs(g.b - 3.9) < 1e-6 &&
      l.emissivePilz === true && l.pilzIntensity === 0.9;
  }),
};
gateResults.G7_motif = {
  gate: `Kappe≥${GATE.motifCapTealMin} Türkis-px, Spiegelung≥${GATE.motifMirrorTealMin}, Geröll≥${GATE.motifGeroellStoneMin} Stein-px, Zeugen≥${GATE.motifZeugeTealMin} Türkis-px`,
  value: result.runs["960x540"]?.measured ?? null,
  pass: motifPass,
};
const ssotKey = "960x540";
const ssotRun = result.runs[ssotKey]?.ssot ?? null;
gateResults.G8_ssotWerte = {
  gate: "WISP == MOOR_QUEEN == mushroomMirror; FIREFLY == PAL[amber]; paleMist-Palette konsistent",
  value: ssotRun,
  pass: !!ssotRun &&
    ssotRun.wispLightHex === ssotRun.mushroomMirrorHex &&
    ssotRun.moorQueenGlowHex === ssotRun.mushroomMirrorHex &&
    ssotRun.fireflyLightHex === ssotRun.palAmberHex,
};
gateResults.G9_grepFrei = {
  gate: TAG === "vorher" ? "freie Kopien > 0 (rote Baseline erwartet)" : "0 freie Hex-Literale außerhalb fxLights.ts",
  value: hexScan,
  pass: TAG === "vorher" ? hexScan.total > 0 : hexScan.total === 0,
};

if (TAG === "vorher") {
  gateResults.G2_regionDiff = { gate: "nur nachher", value: null, pass: true };
  gateResults.G3_frameDiff = { gate: "nur nachher", value: null, pass: true };
  gateResults.G4_drawCalls = { gate: "nur nachher", value: null, pass: true };
} else if (result.compare) {
  const sizes = Object.values(result.compare.perSize);
  const regionOk = sizes.every((s) => !s.error && ["pilzKappe", "spiegelung", "geroell", "zeugen"].every((k) => {
    const r = s.regions?.[k];
    if (!r) return true; // Region im Vorher-Lauf nicht gefunden → kein Gate (dokumentiert)
    return r.diffFrac <= GATE.regionDiffFracMax && r.dLuma <= GATE.regionLumaDeltaMax;
  }));
  const frameOk = sizes.every((s) => !s.error && s.frame?.ok && s.frame.frac <= GATE.frameDiffFracMax);
  const drawOk = sizes.every((s) => !s.error && s.drawCalls?.delta === 0);
  gateResults.G2_regionDiff = { gate: `≤ ${GATE.regionDiffFracMax * 100} % + |ΔLuma| ≤ ${GATE.regionLumaDeltaMax}`, value: result.compare.perSize, pass: regionOk };
  gateResults.G3_frameDiff = { gate: `≤ ${GATE.frameDiffFracMax * 100} % Frame-Pixel`, value: sizes.map((s) => s.frame), pass: frameOk };
  gateResults.G4_drawCalls = { gate: "Δ = 0", value: sizes.map((s) => s.drawCalls), pass: drawOk };
  gateResults.G6b_liveGleich = {
    gate: "Live-Werte vorher == nachher",
    value: sizes.map((s) => ({ geroell: s.liveGeroellEqual, emissive: s.liveEmissiveEqual })),
    pass: sizes.every((s) => s.liveGeroellEqual === true && s.liveEmissiveEqual === true),
  };
} else {
  gateResults.G2_regionDiff = { gate: "vergleicht gegen vorher-probe.json", value: null, pass: false };
  result.errors.push("nachher ohne vorher-probe.json — Vergleich unmöglich");
}

result.gates = gateResults;
result.pass = result.errors.length === 0 && Object.values(gateResults).every((g) => g.pass);
writeFileSync(resolve(OUT, `${TAG}-probe.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: result.tag,
  pass: result.pass,
  renderer: result.rendererString,
  errors: result.errors,
  hexScan: result.hexScan,
  gates: Object.fromEntries(Object.entries(gateResults).map(([k, v]) => [k, { pass: v.pass, gate: v.gate }])),
  measured: result.runs["960x540"]?.measured,
  regions: result.runs["960x540"]?.regions,
  live: result.live,
  compare: result.compare?.perSize ?? null,
}, null, 2));
process.exit(result.pass ? 0 : 1);

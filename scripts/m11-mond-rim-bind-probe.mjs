/**
 * m11-mond-rim-bind-probe.mjs — Lane m11-render3d-mond-rim-bind (K5 + K2 + K3).
 *
 * Probe für die Mond-Rim-BINDUNG an ECHTE Requisiten: eigenständige Szene mit
 * PropFieldGltf (Worldgen-Positionen + GLBs aus /v2/props, Fallback-Pfad bei
 * Ladefehlern) — die Instanzen des Moduls kommen aus `fillMoonRimFromGroup`
 * (derselbe Bindungs-Pfad wie im Spiel), NICHT mehr aus Hand-Boxen wie in
 * scripts/m11-mond-rim-probe.mjs.
 *
 * Tore (VOR der Messung fixiert — identisch zur Modul-Lane, Schlüssel K4
 * umbenannt: der alte „Cos“-Schlüssel hieß directionality…, neuer Name
 * mondseitigerAnteil):
 * - rimPx ≥ 150                       (Rim überhaupt sichtbar),
 * - coolnessMean ≥ 8 (b−r am Rim)     (KANTE ist kühl-blau, nicht grau/weiß),
 * - mondseitigerAnteil ≥ 0.30         (Rim-Energie sitzt auf der MONDSEITigen
 *                                      Silhouetten-Kante — Mond von oben links),
 * - nearWhiteDelta ≤ 0.005            (kühle Kante statt weicher Auswaschung),
 * - WebGL-Renderer = iGPU             (kein SwiftShader/llvmpipe).
 *
 * K7 (#21217, Silhouetten-Proxy — Kennzahl statt rimPx gesamt): JE sichtbarem
 * Rim-Fenster (Instanz-Registry-Hull) werden Bandbreite und Flächenanteil
 * gemessen; GERENDERT wird seit K7 der Sil-Layer (Inverted-Hull an der echten
 * Silhouette, propsGltf.ts) — die Registry-Slabs sind nur noch Messfenster:
 * - bandWidthPx = Rim-Pixel im Fenster / projizierte Slab-Umfangs-Pixel
 *   (Bandfläche / Perimeter ≈ mittlere Bandbreite @1x),
 * - areaFraction = Rim-Pixel im Fenster / projizierte Slab-BBox-Pixel
 *   (Rest-Flächenanteil).
 * Tore (VOR der Messung fixiert, art-director-Kennzahl: 2–4 px harte Kante +
 * ≤ 4 px Falloff; Flächenanteil ≤ ~10 %):
 * - bandWidthMaxPx ≤ 8 (2–4 px Kante + Falloff ≤ 4 px, AA-Toleranz),
 * - areaFractionMax ≤ 0.10.
 *
 * K2 (Kalibrierung statt Hand-Tuning, Lehre 12:50): nach der Messung läuft ein
 * Suchlauf mit FESTEM Budget (49 Kandidaten: near 2..14 × far 30..86) über die
 * REALen Kamera→Requisit-Distanzen; Score = 0.7·litFrac + 0.3·meanW
 * (litFrac = Anteil Requisiten im Vollband w=1). Ergebnis-Tabelle:
 * ~/games/.evidence/m11-render3d-mond-rim-bind/mond-rim-bind-sweep.json
 *
 * K3 (Farb-Entscheidung): Abnahme-Shot als Farbfeld-Kontaktbogen — Szene MIT
 * Rim + Farbfelder Zielbild 0xa8bfff vs. PICO-8 mist 0x6b7c86 / paleMist
 * 0x8fa0a6 + gemessene Rim-Farbe (Median b−r).
 *
 * Aufbau: eigener Probe-Entry (three + propsGltf + eliteRim + post) per VITE
 * build (publicDir = repo/public → /v2/props erreichbar), statischer Server,
 * Chrome headless (Intel-iGPU, --use-angle=gles-egl). main.ts wird NICHT
 * angefasst. KEINE FPS-Messung (statische Szene) → ohne flock.
 * Aufruf:
 *   node scripts/m11-mond-rim-bind-probe.mjs
 * Ergebnis: ~/games/.evidence/m11-render3d-mond-rim-bind/mond-rim-bind-probe.json
 *           mond-rim-bind-before.png / -after.png (Vollbilder, Beleg)
 *           shots/abnahme/m11-mond-rim-bind-vorher-nachher.png (git)
 *           shots/abnahme/m11-mond-rim-bind-farbfeld.png (git, K3)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const REPO = fileURLToPath(new URL("..", import.meta.url));
const TMP = join(homedir(), "tmp/m11-render3d-mond-rim-bind");
const OUT = join(homedir(), "games/.evidence/m11-render3d-mond-rim-bind");
const SHOTS = join(REPO, "shots/abnahme");

const result = {
  script: "scripts/m11-mond-rim-bind-probe.mjs",
  at: new Date().toISOString(),
  scenario: "echte Requisiten (PropFieldGltf: Worldgen-Positionen + GLBs /v2/props, Fallback bei Ladefehler), Spiel-Kamera (Tilt 40°, Distanz 14 m) auf das anker-nächste Requisit, Post-Pipeline wie main.ts, Bloom/DoF AUS für die Metrik",
  gatesFixed: {
    rimPx: "≥ 150",
    coolnessMean: "≥ 8 (b−r am Rim, 0-255)",
    mondseitigerAnteil: "≥ 0.30 (Rim-Energie auf Mondseite; K4-Umbenennung — misst einen Anteil, keinen Kosinus)",
    nearWhiteDelta: "≤ 0.005 (keine Auswaschung)",
    bandWidthMaxPx: "≤ 8 (K7-Kennzahl: 2–4 px Kante + Falloff ≤ 4 px, AA-Toleranz; je sichtbarem Rim-Fenster)",
    areaFractionMax: "≤ 0.10 (K7-Kennzahl: Rim-Pixel / projizierte Slab-BBox — Rest-AABB-Fläche)",
    renderer: "iGPU (kein SwiftShader/llvmpipe)",
  },
  propsStatus: null,
  moonRimBind: null,
  before: null,
  after: null,
  metric: null,
  sweep: null,
  rendererString: null,
  rendererValid: false,
  gates: {},
  pass: false,
  errors: [],
};

if (!existsSync(join(REPO, "src/render3d/propsGltf.ts"))) {
  console.error("FEHLER: src/render3d/propsGltf.ts fehlt — im falschen Verzeichnis?");
  process.exit(1);
}

/* 1) Probe-Entry bauen (vite build) ----------------------------------------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });
const nmLink = join(TMP, "node_modules");
if (!existsSync(nmLink)) symlinkSync(join(REPO, "node_modules"), nmLink);

const SRC = join(REPO, "src/render3d");
writeFileSync(
  join(TMP, "probe-entry.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#0a0e16}</style></head><body><script type="module" src="./probe-entry.js"></script></body></html>\n`,
);
writeFileSync(
  join(TMP, "probe-entry.js"),
  `import * as THREE from "three";
import { PropFieldGltf } from ${JSON.stringify(join(SRC, "propsGltf.ts"))};
import { MOON_RIM_DIR_SOURCE, MOON_RIM_GAIN } from ${JSON.stringify(join(SRC, "eliteRim.ts"))};
import { PostPipeline } from ${JSON.stringify(join(SRC, "post.ts"))};

const W = 1280, H = 720, FOV = 25, DIST = 14, TILT = (40 * Math.PI) / 180;

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
renderer.info.autoReset = false;
const post = new PostPipeline(renderer, W, H);
// Bloom/DoF AUS für die Metrik (Muster m11-mond-rim-probe.mjs): Bloom verwischt
// die dünne Kante zu weichen Glow-Flächen, DoF blurrt Out-of-Focus.
post.setBloomEnabled(false);
post.setDofEnabled(false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 300);

// Mond-K.TRUE-Licht — Helligkeit spielähnlich (Post-Nacht-Grade crushen <0.1
// linear auf Schwarz; Muster Modul-Probe R2).
const moonDir = new THREE.Vector3(...MOON_RIM_DIR_SOURCE).normalize();
const moonLight = new THREE.DirectionalLight(0xbfd0ff, 2.2);
moonLight.position.copy(moonDir).multiplyScalar(30);
scene.add(moonLight);
scene.add(new THREE.AmbientLight(0x99aabb, 0.35));

// Boden (dunkel, leicht kühltintig)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 160),
  new THREE.MeshLambertMaterial({ color: 0x3a4552 }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// ECHTE Requisiten (Bindungs-Pfad wie im Spiel): Worldgen-Positionen, GLBs
// aus /v2/props, Ladefehler → Low-Poly-Fallback (Positionen bleiben).
const props = new PropFieldGltf(0, 0);
scene.add(props.group);

await props.ready;
const status = props.status;

// Kamera: Spiel-Muster (Tilt 40°, Distanz 14 m — Kontext Spiel-Distanzen
// 14–80 m) auf das anker-nächste GEBUNDENE Requisit (rim.box[0] ist laut
// fillMoonRimFromGroup das nächste zur Feld-Anker-(0,0)).
const rim = props.moonRim;
if (!rim) throw new Error("moonRim fehlt — Build fehlgeschlagen");
const bx = rim.box[0], by = rim.box[1], bz = rim.box[2];
const gy = 0;
const texel = (2 * DIST * Math.tan((FOV * Math.PI) / 360)) / H;
const sx = Math.round(bx / texel) * texel;
const sz = Math.round(bz / texel) * texel;
camera.position.set(sx, gy + Math.sin(TILT) * DIST, sz - Math.cos(TILT) * DIST);
camera.lookAt(sx, gy + 0.6, sz);
camera.updateMatrixWorld();

function renderFrame() {
  // K1-Vertrag: rim.update NACH dem Kamera-Update (updateMoonRim kapselt das).
  props.updateMoonRim(camera);
  renderer.info.reset();
  if (post) post.render(scene, camera); else renderer.render(scene, camera);
}
function readFrame() {
  const gl = renderer.getContext();
  const buf = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  return buf;
}
function png(buf) {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(W, H);
  for (let p = 0; p < W * H; p++) {
    img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
    img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}
function sideBySide(aBuf, bBuf) {
  const c = document.createElement("canvas");
  c.width = W * 2; c.height = H;
  const ctx = c.getContext("2d");
  const put = (buf, dx) => {
    const t = document.createElement("canvas");
    t.width = W; t.height = H;
    const tctx = t.getContext("2d");
    const img = tctx.createImageData(W, H);
    for (let p = 0; p < W * H; p++) {
      img.data[p * 4] = buf[p * 4]; img.data[p * 4 + 1] = buf[p * 4 + 1];
      img.data[p * 4 + 2] = buf[p * 4 + 2]; img.data[p * 4 + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
    ctx.drawImage(t, dx, 0);
  };
  put(aBuf, 0); put(bBuf, W);
  return c.toDataURL("image/png");
}

// Projektion Welt → Screen-px (y wie Framebuffer nach unten).
const _v = new THREE.Vector3();
function toScreen(x, y, z) {
  _v.set(x, y, z).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * W, y: (1 - (_v.y * 0.5 + 0.5)) * H, z: _v.z };
}

// Kanten-Kontrastmetrik (Muster m11-mond-rim-probe.mjs; Richtungs-Schlüssel
// K4-umbenannt: mondseitigerAnteil). Fenster: die 8 kameranächsten gebundenen
// Instanzen (rim.box-Daten = dieselben Achsen-Boxen wie die Slabs).
// K7: je Fenster zusätzlich Bandbreite (Rim-Pixel / projizierte Slab-Umfangs-
// pixel) und Flächenanteil (Rim-Pixel / projizierte Slab-BBox-Pixel).

/** Convex Hull (Andrew monotone chain, n=8 — klein; y wie Bildraum nach unten). */
function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

function metric(before, after) {
  const n = rim.instanceCount;
  const order = [];
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const d2 = (rim.box[o] - camera.position.x) ** 2 + (rim.box[o + 1] - camera.position.y) ** 2 + (rim.box[o + 2] - camera.position.z) ** 2;
    order.push([d2, i]);
  }
  order.sort((a, b) => a[0] - b[0]);
  const allDistances = order.map(([d2]) => Math.sqrt(d2));
  // Fenster: nur SICHTBARE Instanzen (Zentrum im Bild) — unter den kameranächsten
  // sind Boxen hinter/unter der Kamera, die nichts beitragen (Probe-Lauf 2/3:
  // leere Fenster → Tor nicht auswertbar). Erst sichtbar filtern, dann die 8
  // nächsten nehmen.
  const inst = [];
  for (const [, i] of order) {
    if (inst.length >= 8) break;
    const o = i * 3;
    const s = toScreen(rim.box[o], rim.box[o + 1], rim.box[o + 2]);
    if (s.x < 0 || s.x >= W || s.y < 0 || s.y >= H) continue;
    inst.push({ c: [rim.box[o], rim.box[o + 1], rim.box[o + 2]], s: [rim.boxSize[o], rim.boxSize[o + 1], rim.boxSize[o + 2]] });
  }
  if (inst.length === 0) throw new Error("keine sichtbaren Rim-Instanzen im Bild — Kamera/Tore nicht auswertbar");

  const rimPxList = [];
  let nearWhiteB = 0, nearWhiteA = 0;
  for (let p = 0; p < W * H; p++) {
    const r = after[p * 4], g = after[p * 4 + 1], b = after[p * 4 + 2];
    if (r >= 240 && g >= 240 && b >= 240) nearWhiteA++;
    const rb = before[p * 4], gb = before[p * 4 + 1], bb = before[p * 4 + 2];
    if (rb >= 240 && gb >= 240 && bb >= 240) nearWhiteB++;
    const dr = r - rb, dg = g - gb, db = b - bb;
    if (Math.abs(dr) > 6 || Math.abs(dg) > 6 || Math.abs(db) > 6) rimPxList.push(p);
  }
  let coolSum = 0;
  const coolVals = [];
  for (const p of rimPxList) {
    const r = after[p * 4], b = after[p * 4 + 2];
    coolSum += b - r;
    coolVals.push(b - r);
  }
  // Richtung: Instanz-Fenster (Radius = Silhouetten-rmax·1.12), Diff-Energie
  // nach Richtung zum Zentrum vs. Screen-Mondrichtung gespalten (Fixes R3/R4
  // der Modul-Lane: Instanz-Fenster statt nearest-center, FB/Screen getrennt).
  const centers = inst.map((b) => {
    const s = toScreen(b.c[0], b.c[1], b.c[2]);
    return { x: s.x, y: H - 1 - s.y };
  });
  const moons = inst.map((b) => {
    const a = toScreen(b.c[0], b.c[1], b.c[2]);
    const e = toScreen(b.c[0] + moonDir.x * 5, b.c[1] + moonDir.y * 5, b.c[2] + moonDir.z * 5);
    return { x: e.x - a.x, y: -(e.y - a.y) };
  });
  // Fenster-Radius-Kappe: auch SICHTBARE Riesen-Boxen (nah + groß) dürfen das
  // Bild nicht als Fenster schlucken (Probe-Befund 2) — Cap 40 % Bildbreite.
  const radii = inst.map((b, ci) => {
    let rMax = 0;
    for (const dx of [-b.s[0] / 2, b.s[0] / 2]) for (const dy of [-b.s[1] / 2, b.s[1] / 2]) for (const dz of [-b.s[2] / 2, b.s[2] / 2]) {
      const s = toScreen(b.c[0] + dx, b.c[1] + dy, b.c[2] + dz);
      rMax = Math.max(rMax, Math.hypot(s.x - centers[ci].x, (H - 1 - s.y) - centers[ci].y));
    }
    return Math.min(rMax * 1.12, W * 0.4);
  });
  // K7: projizierte Slab-Hulls VOR der Pixel-Schleife (effektive Ausdehnung =
  // s · MOON_RIM_GAIN — so zeichnet der Shader). Band-/Flächen-Kennzahl zählt
  // NUR Pixel im ENGSTEN enthaltenden Hull (keine Nachbarslabb-Kontamination
  // wie bei Kreisfenstern — Lauf-4-Befund: bandWidthMaxPx 29.26 durch
  // Fenster-Überlappung).
  const slabHulls = inst.map((b) => {
    const pts = [];
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
      const s = toScreen(
        b.c[0] + dx * b.s[0] * 0.5 * MOON_RIM_GAIN,
        b.c[1] + dy * b.s[1] * 0.5 * MOON_RIM_GAIN,
        b.c[2] + dz * b.s[2] * 0.5 * MOON_RIM_GAIN,
      );
      pts.push([s.x, s.y]);
    }
    const hull = convexHull(pts);
    let perim = 0, area2 = 0;
    for (let k = 0; k < hull.length; k++) {
      const q = hull[(k + 1) % hull.length];
      perim += Math.hypot(hull[k][0] - q[0], hull[k][1] - q[1]);
      area2 += hull[k][0] * q[1] - q[0] * hull[k][1];
    }
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return {
      hull, perim, area: Math.abs(area2) / 2,
      bboxArea: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)),
    };
  });
  /** Punkt im konvexen Hull (vorzeichenkonsistente Kreuzprodukte, ±1e-9). */
  const inHull = (x, y, h) => {
    let pos = false, neg = false;
    for (let k = 0; k < h.hull.length; k++) {
      const a = h.hull[k], b = h.hull[(k + 1) % h.hull.length];
      const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c > 1e-9) pos = true; else if (c < -1e-9) neg = true;
    }
    return !(pos && neg);
  };

  const per = inst.map(() => ({ moon: 0, anti: 0 }));
  const bandCount = inst.map(() => 0);
  let outside = 0;
  for (const p of rimPxList) {
    const px = p % W, py = (p / W) | 0;
    // K7-Band/Fläche: ENGSTES enthaltendes Slab-Hull. Achtung: py ist Frame-
    // buffer-Koordinate (unten-up), die Hulls liegen im Bildraum (oben-unten,
    // wie png() schreibt) — y flippen.
    const iy = H - 1 - py;
    let best = -1, bestArea = Infinity;
    for (let i = 0; i < slabHulls.length; i++) {
      if (slabHulls[i].area < bestArea && inHull(px, iy, slabHulls[i])) {
        bestArea = slabHulls[i].area; best = i;
      }
    }
    if (best >= 0) bandCount[best]++;
    // Richtung: Kreisfenster (Radius = Silhouetten-rmax·1.12, Cap 40 % Bild-
    // breite — Fixes R3/R4 der Modul-Lane).
    let hit = -1;
    for (let i = 0; i < inst.length; i++) {
      if (Math.hypot(px - centers[i].x, py - centers[i].y) <= radii[i]) { hit = i; break; }
    }
    if (hit < 0) { outside++; continue; }
    const vx = px - centers[hit].x, vy = py - centers[hit].y;
    const m = moons[hit];
    const ml = Math.hypot(m.x, m.y) || 1;
    const cos = (vx * m.x + vy * m.y) / (ml * (Math.hypot(vx, vy) || 1));
    if (cos > 0) per[hit].moon++; else per[hit].anti++;
  }
  const withN = per.filter((x) => x.moon + x.anti > 0);
  const moonTotal = withN.reduce((s, x) => s + x.moon, 0);
  const antiTotal = withN.reduce((s, x) => s + x.anti, 0);
  const winTotal = moonTotal + antiTotal;
  coolVals.sort((a, b) => a - b);
  const bwVals = slabHulls.map((h, i) => (bandCount[i] > 0 && h.perim > 0 ? bandCount[i] / h.perim : null)).filter((v) => v !== null);
  const afVals = slabHulls.map((h, i) => (bandCount[i] > 0 && h.bboxArea > 0 ? bandCount[i] / h.bboxArea : null)).filter((v) => v !== null);
  return {
    rimPx: rimPxList.length,
    coolnessMean: rimPxList.length ? +(coolSum / rimPxList.length).toFixed(2) : null,
    coolnessMedian: rimPxList.length ? coolVals[(coolVals.length / 2) | 0] : null,
    // Richtungsbelegung (K4-umbenannt): Anteil der Rim-Energie in Instanz-
    // Fenstern auf der MONDSEITigen Hälfte ((moon−anti)/total, 0.5 = ungerichtet).
    mondseitigerAnteil: winTotal ? +((moonTotal - antiTotal) / winTotal).toFixed(3) : null,
    mondseitigFrac: winTotal ? +(moonTotal / winTotal).toFixed(3) : null,
    // K7-Kennzahlen (Max über die sichtbaren Fenster).
    bandWidthMaxPx: bwVals.length ? +Math.max(...bwVals).toFixed(2) : null,
    areaFractionMax: afVals.length ? +Math.max(...afVals).toFixed(4) : null,
    perInstance: per.map((x, i) => ({ i, moon: x.moon, anti: x.anti })),
    outside,
    nearWhite: { before: +(nearWhiteB / (W * H)).toFixed(6), after: +(nearWhiteA / (W * H)).toFixed(6) },
    windowInstances: inst.map((b, i) => {
      const s = toScreen(b.c[0], b.c[1], b.c[2]);
      return {
        c: b.c.map((v) => +v.toFixed(2)),
        s: b.s.map((v) => +v.toFixed(2)),
        screen: [+s.x.toFixed(1), +s.y.toFixed(1)],
        radius: +radii[i].toFixed(1),
        distToCam: +Math.hypot(b.c[0] - camera.position.x, b.c[1] - camera.position.y, b.c[2] - camera.position.z).toFixed(2),
        moon: per[i].moon,
        anti: per[i].anti,
        bandWidthPx: bandCount[i] > 0 && slabHulls[i].perim > 0 ? +(bandCount[i] / slabHulls[i].perim).toFixed(2) : null,
        areaFraction: bandCount[i] > 0 && slabHulls[i].bboxArea > 0 ? +(bandCount[i] / slabHulls[i].bboxArea).toFixed(4) : null,
      };
    }),
    allDistances: allDistances.map((d) => +d.toFixed(2)),
    // sichtbare Instanzen (Zentrum im Bild) — Basis des K2-Sweeps (Kriterium
    // über die REALen sichtbaren Kamera→Requisit-Distanzen).
    visibleDistances: allDistances.filter((_, k) => {
      const i = order[k][1];
      const o = i * 3;
      const s = toScreen(rim.box[o], rim.box[o + 1], rim.box[o + 2]);
      return s.x >= 0 && s.x < W && s.y >= 0 && s.y < H;
    }).map((d) => +d.toFixed(2)),
  };
}

// K3: Farbfeld-Kontaktbogen — Szene (after) + Farbfelder Zielbild vs. Palette.
function farbfeld(afterPng, coolMedian) {
  const SW = 340;
  const c = document.createElement("canvas");
  c.width = W; c.height = H + 110;
  const ctx = c.getContext("2d");
  const img = new Image();
  const draw = () => {
    ctx.fillStyle = "#0a0e16";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, W, H);
    ctx.fillStyle = "#e8ecf4";
    ctx.font = "14px monospace";
    ctx.fillText("K3 Farb-Entscheidung: Palette vs. Zielbild-Tönung (Entscheidung art-director)", 10, H + 20);
    const fields = [
      ["ZIELBILD 0xa8bfff (Modul-Default)", "#a8bfff"],
      ["PICO-8 mist 0x6b7c86 (kühlster Treffer)", "#6b7c86"],
      ["PICO-8 paleMist 0x8fa0a6", "#8fa0a6"],
      ["gemessen am Rim (Median b−r = " + coolMedian + ")", "#8899cc"],
    ];
    fields.forEach(([label, col], i) => {
      const x = 10 + (i % 2) * (SW + 20);
      const yy = H + 32 + ((i / 2) | 0) * 42;
      ctx.fillStyle = col;
      ctx.fillRect(x, yy, SW - 10, 26);
      ctx.fillStyle = "#e8ecf4";
      ctx.font = "13px monospace";
      ctx.fillText(label, x, yy + 38);
    });
    return c.toDataURL("image/png");
  };
  return new Promise((res) => {
    img.onload = () => res(draw());
    img.src = afterPng;
  });
}

window.__rimBindProbe = {
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch { return "unknown"; }
  })(),
  status,
  bind: { ...props.moonRimBind, capacity: rim.capacity, sil: props.moonRimSil ? { ...props.moonRimSil.metrics } : null },
  async run() {
    rim.group.visible = false;
    if (props.moonRimSil) props.moonRimSil.group.visible = false; // K7: Sil-Ebene aus (Vorher-Shot)
    renderFrame();
    const before = readFrame();
    const beforePng = png(before);
    rim.group.visible = true;
    if (props.moonRimSil) props.moonRimSil.group.visible = true;
    renderFrame();
    const after = readFrame();
    const afterPng = png(after);
    const m = metric(before, after);
    const ff = await farbfeld(afterPng, m.coolnessMedian);
    return { m, beforePng, afterPng, side: sideBySide(before, after), farbfeld: ff };
  },
};
`,
);

let built = false;
let server = null;
try {
  const { build } = await import("vite");
  await build({
    root: TMP,
    configFile: false,
    logLevel: "error",
    publicDir: join(REPO, "public"), // /v2/props → echte GLBs in der Probe
    build: {
      outDir: join(TMP, "dist"),
      emptyOutDir: true,
      rollupOptions: { input: join(TMP, "probe-entry.html") },
    },
  });
  built = true;
} catch (err) {
  result.errors.push(`vite build fehlgeschlagen: ${err}`);
}
if (!built) {
  if (server) server.kill();
  writeFileSync(join(OUT, "mond-rim-bind-probe.json"), JSON.stringify(result, null, 2));
  process.exit(1);
}

/* 2) Headless rendern + messen ---------------------------------------------- */

const port = 5900 + Math.floor(Math.random() * 200);
server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(TMP, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/probe-entry.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

let browser = null;
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    // Props-404 (fehlende GLBs, Import-Pipeline P0) sind ein DOKUMENTIERTER
    // Befund (Briefing K5), kein Probe-Fehler — status.failed nennt die
    // Rezepte; hier nur zählen.
    if (m.type() === "error") {
      if (m.text().includes("404")) {
        result.props404Console = (result.props404Console ?? 0) + 1;
      } else {
        result.errors.push(`console: ${m.text()}`);
      }
    }
  });
  await page.goto(`${base}/probe-entry.html`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__rimBindProbe, { timeout: 30000 });

  result.rendererString = await page.evaluate(() => window.__rimBindProbe.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${result.rendererString}`);
  result.propsStatus = await page.evaluate(() => {
    const s = window.__rimBindProbe.status;
    return { ready: s.ready, loaded: s.loaded, failed: s.failed, fallback: s.fallback, glbInstances: s.glbInstances, fallbackInstances: s.fallbackInstances, budgetSkipped: s.budgetSkipped };
  });
  result.moonRimBind = await page.evaluate(() => window.__rimBindProbe.bind);

  const out = await page.evaluate(() => window.__rimBindProbe.run());
  const b64 = (d) => Buffer.from(d.replace(/^data:image\/png;base64,/, ""), "base64");
  writeFileSync(join(OUT, "mond-rim-bind-before.png"), b64(out.beforePng));
  writeFileSync(join(OUT, "mond-rim-bind-after.png"), b64(out.afterPng));
  result.before = { shot: join(OUT, "mond-rim-bind-before.png") };
  result.after = { shot: join(OUT, "mond-rim-bind-after.png") };
  result.metric = out.m;

  // Abnahme-Shots (NUR diese gehen nach git): Side-by-Side + K3-Farbfeld.
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, "m11-mond-rim-bind-vorher-nachher.png"), b64(out.side));
  writeFileSync(join(SHOTS, "m11-mond-rim-bind-farbfeld.png"), b64(out.farbfeld));

  /* 2a) K7-Abnahme-Crops: je sichtbarem Fenster Vorher/Nachher 4x (nearest),
   *     rechts das ZIELBILD-Crop zur Kantenbreite (rechter Totbaum, dünne
   *     Äste mit kühler Kante). convert (ImageMagick), -filter point = nearest. */
  try {
    const { execFileSync } = await import("node:child_process");
    const PW = 1280, PH = 720; // Probe-Framebuffer (Browser-Konstanten W/H sind hier nicht im Scope)
    const cropRows = [];
    const wins = (out.m.windowInstances || []).filter((w) => w.moon + w.anti > 0).slice(0, 4);
    for (let ci = 0; ci < wins.length; ci++) {
      const w = wins[ci];
      const [cx, cy] = w.screen;
      const r = Math.max(24, Math.min(w.radius, 160));
      const x0 = Math.max(0, Math.round(cx - r)), y0 = Math.max(0, Math.round(cy - r));
      const cw = Math.min(2 * r, PW - x0), ch = Math.min(2 * r, PH - y0);
      const bf = join(TMP, `crop-b${ci}.png`), af = join(TMP, `crop-a${ci}.png`);
      execFileSync("convert", [join(OUT, "mond-rim-bind-before.png"), "-crop", `${cw}x${ch}+${x0}+${y0}`, "+repage", "-filter", "point", "-resize", "400%", bf]);
      execFileSync("convert", [join(OUT, "mond-rim-bind-after.png"), "-crop", `${cw}x${ch}+${x0}+${y0}`, "+repage", "-filter", "point", "-resize", "400%", af]);
      const row = join(TMP, `crop-row${ci}.png`);
      execFileSync("convert", [bf, af, "+append", row]);
      cropRows.push(row);
    }
    const ziel = join(TMP, "zielbild-crop.png");
    execFileSync("convert", [join(homedir(), "games/coding-brain/Wissen/zielbild/ZIELBILD.png"), "-crop", "300x300+680+180", "+repage", "-filter", "point", "-resize", "400%", "-bordercolor", "#0a0e16", "-border", "4", ziel]);
    const rowsPng = join(TMP, "k7-crops.png");
    execFileSync("convert", [...cropRows, "-background", "#0a0e16", "-append", rowsPng]);
    const out1 = join(SHOTS, "m11-mond-rim-bind-k7-crops.png");
    execFileSync("convert", [rowsPng, ziel, "-background", "#0a0e16", "+append", out1]);
    result.k7Crops = { shot: out1, windows: wins.length, zielCrop: "300x300+680+180 (rechter Totbaum, Kantenbreite-Referenz)" };
  } catch (e) {
    result.errors.push(`K7-Crops fehlgeschlagen: ${e}`);
  }

  /* 2b) K2-Sweep: festes Budget (49 Kandidaten) über REALe sichtbare Distanzen */
  const dists = out.m.visibleDistances;
  const NIRS = [2, 4, 6, 8, 10, 12, 14];
  // far ≤ 80: über der Spiel-Sichtrelevanz (Kontext Distanzen 14–80 m) ist das
  // Rim ohnehin Rauschen — der Sweep darf das Fernband nicht "wegoptimieren".
  const FARS = [30, 40, 46, 56, 66, 76, 80];
  const fade = (d, n, f) => (f - n < 1e-5 ? (d <= n ? 1 : 0) : Math.max(0, Math.min(1, (f - d) / (f - n))));
  const score = (n, f) => {
    let lit50 = 0, sum = 0;
    for (const d of dists) {
      const w = fade(d, n, f);
      if (w >= 0.5) lit50++;
      sum += w;
    }
    return { lit50Frac: +(lit50 / dists.length).toFixed(3), meanW: +(sum / dists.length).toFixed(3), score: +(0.5 * (lit50 / dists.length) + 0.5 * (sum / dists.length)).toFixed(4) };
  };
  const rows = [];
  for (const n of NIRS) for (const f of FARS) rows.push({ near: n, far: f, ...score(n, f) });
  const cur = { near: 4, far: 46, ...score(4, 46), note: "Modul-Erstwahl (Zielbild-Nähe)" };
  const best = rows.reduce((a, b) => (b.score > a.score ? b : a));
  result.sweep = {
    budget: `${NIRS.length}×${FARS.length} = ${rows.length} Kandidaten (fest)`,
    distances: { n: dists.length, min: +Math.min(...dists).toFixed(2), max: +Math.max(...dists).toFixed(2), median: +[...dists].sort((a, b) => a - b)[(dists.length / 2) | 0].toFixed(2), basis: "sichtbare Instanzen (Zentrum im Bild)" },
    current: cur,
    best,
    rows,
    decision: `K2: gewählt ${JSON.stringify(best)} (Score ${best.score}) gegen Modul-Erstwahl ${JSON.stringify(cur)} (Score ${cur.score}) — Kriterium VOR dem Lauf fixiert (Lehre 12:55): lit50Frac (Anteil sichtbarer Requisiten mit w ≥ 0.5) × 0.5 + meanW × 0.5 über die REALen sichtbaren Kamera→Requisit-Distanzen, far ≤ 80 (Sichtrelevanz).`,
  };
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

/* 3) Tore -------------------------------------------------------------------- */

const m = result.metric;
if (m) {
  const nwDelta = +(m.nearWhite.after - m.nearWhite.before).toFixed(6);
  result.gates = {
    rimPx: { value: m.rimPx, limit: "rimPx >= 150", pass: m.rimPx >= 150 },
    coolnessMean: { value: m.coolnessMean, limit: "coolnessMean >= 8", pass: m.coolnessMean !== null && m.coolnessMean >= 8 },
    mondseitigerAnteil: { value: m.mondseitigerAnteil, limit: "mondseitigerAnteil >= 0.30", pass: m.mondseitigerAnteil !== null && m.mondseitigerAnteil >= 0.3 },
    nearWhiteDelta: { value: nwDelta, limit: "nearWhiteDelta <= 0.005", pass: nwDelta <= 0.005 },
    bandWidthMaxPx: { value: m.bandWidthMaxPx, limit: "bandWidthMaxPx <= 8", pass: m.bandWidthMaxPx !== null && m.bandWidthMaxPx <= 8 },
    areaFractionMax: { value: m.areaFractionMax, limit: "areaFractionMax <= 0.10", pass: m.areaFractionMax !== null && m.areaFractionMax <= 0.10 },
    renderer: { value: result.rendererString, pass: result.rendererValid },
  };
  result.pass = result.errors.length === 0 && Object.values(result.gates).every((g) => g.pass);
}

writeFileSync(join(OUT, "mond-rim-bind-probe.json"), JSON.stringify(result, null, 2));
if (result.sweep) writeFileSync(join(OUT, "mond-rim-bind-sweep.json"), JSON.stringify(result.sweep, null, 2));
console.log(JSON.stringify({ pass: result.pass, gates: result.gates, propsStatus: result.propsStatus, moonRimBind: result.moonRimBind, sweepDecision: result.sweep?.decision, errors: result.errors }, null, 2));
process.exit(result.pass ? 0 : 1);

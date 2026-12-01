/**
 * m11-props-rim-fix-probe.mjs — Lane m11-render3d-props-rim-fix (K1 vorher, K4 nachher).
 *
 * Gegenstand: der helle blass-cyanen Rim-Strich im Nahband (Vorlane
 * m11-render3d-props-rim-nahband, K1: 100 % `moonRimSilStatic`, 0 % Mesh-
 * Albedo). Hebel dieser Lane ist `src/render3d/eliteRim.ts` (Sil-Rim-Shader).
 *
 * Messung = A/B-Isolation im EINGEFRORENEN Frame (rAF-Queue, 1 Frame je
 * Zustandswechsel), echter Spiel-Entry `?res=host&mock=1`, 1280x720.
 *
 * Posen (beide world-fixed, damit die Distanz objektiv ist):
 *  - NAH   : CAM_SETUP.ground (eye 40.3/3.2/49.9 → target 52.8/0.6/57.6,
 *            fov 26, Kameraabstand ≈ 14,9 m) — dieselbe Pose wie die Vorlane.
 *  - FERN  : CAM_SETUP.shore  (eye 26.9/26/81.6 → target 32.6/0/57.6,
 *            fov 26, Kameraabstand ≈ 35,8 m) — Kontrollpose.
 *
 * Masken:
 *  - Rim-Maske  = Pixel, die sich ändern, wenn die Rim-Layer unsichtbar werden
 *                 (`__lf3dProps.moonRimSil[Pilz].group.visible=false`).
 *  - Objekt-Maske = Pixel, die sich ändern, wenn die Meshes aus gehen
 *                 (Rim aus, Mesh an vs. alles aus).
 *  Jede Objekt-Komponente wird über die Kameraprojektion dem nächsten Prop aus
 *  `__lf3dProps.status.instances` zugeordnet → Kameraabstand je Komponente.
 *
 * GRENZEN (in der Lane-Doku VOR dem ersten Lauf fixiert; finale Fassung):
 *  - Strich-Pixel = Rim-Maske UND Rim-Beitrag Luma(ref) − Luma(rim-aus) >= 25
 *    (absolute Luma >= 90 bleibt Kontrollmaß).
 *  - Nahband  = Prop-Instanzen mit Kameraabstand <= 24 m.
 *  - Fernband = >= 27 m (Instanz-Ursprung; der Shader rechnet per Fragment).
 *  - Band-Region = projizierte Instanz-Scheiben (4 Höhenproben, R 70 px),
 *    deterministisch zwischen Läufen.
 *  - Rim-Anteil = Strich-Pixel am Band-Objekt / Band-Objekt-Pixel.
 *  - Rim-Breite = je Strich-Komponente area / max(bboxBreite,bboxHöhe),
 *    flächengewichtet gemittelt.
 *  - Silhouetten-Kontrast = meanLuma(Objekt + Rim-Saum) − meanLuma(2–6 px
 *    außerhalb), Betrag; Ring-Mittel 1–4 px bleibt Kontrollmaß.
 *
 * KEINE FPS-/Zeitmessung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-props-rim-fix/ (kein Deliverable).
 *
 * Aufruf: npm run build && node scripts/m11-props-rim-fix-probe.mjs --tag vorher
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "vorher");
const LANE = "m11-render3d-props-rim-fix";
const OUT = resolve(arg("out", join(homedir(), "games/.evidence", LANE)));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280;
const VH = 720;

/** Grenzen VOR der Messung fixiert (Lane-Doku K1). */
const PIN = {
  diff: 9,             // Kanal-Summen-Delta, ab dem ein Pixel als geändert gilt
  brightLuma: 90,      // „heller Rim-Pixel" (Strich-Klasse, absolute Luma)
  stripeDelta: 25,     // Strich-Klasse: sichtbarer Rim-Beitrag (Luma an − aus)
  silRingPx: 6,        // Hintergrund-Ring 2–6 px außerhalb der Silhouette
  nearMaxM: 24,        // Nahband: Objekt-Kameraabstand <= 24 m
  farMinM: 27,         // Fernband: >= 27 m
  minObjArea: 30,      // Objekt-Komponenten darunter ignorieren
  assignPx: 90,        // max. Screen-Abstand Komponenten-Zentroid → Prop
  padPx: 12,           // Region-Padding um Band-BBoxen
  rimAdjPx: 4,         // Rim-Pixel muss <= 4 px am Objekt liegen
  ringPx: 4,           // Hintergrund-Ring 1–4 px
  cropScale: 4,
};

const POSES = {
  near: {
    camera: "ground",
    eye: [40.3, 3.2, 49.9], target: [52.8, 0.6, 57.6], fovDeg: 26,
  },
  far: {
    camera: "shore",
    eye: [26.9, 26, 81.6], target: [32.6, 0, 57.6], fovDeg: 26,
  },
};

function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

// ---------------------------------------------------------------------------
// Projektion (Node-Seite) — Kamera → Pixel, für die Prop-Zuordnung.
// ---------------------------------------------------------------------------
function makeProjection(cam, w, h) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const eye = cam.eye;
  const zAxis = norm(sub(eye, cam.target));           // Kamera schaut -z
  const xAxis = norm(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  const tanHalf = Math.tan((cam.fovDeg * Math.PI) / 360);
  const aspect = w / h;
  return (p) => {
    const v = sub(p, eye);
    const cz = -dot(v, zAxis);   // zAxis zeigt von target→eye; vor der Kamera = positiv
    if (cz <= 0.01) return null;
    const cx = dot(v, xAxis);
    const cy = dot(v, yAxis);
    const sx = (cx / cz / (tanHalf * aspect) * 0.5 + 0.5) * w;
    const sy = (0.5 - cy / cz / tanHalf * 0.5) * h;
    return [sx, sy, cz];
  };
}

// ---------------------------------------------------------------------------
// In-Page-Analyse: Referenz vs. Rim-aus vs. alles-aus.
// ---------------------------------------------------------------------------
async function analyzeInPage({ refUrl, rimOffUrl, allOffUrl, projByPose, pin }) {
  const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
  const ir = await load(refUrl);
  const io = await load(rimOffUrl);
  const ia = await load(allOffUrl);
  const w = ir.width, h = ir.height;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const dataOf = (img) => { ctx.clearRect(0, 0, w, h); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, w, h).data; };
  const R = dataOf(ir), O = dataOf(io), A = dataOf(ia);
  const luma = (d, p) => 0.2126 * d[p * 4] + 0.7152 * d[p * 4 + 1] + 0.0722 * d[p * 4 + 2];
  const changed = (x, y, p) =>
    Math.abs(x[p * 4] - y[p * 4]) + Math.abs(x[p * 4 + 1] - y[p * 4 + 1]) + Math.abs(x[p * 4 + 2] - y[p * 4 + 2]) > pin.diff;

  const maskOf = (x, y) => {
    const m = new Uint8Array(w * h);
    let n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
    for (let p = 0; p < w * h; p++) {
      if (!changed(x, y, p)) continue;
      m[p] = 1; n++;
      const px = p % w, py = (p / w) | 0;
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    return { m, n, bbox: n ? [minX, minY, maxX, maxY] : null };
  };

  const rimMask = maskOf(R, O);
  const objMask = maskOf(O, A);

  // ---- zusammenhängende Komponenten (8er-Nachbarschaft) -------------------
  const components = (mask) => {
    const seen = new Uint8Array(w * h);
    const out = [];
    const stack = [];
    for (let p0 = 0; p0 < w * h; p0++) {
      if (!mask.m[p0] || seen[p0]) continue;
      stack.length = 0; stack.push(p0); seen[p0] = 1;
      const px = [];
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, sumL = 0, maxL = 0;
      while (stack.length) {
        const p = stack.pop(); px.push(p);
        const x = p % w, y = (p / w) | 0;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        const L = luma(R, p); sumL += L; if (L > maxL) maxL = L;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (!mask.m[q] || seen[q]) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      const area = px.length;
      out.push({
        area, bbox: [minX, minY, maxX, maxY],
        centroid: [px.reduce((s, p) => s + (p % w), 0) / area, px.reduce((s, p) => s + ((p / w) | 0), 0) / area],
        lumaMean: sumL / area, lumaMax: maxL,
      });
    }
    out.sort((a, b) => b.area - a.area);
    return out;
  };

  // ---- Band-Regionen (deterministisch aus der Kamera-Projektion) ----------
  // Statt Komponenten-Zuordnung (grainanfällig: kleine Fragmente springen
  // zwischen Läufen zwischen Komponenten/Grenzen) werden feste Screen-Regionen
  // um alle Prop-Instanzen des Bandes gelegt: je Instanz 4 Höhenproben
  // (Sockel..Krone), Scheibe REGION_R. Gleiche Kamera + gleiche Welt ⇒
  // identische Region in beiden Läufen.
  const REGION_R = 70;

  const regionOf = (poseName, pred) => {
    const m = new Uint8Array(w * h);
    for (const p of projByPose[poseName] ?? []) {
      if (!pred(p.dist)) continue;
      const cx = Math.round(p.sx), cy = Math.round(p.sy);
      for (let dy = -REGION_R; dy <= REGION_R; dy++) {
        const y = cy + dy; if (y < 0 || y >= h) continue;
        for (let dx = -REGION_R; dx <= REGION_R; dx++) {
          if (dx * dx + dy * dy > REGION_R * REGION_R) continue;
          const x = cx + dx; if (x < 0 || x >= w) continue;
          m[y * w + x] = 1;
        }
      }
    }
    return m;
  };

  /** Flächengewichtete mittlere Breite (area / längste bbox-Kante) der Masken-
   *  Komponenten (Muster Vorlane: „2–4 px harte Kante"). */
  const widthOf = (mask, n) => {
    if (!n) return null;
    const comps = components({ m: mask, n, bbox: null });
    let wsum = 0, ww = 0;
    for (const r of comps) {
      const len = Math.max(r.bbox[2] - r.bbox[0] + 1, r.bbox[3] - r.bbox[1] + 1);
      wsum += (r.area / len) * r.area; ww += r.area;
    }
    return ww > 0 ? +(wsum / ww).toFixed(2) : null;
  };

  const bandStats = (poseName, band) => {
    const inBand = (d) => (band === "near" ? d <= pin.nearMaxM : d >= pin.farMinM);
    const region = regionOf(poseName, inBand);
    const bandObj = new Uint8Array(w * h);
    let x0 = w - 1, y0 = h - 1, x1 = 0, y1 = 0;
    let objPx = 0, sumObj = 0;
    for (let p = 0; p < w * h; p++) {
      if (!region[p] || !objMask.m[p]) continue;
      bandObj[p] = 1; objPx++; sumObj += luma(R, p);
      const x = p % w, y = (p / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (!objPx) {
      return { objPx: 0, rimPx: 0, rimShare: null, meanWidth: null, rimFullPx: 0, rimFullWidth: null, contrast: null };
    }

    // Rim-Pixel <= rimAdjPx am Band-Objekt; hell = luma >= brightLuma.
    const brightMask = new Uint8Array(w * h);
    const fullMask = new Uint8Array(w * h);
    const stripeMask = new Uint8Array(w * h);
    let rimPx = 0, rimFullPx = 0, stripePx = 0;
    const ys = Math.max(0, y0 - pin.rimAdjPx), ye = Math.min(h - 1, y1 + pin.rimAdjPx);
    const xs = Math.max(0, x0 - pin.rimAdjPx), xe = Math.min(w - 1, x1 + pin.rimAdjPx);
    for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) {
      const p = y * w + x;
      if (!rimMask.m[p]) continue;
      let near = false;
      for (let dy = -pin.rimAdjPx; dy <= pin.rimAdjPx && !near; dy++) for (let dx = -pin.rimAdjPx; dx <= pin.rimAdjPx && !near; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (bandObj[ny * w + nx]) near = true;
      }
      if (!near) continue;
      fullMask[p] = 1; rimFullPx++;
      if (luma(R, p) >= pin.brightLuma) { brightMask[p] = 1; rimPx++; }
      // Strich = sichtbarer Rim-BEITRAG (luma mit Rim − luma ohne Rim), nicht
      // absolute Luma: eine helle Untergrundfläche darf keinen „Rim" vortäuschen.
      if (luma(R, p) - luma(O, p) >= pin.stripeDelta) { stripeMask[p] = 1; stripePx++; }
    }

    // Hintergrund-Ring 1–4 px außerhalb des Band-Objekts (nur Ring-Pixel)
    let ringPx = 0, sumRing = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = y * w + x;
      if (!region[p] || bandObj[p]) continue;
      let near = false;
      for (let dy = -pin.ringPx; dy <= pin.ringPx && !near; dy++) for (let dx = -pin.ringPx; dx <= pin.ringPx && !near; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (bandObj[ny * w + nx]) near = true;
      }
      if (!near) continue;
      ringPx++; sumRing += luma(R, p);
    }

    const objMean = sumObj / objPx;
    const ringMean = ringPx ? sumRing / ringPx : null;

    // ---- Silhouetten-Kontrast (AD-Kriterium „Objekt hebt sich ab") --------
    // Silhouette = Band-Objekt + sichtbarer Rim-Saum (was der Spieler als
    // Objekt sieht); Hintergrund = 2–6 px außerhalb. Vorher liegt der helle
    // Saum AUF der Kante und zieht die Silhouette auf Hintergrund-Helligkeit
    // (Kontrast ~0); nachher steht die dunkle Prop-Kante gegen den Grund.
    const silMask = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) if (bandObj[p] || fullMask[p]) silMask[p] = 1;
    let silPx = 0, sumSil = 0, bgPx = 0, sumBg = 0;
    for (let y = Math.max(0, y0 - pin.silRingPx); y <= Math.min(h - 1, y1 + pin.silRingPx); y++) {
      for (let x = Math.max(0, x0 - pin.silRingPx); x <= Math.min(w - 1, x1 + pin.silRingPx); x++) {
        const p = y * w + x;
        if (silMask[p]) { silPx++; sumSil += luma(R, p); continue; }
        let near = false;
        for (let dy = -pin.silRingPx; dy <= pin.silRingPx && !near; dy++) {
          for (let dx = -pin.silRingPx; dx <= pin.silRingPx && !near; dx++) {
            if (dx * dx + dy * dy > pin.silRingPx * pin.silRingPx) continue;
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            if (silMask[ny * w + nx]) near = true;
          }
        }
        if (!near) continue;
        bgPx++; sumBg += luma(R, p);
      }
    }
    const silMean = silPx ? sumSil / silPx : null;
    const bgMean = bgPx ? sumBg / bgPx : null;
    const silContrast = silMean !== null && bgMean !== null ? +(silMean - bgMean).toFixed(2) : null;

    // Band-Instanzen (unique Typ+Distanz aus der Projektion).
    const props = (projByPose[poseName] ?? []).filter((p) => inBand(p.dist));
    const uniq = new Map();
    for (const p of props) {
      const k = `${p.name}|${p.dist.toFixed(1)}`;
      if (!uniq.has(k)) uniq.set(k, p);
    }
    const uniqList = Array.from(uniq.values());
    return {
      props: uniqList.length,
      objPx, rimPx, rimFullPx, stripePx,
      rimShare: +(rimPx / objPx).toFixed(5),
      stripeShare: +(stripePx / objPx).toFixed(5),
      meanWidth: widthOf(brightMask, rimPx),
      stripeWidth: widthOf(stripeMask, stripePx),
      rimFullWidth: widthOf(fullMask, rimFullPx),
      objLuma: +objMean.toFixed(2),
      ringLuma: ringMean !== null ? +ringMean.toFixed(2) : null,
      contrast: ringMean !== null ? +(objMean - ringMean).toFixed(2) : null,
      silLuma: silMean !== null ? +silMean.toFixed(2) : null,
      bgLuma: bgMean !== null ? +bgMean.toFixed(2) : null,
      silContrast: silContrast,
      silContrastAbs: silContrast !== null ? +Math.abs(silContrast).toFixed(2) : null,
      dists: Array.from(new Set(uniqList.map((p) => +p.dist.toFixed(1)))).sort((a, b) => a - b).slice(0, 10),
      types: Array.from(new Set(uniqList.map((p) => p.name))).slice(0, 8),
      rect: [x0, y0, x1, y1],
    };
  };

  // ---- Crop-Helfer (nearest, ganzzahlig) ----------------------------------
  const cropOf = (img, rect, scale) => {
    const [x0, y0, x1, y1] = rect;
    const cw = x1 - x0 + 1, chh = y1 - y0 + 1;
    const c = document.createElement("canvas"); c.width = cw; c.height = chh;
    const cc = c.getContext("2d"); cc.imageSmoothingEnabled = false;
    cc.drawImage(img, x0, y0, cw, chh, 0, 0, cw, chh);
    const z = document.createElement("canvas"); z.width = cw * scale; z.height = chh * scale;
    const zc = z.getContext("2d"); zc.imageSmoothingEnabled = false;
    zc.drawImage(c, 0, 0, z.width, z.height);
    return z.toDataURL("image/png");
  };

  const result = { bands: {}, crops: {} };
  const nearStats = bandStats("near", "near");
  const farInNear = bandStats("near", "far");
  const farStats = bandStats("far", "far");
  result.bands.near = nearStats;
  result.bands.farInNearPose = farInNear;
  result.bands.far = farStats;

  // Helle Rim-Komponenten (Strich-Klasse), vor dem Crop berechnet.
  const brightComps = components({
    m: (() => {
      const m = new Uint8Array(w * h);
      for (let p = 0; p < w * h; p++) if (rimMask.m[p] && luma(R, p) >= pin.brightLuma) m[p] = 1;
      return m;
    })(), n: 0, bbox: null,
  });

  // AD-Crop: eng um die stärkste helle Rim-Komponente (der „Strich"),
  // Fallback = Nahband-BBox (ref vs rim-aus), 4× nearest.
  const bc = brightComps[0]?.bbox;
  const rect = bc
    ? [Math.max(0, bc[0] - 48), Math.max(0, bc[1] - 48), Math.min(w - 1, bc[2] + 48), Math.min(h - 1, bc[3] + 48)]
    : (nearStats.rect ?? [0, 0, w - 1, h - 1]);
  result.crops.near = {
    rect,
    ref: cropOf(ir, rect, pin.cropScale),
    rimOff: cropOf(io, rect, pin.cropScale),
  };
  result.rim = { px: rimMask.n, bbox: rimMask.bbox };
  result.obj = { px: objMask.n };
  result.brightRimComponents = brightComps.slice(0, 10).map((c) => ({
    area: c.area, bbox: c.bbox, lumaMean: +c.lumaMean.toFixed(1), lumaMax: +c.lumaMax.toFixed(1),
  }));
  return result;
}

// ---------------------------------------------------------------------------
// Lauf
// ---------------------------------------------------------------------------
const result = {
  lane: LANE, tag: TAG, at: new Date().toISOString(), pin: PIN, poses: POSES,
  viewport: [VW, VH], entry: "render3d/index.html?res=host&mock=1",
  errors: [], jsErrors: 0, renderer: null, rendererValid: null, bootGate: null,
  posesMeasured: null, analysis: null, refStablePx: null,
};
const saved = [];

const port = 5800 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) return; } catch { /* wartet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return; // 404-GLB-Proben sind kein JS-Fehler
    result.errors.push(`console: ${m.text()}`);
  });

  // Boot-Gate: index.html OHNE Query darf nur die dokumentierte Konfig-Meldung werfen.
  const p0 = await context.newPage();
  const bootErr = [];
  p0.on("pageerror", (e) => bootErr.push(String(e)));
  await p0.goto(`${base}/render3d/index.html`, { waitUntil: "load" });
  await p0.waitForTimeout(900);
  result.bootGate = {
    errors: bootErr,
    onlyConfigMessage: bootErr.length === 0 || bootErr.every((e) => /config|Konfig|query|res=|Quelle beim Boot|erforderlich/i.test(e)),
  };
  await p0.close();

  await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 25000 },
  );
  await page.waitForFunction(() => globalThis.__lf3dProps?.status?.ready === true, { timeout: 45000 });
  result.renderer = await page.evaluate(() => String(globalThis.__lf3d.rendererString ?? "unknown"));
  result.rendererValid = !/SwiftShader|llvmpipe|Software/i.test(result.renderer);

  // Land-Pose am Blick-Cluster (identisch zur Vorlane).
  const BLOOK = { x: 52.8, z: 57.6 };
  const pose = await page.evaluate((c) => {
    const probe = (x, z) => globalThis.__lf3d.fieldProbe(x, z);
    const pick = (offs) => {
      for (const [dx, dz] of offs) {
        const p = probe(c.x + dx, c.z + dz);
        if (p && p.h >= 0.02) return { x: c.x + dx, z: c.z + dz, h: p.h };
      }
      return null;
    };
    return { mit: pick([[3, 0], [-3, 0], [0, 3], [0, -3], [4, 2], [-2, 4]]) };
  }, BLOOK);
  if (!pose?.mit) throw new Error("keine Land-Pose am Blick-Cluster");
  result.pose = pose.mit;

  await page.evaluate((args) => {
    globalThis.__lf3d.setResolution(args.res[0], args.res[1]);
    globalThis.__lf3d.sight.setHideHero(true);
    globalThis.__lf3d.sight.setPose(args.pose.x, args.pose.z);
  }, { res: [VW, VH], pose: pose.mit });

  // Frame-Freeze (Muster m11-rim-kosmetik-probe): rAF-Queue halten, je
  // Zustandswechsel GENAU ein Frame; rAF-Zeit konstant → dt = 0 (sonst wandert
  // Sim/Post-Körnung und die A/B-Maske misst 87 % des Frames, Vorlane-Lauf 1).
  await page.evaluate(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let on = false;
    let queue = [];
    let frozenT = 0;
    window.requestAnimationFrame = (cb) => { if (!on) return orig(cb); queue.push(cb); return 0; };
    window.__frz = {
      freeze() { on = true; queue = []; frozenT = performance.now(); },
      step(n = 1) {
        on = true;
        for (let i = 0; i < n; i++) {
          const cbs = queue; queue = [];
          for (const cb of cbs) cb(frozenT);
        }
        return queue.length;
      },
      unfreeze() { on = false; const cbs = queue; queue = []; for (const cb of cbs) orig(cb); },
    };
  });
  const settle = (frames) => page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), frames);

  const snap = async (file) => {
    const p = resolve(OUT, file);
    await page.screenshot({ path: p });
    saved.push(p);
    const url = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    return { p, url };
  };

  const setPropsVisible = (opts) => page.evaluate((o) => {
    const p = globalThis.__lf3dProps;
    if (!p) return 0;
    const rims = new Set([p.moonRimSil?.group, p.moonRimSilPilz?.group].filter(Boolean));
    const savedCounts = (globalThis.__frzSavedCounts ||= new Map());
    for (const c of p.group.children) {
      if (rims.has(c)) { c.visible = !!o.rim; continue; }
      if (c.isInstancedMesh) {
        if (!savedCounts.has(c)) savedCounts.set(c, c.count);
        c.count = o.mesh ? savedCounts.get(c) : 0;
        c.visible = true;
      } else {
        c.visible = !!o.mesh;
      }
    }
    return p.group.children.length;
  }, opts);

  const instances = await page.evaluate(() => globalThis.__lf3dProps?.status?.instances ?? {});
  result.instancesRecipes = Object.fromEntries(Object.entries(instances).map(([k, v]) => [k, v.length]));
  // Projektion der Welt-Instanzen je Pose (Node-Seite; im Page-Kontext gibt es
  // keine THREE/Projektions-Helfer). Höhen-Stichproben, weil status.instances
  // nur x/z kennt und die Komponenten-Mitte zwischen Sockel und Krone liegt.
  const projByPose = {};
  for (const [poseName, cam] of Object.entries(POSES)) {
    const proj = makeProjection(cam, VW, VH);
    const arr = [];
    for (const [name, list] of Object.entries(instances ?? {})) {
      for (const it of list ?? []) {
        for (const y of [0.5, 1.2, 2.0, 2.8]) {
          const s = proj([it.x, y, it.z]);
          if (s) arr.push({ name, sx: s[0], sy: s[1], dist: s[2] });
        }
      }
    }
    projByPose[poseName] = arr;
  }

  const measurePose = async (poseName) => {
    const cam = POSES[poseName];
    await page.evaluate((c) => {
      globalThis.__lf3d.sight.setCamera(c);
      // Kamera-Update + Rim-Uniforms: ein paar echte Frames laufen lassen.
    }, cam.camera);
    await settle(30);
    // Pose bleibt die Land-Pose (world-fixed Kameras: nur Hero/HUD-Anker).
    await page.evaluate(() => window.__frz.freeze());
    await page.waitForTimeout(120);
    await page.evaluate(() => window.__frz.step(2));

    const ref = await snap(`m11-props-rim-${TAG}-${poseName}-ref.png`);
    await page.evaluate(() => window.__frz.step(1));
    const ref2 = await snap(`m11-props-rim-${TAG}-${poseName}-ref2.png`);
    const stable = await page.evaluate(({ a, b, thr }) => {
      const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
      return Promise.all([load(a), load(b)]).then(([ia, ib]) => {
        const c = document.createElement("canvas"); c.width = ia.width; c.height = ia.height;
        const x = c.getContext("2d", { willReadFrequently: true });
        x.drawImage(ia, 0, 0); const A = x.getImageData(0, 0, ia.width, ia.height).data;
        x.clearRect(0, 0, ia.width, ia.height); x.drawImage(ib, 0, 0); const B = x.getImageData(0, 0, ia.width, ia.height).data;
        let n = 0;
        for (let p = 0; p < ia.width * ia.height; p++) {
          if (Math.abs(A[p * 4] - B[p * 4]) + Math.abs(A[p * 4 + 1] - B[p * 4 + 1]) + Math.abs(A[p * 4 + 2] - B[p * 4 + 2]) > thr) n++;
        }
        return n;
      });
    }, { a: ref.url, b: ref2.url, thr: PIN.diff });

    await setPropsVisible({ mesh: true, rim: false });
    await page.evaluate(() => window.__frz.step(1));
    const rimOff = await snap(`m11-props-rim-${TAG}-${poseName}-rimaus.png`);

    await setPropsVisible({ mesh: false, rim: false });
    await page.evaluate(() => window.__frz.step(1));
    const allOff = await snap(`m11-props-rim-${TAG}-${poseName}-alleaus.png`);

    await setPropsVisible({ mesh: true, rim: true });
    await page.evaluate(() => window.__frz.step(1));
    await page.evaluate(() => window.__frz.unfreeze());

    const analysis = await page.evaluate(analyzeInPage, {
      refUrl: ref.url, rimOffUrl: rimOff.url, allOffUrl: allOff.url,
      projByPose, pin: PIN,
    });
    // Crops als PNG ablegen (nur Nahband; AD-Beleg) — NICHT in das JSON
    // (base64 würde die Belegdatei auf ~14 MB aufblasen).
    if (poseName === "near") {
      for (const [k, url] of Object.entries(analysis.crops.near)) {
        if (typeof url !== "string") continue;
        writeFileSync(resolve(SHOTS, `m11-props-rim-fix-${TAG}-near-${k}.png`), Buffer.from(url.replace(/^data:image\/png;base64,/, ""), "base64"));
      }
    }
    delete analysis.crops;
    return { stable, shots: { ref: ref.p, rimOff: rimOff.p, allOff: allOff.p }, analysis };
  };

  const near = await measurePose("near");
  const far = await measurePose("far");
  result.posesMeasured = { near, far };
  result.refStablePx = { near: near.stable, far: far.stable };
  result.analysis = { near: near.analysis.bands, far: far.analysis.bands };

  result.jsErrors = result.errors.length;
} catch (e) {
  result.errors.push(`fatal: ${e?.stack ?? e}`);
} finally {
  try { await browser?.close(); } catch { /* egal */ }
  server.kill("SIGTERM");
  result.jsErrors = result.errors.length;
  const jsonPath = resolve(OUT, `${TAG}.json`);
  writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    json: jsonPath,
    tag: TAG,
    renderer: result.renderer,
    rendererValid: result.rendererValid,
    jsErrors: result.jsErrors,
    refStablePx: result.refStablePx,
    bands: result.analysis,
    errors: result.errors.slice(0, 5),
    saved: saved.length,
  }, null, 2));
}

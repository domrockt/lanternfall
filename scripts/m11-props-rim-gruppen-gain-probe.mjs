/**
 * m11-props-rim-gruppen-gain-probe.mjs — Lane m11-render3d-props-rim-gruppen-gain (K1 vorher, K4 nachher).
 *
 * Gegenstand: der „isolierte blass-cyaner ~15-px-Strich" neben einem Wisp in
 * der Nahband-Pose (Quelle: Lane m11-render3d-rim-kosmetik, Wisp-Paar). Frage:
 * WELCHES Prop erzeugt ihn (Rim oder Albedo/Emissive, GLB- oder Fallback-Pfad)?
 *
 * Messung = A/B-Isolation im EINGEFRORENEN Frame (rAF-Queue, 1 Frame je
 * Zustandswechsel), echter Spiel-Entry `?res=host&mock=1`, 1280x720,
 * Welt-feste ground-Kamera (CAM_SETUP.ground: eye 40.3/3.2/49.9 →
 * target 52.8/0.6/57.6, fov 26) = diesselbe Kamera, aus der das Wisp-Paar
 * stammt; Pose = „blick-mit" (fieldProbe-Landpose am WISP_VIEW_CENTER
 * 52.8/57.6, Laterne nah) wie in scripts/m11-wisp-nahband-probe.mjs.
 *
 * Masken:
 *  - Rim aus (`__lf3dProps.moonRimSil.group.visible=false`, + Pilz-Layer falls
 *    vorhanden) → Rim-Maske.
 *  - Kind von `__lf3dProps.group` einzeln aus (`propbake:atlas<N>:solid`,
 *    `propfb:<typeId>`, `prop:<typeId>`) → Gruppen-/Typ-Maske.
 *
 * Strich-Kandidaten = zusammenhängende Rim-Komponenten, Fläche <= 60 px,
 * bbox-Länge >= 8 px. Jede Komponente wird über die Kameraprojektion dem
 * nächsten Prop aus `__lf3dProps.status.instances` zugeordnet (Faktor 5 entlang
 * der Prop-Höhe; das ist reine Geometrie, keine Bild-Heuristik).
 *
 * KEINE FPS-/Zeitmessung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-props-rim-gruppen-gain/ (kein Deliverable).
 *
 * Aufruf: npm run build && node scripts/m11-props-rim-gruppen-gain-probe.mjs --tag vorher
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
const LANE = "m11-render3d-props-rim-gruppen-gain";
const OUT = resolve(arg("out", join(homedir(), "games/.evidence", LANE)));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const VW = 1280;
const VH = 720;

/** Grenzen VOR der Messung fixiert (Lane-Doku K1, Abschnitt „Gate"). */
const PIN = {
  diff: 9,               // Kanal-Summen-Delta, ab dem ein Pixel als geändert gilt
  nearWhiteLuma: 200,
  strokeMaxArea: 60,     // Strich-Klasse: kleine Rim-Komponente
  strokeMinLen: 8,       // ... und lang genug (bbox max-Kante)
  windowPad: 26,         // Crop-Padding um die Komponente
  cropScale: 4,
};

/** Welt-feste ground-Kamera (main.ts CAM_SETUP.ground) — Projektion 1:1. */
const CAM = {
  eye: [40.3, 3.2, 49.9],
  target: [52.8, 0.6, 57.6],
  fovDeg: 26,
  near: 0.5,
};

function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

// ---------------------------------------------------------------------------
// Projektion (Node-Seite): Kamera → Pixel, für die Prop-Zuordnung des Strichs.
// ---------------------------------------------------------------------------
function makeProjection(w, h) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const eye = CAM.eye;
  const zAxis = norm(sub(eye, CAM.target));           // Kamera schaut -z
  const xAxis = norm(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  const tanHalf = Math.tan((CAM.fovDeg * Math.PI) / 360);
  const aspect = w / h;
  return (p) => {
    const v = sub(p, eye);
    const cz = -dot(v, zAxis);   // zAxis zeigt von target→eye; vor der Kamera = positiv
    const cx = dot(v, xAxis);
    const cy = dot(v, yAxis);
    if (cz <= CAM.near) return null;
    const ndcX = cx / (cz * tanHalf * aspect);
    const ndcY = cy / (cz * tanHalf);
    return [(ndcX * 0.5 + 0.5) * w, (0.5 - ndcY * 0.5) * h, cz];
  };
}

// ---------------------------------------------------------------------------
// In-Page-Analyse: Referenz vs. Rim-aus vs. je-Kind-aus.
// ---------------------------------------------------------------------------
async function analyzeInPage({ refUrl, rimOffUrl, meshOffUrl, allOffUrl, rimOnlyUrl, childOffUrls, childNames, pin, cropScale }) {
  const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
  const ir = await load(refUrl);
  const io = await load(rimOffUrl);
  // Zerlegung des Strichs: Mesh-ohne-Rim (meshaus) / alles aus (alleaus) /
  // nur Rim (silrim). Nur so ist belegbar, welcher Anteil Albedo (= Mesh)
  // und welcher Anteil additiver Rim ist.
  const imesh = meshOffUrl ? await load(meshOffUrl) : null;
  const iall = allOffUrl ? await load(allOffUrl) : null;
  const irim = rimOnlyUrl ? await load(rimOnlyUrl) : null;
  const children = await Promise.all(childOffUrls.map(load));
  const w = ir.width, h = ir.height;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const dataOf = (img) => { ctx.clearRect(0, 0, w, h); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, w, h).data; };
  const R = dataOf(ir), O = dataOf(io);
  const M = imesh ? dataOf(imesh) : null;
  const A = iall ? dataOf(iall) : null;
  const IM = irim ? dataOf(irim) : null;
  const CH = children.map(dataOf);
  const luma = (d, p) => 0.2126 * d[p * 4] + 0.7152 * d[p * 4 + 1] + 0.0722 * d[p * 4 + 2];
  const changed = (a, b, p) =>
    Math.abs(a[p * 4] - b[p * 4]) + Math.abs(a[p * 4 + 1] - b[p * 4 + 1]) + Math.abs(a[p * 4 + 2] - b[p * 4 + 2]) > pin.diff;

  const maskOf = (B) => {
    const m = new Uint8Array(w * h);
    let n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
    for (let p = 0; p < w * h; p++) {
      if (!changed(R, B, p)) continue;
      m[p] = 1; n++;
      const x = p % w, y = (p / w) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    return { m, n, bbox: n ? [minX, minY, maxX, maxY] : null };
  };

  const rimMask = maskOf(O);
  const childMasks = CH.map((B) => maskOf(B));

  // ---- Rim-Komponenten (8er-Nachbarschaft) --------------------------------
  const seen = new Uint8Array(w * h);
  const comps = [];
  const stack = [];
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!rimMask.m[p0] || seen[p0]) continue;
    stack.length = 0; stack.push(p0); seen[p0] = 1;
    const px = [];
    while (stack.length) {
      const p = stack.pop(); px.push(p);
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (!rimMask.m[q] || seen[q]) continue;
        seen[q] = 1; stack.push(q);
      }
    }
    let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, sumL = 0, maxL = 0, sumD = 0, ge200 = 0, cx = 0, cy = 0;
    let sumM = 0, sumA = 0, sumI = 0;
    for (const p of px) {
      const x = p % w, y = (p / w) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      const L = luma(R, p);
      sumL += L; if (L > maxL) maxL = L;
      if (L >= pin.nearWhiteLuma) ge200++;
      sumD += luma(R, p) - luma(O, p);
      if (M) sumM += luma(M, p);
      if (A) sumA += luma(A, p);
      if (IM) sumI += luma(IM, p);
      cx += x; cy += y;
    }
    const area = px.length;
    comps.push({
      area,
      bbox: [minX, minY, maxX, maxY],
      len: Math.max(maxX - minX + 1, maxY - minY + 1),
      centroid: [cx / area, cy / area],
      lumaMean: +(sumL / area).toFixed(1),
      lumaMax: +maxL.toFixed(1),
      ge200Share: +(ge200 / area).toFixed(3),
      rimDeltaMean: +(sumD / area).toFixed(1),
      // Zerlegung: Mesh-ohne-Rim / Hintergrund (alles aus) / Rim allein
      lumaMeshOnly: M ? +(sumM / area).toFixed(1) : null,
      lumaBg: A ? +(sumA / area).toFixed(1) : null,
      lumaRimOnly: IM ? +(sumI / area).toFixed(1) : null,
    });
  }
  comps.sort((a, b) => b.area - a.area);

  // ---- Strich-Klasse ------------------------------------------------------
  // ---- Nachbarschaft: welche Kind-Maske liegt <= 2 px am Strich? ----------
  // Das ist der Einzel-Ausblende-Beweis auf Bild-Ebene: der Rim-Zwilling sitzt
  // direkt an der Silhouette seines Meshes.
  const nearChild = (s) => {
    const [x0, y0, x1, y1] = s.bbox;
    const hits = [];
    for (let ci = 0; ci < childMasks.length; ci++) {
      const cm = childMasks[ci];
      if (!cm.n) continue;
      const [cx0, cy0, cx1, cy1] = cm.bbox;
      if (x1 + 3 < cx0 || x0 - 3 > cx1 || y1 + 3 < cy0 || y0 - 3 > cy1) continue;
      let hit = 0;
      for (let y = Math.max(0, y0 - 3); y <= Math.min(h - 1, y1 + 3) && !hit; y++) {
        for (let x = Math.max(0, x0 - 3); x <= Math.min(w - 1, x1 + 3) && !hit; x++) {
          const p = y * w + x;
          if (!rimMask.m[p]) continue;
          for (let dy = -3; dy <= 3 && !hit; dy++) for (let dx = -3; dx <= 3 && !hit; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            if (cm.m[ny * w + nx]) hit = 1;
          }
        }
      }
      if (hit) {
        const [x0c, y0c, x1c, y1c] = cm.bbox;
        const cx = (x0c + x1c) / 2, cy = (y0c + y1c) / 2;
        const d = Math.hypot(cx - s.centroid[0], cy - s.centroid[1]);
        hits.push({ name: childNames[ci], px: cm.n, bbox: cm.bbox, distToCentroid: Math.round(d) });
      }
    }
    hits.sort((a, b) => a.distToCentroid - b.distToCentroid);
    return hits.slice(0, 4);
  };
  const strokes = comps
    .filter((c) => c.area <= pin.strokeMaxArea && c.len >= pin.strokeMinLen)
    .sort((a, b) => b.lumaMean - a.lumaMean)
    .map((c) => ({ ...c, adjChildren: nearChild(c) }));

  // ---- Kind-Masken: Fläche + Silhouetten-/Near-White-Anteil + Nachbarschaft
  const childStats = childMasks.map((cm, i) => {
    let dark = 0, nw = 0, sumL = 0;
    if (cm.bbox) {
      const [x0, y0, x1, y1] = cm.bbox;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const p = y * w + x;
        if (!cm.m[p]) continue;
        const L = luma(R, p);
        sumL += L;
        if (L < 60) dark++;
        if (L >= pin.nearWhiteLuma) nw++;
      }
    }
    return {
      name: childNames[i],
      px: cm.n,
      bbox: cm.bbox,
      darkShare: cm.n ? +(dark / cm.n).toFixed(3) : null,
      nearWhiteShare: cm.n ? +(nw / cm.n).toFixed(3) : null,
      lumaMean: cm.n ? +(sumL / cm.n).toFixed(1) : null,
    };
  });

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

  // ---- Strich-Crops (nur die Komponente, gepolstert) ----------------------
  const crops = strokes.slice(0, 4).map((c) => {
    const [x0, y0, x1, y1] = c.bbox;
    const pad = pin.windowPad;
    const rect = [
      Math.max(0, x0 - pad), Math.max(0, y0 - pad),
      Math.min(w - 1, x1 + pad), Math.min(h - 1, y1 + pad),
    ];
    return {
      bbox: c.bbox, rect,
      on: cropOf(ir, rect, cropScale),
      off: cropOf(io, rect, cropScale),
      meshOnly: imesh ? cropOf(imesh, rect, cropScale) : null,
      rimOnly: irim ? cropOf(irim, rect, cropScale) : null,
      metrics: c,
    };
  });

  // ---- Rim-Pixel je Kind (Nachbarschaft + innerhalb Kind-bbox) -----------
  const rimByChild = childMasks.map((cm) => {
    if (!cm.bbox) return { px: 0, strokesInside: 0 };
    const [x0, y0, x1, y1] = cm.bbox;
    let px = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = y * w + x;
      if (!rimMask.m[p]) continue;
      // Nachbarschaft: Rim-Pixel <= 2 px an der Kind-Maske (Hull liegt außen)
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2 && !near; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (cm.m[ny * w + nx]) near = true;
      }
      if (near) px++;
    }
    const strokesInside = strokes.filter((s) =>
      s.centroid[0] >= x0 - 3 && s.centroid[0] <= x1 + 3 && s.centroid[1] >= y0 - 3 && s.centroid[1] <= y1 + 3).length;
    return { px, strokesInside };
  });

  return {
    window: { w, h },
    rim: { px: rimMask.n, bbox: rimMask.bbox },
    components: comps.slice(0, 12),
    strokes,
    childStats,
    rimByChild,
    crops,
  };
}

// ---------------------------------------------------------------------------
// Lauf
// ---------------------------------------------------------------------------
const result = {
  lane: LANE, tag: TAG, at: new Date().toISOString(), pin: PIN, cam: CAM,
  viewport: [VW, VH], entry: "render3d/index.html?res=host&mock=1",
  errors: [], jsErrors: 0, renderer: null, rendererValid: null, bootGate: null,
  pose: null, propsStatus: null, instancesMapped: null, attribution: null,
  analysis: null, crops: [],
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
    onlyConfigMessage: bootErr.length === 0 || bootErr.every((e) => /config|Konfig|query|res=/i.test(e)),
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

  // Pose „blick-mit" (identisch zu scripts/m11-wisp-nahband-probe.mjs).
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
    globalThis.__lf3d.sight.setCamera("ground");
    globalThis.__lf3d.sight.setPose(args.pose.x, args.pose.z);
    globalThis.__lf3d.sight.setHideHero(true);
  }, { res: [VW, VH], pose: pose.mit });

  // Frame-Freeze (Muster scripts/m11-rim-kosmetik-probe.mjs): rAF-Queue halten,
  // je Zustandswechsel GENAU ein Frame → A/B misst nicht die Animation.
  // WICHTIG (eigener Befund Lauf 1): der Frame-Schritt MUSS mit EINGEFRORENER
  // Zeit laufen. `dt = (now - last)/1000` treibt Sim/Animationszeit
  // (`source.advance(dt)`, `tSec = animTime()`) — mit echter Uhr bewegten sich
  // 300 Gegner + die Post-Körnung (uTime) zwischen den Snapshots und 87 % des
  // Frames „änderten sich" (Rim-Maske 249 257 px statt ~1 000). Deshalb wird
  // der rAF-Callback ab jetzt mit derselben Konstante aufgerufen (dt = 0).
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
  await settle(90);
  await page.evaluate(() => window.__frz.freeze());
  await page.waitForTimeout(200);
  // 2 Schritte: der erste verbrennt das Wanduhr-Delta (dt auf 0,1 s geklemmt),
  // der zweite läuft mit dt = 0 → Sim-Zeit/Körnung stehen ab hier still.
  await page.evaluate(() => window.__frz.step(2));

  const snap = async (file) => {
    const p = resolve(OUT, file);
    await page.screenshot({ path: p });
    saved.push(p);
    const url = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    return { p, url };
  };

  const refShot = await snap(`m11-gruppengain-${TAG}-ref.png`);
  // Stabilitäts-Gate: zwei Snapshots ohne Zustandswechsel MÜSSEN identisch sein
  // (sonst misst die A/B Animation statt der Rim-/Mesh-Änderung).
  await page.evaluate(() => window.__frz.step(1));
  const ref2Shot = await snap(`m11-gruppengain-${TAG}-ref2.png`);
  result.refStablePx = await page.evaluate(({ a, b, thr }) => {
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
  }, { a: refShot.url, b: ref2Shot.url, thr: PIN.diff });

  // Rim aus (beide Layer, falls der Pilz-Layer existiert).
  const rimLayers = await page.evaluate(() => {
    const p = globalThis.__lf3dProps;
    const names = [];
    if (p?.moonRimSil) { p.moonRimSil.group.visible = false; names.push("moonRimSil"); }
    if (p?.moonRimSilPilz) { p.moonRimSilPilz.group.visible = false; names.push("moonRimSilPilz"); }
    return names;
  });
  await page.evaluate(() => window.__frz.step(1));
  const rimOffShot = await snap(`m11-gruppengain-${TAG}-rimaus.png`);
  await page.evaluate(() => {
    const p = globalThis.__lf3dProps;
    if (p?.moonRimSil) p.moonRimSil.group.visible = true;
    if (p?.moonRimSilPilz) p.moonRimSilPilz.group.visible = true;
  });

  // ---- Zerlegung: Mesh-ohne-Rim / alles aus / nur Rim ---------------------
  // WICHTIG: der Sil-Rim hängt SELBST als Kind an props.group. `alle Kinder
  // aus` schaltet ihn deshalb mit ab — für die Zerlegung wird er gezielt
  // stehen gelassen. Legacy-InstancedMeshes werden über `count = 0` still
  // gelegt (der Distanz-Cull setzt `visible` jeden Frame neu, `count` nicht).
  const setPropsVisible = (opts) => page.evaluate((o) => {
    const p = globalThis.__lf3dProps;
    if (!p) return 0;
    const rims = new Set([p.moonRimSil?.group, p.moonRimSilPilz?.group].filter(Boolean));
    const saved = (globalThis.__frzSavedCounts ||= new Map());
    for (const c of p.group.children) {
      if (rims.has(c)) { c.visible = !!o.rim; continue; }
      if (c.isInstancedMesh) {
        if (!saved.has(c)) saved.set(c, c.count);
        c.count = o.mesh ? saved.get(c) : 0;
        c.visible = true;
      } else {
        c.visible = !!o.mesh;
      }
    }
    return p.group.children.length;
  }, opts);

  await setPropsVisible({ mesh: true, rim: false });
  await page.evaluate(() => window.__frz.step(1));
  const meshOffShot = await snap(`m11-gruppengain-${TAG}-meshaus.png`);

  await setPropsVisible({ mesh: false, rim: true });
  await page.evaluate(() => window.__frz.step(1));
  const rimOnlyShot = await snap(`m11-gruppengain-${TAG}-silrim.png`);

  await setPropsVisible({ mesh: false, rim: false });
  await page.evaluate(() => window.__frz.step(1));
  const allOffShot = await snap(`m11-gruppengain-${TAG}-alleaus.png`);

  await setPropsVisible({ mesh: true, rim: true });
  await page.evaluate(() => window.__frz.step(1));
  result.decomposition = {
    shots: { meshOff: meshOffShot.p, rimOnly: rimOnlyShot.p, allOff: allOffShot.p },
  };

  // Kinder einzeln aus.
  const children = await page.evaluate(() =>
    (globalThis.__lf3dProps?.group?.children ?? []).map((c) => c.name || "(unbenannt)"));
  const childOffs = [];
  for (let i = 0; i < children.length; i++) {
    const n = await page.evaluate((idx) => {
      const g = globalThis.__lf3dProps?.group;
      const c = g?.children?.[idx];
      if (!c) return 0;
      c.visible = false;
      return 1;
    }, i);
    if (!n) continue;
    await page.evaluate(() => window.__frz.step(1));
    const s = await snap(`m11-gruppengain-${TAG}-kind-${i}.png`);
    await page.evaluate((idx) => {
      const c = globalThis.__lf3dProps?.group?.children?.[idx];
      if (c) c.visible = true;
    }, i);
    childOffs.push({ name: children[i], url: s.url });
  }

  // Prop-Instanzen (Weltpositionen je Rezept) + Bodenhöhe für die Projektion.
  const inst = await page.evaluate(() => {
    const s = globalThis.__lf3dProps?.status ?? {};
    const out = {};
    for (const [recipe, list] of Object.entries(s.instances ?? {})) {
      out[recipe] = list.map((p) => ({
        x: Math.round(p.x * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        h: globalThis.__lf3d.fieldProbe(p.x, p.z)?.h ?? 0,
      }));
    }
    return {
      instances: out,
      fallback: s.fallback ?? [],
      loaded: s.loaded ?? [],
      failed: s.failed ?? [],
      glbInstances: s.glbInstances ?? null,
      fallbackInstances: s.fallbackInstances ?? null,
    };
  });
  result.propsStatus = {
    fallback: inst.fallback, loaded: inst.loaded, failed: inst.failed,
    glbInstances: inst.glbInstances, fallbackInstances: inst.fallbackInstances,
    children,
  };

  const analysis = await page.evaluate(analyzeInPage, {
    refUrl: refShot.url,
    rimOffUrl: rimOffShot.url,
    meshOffUrl: meshOffShot.url,
    allOffUrl: allOffShot.url,
    rimOnlyUrl: rimOnlyShot.url,
    childOffUrls: childOffs.map((c) => c.url),
    childNames: childOffs.map((c) => c.name),
    pin: PIN,
    cropScale: PIN.cropScale,
  });
  if (result.errors.length === 0) result.errors.push(...[]);

  // (Ein Solo-Kind-Pfad wurde verworfen: `runPropDistanceCull` setzt die
  // `visible`-Flags der InstancedMeshes jeden Frame neu — Solo-Bilder zeigen
  // deshalb weiter alle Requisiten. Der Per-Typ-Beweis läuft über den
  // Kamera-Ray auf die Strich-Pixel, s. unten.)

  // ---- Strich → Prop-Zuordnung (Projektion, Node) ------------------------
  const project = makeProjection(VW, VH);
  const heightOf = (() => {
    const m = new Map();
    for (const s of inst.loaded ?? []) {
      const r = /^(.*?)\(.*→\s*([\d.]+)m\)/.exec(String(s));
      if (r) m.set(r[1], parseFloat(r[2]));
    }
    return (recipe) => m.get(recipe) ?? 2.2;
  })();
  const flat = [];
  for (const [recipe, list] of Object.entries(inst.instances)) {
    for (const p of list) flat.push({ recipe, ...p, hM: heightOf(recipe) });
  }
  result.instances = inst.instances;
  // Plausibilitäts-Gate der Projektion: das Kamera-Ziel MUSS Bildmitte sein.
  const centerCheck = project([CAM.target[0], CAM.target[1], CAM.target[2]]);
  result.projectionCheck = {
    targetPx: centerCheck ? [Math.round(centerCheck[0]), Math.round(centerCheck[1])] : null,
    ok: !!centerCheck && Math.abs(centerCheck[0] - VW / 2) < 2 && Math.abs(centerCheck[1] - VH / 2) < 2,
  };
  result.instancesMapped = flat.length;

  // Screen-Pixel → Welt-Ray (Weltmass statt Pixelabstand: der Rim eines
  // 0,5-m-Extras liegt 20 m entfernt nur ~1 px neben seiner Achse, ein
  // "nächster Projektionspunkt" ordnet deshalb benachbarte Props zu).
  const rayOf = (px, py) => {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
    const zA = norm(sub(CAM.eye, CAM.target));
    const xA = norm(cross([0, 1, 0], zA));
    const yA = cross(zA, xA);
    const th = Math.tan((CAM.fovDeg * Math.PI) / 360);
    const ndcX = (px / VW) * 2 - 1;
    const ndcY = 1 - (py / VH) * 2;
    const d = norm([
      xA[0] * ndcX * th * (VW / VH) + yA[0] * ndcY * th - zA[0],
      xA[1] * ndcX * th * (VW / VH) + yA[1] * ndcY * th - zA[1],
      xA[2] * ndcX * th * (VW / VH) + yA[2] * ndcY * th - zA[2],
    ]);
    return { o: CAM.eye, d };
  };
  const rayPointDist = (ray, p) => {
    const v = [p[0] - ray.o[0], p[1] - ray.o[1], p[2] - ray.o[2]];
    const t = v[0] * ray.d[0] + v[1] * ray.d[1] + v[2] * ray.d[2];
    return Math.hypot(v[0] - ray.d[0] * t, v[1] - ray.d[1] * t, v[2] - ray.d[2] * t);
  };
  const attribute = (s) => {
    // Ray durch die Strich-MITTE (die Linie liegt 5-20 cm neben der Achse).
    const ray = rayOf(s.centroid[0], s.centroid[1]);
    let best = null;
    for (const p of flat) {
      for (let i = 0; i <= 6; i++) {
        const y = p.h + (p.hM * i) / 6;
        const d = rayPointDist(ray, [p.x, y, p.z]);
        if (!best || d < best.dM) best = { dM: +d.toFixed(3), recipe: p.recipe, x: p.x, z: p.z, y: +y.toFixed(2), hM: p.hM };
      }
    }
    return best;
  };
  // Zweitquelle (evidence-cross-check): derselbe Ray, aber nur die STRICH-UNTERKANTE
  // (Fuss der Kante) gegen die Prop-Basis.
  const attributeFoot = (s) => {
    const ray = rayOf(s.centroid[0], s.bbox[3]);
    let best = null;
    for (const p of flat) {
      const d = rayPointDist(ray, [p.x, p.h + 0.05, p.z]);
      if (!best || d < best.dM) best = { dM: +d.toFixed(3), recipe: p.recipe, x: p.x, z: p.z, hM: p.hM };
    }
    return best;
  };
  const strokes = analysis.strokes.slice(0, 6).map((s) => ({ ...s, prop: attribute(s), propFoot: attributeFoot(s) }));

  // Rim-Pixel je Rezept (alle kleinen Komponenten, über die Komponenten-Mitte).
  const rimByRecipe = {};
  for (const c of analysis.components) {
    if (c.area > PIN.strokeMaxArea) continue;
    const a = attribute(c);
    if (!a) continue;
    const e = rimByRecipe[a.recipe] ?? (rimByRecipe[a.recipe] = { px: 0, comps: 0, lumaMax: 0 });
    e.px += c.area;
    e.comps++;
    e.lumaMax = Math.max(e.lumaMax, c.lumaMax);
  }
  result.attribution = { strokes, rimByRecipe };
  result.analysis = {
    window: analysis.window,
    rim: analysis.rim,
    components: analysis.components,
    childStats: analysis.childStats,
    rimByChild: analysis.rimByChild,
    rimLayers,
  };

  // ---- Crop-PNGs + JSON --------------------------------------------------
  for (let i = 0; i < analysis.crops.length; i++) {
    const c = analysis.crops[i];
    for (const k of ["on", "off"]) {
      const p = resolve(OUT, `strich-${TAG}-${"abcd"[i]}-${k}.png`);
      writeFileSync(p, Buffer.from(c[k].replace(/^data:image\/png;base64,/, ""), "base64"));
      saved.push(p);
      c[k] = p;
    }
    delete c.metrics.prop; // zirkuläre Referenz vermeiden
  }
  result.crops = analysis.crops.map((c) => ({ bbox: c.bbox, rect: c.rect, on: c.on, off: c.off, metrics: c.metrics }));

  result.jsErrors = result.errors.length;
} catch (e) {
  result.errors.push(`fatal: ${e?.stack ?? e}`);
} finally {
  try { if (browser) await browser.close(); } catch { /* egal */ }
  try { server.kill("SIGTERM"); } catch { /* egal */ }
  const jsonPath = resolve(OUT, `m11-props-rim-gruppen-gain-${TAG}.json`);
  writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    tag: TAG,
    json: jsonPath,
    renderer: result.renderer,
    rendererValid: result.rendererValid,
    jsErrors: result.jsErrors,
    pose: result.pose,
    strokes: result.attribution?.strokes?.map((s) => ({
      area: s.area, bbox: s.bbox, lumaMean: s.lumaMean, lumaMax: s.lumaMax,
      ge200: s.ge200Share, rimDelta: s.rimDeltaMean, prop: s.prop,
    })) ?? null,
    rimByRecipe: result.attribution?.rimByRecipe ?? null,
    errors: result.errors.slice(0, 4),
  }, null, 2));
}

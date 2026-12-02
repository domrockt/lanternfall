#!/usr/bin/env node
/**
 * m11-h5-warm-saum-probe.mjs — Lane m11-render3d-h5-warm-saum-treant
 * (K0 Vorher / K3 Nachher).
 *
 * Frage (AD-Nachbesserung 1+2 der Lane m11-render3d-helligkeit-h5-rim):
 *   (a) ist der warme Saum auf der Lichtseite stark genug, um als LICHT zu
 *       lesen (nicht als Outline)?
 *   (b) ist der Saum der Klasse treant (flache Kappen-Normale) gerichtet?
 *
 * Methode (echter Pfad: dist/, ?sim=bind, Kamera "game", Frame eingefroren):
 *   Eine Klasse, eine Instanz je Frame, 8 Facings (0..7) am selben Anker
 *   (Laterne + 1,9 m). Pro Facing drei Shots:
 *     A = Mesh + Schatten an    -> Saum-/Koerper-Luma
 *     B = Mesh aus              -> Koerpermaske = Diff(A,B) (Schatten bleibt)
 *     C = Mesh + Schatten aus   -> Bodenreferenz (Ring) ohne Figur
 *     D = wie A, uTime + 1/60   -> 2-Frame-Diff (Kanten-Treppe/Flimmern)
 *   Saum-Pixel = Masken-Randpixel mit Luma >= Koerper-Median + 3/255.
 *   Lichtseite = Randpixel auf der Seite, in der die Laterne (projiziert)
 *   relativ zum Masken-Schwerpunkt liegt. Saumbreite = zusammenhängende
 *   Rand-Pixel nach innen (max 4), die die Schwelle halten.
 *   Luma = 8-bit sRGB aus dem Screenshot. Keine FPS-Messung -> kein flock.
 *
 * Klassen: treant + 2 Kontrollklassen (Default crow,bogzombie; --klassen).
 * Aufloesungen: 640x360 (setResolution) + 1280x720 (?res=host).
 *
 * Aufruf:
 *   node scripts/m11-h5-warm-saum-probe.mjs --tag vorher|nachher
 *   node scripts/m11-h5-warm-saum-probe.mjs --tag nachher --gegen vorher
 * Ausgabe: ~/games/.evidence/m11-render3d-h5-warm-saum-treant/<tag>/
 *          probe.json + <klasse>-<res>-f<facing>-{A,B,C,D}.png + bogen.png
 * Abnahme-Kopien: shots/abnahme/m11-h5-warm-saum-<tag>-{probe.json,bogen.png}
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANE = "m11-render3d-h5-warm-saum-treant";
const EVID = join(homedir(), "games/.evidence", LANE);
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const TAG = arg("tag", "vorher");
const GEGEN = arg("gegen", null);
const KLASSEN = arg("klassen", "treant,crow,bogzombie").split(",").filter(Boolean);
const RESOS_FILTER = arg("resos", null); // z.B. --resos 1280x720 (Boot-Timeout je Prozess trennen)
const RIM_MIN = Number(arg("rimmin", "3")); // Luma-Schwelle ueber Koerper-Median
const OUTDIR = join(EVID, TAG);
const SHOTDIR = join(ROOT, "shots/abnahme");
mkdirSync(OUTDIR, { recursive: true });
mkdirSync(SHOTDIR, { recursive: true });

const RESOS = [
  { name: "640x360", w: 640, h: 360, method: "setResolution", viewport: [640, 360] },
  { name: "1280x720", w: 1280, h: 720, method: "query-host", resParam: "host", viewport: [1280, 720] },
];
const FACINGS = [0, 1, 2, 3, 4, 5, 6, 7];

// ------------------------------------------------------------------ page fns
const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

const FREEZE_FN = () => {
  if (window.__lf3dRafOrig) return false;
  window.__lf3dRafOrig = window.requestAnimationFrame.bind(window);
  window.__lf3dFreezeT = performance.now();
  window.requestAnimationFrame = (cb) => window.__lf3dRafOrig(() => cb(window.__lf3dFreezeT));
  return true;
};

/** Klasse → Sim-Typ aus dem LIVE-Atlas-Hook. */
const SCAN_FN = (klassen) => {
  const A = window.__lf3dBillboardAtlas;
  const out = {};
  for (let t = 0; t < A.blocksPerType.length; t++) {
    const block = A.blocksPerType[t];
    const classId = A.real[block] ?? null;
    if (classId && klassen.includes(classId)) {
      out[classId] = {
        type: t, block,
        quadM: window.__lf3dBillboards.billboardHeightForType(t),
      };
    }
  }
  return out;
};

/** Eine Instanz an den Anker (Laterne + 1,9 m) setzen, Facing/Frame gepinnt. */
const PLAN_FN = ({ type, facing }) => {
  const B = window.__lf3dBillboards;
  const L = B.mesh.material.uniforms.uLantern.value;
  const x = L.x + 1.9;
  const z = L.z;
  B.setInstanceOverride([{ x, z, type, facing, frame: 0 }]);
  return { x, z, facing, distH: 1.9, lantern: { x: +L.x.toFixed(3), y: +L.y.toFixed(3), z: +L.z.toFixed(3) } };
};

/** Ist-Projektion: Fuss/Kopf, Laterne und Bildpuffer in px. */
const READ_FN = () => {
  const D = window.__lf3dBillboardAtlasDebug;
  const T = D.THREE;
  const B = window.__lf3dBillboards;
  const cam = D.camera();
  const size = new T.Vector2();
  D.renderer().getSize(size);
  const m4 = new T.Matrix4();
  const a = new T.Vector3();
  const q = new T.Quaternion();
  const s = new T.Vector3();
  B.mesh.getMatrixAt(0, m4);
  m4.decompose(a, q, s);
  const L = B.mesh.material.uniforms.uLantern.value;
  const toPx = (v) => ({ x: (v.x * 0.5 + 0.5) * size.x, y: (1 - (v.y * 0.5 + 0.5)) * size.y });
  const foot = new T.Vector3(a.x, a.y, a.z).project(cam);
  const head = new T.Vector3(a.x, a.y + Math.abs(s.y), a.z).project(cam);
  const lan = new T.Vector3(L.x, L.y, L.z).project(cam);
  return {
    buffer: { w: size.x, h: size.y },
    count: B.mesh.count,
    footPx: toPx(foot), headPx: toPx(head), lanternPx: toPx(lan),
    heightPx: Math.abs(foot.y - head.y) * size.y * 0.5,
  };
};

/**
 * Saum-Metriken aus A/B/C/D (clip-lokal).
 * Maske = Diff(A,B) > 10 + 3x3-Opening; Koerper-Median aus 2 px erodiertem
 * Inneren; Rand = Maske mit Nicht-Masken-Nachbar; Saum = Rand mit
 * lumaA - bodyMed >= RIM_MIN. Lichtseite ueber projizierte Laterne.
 */
const MEASURE_FN = async ({ a, b, c, d, clip, lantern, rimMin }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return { data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const A = await load(a), B = await load(b), C = await load(c), D = await load(d);
  const cw = A.w, ch = A.h;
  const luma = (img, i) => 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2];
  const diff = (i) => Math.max(
    Math.abs(A.data[i] - B.data[i]),
    Math.abs(A.data[i + 1] - B.data[i + 1]),
    Math.abs(A.data[i + 2] - B.data[i + 2]),
  );
  const raw = new Uint8Array(cw * ch);
  for (let i = 0; i < cw * ch; i++) if (diff(i * 4) > 10) raw[i] = 1;
  // 3x3-Opening (Korn raus)
  const m = new Uint8Array(cw * ch);
  for (let y = 1; y < ch - 1; y++) {
    for (let x = 1; x < cw - 1; x++) {
      const i = y * cw + x;
      if (!raw[i]) continue;
      let all = 1;
      for (let dy = -1; dy <= 1 && all; dy++) {
        for (let dx = -1; dx <= 1; dx++) if (!raw[i + dy * cw + dx]) { all = 0; break; }
      }
      m[i] = all;
    }
  }
  let n = 0, sx = 0, sy = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (m[y * cw + x]) { n++; sx += x; sy += y; }
  if (n < 40) return { fehlt: "zu wenig Maske", pixel: n };
  const cx = sx / n, cy = sy / n;
  // Inneres (2 px erodiert) fuer bodyMed
  const inv = new Uint8Array(cw * ch);
  for (let i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1;
  const dIn = new Float32Array(cw * ch);
  const BIG = 1e6;
  for (let i = 0; i < inv.length; i++) dIn[i] = inv[i] ? 0 : BIG;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      let v = dIn[i];
      if (x > 0) v = Math.min(v, dIn[i - 1] + 1);
      if (y > 0) v = Math.min(v, dIn[i - cw] + 1);
      if (x > 0 && y > 0) v = Math.min(v, dIn[i - cw - 1] + Math.SQRT2);
      if (x < cw - 1 && y > 0) v = Math.min(v, dIn[i - cw + 1] + Math.SQRT2);
      dIn[i] = v;
    }
  }
  for (let y = ch - 1; y >= 0; y--) {
    for (let x = cw - 1; x >= 0; x--) {
      const i = y * cw + x;
      let v = dIn[i];
      if (x < cw - 1) v = Math.min(v, dIn[i + 1] + 1);
      if (y < ch - 1) v = Math.min(v, dIn[i + cw] + 1);
      if (x < cw - 1 && y < ch - 1) v = Math.min(v, dIn[i + cw + 1] + Math.SQRT2);
      if (x > 0 && y < ch - 1) v = Math.min(v, dIn[i + cw - 1] + Math.SQRT2);
      dIn[i] = v;
    }
  }
  // Erosion 2 px im 720p-Bild, 1 px bei 640x360 (kleine Klassen wie crow
  // haetten dort sonst kein Inneres: Befund K0-Lauf 1).
  const body = [];
  const erodeIn = cw >= 500 ? 2 : 1;
  for (let i = 0; i < m.length; i++) if (m[i] && dIn[i] >= erodeIn) body.push(luma(A, i * 4));
  if (body.length < 20) return { fehlt: "zu wenig Innenflaeche", pixel: n };
  body.sort((p, q) => p - q);
  const bodyMed = body[Math.floor(body.length / 2)];
  const lx = lantern.x - clip.x, ly = lantern.y - clip.y;
  const vx = lx - cx, vy = ly - cy;
  const rim = { light: 0, shadow: 0, widthSum: 0, warmRB: [], chroma: [], dL: [] };
  let frameDiffSum = 0;
  const isEdge = (x, y) => x === 0 || y === 0 || x === cw - 1 || y === ch - 1
    || !m[y * cw + x - 1] || !m[y * cw + x + 1] || !m[(y - 1) * cw + x] || !m[(y + 1) * cw + x];
  for (let y = 1; y < ch - 1; y++) {
    for (let x = 1; x < cw - 1; x++) {
      const i = y * cw + x;
      if (!m[i]) continue;
      frameDiffSum += Math.abs(luma(A, i * 4) - luma(D, i * 4));
      if (!isEdge(x, y)) continue;
      const l = luma(A, i * 4);
      const dl = l - bodyMed;
      if (dl < rimMin) continue;
      const side = (x - cx) * vx + (y - cy) * vy;
      if (side >= 0) {
        rim.light++;
        rim.dL.push(dl);
        rim.warmRB.push(A.data[i * 4] - A.data[i * 4 + 2]);
        rim.chroma.push((Math.max(A.data[i * 4], A.data[i * 4 + 1], A.data[i * 4 + 2])
          - Math.min(A.data[i * 4], A.data[i * 4 + 1], A.data[i * 4 + 2])) / 255);
        // Breite: nach innen (Richtung Schwerpunkt) bis 4 px, solange Maske + Schwelle
        const dx = cx - x, dy = cy - y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        let w = 0;
        for (let s = 1; s <= 4; s++) {
          const xx = Math.round(x + ux * s), yy = Math.round(y + uy * s);
          if (xx < 0 || yy < 0 || xx >= cw || yy >= ch) break;
          const ii = yy * cw + xx;
          if (!m[ii]) break;
          if (luma(A, ii * 4) - bodyMed < rimMin) break;
          w = s;
        }
        rim.widthSum += w + 1;
      } else {
        rim.shadow++;
      }
    }
  }
  // Ring (Boden ohne Figur): 31..45 px skalierter Abstand ausserhalb der Maske
  const scale = ch / 720;
  const ringLo = Math.max(8, 31 * scale), ringHi = Math.max(12, 45 * scale);
  const dist = new Float32Array(cw * ch);
  for (let i = 0; i < dist.length; i++) dist[i] = m[i] ? 0 : BIG;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      let v = dist[i];
      if (x > 0) v = Math.min(v, dist[i - 1] + 1);
      if (y > 0) v = Math.min(v, dist[i - cw] + 1);
      if (x > 0 && y > 0) v = Math.min(v, dist[i - cw - 1] + Math.SQRT2);
      if (x < cw - 1 && y > 0) v = Math.min(v, dist[i - cw + 1] + Math.SQRT2);
      dist[i] = v;
    }
  }
  for (let y = ch - 1; y >= 0; y--) {
    for (let x = cw - 1; x >= 0; x--) {
      const i = y * cw + x;
      let v = dist[i];
      if (x < cw - 1) v = Math.min(v, dist[i + 1] + 1);
      if (y < ch - 1) v = Math.min(v, dist[i + cw] + 1);
      if (x < cw - 1 && y < ch - 1) v = Math.min(v, dist[i + cw + 1] + Math.SQRT2);
      if (x > 0 && y < ch - 1) v = Math.min(v, dist[i + cw - 1] + Math.SQRT2);
      dist[i] = v;
    }
  }
  const ring = [];
  for (let i = 0; i < dist.length; i++) {
    if (!m[i] && dist[i] >= ringLo && dist[i] <= ringHi) ring.push(luma(C, i * 4));
  }
  ring.sort((p, q) => p - q);
  const mean = (arr) => (arr.length ? arr.reduce((p, q) => p + q, 0) / arr.length : 0);
  const r2 = (v) => +v.toFixed(3);
  return {
    pixel: n,
    bodyMed: r2(bodyMed),
    ringMed: ring.length ? r2(ring[Math.floor(ring.length / 2)]) : null,
    rimLight: rim.light,
    rimShadow: rim.shadow,
    shadowShare: rim.light + rim.shadow > 0 ? r2(rim.shadow / (rim.light + rim.shadow)) : null,
    dLumaLight: rim.dL.length ? r2(mean(rim.dL)) : 0,
    warmRB: rim.warmRB.length ? r2(mean(rim.warmRB)) : null,
    chroma: rim.chroma.length ? r2(mean(rim.chroma)) : null,
    rimWidthPx: rim.light ? r2(rim.widthSum / rim.light) : null,
    frameDiff: r2(frameDiffSum / n),
  };
};

/** Kontaktbogen 4x: Zeilen = Klasse, Spalten = 8 Facings. */
const BUILD_BOGEN_FN = async ({ rows, tile }) => {
  const cv = document.createElement("canvas");
  cv.width = 8 * tile.w;
  cv.height = rows.length * (tile.h + 16) + 8;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#0e0e14";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.font = "11px monospace";
  ctx.fillStyle = "#e0e0e8";
  for (let r = 0; r < rows.length; r++) {
    const y = r * (tile.h + 16) + 8;
    ctx.fillText(rows[r].label, 4, y + 10);
    for (let c = 0; c < rows[r].tiles.length; c++) {
      const t = rows[r].tiles[c];
      if (!t) continue;
      const img = new Image();
      img.src = t.url;
      await img.decode();
      const sx = Math.max(0, Math.round(t.x));
      const sy = Math.max(0, Math.round(t.y));
      const sw = Math.max(2, Math.round(t.w));
      const sh = Math.max(2, Math.round(t.h));
      ctx.drawImage(img, sx, sy, sw, sh, c * tile.w, y + 14, tile.w - 2, tile.h - 2);
    }
  }
  return cv.toDataURL("image/png");
};

async function ladePlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

// ------------------------------------------------------------------ main
const result = {
  lane: LANE,
  tag: TAG,
  erzeugtAm: new Date().toISOString(),
  methode: "dist/, ?sim=bind, Kamera game, Frame eingefroren; setInstanceOverride 1 Instanz je Facing am Anker (Laterne+1,9 m); A/B/C/D-Shots; Maske=Diff(A,B); Saum=Randpixel >= bodyMed+3/255; Lichtseite=projizierte Laterne.",
  rimMin: RIM_MIN,
  rendererString: null,
  rendererValid: false,
  jsErrors: [],
  resos: {},
  bogen: null,
};
let prev = null;
if (GEGEN) {
  const p = join(EVID, GEGEN, "probe.json");
  if (existsSync(p)) prev = JSON.parse(readFileSync(p, "utf-8"));
}
/** Eigener frueherer Lauf DIESES Tags: bereits gemessene Aufloesungen/
 *  Klassen behalten (ein Boot-Timeout darf sie nicht loeschen). */
let ownPrev = null;
if (existsSync(join(OUTDIR, "probe.json"))) {
  try { ownPrev = JSON.parse(readFileSync(join(OUTDIR, "probe.json"), "utf-8")); } catch { ownPrev = null; }
}
function persist() {
  const merged = { ...result, resos: { ...(ownPrev?.resos ?? {}), ...result.resos } };
  const json = JSON.stringify({ ...merged, gegen: prev ? GEGEN : null }, null, 2);
  writeFileSync(join(OUTDIR, "probe.json"), json);
  writeFileSync(join(SHOTDIR, `m11-h5-warm-saum-${TAG}-probe.json`), json);
}

const port = 8600 + Math.floor(Math.random() * 250);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(ROOT, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null;

try {
  const { chromium } = await ladePlaywright();
  browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const bogenRows = [];
  for (const R of RESOS.filter((r) => !RESOS_FILTER || RESOS_FILTER.split(",").includes(r.name))) {
    const context = await browser.newContext({ viewport: { width: R.viewport[0], height: R.viewport[1] }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.jsErrors.push(`console: ${m.text().slice(0, 300)}`);
    });
    const entry = `${base}/render3d/index.html?${R.method === "query-host" ? "res=host&" : ""}sim=bind`;
    await page.goto(entry, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true, null, { timeout: 45000 });
    if (R.method === "setResolution") await page.evaluate((r) => window.__lf3d.setResolution(r[0], r[1]), [R.w, R.h]);
    await page.evaluate(() => {
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(window.__lf3d.anchor.x, window.__lf3d.anchor.z);
    });
    await page.evaluate(SETTLE_FN, 45);
    await page.evaluate(FREEZE_FN);
    await page.evaluate(SETTLE_FN, 3);
    if (result.rendererString === null) {
      result.rendererString = await page.evaluate("window.__lf3d.rendererString");
      result.rendererValid = !/swiftshader|llvmpipe|software|basic render/i.test(result.rendererString ?? "");
    }
    const drawCalls = await page.evaluate(() => {
      const D = window.__lf3dBillboardAtlasDebug;
      return D.renderer() ? D.renderer().info.render.calls : null;
    });
    const scan = await page.evaluate(SCAN_FN, KLASSEN);
    const resEntry = { entry, viewport: `${R.viewport[0]}x${R.viewport[1]}`, drawCalls, klassen: {} };
    const rows = [];
    for (const classId of KLASSEN) {
      const info = scan[classId];
      if (!info) { resEntry.klassen[classId] = { fehlt: "Klasse nicht im Live-Atlas (Fallback?)" }; continue; }
      const per = {};
      const tiles = [];
      for (const facing of FACINGS) {
        const plan = await page.evaluate(PLAN_FN, { type: info.type, facing });
        await page.evaluate(SETTLE_FN, 4);
        const read = await page.evaluate(READ_FN);
        const pad = Math.max(10, Math.round(0.5 * read.heightPx));
        const clip = {
          x: Math.max(0, Math.floor(Math.min(read.footPx.x, read.headPx.x) - pad)),
          y: Math.max(0, Math.floor(Math.min(read.footPx.y, read.headPx.y) - pad)),
          width: 0, height: 0,
        };
        clip.width = Math.min(R.w - clip.x, Math.ceil(2 * pad + Math.abs(read.footPx.x - read.headPx.x) + read.heightPx * 0.9));
        clip.height = Math.min(R.h - clip.y, Math.ceil(read.heightPx + 2 * pad));
        const tag = `${classId}-${R.name}-f${facing}`;
        const fA = join(OUTDIR, `${tag}-A.png`);
        const fB = join(OUTDIR, `${tag}-B.png`);
        const fC = join(OUTDIR, `${tag}-C.png`);
        const fD = join(OUTDIR, `${tag}-D.png`);
        await page.screenshot({ path: fA, clip });
        await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = false; });
        await page.evaluate(SETTLE_FN, 2);
        await page.screenshot({ path: fB, clip });
        await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = false; });
        await page.evaluate(SETTLE_FN, 1);
        await page.screenshot({ path: fC, clip });
        await page.evaluate(() => {
          window.__lf3dBillboards.mesh.visible = true;
          window.__lf3dBillboards.shadows.visible = true;
          const u = window.__lf3dBillboards.mesh.material.uniforms;
          u.uTime.value += 1 / 60;
        });
        await page.evaluate(SETTLE_FN, 1);
        await page.screenshot({ path: fD, clip });
        const url = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
        const meas = await page.evaluate(MEASURE_FN, {
          a: url(fA), b: url(fB), c: url(fC), d: url(fD),
          clip,
          lantern: read.lanternPx,
          rimMin: RIM_MIN,
        });
        per[facing] = meas;
        if (R.name === "1280x720") {
          tiles.push({
            url: url(fA),
            x: read.footPx.x - clip.x - read.heightPx * 0.6,
            y: Math.min(read.footPx.y, read.headPx.y) - clip.y - 4,
            w: Math.max(20, read.heightPx * 1.2),
            h: read.heightPx + 8,
          });
        }
        const m = meas.fehlt ? `FEHLT ${meas.fehlt}` : `dL=${meas.dLumaLight} shadow=${meas.shadowShare} w=${meas.rimWidthPx}px rb=${meas.warmRB} diff=${meas.frameDiff}`;
        console.log(`[${R.name} ${classId} f${facing}] ${m}`);
      }
      // Aggregat je Klasse (Median ueber 8 Facings, Saum-Pixel summiert)
      const vals = Object.values(per).filter((v) => !v.fehlt);
      const med = (key) => {
        const a = vals.map((v) => v[key]).filter((v) => typeof v === "number").sort((p, q) => p - q);
        return a.length ? +(a[Math.floor(a.length / 2)]).toFixed(3) : null;
      };
      const sumL = vals.reduce((s, v) => s + (v.rimLight || 0), 0);
      const sumS = vals.reduce((s, v) => s + (v.rimShadow || 0), 0);
      resEntry.klassen[classId] = {
        type: info.type, block: info.block, quadM: +info.quadM.toFixed(3),
        perFacing: per,
        agg: {
          dLumaLightMedian: med("dLumaLight"),
          warmRBMedian: med("warmRB"),
          chromaMedian: med("chroma"),
          rimWidthPxMedian: med("rimWidthPx"),
          frameDiffMedian: med("frameDiff"),
          shadowShareTotal: sumL + sumS > 0 ? +(sumS / (sumL + sumS)).toFixed(4) : null,
          rimPixelsLight: sumL,
          rimPixelsShadow: sumS,
        },
      };
      if (R.name === "1280x720") rows.push({ label: `${classId}`, tiles });
      persist();
    }
    result.resos[R.name] = resEntry;
    if (R.name === "1280x720") {
      const bogenUrl = await page.evaluate(BUILD_BOGEN_FN, { rows, tile: { w: 128, h: 128 } });
      const bogenPath = join(OUTDIR, "bogen.png");
      writeFileSync(bogenPath, Buffer.from(bogenUrl.split(",")[1], "base64"));
      writeFileSync(join(SHOTDIR, `m11-h5-warm-saum-${TAG}-bogen.png`), readFileSync(bogenPath));
      result.bogen = bogenPath;
    }
    await page.evaluate(() => window.__lf3dBillboards.setInstanceOverride(null));
    await context.close();
  }

  // ---------------------------------------------------------------- Gates
  const gates = [];
  const treant = result.resos["1280x720"]?.klassen?.treant?.agg;
  const treant640 = result.resos["640x360"]?.klassen?.treant?.agg;
  const kontrollen = KLASSEN.filter((k) => k !== "treant");
  if (prev) {
    const pTreant = prev.resos?.["1280x720"]?.klassen?.treant?.agg;
    const pTreant640 = prev.resos?.["640x360"]?.klassen?.treant?.agg;
    const rel = (now, before) => (before > 0 ? +(((now - before) / before) * 100).toFixed(1) : null);
    for (const [name, now, before] of [
      ["treant 1280 dLumaLight +30 %", treant?.dLumaLightMedian, pTreant?.dLumaLightMedian],
      ["treant 640 dLumaLight +30 %", treant640?.dLumaLightMedian, pTreant640?.dLumaLightMedian],
    ]) {
      gates.push({ gate: name, ist: now, vorher: before, deltaPct: rel(now, before), pass: rel(now, before) !== null && rel(now, before) >= 30 });
    }
    for (const k of kontrollen) {
      for (const res of ["1280x720", "640x360"]) {
        const now = result.resos[res]?.klassen?.[k]?.agg?.dLumaLightMedian;
        const before = prev.resos?.[res]?.klassen?.[k]?.agg?.dLumaLightMedian;
        if (typeof now !== "number" || typeof before !== "number") continue;
        gates.push({ gate: `${k} ${res} dLuma <=1 gegen K0`, ist: now, vorher: before, delta: +(now - before).toFixed(3), pass: Math.abs(now - before) <= 1 });
      }
    }
    for (const k of KLASSEN) {
      for (const res of ["1280x720", "640x360"]) {
        const now = result.resos[res]?.klassen?.[k]?.agg;
        const before = prev.resos?.[res]?.klassen?.[k]?.agg;
        if (!now) continue;
        gates.push({ gate: `${k} ${res} Schatten-Saum <=10 %`, ist: now.shadowShareTotal, pass: now.shadowShareTotal !== null && now.shadowShareTotal <= 0.1 });
        if (before) gates.push({ gate: `${k} ${res} 2-Frame-Diff <= K0+0,2`, ist: now.frameDiffMedian, vorher: before.frameDiffMedian, pass: now.frameDiffMedian <= before.frameDiffMedian + 0.2 });
      }
    }
  }
  gates.push({ gate: "renderer Intel-Mesa (kein SwiftShader)", ist: result.rendererString, pass: result.rendererValid });
  gates.push({ gate: "0 JS-Fehler", ist: result.jsErrors.length, pass: result.jsErrors.length === 0 });
  result.gates = gates;
  console.log("--- Gates ---");
  for (const g of gates) console.log(`${g.pass ? "PASS" : "FAIL"} ${g.gate}: ${JSON.stringify(g)}`);
} catch (e) {
  result.fehler = String(e).slice(0, 800);
  console.error("[probe] Fehler:", e);
} finally {
  persist();
  if (browser) await browser.close();
  server.kill("SIGTERM");
}

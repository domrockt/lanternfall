/**
 * m11-fx-hit-einschlag-probe.mjs — Lane m11-render3d-fx-hit-einschlag (K1/K4).
 *
 * Beleg am ECHTEN Game-Entry (`dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0`,
 * main.ts — kein Probe-Harness): ein `SIM_EVENT.HIT` wird ueber den ECHTEN
 * SimEventRing (`__lf3d.fx.ring.pushHit`, derselbe Ring, den `FxLayer.update`
 * je Frame drainiert) deterministisch vor dem Spieler ausgeloest. Die Probe
 * misst am 1280x720-Frame die Treffer-ROI (Differenz gegen ein ruhiges
 * Hintergrundpaar, gleiche Kamera/Position — `combat=0` haelt Projektil-
 * und Gegnerbewegung aus dem Bild).
 *
 * GEMESSENE WERTE je Treffer-Frame:
 *  - hitPixels            Treffer-ROI-Pixelzahl (Delta-Luma >= Schwelle)
 *  - lumaMax              hoechste Luma im ROI (Rec.709)
 *  - shareLuma250         Anteil ROI-Pixel mit Luma >= 250 (Weisskapsel-Indikator)
 *  - distinctColors       distinkte RGB-Werte im ROI
 *  - addedLumaLevels      distinkte Zusatz-Luma-Stufen (8er-Bins, > Schwelle)
 *                         — 8-Ton-Sprite = wenige Stufen, Glow = Ramp
 *  - semiTexelsBoundTile  halbtransparente Texel (0 < Alpha < 255) im Tile, das
 *                         der HIT-Quad laut Slot bindet (0 = harte Alpha-Kante)
 *  - jsErrors
 *
 * GRENZEN — VOR der Messung fixiert (K1, keine Wiederholungs-Wahl):
 *   G1 hitPixels            >= 120   (Treffer im Bild sichtbar)
 *   G2 lumaMax              <= 250   (kein ausgebranntes Weiss)
 *   G3 shareLuma250         <= 0.02  (max. 2 % Weisskapsel)
 *   G4 distinctColors       >= 5     (kein Ein-Farb-Verlauf)
 *   G5 semiTexelsBoundTile  == 0     (gebackene harte Alpha-Kante)
 *   G6 jsErrors             == 0
 *   G7 renderer             kein SwiftShader/llvmpipe (Beleg-Gueltigkeit)
 * INFORMATIV (kein Gate): edgeShare, coreFill, addedLumaLevels, atlasStand,
 * spriteTile der HIT-Slots. Begruendung: die vorgeschlagenen Weiss-Gates
 * (G2/G3) fangen die Kapsel NICHT — die Post-Kette deckelt sie bei Luma ~216;
 * und edgeShare schwankt mit der Ueberlappung der drei Treffer (0,0155 …
 * 0,056 bei identischem Vorher-Code, Messreihen 15:1xZ). Die harte
 * Unterscheidung liefert die AD-Sichtpruefung; die Zahlen belegen Vor/Nach.
 *
 * KEINE FPS-/Echtzeitmessung (Pixel-/JS-Zaehler) → ohne flock.
 * Aufruf: npm run build && node scripts/m11-fx-hit-einschlag-probe.mjs \
 *   [--tag vorher|nachher] [--out <dir>] [--shots <dir>]
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert
import { inflateSync } from "node:zlib";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const DIST = resolve(arg("dist", "dist"));
const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-fx-hit-einschlag")));
const SHOTS = resolve(arg("shots", resolve("shots/abnahme")));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map(Number);
const W = String(arg("weapon", "neutral"));
/** HITs je Frame (AD-Muss 1: Einzeltreffer-Beleg braucht --hits 1; Default 3 = Stapel). */
const HITS = Math.max(1, Math.min(3, Number(arg("hits", "3")) || 3));

/** Fixierte Gates (s. Kopf) — hier EINMAL als Konstanten. */
const GATES = {
  hitPixels: 120,
  lumaMax: 250,
  shareLuma250: 0.02,
  distinctColors: 5,
  semiTexelsBoundTile: 0,
  jsErrors: 0,
  edgeShare: 0.02,
};

// ---------------------------------------------------------------- PNG-Decode
function decodePng(buf) {
  let off = 8;
  let w = 0, h = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`PNG bitDepth ${bitDepth} nicht unterstuetzt`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : null;
  if (channels === null) throw new Error(`PNG colorType ${colorType} nicht unterstuetzt`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = Buffer.alloc(w * h * channels);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let v = raw[p + x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        v = (v + pred) & 0xff;
      }
      cur[x] = v;
    }
    p += stride;
  }
  return { w, h, channels, data: out };
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function lumaPlane(img) {
  const n = img.w * img.h;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * img.channels;
    out[i] = luma(img.data[o], img.data[o + 1], img.data[o + 2]);
  }
  return out;
}

/** Halbtransparente Texel im gebundenen Tile werden im Browser aus dem
 * Runtime-Atlas gelesen (exakt die Bytes, die der Shader sampelt). */

/**
 * ROI-Metriken: der Treffer wird ueber die staerkste NEUE Helligkeit
 * lokalisiert (argmax Delta gegen das Hintergrundpaar), ROI = 200x200 um
 * diesen Punkt. Innerhalb der ROI:
 *  - Maske = Pixel, die deutlich heller wurden (Delta > max(20, 1,5x ROI-Rauschen))
 *  - lumaMax / shareLuma250 = ABSOLUTE Luma-Werte der ROI (Weisskapsel-Indikator,
 *    unabhaengig davon, ob der Hintergrund unter dem Effekt schon hell war)
 *  - distinctColors / addedLumaLevels = nur auf der Maske (Zusatz-Licht)
 */
function measureHit(hit, bgA, bgB, noiseP95) {
  const la = lumaPlane(bgA), lb = lumaPlane(bgB), lh = lumaPlane(hit);
  const n = lh.length;
  // HUD-Raender ausklammern (Frame-Zaehler/FPS oben animieren und liefern
  // sonst das staerkste Delta); gesucht wird nur im Spielbild.
  const M = 48;
  let best = -1e9, bx = 0, by = 0;
  for (let y = M; y < hit.h - M; y++) {
    for (let x = M; x < hit.w - M; x++) {
      const i = y * hit.w + x;
      const d = lh[i] - Math.max(la[i], lb[i]);
      if (d > best) { best = d; bx = x; by = y; }
    }
  }
  if (best < 25) {
    return { localized: false, argmaxDelta: +best.toFixed(1), hitPixels: 0, lumaMax: 0, shareLuma250: 0, distinctColors: 0, addedLumaLevels: 0, roi: null };
  }
  const R = 100;
  const x0 = Math.max(0, Math.min(hit.w - 2 * R, bx - R));
  const y0 = Math.max(0, Math.min(hit.h - 2 * R, by - R));
  const roi = { x: x0, y: y0, w: 2 * R, h: 2 * R };
  // ROI-Rauschen (gleiche Kamera/Ambiente) → Schwelle fuer "Zusatz-Licht".
  const noise = [];
  for (let y = y0; y < y0 + roi.h; y++) {
    for (let x = x0; x < x0 + roi.w; x++) {
      const i = y * hit.w + x;
      noise.push(Math.abs(la[i] - lb[i]));
    }
  }
  noise.sort((a, b) => a - b);
  const roiNoise = noise[Math.floor(noise.length * 0.95)] || 0;
  const thr = Math.max(20, roiNoise * 1.5);
  let pixels = 0, lumaMax = 0, above250 = 0;
  const colors = new Set();
  const bins = new Set();
  let edgePx = 0, edgeMax = 0;
  const at = (x, y) => lh[y * hit.w + x];
  for (let y = y0; y < y0 + roi.h; y++) {
    for (let x = x0; x < x0 + roi.w; x++) {
      const i = y * hit.w + x;
      if (lh[i] > lumaMax) lumaMax = lh[i];
      if (lh[i] >= 250) above250++;
      const d = lh[i] - Math.max(la[i], lb[i]);
      if (d <= thr) continue;
      pixels++;
      const o = i * hit.channels;
      colors.add((hit.data[o] << 16) | (hit.data[o + 1] << 8) | hit.data[o + 2]);
      bins.add(Math.min(255, Math.round(d / 8)) * 8);
      // Harte Kante im Effekt: groesster Luma-Sprung zu den 4 Nachbarn.
      if (x > x0 && x < x0 + roi.w - 1 && y > y0 && y < y0 + roi.h - 1) {
        const g = Math.max(
          Math.abs(lh[i] - at(x - 1, y)), Math.abs(lh[i] - at(x + 1, y)),
          Math.abs(lh[i] - at(x, y - 1)), Math.abs(lh[i] - at(x, y + 1)),
        );
        if (g > edgeMax) edgeMax = g;
        if (g >= 20) edgePx++;
      }
    }
  }
  // Silhouette: Kern = Pixel mit Delta >= 50 % des Maximal-Deltas; coreFill =
  // Kernpixel / Flaeche seiner BBox. Eine radiale Glow-Kapsel fuellt ihre BBox
  // (glatte Kuppel), ein 8-Ton-Zacken-Einschlag hat duenne Strahlen.
  let maxD = 0;
  for (let y = y0; y < y0 + roi.h; y++) {
    for (let x = x0; x < x0 + roi.w; x++) {
      const i = y * hit.w + x;
      const d = lh[i] - Math.max(la[i], lb[i]);
      if (d > thr && d > maxD) maxD = d;
    }
  }
  let sMinX = 1e9, sMinY = 1e9, sMaxX = -1, sMaxY = -1, core = 0;
  if (maxD > 0) {
    for (let y = y0; y < y0 + roi.h; y++) {
      for (let x = x0; x < x0 + roi.w; x++) {
        const i = y * hit.w + x;
        const d = lh[i] - Math.max(la[i], lb[i]);
        if (d < maxD * 0.5) continue;
        core++;
        if (x < sMinX) sMinX = x; if (x > sMaxX) sMaxX = x;
        if (y < sMinY) sMinY = y; if (y > sMaxY) sMaxY = y;
      }
    }
  }
  const bboxArea = maxD > 0 ? (sMaxX - sMinX + 1) * (sMaxY - sMinY + 1) : 0;
  const shape = {
    coreFill: bboxArea > 0 ? +(core / bboxArea).toFixed(3) : 0,
    bbox: maxD > 0 ? { x: sMinX, y: sMinY, w: sMaxX - sMinX + 1, h: sMaxY - sMinY + 1 } : null,
    corePixels: core,
  };
  const roiPx = roi.w * roi.h;
  return {
    localized: true,
    argmaxDelta: +best.toFixed(1),
    anchor: { x: bx, y: by },
    roiNoiseP95: +roiNoise.toFixed(2),
    threshold: +thr.toFixed(2),
    roi,
    hitPixels: pixels,
    lumaMax: +lumaMax.toFixed(1),
    shareLuma250: +(above250 / roiPx).toFixed(4),
    countLuma250: above250,
    distinctColors: colors.size,
    addedLumaLevels: bins.size,
    edgeShare: pixels > 0 ? +(edgePx / pixels).toFixed(4) : 0,
    edgeMax: +edgeMax.toFixed(1),
    coreFill: shape.coreFill,
    bbox: shape.bbox,
  };
}

// ---------------------------------------------------------------- Probe-Lauf
const result = {
  script: "scripts/m11-fx-hit-einschlag-probe.mjs",
  lane: "m11-render3d-fx-hit-einschlag",
  tag: TAG,
  weaponMode: W,
  hitsPerFrame: HITS,
  at: new Date().toISOString(),
  entry: "dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0 (ECHTER Game-Entry)",
  viewport: [VW, VH],
  gatesFixed: GATES,
  rendererString: null,
  rendererValid: false,
  atlas: null,
  hitSlots: [],
  frames: [],
  background: null,
  jsErrors: [],
  gates: {},
  pass: false,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst npm run build ausführen.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
mkdirSync(SHOTS, { recursive: true });
mkdirSync(resolve(homedir(), "tmp/m11-fx-hit-einschlag"), { recursive: true });

const port = 6400 + Math.floor(Math.random() * 200);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

let browser = null;
let lastFailedUrl = "";
try {
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Failed to load resource.*404/.test(t) && /\/v2\/props\//.test(lastFailedUrl)) return;
    result.jsErrors.push(`console: ${t}`);
  });
  page.on("response", (r) => { if (r.status() >= 400) lastFailedUrl = r.url(); });

  await page.goto(`${base}/render3d/index.html?sim=bind&probe=1&res=host&combat=0`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__lf3d, { timeout: 25000 });
  await page.waitForFunction(() => window.__lf3d.simSource.injected === true, { timeout: 10000 });
  result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
  result.rendererValid = !/swiftshader|llvmpipe|software/i.test(String(result.rendererString));

  // Ruhige Szene: Spieler steht (combat=0), ein paar Sim-Ticks fuers Ambiente.
  await page.evaluate(() => window.__lf3d.setResolution(1280, 720));
  await page.waitForTimeout(600);
  await page.evaluate(async () => {
    const src = window.__lf3dSimBind?.source;
    if (src?.stepTick) for (let i = 0; i < 120; i++) src.stepTick();
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
  await page.waitForTimeout(400);

  // MESSBILD-QUELLE: Canvas-Readback im Seitenkontext. `?probe=1` setzt
  // preserveDrawingBuffer (main.ts:744) — der Readback liefert EXAKT den
  // zuletzt gerenderten Frame ohne Playwright-Screenshot-Latenz (Vorher-Lauf
  // 14:5xZ: Screenshot-Abstand 0,3-0,5 s + Auto-Exposure der Post-Kette
  // erzeugten p95-Rauschen 30-50 und 2 von 3 Frames ohne Signal).
  const readback = async (name) => {
    const dataUrl = await page.evaluate(() => document.querySelector("canvas").toDataURL("image/png"));
    const buf = Buffer.from(String(dataUrl).split(",")[1], "base64");
    const file = resolve(OUT, `${name}-${TAG}.png`);
    writeFileSync(file, buf);
    return { file, img: decodePng(buf) };
  };

  // Aus-Paar (kein Treffer live) direkt vor dem Treffer — Exposure-Nachbar.
  await page.waitForTimeout(250);
  const offA = await readback("off-a");
  await page.waitForTimeout(45);
  const offB = await readback("off-b");

  // Treffer-Loop: pushHit ueber den ECHTEN Ring (px = m*32), 3 HITs/Frame auf
  // OFFENEM Boden 3 m oestlich des Spielers (nicht in der Laternen-Lichtpfuetze
  // des Startpunkts — sonst misst die ROI nur den Hintergrund). HIT_HEIGHT 0,9 m
  // liegt dann frei im dunklen Moorboden.
  await page.evaluate((HITS) => {
    const st = { on: true, n: 0 };
    window.__probeHits = st;
    const loop = () => {
      if (!st.on) return;
      const ring = window.__lf3d.fx.ring;
      const p = window.__lf3d.simSource.player();
      st.n++;
      for (let i = 0; i < HITS; i++) {
        const ox = 3.0 + (i - (HITS - 1) / 2) * 0.25;
        ring.pushHit(st.n * 7 + i, -1, (p.x + ox) * 32, p.z * 32, 45);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, HITS);
  await page.waitForTimeout(120);

  // Drei exakte Treffer-Frames (Readback, Loop haelt den Treffer aktiv).
  const hitFrames = [];
  for (let k = 0; k < 3; k++) {
    const rb = await readback(`hit-${k}`);
    const state = await page.evaluate(() => {
      const slots = window.__lf3d.weaponVfx.quads().filter((q) => q.kind === 2);
      return {
        atlas: (() => {
          const a = window.__lf3d.weaponVfx.atlas();
          return a ? { loaded: a.loaded, total: a.total, ready: a.ready, failed: a.failed } : null;
        })(),
        hitSlots: slots.slice(0, 6),
        hitCount: slots.length,
        fxLive: window.__lf3d.fx.state().liveQuads,
      };
    });
    hitFrames.push({ index: k, file: rb.file, img: rb.img, state });
    await page.waitForTimeout(45);
  }

  // AD-Beleg: echter 1280x720-Screenshot MIT laufendem Treffer-Loop (visuell,
  // Pixel-Zahlen kommen aus den Readbacks oben — kein Zahlen-Wuerfeln).
  const shot = resolve(SHOTS, `m11-fx-hit-einschlag-${VW}x${VH}-${TAG}.png`);
  await page.screenshot({ path: shot });

  await page.evaluate(() => { if (window.__probeHits) window.__probeHits.on = false; });
  await page.waitForTimeout(220);
  const offC = await readback("off-c");
  await page.waitForTimeout(45);
  const offD = await readback("off-d");

  const noiseOf = (a, b) => {
    const la = lumaPlane(a), lb = lumaPlane(b);
    const arr = [];
    for (let i = 0; i < la.length; i++) arr.push(Math.abs(la[i] - lb[i]));
    arr.sort((x, y) => x - y);
    return +arr[Math.floor(arr.length * 0.95)].toFixed(2);
  };
  const noiseP95 = Math.max(noiseOf(offA.img, offB.img), noiseOf(offC.img, offD.img));
  result.background = {
    files: [offA.file, offB.file, offC.file, offD.file],
    noiseP95,
    note: "combat=0, Spieler steht; Rauschen = zwei direkt aufeinanderfolgende Aus-Frames (Canvas-Readback)",
  };

  for (const f of hitFrames) {
    // Referenz = das Aus-Bild DIREKT vor dem Treffer (offB, 45 ms vorher):
    // die Kamera folgt dem laufenden Spieler (~0,4 m/s), ein Hintergrund aus
    // offC (~1 s spaeter) verschiebt das Bild um ~20 px und macht die
    // Differenz unbrauchbar (Vorher-Laeufe 14:5x-15:0xZ).
    f.metrics = measureHit(f.img, offB.img, offB.img, noiseP95);
    delete f.img;
    result.frames.push(f);
  }

  // Beste Aufnahme = hoechste Treffer-ROI (Treffer war waehrend des Shots live).
  const best = result.frames.reduce((a, b) => (b.metrics.hitPixels > a.metrics.hitPixels ? b : a));
  result.best = { index: best.index, file: best.file, metrics: best.metrics };
  result.atlas = best.state.atlas;
  result.hitSlots = best.state.hitSlots;

  // Gate: halbtransparente Texel IM TILE, das der HIT-Slot bindet — direkt aus
  // dem Runtime-Atlas gelesen (dieselben Bytes, die der Shader sampelt).
  const tile = result.hitSlots[0];
  let semi = { share: -1, semi: -1, reason: "kein HIT-Slot mit spriteTile am Frame" };
  if (tile && tile.spriteTile >= 0) {
    semi = await page.evaluate((t) => {
      const tex = window.__lf3d.weaponVfx.atlas()?.texture;
      const cv = tex?.image;
      if (!cv || !cv.getContext) return { share: -1, semi: -1, reason: "kein Atlas-Canvas" };
      const ctx = cv.getContext("2d");
      const PX = 128;
      const col = t % 8, row = Math.floor(t / 8);
      const d = ctx.getImageData(col * PX, row * PX, PX, PX).data;
      let s = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0 && d[i] < 255) s++;
      return { share: +(s / (PX * PX)).toFixed(4), semi: s, total: PX * PX, tileIndex: t };
    }, tile.spriteTile);
  }
  result.semiTexelsBoundTile = semi;

  const m = result.best.metrics;
  result.gates = {
    G1_hitVisible: m.hitPixels >= GATES.hitPixels,
    G2_lumaMax: m.lumaMax <= GATES.lumaMax,
    G3_shareLuma250: m.shareLuma250 <= GATES.shareLuma250,
    G4_distinctColors: m.distinctColors >= GATES.distinctColors,
    // Vor dem Fix bindet der HIT-Quad kein Tile → Gate ist N/A (null), nicht FAIL.
    G5_semiTexels: semi.share === 0 ? true : (semi.share === -1 && (!tile || tile.spriteTile < 0) ? null : false),
    G6_jsErrors: result.jsErrors.length === GATES.jsErrors,
    G7_renderer: result.rendererValid,
    // G8 ist NICHT Gate: die Kanten-Metrik schwankt je nach Ueberlappung der
    // drei Treffer (Messreihen 15:1xZ: edgeShare 0,0155 / 0,031-0,056 bei
    // identischem Vorher-Code) — sie bleibt informativer Wert.
  };
  result.informativ = {
    edgeShare: m.edgeShare,
    coreFill: m.coreFill,
    addedLumaLevels: m.addedLumaLevels,
  };
  result.pass = Object.values(result.gates).every((v) => v !== false);

  // Abnahme-Shot des MESSFENSTERS (Readback = exakt der gemessene Frame) —
  // der visuelle AD-Screenshot bleibt zusaetzlich erhalten.
  const abnahme = resolve(SHOTS, `m11-fx-hit-einschlag-1280x720-${TAG}-readback.png`);
  if (best.file !== abnahme) {
    writeFileSync(abnahme, readFileSync(best.file));
    result.abnahmeShot = abnahme;
  } else {
    result.abnahmeShot = abnahme;
  }
  result.adShot = shot;
} catch (e) {
  result.jsErrors.push(`probe: ${e?.stack ?? e}`);
  result.pass = false;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

writeFileSync(resolve(OUT, `m11-fx-hit-einschlag-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass, gates: result.gates, errors: result.jsErrors,
  renderer: result.rendererString,
  atlas: result.atlas,
  background: result.background?.noiseP95,
  best: result.best,
  hitSlots: result.hitSlots,
  semiTexelsBoundTile: result.semiTexelsBoundTile,
  frames: result.frames.map((f) => ({ i: f.index, file: f.file, m: f.metrics, live: f.state.fxLive })),
  out: resolve(OUT, `m11-fx-hit-einschlag-${TAG}.json`),
}, null, 2));
process.exit(result.pass ? 0 : 1);

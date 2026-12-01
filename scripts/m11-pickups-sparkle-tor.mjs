/**
 * m11-pickups-sparkle-tor.mjs — Lane m11-render3d-pickups-sparkle-tor.
 *
 * ZIEL (K4-Befund der Lane m11-render3d-pickups-live-wiring): der rezept-
 * konforme 1-px-Sparkle (candleWhite, ~30 % Duty, pickups.ts unverändert) ist
 * im echten Game-Frame sichtbar, aber mit dem ALTEN Farbtor (TOL 56 gegen
 * candleWhite) NICHT attributionsfest: die Szene (Laterne/Kerzen) hat selbst
 * kühle Weiß-Glints, der warme Lantern-Toon-Tint verschiebt candleWhite.
 *
 * K1 (diese Karte): das ALTE Tor am Probe reproduzieren (Vorher-Beleg):
 * Tor-Treffer mit Gems vs. Treffer in der Baseline OHNE Gems am selben
 * eingefrorenen Frame.
 *
 * ── FROZEN METHODE (vor dem Bau des neuen Tors festgelegt, 2026-11-30T22:5xZ) ──
 * Diese Grenzen werden NICHT nach Sicht des Ergebnisses nachjustiert. Sie
 * stehen hier im Skript-Kopf (Karte K1) und gelten für K2/K3 unverändert:
 *
 *  M1 Frame-Freeze: der rAF-Loop des Spiels wird im Browser durch eine
 *     Warteschlange ersetzt (window.__tor.step(ts)). Gleicher Zeitstempel
 *     zweimal ⇒ dt = 0 ⇒ KEIN Sim-Tick, tSec/animTime tick-gebunden ⇒
 *     identisches Hintergrundbild. Zwei Frames (Gem sichtbar/versteckt, selbe
 *     `ts`) sind damit bitgleich im Hintergrund; nur der Gem-Bereich darf
 *     differieren.
 *  M2 Pixelquelle: readPixels am WebGL-Canvas (nicht Screenshot) — ohne HUD,
 *     unverfälscht; ?probe=1 (preserveDrawingBuffer) + ?post=0.
 *  M3 Anker: EIN großer Standard-Gem (crimson-Körper, candleWhite-Sparkle),
 *     Slot 0, je Sample auf festen Offset vor dem Spieler gesetzt (reines
 *     Debug-Staging über director.gems = SSOT der Ebene; pickups.ts bleibt
 *     unangetastet). Blink-Phase am Sparkle-Texel (8.5/32 Zell-x):
 *     fract(uTime*1.5 + (gemX+lx)*3.7 + gemZ*2.9) mit lx=(8.5/32-0.5)*h —
 *     exakt die Shader-Zeile, aus uniform uTime + Instanz-Matrix VORhergesagt.
 *  M4 Samples: 10 ON-Samples (Phase in [0.78, 0.95]) + 3 OFF-Samples
 *     ([0.15, 0.55], Gegenprobe: Sparkle MUSS fehlen).
 *  M5 Abnahme (Karten K2/K3): >= 9/10 ON-Samples erkannt, <= 1/10
 *     Baseline-Fehltreffer ohne Gems am selben Anker. Alter Farbtor-Beleg
 *     (K1): Trefferzahlen mit/ohne Gem im West-Band (x 55-100 %, y 35-90 %).
 *  M6 Renderer-Pflicht: String im JSON, SwiftShader/llvmpipe ⇒ ungültig.
 *
 * Aufruf: node scripts/m11-pickups-sparkle-tor.mjs --tag=vorher|nachher
 *         (erst `npm run build`; KEIN flock — Screenshot/Readback ist
 *         lastunabhängig, keine FPS-Messung)
 * Belege: ~/games/.evidence/m11-render3d-pickups-sparkle-tor/
 */
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

// ── FROZEN METHODE (siehe Kopf; K1 friert diese Werte ein) ──────────────────
export const LIMITS = Object.freeze({
  frameW: 640,
  frameH: 360,
  samplesOn: 10,
  samplesOff: 3,
  /** Altes Tor (Lane live-wiring K4): Paletten-Toleranz je Kanal. */
  colorTol: 56,
  /** West-Band des alten Tors (Anteil der Frame-Breite/-Höhe). */
  band: Object.freeze({ x0: 0.55, y0: 0.35, x1: 1.0, y1: 0.9 }),
  /** Blink-Fenster (fract der Shader-Phase, siehe M3). */
  onWindow: Object.freeze([0.78, 0.95]),
  offWindow: Object.freeze([0.15, 0.55]),
  /** Abnahme-Grenzen. */
  minDetect: 9,
  maxBaselineFp: 1,
});

// ── Palette (Spiegel src/palette.ts — nur lesen) ─────────────────────────────
export function readPalette() {
  const text = execFileSync("node", ["-e", `
    const t = require("fs").readFileSync("src/palette.ts", "utf8");
    const idx = {}; const name = {};
    for (const m of t.matchAll(/0x([0-9a-fA-F]{6}),\\s*\\/\\/\\s*(\\d+)\\s+(\\w+)/g)) {
      idx[m[2]] = m[1]; name[m[3]] = parseInt(m[2], 10);
    }
    console.log(JSON.stringify({ idx, name }));
  `], { encoding: "utf8" });
  return JSON.parse(text);
}

export const BODY_NAMES = ["bone", "boneLight", "amber", "crimson", "hotRed"];
export const SPARK_NAMES = ["candleWhite", "lanternWhite"];

// ── Reine Helfer (im Unit-Test gepinnt) ──────────────────────────────────────

/** GLSL-fract (auch für negative x). */
export function fract(x) {
  return x - Math.floor(x);
}

/**
 * Blink-Phase exakt wie die Fragment-Shader-Zeile
 * `fract(uTime*1.5 + vWorld.x*3.7 + vWorld.z*2.9)`.
 * vWorld ist die Weltposition des FRAGMENTS, nicht die Gem-Mitte.
 */
export function blinkPhase(uTime, worldX, worldZ) {
  return fract(uTime * 1.5 + worldX * 3.7 + worldZ * 2.9);
}

/**
 * Blink-Phase am Sparkle-Texel: drawGem setzt `P(8, 5, sparkle)` in der 32²-
 * Zelle, Texelmitte u=(8.5/32) → lokales Plan-x = (8.5/32 - 0.5)·h (Plane
 * 1×1, Ursprung unten, q = Identität ⇒ Achse = Welt-x; live-wiring K4).
 */
export function sparklePhase(uTime, gemX, gemZ, heightM) {
  const lx = (8.5 / 32 - 0.5) * heightM;
  return blinkPhase(uTime, gemX + lx, gemZ);
}

/**
 * ALTER Torversuch (Lane live-wiring K4, unverändert nachgebaut): zählt im
 * West-Band Pixel, die einer Palettenfarbe innerhalb `tol` je Kanal gleichen.
 * Getrennt in Körper-Farben und Sparkle-Farben (Reihenfolge wie dort: Körper
 * zuerst, kein Doppelzählen).
 */
export function colorGate(rgba, w, h, palette, opts = {}) {
  const tol = opts.tol ?? LIMITS.colorTol;
  const b = opts.band ?? LIMITS.band;
  const bodyColors = BODY_NAMES.map((n) => parseInt(palette.idx[palette.name[n]], 16));
  const sparkColors = SPARK_NAMES.map((n) => parseInt(palette.idx[palette.name[n]], 16));
  const x0 = Math.floor(w * b.x0), y0 = Math.floor(h * b.y0);
  const x1 = Math.floor(w * b.x1), y1 = Math.floor(h * b.y1);
  let body = 0, sparkle = 0;
  let box = null;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      const r = rgba[i], g = rgba[i + 1], bl = rgba[i + 2];
      let hit = false;
      for (const c of bodyColors) {
        if (Math.abs(r - (c >> 16)) <= tol && Math.abs(g - ((c >> 8) & 255)) <= tol
          && Math.abs(bl - (c & 255)) <= tol) { hit = true; break; }
      }
      if (hit) { body++; box = expand(box, x, y); continue; }
      for (const c of sparkColors) {
        if (Math.abs(r - (c >> 16)) <= tol && Math.abs(g - ((c >> 8) & 255)) <= tol
          && Math.abs(bl - (c & 255)) <= tol) { sparkle++; break; }
      }
    }
  }
  return { body, sparkle, box };
}

function expand(box, x, y) {
  if (!box) return [x, y, x, y];
  if (x < box[0]) box[0] = x;
  if (y < box[1]) box[1] = y;
  if (x > box[2]) box[2] = x;
  if (y > box[3]) box[3] = y;
  return box;
}

/**
 * Gebundene Differenz zweier Frames mit IDENTISCHEM Hintergrund (M1): zählt
 * Pixel, deren Kanal-Delta > tol ist, und liefert bbox + häufigste Farben.
 * Mit eingefrorenem Frame ist das exakt der Gem-Bereich (K1-Diagnose: beweist
 * zugleich, dass der Freeze hält — Hintergrund-Diff 0 px außerhalb).
 */
export function diffStats(a, b, w, h, tol = 16) {
  let count = 0;
  let box = null;
  const colors = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dr = Math.abs(a[i] - b[i]);
      const dg = Math.abs(a[i + 1] - b[i + 1]);
      const db = Math.abs(a[i + 2] - b[i + 2]);
      if (Math.max(dr, dg, db) <= tol) continue;
      count++;
      box = expand(box, x, y);
      const key = `${a[i]},${a[i + 1]},${a[i + 2]}`;
      colors.set(key, (colors.get(key) ?? 0) + 1);
    }
  }
  const top = [...colors.entries()].sort((p, q) => q[1] - p[1]).slice(0, 8)
    .map(([k, n]) => ({ rgb: k.split(",").map(Number), n }));
  return { count, box, top };
}

// ── K2: gebundenes Sparkle-Tor ──────────────────────────────────────────────

/**
 * Grenzwerte des NEUEN Tors — ebenfalls FROZEN (vor der K2-Messung fixiert,
 * unabhängig vom K1-Ergebnis gewählt: Materialeigenschaften des Rezepts).
 */
export const DETECT = Object.freeze({
  /** Kanal-Delta, ab dem ein Pixel als "durch den Gem verändert" gilt. */
  diffTol: 16,
  /** Rot-Dominanz des Gem-Körpers (crimson-Kern; Toon-Tint bleibt rot-dominant). */
  bodyRedDelta: 40,
  /** Weißlich: alle Kanäle hell (candleWhite nach Lantern-Tint ≈ (255,255,189)). */
  whiteMin: 150,
  /** Entsättigt genug, um Körper/Glut auszuschließen. */
  whiteSpread: 120,
  /** Mindest-Abstand (Zeilen) zwischen Sparkle und oberster Körperzeile = Gap. */
  gapRows: 2,
});

/**
 * Das Tor: attribuiert den 1-px-Sparkle über die GEBUNDENE Differenz.
 *
 * 1. Diff-Maske (with vs. without, identischer Frame M1) — nur der Gem ändert
 *    Pixel, Szenen-Weiß/Glints sind in beiden Frames gleich und fallen raus.
 * 2. Körper = rot-dominante Diff-Pixel; bodyTop = oberste Körperzeile.
 * 3. Sparkle = weißlicher Diff-Pixel MINDESTENS `gapRows` Zeilen über bodyTop
 *    (genau die Rezept-Geometrie: Sparkle-Texel y=5, Körper ab y=8, 32²-Zelle).
 *    Ohne Körper gibt es keinen Treffer (ein freies Weiß-Pixel ist kein Gem).
 *
 * `region` (z. B. die K1-Diff-bbox) begrenzt die Suche auf den Anker.
 */
export function detectSparkle(withRgba, withoutRgba, w, h, region = null, d = DETECT) {
  const x0 = region ? Math.max(0, Math.floor(region[0])) : 0;
  const y0 = region ? Math.max(0, Math.floor(region[1])) : 0;
  const x1 = region ? Math.min(w - 1, Math.ceil(region[2])) : w - 1;
  const y1 = region ? Math.min(h - 1, Math.ceil(region[3])) : h - 1;
  const diff = [];
  let box = null;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4;
      const dr = Math.abs(withRgba[i] - withoutRgba[i]);
      const dg = Math.abs(withRgba[i + 1] - withoutRgba[i + 1]);
      const db = Math.abs(withRgba[i + 2] - withoutRgba[i + 2]);
      if (Math.max(dr, dg, db) <= d.diffTol) continue;
      diff.push({ x, y, r: withRgba[i], g: withRgba[i + 1], b: withRgba[i + 2] });
      box = expand(box, x, y);
    }
  }
  if (diff.length === 0) return { detected: false, reason: "no-diff", diffPx: 0, box: null };
  const body = diff.filter((p) => p.r - Math.max(p.g, p.b) >= d.bodyRedDelta);
  const bodyTop = body.length ? Math.min(...body.map((p) => p.y)) : null;
  const white = diff.filter((p) => Math.min(p.r, p.g, p.b) >= d.whiteMin
    && Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b) <= d.whiteSpread);
  // Ohne Körper kein Sparkle (sonst zählt jedes Szenen-Weiß im Diff).
  const above = bodyTop == null ? [] : white.filter((p) => p.y <= bodyTop - d.gapRows);
  let whiteBox = null;
  for (const p of above) whiteBox = expand(whiteBox, p.x, p.y);
  return {
    detected: above.length > 0,
    reason: above.length > 0 ? "sparkle" : (bodyTop == null ? "no-body" : "no-sparkle"),
    diffPx: diff.length, box, bodyPx: body.length, bodyTop,
    whitePx: white.length, aboveBodyPx: above.length, sparkleBox: whiteBox,
  };
}

// ── Browser-Harness ─────────────────────────────────────────────────────────

const DIST = resolve("dist");
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-render3d-pickups-sparkle-tor");
const SHOTS = resolve("shots/abnahme");

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

/** In-Page-Helfer (installiert VOR den Spielskripten, ohne rAF anzutasten). */
const INIT_SCRIPT = () => {
  window.__tor = {
    q: [],
    hijacked: false,
    clock: 0,
    /** rAF-Loop übernehmen: alle Frames warten in q, bis step() sie ausführt. */
    hijack() {
      if (this.hijacked) return false;
      this.hijacked = true;
      this.clock = performance.now();
      window.requestAnimationFrame = (cb) => { this.q.push(cb); return this.q.length; };
      return true;
    },
    /** Führe genau EINEN Frame mit virtueller Zeit ts = clock + dtMs aus. */
    step(dtMs = 0) {
      this.clock += dtMs;
      const cbs = this.q.splice(0);
      for (const cb of cbs) cb(this.clock);
      return cbs.length;
    },
    gl() {
      for (const c of document.querySelectorAll("canvas")) {
        const gl = c.getContext("webgl2") || c.getContext("webgl");
        if (gl) return gl;
      }
      return null;
    },
    /** readPixels, top-down RGBA als base64 (M2). */
    read() {
      const gl = this.gl(); if (!gl) return null;
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const out = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      let s = "";
      for (let i = 0; i < out.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, out.subarray(i, Math.min(i + 0x8000, out.length)));
      }
      return { w, h, b64: btoa(s) };
    },
    /** Gleiche Pixel als PNG (Belege). */
    png() {
      const gl = this.gl(); if (!gl) return null;
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const cnv = document.createElement("canvas");
      cnv.width = w; cnv.height = h;
      const ctx = cnv.getContext("2d");
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      ctx.putImageData(img, 0, 0);
      return cnv.toDataURL("image/png");
    },
    /** Gem-Slot 0: Weltposition/Skala aus der Instanz-Matrix (SSOT des Renders). */
    gem() {
      const hk = window.__lf3dPickups;
      if (!hk?.mesh) return null;
      const a = hk.mesh.instanceMatrix.array;
      return {
        count: hk.mesh.count,
        visible: hk.mesh.visible,
        x: a[12], y: a[13], z: a[14],
        scaleX: Math.hypot(a[0], a[1], a[2]),
        uTime: hk.mesh.material?.uniforms?.uTime?.value ?? null,
      };
    },
    /** Gem-Inszenierung: genau EIN großer Standard-Gem auf v1-Pixel (x,y). */
    anchorGemPx(gx, gz) {
      const hk = window.__lf3dPickups;
      if (!hk?.layer) return null;
      const d = hk.layer.director;
      hk.layer.hearts.length = 0;
      if (d.gems.length === 0) d.drop(gx, gz, "large", { next: () => 0.5 });
      d.gems.length = 1;
      const g = d.gems[0];
      g.size = "large";
      g.x = gx;
      g.y = gz;
      return { x: g.x, y: g.y };
    },
  };
};

async function main() {
  const tag = arg("tag", "vorher");
  const result = {
    script: "scripts/m11-pickups-sparkle-tor.mjs",
    lane: "m11-render3d-pickups-sparkle-tor",
    tag,
    at: new Date().toISOString(),
    limits: LIMITS,
    rendererString: null,
    rendererValid: false,
    wiring: null,
    errors: [],
    samples: [],
    baseline: [],
    gates: {},
    pass: false,
  };

  if (!existsSync(`${DIST}/render3d/index.html`)) {
    console.error("FEHLER: dist/render3d/index.html fehlt — erst 'npm run build'.");
    process.exit(1);
  }
  mkdirSync(EVIDENCE, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });

  const port = 5969 + Math.floor(Math.random() * 20);
  const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/render3d/index.html`)).ok) break; } catch { /* retry */ }
    await sleep(100);
  }

  let browser = null;
  try {
    const pw = await loadPlaywright();
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const ctx = await browser.newContext({ viewport: { width: LIMITS.frameW, height: LIMITS.frameH }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) result.errors.push(`console: ${m.text()}`);
    });
    await page.addInitScript(INIT_SCRIPT);
    await page.goto(`${base}/render3d/index.html?sim=bind&post=0&probe=1`, { waitUntil: "load" });
    await page.waitForFunction(
      () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
      { timeout: 30000 },
    );
    await page.evaluate(() => window.__lf3d.setResolution(640, 360));
    await page.evaluate(() => document.getElementById("lf3d-status")?.remove());
    result.rendererString = await page.evaluate(() => window.__lf3d.rendererString);
    const r = (result.rendererString || "").toLowerCase();
    result.rendererValid = r.length > 0 && !r.includes("swiftshader") && !r.includes("llvmpipe") && r !== "unknown";
    result.wiring = await page.evaluate(() => {
      const hk = window.__lf3dPickups;
      return { defined: !!hk, meshName: hk?.mesh?.name ?? null, count: hk?.mesh?.count ?? -1 };
    });

    await page.evaluate(() => window.__lf3d.sight.setCamera("closeup"));
    await sleep(400);

    // Frame-Freeze (M1): rAF übernehmen; der nativ schon geplante Callback
    // landet in der Warteschlange und startet damit unsere Steuerung.
    await page.evaluate(() => window.__tor.hijack());
    await page.waitForFunction(() => window.__tor.q.length > 0, { timeout: 5000 });
    await page.evaluate(() => { for (let i = 0; i < 6; i++) window.__tor.step(16); });

    const palette = readPalette();
    const baseOffset = { x: -0.9, z: 0.45 };
    const heightM = 0.7975; // pickupHeightM(cell "large")

    // Sim ist eingefroren (nur step(0)): Spielerposition + uniform uTime sind
    // konstant ⇒ Blink-Phase ist eine reine Funktion des ganzzahligen Gem-
    // Pixels. Die Suche nach einem ON/OFF-Anker läuft daher in Node (0 Render-
    // Roundtrips); pxToM = px/32 ist bit-exakt (units.ts-Vertrag).
    const player = await page.evaluate(() => window.__lf3d.simSource.player());
    const uTime = await page.evaluate(() => window.__lf3dPickups.mesh.material.uniforms.uTime.value);

    /** Sucht GANZZAHLIGE Gem-Pixel, deren Blink-Phase in `win` liegt. */
    const solvePhase = (win) => {
      let best = null;
      const px0 = Math.round((player.x + baseOffset.x) * 32);
      const pz0 = Math.round((player.z + baseOffset.z) * 32);
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) {
          const gx = px0 + dx, gz = pz0 + dz;
          const ph = sparklePhase(uTime, gx / 32, gz / 32, heightM);
          if (ph < win[0] || ph > win[1]) continue;
          const cost = Math.abs(dx) + Math.abs(dz);
          if (!best || cost < best.cost) best = { gx, gz, phase: ph, cost, dx, dz };
        }
      }
      return best;
    };

    // ── Samples ────────────────────────────────────────────────────────────
    const doPair = async (anchorPx, keepIndex) => {
      // A: Gem sichtbar; B: Gem versteckt — beide mit dt=0 (M1: Hintergrund
      // bitgleich, nur der Gem-Bereich darf differieren).
      const info = await page.evaluate((a) => {
        window.__tor.anchorGemPx(a.gx, a.gz);
        window.__tor.step(0);
        return window.__tor.gem();
      }, { gx: anchorPx.gx, gz: anchorPx.gz });
      const a = await page.evaluate(() => window.__tor.read());
      const aPng = keepIndex != null ? await page.evaluate(() => window.__tor.png()) : null;
      await page.evaluate(() => { window.__lf3dPickups.mesh.visible = false; window.__tor.step(0); });
      const b = await page.evaluate(() => window.__tor.read());
      await page.evaluate(() => { window.__lf3dPickups.mesh.visible = true; window.__tor.step(0); });
      const rgbaA = Buffer.from(a.b64, "base64");
      const rgbaB = Buffer.from(b.b64, "base64");
      const gateA = colorGate(rgbaA, a.w, a.h, palette);
      const gateB = colorGate(rgbaB, b.w, b.h, palette);
      const phase = info ? sparklePhase(info.uTime, info.x, info.z, info.scaleX) : null;
      if (keepIndex != null) writeFileSync(resolve(EVIDENCE, `${tag}-frame-${keepIndex}.png`), dataUrlToBuffer(aPng));
      return { info, w: a.w, h: a.h, rgbaA, rgbaB, gateA, gateB, phase };
    };

    const record = (i, kind, solved, s) => ({
      i, kind, anchorPx: { gx: solved.gx, gz: solved.gz },
      offsetPx: { dx: solved.dx, dz: solved.dz },
      predictedPhase: round(solved.phase), measuredPhase: s.phase == null ? null : round(s.phase),
      gemInfo: s.info, bodyPx: s.gateA.body, sparklePx: s.gateA.sparkle,
      baselineBodyPx: s.gateB.body, baselineSparklePx: s.gateB.sparkle,
      attributedSparkle: s.gateA.sparkle - s.gateB.sparkle,
      diff: diffStats(s.rgbaA, s.rgbaB, s.w, s.h),
      newGate: detectSparkle(s.rgbaA, s.rgbaB, s.w, s.h),
    });

    for (let i = 0; i < LIMITS.samplesOn; i++) {
      const t = LIMITS.samplesOn === 1 ? 0 : i / (LIMITS.samplesOn - 1);
      const target = LIMITS.onWindow[0] + (LIMITS.onWindow[1] - LIMITS.onWindow[0]) * t;
      const solved = solvePhase([target - 0.02, target + 0.02]);
      if (!solved) { result.samples.push({ i, kind: "on", solved: false }); continue; }
      result.samples.push(record(i, "on", solved, await doPair(solved, i)));
    }
    for (let i = 0; i < LIMITS.samplesOff; i++) {
      const t = LIMITS.samplesOff === 1 ? 0 : i / (LIMITS.samplesOff - 1);
      const target = LIMITS.offWindow[0] + (LIMITS.offWindow[1] - LIMITS.offWindow[0]) * t;
      const solved = solvePhase([target - 0.02, target + 0.02]);
      if (!solved) { result.samples.push({ i: LIMITS.samplesOn + i, kind: "off", solved: false }); continue; }
      result.samples.push(record(LIMITS.samplesOn + i, "off", solved, await doPair(solved, `off${i}`)));
    }

    // ── K2: Baseline-FP-Trials (kein Gem, Szenenbewegung am selben Anker) ──
    // 10 Trials × 250 ms Sim-Fortschritt: die gebundene Differenz sieht dann
    // NUR Szenen-/Kamerabewegung. Ein Treffer hier wäre ein echtes False
    // Positive des Tors (Region = Anker-Fenster der ersten ON-Sample).
    const onBox = result.samples.find((s) => s.kind === "on" && s.newGate?.box)?.newGate.box;
    const region = onBox ? [onBox[0] - 12, onBox[1] - 12, onBox[2] + 12, onBox[3] + 12] : null;
    result.baselineRegion = region;
    result.baselineFp = [];
    await page.evaluate(() => { window.__lf3dPickups.mesh.visible = false; window.__tor.step(0); });
    for (let i = 0; i < 10; i++) {
      const c1 = await page.evaluate(() => window.__tor.read());
      await page.evaluate(() => { for (let k = 0; k < 15; k++) window.__tor.step(16); });
      const c2 = await page.evaluate(() => window.__tor.read());
      const r1 = Buffer.from(c1.b64, "base64");
      const r2 = Buffer.from(c2.b64, "base64");
      const det = detectSparkle(r1, r2, c1.w, c1.h, region);
      result.baselineFp.push({ i, detected: det.detected, reason: det.reason, diffPx: det.diffPx });
    }
    await page.evaluate(() => { window.__lf3dPickups.mesh.visible = true; window.__tor.step(0); });

    // ── Gates ─────────────────────────────────────────────────────────────
    const on = result.samples.filter((s) => s.kind === "on" && s.solved !== false);
    const off = result.samples.filter((s) => s.kind === "off" && s.solved !== false);
    // Altes Tor (K1): "Treffer" = Sparkle-Bucket wächst gegen die Baseline.
    const hits = on.filter((s) => s.attributedSparkle > 0).length;
    const fpBase = on.filter((s) => s.baselineSparklePx > 0).length;
    const onDetected = on.filter((s) => s.newGate?.detected === true).length;
    const offDetected = off.filter((s) => s.newGate?.detected === true).length;
    const baselineFp = result.baselineFp.filter((t) => t.detected).length;
    result.gates = {
      wiringDefined: result.wiring?.defined === true,
      meshNamed: result.wiring?.meshName === "pickups",
      rendererValid: result.rendererValid,
      zeroJsErrors: result.errors.length === 0,
      onSamples: on.length,
      onDetected,
      offSamples: off.length,
      offDetected,
      baselineFpTrial: result.baselineFp.length,
      baselineFp,
      // K1-Diagnose (alter Farbtor-Versuch)
      oldGateHits: hits,
      oldGateBaselineSparkleSamples: fpBase,
    };
    if (tag === "nachher") {
      result.pass = result.gates.wiringDefined && result.gates.meshNamed
        && result.gates.rendererValid && result.gates.zeroJsErrors
        && onDetected >= LIMITS.minDetect
        && baselineFp <= LIMITS.maxBaselineFp
        && offDetected === 0
        && on.length === LIMITS.samplesOn;
    } else {
      // K1 ist ein BELEG: Messung vollständig + iGPU + 0 Fehler.
      result.pass = result.gates.wiringDefined && result.gates.rendererValid
        && result.gates.zeroJsErrors && on.length === LIMITS.samplesOn;
    }

    const out = resolve(EVIDENCE, `probe-${tag}.json`);
    // Rohpuffer nicht ins JSON (nur Kennzahlen).
    writeFileSync(out, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({
      tag, pass: result.pass, gates: result.gates,
      renderer: result.rendererString, errors: result.errors,
      on: on.map((s) => ({
        phase: s.measuredPhase, attr: s.attributedSparkle,
        diffPx: s.diff?.count, bodyTop: s.newGate?.bodyTop,
        whiteAbove: s.newGate?.aboveBodyPx, detected: s.newGate?.detected, reason: s.newGate?.reason,
      })),
      off: off.map((s) => ({
        phase: s.measuredPhase,
        diffPx: s.diff?.count, bodyTop: s.newGate?.bodyTop,
        whiteAbove: s.newGate?.aboveBodyPx, detected: s.newGate?.detected, reason: s.newGate?.reason,
      })),
      baselineFp: result.baselineFp,
      out,
    }, null, 2));
  } finally {
    if (browser) await browser.close();
    srv.kill();
  }
  process.stdout.write("", () => process.exit(result.pass ? 0 : 1));
}

function round(v) { return v == null ? null : Math.round(v * 1000) / 1000; }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function dataUrlToBuffer(url) {
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

const isMain = process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) await main();

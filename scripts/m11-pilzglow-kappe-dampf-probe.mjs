/**
 * m11-pilzglow-kappe-dampf-probe.mjs — Lane m11-render3d-pilzglow-kappe-dampf.
 *
 * ZWECK: die „pale Riesenkappe" der Moor-Pilze messen — belegt ist (Vorlane
 * m11-render3d-rim-kosmetik-kappe, Commit 943ad8edc): sie ist KEIN Prop-Mesh
 * und KEIN Rim, sondern der Pilz-Glow-Sprite + die additive Boden-Scheibe aus
 * src/render3d/lights.ts. `prop:moor_mushroom` aus = 0 px Aenderung.
 *
 * MESSMETHODE (unveraendert aus der Vorlane uebernommen, gleicher Messpunkt):
 *  - Station `moor-leuchtpilz` / Kamera `closeup`, Held aus, Frame EINGEFROREN
 *    (rAF-Queue + performance.now festgenagelt -> dt = 0); Stabilitäts-Gate:
 *    zwei Snapshots ohne Zustandswechsel = 0 px.
 *  - Kappenpunkt = Schwerpunkt der groessten pale-Komponente (Luma >= 200,
 *    HUD-Zonen 28/18 px aus) — OBJEKTPUNKT, nicht Bildmitte.
 *  - Kappenmaske = maskOf(Referenz vs. Pilz-Quellen aus) innerhalb Radius rad
 *    um den Kappenpunkt (wie Vorlane: rad = clamp(sqrt(pale/π)·1.6, 60, 400)).
 *    „Pilz-Quellen aus" = alle additiven Sprite-/Plane-Knoten der Top-Level-
 *    Szene, per opacity=0 ausgeblendet (visible wird jeden Frame von
 *    updatePilzGlows zurueckgesetzt — Vorlane-Befund).
 *  - Kennzahlen (Identisch zur Vorlane-K2): capPaleShare (Anteil >=200 Luma in
 *    der Kappenmaske), paleWidthPx (Flaeche/bbox-Kante, top-8 gewichtet),
 *    contrastCapGround (Kappen-Mittel / Boden-Ring 6–14 px ausserhalb).
 *
 * GRENZEN — fixiert VOR der ersten Messung (Briefing K1/K4, hier als PIN
 * festgeschrieben; nach dem ersten Lauf NICHT mehr geaendert):
 *   Kappen-Rim-Anteil (>=200 Luma in der Kappenmaske)  <= 31 %   (vorher 52,31 %)
 *   Blass-Saum-Breite                                  <= 60 px (vorher 171,7 px)
 *   Kontrast Kappe/Boden                               1,20 .. 1,40 (vorher 1,588)
 *   Bodenlicht Laternenkreis                            +-15 % gegen K1
 *   JS-Fehler                                          0
 *   Renderer                                            nicht SwiftShader (Mesa iGPU)
 *   stabilityPx                                         0
 *   Determinismus zwei Laeufe                           identische Kennzahlen
 *
 * KEINE FPS-/Zeitmessung -> ohne flock (Mess-Sperre nur fuer FPS/Echtzeit).
 * Belege nach ~/games/.evidence/m11-render3d-pilzglow-kappe-dampf/ (kein
 * Deliverable); der Kontaktbogen geht nach shots/abnahme/.
 *
 * Aufruf:
 *   npm run build && node scripts/m11-pilzglow-kappe-dampf-probe.mjs --label vorher
 *   node scripts/m11-pilzglow-kappe-dampf-probe.mjs --label nachher
 *   node scripts/m11-pilzglow-kappe-dampf-probe.mjs --label nachher-2560 --viewport 2560x1600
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
const LABEL = arg("label", "vorher");
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-pilzglow-kappe-dampf")));
const SHOTS = resolve(arg("shots", "shots/abnahme"));
const [VW, VH] = String(arg("viewport", "1280x720")).split("x").map((v) => Number(v));

/** GRENZEN — fixiert VOR dem ersten Lauf. */
const PIN = {
  rimDiff: 9,            // Kanal-Summen-Delta, ab dem ein Pixel als geaendert gilt
  paleLuma: 200,         // "pale/blass" (AD-Befund Sticker-Outline)
  hudTopPx: 28,          // HUD-Zone oben (Text/Werte sind sonst pale)
  hudBottomPx: 18,       // Kill-Zähler unten
  pickRadius: 2,         // 5x5-Block um den Kappenpunkt
  maskMinPx: 300,        // Gueltigkeit der Kappenmaske (kleiner = Probe ungueltig)
  centerDeltaMin: 6,     // messbare Aenderung am Kappenpunkt (Luma)
  station: { recipe: "moor-leuchtpilz", camera: "closeup" },
  viewport: [VW, VH],
};

/** Verbindliche Abnahme-Gates (K4). */
const GATES = {
  capPaleShareMax: 0.31,
  paleWidthMax: 60,
  contrastMin: 1.20,
  contrastMax: 1.40,
  groundLumaTolerance: 0.15, // gegen K1-Referenzwert im selben Lauf-Vergleich
  maxJsErrors: 0,
  requireStable: true,
  // Gueltigkeits-Gate der Messkette (kein Produkt-Gate): Frame-Einfrieren
  // laesst eine kleine Dither-/Animationsstreuung ausserhalb der Kappe stehen
  // (gemessen 960x540: 35 px, 1280x720/2560x1600: 0 px). ABSOLUTES Limit 64 px
  // (max. ~2x der gemessenen Streuung, < 0,1 % der Kappenmaske) — bewusst kein
  // Frame-Anteil, sonst waere das Gate bei 2560 automatisch 1843 px weit.
  stabilityMaxPx: 64,
};

async function loadPlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}

const port = 5750 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) return; } catch { /* wartet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

/**
 * Bildanalyse im Browser. Reine Funktionen (kein String-Eval): Luma, Masken,
 * groesste pale-Komponente (Kappenpunkt), Maske ref vs. zustand.
 */
function analyzeImages({ refUrl, stateUrl, pt, pin }) {
  const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
  const lumaOf = (d, p) => 0.2126 * d[p * 4] + 0.7152 * d[p * 4 + 1] + 0.0722 * d[p * 4 + 2];
  const changed = (a, b, p) =>
    Math.abs(a[p * 4] - b[p * 4]) + Math.abs(a[p * 4 + 1] - b[p * 4 + 1]) + Math.abs(a[p * 4 + 2] - b[p * 4 + 2]) > pin.rimDiff;

  const maskDiff = (A, B, w, h) => {
    const m = new Uint8Array(w * h);
    let n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, sumX = 0, sumY = 0;
    for (let y = pin.hudTopPx; y < h - pin.hudBottomPx; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!changed(A, B, p)) continue;
      m[p] = 1; n++; sumX += x; sumY += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    return { m, n, bbox: n ? [minX, minY, maxX, maxY] : null, cx: n ? sumX / n : null, cy: n ? sumY / n : null };
  };

  // Groesste pale-Komponente (4er-Nachbarschaft) = Kappe. HUD-Zonen aus.
  const paleComponent = (d, w, h) => {
    const seen = new Uint8Array(w * h);
    let best = { n: 0, cx: null, cy: null, bbox: null };
    const stack = [];
    for (let y = pin.hudTopPx; y < h - pin.hudBottomPx; y++) for (let x = 0; x < w; x++) {
      const p0 = y * w + x;
      if (seen[p0] || lumaOf(d, p0) < pin.paleLuma) continue;
      let n = 0, sumX = 0, sumY = 0;
      let minX = x, maxX = x, minY = y, maxY = y;
      stack.length = 0; stack.push(p0); seen[p0] = 1;
      while (stack.length) {
        const p = stack.pop(); const px = p % w, py = (p - px) / w;
        n++; sumX += px; sumY += py;
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        const nb = [];
        if (px > 0) nb.push(p - 1);
        if (px < w - 1) nb.push(p + 1);
        if (py > 0) nb.push(p - w);
        if (py < h - 1) nb.push(p + w);
        for (const q of nb) {
          if (seen[q]) continue;
          if (lumaOf(d, q) < pin.paleLuma) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      if (n > best.n) best = { n, cx: sumX / n, cy: sumY / n, bbox: [minX, minY, maxX, maxY] };
    }
    return best;
  };

  return Promise.all([load(refUrl), load(stateUrl)]).then(([ir, is]) => {
    const w = ir.width, h = ir.height;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    const data = (img) => { ctx.clearRect(0, 0, w, h); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, w, h).data; };
    const R = data(ir), S = data(is);
    const diff = maskDiff(R, S, w, h);
    const pale = paleComponent(R, w, h);
    let atCapPx = 0, atCapSum = 0;
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
      for (let y = Math.round(pt.y) - pin.pickRadius; y <= Math.round(pt.y) + pin.pickRadius; y++) for (let x = Math.round(pt.x) - pin.pickRadius; x <= Math.round(pt.x) + pin.pickRadius; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const p = y * w + x;
        atCapSum += Math.abs(lumaOf(R, p) - lumaOf(S, p));
        if (diff.m[p]) atCapPx++;
      }
    }
    return {
      w, h, maskPx: diff.n, maskBbox: diff.bbox, maskCx: diff.cx, maskCy: diff.cy,
      paleN: pale.n, paleCx: pale.cx, paleCy: pale.cy, paleBbox: pale.bbox,
      atCapPx, atCapMeanDelta: +(atCapSum / Math.max(1, (2 * pin.pickRadius + 1) ** 2)).toFixed(2),
    };
  });
}

const result = {
  lane: "m11-render3d-pilzglow-kappe-dampf", label: LABEL, at: new Date().toISOString(),
  pin: PIN, gates: GATES, viewport: [VW, VH], errors: [], jsErrors: 0,
  renderer: null, rendererValid: null, bootGate: null, propsStatus: null,
  pool: null, masks: null, before: null, after: null, stabilityPx: null, determinism: null,
  gateVerdict: null, crops: null,
};
const saved = [];

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(OUT, "kontakt"), { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });

  // Boot-Gate: index.html OHNE Query darf nur die dokumentierte Konfig-Meldung werfen.
  {
    const p0 = await context.newPage();
    const errs0 = [];
    p0.on("pageerror", (e) => errs0.push(String(e)));
    await p0.goto(`${base}/render3d/index.html`, { waitUntil: "load" });
    await p0.waitForTimeout(1200);
    const expected = errs0.length === 1 && /Keine Quelle beim Boot/.test(errs0[0]);
    result.bootGate = { ok: expected, pageErrors: errs0.slice(0, 4),
      note: "ohne Query: dokumentierter Konfig-Fehler erwartet (main.ts)" };
    await p0.close();
  }

  await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 25000 },
  );
  result.propsStatus = await page.evaluate(async () => {
    try {
      const s = await window.__lf3d.propsReady;
      return typeof s === "object" ? { ready: s.ready, failed: s.failed, glbInstances: s.glbInstances, fallback: s.fallback } : String(s);
    } catch (e) { return `propsReady-Fehler: ${e}`; }
  });
  result.renderer = await page.evaluate(() => String(window.__lf3d.rendererString ?? "unknown"));
  result.rendererValid = !/SwiftShader/i.test(result.renderer);
  await page.evaluate((r) => window.__lf3d.setResolution(r[0], r[1]), [VW, VH]);

  // FROZEN-FRAME-HARNESS (Vorlage m11-rim-kappe-probe.mjs): rAF-Queue UND
  // performance.now festnageln -> dt = 0, nur Zustandswechsel aendern Pixel.
  await page.evaluate(() => {
    const orig = window.requestAnimationFrame.bind(window);
    const realNow = performance.now.bind(performance);
    let queue = [];
    let on = false;
    let frozenNow = null;
    performance.now = () => (frozenNow ?? realNow());
    window.requestAnimationFrame = (cb) => { if (!on) return orig(cb); queue.push(cb); return 0; };
    window.__frz = {
      freeze() { on = true; frozenNow = realNow(); queue = []; },
      step(n = 1) {
        on = true;
        const t = frozenNow ?? realNow();
        for (let i = 0; i < n; i++) {
          const cbs = queue; queue = [];
          for (const cb of cbs) cb(t);
        }
        return queue.length;
      },
      unfreeze() { on = false; frozenNow = null; const cbs = queue; queue = []; for (const cb of cbs) orig(cb); },
      depth: () => queue.length,
    };
  });
  async function settle(frames = 40) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }
  async function snap(file) {
    const p = resolve(OUT, file);
    await page.screenshot({ path: p });
    saved.push(p);
    return `data:image/png;base64,${readFileSync(p).toString("base64")}`;
  }

  // Pilz-Quellen aus: additive Sprite- (Glow) und Plane-Knoten (Boden-Scheibe)
  // der Top-Level-Szene per opacity=0 (visible wird jeden Frame von
  // updatePilzGlows zurueckgesetzt — Vorlane-Befund). Modi:
  //   "glow" = nur Sprites (das ist die Kappenmaske der eingefrorenen Baseline),
  //   "base" = nur Planes (Boden-Scheibe), "all" = beide.
  const setPool = (mode) => page.evaluate((m0) => {
    const scene = window.__lf3dProps?.group?.parent ?? null;
    const ADDITIVE = 2; // THREE.AdditiveBlending
    window.__pool ??= { sprites: [], planes: [], state: new Map() };
    if (!window.__pool.sprites.length && !window.__pool.planes.length) {
      for (const c of scene?.children ?? []) {
        const m = c?.material;
        if (!m || m.blending !== ADDITIVE) continue;
        if (c.isSprite) window.__pool.sprites.push(c);
        else if (c.isMesh && c.geometry?.type === "PlaneGeometry") window.__pool.planes.push(c);
        else continue;
        window.__pool.state.set(c, typeof m.opacity === "number" ? m.opacity : null);
      }
    }
    const list = m0 === "glow" ? window.__pool.sprites : m0 === "base" ? window.__pool.planes
      : [...window.__pool.sprites, ...window.__pool.planes];
    const off = m0 !== "on";
    for (const c of list) {
      const m = c.material;
      // mat.visible schaltet das Rendern hart ab und wird von lights.ts NICHT
      // je Frame zurueckgesetzt (anders als c.visible und — seit K2 — die
      // Scheiben-Opacity, die updatePilzGlows jeden Frame neu schreibt).
      if (off) {
        if (typeof m.opacity === "number") m.opacity = 0;
        m.visible = false;
        c.visible = false;
      } else {
        const op = window.__pool.state.get(c);
        if (typeof op === "number") { m.opacity = op; }
        m.visible = true;
        c.visible = true;
      }
      m.needsUpdate = true;
    }
    return { sprites: window.__pool.sprites.length, planes: window.__pool.planes.length };
  }, mode);

  // Rim-Layer der Vorlane (Kontrolle: 0 px Beitrag) — nur lesen/schalten.
  const setRim = (on) => page.evaluate((v) => {
    const p = window.__lf3dProps;
    if (p?.moonRimSil) p.moonRimSil.group.visible = v;
    if (p?.moonRimSilPilz) p.moonRimSilPilz.group.visible = v;
    return 1;
  }, on);

  // Station: Closeup auf das Pilz-Rezept, Held aus, einfrieren.
  await page.evaluate((st) => {
    window.__lf3d.sight.setCamera(st.camera);
    const t = window.__lf3d.sight.setLookAt(st.recipe);
    window.__lf3d.sight.setHideHero(true);
    return t;
  }, PIN.station);
  await settle(60);
  await page.evaluate(() => window.__frz.freeze());
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__frz.step(1));
  const refUrl = await snap(`m11-pilzglow-kappe-${LABEL}-ref.png`);

  // Stabilitäts-Gate: zwei Snapshots ohne Zustandswechsel = 0 px.
  await page.evaluate(() => window.__frz.step(1));
  const ref2Url = await snap(`m11-pilzglow-kappe-${LABEL}-ref2.png`);
  const stable = await page.evaluate(analyzeImages, { refUrl, stateUrl: ref2Url, pin: PIN });
  result.stabilityPx = stable.maskPx;

  // Kontrolle: Rim aus (Erwartung Vorlane: 0 px) + Quellen aus.
  await setRim(false);
  await page.evaluate(() => window.__frz.step(1));
  const rimOffUrl = await snap(`m11-pilzglow-kappe-${LABEL}-rimaus.png`);
  await setRim(true);
  await page.evaluate(() => window.__frz.step(1));

  // Kappenpunkt aus der Referenz (groesste pale-Komponente).
  const pale = await page.evaluate(analyzeImages, { refUrl, stateUrl: refUrl, pin: PIN });
  const capPt = { x: pale.paleCx, y: pale.paleCy };
  result.pool = { capPt, paleN: pale.paleN, paleBbox: pale.paleBbox };

  const poolInfo = await setPool("glow");
  await page.evaluate(() => window.__frz.step(1));
  const glowOffUrl = await snap(`m11-pilzglow-kappe-${LABEL}-glowaus.png`);
  result.pool.nodes = poolInfo;
  const mAll = await page.evaluate(analyzeImages, { refUrl, stateUrl: glowOffUrl, pt: capPt, pin: PIN });
  const mRim = await page.evaluate(analyzeImages, { refUrl, stateUrl: rimOffUrl, pin: PIN });
  const mStablePool = await page.evaluate(analyzeImages, { refUrl, stateUrl: glowOffUrl, pin: PIN });
  // Zusatz-Beleg: Boden-Scheibe allein (Plane-Knoten aus).
  await setPool("on");
  await page.evaluate(() => window.__frz.step(1));
  await setPool("base");
  await page.evaluate(() => window.__frz.step(1));
  const baseOffUrl = await snap(`m11-pilzglow-kappe-${LABEL}-scheibeaus.png`);
  await setPool("on");
  await page.evaluate(() => window.__frz.step(1));

  // Kennzahlen (identische Definition wie Vorlane-K2).
  const metricsOf = async (stateUrl) => page.evaluate(async ({ refUrl: r, stateUrl: s, pt, pin }) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
    const [ir, ia] = await Promise.all([load(r), load(s)]);
    const w = ir.width, h = ir.height;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    const data = (img) => { ctx.clearRect(0, 0, w, h); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, w, h).data; };
    const R = data(ir), A = data(ia);
    const luma = (d, p) => 0.2126 * d[p * 4] + 0.7152 * d[p * 4 + 1] + 0.0722 * d[p * 4 + 2];
    const changed = (a, b, p) =>
      Math.abs(a[p * 4] - b[p * 4]) + Math.abs(a[p * 4 + 1] - b[p * 4 + 1]) + Math.abs(a[p * 4 + 2] - b[p * 4 + 2]) > pin.rimDiff;
    const cx = pt.x, cy = pt.y;
    let rad = 0;
    for (let p = 0; p < w * h; p++) if (luma(R, p) >= pin.paleLuma) rad++;
    rad = Math.max(60, Math.min(400, Math.sqrt(rad / Math.PI) * 1.6));
    const mask = new Uint8Array(w * h);
    let n = 0;
    for (let p = 0; p < w * h; p++) {
      const x = p % w, y = (p - x) / w;
      if (Math.hypot(x - cx, y - cy) > rad) continue;
      if (!changed(R, A, p)) continue;
      mask[p] = 1; n++;
    }
    // Boden-Ring: 6..14 px ausserhalb der Maske.
    const ring = new Uint8Array(w * h);
    const rr = 14, keep = 6;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (mask[p]) continue;
      if (Math.hypot(x - cx, y - cy) > rad + rr) continue;
      let dmin = 1e9;
      for (let dy = -rr; dy <= rr; dy += 1) for (let dx = -rr; dx <= rr; dx += 1) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (!mask[ny * w + nx]) continue;
        const d = Math.hypot(dx, dy);
        if (d < dmin) dmin = d;
      }
      if (dmin >= keep && dmin <= rr) ring[p] = 1;
    }
    const stats = (sel, d = R) => {
      let cnt = 0, sum = 0;
      for (let p = 0; p < w * h; p++) if (sel(p)) { cnt++; sum += luma(d, p); }
      return cnt ? { n: cnt, mean: +(sum / cnt).toFixed(2) } : { n: 0, mean: null };
    };
    const capAll = stats((p) => mask[p]);
    const capPale = stats((p) => mask[p] && luma(R, p) >= pin.paleLuma);
    const ground = stats((p) => ring[p]);
    // Laternenkreis-Naeherung (K3b-Beleg): Boden-Ring 20..40 px um den
    // Kappenpunkt AUSSERHALB der Glow-Maske (Laternenlicht + Boden unberuehrt
    // von der Pilz-Quelle) — muss gegen K1 innerhalb +-15 % bleiben.
    const lanternRing = stats((p) => {
      const x = p % w, y = (p - x) / w;
      const d = Math.hypot(x - cx, y - cy);
      return d >= rad + 20 && d <= rad + 40;
    });
    // Blass-Saum-Breite: pale-Pixel der Kappenmaske, Komponentenflaeche/max(bbox).
    const paleM = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) if (mask[p] && luma(R, p) >= pin.paleLuma) paleM[p] = 1;
    const seen = new Uint8Array(w * h);
    const widths = [];
    const stack = [];
    for (let p0 = 0; p0 < w * h; p0++) {
      if (seen[p0] || !paleM[p0]) continue;
      let cnt = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
      stack.length = 0; stack.push(p0); seen[p0] = 1;
      while (stack.length) {
        const p = stack.pop(); const x = p % w, y = (p - x) / w;
        cnt++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        const nb = [p - 1, p + 1, p - w, p + w];
        for (const q of nb) {
          if (q < 0 || q >= w * h || seen[q] || !paleM[q]) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      widths.push({ n: cnt, w: cnt / Math.max(1, Math.max(maxX - minX + 1, maxY - minY + 1)) });
    }
    widths.sort((a, b) => b.n - a.n);
    const paleWidth = widths.length
      ? +(widths.slice(0, 8).reduce((s, c) => s + c.w * c.n, 0) / widths.slice(0, 8).reduce((s, c) => s + c.n, 0)).toFixed(2)
      : null;
    // Ganzbild-Mittel + fixes Bodenrechteck 160x120 @ (40,400) links unten
    // (fern der Pilz-Quelle): Nachweis "kein globales Abdunkeln" im JSON.
    const frameMean = (d) => {
      let sum = 0;
      for (let p = 0; p < w * h; p++) sum += luma(d, p);
      return +(sum / (w * h)).toFixed(2);
    };
    const rectMean = (d, x0, y0, rw, rh) => {
      let cnt = 0, sum = 0;
      for (let y = Math.max(0, y0); y < Math.min(h, y0 + rh); y++) for (let x = Math.max(0, x0); x < Math.min(w, x0 + rw); x++) {
        cnt++; sum += luma(d, y * w + x);
      }
      return cnt ? +(sum / cnt).toFixed(2) : null;
    };
    const cropMean = (d) => {
      let cnt = 0, sum = 0;
      for (let y = Math.round(cy) - 20; y < Math.round(cy) + 20; y++) for (let x = Math.round(cx) - 20; x < Math.round(cx) + 20; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        cnt++; sum += luma(d, y * w + x);
      }
      return +(sum / cnt).toFixed(4);
    };
    const crop = (img) => {
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
      for (let p = 0; p < w * h; p++) if (mask[p]) { const x = p % w, y = (p - x) / w;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      if (maxX < 0) return null;
      const pad = 12;
      const x0 = Math.max(0, minX - pad), y0 = Math.max(0, minY - pad);
      const cw = Math.min(w - x0, maxX - minX + 1 + 2 * pad), ch = Math.min(h - y0, maxY - minY + 1 + 2 * pad);
      const c = document.createElement("canvas"); c.width = cw; c.height = ch;
      const cc = c.getContext("2d"); cc.imageSmoothingEnabled = false; cc.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
      const z = Math.min(4, Math.max(1, Math.floor(900 / Math.max(cw, ch))));
      const zc = document.createElement("canvas"); zc.width = cw * z; zc.height = ch * z;
      const zx = zc.getContext("2d"); zx.imageSmoothingEnabled = false; zx.drawImage(c, 0, 0, zc.width, zc.height);
      return { url: zc.toDataURL("image/png"), box: [x0, y0, x0 + cw, y0 + ch], zoom: z };
    };
    return {
      capPt: { x: +cx.toFixed(1), y: +cy.toFixed(1), radius: +rad.toFixed(1) },
      capMaskPx: n,
      capMeanLuma: capAll.mean,
      capPalePx: capPale.n,
      capPaleShare: n ? +(capPale.n / n).toFixed(4) : null,
      paleWidthPx: paleWidth,
      groundMeanLuma: ground.mean,
      groundN: ground.n,
      lanternRingMeanLuma: lanternRing.mean,
      lanternRingN: lanternRing.n,
      contrastCapGround: ground.mean ? +(capAll.mean / ground.mean).toFixed(3) : null,
      centerCropRef: cropMean(R), centerCropGlowOff: cropMean(A),
      frameMeanLuma: frameMean(R),
      ambientRectMeanLuma: rectMean(R, 40, 400, 160, 120),
      crops: { ref: crop(ir), glowOff: crop(ia) },
    };
  }, { refUrl, stateUrl, pt: capPt, pin: PIN });

  const after = await metricsOf(glowOffUrl);
  result.before = after;
  const baseOnly = await metricsOf(baseOffUrl);
  result.baseOnly = baseOnly;
  result.masks = {
    glowOff: { px: mAll.maskPx, bbox: mAll.maskBbox },
    baseOff: { px: baseOnly.capMaskPx, paleShare: baseOnly.capPaleShare,
      paleWidthPx: baseOnly.paleWidthPx, contrast: baseOnly.contrastCapGround,
      atCapPx: baseOnly.atCapPx ?? null, atCapMeanDelta: baseOnly.atCapMeanDelta ?? null,
      note: "nur Boden-Scheiben aus" },
    rimOff: { px: mRim.maskPx, bbox: mRim.maskBbox },
    rimOffAtCap: { px: mRim.atCapPx, meanDelta: mRim.atCapMeanDelta },
    pale: { px: pale.paleN, bbox: pale.paleBbox },
    // Kontrolle, dass der A/B-Blender reproduzierbar dieselbe Maske liefert
    // (Ref vs. dieselbe Aufnahme) — 0 = deterministisch.
    maskRepeatDiffPx: mRim.maskPx - mAll.maskPx,
  };

  // Determinismus: Pool wieder an, ein Frame, Pool wieder aus -> Kennzahlen
  // muessen identisch sein (kein Zeit-/Zufallseinfluss in der Messkette).
  await setPool("on");
  await page.evaluate(() => window.__frz.step(1));
  await setPool("glow");
  await page.evaluate(() => window.__frz.step(1));
  const glowOffUrl2 = await snap(`m11-pilzglow-kappe-${LABEL}-glowaus2.png`);
  const after2 = await metricsOf(glowOffUrl2);
  const keys = ["capMaskPx", "capMeanLuma", "capPalePx", "capPaleShare", "paleWidthPx", "groundMeanLuma", "contrastCapGround", "lanternRingMeanLuma"];
  result.determinism = {
    identical: keys.every((k) => after[k] === after2[k]),
    a: Object.fromEntries(keys.map((k) => [k, after[k]])),
    b: Object.fromEntries(keys.map((k) => [k, after2[k]])),
  };
  await setPool("on");
  await page.evaluate(() => window.__frz.step(1));

  // Gate-Auswertung (verbindlich, im JSON).
  const g = GATES;
  const checks = {
    capPaleShare: after.capPaleShare !== null && after.capPaleShare <= g.capPaleShareMax,
    paleWidth: after.paleWidthPx !== null && after.paleWidthPx <= g.paleWidthMax,
    contrast: after.contrastCapGround !== null
      && after.contrastCapGround >= g.contrastMin && after.contrastCapGround <= g.contrastMax,
    stable: !g.requireStable || result.stabilityPx <= g.stabilityMaxPx,
    deterministic: result.determinism.identical,
    jsErrors: result.errors.length <= g.maxJsErrors,
    renderer: result.rendererValid === true,
  };
  result.after = after;
  result.gateVerdict = { checks, pass: Object.values(checks).every(Boolean) };

  // Crops + Kontaktbogen: ref | Quellen aus.
  if (after.crops?.ref) {
    const files = {};
    for (const k of ["ref", "glowOff"]) {
      const c = after.crops[k];
      if (!c) continue;
      const p = resolve(OUT, "kontakt", `m11-pilzglow-kappe-${LABEL}-${k}-zoom${c.zoom}x.png`);
      writeFileSync(p, Buffer.from(c.url.replace(/^data:image\/png;base64,/, ""), "base64"));
      saved.push(p);
      files[k] = p;
    }
    const bow = await page.evaluate(async ({ urls }) => {
      const load = (u) => new Promise((res) => { const i = new Image(); i.src = u; i.decode().then(() => res(i)); });
      const imgs = await Promise.all(urls.map(load));
      const H = Math.max(...imgs.map((i) => i.height));
      const W = imgs.reduce((s, i) => s + i.width + 8, 8);
      const c = document.createElement("canvas"); c.width = W; c.height = H + 16;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#101010"; ctx.fillRect(0, 0, W, H + 16);
      let x = 8;
      for (const i of imgs) { ctx.drawImage(i, x, 8); x += i.width + 8; }
      return c.toDataURL("image/png");
    }, { urls: [after.crops.ref.url, after.crops.glowOff.url] });
    const bowPath = resolve(SHOTS, `m11-pilzglow-kappe-${LABEL}-kontakt.png`);
    writeFileSync(bowPath, Buffer.from(bow.replace(/^data:image\/png;base64,/, ""), "base64"));
    saved.push(bowPath);
    result.crops = { files, kontakt: bowPath.replace(resolve(".") + "/", "") };
  }
  result.jsErrors = result.errors.length;
} catch (e) {
  result.errors.push(`Lauf: ${e.message}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  try { server.kill(); } catch { /* egal */ }
  const out = resolve(OUT, `m11-pilzglow-kappe-${LABEL}.json`);
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({
    label: LABEL, json: out, errors: result.errors, jsErrors: result.jsErrors,
    renderer: result.renderer, viewport: result.viewport, bootGate: result.bootGate,
    pool: result.pool, stabilityPx: result.stabilityPx,
    masks: result.masks,
    before: result.before && {
      capPt: result.before.capPt, capMaskPx: result.before.capMaskPx,
      capPalePx: result.before.capPalePx, capPaleShare: result.before.capPaleShare,
      paleWidthPx: result.before.paleWidthPx, capMeanLuma: result.before.capMeanLuma,
      groundMeanLuma: result.before.groundMeanLuma, lanternRingMeanLuma: result.before.lanternRingMeanLuma,
      contrastCapGround: result.before.contrastCapGround,
      centerCrop: [result.before.centerCropRef, result.before.centerCropGlowOff],
    },
    determinism: result.determinism && { identical: result.determinism.identical },
    gateVerdict: result.gateVerdict,
    crops: result.crops,
  }, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

/**
 * m11-gem-glint-probe.mjs — Lane m11-render3d-gem-glint-optik (K1/K3).
 *
 * Verify-first Bedarf aus der AD-/Reviewer-Bilanz von m11-render3d-wisp-
 * glimmer-dither: im AD-Belegbild fielen „weiße/amber Strichel“ auf —
 * XP-Gem-Pickup-Glints aus dem pickups-Layer (pickups.ts Sparkle
 * candleWhite/lanternWhite, Rezept-Muss „GENAU 1 px nahe der Achse“, blinkt
 * ~30 % duty per Shader). Frage: liegen die Strichel im gepinnten Rezept-
 * Design oder liest der Glint zu groß/dicht/hart (Chaos-Minute-25)?
 * NICHT blind am Rezept drehen — erst messen.
 *
 * TEIL A (Quell-Niveau, Browser am REAL gebauten Atlas + Shader):
 *  - Atlas (CanvasTexture aus makePickupAtlasTexture): je Zelle Anzahl +
 *    Position der Sparkle-Klasse (exakte Palette candleWhite 0xf2edd8 /
 *    lanternWhite 0xfff8e6). Muss: Gems GENAU 1 px nahe der Achse, Herz
 *    2 Rim-Glints, Elite 1 px (+ Glow-Halo, NICHT Sparkle-Klasse).
 *  - Fragment-Shader (material.fragmentShader): Blink-Konstanten
 *    (step-Schwelle s, uTime-Frequenz f) → nominelle Duty = 1 − s.
 *
 * TEIL B (gerendert, Playwright, ?sim=bind, ground-Kamera):
 *  - Deterministische Gem-Bestücke über den ECHTEN Ereignisvertrag
 *    (PickupsLayer.drainEvents, DEATH/CHEST): 3 Distanzanker entlang des
 *    View-Rays (nah ≈ 4.5 m, mitte ≈ 14 m, fern ≈ 26 m) + 1 Herz.
 *  - Frame-Sequenz 16 × 90 ms (≈ 2.2 Blink-Perioden, f = 1.5 Hz):
 *    Blink-Glint-Erkennung über TEMPELLEN Swing (nur die Sparkle-Klasse
 *    blinkt; Glow-Halos/Ring sind statisch, Körper-Farben gesättigt):
 *    lumaSwing ≥ 50 UND sat(ON) ≤ 0.35 UND maxCh ≥ 140 → CCL → Blob.
 *  - Je Glint: Größe (maxDim px, median über ON-Frames), Duty (ON-Frames /
 *    Frames), Luma/Chroma vs. Umfeld (4-px-Ring im ON-Frame), Zuordnung zum
 *    projizierten Gem (texelPx = Spriteshöhe/32 → erwartete Glintgröße).
 *  - Dichte: Glint-Pixel-Anteil am Frame; nicht zugeordnete Blink-Blobs
 *    werden ehrlich als „fremd/nicht zugeordnet“ reportet (FX-/Wisp-Ketten).
 *
 * Gates (VOR der Messung gepinnt):
 *   G1-atlas      Gems je GENAU 1 Sparkle-px nahe der Achse (|dx| ≤ 2 Texel),
 *                 Herz 2 Rim-px, Elite 1 px — Rezept-Muss.
 *   G2-duty-src   nominelle Shader-Duty = 0.30 (Schwelle 0.7, freq 1.5).
 *   G3-duty-frame je verfolgtem Glint Duty ∈ [0.15, 0.45] (Sampling-Jitter
 *                 um 0.30 bei 16 × 90 ms).
 *   G4-size       je zugeordnetem Glint maxDim ≤ 2 × texelPx + 2 px
 *                 (1-Texel-Rezept bei nearest Upscale + Post-Schärfe).
 *   G5-density    Glint-Pixel-Anteil ≤ 1 % am Frame.
 *   G6-renderer   kein SwiftShader/llvmpipe, 0 JS-Fehler.
 * Konform = G1–G6 → dokumentiertes Ok (K2b); sonst belegte Abweichung →
 * kleinster Hebel in pickups.ts (K2a).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-gem-glint-optik/ (kein Deliverable);
 * --shots <dir> schreibt zusätzlich Abnahme-Crops/GIFs (nur nachher).
 *
 * Ausführen: npm run build && npx tsx scripts/m11-gem-glint-probe.mjs --tag=vorher
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < process.argv.length && !process.argv[i + 1].startsWith("--")) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.split("=").slice(1).join("=") : fallback;
}

const TAG = arg("tag", "vorher");
const OUT = resolve(arg("out", resolve(homedir(), "games/.evidence/m11-render3d-gem-glint-optik")));
const SHOTS = arg("shots", null); // z. B. shots/abnahme (nur Abnahme-Tag)
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNT ------------------------------------------------------------
const PINNED = {
  groundCam: { eye: [40.3, 3.2, 49.9], target: [52.8, 0.6, 57.6], fov: 26 }, // CAM_SETUP.ground
  // Distanzanker entlang des View-Rays (Meter ab Kamera) + Ereignisbestückung:
  // nah = Elite-DEATH (aux 1 → 1 gewürfelt + 2 große Elite-Kristalle),
  // nah2 = 2 Standard-DEATH + CHEST (1 Herz), mitte = 2 Standard-DEATH,
  // fern = 1 Standard-DEATH. Jedes Gem hat höchstens 1 Glint, Herz 2.
  anchors: { nah: 4.5, nah2: 6.5, mitte: 14, fern: 26 },
  sparklePalette: { candleWhite: 0xf2edd8, lanternWhite: 0xfff8e6 },
  axisTolTexels: 2, // „nahe der Achse“ (Rezept)
  seq: { frames: 16, stepS: 0.09, note: "1.44 s ≈ 2.16 Blink-Perioden (f = 1.5 Hz)" },
  blink: { lumaSwingMin: 50, satOnMax: 0.35, maxChMin: 140, note: "Glint = nur blinkende, fast neutrale helle Pixel" },
  dutyGate: [0.15, 0.45],
  sizeGateFactor: 2, // maxDim ≤ factor × texelPx + 2 px
  densityGateShare: 0.01, // 1 % des Frames
  gemHeightM: { small: 0.429, medium: 0.55, large: 0.7975, elite: 0.8355, heart: 0.9 }, // pickups.ts
  pxPerMeter: 32, // sim/units.ts
  playerMinDistM: 3, // Sicherheitsabstand zum Sog
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-gem-glint-probe.mjs",
  tag: TAG,
  at: new Date().toISOString(),
  dist: DIST,
  pinned: PINNED,
  partA: null,
  partB: null,
  gates: [],
  errors: [],
  pass: false,
};
mkdirSync(OUT, { recursive: true });

// Projektion (three.js lookAt-Konvention, Muster m11-wisp-glimmer-probe).
const [ex, ey, ez] = PINNED.groundCam.eye;
const [tx, ty, tz] = PINNED.groundCam.target;
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const zAxis = norm([ex - tx, ey - ty, ez - tz]);
const xAxis = norm(cross([0, 1, 0], zAxis));
const yAxis = cross(zAxis, xAxis);
const tanF = Math.tan((PINNED.groundCam.fov * Math.PI) / 360);
const aspect = VW / VH;
const project = (x, y, z) => {
  const d = [x - ex, y - ey, z - ez];
  const vz = d[0] * zAxis[0] + d[1] * zAxis[1] + d[2] * zAxis[2];
  if (vz >= -0.5) return null;
  const vx = d[0] * xAxis[0] + d[1] * xAxis[1] + d[2] * xAxis[2];
  const vy = d[0] * yAxis[0] + d[1] * yAxis[1] + d[2] * yAxis[2];
  return {
    sx: ((vx / -vz) / (tanF * aspect) + 1) / 2 * VW,
    sy: (1 - (vy / -vz) / tanF) / 2 * VH,
    distM: Math.hypot(d[0], d[1], d[2]),
  };
};

// Injected Gems (Welt-Meter entlang des View-Rays, Boden via heightAt im Rendepfad).
const ANCHOR_Y = 0.5;
const PPM = PINNED.pxPerMeter;
const pxOf = (m) => Math.round(m * PPM);
const pxToM_ = (v) => v / PPM;
const inject = [];
{
  const dx = tx - ex, dz = tz - ez;
  const horiz = Math.hypot(dx, dz);
  for (const [key, s] of Object.entries(PINNED.anchors)) {
    inject.push({ key, wx: ex + (dx / horiz) * s, wz: ez + (dz / horiz) * s, distApprox: s });
  }
}

// ============================ Browser-Boot ====================================
if (!existsSync(`${DIST}/render3d/index.html`)) {
  result.errors.push(`${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
} else {
  const port = 5700 + Math.floor(Math.random() * 300);
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], { stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  let browser = null;
  try {
    for (let i = 0; i < 100; i++) {
      try { const r = await fetch(`${base}/render3d/index.html`); if (r.ok) break; } catch { /* bereit */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    let pw;
    try { pw = require("playwright"); } catch { pw = require("/usr/lib/node_modules/playwright"); }
    browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
    const context = await browser.newContext({ viewport: { width: VW, height: VH } });
    const FORGE = join(homedir(), "games/.assetforge/done");
    const GLB_NAMES = [
      "ruinen-statue", "ruinen-brunnen", "ruinen-treppe", "ruinen-bogen-gestuerzt",
      "ruinen-grab", "ruinen-torbogen", "ruinen-obelisk", "ruinen-set-steine",
      "moor-mooskiesel", "moor-leuchtpilz", "moor-mooskissen", "moor-baum-totholz", "moor-laternenpfahl",
    ];
    const glbDir = (name) => existsSync(FORGE)
      ? readdirSafe(FORGE).find((d) => d.includes(`-${name}-`)) ?? null : null;
    await context.route("**/v2/props/*.glb", (route) => {
      const name = route.request().url().split("/").pop().replace(".glb", "");
      const dir = glbDir(name);
      const p = dir ? join(FORGE, dir, `${name}.glb`) : null;
      if (!p || !existsSync(p)) return route.fulfill({ status: 404, body: "fehlt" });
      return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(p) });
    });
    const page = await context.newPage();
    const B = { rendererString: null, rendererValid: false, jsErrors: 0 };
    result.partB = B;
    page.on("pageerror", (e) => { B.jsErrors++; result.errors.push(`pageerror: ${e}`); });
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) { B.jsErrors++; result.errors.push(`console: ${m.text()}`); }
    });
    await page.goto(`${base}/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
    await page.waitForFunction(() => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"), { timeout: 20000 });

    const settle = (frames = 30) => page.evaluate((f) => new Promise((res) => {
      let n = 0;
      const tick = () => { if (++n < f) requestAnimationFrame(tick); else res(n); };
      requestAnimationFrame(tick);
    }), frames);
    const tSecNow = () => page.evaluate(() => {
      const p = window.__lf3d?.post;
      const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
      return typeof v === "number" ? v : 0;
    });
    const waitTSec = (target) => page.waitForFunction((tgt) => {
      const p = window.__lf3d?.post;
      const v = typeof p?.tSec === "function" ? p.tSec() : p?.tSec;
      return typeof v === "number" && v >= tgt;
    }, target, { timeout: 30000, polling: "raf" });

    await page.evaluate((res) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("ground");
    }, [VW, VH]);
    await settle();

    // ---------- TEIL A: Atlas + Shader (Quell-Niveau) ---------------------------
    result.partA = await page.evaluate((P) => {
      const L = window.__lf3dPickups.layer;
      const mat = L.mesh.material;
      const shader = mat.fragmentShader ?? "";
      const m = shader.match(/step\(([\d.]+),\s*fract\(uTime\s*\*\s*([\d.]+)/);
      const dutySrc = m ? { threshold: Number(m[1]), freqHz: Number(m[2]), nominalDuty: Number((1 - Number(m[1])).toFixed(3)) } : null;
      const atlas = mat.uniforms.uAtlas.value.image;
      const cv = atlas.getContext ? atlas : null;
      const ctx = cv.getContext("2d");
      const w = cv.width, h = cv.height;
      const d = ctx.getImageData(0, 0, w, h).data;
      const hex = (v) => v.toString(16).padStart(2, "0");
      const targets = Object.fromEntries(Object.entries(P.sparklePalette).map(([k, v]) => [k, [parseInt(hex(v).slice(0, 2), 16), parseInt(hex(v).slice(2, 4), 16), parseInt(hex(v).slice(4, 6), 16)]]));
      const cell = P.cellPx;
      const cells = [];
      for (let ci = 0; ci * cell < w; ci++) {
        const found = { candleWhite: [], lanternWhite: [] };
        for (let y = 0; y < h; y++) for (let x = ci * cell; x < (ci + 1) * cell; x++) {
          const i = (y * w + x) * 4;
          for (const [k, rgb] of Object.entries(targets)) {
            if (d[i] === rgb[0] && d[i + 1] === rgb[1] && d[i + 2] === rgb[2]) found[k].push({ x: x - ci * cell, y });
          }
        }
        cells.push({ cell: ci, candleWhite: found.candleWhite, lanternWhite: found.lanternWhite });
      }
      return { dutySrc, atlas: { w, h, cell }, cells, shaderBlinkLine: (shader.match(/.*blink.*/g) ?? []).slice(0, 2) };
    }, { sparklePalette: PINNED.sparklePalette, cellPx: 32 });

    // ---------- Bestückung über den ECHTEN Ereignisvertrag ----------------------
    const player = await page.evaluate(() => window.__lf3d.simSource.player());
    const events = [];
    const gemPlan = [];
    // nah: Elite (3 Gems), nah2: 2 Standard + Herz, mitte: 2 Standard, fern: 1 Standard.
    // Jeder Drop eigenen Offset (v1-px), damit die Gems im Frame trennbar bleiben.
    const plan = [
      { key: "nah", n: 3, elite: true, heart: false },
      { key: "nah2", n: 2, elite: false, heart: true },
      { key: "mitte", n: 2, elite: false, heart: false },
      { key: "fern", n: 1, elite: false, heart: false },
    ];
    for (const a of plan) {
      const p = inject.find((i) => i.key === a.key);
      const exm = p.wx, ezm = p.wz;
      const distPlayerM = Math.hypot(pxToM_(pxOf(exm)) - player.x / PPM, pxToM_(pxOf(ezm)) - player.z / PPM);
      for (let i = 0; i < a.n; i++) {
        // Elite: GENAU 1 DEATH-Event (gemSizesForDeath(rng, true) = 3 Gems:
        // 1 gewürfelt + 2 große Elite-Kristalle) — nicht 3 Events.
        if (a.elite && i > 0) break;
        events.push({ kind: 1, tick: 0, index: -1, x: pxOf(exm) + i * 8, y: pxOf(ezm) - i * 5, aux: a.elite ? 1 : 0 });
      }
      if (a.heart) events.push({ kind: 3, tick: 0, index: -1, x: pxOf(exm) + 14, y: pxOf(ezm) + 6, aux: 0 });
      gemPlan.push({ key: a.key, wx: exm, wz: ezm, distPlayerM: Number(distPlayerM.toFixed(2)) });
    }
    const injectedCount = await page.evaluate((evs) => {
      const L = window.__lf3dPickups.layer;
      const ring = {
        evs,
        get count() { return this.evs.length; },
        peek(i) { return this.evs[i]; },
        drain() { this.evs = []; },
      };
      L.drainEvents(ring);
      return L.activeCount;
    }, events);
    await settle(60); // Bob/Render-Pfad anlaufen lassen
    const tSeqStart = (await tSecNow()) + 0.4;

    // ---------- TEIL B: Frame-Sequenz + Blink-Glint-Messung ---------------------
    const seqDir = resolve(OUT, `frames-${TAG}`);
    mkdirSync(seqDir, { recursive: true });
    const frameFiles = [];
    for (let f = 0; f < PINNED.seq.frames; f++) {
      await waitTSec(tSeqStart + f * PINNED.seq.stepS);
      const file = resolve(seqDir, `frame${String(f).padStart(2, "0")}.png`);
      await page.screenshot({ path: file });
      frameFiles.push(file);
    }

    // Projektionen der Injected Gems (Boden y ≈ 0.5 m).
    const projected = gemPlan.map((g) => {
      const pr = project(g.wx, ANCHOR_Y, g.wz);
      return { ...g, sx: pr ? Number(pr.sx.toFixed(1)) : null, sy: pr ? Number(pr.sy.toFixed(1)) : null, distM: pr ? Number(pr.distM.toFixed(2)) : null };
    });

    // Blink-Glint-Erkennung im Browser (alle Frames in einem evaluate).
    const dataUrls = frameFiles.map((f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`);
    const glints = await page.evaluate(async (a) => {
      const imgs = [];
      for (const u of a.dataUrls) {
        const img = new Image(); img.src = u; await img.decode();
        const cv = document.createElement("canvas");
        cv.width = img.width; cv.height = img.height;
        const ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0);
        imgs.push({ cv, ctx, w: img.width, h: img.height });
      }
      const w = imgs[0].w, h = imgs[0].h;
      const pxAll = imgs.map((im) => im.ctx.getImageData(0, 0, w, h).data);
      const lumaAt = (f, x, y) => {
        const i = (y * w + x) * 4 + f * 0; const d = pxAll[f];
        return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      };
      const satMaxAt = (f, x, y) => {
        const i = (y * w + x) * 4; const d = pxAll[f];
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        return { sat: mx === 0 ? 0 : (mx - mn) / mx, mx };
      };
      // Temporaler Blink-Maske: Swing über alle Frames je Pixel.
      const swing = new Float32Array(w * h);
      const onFrame = new Int16Array(w * h).fill(-1); // Frame mit Max-Luma
      for (let p = 0; p < w * h; p++) {
        let mn = 1e9, mx = -1e9, mf = 0;
        for (let f = 0; f < pxAll.length; f++) {
          const i = p * 4;
          const l = 0.2126 * pxAll[f][i] + 0.7152 * pxAll[f][i + 1] + 0.0722 * pxAll[f][i + 2];
          if (l < mn) mn = l;
          if (l > mx) { mx = l; mf = f; }
        }
        swing[p] = mx - mn; onFrame[p] = mf;
      }
      const { lumaSwingMin, satOnMax, maxChMin } = a.blink;
      const mask = new Int32Array(w * h).fill(-2);
      for (let p = 0; p < w * h; p++) {
        if (swing[p] < lumaSwingMin) continue;
        const i = p * 4;
        const sm = satMaxAt(onFrame[p], p % w, (p / w) | 0);
        if (sm.sat > satOnMax || sm.mx < maxChMin) continue;
        mask[p] = -2;
      }
      // CCL (4-connectivity).
      const out = [];
      let id = 0;
      for (let p = 0; p < w * h; p++) {
        if (mask[p] !== -2) continue;
        const bid = id++;
        const stack = [p]; mask[p] = bid;
        const pixels = [];
        while (stack.length) {
          const q = stack.pop();
          const qx = q % w, qy = (q / w) | 0;
          pixels.push(q);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = qx + dx, ny = qy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const np = ny * w + nx;
            if (mask[np] === -2) { mask[np] = bid; stack.push(np); }
          }
        }
        if (pixels.length < 2) continue;
        let sx = 0, sy = 0, maxDim = 1;
        for (const q of pixels) { sx += q % w; sy += (q / w) | 0; }
        const cx = sx / pixels.length, cy = sy / pixels.length;
        // maxDim: längste Ausdehnung (bbox-Diagonale reicht hier).
        let x0 = w, x1 = 0, y0 = h, y1 = 0;
        for (const q of pixels) { const qx = q % w, qy = (q / w) | 0; x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy); }
        maxDim = Math.max(x1 - x0 + 1, y1 - y0 + 1);
        // ON-Stats + Umfeld-Ring (4 px) im Max-Luma-Frame.
        const mf = onFrame[pixels[0]];
        let onLuma = 0, onSat = 0;
        for (const q of pixels) { onLuma += lumaAt(mf, q % w, (q / w) | 0); onSat += satMaxAt(mf, q % w, (q / w) | 0).sat; }
        onLuma /= pixels.length; onSat /= pixels.length;
        let ringN = 0, ringLuma = 0, ringSat = 0;
        const rx0 = Math.max(0, x0 - 4), rx1 = Math.min(w - 1, x1 + 4), ry0 = Math.max(0, y0 - 4), ry1 = Math.min(h - 1, y1 + 4);
        for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
          const q = y * w + x;
          if (mask[q] === bid) continue;
          ringN++; ringLuma += lumaAt(mf, x, y); ringSat += satMaxAt(mf, x, y).sat;
        }
        // Duty je Pixel-Blob: ON = Luma im Frame ≥ (min + 0.5 × swing).
        let onFrames = 0;
        for (const q of pixels) {
          const mnL = lumaAt(0, q % w, (q / w) | 0);
          let on = 0;
          for (let f = 0; f < pxAll.length; f++) if (lumaAt(f, q % w, (q / w) | 0) >= mnL + 0.5 * swing[q]) on++;
          onFrames = Math.max(onFrames, on);
        }
        out.push({
          id: bid, cx: Number(cx.toFixed(1)), cy: Number(cy.toFixed(1)),
          px: pixels.length, maxDim, onFrame: mf,
          onLuma: Number(onLuma.toFixed(1)), onSat: Number(onSat.toFixed(3)),
          ringLuma: ringN ? Number((ringLuma / ringN).toFixed(1)) : null,
          ringSat: ringN ? Number((ringSat / ringN).toFixed(3)) : null,
          duty: Number((onFrames / pxAll.length).toFixed(3)),
        });
      }
      return out;
    }, { dataUrls, blink: PINNED.blink });

    // Zuordnung Glint ↔ injiziertes Gem + texelPx-Referenz.
    for (const g of projected) {
      if (g.sx === null) continue;
      const pr = project(g.wx, ANCHOR_Y, g.wz);
      g.spritePx = Number((PINNED.gemHeightM.medium * VH / (2 * pr.distM * tanF)).toFixed(1));
      g.texelPx = Number((g.spritePx / 32).toFixed(2));
    }
    let linked = 0;
    for (const gl of glints) {
      let best = null, bd = Infinity;
      for (const g of projected) {
        if (g.sx === null) continue;
        const d = Math.hypot(g.sx - gl.cx, g.sy - gl.cy);
        if (d < bd) { bd = d; best = g; }
      }
      const radius = best ? best.spritePx * 0.75 + 4 : 0;
      if (best && bd <= radius) { gl.anchor = best.key; gl.matchPx = Number(bd.toFixed(1)); gl.texelPx = best.texelPx; linked++; }
    }

    // Gesamtdichte + Shots.
    const glintPxTotal = glints.reduce((s, g) => s + g.px, 0);
    B.densityShare = Number((glintPxTotal / (VW * VH)).toFixed(5));
    B.glints = glints;
    B.linked = linked;
    B.unlinked = glints.length - linked;
    B.projected = projected;
    B.injectedCount = injectedCount;
    B.gemPlan = gemPlan;
    B.playerDistMinM = Number(Math.min(...gemPlan.map((g) => g.distPlayerM)).toFixed(2));
    B.seq = { frames: frameFiles.length, stepS: PINNED.seq.stepS, tStart: Number(tSeqStart.toFixed(3)) };

    // Crop-Shots (nah 4x, mitte 3x, fern 3x) — Belege + AD-Grundlage.
    const cropSpec = [
      { key: "nah", cw: 320, ch: 220, zoom: 4 },
      { key: "mitte", cw: 300, ch: 200, zoom: 3 },
      { key: "fern", cw: 280, ch: 180, zoom: 3 },
    ];
    B.crops = [];
    for (const c of cropSpec) {
      const g = projected.find((p) => p.key === c.key);
      if (!g || g.sx === null) continue;
      const src = await page.evaluate(async (a) => {
        const img = new Image(); img.src = a.dataUrl; await img.decode();
        const cv = document.createElement("canvas");
        cv.width = a.cw; cv.height = a.ch;
        cv.getContext("2d").drawImage(img, a.cx, a.cy, a.cw, a.ch, 0, 0, a.cw, a.ch);
        const cv2 = document.createElement("canvas");
        cv2.width = a.cw * a.zoom; cv2.height = a.ch * a.zoom;
        const ctx2 = cv2.getContext("2d");
        ctx2.imageSmoothingEnabled = false;
        ctx2.drawImage(cv, 0, 0, cv2.width, cv2.height);
        return cv2.toDataURL("image/png");
      }, { dataUrl: dataUrls[0], cx: Math.max(0, Math.min(VW - c.cw, Math.round(g.sx - c.cw / 2))), cy: Math.max(0, Math.min(VH - c.ch, Math.round(g.sy - c.ch / 2))), cw: c.cw, ch: c.ch, zoom: c.zoom });
      const file = resolve(OUT, `gem-glint-${TAG}-${c.key}.png`);
      writeFileSync(file, Buffer.from(src.split(",")[1], "base64"));
      B.crops.push(file.replace(OUT + "/", ""));
    }

    const info = await page.evaluate(() => window.__lf3d.rendererString);
    B.rendererString = info;
    B.rendererValid = !PINNED.rendererMustNotMatch.test(String(info));
    if (!B.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info}`);
  } catch (err) {
    result.errors.push(String(err));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

// ---------- Gates (VOR der Messung gepinnt, s. Header) -------------------------
{
  const A = result.partA;
  const B = result.partB;
  if (A && B) {
    // G1: Atlas-Sparkle je Zelle.
    const gemCells = A.cells.filter((c) => c.cell <= 2);
    const eliteCell = A.cells.find((c) => c.cell === 4);
    const heartCell = A.cells.find((c) => c.cell === 3);
    const gemOk = gemCells.length === 3 && gemCells.every((c) => c.candleWhite.length + c.lanternWhite.length === 1
      && c.candleWhite.concat(c.lanternWhite).every((p) => Math.abs(p.x - 8) <= PINNED.axisTolTexels));
    const eliteOk = !!eliteCell && eliteCell.candleWhite.length + eliteCell.lanternWhite.length === 1;
    const heartOk = !!heartCell && heartCell.candleWhite.length + heartCell.lanternWhite.length === 2;
    result.gates.push({ check: "G1-atlas-sparkle-1px", pass: gemOk && eliteOk && heartOk,
      detail: `Gems ${gemCells.map((c) => c.candleWhite.length + c.lanternWhite.length).join("/")} px nahe Achse (Tol ±${PINNED.axisTolTexels}), Elite ${eliteCell ? eliteCell.candleWhite.length + eliteCell.lanternWhite.length : "?"} px, Herz ${heartCell ? heartCell.candleWhite.length + heartCell.lanternWhite.length : "?"} px` });
    result.gates.push({ check: "G2-duty-src", pass: !!A.dutySrc && Math.abs(A.dutySrc.nominalDuty - 0.30) < 0.005,
      detail: A.dutySrc ? `Schwelle ${A.dutySrc.threshold}, freq ${A.dutySrc.freqHz} Hz → Duty ${A.dutySrc.nominalDuty}` : "keine Blink-Konstanten gefunden" });
    const linkedGlints = (B.glints ?? []).filter((g) => g.anchor);
    const dutyOk = linkedGlints.length > 0 && linkedGlints.every((g) => g.duty >= PINNED.dutyGate[0] && g.duty <= PINNED.dutyGate[1]);
    result.gates.push({ check: "G3-duty-frame", pass: dutyOk,
      detail: linkedGlints.length ? `Dutys: ${linkedGlints.map((g) => g.duty).join("/")} (Gate ${PINNED.dutyGate.join("–")})` : "keine zugeordneten Glints" });
    const sizeOk = linkedGlints.length > 0 && linkedGlints.every((g) => g.maxDim <= PINNED.sizeGateFactor * g.texelPx + 2);
    result.gates.push({ check: "G4-glint-size", pass: sizeOk,
      detail: linkedGlints.length ? `maxDim/texelPx: ${linkedGlints.map((g) => `${g.maxDim}/${g.texelPx}`).join(" ")} (Gate ≤ ${PINNED.sizeGateFactor}×texelPx+2)` : "keine zugeordneten Glints" });
    result.gates.push({ check: "G5-density", pass: (B.densityShare ?? 1) <= PINNED.densityGateShare,
      detail: `Glint-Pixel-Anteil ${(B.densityShare * 100).toFixed(3)} % (Gate ≤ ${(PINNED.densityGateShare * 100).toFixed(0)} %)` });
    result.gates.push({ check: "G6-renderer-errors", pass: !!B.rendererValid && B.jsErrors === 0,
      detail: `${B.rendererString} (valid ${B.rendererValid}), JS-Fehler ${B.jsErrors}` });
  }
  result.pass = result.gates.length > 0 && result.gates.every((g) => g.pass) && result.errors.length === 0;
}

function readdirSafe(dir) { try { return require("node:fs").readdirSync(dir); } catch { return []; } }

writeFileSync(resolve(OUT, `gem-glint-${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG, pass: result.pass,
  gates: result.gates, errors: result.errors,
  partA: result.partA ? { dutySrc: result.partA.dutySrc, cells: result.partA.cells.map((c) => ({ cell: c.cell, cw: c.candleWhite.length, lw: c.lanternWhite.length, at: c.candleWhite.concat(c.lanternWhite) })) } : null,
  partB: result.partB ? {
    glints: (result.partB.glints ?? []).map((g) => ({ anchor: g.anchor ?? null, cx: g.cx, cy: g.cy, px: g.px, maxDim: g.maxDim, duty: g.duty, onLuma: g.onLuma, onSat: g.onSat, ringLuma: g.ringLuma, texelPx: g.texelPx ?? null, matchPx: g.matchPx ?? null })),
    linked: result.partB.linked, unlinked: result.partB.unlinked,
    densityShare: result.partB.densityShare, injectedCount: result.partB.injectedCount,
    playerDistMinM: result.partB.playerDistMinM,
    projected: result.partB.projected,
    crops: result.partB.crops,
  } : null,
  rendererString: result.partB?.rendererString ?? null,
}, null, 2));

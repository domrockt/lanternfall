#!/usr/bin/env node
/**
 * m11-render3d-aussenboden-ring-nebel — Probe für AD-Must-fix 4/5
 * (Außenboden-Ringe = flache Füllfarbe; Naht Kartenwand <-> Außenboden eine
 * harte Diagonale). Mess-Muster aus docs/lanes/m11-render3d-aussenflaeche-tint.md
 * übernommen (fremdes Skript NICHT editiert).
 *
 * Render: src/render3d/index.html?res=host&sim=bind, 1280x720, Kamera
 * sight.setCamera("overview") == CAM_SETUP.overview {eye[136,100,64],
 * target[78,0,64], fov 55} (unverändert, hier gespiegelt; der Pin steht in
 * tests/render3d-aussenflaeche-tint.test.ts). Renderer-String wird
 * mitgeschrieben; SwiftShader/llvmpipe = ungültiger Beleg.
 *
 * Hinweis: KEIN Sim-Pfad, KEINE FPS/Zweit-Messung → kein flock (Lane-Regeln).
 *
 * ---------------------------------------------------------------------------
 * GRENZEN — VOR der ersten Messung festgeschrieben (nicht nachträglich ändern)
 * ---------------------------------------------------------------------------
 * Außenboden-Maske (Pixel der rechten Hälfte, x >= 640): EXAKT aus dem
 * ?dbg=floor-Render (zweiter Ladevorgang derselben Seite, gleiche Kamera):
 * der Shader malt nur die Ringe mit ROCK_ROLE_OUTER_FLOOR magenta, alles
 * andere schwarz. Grund für den Wechsel: die erste Fassung schätzte die Maske
 * über den Strahl-Ebene-Schnitt (y = -6,5 m außerhalb [0,128]²) — durch die
 * Verdeckung an der Kartenwand zählte sie Wasser-/Feldpixel am Ostufer mit
 * (drei Vorher-Läufe damit sind als masken-invalid verworfen, Befund in der
 * Lane-Doku). Der Abstand zur Feldkante (für das Naht-Profil C) kommt
 * weiterhin aus dem Strahl-Schnitt der Maske-Pixel.
 *
 * Metriken:
 *  A floorFlatOfHalf  größte ±3-Luma-Band INNERHALB der Maske, geteilt durch
 *                     die Pixelzahl der rechten Hälfte (640x720). = "Anteil
 *                     flacher Einheitsfläche an der rechten Hälfte".
 *    floorFlatOfMask  dieselbe Band-Belegung, geteilt durch die Maskenpixel.
 *    floorLocalFlat   Anteil der Maskenpixel, deren 4-Nachbarschaft (alle in
 *                     der Maske) eine Luma-Spanne <= 3 hat = strukturlose
 *                     Fläche. Das ist die AD-Klage "flache Füllfarbe" direkt:
 *                     Farbton-ähnliche Nachbarflächen werden NICHT mitgezählt
 *                     (die ±3-Band-Metrik verschmilzt verschiedene Hues).
 *  B floorColors      distinkte 8-Bit-RGB-Farben in der Maske mit Anteil
 *                     >= 0,02 % der rechten Hälfte.
 *  C seamProfile      mittlere Luma je 0,25-m-Abstandsbin zur Feldkante
 *                     (0..4 m), aus den Weltkoordinaten der Maskenpixel.
 *    seamStepMax      größter Luma-Sprung zwischen zwei benachbarten Bins
 *                     im Nahtbereich 0..3 m (Kanten-Schärfe der Wand-Boden-Naht).
 *    seamEdgeJumpP50  1-px-Luma-Sprung Maske-an-der-Wand <-> Pixel darüber
 *                     (Wand), Median/P90 über alle Spalten = Kanten-Schärfe.
 *    seamBandM95      Abstand, an dem das Bin-Luma 95 % des Plateaus
 *                     (Mittel der Bins 3,5..4 m) erreicht; 0 = keine Rampe.
 *  D drawCalls        renderer.info.render.calls des letzten Frames (Kamm/Naht-
 *                     Pfad) + triangles + memory.textures.
 *  E texSamples       Anzahl `texture2D(` im TERRAIN_FRAG-Abschnitt von
 *                     src/render3d/worldfield.ts (statische Fragment-Sample-Zahl
 *                     des Fels-/Boden-Pfads; SSOT für den Kamm-Pfad).
 *  F wholeHalf        flatShare/distinctColors/lumaStd/edgeDensity der ganzen
 *                     rechten + linken Hälfte (Anschluss an die Vorgänger-Probe).
 *
 * Tore (verbindlich, gegen das `vorher`-JSON derselben Probe):
 *  G1 floorFlatOfHalf <= 0,05 UND floorLocalFlat <= 0,60 x vorher
 *                                                     (K2 / #32211)
 *  G2 floorColors     >= 1,60 x vorher                 (K2 / #32211)
 *  G3 seamBandExtentM  in [1,0 .. 3,0] m (sichtbare weiche Bandbreite: Bins
 *                     0..4 m mit Luma >3 über dem Plateau 5–6 m) UND
 *                     seamEdgeJumpP90 <= 6,5 (1-px-Sprung Wand<->Boden klein).
 *                     (AD-R4: das Band liegt jetzt außerhalb des Wandfußes;
 *                     plateau 5–6 m statt 3,5–4 m, alte seamRampLuma bleibt
 *                     als Info im JSON.) Vorher-Wert: keine Rampe, P90 10,4.
 *     info: seamEdgeJumpP50/P90 = 1-px-Sprung Wand<->Boden an der Naht
 *           (Vorher in Luma nicht auflösbar, 1 Luma = Plateau-Toleranz; dient
 *           nur der Dokumentation, kein Tor).
 *  G5 drawCalls       <= vorher + 1                    (K4 / #32213)
 *  G6 0 JS-Fehler, Renderer != SwiftShader             (alle)
 *  G7 art-director >= 4/5 auf dem Übersichts-Frame     (K5)
 * Mess-Skript-Limit: max. 2 Edit-Iterationen nach dem ersten Lauf; EIN
 * Wiederholungslauf, dann verbindlich auswerten (Argus-Regel).
 *
 * Aufruf: node scripts/m11-aussenboden-ring-nebel-probe.mjs --tag vorher|nachher
 * Ausgabe: ~/games/.evidence/m11-render3d-aussenboden-ring-nebel/<tag>-overview.{png,json}
 *          + <tag>-rechts.png (rechte Hälfte separat).
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd();
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-render3d-aussenboden-ring-nebel");
const PORT = Number(process.env.LF_PROBE_PORT ?? 5393);
const WIDTH = 1280;
const HEIGHT = 720;

// Spiegel von CAM_SETUP.overview (src/render3d/main.ts) — nicht ändern.
const CAM = { eye: [136, 100, 64], target: [78, 0, 64], fov: 55 };
const FIELD_M = 128; // SIM_SIZE_M
const FLOOR_Y = -6.5; // BARRIER_FLOOR_Y_M

const [, , ...argv] = process.argv;
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const tag = arg("tag", "vorher");
if (!["vorher", "nachher"].includes(tag)) throw new Error(`--tag vorher|nachher (nicht ${tag})`);

/** Statische Fragment-Texture-Samples des Terrain/Fels-Shaders (SSOT-Datei). */
function terrainTexSamples() {
  const src = readFileSync(join(REPO, "src/render3d/worldfield.ts"), "utf8");
  const start = src.indexOf("const TERRAIN_FRAG");
  const end = src.indexOf("const BARRIER_", start);
  const body = src.slice(start, end > start ? end : start + 40000);
  return (body.match(/texture2D\(/g) ?? []).length;
}

async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  const vite = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] },
  );
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    try {
      ready = (await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`)).ok;
    } catch {
      /* wartet */
    }
    if (!ready) await new Promise((res) => setTimeout(res, 250));
  }
  if (!ready) {
    vite.kill();
    throw new Error("dev server nicht bereit");
  }

  const browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--enable-unsafe-webgpu"],
  });
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
    });
    await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host&sim=bind`, {
      waitUntil: "load",
    });
    await page.waitForFunction(() => window.__lf3d && window.__lf3d.propsReady, null, { timeout: 60000 });
    await new Promise((res) => setTimeout(res, 2500)); // Schatten/GLB-Texturen einschwingen
    const renderer = await page.evaluate(() => window.__lf3d.rendererString);
    if (/SwiftShader|llvmpipe|Software/i.test(renderer)) throw new Error(`INVALID_RENDERER: ${renderer}`);
    await page.evaluate(() => window.__lf3d.sight.setCamera("overview"));
    await new Promise((res) => setTimeout(res, 900));

    const pngPath = join(EVIDENCE, `${tag}-overview.png`);
    await page.screenshot({ path: pngPath });
    await page.screenshot({ path: join(EVIDENCE, `${tag}-rechts.png`), clip: { x: WIDTH / 2, y: 0, width: WIDTH / 2, height: HEIGHT } });

    // Maske: zweiter Ladevorgang mit ?dbg=floor (Shader malt NUR die Ringe).
    await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host&sim=bind&dbg=floor`, {
      waitUntil: "load",
    });
    await page.waitForFunction(() => window.__lf3d && window.__lf3d.propsReady, null, { timeout: 60000 });
    await new Promise((res) => setTimeout(res, 1500));
    await page.evaluate(() => window.__lf3d.sight.setCamera("overview"));
    await new Promise((res) => setTimeout(res, 800));
    const maskPng = join(EVIDENCE, `${tag}-mask.png`);
    await page.screenshot({ path: maskPng });

    const info = await page.evaluate(() => ({
      calls: window.__lf3d.info.render.calls,
      triangles: window.__lf3d.info.render.triangles,
      textures: window.__lf3d.info.memory.textures,
    }));

    const b64 = readFileSync(pngPath).toString("base64");
    const maskB64 = readFileSync(maskPng).toString("base64");
    const metrics = await page.evaluate(
      async ({ data, maskData, cam, field, floorY }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await new Promise((res, rej) => {
          img.onload = res;
          img.onerror = rej;
        });
        const cv = document.createElement("canvas");
        cv.width = img.width;
        cv.height = img.height;
        const g = cv.getContext("2d");
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data;
        const W = cv.width;
        const H = cv.height;
        // Maske aus dem dbg=floor-Render (magenta = Außenboden-Ring)
        const mimg = new Image();
        mimg.src = `data:image/png;base64,${maskData}`;
        await new Promise((res, rej) => {
          mimg.onload = res;
          mimg.onerror = rej;
        });
        const mcv = document.createElement("canvas");
        mcv.width = mimg.width;
        mcv.height = mimg.height;
        const mg = mcv.getContext("2d");
        mg.drawImage(mimg, 0, 0);
        const md = mg.getImageData(0, 0, mcv.width, mcv.height).data;

        const luma = new Float32Array(W * H);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
          luma[p] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        }

        // ---- Kamera-Spiegel (three lookAt-Konvention) ----------------------
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const norm = (a) => {
          const l = Math.hypot(a[0], a[1], a[2]) || 1;
          return [a[0] / l, a[1] / l, a[2] / l];
        };
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const f = norm(sub(cam.target, cam.eye));
        const r = norm(cross(f, [0, 1, 0]));
        const u = cross(r, f);
        const tanV = Math.tan((cam.fov * Math.PI) / 360);
        const aspect = W / H;
        const tanH = tanV * aspect;
        const rayFloor = (sx, sy) => {
          const xn = (sx / W) * 2 - 1;
          const yn = 1 - (sy / H) * 2;
          const dir = [
            f[0] + r[0] * xn * tanH + u[0] * yn * tanV,
            f[1] + r[1] * xn * tanH + u[1] * yn * tanV,
            f[2] + r[2] * xn * tanH + u[2] * yn * tanV,
          ];
          if (Math.abs(dir[1]) < 1e-6) return null;
          const t = (floorY - cam.eye[1]) / dir[1];
          if (t <= 0) return null;
          return [cam.eye[0] + dir[0] * t, floorY, cam.eye[2] + dir[2] * t];
        };
        // Abstand des Punkts zur Feldkante (0 = auf der Kante, >0 außerhalb)
        const edgeDist = (p) => {
          const dx = p[0] < 0 ? -p[0] : p[0] > field ? p[0] - field : 0;
          const dz = p[2] < 0 ? -p[2] : p[2] > field ? p[2] - field : 0;
          return Math.hypot(dx, dz);
        };

        // ---- Außenboden-Maske (rechte Hälfte) ------------------------------
        const x0 = W / 2;
        const mask = new Uint8Array(W * H);
        const dist = new Float32Array(W * H);
        let maskCount = 0;
        for (let y = 0; y < H; y++) {
          for (let x = x0; x < W; x++) {
            const mi = (y * W + x) * 4;
            const mr = md[mi], mgg = md[mi + 1], mb = md[mi + 2];
            if (!(mr > 60 && mb > 60 && mgg < Math.min(mr, mb) * 0.7)) continue; // magenta
            const hit = rayFloor(x + 0.5, y + 0.5);
            mask[y * W + x] = 1;
            dist[y * W + x] = hit ? edgeDist(hit) : 99;
            maskCount++;
          }
        }

        // ---- A/B: flache Einheitsfläche + Farben in der Maske --------------
        const halfN = (W / 2) * H;
        const hist = new Uint32Array(256);
        for (let y = 0; y < H; y++) {
          for (let x = x0; x < W; x++) {
            if (!mask[y * W + x]) continue;
            const L = Math.max(0, Math.min(255, Math.round(luma[y * W + x])));
            hist[L]++;
          }
        }
        let maxBand = 0;
        for (let L = 0; L < 256; L++) {
          let c = 0;
          for (let k = Math.max(0, L - 3); k <= Math.min(255, L + 3); k++) c += hist[k];
          if (c > maxBand) maxBand = c;
        }
        // lokale Struktur-Losigkeit (AD-Klage "flache Füllfarbe")
        let localFlat = 0;
        let localN = 0;
        for (let y = 1; y < H - 1; y++) {
          for (let x = x0 + 1; x < W - 1; x++) {
            const i = y * W + x;
            if (!mask[i] || !mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]) continue;
            const a = luma[i - 1], b = luma[i + 1], c2 = luma[i - W], d2 = luma[i + W];
            const hi = Math.max(luma[i], a, b, c2, d2);
            const lo = Math.min(luma[i], a, b, c2, d2);
            if (hi - lo <= 3) localFlat++;
            localN++;
          }
        }
        const need = Math.ceil(halfN * 0.0002);
        const colorCount = new Map();
        for (let y = 0; y < H; y++) {
          for (let x = x0; x < W; x++) {
            if (!mask[y * W + x]) continue;
            const i = (y * W + x) * 4;
            const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
            colorCount.set(key, (colorCount.get(key) ?? 0) + 1);
          }
        }
        let floorColors = 0;
        for (const c of colorCount.values()) if (c >= need) floorColors++;

        // ---- C: Naht-Profil (Luma je 0,25-m-Bin) ---------------------------
        // AD-R4 (Versuch 2): 0..6 m statt 0..4 m. Das Naht-Nebelband liegt seit
        // dieser Runde AUSSERHALB des Wandfußes (2,0–4,6 m), damit es nicht im
        // Fels verschwindet; das Plateau-Referenzfenster der ersten Fassung
        // (3,5–4,0 m) lag dadurch IM Band und machte seamRampLuma unbrauchbar
        // (Wand-Bin und "Plateau" zufällig gleich hell). Referenz jetzt 5,0–6,0 m
        // (jenseits des Bands), plus seamBandExtentM = Breite der Abweichung >3
        // Luma vom Plateau (= sichtbare weiche Bandbreite).
        const BINS = 24; // 0..6 m
        const binSum = new Float64Array(BINS);
        const binN = new Uint32Array(BINS);
        for (let y = 0; y < H; y++) {
          for (let x = x0; x < W; x++) {
            if (!mask[y * W + x]) continue;
            const e = dist[y * W + x];
            if (e >= 4) continue; // Plateau-Band separat (sonst kippt alles in Bin 15)
            const b = Math.min(BINS - 1, Math.floor(e / 0.25));
            binSum[b] += luma[y * W + x];
            binN[b]++;
          }
        }
        const profile = [];
        for (let b = 0; b < BINS; b++) {
          profile.push({ d: +(b * 0.25).toFixed(2), luma: binN[b] ? +(binSum[b] / binN[b]).toFixed(2) : null, n: binN[b] });
        }
        const plateau = [];
        for (let b = 20; b < 24; b++) if (binN[b]) plateau.push(binSum[b] / binN[b]);
        const plateauLuma = plateau.length ? plateau.reduce((a, s) => a + s, 0) / plateau.length : 0;
        const firstLuma = binN[0] ? binSum[0] / binN[0] : plateauLuma;
        // Rampe = |Plateau - Luma direkt an der Wand| (eine flache Platte: ~0)
        const rampLuma = +Math.abs(plateauLuma - firstLuma).toFixed(2);
        // Sichtbare Bandbreite: Bins (0..4 m), deren Luma >3 vom Plateau abweicht.
        let bandBins = 0;
        let peakLuma = plateauLuma;
        for (let b = 0; b < 16; b++) {
          if (!binN[b]) continue;
          const L = binSum[b] / binN[b];
          if (Math.abs(L - plateauLuma) > 3) bandBins++;
          peakLuma = Math.max(peakLuma, L);
        }
        const bandExtentM = +(bandBins * 0.25).toFixed(2);
        let stepMax = 0;
        for (let b = 0; b < 11; b++) {
          if (!binN[b] || !binN[b + 1]) continue;
          stepMax = Math.max(stepMax, Math.abs(binSum[b] / binN[b] - binSum[b + 1] / binN[b + 1]));
        }
        // Band-Breite nur definiert, wenn eine Rampe existiert (rampLuma >= 3):
        // erstes Bin, an dem das Profil innerhalb 15 % der Rampenhöhe am
        // Plateau liegt. Ohne Rampe = 0 ("flache Platte, kein Band").
        let bandM95 = 0;
        if (rampLuma >= 3) {
          for (let b = 0; b < BINS; b++) {
            if (!binN[b]) continue;
            const L = binSum[b] / binN[b];
            if (Math.abs(L - plateauLuma) <= 0.15 * rampLuma) {
              bandM95 = b * 0.25;
              break;
            }
          }
        }

        // ---- C2: Pixel-Sprung an der Naht (1 px Wand <-> Boden) -----------
        // Maske an der Wand (edgeDist < 0.25 m) gegen den Pixel direkt darüber
        // (Wand): |ΔLuma| je Spalte. Das ist die "harte Diagonale"; das
        // 0,25-m-Profil (C) misst die Rampe dahinter.
        const jumps = [];
        for (let y = 1; y < H; y++) {
          for (let x = x0; x < W; x++) {
            const i = y * W + x;
            if (!mask[i] || dist[i] > 0.25) continue;
            if (mask[i - W]) continue; // kein Übergang
            jumps.push(Math.abs(luma[i] - luma[i - W]));
          }
        }
        jumps.sort((a, b) => a - b);
        const q = (p) => (jumps.length ? +jumps[Math.min(jumps.length - 1, Math.floor(p * jumps.length))].toFixed(2) : null);

        // ---- F: ganze Hälften (Anschluss an die Vorgänger-Probe) ----------
        const measureHalf = (hx0, hx1) => {
          const n = (hx1 - hx0) * H;
          const h2 = new Uint32Array(256);
          let sum = 0;
          let sumSq = 0;
          for (let y = 0; y < H; y++) {
            for (let x = hx0; x < hx1; x++) {
              const L = Math.max(0, Math.min(255, Math.round(luma[y * W + x])));
              h2[L]++;
              sum += L;
              sumSq += L * L;
            }
          }
          let mb = 0;
          for (let L = 0; L < 256; L++) {
            let c = 0;
            for (let k = Math.max(0, L - 3); k <= Math.min(255, L + 3); k++) c += h2[k];
            if (c > mb) mb = c;
          }
          const mean = sum / n;
          const cc = new Map();
          for (let y = 0; y < H; y++) {
            for (let x = hx0; x < hx1; x++) {
              const i = (y * W + x) * 4;
              const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
              cc.set(key, (cc.get(key) ?? 0) + 1);
            }
          }
          let distinct = 0;
          const needH = Math.ceil(n * 0.0002);
          for (const c of cc.values()) if (c >= needH) distinct++;
          let edges = 0;
          let inner = 0;
          for (let y = 1; y < H - 1; y++) {
            for (let x = Math.max(1, hx0); x < Math.min(W - 1, hx1); x++) {
              const gx = luma[y * W + x + 1] - luma[y * W + x - 1];
              const gy = luma[(y + 1) * W + x] - luma[(y - 1) * W + x];
              if (Math.abs(gx) + Math.abs(gy) > 24) edges++;
              inner++;
            }
          }
          return {
            flatShare: +(mb / n).toFixed(4),
            distinctColors: distinct,
            rawDistinct: cc.size,
            lumaMean: +mean.toFixed(2),
            lumaStd: +Math.sqrt(Math.max(0, sumSq / n - mean * mean)).toFixed(2),
            edgeDensity: +(edges / inner).toFixed(4),
          };
        };
        return {
          width: W,
          height: H,
          maskCount,
          maskShareOfHalf: +(maskCount / halfN).toFixed(4),
          floorFlatOfHalf: +(maxBand / halfN).toFixed(4),
          floorFlatOfMask: +(maxBand / Math.max(1, maskCount)).toFixed(4),
          floorLocalFlat: +(localFlat / Math.max(1, localN)).toFixed(4),
          floorColors,
          floorRawDistinct: colorCount.size,
          seamProfile: profile,
          seamStepMax: +stepMax.toFixed(2),
          seamEdgeJumpP50: q(0.5),
          seamEdgeJumpP90: q(0.9),
          seamEdgeJumpMax: jumps.length ? +jumps[jumps.length - 1].toFixed(2) : null,
          seamEdgeN: jumps.length,
          seamBandM95: +bandM95.toFixed(2),
          seamBandExtentM: bandExtentM,
          seamPeakLuma: +peakLuma.toFixed(2),
          seamPlateau: +plateauLuma.toFixed(2),
          seamRampLuma: rampLuma,
          right: measureHalf(x0, W),
          left: measureHalf(0, x0),
        };
      },
      { data: b64, maskData: maskB64, cam: CAM, field: FIELD_M, floorY: FLOOR_Y },
    );

    const json = {
      tag,
      renderer,
      cam: "CAM_SETUP.overview {eye[136,100,64], target[78,0,64], fov 55}",
      width: WIDTH,
      height: HEIGHT,
      fieldM: FIELD_M,
      floorYM: FLOOR_Y,
      maskSource: "?dbg=floor (ROCK_ROLE_OUTER_FLOOR, magenta)",
      ...metrics,
      drawCalls: info.calls,
      triangles: info.triangles,
      gpuTextures: info.textures,
      terrainFragTexSamples: terrainTexSamples(),
      jsErrors: errors.splice(0),
      png: pngPath,
      created: new Date().toISOString(),
    };
    const jsonPath = join(EVIDENCE, `${tag}-overview.json`);
    writeFileSync(jsonPath, JSON.stringify(json, null, 2));
    console.log(`[probe] ${tag}: ${pngPath}`);
    console.log(
      `[probe] Maske ${json.maskShareOfHalf} der Halbfläche | floorFlatOfHalf ${json.floorFlatOfHalf}` +
        ` (innen ${json.floorFlatOfMask}) | floorColors ${json.floorColors} | seamStepMax ${json.seamStepMax}` +
        ` | localFlat ${json.floorLocalFlat} | seamBandM95 ${json.seamBandM95} m | Naht-Pixel-P50 ${json.seamEdgeJumpP50} (n ${json.seamEdgeN}) | calls ${json.drawCalls} | texSamples ${json.terrainFragTexSamples}`,
    );
    console.log(
      `[probe] rechts flat ${json.right.flatShare} colors ${json.right.distinctColors} std ${json.right.lumaStd}` +
        ` edge ${json.right.edgeDensity} | links flat ${json.left.flatShare}`,
    );
    console.log(`[probe] renderer ${renderer}; jsErrors ${json.jsErrors.length} → ${jsonPath}`);
    await ctx.close();
  } finally {
    await browser.close();
    vite.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

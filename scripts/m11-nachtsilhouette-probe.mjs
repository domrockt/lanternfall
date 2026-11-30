/**
 * m11-nachtsilhouette-probe.mjs — Lane m11-render3d-nachtsilhouette-lesbar
 * (K1 Vorher / K4 Nachher). EINE Mess-Methode für beide Messungen.
 *
 * Befund (AD-Recheck m11-render3d-wisp-nah-ruinen-recheck K3): Feind-Nacht-
 * silhouetten sind fast rein schwarz (Fund am Brunnenrand; Sim-Gegner, kein
 * Wisp-Defekt) — Lesbarkeit als Billboard-/Atlas-Fix.
 *
 * Methode (A/B im selben Lauf, je Stand):
 *   Shot A ("on"):  normaler Frame — Feind-Billboards sichtbar.
 *   Shot B ("off"): mesh.visible = shadows.visible = false NUR am
 *                   BillboardLayer (__lf3dBillboards) → Differenzmaske =
 *                   exakt Feind-Silhouette (+Kontaktschatten).
 *   Je Feind-Instanz (deterministischer Seed, Mock-Entry ?res=host&mock=1):
 *   Projektion des Körper-Mittelpunkts (Fuß + halbe Höhe) → Flood-Fill über
 *   die Differenzmaske ab dem Mittelpunkt = exakte Silhouetten-Komponente
 *   (ganzer Sprite, inkl. Kontur-Pixel = Masken-Pixel mit Nicht-Masken-
 *   Nachbarn); Umgebung = BBox-Ring (12 px, alle Masken-Pixel ausgenommen).
 *     Luma   = (0.2126 R + 0.7152 G + 0.0722 B)/255 (sRGB, wie Shader-Pin)
 *     Chroma = (max(R,G,B) − min(R,G,B))/255
 *     dLuma    = |meanLuma(Silhouette) − meanLuma(Ring)|   (Koerper-Differenz)
 *     dLumaEdge= |P90-Luma(Kontur-Pixel) − meanLuma(Ring)| (Kontur-Differenz;
 *                ein Nacht-Rim hebt die Kanten-Pixel → P90 der Kontur)
 *     dChroma  = |meanChroma(Silhouette) − meanChroma(Ring)|
 *     dSep     = max(dLuma, dChroma, dLumaEdge)            (Abhebung in Luma
 *                ODER Chroma ODER Kontur — ZIELMETRIK Lesbarkeit)
 *   Berücksichtigt werden nur MONDLIT-Gegner (Distanz zum Stand/Laterne
 *   ≥ MIN_LANTERN_DIST_M — im Laternenkreis ist das Band der Licht-Lane,
 *   dort gibt es keinen Silhouetten-Defekt) mit Maske ≥ MIN_MASK_PX.
 *
 * Stände (3, gepinnt, aus dem deterministischen ruinAnchors-Hook):
 *   brunnenrand (ruin_well — Fundort des AD), statue (ruin_statue),
 *   treppe (ruin_stairs). Spiel-Kamera "game" am Stand (setPose).
 *
 * Modi:
 *   node scripts/m11-nachtsilhouette-probe.mjs [--label vorher|nachher]
 *        [--min-dluma 0] [--min-luma 0] [--shots dir]
 *   --min-dluma/--min-luma > 0 aktivieren die Abnahme-Gates (K4); K1 läuft
 *   ohne Gates (reine Ist-Messung).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-nachtsilhouette-lesbar/ (kein Deliverable);
 * Abnahme-Bilder (--shots) zusätzlich nach shots/abnahme/.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const LABEL = arg("label", "vorher");
const MIN_DLUMA = Number(arg("min-dluma", "0"));
const MIN_LUMA = Number(arg("min-luma", "0"));
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-nachtsilhouette-lesbar")));
const SHOTS = arg("shots", null);
const DIST = resolve(arg("dist", "dist"));
const VW = 1280;
const VH = 720;

// ---------- GEPINNTE Definitionen (s. Header) --------------------------------
const PINNED = {
  stands: [
    { name: "brunnenrand", anchorType: "ruin_well" },
    { name: "statue", anchorType: "ruin_statue" },
    { name: "treppe", anchorType: "ruin_stairs" },
  ],
  maskCapPx: 6000, // Flood-Fill-Cap je Komponente (Kluster-Merge begrenzen)
  bgRingPx: 12, // BBox-Ring (Umgebungshintergrund) um die Komponente
  minMaskPx: 20, // Silhouette braucht ≥ 20 Masken-Pixel (sonst verdeckt/zu klein)
  minLanternDistM: 3.5, // nur mondlichte Gegner (außerhalb Laternenband 2,45 m + Puffer)
  maxLanternDistM: 22, // Sichtband der Spiel-Kamera (dist 25, fov 25)
  maxDistStandM: 20, // projizierte Gegner weiter als 20 m skippen (winzige Masken)
  settleFrames: 90,
  abSettleFrames: 5,
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-nachtsilhouette-probe.mjs",
  label: LABEL,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&mock=1 (Seed fix, deterministisch)",
  pinned: PINNED,
  gates: { minDluma: MIN_DLUMA, minLuma: MIN_LUMA },
  shots: {},
  stands: [],
  errors: [],
  rendererString: null,
  rendererValid: false,
  pass: false,
  gateResults: null,
};

if (!existsSync(`${DIST}/render3d/index.html`)) {
  console.error(`FEHLER: ${DIST}/render3d/index.html fehlt — erst 'npm run build' ausführen.`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require("/usr/lib/node_modules/playwright");
  }
}

const port = 5700 + Math.floor(Math.random() * 300);
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", DIST], {
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${base}/render3d/index.html`);
      if (r.ok) return;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("statischer Server nicht bereit");
}

let browser = null;
try {
  mkdirSync(OUT, { recursive: true });
  await waitReady();
  const pw = await loadPlaywright();
  browser = await pw.chromium.launch({ args: ["--use-angle=gles-egl"] });
  const context = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await context.newPage();
  page.on("pageerror", (e) => result.errors.push(`pageerror: ${e}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/Failed to load resource|Atlas|Sheet|fehlt|nicht ladbar|THREE\.WebGLRenderer/.test(m.text())) return;
    result.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}/render3d/index.html?res=host&mock=1`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  // Lichter-Bind (lazy) + Warmup abwarten.
  await page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), 240);

  // Stände aus dem deterministischen ruinAnchors-Hook auflösen.
  const anchors = await page.evaluate(() => {
    const layer = window.__lf3dDetails;
    if (!layer || !layer.ruinAnchors) return [];
    return layer.ruinAnchors.map((an) => ({ typeId: an.typeId, x: an.x, y: an.y }));
  });
  if (anchors.length === 0) result.errors.push("ruinAnchors-Hook fehlt — dist alt? Erst 'npm run build'.");

  async function settle(frames) {
    await page.evaluate((f) => new Promise((res) => {
      let n = 0;
      function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
      requestAnimationFrame(tick);
    }), frames);
  }

  async function shot(dir, file) {
    const p = resolve(dir, file);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: p });
    return p;
  }
  const abnahmePaths = SHOTS ? [SHOTS] : [];

  // ---------- EIN Stand nach dem anderen -------------------------------------
  for (const stand of PINNED.stands) {
    const an = anchors.find((a) => a.typeId === stand.anchorType);
    if (!an) {
      result.stands.push({ stand: stand.name, anchorType: stand.anchorType, error: "Anker nicht gefunden" });
      continue;
    }
    await page.evaluate(({ res, x, z }) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(x, z);
    }, { res: [VW, VH], x: an.x, z: an.y });
    await settle(PINNED.settleFrames);

    // Instanz-Snapshot (Stand-Moment; Kamera/A/B identisch → Maske = Feind).
    const inst = await page.evaluate(() => {
      const T = window.__lf3dBillboardAtlasDebug.THREE;
      const bb = window.__lf3dBillboards;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      const m4 = new T.Matrix4(); const a = new T.Vector3();
      const q = new T.Quaternion(); const s = new T.Vector3();
      const v = new T.Vector3();
      const out = [];
      for (let i = 0; i < bb.mesh.count; i++) {
        bb.mesh.getMatrixAt(i, m4);
        m4.decompose(a, q, s);
        v.set(a.x, a.y + s.y * 0.5, a.z).project(cam);
        if (v.z > 1 || v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) continue;
        out.push({
          x: +a.x.toFixed(2), y: +a.y.toFixed(2), z: +a.z.toFixed(2), h: +s.y.toFixed(2),
          px: Math.round((v.x * 0.5 + 0.5) * 1279),
          py: Math.round((1 - (v.y * 0.5 + 0.5)) * 719),
        });
      }
      return out;
    });

    const fA = await shot(OUT, `nachtsilhouette-${LABEL}-${stand.name}-on.png`);
    // A/B: Billboard-Layer AUS (nur Feind-Sprites + Kontaktschatten verschwinden).
    await page.evaluate(() => {
      const bb = window.__lf3dBillboards;
      bb.mesh.visible = false;
      bb.shadows.visible = false;
    });
    await settle(PINNED.abSettleFrames);
    const fB = await shot(OUT, `nachtsilhouette-${LABEL}-${stand.name}-off.png`);
    await page.evaluate(() => {
      const bb = window.__lf3dBillboards;
      bb.mesh.visible = true;
      bb.shadows.visible = true;
    });
    await settle(PINNED.abSettleFrames);

    // Metrik im Page-Kontext (A/B + Instanz-Snapshot).
    const standPose = { x: an.x, z: an.y };
    const metrics = await page.evaluate(`((p) => new Promise((res) => {
      const img = (src) => new Promise((r2) => { const i = new Image(); i.src = src; i.decode().then(() => r2(i)); });
      Promise.all([img(p.a), img(p.b)]).then(([ia, ib]) => {
        const cv = document.createElement("canvas");
        cv.width = ia.width; cv.height = ia.height;
        const ctx = cv.getContext("2d");
        ctx.drawImage(ia, 0, 0);
        const da = ctx.getImageData(0, 0, cv.width, cv.height).data;
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.drawImage(ib, 0, 0);
        const db = ctx.getImageData(0, 0, cv.width, cv.height).data;
        const W = cv.width, H = cv.height;
        const luma = (k) => (0.2126 * da[k] + 0.7152 * da[k + 1] + 0.0722 * da[k + 2]) / 255;
        const chroma = (k) => (Math.max(da[k], da[k + 1], da[k + 2]) - Math.min(da[k], da[k + 1], da[k + 2])) / 255;
        const P = p.pinned;
        // Maske einmal vorberechnen (A/B-Differenz), Flood-Fill je Feind.
        const mask = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const k = (y * W + x) * 4;
          if (Math.max(Math.abs(da[k] - db[k]), Math.abs(da[k + 1] - db[k + 1]), Math.abs(da[k + 2] - db[k + 2])) >= 16) mask[y * W + x] = 1;
        }
        const enemies = [];
        for (const e of p.inst) {
          const dStand = Math.hypot(e.x - p.stand.x, e.z - p.stand.z);
          if (dStand < P.minLanternDistM || dStand > P.maxDistStandM) continue;
          if (e.px < 0 || e.py < 0 || e.px >= W || e.py >= H) continue;
          // Flood-Fill (4-Nachbarn) über die Maske ab dem Körper-Mittelpunkt.
          if (!mask[e.py * W + e.px]) continue;
          const comp = new Set();
          const stack = [[e.px, e.py]];
          comp.add(e.py * W + e.px);
          let capped = false;
          while (stack.length > 0) {
            if (comp.size >= P.maskCapPx) { capped = true; break; }
            const [cx, cy] = stack.pop();
            for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
              if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
              const idx = ny * W + nx;
              if (!mask[idx] || comp.has(idx)) continue;
              comp.add(idx);
              stack.push([nx, ny]);
            }
          }
          if (comp.size < P.minMaskPx) continue;
          let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
          let sL = 0, sC = 0;
          for (const idx of comp) {
            const x = idx % W, y = (idx / W) | 0;
            if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
            if (y < by0) by0 = y; if (y > by1) by1 = y;
            const k = idx * 4;
            sL += luma(k); sC += chroma(k);
          }
          // Kontur-Pixel: Komponenten-Pixel mit 4-Nachbarn außerhalb der Maske.
          const contourLumas = [];
          for (const idx of comp) {
            const x = idx % W, y = (idx / W) | 0;
            if ((x > 0 && !mask[idx - 1]) || (x < W - 1 && !mask[idx + 1]) ||
                (y > 0 && !mask[idx - W]) || (y < H - 1 && !mask[idx + W])) {
              contourLumas.push(luma(idx * 4));
            }
          }
          // Umgebung: BBox-Ring, alle Masken-Pixel ausgenommen.
          let bL = 0, bC = 0, bN = 0;
          for (let y = Math.max(0, by0 - P.bgRingPx); y <= Math.min(H - 1, by1 + P.bgRingPx); y++) {
            for (let x = Math.max(0, bx0 - P.bgRingPx); x <= Math.min(W - 1, bx1 + P.bgRingPx); x++) {
              if (mask[y * W + x]) continue;
              const k = (y * W + x) * 4; bL += luma(k); bC += chroma(k); bN++;
            }
          }
          if (bN < P.minMaskPx) continue;
          contourLumas.sort((a, b) => a - b);
          const p90 = contourLumas[Math.min(contourLumas.length - 1, Math.floor(contourLumas.length * 0.9))];
          const Ls = sL / comp.size, Lb = bL / bN, Cs = sC / comp.size, Cb = bC / bN;
          const dL = Math.abs(Ls - Lb), dLe = Math.abs(p90 - Lb), dC = Math.abs(Cs - Cb);
          enemies.push({
            world: { x: e.x, y: e.y, z: e.z, h: e.h },
            distStandM: +dStand.toFixed(2),
            px: e.px, py: e.py,
            silLuma: +Ls.toFixed(4), contourP90: +p90.toFixed(4), bgLuma: +Lb.toFixed(4),
            dLuma: +dL.toFixed(4),
            dLumaEdge: +dLe.toFixed(4),
            silChroma: +Cs.toFixed(4), bgChroma: +Cb.toFixed(4),
            dChroma: +dC.toFixed(4),
            dSep: +Math.max(dL, dC, dLe).toFixed(4),
            maskPx: comp.size, capped, contourPx: contourLumas.length, ringPx: bN,
          });
        }
        const agg = (sel) => {
          if (enemies.length === 0) return null;
          const vals = enemies.map(sel);
          return {
            mean: +(vals.reduce((t, v) => t + v, 0) / vals.length).toFixed(4),
            min: +Math.min(...vals).toFixed(4),
            max: +Math.max(...vals).toFixed(4),
          };
        };
        res({ n: enemies.length, enemies,
          dLuma: agg((e) => e.dLuma), dLumaEdge: agg((e) => e.dLumaEdge),
          dSep: agg((e) => e.dSep), dChroma: agg((e) => e.dChroma),
          silLuma: agg((e) => e.silLuma) });
      });
    }))(${JSON.stringify({
      a: `data:image/png;base64,${readFileSync(fA).toString("base64")}`,
      b: `data:image/png;base64,${readFileSync(fB).toString("base64")}`,
      inst, stand: standPose, pinned: PINNED,
    })})`);

    // Abnahme-Bilder (git, K4): ON-Shot des Stands in --shots.
    if (SHOTS) {
      const abnahme = resolve(SHOTS, `m11-nachtsilhouette-${LABEL}-${stand.name}.png`);
      writeFileSync(abnahme, readFileSync(fA));
      result.shots[stand.name] = abnahme;
    }

    result.stands.push({
      stand: stand.name,
      anchorType: stand.anchorType,
      anchor: { x: +an.x.toFixed(2), y: +an.y.toFixed(2) },
      instTotal: inst.length,
      measured: metrics.n,
      dLuma: metrics.dLuma,
      dLumaEdge: metrics.dLumaEdge,
      dSep: metrics.dSep,
      dChroma: metrics.dChroma,
      silLuma: metrics.silLuma,
      enemies: metrics.enemies,
      shots: { on: fA, off: fB },
    });
  }

  const info = await page.evaluate(() => ({
    rendererString: window.__lf3d.rendererString,
    status: document.getElementById("lf3d-status")?.textContent ?? null,
  }));
  result.rendererString = info.rendererString;
  result.rendererValid = !PINNED.rendererMustNotMatch.test(String(info.rendererString));
  result.statusText = info.status;
  if (!result.rendererValid) result.errors.push(`Ungültiger WebGL-Renderer: ${info.rendererString}`);

  // ---------- Gate ------------------------------------------------------------
  const okStands = result.stands.filter((s) => s.dLuma);
  const checks = [
    {
      check: "stands-3",
      pass: okStands.length === PINNED.stands.length,
      detail: okStands.map((s) => s.stand).join("; "),
    },
    {
      check: "enemies-measured",
      pass: okStands.length > 0 && okStands.every((s) => s.measured > 0),
      detail: okStands.map((s) => `${s.stand}:${s.measured}`).join("; "),
    },
    ...(MIN_DLUMA > 0 ? [{
      check: "dluma-band",
      pass: okStands.length > 0 && okStands.every((s) => s.dLuma.mean >= MIN_DLUMA && s.dLuma.min >= MIN_DLUMA * 0.6),
      detail: okStands.map((s) => `${s.stand}:mean=${s.dLuma.mean},min=${s.dLuma.min} (Gate mean>=${MIN_DLUMA}, min>=${(MIN_DLUMA * 0.6).toFixed(2)})`).join("; "),
    }] : []),
    ...(MIN_LUMA > 0 ? [{
      check: "sil-luma-floor",
      pass: okStands.length > 0 && okStands.every((s) => s.silLuma.min >= MIN_LUMA),
      detail: okStands.map((s) => `${s.stand}:silLumaMin=${s.silLuma.min} (Gate >=${MIN_LUMA})`).join("; "),
    }] : []),
    { check: "renderer-valid", pass: result.rendererValid, detail: String(result.rendererString) },
  ];
  result.gateResults = checks;
  if (checks.some((x) => !x.pass)) result.errors.push(`nachtsilhouette-${LABEL}-Gate FAIL`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && result.stands.length > 0;
writeFileSync(resolve(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  label: LABEL,
  pass: result.pass,
  stands: result.stands.map((s) => ({
    stand: s.stand, measured: s.measured, dLuma: s.dLuma, dLumaEdge: s.dLumaEdge,
    dSep: s.dSep, dChroma: s.dChroma, silLuma: s.silLuma,
  })),
  gateResults: result.gateResults,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

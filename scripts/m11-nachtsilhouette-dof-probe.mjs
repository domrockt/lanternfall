/**
 * m11-nachtsilhouette-dof-probe.mjs — Lane m11-render3d-nachtsilhouette-dof-rand
 * (K1 Vorher / K4 Nachher). EINE Mess-Methode für beide Messungen.
 *
 * Befund (offener Punkt der Lane m11-render3d-nachtsilhouette-lesbar, K4):
 * Gegner am oberen/unteren Bildrand verlieren ihre Nachtsilhouetten-Kontur an
 * die DOF-Bande der Post-Pipeline (post.ts Tilt-Shift: scharf |vUv.y−0.5| <
 * 0.24, voll unscharf > 0.46 — fremde Datei, hier nur GESPIEGELT).
 *
 * Methode (A/B im selben Lauf, je Stand — deterministisch):
 *   Der Probe überschreibt die Billboard-Instanzen über den Debug-Hook
 *   `__lf3dBillboards.setInstanceOverride()` (billboards.ts, diese Lane K1):
 *   radialer Fan von 48 gepinnten Gegnern um den Stand (Distanzen 4.5/9/14 m ×
 *   16 Azimute — deckt jede Kamerarichtung ab). Alle Felder (x/z/type/facing/
 *   frame) gepinnt → 2 Läufe bitgleich.
 *   Zeit-Freeze: performance.now → konstant (dt = 0, Sim/Simzeit frieren ein),
 *   dann `simView().time = 42.0` → Körnung/Laternen-Flimmern exakt gleich je
 *   Lauf (uTime = animTime = view.time, post.ts-Spiegel).
 *   Je gemessener Instanz (A/B-Differenzmaske, Flood-Fill ab dem projizierten
 *   Mittelpunkt — Muster m11-nachtsilhouette-probe.mjs):
 *     dofBand = |py/(H−1) − 0.5|   (0 = Bildmitte, 0.5 = Kante)
 *     band: "rand" (dofBand ≥ 0.24 = DOF-unscharf) / "mitte" (≤ 0.20 =
 *     Fokus-Band) / "zwischen" (aus den Gaten raus)
 *     dSep = max(dLuma, dChroma, dLumaEdge) — ZIELMETRIK (wie Vorgänger-Lane)
 *   Überlapp-Schutz: Instanzen mit < 12 px Abstand zu einer anderen sichtbaren
 *   Instanz werden übersprungen (Flood-Fill würde Komponenten verschmelzen).
 *
 * Gates (NUR mit --min-dsep > 0, K4; K1 läuft ohne — reine Ist-Messung):
 *   je Stand: rand n ≥ 3, mitte n ≥ 3, rand.dSep.mean ≥ MIN_DSEP,
 *             rand.dSep.mean ≥ 0.8 × mitte.dSep.mean (Rand-Kontrast-Pin).
 *
 * KEINE FPS-/Zeit-Messung → ohne flock. Belege nach
 * ~/games/.evidence/m11-render3d-nachtsilhouette-dof-rand/ (kein Deliverable);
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
  if (i >= 0 && i + 1 < process.argv.length) return process.argv[i + 1];
  const prefix = `--${name}=`;
  const eq = process.argv.find((a) => a.startsWith(prefix));
  return eq ? eq.slice(prefix.length) : fallback;
}

const TAG = arg("tag", "vorher");
const MIN_DSEP = Number(arg("min-dsep", "0"));
const DOF_FLAG = arg("dof", "1"); // 0 = DOF aus (Diagnostik: Ist das Gate-Defizit überhaupt DOF-verursacht?)
const OUT = resolve(arg("out", join(homedir(), "games/.evidence/m11-render3d-nachtsilhouette-dof-rand")));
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
  // Radialer Fan um den Stand: deckt jede Kamerarichtung ab (Spiel-Kamera-
  // Azimut nach setPose ist nicht gepinnt — der Fan macht es egal).
  fanDistancesM: [4.5, 9, 14], // ≥ 3.5 m → mondlicht (außerhalb Laternenband)
  fanAzimuths: 16,
  maskCapPx: 6000,
  bgRingPx: 12,
  minMaskPx: 20,
  minOverlapPx: 12, // Instanzen näher als 12 px an einer anderen: skip
  bandRand: 0.24, // post.ts: |vUv.y−0.5| ≥ 0.24 → DOF unscharf (GESPIEGELT)
  bandMitte: 0.2, // Fokus-Band (Muster Vorgänger-Lane K4)
  minGroupN: 3, // Gate braucht ≥ 3 Messungen je Gruppe
  randMitteFactor: 0.8, // Rand-Kontrast-Pin: rand ≥ factor × mitte
  freezeTimeSec: 158.0, // Simzeit-Freeze — im Demo-Panel-CLOSED-Fenster (hud.ts: sichtbar nur timer%20 < 12; 158%20 = 18) UND Nachtphase wie Vorgänger-Lane
  warmupFrames: 90, // kurz warm (Sheet-Bind async), DANN freeze → wenig Kill/XP-Rückstand
  panelCloseMaxLoops: 60,
  panelCloseStable: 8,
  settleFrames: 90,
  abSettleFrames: 5,
  rendererMustNotMatch: /swiftshader|llvmpipe|software/i,
};

const result = {
  script: "scripts/m11-nachtsilhouette-dof-probe.mjs",
  tag: TAG,
  dofFlag: DOF_FLAG,
  at: new Date().toISOString(),
  dist: DIST,
  resolution: { viewport: `${VW}x${VH}`, buffer: `${VW}x${VH}`, note: "nativ 1:1" },
  entryPath: "render3d/index.html?res=host&mock=1 (Seed fix, Instance-Override + Zeit-Freeze)",
  pinned: PINNED,
  gates: { minDsep: MIN_DSEP, randMitteFactor: PINNED.randMitteFactor },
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
  await page.goto(`${base}/render3d/index.html?res=host&mock=1&dof=${DOF_FLAG}`, { waitUntil: "load" });

  await page.waitForFunction(
    () => (document.getElementById("lf3d-status")?.textContent ?? "").includes("enemies"),
    { timeout: 20000 },
  );
  await page.evaluate((f) => new Promise((res) => {
    let n = 0;
    function tick() { if (++n < f) requestAnimationFrame(tick); else res(n); }
    requestAnimationFrame(tick);
  }), PINNED.warmupFrames);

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

  // Typ für den Fan: erster gebrauchter Sim-Typ ≠ 1 (Irrlicht schwebt, Mock-
  // lift ist zeitabhängig). Der Atlas rendert den Typ wie im Spiel.
  const fanType = await page.evaluate(() => {
    const v = window.__lf3dBillboards.simView();
    if (!v) return null;
    const used = new Set();
    for (let i = 0; i < v.count; i++) if (v.type[i] !== 1) used.add(v.type[i]);
    return used.size > 0 ? [...used][0] : null;
  });
  if (fanType === null) result.errors.push("kein Fan-Typ aus simView ableitbar");

  // Radialer Fan (gepinnt, je Stand um den Anker).
  function fanPlacements(ax, az) {
    const list = [];
    for (const dist of PINNED.fanDistancesM) {
      for (let a = 0; a < PINNED.fanAzimuths; a++) {
        const phi = (a / PINNED.fanAzimuths) * Math.PI * 2;
        list.push({
          x: +(ax + Math.cos(phi) * dist).toFixed(3),
          z: +(az + Math.sin(phi) * dist).toFixed(3),
          type: fanType,
          facing: 0,
          frame: 1,
        });
      }
    }
    return list;
  }

  for (const stand of PINNED.stands) {
    const an = anchors.find((a) => a.typeId === stand.anchorType);
    if (!an) {
      result.stands.push({ stand: stand.name, anchorType: stand.anchorType, error: "Anker nicht gefunden" });
      continue;
    }

    // Einfrieren für die GESAMTE Messung (einmalig, vor dem ersten Stand):
    // rAF-Timestamp konstant → dt = 0 ab Frame 2 (der Loop liest dt aus dem
    // rAF-Argument). Kill/XP-Sturm des Mock-Gefechts stoppt; nur der XP-
    // Rückstand (Ring-Drain) läuft weiter → Panel-Close-Loop bis stabil.
    if (!result._frozen) {
      await page.evaluate(() => {
        if (!window.__lfProbeRealRaf) window.__lfProbeRealRaf = window.requestAnimationFrame.bind(window);
        const realRaf = window.__lfProbeRealRaf;
        const T = 100000.0; // gepinnt, weit über echte rAF-Timestamps
        window.requestAnimationFrame = (cb) => realRaf(() => cb(T));
      });
      await settle(3); // Frame 1: dt = 0.1 (Clamp) — danach dt = 0 (eingefroren)
      let stable = 0;
      for (let i = 0; i < PINNED.panelCloseMaxLoops && stable < PINNED.panelCloseStable; i++) {
        const open = await page.evaluate(() => window.__lf3d.levelup?.open?.() ?? false);
        if (open) {
          await page.evaluate(() => window.__lf3d.levelup.pick(0));
          stable = 0;
        } else {
          stable++;
        }
        await settle(10);
      }
      if (stable < PINNED.panelCloseStable) result.errors.push("levelup-Panel nicht schließbar (Rückstand endet nicht)");
      await page.evaluate((t) => {
        const v = window.__lf3dBillboards.simView();
        if (v) v.time = t; // uTime = animTime = view.time → Körnung/Laterne fix
      }, PINNED.freezeTimeSec);
      result._frozen = true;
      result.freeze = { panelCloseLoops: PINNED.panelCloseMaxLoops - (PINNED.panelCloseStable - stable), simTimeSec: PINNED.freezeTimeSec };
    }

    // Kamera AM Stand (Position wird JE FRAME direkt aus der Pose gesetzt —
    // kein dt nötig, wirkt sofort auch eingefroren).
    await page.evaluate(({ res, x, z }) => {
      window.__lf3d.setResolution(res[0], res[1]);
      window.__lf3d.sight.setCamera("game");
      window.__lf3d.sight.setPose(x, z);
    }, { res: [VW, VH], x: an.x, z: an.y });
    await settle(PINNED.settleFrames);

    // Gegner-Fan pinnen (greift im nächsten update()).
    await page.evaluate((list) => {
      window.__lf3dBillboards.setInstanceOverride(list);
    }, fanPlacements(an.x, an.y));
    await settle(2);

    // Instanz-Snapshot (Stand-Moment; Override-Positionen + Projektion).
    const inst = await page.evaluate(() => {
      const T = window.__lf3dBillboardAtlasDebug.THREE;
      const bb = window.__lf3dBillboards;
      const cam = window.__lf3dBillboardAtlasDebug.camera();
      const m4 = new T.Matrix4(); const a = new T.Vector3();
      const q = new T.Quaternion(); const s = new T.Vector3();
      const v = new T.Vector3();
      const inv = (cam.matrixWorldInverse ?? new T.Matrix4()).clone();
      const out = [];
      for (let i = 0; i < bb.mesh.count; i++) {
        bb.mesh.getMatrixAt(i, m4);
        m4.decompose(a, q, s);
        // View-Space-Test: hinter der Kamera → skip (projiziert Müll).
        v.set(a.x, a.y, a.z).applyMatrix4(inv);
        if (v.z >= -0.1) continue;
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

    const fA = await shot(OUT, `nachtsilhouette-dof-${TAG}-${stand.name}-on.png`);
    await page.evaluate(() => {
      const bb = window.__lf3dBillboards;
      bb.mesh.visible = false;
      bb.shadows.visible = false;
    });
    await settle(PINNED.abSettleFrames);
    const fB = await shot(OUT, `nachtsilhouette-dof-${TAG}-${stand.name}-off.png`);
    await page.evaluate(() => {
      const bb = window.__lf3dBillboards;
      bb.mesh.visible = true;
      bb.shadows.visible = true;
    });
    await settle(PINNED.abSettleFrames);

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
        const mask = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const k = (y * W + x) * 4;
          if (Math.max(Math.abs(da[k] - db[k]), Math.abs(da[k + 1] - db[k + 1]), Math.abs(da[k + 2] - db[k + 2])) >= 16) mask[y * W + x] = 1;
        }
        const enemies = [];
        for (const e of p.inst) {
          if (e.px < 0 || e.py < 0 || e.px >= W || e.py >= H) continue;
          // Überlapp-Schutz: zu nah an einer anderen sichtbaren Instanz → skip
          let overlapped = false;
          for (const o of p.inst) {
            if (o === e) continue;
            if (Math.abs(o.px - e.px) < P.minOverlapPx && Math.abs(o.py - e.py) < P.minOverlapPx) { overlapped = true; break; }
          }
          if (overlapped) continue;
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
          const contourLumas = [];
          for (const idx of comp) {
            const x = idx % W, y = (idx / W) | 0;
            if ((x > 0 && !mask[idx - 1]) || (x < W - 1 && !mask[idx + 1]) ||
                (y > 0 && !mask[idx - W]) || (y < H - 1 && !mask[idx + W])) {
              contourLumas.push(luma(idx * 4));
            }
          }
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
          const dofBand = Math.abs(e.py / (H - 1) - 0.5);
          const band = dofBand >= P.bandRand ? "rand" : (dofBand <= P.bandMitte ? "mitte" : "zwischen");
          enemies.push({
            world: { x: e.x, y: e.y, z: e.z, h: e.h },
            px: e.px, py: e.py, dofBand: +dofBand.toFixed(4), band,
            silLuma: +Ls.toFixed(4), contourP90: +p90.toFixed(4), bgLuma: +Lb.toFixed(4),
            dLuma: +dL.toFixed(4), dLumaEdge: +dLe.toFixed(4),
            silChroma: +Cs.toFixed(4), bgChroma: +Cb.toFixed(4), dChroma: +dC.toFixed(4),
            dSep: +Math.max(dL, dC, dLe).toFixed(4),
            maskPx: comp.size, capped, contourPx: contourLumas.length, ringPx: bN,
          });
        }
        const group = (name) => {
          const g = enemies.filter((e) => e.band === name);
          const agg = (sel) => {
            if (g.length === 0) return null;
            const vals = g.map(sel);
            return {
              mean: +(vals.reduce((t, v) => t + v, 0) / vals.length).toFixed(4),
              min: +Math.min(...vals).toFixed(4),
              max: +Math.max(...vals).toFixed(4),
            };
          };
          return { n: g.length, dSep: agg((e) => e.dSep), dLumaEdge: agg((e) => e.dLumaEdge), dLuma: agg((e) => e.dLuma), silLuma: agg((e) => e.silLuma) };
        };
        res({ n: enemies.length, enemies, rand: group("rand"), mitte: group("mitte"), zwischen: group("zwischen") });
      });
    }))(${JSON.stringify({
      a: `data:image/png;base64,${readFileSync(fA).toString("base64")}`,
      b: `data:image/png;base64,${readFileSync(fB).toString("base64")}`,
      inst, stand: standPose, pinned: PINNED,
    })})`);

    if (SHOTS) {
      const abnahme = resolve(SHOTS, `m11-nachtsilhouette-dof-${TAG}-${stand.name}.png`);
      writeFileSync(abnahme, readFileSync(fA));
      result.shots[stand.name] = abnahme;
    }

    result.stands.push({
      stand: stand.name,
      anchorType: stand.anchorType,
      anchor: { x: +an.x.toFixed(2), y: +an.y.toFixed(2) },
      fanType,
      instTotal: inst.length,
      measured: metrics.n,
      rand: metrics.rand,
      mitte: metrics.mitte,
      zwischen: metrics.zwischen,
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
  const okStands = result.stands.filter((s) => s.rand);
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
    ...(MIN_DSEP > 0 ? [{
      check: "rand-kontrast",
      pass: okStands.length > 0 && okStands.every((s) =>
        s.rand.n >= PINNED.minGroupN && s.mitte.n >= PINNED.minGroupN &&
        s.rand.dSep.mean >= MIN_DSEP &&
        s.rand.dSep.mean >= PINNED.randMitteFactor * s.mitte.dSep.mean),
      detail: okStands.map((s) => `${s.stand}:rand=${s.rand.dSep?.mean}(n=${s.rand.n}),mitte=${s.mitte.dSep?.mean}(n=${s.mitte.n}) (Gate rand>=${MIN_DSEP} und rand>=${PINNED.randMitteFactor}×mitte)`).join("; "),
    }] : []),
    { check: "renderer-valid", pass: result.rendererValid, detail: String(result.rendererString) },
  ];
  result.gateResults = checks;
  if (checks.some((x) => !x.pass)) result.errors.push(`nachtsilhouette-dof-${TAG}-Gate FAIL`);
} catch (err) {
  result.errors.push(String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}

result.pass = result.errors.length === 0 && result.rendererValid && result.stands.length > 0;
writeFileSync(resolve(OUT, `${TAG}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  tag: TAG,
  pass: result.pass,
  stands: result.stands.map((s) => ({
    stand: s.stand, measured: s.measured,
    rand: s.rand, mitte: s.mitte, zwischen: s.zwischen,
  })),
  gateResults: result.gateResults,
  rendererString: result.rendererString,
  errors: result.errors,
}, null, 2));
process.exit(result.pass ? 0 : 1);

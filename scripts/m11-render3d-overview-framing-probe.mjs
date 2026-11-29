#!/usr/bin/env node
/**
 * m11-render3d-main-overview-framing — Probe für die Übersicht-Kamera
 * (CAM_SETUP.overview in src/render3d/main.ts).
 *
 * Feld ist 96 → 128 m gewachsen (Merge m11-render3d-kartenrand-kulisse); die
 * Übersicht muss das 128-m-Feld + Rand-Kulisse (Barriere-Krone ≈ 8,1 m hoch,
 * Totwald-Band ≈ 12 m hinter der Kante) vollständig rahmen — 0 px Hintergrund
 * (PAL[1] nightDeep) jenseits der Feldkante.
 *
 * Subcommands:
 *   node scripts/m11-render3d-overview-framing-probe.mjs sweep
 *       Rein geometrische Suche (festes Iterationslimit, kein Rendering):
 *       Grid über fov/Höhe/Pitch/Aug-Offset, Ziel = minimale Kamera-Distanz
 *       (Distanznebel = clamp(dist/200)) bei voller Feld-Abdeckung.
 *       Ausgabe: Tabelle je fov/yaw + best.json im Evidence-Dir.
 *   node scripts/m11-render3d-overview-framing-probe.mjs render <label> [breiten]
 *       Rendert den IST-Stand aus src/render3d/main.ts (Regex auf CAM_SETUP.
 *       overview — die Datei ist die Wahrheit), misst je Prüfpunkt den
 *       Frustum-Margin (NDC + px zum Bildrand), Void-px (≈ nightDeep) und
 *       legt Shot + JSON im Evidence-Dir ab. Default-Breite 1280; mehrere
 *       Breiten kommagetrennt (z. B. 1280,960 für den Kontaktbogen).
 *
 * Keine FPS-/Echtzeit-Messung → kein flock (Lane-Regeln 2026-11-29).
 */
import { chromium } from "/usr/lib/node_modules/playwright/index.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = process.cwd(); // Skript aus dem Worktree-Wurzelverzeichnis starten
const EVIDENCE = join(process.env.HOME, "games/.evidence/m11-render3d-main-overview-framing");
const MAIN_TS = join(REPO, "src/render3d/main.ts");
const PORT = Number(process.env.LF_PROBE_PORT ?? 5377);

// --- Geometrie-Konstanten (Belege: src/render3d/worldfield.ts) --------------
const FIELD = 128; // SIM_SIZE_M = WORLD_SIZE/PX_PER_METER (worldfield.ts Z. 52)
const BAND = 12; // Totwald 7–12 m hinter der Kronen-Kante (kulisse-Lane K3)
const CROWN_TOP = 8.1; // BARRIER_H_MAX_M 5,5 + BARRIER_CROWN_M 2,6 (worldfield.ts)
const CLIFF_BOTTOM = -6.5; // BARRIER_FLOOR_Y_M (worldfield.ts Z. 808)
const MARGIN_MIN = 0.04; // harte Abnahme: mind. 4 % Randabstand im NDC
const FAR_PLANE = 300; // PerspectiveCamera(main.ts Z. 366)
const ASPECT = 1280 / 720; // ?res=host (RES_STAGES, main.ts Z. 58)

const vec = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

/** Kamera-Basis (wie three.js lookAt): f = Blickrichtung, r = rechts, u = oben. */
function camBasis(eye, target) {
  const f = vec.norm(vec.sub(target, eye));
  const r = vec.norm(vec.cross(f, [0, 1, 0]));
  return { f, r, u: vec.cross(r, f) };
}

/** Punkt → NDC (x/y in [-1,1], z = Kameratiefkoordinate in Metern). */
function project(p, eye, basis, fovDeg, aspect) {
  const d = vec.sub(p, eye);
  const z = vec.dot(d, basis.f);
  const tv = Math.tan((fovDeg * Math.PI) / 360);
  return {
    x: vec.dot(d, basis.r) / (z * tv * aspect),
    y: vec.dot(d, basis.u) / (z * tv),
    z,
  };
}

/** 0-px-Leere, geometrisch geprüft (kulisse-Lane K4: Farb-Metriken können
 *  Void nicht isolieren — die dunkle Totwald-Silhouette liegt farblich neben
 *  nightDeep). Alle 8 Bildrand-Strahlen (4 Ecken + 4 Kantenmitten) müssen
 *  innerhalb der Far-Plane (300 m) auf Boden (y=0 Feld / y=−6,5 Außenboden)
 *  treffen und innerhalb der Außenboden-Ausdehnung (±600 m) liegen — sonst
 *  zeigt der Pixel Hintergrund. Alle Frame-Strahlen sind abwärtsgerichtet
 *  (oberster RandstrahlPitch > 0, da Blickpitch > vertikales halbes fov). */
const VOID_FLOOR_EXTENT_M = 600; // worldfield.ts Z. 818

function borderCoverage(eye, target, fov, aspect) {
  const basis = camBasis(eye, target);
  const tv = Math.tan((fov * Math.PI) / 360);
  const th = tv * aspect;
  const dirs = [];
  for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const d = vec.norm(vec.add(vec.add(basis.f, vec.scale(basis.r, nx * th)), vec.scale(basis.u, ny * tv)));
    dirs.push({ nx, ny, d });
  }
  const out = [];
  let ok = true;
  for (const { nx, ny, d } of dirs) {
    if (d[1] >= -1e-6) { out.push({ nx, ny, hit: "aufwärts", ok: false }); ok = false; continue; }
    // erster Bodenkontakt: y=0 (Feld/Band) und y=−6,5 (Außenboden) — der
    // frühste Treffer zählt (Wand/Krone stehen dazwischen, verkleinern die
    // Distanz nur).
    let best = null;
    for (const y of [0, CLIFF_BOTTOM]) {
      const t = (y - eye[1]) / d[1];
      const p = vec.add(eye, vec.scale(d, t));
      const inExtent = Math.abs(p[0] - 64) <= VOID_FLOOR_EXTENT_M && Math.abs(p[2] - 64) <= VOID_FLOOR_EXTENT_M;
      if (inExtent && (best === null || t < best.t)) best = { t, p: [p[0], y, p[2]] };
    }
    const hitOk = best !== null && best.t < FAR_PLANE;
    if (!hitOk) ok = false;
    out.push({ nx, ny, tM: best ? +best.t.toFixed(1) : null, hit: best ? best.p.map((v) => +v.toFixed(1)) : null, ok: hitOk });
  }
  return { ok, rays: out };
}

/** Prüfpunkte: Feld-Ring (harte Abnahme), Kronen-/Klippenring (harte Abnahme —
 *  Rand-Kulisse muss lesbar bleiben), Kulisse-Band +12 m (weich: so viel wie
 *  geometrisch möglich, ohne die Kamera in die Distanznebel-Waschlage zu
 *  ziehen > 200 m). Jede Kante: 2 Ecken + 1 Mitte. */
function checkPoints() {
  const pts = [];
  const ring = (lo, hi, y, hard, tag) => {
    const m = (lo + hi) / 2;
    for (const [x, z] of [[lo, lo], [lo, hi], [hi, lo], [hi, hi], [lo, m], [m, lo], [hi, m], [m, hi]]) {
      pts.push({ p: [x, y, z], hard, tag });
    }
  };
  ring(0, FIELD, 0, true, "feld"); // 128-m-Feldkanten (y=0 Boden)
  ring(0, FIELD, CROWN_TOP, true, "krone"); // Barrieren-Kronenring (Feldkante)
  ring(0, FIELD, CLIFF_BOTTOM, true, "klippe"); // Klippenfuß (Kante)
  ring(-BAND, FIELD + BAND, 0, false, "band"); // Totwald-Band hinter der Kante
  return pts;
}

/** Auswertung eines Kamera-Kandidaten: hardMin = kleinstes Margin über harte
 *  Punkte (negativ = draußen), bandIn = Bandpunkte im Frustum (0..8),
 *  D = Kameradistanz zum Feldzentrum (Distanznebel-Maß). */
function evaluate(eye, target, fov, aspect) {
  const basis = camBasis(eye, target);
  let hardMin = Infinity;
  let bandIn = 0;
  let bandMin = Infinity;
  const perPoint = [];
  for (const { p, hard, tag } of checkPoints()) {
    const n = project(p, eye, basis, fov, aspect);
    const m = Math.min(1 - Math.abs(n.x), 1 - Math.abs(n.y));
    const inside = n.z > 0.5 && n.z < FAR_PLANE && m > 0;
    if (hard) hardMin = Math.min(hardMin, inside ? m : -Math.abs(m) - 0.0001 * -m);
    else {
      if (inside) bandIn++;
      bandMin = Math.min(bandMin, inside ? m : -Math.abs(m));
    }
    perPoint.push({ tag, x: +n.x.toFixed(3), y: +n.y.toFixed(3), zM: +n.z.toFixed(1), margin: +m.toFixed(3), inside });
  }
  const D = vec.len(vec.sub(eye, [64, 0, 64]));
  return { hardMin, bandIn, bandMin, D, perPoint };
}

/** Blick-Zentralstrahl → Bodenpunkt (y=0) als target (main.ts lookAt). */
function groundTarget(eye, dirH, thetaDeg) {
  const th = (thetaDeg * Math.PI) / 180;
  const f = [dirH[0] * Math.cos(th), -Math.sin(th), dirH[2] * Math.cos(th)];
  return vec.add(eye, vec.scale(f, eye[1] / Math.sin(th)));
}

// --- sweep: festes Grid (Argus-Regel: Suchskript mit Iterationslimit) -------
function sweep() {
  mkdirSync(EVIDENCE, { recursive: true });
  const fovs = [42, 46, 50, 55, 60, 65];
  const Hs = []; for (let h = 100; h <= 175; h += 5) Hs.push(h);
  const thetas = []; for (let t = 48; t <= 80; t += 2) thetas.push(t);
  const rows = [];
  for (const fov of fovs) {
    for (const yawDeg of [0, 45]) {
      let best = null;
      const offs = []; for (let o = 112; o <= 176; o += 4) offs.push(o);
      for (const H of Hs) {
        for (const th of thetas) {
          for (const off of offs) {
            // off: axis → Aug-x (Aug z=64); diag → diag-Offset s ab Zentrum
            const dirH = yawDeg === 0 ? [-1, 0, 0] : [-Math.SQRT1_2, 0, -Math.SQRT1_2];
            const eyeH = yawDeg === 0
              ? [off, 0, 64] // off = Aug-x (Aug auf der Mittelachse z=64)
              : [64 + off * Math.SQRT1_2, 0, 64 + off * Math.SQRT1_2];
            const eye = [eyeH[0], H, eyeH[2]];
            const target = groundTarget(eye, dirH, th);
            // yaw exakt halten: Blick durchs Feldzentrum nicht gefordert, aber
            // dirH ist fix — Achse/Diagonale bleiben symmetrisch zur Feldachse.
            const r = evaluate(eye, target, fov, ASPECT);
            if (r.hardMin < MARGIN_MIN) continue;
            if (!best || r.D < best.r.D - 1e-9 || (Math.abs(r.D - best.r.D) < 0.5 && r.bandIn > best.r.bandIn)) {
              best = { eye, target, fov, yawDeg, off, H, th, r };
            }
          }
        }
      }
      if (best) {
        rows.push({
          fov, yawDeg, eye: best.eye.map((v) => +v.toFixed(1)), target: best.target.map((v) => +v.toFixed(1)),
          H: best.H, thetaDeg: best.th, off: best.off, D: +best.r.D.toFixed(1),
          fogCenter: +(best.r.D / 200).toFixed(3), hardMin: +best.r.hardMin.toFixed(3),
          bandIn: best.r.bandIn,
        });
      }
    }
  }
  rows.sort((a, b) => a.D - b.D);
  const best = rows[0];
  const out = { aspect: ASPECT, marginMin: MARGIN_MIN, best, rows };
  writeFileSync(join(EVIDENCE, "sweep.json"), JSON.stringify(out, null, 2));
  console.log("fov yaw   D     fogCenter hardMin bandIn  eye/target");
  for (const r of rows) {
    console.log(
      `${r.fov}  ${String(r.yawDeg).padStart(2)}  ${String(r.D).padStart(6)}  ${r.fogCenter}     ` +
      `${r.hardMin}  ${r.bandIn}      eye ${r.eye} tgt ${r.target}`,
    );
  }
  console.log(`\nbest: ${JSON.stringify(best)}`);
}

// --- render: IST-Stand aus main.ts messen + Shot ----------------------------
function parseOverview() {
  const src = readFileSync(MAIN_TS, "utf8");
  const m = src.match(/overview:\s*\{\s*eye:\s*\[([^\]]+)\],\s*target:\s*\[([^\]]+)\],\s*fov:\s*([\d.]+)/);
  if (!m) throw new Error("CAM_SETUP.overview nicht gefunden — main.ts-Format geändert?");
  return {
    eye: m[1].split(",").map((s) => +s.trim()),
    target: m[2].split(",").map((s) => +s.trim()),
    fov: +m[3],
  };
}

async function render(label, widths) {
  mkdirSync(EVIDENCE, { recursive: true });
  const cam = parseOverview();
  console.log(`[probe] CAM_SETUP.overview (main.ts): eye ${cam.eye} target ${cam.target} fov ${cam.fov}`);

  const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: REPO, stdio: ["ignore", "ignore", "inherit"] });
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    try { ready = (await fetch(`http://127.0.0.1:${PORT}/src/render3d/index.html`)).ok; } catch { /* wartet */ }
    if (!ready) await new Promise((res) => setTimeout(res, 250));
  }
  if (!ready) { vite.kill(); throw new Error("dev server nicht bereit"); }
  console.log(`[probe] Vite auf :${PORT}`);

  const browser = await chromium.launch({ args: ["--use-angle=gles-egl", "--disable-gpu-sandbox", "--enable-unsafe-webgpu"] });
  const errors = [];
  try {
    for (const width of widths) {
      const height = Math.round((width * 9) / 16);
      const ctx = await browser.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });
      await page.goto(`http://127.0.0.1:${PORT}/src/render3d/index.html?res=host&sim=bind`, { waitUntil: "load" });
      await page.waitForFunction(() => window.__lf3d && window.__lf3d.propsReady, null, { timeout: 60000 });
      await new Promise((res) => setTimeout(res, 2500)); // Schatten/GLB-Texturen einschwingen
      const rendererString = await page.evaluate(() => window.__lf3d.rendererString);
      if (/SwiftShader|llvmpipe|Software/i.test(rendererString)) throw new Error(`INVALID_RENDERER: ${rendererString}`);
      await page.evaluate((c) => window.__lf3d.sight.setCamera(c), "overview");
      await new Promise((res) => setTimeout(res, 900));
      const shotPath = join(EVIDENCE, `${label}-overview-${width}.png`);
      await page.screenshot({ path: shotPath });

      // Void-Messung: Screenshot im Browser dekodieren, px ≈ nightDeep zählen
      // (supporting number — 0-px-Abnahme bleibt Sichtprüfung + Geometrie, s.
      // kulisse-Lane K4: Distanznebel macht flache Void-Metriken blind).
      const b64 = readFileSync(shotPath).toString("base64");
      const voidPx = await page.evaluate(async (data) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
        const cv = document.createElement("canvas");
        cv.width = img.width; cv.height = img.height;
        const g = cv.getContext("2d");
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (Math.abs(d[i] - 10) <= 12 && Math.abs(d[i + 1] - 14) <= 12 && Math.abs(d[i + 2] - 22) <= 12) n++;
        }
        return n;
      }, b64);

      const geo = evaluate(cam.eye, cam.target, cam.fov, width / height);
      const border = borderCoverage(cam.eye, cam.target, cam.fov, width / height);
      const json = {
        label, width, height, renderer: rendererString,
        cam, aspect: width / height,
        hardMinNDC: +geo.hardMin.toFixed(3), bandIn: `${geo.bandIn}/8`,
        bandMinNDC: +geo.bandMin.toFixed(3),
        borderLeere: border.ok ? "ok (alle 8 Randstrahlen treffen Boden < 300 m)" : "FAIL",
        borderRays: border.rays,
        distCenterM: +geo.D.toFixed(1), fogAtCenter: +(geo.D / 200).toFixed(3),
        voidPx, voidPct: +((100 * voidPx) / (width * height)).toFixed(3),
        perPoint: geo.perPoint, jsErrors: errors.splice(0),
      };
      const jsonPath = join(EVIDENCE, `${label}-overview-${width}.json`);
      writeFileSync(jsonPath, JSON.stringify(json, null, 2));
      console.log(`[probe] Shot: ${shotPath}`);
      console.log(`[probe] ${label} ${width}: hardMin ${json.hardMinNDC} bandIn ${json.bandIn} void ${json.voidPx} px (${json.voidPct} %) dist ${json.distCenterM} m → JSON ${jsonPath}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    vite.kill();
  }
}

// --- main --------------------------------------------------------------------
const [, , cmd, ...rest] = process.argv;
if (cmd === "sweep") {
  sweep();
} else if (cmd === "render") {
  const label = rest[0];
  if (!label) throw new Error("render <label> [breiten] — label fehlt");
  const widths = (rest[1] ?? "1280").split(",").map((s) => +s.trim());
  render(label, widths).catch((e) => { console.error(e); process.exit(1); });
} else {
  console.error("usage: sweep | render <label> [breiten-komma]");
  process.exit(2);
}

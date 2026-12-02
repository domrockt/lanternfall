#!/usr/bin/env node
/**
 * m11-helligkeit-h5-rim-gerichtet-probe.mjs — Lane m11-render3d-helligkeit-nachbesser-h3-klassenlift
 * (K0 Vorher / K4 Nachher). EINE Messmethode fuer beide Laeufe.
 * Nachfolger-Lane m11-render3d-helligkeit-h5-rim-gerichtet: R1 NEU
 * (unbelichtet Koerper-Ring >= 8, belichtet dEdge >= 8), AD-Korridor
 * bodyMed <= ringMed+25 und <= 110, helle Klassen bytegleich, Beleg im
 * Zielmassstab (>=10 dunkle Gegner im Laternenkreis). Kameras/Staende/Seeds
 * unveraendert aus der h4-Probe.
 * Kopie der Vorlane-Probe (m11-helligkeit-gegner-probe.mjs): Kameras, Staende
 * (2,0 / 2,88 / 6,0 m + DOF-Tiefensuche), Seeds und A/B/C-Maske unveraendert.
 * Zusatz dieser Lane: inkrementelles JSON nach jeder Aufloesung (Timeout-
 * Verlust vermeiden), --resos/--skip-m25 als reine Laufzeit-Optionen.
 *
 * Befund (Dom zur APK 20261201-1000-1539752, pipeline.log:13021-13022):
 * "es ist zu dunkel ingame das man die Gegner sieht". Ziel: Gegner muessen im
 * 1x-Spielbild sofort auffindbar sein — auch am Bildrand und im Tilt-Shift-Band.
 *
 * Methode (echter Pfad: dist/, ?sim=bind, Kamera "game"):
 *   Figuren per __lf3dBillboards.setInstanceOverride (nur 4 Instanzen EINER
 *   Klasse je Frame, andere Gegner-Instanzen damit aus); Terrain, Props, Licht
 *   und Post bleiben AN (Ring = echter Boden).
 *   Je Klasse ein Frame mit 4 Staenden:
 *     laternenkreis (distH 2,0 m / +x), lichtrand (2,88 m / -x, rimF ~0,8),
 *     dunkel (6,0 m / +x), dof-oben (Kamerarichtung oben, Tiefe so, dass
 *     |vUv.y-0,5| ~0,35 = im Tilt-Shift-Band, rimF = 1).
 *   Drei Shots je Frame:
 *     A = mesh + shadows an  -> Koerper-Luma
 *     B = nur mesh.visible = false -> Koerpermaske = Diff(A,B) (ohne Schatten)
 *     C = mesh + shadows aus -> Ring-Luma (Boden ohne Figur/Schatten)
 *   Ring = Pixel im Abstand 31..45 px (720p, proportional zur Bildhoehe) um die
 *   Koerpermaske; Pixel anderer Figuren ausgenommen. Luma in 8-bit sRGB.
 *
 * Metriken je Figur: Koerper-Median, Ring-Median/-Mittel, dMed (signiert),
 * dEdge = P90(Koerper) - Ring-Mittel, dSep (nachtsilhouette-Definition),
 * Inneres-Stddev (Maske 2 px erodiert), Anteil +-10 Luma um den Ring-Median,
 * Kanten-Luma (Median der Masken-Randpixel), Near-White-Pixel auf der Figur.
 *
 * Aufloesungen: 1280x720 (?res=host), 2560x1600 (?res=native, APK-Standard),
 * 640x360 (setResolution, Viewport 640x360 wie m11-nachtsilhouette-probe).
 *
 * Gedraenge m25: eigener Dev-Server-Boot (?zielszene=m25, 300 Gegner,
 * main.ts per Route-Interception ersetzt — Muster m11-zielszene-m25-probe);
 * Masken-Diff mesh an/aus ueber alle Gegner, 1280x720 + 2560x1600.
 *
 * KEINE FPS-/Zeit-Messung -> ohne flock.
 * Belege: ~/games/.evidence/<lane>/<tag>/probe.json + PNGs. Abnahme-Bilder
 * (Szene-1x + Kontaktbogen + JSON-Kopie) unter shots/abnahme/m11-helligkeit-h5-*.
 *
 * Aufruf: node scripts/m11-helligkeit-h5-rim-gerichtet-probe.mjs --tag vorher|nachher
 *         [--limit N] [--typen a,b] [--resos 1280x720,2560x1600] [--skip-m25]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANE = "m11-helligkeit-h5-rim-gerichtet";
const EVID = join(homedir(), "games/.evidence", LANE);
const argTag = process.argv.includes("--tag") ? process.argv[process.argv.indexOf("--tag") + 1] : "vorher";
const argLimit = process.argv.includes("--limit")
  ? Number(process.argv[process.argv.indexOf("--limit") + 1])
  : 0;
const argTypen = process.argv.includes("--typen")
  ? String(process.argv[process.argv.indexOf("--typen") + 1]).split(",").filter(Boolean)
  : null;
const argResos = process.argv.includes("--resos")
  ? String(process.argv[process.argv.indexOf("--resos") + 1]).split(",").filter(Boolean)
  : null;
const argSkipM25 = process.argv.includes("--skip-m25");
const argMerge = process.argv.includes("--merge"); // zweiter Prozess je Aufloesung

const OUTDIR = join(EVID, argTag);
const SHOTDIR = join(ROOT, "shots/abnahme");
mkdirSync(OUTDIR, { recursive: true });
mkdirSync(SHOTDIR, { recursive: true });

/** Staende relativ zum Laternen-Uniform (Meter). */
const STAND_DEF = {
  laternenkreis: { kind: "lantern" },
  lichtrand: { kind: "rim" },
  dunkel: { kind: "dark" },
  "dof-oben": { kind: "dof" },
};
const STAND_NAMES = Object.keys(STAND_DEF);

const RESOS = [
  { name: "1280x720", w: 1280, h: 720, resParam: "host", method: "query-host", viewport: [1280, 720] },
  { name: "2560x1600", w: 2560, h: 1600, resParam: "native", method: "query-native", viewport: [2560, 1600] },
  { name: "640x360", w: 640, h: 360, resParam: "host", method: "setResolution", viewport: [640, 360] },
];

// ------------------------------------------------------------------ page fns
const SETTLE_FN = (frames) => new Promise((res) => {
  let n = 0;
  function tick() { if (++n < frames) requestAnimationFrame(tick); else res(n); }
  requestAnimationFrame(tick);
});

/** Frame-Uhr einfrieren: dt = 0 -> Sim/Spieler/Kamera/Laterne/Korn stehen.
 *  Ohne das verschiebt sich zwischen A/B/C das ganze Bild (bewegter Spieler,
 *  Kamera-Follow, Laternenflackern) und die Diff-Maske ist wertlos. */
const FREEZE_FN = () => {
  if (window.__lf3dRafOrig) return false;
  window.__lf3dRafOrig = window.requestAnimationFrame.bind(window);
  window.__lf3dFreezeT = performance.now();
  window.requestAnimationFrame = (cb) => window.__lf3dRafOrig(() => cb(window.__lf3dFreezeT));
  return true;
};

const UNFREEZE_FN = () => {
  if (!window.__lf3dRafOrig) return false;
  window.requestAnimationFrame = window.__lf3dRafOrig;
  delete window.__lf3dRafOrig;
  return true;
};

/** Alle Typen + Klasse + Block aus dem LIVE-Atlas-Hook. */
const SCAN_FN = () => {
  const A = window.__lf3dBillboardAtlas;
  const out = [];
  for (let t = 0; t < A.blocksPerType.length; t++) {
    const block = A.blocksPerType[t];
    out.push({
      type: t,
      block,
      classId: A.real[block] ?? null,
      fallback: A.real[block] === undefined,
      quadM: window.__lf3dBillboards.billboardHeightForType(t),
      hover: window.__lf3dBillboards.isHoverType(t),
    });
  }
  return out;
};

/**
 * 4 Staende EINER Klasse um die Laterne setzen (ein Frame). dof-oben: Tiefe
 * wird per Projektion so gewaehlt, dass der Koerper-Mittelpunkt bei
 * |vUv.y-0,5| ~ dofTarget liegt (deterministische Suche, keine Handwerte).
 */
const PLAN_FN = ({ type, dofTarget }) => {
  const D = window.__lf3dBillboardAtlasDebug;
  const T = D.THREE;
  const B = window.__lf3dBillboards;
  const cam = D.camera();
  const LANTERN = B.mesh.material.uniforms.uLantern.value;
  const H = B.billboardHeightForType(type);
  const anchor = window.__lf3d.anchor;
  const fwd = new T.Vector3(anchor.x - cam.position.x, 0, anchor.z - cam.position.z).normalize();
  const proj = (x, z, hOff) => {
    const h = window.__lf3d.fieldProbe(x, z).h;
    const v = new T.Vector3(x, h + hOff, z).project(cam);
    return { ndcX: v.x, ndcY: v.y, uvY: v.y * 0.5 + 0.5 };
  };
  let best = { d: 5.8, err: 1e9, p: null };
  for (let d = 3.0; d <= 9.01; d += 0.05) {
    const x = LANTERN.x + fwd.x * d;
    const z = LANTERN.z + fwd.z * d;
    const p = proj(x, z, H * 0.5);
    const err = Math.abs(p.uvY - 0.5 - dofTarget);
    if (err < best.err) best = { d, err, p };
  }
  const L = { x: LANTERN.x, z: LANTERN.z };
  const stands = [
    { name: "laternenkreis", x: L.x + 2.0, z: L.z },
    { name: "lichtrand", x: L.x - 2.88, z: L.z },
    { name: "dunkel", x: L.x + 6.0, z: L.z },
    { name: "dof-oben", x: L.x + fwd.x * best.d, z: L.z + fwd.z * best.d },
  ];
  B.setInstanceOverride(stands.map((s) => ({
    x: s.x, z: s.z, type, facing: 0, frame: 0,
  })));
  return {
    lantern: { x: LANTERN.x, y: LANTERN.y, z: LANTERN.z },
    dofDepth: +best.d.toFixed(2),
    dofUvY: +best.p.uvY.toFixed(4),
    stands: stands.map((s) => {
      const p = proj(s.x, s.z, H * 0.5);
      const distH = Math.hypot(s.x - LANTERN.x, s.z - LANTERN.z);
      return { ...s, distH: +distH.toFixed(3), ndc: { x: +p.ndcX.toFixed(3), y: +p.ndcY.toFixed(3) }, uvY: +p.uvY.toFixed(4) };
    }),
  };
};

/** Ist-Projektion der gesetzten Instanzen (Fuss/Kopf in NDC + px). */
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
  const out = [];
  for (let i = 0; i < B.mesh.count; i++) {
    B.mesh.getMatrixAt(i, m4);
    m4.decompose(a, q, s);
    const foot = new T.Vector3(a.x, a.y, a.z).project(cam);
    const head = new T.Vector3(a.x, a.y + s.y, a.z).project(cam);
    const toPx = (v) => ({ x: (v.x * 0.5 + 0.5) * size.x, y: (1 - (v.y * 0.5 + 0.5)) * size.y });
    out.push({
      x: +a.x.toFixed(3), z: +a.z.toFixed(3), hM: +s.y.toFixed(3),
      footNdc: { x: +foot.x.toFixed(4), y: +foot.y.toFixed(4) },
      headNdc: { x: +head.x.toFixed(4), y: +head.y.toFixed(4) },
      uvYCenter: +(((foot.y + head.y) / 2) * 0.5 + 0.5).toFixed(4),
      footPx: toPx(foot), headPx: toPx(head),
    });
  }
  return { buffer: { w: size.x, h: size.y }, instanzen: out };
};
/**
 * Masken + Luma-Metriken aus A/B/C (clip-lokal). Maske = Diff(A,B) > 10, 3x3
 * Opening (Korn-Rauschen raus). Ring 31..45 px (skaliert) um die EIGENE Maske,
 * fremde Masken ausgenommen. Luma 8-bit sRGB.
 */
const MEASURE_FN = async ({ a, b, c, stands, scale, clip }) => {
  const load = async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    cv.getContext("2d").drawImage(img, 0, 0);
    return { data: cv.getContext("2d").getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const A = await load(a);
  const Bimg = await load(b);
  const C = await load(c);
  const cw = A.w, ch = A.h;
  const lumaA = (i) => 0.2126 * A.data[i] + 0.7152 * A.data[i + 1] + 0.0722 * A.data[i + 2];
  const lumaC = (i) => 0.2126 * C.data[i] + 0.7152 * C.data[i + 1] + 0.0722 * C.data[i + 2];
  const chroma = (data, i) => {
    const r = data[i], g = data[i + 1], bl = data[i + 2];
    return (Math.max(r, g, bl) - Math.min(r, g, bl)) / 255;
  };
  const diffAt = (i) => Math.max(
    Math.abs(A.data[i] - Bimg.data[i]),
    Math.abs(A.data[i + 1] - Bimg.data[i + 1]),
    Math.abs(A.data[i + 2] - Bimg.data[i + 2]),
  );
  const ringPad = Math.max(6, Math.round(46 * scale));
  const st = stands.map((s) => ({
    name: s.name,
    fx: s.footPx.x - clip.x,
    fy: s.footPx.y - clip.y,
    hx: s.headPx.x - clip.x,
    hy: s.headPx.y - clip.y,
    hPx: Math.abs(s.footPx.y - s.headPx.y),
    ndc: s.footNdc,
    uvYCenter: s.uvYCenter,
    distH: s.distH,
  }));
  const win = st.map((s) => {
    const halfW = 0.65 * s.hPx + ringPad + 6;
    return {
      x0: Math.max(0, Math.floor(s.fx - halfW)),
      x1: Math.min(cw - 1, Math.ceil(s.fx + halfW)),
      y0: Math.max(0, Math.floor(Math.min(s.hy, s.fy) - ringPad - 6)),
      y1: Math.min(ch - 1, Math.ceil(Math.max(s.hy, s.fy) + ringPad + 6)),
    };
  });
  // 1) Roh-Masken je Stand (nur im eigenen Fenster) + 3x3-Opening.
  const masks = win.map((w) => {
    const bw = w.x1 - w.x0 + 1;
    const bh = w.y1 - w.y0 + 1;
    const raw = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      const gy = w.y0 + y;
      for (let x = 0; x < bw; x++) {
        const i = (gy * cw + w.x0 + x) * 4;
        if (diffAt(i) > 10) raw[y * bw + x] = 1;
      }
    }
    const er = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let all = 1;
        for (let dy = -1; dy <= 1 && all; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= bw || yy >= bh || !raw[yy * bw + xx]) { all = 0; break; }
          }
        }
        er[y * bw + x] = all;
      }
    }
    const di = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let any = 0;
        for (let dy = -1; dy <= 1 && !any; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && er[yy * bw + xx]) { any = 1; break; }
          }
        }
        di[y * bw + x] = any;
      }
    }
    return { w, bw, bh, m: di };
  });
  // Globale Maske (fremde Figuren) fuer die Ring-Ausnahme.
  const global = new Uint8Array(cw * ch);
  for (const k of masks) {
    for (let y = 0; y < k.bh; y++) {
      for (let x = 0; x < k.bw; x++) {
        if (k.m[y * k.bw + x]) global[(k.w.y0 + y) * cw + k.w.x0 + x] = 1;
      }
    }
  }
  const chamfer = (m, bw, bh) => {
    const d = new Float32Array(bw * bh);
    const BIG = 1e6;
    for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : BIG;
    const S2 = Math.SQRT2;
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const i = y * bw + x;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (y > 0) v = Math.min(v, d[i - bw] + 1);
        if (x > 0 && y > 0) v = Math.min(v, d[i - bw - 1] + S2);
        if (x < bw - 1 && y > 0) v = Math.min(v, d[i - bw + 1] + S2);
        d[i] = v;
      }
    }
    for (let y = bh - 1; y >= 0; y--) {
      for (let x = bw - 1; x >= 0; x--) {
        const i = y * bw + x;
        let v = d[i];
        if (x < bw - 1) v = Math.min(v, d[i + 1] + 1);
        if (y < bh - 1) v = Math.min(v, d[i + bw] + 1);
        if (x < bw - 1 && y < bh - 1) v = Math.min(v, d[i + bw + 1] + S2);
        if (x > 0 && y < bh - 1) v = Math.min(v, d[i + bw - 1] + S2);
        d[i] = v;
      }
    }
    return d;
  };
  const pct = (arr, p) => {
    if (!arr.length) return null;
    const s = [...arr].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
  };
  const mean = (arr) => (arr.length ? arr.reduce((a2, b2) => a2 + b2, 0) / arr.length : null);
  const r3 = (v) => (v === null || v === undefined ? null : +v.toFixed(4));
  const out = [];
  for (let k = 0; k < masks.length; k++) {
    const { w, bw, bh, m } = masks[k];
    const d = chamfer(m, bw, bh); // Distanz AUSSERHALB zur Maske (Ring)
    const inv = new Uint8Array(bw * bh);
    for (let q2 = 0; q2 < inv.length; q2++) inv[q2] = m[q2] ? 0 : 1;
    const dIn = chamfer(inv, bw, bh); // Distanz INNEN zur Nicht-Maske (Detail-Erosion)
    const body = [], bodyChroma = [];
    const ring = [], ringChroma = [];
    const inner = [];
    const edge = [];
    let nearWhite = 0;
    const ringLo = 31 * scale, ringHi = 45 * scale;
    for (let y = 0; y < bh; y++) {
      const gy = w.y0 + y;
      for (let x = 0; x < bw; x++) {
        const gx = w.x0 + x;
        const i = (gy * cw + gx) * 4;
        const li = y * bw + x;
        const dist = d[li];
        if (m[li]) {
          const l = lumaA(i);
          body.push(l);
          bodyChroma.push(chroma(A.data, i));
          if (Math.min(A.data[i], A.data[i + 1], A.data[i + 2]) >= 200) nearWhite++;
          if (dIn[li] > 2 * scale) inner.push(l);
          const isEdge = !(x > 0 && m[li - 1]) || !(x < bw - 1 && m[li + 1])
            || !(y > 0 && m[li - bw]) || !(y < bh - 1 && m[li + bw]);
          if (isEdge) edge.push(l);
        } else if (dist >= ringLo && dist <= ringHi && !global[gy * cw + gx]) {
          ring.push(lumaC(i));
          ringChroma.push(chroma(C.data, i));
        }
      }
    }
    if (body.length < 30 || ring.length < 20) {
      out.push({ ...st[k], pixels: body.length, ringPixels: ring.length, fehlt: "zu wenig Maske/Ring" });
      continue;
    }
    const bodyMed = pct(body, 0.5);
    const ringMed = pct(ring, 0.5);
    const ringMean = mean(ring);
    const bodyP90 = pct(body, 0.9);
    const bodyMean = mean(body);
    const iMean = mean(inner);
    const iStd = inner.length
      ? Math.sqrt(inner.reduce((s2, v) => s2 + (v - iMean) ** 2, 0) / inner.length)
      : null;
    const dLuma = Math.abs(bodyMean - ringMean);
    const dChroma = Math.abs(mean(bodyChroma) - mean(ringChroma));
    const dEdge = bodyP90 - ringMean;
    const dLumaEdge = Math.abs(dEdge);
    const within10 = body.filter((v) => Math.abs(v - ringMed) <= 10).length / body.length;
    out.push({
      ...st[k],
      pixels: body.length,
      ringPixels: ring.length,
      bodyMed: r3(bodyMed),
      bodyMean: r3(bodyMean),
      bodyP90: r3(bodyP90),
      bodyMax: r3(pct(body, 1)),
      ringMed: r3(ringMed),
      ringMean: r3(ringMean),
      dMed: r3(bodyMed - ringMed),
      dEdge: r3(dEdge),
      dLuma: r3(dLuma),
      dChroma: r3(dChroma),
      dSep: r3(Math.max(dLuma, dChroma, dLumaEdge)),
      innerStd: r3(iStd),
      within10: r3(within10),
      edgeLuma: r3(pct(edge, 0.5)),
      nearWhite,
    });
  }
  return { stands: out, imgW: cw, imgH: ch };
};

/** Bildebene: lumaMean, Near-White %, Michelson (P98-P02)/(P98+P02). */
const IMG_METRICS_FN = async ({ url }) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  const cv = document.createElement("canvas");
  cv.width = img.width;
  cv.height = img.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height);
  const hist = new Float64Array(256);
  let sum = 0, nearWhite = 0;
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    const b = Math.min(255, Math.max(0, Math.round(l)));
    hist[b]++;
    sum += l;
    if (Math.min(data[o], data[o + 1], data[o + 2]) >= 200) nearWhite++;
  }
  let acc = 0, p02 = 0, p98 = 255;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= 0.02 * n) { p02 = b; break; }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= 0.98 * n) { p98 = b; break; }
  }
  const michelson = p98 + p02 > 0 ? (p98 - p02) / (p98 + p02) : 0;
  return {
    w: width, h: height,
    lumaMean: +(sum / n).toFixed(2),
    nearWhitePct: +(nearWhite / n * 100).toFixed(2),
    p02, p98,
    michelson: +michelson.toFixed(4),
  };
};

/** Kontaktbogen im Page-Kontext: Zeilen = Klassen, Spalten = Staende (2x). */
const CONTACT_FN = async ({ rows, cols, tileW, tileH }) => {
  const cv = document.createElement("canvas");
  cv.width = cols * tileW;
  cv.height = rows.length * tileH + 8;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#101018";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.font = "12px monospace";
  ctx.fillStyle = "#e8e8f0";
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const y = r * tileH + 8;
    ctx.fillText(row.label, 4, y + 12);
    for (let c2 = 0; c2 < row.tiles.length; c2++) {
      const t = row.tiles[c2];
      if (!t) continue;
      const img = new Image();
      img.src = t.url;
      await img.decode();
      const sx = Math.max(0, Math.round(t.x));
      const sy = Math.max(0, Math.round(t.y));
      const sw = Math.max(2, Math.round(t.w));
      const sh = Math.max(2, Math.round(t.h));
      ctx.drawImage(img, sx, sy, sw, sh, c2 * tileW + 2, y + 14, tileW - 4, tileH - 16);
    }
  }
  return cv.toDataURL("image/png");
};

async function ladePlaywright() {
  try { return require("playwright"); } catch { return require("/usr/lib/node_modules/playwright"); }
}


// ------------------------------------------------- Beleg im Zielmassstab (K3)
/** 12 dunkle Klassen in den Laternenkreis setzen (Radius 1,7..2,2 m < 2,45 m). */
const BELEG_FN = ({ count, darkTypes }) => {
  const B = window.__lf3dBillboards;
  const L = B.mesh.material.uniforms.uLantern.value;
  const list = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = 1.7 + 0.5 * ((i % 3) / 2);
    list.push({
      x: L.x + Math.cos(a) * r, z: L.z + Math.sin(a) * r,
      type: darkTypes[i % darkTypes.length], facing: i % 4, frame: 0,
    });
  }
  B.setInstanceOverride(list);
  return { lantern: { x: +L.x.toFixed(2), z: +L.z.toFixed(2) }, instanzen: list.length, radiusM: [1.7, 2.2] };
};

/** Ist-Groesse der gesetzten Instanzen (Anteil Bildhoehe) + Held. */
const FIG_FN = () => {
  const D = window.__lf3dBillboardAtlasDebug;
  const T = D.THREE;
  const B = window.__lf3dBillboards;
  const cam = D.camera();
  const L = B.mesh.material.uniforms.uLantern.value;
  const m4 = new T.Matrix4();
  const a = new T.Vector3();
  const q = new T.Quaternion();
  const s = new T.Vector3();
  const list = [];
  for (let i = 0; i < B.mesh.count; i++) {
    B.mesh.getMatrixAt(i, m4);
    m4.decompose(a, q, s);
    const foot = new T.Vector3(a.x, a.y, a.z).project(cam);
    const head = new T.Vector3(a.x, a.y + Math.abs(s.y), a.z).project(cam);
    list.push({
      distH: +Math.hypot(a.x - L.x, a.z - L.z).toFixed(2),
      frac: +(Math.abs(head.y - foot.y) / 2).toFixed(4),
      ndcX: +foot.x.toFixed(3), ndcY: +foot.y.toFixed(3),
    });
  }
  const imKreis = list.filter((f) => f.distH <= 2.45);
  const imBild = imKreis.filter((f) => Math.abs(f.ndcX) <= 1 && Math.abs(f.ndcY) <= 1);
  const band = imBild.filter((f) => f.frac >= 0.06 && f.frac <= 0.08).length;
  const hero = window.__lf3d.kamera.hero();
  return {
    anzahl: list.length, imKreis: imKreis.length, imBild: imBild.length,
    band68: band, fracMin: Math.min(...imBild.map((f) => f.frac)),
    fracMax: Math.max(...imBild.map((f) => f.frac)),
    heroFrac: hero.heightFrac, heroRendered: hero.rendered,
    pass: imBild.length >= 10 && band >= Math.min(10, imBild.length)
      && typeof hero.heightFrac === "number" && hero.heightFrac >= 0.08 && hero.heightFrac <= 0.10,
    figuren: list,
  };
};

// ------------------------------------------------------------------ main
const result = {
  lane: LANE,
  tag: argTag,
  erzeugtAm: new Date().toISOString(),
  methode:
    "dist/, ?sim=bind, Kamera game; setInstanceOverride 4 Staende/Klasse; A/B/C-Diff-Maske; " +
    "Ring 31..45 px um Koerper, fremde Masken aus; Luma 8-bit sRGB; dEdge = P90(Koerper) - Ring-Mittel.",
  rendererString: null,
  rendererValid: false,
  extColorBufferFloat: null,
  stwRender: { ...STAND_DEF },
  jsErrors: [],
  klassen: {},
  klassenListe: [],
  klassenAlbedo: null,
  albedoSchwelle: null,
  fallbackKlassen: [],
  aufloesungen: {},
  m25: {},
  gates: null,
};
let prevResos = {};
if (argMerge && existsSync(join(OUTDIR, "probe.json"))) {
  try {
    const prev = JSON.parse(readFileSync(join(OUTDIR, "probe.json"), "utf-8"));
    result.rendererString = prev.rendererString ?? result.rendererString;
    result.rendererValid = prev.rendererValid ?? result.rendererValid;
    result.extColorBufferFloat = prev.extColorBufferFloat ?? result.extColorBufferFloat;
    result.klassenListe = prev.klassenListe?.length ? prev.klassenListe : result.klassenListe;
    result.klassenAlbedo = prev.klassenAlbedo ?? result.klassenAlbedo;
    result.albedoSchwelle = prev.albedoSchwelle ?? result.albedoSchwelle;
    result.fallbackKlassen = prev.fallbackKlassen ?? result.fallbackKlassen;
    result.klassenZahl = prev.klassenZahl ?? result.klassenZahl;
    result.atlasKlassenZahl = prev.atlasKlassenZahl ?? result.atlasKlassenZahl;
    result.bindRest = prev.bindRest ?? result.bindRest;
    prevResos = prev.aufloesungen ?? {};
    result.m25 = { ...(prev.m25 ?? {}), ...result.m25 };
  } catch (e) { console.warn("[probe] --merge fehlgeschlagen:", e); }
}


/** Albedo-Luma je Atlas-Block aus dem CPU-Canvas (unabhaengig vom Shader):
 *  Mittel ueber alle Alpha-Pixel der 4x4-Zellen, sRGB- und linear-Luma.
 *  Grundlage der Klassifikation dunkel/hell (K1-Schwelle, datengetrieben). */
const ALBEDO_FN = () => {
  const A = window.__lf3dBillboardAtlas;
  const blocks = A.blocks;
  const cols = 4, rows = 4;
  // Atlas ist eine RGBA8-DataTexture (image = {data,width,height}); Canvas nur
  // als Fallback (aeltere Bake-Pfade).
  const src = A.texture?.image ?? A.canvas;
  let img, W, H;
  if (src && src.data && src.width) { img = src.data; W = src.width; H = src.height; }
  else {
    W = src.width; H = src.height;
    img = src.getContext("2d").getImageData(0, 0, W, H).data;
  }
  const cellW = W / (blocks * cols);
  const cellH = H / (blocks * rows);
  const perBlock = [];
  for (let b = 0; b < blocks * blocks; b++) {
    const bx = b % blocks, by = Math.floor(b / blocks);
    let n = 0, srgb = 0, lin = 0;
    for (let dir = 0; dir < rows; dir++) {
      for (let frame = 0; frame < cols; frame++) {
        const x0 = Math.round((bx * cols + frame) * cellW);
        const y0 = Math.round((by * rows + dir) * cellH);
        const x1 = Math.round((bx * cols + frame + 1) * cellW);
        const y1 = Math.round((by * rows + dir + 1) * cellH);
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * W + x) * 4;
            if (img[i + 3] < 128) continue;
            const r = img[i] / 255, g = img[i + 1] / 255, bl = img[i + 2] / 255;
            const s = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
            srgb += s;
            lin += 0.2126 * Math.pow(r, 2.2) + 0.7152 * Math.pow(g, 2.2) + 0.0722 * Math.pow(bl, 2.2);
            n++;
          }
        }
      }
    }
    perBlock.push(n > 0 ? { n, srgb: srgb / n, lin: lin / n } : { n: 0, srgb: null, lin: null });
  }
  return perBlock;
};

/** Schwellwert aus der gemessenen Verteilung (2-Means auf log(Luma), Start
 *  min/max, 64 Iterationen) — dieselbe Regel wie billboardClassAlbedoThreshold
 *  in src/render3d/billboards.ts, hier unabhaengig aus dem Atlas-Canvas
 *  gemessen. Rueckgabe = geometrisches Mittel der Centroids. */
function albedoSchwelle(lumas) {
  const v = lumas.filter((x) => typeof x === "number" && x > 0).sort((a, b) => a - b);
  if (v.length < 4) return { threshold: 0, c0: 0, c1: 0 };
  let c0 = Math.log(v[0]), c1 = Math.log(v[v.length - 1]);
  for (let it = 0; it < 64; it++) {
    let s0 = 0, n0 = 0, s1 = 0, n1 = 0;
    for (const x of v) {
      const l = Math.log(x);
      if (Math.abs(l - c0) <= Math.abs(l - c1)) { s0 += l; n0++; } else { s1 += l; n1++; }
    }
    if (n0 === 0 || n1 === 0) return { threshold: 0, c0: 0, c1: 0 };
    const a = s0 / n0, b = s1 / n1;
    if (Math.abs(a - c0) < 1e-9 && Math.abs(b - c1) < 1e-9) { c0 = a; c1 = b; break; }
    c0 = a; c1 = b;
  }
  return { threshold: Math.exp((c0 + c1) / 2), c0: Math.exp(c0), c1: Math.exp(c1) };
}

/** Inkrementell schreiben: ein Timeout darf die bereits gemessenen
 *  Aufloesungen nicht verlieren (Vorlane verlor Lauf 3 komplett). */
function persist() {
  const json = JSON.stringify(result, null, 2);
  writeFileSync(join(OUTDIR, "probe.json"), json);
  writeFileSync(join(SHOTDIR, `m11-helligkeit-h5-${argTag}-probe.json`), json);
}

const port = 8300 + Math.floor(Math.random() * 300); // wie kante-groesse: nicht 6665-6669
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", join(ROOT, "dist")], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let browser = null;
let vite = null;

/** Clip-Box (Seiten-px) um alle 4 Staende. */
function clipBox(read, W, H) {
  const s = Math.max(1, H / 720);
  const ringPad = 46 * s;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const inst of read.instanzen) {
    const hPx = Math.abs(inst.footPx.y - inst.headPx.y);
    const halfW = 0.65 * hPx + ringPad + 8;
    x0 = Math.min(x0, inst.footPx.x - halfW);
    x1 = Math.max(x1, inst.footPx.x + halfW);
    y0 = Math.min(y0, Math.min(inst.footPx.y, inst.headPx.y) - ringPad - 10);
    y1 = Math.max(y1, Math.max(inst.footPx.y, inst.headPx.y) + ringPad + 10);
  }
  const cx0 = Math.max(0, Math.floor(x0));
  const cy0 = Math.max(0, Math.floor(y0));
  const cx1 = Math.min(W, Math.ceil(x1));
  const cy1 = Math.min(H, Math.ceil(y1));
  return { x: cx0, y: cy0, width: Math.max(2, cx1 - cx0), height: Math.max(2, cy1 - cy0) };
}

try {
  const { chromium } = await ladePlaywright();
  browser = await chromium.launch({
    args: ["--use-angle=gles-egl", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });

  // ---------------------------------------------------------- Minute 0 (dist)
  for (const R of RESOS.filter((r) => !argResos || argResos.includes(r.name))) {
    const context = await browser.newContext({
      viewport: { width: R.viewport[0], height: R.viewport[1] },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) {
        result.jsErrors.push(`console: ${m.text().slice(0, 300)}`);
      }
    });
    const entry = `${base}/render3d/index.html?res=${R.resParam}&sim=bind`;
    await page.goto(entry, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(
      () => window.__lf3dBillboardAtlas && window.__lf3dBillboardAtlas.sheetsReady === true,
      null, { timeout: 45000 },
    );
    if (R.method === "setResolution") {
      await page.evaluate((r) => window.__lf3d.setResolution(r[0], r[1]), [R.w, R.h]);
    }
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
      result.extColorBufferFloat = await page.evaluate(() => {
        try {
          const gl = window.__lf3dBillboardAtlasDebug.renderer().getContext();
          return !!gl.getExtension("EXT_color_buffer_float");
        } catch { return null; }
      });
    }
    const scan = await page.evaluate(SCAN_FN);
    if (!result.klassenAlbedo || Object.keys(result.klassenAlbedo).length === 0) {
      const perBlock = await page.evaluate(ALBEDO_FN);
      const klassenAlbedo = {};
      for (const s of scan) {
        if (!s.classId || s.fallback) continue;
        const a = perBlock[s.block];
        if (!a || a.n === 0) continue;
        klassenAlbedo[s.classId] = { block: s.block, srgb: +a.srgb.toFixed(4), lin: +a.lin.toFixed(5), pixels: a.n };
      }
      const sch = albedoSchwelle(Object.values(klassenAlbedo).map((k) => k.srgb));
      result.klassenAlbedo = klassenAlbedo;
      result.albedoSchwelle = {
        srgb: +sch.threshold.toFixed(4),
        centroidDunkel: +sch.c0.toFixed(4),
        centroidHell: +sch.c1.toFixed(4),
        klassenDunkel: Object.keys(klassenAlbedo).filter((c) => klassenAlbedo[c].srgb < sch.threshold).sort(),
        klassenHell: Object.keys(klassenAlbedo).filter((c) => klassenAlbedo[c].srgb >= sch.threshold).sort(),
      };
      console.log(`[probe] Albedo-Schwelle sRGB ${sch.threshold.toFixed(4)} (${(sch.threshold * 255).toFixed(1)}/255, Centroids ${sch.c0.toFixed(3)}/${sch.c1.toFixed(3)}, dunkel ${(result.albedoSchwelle.klassenDunkel || []).length})`);
    }
    let typen = scan.filter((s) => !s.fallback && s.classId);
    if (argTypen) typen = typen.filter((s) => argTypen.includes(s.classId));
    if (argLimit > 0) typen = typen.slice(0, argLimit);
    if (result.klassenListe.length === 0) {
      result.klassenListe = typen.map((t) => ({ classId: t.classId, type: t.type, block: t.block, quadM: +t.quadM.toFixed(3), hover: t.hover }));
      result.klassenZahl = typen.length;
      result.atlasKlassenZahl = scan.filter((s) => s.classId).length;
      result.fallbackKlassen = scan.filter((s) => s.fallback || !s.classId).map((s) => `type${s.type}`);
      // Vorbedingung bind-rest: Klassen mit eigenem Sheet-Block zaehlen.
      result.bindRest = {
        echteKlassen: scan.filter((s) => s.classId && !s.fallback).map((s) => s.classId),
        fallback: result.fallbackKlassen,
      };
    }
    const resEntry = { entry, viewport: `${R.viewport[0]}x${R.viewport[1]}`, buffer: `${R.w}x${R.h}`, methode: R.method, stand: {}, szene: null };
    // Szenen-1x-Shot (echte Minute 0, ohne Override) fuer G5/G4-Bildwerte.
    const scenePath = join(OUTDIR, `szene-${R.name}-${argTag}.png`);
    await page.screenshot({ path: scenePath });
    resEntry.szene = {
      png: scenePath,
      ...(await page.evaluate(IMG_METRICS_FN, { url: `data:image/png;base64,${readFileSync(scenePath).toString("base64")}` })),
    };
    if (R.name === "1280x720" || R.name === "2560x1600") {
      writeFileSync(join(SHOTDIR, `m11-helligkeit-h5-${argTag}-szene-${R.name}.png`), readFileSync(scenePath));
    }
    // K3-Beleg im Zielmassstab: >=10 dunkle Gegner im Laternenkreis (6-8 %
    // Bildhoehe) + eine HELLE Klasse einzeln (Vorher/Nachher).
    if (R.name === "1280x720" && result.albedoSchwelle) {
      const dunkelIds = new Set(result.albedoSchwelle.klassenDunkel ?? []);
      const darkTypes = scan.filter((s) => s.classId && !s.fallback && dunkelIds.has(s.classId)
        && s.quadM >= 1.0 && s.quadM <= 1.3).map((s) => s.type);
      const hellInfo = scan.find((s) => s.classId === "skeleton") ?? scan.find((s) => s.classId === "wisp");
      if (darkTypes.length > 0) {
        const setz = await page.evaluate(BELEG_FN, { count: 12, darkTypes });
        await page.evaluate(SETTLE_FN, 6);
        const fig = await page.evaluate(FIG_FN);
        const belegPath = join(OUTDIR, `beleg-dunkel-${argTag}.png`);
        await page.screenshot({ path: belegPath });
        writeFileSync(join(SHOTDIR, `m11-helligkeit-h5-${argTag}-beleg-dunkel-1280x720.png`), readFileSync(belegPath));
        resEntry.beleg = { png: belegPath, ...setz, figuren: fig };
        console.log(`[beleg] dunkel: ${fig.imBild}/${fig.anzahl} im Bild, Band 6-8 %: ${fig.band68}, frac ${fig.fracMin}..${fig.fracMax}, Held ${fig.heroFrac} → PASS=${fig.pass}`);
        if (fig.imBild < 10 || fig.band68 < Math.min(10, fig.imBild)) console.warn("[beleg] Zielmassstab NICHT erreicht (dokumentieren, nicht schoenrechnen)");
        if (hellInfo) {
          await page.evaluate(({ type }) => {
            const B = window.__lf3dBillboards;
            const L = B.mesh.material.uniforms.uLantern.value;
            const cam = window.__lf3dBillboardAtlasDebug.camera();
            const dx = cam.position.x - L.x, dz = cam.position.z - L.z;
            const d = Math.hypot(dx, dz) || 1;
            B.setInstanceOverride([{ x: L.x + (dx / d) * 1.2, z: L.z + (dz / d) * 1.2, type, facing: 0, frame: 0 }]);
          }, { type: hellInfo.type });
          await page.evaluate(SETTLE_FN, 6);
          const hellPath = join(OUTDIR, `beleg-hell-${argTag}.png`);
          await page.screenshot({ path: hellPath });
          writeFileSync(join(SHOTDIR, `m11-helligkeit-h5-${argTag}-beleg-hell-${hellInfo.classId}.png`), readFileSync(hellPath));
          resEntry.belegHell = { png: hellPath, classId: hellInfo.classId };
          console.log(`[beleg] helle Klasse: ${hellInfo.classId} → ${hellPath}`);
        }
      }
    }
    await page.evaluate(() => window.__lf3dBillboards.setInstanceOverride(null));
    await page.evaluate(SETTLE_FN, 2);
    const kontaktRows = [];
    for (const info of typen) {
      const plan = await page.evaluate(PLAN_FN, { type: info.type, dofTarget: 0.35 });
      await page.evaluate(SETTLE_FN, 4);
      const read = await page.evaluate(READ_FN);
      const clip = clipBox(read, read.buffer.w, read.buffer.h);
      const tag = `${info.classId}-${R.name}`;
      const fileA = join(OUTDIR, `${tag}-A.png`);
      const fileB = join(OUTDIR, `${tag}-B.png`);
      const fileC = join(OUTDIR, `${tag}-C.png`);
      await page.screenshot({ path: fileA, clip });
      await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = false; });
      await page.evaluate(SETTLE_FN, 2);
      await page.screenshot({ path: fileB, clip });
      await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = false; });
      await page.evaluate(SETTLE_FN, 1);
      await page.screenshot({ path: fileC, clip });
      await page.evaluate(() => {
        window.__lf3dBillboards.mesh.visible = true;
        window.__lf3dBillboards.shadows.visible = true;
      });
      const stands = STAND_NAMES.map((name, i) => ({
        name, ...(read.instanzen[i] ?? {}), distH: plan.stands[i]?.distH ?? null,
      }));
      const meas = await page.evaluate(MEASURE_FN, {
        a: `data:image/png;base64,${readFileSync(fileA).toString("base64")}`,
        b: `data:image/png;base64,${readFileSync(fileB).toString("base64")}`,
        c: `data:image/png;base64,${readFileSync(fileC).toString("base64")}`,
        stands: stands.map((s) => ({
          name: s.name,
          footPx: s.footPx, headPx: s.headPx,
          footNdc: s.footNdc, uvYCenter: s.uvYCenter, distH: s.distH,
        })),
        scale: R.h / 720,
        clip,
      });
      const per = {};
      for (const s of meas.stands) per[s.name] = s;
      resEntry.stand[info.classId] = {
        type: info.type, plan: { dofDepth: plan.dofDepth, dofUvY: plan.dofUvY, lantern: plan.lantern },
        clip, stands: per, pngs: { a: fileA, b: fileB, c: fileC },
      };
      // Kontaktbogen-Zeile (1280x720): alle 4 Staende, 2x-Crop.
      if (R.name === "1280x720") {
        kontaktRows.push({
          label: info.classId,
          tiles: meas.stands.map((s) => {
            const inst = read.instanzen[STAND_NAMES.indexOf(s.name)];
            if (!inst) return null;
            const hPx = Math.abs(inst.footPx.y - inst.headPx.y);
            const w = Math.max(24, hPx * 1.1);
            return {
              url: `data:image/png;base64,${readFileSync(fileA).toString("base64")}`,
              x: inst.footPx.x - clip.x - w / 2,
              y: Math.min(inst.footPx.y, inst.headPx.y) - clip.y - 6,
              w, h: hPx + 12,
            };
          }),
        });
      }
      console.log(
        `[${R.name} ${info.classId}] ` +
        STAND_NAMES.map((n) => {
          const s = per[n];
          return s?.dMed === undefined ? `${n}:?` : `${n}: dMed ${s.dMed} dEdge ${s.dEdge} (${s.bodyMed}/${s.ringMed})`;
        }).join(" | "),
      );
    }
    await page.evaluate(() => window.__lf3dBillboards.setInstanceOverride(null));
    if (R.name === "1280x720" && kontaktRows.length > 0) {
      const dataUrl = await page.evaluate(CONTACT_FN, {
        rows: kontaktRows, cols: 4, tileW: 170, tileH: 150,
      });
      const bow = join(SHOTDIR, `m11-helligkeit-h5-${argTag}-kontaktbogen.png`);
      writeFileSync(bow, Buffer.from(dataUrl.split(",")[1], "base64"));
      resEntry.kontaktbogen = bow;
    }
    result.aufloesungen[R.name] = resEntry;
    persist();
    await page.evaluate(UNFREEZE_FN);
    await context.close();
  }

  if (argMerge) {
    for (const R of Object.keys(prevResos)) {
      const old = prevResos[R], cur = result.aufloesungen[R];
      if (!cur) { result.aufloesungen[R] = old; continue; }
      result.aufloesungen[R] = {
        ...old, ...cur,
        stand: { ...(old.stand ?? {}), ...(cur.stand ?? {}) },
      };
    }
    persist();
  }

  // ---------------------------------------------------------- m25 (Gedraenge)
  const M25 = argSkipM25 ? [] : [{ name: "1280x720", w: 1280, h: 720 }, { name: "2560x1600", w: 2560, h: 1600 }];
  const M25_PORT = 6600 + Math.floor(Math.random() * 200);
  vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(M25_PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: ROOT, stdio: ["ignore", "ignore", "ignore"] });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${M25_PORT}/src/render3d/index.html`);
      if (r.ok) break;
    } catch { /* noch nicht bereit */ }
    await new Promise((res2) => setTimeout(res2, 250));
  }
  const m25base = `http://127.0.0.1:${M25_PORT}`;
  for (const R of M25) {
    const context = await browser.newContext({ viewport: { width: R.w, height: R.h }, deviceScaleFactor: 1 });
    await context.route("**/src/render3d/main.ts*", (route) =>
      route.fulfill({ status: 200, contentType: "text/javascript", body: `import "${m25base}/src/render3d/zielszene.ts";\n` }));
    const page = await context.newPage();
    page.on("pageerror", (e) => result.jsErrors.push(`m25 pageerror: ${String(e).slice(0, 300)}`));
    await page.goto(`${m25base}/src/render3d/index.html?zielszene=m25`, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => Boolean(window.__lf3dz), null, { timeout: 60000 });
    await page.evaluate((r) => window.__lf3dz.setResolution(r[0], r[1]), [R.w, R.h]);
    await page.evaluate(SETTLE_FN, 60);
    const inv = await page.evaluate(() => window.__lf3dz.inventory());
    const count = await page.evaluate(() => window.__lf3dBillboards?.mesh?.count ?? -1);
    const fileA = join(OUTDIR, `m25-${R.name}-A.png`);
    const fileB = join(OUTDIR, `m25-${R.name}-B.png`);
    const fileC = join(OUTDIR, `m25-${R.name}-C.png`);
    await page.screenshot({ path: fileA });
    await page.evaluate(() => { window.__lf3dBillboards.mesh.visible = false; });
    await page.evaluate(SETTLE_FN, 2);
    await page.screenshot({ path: fileB });
    await page.evaluate(() => { window.__lf3dBillboards.shadows.visible = false; });
    await page.evaluate(SETTLE_FN, 1);
    await page.screenshot({ path: fileC });
    await page.evaluate(() => {
      window.__lf3dBillboards.mesh.visible = true;
      window.__lf3dBillboards.shadows.visible = true;
    });
    const meas = await page.evaluate(MEASURE_FN, {
      a: `data:image/png;base64,${readFileSync(fileA).toString("base64")}`,
      b: `data:image/png;base64,${readFileSync(fileB).toString("base64")}`,
      c: `data:image/png;base64,${readFileSync(fileC).toString("base64")}`,
      stands: [{
        name: "alle", footPx: { x: R.w / 2, y: R.h }, headPx: { x: R.w / 2, y: 0 },
        footNdc: { x: 0, y: -1 }, uvYCenter: 0.5, distH: null,
      }],
      scale: R.h / 720,
      clip: { x: 0, y: 0 },
    });
    const img = await page.evaluate(IMG_METRICS_FN, { url: `data:image/png;base64,${readFileSync(fileA).toString("base64")}` });
    result.m25[R.name] = {
      enemyCount: count, inventory: inv?.enemyCount ?? null,
      alle: meas.stands[0], bild: img,
      pngs: { a: fileA, b: fileB, c: fileC },
    };
    if (R.name === "1280x720") writeFileSync(join(SHOTDIR, `m11-helligkeit-h5-${argTag}-m25-1280x720.png`), readFileSync(fileA));
    if (R.name === "2560x1600") writeFileSync(join(SHOTDIR, `m11-helligkeit-h5-${argTag}-m25-2560x1600.png`), readFileSync(fileA));
    persist();
    console.log(`[m25 ${R.name}] n=${count} dMed=${meas.stands[0].dMed} dEdge=${meas.stands[0].dEdge} lumaMean=${img.lumaMean}`);
    await context.close();
  }
} catch (err) {
  result.jsErrors.push(String(err).slice(0, 800));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  if (vite) {
    vite.kill("SIGTERM");
    await new Promise((res2) => {
      if (vite.exitCode !== null) return res2();
      const t = setTimeout(res2, 2000);
      vite.once("close", () => { clearTimeout(t); res2(); });
    });
  }
}

// -------------------------------------------------------------- Gates (K4)
/** Vergleich gegen <lane>/vorher/probe.json (nur bei --tag != vorher). */
function gates(before, after) {
  const resos = ["1280x720", "2560x1600"];
  const out = { G1: [], G1b: [], G1c: [], G1d: [], G2: [], G3: null, G4: [], G5: [], fails: [] };
  for (const R of resos) {
    const aRes = after.aufloesungen?.[R];
    const bRes = before.aufloesungen?.[R];
    if (!aRes || !bRes) continue;
    for (const cls of Object.keys(aRes.stand)) {
      const a = aRes.stand[cls], b = bRes.stand[cls];
      if (!a || !b) continue;
      for (const st of ["lichtrand", "dunkel"]) {
        const sa = a.stands[st], sb = b.stands[st];
        if (!sa || !sb || sa.dMed === undefined || sb.dMed === undefined) continue;
        out.G1.push({ res: R, cls, stand: st, dMed: sa.dMed, dMedVorher: sb.dMed, pass: sa.dMed >= 10 });
        out.G1.push({ res: R, cls, stand: st, dEdge: sa.dEdge, dEdgeVorher: sb.dEdge, pass: sa.dEdge >= 26, art: "dEdge" });
        out.G1b.push({ res: R, cls, stand: st, std: sa.innerStd, stdVorher: sb.innerStd, pass: (sa.innerStd ?? 0) >= (sb.innerStd ?? 0) - 0.5 });
        // G1d gilt NUR fuer Klassen OHNE schon vorhandenen Einbruch
        // (vorher: laternenkreis >= lichtrand). Nacht-Floor-Klassen werden
        // gelistet und in G6 bewertet (Briefing).
        if (st === "dunkel") out.G1d.push({
          res: R, cls,
          laterne: a.stands.laternenkreis?.bodyMed, lichtrand: a.stands.lichtrand?.bodyMed,
          laterneVorher: b.stands.laternenkreis?.bodyMed, lichtrandVorher: b.stands.lichtrand?.bodyMed,
          pass: (b.stands.laternenkreis?.bodyMed !== undefined && b.stands.lichtrand?.bodyMed !== undefined
            && b.stands.laternenkreis.bodyMed >= b.stands.lichtrand.bodyMed)
            ? ((a.stands.laternenkreis?.bodyMed ?? 0) >= (a.stands.lichtrand?.bodyMed ?? 0) - 2)
            : null,
        });
        // G1c nur cultist + bogzombie, alle 3 Fokus-Staende, 1280x720.
        if (R === "1280x720" && (cls === "cultist" || cls === "bogzombie")) {
          out.G1c.push({ cls, stand: st, edge: sa.edgeLuma, edgeVorher: sb.edgeLuma, pass: (sa.edgeLuma ?? 0) >= (sb.edgeLuma ?? 0) - 1 });
        }
      }
      for (const st of ["lichtrand", "dunkel", "dof-oben"]) {
        const sa = a.stands[st];
        if (!sa || sa.bodyMed === undefined) continue;
        out.G2.push({ res: R, cls, stand: st, bodyMed: sa.bodyMed, ringMed: sa.ringMed, pass: sa.bodyMed >= sa.ringMed });
      }
    }
  }
  for (const R of ["640x360"]) {
    const aRes = after.aufloesungen?.[R];
    if (!aRes) continue;
    for (const cls of Object.keys(aRes.stand)) {
      for (const st of ["lichtrand", "dunkel", "dof-oben"]) {
        const sa = aRes.stand[cls].stands[st];
        if (!sa || sa.bodyMed === undefined) continue;
        out.G2.push({ res: R, cls, stand: st, bodyMed: sa.bodyMed, ringMed: sa.ringMed, pass: sa.bodyMed >= sa.ringMed });
      }
    }
  }
  const m25a = after.m25?.["1280x720"]?.alle, m25b = before.m25?.["1280x720"]?.alle;
  if (m25a && m25b) {
    out.G3 = { dMed: m25a.dMed, dMedVorher: m25b.dMed, pass: m25a.dMed >= m25b.dMed + 5 };
  }
  // G4 Neon: silLuma max (Figurpixel, 8-bit/255 <= 0,55) + Near-White Bildanteil
  let silMax = 0;
  for (const R of resos) {
    const r = after.aufloesungen?.[R];
    if (!r) continue;
    for (const cls of Object.keys(r.stand)) {
      for (const st of STAND_NAMES) {
        const m = r.stand[cls].stands[st]?.bodyMean;
        if (typeof m === "number" && m > silMax) silMax = m;
      }
    }
    const sz = r.szene;
    if (sz) out.G4.push({ res: R, nearWhitePct: sz.nearWhitePct, pass: sz.nearWhitePct <= 4.16 });
    // G4: Laternenkreis-Stand ohne NEUE Near-White-Pixel auf den Figuren
    const bRes = before.aufloesungen?.[R];
    for (const cls of Object.keys(r.stand)) {
      const aN = r.stand[cls].stands.laternenkreis?.nearWhite;
      const bN = bRes?.stand?.[cls]?.stands?.laternenkreis?.nearWhite;
      if (typeof aN !== "number" || typeof bN !== "number") continue;
      out.G4.push({ res: R, cls, stand: "laternenkreis", nearWhiteFigur: aN, nearWhiteVorher: bN, pass: aN <= bN });
    }
  }
  for (const R of Object.keys(after.m25 ?? {})) {
    const sz = after.m25[R]?.bild;
    if (sz) out.G4.push({ res: `m25 ${R}`, nearWhitePct: sz.nearWhitePct, pass: sz.nearWhitePct <= 4.16 });
  }

  // R1 NEU (Lead-Entscheidung dieser Lane, 2026-12-02): im UNBELICHTETEN
  // Stand "dunkel" gilt Koerper-Median - Ring-Median >= 8; in BELICHTETEN
  // Staenden (laternenkreis/lichtrand/dof-oben) gilt dEdge =
  // P90(Koerper) - Ring-Mittel >= 8. Begruendung (gemessen in der Vorlane):
  // der beleuchtete Boden liegt mit 64..71/255 selbst in der Post-Schulter,
  // ein Koerper ueber Ring+8 muesste dort Selbstbeleuchtung sein (AD-FAIL).
  out.R1 = out.R1 || [];
  out.R1h5 = [];
  for (const R of resos) {
    const aRes = after.aufloesungen?.[R];
    if (!aRes) continue;
    for (const cls of Object.keys(aRes.stand)) {
      const lum = albedo[cls]?.srgb;
      const dunkel = typeof lum === "number" ? lum < sch : null;
      if (dunkel !== true) continue; // Tor gilt fuer die dunklen Klassen
      for (const st of STAND_NAMES) {
        const sa = aRes.stand[cls].stands[st];
        if (!sa) continue;
        const wert = st === "dunkel" ? sa.dMed : sa.dEdge;
        if (typeof wert !== "number") continue;
        out.R1h5.push({
          res: R, cls, stand: st, mass: st === "dunkel" ? "dMed" : "dEdge",
          wert: +wert.toFixed(2), bodyMed: sa.bodyMed, ringMed: sa.ringMed,
          pass: wert >= 8,
        });
      }
    }
  }
  const r1h5pass = out.R1h5.filter((e) => e.pass).length;
  out.R1h5summe = {
    geprueft: out.R1h5.length, bestanden: r1h5pass,
    quote: out.R1h5.length ? +(r1h5pass / out.R1h5.length).toFixed(3) : null,
    pass: out.R1h5.length > 0 && r1h5pass / out.R1h5.length >= 0.8,
  };
  // AD-Korridor (K4): bodyMed <= ringMed+25 UND bodyMed <= 110 in ALLEN
  // Staenden/Klassen; helle Klassen bytegleich (Faktor 1,0, Median +-0.5).
  out.ADkorridor = [];
  out.hellBytegleich = [];
  const HELL_PIN = ["wisp", "skeleton", "bogzombie"];
  for (const R of resos) {
    const aRes = after.aufloesungen?.[R];
    if (!aRes) continue;
    for (const cls of Object.keys(aRes.stand)) {
      for (const st of STAND_NAMES) {
        const sa = aRes.stand[cls].stands[st];
        if (!sa || typeof sa.bodyMed !== "number") continue;
        out.ADkorridor.push({
          res: R, cls, stand: st, bodyMed: sa.bodyMed, ringMed: sa.ringMed,
          dRing: +(sa.bodyMed - sa.ringMed).toFixed(2),
          pass: sa.bodyMed <= sa.ringMed + 25 && sa.bodyMed <= 110,
        });
        if (HELL_PIN.includes(cls)) {
          const sb = before.aufloesungen?.[R]?.stand?.[cls]?.stands?.[st];
          if (typeof sb?.bodyMed !== "number") continue;
          out.hellBytegleich.push({
            res: R, cls, stand: st, bodyMed: sa.bodyMed, vorher: sb.bodyMed,
            delta: +(sa.bodyMed - sb.bodyMed).toFixed(2),
            pass: Math.abs(sa.bodyMed - sb.bodyMed) <= 0.5,
          });
        }
      }
    }
  }
  out.ADkorridorSumme = {
    geprueft: out.ADkorridor.length,
    fails: out.ADkorridor.filter((e) => !e.pass).length,
    pass: out.ADkorridor.length > 0 && out.ADkorridor.every((e) => e.pass),
  };
  out.hellSumme = {
    geprueft: out.hellBytegleich.length,
    fails: out.hellBytegleich.filter((e) => !e.pass).length,
    pass: out.hellBytegleich.length > 0 && out.hellBytegleich.every((e) => e.pass),
  };

  out.silLumaMaxP98 = silMax;
  out.G4.push({ res: "silLumaMax", silLumaMax: +(silMax / 255).toFixed(3), pass: silMax <= 0.55 * 255 });
  // G5 Stimmung
  for (const R of ["1280x720", "2560x1600", "640x360"]) {
    const a = after.aufloesungen?.[R]?.szene, b = before.aufloesungen?.[R]?.szene;
    if (!a) continue;
    out.G5.push({
      res: R, lumaMean: a.lumaMean, lumaMeanVorher: b?.lumaMean ?? null,
      michelson: a.michelson, michelsonVorher: b?.michelson ?? null,
      pass: a.lumaMean >= 50 && a.lumaMean <= 75 && (b === undefined || a.michelson >= b.michelson - 0.005),
    });
  }
  for (const R of Object.keys(after.m25 ?? {})) {
    const a = after.m25[R]?.bild, b = before.m25?.[R]?.bild;
    if (!a) continue;
    const pass = b && b.lumaMean >= 72 ? a.lumaMean <= b.lumaMean + 3 : a.lumaMean <= 75;
    out.G5.push({ res: `m25 ${R}`, lumaMean: a.lumaMean, lumaMeanVorher: b?.lumaMean ?? null, pass });
  }
  const allPass = (arr) => arr.every((e) => e.pass !== false);
  out.summary = {
    G1: allPass(out.G1), G1b: allPass(out.G1b), G1c: allPass(out.G1c),
    G1d: allPass(out.G1d.filter((e) => e.pass !== null)),
    G2: allPass(out.G2), G3: out.G3?.pass ?? null, G4: allPass(out.G4), G5: allPass(out.G5),
    R1dunkel: out.R1dunkel.every((k) => k.pass),
    R1h5: out.R1h5summe?.pass ?? null,
    ADkorridor: out.ADkorridorSumme?.pass ?? null,
    hellBytegleich: out.hellSumme?.pass ?? null,
  };
  for (const [k, v] of Object.entries(out.summary)) if (!v) out.fails.push(k);
  return out;
}

const vorherPath = join(EVID, "vorher", "probe.json");
if (argTag !== "vorher" && existsSync(vorherPath)) {
  try { result.gates = gates(JSON.parse(readFileSync(vorherPath, "utf-8")), result); }
  catch (e) { result.gates = { fehler: String(e) }; }
}

const resosGemessen = Object.keys(result.aufloesungen);
result.pass = result.rendererValid && result.jsErrors.length === 0
  && resosGemessen.includes("1280x720") && resosGemessen.includes("2560x1600");
persist();
console.log(`JSON: ${join(OUTDIR, "probe.json")}`);

console.log(`[probe] renderer: ${result.rendererString} (EXT_color_buffer_float=${result.extColorBufferFloat})`);
console.log(`[probe] jsErrors: ${result.jsErrors.length}${result.jsErrors.length ? " → " + result.jsErrors[0] : ""}`);
console.log(`[probe] Klassen: ${result.klassenZahl} real / ${result.fallbackKlassen?.length ?? 0} Fallback`);
console.log(`[probe] Szene lumaMean: ${RESOS.map((R) => `${R.name}=${result.aufloesungen[R.name]?.szene?.lumaMean}`).join(" ")}`);
if (result.gates) console.log(`[probe] Gates: ${JSON.stringify(result.gates.summary)} fails=${JSON.stringify(result.gates.fails)}`);
console.log(`[probe] PASS=${result.pass} → ${join(OUTDIR, "probe.json")}`);
if (!result.pass) process.exitCode = 1;

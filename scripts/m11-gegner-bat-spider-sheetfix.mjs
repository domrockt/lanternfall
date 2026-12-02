// m11-gegner-bat-spider-sheetfix.mjs
//
// Lane m11-assets-gegner-bat-spider-lesbar K1/K2 — Produkt-Werkzeug (kein
// Messwerkzeug): bringt die Forge-Sheets von bat und spider am VORHANDENEN
// Kontaktbogen-Ableger in Ordnung (kein Re-Forge, kein Rezept-Bake).
//
//   node scripts/m11-gegner-bat-spider-sheetfix.mjs --type bat
//   node scripts/m11-gegner-bat-spider-sheetfix.mjs --type spider
//
// Hebel (Vorbild m10-chaos-silhouettes K2: 1-px Kontur + 1-px Lichtkante oben):
//  bat    — Membran als eigene Wertstufe (>= 8 Luma unter Rumpf) + 1-px
//           Alpha-Crease in der Fluegelwurzel (Band 42-80 % der Figurhoehe)
//  spider — 8 Beine (4 je Seite) mit Knie und Fuss, 2 px breit (Lichtkante
//           oben + Kernfarbe), hinter dem Rumpf verankert
//  beide  — 1-px Lichtkante auf der Oberseite, 1-px dunkle Kontur unten/seitlich
//
// Zellraster (96 px, 4x4), framesSource/dirsSource und sheet.json bleiben
// UNVERAENDERT — nur Pixelfarben/Alpha innerhalb der Zellen.
//
// KEIN flock (Pixelarbeit, keine FPS-/Echtzeitmessung).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { decodePng, encodePngRgba } from "./m11-sheet-hardalpha.mjs";
import {
  readCell, writeCell, alphaMask, cellBBox, components, opening, dilate,
  luma, typeMetrics, typeGates, extremityStats, wingRuns,
} from "./m11-gegner-bat-spider-probe.mjs";

const CELL = 96;
const REPO = resolve(process.env.LF_REPO ?? new URL("..", import.meta.url).pathname);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-assets-gegner-bat-spider-lesbar");
const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : d;
};

const px = (cell, i) => {
  const j = i * 4;
  return [cell[j], cell[j + 1], cell[j + 2]];
};
const setPx = (cell, i, r, g, b, a = 255) => {
  const j = i * 4;
  cell[j] = Math.max(0, Math.min(255, Math.round(r)));
  cell[j + 1] = Math.max(0, Math.min(255, Math.round(g)));
  cell[j + 2] = Math.max(0, Math.min(255, Math.round(b)));
  cell[j + 3] = a;
};
const scale = (cell, i, k) => {
  const [r, g, b] = px(cell, i);
  setPx(cell, i, r * k, g * k, b * k);
};
/** Aufhellen Richtung Weiss (Lichtkante), Faktor 0..1. */
const lighten = (cell, i, f) => {
  const [r, g, b] = px(cell, i);
  setPx(cell, i, r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f);
};
const med = (arr) => (arr.length ? arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)] : 0);

function toneStats(cell, mask) {
  const all = [];
  const body = [];
  const dark = [];
  for (let i = 0; i < CELL * CELL; i++) {
    if (!mask[i]) continue;
    const l = luma(...px(cell, i));
    all.push(l);
    if (l >= 46) body.push(l);
    else dark.push(l);
  }
  return { all: med(all), body: med(body), dark: med(dark), nBody: body.length, nDark: dark.length };
}

/** Silhouette 1 px nach innen (Kante). */
function edgeRing(mask) {
  const ring = new Uint8Array(CELL * CELL);
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const i = y * CELL + x;
      if (!mask[i]) continue;
      if (x === 0 || y === 0 || x === CELL - 1 || y === CELL - 1 ||
        !mask[i - 1] || !mask[i + 1] || !mask[i - CELL] || !mask[i + CELL]) ring[i] = 1;
    }
  }
  return ring;
}

/** Aussenraum (Flood-Fill von den Zellraendern durch transparente Pixel).
 *  Nur dort darf eine Lichtkante sitzen — ein gefraster Crease im Inneren
 *  ist KEIN Aussenrand (sonst weisse Schlange auf dem Bauch, Anlauf 1). */
function outsideMask(mask) {
  const out = new Uint8Array(CELL * CELL);
  const stack = [];
  const push = (x, y) => {
    const i = y * CELL + x;
    if (mask[i] || out[i]) return;
    out[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < CELL; x++) { push(x, 0); push(x, CELL - 1); }
  for (let y = 0; y < CELL; y++) { push(0, y); push(CELL - 1, y); }
  while (stack.length) {
    const i = stack.pop();
    const x = i % CELL;
    const y = (i - x) / CELL;
    if (x > 0) push(x - 1, y);
    if (x < CELL - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < CELL - 1) push(x, y + 1);
  }
  return out;
}

// ── bat ────────────────────────────────────────────────────────────────────
/**
 * Membran = dunkler Ton-Cluster (L < 46), der die Silhouette an einer Seite
 * erreicht (Fluegel sitzt aussen). Opening r=2 entfernt die 1-2 px breite
 * Umrisslinie; Komponenten >= 40 px gelten als Flaeche.
 *
 * Befund K1 (2026-12-02): der Fluegel ist in ALLEN Ansichten vorhanden, aber
 * im Seitenprofil als dunkle Flaeche flach an den Rumpf gelegt. Deshalb
 * Ton-Trennung + 1-px-Crease statt Neuzeichnen/Paste (Paste aus der Frontzelle
 * ergab einen blockigen Kasten, verworfen).
 */
function batMembrane(cell, mask, bb) {
  const dark = new Uint8Array(CELL * CELL);
  for (let i = 0; i < CELL * CELL; i++) {
    if (!mask[i]) continue;
    if (luma(...px(cell, i)) < 46) dark[i] = 1;
  }
  const core = opening(dark, 2);
  const mem = new Uint8Array(CELL * CELL);
  let comps = 0;
  for (const c of components(core, 40)) {
    const touchesSide = c.x0 <= bb.x0 + 8 || c.x1 >= bb.x1 - 8;
    const coversAll = (c.x1 - c.x0 + 1) > 0.8 * bb.w && (c.y1 - c.y0 + 1) > 0.8 * bb.h;
    if (!touchesSide || coversAll) continue;
    comps++;
    for (let y = c.y0; y <= c.y1; y++) {
      for (let x = c.x0; x <= c.x1; x++) {
        const i = y * CELL + x;
        if (core[i]) mem[i] = 1;
      }
    }
  }
  let share = 0;
  for (let i = 0; i < CELL * CELL; i++) if (mem[i]) share++;
  // Front-/Rueckansicht: dort ist die Membran HELL (kein dunkler Cluster) —
  // dann ist der Fluegel der Vorsprung ausserhalb des Rumpfkerns im Band.
  if (share < 0.06 * bb.n) {
    const body = opening(mask, 7);
    const cb = cellBBox(body);
    const yA = bb.y0 + Math.round(0.40 * bb.h);
    const yB = bb.y0 + Math.round(0.82 * bb.h);
    for (let y = yA; y <= yB; y++) {
      for (let x = bb.x0; x <= bb.x1; x++) {
        const i = y * CELL + x;
        if (!mask[i] || body[i]) continue;
        if (x < cb.x0 - 1 || x > cb.x1 + 1) mem[i] = 1;
      }
    }
    share = 0;
    for (let i = 0; i < CELL * CELL; i++) if (mem[i]) share++;
    if (share >= 0.03 * bb.n) comps = Math.max(comps, 2);
  }
  return { mem, comps };
}

export function fixBatCell(cell) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { view: "leer" };
  const st = toneStats(cell, mask);
  const { mem, comps } = batMembrane(cell, mask, bb);
  const target = Math.max(18, st.body - 14);
  let memPx = 0;
  for (let i = 0; i < CELL * CELL; i++) {
    if (!mem[i]) continue;
    memPx++;
    const l = luma(...px(cell, i));
    if (l > target) scale(cell, i, target / Math.max(1, l));
  }
  // Fluegelwurzel als 1-px dunkle Kontur (NICHT transparent: der Alpha-Schnitt
  // las sich als herausgeschnittenes Loch, s. Verwerfen-Notiz in der Lane-Doku).
  const y0 = bb.y0 + Math.round(0.42 * bb.h);
  const y1 = bb.y0 + Math.round(0.8 * bb.h);
  const edgeTarget = Math.max(8, target * 0.45);
  let carved = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = 1; x < CELL - 1; x++) {
      const i = y * CELL + x;
      if (!mem[i] || !mask[i]) continue;
      let border = false;
      for (const q of [i - 1, i + 1, i - CELL, i + CELL]) {
        if (mask[q] && !mem[q]) border = true;
      }
      if (!border) continue;
      const l = luma(...px(cell, i));
      if (l > edgeTarget) scale(cell, i, edgeTarget / Math.max(1, l));
      carved++;
    }
  }
  // Direkte Ton-Trennung (G2b-Definition): Rumpf-Median - Membran-Median.
  const memVals = [];
  const bodyVals = [];
  const m2 = alphaMask(cell);
  for (let i = 0; i < CELL * CELL; i++) {
    if (!m2[i]) continue;
    (mem[i] ? memVals : bodyVals).push(luma(...px(cell, i)));
  }
  const sep = +(med(bodyVals) - med(memVals)).toFixed(1);
  return {
    view: bb.w / bb.h >= 0.8 ? "front" : "side",
    memPx, memShare: +(memPx / Math.max(1, bb.n) * 100).toFixed(1),
    comps, edgePx: carved, toneSep: sep, bodyTone: +st.body.toFixed(1), target: +target.toFixed(1),
  };
}

// ── spider ─────────────────────────────────────────────────────────────────
function strokeLine(cell, mask, x0, y0, x1, y1, width, rim, base) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  const pts = [];
  for (;;) {
    pts.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  let nx = -(y1 - y0) / len;
  let ny = (x1 - x0) / len;
  if (ny > 0) { nx = -nx; ny = -ny; } // w=0 liegt oben
  let painted = 0;
  for (const [cx, cy] of pts) {
    for (let w = 0; w < width; w++) {
      const x2 = Math.round(cx + nx * w);
      const y2 = Math.round(cy + ny * w);
      if (x2 < 1 || y2 < 1 || x2 >= CELL - 1 || y2 >= CELL - 1) continue;
      const i = y2 * CELL + x2;
      if (mask[i]) continue; // Figur nicht uebermalen
      const c = w === 0 ? rim : base;
      setPx(cell, i, c[0], c[1], c[2]);
      painted++;
    }
  }
  return painted;
}

export function fixSpiderCell(cell) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { legs: 0 };
  const st = toneStats(cell, mask);
  // Rumpf (Kern) fuer Anker und Radius.
  const core = opening(mask, 6);
  const cb = cellBBox(core);
  const R = Math.max(cb.w, cb.h) / 2;
  const baseTone = 27; // Luma Ziel Beingrund (dunkles Slate)
  const rimTone = Math.min(180, st.body + 22);
  const rgbAtLuma = (i, l) => {
    const [r, g, b] = px(cell, i);
    const cur = Math.max(1, luma(r, g, b));
    const k = l / cur;
    return [Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)];
  };
  let bright = -1;
  let darkIdx = -1;
  let bl = -1;
  let dl = 1e9;
  for (let i = 0; i < CELL * CELL; i++) {
    if (!mask[i]) continue;
    const l = luma(...px(cell, i));
    if (l > bl) { bl = l; bright = i; }
    if (l < dl && l > 8) { dl = l; darkIdx = i; }
  }
  const rim = rgbAtLuma(darkIdx >= 0 ? darkIdx : bright, baseTone); // Bein = EINE dunkle Form
  const rimHi = rgbAtLuma(bright, rimTone);
  const coreCol = rgbAtLuma(darkIdx >= 0 ? darkIdx : bright, baseTone);
  const cx = cb.cx;
  const cy = cb.cy + R * 0.05;
  let legs = 0;
  // 4 Beine je Seite: Winkel von oben-auswaerts bis unten-auswaerts, Knie
  // ueber dem Rumpf, Fuss auf der Standlinie (bbox.y1) — Silhouette wird
  // dadurch "gezaehnt" statt kreisrund.
  const ANGLES = [-50, -24, 2, 28];
  for (const k of [-1, 1]) {
    for (let i = 0; i < ANGLES.length; i++) {
      const th = (ANGLES[i] * Math.PI) / 180;
      const ox = Math.cos(th) * k;
      const oy = Math.sin(th);
      const rootX = Math.round(cx + ox * R * 0.5);
      const rootY = Math.round(cy + oy * R * 0.5);
      const kneeX = Math.round(cx + ox * R * 1.22);
      const kneeY = Math.round(cy + oy * R * 0.95 - R * 0.12);
      const footX = Math.round(Math.min(bb.x1 - 1, Math.max(bb.x0 + 1, kneeX + k * R * 0.10)));
      const footY = Math.min(bb.y1 - 1, Math.round(kneeY + R * (0.72 + i * 0.07)));
      strokeLine(cell, mask, rootX, rootY, kneeX, kneeY, 3, rim, coreCol);
      strokeLine(cell, alphaMask(cell), kneeX, kneeY, footX, footY, 2, rim, coreCol);
      legs++;
    }
  }
  return { legs, R: +R.toFixed(1), core: { w: cb.w, h: cb.h }, rimTone: +rimTone.toFixed(1) };
}

// ── gemeinsame Lichtkante/Kontur ───────────────────────────────────────────
/** 1 px Lichtkante auf obenliegenden Aussenrandpixeln, 1 px dunkle Kontur
 *  unten/seitlich. Nur gegen den AUSSENRAUM (keine Lichtkante an inneren
 *  Creases/Hohlraeumen). */
export function rimAndContour(cell, { rim = 0.34, contour = 0.55, outside = null } = {}) {
  const mask = alphaMask(cell);
  const ring = edgeRing(mask);
  // Aussenraum VOR dem Crease-Schnitt berechnen, sonst fliesst der Flood-Fill
  // in den 1-px-Spalt und malt Lichtkanten in die Figur (Anlauf 2/3).
  const out = outside ?? outsideMask(mask);
  const rimIdx = new Set();
  const cIdx = new Set();
  for (let y = 1; y < CELL - 1; y++) {
    for (let x = 1; x < CELL - 1; x++) {
      const i = y * CELL + x;
      if (!ring[i]) continue;
      if (out[i - CELL]) rimIdx.add(i);
      if (out[i + CELL] || out[i - 1] || out[i + 1]) cIdx.add(i);
    }
  }
  for (const i of rimIdx) lighten(cell, i, rim);
  for (const i of cIdx) {
    if (!mask[i]) continue;
    const [r, g, b] = px(cell, i);
    if (luma(r, g, b) < 20) continue;
    scale(cell, i, contour);
  }
  return { rimPx: rimIdx.size, contourPx: cIdx.size };
}

// ── Pipeline ───────────────────────────────────────────────────────────────
function fixType(type) {
  const path = resolve(REPO, `public/v2/enemies/${type}/atlas.png`);
  const img = decodePng(readFileSync(path));
  const before = typeMetrics(img);
  const report = [];
  /** Zellen einer Zeile fixen (Bat: Lichtkante/Kontur am Ende). */
  const fixRow = (row) => {
    for (let col = 0; col < 4; col++) {
      const cell = readCell(img, row, col);
      if (!cellBBox(alphaMask(cell)).n) continue;
      const outside = outsideMask(alphaMask(cell));
      const info = type === "bat" ? fixBatCell(cell) : fixSpiderCell(cell);
      // Spinne: Beine sind duenne dunkle Formen — keine Lichtkante darauf
      // (sie wuerde die 2-3-px-Glieder in helle Umrisse verwandeln).
      const rc = type === "spider" ? rimAndContour(cell, { outside, rim: 0 }) : rimAndContour(cell, { outside });
      writeCell(img, row, col, cell);
      report.push({ row, col, ...info, ...rc });
    }
  };
  if (type === "bat") {
    for (const row of [0, 1, 2]) fixRow(row);
    // Zeile 3 = exakter Spiegel von Zeile 1 (sheet.json-Vertrag).
    for (let col = 0; col < 4; col++) {
      const src = readCell(img, 1, col);
      const dst = new Uint8ClampedArray(CELL * CELL * 4);
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          const si = (y * CELL + x) * 4;
          const di = (y * CELL + (CELL - 1 - x)) * 4;
          dst.set(src.subarray(si, si + 4), di);
        }
      }
      writeCell(img, 3, col, dst);
    }
    report.push({ row: 3, col: "*", mirrorOfRow: 1 });
  } else {
    for (let row = 0; row < 4; row++) fixRow(row);
  }
  writeFileSync(path, encodePngRgba(img.width, img.height, img.rgba));
  const after = typeMetrics(img);
  return {
    type, path,
    before: { atlas: before.atlas },
    after: { atlas: after.atlas, gates: typeGates(after, type) },
    cells: after.cells.filter((c) => !c.empty).map((c) => ({
      rc: `${c.row}/${c.col}`, runs: c.wingRuns, tone: c.wingTone.delta,
      ext: c.extremities, asp: c.bbox.aspect, med: c.luma.median, rough: c.roughness,
    })),
    report,
  };
}

const types = (arg("type", "both") === "both" ? ["bat", "spider"] : [arg("type", "bat")]);
mkdirSync(EVIDENCE, { recursive: true });
const out = { lane: "m11-assets-gegner-bat-spider-lesbar", at: new Date().toISOString(), repo: REPO, types: {} };
for (const t of types) out.types[t] = fixType(t);
writeFileSync(`${EVIDENCE}/sheetfix-${Date.now()}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.types, null, 1));

// m11-gegner-bat-spider-sheetfix.mjs
//
// Lane m11-assets-gegner-bat-spider-lesbar K1/K2 — Produkt-Werkzeug (kein
// Messwerkzeug): bringt die Forge-Sheets von bat und spider am VORHANDENEN
// Kontaktbogen-Ableger in Ordnung (kein Re-Forge, kein Rezept-Bake).
//
//   node scripts/m11-gegner-bat-spider-sheetfix.mjs --type bat
//   node scripts/m11-gegner-bat-spider-sheetfix.mjs --type spider
//   node scripts/m11-gegner-bat-spider-sheetfix.mjs --type bat --preview
//
// Hebel (Vorbild m10-chaos-silhouettes K2: 1-px Kontur + 1-px Lichtkante):
//  bat    — Zeilen 0/2: Membran als eigene Wertstufe (>= 8 Luma unter Rumpf).
//           Zeile 1 (Seitenansicht): aufgefalteter Fluegel als eigene grosse
//           Alpha-Form mit 6-px-Luft zum Rumpf (G2a braucht 2 Alpha-Gruppen
//           im Band 45-75 %), dunkler als der Rumpf (G2b). Zeile 3 = Spiegel.
//  spider — Zeilen 1/3 (Seitenansicht): 4 Beine sichtbar + 3 ferne Beine,
//           2 px breit (1-px Lichtkante oben + 1-px Kern), Knie und Fuss,
//           gegen die Bodenlinie; Zeilen 0/2: nur wo < 6 Extremitaeten,
//           ein zusaetzliches Hinterbein je Seite.
//  beide  — keine Zellraster-/sheet.json-Aenderung, nur Pixel innerhalb der
//           Zellen. Einmalig auf die Basis anwenden (kein Re-Apply).
//
// KEIN flock (Pixelarbeit, keine FPS-/Echtzeitmessung).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { decodePng, encodePngRgba } from "./m11-sheet-hardalpha.mjs";
import {
  readCell, writeCell, alphaMask, cellBBox, components, opening, dilate, luma,
  typeMetrics, typeGates, extremityStats,
} from "./m11-gegner-bat-spider-probe.mjs";

const CELL = 96;
const N = CELL * CELL;
const REPO = resolve(process.env.LF_REPO ?? new URL("..", import.meta.url).pathname);
const EVIDENCE = resolve(homedir(), "games/.evidence/m11-assets-gegner-bat-spider-lesbar");
const SCRATCH = resolve(homedir(), "tmp/m11-assets-gegner-bat-spider");
const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const has = (n) => process.argv.includes(`--${n}`);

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
const med = (a) => (a.length ? a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)] : 0);

function setPxRGB(cell, i, rgb) {
  setPx(cell, i, rgb[0], rgb[1], rgb[2]);
}

/** Median-RGB der dunkelsten q-Quantile (Typfarbe fuer neue Formen). */
function darkRGB(cell, mask, q = 0.25) {
  const vals = [];
  for (let i = 0; i < N; i++) {
    if (!mask[i]) continue;
    const [r, g, b] = px(cell, i);
    vals.push({ l: luma(r, g, b), r, g, b });
  }
  vals.sort((a, b) => a.l - b.l);
  const take = vals.slice(0, Math.max(1, Math.floor(vals.length * q)));
  const m = (k) => Math.round(take.reduce((s, v) => s + v[k], 0) / take.length);
  return [m("r"), m("g"), m("b")];
}

/** Median-RGB der hellsten q-Quantile (Lichtkante). */
function lightRGB(cell, mask, q = 0.15) {
  const vals = [];
  for (let i = 0; i < N; i++) {
    if (!mask[i]) continue;
    const [r, g, b] = px(cell, i);
    vals.push({ l: luma(r, g, b), r, g, b });
  }
  vals.sort((a, b) => b.l - a.l);
  const take = vals.slice(0, Math.max(1, Math.floor(vals.length * q)));
  const m = (k) => Math.round(take.reduce((s, v) => s + v[k], 0) / take.length);
  return [m("r"), m("g"), m("b")];
}

/** Bresenham-Punkte inkl. Endpunkte. */
function linePts(x0, y0, x1, y1) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  const out = [];
  for (;;) {
    out.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return out;
}

/** 2-px-Glied: w=0 = Lichtkante (oben), w=1 = Kernfarbe. Figur bleibt unberuehrt. */
function limb(cell, mask, pts, base, rim) {
  const len = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) || 1;
  const nxr = -(pts[pts.length - 1][1] - pts[0][1]) / len;
  const nyr = (pts[pts.length - 1][0] - pts[0][0]) / len;
  const nx = nyr > 0 ? -nxr : nxr;
  const ny = nyr > 0 ? -nyr : nyr;
  let painted = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    for (const [cx, cy] of linePts(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1])) {
      for (let w = 0; w < 2; w++) {
        const x = Math.round(cx + nx * w);
        const y = Math.round(cy + ny * w);
        if (x < 1 || y < 1 || x >= CELL - 1 || y >= CELL - 1) continue;
        const i = y * CELL + x;
        if (mask[i]) continue;
        setPxRGB(cell, i, w === 0 ? rim : base);
        painted++;
      }
    }
  }
  return painted;
}

/** Polygon-Scanline-Fill; Pixel mit Figur-Alpha werden NICHT ueberschrieben. */
function fillPoly(cell, mask, pts, rgb) {
  let y0 = CELL;
  let y1 = -1;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  let painted = 0;
  for (let y = Math.max(0, y0); y <= Math.min(CELL - 1, y1); y++) {
    const xs = [];
    for (let k = 0; k < pts.length; k++) {
      const [ax, ay] = pts[k];
      const [bx, by] = pts[(k + 1) % pts.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let m = 0; m + 1 < xs.length; m += 2) {
      const xa = Math.ceil(xs[m]);
      const xb = Math.floor(xs[m + 1]);
      for (let x = xa; x <= xb; x++) {
        if (x < 0 || x >= CELL) continue;
        const i = y * CELL + x;
        if (mask[i]) continue;
        setPxRGB(cell, i, rgb);
        painted++;
      }
    }
  }
  return painted;
}

/** Silhouette 1 px nach innen (Kante). */
function edgeRing(mask) {
  const ring = new Uint8Array(N);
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

/** Aussenraum (Flood-Fill von den Zellraendern durch transparente Pixel). */
function outsideMask(mask) {
  const out = new Uint8Array(N);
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

/** 1-px Lichtkante an obenliegenden Aussenrandpixeln, 1-px dunkle Kontur unten. */
function rimAndContour(cell, { rim = 0.30, contour = 0.6 } = {}) {
  const mask = alphaMask(cell);
  const ring = edgeRing(mask);
  const out = outsideMask(mask);
  const rimIdx = [];
  const cIdx = [];
  for (let y = 1; y < CELL - 1; y++) {
    for (let x = 1; x < CELL - 1; x++) {
      const i = y * CELL + x;
      if (!ring[i]) continue;
      if (out[i - CELL]) rimIdx.push(i);
      if (out[i + CELL] || out[i - 1] || out[i + 1]) cIdx.push(i);
    }
  }
  for (const i of rimIdx) {
    const [r, g, b] = px(cell, i);
    setPx(cell, i, r + (255 - r) * rim, g + (255 - g) * rim, b + (255 - b) * rim);
  }
  for (const i of cIdx) {
    const [r, g, b] = px(cell, i);
    if (luma(r, g, b) < 20) continue;
    setPx(cell, i, r * contour, g * contour, b * contour);
  }
  return { rimPx: rimIdx.length, contourPx: cIdx.length };
}

// ══ bat ════════════════════════════════════════════════════════════════════
/** Zeilen 0/2 (Front/Ruecken): Membran als eigene Wertstufe. */
function batToneSeparation(cell) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { view: "leer" };
  const bodyVals = [];
  for (let i = 0; i < N; i++) if (mask[i]) bodyVals.push(luma(...px(cell, i)));
  const bodyMed = med(bodyVals);
  const mem = new Uint8Array(N);
  const dark = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!mask[i]) continue;
    if (luma(...px(cell, i)) < bodyMed - 4) dark[i] = 1;
  }
  for (const c of components(opening(dark, 2), 30)) {
    const touchesSide = c.x0 <= bb.x0 + 8 || c.x1 >= bb.x1 - 8;
    const coversAll = (c.x1 - c.x0 + 1) > 0.8 * bb.w && (c.y1 - c.y0 + 1) > 0.8 * bb.h;
    if (!touchesSide || coversAll) continue;
    for (let y = c.y0; y <= c.y1; y++) {
      for (let x = c.x0; x <= c.x1; x++) if (dark[y * CELL + x]) mem[y * CELL + x] = 1;
    }
  }
  let share = 0;
  for (let i = 0; i < N; i++) if (mem[i]) share++;
  if (share < 0.04 * bb.n) {
    // Front/Ruecken: Membran ist hell — Fluegel = Vorsprung ausserhalb des Rumpfkerns.
    const core = cellBBox(opening(mask, 7));
    const yA = bb.y0 + Math.round(0.40 * bb.h);
    const yB = bb.y0 + Math.round(0.82 * bb.h);
    for (let y = yA; y <= yB; y++) {
      for (let x = bb.x0; x <= bb.x1; x++) {
        const i = y * CELL + x;
        if (!mask[i] || opening(mask, 7)[i]) continue;
        if (x < core.x0 - 1 || x > core.x1 + 1) mem[i] = 1;
      }
    }
  }
  const target = Math.max(16, bodyMed - 15);
  for (let i = 0; i < N; i++) {
    if (!mem[i]) continue;
    const l = luma(...px(cell, i));
    if (l > target) scale(cell, i, target / Math.max(1, l));
  }
  return { bodyMed: +bodyMed.toFixed(1), target: +target.toFixed(1) };
}

/** Zeile 1 (Seitenansicht): aufgefalteter Fluegel links (Ruecken), 6-px-Luft. */
function batSideWing(cell) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  if (!bb.n) return { wingPx: 0 };
  const cb = cellBBox(opening(mask, 6));
  const x0 = cb.x0;
  const y0 = cb.y0;
  const h = cb.h;
  const P = (kx, ky) => [Math.round(x0 + kx), Math.round(y0 + ky * h)];
  // Schulter-Anker oberhalb des Messbandes (45 %), Form haengt am Ruecken.
  const poly = [
    P(3, 0.30), P(-4, 0.23), P(-13, 0.27), P(-17, 0.40), P(-17, 0.56),
    P(-14, 0.64), P(-16, 0.74), P(-11, 0.69), P(-12, 0.80), P(-7, 0.74),
    P(-6, 0.44),
  ];
  const base = darkRGB(cell, mask, 0.25);
  const hi = lightRGB(cell, mask, 0.10);
  const wingPx = fillPoly(cell, mask, poly, base);
  const m2 = alphaMask(cell);
  // Finger-Streben (dunkler): Schulter -> Zacken-Tips.
  const strut = base.map((v) => Math.round(v * 0.5));
  const shoulder = P(3, 0.30);
  for (const tip of [P(-17, 0.44), P(-15, 0.58), P(-14, 0.66), P(-13, 0.76)]) {
    for (const [x, y] of linePts(shoulder[0], shoulder[1], tip[0], tip[1])) {
      const i = y * CELL + x;
      if (i < 0 || i >= N || m2[i]) continue;
      setPxRGB(cell, i, strut);
    }
  }
  // 1-px Lichtkante nur auf dem oberen Aussenbogen (Schulter -> Fluegelspitze).
  let rimPx = 0;
  for (const [ax, ay] of [P(-4, 0.23), P(-13, 0.27), P(-17, 0.40)]) {
    for (const [x, y] of linePts(shoulder[0], shoulder[1], ax, ay)) {
      const i = y * CELL + x;
      if (i < 0 || i >= N || !m2[i] || mask[i]) continue;
      setPxRGB(cell, i, hi);
      rimPx++;
    }
  }
  return { wingPx, rimPx, core: { x0: cb.x0, y0: cb.y0, w: cb.w, h: cb.h } };
}

// ══ spider ═════════════════════════════════════════════════════════════════
/** Grabspinnen-Grundton (aus den vorhandenen Beinpixeln der Frontzelle). */
const LEG_BASE = [35, 40, 53];
const LEG_HI = [84, 90, 106];
const LEG_DARK = [22, 25, 34];

/** Bein-Satz auf einer Seite (side=-1 links, +1 rechts). */
function spiderLegsSide(cell, side, spec, groundY) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  const cb = cellBBox(opening(mask, 6));
  if (!cb.n) return 0;
  const ground = Math.min(CELL - 3, groundY ?? bb.y1);
  let painted = 0;
  for (const s of spec) {
    const hipX = Math.round(side < 0 ? cb.x0 + 1 : cb.x1 - 1);
    const hipY = Math.round(cb.y0 + cb.h * s.hip);
    const kneeX = Math.round(hipX + side * s.dx);
    const kneeY = Math.round(hipY + (s.dy ?? -2));
    const footX = Math.round(kneeX + side * (s.fx ?? 2));
    const footY = Math.round(Math.min(ground, ground - (s.lift ?? 0)));
    painted += limb3(cell, mask, [[hipX, hipY], [kneeX, kneeY]], 3);
    painted += limb3(cell, alphaMask(cell), [[kneeX, kneeY], [footX, footY]], 2);
  }
  return painted;
}

/** Mehrstufiges Glied (Kern, 1-px Lichtkante oben, 1-px Schatten unten). */
function limb3(cell, mask, pts, width) {
  const len = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) || 1;
  let nx = -(pts[pts.length - 1][1] - pts[0][1]) / len;
  let ny = (pts[pts.length - 1][0] - pts[0][0]) / len;
  if (ny > 0) { nx = -nx; ny = -ny; }
  let painted = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    for (const [cx, cy] of linePts(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1])) {
      for (let w = 0; w < width; w++) {
        const x = Math.round(cx + nx * w);
        const y = Math.round(cy + ny * w);
        if (x < 1 || y < 1 || x >= CELL - 1 || y >= CELL - 1) continue;
        const i = y * CELL + x;
        if (mask[i]) continue;
        const rgb = w === 0 ? LEG_HI : (w === width - 1 && width > 2 ? LEG_DARK : LEG_BASE);
        setPxRGB(cell, i, rgb);
        painted++;
      }
    }
  }
  return painted;
}

/** Seitenansicht: alte Bein-/Flap-Reste unterhalb 42 % entfernen und einen
 *  sauberen 8-Bein-Satz zeichnen (4 nah links, 4 fern rechts). */
/** Bein-Varianten (Suchlauf --variants): Winkel/Laenge/Knie als Zahlenliste.
 *  Erste Variante mit >= 6 Bein-Komponenten in allen 12 Zellen + lesbarem
 *  Bild gewinnt; danach keine Mikro-Edits mehr. */
const LEG_VARIANTS = [
  {
    name: "d1_sechs_abgesetzt",
    detach: true,
    erase: true,
    near: [
      { hip: 0.58, dx: 7, dy: -10, fx: 4, lift: 0 },
      { hip: 0.70, dx: 11, dy: -8, fx: 6, lift: 2 },
      { hip: 0.82, dx: 15, dy: -6, fx: 8, lift: 0 },
    ],
    far: [
      { hip: 0.61, dx: 7, dy: -9, fx: 4, lift: 2 },
      { hip: 0.73, dx: 11, dy: -7, fx: 6, lift: 0 },
      { hip: 0.85, dx: 15, dy: -5, fx: 8, lift: 2 },
    ],
  },
  {
    name: "d2_acht_abgesetzt",
    detach: true,
    erase: true,
    near: [
      { hip: 0.52, dx: 6, dy: -11, fx: 3, lift: 0 },
      { hip: 0.62, dx: 10, dy: -9, fx: 5, lift: 2 },
      { hip: 0.72, dx: 14, dy: -7, fx: 7, lift: 0 },
      { hip: 0.82, dx: 18, dy: -5, fx: 9, lift: 2 },
    ],
    far: [
      { hip: 0.56, dx: 6, dy: -10, fx: 3, lift: 2 },
      { hip: 0.68, dx: 10, dy: -8, fx: 5, lift: 0 },
      { hip: 0.80, dx: 14, dy: -6, fx: 7, lift: 2 },
    ],
  },
  {
    name: "d3_sechs_hoch",
    detach: true,
    erase: true,
    near: [
      { hip: 0.54, dx: 9, dy: -13, fx: 5, lift: 0 },
      { hip: 0.68, dx: 13, dy: -10, fx: 7, lift: 2 },
      { hip: 0.82, dx: 17, dy: -7, fx: 9, lift: 0 },
    ],
    far: [
      { hip: 0.58, dx: 9, dy: -12, fx: 5, lift: 2 },
      { hip: 0.72, dx: 13, dy: -9, fx: 7, lift: 0 },
      { hip: 0.86, dx: 17, dy: -6, fx: 9, lift: 2 },
    ],
  },
  {
    name: "d4_sechs_kurz",
    detach: true,
    erase: true,
    near: [
      { hip: 0.58, dx: 4, dy: -9, fx: 3, lift: 0 },
      { hip: 0.70, dx: 10, dy: -7, fx: 3, lift: 2 },
      { hip: 0.82, dx: 16, dy: -5, fx: 3, lift: 0 },
    ],
    far: [
      { hip: 0.61, dx: 4, dy: -8, fx: 3, lift: 2 },
      { hip: 0.73, dx: 10, dy: -6, fx: 3, lift: 0 },
      { hip: 0.85, dx: 16, dy: -4, fx: 3, lift: 2 },
    ],
  },
];


function eraseOldLimbs(cell) {
  const mask = alphaMask(cell);
  const core = opening(mask, 6);
  const cb = cellBBox(core);
  if (!cb.n) return 0;
  const keep = dilate(core, 3);
  const yFrom = Math.round(cb.y0 + 0.46 * cb.h);
  let removed = 0;
  for (let y = yFrom; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const i = y * CELL + x;
      if (!mask[i] || keep[i]) continue;
      cell[i * 4 + 3] = 0;
      removed++;
    }
  }
  return removed;
}

function spiderSideLegs(cell, col = 0, spec = null) {
  const removed = eraseOldLimbs(cell);
  const mask = alphaMask(cell);
  const core = opening(mask, 6);
  const cb = cellBBox(core);
  if (!cb.n) return { removed, near: 0, far: 0 };
  const bb = cellBBox(mask);
  const ground = bb.y1;
  const alt = (col % 2) * 2;
  const v = spec ?? LEG_VARIANTS[0];
  const near = v.near.map((s, i) => ({ ...s, lift: i % 2 ? 0 : alt }));
  const far = v.far.map((s, i) => ({ ...s, lift: i % 2 ? alt : 0 }));
  const a = spiderLegsSide(cell, -1, near, ground);
  const b = spiderLegsSide(cell, 1, far, ground);
  return { removed, near: a, far: b, ground };
}

/** Rumpfrand in Zeile y auf einer Seite (side=-1 links, +1 rechts). */
function bodyEdgeX(mask, y, side) {
  if (side < 0) {
    for (let x = 0; x < CELL; x++) if (mask[y * CELL + x]) return x;
    return -1;
  }
  for (let x = CELL - 1; x >= 0; x--) if (mask[y * CELL + x]) return x;
  return -1;
}

/** Bein 1 px vor dem Rumpfrand (eigene Komponente, sichtbarer Spalt). */
function detachedLegAt(cell, side, s, ground) {
  const mask = alphaMask(cell);
  const cb = cellBBox(opening(mask, 6));
  if (!cb.n) return 0;
  const hipY = Math.round(cb.y0 + cb.h * s.hip);
  const edge = bodyEdgeX(mask, hipY, side);
  if (edge < 0) return 0;
  const hipX = edge + side * 1;
  const kneeX = hipX + side * s.dx;
  const kneeY = hipY + s.dy;
  const footX = kneeX + side * s.fx;
  const footY = Math.min(ground, ground - (s.lift ?? 0));
  return limb3(cell, alphaMask(cell), [[hipX, hipY], [kneeX, kneeY]], 3)
    + limb3(cell, alphaMask(cell), [[kneeX, kneeY], [footX, footY]], 2);
}

function spiderSideLegsDetached(cell, col, v) {
  // Rumpfrand EINMAL je Bein aus der unveraenderten Maske lesen — sonst
  // wandert der Anker auf die zuvor gezeichneten Beine (Leiter-Effekt).
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  const cb = cellBBox(opening(mask, 6));
  if (!cb.n) return { legs: 0 };
  const ground = bb.y1;
  const plan = [];
  for (const [side, list] of [[-1, v.near], [1, v.far]]) {
    for (const s of list) {
      const hipY = Math.round(cb.y0 + cb.h * s.hip);
      const edge = bodyEdgeX(mask, hipY, side);
      if (edge < 0) continue;
      plan.push({ side, hippX: edge + side * 1, hipY, ...s, lift: s.lift ?? 0 });
    }
  }
  let legs = 0;
  for (const p of plan) {
    const kneeX = p.hippX + p.side * p.dx;
    const kneeY = p.hipY + p.dy;
    const footX = kneeX + p.side * p.fx;
    const footY = Math.min(ground, ground - p.lift);
    legs += limb3(cell, alphaMask(cell), [[p.hippX, p.hipY], [kneeX, kneeY]], 3);
    legs += limb3(cell, alphaMask(cell), [[kneeX, kneeY], [footX, footY]], 3);
  }
  return { legs, near: v.near.length, far: v.far.length };
}

/** Produktions-Pfad K2: alte Gliedmassen weg, 6 abgesetzte Beine (Variante
 *  d4 aus dem Suchlauf --variants: 3 nah + 3 fern, 6-px-Teilung, 3-px-Strich). */
function spiderSideVariant(cell, col) {
  eraseOldLimbs(cell);
  const v = LEG_VARIANTS.find((x) => x.name === "d4_sechs_kurz") ?? LEG_VARIANTS[0];
  return spiderSideLegsDetached(cell, col, v);
}

/** Zeilen 0/2 (Front/Ruecken): nur wo < 6 Extremitaeten, ein fer nes Bein
 *  je Seite 1 px abgesetzt ergaenzen (Hinterbein lugt hinter dem Rumpf vor). */
function spiderFillLegs(cell, col = 0) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  const cb = cellBBox(opening(mask, 6));
  if (!cb.n) return { before: 0, after: 0, added: 0 };
  const before = extremityStats(mask, 3).extremityComponents;
  let after = before;
  let added = 0;
  const cand = [
    { side: -1, hip: 0.52, dx: 5, dy: -6, fx: 4, lift: 0 },
    { side: 1, hip: 0.52, dx: 5, dy: -6, fx: 4, lift: 0 },
    { side: -1, hip: 0.70, dx: 8, dy: -4, fx: 5, lift: 0 },
    { side: 1, hip: 0.70, dx: 8, dy: -4, fx: 5, lift: 0 },
  ];
  const ground = bb.y1;
  for (const s of cand) {
    if (after >= 7 || added >= 2) break;
    const probe = new Uint8ClampedArray(cell);
    detachedLegAt(probe, s.side, s, ground);
    const ext = extremityStats(alphaMask(probe), 3).extremityComponents;
    if (ext > after) {
      detachedLegAt(cell, s.side, s, ground);
      after = ext;
      added++;
    }
  }
  return { before, after, added };
}

/** Bein 1 px vor dem Rumpf beginnend (eigene Komponente, "fernes" Bein). */
function detachedLeg(cell, side, s) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  const cb = cellBBox(opening(mask, 6));
  if (!cb.n) return 0;
  const ground = Math.min(CELL - 3, bb.y1);
  const hipX = Math.round((side < 0 ? bb.x0 : bb.x1) + side * 1);
  const hipY = Math.round(cb.y0 + cb.h * s.hip);
  const kneeX = Math.round(hipX + side * s.dx);
  const kneeY = Math.round(hipY + s.dy);
  const footX = Math.round(kneeX + side * s.fx);
  const footY = Math.round(Math.min(ground, ground - (s.lift ?? 0)));
  const m = alphaMask(cell);
  return limb3(cell, m, [[hipX, hipY], [kneeX, kneeY]], 3)
    + limb3(cell, alphaMask(cell), [[kneeX, kneeY], [footX, footY]], 2);
}


// ══ Pipeline ═══════════════════════════════════════════════════════════════
function fixType(type) {
  const path = resolve(REPO, `public/v2/enemies/${type}/atlas.png`);
  const img = decodePng(readFileSync(path));
  const before = typeMetrics(img);
  const rows = [];
  const fixRow = (row) => {
    for (let col = 0; col < 4; col++) {
      const cell = readCell(img, row, col);
      if (!cellBBox(alphaMask(cell)).n) continue;
      let info;
      if (type === "bat") {
        info = row === 1 ? batSideWing(cell) : batToneSeparation(cell);
      } else {
        info = row === 1 ? spiderSideVariant(cell, col) : spiderFillLegs(cell, col);
      }
      writeCell(img, row, col, cell);
      rows.push({ row, col, ...info });
    }
  };
  if (type === "bat") {
    for (const row of [0, 1, 2]) fixRow(row);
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
    rows.push({ row: 3, col: "*", mirrorOfRow: 1 });
  } else {
    for (const row of [0, 1, 2]) fixRow(row);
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
    rows.push({ row: 3, col: "*", mirrorOfRow: 1 });
  }
  // Wertband halten: Atlas-Median unter 50 -> sanfte Aufhellung (Hue bleibt).
  const m0 = typeMetrics(img);
  let lift = 1;
  if (m0.atlas.median < 50) {
    lift = Math.min(1.5, 50 / Math.max(1, m0.atlas.median));
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const cell = readCell(img, r, c);
        const mk = alphaMask(cell);
        for (let i = 0; i < N; i++) if (mk[i]) scale(cell, i, lift);
        writeCell(img, r, c, cell);
      }
    }
  }
  writeFileSync(path, encodePngRgba(img.width, img.height, img.rgba));
  const after = typeMetrics(img);
  return {
    type, path,
    before: { atlas: before.atlas, gates: typeGates(before, type) },
    after: { atlas: after.atlas, gates: typeGates(after, type), lift: +lift.toFixed(3) },
    cells: after.cells.filter((c) => !c.empty).map((c) => ({
      rc: `${c.row}/${c.col}`, runs: c.wingRuns, tone: c.wingTone.delta,
      ext: c.extremities, asp: c.bbox.aspect, med: c.luma.median, rough: c.roughness,
    })),
    rows,
  };
}


// ── Suchlauf: alle Bein-Varianten in EINEM Lauf rendern und messen ─────────
if (has("variants")) {
  const basePath = arg("baseline", resolve(SCRATCH, "base/spider.png"));
  const baseBuf = readFileSync(basePath);
  const outDir = resolve(SCRATCH, "sweep");
  mkdirSync(outDir, { recursive: true });
  const res = {};
  for (const v of LEG_VARIANTS) {
    const img = decodePng(Buffer.from(baseBuf));
    for (let col = 0; col < 4; col++) {
      const cell = readCell(img, 1, col);
      if (v.erase) eraseOldLimbs(cell);
      if (v.detach) {
        spiderSideLegsDetached(cell, col, v);
      } else {
        spiderSideLegs(cell, col, v);
      }
      writeCell(img, 1, col, cell);
    }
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
    const m = typeMetrics(img);
    const rows = {};
    for (const c of m.cells) {
      if (c.empty) continue;
      rows[`${c.row}/${c.col}`] = { ext: c.extremities, asp: c.bbox.aspect, med: c.luma.median };
    }
    const sideExt = Object.entries(rows).filter(([k]) => k.startsWith("1/")).map(([, c]) => c.ext);
    res[v.name] = { sideExt, minSideExt: Math.min(...sideExt), atlas: m.atlas, cells: rows };
    writeFileSync(resolve(outDir, `${v.name}.png`), encodePngRgba(img.width, img.height, img.rgba));
  }
  writeFileSync(resolve(outDir, "variants.json"), JSON.stringify(res, null, 1));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { sideExt: v.sideExt, minSideExt: v.minSideExt, atlas: v.atlas }])), null, 1));
  process.exit(0);
}

const types = (arg("type", "both") === "both" ? ["bat", "spider"] : [arg("type", "bat")]);
mkdirSync(EVIDENCE, { recursive: true });
const out = { lane: "m11-assets-gegner-bat-spider-lesbar", at: new Date().toISOString(), repo: REPO, types: {} };
for (const t of types) out.types[t] = fixType(t);

if (has("preview")) {
  mkdirSync(SCRATCH, { recursive: true });
  for (const [t, v] of Object.entries(out.types)) {
    console.log(`preview ${t}: ${v.path}`);
  }
}
writeFileSync(`${EVIDENCE}/sheetfix-${Date.now()}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(out.types).map(([t, v]) => [t, { after: v.after }])), null, 1));

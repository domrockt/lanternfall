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
  readCell, writeCell, alphaMask, cellBBox, components, opening, luma,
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
const LEG_BASE = [34, 39, 51];
const LEG_HI = [104, 110, 124];

/** Bein-Satz auf einer Seite (side=-1 links, +1 rechts). */
function spiderLegsSide(cell, side, spec) {
  const mask = alphaMask(cell);
  const bb = cellBBox(mask);
  const cb = cellBBox(opening(mask, 6));
  if (!cb.n) return 0;
  const ground = Math.min(CELL - 3, bb.y1);
  let painted = 0;
  for (const s of spec) {
    const hipX = Math.round(side < 0 ? cb.x0 + 1 : cb.x1 - 1);
    const hipY = Math.round(cb.y0 + cb.h * s.hip);
    const kneeX = Math.round(hipX + side * s.kx);
    const kneeY = Math.round(hipY + s.ky);
    const footX = Math.round(kneeX + side * s.fx);
    const footY = Math.round(Math.min(ground, kneeY + s.fy));
    painted += limb(cell, mask, [[hipX, hipY], [kneeX, kneeY]], LEG_BASE, LEG_HI);
    painted += limb(cell, alphaMask(cell), [[kneeX, kneeY], [footX, footY]], LEG_BASE, LEG_HI);
  }
  return painted;
}

/** Seitenansicht (Zeilen 1/3): 4 nahe Beine links + 3 ferne rechts. */
function spiderSideLegs(cell) {
  const near = [
    { hip: 0.34, kx: 9, ky: -7, fx: 2, fy: 26 },
    { hip: 0.46, kx: 13, ky: -5, fx: 2, fy: 22 },
    { hip: 0.58, kx: 17, ky: -3, fx: 2, fy: 18 },
    { hip: 0.70, kx: 20, ky: -1, fx: 1, fy: 14 },
  ];
  const far = [
    { hip: 0.36, kx: 8, ky: -6, fx: 2, fy: 24 },
    { hip: 0.50, kx: 12, ky: -4, fx: 2, fy: 20 },
    { hip: 0.64, kx: 16, ky: -2, fx: 1, fy: 16 },
  ];
  const a = spiderLegsSide(cell, -1, near);
  const b = spiderLegsSide(cell, 1, far);
  return { near: a, far: b };
}

/** Zeilen 0/2: nur wenn < 6 Extremitaeten, ein Hinterbein je Seite ergaenzen. */
function spiderFillLegs(cell, minWant = 7) {
  const mask = alphaMask(cell);
  const cb = cellBBox(opening(mask, 6));
  const bb = cellBBox(mask);
  if (!cb.n) return { before: 0, after: 0, added: 0 };
  let before = extremityStats(mask, 3).extremityComponents;
  let added = 0;
  const near = [
    { hip: 0.40, kx: 10, ky: -8, fx: 2, fy: 22 },
    { hip: 0.72, kx: 16, ky: -1, fx: 1, fy: 10 },
    { hip: 0.56, kx: 20, ky: -4, fx: 2, fy: 16 },
  ];
  let after = before;
  for (const s of near) {
    if (after >= minWant || added >= 2) break;
    const probe = new Uint8ClampedArray(cell);
    spiderLegsSide(probe, -1, [s]);
    const ext = extremityStats(alphaMask(probe), 3).extremityComponents;
    if (ext > after) {
      spiderLegsSide(cell, -1, [s]);
      after = ext;
      added++;
    }
  }
  return { before, after, added };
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
        info = row === 1 ? spiderSideLegs(cell) : spiderFillLegs(cell);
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

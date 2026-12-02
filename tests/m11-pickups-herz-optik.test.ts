/**
 * Lane m11-render3d-pickups-herz-optik (K4): mechanische Pins für die
 * Herz-Atlas-Zelle (Board #34235: "Herz liest bei 3× als Zwiebel/Laterne").
 *
 * Geprüft wird die GEZEICHNETE Zelle, nicht die Render-BBox (die Halo-BBox
 * hatte den Befund verdeckt): ein Canvas-Stub schreibt jeden `fillRect` der
 * Atlas-Textur auf ein Pixelgitter (Muster tests/fx-light-pickups-chest.test.ts),
 * daraus werden Silhouette, Körper, Deckel/Bodenring und Halo-Abstand gemessen.
 *
 * Gates (in K0 fixiert, docs/lanes/m11-render3d-pickups-herz-optik.md):
 * G2 Deckel (flameBright im oberen Band) ≤ 2 Texel hoch, nicht als Leiste;
 * G3 kein Bodenband (0 Flame-Zeilen unter dem Körper), Spitze ≤ 4 Texel;
 * G4 Körperbreite 11–13 Texel (≈ 52–61 px im Probe-Render, vorher 11/75 px BBox);
 * G5 Halo 1 px ANLIEGEND (0 freistehende FX-Blöcke, Abstand ≤ 1 Texel);
 * plus Zellgeometrie (Fenster x 0..15 der Zelle 3, Höhe 0,9 m) unverändert.
 */
import { describe, expect, it } from "vitest";
import { C, FX_LIGHT, PAL } from "../src/palette";
import {
  PICKUP_CELL,
  PICKUP_CELLS,
  PICKUP_CELL_HEART,
  makePickupAtlasTexture,
  pickupHeightM,
} from "../src/render3d/pickups";

interface Op {
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
}

/** Zeichnet den Pickup-Atlas mit einem Canvas-Stub und liefert alle Ops. */
function recordAtlas(): Op[] {
  const ops: Op[] = [];
  let fill = -1;
  const ctx: Record<string, unknown> = {
    imageSmoothingEnabled: false,
    fillRect: (x: number, y: number, w: number, h: number) => {
      ops.push({ x, y, w, h, color: fill });
    },
  };
  Object.defineProperty(ctx, "fillStyle", {
    get: () => "#000000",
    set: (v: string) => {
      fill = parseInt(String(v).replace("#", ""), 16);
    },
  });
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const g = globalThis as { document?: unknown };
  const prev = g.document;
  g.document = { createElement: () => canvas };
  try {
    makePickupAtlasTexture();
  } finally {
    g.document = prev;
  }
  return ops;
}

const OX = PICKUP_CELL_HEART * PICKUP_CELL; // 96
const W = PICKUP_CELL; // 32

/** Pixelgitter der Herz-Zelle (Index zell-lokal, -1 = leer). */
function heartGrid(ops: Op[]): number[][] {
  const grid: number[][] = Array.from({ length: W }, () => new Array<number>(W).fill(-1));
  for (const op of ops) {
    for (let dy = 0; dy < op.h; dy++) {
      for (let dx = 0; dx < op.w; dx++) {
        const gx = op.x + dx;
        const gy = op.y + dy;
        if (gx < OX || gx >= OX + W || gy < 0 || gy >= W) continue;
        grid[gy][gx - OX] = op.color;
      }
    }
  }
  return grid;
}

const BODY = new Set<number>([C.crimson, C.hotRed, C.emberOrange, C.blood].map((i) => PAL[i]));
const FX = new Set<number>(FX_LIGHT.map((i) => PAL[i]));

interface Profile {
  grid: number[][];
  rows: { y: number; width: number; body: number; x0: number; x1: number }[];
  body: { minX: number; maxX: number; minY: number; maxY: number };
  flameRows: { y: number; span: number }[];
  halo: { maxDist: number; detached: number; pixels: number };
  offPalette: number[];
}

function profile(grid: number[][]): Profile {
  const bodyPts: [number, number][] = [];
  const fxPts: [number, number][] = [];
  const rows: Profile["rows"] = [];
  for (let y = 0; y < W; y++) {
    let width = 0;
    let bodyW = 0;
    let x0 = -1;
    let x1 = -1;
    for (let x = 0; x < W; x++) {
      const c = grid[y][x];
      if (c < 0) continue;
      width++;
      if (x0 < 0) x0 = x;
      x1 = x;
      if (BODY.has(c)) {
        bodyW++;
        bodyPts.push([x, y]);
      } else if (FX.has(c)) fxPts.push([x, y]);
    }
    rows.push({ y, width, body: bodyW, x0, x1 });
  }
  const body = {
    minX: Math.min(...bodyPts.map((p) => p[0])),
    maxX: Math.max(...bodyPts.map((p) => p[0])),
    minY: Math.min(...bodyPts.map((p) => p[1])),
    maxY: Math.max(...bodyPts.map((p) => p[1])),
  };
  const flame: number = PAL[19]; // flameBright
  const flameRows: { y: number; span: number }[] = [];
  for (let y = 0; y < W; y++) {
    let span = 0;
    for (let x = 0; x < W; x++) if (grid[y][x] === flame) span++;
    if (span) flameRows.push({ y, span });
  }
  // Halo: Chebyshev-Distanz jedes FX-Pixels zum nächsten Körper-Pixel,
  // freistehende Komponenten (4er-Nachbarschaft) mit min. Abstand > 1.
  const dist = new Map<string, number>();
  let maxDist = 0;
  for (const [fx, fy] of fxPts) {
    const d = Math.min(...bodyPts.map(([bx, by]) => Math.max(Math.abs(bx - fx), Math.abs(by - fy))));
    dist.set(`${fx},${fy}`, d);
    maxDist = Math.max(maxDist, d);
  }
  const fxSet = new Set(fxPts.map(([x, y]) => `${x},${y}`));
  const seen = new Set<string>();
  let detached = 0;
  for (const [x, y] of fxPts) {
    const k = `${x},${y}`;
    if (seen.has(k)) continue;
    const stack: [number, number][] = [[x, y]];
    seen.add(k);
    let minD = 99;
    while (stack.length) {
      const [cx, cy] = stack.pop()!;
      minD = Math.min(minD, dist.get(`${cx},${cy}`) ?? 99);
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as [number, number][]) {
        const nk = `${nx},${ny}`;
        if (fxSet.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push([nx, ny]);
        }
      }
    }
    if (minD > 1) detached++;
  }
  const used = new Set<number>();
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] >= 0) used.add(grid[y][x]);
  return { grid, rows, body, flameRows, halo: { maxDist, detached, pixels: fxPts.length }, offPalette: [...used].filter((c) => !(PAL as readonly number[]).includes(c)) };
}

const ops = recordAtlas();
const grid = heartGrid(ops);
const p = profile(grid);
const silRows = p.rows.filter((r) => r.width > 0);
const silMinY = silRows[0].y;
const silMaxY = silRows[silRows.length - 1].y;

describe("Herz-Atlas-Zelle: Zellgeometrie und Atlas-Bindung unverändert", () => {
  it("Zelle 3 im 32er-Raster, Herz-Höhe 0,9 m, alle Pixel im 16er-Fenster (x 0..15)", () => {
    expect(PICKUP_CELL).toBe(32);
    expect(PICKUP_CELLS).toBe(5);
    expect(PICKUP_CELL_HEART).toBe(3);
    expect(pickupHeightM(PICKUP_CELL_HEART)).toBeCloseTo(0.9, 10);
    // Fenster: die Zeichnung bleibt in der linken Hälfte der Zelle (x 0..15),
    // sonst würden Nachbarzellen überlappen.
    expect(p.body.minX).toBeGreaterThanOrEqual(0);
    expect(Math.max(...p.rows.map((r) => r.x1))).toBeLessThanOrEqual(15);
    expect(silMinY).toBeGreaterThan(0);
    expect(silMaxY).toBeLessThan(PICKUP_CELL);
  });

  it("nur Palettenfarben (PAL) — keine Fremdfarbe im Herz", () => {
    expect(p.offPalette).toEqual([]);
    // 3 Toon-Stufen im Körper sind wirklich vorhanden (Licht/Grund/Schatten)
    // plus warme Mittelstufe.
    const bodyColors = new Set<number>();
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (BODY.has(grid[y][x])) bodyColors.add(grid[y][x]);
    expect(bodyColors.has(PAL[C.hotRed])).toBe(true); // Licht oben links
    expect(bodyColors.has(PAL[C.crimson])).toBe(true); // Grundton
    expect(bodyColors.has(PAL[C.blood])).toBe(true); // Schatten rechts/unten
    expect(bodyColors.has(PAL[C.emberOrange])).toBe(true); // warme Mittelstufe
  });
});

describe("G1 Silhouette: zwei Lappen, Kerbe, Spitze (kein Zwiebel-Umriss)", () => {
  it("Kerbe: 3 Zeilen tief (y0..y2 offen), Flamme 1 Texel am Kerbengrund, darunter zu", () => {
    const top = p.body.minY;
    // Leere Texel innerhalb der Silhouetten-Spanne einer Zeile.
    const rowGaps = (y: number) => {
      const row = p.rows[y];
      let gaps = 0;
      for (let x = row.x0; x <= row.x1; x++) if (grid[y][x] < 0) gaps++;
      return gaps;
    };
    // Vertragsänderung K1 (Lane m11-render3d-pickups-herz-feinschliff, AD-Befund 1):
    // die Kerbe ist jetzt 3 Körperzeilen tief und die Flamme ist 1 Texel breit
    // und sitzt am GRUND der Kerbe. Vorher pinnte dieser Test 2 Zeilen Tiefe mit
    // einer 2-Texel-Flamme, die die zweite Zeile komplett füllte — genau das las
    // bei 3× wie ein Apfelstiel.
    const flame = PAL[19];
    // Zeilen 0 und 1: echte Lücke zwischen den beiden Lappen (≥ 2 Texel).
    expect(rowGaps(top), "Kerbenzeile 0").toBeGreaterThanOrEqual(2);
    expect(rowGaps(top + 1), "Kerbenzeile 1").toBeGreaterThanOrEqual(2);
    // Zeile 2: Kerbengrund = 1 Texel Flamme + genau 1 leeres Texel.
    const base = p.rows[top + 2];
    let flameAtBase = 0;
    for (let x = base.x0; x <= base.x1; x++) if (grid[top + 2][x] === flame) flameAtBase++;
    expect(flameAtBase).toBe(1);
    expect(rowGaps(top + 2)).toBe(1);
    // Zeile 3 (Schulterlinie): Kerbe geschlossen.
    expect(rowGaps(top + 3)).toBe(0);
    // Genau 1 Flammen-Texel im ganzen Herz (keine Leiste, kein Stiel).
    let flamePx = 0;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] === flame) flamePx++;
    expect(flamePx).toBe(1);
  });

  it("Spitze: unterste Silhouetten-Zeile ist ein Punkt (≤ 4 Texel), Körper wird nach unten schmaler", () => {
    expect(p.rows[silMaxY].width).toBeLessThanOrEqual(4);
    const widths = [p.rows[12].width, p.rows[13].width, p.rows[14].width, p.rows[15].width];
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeLessThanOrEqual(widths[i - 1]);
  });
});

describe("G2 Deckel: ≤ 2 Texel, keine Leiste über die Lappen", () => {
  it("kein flameBright über dem Körper; im oberen Band 1 Zeile, max. 2 Texel breit", () => {
    const above = p.flameRows.filter((r) => r.y < p.body.minY);
    expect(above).toEqual([]);
    const cap = p.flameRows.filter((r) => r.y <= silMinY + 4);
    expect(cap.length).toBeLessThanOrEqual(2);
    for (const r of cap) expect(r.span).toBeLessThanOrEqual(2);
    // Die Flamme sitzt IM Grund der Kerbe (zwischen den Lappen), nicht darüber.
    // K1-Vertrag: 1 Zeile, 1 Texel, eine Zeile tiefer als vorher (y7 statt y6).
    expect(cap.length).toBe(1);
    expect(cap[0].y).toBe(7);
    expect(cap[0].span).toBe(1);
  });
});

describe("G3 Bodenring: kein Flammenband, Spitze bleibt dunkler Punkt", () => {
  it("0 flameBright-Zeilen unter dem Körper (vorher 4-px-Bodenring)", () => {
    const below = p.flameRows.filter((r) => r.y > p.body.maxY);
    expect(below).toEqual([]);
    expect(p.rows[p.body.maxY].body).toBeLessThanOrEqual(4);
  });
});

describe("G4 Körperbreite: 12 Texel (≈57 px im Probe-Render, vorher 11 Textel/75 px BBox)", () => {
  it("Körper 12 Texel breit, 12–15 Texel hoch, Halo-BBox ≤ 15 Texel", () => {
    expect(p.body.maxX - p.body.minX + 1).toBe(12);
    const h = p.body.maxY - p.body.minY + 1;
    expect(h).toBeGreaterThanOrEqual(12);
    expect(h).toBeLessThanOrEqual(15);
    // Silhouette inkl. 1-px-Halo: 14 Texel (vorher 16 mit freien Blöcken).
    expect(Math.max(...p.rows.map((r) => r.width))).toBe(14);
    expect(silMaxY - silMinY + 1).toBe(16);
  });
});

describe("G5 Halo: 1 px ANLIEGEND, keine freistehenden Blöcke", () => {
  it("0 freistehende FX-Komponenten, Abstand Halo→Körper ≤ 1 Texel", () => {
    expect(p.halo.detached).toBe(0);
    expect(p.halo.maxDist).toBeLessThanOrEqual(1);
    // Halo ist vorhanden (nicht einfach weggelassen) und umläuft den Körper.
    expect(p.halo.pixels).toBeGreaterThan(p.body.maxX - p.body.minX);
  });

  it("Rim-Glint lanternWhite nur auf dem Körper (1 Texel, von Körperpixeln umgeben)", () => {
    const white: number = PAL[C.lanternWhite];
    const whitePts: [number, number][] = [];
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] === white) whitePts.push([x, y]);
    expect(whitePts.length).toBe(1);
    const [wx, wy] = whitePts[0];
    const neighbours = [[wx + 1, wy], [wx - 1, wy], [wx, wy + 1], [wx, wy - 1]];
    for (const [nx, ny] of neighbours) expect(BODY.has(grid[ny]?.[nx] ?? -1)).toBe(true);
  });
});

describe("Kosten: Atlas-Zeichnung bleibt ein einziger Atlas (keine neue Zelle/Textur)", () => {
  it("genau 5 Zellen werden gezeichnet, Herz-Ops bleiben im Rahmen (≤ 200 fillRects)", () => {
    const cells = new Set(ops.map((o) => Math.floor(o.x / PICKUP_CELL)));
    expect([...cells].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    const heartOps = ops.filter((o) => o.x >= OX && o.x < OX + PICKUP_CELL);
    expect(heartOps.length).toBeGreaterThan(20);
    expect(heartOps.length).toBeLessThanOrEqual(200); // vorher 169 Ops (kein Aufblähen)
  });
});

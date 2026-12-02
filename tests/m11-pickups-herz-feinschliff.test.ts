/**
 * Lane m11-render3d-pickups-herz-feinschliff (K4): mechanische Pins für die
 * drei in dieser Lane gebauten Hebel (AD-„Offene Punkte“ 1–3 der Vorlane
 * `m11-render3d-pickups-herz-optik`):
 *
 *   K1 Kerbe/Flamme — Kerbe 3 Körperzeilen tief, Flamme 1 Texel am Kerbengrund,
 *      keine Flamme oberhalb der Schulterlinie (kein „Apfelstiel“).
 *   K2 Halo-Schattenrand — 0 `flame` im Schattenhalb des Halos, dort
 *      `emberShadow` (dunkle Naht statt warmer Kante).
 *   K3 Schattierung — hotRed +2 Texel (Lichtkante als 1-Texel-Stufe), rechtes
 *      Schattenband 2 → 1 Texel (Stufe), Silhouette unverändert.
 *
 * Gemessen wird die GEZEICHNETE Zelle 3 (Canvas-Stub über `fillRect`, Muster
 * `tests/m11-pickups-herz-optik.test.ts`), nicht die Render-BBox.
 */
import { describe, expect, it } from "vitest";
import { C, FX_LIGHT, PAL } from "../src/palette";
import { PICKUP_CELL, PICKUP_CELL_HEART, makePickupAtlasTexture } from "../src/render3d/pickups";

interface Op {
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
}

function recordAtlas(): Op[] {
  const ops: Op[] = [];
  let fill = -1;
  const ctx: Record<string, unknown> = {
    imageSmoothingEnabled: false,
    fillRect: (x: number, y: number, w: number, h: number) => ops.push({ x, y, w, h, color: fill }),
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
const ops = recordAtlas();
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

const BODY = new Set<number>([C.crimson, C.hotRed, C.emberOrange, C.blood].map((i) => PAL[i]));
const FX = new Set<number>(FX_LIGHT.map((i) => PAL[i]));
const flame = PAL[C.flameBright];
const emberShadow = PAL[C.emberShadow];

const bodyPts: [number, number][] = [];
for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (BODY.has(grid[y][x])) bodyPts.push([x, y]);
const body = {
  minX: Math.min(...bodyPts.map((p) => p[0])),
  maxX: Math.max(...bodyPts.map((p) => p[0])),
  minY: Math.min(...bodyPts.map((p) => p[1])),
  maxY: Math.max(...bodyPts.map((p) => p[1])),
};
const top = body.minY;
/** Gefüllte Pixel einer Zeile (inkl. Halo), lokal x 0..15. */
const rowPixels = (y: number) => grid[y].map((c, x) => (c >= 0 ? x : -1)).filter((x) => x >= 0);
const emptyInRow = (y: number) => {
  const px = rowPixels(y);
  let gaps = 0;
  for (let x = px[0]; x <= px[px.length - 1]; x++) if (grid[y][x] < 0) gaps++;
  return gaps;
};
/** Körperpixel einer Zeile von links nach rechts (Farben). */
const bodyRow = (y: number) => {
  const out: { x: number; c: number }[] = [];
  for (let x = 0; x < W; x++) if (BODY.has(grid[y][x])) out.push({ x, c: grid[y][x] });
  return out;
};

describe("K1 Kerbe/Flamme: 3 Zeilen tief, 1 Texel am Grund, kein Stiel", () => {
  it("Kerbe öffnet sich über drei Körperzeilen und schließt in der Schulterzeile", () => {
    expect(emptyInRow(top)).toBeGreaterThanOrEqual(2);
    expect(emptyInRow(top + 1)).toBeGreaterThanOrEqual(2);
    // Kerbengrund: 1 Texel Flamme + 1 leeres Texel.
    expect(emptyInRow(top + 2)).toBe(1);
    // Schulterlinie: Kerbe zu (erste vollbreite Zeile, kein Loch).
    expect(emptyInRow(top + 3)).toBe(0);
  });

  it("genau 1 Flammen-Texel, und zwar am Kerbengrund (tiefer als früher y1)", () => {
    const flames: [number, number][] = [];
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] === flame) flames.push([x, y]);
    expect(flames).toHaveLength(1);
    const [, fy] = flames[0];
    // Fensterzeile = Körperzeile top+2 (Kerbengrund), nicht auf Lappenhöhe.
    expect(fy).toBe(top + 2);
    // Flamme sitzt IN der Kerbe: linker Nachbar ist Lappen-Körper, direkt
    // darunter (Schulterzeile) liegt Körper — sie steht nicht frei.
    const [fx] = flames[0];
    expect(BODY.has(grid[fy][fx - 1])).toBe(true);
    expect(BODY.has(grid[fy + 1][fx])).toBe(true);
  });

  it("keine Flamme in den Lappenzeilen über dem Kerbengrund (Leiste ist weg)", () => {
    for (let y = 0; y < top + 2; y++) {
      for (let x = 0; x < W; x++) expect(grid[y][x], `Flamme in Zeile ${y}`).not.toBe(flame);
    }
  });
});

describe("K2 Halo-Schattenrand: kein flame im Schattenhalb, dort emberShadow", () => {
  const mid = (body.minX + body.maxX) / 2;
  const shadowBand = () => {
    const pts: [number, number][] = [];
    for (let y = top + 9; y <= top + 12; y++) {
      for (let x = 0; x < W; x++) if (x > mid && grid[y][x] === emberShadow) pts.push([x, y]);
    }
    return pts;
  };

  it("0 flame-Pixel in der rechten Hälfte (Schattenseite) — in der ganzen Zelle nur der Kerbengrund", () => {
    for (let y = 0; y < W; y++) {
      for (let x = Math.ceil(mid); x < W; x++) expect(grid[y][x], `flame rechts in y${y}`).not.toBe(flame);
    }
  });

  it("Schattenrand des Halos ist emberShadow (dunkle Naht, nicht warm)", () => {
    const pts = shadowBand();
    expect(pts.length).toBeGreaterThanOrEqual(2);
    // Diese Pixel sind Anlieger des Körpers (1 Texel Abstand, kein freier Block).
    for (const [x, y] of pts) {
      const near = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([nx, ny]) => BODY.has(grid[ny]?.[nx] ?? -1));
      expect(near, `emberShadow (${x},${y}) liegt am Körper`).toBe(true);
    }
  });
});

describe("K3 Schattierung: hotRed +2 Texel, Schattenband als 1-Texel-Stufe", () => {
  it("hotRed 10 Texel (K0: 8) — Lichtkante führt als Stufe in die Schulterzeile", () => {
    let hot = 0;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] === PAL[C.hotRed]) hot++;
    expect(hot).toBe(10);
    // Die Schulterzeile (top+3) trägt die linken 2 Texel der Lichtkante.
    const row = bodyRow(top + 3);
    expect(row[0].c).toBe(PAL[C.hotRed]);
    expect(row[1].c).toBe(PAL[C.hotRed]);
    expect(row[2].c).toBe(PAL[C.crimson]);
  });

  it("rechtes Schattenband: 2 Texel oben, 1 Texel ab der Körpermitte (1-Texel-Stufe)", () => {
    const blood = PAL[C.blood];
    // Körperzeile 2 (vollbreit): die letzten zwei Texel sind Schatten.
    const up = bodyRow(top + 2);
    expect(up[up.length - 1].c).toBe(blood);
    expect(up[up.length - 2].c).toBe(blood);
    // Körperzeile 7 (untere Hälfte): nur noch das letzte Texel.
    const low = bodyRow(top + 7);
    expect(low[low.length - 1].c).toBe(blood);
    expect(low[low.length - 2].c).toBe(PAL[C.crimson]);
  });
});

describe("Silhouette und Kosten: BBox wie K0, keine neue Zelle/Textur", () => {
  it("Körper 12 × 14 Texel, Silhouette 14 × 16 — unverändert gegen die Baseline", () => {
    expect(body.maxX - body.minX + 1).toBe(12);
    expect(body.maxY - body.minY + 1).toBe(14);
    const widest = Math.max(...Array.from({ length: W }, (_, y) => rowPixels(y).length));
    expect(widest).toBe(14);
    const filledRows = Array.from({ length: W }, (_, y) => rowPixels(y).length).filter((n) => n > 0).length;
    expect(filledRows).toBe(16);
  });

  it("alle Pixel in PAL, Herz-Zelle bleibt ≤ 200 fillRects, 5 Zellen im Atlas", () => {
    const used = new Set<number>();
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] >= 0) used.add(grid[y][x]);
    for (const c of used) expect(PAL as readonly number[]).toContain(c);
    // Nur Körper/FX-Töne, kein Fremdton im Herz.
    for (const c of used) expect(BODY.has(c) || FX.has(c) || c === emberShadow).toBe(true);
    const cells = new Set(ops.map((o) => Math.floor(o.x / PICKUP_CELL)));
    expect([...cells].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    const heartOps = ops.filter((o) => o.x >= OX && o.x < OX + PICKUP_CELL);
    expect(heartOps.length).toBeLessThanOrEqual(200);
  });
});

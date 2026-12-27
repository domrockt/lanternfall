/**
 * K447 (MENUES): Detail-Pins der Heiltrank-Zelle 3 (bauchige Phiole aus
 * dunklem Glas, dunkelrot glimmender Inhalt, Wachsverschluss, kein Etikett/
 * Kreuz/Gruen). Ersetzt die alten K72-Etikett-Pins; Grund: weisses Etikett
 * mit rotem Kreuz war modern und brach den Stil (Team-Bildurteil).
 */
import { describe, expect, it } from "vitest";
import { C, PAL } from "../src/palette";
import { PICKUP_CELL, PICKUP_CELLS, PICKUP_CELL_HEART, HEAL_HEIGHT_M, HEAL_GLOW_RADIUS_M, pickupHeightM, makePickupAtlasTexture } from "../src/render3d/pickups";
import { GAME_CAM_SPEC } from "../src/render3d/cameraSpec";

interface Op { x: number; y: number; w: number; h: number; color: number }
function recordAtlas(): Op[] {
  const ops: Op[] = [];
  let fill = -1;
  const ctx: Record<string, unknown> = {
    imageSmoothingEnabled: false,
    fillRect: (x: number, y: number, w: number, h: number) => ops.push({ x, y, w, h, color: fill }),
  };
  Object.defineProperty(ctx, "fillStyle", {
    get: () => "#000000",
    set: (v: string) => { fill = parseInt(String(v).replace("#", ""), 16); },
  });
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const g = globalThis as { document?: unknown };
  const prev = g.document;
  g.document = { createElement: () => canvas };
  try { makePickupAtlasTexture(); } finally { g.document = prev; }
  return ops;
}
const OX = PICKUP_CELL_HEART * PICKUP_CELL;
const W = PICKUP_CELL;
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
const idx = (...names: (keyof typeof C)[]) => names.map((n) => PAL[C[n]]);
const GLASS_DARK = new Set<number>(idx("ink", "nightDeep", "night", "nightMid", "nightSlate"));
const RIM = new Set<number>(idx("fogBlue", "mist", "paleMist"));
const LIQUID = new Set<number>(idx("bloodNight", "blood", "crimson"));
const SHADOW = new Set<number>(idx("ink"));
const GREEN = new Set<number>(idx("mossNight", "mossDark", "marsh", "marshLight"));
const LABEL = new Set<number>(idx("bone", "boneLight"));
const ALLOWED = new Set<number>([
  ...GLASS_DARK, ...RIM, ...LIQUID, ...SHADOW, PAL[C.flameBright], PAL[C.emberOrange],
]);
interface Pt { x: number; y: number; c: number }
const pts = (pred: (c: number) => boolean): Pt[] => {
  const out: Pt[] = [];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] >= 0 && pred(grid[y][x])) out.push({ x, y, c: grid[y][x] });
  return out;
};
const bbox = (p: Pt[]) => ({
  minX: Math.min(...p.map((q) => q.x)), maxX: Math.max(...p.map((q) => q.x)),
  minY: Math.min(...p.map((q) => q.y)), maxY: Math.max(...p.map((q) => q.y)),
});
const all = pts(() => true);
const glassDark = pts((c) => GLASS_DARK.has(c));
const rim = pts((c) => RIM.has(c));
const liquid = pts((c) => LIQUID.has(c));
const shadow = pts((c) => SHADOW.has(c));
const glintHi = pts((c) => c === PAL[C.flameBright]);
const glintLow = pts((c) => c === PAL[C.emberOrange]);

describe("K447 Material: dunkles, neutrales Glas mit mattem Randlicht", () => {
  it("Glasflaeche dominiert, Randlicht schmal, kein Weiss/Gruen/Neon", () => {
    expect(glassDark.length).toBeGreaterThanOrEqual(70);
    expect(rim.length).toBeGreaterThanOrEqual(15);
    expect(rim.length).toBeLessThanOrEqual(70);
    const used = new Set(all.map((p) => p.c));
    for (const bad of ["glow", "lanternWhite", "candleWhite", "amber", "lantern", "flame", "emberShadow", "hotRed", "fleshWarm", "mossNight", "mossDark", "marsh", "marshLight", "bone", "boneLight"] as const) {
      expect(used.has(PAL[C[bad]]), bad).toBe(false);
    }
    expect(pts((c) => GREEN.has(c))).toHaveLength(0);
    expect(pts((c) => LABEL.has(c))).toHaveLength(0);
  });
});

describe("K447 Inhalt + Wachs", () => {
  it("dunkelrot glimmende Fluessigkeit mit genau 2 warmen Texeln", () => {
    const byColor = (c: number) => liquid.filter((p) => p.c === c).length;
    expect(byColor(PAL[C.bloodNight])).toBeGreaterThan(10);
    expect(byColor(PAL[C.blood])).toBeGreaterThan(30);
    const crimson = byColor(PAL[C.crimson]);
    expect(crimson).toBeGreaterThanOrEqual(2);
    expect(crimson).toBeLessThanOrEqual(12);
    expect(glintHi).toHaveLength(1);
    expect(glintLow).toHaveLength(1);
    const g = glintHi[0];
    const around = [[g.x + 1, g.y], [g.x - 1, g.y], [g.x, g.y + 1], [g.x, g.y - 1]]
      .filter(([nx, ny]) => LIQUID.has(grid[ny]?.[nx] ?? -1)).length;
    expect(around).toBeGreaterThanOrEqual(2);
  });

  it("Wachsverschluss oben (dunkelrot), kein schwarzer Schattenbalken (K510)", () => {
    const wax = all.filter((p) => p.y <= 5 && LIQUID.has(p.c));
    expect(wax.length).toBeGreaterThanOrEqual(12);
    const wb = bbox(wax);
    expect(wb.minX).toBeGreaterThanOrEqual(12);
    expect(wb.maxX).toBeLessThanOrEqual(19);
    expect(wb.minY).toBeLessThanOrEqual(1);
    // K510: der schwarze Balken (ink) unter der Flasche ist entfernt.
    expect(shadow.length).toBe(0);
    expect(Math.max(...pts((c) => !SHADOW.has(c)).map((p) => p.y))).toBe(31);
  });
});

describe("K447 Kosten und Palette", () => {
  it("alle Pixel in PAL/erlaubter Materialmenge, 5 Zellen, Zelle 3 <= 300 fillRects", () => {
    const used = new Set(all.map((p) => p.c));
    for (const c of used) {
      expect(PAL as readonly number[]).toContain(c);
      expect(ALLOWED.has(c)).toBe(true);
    }
    const cells = new Set(ops.map((o) => Math.floor(o.x / PICKUP_CELL)));
    expect([...cells].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    const cellOps = ops.filter((o) => o.x >= OX && o.x < OX + PICKUP_CELL);
    expect(cellOps.length).toBeLessThanOrEqual(300);
  });
});


describe("K447 optik (K524 uebernommen): Groesse, Silhouette, Schatten, Glimmpunkte", () => {
  const object = pts((c) => !SHADOW.has(c));
  it("sichtbare Flasche 0,30-0,38 m hoch (K510) — bei 720 Zeilen ~18 px", () => {
    const ob = bbox(object);
    const rows = ob.maxY - ob.minY + 1;
    const pxPerCell = (720 / 2) / (Math.tan((GAME_CAM_SPEC.fov * Math.PI) / 360) * GAME_CAM_SPEC.dist);
    const visibleM = (rows / PICKUP_CELL) * HEAL_HEIGHT_M;
    expect(GAME_CAM_SPEC.dist).toBe(17);
    expect(GAME_CAM_SPEC.fov).toBe(45);
    expect(visibleM).toBeGreaterThanOrEqual(0.30);
    expect(visibleM).toBeLessThanOrEqual(0.38);
    const px = (rows / PICKUP_CELL) * HEAL_HEIGHT_M * pxPerCell;
    expect(px).toBeGreaterThanOrEqual(15);
    expect(px).toBeLessThanOrEqual(21);
    expect(pickupHeightM(PICKUP_CELL_HEART)).toBeCloseTo(HEAL_HEIGHT_M, 10);
  });

  it("K510: schmal und hoch, Wachssiegel oben, kein schwarzer Balken", () => {
    const bb = bbox(object);
    const bw = bb.maxX - bb.minX + 1;
    const bh = bb.maxY - bb.minY + 1;
    expect(bw).toBeGreaterThanOrEqual(8);
    expect(bw).toBeLessThanOrEqual(14);
    expect(bh).toBe(32);
    expect(bw / bh).toBeLessThan(0.5);
    expect(bw / bh).toBeGreaterThan(0.22);
    const waxTop = object.filter((p) => p.y <= 5);
    expect(waxTop.length).toBeGreaterThanOrEqual(12);
    expect(waxTop.every((p) => LIQUID.has(p.c))).toBe(true);
    expect(bbox(waxTop).minX).toBeGreaterThanOrEqual(12);
    expect(bbox(waxTop).maxX).toBeLessThanOrEqual(19);
    expect(shadow).toHaveLength(0);
    expect(bb.maxY).toBe(31);
  });

  it("genau 2 warme Glimmpunkte im Koerper (y 17..27), Glas > 60 px, Bodenschein 0,4 m", () => {
    expect(liquid.length).toBeGreaterThanOrEqual(80);
    expect(glintHi).toHaveLength(1);
    expect(glintLow).toHaveLength(1);
    const g = glintHi[0];
    expect(g.y).toBeGreaterThanOrEqual(17);
    expect(g.y).toBeLessThanOrEqual(27);
    expect(glassDark.length + rim.length).toBeGreaterThan(60);
    expect(HEAL_GLOW_RADIUS_M).toBe(0.4);
    expect(PICKUP_CELLS).toBe(5);
    expect([...new Set(ops.map((o) => Math.floor(o.x / PICKUP_CELL)))].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    expect(ops.filter((o) => o.x >= OX && o.x < OX + PICKUP_CELL).length).toBeGreaterThan(60);
  });
});

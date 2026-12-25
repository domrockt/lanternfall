/**
 * K72 (LEITUNG): Atlas-Zelle 3 ist kein rotes Comic-Herz mehr, sondern eine
 * liegende bauchige Heiltrank-Phiole aus dunklem Glas mit gedeckt dunkelrot
 * glimmender Fluessigkeit, Korken und Etikett mit dunkelrotem Kreuz.
 * Geprueft wird die GEZEICHNETE Zelle ueber einen Canvas-Stub (fillRect-
 * Mitschnitt), nicht die Render-BBox.
 *
 * Gates:
 * G1 Zellgeometrie: Zelle 3 im 32er-Raster, 5 Zellen, Hoehe = HEAL_HEIGHT_M;
 *    Phiole ruht am Boden (Zelle unten = Boden), Kontaktschatten y29..31.
 * G2 Palette/Material: nur PAL, dunkles Moosglas + mattes Randlicht, gedecktes
 *    Dunkelrot, Korken, Etikett, Kontaktschatten; KEIN hotRed/fleshWarm, kein
 *    Neon/Halo (glow/lanternWhite/candleWhite/amber/lantern/flame/emberShadow).
 * G3 Silhouette: bauchiger Kugelkoerper + kurzer Hals + fetter Korken schraeg
 *    oben rechts (kein langer duenner Stiel), Schatten direkt darunter.
 * G4 Fluessigkeit + kleines warmes Glimmen: Bluttoene im unteren Koerper,
 *    GENAU 1 Texel flameBright + 1 Texel emberOrange, von Fluessigkeit umgeben.
 * G5 Etikett mit dunkelrotem Kreuz (Trank/Heilung ohne Text lesbar).
 * G6 Kosten: genau 5 Zellen, Zelle-3-Ops <= 200.
 */
import { describe, expect, it } from "vitest";
import { C, PAL } from "../src/palette";
import {
  HEAL_HEIGHT_M,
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

/** Pixelgitter der Heiltrank-Zelle (Index zell-lokal, -1 = leer). */
function cellGrid(ops: Op[]): number[][] {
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

const idx = (...names: (keyof typeof C)[]) => names.map((n) => PAL[C[n]]);
const GLASS = new Set<number>(idx("mossNight", "mossDark", "fogBlue", "mist", "paleMist"));
const LIQUID = new Set<number>(idx("bloodNight", "blood", "crimson"));
const CORK = new Set<number>(idx("emberBrown", "emberDark"));
const LABEL = new Set<number>(idx("bone", "boneLight"));
const SHADOW = new Set<number>(idx("ink"));
const ALLOWED = new Set<number>([
  ...GLASS, ...LIQUID, ...CORK, ...LABEL, ...SHADOW,
  PAL[C.nightDeep], PAL[C.flameBright], PAL[C.emberOrange],
]);

const ops = recordAtlas();
const grid = cellGrid(ops);
const cellsWithPixels = new Set(ops.map((o) => Math.floor(o.x / PICKUP_CELL)));

interface Pt { x: number; y: number; c: number }
const pts = (pred: (c: number) => boolean): Pt[] => {
  const out: Pt[] = [];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (grid[y][x] >= 0 && pred(grid[y][x])) out.push({ x, y, c: grid[y][x] });
  return out;
};
const bbox = (p: Pt[]) => ({
  minX: Math.min(...p.map((q) => q.x)),
  maxX: Math.max(...p.map((q) => q.x)),
  minY: Math.min(...p.map((q) => q.y)),
  maxY: Math.max(...p.map((q) => q.y)),
});

const all = pts(() => true);
const shadow = pts((c) => SHADOW.has(c));
const object = pts((c) => !SHADOW.has(c));
const glass = pts((c) => GLASS.has(c));
const liquid = pts((c) => LIQUID.has(c));
const corkBrown = pts((c) => c === PAL[C.emberBrown]);
const corkDark = pts((c) => c === PAL[C.emberDark]);
const label = pts((c) => LABEL.has(c));
const glintHi = pts((c) => c === PAL[C.flameBright]);
const glintLow = pts((c) => c === PAL[C.emberOrange]);
const body = pts((c) => GLASS.has(c) || LIQUID.has(c) || LABEL.has(c));

describe("K72 Heiltrank-Zelle: Zellgeometrie und Atlas-Bindung", () => {
  it("Zelle 3 im 32er-Raster, Hoehe HEAL_HEIGHT_M, alle Pixel in der Zelle", () => {
    expect(PICKUP_CELL).toBe(32);
    expect(PICKUP_CELLS).toBe(5);
    expect(PICKUP_CELL_HEART).toBe(3);
    expect(HEAL_HEIGHT_M).toBeCloseTo(0.85, 10);
    expect(pickupHeightM(PICKUP_CELL_HEART)).toBeCloseTo(HEAL_HEIGHT_M, 10);
    expect(all.length).toBeGreaterThan(100);
    expect(Math.min(...all.map((p) => p.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...all.map((p) => p.x))).toBeLessThan(PICKUP_CELL);
    expect(Math.min(...all.map((p) => p.y))).toBeGreaterThan(0);
    expect(Math.max(...all.map((p) => p.y))).toBeLessThan(PICKUP_CELL);
    // Liegt am Boden: Zelle unten = Boden, Kontaktschatten reicht bis y31.
    const ob = bbox(object);
    const sb = bbox(shadow);
    expect(ob.minY).toBeGreaterThanOrEqual(6);
    expect(ob.maxY).toBe(28);
    expect(sb.minY).toBe(29);
    expect(sb.maxY).toBe(31);
  });

  it("nur Palettenfarben (PAL) und nur die Materialfarben des Heiltranks", () => {
    const used = new Set(all.map((p) => p.c));
    expect([...used].filter((c) => !(PAL as readonly number[]).includes(c))).toEqual([]);
    expect([...used].filter((c) => !ALLOWED.has(c))).toEqual([]);
    for (const name of ["mossNight", "mossDark", "fogBlue", "mist", "paleMist", "bloodNight", "blood", "crimson", "emberBrown", "emberDark", "bone", "boneLight", "ink", "nightDeep", "flameBright", "emberOrange"] as const) {
      expect(used.has(PAL[C[name]]), name).toBe(true);
    }
  });

  it("kein reines Rot, kein Neon, kein Leucht-Halo", () => {
    const used = new Set(all.map((p) => p.c));
    for (const bad of ["hotRed", "fleshWarm", "emberShadow", "glow", "lanternWhite", "candleWhite", "amber", "lantern", "flame"] as const) {
      expect(used.has(PAL[C[bad]]), bad).toBe(false);
    }
  });
});

describe("G3 Silhouette: bauchige Phiole, kurzer Hals, fetter Korken oben rechts", () => {
  it("Kugelkoerper kompakt (nicht langgezogen), Korken als fetter Stummel", () => {
    const bb = bbox(body);
    const ob = bbox(object);
    const bw = bb.maxX - bb.minX + 1;
    const bh = bb.maxY - bb.minY + 1;
    expect(bw).toBeGreaterThanOrEqual(14);
    expect(bh).toBeGreaterThanOrEqual(12);
    expect(bw / bh).toBeGreaterThan(0.8);
    expect(bw / bh).toBeLessThan(1.6);
    expect(bb.minY).toBeGreaterThanOrEqual(10);
    expect(bb.minY).toBeLessThanOrEqual(14);
    expect(bb.maxY).toBeGreaterThanOrEqual(27);
    // Korken sitzt oben rechts (x>=20, y<=10), gross genug (kein duenner Stiel).
    const cb = bbox(corkBrown);
    expect(cb.minX).toBeGreaterThanOrEqual(20);
    expect(cb.maxX).toBeGreaterThanOrEqual(26);
    expect(cb.minY).toBeLessThanOrEqual(8);
    expect(cb.maxY).toBeLessThanOrEqual(11);
    expect(cb.maxX - cb.minX + 1).toBeGreaterThanOrEqual(4);
    expect(cb.maxY - cb.minY + 1).toBeGreaterThanOrEqual(3);
    expect(corkBrown.length).toBeGreaterThanOrEqual(5);
    expect(corkDark.length).toBeGreaterThanOrEqual(8);
    // Gesamte Objektbreite bleibt kompakt (kein langer Stiel nach rechts).
    expect(ob.maxX).toBeLessThanOrEqual(27);
  });

  it("Kontaktschatten liegt lueckenlos unter dem Kugelkoerper (kein Schweben, kein Halo)", () => {
    const ob = bbox(object);
    const sb = bbox(shadow);
    expect(sb.minY).toBe(ob.maxY + 1);
    expect(sb.minX).toBeGreaterThanOrEqual(ob.minX);
    expect(sb.maxX).toBeLessThanOrEqual(ob.maxX + 2);
    expect(shadow.length).toBeGreaterThanOrEqual(20);
    expect(shadow.every((p) => p.y >= 29)).toBe(true);
  });
});

describe("G4 Fluessigkeit + kleines warmes Glimmen", () => {
  it("gedecktes Dunkelrot im unteren Koerper, genau 2 warme Texel darin", () => {
    expect(liquid.length).toBeGreaterThanOrEqual(25);
    // Fluessigkeit im Glas (ausserhalb des Etiketts; das Kreuz nutzt blood).
    const inFlask = liquid.filter((p) => !(p.x >= 8 && p.x <= 14 && p.y >= 19 && p.y <= 24));
    const lb = bbox(inFlask);
    expect(lb.minY).toBeGreaterThanOrEqual(22);
    expect(lb.maxY).toBeLessThanOrEqual(27);
    const crimson = liquid.filter((p) => p.c === PAL[C.crimson]).length;
    expect(crimson).toBeGreaterThanOrEqual(2);
    expect(crimson).toBeLessThanOrEqual(8);
    // Genau 1 flameBright + 1 emberOrange (kleiner warmer Akzent), im Glas.
    expect(glintHi).toHaveLength(1);
    expect(glintLow).toHaveLength(1);
    const g = glintHi[0];
    expect(g.y).toBeGreaterThanOrEqual(22);
    const neighbours = [[g.x + 1, g.y], [g.x - 1, g.y], [g.x, g.y + 1], [g.x, g.y - 1]];
    const liquidAround = neighbours.filter(([nx, ny]) => LIQUID.has(grid[ny]?.[nx] ?? -1)).length;
    expect(liquidAround).toBeGreaterThanOrEqual(2);
    expect(glass.length).toBeGreaterThan(50);
  });
});

describe("G5 Etikett mit dunkelrotem Kreuz (Heilung ohne Text)", () => {
  it("Papier-Etikett auf dem Koerper, dunkelrotes Kreuz darin", () => {
    const lb = bbox(label);
    expect(lb.minX).toBe(8);
    expect(lb.maxX).toBe(14);
    expect(lb.minY).toBe(19);
    expect(lb.maxY).toBe(24);
    expect(label.length).toBeGreaterThanOrEqual(25);
    const labelBone = label.filter((p) => p.c === PAL[C.bone]).length;
    const labelHi = label.filter((p) => p.c === PAL[C.boneLight]).length;
    expect(labelBone).toBeGreaterThanOrEqual(20);
    expect(labelHi).toBeGreaterThanOrEqual(2);
    // Kreuz: senkrechte Spalte x=11 (y20..23) + waagerechte Zeile y=21 (x9..13).
    for (let y = 20; y <= 23; y++) expect(grid[y][11], `Kreuz senkrecht y${y}`).toBe(PAL[C.blood]);
    for (let x = 9; x <= 13; x++) expect(grid[21][x], `Kreuz waagerecht x${x}`).toBe(PAL[C.blood]);
  });
});

describe("Kosten: ein Atlas, 5 Zellen, Zelle-3-Ops <= 200", () => {
  it("genau 5 Zellen, Heiltrank-Zelle bleibt im Op-Rahmen", () => {
    expect([...cellsWithPixels].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    const cellOps = ops.filter((o) => o.x >= OX && o.x < OX + PICKUP_CELL);
    expect(cellOps.length).toBeGreaterThan(40);
    expect(cellOps.length).toBeLessThanOrEqual(200);
  });
});

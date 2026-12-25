/**
 * K72 (LEITUNG): Detail-Pins fuer die neue Heiltrank-Zelle 3 (liegende
 * bauchige Phiole aus dunklem Glas mit Etikett/Kreuz; ersetzt das rote
 * Comic-Herz). Geprueft wird die GEZEICHNETE Zelle (Canvas-Stub ueber
 * `fillRect`, Muster `tests/m11-pickups-herz-optik.test.ts`).
 *
 * K1 Material: dunkles Moosglas (mossNight/mossDark) mit mattem Randlicht
 *    (fogBlue/mist/paleMist), kein weisses Glas-Glanzlicht/Neon.
 * K2 Fluessigkeit + Glimmen: bloodNight/blood/crimson, genau 1 Texel
 *    flameBright + 1 Texel emberOrange als warmer Akzent, kein hotRed.
 * K3 Details: fetter Korken (emberBrown/emberDark) oben rechts, Etikett
 *    (bone/boneLight) mit dunkelrotem Kreuz (blood), Kontaktschatten (ink)
 *    nur am Boden unter dem Kugelkoerper.
 * K4 Kosten: 5 Zellen, Heiltrank-Zelle <= 200 fillRects, nur PAL-Farben.
 */
import { describe, expect, it } from "vitest";
import { C, PAL } from "../src/palette";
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

const idx = (...names: (keyof typeof C)[]) => names.map((n) => PAL[C[n]]);
const GLASS_DARK = new Set<number>(idx("mossNight", "mossDark"));
const RIM = new Set<number>(idx("fogBlue", "mist", "paleMist"));
const LIQUID = new Set<number>(idx("bloodNight", "blood", "crimson"));
const CORK = new Set<number>(idx("emberBrown", "emberDark"));
const LABEL = new Set<number>(idx("bone", "boneLight"));
const SHADOW = new Set<number>(idx("ink"));
const ALLOWED = new Set<number>([
  ...GLASS_DARK, ...RIM, ...LIQUID, ...CORK, ...LABEL, ...SHADOW,
  PAL[C.nightDeep], PAL[C.flameBright], PAL[C.emberOrange],
]);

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
const glassDark = pts((c) => GLASS_DARK.has(c));
const rim = pts((c) => RIM.has(c));
const liquid = pts((c) => LIQUID.has(c));
const cork = pts((c) => CORK.has(c));
const corkBrown = pts((c) => c === PAL[C.emberBrown]);
const label = pts((c) => LABEL.has(c));
const shadow = pts((c) => SHADOW.has(c));
const glintHi = pts((c) => c === PAL[C.flameBright]);
const glintLow = pts((c) => c === PAL[C.emberOrange]);

describe("K1 Material: dunkles Moosglas mit mattem Randlicht", () => {
  it("Glasflaeche dominiert, Randlicht bleibt schmal und matt (kein Weiss-Glanz)", () => {
    expect(glassDark.length).toBeGreaterThanOrEqual(60);
    expect(rim.length).toBeGreaterThanOrEqual(20);
    expect(rim.length).toBeLessThanOrEqual(70);
    const used = new Set(all.map((p) => p.c));
    for (const bad of ["glow", "lanternWhite", "candleWhite", "amber", "lantern", "flame", "emberShadow", "hotRed", "fleshWarm"] as const) {
      expect(used.has(PAL[C[bad]]), bad).toBe(false);
    }
    // Randlicht liegt am oberen/linken Glasrand, nicht als Aussen-Halo.
    const gb = bbox([...glassDark, ...rim]);
    for (const p of rim) {
      expect(p.x).toBeGreaterThanOrEqual(gb.minX);
      expect(p.x).toBeLessThanOrEqual(gb.maxX);
      expect(p.y).toBeGreaterThanOrEqual(gb.minY);
      expect(p.y).toBeLessThanOrEqual(gb.maxY);
    }
  });
});

describe("K2 Fluessigkeit + warmes Glimmen", () => {
  it("gedecktes Dunkelrot (bloodNight/blood/crimson), genau 2 warme Texel darin", () => {
    const byColor = (c: number) => liquid.filter((p) => p.c === c).length;
    expect(byColor(PAL[C.bloodNight])).toBeGreaterThan(0);
    expect(byColor(PAL[C.blood])).toBeGreaterThan(10);
    const crimson = byColor(PAL[C.crimson]);
    expect(crimson).toBeGreaterThanOrEqual(2);
    expect(crimson).toBeLessThanOrEqual(8);
    expect(liquid.length).toBeGreaterThanOrEqual(25);
    // Fluessigkeit im Glas (ausserhalb des Etiketts; das Kreuz nutzt blood).
    const inFlask = liquid.filter((p) => !(p.x >= 8 && p.x <= 14 && p.y >= 19 && p.y <= 24));
    const lb = bbox(inFlask);
    expect(lb.minY).toBeGreaterThanOrEqual(22);
    expect(lb.maxY).toBeLessThanOrEqual(27);
    expect(glintHi).toHaveLength(1);
    expect(glintLow).toHaveLength(1);
    const g = glintHi[0];
    expect(g.y).toBeGreaterThanOrEqual(22);
    const around = [[g.x + 1, g.y], [g.x - 1, g.y], [g.x, g.y + 1], [g.x, g.y - 1]]
      .filter(([nx, ny]) => LIQUID.has(grid[ny]?.[nx] ?? -1)).length;
    expect(around).toBeGreaterThanOrEqual(2);
    expect(Math.abs(glintLow[0].x - g.x) + Math.abs(glintLow[0].y - g.y)).toBe(1);
  });
});

describe("K3 Korken, Etikett/Kreuz, Kontaktschatten", () => {
  it("fetter Korken oben rechts (emberBrown/emberDark), Etikett mit Kreuz", () => {
    const cb = bbox(corkBrown);
    expect(cb.minX).toBeGreaterThanOrEqual(20);
    expect(cb.maxX).toBeLessThanOrEqual(27);
    expect(cb.maxX).toBeGreaterThanOrEqual(26);
    expect(cb.minY).toBeLessThanOrEqual(8);
    expect(cb.maxY).toBeLessThanOrEqual(10);
    expect(corkBrown.length).toBeGreaterThanOrEqual(5);
    expect(cork.filter((p) => p.c === PAL[C.emberDark]).length).toBeGreaterThanOrEqual(8);

    const lb = bbox(label);
    expect(lb.minX).toBe(8);
    expect(lb.maxX).toBe(14);
    expect(lb.minY).toBe(19);
    expect(lb.maxY).toBe(24);
    expect(label.length).toBeGreaterThanOrEqual(25);
    const bone = label.filter((p) => p.c === PAL[C.bone]).length;
    const boneLight = label.filter((p) => p.c === PAL[C.boneLight]).length;
    expect(bone).toBeGreaterThanOrEqual(20);
    expect(boneLight).toBeGreaterThanOrEqual(2);
    // Dunkelrotes Kreuz im Etikett (senkrecht x=11, waagerecht y=21).
    let cross = 0;
    for (let y = 19; y <= 24; y++) for (let x = 8; x <= 14; x++) {
      if ((x === 11 && y >= 20 && y <= 23) || (y === 21 && x >= 9 && x <= 13)) {
        expect(grid[y][x], `Kreuz ${x},${y}`).toBe(PAL[C.blood]);
        cross++;
      }
    }
    expect(cross).toBe(8);
  });

  it("Kontaktschatten (ink) nur am Boden unter dem Koerper, keine dunkle Aussennaht", () => {
    expect(shadow.length).toBeGreaterThanOrEqual(20);
    expect(shadow.every((p) => p.y >= 29)).toBe(true);
    expect(Math.min(...shadow.map((p) => p.y))).toBe(29);
    expect(Math.max(...shadow.map((p) => p.y))).toBe(31);
    const sx = bbox(shadow);
    expect(sx.maxX - sx.minX + 1).toBeGreaterThanOrEqual(12);
    const objectBottom = Math.max(...pts((c) => !SHADOW.has(c)).map((p) => p.y));
    expect(objectBottom).toBe(28);
  });
});

describe("K4 Kosten und Palette", () => {
  it("alle Pixel in PAL/erlaubter Materialmenge, 5 Zellen, Zelle 3 <= 200 fillRects", () => {
    const used = new Set(all.map((p) => p.c));
    for (const c of used) {
      expect(PAL as readonly number[]).toContain(c);
      expect(ALLOWED.has(c)).toBe(true);
    }
    const cells = new Set(ops.map((o) => Math.floor(o.x / PICKUP_CELL)));
    expect([...cells].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
    const cellOps = ops.filter((o) => o.x >= OX && o.x < OX + PICKUP_CELL);
    expect(cellOps.length).toBeLessThanOrEqual(200);
  });
});

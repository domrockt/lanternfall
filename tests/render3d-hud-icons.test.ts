/**
 * m11-render3d-hud-icons-bind K3: Tests für die Icon-Atlas-Bindung
 * (src/render3d/hud.ts).
 *
 * Geprüft (Briefing K3):
 * 1. Alle 18 Icons landen in Atlas-Zellen (Zellbelegung deterministisch,
 *    ganzzahlig, überlappungsfrei) und die gebackenen Pixel sind op-gleich
 *    zu den SSOT-Grids (src/gfx/gen-icons.ts → icons.ts ICON_GRIDS).
 * 2. Determinismus-Pin: gleicher Zustand → identischer Ops-Plan inkl.
 *    Icon-Keys; Atlas-Zellbelegung stabil.
 * 3. Kein Platzhalter-Rest: keine 16×16-/14×14-Rahmen-Rechtecke mehr,
 *    jede Icon-Op hat eine belegte Atlas-Zelle, crisp-Audit leer.
 *
 * Kein window/Phaser: der Atlas-Backing wird als Fake injiziert (Muster
 * fakeCache aus tests/render3d-hud-bind.test.ts).
 */
import { describe, expect, it } from "vitest";
import { GEN_ICONS } from "../src/gfx/gen-icons";
import {
  auditHudOps,
  createHudIconAtlas,
  createHudTextCache,
  demoHudCoreState,
  HUD_ICON_ATLAS_COLS,
  HUD_ICON_CELL,
  hudIconAtlasCells,
  hudIconAtlasSize,
  hudIconCharColorIndex,
  HUD_ICON_GRIDS,
  hudIconGridKey,
  planHudOverlay,
  type HudIconAtlasTarget,
  type HudOp,
} from "../src/render3d/hud";
import { hudViewModel } from "../src/ui/hud";

const W = 640;
const H = 360;

function fakeCache() {
  return createHudTextCache((_key, _color, text) => ({
    width: text.length * 6,
    height: 7,
  }));
}

/** Zählender Fake-Atlas (kein document nötig): zeichnet Pixel in eine Map. */
function fakeAtlas() {
  const pixels = new Map<string, number>();
  const size = hudIconAtlasSize();
  let paints = 0;
  const target: HudIconAtlasTarget = {
    width: size.w,
    height: size.h,
    paint(x, y, colorIndex) {
      pixels.set(`${x},${y}`, colorIndex);
      paints++;
    },
  };
  return { target, pixels, count: () => paints };
}

describe("render3d-hud-icons: SSOT + Zellbelegung", () => {
  it("HUD_ICON_GRIDS ist der SSOT-Spiegel: identische Raster-Objekte wie GEN_ICONS.frames[0]", () => {
    expect(Object.keys(GEN_ICONS)).toHaveLength(18);
    expect(Object.keys(HUD_ICON_GRIDS)).toHaveLength(18);
    for (const [key, rows] of Object.entries(HUD_ICON_GRIDS)) {
      // toBe: keine Kopie — dasselbe Array-Objekt aus der generierten Datei
      expect(rows).toBe(GEN_ICONS[key].frames[0]);
      expect(rows).toHaveLength(HUD_ICON_CELL);
    }
  });

  it("Zellbelegung: 18 Zellen, sortiert, ganzzahlig, überlappungsfrei im Atlas", () => {
    const a = hudIconAtlasCells();
    const b = hudIconAtlasCells();
    expect(a).toHaveLength(18);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b)); // Determinismus-Pin
    expect(a.map((c) => c.key)).toEqual([...a.map((c) => c.key)].sort()); // sortiert

    const size = hudIconAtlasSize();
    expect(size.w).toBe(HUD_ICON_ATLAS_COLS * HUD_ICON_CELL);
    expect(size.h).toBe(4 * HUD_ICON_CELL);
    const seen = new Set<string>();
    for (const c of a) {
      expect(Number.isInteger(c.sx) && Number.isInteger(c.sy)).toBe(true);
      expect(c.sx).toBe((c.index % HUD_ICON_ATLAS_COLS) * HUD_ICON_CELL);
      expect(c.sy).toBe(Math.floor(c.index / HUD_ICON_ATLAS_COLS) * HUD_ICON_CELL);
      expect(c.sx + HUD_ICON_CELL).toBeLessThanOrEqual(size.w);
      expect(c.sy + HUD_ICON_CELL).toBeLessThanOrEqual(size.h);
      for (let dy = 0; dy < HUD_ICON_CELL; dy++) {
        for (let dx = 0; dx < HUD_ICON_CELL; dx++) {
          const k = `${c.sx + dx},${c.sy + dy}`;
          expect(seen.has(k)).toBe(false); // Überlappung
          seen.add(k);
        }
      }
    }
  });

  it("Pixel-Vergleich: gebackene Zellen sind op-gleich zu den SSOT-Grids", () => {
    const fake = fakeAtlas();
    const atlas = createHudIconAtlas(() => fake.target);
    const cells = hudIconAtlasCells();
    for (const cell of cells) {
      const src = atlas.cell(cell.key);
      expect(src).not.toBeNull();
      src!;
    }
    expect(atlas.rasterCount()).toBe(1); // EIN Bake für alle 18

    for (const cell of cells) {
      const rows = HUD_ICON_GRIDS[cell.key];
      let opaque = 0;
      for (let y = 0; y < HUD_ICON_CELL; y++) {
        for (let x = 0; x < HUD_ICON_CELL; x++) {
          const ch = rows[y][x];
          const painted = fake.pixels.get(`${cell.sx + x},${cell.sy + y}`);
          if (ch === ".") {
            expect(painted).toBeUndefined(); // transparent bleibt transparent
          } else {
            expect(painted).toBe(hudIconCharColorIndex(ch));
            opaque++;
          }
        }
      }
      expect(opaque).toBeGreaterThan(0); // jede Zelle trägt ein Icon
    }
    expect(fake.count()).toBeGreaterThanOrEqual(18 * 8); // Kontur + Körper
  });

  it("unbekannter Key → null (Draw-Pfad überspringt wie bei Text ohne Raster)", () => {
    const fake = fakeAtlas();
    const atlas = createHudIconAtlas(() => fake.target);
    expect(atlas.cell("weapon_gibts_nicht")).toBeNull();
  });
});

describe("render3d-hud-icons: Ops-Plan", () => {
  const state = demoHudCoreState(95.4);

  function iconOps(cache = fakeCache()): Extract<HudOp, { kind: "icon" }>[] {
    return planHudOverlay(hudViewModel(W, H, state), cache)
      .filter((o) => o.kind === "icon") as Extract<HudOp, { kind: "icon" }>[];
  }

  it("je Slot ein Icon-Op mit SSOT-Key (Spiegel iconTextureKey/iconKeyForOffer)", () => {
    const ops = iconOps();
    // Demo-Zustand: ember+frost (Waffen), boots+tome (Passives — echte
    // SSOT-Ids; K3-Befund: das alte Demo-Id "magnet" existiert in der
    // Icon-SSOT nicht und hätte keine Atlas-Zelle)
    expect(ops.map((o) => o.key)).toEqual([
      "weapon_ember", "weapon_frost", "passive_boots", "passive_tome",
    ]);
    for (const o of ops) {
      expect(o.w).toBe(HUD_ICON_CELL);
      expect(o.h).toBe(HUD_ICON_CELL);
      expect(Number.isInteger(o.x) && Number.isInteger(o.y)).toBe(true);
      // Key → Grid-Key → belegte Zelle
      expect(HUD_ICON_GRIDS[hudIconGridKey(`icon_${o.key}`)]).toBeDefined();
    }
  });

  it("Determinismus-Pin: gleicher Zustand → identischer Ops-Plan (inkl. Icon-Keys)", () => {
    const cache = fakeCache();
    const a = planHudOverlay(hudViewModel(W, H, state), cache);
    const b = planHudOverlay(hudViewModel(W, H, state), cache);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("kein Platzhalter-Rest: keine 16×16-/14×14-Rahmen-Rechtecke, crisp-Audit leer", () => {
    const cache = fakeCache();
    const ops = planHudOverlay(hudViewModel(W, H, state), cache);
    const rects = ops.filter((o) => o.kind === "rect") as Extract<HudOp, { kind: "rect" }>[];
    expect(rects.some((r) => r.w === 16 && r.h === 16)).toBe(false);
    expect(rects.some((r) => r.w === 14 && r.h === 14)).toBe(false);
    expect(auditHudOps(ops, W, H)).toEqual([]);
  });
});

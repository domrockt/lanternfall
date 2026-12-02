/**
 * tests/render3d-hit-evo-atlas.test.ts — Lane m11-render3d-hit-evo-atlas (K3).
 *
 * Vertrag: die 4 Evolutionswaffen (`phoenix`, `eternal_winter`, `thorn_storm`,
 * `wrath_pendulum`) und `lantern` haben eigene Einschlag-Tiles im erweiterten
 * 8×10-Atlas. Gepinnt wird:
 *
 *  (a) jede der 5 Sim-Kennungen trifft IHR Tile (64…68) — nicht nur in der
 *      Mapping-Tabelle, sondern im HIT-Slot-Readback der `FxLayer`,
 *  (b) die Basiswaffen-Tiles 59…63 bleiben unverändert, Default bleibt 60,
 *  (c) unbekannte/fehlende Kennung → Tile 60 + HIT_COLOR (bitgleich heute),
 *  (d) Atlas-Readback: 69/80 Slots, keine Überbelegung, RGBA8-VRAM im Budget,
 *      die 5 PNGs halten den Tile-Vertrag (≤8 Palettentöne, harte Alpha,
 *      Luma ≤250, keine dunklen Inseln ≤2 px),
 *  (e) Determinismus: 2 Bakes byte-gleich (SHA-256) und gleich der Datei.
 *
 * Kein WebGL: `FxLayer` ist node-fähig (Atlas null → Maske, Tile bleibt gesetzt).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { createHash } from "node:crypto";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { existsSync, readFileSync } from "node:fs";
// @ts-ignore — Node-Typen (s. o.)
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as THREE from "three";

import {
  FX_HIT_IMPACT_BASES,
  FX_HIT_IMPACT_DEFAULT_BASE,
  FX_HIT_IMPACT_EVO_BASES,
  FX_HIT_IMPACT_TILE_DEFAULT,
  FX_SPRITE_ATLAS_HEIGHT_PX,
  FX_SPRITE_ATLAS_PX,
  FX_SPRITE_ATLAS_ROWS,
  FX_SPRITE_ATLAS_SLOTS,
  FX_SPRITE_ATLAS_TILES,
  FX_SPRITE_FRAME_COUNT,
  FX_SPRITE_TILE_PX,
  FxLayer,
  fxHitImpactEvoTiles,
  fxHitImpactTileForSimWeapon,
  fxHitImpactTileForWeapon,
  fxHitImpactTiles,
  fxHitTintForSimWeapon,
  fxHitTintForWeapon,
  fxSpriteTileOf,
  fxSpriteTiles,
} from "../src/render3d/fx";
import { SIM_EVENT, SIM_WEAPON_ID, SIM_WEAPON_ID_BY_ID, SimEventRing } from "../src/sim/events";
// @ts-ignore — .mjs ohne Deklaration (Muster: tests/acceptance-doc-lint.test.ts)
import { atlasBudget, bakeFive, decodePng, EVO_HIT_TILES, PAL } from "../scripts/m11-fx-hit-evo-atlas-bake.mjs";

const FX_DIR = fileURLToPath(new URL("../public/v2/fx", import.meta.url));

/**
 * Erste Einschlag-Tile = Länge der Waffen-/Evo-Tabelle. ABGELEITET statt
 * hartkodiert (Vertragsänderung 2026-12-02, Lane m11-render3d-vfx-bind-frost-
 * flegel, #34635): deren Auftrag ersetzt die Sticker frost-nova-ring (8) und
 * flail-kugel (1) durch die Rezept-Sets frost-nova (7) und flail-swing (4) —
 * die Einschlag-Tiles rücken damit zwangsläufig nach hinten. Der INVARIANTE
 * Teil dieses Tests (Einschläge folgen lückenlos auf die Waffen-Tabelle,
 * Tiles eindeutig, ≤ Slots) bleibt unverändert scharf.
 */
const IMPACT_BASE = fxSpriteTiles().length;
/** Erwartete Tiles der neuen Einschläge (Reihenfolge = FX_HIT_IMPACT_EVO_BASES). */
const EVO_TILES: ReadonlyArray<{ name: keyof typeof SIM_WEAPON_ID; base: string; tile: number }> = [
  { name: "lantern", base: "lantern-einschlag", tile: IMPACT_BASE + 5 },
  { name: "phoenix", base: "phoenix-einschlag", tile: IMPACT_BASE + 6 },
  { name: "wrath_pendulum", base: "wrath-pendulum-einschlag", tile: IMPACT_BASE + 7 },
  { name: "eternal_winter", base: "eternal-winter-einschlag", tile: IMPACT_BASE + 8 },
  { name: "thorn_storm", base: "thorn-storm-einschlag", tile: IMPACT_BASE + 9 },
];

/** HIT-Slot einer frischen Ebene: das Tile, das der Renderer wirklich bindet. */
function hitTile(simWeaponId?: number): number {
  const ring = new SimEventRing();
  const fx = new FxLayer(new THREE.Scene(), ring);
  if (simWeaponId === undefined) ring.pushHit(0, 1, 64, 96, 20);
  else ring.pushHit(0, 1, 64, 96, 20, simWeaponId);
  fx.update(1 / 240);
  const slot = fx.quads.find((q) => q.active);
  expect(slot).not.toBeUndefined();
  return slot!.spriteTile;
}

const sha = (buf: Uint8Array) => createHash("sha256").update(buf).digest("hex");
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** 8er-Komponenten (nur für den Insel-Zensus der gebackenen Tiles). */
function darkTinyIslands(rgba: Uint8Array, w: number, h: number): number {
  const seen = new Uint8Array(w * h);
  const comps: number[][] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || rgba[i * 4 + 3] < 64) continue;
    seen[i] = 1;
    const stack = [i];
    const cells: number[] = [];
    while (stack.length) {
      const p = stack.pop()!;
      cells.push(p);
      const x = p % w;
      const y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (seen[q] || rgba[q * 4 + 3] < 64) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    comps.push(cells);
  }
  comps.sort((a, b) => b.length - a.length);
  let dark = 0;
  for (const c of comps.slice(1)) {
    if (c.length > 2) continue;
    let s = 0;
    for (const p of c) s += luma(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]);
    if (s / c.length < 140) dark++;
  }
  return dark;
}

describe("K3 (a) — 5 neue Sim-Kennungen treffen je ein eigenes Tile (64…68)", () => {
  it("Mapping + HIT-Slot-Readback + Datei vorhanden", () => {
    for (const e of EVO_TILES) {
      const id = SIM_WEAPON_ID[e.name];
      expect(Number.isInteger(id), e.name).toBe(true);
      expect(id, e.name).toBeGreaterThanOrEqual(1);
      expect(SIM_WEAPON_ID_BY_ID[e.name]).toBe(id);
      expect(fxSpriteTileOf(`${e.base}-f0`)).toBe(e.tile);
      expect(fxHitImpactTileForWeapon(e.name)).toBe(e.tile);
      expect(fxHitImpactTileForSimWeapon(id)).toBe(e.tile);
      expect(hitTile(id), `${e.name} im HIT-Slot`).toBe(e.tile);
      expect(existsSync(`${FX_DIR}/${e.base}-f0.png`), e.base).toBe(true);
    }
    const tiles = EVO_TILES.map((e) => fxHitImpactTileForSimWeapon(SIM_WEAPON_ID[e.name]));
    expect(new Set(tiles).size).toBe(5);
  });

  it("Evo-Tiles folgen lückenlos auf die Basis-Tiles (59…63 → 64…68)", () => {
    const tiles = fxHitImpactEvoTiles();
    expect(tiles).toHaveLength(FX_HIT_IMPACT_EVO_BASES.length);
    expect(tiles).toHaveLength(5);
    tiles.forEach((t, i) => {
      expect(t.name).toBe(`${FX_HIT_IMPACT_EVO_BASES[i]}-f0`);
      expect(t.tile).toBe(FX_SPRITE_FRAME_COUNT + FX_HIT_IMPACT_BASES.length + i);
      expect(fxSpriteTileOf(t.name)).toBe(t.tile);
    });
  });

  it("neue Tiles sind vor-eingefärbt: Tint nahezu neutral (keine Doppel-Tönung)", () => {
    for (const e of EVO_TILES) {
      const tint = fxHitTintForWeapon(e.name);
      // > 0,85 je Kanal: das Tile bringt die Elementfarbe mit, der Tint darf
      // sie nicht erneut abdunkeln (Reviewer: Luma ×0,48–0,61).
      expect(Math.min(...tint), e.name).toBeGreaterThan(0.85);
      expect(fxHitTintForSimWeapon(SIM_WEAPON_ID[e.name])).toEqual(tint);
    }
  });

  it("Feuer vs Eis steckt in den Tiles selbst (warm vs kalt), nicht im Tint", () => {
    const avg = (name: string) => {
      const file = `${FX_DIR}/${name}-f0.png`;
      const img = decodePng(readFileSync(file), file);
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let i = 0; i < img.w * img.h; i++) {
        if (img.rgba[i * 4 + 3] === 0) continue;
        r += img.rgba[i * 4];
        g += img.rgba[i * 4 + 1];
        b += img.rgba[i * 4 + 2];
        n++;
      }
      return { r: r / n, g: g / n, b: b / n };
    };
    const fire = avg("phoenix-einschlag");
    const ice = avg("eternal-winter-einschlag");
    expect(fire.r, "phoenix warm (R > B)").toBeGreaterThan(fire.b);
    expect(ice.b, "eternal_winter kalt (B > R)").toBeGreaterThan(ice.r);
  });
});

describe("K3 (b) — Basiswaffen-Pin: 59…63 unverändert, Default 60", () => {
  it("5 Basis-Einschläge und die Konkreten Tile-Werte", () => {
    expect(FX_HIT_IMPACT_BASES).toEqual([
      "ember-einschlag",
      "flail-einschlag",
      "frost-einschlag",
      "thorn-einschlag",
      "storm-einschlag",
    ]);
    expect(FX_HIT_IMPACT_DEFAULT_BASE).toBe("flail-einschlag");
    expect(FX_HIT_IMPACT_TILE_DEFAULT).toBe(IMPACT_BASE + 1);
    expect(fxHitImpactTileForWeapon("ember")).toBe(IMPACT_BASE);
    expect(fxHitImpactTileForWeapon("flail")).toBe(IMPACT_BASE + 1);
    expect(fxHitImpactTileForWeapon("frost")).toBe(IMPACT_BASE + 2);
    expect(fxHitImpactTileForWeapon("thorn")).toBe(IMPACT_BASE + 3);
    expect(fxHitImpactTileForWeapon("storm")).toBe(IMPACT_BASE + 4);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.ember)).toBe(IMPACT_BASE);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.flail)).toBe(IMPACT_BASE + 1);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.frost)).toBe(IMPACT_BASE + 2);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.thorn)).toBe(IMPACT_BASE + 3);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.storm)).toBe(IMPACT_BASE + 4);
  });

  it("lantern hat jetzt ein eigenes Tile (nicht mehr Default 60)", () => {
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.lantern)).toBe(IMPACT_BASE + 5);
    expect(fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.lantern)).not.toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });
});

describe("K3 (c) — unbekannt/fehlend → Default 60 + HIT_COLOR (bitgleich)", () => {
  it("unbekannte IDs und NONE fallen auf Default, keine Löcher", () => {
    for (const id of [SIM_WEAPON_ID.NONE, 0, 11, 99, 999, -42, Number.NaN]) {
      expect(fxHitImpactTileForSimWeapon(id)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
      expect(fxHitTintForSimWeapon(id)).toEqual(fxHitTintForWeapon("flail"));
    }
    expect(fxHitImpactTileForWeapon("thunder_seal")).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon("soul_beacon")).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon("gibts-nicht")).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(fxHitImpactTileForWeapon(null)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
  });

  it("HIT ohne Kennung bindet im Slot Tile 60 und HIT_COLOR", () => {
    expect(hitTile(undefined)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    expect(hitTile(SIM_WEAPON_ID.NONE)).toBe(FX_HIT_IMPACT_TILE_DEFAULT);
    const ring = new SimEventRing();
    const fx = new FxLayer(new THREE.Scene(), ring);
    ring.pushHit(0, 1, 64, 96, 20);
    fx.update(1 / 240);
    const slot = fx.quads.find((q) => q.active)!;
    expect(slot.kind).toBe(SIM_EVENT.HIT);
    const [r, g, b] = fxHitTintForWeapon("flail");
    expect(slot.r).toBeCloseTo(r, 6);
    expect(slot.g).toBeCloseTo(g, 6);
    expect(slot.b).toBeCloseTo(b, 6);
  });
});

describe("K3 (d) — Atlas-Readback: Slots, Format, VRAM, Tile-Vertrag", () => {
  it("8×10-Geometrie, 69/80 belegt, keine 64/64-Überbelegung, Tiles eindeutig", () => {
    expect(FX_SPRITE_ATLAS_TILES).toBe(8);
    expect(FX_SPRITE_ATLAS_ROWS).toBe(10);
    expect(FX_SPRITE_ATLAS_SLOTS).toBe(80);
    expect(FX_SPRITE_ATLAS_PX).toBe(1024);
    expect(FX_SPRITE_ATLAS_HEIGHT_PX).toBe(1280);
    const all = [...fxSpriteTiles(), ...fxHitImpactTiles(), ...fxHitImpactEvoTiles()];
    expect(all.length).toBe(IMPACT_BASE + 10);
    expect(all.length).toBeGreaterThan(64); // der alte 8×8-Deckel ist aufgehoben
    expect(all.length).toBeLessThanOrEqual(FX_SPRITE_ATLAS_SLOTS);
    expect(new Set(all.map((t) => t.tile)).size).toBe(all.length);
    expect(Math.max(...all.map((t) => t.tile))).toBeLessThan(FX_SPRITE_ATLAS_SLOTS);
  });

  it("VRAM-Budget: RGBA8 5,0 MiB, Delta ≤ +8 MB (auch mit Mip-Reserve)", () => {
    const b = atlasBudget();
    expect(b.widthPx * b.heightPx * 4).toBe(FX_SPRITE_ATLAS_PX * FX_SPRITE_ATLAS_HEIGHT_PX * 4);
    expect(b.rgba8Bytes).toBe(5 * 1048576);
    expect(b.deltaBytes).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(b.withMipsBytes - b.basisBytes).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(b.format).toContain("RGBA8");
  });

  it("die 5 PNGs halten den Tile-Vertrag (128², ≤8 Palettentöne, harte Alpha, keine dunklen Inseln)", () => {
    for (const e of EVO_TILES) {
      const file = `${FX_DIR}/${e.base}-f0.png`;
      const img = decodePng(readFileSync(file), file);
      expect([img.w, img.h], e.base).toEqual([FX_SPRITE_TILE_PX, FX_SPRITE_TILE_PX]);
      const colors = new Set<string>();
      let visible = 0;
      let maxLuma = 0;
      for (let i = 0; i < img.w * img.h; i++) {
        const a = img.rgba[i * 4 + 3];
        // harte Kante: kein halbtransparenter Pixel
        expect(a === 0 || a === 255, `${e.base} alpha@${i}`).toBe(true);
        if (a === 0) continue;
        visible++;
        const c = `${img.rgba[i * 4]},${img.rgba[i * 4 + 1]},${img.rgba[i * 4 + 2]}`;
        colors.add(c);
        const L = luma(img.rgba[i * 4], img.rgba[i * 4 + 1], img.rgba[i * 4 + 2]);
        if (L > maxLuma) maxLuma = L;
        expect(
          PAL.some(
            (p: number[]) =>
              p[0] === img.rgba[i * 4] && p[1] === img.rgba[i * 4 + 1] && p[2] === img.rgba[i * 4 + 2],
          ),
          `${e.base}: Farbe ${c} nicht in src/palette.ts`,
        ).toBe(true);
      }
      expect(visible, e.base).toBeGreaterThan(1000);
      expect(colors.size, e.base).toBeLessThanOrEqual(8);
      expect(maxLuma, e.base).toBeLessThanOrEqual(250);
      expect(darkTinyIslands(img.rgba, img.w, img.h), `${e.base}: dunkle Inseln ≤2 px`).toBe(0);
    }
  });
});

describe("K3 (e) — Determinismus: 2 Bakes byte-gleich, Datei = Bake", () => {
  it("bakeFive() zweimal → identische SHA-256 je Tile", () => {
    const a = bakeFive();
    const b = bakeFive();
    expect(a.map((t: { name: string }) => t.name)).toEqual(b.map((t: { name: string }) => t.name));
    for (let i = 0; i < a.length; i++) {
      expect(sha(a[i].png), a[i].name).toBe(sha(b[i].png));
    }
  }, 60000);

  it("committete PNGs sind exakt der Bake-Output (kein Handedit)", () => {
    for (const t of bakeFive()) {
      const file = `${FX_DIR}/${t.name}-f0.png`;
      expect(existsSync(file), t.name).toBe(true);
      expect(sha(readFileSync(file)), t.name).toBe(sha(t.png));
      expect(sha(t.png), t.name).toMatch(/^[0-9a-f]{64}$/);
    }
  }, 60000);

  it("Tile-Layout ist stabil (zwei Aufrufe gleich, keine Map-Mutation)", () => {
    expect(fxHitImpactEvoTiles()).toEqual(fxHitImpactEvoTiles());
    expect(fxSpriteTiles().length + fxHitImpactTiles().length + fxHitImpactEvoTiles().length).toBe(IMPACT_BASE + 10);
  });

  it("Bake-Reihenfolge (EVO_HIT_TILES) == fx.ts-Reihenfolge (kein stilles Verschieben)", () => {
    expect(EVO_HIT_TILES).toEqual(FX_HIT_IMPACT_EVO_BASES);
  });
});

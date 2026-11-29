/**
 * tests/render3d-groundtex-wiring.test.ts — Lane m11-render3d-groundtex-wiring.
 *
 * Pinnt die Basis-Bodentextur-Anbindung (Dom 17:05Z P1.3 „Bodentextur deutlich
 * detaillierter“, Vorgänger-Karte #22095, Leitfaden §6.1 128 Texel/m):
 *
 * Immer aktiv (Lane-Stand, groundtex.ts liegt erst mit dem Merge von
 * m11-world-boden-detail auf main):
 *   - UV-Skala 4 m/Kachel in src/render3d/terrain.ts UNVERÄNDERT (gepinnte Zeile)
 *   - Biom-Tints UNVERÄNDERT (exakte Palette-Pins mossDark/mossNight/fogBlue)
 *   - WORLD_SEED = 1234 (gleicher Seed → gleiche Textur wie worldfield.ts)
 *
 * Aktiv, sobald src/worldgen/groundtex.ts im Stand liegt (= nach dem Merge):
 *   - terrain.ts importiert makeGroundTextureData aus src/worldgen/groundtex
 *     und übergibt WORLD_SEED (Quelle gepinnt)
 *   - 512 px / 4 m = 128 Texel/m (>= 128, Leitfaden §6.1)
 *   - neutral (r = g = b) — Biom-Tints bestimmen weiter die Farbe
 *   - kachelbar: Wrap-Naht-Mittelwert nicht stärker als Gruppengrenzen-Kontrolle
 *     (gleiche Definition wie tests/worldgen-boden-detail.test.ts)
 *   - deterministisch: gleicher Seed → identische Pixel
 */
import { describe, expect, it } from "vitest";
import { BIOME_TINTS, WORLD_SEED } from "../src/render3d/terrain";
import { PAL } from "../src/palette";
// @ts-expect-error Vite-?raw-Import ohne vite/client-Typen (Repo-Konvention)
import terrainSrc from "../src/render3d/terrain.ts?raw";

const TERRAIN_SRC = terrainSrc;

/** UV-Schleife aus buildChunk — 1 UV-Einheit = 4 m (Textur deckt 4 m ab). */
const UV_LINE =
  "uv.setXY(i, (pos.getX(i) + ox + half) / 4, -(pos.getZ(i) + oz + half) / 4);";

describe("render3d groundtex wiring — UV-Skala/Tints unverändert (immer aktiv)", () => {
  it("UV-Skala bleibt 4 m/Kachel (gepinnte Zeile, bytegleich)", () => {
    expect(TERRAIN_SRC).toContain(UV_LINE);
  });

  it("BIOME_TINTS unverändert: mossDark(29)/mossNight(28)/fogBlue(6), exakte Palette-Farben", () => {
    expect(BIOME_TINTS.length).toBe(3);
    expect(BIOME_TINTS[0]).toBe(PAL[29]);
    expect(BIOME_TINTS[1]).toBe(PAL[28]);
    expect(BIOME_TINTS[2]).toBe(PAL[6]);
    // Palette-Pins selbst (verschiebt sich eine Palette-Zeile, fällt der Test auf)
    expect([PAL[29], PAL[28], PAL[6]]).toEqual([0x22382a, 0x16261e, 0x3a4a5c]);
  });

  it("Seed stabil: WORLD_SEED = 1234 (identisch zu worldfield.ts)", () => {
    expect(WORLD_SEED).toBe(1234);
    expect(TERRAIN_SRC).toContain("WORLD_SEED = 1234");
  });
});

// ---------- Pins, die groundtex.ts voraussetzen (aktiv ab Merge) ------------

// @ts-expect-error import.meta.glob existiert ohne vite/client-Typen nicht (Repo-Konvention)
const gtLoaders = import.meta.glob("../src/worldgen/groundtex.ts") as Record<
  string,
  () => Promise<GroundtexModule>
>;
/** import.meta.glob listet nur EXISTIERENDE Dateien: im Lane-Stand leer,
 *  nach dem Vorgänger-Merge automatisch besetzt → Pins werden aktiv. */
const gtAvailable = Object.keys(gtLoaders).length > 0;
const dgt = gtAvailable ? describe : describe.skip;
type GroundtexModule = {
  GROUND_TEX_PX: number;
  GROUND_TILE_M: number;
  makeGroundTextureData(seed: number): { size: number; data: Uint8Array };
};
async function loadGroundtex(): Promise<GroundtexModule> {
  const mod = await gtLoaders["../src/worldgen/groundtex.ts"]();
  return mod as GroundtexModule;
}

dgt("render3d groundtex wiring — Quelle/Texeldichte/Kachelbarkeit (ab groundtex-Merge)", () => {
  it("terrain.ts bezieht die Basis-Textur aus src/worldgen/groundtex (Quelle gepinnt)", async () => {
    expect(TERRAIN_SRC).toContain('import { makeGroundTextureData } from "../worldgen/groundtex"');
    expect(TERRAIN_SRC).toContain("makeGroundTextureData(WORLD_SEED)");
    const gt = await loadGroundtex();
    expect(typeof gt.makeGroundTextureData).toBe("function");
    expect(gt.GROUND_TILE_M).toBe(4); // UV-Skala /4 in terrain.ts muss zur Kachel passen
  });

  it("Texeldichte: 512 px / 4 m = 128 Texel/m (>= 128, Leitfaden §6.1)", async () => {
    const gt = await loadGroundtex();
    expect(gt.GROUND_TEX_PX).toBe(512);
    expect(gt.GROUND_TEX_PX / gt.GROUND_TILE_M).toBeGreaterThanOrEqual(128);
  });

  it("neutral (r = g = b), deterministisch, kachelbar (Naht <= 2x Kontrolle + 4)", async () => {
    const gt = await loadGroundtex();
    const a = gt.makeGroundTextureData(WORLD_SEED);
    const b = gt.makeGroundTextureData(WORLD_SEED);
    expect(a.size).toBe(512);
    expect(Array.from(a.data).join(",")).toBe(Array.from(b.data).join(",")); // Determinismus

    let maxDev = 0;
    for (let i = 0; i < a.size * a.size; i++) {
      const r = a.data[i * 4], g = a.data[i * 4 + 1], bl = a.data[i * 4 + 2];
      maxDev = Math.max(maxDev, Math.abs(r - g), Math.abs(g - bl), Math.abs(r - bl));
    }
    expect(maxDev).toBe(0); // neutral — Biom-Tints bestimmen die Farbe

    const lum = (d: Uint8Array, x: number, y: number) => d[(y * a.size + x) * 4];
    const diffCol = (x0: number, x1: number) => {
      let s = 0;
      for (let y = 0; y < a.size; y++) s += Math.abs(lum(a.data, x0, y) - lum(a.data, x1, y));
      return s / a.size;
    };
    const seam = diffCol(0, a.size - 1);
    const ctrl = Math.max(diffCol(99, 100), diffCol(201, 202));
    expect(seam).toBeLessThanOrEqual(ctrl * 2 + 4); // gleiche Definition wie Vorgänger-Pin
  });
});

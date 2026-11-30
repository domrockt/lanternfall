/**
 * Test-Pins m11-worldgen-fels-tex-generator (K2) — Fels-Textur-Generator.
 *
 * Grenzen G1–G5 aus docs/lanes/m11-worldgen-fels-tex-generator.md
 * (VOR der Messung fixiert, Commit 5bdda7a5):
 *   G1 Kachelbarkeit: Naht <= 2 × Kontroll-Mittelwert + 4 (Basis col+row,
 *      Krone/Fuß col; row exempt — vertikale Design-Bänder, dort Kommentar)
 *   G2 Palette: nur Rampen-Farben, Median-Luminanz 0,16–0,34, b >= r (kühl)
 *   G3 Schicht-Horizontalität: H = (mean|dy|−mean|dx|)/(mean|dy|+mean|dx|) >= 0,20
 *      über Gesteins-Region ohne Riss-Kerne (nur fels_basis)
 *   G4 512 px / 4 m = 128 Texel/m
 *   G5 Determinismus je Seed
 */

import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import {
  makeRockTextureData,
  ROCK_RAMP_BASIS,
  ROCK_RAMP_FUSS,
  ROCK_RAMP_MOSS,
  ROCK_TEX_PX,
  ROCK_TILE_KINDS,
  ROCK_TILE_M,
  type RockTileKind,
} from "../src/worldgen/rocktex";

const SEED = 118990;
const S = ROCK_TEX_PX;
const KINDS: RockTileKind[] = [...ROCK_TILE_KINDS];
const PAL_SET = new Set<number>(PAL);

const tex = Object.fromEntries(
  KINDS.map((k) => [k, makeRockTextureData(k, SEED)]),
) as Record<RockTileKind, ReturnType<typeof makeRockTextureData>>;

const lum = new Float32Array(S * S);
for (let i = 0; i < S * S; i++) {
  const d = tex.fels_basis.data;
  lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
}

describe("worldgen rocktex — K4 rock-set.ts Export-Vertrag (Wiring-Job konsumiert)", () => {
  it("ROCK_TILES: 3 Spezifikationen mit 512 px / 4 m / Paletten-Rampen", async () => {
    const { ROCK_TILES, ROCK_TEX_PX: PX, ROCK_TILE_M: TM } = await import("../assets/world/rock-set");
    expect(Object.keys(ROCK_TILES).sort()).toEqual(["fels_basis", "fels_fuss", "fels_krone"]);
    for (const k of KINDS) {
      expect(ROCK_TILES[k].px).toBe(512);
      expect(ROCK_TILES[k].tileM).toBe(4);
      expect(ROCK_TILES[k].rampHexes.length).toBeGreaterThan(0);
    }
    expect(PX).toBe(ROCK_TEX_PX);
    expect(TM).toBe(ROCK_TILE_M);
  });

  it("ROCK_WALL_BANDS: Krone/Körper/Fuß abgedeckt, Gewichte > 0, Tints sind Palettenfarben", async () => {
    const { ROCK_WALL_BANDS } = await import("../assets/world/rock-set");
    expect(ROCK_WALL_BANDS.map((b) => b.role)).toEqual(["crown", "body", "foot"]);
    expect(ROCK_WALL_BANDS.map((b) => b.kind)).toEqual(["fels_krone", "fels_basis", "fels_fuss"]);
    for (const b of ROCK_WALL_BANDS) {
      expect(b.weight).toBeGreaterThan(0);
      expect(b.tintAlpha).toBeGreaterThanOrEqual(0);
      expect(b.tintAlpha).toBeLessThanOrEqual(1);
      expect(PAL_SET.has(b.tintHex)).toBe(true); // nur Palettenfarben
    }
  });

  it("rockTileFor + rockTileSeed: deterministisch, krone/fuss/basis haben gemeinsame Basis-Erzeugung", async () => {
    const { rockTileFor, rockTileSeed, makeRockTile } = await import("../assets/world/rock-set");
    expect(rockTileFor("crown")).toBe("fels_krone");
    expect(rockTileFor("body")).toBe("fels_basis");
    expect(rockTileFor("foot")).toBe("fels_fuss");
    expect(rockTileSeed(4242, "fels_basis")).toBe(rockTileSeed(4242, "fels_basis"));
    expect(rockTileSeed(4242, "fels_basis")).not.toBe(rockTileSeed(4243, "fels_basis"));
    const a = makeRockTile("fels_basis", 4242);
    const b = makeRockTile("fels_basis", 4242);
    expect(Array.from(a.data).join(",")).toBe(Array.from(b.data).join(","));
    expect(a.size).toBe(512);
  });
});

describe("worldgen rocktex — G5 Determinismus", () => {
  it("gleicher Seed → byteidentische Pixel (alle 3 Kacheln)", () => {
    for (const k of KINDS) {
      const b = makeRockTextureData(k, SEED);
      // Bytegleichheit ohne 2-MB-String (Reviewer-Nit)
      let same = true;
      for (let i = 0; i < b.data.length; i++) if (b.data[i] !== tex[k].data[i]) { same = false; break; }
      expect(same).toBe(true);
    }
  });

  it("anderer Seed → andere Pixel (Seed-Parameter wirkt)", () => {
    const b = makeRockTextureData("fels_basis", SEED + 1);
    expect(Array.from(b.data).join(",")).not.toBe(Array.from(tex.fels_basis.data).join(","));
  });
});

describe("worldgen rocktex — G1 Kachelbarkeit (Naht <= 2x Kontrolle + 4)", () => {
  const diffCol = (x0: number, x1: number, l: Float32Array) => {
    let d = 0;
    for (let y = 0; y < S; y++) d += Math.abs(l[y * S + x0] - l[y * S + x1]);
    return d / S;
  };
  const diffRow = (y0: number, y1: number, l: Float32Array) => {
    let d = 0;
    for (let x = 0; x < S; x++) d += Math.abs(l[y0 * S + x] - l[y1 * S + x]);
    return d / S;
  };
  const lumOf = (k: RockTileKind) => {
    const l = new Float32Array(S * S);
    const d = tex[k].data;
    for (let i = 0; i < S * S; i++) {
      l[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    }
    return l;
  };

  it("fels_basis: Wrap-Naht (col UND row) <= 2x Kontroll-Mittelwert + 4", () => {
    const ctrl = Math.max(
      diffCol(99, 100, lum), diffCol(201, 202, lum),
      diffRow(99, 100, lum), diffRow(201, 202, lum),
    );
    expect(diffCol(0, S - 1, lum)).toBeLessThanOrEqual(ctrl * 2 + 4);
    expect(diffRow(0, S - 1, lum)).toBeLessThanOrEqual(ctrl * 2 + 4);
  });

  it("fels_krone / fels_fuss: Wrap-Naht col <= 2x Kontrolle + 4 (row exempt: Design-Band)", () => {
    for (const k of ["fels_krone", "fels_fuss"] as const) {
      const l = lumOf(k);
      const ctrl = Math.max(diffCol(99, 100, l), diffCol(201, 202, l));
      expect(diffCol(0, S - 1, l)).toBeLessThanOrEqual(ctrl * 2 + 4);
    }
  });
});

describe("worldgen rocktex — G2 Palette (ZIELBILD-Band, kühles Moor-Gestein)", () => {
  const rampHex = new Set<number>([
    ...ROCK_RAMP_BASIS, ...ROCK_RAMP_MOSS, ...ROCK_RAMP_FUSS,
  ]);

  it("nur Rampen-Farben aus src/palette.ts (G2, Palette-Regel)", () => {
    const violations: number[] = [];
    for (const k of KINDS) {
      const d = tex[k].data;
      for (let i = 0; i < S * S; i++) {
        const hex = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
        if (!rampHex.has(hex)) violations.push(hex);
      }
    }
    expect(violations).toEqual([]); // Set-Membership, kein expect je Pixel
  });

  it("Median-Luminanz im ZIELBILD-Band 0,16–0,34 und kühlschattig (b >= r)", () => {
    for (const k of KINDS) {
      const d = tex[k].data;
      const lums: number[] = [];
      let bMinusR = 0;
      for (let i = 0; i < S * S; i++) {
        lums.push((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255);
        bMinusR += d[i * 4 + 2] - d[i * 4];
      }
      lums.sort((a, b) => a - b);
      const median = lums[lums.length >> 1];
      expect(median).toBeGreaterThanOrEqual(0.16);
      expect(median).toBeLessThanOrEqual(0.34);
      expect(bMinusR).toBeGreaterThanOrEqual(0); // kühl: kein Warmstich
    }
  });
});

describe("worldgen rocktex — G3 Schicht-Horizontalität (fels_basis)", () => {

  it("Gradienten-Anisotropie H = (mean|dy|−mean|dx|)/(mean|dy|+mean|dx|) >= 0,20 (ohne Risse)", () => {
    const crack = new Uint8Array(S * S);
    makeRockTextureData("fels_basis", SEED, { crack });
    let sd = 0;
    let sr = 0;
    let n = 0;
    for (let y = 1; y < S - 1; y++) {
      for (let x = 1; x < S - 1; x++) {
        const i = y * S + x;
        if (crack[i] > 0 || crack[i + 1] > 0 || crack[i + S] > 0) continue;
        sd += Math.abs(lum[i + 1] - lum[i]);
        sr += Math.abs(lum[i + S] - lum[i]);
        n++;
      }
    }
    const mdx = sd / n;
    const mdy = sr / n;
    const H = (mdy - mdx) / (mdy + mdx);
    expect(H).toBeGreaterThanOrEqual(0.2);
  });
});

describe("worldgen rocktex — G4 Skalierung + Export-Vertrag (K4)", () => {
  it("512 px / 4 m = 128 Texel/m (>= 32 Texel/m Leitfaden)", () => {
    expect(ROCK_TEX_PX).toBe(512);
    expect(ROCK_TEX_PX / ROCK_TILE_M).toBeGreaterThanOrEqual(32);
    expect(ROCK_TEX_PX / ROCK_TILE_M).toBe(128);
  });

  it("Export-Vertrag: 3 Kachel-Arten, Rampen aufsteigend hell, Band-Konstanten", () => {
    expect(KINDS).toEqual(["fels_basis", "fels_krone", "fels_fuss"]);
    const asc = (r: readonly number[]) =>
      r.every((h, i) => i === 0 || h > r[i - 1]);
    expect(asc(ROCK_RAMP_BASIS.map((h) => (0.299 * ((h >> 16) & 255) + 0.587 * ((h >> 8) & 255) + 0.114 * (h & 255))))).toBe(true);
    expect(asc(ROCK_RAMP_MOSS.map((h) => (0.299 * ((h >> 16) & 255) + 0.587 * ((h >> 8) & 255) + 0.114 * (h & 255))))).toBe(true);
    expect(asc(ROCK_RAMP_FUSS.map((h) => (0.299 * ((h >> 16) & 255) + 0.587 * ((h >> 8) & 255) + 0.114 * (h & 255))))).toBe(true);
    for (const k of KINDS) {
      expect(tex[k].size).toBe(512);
      expect(tex[k].kind).toBe(k);
      expect(tex[k].data.length).toBe(512 * 512 * 4);
    }
  });

  it("fels_krone: Moos nur im oberen Bereich (Maske), Rand vorhanden", () => {
    const moss = new Uint8Array(S * S);
    makeRockTextureData("fels_krone", SEED, { moss });
    let mossTop = 0;
    let mossBottom = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (moss[y * S + x]) (y < 160 ? mossTop++ : mossBottom++);
      }
    }
    expect(mossTop).toBeGreaterThan(S * 40); // Band sichtbar gefüllt
    expect(mossBottom).toBe(0); // keine Büschel unterhalb der Kronen-Region
  });

  it("fels_fuss: Geröll nur im unteren Bereich, Kontaktschatten unten dunkler als Gestein", () => {
    const rubble = new Uint8Array(S * S);
    const d = makeRockTextureData("fels_fuss", SEED, { rubble }).data;
    let rubbleTop = 0;
    let rubbleBottom = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (rubble[y * S + x]) (y < S - 170 ? rubbleTop++ : rubbleBottom++);
      }
    }
    expect(rubbleBottom).toBeGreaterThan(2800); // m11-worldgen-fels-fuss-geroell K2: Geröll gebündelt (40–50 Cluster à 3–6 Steine statt 190 Einzelpunkte) → geringere Fläche, Bands-Beleg in docs/lanes/m11-worldgen-fels-fuss-geroell.md
    expect(rubbleTop).toBe(0);
    const rowLum = (y: number) => {
      let v = 0;
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4;
        v += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      }
      return v / S / 255;
    };
    expect(rowLum(S - 6)).toBeLessThan(rowLum(200)); // Kontakt deutlich dunkler
  });
});

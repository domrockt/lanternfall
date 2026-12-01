/**
 * tests/m11-weltkachel-4m-satz.test.ts — Lane m11-worldgen-weltkachel-4m-satz K3.
 *
 * Vertrag des 4-m-Kachelsatzes (src/worldgen/preview/textures.ts):
 *  - 512 px je Kante = 4 m bei 128 Texel/m (Konstante + Weltkante),
 *  - 4 Varianten je Layer, deterministisch und untereinander verschieden,
 *  - Layer-Statistik (Luma ±2, mittlere Chroma ±0,02) gegen die 128-px-Fassung,
 *  - nur Palettenfarben, deckend (Alpha 255),
 *  - 2x2-Pack (1024² je Layer) enthaelt die Varianten unveraendert,
 *  - die bestehende API `makeGroundTiles()` bleibt BYTEGLEICH (Hash-Pin).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt node:crypto bereit.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { GROUND_UV_GLSL, TERRAIN_FRAG_SRC } from "../src/render3d/worldfield";
import {
  GROUND_LAYERS,
  GROUND_TILE_PX,
  GROUND_TILE4M_M,
  GROUND_TILE4M_PX,
  GROUND_TILE4M_VARIANTS,
  makeGroundTiles,
  makeGroundTiles4m,
  makeGroundTiles4mPacked,
} from "../src/worldgen/preview/textures";

/** Bytegleichheits-Pin der 128-px-Fassung (Stand main, Vorher-Messung K0). */
const HASH_128 = "8959f0bae983e08db353ee7b39d2372f788e2657676c0f0f132eda8c15a761dc";

const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

function layerStats(buf: Uint8Array, px: number, layer: number): { luma: number; chroma: number } {
  const off = layer * px * px * 4;
  const n = px * px;
  let sl = 0;
  let sc = 0;
  for (let i = 0; i < n; i++) {
    const r = buf[off + i * 4];
    const g = buf[off + i * 4 + 1];
    const b = buf[off + i * 4 + 2];
    sl += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sc += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }
  return { luma: sl / n, chroma: sc / n };
}

function pairDelta(a: Uint8Array, b: Uint8Array, px: number, layer: number): number {
  const off = layer * px * px * 4;
  let s = 0;
  for (let i = 0; i < px * px; i++) {
    const o = off + i * 4;
    s += (Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2])) / 3;
  }
  return s / (px * px);
}

describe("4-m-Kachelsatz: Konstanten und Texeldichte", () => {
  it("512 px je Kachel, 4 m Weltkante, 128 Texel/m", () => {
    expect(GROUND_TILE4M_PX).toBe(512);
    expect(GROUND_TILE4M_M).toBe(4);
    expect(GROUND_TILE4M_PX / GROUND_TILE4M_M).toBe(128);
    // gleiche Texeldichte wie die 1-m-Fassung (GROUND_TILE_PX = 128 px / 1 m)
    expect(GROUND_TILE4M_PX / GROUND_TILE4M_M).toBe(GROUND_TILE_PX);
    expect(GROUND_TILE4M_VARIANTS).toBe(4);
    expect(GROUND_LAYERS).toBe(6);
  });
});

describe("bestehende API bleibt bytegleich", () => {
  it("makeGroundTiles() hat den gepinnten Hash und die alte Groesse", () => {
    const buf = makeGroundTiles();
    expect(buf.length).toBe(GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4);
    expect(sha256(buf)).toBe(HASH_128);
  });
});

describe("makeGroundTiles4m: Groesse, Determinismus, Deckung", () => {
  it("liefert 6 Layer × 512 × 512 RGBA je Variante", () => {
    for (let v = 0; v < GROUND_TILE4M_VARIANTS; v++) {
      expect(makeGroundTiles4m(v).length).toBe(GROUND_LAYERS * GROUND_TILE4M_PX * GROUND_TILE4M_PX * 4);
    }
  });

  it("ist deterministisch (zwei Aufrufe bitgleich)", () => {
    for (const v of [0, 1, 2, 3]) {
      expect(sha256(makeGroundTiles4m(v))).toBe(sha256(makeGroundTiles4m(v)));
    }
    // verschiedene Varianten sind NICHT bitgleich (sonst waere die Variante wirkungslos)
    expect(sha256(makeGroundTiles4m(0))).not.toBe(sha256(makeGroundTiles4m(1)));
  });

  it("ist deckend (Alpha 255 auf allen Pixeln) — Alpha-Test-Boden", () => {
    for (const v of [0, GROUND_TILE4M_VARIANTS - 1]) {
      const buf = makeGroundTiles4m(v);
      let bad = 0;
      for (let i = 3; i < buf.length; i += 4) if (buf[i] !== 255) bad++;
      expect(bad).toBe(0);
    }
  });

  it("nutzt nur Palettenfarben (Regel src/palette.ts)", () => {
    const allowed = new Set(PAL.map((hex) => `${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255}`));
    for (let v = 0; v < GROUND_TILE4M_VARIANTS; v++) {
      const buf = makeGroundTiles4m(v);
      for (let i = 0; i < buf.length; i += 4 * 37) {
        expect(allowed.has(`${buf[i]},${buf[i + 1]},${buf[i + 2]}`)).toBe(true);
      }
    }
  });
});

describe("Varianten: verschieden und statistisch im Band der 128er-Fassung", () => {
  const base = makeGroundTiles();
  const variants = Array.from({ length: GROUND_TILE4M_VARIANTS }, (_, v) => makeGroundTiles4m(v));

  it("vier Varianten sind je Layer paarweise verschieden (mean |dRGB| >= 2)", () => {
    for (let l = 0; l < GROUND_LAYERS; l++) {
      for (let a = 0; a < variants.length; a++) {
        for (let b = a + 1; b < variants.length; b++) {
          expect(pairDelta(variants[a], variants[b], GROUND_TILE4M_PX, l)).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it("Luma je Layer ±2 und mittlere Chroma ±0,02 gegen die 128-px-Fassung", () => {
    for (let l = 0; l < GROUND_LAYERS; l++) {
      const ref = layerStats(base, GROUND_TILE_PX, l);
      for (let v = 0; v < variants.length; v++) {
        const s = layerStats(variants[v], GROUND_TILE4M_PX, l);
        expect(Math.abs(s.luma - ref.luma), `Layer ${l} Variante ${v} Luma`).toBeLessThanOrEqual(2);
        expect(Math.abs(s.chroma - ref.chroma), `Layer ${l} Variante ${v} Chroma`).toBeLessThanOrEqual(0.02);
      }
    }
  });
});

describe("Shader-Vertrag: 4-m-Weltperiode, 128 Texel/m, 4 Varianten", () => {
  it("TERRAIN_FRAG nutzt GROUND_UV_GLSL (Shader-Flip ist verdrahtet, kein toter Code)", () => {
    expect(TERRAIN_FRAG_SRC).toContain(GROUND_UV_GLSL);
    // die alte 1-m-Zeile darf nicht mehr im Boden-Pfad stehen
    expect(TERRAIN_FRAG_SRC).not.toContain("vWorld.xz : (abs(nFace.x) > 0.5 ? vWorld.zy : vWorld.xy);");
  });

  it("Weltperiode 4 m, 4 Varianten, 128 Texel/m in der UV-Skala", () => {
    expect(GROUND_UV_GLSL).toContain("floor(uvW / 4.0)");
    expect(GROUND_UV_GLSL).toContain("floor(cellHash * 3.999)");
    // 4 m = 0,5 der 1024er-Textur (512 px) -> 0,125 UV je Weltmeter
    expect(GROUND_UV_GLSL).toContain("uvW * 0.1250");
    expect(1 / 0.125).toBe(8); // 8 Weltmeter je Textur = 2x2 Kacheln a 4 m
    expect(0.5 / 0.125).toBe(4); // eine Kachel = 4 m
    expect(GROUND_TILE4M_PX / 4).toBe(128); // 512 px / 4 m
  });

  it("6 Boden-Samples wie vorher (+0 Textur-Samples)", () => {
    const start = TERRAIN_FRAG_SRC.indexOf("vec3 albedo =");
    const ground = TERRAIN_FRAG_SRC.slice(start, start + 800);
    const hits = ground.match(/texture2D\(uT[0-5], uv\)/g) ?? [];
    expect(hits.length).toBe(6);
    for (let i = 0; i < 6; i++) expect(ground).toContain("texture2D(uT" + i + ", uv)");
  });
});

describe("2x2-Pack (1024² je Layer) fuer den Shader", () => {
  it("enthaelt jede Variante unveraendert in ihrem Quadranten", () => {
    const packed = makeGroundTiles4mPacked();
    const px = GROUND_TILE4M_PX;
    const w = px * 2;
    expect(packed.length).toBe(GROUND_LAYERS * w * w * 4);
    for (let v = 0; v < GROUND_TILE4M_VARIANTS; v++) {
      const set = makeGroundTiles4m(v);
      const qx = v % 2;
      const qy = (v / 2) | 0;
      // Stichprobe: 16 Zeilen je Layer, volle Quadrantenbreite
      for (let l = 0; l < GROUND_LAYERS; l++) {
        for (let k = 0; k < 16; k++) {
          const y = (k * 37) % px;
          const srcOff = l * px * px * 4 + y * px * 4;
          const dstOff = l * w * w * 4 + ((qy * px + y) * w + qx * px) * 4;
          expect(sha256(packed.subarray(dstOff, dstOff + px * 4))).toBe(
            sha256(set.subarray(srcOff, srcOff + px * 4)),
          );
        }
      }
    }
  });

  it("ist deterministisch (zwei Aufrufe bitgleich) und 24 MB Basis", () => {
    const a = makeGroundTiles4mPacked();
    expect(sha256(a)).toBe(sha256(makeGroundTiles4mPacked()));
    expect(a.length).toBe(GROUND_LAYERS * 1024 * 1024 * 4);
    expect(a.length / 1048576).toBeLessThanOrEqual(24);
  });
});

/**
 * tests/m11-render3d-weltkachel-uv4m.test.ts — Lane m11-render3d-weltkachel-uv-4m K3.
 *
 * Vertrag des sichtbaren WorldField-Bodens (src/render3d/worldfield.ts):
 *  (a) die Bodenkachel-UV sampelt mit 4-m-Weltperiode (floor(uvW / 4.0),
 *      0,5 der 1024²-Textur je 4 m = 0,1250-Faktor, 128 Texel/m), und es gibt
 *      keinen 1-m-Zuweisungspfad `vec2 uv = … vWorld.xz` mehr,
 *  (b) die Variantenwahl ist deterministisch aus der 4-m-Zelle (gleiche
 *      Weltposition → gleiche Variante, Nachbarzelle nicht zwangsläufig gleich,
 *      alle 4 Varianten erreichbar) — geprüft über dieselbe Hash-Formel, die
 *      der exportierte GLSL-Block verwendet,
 *  (c) der 2×2-Pack bleibt 1024×1024 × 6 Layer (= 24,0 MB Basis).
 *
 * Kein GPU-Zwang: Source-/Datenvertrag, damit die Suite ohne WebGL läuft.
 */
import { describe, expect, it } from "vitest";
import { GROUND_UV_GLSL, TERRAIN_FRAG_SRC } from "../src/render3d/worldfield";
import {
  GROUND_LAYERS,
  GROUND_TILE4M_M,
  GROUND_TILE4M_PX,
  GROUND_TILE4M_VARIANTS,
  makeGroundTiles4mPacked,
} from "../src/worldgen/preview/textures";

/** Dieselbe Adressierung, die GROUND_UV_GLSL als GLSL ausführt:
 *  groundCell = floor(uvW / 4.0), cellHash = fract(sin(dot(cell, (127.1,311.7)))*43758.5453),
 *  variantIdx = floor(cellHash * 3.999). */
function variantForCell(cellX: number, cellZ: number): number {
  const s = Math.sin(cellX * 127.1 + cellZ * 311.7) * 43758.5453;
  const cellHash = s - Math.floor(s); // fract(), auch für negative s
  return Math.floor(cellHash * (GROUND_TILE4M_VARIANTS - 0.001));
}

describe("(a) Shader: Bodenkachel-UV mit 4-m-Weltperiode, kein 1-m-Pfad", () => {
  it("adressiert die Zelle mit floor(uvW / 4.0)", () => {
    expect(GROUND_UV_GLSL).toContain(`floor(uvW / ${GROUND_TILE4M_M.toFixed(1)})`);
    expect(GROUND_TILE4M_M).toBe(4);
  });

  it("skaliert die 1024²-Packtextur mit 0,5 je 4 m (= 0,1250 pro Weltmeter)", () => {
    expect(GROUND_UV_GLSL).toContain("uvW * 0.1250 + variantOff");
    // 0,5 (Packhälfte) / 4 m = 0,125 → 4 m = 512 px = 128 Texel/m
    expect(GROUND_TILE4M_PX / GROUND_TILE4M_M).toBe(128);
  });

  it("hat keinen 1-m-Zuweisungspfad mehr (uv = vWorld.xz ohne Divisor)", () => {
    expect(GROUND_UV_GLSL).not.toMatch(/vec2\s+uv\s*=\s*abs\(nFace\.y\)/);
    expect(GROUND_UV_GLSL).not.toContain("vec2 uv = uvW;");
  });

  it("waehlt die Variante per Zell-Hash (kein rand/Zeit/Frame-Input)", () => {
    expect(GROUND_UV_GLSL).toContain("vec2(127.1, 311.7)");
    expect(GROUND_UV_GLSL).toContain("43758.5453");
    expect(GROUND_UV_GLSL).toContain(`floor(cellHash * ${(GROUND_TILE4M_VARIANTS - 0.001).toFixed(3)})`);
    expect(GROUND_UV_GLSL).toContain("mod(variantIdx, 2.0)");
    expect(GROUND_UV_GLSL).toContain("floor(variantIdx * 0.5)");
    expect(GROUND_UV_GLSL).not.toMatch(/\brand\s*\(/);
    expect(GROUND_UV_GLSL).not.toContain("uTime");
  });

  it("bleibt bei 6 Boden-Samplern / 6 texture2D-Aufrufen", () => {
    expect(GROUND_LAYERS).toBe(6);
    const hits = TERRAIN_FRAG_SRC.match(/texture2D\(uT[0-5], uv\)/g) ?? [];
    expect(hits.length).toBe(6);
    // Der exportierte Block wird tatsächlich in den Terrain-Shader eingesetzt.
    expect(TERRAIN_FRAG_SRC).toContain(GROUND_UV_GLSL);
  });
});

describe("(b) Varianten-Adressierung ist deterministisch aus Weltkoordinaten", () => {
  it("gleiche 4-m-Zelle ergibt immer dieselbe Variante", () => {
    for (const [cx, cz] of [
      [0, 0],
      [16, 16],
      [-7, 23],
      [127, -311],
    ] as const) {
      const first = variantForCell(cx, cz);
      for (let i = 0; i < 10; i++) expect(variantForCell(cx, cz)).toBe(first);
    }
  });

  it("liefert nur Indizes 0..3", () => {
    for (let cz = -20; cz <= 20; cz++) {
      for (let cx = -20; cx <= 20; cx++) {
        const v = variantForCell(cx, cz);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(GROUND_TILE4M_VARIANTS - 1);
      }
    }
  });

  it("nutzt alle 4 Varianten und laesst Nachbarzellen nicht zwangslaeufig gleich", () => {
    const seen = new Set<number>();
    let sameNeighbour = 0;
    let diffNeighbour = 0;
    for (let cz = -12; cz <= 12; cz++) {
      for (let cx = -12; cx <= 12; cx++) {
        const v = variantForCell(cx, cz);
        seen.add(v);
        const right = variantForCell(cx + 1, cz);
        const down = variantForCell(cx, cz + 1);
        if (right === v) sameNeighbour++;
        else diffNeighbour++;
        if (down === v) sameNeighbour++;
        else diffNeighbour++;
      }
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    // weder einfarbig noch schachbrettartig: beide Fälle kommen vor
    expect(sameNeighbour).toBeGreaterThan(0);
    expect(diffNeighbour).toBeGreaterThan(0);
  });
});

describe("(c) 2×2-Pack: 1024×1024 × 6 Layer = 24,0 MB Basis", () => {
  it("Packgroesse und Konstanten bleiben unveraendert", () => {
    expect(GROUND_TILE4M_PX).toBe(512);
    expect(GROUND_TILE4M_PX * 2).toBe(1024);
    expect(GROUND_TILE4M_VARIANTS).toBe(4);
    expect(GROUND_LAYERS).toBe(6);
    const packed = makeGroundTiles4mPacked();
    expect(packed.length).toBe(GROUND_LAYERS * 1024 * 1024 * 4);
    expect(packed.length).toBe(24 * 1024 * 1024);
  });
});

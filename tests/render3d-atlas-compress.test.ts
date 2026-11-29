// Tests für die ASTC/KTX2-Pins der Lane m11-render3d-atlas-compress (K4):
// Checksumme (Stale-Schutz-Vertrag Runtime↔Manifest), KTX2-Parser-Vertrag und
// Pins auf die committeten Deliverables (public/v2/enemies/atlas-combined.*).
// Die WebGL-Bake selbst ist Browser-only — hier werden die reinen Funktionen
// aus src/render3d/sprites.ts + die gebackenen Artefakte geprüft.
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { resolve } from "node:path";
import {
  ATLAS_COLS,
  CELL,
  VK_FORMAT_ASTC_4X4_UNORM_BLOCK,
  fnv1a32,
  parseKtx2Astc,
  planAtlasBlocks,
} from "../src/render3d/sprites";

const KTX2_PATH = resolve("public/v2/enemies/atlas-combined.ktx2");
const MANIFEST_PATH = resolve("public/v2/enemies/atlas-combined.json");

describe("fnv1a32 (Stale-Schutz-Checksumme Runtime-Bake ↔ Manifest)", () => {
  it("bekannte FNV-1a-32-Werte (leer, ein Byte)", () => {
    expect(fnv1a32(new Uint8Array(0))).toBe(0x811c9dc5);
    expect(fnv1a32(new Uint8Array([0x61]))).toBe(0xe40c292c); // "a"
  });

  it("identische Bytes → gleiche Checksumme; 1 Byte Drift → andere", () => {
    const a = new Uint8Array([1, 2, 3, 4, 255, 0, 128]);
    const b = new Uint8Array([1, 2, 3, 4, 255, 0, 128]);
    const c = new Uint8Array([1, 2, 3, 4, 255, 1, 128]);
    expect(fnv1a32(a)).toBe(fnv1a32(b));
    expect(fnv1a32(a)).not.toBe(fnv1a32(c));
  });
});

describe("KTX2-Container-Vertrag (gebackener ASTC-Atlas, Deliverable)", () => {
  const buf = readFileSync(KTX2_PATH);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const parsed = parseKtx2Astc(ab);

  it("Magic + vkFormat ASTC 4x4 (Vulkan 158) + 2304²", () => {
    expect(parsed).not.toBeNull();
    expect(parsed!.vkFormat).toBe(VK_FORMAT_ASTC_4X4_UNORM_BLOCK); // 158
    expect(parsed!.width).toBe(2304);
    expect(parsed!.height).toBe(2304);
  });

  it("12 Mip-Level, Dimensionen halbieren bis 1×1", () => {
    expect(parsed!.levels.length).toBe(12);
    expect(parsed!.levels[0].width).toBe(2304);
    expect(parsed!.levels[11].width).toBe(1);
    expect(parsed!.levels[11].height).toBe(1);
  });

  it("Level-Bytes folgen der ASTC-4×4-Blockformel ceil(w/4)·ceil(h/4)·16", () => {
    for (const lv of parsed!.levels) {
      const blocks = Math.ceil(lv.width / 4) * Math.ceil(lv.height / 4);
      expect(lv.data.length).toBe(blocks * 16);
    }
  });

  it("Level-0-Bytes = 5,31 MB Basis (2304² / (4×4) × 16 B) — K1-Prognose", () => {
    // 2304²·(1 B/px) Basis; K1-Tabelle: 5 308 416 B Basis, ×4/3 mit Mipmaps ≈ 7,08 MB
    expect(parsed!.levels[0].data.length).toBe(5_308_416);
  });

  it("Parser verwirft keinen Header (keine Datenabschneidung): Summe Level = Manifest", () => {
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as {
      compressedBytes: number;
      edge: number;
      blocks: number;
      vkFormat: number;
      levelCount: number;
    };
    const sum = parsed!.levels.reduce((s, l) => s + l.data.length, 0);
    expect(manifest.compressedBytes).toBe(sum);
    expect(manifest.vkFormat).toBe(VK_FORMAT_ASTC_4X4_UNORM_BLOCK);
    expect(manifest.edge).toBe(2304);
    expect(manifest.levelCount).toBe(parsed!.levels.length);
    // Layout-Vertrag: Manifest-Blöcke = Runtime-Planung (30 Klassen + Mock → 6)
    expect(manifest.blocks).toBe(planAtlasBlocks(30, 1).blocks);
  });

  it("Edge-Vertrag: 6 Blöcke × 384 px = 2304 (Zelle 96 × 4 Spalten)", () => {
    expect(planAtlasBlocks(30, 1).blocks * CELL * ATLAS_COLS).toBe(2304);
  });
});

describe("KTX2-Parser-Robustheit", () => {
  it("falsche Magic → null (Fallback statt Crash)", () => {
    const junk = new ArrayBuffer(128);
    expect(parseKtx2Astc(junk)).toBeNull();
  });

  it("supercompressionScheme ≠ 0 → null (nicht unterstützter Container)", () => {
    const b = new Uint8Array(128);
    b.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb], 0);
    const dv = new DataView(b.buffer);
    dv.setUint32(40, 1, true); // scheme 1 (zstd) → nicht unterstützt → null
    expect(parseKtx2Astc(b.buffer)).toBeNull();
  });
});

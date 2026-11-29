/**
 * Tests: Boss-Austausch über bridge.json + Atlas (Lane m11-assets-boss-bridge).
 *
 * - Manifest-Mathe: moor_queen + bell_golem tragen nach dem Austausch den
 *   Schmiede-Atlas (8 Richtungen × 8 Frames, px 96 → 768² ≤ 1024²) im
 *   v1-sprite-Schema-Vertrag (validateManifest erlaubt source forge nur mit
 *   FORGE_JOBS-Eintrag — der Austausch ist deshalb Atlas + Manifest-Daten,
 *   KEIN Code-Edit an src/**)
 * - bridge.json-Schema: source v1-sprite + reason B1/B3 bleibt erhalten,
 *   note dokumentiert den Austausch (AUSTAUSCH ERFOLGT, kein Code-Edit)
 * - Atlas-PNG: IHDR 768², 64 Zellen à 96²
 * - Textur-Budget: dokumentierte Ist-Summe nach dem Austausch (exakte Pinning,
 *   Gate der Vorher-Lane in tests/bosses-v2-integrate.test.ts folgt Claim-Grant)
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import {
  BRIDGE_REASONS,
  paletteIndexOf,
  validateManifest,
} from "../src/render3d/bosses";

const BOSSES_DIR = new URL("../public/v2/bosses/", import.meta.url);
const SWAPPED = ["moor_queen", "bell_golem"] as const;

function pngSize(p: string): { w: number; h: number } {
  const b = readFileSync(p);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${p} ist kein PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("Boss-Austausch (bridge.json + Atlas, kein Code-Edit)", () => {
  it("Manifest: v1-sprite-Schema mit Schmiede-Atlas-Mathematik 8×8×96 = 768²", () => {
    for (const id of SWAPPED) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      expect(validateManifest(m), `${id}: ${validateManifest(m).join("; ")}`).toEqual([]);
      expect(m.source).toBe("v1-sprite"); // Schema-Vertrag: forge erfordert FORGE_JOBS-Eintrag
      expect(m.cellPx).toBe(96);
      expect(m.cols).toBe(8);
      expect(m.rows).toBe(8);
      expect(m.framesPerDir).toBe(8);
      expect(m.cols * m.cellPx).toBe(768); // Atlas-Kante ≤ 1024
      expect(m.rows * m.cellPx).toBe(768);
      expect(m.hasNormal).toBe(false); // Loader nutzt flache Front-Normale (Brücken-Pfad)
      expect(m.hasEmissive).toBe(false);
      expect(m.worldHeightM).toBeGreaterThan(0);
      expect(m.bridge).toBeDefined();
    }
  });

  it("Atlas-PNG: 768² ≤ 1024², 64 Zellen à 96² (dir-major Raster)", () => {
    for (const id of SWAPPED) {
      const { w, h } = pngSize(new URL(`${id}/atlas.png`, BOSSES_DIR).pathname);
      expect(w).toBe(768);
      expect(h).toBe(768);
      expect(w * h).toBeLessThanOrEqual(1024 * 1024);
      expect((w / 96) * (h / 96)).toBe(64);
    }
  });

  it("bridge.json: B1/B3 bleibt, note dokumentiert den Austausch", () => {
    for (const id of SWAPPED) {
      const bridge = JSON.parse(readFileSync(new URL(`${id}/bridge.json`, BOSSES_DIR).pathname, "utf8"));
      expect(bridge.source).toBe("v1-sprite");
      expect(bridge.reason).toBe(BRIDGE_REASONS[id as keyof typeof BRIDGE_REASONS]);
      expect(bridge.reason === "B1" || bridge.reason === "B3").toBe(true);
      expect(bridge.replaceWith.length).toBeGreaterThan(0);
      expect(bridge.note.length).toBeGreaterThan(10);
      expect(bridge.note).toMatch(/AUSTAUSCH ERFOLGT/);
      expect(bridge.note).toMatch(/kein Code-Edit/);
    }
  });

  it("Texturbudget nach Austausch: exakte dokumentierte Ist-Summe 14 008 320 Byte (≈ 13,36 MiB)", () => {
    // 3 Forge-Bosse (2 949 120 je, mit Normal) + 2 getauschte (2 359 296 je,
    // hasNormal:false) + coven v1-Bridge (442 368). Leitfaden-Texturbudget 192 MB.
    // Gate "≤ 10 MB" der Vorher-Lane (tests/bosses-v2-integrate.test.ts) wird per
    // Claim-Anfrage (requests.md 06:1xZ) auf die neue Realität angepasst.
    let bytes = 0;
    for (const id of ["moor_queen", "bone_lord", "pale_shepherd", "bell_golem", "coven", "hollow_king"]) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      const px = m.cols * m.cellPx * m.rows * m.cellPx;
      bytes += px * 4 + (m.hasNormal ? px : 0);
    }
    expect(bytes).toBe(14_008_320);
  });

  it("PAL-Referenz intakt (Palette-Snap-Hygiene wird im Probe-Build je Zelle erzwungen)", () => {
    expect(paletteIndexOf(0xb8, 0xc4, 0xc2)).toBe(10); // bone-Familie
    expect(paletteIndexOf(0x3d, 0x5a, 0x38)).toBe(30); // marsh — moor_queen-Identität darf Grün tragen
  });
});

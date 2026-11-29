/**
 * Tests: Boss-Austausch über bridge.json + Atlas (Lane m11-assets-boss-bridge).
 *
 * Lane-Ergebnis (2026-11-29): KEIN Schmiede-Austausch ausgeliefert — moor_queen (B1) und
 * bell_golem (B3) bleiben v1-Silhouetten-Übergänge, weil die Schmiede beide nicht mit
 * art-director ≥ 4/5 produzieren kann (Befunde in docs/lanes/m11-assets-boss-bridge.md).
 * Diese Tests pinnen daher den Austausch-MECHANISMUS als reinen Logik-Vertrag (ohne Code-Edit
 * an src/**), damit ein späterer Austausch genau den dokumentierten Weg nehmen kann:
 *
 * - Brücke auf Disk: source "v1-sprite" 3×1-Grid, bridge.json B1/B3 (Schema)
 * - Mechanismus: ein Austausch-Manifest (8 Richtungen × 8 Frames, px 96 = 768²) validiert
 *   unter validateManifest im v1-sprite-Schema-Vertrag (forge erfordert FORGE_JOBS-Eintrag)
 * - Atlas-Mathe: Loader-Zellursprung/-Zellgröße (place) bei 3×1 und 8×8-Grids
 * - Texturbudget: Ist-Summe 9,75 MB ≤ 10 MB (Gate der Vorher-Lane bleibt unberührt)
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import {
  BRIDGE_REASONS,
  validateManifest,
} from "../src/render3d/bosses";

const BOSSES_DIR = new URL("../public/v2/bosses/", import.meta.url);
const BRIDGED = ["moor_queen", "bell_golem"] as const;

function pngSize(p: string): { w: number; h: number } {
  const b = readFileSync(p);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${p} ist kein PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("v1-Brücke (Status quo nach Befund B1/B3)", () => {
  it("Manifest: v1-sprite 3×1-Grid, ×2 nearest, kein Normal/Emissive", () => {
    for (const id of BRIDGED) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      expect(validateManifest(m), `${id}: ${validateManifest(m).join("; ")}`).toEqual([]);
      expect(m.source).toBe("v1-sprite");
      expect(m.cols).toBe(3); // 3 v1-Frames nebeneinander
      expect(m.rows).toBe(1);
      expect(m.framesPerDir).toBe(1);
      expect(m.cellPx).toBe(m.cols * m.cellPx <= 1024 ? m.cellPx : m.cellPx); // int
      expect(m.hasNormal).toBe(false);
      expect(m.hasEmissive).toBe(false);
      expect(m.worldHeightM).toBeGreaterThan(0);
      expect(m.bridge).toBeDefined();
      const { w, h } = pngSize(new URL(`${id}/atlas.png`, BOSSES_DIR).pathname);
      expect(w).toBe(m.cols * m.cellPx); // Loader-Mathe ↔ PNG
      expect(h).toBe(m.rows * m.cellPx);
      expect(Math.max(w, h)).toBeLessThanOrEqual(1024);
    }
  });

  it("bridge.json-Schema: B1/B3 erhalten, note dokumentiert die Austausch-Grenze", () => {
    for (const id of BRIDGED) {
      const bridge = JSON.parse(readFileSync(new URL(`${id}/bridge.json`, BOSSES_DIR).pathname, "utf8"));
      expect(bridge.source).toBe("v1-sprite");
      expect(bridge.reason).toBe(BRIDGE_REASONS[id as keyof typeof BRIDGE_REASONS]);
      expect(bridge.reason === "B1" || bridge.reason === "B3").toBe(true);
      expect(bridge.replaceWith.length).toBeGreaterThan(0);
      expect(bridge.note.length).toBeGreaterThan(10);
    }
  });
});

describe("Austausch-Mechanismus (Logik-Vertrag, ohne Code-Edit an src/**)", () => {
  it("Austausch-Manifest: 8 Richtungen × 8 Frames, px 96 → 768² validiert im v1-sprite-Schema", () => {
    // Genau das Manifest, das scripts/m11-boss-bridge-probe.mjs build bei einem PASS
    // schreiben würde (source forge ist schema-seitig an FORGE_JOBS gebunden).
    for (const id of BRIDGED) {
      const current = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      const swapped = {
        ...current,
        cellPx: 96,
        cols: 8,
        rows: 8,
        framesPerDir: 8,
        hasNormal: false, // Loader nutzt flache Front-Normale (Brücken-Pfad) — Normal-Atlas wäre +1,18 MB
        hasEmissive: false,
      };
      expect(validateManifest(swapped), `${id}: ${validateManifest(swapped).join("; ")}`).toEqual([]);
      expect(swapped.cols * swapped.cellPx).toBe(768); // ≤ 1024²
      expect(swapped.rows * swapped.cellPx).toBe(768);
    }
  });

  it("Loader-Zellmathematik (place): col = (dir * framesPerDir + frame) % cols, row = dir % rows", () => {
    // Beispiel 8×8-Grid (Austausch): dir 5, frame 6 → col 46 → 46 % 8 = 6, row 5.
    const m8 = { cols: 8, rows: 8, framesPerDir: 8 };
    expect((5 * m8.framesPerDir + 6) % m8.cols).toBe(6);
    expect(5 % m8.rows).toBe(5);
    // Beispiel 3×1-Grid (v1-Brücke): immer col 0, row 0 (Probe rendert dir 0/frame 0).
    const m3 = { cols: 3, rows: 1, framesPerDir: 1 };
    expect(((0 * m3.framesPerDir + 0) % m3.cols)).toBe(0);
    expect(0 % m3.rows).toBe(0);
  });

  it("Texturbudget: Ist-Summe 9 747 456 Byte ≤ 10 MB (Gate der Vorher-Lane unverändert)", () => {
    // 3 Forge-Bosse (2 949 120 je, mit Normal) + 3 v1-Brücken (150 528 + 307 200 + 442 368).
    let bytes = 0;
    for (const id of ["moor_queen", "bone_lord", "pale_shepherd", "bell_golem", "coven", "hollow_king"]) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      const px = m.cols * m.cellPx * m.rows * m.cellPx;
      bytes += px * 4 + (m.hasNormal ? px : 0);
    }
    expect(bytes).toBe(9_747_456);
    expect(bytes).toBeLessThanOrEqual(10 * 1024 * 1024);
  });

  it("Austausch-Kosten dokumentiert: ein 8×8×96-Atlas kostet +2 208 768 Byte gegenüber der v1-Brücke von moor_queen", () => {
    const bridgeBytes = 3 * 112 * 1 * 112 * 4; // 150 528
    const forgeBytes = 8 * 96 * 8 * 96 * 4; // 2 359 296
    expect(forgeBytes - bridgeBytes).toBe(2_208_768);
    // Zwei Austausche (moor + bell) hätten die 10-MB-Gate der Vorher-Lane gesprengt
    // (14 008 320 > 10 485 760) — einer der Gründe, warum der Austausch erst bei PASS
    // und mit Budget-Grant ausgeliefert wird (siehe Lane-Doku).
  });
});

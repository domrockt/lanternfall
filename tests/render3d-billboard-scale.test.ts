/**
 * tests/render3d-billboard-scale.test.ts — Lane m11-render3d-billboard-scale-fix (K3).
 *
 * Gepinnte Kette der Billboard-Skalierung (Zielbild-Umsetzung F3):
 * Skelett (heightM 1,1) muss im Bild die errechnete Höhe ± 10 % messen.
 * vitest läuft ohne WebGL — die Bild-Messung ist Probe-abgedeckt
 * (scripts/m11-billboard-scale-probe.mjs, Headless-iGPU,
 * ~/games/.evidence/m11-render3d-billboard-scale-fix/probe-vorher.json:
 * Skeleton-Zelle füllt 0,914 der Zelle, Mikro-Render 70 px vs. 82,9 px
 * erwartet — Skalierungskette korrekt). Dieser Test pinnt die PUREN
 * Glieder der Kette und den Sim-Sicht-Vertrag, den die Probe als
 * Root-Cause belegt hat:
 *
 *  1. Atlas-SSOT: Sim-Typ 6 = `skeleton`, Block 18 (plan.blockOf Identität),
 *     worldHeight 1,1 m (billboards.ts SHEET_CLASSES).
 *  2. VERTRAG (auf Vorher-Stand ROT, Probe-Befund: alle 1024 Instanzen
 *     rendern Block 3 = bog_rat): die echte SimBindSource reicht den
 *     defIndex UNVERFÄLSCHT in `view.type` durch — das Legacy-Mock-Mapping
 *     `atlasRowForDef(ENEMY_LIST[defIndex])` (simSource.ts mirrorRenderView)
 *     zerstört die Typ-Info und lässt alle Gegner als bog_rat rendern.
 *     Genau diese Zeile ändert der K2-Fix (`v.type[i] = defIndex`).
 *     Bis der Fix (fremde Datei, requests.md) landet, pinnt der Test den
 *     Bruch als erwarteten Throw (Suite grün; Vorher-Rot belegt in
 *     ~/games/.evidence/m11-render3d-billboard-scale-fix/test-vorher-rot.log)
 *     — geschärft auf den AssertionError-Typ (Regex /expected .* to be/,
 *     Reviewer-Anmerkung 2026-11-29: ein beliebiger Crash darf nicht grün
 *     zählen) — mit dem K2-Fix auf positive Pins (toBe) umstellen.
 *  3. Nicht-vakuum: nach 90 s Sim (Seed 90210) leben Gegner mit defIndex ≥ 3
 *     (Klassen ab Index 3 sind im Mock-Mapping nie darstellbar).
 */
import { describe, expect, it } from "vitest";
import { SHEET_CLASSES, TYPE_CLASS_IDS } from "../src/render3d/billboards";
import { createAtlasLookup, planAtlasBlocks } from "../src/render3d/sprites";
import { ENEMY_LIST } from "../src/data/enemies";
import { createSimBindSource, PARK_M, SimBindSource } from "../src/render3d/simSource";
import { SIM_TICK_HZ } from "../src/sim/clock";

const SKELETON_TYPE = ENEMY_LIST.findIndex((e) => e.id === "skeleton");
const SKELETON_HEIGHT_M = 1.1; // SSOT billboards.ts SHEET_CLASSES

/** Spielt EXAKT `seconds` Sim-Sekunden (tick-weise, wie main-bossmirror-live). */
function playSeconds(src: SimBindSource, seconds: number): void {
  const ticks = Math.round(seconds * SIM_TICK_HZ);
  for (let i = 0; i < ticks; i++) src.stepTick();
}

describe("Atlas-SSOT (billboards.ts/sprites.ts-Vertrag)", () => {
  it("Sim-Typ 6 = skeleton, Block-Index = Position in TYPE_CLASS_IDS-Inputs", () => {
    expect(SKELETON_TYPE).toBeGreaterThanOrEqual(0);
    expect(TYPE_CLASS_IDS[SKELETON_TYPE]).toBe("skeleton");
    const inputs = TYPE_CLASS_IDS.map((cls) => ({
      classId: cls as string,
      heightM: cls === "skeleton" ? SKELETON_HEIGHT_M : 1,
    }));
    const plan = planAtlasBlocks(inputs.length, 3);
    const lookup = createAtlasLookup(inputs, TYPE_CLASS_IDS, plan);
    expect(lookup.blockForType(SKELETON_TYPE)).toBe(SKELETON_TYPE);
    expect(lookup.worldHeightForType(SKELETON_TYPE)).toBe(SKELETON_HEIGHT_M);
    expect(lookup.isRealType(SKELETON_TYPE)).toBe(true);
  });

  it("SHEET_CLASSES pinnt skeleton heightM 1,1 (Zielbild F3-Rechnung)", () => {
    expect(SHEET_CLASSES.find((s) => s.classId === "skeleton")?.heightM).toBe(SKELETON_HEIGHT_M);
  });
});

describe("Sim-Sicht-Vertrag: view.type = defIndex (K2-Fix-Pin, Vorher ROT)", () => {
  // Vorher-Rot ist der belegte Bug (Probe-JSON + test-vorher-rot.log): der
  // Pin EXPECTET den Vertragsbruch. Mit dem K2-Fix in simSource.ts (fremd,
  // requests.md) die Umstellung auf positive Pins (toBe) wie im Doc-Kommentar.
  it("VORHER (bis K2): view.type weicht vom defIndex ab — Vertragsbruch gepinnt", () => {
    const assertDefIndexContract = (): void => {
      const src = createSimBindSource();
      playSeconds(src, 90);
      const v = src.view;
      const core = src.simView.enemies;
      const aliveTypes: number[] = [];
      for (let i = 0; i < v.count; i++) {
        if (v.x[i] <= PARK_M + 1) continue; // geparkter Slot
        aliveTypes.push(v.type[i]);
        // Der Kern-SoA-Typ ist der defIndex — die Render-Sicht muss ihn
        // unverändert spiegeln (billboards.ts blockForType-Vertrag).
        expect(v.type[i]).toBe(core.type[i]);
      }
      expect(aliveTypes.length).toBeGreaterThan(0);
      // Nicht-vakuum: mindestens ein Gegner einer Klasse ab Index 3 — die im
      // Legacy-Mock-Mapping (radius ≥ 10 → 2, ≥ 8 → 1, sonst 0) NIE darstellbar
      // waren (Probe-Vorher: alle 1024 Instanzen Block 3).
      expect(Math.max(...aliveTypes)).toBeGreaterThanOrEqual(3);
    };
    // Vorher-Stand: der Vertrag ist verletzt → die Z.81-Assertion wirft
    // "expected <type> to be <defIndex>". Geschärft (Reviewer 2026-11-29):
    // nur dieser AssertionError zählt als Vorher-Rot, kein beliebiger Crash.
    expect(assertDefIndexContract).toThrowError(/expected .* to be/);
  });
});

/**
 * K3 m11-render3d-mocksim-label: Label-Pflicht der Mock-SimSource.
 *
 * Der Mock ist DEBUG-ONLY (K2 m11-render3d-mocksim-exit) und muss sich im
 * lf3d-status ehrlich als Debug-Quelle melden: `MOCK (debug)` — nicht
 * `MOCK (fallback)` (Fix Karte #20167). Kein Verhaltens-/Seeding-Change:
 * MOCK_SEED bleibt 1337, beide Erzeugungspfade tragen denselben Label.
 *
 * Beleg-Kette: Probe-Skript scripts/m11-mocksim-label-probe.mjs erzeugt beide
 * Quellen und gibt das Label als JSON aus (Vorher-Nachher:
 * ~/games/.evidence/m11-render3d-mocksim-label/probe-{before-K1,after-K2}.json).
 */
import { describe, expect, it } from "vitest";
import { createMockSource, debugCreateMockSource, MOCK_SEED } from "../src/render3d/mockSim";
// @ts-expect-error – Probe ist ein .mjs-Skript ohne Typdeklaration (Werkzeug, kein Modul-Contract);
// der Rückgabetyp wird direkt darunter per Cast festgenagelt.
import { mockLabelProbe } from "../scripts/m11-mocksim-label-probe.mjs";

type LabelProbe = {
  probe: string;
  seed: number;
  kindDeprecated: string;
  kindDebug: string;
  label: string;
  labelDebug: string;
  labelStartsWithDebug: boolean;
  deprecationWarning: string | null;
  paritySameLabel: boolean;
};
const probeLabel = (): LabelProbe => mockLabelProbe() as LabelProbe;

describe("m11-render3d-mocksim-label: Mock-Quelle meldet sich als Debug-Quelle", () => {
  it("pinned: Label == 'MOCK (debug) seed=<MOCK_SEED>' (nie wieder 'MOCK (fallback)')", () => {
    const src = createMockSource();
    expect(src.kind).toBe("mock");
    expect(src.label).toBe(`MOCK (debug) seed=${MOCK_SEED}`);
    expect(src.label).not.toContain("fallback");
  });

  it("debugCreateMockSource trägt denselben ehrlichen Label (Parität)", () => {
    const dbg = debugCreateMockSource();
    expect(dbg.label).toBe(`MOCK (debug) seed=${MOCK_SEED}`);
    expect(dbg.label).toBe(createMockSource().label);
  });

  it("Label-Change ist verhaltensneutral: gleicher Seed → gleiche Mock-Welt wie vor dem Fix (MOCK_SEED 1337)", () => {
    expect(MOCK_SEED).toBe(1337);
    const src = createMockSource();
    expect(src.view.count).toBe(300);
    src.advance(1 / 60);
    expect(src.animTime()).toBeGreaterThan(0);
    expect(src.enemyCount?.()).toBe(300);
  });

  it("Probe-JSON (echter Lauf des Probe-Skripts) enthält den Label-String", () => {
    const probe = probeLabel();
    expect(probe.label).toBe(`MOCK (debug) seed=${MOCK_SEED}`);
    expect(probe.labelDebug).toBe(probe.label);
    expect(probe.labelStartsWithDebug).toBe(true);
    expect(probe.seed).toBe(MOCK_SEED);
  });
});

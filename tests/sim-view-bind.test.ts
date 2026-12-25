import { describe, expect, expectTypeOf, it } from "vitest";

/**
 * Lane m11-sim-view-bind K3: Bindungs-Guards zwischen SimView (S2-Sicht,
 * src/sim/view.ts) und dem S1-Kern (src/sim/state.ts `EnemySoA`, src/sim/
 * clock.ts `SIM_TICK_HZ`).
 *
 * Die Lane bindet die S2-Sicht TYPSTARK an den S1-Kern:
 *  (a) `EnemyCoreArrays` ist als `Pick<EnemySoA, …>` abgeleitet — kein
 *      dupliziertes Feldtyping mehr. Der Compile-Zeit-Beweis steht hier
 *      (expectTypeOf.toExtend): weicht `EnemySoA` vom Vertrag ab, scheitert
 *      der Test-Build (tsc --noEmit deckt tests mit).
 *  (b) `SIM_EVENTS_TICK_HZ` (events.ts) ist eine Weiterleitung von
 *      `SIM_TICK_HZ` (clock.ts) — EINE Quelle für den Tick-Vertrag.
 *      Verhalten unverändert: beide sind 60, der Live-Takt bleibt das
 *      v1-Raster (S3–S5-Tor, hier NICHT angetastet).
 *  (c) Feld-Assertions am echten `EnemySoA`: SimView liest genau diese
 *      Felder (Kapazitäts-Klemme, AABB) — der Test nutzt die echte Klasse,
 *      keinen strukturellen Fake.
 *
 * Phaser-frei bleibt hart: der Import-Graph-Guard liegt in
 * tests/sim-render-guard.test.ts (src/sim/** erreicht nie phaser/three) und
 * läuft in derselben Suite weiter mit.
 */

import { SIM_TICK_HZ } from "../src/sim/clock";
import { SIM_EVENTS_TICK_HZ } from "../src/sim/events";
import { EnemySoA, ENEMY_SOA_CAPACITY } from "../src/sim/state";
import { EnemyCoreArrays, SimView, simAnchorView } from "../src/sim/view";

describe("K3(a): EnemySoA erfüllt den SimView-Vertrag typstark", () => {
  it("Compile-Zeit-Bindung: EnemySoA ist zuweisbar an EnemyCoreArrays (Pick-Ableitung)", () => {
    // expectTypeOf prüft auf TYP-Ebene — kein Runtime-Verhalten. Bricht der
    // Build hier, stimmt die Pick-Ableitung in view.ts nicht mehr mit dem
    // S1-Kern überein (Feld umbenannt/entfernt/Typ geändert).
    expectTypeOf(new EnemySoA()).toExtend<EnemyCoreArrays>();
    // Und umgekehrt ist der Vertrag exakt die SoA-Feldmenge (keine Zusatzfelder
    // in der Ableitung): jede einzelne Vertrags-Eigenschaft existiert an EnemySoA.
    expectTypeOf<EnemyCoreArrays>().toExtend<
      Pick<EnemySoA, "capacity" | "x" | "y" | "vx" | "vy" | "hp" | "type" | "frame" | "facing" | "flags" | "count">
    >();
  });

  it("Feld-Assertions am echten EnemySoA: SimView liest genau die SoA-Felder", () => {
    const soa = new EnemySoA(16);
    expect(soa.capacity).toBe(16);
    expect(soa.x).toBeInstanceOf(Float64Array);
    expect(soa.y).toBeInstanceOf(Float64Array);
    expect(soa.vx).toBeInstanceOf(Float64Array);
    expect(soa.vy).toBeInstanceOf(Float64Array);
    expect(soa.hp).toBeInstanceOf(Float64Array);
    expect(soa.type).toBeInstanceOf(Int32Array);
    expect(soa.frame).toBeInstanceOf(Int32Array);
    expect(soa.facing).toBeInstanceOf(Int8Array);
    expect(soa.flags).toBeInstanceOf(Uint8Array);
    expect(soa.count).toBe(0);
    expect(soa.type[0]).toBe(-1); // ENEMY_TYPE_NONE (Vertrag unbenutzt)
    expect(soa.frame[0]).toBe(-1); // ENEMY_FRAME_NONE
  });

  it("SimView konsumiert den echten S1-Kern: Kapazitäts-Klemme + AABB am EnemySoA", () => {
    const soa = new EnemySoA(4);
    const view = new SimView(soa);
    // Slots direkt am SoA setzen (nur-lesende Sicht; SimView schreibt nie):
    soa.x.set([400, 100, 50], 0);
    soa.y.set([300, 100, 500], 0);
    soa.count = 3;
    view.beginFrame(0, 0, 320, 180, 640, 360); // Anker 320..960 / 180..540
    expect(view.enemyCount).toBe(3);
    expect(view.enemyVisible(0)).toBe(true); // (400, 300) im Anker
    expect(view.enemyVisible(1)).toBe(false); // (100, 100) außerhalb
    expect(view.enemyVisible(2, 300)).toBe(true); // Margin 300
    expect(view.enemyVisible(3)).toBe(false); // OOB-Slot
    soa.count = 999; // > capacity → Klemme
    expect(view.enemyCount).toBe(soa.capacity);
    // Default-Kapazität des S1-Kerns unverändert (Vertrag an den Pool-Deckel):
    expect(new EnemySoA().capacity).toBe(ENEMY_SOA_CAPACITY);
  });
});

describe("K3(b): Tick-Vertrag hat EINE Quelle", () => {
  it("SIM_EVENTS_TICK_HZ ist Weiterleitung von SIM_TICK_HZ (beide 60)", () => {
    expect(SIM_TICK_HZ).toBe(60);
    expect(SIM_EVENTS_TICK_HZ).toBe(SIM_TICK_HZ);
    expect(SIM_EVENTS_TICK_HZ).toBe(60);
  });

  it("Quelltext-Guard: events.ts definiert den Vertragstakt NICHT als Werte-Duplikat", () => {
    // @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
    const srcFiles = import.meta.glob("../src/sim/events.ts", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;
    const src = srcFiles["../src/sim/events.ts"] ?? "";
    expect(src).toContain("export const SIM_EVENTS_TICK_HZ = SIM_TICK_HZ;");
    expect(src).not.toMatch(/SIM_EVENTS_TICK_HZ\s*=\s*60\b/);
  });

  it("Live-Takt unverändert (S3–S5-Tor): SimView schreibt nur tick/alpha, kein Verhalten hier", () => {
    // Diese Lane verschiebt keinen Takt: der v1-Codepfad (Run.ts, SIM_MAX_STEP)
    // bleibt unangetastet — hier nur der Vertragstakt als Konstante geprüft.
    const soa = new EnemySoA(2);
    const view = new SimView(soa);
    view.beginFrame(7, 0.5, 0, 0, 640, 360);
    expect(view.tick).toBe(7);
    expect(view.alpha).toBe(0.5);
  });
});

describe("K3(c): Bestand bleibt grün — Sichten-Verträge unverändert", () => {
  it("Anker-Parität zum Pool-Muster (werteidentisch, siehe tests/sim-events.test.ts)", () => {
    // Stichprobe hier (vollständige Parität-Matrix in tests/sim-events.test.ts):
    // Anker = Kameramitte minus halber logischer Screen; Fläche = GAME_WIDTH×GAME_HEIGHT.
    expect(simAnchorView(0, 0, 640, 360)).toEqual({ x: 0, y: 0, width: 640, height: 360 });
    expect(simAnchorView(100.5, -40.25, 480, 360)).toEqual({ x: 20.5, y: -40.25, width: 640, height: 360 });
  });
});

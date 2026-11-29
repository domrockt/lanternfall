/**
 * tests/render3d-hero-gameentry.test.ts — Lane m11-render3d-hero-gameentry-bind (K1/K2).
 *
 * Pinned den Game-Entry-Anschluss des Helden:
 * 1. K1 HeroLayer-Vertrag (src/render3d/hero.ts): ohne geladenen Held ist
 *    ALLES ein No-Op (id/active/heightM null, setHero false, update wirft
 *    nicht) — defekte Sheets dürfen den Spiel-Entry nicht crashen (Muster
 *    Boss-Layer). Lade-Fehler landen in ready.failed (kein unhandled
 *    rejection, kein stiller Fallback auf ein anderes Rezept).
 * 2. K1 Lade-Pfad-SSOT: HeroLayer lädt über loadHeroSheetFromUrl →
 *    FIGURE_SHEET_SOURCES (Quelltext-Pin) — damit inklusive der Quellen-
 *    Patches HERO_SOURCE_PATCHES (Mira-Stiefel, Teil des Bindens).
 * 3. K2 main.ts-Verkabelung: der Stub (`rendered: false`-Konstante) ist
 *    entfernt; main.ts konstruiert den HeroLayer am Entry-Szenario, bindet
 *    ihn je Frame aus der Sim-Sicht (heroLayer.update(sim, …)) und liest den
 *    Hook aus dem aktiven Billboard (heroLayer.active). Die Vorgänger-Patches
 *    (updateMoonRim, Look-at-Hook) bleiben unangetastet (Regression-Pin).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { HeroLayer, HERO_IDS } from "../src/render3d/hero";

// @ts-expect-error import.meta.glob ohne vite/client-Typen (Muster render3d-hero-bind.test.ts)
const srcFiles = import.meta.glob("../src/render3d/{hero,main}.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;
const heroSrc = srcFiles["../src/render3d/hero.ts"] ?? "";
const mainSrc = srcFiles["../src/render3d/main.ts"] ?? "";

const SIM_VIEW = { playerX: 12.5, playerZ: 30.25, playerDirX: 0, playerDirZ: 1, time: 2 };

describe("K1 HeroLayer — No-Op ohne geladenen Held", () => {
  it("id/active/heightM null, setHero false, update wirft nicht", () => {
    const layer = new HeroLayer(new THREE.Scene());
    expect(layer.id).toBeNull();
    expect(layer.active).toBeNull();
    expect(layer.heightM).toBeNull();
    expect(layer.setHero("kael")).toBe(false);
    expect(layer.setHero("mira")).toBe(false);
    expect(() => layer.update(SIM_VIEW, new THREE.Vector3(1, 2, 3))).not.toThrow();
  });

  it("Lade-Fehler → ready.failed je Held, Layer bleibt No-Op (kein Crash)", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new Error("netz weg (Test)"));
    try {
      const layer = new HeroLayer(new THREE.Scene());
      const ready = await layer.ready;
      expect(ready.loaded).toEqual([]);
      expect(ready.failed).toHaveLength(HERO_IDS.length);
      expect(ready.failed.some((f) => f.startsWith("kael:"))).toBe(true);
      expect(ready.failed.some((f) => f.startsWith("mira:"))).toBe(true);
      expect(layer.id).toBeNull();
      expect(() => layer.update(SIM_VIEW, new THREE.Vector3())).not.toThrow();
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe("K1 Lade-Pfad-SSOT (Quelltext-Pins)", () => {
  it("HeroLayer lädt über loadHeroSheetFromUrl + FIGURE_SHEET_SOURCES (Patches inklusive)", () => {
    expect(heroSrc).toContain("export class HeroLayer");
    expect(heroSrc).toContain("loadHeroSheetFromUrl(id, FIGURE_SHEET_SOURCES[id].albedoUrl)");
    // Der Patch-Pfad liegt IN loadHeroSheetFromUrl (applyHeroSourcePatch) —
    // der Layer konsumiert ihn also automatisch (Mira-Stiefel, Teil des Bindens).
    expect(heroSrc).toContain("applyHeroSourcePatch(id, url");
  });
});

describe("K2 main.ts-Verkabelung (Quelltext-Pins)", () => {
  it("Stub entfernt, HeroLayer am Entry gebaut und je Frame gebunden", () => {
    expect(mainSrc).toContain("new HeroLayer(scene)");
    expect(mainSrc).toContain("heroLayer.update(sim");
    expect(mainSrc).toContain("heroLayer.active");
    // Kein konstanter False-Stub mehr: rendered kommt aus der Live-Projektion.
    expect(mainSrc).not.toMatch(/hero: \(\) => \(\{ rendered: false/);
  });

  it("Regression: Vorgänger-Patches (updateMoonRim, Look-at-Hook) bleiben", () => {
    expect(mainSrc).toContain("props.updateMoonRim(camera)");
    expect(mainSrc).toContain("setLookAt");
    expect(mainSrc).toContain("resolveSightLookAtFromStatus");
  });
});

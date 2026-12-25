import { render3dMainSource } from "./_render3d-source";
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
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
// HeroBillboard baut eine Kontakt-Ellipse über makeShadowTexture (Canvas/DOM) —
// im node-Test gepinnt auf eine leere Textur; der Billboard-Pfad selbst
// (DataTexture, Shader-Material, Pose) bleibt echt.
vi.mock(import("../src/render3d/sprites"), async (importOriginal) => ({
  ...(await importOriginal()),
  makeShadowTexture: () => new THREE.Texture(),
}));
import {
  HeroBillboard,
  HeroLayer,
  HERO_IDS,
  HERO_RECIPES,
  HERO_SHEET_DIRS,
  HERO_SHEET_FRAMES,
  heroSheetFromRecipe,
  type HeroId,
} from "../src/render3d/hero";

// @ts-expect-error import.meta.glob ohne vite/client-Typen (Muster render3d-hero-bind.test.ts)
const srcFiles = import.meta.glob("../src/render3d/{hero,main}.ts", {
  query: "?raw",
  eager: true,
  import: "default",
}) as Record<string, string>;
const heroSrc = srcFiles["../src/render3d/hero.ts"] ?? "";
const mainSrc = render3dMainSource();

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

describe("K1 HeroLayer — Lade-/Wechselpfad (attach-Injektion, node kann keine Sheets laden)", () => {
  /** Synthetisches 8×8-Sheet (Rezept-Vertrag) → echter HeroBillboard. */
  function billboard(id: HeroId): HeroBillboard {
    const cell = 8;
    const data = new Uint8ClampedArray(cell * cell * HERO_SHEET_DIRS * HERO_SHEET_FRAMES * 4).fill(200);
    const sheet = heroSheetFromRecipe(id, { ...HERO_RECIPES[id], px: cell }, {
      w: cell * HERO_SHEET_FRAMES,
      h: cell * HERO_SHEET_DIRS,
      data,
    });
    return new HeroBillboard(sheet, new THREE.Scene());
  }

  const lantern = new THREE.Vector3();

  it("erste Bindung macht sichtbar, Position = Sim-Sicht (bitgleich)", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    layer.attach("kael", billboard("kael"));
    expect(layer.id).toBe("kael");
    const view = { playerX: 5.5, playerZ: -3.25, playerDirX: 0, playerDirZ: 1, time: 0 };
    layer.update(view, lantern);
    const hb = layer.active!;
    expect(hb.mesh.visible).toBe(true);
    expect(hb.mesh.position.x).toBe(view.playerX);
    expect(hb.mesh.position.z).toBe(view.playerZ);
  });

  it("Wechsel versteckt den BISHERIGEN Held (kein Ghost, Reviewer-Befund 1)", () => {
    const layer = new HeroLayer(new THREE.Scene());
    layer.attach("kael", billboard("kael"));
    layer.attach("mira", billboard("mira"));
    const view = { playerX: 12.5, playerZ: 30.25, playerDirX: 0, playerDirZ: 1, time: 2 };
    layer.update(view, lantern);
    const kael = layer.active!;
    layer.setHero("mira");
    expect(layer.id).toBe("mira");
    expect(kael.mesh.visible).toBe(false);
    expect(kael.shadow.visible).toBe(false);
    layer.update(view, lantern);
    const mira = layer.active!;
    expect(mira.mesh.visible).toBe(true);
    expect(mira.mesh.position.x).toBe(view.playerX);
    // Der alte Held bleibt versteckt, obwohl update() läuft (Ghost-Fix).
    expect(kael.mesh.visible).toBe(false);
    // Zwei Registry-Einträge, nur einer sichtbar.
    expect(layer.setHero("kael")).toBe(true);
    expect(layer.setHero("mira")).toBe(true);
    expect(layer.setHero("gert" as HeroId)).toBe(false);
    expect(layer.id).toBe("mira");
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

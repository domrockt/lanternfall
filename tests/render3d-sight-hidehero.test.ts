/**
 * tests/render3d-sight-hidehero.test.ts — Lane m11-render3d-sight-hidehero (K3).
 *
 * Pinned die Hide-Option an der Sight-Kamera (Bedarf requests.md, aus Lane
 * m11-render3d-wisp-ruinen-anker K4: der Held verdeckt den Ankerpunkt in
 * jedem Closeup — AD-FAIL 2/5 auf dem Kontaktbogen "Prop + Effekt").
 *
 * Vertrag (docs/lanes/m11-render3d-sight-hidehero.md):
 * 1. Options-Pin: sightHideHeroEnabled liest ?sightHideHero=1 ODER
 *    RendererOptions.sightHideHero — „0"/null/undefined → false (Default).
 * 2. Kamera-Pin: sightHeroVisibleForCamera — mit Option ist der Held NUR an
 *    der Sight-Kamera (closeup) unsichtbar; Spiel-Kamera (game) und alle
 *    Welt-Kameras (overview/shore/ground) zeigen ihn WEITERHIN (Gameplay-
 *    Render unangetastet). Ohne Option ist der Held an ALLEN Kameras sichtbar
 *    (Default bitgleich).
 * 3. Frame-Loop-Vertrag: heroLayer.update() setzt mesh/shadow.visible je Frame
 *    neu (hero.ts, unverändert) — das Hide greift danach und nur im
 *    closeup-Zweig der Bedingung; kein Zustands-Leak über Kamera-Wechsel
 *    (nächster Frame mit game/Option-an → sichtbar).
 * 4. Sight-Look-at-Pins der Vorgänger-Lane bleiben unverändert bestehen
 *    (tests/render3d-sight-lookat.test.ts, 12 Pins — separat gelaufen).
 *
 * Die Helfer sind rein und node-importierbar (main.ts bleibt ohne DOM-Boot
 * side-effect-frei).
 */
import { describe, expect, it } from "vitest";
import {
  sightHideHeroEnabled,
  sightHeroVisibleForCamera,
} from "../src/render3d/main";

describe("sightHideHeroEnabled (Options-Pin)", () => {
  it("?sightHideHero=1 aktiviert die Option", () => {
    expect(sightHideHeroEnabled("1", undefined)).toBe(true);
  });

  it("RendererOptions.sightHideHero: true aktiviert (auch ohne URL-Param)", () => {
    expect(sightHideHeroEnabled(null, true)).toBe(true);
  });

  it("RendererOptions.sightHideHero: true + URL-Param heben sich nicht auf", () => {
    expect(sightHideHeroEnabled("1", true)).toBe(true);
  });

  it("Default (kein Param, keine Option) ist AUS — bitgleich zu main", () => {
    expect(sightHideHeroEnabled(null, undefined)).toBe(false);
    expect(sightHideHeroEnabled(null, false)).toBe(false);
  });

  it("?sightHideHero=0 ist NICHT die Option (nur exakt „1“)", () => {
    expect(sightHideHeroEnabled("0", undefined)).toBe(false);
    expect(sightHideHeroEnabled("", undefined)).toBe(false);
    expect(sightHideHeroEnabled("true", undefined)).toBe(false);
  });
});

describe("sightHeroVisibleForCamera (Kamera-Pin)", () => {
  const kameras = ["game", "closeup", "overview", "shore", "ground"] as const;

  it("mit Option: NUR die Sight-Kamera (closeup) versteckt den Held", () => {
    expect(sightHeroVisibleForCamera("closeup", true)).toBe(false);
    for (const k of kameras) {
      if (k === "closeup") continue;
      expect(sightHeroVisibleForCamera(k, true)).toBe(true);
    }
  });

  it("ohne Option (Default): Held an ALLEN Kameras sichtbar — bitgleich", () => {
    for (const k of kameras) {
      expect(sightHeroVisibleForCamera(k, false)).toBe(true);
    }
  });
});

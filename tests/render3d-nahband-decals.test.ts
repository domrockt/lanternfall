/**
 * tests/render3d-nahband-decals.test.ts — Lane m11-render3d-nahband-decals (K0/K2).
 *
 * Doms Bodendetail-Wunsch (2026-11-29 17:05Z, Punkt 3) betrifft in dieser Lane
 * NUR die Detail-Instanz-Ebene (src/render3d/details.ts), nicht die Bodentextur.
 *
 * K0-Befund (verify-first): alle gewünschten Dekor-Arten sind bereits als
 * Instanzen vorhanden und im Nahband dicht — es fehlt KEINE Art. Dieser Test
 * pinnt genau das als Vertrag:
 *   1. Arten-Abdeckung: Kiesel, Laub/Halme, Wurzel, Riss, Fußrinnen, Moos-Insel
 *      sind im Atlas benannt (kein "sprite<N>"-Fallback) und platziert.
 *   2. Dichte-Tabelle: Mindest-Anzahl je Art im Nahband (Radius 20 m um den
 *      Spieler-Anker) — Korridor, keine Ist-Zahl-Pin, damit legitime
 *      Dichte-Änderungen anderer Lanes den Vertrag nicht falsch rot machen.
 *   3. Seed-Determinismus: gleicher Seed ⇒ bitgleiche Inventur (Platzierung,
 *      Reihenfolge, Skalen, Rotationen) — kein Frame-Zufall.
 *
 * Messwerte am Pin-Tag (Probe ~/games/.evidence/m11-render3d-nahband-decals/
 * nahband-decals-before.json): crack 113, puddle 52, tritte 111, rinne 63,
 * moss_isle 34, root 85, pebble 228, leaf 107, tuft 373 (jeweils r = 20 m).
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * ambient-life-Test.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

import {
  NEARBAND_R,
  countDetailsByKindNear,
  detailInventory,
} from "../src/render3d/details";
import { findWalkableAnchor } from "../src/render3d/worldfield";

/** Dichte-Tabelle des K0-Inventars: Mindest-Instanzen im Nahband (r = 20 m). */
const NEARBAND_MIN: Record<string, number> = {
  // Wunschliste Doms (Punkt 3) — je Art ein Korridor:
  pebble: 100, // Kiesel
  leaf: 50, // Laub
  tuft: 150, // Halme/Grasbüschel
  root: 30, // freiliegende Wurzeln
  crack: 50, // Torfrisse
  tritte: 50, // Fußspuren (Fußrinnen)
  rinne: 25, // Wasser-Rinnen/Lehmfahnen
  moss_isle: 20, // Moos-Inseln mit Rand
  moss_fleck: 60, // Moos-Flecken (Rand-Füllung)
};

describe("Nahband-Decals: Inventar + Dichte (K0)", () => {
  it("Dichte-Tabelle je Art im Nahband (r = 20 m um den Spieler-Anker)", () => {
    const anchor = findWalkableAnchor();
    const inv = detailInventory();
    const near = countDetailsByKindNear(inv, anchor.x, anchor.z, NEARBAND_R);
    for (const [kind, min] of Object.entries(NEARBAND_MIN)) {
      expect(near[kind] ?? 0, `${kind} im Nahband (min ${min})`).toBeGreaterThanOrEqual(min);
    }
    // Gegenprobe: der Nahband-Zähler ist nicht der Welt-Zähler.
    expect(Object.values(near).reduce((a, b) => a + b, 0)).toBeLessThan(inv.length);
  });

  it("alle platzierten Sprites sind benannt (kein sprite<N>-Fallback)", () => {
    const inv = detailInventory();
    // Radius 1e6 = ganze Welt: jeder Sprite-Index muss in KIND_BY_SPRITE stehen.
    const all = countDetailsByKindNear(inv, 0, 0, 1e6);
    const unnamed = Object.keys(all).filter((k) => /^sprite\d+$/.test(k));
    expect(unnamed).toEqual([]);
    // Die sechs Wunsch-Arten sind alle da.
    for (const kind of ["pebble", "leaf", "tuft", "root", "crack", "tritte", "moss_isle"]) {
      expect(all[kind] ?? 0, kind).toBeGreaterThan(0);
    }
  });
});

describe("Nahband-Decals: Seed-Determinismus (K2-Vertrag)", () => {
  it("gleicher Seed ⇒ bitgleiche Inventur (Position, Skala, Rotation, Reihenfolge)", () => {
    const a = detailInventory();
    const b = detailInventory();
    expect(b.length).toBe(a.length);
    expect(b).toEqual(a); // strukturell gleich — auch Reihenfolge/Skalen/Rotationen
  });

  it("Nahband-Zählung ist eine reine Funktion der Eingabe", () => {
    const inv = detailInventory();
    const n1 = countDetailsByKindNear(inv, 64, 64, NEARBAND_R);
    const n2 = countDetailsByKindNear(inv, 64, 64, NEARBAND_R);
    expect(n2).toEqual(n1);
    // Kleinerer Radius ⇒ nie mehr Instanzen (Monotonie des Zählers).
    const n3 = countDetailsByKindNear(inv, 64, 64, NEARBAND_R / 2);
    for (const kind of Object.keys(n3)) {
      expect(n3[kind]).toBeLessThanOrEqual(n1[kind] ?? 0);
    }
  });
});

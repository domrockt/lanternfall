/**
 * tests/render3d-nahband-decals.test.ts — Lane m11-render3d-nahband-decals (K0/K2).
 *
 * Doms Bodendetail-Wunsch (2026-11-29 17:05Z, Punkt 3) betrifft in dieser Lane
 * NUR die Detail-Instanz-Ebene (src/render3d/details.ts), nicht die Bodentextur.
 *
 * K0-Befund (verify-first): alle gewünschten Dekor-Arten sind bereits als
 * Instanzen vorhanden und im Nahband dicht — es fehlt KEINE Art. Dieser Test
 * pinnt genau das als Vertrag:
 *   1. Arten-Abdeckung: Kiesel, Laub/Halme, Wurzel, Riss, nasse Pfützen,
 *      Fußrinnen (Spuren + Rinne), Moos-Insel mit Rand sind im Atlas benannt
 *      (kein "sprite<N>"-Fallback) und platziert.
 *   2. Dichte-Tabelle: Mindest-Anzahl je Art im Nahband (Radius 20 m um den
 *      Spieler-Anker) — Korridor, keine Ist-Zahl-Pin, damit legitime
 *      Dichte-Änderungen anderer Lanes den Vertrag nicht falsch rot machen.
 *   3. Seed-Determinismus: gleicher Seed ⇒ bitgleiche Inventur (Platzierung,
 *      Reihenfolge, Skalen, Rotationen) — kein Frame-Zufall.
 *   4. DetailLayer zählt exakt die Inventur (eine Quelle, `detailInventory`).
 *
 * Messwerte am Pin-Tag (Probe ~/games/.evidence/m11-render3d-nahband-decals/
 * nahband-decals-before.json): crack 113, puddle 52, tritte 111, rinne 63,
 * moss_isle 34, moss_fleck 155, root 85, pebble 228, leaf 107, tuft 373
 * (jeweils r = 20 m).
 *
 * `detailInventory()` scannt das 96×96-m-Feld — nur Init/Probe, nie pro Frame.
 */
import { describe, expect, it } from "vitest";
import {
  DetailLayer,
  NEARBAND_R,
  countDetailsByKindNear,
  detailInventory,
} from "../src/render3d/details";
import { findWalkableAnchor } from "../src/render3d/worldfield";

/** Dichte-Tabelle des K0-Inventars: Mindest-Instanzen im Nahband (r = 20 m).
 *
 * Vertragsänderung 2026-12-01 (Lane m11-render3d-boden-stempel-dichte): dieses
 * Korridor-Set war laut eigenem Kopf „keine Ist-Zahl-Pin, damit legitime
 * Dichte-Änderungen anderer Lanes den Vertrag nicht falsch rot machen". Genau
 * das trifft hier ein: das Briefing senkt die Masse absichtlich (≤ 55 %),
 * deshalb stehen die Floors jetzt bei ~60 % des neuen Ist. Der Vertrag
 * „jede Wunsch-Art ist vorhanden und im Nahband vertreten" bleibt.
 */
const NEARBAND_MIN: Record<string, number> = {
  // Wunschliste Doms (Punkt 3) — je Art ein Korridor:
  pebble: 45, // Ist 77
  leaf: 25, // Ist 41
  tuft: 100, // Ist 179
  root: 50, // Ist 88
  crack: 65, // Ist 114
  puddle: 30, // Ist 53
  tritte: 40, // Ist 65
  rinne: 40, // Ist 65
  moss_isle: 20, // Ist 34
  moss_fleck: 35, // Ist 59
};

/** Die sieben Wunsch-Positionen Doms als Atlas-Arten. */
const WISH_KINDS = ["pebble", "leaf", "tuft", "root", "crack", "puddle", "tritte", "rinne", "moss_isle"];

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
    for (const kind of WISH_KINDS) {
      expect(all[kind] ?? 0, kind).toBeGreaterThan(0);
    }
  });

  it("DetailLayer zählt exakt die Inventur (eine Quelle)", () => {
    const inv = detailInventory();
    const all = countDetailsByKindNear(inv, 0, 0, 1e6);
    const layer = new DetailLayer();
    expect(layer.count).toBe(inv.length);
    // Die additiven Licht-Ebenen (glow/wisp) stehen zusätzlich in countsByKind.
    for (const [kind, n] of Object.entries(all)) {
      expect(layer.countsByKind[kind], kind).toBe(n);
    }
    expect(layer.countsByKind["glow"] ?? 0).toBeGreaterThan(0);
    expect(layer.countsByKind["wisp"] ?? 0).toBeGreaterThan(0);
  });
});

describe("Nahband-Decals: Seed-Determinismus (K2-Vertrag)", () => {
  it("gleicher Seed ⇒ bitgleiche Inventur (Position, Skala, Rotation, Reihenfolge)", () => {
    const a = detailInventory();
    const b = detailInventory();
    expect(b.length).toBe(a.length);
    expect(b).toEqual(a); // strukturell gleich — auch Reihenfolge/Skalen/Rotationen
    // Zusätzlich über eine Zufallsstichprobe: keine Objekt-Identität (kein Cache,
    // der einen echten Rebuild verdeckt).
    expect(a[0]).not.toBe(b[0]);
  });

  it("Nahband-Zählung ist rein: gleiche Eingabe ⇒ gleiches Ergebnis, Eingabe unverändert", () => {
    const inv = detailInventory();
    const snapshot = inv.map((d) => ({ ...d })); // tiefe Kopie des Ist-Stands
    const n1 = countDetailsByKindNear(inv, 64, 64, NEARBAND_R);
    const n2 = countDetailsByKindNear(inv, 64, 64, NEARBAND_R);
    expect(n2).toEqual(n1);
    expect(inv).toEqual(snapshot); // der Zähler mutiert seine Eingabe nicht
    // Kleinerer Radius ⇒ nie mehr Instanzen (Monotonie des Zählers).
    const n3 = countDetailsByKindNear(inv, 64, 64, NEARBAND_R / 2);
    for (const kind of Object.keys(n3)) {
      expect(n3[kind]).toBeLessThanOrEqual(n1[kind] ?? 0);
    }
  });
});

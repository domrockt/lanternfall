/**
 * tests/render3d-sight-lookat-naechste.test.ts — Lane m11-render3d-sight-lookat-naechste (K3).
 *
 * Befund (K1, ~/games/.evidence/m11-render3d-sight-lookat-naechste/vorher.json):
 * der Look-at-Resolver löste die ERSTE Instanz je Rezept — 2,67–3,99 m neben dem
 * details-Layer-Ruinen-Anker (wispRuinAnchors), den die Wisp-Gebindung nutzt; alle
 * look-at-geframten AD-Belege framten das falsche Exemplar.
 *
 * Vertrag (docs/lanes/m11-render3d-sight-lookat-naechste.md):
 * 1. Nearest-Wahl: MIT Pose gewinnt die Instanz nächst zur Pose (auch bei
 *    mehreren Kandidaten aus samples + instances).
 * 2. Determinismus: Gleichstand → frühere Listenreihenfolge gewinnt (kein
 *    Scan-Bias, reine Funktion).
 * 3. Erhalt-Pin der Lane m11-render3d-sight-lookat-hook: OHNE Pose bleibt die
 *    Auflösung „erste Instanz“ (bitgleich) — samples.find zuerst, Fallback
 *    instances[name][0].
 * 4. Anker-Übergabe: sightAnchorIdFromParam/resolveSightAnchorFromAnchors lösen
 *    ?sightAnchor=<typeId> gegen die wispRuinAnchors-Quelle (ROHE placeProps-
 *    Position — dieselbe Basis wie die Wisp-Gebindung), Zielhöhe aus dem
 *    Rezept (status.loaded-Format „recipe(n×, h=x→y m)“); unbekannte TypeId →
 *    null (Aufrufer fällt auf den Default-Pfad zurück).
 */
import { describe, expect, it } from "vitest";
import {
  propTargetHeightFromLoaded,
  resolveSightAnchorFromAnchors,
  resolveSightLookAtFromStatus,
  sightAnchorIdFromParam,
} from "../src/render3d/main";
import { wispRuinAnchors } from "../src/render3d/details";
import { RUIN_LANDMARK_TYPE_IDS } from "../src/worldgen/props";

const STATUS = {
  samples: [
    { name: "ruinen-brunnen", x: 30.0, z: 50.0 }, // erste Instanz (Rezept-Sample)
  ],
  instances: {
    "ruinen-brunnen": [
      { x: 30.0, z: 50.0 },
      { x: 20.0, z: 40.0 },
      { x: 40.0, z: 60.0 },
    ],
  },
  loaded: ["ruinen-brunnen(1×, h=1.20→1.10m)"],
};

describe("resolveSightLookAtFromStatus — Nearest-Wahl (K2)", () => {
  it("wählt mit Pose die INSTANZ nächst zur Pose, nicht die erste", () => {
    const t = resolveSightLookAtFromStatus("ruinen-brunnen", STATUS, { x: 20.5, z: 40.5 });
    expect(t).not.toBeNull();
    expect(t!.x).toBeCloseTo(20.0, 9);
    expect(t!.z).toBeCloseTo(40.0, 9);
  });

  it("zieht Rezept-Samples als Kandidaten heran (Nearest über samples + instances)", () => {
    // Sample (30/50) liegt näher an der Pose als instances[0] — dieselbe Position.
    const t = resolveSightLookAtFromStatus("ruinen-brunnen", STATUS, { x: 30.4, z: 50.4 });
    expect(t!.x).toBeCloseTo(30.0, 9);
    expect(t!.z).toBeCloseTo(50.0, 9);
  });

  it("ist deterministisch bei Gleichstand: frühere Listenreihenfolge gewinnt", () => {
    // Äquidistant zu (20/40) und (40/60) → instances[1] (frühere Reihenfolge).
    const t = resolveSightLookAtFromStatus("ruinen-brunnen", STATUS, { x: 30.0, z: 50.0 - 14.142135623730951 });
    expect(t!.x).toBeCloseTo(20.0, 9);
    expect(t!.z).toBeCloseTo(40.0, 9);
    // Wiederholter Aufruf liefert exakt dasselbe (reine Funktion).
    const t2 = resolveSightLookAtFromStatus("ruinen-brunnen", STATUS, { x: 30.0, z: 50.0 - 14.142135623730951 });
    expect(t2).toEqual(t);
  });

  it("Erhalt-Pin: OHNE Pose bleibt die Auflösung 'erste Instanz' (bitgleich)", () => {
    const t = resolveSightLookAtFromStatus("ruinen-brunnen", STATUS);
    expect(t!.x).toBeCloseTo(30.0, 9);
    expect(t!.z).toBeCloseTo(50.0, 9);
    expect(t!.heightM).toBeCloseTo(1.1, 9);
    // Auch explizit pose=null ist der Alt-Pfad (Abwärtskompatibilität).
    const t2 = resolveSightLookAtFromStatus("ruinen-brunnen", STATUS, null);
    expect(t2).toEqual(t);
  });

  it("unbekanntes Rezept → null (mit und ohne Pose)", () => {
    expect(resolveSightLookAtFromStatus("ruinen-nichtda", STATUS)).toBeNull();
    expect(resolveSightLookAtFromStatus("ruinen-nichtda", STATUS, { x: 0, z: 0 })).toBeNull();
  });
});

describe("resolveSightAnchorFromAnchors — Anker-Übergabe (K2)", () => {
  const anchors = wispRuinAnchors();

  it("löst JEDE Landmark-TypeId gegen die wispRuinAnchors-Quelle auf (rohe Position)", () => {
    expect(RUIN_LANDMARK_TYPE_IDS).toHaveLength(4);
    for (const typeId of RUIN_LANDMARK_TYPE_IDS) {
      const a = anchors.find((x) => x.typeId === typeId)!;
      const t = resolveSightAnchorFromAnchors(typeId, anchors, ["ruinen-brunnen(1×, h=1.20→1.10m)"]);
      expect(t).not.toBeNull();
      expect(t!.name).toBe(`anchor:${typeId}`);
      expect(t!.x).toBe(a.x); // exakt die Anker-Position (kein Jitter, kein Snap)
      expect(t!.z).toBe(a.y);
    }
  });

  it("zieht die Zielhöhe aus dem Rezept-Eintrag in status.loaded", () => {
    const t = resolveSightAnchorFromAnchors("ruin_well", anchors, STATUS.loaded);
    expect(t!.heightM).toBeCloseTo(1.1, 9);
  });

  it("unbekannte TypeId → null; loaded ohne Rezept → heightM null (fällt auf lift zurück)", () => {
    expect(resolveSightAnchorFromAnchors("ruin_nix", anchors, STATUS.loaded)).toBeNull();
    const t = resolveSightAnchorFromAnchors("ruin_well", anchors, []);
    expect(t).not.toBeNull();
    expect(t!.heightM).toBeNull();
  });

  it("K1-Abstand: Anker-Übergabe liegt < 0,5 m am Anker (Gate K4), erste Instanz nicht", () => {
    for (const a of anchors) {
      const t = resolveSightAnchorFromAnchors(a.typeId, anchors, []);
      const d = Math.hypot(t!.x - a.x, t!.z - a.y);
      expect(d).toBeLessThan(0.5);
    }
  });
});

describe("sightAnchorIdFromParam (K2)", () => {
  it("parst ?sightAnchor-Werte, trimmt und lehnt Leer ab", () => {
    expect(sightAnchorIdFromParam("ruin_well")).toBe("ruin_well");
    expect(sightAnchorIdFromParam(" ruin_statue ")).toBe("ruin_statue");
    expect(sightAnchorIdFromParam("   ")).toBeNull();
    expect(sightAnchorIdFromParam(null)).toBeNull();
  });
});

describe("propTargetHeightFromLoaded (Erhalt, von der Hook-Lane übernommen)", () => {
  it("liest die Zielhöhe aus dem loaded-Format", () => {
    expect(propTargetHeightFromLoaded("ruinen-brunnen", STATUS.loaded)).toBeCloseTo(1.1, 9);
    expect(propTargetHeightFromLoaded("ruinen-fremd", STATUS.loaded)).toBeNull();
  });
});

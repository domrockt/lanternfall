/**
 * tests/render3d-sight-lookat.test.ts — Lane m11-render3d-sight-lookat-hook (K4).
 *
 * Pinned den Look-at-Hook an der Sight-Kamera (Bedarf requests.md
 * [m11-props-ruinen-gltf-404], art-director-Stichprobe FAIL 3/5): die Nahband-
 * Belegshots (closeup) sollen das ZIEL-Prop gezielt geframt zeigen.
 *
 * Vertrag (docs/lanes/m11-render3d-sight-lookat-hook.md):
 * 1. Pose-Pin: mit Look-at-Ziel liegt der Kamera-Anker EXAKT auf dem Ziel-Prop
 *    (Position aus dem Prop-Feld, texel-Snapping passiert danach im Frame-Loop
 *    — beide Zweige teilen denselben Snap) und das Look-at-Ziel ist die
 *    vertikale Prop-Mitte (Zielhöhe/2 aus props.status.loaded).
 * 2. Bitgleichheit des Default-Pfads OHNE Parameter: sightCloseupAnchor liefert
 *    exakt die Spieler-Pose (Reference-Equality der Koordinaten, fromProp
 *    false), sightLookAtY fällt auf setup.lift zurück, sightLookAtForCamera
 *    liefert für die Spiel-Kamera (game) NIE ein Ziel → der Frame-Loop rechnet
 *    ohne Hook-Parameter dieselben Ausdrücke wie vor der Lane (kein Diff im
 *    Spiel-Renderpfad; ?sightLookAt nur als Query-/Probe-API im Probe-Entry).
 * 3. Distanz/FOV unverändert: CAM_SETUP.closeup bleibt dist 7.5 / tilt 36 /
 *    fov 25 / lift 0.8 (Abnahme-Basis der Nahband-Shots).
 * 4. Auflösung: Rezept → erste Instanz (samples, Fallback instances) +
 *    Zielhöhe aus status.loaded („recipe(12×, h=0.83→0.60m)“ → 0.6);
 *    unbekanntes Rezept → null (Probe-API setzt dann NICHT um).
 *
 * Die Helfer sind rein und node-importierbar (main.ts bleibt ohne DOM-Boot
 * side-effect-frei — K1 m11-render3d-main-bossmirror-live).
 */
import { describe, expect, it } from "vitest";
import {
  CAM_SETUP,
  propTargetHeightFromLoaded,
  resolveSightLookAtFromStatus,
  sightCloseupAnchor,
  sightLookAtForCamera,
  sightLookAtY,
} from "../src/render3d/main";

const STATUS = {
  samples: [
    { name: "moor-mooskissen", x: 18.23, z: 17.45 },
    { name: "ruinen-kapellenwand", x: 39.84, z: 43.79 },
  ],
  instances: {
    "moor-mooskissen": [{ x: 18.23, z: 17.45 }],
    "nur-instances": [{ x: 5, z: 6 }],
  },
  loaded: [
    "moor-mooskissen(12×, h=1.42→0.90m)",
    "ruinen-kapellenwand(3×, h=4.10→3.60m)",
  ],
};

describe("sightLookAtForCamera — Look-at-Ziel gilt NUR an der Sight-Kamera", () => {
  it("closeup bekommt das Ziel unverändert, die Spiel-Kamera (game) NIE", () => {
    const target = { name: "moor-mooskissen", x: 18.23, z: 17.45, heightM: 0.9 };
    expect(sightLookAtForCamera("closeup", target)).toBe(target);
    expect(sightLookAtForCamera("game", target)).toBeNull();
    expect(sightLookAtForCamera("overview", target)).toBeNull();
  });

  it("ohne Ziel auch closeup ohne Ziel (Default-Pfad)", () => {
    expect(sightLookAtForCamera("closeup", null)).toBeNull();
  });
});

describe("sightCloseupAnchor — Pose-Pin und Bitgleichheit", () => {
  const out = () => ({ x: 0, z: 0, fromProp: false });

  it("mit Ziel-Prop: Anker == Prop-Position (fromProp true)", () => {
    expect(sightCloseupAnchor(12.34, 56.78, { x: 18.23, z: 17.45 }, out()))
      .toEqual({ x: 18.23, z: 17.45, fromProp: true });
  });

  it("Bitgleichheit Default: Anker == Spieler-Pose, exakt (kein Diff im Spiel-Renderpfad)", () => {
    // Reference-Equality der Koordinaten — der Frame-Loop rechnet ohne Hook-
    // Parameter dieselben Ausdrücke wie vor dieser Lane (sim.playerX/playerZ).
    const px = 12.3456789;
    const pz = -3.2109876;
    const a = sightCloseupAnchor(px, pz, null, out());
    expect(a.x).toBe(px);
    expect(a.z).toBe(pz);
    expect(a.fromProp).toBe(false);
  });
});

describe("sightLookAtY — Look-at auf die vertikale Prop-Mitte", () => {
  it("mit Zielhöhe: halbe Prop-Höhe über dem Boden (Prop-Mitte, z. B. Kapellenwand 3.6 m → 1.8 m)", () => {
    expect(sightLookAtY(3.6, 0.8)).toBe(1.8);
    expect(sightLookAtY(0.9, 0.8)).toBe(0.45);
  });

  it("Bitgleichheit Default: ohne Zielhöhe setup.lift (Spieler-Pfad)", () => {
    expect(sightLookAtY(null, 0.8)).toBe(0.8);
    expect(sightLookAtY(undefined, 0.6)).toBe(0.6);
  });
});

describe("propTargetHeightFromLoaded — Zielhöhe aus props.status.loaded", () => {
  it("parst die Zielhöhe nach Skalierung (h=…→…m)", () => {
    expect(propTargetHeightFromLoaded("moor-mooskissen", STATUS.loaded)).toBe(0.9);
    expect(propTargetHeightFromLoaded("ruinen-kapellenwand", STATUS.loaded)).toBe(3.6);
  });

  it("unbekanntes Rezept / anderes Format → null", () => {
    expect(propTargetHeightFromLoaded("fehlt", STATUS.loaded)).toBeNull();
    expect(propTargetHeightFromLoaded("moor-mooskissen", [])).toBeNull();
  });
});

describe("resolveSightLookAtFromStatus — Rezept → Prop-Position aus dem Prop-Feld", () => {
  it("löst über samples auf und trägt die Zielhöhe", () => {
    const t = resolveSightLookAtFromStatus("ruinen-kapellenwand", STATUS);
    expect(t).toEqual({ name: "ruinen-kapellenwand", x: 39.84, z: 43.79, heightM: 3.6 });
  });

  it("Fallback auf instances, wenn kein Sample-Eintrag existiert", () => {
    const t = resolveSightLookAtFromStatus("nur-instances", STATUS);
    expect(t).toEqual({ name: "nur-instances", x: 5, z: 6, heightM: null });
  });

  it("unbekanntes Rezept → null (Hook bleibt im Default-Pfad)", () => {
    expect(resolveSightLookAtFromStatus("fehlt", STATUS)).toBeNull();
  });
});

describe("CAM_SETUP.closeup — Distanz/Neigung/FOV der Nahband-Belegshots unverändert", () => {
  it("dist 7.5 / tilt 36 / fov 25 / lift 0.8 (Abnahme-Basis, K1-K1)", () => {
    expect(CAM_SETUP.closeup).toEqual({ dist: 7.5, tiltDeg: 36, fov: 25, lift: 0.8 });
  });
});

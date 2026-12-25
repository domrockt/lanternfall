import { describe, expect, it } from "vitest";
import { PROP_MODELS, propModelCandidates, propModelYaw } from "../src/render3d/propTable";
import { LIGHT_RIG } from "../src/render3d/lights";

describe("v3 propTable: eine Tabelle Name -> Datei/Groesse/Drehung/Nah-Fern", () => {
  it("bevorzugt props-v3 und faellt auf die heutige Datei zurueck", () => {
    const c = propModelCandidates("ruinen-grab");
    // STIL 2026-12-23: neuer Grabstein grab-1 (5 Formen, verwittert)
    expect(c[0]).toBe("/v2/props-v3/grab-1.glb");
    expect(c).toContain("/v2/props/ruinen-grab.glb");
    // Ohne props-v3-Fassung bleibt der Fallback (nur /v2/props).
    const statue = propModelCandidates("ruinen-statue");
    expect(statue).toEqual(["/v2/props/ruinen-statue.glb"]);
    const kap = propModelCandidates("kapelle");
    expect(kap[0]).toBe("/v2/props-v3/kapelle.glb");
    expect(kap).toContain("/v2/props/ruinen-kapellenwand.glb");
  });

  it("jeder Eintrag hat positive Groesse und Vorderseite zur Kamera", () => {
    for (const [name, e] of Object.entries(PROP_MODELS)) {
      expect(e.heightM, name).toBeGreaterThan(0);
      expect(e.rotationY, name).toBeCloseTo(Math.PI, 5);
      expect(propModelYaw(name, Math.PI), name).toBeCloseTo(Math.PI, 5);
    }
  });

  it("Licht-Rangfolge-Tabelle: Laterne > Mond > Pilze > Gluehwuermchen", () => {
    expect(LIGHT_RIG.lantern.intensity).toBeGreaterThan(LIGHT_RIG.moon.intensity);
    expect(LIGHT_RIG.moon.intensity).toBeGreaterThan(LIGHT_RIG.mushroom.intensity);
    expect(LIGHT_RIG.mushroom.intensity).toBeGreaterThan(LIGHT_RIG.firefly.intensity);
    // K102: decay 1 verteilt das Laternenlicht weich auf den Boden und senkt
    // den 1/d^2-Hotspot an der 0,4-m-Mauer (2560: kein Ausbrennen); der warme
    // Kreis kommt aus 11 cd + weichem Bodenkreis in groundMaterial.ts.
    expect(LIGHT_RIG.lantern.decay).toBe(1);
  });
});

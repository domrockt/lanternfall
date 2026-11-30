/**
 * tests/render3d-boden-flatgreen.test.ts — Lane m11-render3d-boden-flatgreen.
 *
 * Pinnt die zwei Hebel der Lane gegen Drift:
 *
 *  K2 Moor-Rampe (AD-Nebenfund kartenrand-kulisse-ad: Spielfeld-Grün flächig-hell,
 *  groundBand flatGreenPct 86,9 %/36,2 % — Torf-Kompression war im Game-View nie
 *  voll aktiv, weil die Game-Kamera Boden erst ab ~25 m Kameradistanz sieht):
 *    - MOOR_NEAR_M/FAR_M = 36/88 (FAR < 100 m → Fern-Pfad/Overview bitgleich),
 *    - moorNearWeight: 1 im Nahkern, 0 ab FAR und bei 100 m (Overview),
 *    - MOOR_CHROMA_KEEP bleibt 0,65 (Sweep-Best, Grün-Dominanz-Pin moor-palette),
 *    - Shader trägt die Rampen-Formel mit uMoorNear/uMoorFar + Chroma-Injektion.
 *  K3 Mist-Höhenkurve (Restbedarf m11-render3d-nebel-senken): applyMist im
 *    TOON_HEAD — Band (-0.15 - world.y) / 0.55, alte Kurve (0.5/0.7) entfernt,
 *    1:1-Codelogik zu details.ts (mist = clamp * mistPatch * 0.5).
 *
 * Messbelege (flatGreenPct/cool vor/nach): ~/games/.evidence/m11-render3d-boden-flatgreen/
 * (flatgreen-vorher.json, flatgreen-sweep.json, flatgreen-nachher-k3.json).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import {
  MOOR_FAR_M,
  MOOR_NEAR_M,
  MOOR_CHROMA_KEEP,
  moorNearWeight,
  TERRAIN_FRAG_SRC,
} from "../src/render3d/worldfield";

describe("Boden flatGreen — Moor-Rampe (K2, m11-render3d-boden-flatgreen)", () => {
  it("Rampe 36/88: Game-Sichtfeld (25–60 m Kameradistanz) voll komprimiert, Overview > 100 m frei", () => {
    expect(MOOR_NEAR_M).toBe(36);
    expect(MOOR_FAR_M).toBe(88);
    expect(moorNearWeight(0)).toBe(1);
    expect(moorNearWeight(MOOR_NEAR_M)).toBe(1);
    expect(moorNearWeight(25)).toBe(1); // nächster sichtbarer Boden der Game-Kamera
    expect(moorNearWeight(60)).toBeLessThan(1); // Fernkante des Game-Sichtfelds im Auslauf
    expect(moorNearWeight(MOOR_FAR_M)).toBe(0);
    expect(moorNearWeight(100)).toBe(0); // Overview-Kamera: Fern-Pfad bitgleich
  });

  it("MOOR_CHROMA_KEEP unverändert 0,65 (Sweep-Best: Rampe ist der Hebel)", () => {
    expect(MOOR_CHROMA_KEEP).toBe(0.65);
  });

  it("Shader/TS-Drift-Schutz: TERRAIN_FRAG trägt Rampe + Chroma-Injektion", () => {
    const frag = TERRAIN_FRAG_SRC;
    expect(frag).toContain("float moorW = 1.0 - smoothstep(uMoorNear, uMoorFar, moorDist);");
    expect(frag).toContain("float lumaK = mix(lumaSrc / lumaTgt, 1.0, moorW);");
    expect(frag).toContain(`(moorToned - vec3(lumaOut)) * ${MOOR_CHROMA_KEEP.toFixed(2)}`);
    // Kompressionsgewicht bleibt an moorW gekoppelt (Bandrand-Auslauf, kein Sprung).
    expect(frag).toContain("albedo = mix(albedo, clamp(vec3(lumaOut) + (moorToned - vec3(lumaOut))");
  });
});

describe("Boden flatGreen — Mist-Höhenkurve (K3, Restbedarf m11-render3d-nebel-senken)", () => {
  it("applyMist im TOON_HEAD: Band (-0.15 - world.y) / 0.55, alte Kurve 0.5/0.7 entfernt", () => {
    const frag = TERRAIN_FRAG_SRC;
    expect(frag).toContain("float mist = clamp((-0.15 - world.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5;");
    expect(frag).not.toContain("clamp((0.5 - world.y) / 0.7");
  });

  it("Codelogik 1:1 wie details.ts (gleiche Kurve, gleiche Struktur)", () => {
    const details = readFileSync("src/render3d/details.ts", "utf8");
    expect(details).toContain("float mist = clamp((-0.15 - vWorld.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5;");
    // worldfield nutzt `world`, details `vWorld` — Rest der Formel identisch.
    expect(TERRAIN_FRAG_SRC).toContain("float mist = clamp((-0.15 - world.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5;");
  });
});

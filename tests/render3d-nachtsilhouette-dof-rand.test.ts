/**
 * Gepinnte Verträge der Lane m11-render3d-nachtsilhouette-dof-rand (K3):
 * 2-px-Rim an der Nachtsilhouette im DOF-Randband — Gegner am oberen/unteren
 * Bildrand verlieren ihre Kontur an die post.ts-DOF-Bande (K1 dieser Lane:
 * dSep rand/mitte 0.77/0.64/0.94; offener Punkt der nachtsilhouette-Lane).
 * Hebel NUR in billboards.ts: Alpha-Kanten-Erkennung im Randband auf ±2 Texel,
 * Band-Gate = gespiegelte post.ts-Tilt-Shift-Grenzen. Feldmitte bytegleich
 * (bandF = 0 → edgeDraw exakt isEdge), Laternenkreis rimF = 0 unberührt.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import {
  BILLBOARD_DOF_BAND_FULL_NDC,
  BILLBOARD_DOF_BAND_FULL_UV,
  BILLBOARD_DOF_BAND_SHARP_NDC,
  BILLBOARD_DOF_BAND_SHARP_UV,
  BILLBOARD_FRAG,
  BILLBOARD_NIGHT_RIM_STRENGTH,
  BILLBOARD_RIM_STRENGTH,
  BILLBOARD_VERT,
  billboardDofBandF,
} from "../src/render3d/billboards";

/** Gate der Probe (Skript-Spiegel, PINNED.randMitteFactor/minGroupN/minDsep). */
function randKontrastGate(
  randDsepMean: number, mitteDsepMean: number, randN: number, mitteN: number,
  minDsep = 0.10, factor = 0.8, minN = 3,
): { pass: boolean; gruende: string[] } {
  const gruende: string[] = [];
  if (randN < minN) gruende.push(`rand n=${randN} < ${minN}`);
  if (mitteN < minN) gruende.push(`mitte n=${mitteN} < ${minN}`);
  if (randDsepMean < minDsep) gruende.push(`rand dSep ${randDsepMean} < ${minDsep}`);
  if (randDsepMean < factor * mitteDsepMean) {
    gruende.push(`rand dSep ${randDsepMean} < ${factor} × mitte ${mitteDsepMean}`);
  }
  return { pass: gruende.length === 0, gruende };
}

describe("dof-rand: Band-Konstanten = gespiegelte post.ts-DOF-Bande", () => {
  it("UV-Grenzen 0.24/0.46 spiegeln post.ts Tilt-Shift (scharf/unscharf)", () => {
    expect(BILLBOARD_DOF_BAND_SHARP_UV).toBe(0.24);
    expect(BILLBOARD_DOF_BAND_FULL_UV).toBe(0.46);
  });

  it("NDC-Spiegel = 2 × UV (|ndcY| = 2·|vUv.y−0.5|)", () => {
    expect(BILLBOARD_DOF_BAND_SHARP_NDC).toBeCloseTo(0.48, 10);
    expect(BILLBOARD_DOF_BAND_FULL_NDC).toBeCloseTo(0.92, 10);
  });
});

describe("dof-rand: billboardDofBandF (rein, GLSL-smoothstep-Spiegel)", () => {
  it("ist 0 im Fokus-Band — Feldmitte bytegleich (Erhalt-Pflicht)", () => {
    expect(billboardDofBandF(0)).toBe(0);
    expect(billboardDofBandF(0.3)).toBe(0);
    expect(billboardDofBandF(0.47)).toBe(0);
    expect(billboardDofBandF(-0.47)).toBe(0); // symmetrisch
  });

  it("ist 1 im voll unscharfen Randband (Kante)", () => {
    expect(billboardDofBandF(0.92)).toBe(1);
    expect(billboardDofBandF(1.0)).toBe(1);
    expect(billboardDofBandF(-1.0)).toBe(1);
  });

  it("rampet Hermite zwischen den Grenzen und ist symmetrisch/deterministisch", () => {
    expect(billboardDofBandF(0.48)).toBe(0);
    const mid = billboardDofBandF(0.7);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(billboardDofBandF(-0.7)).toBe(mid); // symmetrisch
    expect(billboardDofBandF(0.7)).toBe(mid); // deterministisch (bytegleich)
  });
});

describe("dof-rand: Rim-Struktur-Pins (BILLBOARD_FRAG/BILLBOARD_VERT Quell-Pins)", () => {
  it("2-px-Kanten-Samples (±2 Texel) und isEdge2 sind im Shader", () => {
    expect(BILLBOARD_FRAG).toContain("vec2(-2.0 * texel, 0.0)");
    expect(BILLBOARD_FRAG).toContain("vec2(2.0 * texel, 0.0)");
    expect(BILLBOARD_FRAG).toContain("vec2(0.0, 2.0 * texel)");
    expect(BILLBOARD_FRAG).toContain("vec2(0.0, -2.0 * texel)");
    expect(BILLBOARD_FRAG).toContain("float isEdge2");
  });

  it("edgeDraw = max(isEdge, bandF * isEdge2) — Feldmitte exakt isEdge", () => {
    expect(BILLBOARD_FRAG).toContain("float bandF = smoothstep(0.48, 0.92, abs(vNdcY));");
    expect(BILLBOARD_FRAG).toContain("float edgeDraw = max(isEdge, bandF * isEdge2);");
  });

  it("beide Rim-Terme (Basis 0.12 + Nacht 0.06) zeichnen edgeDraw, nicht isEdge", () => {
    expect(BILLBOARD_FRAG).not.toContain("col += rimF * isEdge *");
    expect(BILLBOARD_FRAG).toContain(`col += rimF * edgeDraw * vec3(0.55, 0.68, 1) * ${BILLBOARD_RIM_STRENGTH}`);
    expect(BILLBOARD_FRAG).toContain(`col += rimF * edgeDraw * vec3(0.55, 0.68, 1) * ${BILLBOARD_NIGHT_RIM_STRENGTH}`);
  });

  it("vNdcY-Varying: Vert schreibt NDC-y, Frag liest es", () => {
    expect(BILLBOARD_VERT).toContain("varying float vNdcY;");
    expect(BILLBOARD_VERT).toContain("vNdcY = gl_Position.y / gl_Position.w;");
    expect(BILLBOARD_FRAG).toContain("varying float vNdcY;");
    expect(BILLBOARD_FRAG).toContain("abs(vNdcY)");
  });

  it("Bestands-Pins unangetastet: Floor-Term und Pools-Branch bleiben", () => {
    expect(BILLBOARD_FRAG).toContain("float lfBaseLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));");
    expect(BILLBOARD_FRAG).toContain("if (lfWf > 0.0 || lfPzF > 0.0)");
    const floorIdx = BILLBOARD_FRAG.indexOf("lfBaseLuma)");
    const poolIdx = BILLBOARD_FRAG.indexOf("if (lfWf > 0.0 || lfPzF > 0.0)");
    expect(poolIdx).toBeGreaterThan(floorIdx);
  });

  // Reviewer-Finding K3 (Lane m11-render3d-nachtsilhouette-dof-rand): der
  // Band-Spiegel ist eine manuelle Kopie der post.ts-DOF-Bande — ohne Cross-
  // Check driftet sie still, wenn post.ts die Grenzen ändert. Quell-Pin (Muster
  // BILLBOARD_FRAG-Pin): exakte Band-Zeile + uFocus-SSOT.
  it("Cross-Check: Band-Gate spiegelt die post.ts-DOF-Bande exakt (0.24/0.46, uFocus 0.5)", () => {
    const postSrc = readFileSync(fileURLToPath(new URL("../src/render3d/post.ts", import.meta.url)), "utf-8");
    expect(postSrc).toContain("float band = smoothstep(0.24, 0.46, abs(vUv.y - uFocus));");
    expect(postSrc).toContain("uFocus: { value: 0.5 }");
    expect(BILLBOARD_DOF_BAND_SHARP_UV * 2).toBe(BILLBOARD_DOF_BAND_SHARP_NDC);
    expect(BILLBOARD_DOF_BAND_FULL_UV * 2).toBe(BILLBOARD_DOF_BAND_FULL_NDC);
  });
});

describe("dof-rand: Rand-Kontrast-Gate (K1-Baseline vs. Ziel)", () => {
  // K1-Ist (vorher.json, ad8eae8c): dSep mean rand/mitte je Stand, n in Klammern.
  const K1_BASELINE = [
    { stand: "brunnenrand", rand: 0.1387, mitte: 0.1799, randN: 8, mitteN: 6 },
    { stand: "statue", rand: 0.104, mitte: 0.1633, randN: 8, mitteN: 10 },
    { stand: "treppe", rand: 0.1328, mitte: 0.1413, randN: 12, mitteN: 10 },
  ] as const;

  it("Negativ-Check: OHNE Fix (K1-Baseline) ist das Gate ROT an 2/3 Ständen", () => {
    const rots = K1_BASELINE.filter((s) => !randKontrastGate(s.rand, s.mitte, s.randN, s.mitteN).pass);
    expect(rots.map((s) => s.stand)).toEqual(["brunnenrand", "statue"]);
    // Rot-GRUND ist der Rand-Abstand (nicht die Absoluthöhe — die Floor-Lane
    // hält rand dSep ≥ 0.10): der Kontur-Verlust ist relativ zur Mitte.
    for (const s of rots) {
      expect(randKontrastGate(s.rand, s.mitte, s.randN, s.mitteN).gruende.join("; ")).toContain("× mitte");
    }
  });

  it("Positiv-Check: Rand auf Mitte-Niveau erfüllt das Gate an ALLEN Ständen", () => {
    for (const s of K1_BASELINE) {
      const g = randKontrastGate(s.mitte, s.mitte, s.randN, s.mitteN);
      expect(g.pass).toBe(true);
      expect(g.gruende).toEqual([]);
    }
  });

  it("Gate-Schranken: rand ≥ 0.10 und rand ≥ 0.8 × mitte, min 3 Messungen je Gruppe", () => {
    expect(randKontrastGate(0.09, 0.10, 5, 5).pass).toBe(false);
    expect(randKontrastGate(0.10, 0.10, 5, 5).pass).toBe(true);
    expect(randKontrastGate(0.11, 0.20, 5, 5).pass).toBe(false); // 0.11 < 0.8×0.20
    expect(randKontrastGate(0.11, 0.20, 2, 5).pass).toBe(false); // n zu klein
  });
});

/**
 * Gepinnte Verträge der Lane m11-render3d-post-dof-rand-kontur (K3):
 * Kontur-Wiederanreicherung im DOF-Randband — Übergabe der Lane
 * m11-render3d-nachtsilhouette-dof-rand (Gate rand ≥ 0.8 × mitte FAIL an 2/3
 * Ständen). Umgesetzt: Option 3, High-Pass (scene − dof), HELL Seite only,
 * im Band auf color addiert (post.ts Composite-Pass). Anlauf 1 (Option 1,
 * multiplikativer Fade 0.46 → Kante) war gemessen FAIL (kein Rand-Gegner
 * jenseits von 0.46, K1-Verteilung).
 *
 * Messstand (Probe scripts/m11-nachtsilhouette-dof-probe.mjs, iGPU RPL-S,
 * Belege ~/games/.evidence/m11-render3d-post-dof-rand-kontur/):
 *   vorher (Basis):        brunnenrand 0.661 / statue 0.677 / treppe 0.873
 *   nachher-opt1 (Fade):   0.661 / 0.677 / 0.834  → FAIL (Bremse Anlauf 1)
 *   nachher-opt3 (Gain):   0.683 / 0.704 / 0.965  → FAIL (Bremse Anlauf 2)
 *   dof-aus (Diagnostik):  0.775 / 0.785 / 0.987  → Gate AUCH OHNE DOF FAIL
 * Befund: das Gate ist über post.ts NICHT erfüllbar — der Rest-Defizit ist
 * populationsbedingt (kleine ferne Gegner am Bildrand, BG ähnlich hell),
 * nicht Blur-verursacht. Kein dritter Anlauf (Bremse Briefing).
 *
 * Erhalt-Pflicht: Feldmitte (band = 0) bytegleich (Term × band), der High-Pass
 * bleibt auf der hellen Seite ≤ scharfem scene-Wert (Gain ≤ 1) → kein Neon/
 * Halo; DOF-Look (Tilt-Shift-Struktur), BLOOM_POOL-Maske, Grade/Knee/Exposure
 * unangetastet (nur der band-Begrenzte Additiv-Term ist neu).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { existsSync, readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { COMPOSITE_FRAG, DOF_KONTUR_GAIN } from "../src/render3d/post";

/** Gate der Probe (Skript-Spiegel, PINNED.randMitteFactor/minGroupN). */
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

describe("post-dof-rand-kontur: Konstante + Shadertext (echter COMPOSITE_FRAG)", () => {
  it("DOF_KONTUR_GAIN = 0.6 (analytisch hergeleitet, EINMAL, kein Werteloop)", () => {
    expect(DOF_KONTUR_GAIN).toBe(0.6);
  });

  it("Gain ≤ 1: hell-Seite des High-Pass bleibt ≤ scharfem scene-Wert — kein Neon/Halo", () => {
    expect(DOF_KONTUR_GAIN).toBeGreaterThan(0);
    expect(DOF_KONTUR_GAIN).toBeLessThanOrEqual(1);
  });

  it("Composite addiert den hell-only High-Pass bandbegrenzt auf color", () => {
    expect(COMPOSITE_FRAG).toContain(
      "color += max(scene - dof, vec3(0.0)) * band * uDof * 0.60;",
    );
  });

  it("Tilt-Shift-Band unverändert: smoothstep(0.24, 0.46) + mix(scene, dof, band * uDof)", () => {
    expect(COMPOSITE_FRAG).toContain(
      "float band = smoothstep(0.24, 0.46, abs(vUv.y - uFocus));",
    );
    expect(COMPOSITE_FRAG).toContain("vec3 color = mix(scene, dof, band * uDof);");
  });

  it("Feldmitte bytegleich: der Additiv-Term ist an band gekoppelt (band = 0 → Term 0)", () => {
    // Struktur-Pin: der neue Term steht NACH dem Mix und enthält band als
    // Faktor — im Fokus-Band (|vUv.y−uFocus| < 0.24) ist band 0, der Term exakt 0.
    const mixIdx = COMPOSITE_FRAG.indexOf("vec3 color = mix(scene, dof, band * uDof);");
    const termIdx = COMPOSITE_FRAG.indexOf("color += max(scene - dof, vec3(0.0)) * band * uDof * 0.60;");
    expect(mixIdx).toBeGreaterThanOrEqual(0);
    expect(termIdx).toBeGreaterThan(mixIdx);
    expect(COMPOSITE_FRAG.slice(termIdx)).toContain("* band * uDof *");
  });

  it("BLOOM_POOL-Maske unberührt (ERHALT: Maske nur außerhalb R_OUT exakt 0)", () => {
    expect(COMPOSITE_FRAG).toContain("uBloomPoolKeep");
    expect(COMPOSITE_FRAG).toContain("uBloomMaskOn");
  });

  it("Determinismus-Spiegel: Probe-PINNED unverändert (bandRand 0.24, bandMitte 0.2, Freeze 158.0)", () => {
    const probe = readFileSync(
      fileURLToPath(new URL("../scripts/m11-nachtsilhouette-dof-probe.mjs", import.meta.url)),
      "utf8",
    );
    expect(probe).toContain("bandRand: 0.24");
    expect(probe).toContain("bandMitte: 0.2");
    expect(probe).toContain("freezeTimeSec: 158.0");
  });
});

describe("post-dof-rand-kontur: Gate-Spiegel (VOR dem Fix fixiert, 0.10 / 0.8 × mitte)", () => {
  it("NEGATIV-Check: K1-Basis verletzt das Gate an brunnenrand + statue (2/3 FAIL)", () => {
    // K1-Ist (~/games/.evidence/m11-render3d-post-dof-rand-kontur/vorher.json)
    expect(randKontrastGate(0.1090, 0.1649, 8, 6).pass).toBe(false);
    expect(randKontrastGate(0.1093, 0.1615, 8, 10).pass).toBe(false);
    expect(randKontrastGate(0.1233, 0.1413, 11, 10).pass).toBe(true); // treppe
  });

  it("Befund-Pin: AUCH mit DOF komplett AUS failt das Gate (Root-Cause falsifiziert)", () => {
    // Diagnostik-Lauf dof-aus.json: der Rand-Defizit ist nicht (nur) DOF-
    // verursacht — post.ts kann das Gate nicht erfüllen (Lane-Doku K2).
    expect(randKontrastGate(0.1278, 0.1649, 10, 6).pass).toBe(false);
    expect(randKontrastGate(0.1267, 0.1615, 12, 10).pass).toBe(false);
  });

  it("positiv: Option 3 verbessert rand dSep an allen 3 Ständen (aus den Beleg-JSONs)", () => {
    // Belegt anhand der Probe-JSONs (Belegpfad im Header); ohne Evidenz-Verzeichnis
    // (z. B. frischer Clone/CI) skippt der Pin — die Messung lebt in der Lane-Doku.
    const ev = fileURLToPath(new URL("../../../games/.evidence/m11-render3d-post-dof-rand-kontur/", import.meta.url));
    if (!existsSync(ev)) return; // Belege liegen außerhalb des Repos
    const vor = JSON.parse(readFileSync(ev + "vorher.json", "utf8"));
    const nach = JSON.parse(readFileSync(ev + "nachher.json", "utf8"));
    const dsep = (r: { stands: { stand: string; rand: { dSep: { mean: number } } | null }[] }, s: string) =>
      r.stands.find((x) => x.stand === s)!.rand!.dSep.mean;
    for (const stand of ["brunnenrand", "statue", "treppe"]) {
      expect(dsep(nach, stand)).toBeGreaterThanOrEqual(dsep(vor, stand));
    }
  });
});

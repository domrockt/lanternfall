/**
 * tests/render3d-tuerkis-akzente.test.ts — Lane m11-render3d-tuerkis-irrlichter.
 *
 * Pins auf die türkis-Leuchtakzente (Irrlichter) in src/render3d/details.ts:
 *
 *  - K2 Irrlichter: 30–60 Instanzen (countsByKind["wisp"]), deterministische
 *    Platzierung aus dem Welt-Seed (gleicher Seed ⇒ bitgleiche Positionen),
 *    Cluster auf Wasserzellen (≥ 65 % — stärker gebündelt als die an Schilf
 *    gekoppelten Glühwürmchen), additive Ebene (AdditiveBlending, depthWrite
 *    false), Nacht-Tor vNight im Source gepinnt (SSOT daynight.ts).
 *  - Farbton-Familie (K1-Pin): wispTint liegt in der gepinnten ZIELBILD-Familie
 *    Hue 165–200° (Mess-Definition türkis: sat ≥ 0.25, val ≥ 50).
 *  - Bildflächen-Korridor (3–12 % türkis) ist ein RENDER-Beleg und wird NICHT
 *    hier, sondern über scripts/m11-tuerkis-akzente-probe.mjs gemessen
 *    (Vorher/Nachher-JSON nach ~/games/.evidence/m11-render3d-tuerkis-irrlichter/).
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * ambient-life-Test.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CELL_WATER, CHUNK_SIZE } from "../src/worldgen/terrain";
import { FIELD } from "../src/render3d/worldfield";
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

/** Spiegel von worldfield chunkAt: Zellklasse an Welt-Position (deterministisch). */
function cellAt(x: number, y: number): number {
  const chunks = FIELD.length; // 3×3 → 9
  const side = Math.round(Math.sqrt(chunks)); // FIELD_CHUNKS
  const cx = Math.min(side - 1, Math.max(0, Math.floor(x / CHUNK_SIZE)));
  const cy = Math.min(side - 1, Math.max(0, Math.floor(y / CHUNK_SIZE)));
  const c = FIELD.find((f) => f.cx === cx && f.cy === cy);
  if (!c) return -1;
  const lx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(x - cx * CHUNK_SIZE)));
  const ly = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(y - cy * CHUNK_SIZE)));
  return c.mask[ly * CHUNK_SIZE + lx];
}

/** HSV-Hue in Grad (gepinnte türkis-Definition braucht 165–200°). */
function hueDeg(rgb: [number, number, number]): number {
  const [r, g, b] = rgb;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d === 0) return 0;
  if (mx === r) return (((g - b) / d) * 60 + 360) % 360;
  if (mx === g) return ((b - r) / d) * 60 + 120;
  return ((r - g) / d) * 60 + 240;
}

describe("tuerkis K2: Irrlichter (additive türkise Leuchtpunkte)", () => {
  it("150 Instanzen im DetailLayer (countsByKind['wisp'], Dichte-Korridor tuerkis-dichte K2)", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const n = layer.countsByKind["wisp"] ?? 0;
    // Angepasst in Lane m11-render3d-tuerkis-dichte (#20816, Abnahme gate-FAIL
    // corridor-3-12 des Vorgänger-Merges 6047347f): 60 Instanzen erreichten nur
    // 0,71 % bzw. 1,56 % türkis-Bildfläche (Zielband 3–12 %) — Dichte auf 150
    // angehoben (Band 100–200, strukturell: Wasser-Pool allein liefert 105).
    expect(n).toBeGreaterThanOrEqual(100);
    expect(n).toBeLessThanOrEqual(200);
  });

  it("Determinismus: makeWisps() liefert bei gleichem Welt-Seed bitgleiche Positionen", async () => {
    const { makeWisps } = await import("../src/render3d/details");
    const a = makeWisps();
    const b = makeWisps();
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].x).toBe(b[i].x);
      expect(a[i].y).toBe(b[i].y);
      expect(a[i].scale).toBe(b[i].scale);
    }
  });

  it("Cluster am Teich: ≥ 65 % der Irrlichter sitzen auf Wasserzellen", async () => {
    const { makeWisps } = await import("../src/render3d/details");
    const wisps = makeWisps();
    expect(wisps.length).toBeGreaterThanOrEqual(30);
    let onWater = 0;
    for (const w of wisps) {
      if (cellAt(w.x, w.y) === CELL_WATER) onWater++;
    }
    expect(onWater / wisps.length).toBeGreaterThanOrEqual(0.65);
  });

  it("Irrlichter-Ebene ist additiv, ohne Tiefen-Schreiben, eigener WISP-Shader", async () => {
    const { DetailLayer, WISP_VERT, WISP_FRAG } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const meshes = layer.group.children as unknown as THREE.Mesh[];
    const additive = meshes.filter(
      (m) => (m.material as THREE.ShaderMaterial).blending === THREE.AdditiveBlending,
    );
    // Glühwürmchen + Irrlichter = zwei additive Ebenen
    expect(additive.length).toBe(2);
    const wispMesh = additive.find(
      (m) => (m.material as THREE.ShaderMaterial).vertexShader === WISP_VERT,
    );
    expect(wispMesh).toBeDefined();
    const mat = (wispMesh as THREE.Mesh).material as THREE.ShaderMaterial;
    expect(mat.depthWrite).toBe(false);
    expect(mat.fragmentShader).toBe(WISP_FRAG);
  });

  it("Nacht-Tor gepinnt: vNight = 1 − smoothstep(DAWN_START, ROUND, t) — Nacht 1, Dawn 0", async () => {
    const { WISP_VERT, wispNightK } = await import("../src/render3d/details");
    expect(WISP_VERT).toContain("smoothstep(1740.0, 1800.0");
    expect(wispNightK(0)).toBe(1);
    expect(wispNightK(1740)).toBe(1); // Rampe startet bei DAWN_START_SECONDS
    expect(wispNightK(1800)).toBe(0); // Rundenende = Dawn: aus
    // monoton fallend über die Rampe
    expect(wispNightK(1770)).toBeLessThan(1);
    expect(wispNightK(1770)).toBeGreaterThan(0);
    expect(wispNightK(1780)).toBeLessThan(wispNightK(1770));
  });

  it("Puls/Drift deterministisch und ruhig: WISP_FLOOR > 0, Drift ≤ ~0.7 m horizontal", async () => {
    const { WISP_FLOOR, wispGlow, wispDrift } = await import("../src/render3d/details");
    expect(WISP_FLOOR).toBeGreaterThan(0); // atmet, verschwindet aber nie durch den Puls
    for (let i = 0; i < 200; i++) {
      const t = i * 0.37;
      const ph = i * 0.61;
      expect(wispGlow(t, ph)).toBeGreaterThanOrEqual(WISP_FLOOR - 1e-9);
      expect(wispGlow(t, ph)).toBeLessThanOrEqual(1 + 1e-9);
      const [dx, dy, dz] = wispDrift(t, ph);
      expect(Math.abs(dx)).toBeLessThanOrEqual(0.71);
      expect(Math.abs(dy)).toBeLessThanOrEqual(0.16);
      expect(Math.abs(dz)).toBeLessThanOrEqual(0.71);
    }
    // deterministisch: gleiche Eingabe ⇒ gleiche Ausgabe
    expect(wispGlow(12.3, 4.56)).toBe(wispGlow(12.3, 4.56));
    expect(wispDrift(12.3, 4.56)).toEqual(wispDrift(12.3, 4.56));
  });
});

describe("tuerkis K3: Toon-Abstufung + Größenordnung", () => {
  it("wispToonK liefert genau 3 harte Stufen {0, 0.5, 1} (kein weiches Streulicht)", async () => {
    const { wispToonK, WISP_TOON_STEPS } = await import("../src/render3d/details");
    expect(WISP_TOON_STEPS).toBeGreaterThanOrEqual(2);
    expect(WISP_TOON_STEPS).toBeLessThanOrEqual(3);
    expect(wispToonK(0)).toBe(0);
    expect(wispToonK(0.26)).toBe(0.5); // rundet auf die mittlere Stufe
    expect(wispToonK(0.74)).toBe(0.5);
    expect(wispToonK(0.76)).toBe(1);
    expect(wispToonK(1)).toBe(1);
    expect(wispToonK(-0.5)).toBe(0); // geclampt
    expect(wispToonK(2)).toBe(1);
  });

  it("WISP_FRAG quantisiert k im Source gepinnt; Kern hell + Dither nur an Kante (tuerkis-dichte K3)", async () => {
    const { WISP_FRAG } = await import("../src/render3d/details");
    expect(WISP_FRAG).toContain("floor(k * 2.0 + 0.5) / 2.0"); // round() = erst ES 3.00 (reviewer)
    // tuerkis-dichte K3 (#20817): Kern (step(WISP_CORE_ALPHA, c.a)) ist flächig
    // hell — AN-Stufe + keine Puls-Dimnung; Dither (Hash-Stipple) NUR an der
    // Übergangskante, Intensitäts-Produkt wirkt im sRGB-Raum (toLinear).
    expect(WISP_FRAG).toContain("float core = step(0.75, c.a);");
    expect(WISP_FRAG).toContain("float band = step(0.50, c.a) - core;");
    expect(WISP_FRAG).toContain("float edge = max(core, max(1.0 - band, step(dith, c.a)));");
    expect(WISP_FRAG).toContain("k = max(k, core);");
    expect(WISP_FRAG).toContain("* sqrt(c.a) * edge * mix(vGlow, 1.0, core);");
    expect(WISP_FRAG).toContain("toLinear(teal * vNight)");
    // K3 (Vorgänger): Sprite-Alpha moduliert additiv (Halo), kein 0.5-Cutoff.
    expect(WISP_FRAG).toContain("c.a < 0.02");
  });
});

describe("tuerkis K1-Pin: Farbton-Familie Hue 165–200°", () => {
  it("wispTint (AUS und AN) liegt in der gepinnten türkis-Familie", async () => {
    const { wispTint, WISP_FLOOR } = await import("../src/render3d/details");
    for (const g of [WISP_FLOOR, (WISP_FLOOR + 1) / 2, 1]) {
      const [r, gC, b] = wispTint(g);
      const mx = Math.max(r, gC, b);
      const d = mx - Math.min(r, gC, b);
      const sat = mx === 0 ? 0 : d / mx;
      const val = mx * 255;
      expect(hueDeg([r, gC, b])).toBeGreaterThanOrEqual(165);
      expect(hueDeg([r, gC, b])).toBeLessThanOrEqual(200);
      expect(sat).toBeGreaterThanOrEqual(0.25);
      expect(val).toBeGreaterThanOrEqual(50);
    }
  });
});

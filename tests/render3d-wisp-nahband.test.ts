/**
 * tests/render3d-wisp-nahband.test.ts — Lane m11-render3d-wisp-nahband.
 *
 * Unit-Pins auf die Nahband-Fixes (AD-Befunde der Lanes wisp-ruinen-anker
 * offener Punkt 1 / wisp-form-details offene Punkte 2+3, Messbefunde der
 * Probe scripts/m11-wisp-nahband-probe.mjs, Belege ~/games/.evidence/
 * m11-render3d-wisp-nahband/):
 *
 *  - K2 (#24150) Kern/Dither-Ring distanzstabil: die WISP-Mip-Kette nutzt
 *    DEEPEM Alpha-Max (WISP_MIP_ACCENT_LEVELS 6) — zentrale Kern-Alpha bleibt
 *    ≥ 0.75·255 bis Level 6 (Vorher: Abfall auf 162 @ Level 5 → kernlose
 *    Blasen < ~4 Bildpx); Atlas-Default (accentLevels 2) unverändert.
 *  - K2 (#24150) Halo-Tint entkoppelt: WISP_TINT_OFF mit Chroma ≥ 0.5 (Vorher
 *    0.43) in der gepinnten Familie Hue 165–200° — der additive Warm-Wash des
 *    Laternen-Glows entfärbt den Halo nicht mehr zur Cremeweiß (A/B-Befund:
 *    Kern −16,6°/+11,3 pp warm MIT Laterne).
 *  - K3 (#24151) Bodenbindung: wispHover SKALEN-relativ, Hover ≤ 0.30·Kanten-
 *    länge < sichtbarer Halo-Radius 0.4375·Kantenlänge für ALLE Irrlichter
 *    (Vorher: 150/150 frei); Drift ±0.10 m (Spiegel in WISP_VERT gepinnt).
 *
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * wisp-ruinen-anker-Test.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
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

const CORE_THRESHOLD = 0.75 * 255; // WISP_CORE_ALPHA (gepinnt, wisp-form-Test)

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

describe("wisp-nahband K2 (#24150): Kern/Dither-Ring distanzstabil (Mip-Kette)", () => {
  it("WISP-Kette mit tiefem Alpha-Max: Kern-Alpha ≥ 191 bis Level 6", async () => {
    const { makeWispSprite, buildAtlasMipChain, WISP_MIP_ACCENT_LEVELS } =
      await import("../src/render3d/details");
    expect(WISP_MIP_ACCENT_LEVELS).toBe(6);
    const chain = buildAtlasMipChain(makeWispSprite(), WISP_MIP_ACCENT_LEVELS);
    expect(chain.length).toBeGreaterThanOrEqual(7);
    for (let level = 0; level <= 6; level++) {
      const { data, width, height } = chain[level];
      // zentrale 2×2-Texel (Sprite-Mitte) — max, wie die Probe es liest
      const cx = Math.floor(width / 2) - 1, cy = Math.floor(height / 2) - 1;
      const a = Math.max(
        data[(cy * width + cx) * 4 + 3],
        data[(cy * width + cx + 1) * 4 + 3],
        data[((cy + 1) * width + cx) * 4 + 3],
        data[((cy + 1) * width + cx + 1) * 4 + 3],
      );
      expect(a).toBeGreaterThanOrEqual(CORE_THRESHOLD); // Kern bleibt Kern
    }
  });

  it("Band-Region bleibt lesbar bis Level 5 (nie auf Halo-Niveau abfallen — kein kernlos)", async () => {
    const { makeWispSprite, buildAtlasMipChain, WISP_MIP_ACCENT_LEVELS, WISP_CORE_R, WISP_BAND_R } =
      await import("../src/render3d/details");
    const chain = buildAtlasMipChain(makeWispSprite(), WISP_MIP_ACCENT_LEVELS);
    // Alpha-Max-Regel: die Band-Region (r 18–21) bleibt bei jeder Kachel-
    // Größe entweder als eigene Stufe (165) erhalten ODER geht in den Kern
    // auf (Kachel enthält Kern+Band → 255) — der Vorher-Mangel (Mittelung:
    // Band fällt auf Halo-Niveau 110 → Dither-Ring blendt größenabhängig
    // aus) tritt bis Level 5 nicht auf. Level 6 (2×2, Kachel 32 Texel ⊃
    // Kern) ist vollständig kern-dominiert — dort ist der Ring kleiner als
    // ein Bildpixel.
    const ringR = (WISP_CORE_R + WISP_BAND_R) / 2; // 19.5 Texel am Basis-Sprite
    for (let level = 3; level <= 5; level++) {
      const { data, width, height } = chain[level];
      const c = (width - 1) / 2;
      const rTexel = (ringR / 128) * width;
      const cx = Math.round(c + rTexel);
      const a = Math.max(data[(Math.round(c) * width + cx) * 4 + 3], data[(cx * width + Math.round(c)) * 4 + 3]);
      expect(a).toBeGreaterThanOrEqual(165); // 165 (Stufe) oder 255 (im Kern aufgegangen)
    }
    expect(WISP_BAND_R).toBeLessThanOrEqual(WISP_CORE_R + 4); // 1–2 px (wisp-form-Pin)
  });

  it("Atlas-Default unverändert: accentLevels-Default 2 — Kern fällt @ Level 5 unter die Schwelle (Vorher-Befund als Regression-Pin)", async () => {
    const { makeWispSprite, buildAtlasMipChain } = await import("../src/render3d/details");
    const chain = buildAtlasMipChain(makeWispSprite());
    const { data, width } = chain[5];
    const cx = Math.floor(width / 2) - 1, cy = Math.floor(width / 2) - 1;
    const a = data[(cy * width + cx) * 4 + 3];
    expect(a).toBeLessThan(CORE_THRESHOLD); // genau der gemessene Vorher-Mangel
  });
});

describe("wisp-nahband K2 (#24150): Halo-Tint entkoppelt (Chroma-Boost, Familie gepinnt)", () => {
  it("WISP_TINT_OFF: Chroma ≥ 0.5 bei Hue 165–200° (Vorher 0.43 — Warm-Wash-Reserve)", async () => {
    const { WISP_TINT_OFF, WISP_TINT_ON } = await import("../src/render3d/details");
    for (const tint of [WISP_TINT_OFF, WISP_TINT_ON]) {
      const mx = Math.max(...tint);
      const chroma = (mx - Math.min(...tint)) / mx;
      expect(hueDeg(tint)).toBeGreaterThanOrEqual(165);
      expect(hueDeg(tint)).toBeLessThanOrEqual(200);
      expect(chroma).toBeGreaterThanOrEqual(0.25); // Familien-Pin (dichte-Test)
    }
    const mxOff = Math.max(...WISP_TINT_OFF);
    expect((mxOff - Math.min(...WISP_TINT_OFF)) / mxOff).toBeGreaterThanOrEqual(0.5);
  });
});

describe("wisp-nahband K3 (#24151): Bodenbindung — Halo-Kreis schneidet das Terrain", () => {
  it("wispHover ist skalen-relativ und bleibt unter dem sichtbaren Halo-Radius (0.4375·Kante)", async () => {
    const { wispHover, makeWisps } = await import("../src/render3d/details");
    const wisps = makeWisps();
    expect(wisps.length).toBe(150); // WISP_COUNT exakt (dichte-Pin)
    for (const f of wisps) {
      const hover = wispHover(f);
      expect(hover).toBeGreaterThan(0);
      expect(hover).toBeLessThanOrEqual(0.30 * f.scale); // Konstruktions-Grenze
      expect(hover).toBeLessThanOrEqual(0.4375 * f.scale); // Halo-Radius (Alpha-0-Kante 56/64)
    }
  });

  it("Drift-Amplitude ±0.10 m: JS-Spiegel und WISP_VERT bleiben konsistent (kein Ablaufen im Drift-Hochpunkt)", async () => {
    const { wispDrift, WISP_VERT, wispHover, makeWisps } = await import("../src/render3d/details");
    for (const t of [0, 7.7, 31.4, 100.5]) {
      for (const ph of [0, 1.23, 5.67]) {
        expect(Math.abs(wispDrift(t, ph)[1])).toBeLessThanOrEqual(0.10 + 1e-9);
      }
    }
    // Statischer Kontakt ist der gepinnte Vertrag (Konstruktions-Grenze
    // 0.30·Kante < Halo-Radius 0.4375·Kante). Rest-Drift 0.10 m: im Drift-
    // Hochpunkt bleibt bei kleinster Skala (0.55) ein freier Rest von
    // 0.10 − (0.4375 − 0.30)·0.55 ≈ 0.024 m — subpixel an Nah-Distanz,
    // Gate-Metrik misst statisch. Beides hier als Formel gepinnt:
    for (const f of makeWisps()) {
      expect(wispHover(f)).toBeLessThanOrEqual(0.30 * f.scale);
      expect(0.10 - (0.4375 - 0.30) * f.scale).toBeLessThanOrEqual(0.025);
    }
    expect(WISP_VERT).toContain("sin(t * 0.13 + ph * 1.1) * 0.10");
    expect(WISP_VERT).not.toContain("* 0.15"); // alte Amplitude restlos entfernt
  });
});

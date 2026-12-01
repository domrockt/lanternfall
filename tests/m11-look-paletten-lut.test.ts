/**
 * tests/m11-look-paletten-lut.test.ts — Vertrag der Paletten-LUT
 * (Lane m11-look-paletten-lut, Hebel 3).
 *
 * Geprüft wird der Vertrag, nicht das Ist-Verhalten:
 *  - LUT-Bau ist deterministisch und jede Ausgabefarbe ist eine PALETTENFARBE;
 *  - mit gesperrtem Blut-Band (margin 0) kommt KEINE Blut-Farbe (23–27) heraus;
 *  - Rot-Ausnahme: crimson/hotRed bleiben auf dem Blut-Band, der warme
 *    Laternen-Pool und die rotbraune Boden-/Prop-Albedo nicht (Margin-Regel);
 *  - `?lut=0` schaltet den Schritt ab;
 *  - der Composite-Shader enthält Dither + LUT als LETZTEN Schritt (nach der
 *    Körnung, vor der Ausgabe).
 *
 * Analyse-Modus (Werte für BLOOD_MARGIN, EINMAL gemessen — kein Hand-Tuning):
 *   PAL_ANALYZE=1 npx vitest run tests/m11-look-paletten-lut.test.ts
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { COMPOSITE_FRAG } from "../src/render3d/post";
import {
  BLOOD_BAND,
  BLOOD_MARGIN,
  CHROMA_WEIGHT,
  LUT_DITHER,
  LUT_HEIGHT,
  LUT_WIDTH,
  buildPaletteLutData,
  createPaletteLutTexture,
  nearestPalette,
  resolveLutEnabled,
} from "../src/render3d/paletteLut";

const PAL_SET = new Set<number>(PAL as readonly number[]);

function isPalette(rgb: number): boolean {
  return PAL_SET.has(rgb);
}

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** sRGB-Hex → PAL-Index über die LUT-Zelle (dieselbe Quantisierung wie der Shader). */
function lutIndex(hex: string, margin = BLOOD_MARGIN): number {
  const [r, g, b] = hexToRgb(hex);
  const data = buildPaletteLutData(margin);
  const ri = Math.floor((r / 255) * 31 + 0.5);
  const gi = Math.floor((g / 255) * 31 + 0.5);
  const bi = Math.floor((b / 255) * 31 + 0.5);
  const o = (gi * LUT_WIDTH + bi * 32 + ri) * 4;
  return (PAL as readonly number[]).indexOf((data[o] << 16) | (data[o + 1] << 8) | data[o + 2]);
}

describe("paletteLut — Bau und Vertrag", () => {
  it("Konstanten entsprechen dem Vorbild (Chroma 2.2, Dither 0.03, 32³ → 1024×32)", () => {
    expect(CHROMA_WEIGHT).toBe(2.2);
    expect(LUT_DITHER).toBe(0.03);
    expect(LUT_WIDTH).toBe(1024);
    expect(LUT_HEIGHT).toBe(32);
  });

  it("LUT ist deterministisch (zwei Bauten bytegleich)", () => {
    const a = buildPaletteLutData();
    const b = buildPaletteLutData();
    expect(a.length).toBe(1024 * 32 * 4);
    expect(a.length).toBe(b.length);
    let diff = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
    expect(diff).toBe(0);
  });

  it("jede LUT-Farbe ist eine Palettenfarbe (kein Zwischenton)", () => {
    const data = buildPaletteLutData();
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i + 3]).toBe(255);
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      expect(isPalette(rgb), `keine Palettenfarbe: #${rgb.toString(16).padStart(6, "0")}`).toBe(true);
      seen.add(rgb);
    }
    // Die LUT muss den Palettenraum wirklich nutzen (kein Kollaps auf wenige Töne).
    expect(seen.size).toBeGreaterThanOrEqual(24);
  });

  it("mit gesperrtem Blut-Band (margin 0) kommt KEINE Blut-Farbe in die Welt-LUT", () => {
    const data = buildPaletteLutData(0);
    const bloodHex = new Set<number>(BLOOD_BAND.map((i) => PAL[i]));
    for (let i = 0; i < data.length; i += 4) {
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      expect(bloodHex.has(rgb), `Blut in der Welt-LUT: #${rgb.toString(16)}`).toBe(false);
    }
  });

  it("Rot-Ausnahme: crimson/hotRed bleiben rot, Laternen-Pool und Boden nicht", () => {
    // Blut-Band-Indizes 23–27; crimson = 25, hotRed = 26.
    expect(BLOOD_BAND.includes(lutIndex("#b8303f"))).toBe(true); // crimson exakt
    expect(BLOOD_BAND.includes(lutIndex("#e4574d"))).toBe(true); // hotRed exakt
    // Warmes Licht und rotbraune Boden-/Prop-Albedo dürfen NICHT auf Blut kippen
    // (Vorbild-Antipattern „roter Teppich", lookdev.js:40).
    expect(BLOOD_BAND.includes(lutIndex("#a9650f"))).toBe(false); // Laternen-Pool-Kern (gemessen)
    expect(BLOOD_BAND.includes(lutIndex("#74562a"))).toBe(false); // rotbraune Prop-Fläche (gemessen)
    expect(BLOOD_BAND.includes(lutIndex("#38382c"))).toBe(false); // Boden-Masse (gemessen)
    expect(BLOOD_BAND.includes(lutIndex("#ffb84d"))).toBe(false); // amber
  });

  it("nearestPalette liefert Distanzen und die Margin-Entscheidung nachvollziehbar", () => {
    const crimson = nearestPalette(0xb8 / 255, 0x30 / 255, 0x3f / 255);
    expect(crimson.blood).toBe(true);
    expect(crimson.dBlood).toBeLessThan(crimson.dWorld);
    const amber = nearestPalette(0xff / 255, 0xb8 / 255, 0x4d / 255);
    expect(amber.blood).toBe(false);
    expect(amber.dWorld).toBeLessThan(amber.dBlood);
  });

  it("Textur: 1024×32 RGBA, Nearest, keine Mipmaps", () => {
    const tex = createPaletteLutTexture();
    expect(tex.image.width).toBe(1024);
    expect(tex.image.height).toBe(32);
    expect(tex.magFilter).toBe(1003); // THREE.NearestFilter
    expect(tex.minFilter).toBe(1003);
    expect(tex.generateMipmaps).toBe(false);
  });

  it("?lut=0 schaltet den Schritt ab, Default ist an", () => {
    expect(resolveLutEnabled("")).toBe(true);
    expect(resolveLutEnabled("?lut=1")).toBe(true);
    expect(resolveLutEnabled("?lut=0")).toBe(false);
    expect(resolveLutEnabled("?r=three&lut=0&sim=bind")).toBe(false);
  });
});

describe("Composite-Shader — LUT ist der LETZTE Schritt", () => {
  it("enthält Bayer-4×4-Dither und den LUT-Lookup", () => {
    expect(COMPOSITE_FRAG).toContain("bayer4");
    expect(COMPOSITE_FRAG).toContain("tLut");
    expect(COMPOSITE_FRAG).toContain("uLutOn");
  });

  it("LUT-Block steht NACH der Körnung und VOR der Ausgabe", () => {
    const grain = COMPOSITE_FRAG.indexOf("color += g * (1.0 - luma)");
    const lut = COMPOSITE_FRAG.indexOf("uLutOn > 0.5");
    const out = COMPOSITE_FRAG.indexOf("gl_FragColor");
    expect(grain).toBeGreaterThan(0);
    expect(lut).toBeGreaterThan(grain);
    expect(out).toBeGreaterThan(lut);
  });
});

/**
 * Analyse (EINMAL, Ergebnis in BLOOD_MARGIN eingetragen): Abbildung
 * repräsentativer Bildfarben für mehrere Margin-Werte. Quelle der Farben:
 * Vorher-Shot ~/games/.evidence/m11-look-paletten-lut/before-samples.json.
 */
// Ohne @types/node im Projekt: minimale Deklaration nur für den Analyse-Schalter.
declare const process: { env: Record<string, string | undefined> };
const ANALYZE = process.env.PAL_ANALYZE === "1";

describe.skipIf(!ANALYZE)("Analyse: Margin-Tabelle", () => {
  it("druckt die Abbildung der gemessenen Bildfarben je Margin", () => {
    expect(ANALYZE).toBe(true);
    // Farben EINMAL aus dem Vorher-Shot ~/.evidence/m11-look-paletten-lut/
    // before-90211-seed90211-world.png gezogen (inkl. der häufigsten Töne).
    const samples: { hex: string; src: string; pct: number | null }[] = [
      { hex: "#38382c", src: "boden-top", pct: 1.44 },
      { hex: "#3b352f", src: "boden-top2", pct: 1.36 },
      { hex: "#31312b", src: "boden-fern", pct: null },
      { hex: "#644f2d", src: "poolKern", pct: null },
      { hex: "#a9650f", src: "poolMitte", pct: null },
      { hex: "#74562a", src: "propRot", pct: null },
      { hex: "#34582d", src: "moos", pct: null },
      { hex: "#478578", src: "tuerkisPilz", pct: null },
      { hex: "#b8303f", src: "crimson", pct: null },
      { hex: "#e4574d", src: "hotRed", pct: null },
      { hex: "#8a2836", src: "crimson-mix", pct: null },
      { hex: "#ffb84d", src: "amber", pct: null },
    ];
    const margins = [0, 0.5, 0.6, 0.7, 1.0];
    const rows: string[] = [];
    for (const s of samples) {
      const cells = margins.map((m) => {
        const i = lutIndex(s.hex, m);
        return `${i}${BLOOD_BAND.includes(i) ? "*" : " "}`;
      });
      rows.push(`${s.hex} ${String(s.src).padEnd(12)} ${s.pct ?? ""}%\t${cells.join(" ")}`);
    }
    // eslint-disable-next-line no-console
    console.log(`Margin:      ${margins.map((m) => String(m).padEnd(3)).join(" ")}\n${rows.join("\n")}`);
    expect(rows.length).toBeGreaterThan(0);
  });
});

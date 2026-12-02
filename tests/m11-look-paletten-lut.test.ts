/**
 * tests/m11-look-paletten-lut.test.ts — Vertrag der Paletten-LUT
 * (Lane m11-look-paletten-lut, Hebel 3).
 *
 * Geprüft wird der Vertrag, nicht das Ist-Verhalten:
 *  - LUT-Bau ist deterministisch und jede Ausgabefarbe ist eine PALETTENFARBE;
 *  - mit gesperrtem Blut-Band (allowBlood = false) kommt KEINE Blut-Farbe
 *    (23–27) heraus (Welt-LUT);
 *  - Rot-Ausnahme: die ECHTEN roten Gegner-/Gefahrfarben bleiben auf dem
 *    Blut-Band — inklusive der gemessenen Bat-Albedo `#9c3e49`, die mit der
 *    alten Margin-Regel auf emberOrange kippte (AD R1). Warme Glut, Pool und
 *    Moos bleiben auf der Welt-Seite (Hue-Band, siehe BLOOD_HUE_*);
 *  - `?lut=0` schaltet den Schritt ab;
 *  - der Composite-Shader enthält Dither + LUT als LETZTEN Schritt (nach der
 *    Körnung, vor der Ausgabe) und dithert mit 0,01 (AD-Befund: 0,03 zeigte
 *    das 4×4-Gitter auf der Fläche).
 *
 * Analyse-Modus (Werte für das Hue-Band, gemessen):
 *   PAL_ANALYZE=1 npx vitest run tests/m11-look-paletten-lut.test.ts
 */
import { describe, expect, it } from "vitest";
import { PAL } from "../src/palette";
import { COMPOSITE_FRAG } from "../src/render3d/post";
import {
  BLOOD_BAND,
  BLOOD_CHROMA_MIN,
  BLOOD_HUE_MAX,
  BLOOD_HUE_MIN,
  CHROMA_WEIGHT,
  LUT_DITHER,
  LUT_HEIGHT,
  LUT_WIDTH,
  buildPaletteLutData,
  createPaletteLutTexture,
  isBloodHue,
  nearestPalette,
  oklabChromaLch,
  resolveLutEnabled,
} from "../src/render3d/paletteLut";

const PAL_SET = new Set<number>(PAL as readonly number[]);

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** sRGB-Hex → PAL-Index über die LUT-Zelle (dieselbe Quantisierung wie der Shader). */
function lutIndex(hex: string, allowBlood = true): number {
  const [r, g, b] = hexToRgb(hex);
  const data = buildPaletteLutData(allowBlood);
  const ri = Math.floor((r / 255) * 31 + 0.5);
  const gi = Math.floor((g / 255) * 31 + 0.5);
  const bi = Math.floor((b / 255) * 31 + 0.5);
  const o = (gi * LUT_WIDTH + bi * 32 + ri) * 4;
  return (PAL as readonly number[]).indexOf((data[o] << 16) | (data[o + 1] << 8) | data[o + 2]);
}

describe("paletteLut — Bau und Vertrag", () => {
  it("Konstanten entsprechen dem Vorbild (Chroma 2.2, Dither 0.01 nach AD-Befund, 32³ → 1024×32)", () => {
    expect(CHROMA_WEIGHT).toBe(2.2);
    expect(LUT_DITHER).toBe(0.01);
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
      expect(PAL_SET.has(rgb), `keine Palettenfarbe: #${rgb.toString(16).padStart(6, "0")}`).toBe(true);
      seen.add(rgb);
    }
    // Die LUT muss den Palettenraum wirklich nutzen (kein Kollaps auf wenige Töne).
    expect(seen.size).toBeGreaterThanOrEqual(24);
  });

  it("Welt-LUT (allowBlood = false): KEINE Blut-Farbe 23–27", () => {
    const data = buildPaletteLutData(false);
    const bloodHex = new Set<number>(BLOOD_BAND.map((i) => PAL[i]));
    for (let i = 0; i < data.length; i += 4) {
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      expect(bloodHex.has(rgb), `Blut in der Welt-LUT: #${rgb.toString(16)}`).toBe(false);
    }
  });

  it("Rot-Ausnahme: echte Gegner-/Gefahrfarben bleiben rot (inkl. Bat-Albedo)", () => {
    // Blut-Band-Indizes 23–27; crimson = 25, hotRed = 26, bloodNight = 23.
    expect(BLOOD_BAND.includes(lutIndex("#b8303f"))).toBe(true); // crimson
    expect(BLOOD_BAND.includes(lutIndex("#e4574d"))).toBe(true); // hotRed
    expect(BLOOD_BAND.includes(lutIndex("#3d1220"))).toBe(true); // bloodNight
    // Gemessene Bat-Albedo aus public/v2/enemies/bat/atlas.png (156,62,73)
    // — mit der alten Margin-Regel kippte sie auf PAL 17 (emberOrange), AD R1.
    expect(BLOOD_BAND.includes(lutIndex("#9c3e49"))).toBe(true);
    // Dieselbe Albedo abgedunkelt (Licht) bleibt ebenfalls rot, nicht grün.
    expect(BLOOD_BAND.includes(lutIndex("#6d2b33"))).toBe(true);
    // Gefahr-Warnton (Mischung crimson über Nachtboden).
    expect(BLOOD_BAND.includes(lutIndex("#7a1f2e"))).toBe(true);
    // Heißes Rot bleibt rot, obwohl der Rotkeil bei 31° endet (h = 27,3°).
    expect(BLOOD_BAND.includes(lutIndex("#e4574d"))).toBe(true);
    // Rost-/Glut-Albedo (gemessene Quelle des AD-R2-Lecks) ist KEIN Blut.
    expect(BLOOD_BAND.includes(lutIndex("#511709"))).toBe(false);
    expect(BLOOD_BAND.includes(lutIndex("#5f3c38"))).toBe(false);
  });

  it("Warm/Moos bleibt Welt: Glut, Pool, Prop-Albedo, Boden, Türkis", () => {
    // emberDark / emberBrown / emberOrange / flame / amber (Hue 38,6–74,2°)
    for (const hex of ["#4d2214", "#7a331a", "#a84a21", "#cf6b26", "#ffb84d", "#a9650f", "#74562a"]) {
      expect(BLOOD_BAND.includes(lutIndex(hex)), `${hex} darf nicht auf Blut kippen`).toBe(false);
    }
    // Boden-Masse (Hue 107°), Moos und Pilz-Türkis
    for (const hex of ["#38382c", "#34582d", "#16261e", "#478578"]) {
      expect(BLOOD_BAND.includes(lutIndex(hex)), `${hex} darf nicht auf Blut kippen`).toBe(false);
    }
  });

  it("Hue-Regel: Grenze liegt zwischen Gegner-Rot (≤36°) und Glut (>36°)", () => {
    // Gemessene Hue-Werte (Lane-Doku K2): hotRed 27,3° / Rost rgb(81,23,9) 34,7°.
    expect(BLOOD_HUE_MAX).toBe(31);
    expect(BLOOD_HUE_MIN).toBe(335);
    expect(BLOOD_CHROMA_MIN).toBe(0.06);
    expect(isBloodHue(0xe4 / 255, 0x57 / 255, 0x4d / 255)).toBe(true); // hotRed 27,3°
    expect(isBloodHue(81 / 255, 23 / 255, 9 / 255)).toBe(false); // Rost-Albedo 34,7° (AD-R2-Leck)
    expect(isBloodHue(0x4d / 255, 0x22 / 255, 0x14 / 255)).toBe(false); // emberDark 38,6°
    // Entsättigtes Rostbraun (C 0,050, gemessener AD-R2-Leckrest) ist kein Rot.
    expect(isBloodHue(95 / 255, 60 / 255, 56 / 255)).toBe(false);
    // fleshWarm (35,8°) ist jetzt bewusst Welt: der Rotkeil endet bei 31°.
    expect(isBloodHue(0xff / 255, 0x8a / 255, 0x6b / 255)).toBe(false);
    // Neutralgrau hat keinen stabilen Hue → nie Rot.
    expect(isBloodHue(0.3, 0.3, 0.3)).toBe(false);
    // Bat-Albedo liegt klar im Rotkeil (Hue 15,9°, Chroma 0,126).
    const bat = oklabChromaLch(0x9c / 255, 0x3e / 255, 0x49 / 255);
    expect(bat.chroma).toBeGreaterThan(BLOOD_CHROMA_MIN);
    expect(bat.hue).toBeLessThan(BLOOD_HUE_MAX);
  });

  it("nearestPalette: Rot-Entscheidung und Abstände nachvollziehbar", () => {
    const crimson = nearestPalette(0xb8 / 255, 0x30 / 255, 0x3f / 255);
    expect(crimson.blood).toBe(true);
    expect(BLOOD_BAND.includes(crimson.index)).toBe(true);
    const amber = nearestPalette(0xff / 255, 0xb8 / 255, 0x4d / 255);
    expect(amber.blood).toBe(false);
    // allowBlood = false sperrt auch echte Rottöne (Welt-LUT).
    const crimsonWorld = nearestPalette(0xb8 / 255, 0x30 / 255, 0x3f / 255, false);
    expect(crimsonWorld.blood).toBe(false);
    expect(BLOOD_BAND.includes(crimsonWorld.index)).toBe(false);
  });

  it("Textur: 1024×32 RGBA, Nearest, keine Mipmaps", () => {
    const tex = createPaletteLutTexture();
    expect(tex.image.width).toBe(1024);
    expect(tex.image.height).toBe(32);
    expect(tex.magFilter).toBe(1003); // THREE.NearestFilter
    expect(tex.minFilter).toBe(1003);
    expect(tex.generateMipmaps).toBe(false);
  });

  // Vertragswechsel 2026-12-02 (Lane m11-look-lut-default-aus, Board #34807):
  // Default ist AUS (?lut=1 = Opt-in). Grund: Merge-Bedingung der Lane
  // m11-look-paletten-lut („Default ?lut=0") wurde beim Fast-Path-Merge nicht
  // ausgeführt, AD-Urteil 2,0/2,5 (docs/lanes/m11-look-paletten-lut.md).
  it("?lut=1 ist Opt-in, Default ist AUS", () => {
    expect(resolveLutEnabled("")).toBe(false);
    expect(resolveLutEnabled("?lut=1")).toBe(true);
    expect(resolveLutEnabled("?lut=0")).toBe(false);
    expect(resolveLutEnabled("?r=three&lut=1&sim=bind")).toBe(true);
    expect(resolveLutEnabled("?r=three&lut=0&sim=bind")).toBe(false);
  });
});

describe("Composite-Shader — LUT ist der LETZTE Schritt", () => {
  it("enthält Bayer-4×4-Dither und den LUT-Lookup mit Stärke 0.01", () => {
    expect(COMPOSITE_FRAG).toContain("bayer4");
    expect(COMPOSITE_FRAG).toContain("tLut");
    expect(COMPOSITE_FRAG).toContain("uLutOn");
    expect(COMPOSITE_FRAG).toContain("0.01");
    expect(COMPOSITE_FRAG).not.toContain("0.03");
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
 * Analyse (EINMAL, Ergebnis in BLOOD_HUE_* eingetragen): Hue/Chroma der in der
 * Szene gemessenen Farben und ihre LUT-Zuordnung.
 */
// Ohne @types/node im Projekt: minimale Deklaration nur für den Analyse-Schalter.
declare const process: { env: Record<string, string | undefined> };
const ANALYZE = process.env.PAL_ANALYZE === "1";

describe.skipIf(!ANALYZE)("Analyse: Hue-Tabelle", () => {
  it("druckt Hue/Chroma und LUT-Index der gemessenen Bild-/Sheet-Farben", () => {
    expect(ANALYZE).toBe(true);
    const samples: { hex: string; src: string }[] = [
      { hex: "#9c3e49", src: "bat-albedo" },
      { hex: "#6d2b33", src: "bat-70%" },
      { hex: "#b8303f", src: "crimson" },
      { hex: "#e4574d", src: "hotRed" },
      { hex: "#3d1220", src: "bloodNight" },
      { hex: "#ff8a6b", src: "fleshWarm" },
      { hex: "#4d2214", src: "emberDark" },
      { hex: "#7a331a", src: "emberBrown" },
      { hex: "#a84a21", src: "emberOrange" },
      { hex: "#cf6b26", src: "flame" },
      { hex: "#ffb84d", src: "amber" },
      { hex: "#a9650f", src: "poolMitte" },
      { hex: "#74562a", src: "propRot" },
      { hex: "#38382c", src: "boden" },
      { hex: "#478578", src: "tuerkis" },
    ];
    const rows = samples.map((s) => {
      const [r, g, b] = hexToRgb(s.hex);
      const { chroma, hue } = oklabChromaLch(r / 255, g / 255, b / 255);
      const i = lutIndex(s.hex);
      return `${s.hex} ${s.src.padEnd(12)} L/C/h ${hue.toFixed(1).padStart(5)}° C ${chroma.toFixed(3)} -> PAL ${String(i).padStart(2)}${BLOOD_BAND.includes(i) ? "*" : " "}`;
    });
    // eslint-disable-next-line no-console
    console.log(rows.join("\n"));
    expect(rows.length).toBeGreaterThan(0);
  });
});

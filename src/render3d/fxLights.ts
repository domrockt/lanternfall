/**
 * src/render3d/fxLights.ts — v2-FX-LICHT-SSOT (Lane m11-render3d-fx-licht-ssot).
 *
 * EIN Definitionsort für die drei im v2-Renderpfad (Three.js) verstreuten
 * Lichtfarben/-gains:
 *   - Pilz-Kappen-Emissive (vorher props.ts PROP_PILZ_EMISSIVE)
 *   - Wasser-Spiegelung/Halo der Pilze (vorher water.ts MUSHROOM_MIRROR_COLOR,
 *     eine ZWEITE Kopie desselben Werts)
 *   - Geröll-Lichtantwort (vorher propsGltf.ts PROP_GEROELL_LICHT =
 *     { r: 3.2, g: 3.5, b: 3.9 })
 * Die drei Aufrufer re-exportieren die Werte unter ihren bisherigen Namen —
 * numerisch unverändert (Bitgleichheits-Gate, K3 der Lane).
 *
 * ── Ableitung aus der Palette (dokumentiert, KEINE neue Farbtabelle) ─────────
 * Die 32er-Palette (`PAL`, src/palette.ts) ist eine ALBEDO-Palette: „Im
 * fertigen Bild darf NUR eine dieser 32 Farben sichtbar sein (Ausnahme:
 * Alpha-Überblendungen von Licht/Vignette …)“. `FX_LIGHT` in palette.ts deckt
 * genau das WARME Lichtband (PAL-Indizes 12–22, candleWhite … glow); ein
 * Türkis-Licht-Ton ist dort bewusst NICHT enthalten (9/10 Plätze belegt, neue
 * Töne nur per Freigabe). Der Leuchtpilz-Ton ist deshalb die dokumentierte
 * Licht-AUSNAHME der Palette-Regel (Vorgänger: textures.ts „Licht-Ausnahme“,
 * Lane m11-render3d-tuerkis-korridor K1).
 *
 * Basiston ist der hellste KÜHLE Palette-Ton, `PAL[C.mist]` (0x6b7c86, HSV
 * h≈209°, s≈0.20, v≈0.53): aus dieser Familie (Nebel-/Mond-Töne) kommt das
 * v2-Nachtlicht. Kein Palette-Ton ist türkis (nächster: mossDark, h≈142° —
 * 29° entfernt, und das ist Grün, kein Licht), deshalb wird der Basiston über
 * DREI benannte Licht-Konstanten in die emittierende Stufe gehoben:
 *
 *   Hue  := FX_LIGHT_V2_HUE_DEG  171°  — Mitte der gepinnten Türkis-Familie
 *                                        (wispTint-AN-Familie 165–200°,
 *                                        ZIELBILD-Korridor; Hue 170,9° ist
 *                                        exakt das WISP_TINT_ON-Verhältnis
 *                                        0.35 / 1.0 / 0.9)
 *   Sat  := FX_LIGHT_V2_SAT      0.65  — Sättigung der AN-Stufe (kein Neon;
 *                                        0.65 = S von WISP_TINT_ON)
 *   Val  := FX_LIGHT_V2_LEVEL    1.0   — volle Lichtstufe: eine emittierende
 *                                        Fläche ist heller als jede
 *                                        Albedo-Farbe der Palette (v=0.53 im
 *                                        Basiston) — genau das ist die
 *                                        Licht-Ausnahme
 *
 *   pilzEmissive = hsvToRgbHex(171°, 0.65, 1.0) = 0x59ffe6   ← das ist der
 *   EINZIGE Hex-Wert dieses Moduls (Doku-Pin; der Code rechnet ihn aus)
 *   mushroomMirror = pilzEmissive (dieselbe Lichtquelle, nur gespiegelt)
 *
 * Die Geröll-Antwort ist KEINE Farbe, sondern ein Material-GAIN > 1 auf den
 * Stein-Ton: die Schmiede-Albedo rendert unter dem Nacht-Ambient als
 * Schwarz-Silhouette (gemessen 35 vs. Moor-Boden 50 sRGB), ein Multiplikator
 * ≤ 1 erreicht die AD-Latte („Oberfacetten spürbar heller als der Boden“)
 * nicht. Der Gain ist die dokumentierte Licht-Ausnahme (Werte aus den R1/R2-
 * Shot-Messungen der Lane m11-render3d-geroell-wandfuss, NICHT im Loop
 * gedreht) und kühl gerichtet (b > g > r = Mondlicht auf Stein).
 *
 * Regeln für dieses Modul (Guard-Test tests/m11-fx-licht-ssot.test.ts):
 *   - 0x-RGB-Literale sind hier NUR als Doku-Kommentar erlaubt; der Wert wird
 *     aus den benannten Konstanten berechnet (kein zweiter Definitionsort).
 *   - keine Zufallsquelle, keine Zeitabhängigkeit → deterministisch.
 *   - Neue v2-Lichtfarben gehören HIERHIN (plus Allowlist-Eintrag im Test),
 *     nicht als Streu-Literal in die Aufrufer.
 */
import { C, PAL } from "../palette";

// ---------------------------------------------------------------------------
// Ableitung: PAL-Basiston → Licht-Ausnahme (benannte Konstanten)
// ---------------------------------------------------------------------------

/** Basiston der v2-Nachtlicht-Familie: hellster kühler Palette-Ton
 *  (`PAL[C.mist]` = 0x6b7c86). Nur Referenz/Begründung — der Licht-Ton selbst
 *  ist eine Ausnahme über der Palette (siehe Modulkopf). */
export const FX_LIGHT_V2_BASIS = PAL[C.mist];

/** Hue der Türkis-Licht-Familie in Grad (Mitte des gepinnten Korridors
 *  165–200°, identisch mit dem WISP_TINT_ON-Verhältnis 0.35/1.0/0.9 ≈ 170,9°). */
export const FX_LIGHT_V2_HUE_DEG = 171;

/** Sättigung der AN-Stufe (0.65 = Sättigung von WISP_TINT_ON; kein Neon). */
export const FX_LIGHT_V2_SAT = 0.65;

/** Volle Lichtstufe: eine emittierende Fläche ist heller als jede
 *  Palette-Albedo (Basiston v≈0.53) — der Kern der Licht-Ausnahme. */
export const FX_LIGHT_V2_LEVEL = 1;

/**
 * HSV → 0xRRGGBB (sRGB-Bytes, gerundet, geklemmt). Reine Funktion, damit der
 * Licht-Ton aus den benannten Konstanten ENTSTEHT statt abgeschrieben zu
 * werden (der Guard-Test pinnt das Ergebnis byte-exakt).
 */
export function hsvToRgbHex(hDeg: number, s: number, v: number): number {
  const h = ((hDeg % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const byte = (u: number): number => Math.max(0, Math.min(255, Math.round((u + m) * 255)));
  return (byte(r) << 16) | (byte(g) << 8) | byte(b);
}

/** Der abgeleitete Türkis-Licht-Ton der v2-FX-Lichter (byte-exakt gepinnt
 *  in tests/m11-fx-licht-ssot.test.ts). */
export const FX_LIGHT_V2_TUERKIS = hsvToRgbHex(
  FX_LIGHT_V2_HUE_DEG,
  FX_LIGHT_V2_SAT,
  FX_LIGHT_V2_LEVEL,
);

/**
 * Geröll-Licht-GAIN (> 1, kühl gerichtet). Gemessen (R1/R2 der Lane
 * m11-render3d-geroell-wandfuss): Steine 35 sRGB → 75–85 sRGB, b > g > r.
 * Gilt NUR für die geroell-only Bake-Gruppe (fail-safe in propsGltf.ts).
 */
const FX_LIGHT_V2_GEROELL_GAIN = { r: 3.2, g: 3.5, b: 3.9 } as const;

/** SSOT der v2-FX-Lichter (ein Objekt = ein Definitionsort). */
export const FX_LIGHT_V2 = {
  /** Pilz-Kappen-Emissive (props.ts PROP_PILZ_EMISSIVE). */
  pilzEmissive: FX_LIGHT_V2_TUERKIS,
  /** Wasser-Spiegelung/Halo der Pilze (water.ts MUSHROOM_MIRROR_COLOR). */
  mushroomMirror: FX_LIGHT_V2_TUERKIS,
  /** Geröll-Lichtantwort (propsGltf.ts PROP_GEROELL_LICHT). */
  geroellLicht: FX_LIGHT_V2_GEROELL_GAIN,
} as const;

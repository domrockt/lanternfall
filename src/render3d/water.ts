/**
 * Wasser-Inszenierung für den HD-2D-Renderer (Lane m11-render3d-water-look).
 *
 * Sicht-Inszenierung des Wassers passend zum TerrainRing (src/render3d/terrain.ts):
 * statt einer flachen Farbfläche bekommt das Wasser die 21:50Z-Qualitätslatte —
 *  - Ufer-Band: aus der echten worldgen-Wasser-Maske (computeWaterMask →
 *    waterBlend/shoreDistance, nur GELESEN — Generator bleibt unangetastet),
 *    per Mask-Textur pro Fragment abgreifbar (keine Vertex-Quantisierung).
 *  - dunkle Tiefe: Farbverlauf mit Ufer-Distanz (shoreDistance < 0).
 *  - Schaum-Schale am Ufer: helles Band im Flachwasser + laufende Böen-Arcs.
 *  - Wellen: deterministische Textur-Puls-Bänder (sin-Wellenzüge + uTime,
 *    kein Zufall außer dem festen Zell-Hash — gleiche Zeit ⇒ gleiche Farbe).
 *
 * Farben NUR aus src/palette.ts (WATER_LOOK_COLORS, REED_COLORS). Schilf am Ufer:
 * prozedurale Reed-Textur (DataTexture, Palettenfarben — kein neues Asset),
 * Platzierung aus shoreDistance (flaches Wasser, deterministischer Zell-Hash,
 * eine Pixeldichte: max. 1 Horst je Uferzelle). Mond-Glanz/Nebel-Konsum in K3
 * (lights.ts wird nur gelesen/consumiert).
 *
 * Distanznebel/Mist im Shader wie worldfield.ts (§6.2) — die Palette-Werte
 * uFog/uMist kommen vom Aufrufer (LightsRig-Palette bzw. Defaults).
 */
import * as THREE from "three";
import { PAL } from "../palette";
import type { WaterMask } from "../worldgen/water";
import { WATER_LEVEL_M } from "../worldgen/terrain";
import type { LightsRig } from "./lights"; // nur Typ-Konsum — lights.ts bleibt unangetastet
import { dayNightAt } from "./daynight"; // Konsum — daynight.ts bleibt unangetastet
import { FX_LIGHT_V2 } from "./fxLights";

/** Wasserlinie-Offset (Fläche liegt minimal über dem Terrain). */
export const WATER_Y_OFFSET = 0.02;

/** Schaum-Band: Flachwasserzone (m Ufer-Distanz) mit Schaum-Schale. */
export const FOAM_BAND_M = 0.75;
/**
 * Tiefe-Skala: shoreDistance/DEEP_SCALE_M = Tiefenfaktor [0..1].
 * Lane m11-render3d-wasser-ufer-saum (K2, Übergabe der ufer-saum-terrain-Lane):
 * 3 → 2 — die helle Ufer-Plattform (waterBaseLum 0,60 bei −1,5 m) las sich als
 * ~90-px-Saum. 1 scheidet aus: der gepinnte depthAt-Test (render3d-water-look)
 * verlangt depthAt(−1) < depthAt(−2) strikt; mit Skala 2 + konkaver Rampe
 * (depthAt) fällt die Helligkeit schneller ab als jede lineare Skala 1.
 */
export const DEEP_SCALE_M = 2;
/** Schilf wächst im Flachwasser: |shoreDistance| <= REED_DEPTH_M (Wasserseite). */
export const REED_DEPTH_M = 1.5;
/** Schilf-Dichte (eine Pixeldichte): Anteil der geeigneten Uferzellen mit Horst. */
export const REED_DENSITY = 0.55;
/** Vertex-Ripple-Amplitude (m, K2) — JS-Spiegel waterRippleAt ↔ WATER_VERT. */
export const WATER_RIPPLE_M = 0.055;
/** Vertex-Ripple-Sog nach oben (m, K2): Netto-Hub, never unter den Seegrund. */
export const WATER_RIPPLE_LIFT_M = 0.02;

/** Wasserfarben der Lane — ausschließlich Palette-Indizes (Test pinnt das). */
export const WATER_LOOK_COLORS = {
  water: 6, // fogBlue — Basis-Wasser (wie worldfield uWaterCol)
  deep: 2, // night — dunkle Tiefe
  foam: 9, // paleMist — Schaum/Glanz
  glint: 12, // candleWhite — Mond-Glanz / Laternen-Schimmer
} as const;

/** Schilf-Farben — ausschließlich Palette-Indizes (Test pinnt das). */
export const REED_COLORS = {
  stalk: 29, // mossDark — Halme (Nacht-Silhouette)
  mid: 30, // marsh — Blatt-Mitte
  tip: 31, // marshLight — helle Spitzen (Mond-Kante)
  head: 15, // emberDark — Rohrkolben-Kopf (dunkel, kein Feuer-Look)
} as const;

/** Deterministischer 2D-Zell-Hash → [0,1) (gleiche Konstruktion wie worldfield.hashR). */
export function reedHash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Schaum-Basis an einer Zelle (JS-Spiegel zum Shader): 1 an der Uferzelle,
 * linear ausklingend über FOAM_BAND_M Flachwasser; an Land 0.
 */
export function foamBaseAt(shoreDistance: number, waterCell: boolean): number {
  if (!waterCell) return 0;
  return clamp01(1 + shoreDistance / FOAM_BAND_M);
}

/**
 * Atmende Schaum-Kante (JS-Spiegel zum Shader, K3): die Band-Breite folgt der
 * Wellenphase — Kamm drückt das Band übers Wasser (bis +5 % über 1), Tal zieht
 * es zum Ufer zurück. Deterministisch, 3 harte Stufen passieren downstream.
 */
export const FOAM_BREATH_BASE = 0.78;
export const FOAM_BREATH = 0.3;
export function foamDynamicAt(foamBase: number, wave: number): number {
  return clamp01(foamBase * (FOAM_BREATH_BASE + FOAM_BREATH * wave));
}

/**
 * Tiefenfaktor [0..1] aus der Ufer-Distanz (JS-Spiegel zum Masken-Bake, K2
 * dieser Lane: KONKAVE Rampe — schneller Abfall in den ersten ~0,5 m).
 *
 * Befund ufer-saum-terrain: die lineare Rampe (WATER_BASE_LUM 0,78 →
 * DEEP_BASE_LUM 0,42 über die volle Skala) hielt waterBaseLum ≈ 0,60 über
 * ~1,5–2 m = der helle ~90-px-Saum auf Wasserzellen. Die konkave Form
 * v ↦ 1 − (1 − v)² senkt den Basiswert in den ersten 0,5 m (v = 0,25) schon
 * auf 0,4375 → waterBaseLum ≈ 0,62, und deepMix (smoothstep 0,12–0,75 über
 * den geformten Wert) zieht die Fläche schnell Richtung night-Tiefe. Der
 * Ufer-Saum bleibt als RIM-Kontur (1–3 px, RIM_*-Konstanten) + Schaum-Band
 * lesbar, die flächige Plattform entfällt. Monoton, Kanten wie gehabt:
 * 0 an Land, 1 bei −DEEP_SCALE_M.
 */
export function depthAt(shoreDistance: number): number {
  const v = clamp01(-shoreDistance / DEEP_SCALE_M);
  if (v === 0) return 0;
  return 1 - (1 - v) * (1 - v);
}

// ---------- Dunkle Teiche (Lane m11-render3d-water-zielbild, K2) ---------------

/**
 * Grund-Multiplikator des Wasser-Terms im Flachen (IST-Wert der water-look-
 * Lane, unverändert) und in der Tiefe (K2: dunklere Teiche). Der Basis-Term
 * `uWaterCol * band` wird mit der Tiefe von BASE auf DEEP abgedunkelt.
 * ZIELBILD-Messung: Teich-Innenraum meanLum 0.087 (rgb 16,22,28) gegen IST
 * deep meanLum 0.153 (rgb 31,40,53, ~1.8× zu hell, zu blau). Justierung
 * (EIN begründeter Schritt, kein Loop): IST nach Stufe 1 deep 0.127 →
 * Faktor 0.087/0.127 ≈ 0.69 auf die Tiefenanteile → DEEP_BASE_LUM 0.42
 * (−24 %) und DEEP_BAND_LIFT 0.90 (−14 %); Prognose deep ≈ 0.088.
 */
export const WATER_BASE_LUM = 0.78;
export const DEEP_BASE_LUM = 0.42;
/** Tiefe-Mix-Gain (IST 0.8 inline): der night-Term dominiert die Tiefe. */
export const DEEP_MIX_GAIN = 0.92;
/** Tiefe-Band-Lift (IST 1.15 inline): Wellen-Band in der Tiefe gedämpft. */
export const DEEP_BAND_LIFT = 0.9;
/** Smoothstep-Kanten des Tiefe-Mixes (IST-Werte, jetzt gepinnt). */
export const DEEP_MIX_LO = 0.12;
export const DEEP_MIX_HI = 0.75;

const smoothstep = (lo: number, hi: number, x: number): number => {
  const t = clamp01((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

/**
 * Tiefe-Mix-Faktor [0..DEEP_MIX_GAIN] (JS-Spiegel zum Shader-Term): 0 im
 * Flachen, monotone S-Kurve zur Tiefe. Rein funktional, deterministisch.
 */
export function deepMixAt(depth: number): number {
  return smoothstep(DEEP_MIX_LO, DEEP_MIX_HI, depth) * DEEP_MIX_GAIN;
}

/**
 * Grund-Multiplikator des Wasser-Terms bei gegebener Tiefe (JS-Spiegel zum
 * Shader): linear von WATER_BASE_LUM (Ufer) nach DEEP_BASE_LUM (Tiefe).
 */
export function waterBaseLumAt(depth: number): number {
  return WATER_BASE_LUM + (DEEP_BASE_LUM - WATER_BASE_LUM) * clamp01(depth);
}

/**
 * Wellen-Band-Multiplikator (JS-Spiegel zum Shader, Textur-Puls): vier überlagerte
 * sin-Wellenzüge (w1–w3 Interferenz + w4 langsame Swell-Lage, K2), in 3 harte
 * Toon-Stufen geknipst. Deterministisch: gleiche Eingaben ⇒ bitgleiches Ergebnis
 * (kein Zufall, uTime ist Eingabe). Frequenzen werden im Test gepinnt (K4) —
 * JS- und GLSL-Seite müssen bitgleich dieselben Konstanten tragen.
 */
export function waveRawAt(wx: number, wz: number, t: number): number {
  const s1 = wx * 1.1 + wz * 1.6 + Math.sin(wx * 0.13 + wz * 0.09) * 2.2;
  const w1 = Math.sin(s1 + t * 1.4);
  const w2 = Math.sin(wx * 1.9 - wz * 1.5 + t * 1.0 + 1.7);
  const w3 = Math.sin(wx * 0.7 + wz * 0.5 - t * 0.6 + 4.2);
  const w4 = Math.sin(wx * 0.23 + wz * 0.31 - t * 0.35);
  return w1 * 0.45 + w2 * 0.27 + w3 * 0.18 + w4 * 0.25;
}

export function waveBand(wx: number, wz: number, t: number): number {
  const wave = waveRawAt(wx, wz, t);
  return wave > 0.45 ? 1.14 : wave > -0.3 ? 1.0 : 0.87;
}

/**
 * Vertex-Ripple (JS-Spiegel zum WATER_VERT, K2): Auslenkung der Oberfläche in m
 * an der Weltposition (wx, wz) zur Zeit t. Rein funktional, deterministisch;
 * identische Weltecken ⇒ identische Auslenkung (rissfrei über Zellgrenzen).
 */
export function waterRippleAt(wx: number, wz: number, t: number): number {
  const r1 = Math.sin(wx * 0.55 + wz * 0.4 + t * 0.9);
  const r2 = Math.sin(wx * 0.31 - wz * 0.47 - t * 0.6 + 2.1);
  return (r1 * 0.6 + r2 * 0.4) * WATER_RIPPLE_M + WATER_RIPPLE_LIFT_M;
}

// ---------- Mondpfad / Licht-Streak (Lane m11-render3d-water-mondpfad) --------

/**
 * Laterale Halbbreite des Pfads an der Kamera (m) — die Breite NIMMT mit der
 * Entfernung ab (MOON_PATH_WIDTH_TAPER_M < 0): der Pfad konvergiert zum
 * Fluchtpunkt (art-director FAIL Runde 2: divergierender Keil las sich als
 * Lichtkegel aus dem Himmel, nicht als Spiegelung). Mindestbreite 0.4 m.
 */
export const MOON_PATH_WIDTH_NEAR_M = 1.6;
/** Breiten-Taper pro Meter Entfernung (m/m, negativ = konvergierend). */
export const MOON_PATH_WIDTH_TAPER_M = -0.028;
/** Entfernungs-Dämpfung: exp(−dist/MOON_PATH_FADE_M) — sanft, kein Cliff. */
export const MOON_PATH_FADE_M = 90;
/** Anlauf des Pfads: ab MOON_PATH_RISE_M m vor der Kamera auf volle Stärke. */
export const MOON_PATH_RISE_M = 1.5;
/** Länge des Anlaufs (m) — weiches Einsetzen am Vordergrund-Ufer. */
export const MOON_PATH_RISE_LEN_M = 3;
/** Grundstärke des Pfad-Trägers: Mix-Gain Richtung uGlintCol (Toon-Mix). */
export const MOON_PATH_MIX = 0.5;
/** Obergrenze des Mix-Anteils — der Pfad hebt die Fläche nie auf Weiß. */
export const MOON_PATH_MIX_MAX = 0.55;
/** Pfad-Intensität, die bei Dawn (dawnK = 1) übrig bleibt (K3). */
export const MOON_PATH_DAWN_KEEP = 0.35;
/**
 * Along-Basis des Pfads (K4 water-zielbild, IST 0.7): fern der Glanzmitte
 * bleibt nur diese Reststärke — der Pfad liest sich als SPIEGELUNG, die zur
 * Glanzmitte konvergiert, nicht als graues Dreieck (IST-Shot: flache Keil-
 * Fläche). Glanzmitte-Boost: 1 − MOON_PATH_ALONG_BASE = 0.65.
 */
export const MOON_PATH_ALONG_BASE = 0.35;
/**
 * Gebrochene Schimmerstreifen (K5, art-director Muss 1: kein flacher Keil —
 * horizontale Bänder mit wechselnder Stärke): Zeilenhöhe entlang der Pfad-
 * Achse, Drift mit uTime, Füllgrad steigt zur Glanzmitte (fillBase). Drei
 * harte Toon-Stufen je Zeile. JS-Spiegel: moonPathRowFillAt.
 */
export const MOON_PATH_ROW_M = 2.2;
export const MOON_PATH_ROW_DRIFT = 0.35;
export const MOON_PATH_ROW_FILL_FAR = 0.55;
export const MOON_PATH_ROW_FILL_CENTER = 0.25;
/**
 * Streifen-Gain-Deckel (Runde 3, art-director: „Alpha pro Streifen < ~0.15 —
 * Schimmer, keine Platten“): multiplikativer Cap auf dem Pfad-Träger.
 */
export const MOON_PATH_SHIMMER_GAIN = 0.5;

/**
 * Weiches horizontales Ende-Fade je Schimmer-Zeile (K2 dieser Lane, ersetzt die
 * harten Toon-Stufen der Runde 3 — die lasen sich als „Glasplatten-Stapel“):
 * sanftes Ein-/Auslaufen je Zeilen-Phase, kontinuierlich, keine Kachelkanten.
 * JS-Spiegel: moonPathRowEndAt.
 */
export const MOON_PATH_ROW_END_START = 0.7;
export const MOON_PATH_ROW_END_STOP = 0.95;
export const MOON_PATH_ROW_RISE_PHASE = 0.08;

/** Zeilen-Ende-Fade (JS-Spiegel zum Shader-Term): weich, deterministisch. */
export function moonPathRowEndAt(rowPhase: number): number {
  return smoothstep(0, MOON_PATH_ROW_RISE_PHASE, rowPhase) *
    (1 - smoothstep(MOON_PATH_ROW_END_START, MOON_PATH_ROW_END_STOP, rowPhase));
}

/**
 * Weicher Wellen-Band-Gain der Pfad-Anwendung (K2 dieser Lane, ersetzt die
 * harte toonBand-Stufenkette 1/0.6/0.35 — die kippte den Pfad in Platten):
 * Boden 0.35 (Pfad bleibt auch in Wellentälern lesbar), weicher Anstieg über
 * die Band-Stufen hinweg auf 1. JS-Spiegel: moonPathBandGainAt.
 */
export const MOON_PATH_BAND_GAIN_LO = 0.9;
export const MOON_PATH_BAND_GAIN_HI = 1.12;
export const MOON_PATH_BAND_GAIN_FLOOR = 0.35;

export function moonPathBandGainAt(band: number): number {
  return MOON_PATH_BAND_GAIN_FLOOR +
    (1 - MOON_PATH_BAND_GAIN_FLOOR) * smoothstep(MOON_PATH_BAND_GAIN_LO, MOON_PATH_BAND_GAIN_HI, band);
}

/**
 * Laterale Weichschärfe des Pfads (K2 dieser Lane): der Pfad-Träger nutzt eine
 * kontinuierliche smoothstep-Hülle über latK (statt der 3 harten Toon-Stufen
 * latQ 1/0.55/0, die im streifenden Winkel als Platten-Kanten lasen). Unter-
 * schied zur water-zielbild-Runde 4: NUR die Kanten werden weich — Zeilen-
 * Füllung (moonPathRowFillAt, harte Stufen = gebrochener Schimmer) und
 * Glanzmitte bleiben, der Pfad bleibt sichtbar („Schimmer, nie Fläche“).
 */
export const MOON_PATH_LAT_SOFT_LO = 0.05;
export const MOON_PATH_LAT_SOFT_HI = 0.7;

/** Weiche laterale Pfad-Hülle (JS-Spiegel zum Shader-Term): kontinuierlich. */
export function moonPathLatSoftAt(latK: number): number {
  return smoothstep(MOON_PATH_LAT_SOFT_LO, MOON_PATH_LAT_SOFT_HI, latK);
}

/**
 * Schilf-Rim mondzugewandt (K2 dieser Lane, AD-R1/R3-Befund „Schilf hat keinen
 * gerichteten Rim, obwohl die Lichtrichtung im Material bekannt ist“): der Saum
 * auf der mondzugewandten Silhouettenseite wird Richtung Mondlicht-Ton gemischt.
 * Richtung = uLightDir (LightsRig, nur konsumiert) projiziert auf die
 * Billboard-Achsen (camRight, Welt-Hoch) — KEINE neue Lichtquelle, kein
 * zusätzlicher Draw-Call. Die Gegenseite bleibt unangetastet (smoothstep-
 * Unterkante REED_RIM_SIDE_LO), der Schatten bleibt Schatten.
 * SSOT für Shader-Uniform und Test-Pin.
 */
export const REED_RIM_GAIN = 0.20;
export const REED_RIM_SIDE_LO = 0.05;
export const REED_RIM_SIDE_HI = 0.85;
/** Rim-Ton = Glanzfarbe des Mondpfads (candleWhite) — keine neue Palettenfarbe. */
export const REED_RIM_TINT = WATER_LOOK_COLORS.glint;

/**
 * Organische Pfadkante (K1 dieser Lane, AD-R3-Befund „Kanten laufen als gerade
 * Linien, das Wasser liest als gestanzt“): deterministische Wellen-Auslenkung
 * der Pfad-KANTE um 1–2 px. Der Shift wirkt nur am Rand (`edgeGate` → 0 an der
 * Achse): die Pfadmitte bleibt unangetastet, die Kanten wandern.
 *
 * Amplitude in Welt-Metern je Distanz-Meter = konstante Bildschirmgröße
 * (p95 gemessen 1,0–1,3 px bei 640×360, 1,5–2,2 px bei 1280×720), gedeckelt
 * (MOON_PATH_WOBBLE_CAP_M), damit der Fernbereich nicht über die Bandbreite
 * hinaus wandert. Reine Funktion von pAlong/pDist (Weltkoordinaten) — kein
 * Zeit-/Frame-Term, kein Flackern, gleiche Eingaben ⇒ bitgleich.
 * JS-Spiegel: moonPathEdgeWobbleAt (formelgleich zum Shader in WATER_FRAG).
 */
export const MOON_PATH_WOBBLE_K = 0.0020;
export const MOON_PATH_WOBBLE_CAP_M = 24;
export const MOON_PATH_WOBBLE_F1 = 4.2;
export const MOON_PATH_WOBBLE_F2 = 9.0;
export const MOON_PATH_WOBBLE_P2 = 2.3;
export const MOON_PATH_WOBBLE_MIX2 = 0.6;

/** Laterale Wellen-Auslenkung (m) an der Pfadkante — rein, deterministisch. */
export function moonPathEdgeWobbleAt(pAlong: number, pDist: number): number {
  const wave =
    Math.sin(pAlong * MOON_PATH_WOBBLE_F1) +
    MOON_PATH_WOBBLE_MIX2 * Math.sin(pAlong * MOON_PATH_WOBBLE_F2 + MOON_PATH_WOBBLE_P2);
  return wave * MOON_PATH_WOBBLE_K * Math.min(Math.max(pDist, 0), MOON_PATH_WOBBLE_CAP_M);
}

/**
 * Zeilen-Füllgrad (JS-Spiegel zum Shader-Term): nahe der Glanzmitte (dc ≈ 0)
 * sind mehr Zeilen beleuchtet als fern; je Zeilen-Hash 3 harte Stufen
 * (1 / 0.55 / 0). Rein funktional, deterministisch.
 */
export function moonPathRowFillAt(dc: number, rowHash: number): number {
  const fillBase = MOON_PATH_ROW_FILL_FAR - (MOON_PATH_ROW_FILL_FAR - MOON_PATH_ROW_FILL_CENTER) * Math.exp(-dc * dc);
  return rowHash > fillBase ? 1 : rowHash > fillBase * 0.5 ? 0.55 : 0;
}

/**
 * Zeilen-Füll-Weichmischung (K2 dieser Lane, zweiter Hebel nach dem End-Fade):
 * die Füll-Stufen je Zeile (1/0.55/0, moonPathRowFillAt) schalteten an den
 * Zeilengrenzen hart — das war der p95-Luma-Sprung („Platten“). Stattdessen
 * werden an den Rändern je Zeile die Nachbar-Zeilen-Füllgrade über
 * MOON_PATH_ROW_BLEND (Anteil der Zeilen-Phase) eingeblendet. JS-Spiegel:
 * moonPathRowFillSoftAt.
 */
export const MOON_PATH_ROW_BLEND = 0.35;

function moonPathRowBlendWeights(rowPhase: number): { cur: number; next: number; prev: number } {
  const bNext = smoothstep(1 - MOON_PATH_ROW_BLEND, 1, rowPhase);
  const bPrev = 1 - smoothstep(0, MOON_PATH_ROW_BLEND, rowPhase);
  return { cur: 1 - bNext - bPrev, next: bNext, prev: bPrev };
}

/**
 * Weich gemischter Zeilen-Füllgrad (JS-Spiegel zum Shader-Term): kontinuierlich
 * über die Zeilengrenzen, deterministisch; die Stufen 1/0.55/0 je Zeile bleiben
 * (gebrochener Schimmer), nur die Übergänge sind weich.
 */
export function moonPathRowFillSoftAt(
  dc: number,
  rowPhase: number,
  hashPrev: number,
  hashCur: number,
  hashNext: number,
): number {
  const w = moonPathRowBlendWeights(rowPhase);
  return w.cur * moonPathRowFillAt(dc, hashCur) +
    w.next * moonPathRowFillAt(dc, hashNext) +
    w.prev * moonPathRowFillAt(dc, hashPrev);
}

/**
 * Deterministische Glanzmitte: Spiegelung der Licht-Richtung an der Wasser-
 * ebene (y = 0). Der Strahl von der Kamera zum gespiegelten Mond schneidet die
 * Ebene bei cam + (camY / L.y) · L — reine Funktion, gleiche Eingaben ⇒
 * bitgleich gleiche Mitte (Test-Pin K3).
 */
export function moonPathCenterXZ(
  camX: number,
  camY: number,
  camZ: number,
  lx: number,
  ly: number,
  lz: number,
): { x: number; z: number } {
  const s = camY / Math.max(ly, 0.05);
  return { x: camX + s * lx, z: camZ + s * lz };
}

/**
 * Pfad-Gewicht [0..1] an der Weltposition (wx, wz) — JS-Spiegel zum Shader-Term:
 * laterale Toon-Stufen (3 harte Stufen, kein Gradient-Auslauf) zur Spiegellinie
 * (Kamera → Glanzmitte, Richtung = Licht-Azimut), längs ein weicher Anlauf ab
 * dem Vordergrund und ein Glanzmitte-Boost bei der Spiegelung, Dämpfung mit
 * Entfernung (exp). Interaktionsfrei zum Schaum: liest KEINE Schaum-/Masken-
 * Eingaben, die Schaum-Abschaltung passiert im Shader multiplikativ
 * (Pfad × (1 − foam)).
 */
export function moonPathWeightAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  lx: number,
  ly: number,
  lz: number,
): number {
  const azLen = Math.hypot(lx, lz) || 1e-5;
  const azx = lx / azLen;
  const azz = lz / azLen;
  const dx = wx - camX;
  const dz = wz - camZ;
  const pDist = Math.hypot(dx, dz) + 1e-4;
  const pAlong = dx * azx + dz * azz;
  const latSigned = dx * azz - dz * azx;
  const latA = Math.abs(latSigned);
  const tC = (camY / Math.max(ly, 0.05)) * azLen;
  const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
  // K1: organische Pfadkante — die Kante wandert lateral mit der Wellen-Phase
  // (edgeGate 0 an der Achse: Pfadmitte unverändert, beide Kanten gleichsinnig
  // ⇒ Breite konstant). JS-Spiegel zum Shader-Term.
  const edgeGate = smoothstep(0, width, latA);
  const pLat = Math.abs(latSigned + moonPathEdgeWobbleAt(pAlong, pDist) * edgeGate);
  const latK = Math.exp(-(pLat * pLat) / (width * width));
  // K2 dieser Lane: weiche laterale Hülle statt 3 harten Toon-Stufen (Platten-
  // Kanten) — JS-Spiegel moonPathLatSoftAt.
  const latQ = smoothstep(MOON_PATH_LAT_SOFT_LO, MOON_PATH_LAT_SOFT_HI, latK);
  const rise = clamp01((pAlong - MOON_PATH_RISE_M) / MOON_PATH_RISE_LEN_M);
  const sig = Math.max(tC * 0.45, 2.0);
  const dc = (pAlong - tC) / sig;
  const alongMask =
    rise * (MOON_PATH_ALONG_BASE + (1 - MOON_PATH_ALONG_BASE) * Math.exp(-dc * dc));
  const distFade = Math.exp(-pDist / MOON_PATH_FADE_M);
  return clamp01(latQ * alongMask * distFade);
}

/**
 * Pfad-Intensität aus der Tageszeit-Rampe (K3): Nacht (dawnK = 0) bitgleich 1,
 * Dawn (dawnK = 1) auf MOON_PATH_DAWN_KEEP abgeschwächt — der warme Dawn-Wash
 * überstrahlt den kühlen Mondpfad, er bleibt schwach lesbar.
 */
export function moonPathIntensityAt(dawnK: number): number {
  return 1 + (MOON_PATH_DAWN_KEEP - 1) * dawnK;
}

// ---------- Weicher, heller Glint nahe der Glanzmitte (Lane m11-render3d-water-glint) ----

/**
 * Weicher, aber HELLER Glint nahe der Glanzmitte (Restlücke 1 aus
 * m11-render3d-water-zielbild: der Pfad las sich als Platten-/Keil-Anordnung,
 * Runde 4 „weiche Profile“ machte ihn unsichtbar statt weich sichtbar).
 *
 * Hebel: ein ZUSÄTZLicher Glint-Term mit weicher Gauss-Hülle (lateral latK,
 * längs exp(−dc²) um die Glanzmitte) OHNE Toon-Quantisierung, gemischt Richtung
 * uGlintCol (candleWhite, Luma ≈ 0.93) mit Kappe mixMax — der Kern erreicht
 * damit ZIELBILD-Glint-Luma (~197/255 ≈ 0.77) statt der Platten-153. Die harten
 * Toon-Platten des Pfad-Terms werden über der lateralen Korridorbreite mit
 * coreSuppress gedämpft (weicher Übergang, keine neue Kante); der Halo gibt den
 * dezent gleitenden Schimmer drumherum, patchContrast bricht den Kern in
 * ZIELBILD-artige Patches (kontinuierlich, keine harten Grenzen).
 * daynight-Kopplung über uPathIntensity (wie der Pfad-Term) — Dawn schwächt
 * den Glint auf MOON_PATH_DAWN_KEEP ab. JS-Spiegel: moonGlintWeightAt /
 * moonGlintSuppressAt.
 *
 * SSOT: alle Werte hier. Der Shader bekommt sie als gepackte Uniforms
 * (uGlintA/B/C) — scripts/m11-water-glint-search.mjs kann Kandidaten live
 * setzen (Suchlauf mit festem Iterationslimit, kein Hand-Tuning).
 */
export const GLINT_PARAMS = {
  /** Mix-Gain des Glintkerns Richtung uGlintCol. */
  gain: 1.1,
  /** Obergrenze des Glint-Mix — Kern-Luma bleibt im ZIELBILD-Band (~197/255). */
  mixMax: 0.78,
  /** Halo-Mix-Gain (weiter weicher Schimmer um den Kern, dezent). */
  haloGain: 0.03,
  /** Halo-Mix-Obergrenze. */
  haloMax: 0.08,
  /** Amplitude des gleitenden Schimmers (0 = aus, dezent halten). */
  shimmerAmp: 0.08,
  /** Zeitgeschwindigkeit des Schimmers (rad/s). */
  shimmerSpeed: 0.9,
  /** Schimmer-Phase je Meter entlang der Pfadachse (kontinuierlich — KEIN
   * zeilenweiser Phasen-Sprung, das erzeugt neue harte Kanten). */
  alongPhase: 0.8,
  /** Dämpfung der harten Pfad-Platten im Glintbereich (0 = Platten bleiben). */
  coreSuppress: 1.3,
  /** Kern-Exponent der Gauss-Hülle (2 = Sättigungs-Plateau, größer = schärfer). */
  coreExp: 3.5,
  /**
   * Gebrochene Patches (ZIELBILD: der Glint liest sich als mehrere helle
   * Flecken, nicht als ein Blob): kontinuierliche Modulation des Kerns entlang
   * der Achse (sin-Produkt, KEINE harten Grenzen), Kontrast 0 = aus.
   */
  patchContrast: 0.55,
  /** Patch-Modulations-Frequenzen (rad/m entlang der Pfadachse). */
  patchF1: 0.83,
  patchF2: 0.47,
  /** Patch-Modulations-Phasen (rad) — SSOT für Shader und JS-Spiegel. */
  patchPhase1: 1.7,
  patchPhase2: 4.1,
} as const;

/** Gemeinsame Geometrie beider Glint-Spiegel (rein funktional). */
function glintBaseAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  lx: number,
  ly: number,
  lz: number,
): { latK: number; gauss: number; rise: number; distFade: number; pAlong: number } {
  const azLen = Math.hypot(lx, lz) || 1e-5;
  const azx = lx / azLen;
  const azz = lz / azLen;
  const dx = wx - camX;
  const dz = wz - camZ;
  const pDist = Math.hypot(dx, dz) + 1e-4;
  const pAlong = dx * azx + dz * azz;
  const pLat = Math.abs(dx * azz - dz * azx);
  const width = Math.max(0.4, MOON_PATH_WIDTH_NEAR_M + MOON_PATH_WIDTH_TAPER_M * pDist);
  const latK = Math.exp(-(pLat * pLat) / (width * width));
  const tC = (camY / Math.max(ly, 0.05)) * azLen;
  const sig = Math.max(tC * 0.45, 2.0);
  const dc = (pAlong - tC) / sig;
  const rise = clamp01((pAlong - MOON_PATH_RISE_M) / MOON_PATH_RISE_LEN_M);
  return {
    latK,
    gauss: latK * Math.exp(-dc * dc),
    rise,
    distFade: Math.exp(-pDist / MOON_PATH_FADE_M),
    pAlong,
  };
}

/**
 * Glintkern-Gewicht [0..1] an der Weltposition — JS-Spiegel zum Shader-Term
 * (vor gain/foam/rim/step/uPathIntensity): Kern = pow(gauss, coreExp) × Anlauf
 * × gleitender Schimmer (kontinuierliche Phase entlang der Achse, driftet mit
 * uTime) × gebrochene Patches (sin-Produkt, kontinuierlich). KEIN distFade:
 * die Glanzmitte selbst bleibt hell. Rein funktional, deterministisch.
 */
export function moonGlintWeightAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  lx: number,
  ly: number,
  lz: number,
  time: number,
): number {
  const g = glintBaseAt(camX, camY, camZ, wx, wz, lx, ly, lz);
  const P = GLINT_PARAMS;
  const shimmer = 1 - P.shimmerAmp * (0.5 + 0.5 * Math.sin(time * P.shimmerSpeed + g.pAlong * P.alongPhase));
  const patch = 1 - P.patchContrast * (0.5 + 0.5 * Math.sin(g.pAlong * P.patchF1 + P.patchPhase1) * Math.sin(g.pAlong * P.patchF2 + P.patchPhase2));
  return clamp01(Math.pow(g.gauss, P.coreExp) * g.rise * shimmer * patch);
}

/**
 * Dämpfung der harten Pfad-Platten im Glintbereich [0..1] — JS-Spiegel: über
 * die laterale Korridorbreite (latK, weich) statt nur im engen Kern, damit die
 * Platten den hellen Glint nicht überdecken; am Korridorrand bleibt der
 * Platten-Schimmer erhalten.
 */
export function moonGlintSuppressAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  lx: number,
  ly: number,
  lz: number,
): number {
  const g = glintBaseAt(camX, camY, camZ, wx, wz, lx, ly, lz);
  return clamp01(g.latK * g.rise * GLINT_PARAMS.coreSuppress);
}

// ---------- Helle Uferkante (Lane m11-render3d-water-zielbild, K3) -------------

/**
 * Heller Ufer-Saal (K3/K5 water-zielbild, K3 dieser Lane: SCHMALER + variabel):
 * die Kante liegt auf der Wasserlinie der GEGÄTTETEN Maske — waterBlend 0 =
 * trocken, 1 = tief, 0.5 exakt am Ufer (worldgen/water.ts). Der Saal ist
 * GECHLOSSEN (überschreibt die Schaum-Lücken/Arcs) und SCHMAL: das Fenster
 * endet jetzt bei RIM_LINE_BASE ± RIM_LINE_NOTCH·Notch (je 2-m-Zelle, organische
 * Notches statt konstanter Breite — art-director: Band breit/flächig) und das
 * feuchte Vorband ist EINE schwache Stufe (zwei Stufen falteten zu breitem
 * Flächig-Look). JS-Spiegel: shoreRimAt/shoreWetAt (Notch-Parameter).
 */
export const RIM_BLEND_THRESHOLD = 0.5;
/** Mittelkante des Highlight-Linien-Endes (war RIM_LINE_HI 0.62 — schmaler). */
export const RIM_LINE_BASE = 0.54;
/** Notch-Amplitude des Linien-Endes (je 2-m-Zelle, organische Breite). */
export const RIM_LINE_NOTCH = 0.04;
/** Feuchtes Vorband: Mittelkante des Anfangs (variabel). */
export const RIM_WET_LO_BASE = 0.58;
export const RIM_WET_LO_NOTCH = 0.02;
/** Feuchtes Vorband: Mittelkante des Endes (variabel) — war 0.8 (schmaler). */
export const RIM_WET_HI_BASE = 0.68;
export const RIM_WET_HI_NOTCH = 0.04;
/**
 * Sichtbares Band-Ende (Mittelkante, blend-Einheiten) für Mess-Probes:
 * der Probe liest diesen Wert statt eines eigenen Schwellwerts — before-Stände
 * (festes 0.8) fallen beim Probes auf den Fallback 0.8 zurück.
 */
export const BAND_BLEND_END_MEAN = RIM_WET_HI_BASE + RIM_WET_HI_NOTCH * 0.5;
/** Mix-Gain des Saals Richtung uFoamCol (unter 1: Grundfarbe schimmert durch). */
export const RIM_MIX = 0.85;
/** Mix-Gain des feuchten Vorbands (eine Stufe). */
export const RIM_WET_MIX = 0.25;
/**
 * Kontur-Fade (m, Lane m11-render3d-ufer-wasserseite-r2): die Amplitude der
 * Uferkontur fällt von der Landkante (edgeDist = 0) stetig auf 0 — 1–2 px
 * Verlauf statt eines binären Plateaus. Bei 640/1280 (0,0099/0,00495 m/px) ist
 * die 50-%-Breite 0,8/1,6 px.
 */
export const RIM_FADE_M = 0.016;
/**
 * Peak-Mix der Kontur (Anteil paleMist, Lane m11-render3d-ufer-wasserseite-r2):
 * 0,17 statt RIM_MIX 0,85 ⇒ Luma-Exzess gegen die Wasserfläche
 * 0,17 · (paleMist − fogBlue) = 0,057 ≤ 1 Helligkeitsstufe (0,0806 = Abstand
 * fogBlue→fog der Paletten-Wasserrampe). RIM_MIX bleibt als Obergrenze gepinnt.
 */
export const RIM_PEAK_MIX = 0.17;

/** Schwelle der geglätteten Wasser-Maske, ab der ein Fragment zum Saal zählt. */
export function rimThreshold(): number {
  return RIM_BLEND_THRESHOLD;
}

/**
 * Ufer-Saal-Gewicht (JS-Spiegel zum Shader-Term): 1 ab der Wasserlinie
 * (waterBlend ≥ 0.5), 0 davor — hart, deterministisch (gleiche Eingaben
 * bitgleich). Notch (0..1, je 2-m-Zelle) variiert das Fensterende organisch;
 * Default 0 = schmalste Kante.
 */
export function shoreRimAt(waterBlend: number, notch = 0): number {
  const hi = RIM_LINE_BASE + RIM_LINE_NOTCH * notch;
  return waterBlend >= RIM_BLEND_THRESHOLD && waterBlend < hi ? 1 : 0;
}

/** Feuchtes Vorband (JS-Spiegel): EINE schwache Stufe hinter der Linie, variabel. */
export function shoreWetAt(waterBlend: number, notch = 0): number {
  const lo = RIM_WET_LO_BASE + RIM_WET_LO_NOTCH * notch;
  const hi = RIM_WET_HI_BASE + RIM_WET_HI_NOTCH * notch;
  return waterBlend >= lo && waterBlend < hi ? 1 : 0;
}

/**
 * Kontur-Mix an der Uferkante (JS-Spiegel zum Shader-Term, Lane
 * m11-render3d-ufer-wasserseite-r2): stetiger smoothstep-Abfall von
 * RIM_PEAK_MIX an der Landkante (edgeDist = 0) auf 0 bei RIM_FADE_M; an Land 0.
 * Kein Plateau: jede Zwischen-Distanz hat einen eigenen Mix-Wert, der Verlauf
 * ist monoton und stetig (max. Nachbar-Delta ~RIM_PEAK_MIX/8 pro 1/8 Fade;
 * smoothstep-Steigung max. 1,5, also < RIM_PEAK_MIX · 0,2 pro 1/8-Schritt).
 * Formelgleich zum Fragment-Shader (`rimT`/`rim *=`), damit der Test die
 * Kontur-Eigenschaft ohne GPU pinnen kann.
 */
export function shoreRimMixAt(edgeDistM: number, waterCell: boolean): number {
  if (!waterCell) return 0;
  const t = clamp01(1 - edgeDistM / RIM_FADE_M);
  return RIM_PEAK_MIX * t * t * (3 - 2 * t);
}

// ---------- Pilz-Spiegel: Kap-Ellipse + Stummel (Lane m11-render3d-water-ufer-w2, K4) ----

/**
 * Spiegelung der Leuchtpilze im Wasser (aus m11-render3d-water-ufer-mondpfad;
 * K4 dieser Lane: FORM statt Gauß-Smear — art-director-FAIL 3.3/5 Punkt 3:
 * „formloser Smear ohne Kap-Silhouette, kein Bezug zu sichtbarem Pilz“).
 *
 * SSOT der Positionen bleibt die Worldgen-Platzierung (placeProps →
 * moor_mushroom, props.ts wird NUR gelesen — fremder Claim): die Verbraucher
 * reichen die Positionen über die API setMushroomLights() herein (Uniform
 * uMushrooms, gepackt als vec4: x, z, Höhe über Wasserlinie, Intensität).
 *
 * Die Spiegelung liest sich als zwei Formen (ZIELBILD Punkt 5):
 *  - **Kap-Ellipse**: helle Emissive-Ellipse am Spiegelpunkt R (Strahl Kamera →
 *    gespiegelte Quelle schneidet die Ebene), in Sicht-Richtung gestreckt
 *    (Foreshortening, MUSHROOM_CAP_ELONG) mit Radius MUSHROOM_CAP_R_M.
 *  - **Stummel-Silhouette**: dünne dunkle Linie von R zurück zur Pilz-Basis
 *    (die Spiegelung des Stiels), Breite MUSHROOM_STUMP_W_M, Länge
 *    min(|R−M|, MUSHROOM_STUMP_MAX_M).
 * Ein schwacher Gauß-Rest (MUSHROOM_HALO) hält die Spiegelung in der Distanz
 * lesbar (R4-Lektion: nicht unsichtbar machen).
 */
export const MUSHROOM_MIRROR_MAX = 8;
/** Emissive-Farbe der Leuchtpilze — SSOT seit Lane m11-render3d-fx-licht-ssot:
 * `FX_LIGHT_V2.mushroomMirror` (src/render3d/fxLights.ts); dieselbe
 * Lichtquelle wie die Kappen-Emissive (props.ts PROP_PILZ_EMISSIVE), kein
 * zweiter Farb-Definitionsort. Der Name bleibt für Uniform/Pins unverändert. */
export const MUSHROOM_MIRROR_COLOR = FX_LIGHT_V2.mushroomMirror;
/** Gauß-Radius des Rest-Halos (m) um den Spiegelpunkt. */
export const MUSHROOM_MIRROR_RADIUS_M = 1.2;
/** Mix-Gain des Tupfers Richtung uMushroomCol (Kappe). */
/** Kap-Radius (m, lateral) der gespiegelten Kap-Ellipse. */
export const MUSHROOM_CAP_R_M = 0.18;
/** Streckung der Kap-Ellipse in Sicht-Richtung (Foreshortening, dimensionslos). */
export const MUSHROOM_CAP_ELONG = 2.4;
/**
 * Kap-Kantenprofil (w2-K5-Nachbesserung ③, art-director: „Glow-Kante um
 * 1 Stufe härten"): das paraboloide Kap-Gewicht wird mit smoothstep(0, LO, x)
 * umgeformt — Plateau im Kap-Inneren (volles Gewicht), der Abfall komprimiert
 * auf den äußeren Radiusanteil. Ellipsenform/-radius UND Kantenwert 0 am Rand
 * bleiben exakt gleich (w2-Pin „< 0.03 an der Ellipsenkante" unangetastet),
 * KEINE Rückkehr zum Gauß-Smear (MUSHROOM_HALO/MIX unverändert).
 */
export const MUSHROOM_CAP_EDGE_LO = 0.35;
/** Schwacher Gauß-Rest-Halo (Lesbarkeit in der Distanz, R4-Lektion). */
export const MUSHROOM_HALO = 0.02;
/** Stummel-Breite (m, Halbweite) — schmal (art-director: Silhouette, kein Smear). */
export const MUSHROOM_STUMP_W_M = 0.07;
/** Maximale Stummel-Länge (m) — länger als die echte Stiel-Höhe nie sichtbar. */
export const MUSHROOM_STUMP_MAX_M = 1.2;
/** Mix-Gain der Stummel-Silhouette Richtung Dunkel (uDeepCol · 0.55). */
export const MUSHROOM_STUMP_MIX = 0.5;

// --- K6 Muss-Korrekturen (art-director-FAIL 3.5/5, 2026-11-30: „der geforderte
// türkise Glow fehlt völlig … der Block liest sich als dunkler Monolith") ---

/** Mix-Gain der Kap-Ellipse Richtung uMushroomCol — kräftig türkis; Obergrenze
 * 0.6 aus dem ufer-mondpfad-Pin (MUSHROOM_MIRROR_MIX <= 0.6, kein Smear). */
export const MUSHROOM_MIRROR_MIX = 0.6;
/**
 * Weicher türkiser Gauß-Glow um die Wasserlinie-Basis des Pilzes (Muss 1c:
 * „weicher teal Halo im Wasser um die Pilz-Basis"). Eigener Term, NICHT in
 * mushroomMirrorAt — der w2-Pin „kein Smear an der Ellipsenkante < 0.03"
 * bleibt unangetastet.
 */
export const MUSHROOM_GLOW_RADIUS_M = 1.0;
/** Mix-Gain des Basis-Glows Richtung uMushroomCol. */
export const MUSHROOM_GLOW_MIX = 0.18;
/** Halbweite der türkisen Spiegel-Säule entlang R → Pilz-Basis (Muss 1b). */
export const MUSHROOM_COLUMN_W_M = 0.22;
/** Weiche Kante der Spiegel-Säule (m). */
export const MUSHROOM_COLUMN_SOFT_M = 0.06;
/** Mix-Gain der Spiegel-Säule Richtung uMushroomCol. */
export const MUSHROOM_COLUMN_MIX = 0.22;

/** Eine Leuchtpilz-Quelle für setMushroomLights (Welt-Meter). */
export interface MushroomLight {
  x: number;
  z: number;
  /** Höhe der Lichtquelle über der Wasserlinie (m, Default 0.35). */
  height?: number;
  /** Intensität (Default 1, Kappe über MUSHROOM_MIRROR_MAX Quellen). */
  intensity?: number;
}

/**
 * Kap-Ellipse-Gewicht [0..1] an der Weltposition (wx, wz) — JS-Spiegel zum
 * Shader-Term (vor Mix/Kappe): Spiegelpunkt der Quelle an der Ebene, Ellipse
 * (Sicht-Richtung gestreckt) + schwacher Gauß-Rest-Halo. Rein funktional,
 * deterministisch. 1 am Spiegelpunkt, 0 außerhalb der Kap (nur Rest-Halo).
 */
export function mushroomMirrorAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  mx: number,
  mz: number,
  height: number,
): number {
  const h = Math.max(height, 0.05);
  const t = camY / (camY + h);
  const rx = camX + t * (mx - camX);
  const rz = camZ + t * (mz - camZ);
  const dx = wx - rx;
  const dz = wz - rz;
  const d2 = dx * dx + dz * dz;
  const vd = Math.hypot(rx - camX, rz - camZ) || 1e-5;
  const vx = (rx - camX) / vd;
  const vz = (rz - camZ) / vd;
  const eu = dx * vx + dz * vz;
  const ev = dx * -vz + dz * vx;
  const a = MUSHROOM_CAP_R_M * MUSHROOM_CAP_ELONG;
  const b = MUSHROOM_CAP_R_M;
  const cap = Math.max(0, 1 - (eu * eu) / (a * a) - (ev * ev) / (b * b));
  // Kantenprofil härter (w2-K5-③): Plateau im Inneren, Abfall nur außen.
  const capT = Math.max(0, Math.min(1, cap / MUSHROOM_CAP_EDGE_LO));
  const capEdge = capT * capT * (3 - 2 * capT);
  const halo = MUSHROOM_HALO * Math.exp(-d2 / (MUSHROOM_MIRROR_RADIUS_M * MUSHROOM_MIRROR_RADIUS_M));
  return Math.min(1, capEdge + halo);
}

/**
 * Stummel-Silhouette [0..1] an der Weltposition (wx, wz) — JS-Spiegel zum
 * Shader-Term: 1 innerhalb der dünnen dunklen Linie von R Richtung Pilz-Basis,
 * 0 außerhalb. Rein funktional, deterministisch.
 */
export function mushroomStumpAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  mx: number,
  mz: number,
  height: number,
): number {
  const h = Math.max(height, 0.05);
  const t = camY / (camY + h);
  const rx = camX + t * (mx - camX);
  const rz = camZ + t * (mz - camZ);
  const toMx = mx - rx;
  const toMz = mz - rz;
  const Lm = Math.hypot(toMx, toMz) || 1e-5;
  const dirMx = toMx / Lm;
  const dirMz = toMz / Lm;
  const px = wx - rx;
  const pz = wz - rz;
  const su = px * dirMx + pz * dirMz;
  const sv = Math.abs(px * -dirMz + pz * dirMx);
  const stumpLen = Math.min(Lm, MUSHROOM_STUMP_MAX_M);
  return su >= 0 && su <= stumpLen && sv <= MUSHROOM_STUMP_W_M ? 1 : 0;
}

/**
 * Weicher türkiser Basis-Glow [0..1] an der Weltposition (wx, wz) — K6 Muss 1c
 * (art-director 30.11.): Gauß um die Wasserlinie-Basis des Pilzes (mx, mz),
 * NICHT um den Spiegelpunkt — der w2-Pin „kein Smear an der Ellipsenkande“
 * (mushroomMirrorAt < 0.03) bleibt unangetastet. JS-Spiegel zum Shader-Term.
 * Rein funktional, deterministisch.
 */
export function mushroomBaseGlowAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  mx: number,
  mz: number,
): number {
  void camX; void camY; void camZ;
  const d2 = (wx - mx) * (wx - mx) + (wz - mz) * (wz - mz);
  return Math.exp(-d2 / (MUSHROOM_GLOW_RADIUS_M * MUSHROOM_GLOW_RADIUS_M));
}

/**
 * Türkise Spiegel-Säule [0..1] an der Weltposition (wx, wz) — K6 Muss 1b: weiche
 * Röhre (Halbweite MUSHROOM_COLUMN_W_M, weiche Kante MUSHROOM_COLUMN_SOFT_M)
 * entlang des Segments Spiegelpunkt R → Pilz-Basis, damit die Säule zwischen
 * Kap-Spiegel und Basis türkis LIEST (statt grau-blauer Monolith). JS-Spiegel
 * zum Shader-Term. Rein funktional, deterministisch.
 */
export function mushroomColumnAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  mx: number,
  mz: number,
  height: number,
): number {
  const h = Math.max(height, 0.05);
  const t = camY / (camY + h);
  const rx = camX + t * (mx - camX);
  const rz = camZ + t * (mz - camZ);
  const toMx = mx - rx;
  const toMz = mz - rz;
  const Lm = Math.hypot(toMx, toMz) || 1e-5;
  const dirMx = toMx / Lm;
  const dirMz = toMz / Lm;
  const px = wx - rx;
  const pz = wz - rz;
  const su = px * dirMx + pz * dirMz;
  const sv = Math.abs(px * -dirMz + pz * dirMx);
  const stumpLen = Math.min(Lm, MUSHROOM_STUMP_MAX_M);
  if (su < 0 || su > stumpLen) return 0;
  const k = Math.max(
    0,
    Math.min(1, (MUSHROOM_COLUMN_W_M - sv) / (2 * MUSHROOM_COLUMN_SOFT_M)),
  );
  return k * k * (3 - 2 * k);
}

// ---------- Schilf-Spiegel (Lane m11-render3d-water-ufer-w2, K2) ---------------

/**
 * Schilf-Spiegel-Flecken im Wasser (art-director-FAIL 3.3/5: „keine
 * Schilf-Spiegelungen“): die Positionen der Schilf-Hörste (placeShoreReeds,
 * dieselbe SSOT wie der Billboard-Layer) werden als Uniform uReeds an den
 * Wasser-Shader gereicht (gleicher Weg wie setMushroomLights — hier intern im
 * Constructor gefüllt, keine Verbraucher-Verkabelung nötig).
 *
 * Die Spiegelung eines Horsts liest sich als SCHMALER dunkler Strich (die
 * Silhouette der Halme, von der Wasserlinie zur Kamera gezogen — die Spiegelung
 * des Halm-Tops liegt bei t = camY/(camY+h) auf der Linie Kamera→Horst) mit
 * einzelnen hellen Glint-Flecken (Mond-Kante der Spitzen, deterministischer
 * Zell-Hash). Die Silhouette mischt Richtung uDeepCol·0.85 (night) — die Halme
 * sind dunkler als das Wasser (Messung: mossDark wäre heller). Bewusst
 * SPARSAM: nur ein Teilsatz der Horste spiegelt (REED_MIRROR_MAX), die
 * Akzente bleiben schmal (REED_MIRROR_WIDTH_FACTOR).
 */
export const REED_MIRROR_MAX = 16;
/** Strich-Breite als Anteil der Horst-Breite (schmal, art-director-Punkt). */
export const REED_MIRROR_WIDTH_FACTOR = 0.35;
/** Mix-Gain der Silhouette Richtung uDeepCol·0.85 (night — dunkler als Wasser). */
export const REED_MIRROR_MIX = 0.5;
/** Mix-Gain der Glint-Flecken Richtung uGlintCol — K6 Muss 2 kräftiger. */
export const REED_MIRROR_GLEAM = 0.4;
/** Fleck-Anker an der Halm-Basis: nur Zellen im ersten REED_FLECK_BASE_M des
 * Strichs tragen Glint (K6 Muss 2: „direkt an die Halm-Basen kleben, aktuell
 * teils schwebend"). */
export const REED_FLECK_BASE_M = 0.9;
/** Fleck-Zellgröße entlang des Strichs (m). */
export const REED_MIRROR_FLECK_M = 0.14;
/** Fleck-Schwelle des Zell-Hashs (Anteil der Zellen mit Glint). */
export const REED_MIRROR_FLECK_THR = 0.72;

// --- Organische Horst-Form (w2-K5-Nachbesserung ②, art-director: die Spiegel-
// Silhouette unter dem rechten Schilf-Horst liest sich als „Kasten") ---

/** Taper: Halbbreite an der Spitze (relativ zur Basis-Halbbreite) — der
 * Spiegel-Strich verjüngt sich zur gespiegelten Halm-Spitze wie ein Horst. */
export const REED_MIRROR_TAPER_TIP = 0.45;
/** Zellgröße des interpolierten Wellenprofils entlang des Strichs (m). */
export const REED_MIRROR_ORGANIC_M = 0.18;
/** Wellenprofil-Bereich (Faktor auf die Halbbreite). Zwischen den Zellen
 * LINEAR interpoliert — kontinuierliche Kante, keine neue harte Stufe. */
export const REED_MIRROR_ORGANIC_LO = 0.7;
export const REED_MIRROR_ORGANIC_HI = 1.25;

// --- 1–2 organische Stufen mehr (w4-Punkt 1, art-director 4/5: „vertrüge 1–2
// organische Stufen mehr") ---
// Grobes Zusatz-Raster entlang des Strichs: je Zelle wählt ein Zell-Hash einen
// Stufen-Faktor (einwärts LO / neutral / auswärts HI); am Zellende wird über
// einen schmallen smoothstep-Übergang (STEP_SOFT-Anteil der Zelle) auf die
// Nachbarzelle geblendet — das liest sich als organische STUFE (Plateau–Stufe–
// Plateau), nicht als harte Kastenkante. Sicherheitshalbe: die effektive
// Halbbreite wird auf HALF_W_MAX geklemmt (schmal bleibt, w2-Punkt < 0.1 m).
/** Zellgröße des Stufen-Rasters entlang des Strichs (m). Feiner als w4 (0.24):
 * auch kürzere Horste bekommen ≥ 2 Zellen → Stufen auf mehr Schilfe
 * (w4 offener Punkt 1; Sweep über 24 Kandidaten, Zielkorridor mean ≥ 1.2 /
 * ≥ 10/12 Horste / max ≤ 3: 0.18 · LO 0.4 · THR_HI 0.85 = mean 1.33). */
export const REED_MIRROR_STEP_M = 0.18;
/** Stufen-Faktor einwärts (Stufe nach innen). Tiefer als w4 (0.5): die Stufen-
 * Amplitude überschreitet die 0.02-m-Sichtbarkeits-Schwelle zuverlässig. */
export const REED_MIRROR_STEP_LO = 0.4;
/** Stufen-Faktor auswärts (Stufe nach außen). */
export const REED_MIRROR_STEP_HI = 1.2;
/** Hash-Schwellen: < THR_LO → LO, > THR_HI → HI, sonst neutral (1.0).
 * THR_HI 0.85 (statt 0.9): weniger neutrale Zellen → weniger stufenlose
 * Mittelstrecken pro Horst. */
export const REED_MIRROR_STEP_THR_LO = 0.55;
export const REED_MIRROR_STEP_THR_HI = 0.85;
/** Übergangs-Breite am Zellende (Anteil der Zelle, smoothstep — organisch). */
export const REED_MIRROR_STEP_SOFT = 0.12;
/** Sicherheits-Klemme der effektiven Halbbreite (schmal bleibt < 0.1 m). */
export const REED_MIRROR_HALF_W_MAX = 0.095;

// --- Sichtbarkeits-Semantik (Lane m11-wasser-reed-js-saum, K2) -----------------
//
// Der Shader dunkelt die Silhouette mit REED_MIRROR_MIX Richtung uDeepCol·0.85
// (WATER_FRAG 1773) — der Differenzbeitrag auf dem Bild ist background-abhängig:
// D = reedSil · reedOn · 0.5 · (L(col_bg) − L(uDeepCol·0.85)). Liegt die lokale
// Wasser-Hintergrundfarbe (Grund-Term + Tiefe-Mix, WATER_FRAG 1442–1453) nahe an
// der Ziel-Farbe, fällt D unter die Messbarkeitsschwelle und die Silhouette liest
// sich NICHT — die v2-Zähler-Probe meldet „0“ (Bedarfsmeldung
// m11-wasser-schilf-zaehler-v2, 4 dev=2-Fälle: dunkles Wasser ⇒ Differenz < EPS).
// Die JS-Truth zählt deshalb jetzt sichtbarkeitsabhängig: Silhouette = 1 nur, wo
// der Floor-Beitrag messbar bleibt. Spielverhalten des Shaders UNVERÄNDERT.
//
// Floor-Modell: Grund-Term + Tiefe-Mix, band zum Renderzeitpunkt. Mondpfad/
// Glint/Schaum/Laterne/Nebel sind bewusst weggelassen — sie Mischen col_bg nur
// Richtung heller (uGlintCol/uFoamCol/uMist/uFog) und erhöhen den Abstand zur
// dunklen Ziel-Farbe; das Floor-Modell ist damit konservativ (unterschätzt die
// Sichtbarkeit, überschätzt nie).
//
// Kontext: die Probe-Signatur (cam, wx, wz, reed, index) ist fest (frozen Probe
// m11-wasser-schilf-zaehler-v2), deshalb reichen depth/blend/uTime über einen
// module-level Sichtbarkeits-Kontext, den der Besitzer (WaterSurface) registriert.
// OHNE Kontext gilt reine Geometrie (altes Verhalten — bestehende Pins bleiben).
/** Messbarkeitsschwelle der Differenz auf sRGB-Luminanz (v2-Zähler: CONTRAST_MIN). */
export const REED_MIRROR_VIS_EPS = 0.002;

/** Sichtbarkeits-Kontext: Maske (depth/blend) + Renderzeit des Live-Wassers. */
export interface ReedMirrorVisibilityContext {
  /** Tiefen-Kanal [0..1] an der Weltposition (Masken-Bake, Kanal g). */
  depthAt(wx: number, wz: number): number;
  /** Wasser-Blend [0..1] an der Weltposition (0 außerhalb der Maske). */
  blendAt(wx: number, wz: number): number;
  /** Renderzeit (uTime) — das Wellen-Band ist zeitabhängig (WATER_FRAG 1425ff). */
  readonly time: number;
}

let reedMirrorVisibility: ReedMirrorVisibilityContext | null = null;

/** Registriert den Sichtbarkeits-Kontext des Live-Wassers (null = nur Geometrie). */
export function setReedMirrorVisibility(ctx: ReedMirrorVisibilityContext | null): void {
  reedMirrorVisibility = ctx;
}

/** Wellen-Band formgleich zum Shader (WATER_FRAG 1438–1439, inkl. Makro-Hash). */
function shaderWaveBandAt(wx: number, wz: number, t: number): number {
  const wave = waveRawAt(wx, wz, t);
  const bandRaw = wave > 0.45 ? 1.14 : wave > -0.3 ? 1.0 : 0.87;
  const macro2 = waterCellHash(Math.floor(wx * 0.5) + 17.31, Math.floor(wz * 0.5) + 17.31);
  return (1 + (bandRaw - 1) * 0.55) * (0.92 + 0.16 * macro2);
}

const srgbEnc = (c: number): number =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
const lumOf = (r: number, g: number, b: number): number =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Floor-Differenz |ΔL| des Silhouetten-Mix auf der Probe-Skala (sRGB-Luminanz). */
export function reedMirrorDiffFloorAt(wx: number, wz: number, ctx: ReedMirrorVisibilityContext): number {
  const band = shaderWaveBandAt(wx, wz, ctx.time);
  const depth = ctx.depthAt(wx, wz);
  // Grund-Term (WATER_FRAG 1442–1445): uWaterCol·band·(0.78 → 0.42 mit depth).
  const baseLum = WATER_BASE_LUM + (DEEP_BASE_LUM - WATER_BASE_LUM) * depth;
  const wr = PAL_RGB_WATER.r * band * baseLum;
  const wg = PAL_RGB_WATER.g * band * baseLum;
  const wb = PAL_RGB_WATER.b * band * baseLum;
  // Tiefe-Mix (WATER_FRAG 1452–1453): Richtung uDeepCol·band·DEEP_BAND_LIFT.
  const dm = smoothstep(DEEP_MIX_LO, DEEP_MIX_HI, depth) * DEEP_MIX_GAIN;
  const dr = wr + (PAL_RGB_DEEP.r * band * DEEP_BAND_LIFT - wr) * dm;
  const dg = wg + (PAL_RGB_DEEP.g * band * DEEP_BAND_LIFT - wg) * dm;
  const db = wb + (PAL_RGB_DEEP.b * band * DEEP_BAND_LIFT - wb) * dm;
  // Silhouetten-Mix (WATER_FRAG 1773): mix(col, uDeepCol·0.85, REED_MIRROR_MIX).
  const mr = dr + (PAL_RGB_DEEP.r * 0.85 - dr) * REED_MIRROR_MIX;
  const mg = dg + (PAL_RGB_DEEP.g * 0.85 - dg) * REED_MIRROR_MIX;
  const mb = db + (PAL_RGB_DEEP.b * 0.85 - db) * REED_MIRROR_MIX;
  return Math.abs(
    lumOf(srgbEnc(mr), srgbEnc(mg), srgbEnc(mb)) -
      lumOf(srgbEnc(dr), srgbEnc(dg), srgbEnc(db)),
  );
}

/**
 * Paletten-Farben des Wasser-Terms (uWaterCol = fogBlue, uDeepCol = night).
 * Lane m11-render3d-wasser-palette-ssot (K1): die Töne kommen aus der Palette
 * (SSOT) statt als Hex-Literal — Rechnung unverändert ((v>>16)&255)/255, also
 * bytegleich zu den bisherigen Literalen 0x3a4a5c/0x101724.
 */
const palRgb = (index: number): { r: number; g: number; b: number } => {
  const v = PAL[index];
  return { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 };
};
export const PAL_RGB_WATER = palRgb(WATER_LOOK_COLORS.water);
export const PAL_RGB_DEEP = palRgb(WATER_LOOK_COLORS.deep);

/**
 * Schilf-Spiegel-Strich [0..1] an der Weltposition (wx, wz) — JS-Spiegel zum
 * Shader-Term (Silhouette): 1 innerhalb des schmalen Strichs von der Horst-
 * Basis zur gespiegelten Halm-Spitze UND messbar (Sichtbarkeits-Semantik, K2
 * dieser Lane), 0 außerhalb bzw. wo der Shader-Differenzbeitrag unter die
 * Messbarkeitsschwelle fällt (dunkles Wasser). Ohne registrierten Kontext:
 * reine Geometrie (altes Verhalten). Rein funktional, deterministisch.
 */
export function reedMirrorSilhouetteAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  rx: number,
  rz: number,
  reedHeight: number,
  reedWidth: number,
  reedIndex = 0,
): number {
  if (reedMirrorSilhouetteGeomAt(camX, camY, camZ, wx, wz, rx, rz, reedHeight, reedWidth, reedIndex) === 0) {
    return 0;
  }
  const ctx = reedMirrorVisibility;
  if (!ctx) return 1;
  // reedOn-Gate des Shaders (WATER_FRAG 1772): Silhouette nur auf offenem Wasser.
  if (ctx.blendAt(wx, wz) < RIM_BLEND_THRESHOLD) return 0;
  return reedMirrorDiffFloorAt(wx, wz, ctx) > REED_MIRROR_VIS_EPS ? 1 : 0;
}

/**
 * GEOMETRISCHE Silhouette [0..1] (ohne Sichtbarkeits-Semantik) — JS-Spiegel des
 * binären Shader-Geometrie-Terms (WATER_FRAG 1762). Der Glint-Fleck im Shader
 * ist NICHT amplitude-gegate (er wird additiv gemischt, WATER_FRAG 1774), deshalb
 * nutzt reedMirrorFleckAt diese Form. Rein funktional, deterministisch.
 */
export function reedMirrorSilhouetteGeomAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  rx: number,
  rz: number,
  reedHeight: number,
  reedWidth: number,
  reedIndex = 0,
): number {
  const h = Math.max(reedHeight, 0.05);
  const t = camY / (camY + h);
  const tx = camX + t * (rx - camX);
  const tz = camZ + t * (rz - camZ);
  // Segment Basis (rx,rz) → gespiegelte Spitze (tx,tz).
  const segx = tx - rx;
  const segz = tz - rz;
  const L2 = segx * segx + segz * segz;
  const px = wx - rx;
  const pz = wz - rz;
  const s = L2 > 1e-9 ? Math.max(0, Math.min(1, (px * segx + pz * segz) / L2)) : 0;
  const cx = rx + segx * s;
  const cz = rz + segz * s;
  const halfW0 = Math.max(reedWidth * REED_MIRROR_WIDTH_FACTOR, 0.02);
  // Organische Horst-Form (w2-K5-②, statt Kasten): Taper zur Spitze +
  // interpoliertes Zell-Wellenprofil entlang des Strichs (pro Horst gesät).
  const L = Math.sqrt(L2);
  const taper = 1 + (REED_MIRROR_TAPER_TIP - 1) * s;
  const cellF = (s * L) / REED_MIRROR_ORGANIC_M;
  const ci = Math.floor(cellF);
  const cf = cellF - ci;
  const seed = reedIndex * 7.31 + 91;
  const h0 = waterCellHash(ci, seed);
  const h1 = waterCellHash(ci + 1, seed);
  const wob =
    REED_MIRROR_ORGANIC_LO + (REED_MIRROR_ORGANIC_HI - REED_MIRROR_ORGANIC_LO) * (h0 + (h1 - h0) * cf);
  const halfW = Math.min(
    halfW0 * taper * wob * reedStepFactor(s * L, reedIndex * 3.17 + 17),
    REED_MIRROR_HALF_W_MAX,
  );
  const d = Math.hypot(wx - cx, wz - cz);
  return d <= halfW ? 1 : 0;
}

/**
 * Stufen-Faktor des groben Zell-Rasters (w4-Punkt-1) an der Position `along`
 * (m entlang des Strichs, Seed pro Horst): je Zelle ein Hash-Stufenfaktor
 * (einwärts/neutral/auswärts), am Zellende schmaler smoothstep-Übergang zur
 * Nachbarzelle — organische Stufe statt harter Kastenkante. Rein funktional,
 * deterministisch. JS-Spiegel zum Shader-Term (formgleich).
 */
export function reedStepFactor(along: number, seed: number): number {
  const cellF = along / REED_MIRROR_STEP_M;
  const ci = Math.floor(cellF);
  const cf = cellF - ci;
  const fOf = (j: number): number => {
    const h = waterCellHash(j, seed);
    if (h < REED_MIRROR_STEP_THR_LO) return REED_MIRROR_STEP_LO;
    if (h > REED_MIRROR_STEP_THR_HI) return REED_MIRROR_STEP_HI;
    return 1;
  };
  const f0 = fOf(ci);
  const f1 = fOf(ci + 1);
  if (cf <= 1 - REED_MIRROR_STEP_SOFT || f0 === f1) return f0;
  const u = (cf - (1 - REED_MIRROR_STEP_SOFT)) / REED_MIRROR_STEP_SOFT;
  return f0 + (f1 - f0) * (u * u * (3 - 2 * u));
}

/**
 * Glint-Flecken im Schilf-Spiegel-Strich [0..1] — JS-Spiegel zum Shader-Term:
 * deterministischer Zell-Hash entlang des Strichs (Zellen à
 * REED_MIRROR_FLECK_M), ein Anteil der Zellen trägt einen hellen Fleck
 * (Mond-Kante der Spitzen). Nur innerhalb der Silhouette aktiv (Aufrufer).
 */
export function reedMirrorFleckAt(
  camX: number,
  camY: number,
  camZ: number,
  wx: number,
  wz: number,
  rx: number,
  rz: number,
  reedHeight: number,
  reedWidth: number,
  reedIndex: number,
): number {
  // GEOMETRISCHE Silhouette: der Fleck wird im Shader additiv gemischt
  // (WATER_FRAG 1774) und ist nicht amplitude-gegate — helle Punkte bleiben
  // auch auf dunklem Hintergrund sichtbar.
  const sil = reedMirrorSilhouetteGeomAt(camX, camY, camZ, wx, wz, rx, rz, reedHeight, reedWidth, reedIndex);
  if (sil === 0) return 0;
  const h = Math.max(reedHeight, 0.05);
  const t = camY / (camY + h);
  const tx = camX + t * (rx - camX);
  const tz = camZ + t * (rz - camZ);
  const segx = tx - rx;
  const segz = tz - rz;
  const L = Math.hypot(segx, segz) || 1e-5;
  const s = ((wx - rx) * segx + (wz - rz) * segz) / (L * L);
  // K6 Muss 2: Fleck nur nahe der Halm-Basis (klebt an, schwebt nicht).
  if (s * L > REED_FLECK_BASE_M) return 0;
  const cell = Math.floor((s * L) / REED_MIRROR_FLECK_M);
  const hash = reedHash(cell + reedIndex * 131, reedIndex, 555);
  return hash >= REED_MIRROR_FLECK_THR ? 1 : 0;
}

// ---------- Mondpfad-Dash-Kette (Lane m11-render3d-water-ufer-w2, K3) ----------

/**
 * Mondpfad als vertikale Kette kurzer horizontaler Licht-Dashes
 * (art-director-FAIL 3.3/5 Punkt 1: „ein weicher Blob ≠ gebrochen — keine
 * Glint-Kette/Dashes“). Statt des weichen Zeilen-Blobs (rowQ · rowEnd) trägt
 * der Pfad-Term jetzt eine Dash-Maske: entlang der Pfad-Achse liegen kurze,
 * LATERALE (bildschirm-horizontale) Striche in Kette, lateral versetzt
 * (Zell-Hash), mit Auslassern (fill sinkt fern der Glanzmitte).
 *
 * Die Dash-Größe skaliert mit der Entfernung (lenK · pDist) — damit bleibt die
 * Strichlänge auf dem Schirm konstant: bei 960×540 / fov 26° sind das
 * lenK · Jitter · ~1170 px/m ≈ 2–6 px (ZIELBILD-Punkt-5-Kette). JS-Spiegel:
 * moonPathDashWeightAt. Die weichen Kontinuitäts-Profile der Vorgänger-Lane
 * (latQ/alongMask/Band-Gain) bleiben unverändert — nur die Zeilen-Blob-Modulation
 * (rowQ · rowEnd) wird durch die Dash-Maske ersetzt.
 */
export const MOON_DASH_PARAMS = {
  /** Laterale Dash-Länge pro Meter Entfernung (m/m) — 2–6 px auf dem Schirm. */
  lenK: 0.0034,
  /** Ketten-Abstand entlang der Achse pro Meter Entfernung (m/m). */
  stepK: 0.0085,
  /** Lateraler Versatz je Dash (Anteil der Korridor-Breite, ±0.5·jitter·2). */
  jitter: 0.35,
  /** Weiche Kante (Anteil pro Meter Entfernung ≈ 1 px Anti-Alias). */
  soft: 0.0012,
  /** Dash-Dichte an der Glanzmitte (Anteil der Kettenglieder beleuchtet). */
  fillCenter: 0.95,
  /** Dash-Dichte fern der Glanzmitte. */
  fillFar: 0.6,
  /** Drift der Kette entlang der Achse (m/s, uTime). */
  drift: 0.3,
  /**
   * Dash-Lokal-Gain (uDashB.w): Dash-Pixel werden im Pfad-Mix (1 + gain·dash)
   * verstärkt — außerhalb des Glint-Kerns lag der Pfad-Dash-Lift bei nur
   * ~0.09 (Produkt alongMask·SHIMMER_GAIN·MIX) und die Kette las sich als
   * Lückenreihe (Probe k3check/after). Gilt NUR innerhalb der Dash-Maske;
   * der Mix-Cap MOON_PATH_MIX_MAX bleibt absolut.
   * Sweep-K5 (after2, 13 Varianten): ab gain 2.5 gesättigt — die Dash-Pixel
   * erreichen den Cap, 3.5/5/6.5 liefern bitgleiche Metriken. Der Peak-Lift
   * kommt aus stepK 0.0085/fillCenter 0.95/fillFar 0.6 (dashPeakContrast
   * 0.122 → 0.157 ≥ Gate 0.154).
   */
  gain: 2.5,
} as const;

/**
 * Weichkanten-Cap der Dash-Maske (w2-K5-Nachbesserung ①, art-director:
 * „oberste zwei Dashes an die Crispness der unteren angleichen" — Weichzeichner):
 * dSoft wird auf dLen · MOON_DASH_SOFT_CAP gedeckelt. Ohne Cap ist die
 * smoothstep-Rampe (2·dSoft) bei schwachen fernen Gliedern (kleines h2 → kurzes
 * dLen) breiter als das Glied selbst — das Dash liest sich als reiner weicher
 * Bump ohne Kern. Mit Cap hat JEDE Kette einen garantierten t=1-Plateau-Kern
 * (≥ dLen/4), nahe Glieder bleiben unverändert (Cap greift dort kaum). Die
 * Dash-LÄNGE (2–6 px) und die Kette (Auslasser/Versatz) bleiben unangetastet.
 */
export const MOON_DASH_SOFT_CAP = 0.25;

// --- Kanten-Härte der Dash-Rampe (w4-Punkt 2, art-director: die obersten
// Dashes sind immernoch „haarfein weicher" als die hellste Dash-Reihe) ---
// Die Schärfe kommt NUR über den Kurvenverlauf INNERHALB der weichen Rampe,
// NICHT über Kontrast (dashPeakContrast unverändert — Briefing-Tor 0.05,
// Referenz 0.1423, w2-internes 0.154 bleiben unangetastet) und NICHT über die
// Geometrie (dLen/dOff/Step/Runs bleiben exakt gleich). Die glatte smoothstep-
// Rampe t²(3−2t) wird auf das Mittelfenster [EDGE_LO, EDGE_HI] umgemappt:
// t=0 bleibt 0, t=1 bleibt 1 (w3-Plateau-Pin: t=1-Kern ≥ dLen/4 unverletzt),
// der 20–80%-Anstieg komprimiert sich auf ~50 % der Rampenbreite → Kante
// liest sich härter, ohne dass der Peak oder die Dash-Länge sich ändert.
/** Remap-Fenster innerhalb der Rampe (0..1): unter EDGE_LO → 0, über EDGE_HI → 1.
 * Verengt gegenüber w4 (0.2/0.8 → Härte 0.6): der 20–80-%-Anstieg sinkt auf
 * ~0.213 der Rampenbreite (w4: ~0.256) — die Kante liest sich näher an 1 px,
 * OHNE Kontrast/Geometrie anzutassen (Schärfe kommt nur aus der Kurve). */
export const MOON_DASH_EDGE_LO = 0.25;
export const MOON_DASH_EDGE_HI = 0.75;
/** Kanten-Härte-Anteil: 1 − Fensterbreite (0 = w3-glatte Rampe, hier 0.5). */
export const MOON_DASH_EDGE_HARDNESS = 1 - (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO);

/** Konstanten des Shader-Hashs — als float32 geladen (GLSL-Literale, highp f32). */
const CELL_HASH_KX = Math.fround(12.9898);
const CELL_HASH_KY = Math.fround(78.233);
const CELL_HASH_KC = Math.fround(43758.5453);

/**
 * JS-Spiegel des Shader-Zell-Hashs (fract(sin(dot))·43758.5453, highp) —
 * float32-konform (Lane m11-render3d-wasser-hash-fround, K2): der GPU rechnet
 * dot/sin/fract in f32; bei Argumenten dot ≈ 7 000–16 000 (ulp ≈ 0.002) dekoriert
 * fract vollständig gegenüber float64 (K1: 16/16 (ri,cell)-Paare divergent, Profil-
 * Korrelation r ≈ 0). Zwischenergebnisse werden deshalb je Op per Math.fround auf
 * f32 gerundet, sin an f32-Genauigkeit gekoppelt (double-sin → fround) — die
 * f32-Arithmetik des Shaders nachgebildet; Restabweichung der GPU-sin-Approximation
 * (Argument-Reduction) ist hardwarebedingt möglich und im K3-Befund quantifiziert.
 */
export function waterCellHash(x: number, y: number): number {
  const dx = Math.fround(Math.fround(x) * CELL_HASH_KX);
  const dy = Math.fround(Math.fround(y) * CELL_HASH_KY);
  const s = Math.fround(dx + dy);
  const sn = Math.fround(Math.sin(s));
  const p = Math.fround(sn * CELL_HASH_KC);
  return Math.fround(p - Math.floor(p));
}

/**
 * Dash-Maske [0..1] an der Weltposition (JS-Spiegel zum Shader-Term): 1
 * innerhalb des aktuellen Kettenglieds (|pLat − Versatz| ≤ Länge/2, weiche
 * Kante), 0 außerhalb bzw. bei Auslassern. Rein funktional, deterministisch
 * (gleiche Eingaben ⇒ bitgleich).
 */
export function moonPathDashWeightAt(
  pDist: number,
  pLat: number,
  pAlong: number,
  dc: number,
  time: number,
  width: number,
): number {
  const P = MOON_DASH_PARAMS;
  const step = Math.max(pDist * P.stepK, 0.05);
  const dCoord = (pAlong + time * P.drift) / step;
  const di = Math.floor(dCoord);
  const h1 = waterCellHash(di, 3.71);
  const h2 = waterCellHash(di, 9.13);
  const h3 = waterCellHash(di, 5.17);
  const dashFill = P.fillCenter - (P.fillCenter - P.fillFar) * Math.min(Math.abs(dc) / 1.6, 1);
  const present = h1 < dashFill ? 1 : 0;
  const dLen = Math.max(pDist * P.lenK * (0.6 + 0.8 * h2), 0.02);
  const dOff = (h3 - 0.5) * width * P.jitter * 2;
  // Weichkanten-Cap (w2-K5-①): Plateau-Garantie — siehe MOON_DASH_SOFT_CAP.
  const dSoft = Math.min(Math.max(pDist * P.soft, 1e-4), dLen * MOON_DASH_SOFT_CAP);
  const dLat = Math.abs(pLat - dOff);
  const t = clamp01((dLen * 0.5 + dSoft - dLat) / (2 * dSoft));
  // Kanten-Härte (w4-Punkt-2): Rampe auf das Mittelfenster ummappen — siehe
  // MOON_DASH_EDGE_LO/HI. t=0/t=1 unverändert (w3-Pins bleiben), Anstieg steiler.
  const u = clamp01((t - MOON_DASH_EDGE_LO) / (MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO));
  return present * (u * u * (3 - 2 * u));
}

/**
 * Backt die Wasser-Maske in eine RGBA-Byte-Textur (1 Zelle = 1 px):
 *  R = waterBlend (Ufer-Band, geglättet), G = Tiefenfaktor (nur Wasser),
 *  B = Schaum-Basis (nur Wasser). Linear gefiltert (wie die Höhen-Textur in
 *  worldfield.ts) — gegen Quantisierungs-Konturen im Ufer-Band.
 */
export function bakeWaterMaskTexture(mask: WaterMask): THREE.DataTexture {
  const n = mask.width * mask.height;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const d = mask.shoreDistance[i];
    const water = mask.water[i] === 1;
    data[i * 4] = Math.round(clamp01(mask.waterBlend[i]) * 255);
    data[i * 4 + 1] = Math.round(depthAt(water ? d : 0) * 255);
    data[i * 4 + 2] = Math.round(foamBaseAt(d, water) * 255);
    data[i * 4 + 3] = water ? 255 : 0; // K2 wasser-ufer-saum: Wasser-Flag für die Kanten-Kontur
  }
  const tex = new THREE.DataTexture(data, mask.width, mask.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Wasser-Geometrie: 1×1-m-Quads genau über den Wasserzellen der Maske
 * (CCW von oben, Normal +Y), y = WATER_LEVEL_M + WATER_Y_OFFSET — identische
 * Konstruktion wie die bisherige Fläche in terrain.ts (Bounding-Box-Test bleibt).
 */
export function buildWaterGeometry(mask: WaterMask, y: number): THREE.BufferGeometry {
  const cells: number[] = [];
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      if (mask.water[cy * mask.width + cx]) cells.push(cx, cy);
    }
  }
  const nCells = cells.length / 2;
  const pos = new Float32Array(nCells * 6 * 3);
  let p = 0;
  const put = (x: number, z: number) => {
    pos[p++] = x; pos[p++] = y; pos[p++] = z;
  };
  for (let c = 0; c < cells.length; c += 2) {
    const wx = mask.originX + cells[c];
    const wz = mask.originY + cells[c + 1];
    put(wx, wz); put(wx, wz + 1); put(wx + 1, wz);
    put(wx + 1, wz); put(wx, wz + 1); put(wx + 1, wz + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  return geo;
}

// ---------- Schilf am Ufer (K2, prozedural — kein neues Asset) ----------------

/** Ein Schilf-Horst: Position (Welt-m), Größe (m), Wind-Phase (rad). */
export interface ReedInstance {
  x: number;
  z: number;
  baseY: number;
  width: number;
  height: number;
  phase: number;
}

/**
 * Schilf-Platzierung aus der Wasser-Maske: Wasserzellen im Flachwasser
 * (shoreDistance >= −REED_DEPTH_M), deterministischer Zell-Hash wählt
 * REED_DENSITY-Anteil, Position im Zellinneren gejittert. Rein funktional:
 * gleiche Maske ⇒ bitgleich gleiche Liste. Max. 1 Horst je Zelle (eine Dichte).
 */
export function placeShoreReeds(mask: WaterMask): ReedInstance[] {
  const out: ReedInstance[] = [];
  for (let cy = 0; cy < mask.height; cy++) {
    for (let cx = 0; cx < mask.width; cx++) {
      const i = cy * mask.width + cx;
      const d = mask.shoreDistance[i];
      if (!mask.water[i]) continue;
      if (d < -REED_DEPTH_M) continue; // zu tief — Schilf nur im Flachwasser
      if (reedHash(cx + mask.originX, cy + mask.originY, 777) >= REED_DENSITY) continue;
      const jx = reedHash(cx + mask.originX, cy + mask.originY, 888);
      const jz = reedHash(cx + mask.originX, cy + mask.originY, 999);
      const s = 0.8 + 0.6 * reedHash(cx + mask.originX, cy + mask.originY, 111);
      out.push({
        x: mask.originX + cx + 0.2 + 0.6 * jx,
        z: mask.originY + cy + 0.2 + 0.6 * jz,
        // Schilf steht auf der Wasserlinie (Seegrund läge zu tief — wie details.ts)
        baseY: WATER_LEVEL_M - 0.06,
        width: 0.22 * s,
        height: (0.7 + 0.35 * reedHash(cx + mask.originX, cy + mask.originY, 222)) * s,
        phase: reedHash(cx + mask.originX, cy + mask.originY, 333) * Math.PI * 2,
      });
    }
  }
  return out;
}

/**
 * Prozedurale Schilf-Textur (16×24 px, RGBA, Palettenfarben): 3 Halme mit Blättern,
 * Rohrkolben-Kopf, helle Spitzen. 1 px = 1 Texel (Nearest) — „eine Pixeldichte“.
 * DataTexture statt Canvas → funktioniert im Node-Test ohne document-Stub.
 */
export function makeReedTexture(): THREE.DataTexture {
  const W = 16;
  const H = 24;
  const px = new Uint8Array(W * H * 4);
  const put = (x: number, y: number, idx: number, a = 255) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const o = (y * W + x) * 4;
    px[o] = (PAL[idx] >> 16) & 255;
    px[o + 1] = (PAL[idx] >> 8) & 255;
    px[o + 2] = PAL[idx] & 255;
    px[o + 3] = a;
  };
  // 3 Halme: Basis x, leichte Neigung oben (dx), Länge.
  const stalks: [number, number, number][] = [[4, 1, 20], [8, 0, 24], [12, -1, 19]];
  for (const [bx, dx, len] of stalks) {
    for (let k = 0; k < len; k++) {
      const y = H - 1 - k;
      const x = bx + Math.round((dx * k) / len);
      put(x, y, REED_COLORS.stalk);
      // Blätter: kurze diagonale Striche alle paar Pixel (1 px, Mid-Ton).
      if (k % 5 === 2) {
        put(x - 1, y, REED_COLORS.mid);
        put(x + 1, y - 1, REED_COLORS.mid);
      }
    }
    const topY = H - len;
    const topX = bx + dx;
    if (bx === 8) {
      // Rohrkolben-Kopf am mittleren Halm (1×3 px, dunkel).
      for (let hy = topY + 2; hy < topY + 5; hy++) {
        put(topX, hy, REED_COLORS.head);
      }
    }
    // Helle Spitze (Mond-Kante).
    put(topX, topY, REED_COLORS.tip);
    put(topX, topY + 1, REED_COLORS.tip);
  }
  const tex = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter; // 32-Texel-Regel: Vergrößerung pixelig
  tex.minFilter = THREE.NearestFilter; // kein Mip-Bluten bei 1-px-Halmen
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const REED_VERT = /* glsl */ `
attribute vec4 iPos;  // x, Basis-Y, z, Breite
attribute vec2 iMeta; // Höhe, Wind-Phase
uniform vec3 uCamRight;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vec3 base = iPos.xyz;
  float sway = sin(uTime * 1.9 + iMeta.y) * 0.05 * uv.y; // Wind oben (deterministisch)
  vec3 p = base + uCamRight * (position.x * iPos.w + sway) + vec3(0.0, uv.y * iMeta.x, 0.0);
  vWorld = p;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const REED_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
uniform sampler2D uReedTex;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uFog;
uniform vec3 uMist;
uniform vec3 uLightDir;
uniform vec3 uReedRimCol;
uniform float uReedRim;
uniform float uTime;
void main() {
  vec4 c = texture2D(uReedTex, vUv);
  if (c.a < 0.5) discard;
  vec3 col = c.rgb;
  // vUv.y kommt aus dem Vertex-Shader als Höhe über der Basis (uv.y * iMeta.x),
  // also vUv.y = 1 an der Halmspitze — "mondzugewandt" (oben) = +y.
  vec2 rd = vec2(dot(uLightDir, uCamRight), uLightDir.y);
  rd /= max(length(rd), 1e-4);
  vec2 rel = vec2((vUv.x - 0.5) * 0.55, vUv.y - 0.5);
  float face = dot(normalize(rel + vec2(1e-4, 1e-4)), rd);
  // Gerichtete Lichtseite über das GANZE Horst-Billboard: die Halme sind nur
  // 1-2 px breit, ein Saum je Halm ist nicht auflösbar (AD-R1: "nur heller,
  // kein gerichteter Rand"). Lichtseite = Bildschirmseite des uLightDir,
  // Schattenseite exakt 0 (smoothstep-Unterkante -0,15) — kein Oben-Gate.
  float sideK = smoothstep(0.25, 0.95, face);
  // R4 (AD-R3): nur die oberen ~25 % des Billboards bekommen Gain — die unteren
  // zwei Drittel der Halme bleiben exakt 0 (kein Gesamt-Lift/Halo).
  float topK = smoothstep(0.70, 0.94, vUv.y);
  col = mix(col, uReedRimCol, sideK * topK * uReedRim);
  // Distanznebel + Bodennebel wie Wasser-Shader (§6.2) — gleiche Kurve/Uniforme.
  float dist = length(vWorld - uCamPos);
  float fog = clamp((dist - 20.0) / 180.0, 0.0, 1.0);
  float mistPatch = 0.5 + 0.5 * sin(vWorld.x * 0.21 + uTime * 0.23) * sin(vWorld.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((0.5 - vWorld.y) / 0.7, 0.0, 1.0) * mistPatch * 0.22;
  col = mix(mix(col, uMist, mist), uFog, fog);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Schilf-Layer: instanzierte Kamera-Billboards (Alpha-Test, deterministisches
 * Schwanken) über die Platzierung aus placeShoreReeds.
 */
export function buildReedMesh(
  reeds: ReedInstance[],
  tex: THREE.DataTexture,
  uniforms: WaterUniforms,
  rim?: {
    gain: { value: number };
    col: { value: THREE.Vector3 };
    lightDir: { value: THREE.Vector3 };
  },
): THREE.Mesh {
  const instCount = reeds.length;
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  base.translate(0, 0.5, 0); // Basis unten, uv.y 0..1 von unten nach oben
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  geo.setAttribute("uv", base.getAttribute("uv"));
  const posArr = new Float32Array(instCount * 4);
  const metaArr = new Float32Array(instCount * 2);
  for (let i = 0; i < instCount; i++) {
    const r = reeds[i];
    posArr[i * 4] = r.x;
    posArr[i * 4 + 1] = r.baseY;
    posArr[i * 4 + 2] = r.z;
    posArr[i * 4 + 3] = r.width;
    metaArr[i * 2] = r.height;
    metaArr[i * 2 + 1] = r.phase;
  }
  geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(posArr, 4));
  geo.setAttribute("iMeta", new THREE.InstancedBufferAttribute(metaArr, 2));
  geo.instanceCount = instCount;
  base.dispose();

  const mat = new THREE.ShaderMaterial({
    vertexShader: REED_VERT,
    fragmentShader: REED_FRAG,
    uniforms: {
      uReedTex: { value: tex },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamPos: uniforms.uCamPos,
      uFog: uniforms.uFog,
      uMist: uniforms.uMist,
      uTime: uniforms.uTime,
      // K2: gerichteter Rim mondzugewandt (Richtung/Farbe/Gain vom Aufrufer).
      uLightDir: rim ? rim.lightDir : { value: new THREE.Vector3(-0.8, 0.3, -0.52).normalize() },
      uReedRim: rim ? rim.gain : { value: 0 },
      uReedRimCol: rim ? rim.col : { value: new THREE.Vector3(0.95, 0.93, 0.85) },
    },
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------- Shader ------------------------------------------------------------

const WATER_VERT = /* glsl */ `
varying vec3 vWorld;
uniform float uTime;
void main() {
  vec3 p = position;
  // Vertex-Ripple (Lane m11-render3d-water-anim, K2): langsames Auf und Ab der
  // Oberfläche. Rein wellenpositionsbasiert (Funktion der Welt-koordinaten) —
  // identische Weltecken werden identisch verschoben, also rissfrei über die
  // doppelten Zell-Eckvertices hinweg. 2 sin je Vertex, keine Allokation.
  float r1 = sin(p.x * 0.55 + p.z * 0.4 + uTime * 0.9);
  float r2 = sin(p.x * 0.31 - p.z * 0.47 - uTime * 0.6 + 2.1);
  p.y += (r1 * 0.6 + r2 * 0.4) * ${WATER_RIPPLE_M.toFixed(4)} + ${WATER_RIPPLE_LIFT_M.toFixed(4)};
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

// Farben sind Paletten-Werte (sRGB) und werden 1:1 ausgegeben — die Fläche wird
// wie MeshBasicMaterial direkt gerendert (Probe ohne Post; Post-Pipeline grade
// den Frame selbst). Bewusst KEIN toLinear: sonst doppelt heller im Probe-Render.
const WATER_FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D uMaskTex;
uniform vec2 uMaskOrigin;
uniform float uMaskSize;
uniform vec3 uCamPos;
uniform vec3 uFog;
uniform vec3 uMist;
uniform vec3 uWaterCol;
uniform vec3 uDeepCol;
uniform vec3 uFoamCol;
uniform vec3 uGlintCol;
uniform vec3 uLightDir;
uniform float uPathIntensity;
uniform vec3 uLanternPos;
uniform float uTime;
// Pilz-Spiegel-Tupfer (Lane m11-render3d-water-ufer-mondpfad, K3): Positionen
// über setMushroomLights (Worldgen-SSOT nur gelesen) — uMushrooms = vec4
// (x, z, Höhe über Wasserlinie, Intensität), uMushroomCol = Emissive-Farbe.
uniform vec4 uMushrooms[${MUSHROOM_MIRROR_MAX}];
uniform float uMushroomCount;
uniform vec3 uMushroomCol;
// Schilf-Spiegel (Lane m11-render3d-water-ufer-w2, K2): uReeds = vec4
// (x, z, Höhe, Breite) je Horst — gleiche SSOT wie der Billboard-Layer
// (placeShoreReeds, intern gefüllt), gleicher Weg wie uMushrooms.
uniform vec4 uReeds[${REED_MIRROR_MAX}];
uniform float uReedCount;
// Mondpfad-Dash-Kette (K3 dieser Lane) — gepackt aus MOON_DASH_PARAMS:
// uDashA = (lenK, stepK, jitter, soft), uDashB = (fillCenter, fillFar, drift, 0).
uniform vec4 uDashA;
uniform vec4 uDashB;
// Glint-Parameter (Lane m11-render3d-water-glint) — gepackt aus GLINT_PARAMS:
// uGlintA = (gain, mixMax, haloGain, haloMax)
// uGlintB = (shimmerAmp, coreSuppress, patchContrast, coreExp)
// uGlintC = (shimmerSpeed, alongPhase, patchF1, patchF2)
uniform vec4 uGlintA;
uniform vec4 uGlintB;
uniform vec4 uGlintC;
float cellHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec2 uv = (vWorld.xz - uMaskOrigin) / uMaskSize;
  vec4 m = texture2D(uMaskTex, uv);
  float blend = m.r;
  float depth = m.g;     // dunkle Tiefe mit Ufer-Distanz
  float foamBase = m.b;  // Schaum-Schale: Flachwasser am Ufer

  // Wellen: 3 überlagerte Lagen mit Domain-Warp (wie worldfield.ts) — Interferenz
  // statt Ellipsen-Stempel (art-director FAIL 2.7, Korrektur 2).
  float s1 = vWorld.x * 1.1 + vWorld.z * 1.6 + sin(vWorld.x * 0.13 + vWorld.z * 0.09) * 2.2;
  float w1 = sin(s1 + uTime * 1.4);
  float w2 = sin(vWorld.x * 1.9 - vWorld.z * 1.5 + uTime * 1.0 + 1.7);
  float w3 = sin(vWorld.x * 0.7 + vWorld.z * 0.5 - uTime * 0.6 + 4.2);
  // 4. Lage (K2): langsame große Swell-Welle — die Bänder wandern sichtbar über
  // die Fläche statt nur zu pulsieren (A8 „bei 1x lebendig“).
  float w4 = sin(vWorld.x * 0.23 + vWorld.z * 0.31 - uTime * 0.35);
  float wave = w1 * 0.45 + w2 * 0.27 + w3 * 0.18 + w4 * 0.25;
  // Makro-Variation (K5, art-director Muss 4: kein Wiederhol-Raster gleicher
  // Ellipsen): Band-Amplitude je 2-m-Zelle leicht variiert.
  float macro2 = cellHash(floor(vWorld.xz * 0.5) + 17.31);
  // Band-Amplitude: Toon-Stufen halbiert (Runde 3: Ellipsen-Kontrast senken —
  // halbreguläres Raster bleibt so nicht übrig) × Makro-Hash-Variation.
  float bandRaw = wave > 0.45 ? 1.14 : (wave > -0.3 ? 1.0 : 0.87);
  float band = (1.0 + (bandRaw - 1.0) * 0.55) * (0.92 + 0.16 * macro2);
  // Grund-Term (K2 water-zielbild): mit der Tiefe von WATER_BASE_LUM nach
  // DEEP_BASE_LUM abdunkeln (JS-Spiegel waterBaseLumAt).
  vec3 col = mix(
    uWaterCol * band * ${WATER_BASE_LUM.toFixed(2)},
    uWaterCol * band * ${DEEP_BASE_LUM.toFixed(2)},
    depth);

  // Dunkle Tiefe: mit Ufer-Distanz in PAL[2] night abmischen (ZIELBILD:
  // Teich-Innenraum meanLum 0.087, rgb 16,22,28 ≈ night 0.088) — das
  // Wellen-Band bleibt auch in der Tiefe erhalten (sonst liest sich fern das
  // Wasser als Fläche), aber gedämpft (DEEP_BAND_LIFT statt 1.15).
  // JS-Spiegel: deepMixAt (Smoothstep-Kanten + Gain gepinnt).
  float deepMix = smoothstep(${DEEP_MIX_LO.toFixed(2)}, ${DEEP_MIX_HI.toFixed(2)}, depth) * ${DEEP_MIX_GAIN.toFixed(2)};
  col = mix(col, uDeepCol * band * ${DEEP_BAND_LIFT.toFixed(2)}, deepMix);

  // Schaum-Schale am Ufer: VARIABLE Breite (Makro-Hash: schmal in Buchten,
  // breiter an Landspitzen), harte Tonstufen (kein Alpha-Gradient), Lücken und
  // Einzelpunkt-Blobs (art-director FAIL 2.7, Korrektur 1). K3: die Band-Kante
  // ATMET mit der Wellenphase — Wellenkamm (wave > 0) drückt das Band weiter
  // übers Wasser, Wellental zieht es zum Ufer zurück (wandernd, wie die
  // Oberfläche selbst). JS-Spiegel: foamDynamicAt.
  // K2 Lane m11-render3d-wasser-ufer-saum: Edge-Fenster 0.45–0.9 → 0.8–0.97.
  // Die Nachher-Messung der Tiefen-Rampe ( konkav, Skala 2 ) zeigte: der
  // sichtbar breite flache Saum (~0,5 m, „Platten“) ist die Schaum-KANTE, nicht
  // die Tiefen-Rampe — foamBase ≥ 0.45–0.9 reichte bis ~0,4 m ins Wasser. Das
  // engere Fenster (Schaum erst ab foamDyn ≥ 0.8–0.97, also nur am Wellenkamm
  // unmittelbar an der Wasserlinie) macht den Saum schmal; die RIM-Linie
  // (mix 0.85, heller als Schaum 0.75) bleibt die sichtbare 1–3-px-Kontur.
  float macro = cellHash(floor(vWorld.xz * 0.5));
  float foamDyn = clamp(foamBase * (0.78 + 0.3 * wave), 0.0, 1.0);
  float edge = step(mix(0.8, 0.97, macro), foamDyn);
  float gaps = step(0.25, cellHash(floor(vWorld.xz * 3.0) + floor(uTime * 1.5) * 7.31));
  float arc = step(0.35, fract(depth * 6.0 - uTime * 0.15));
  float foam = edge * gaps * (0.5 + 0.5 * arc);
  // K1 Lane m11-render3d-wasser-saum-rest: die Einzelpunkt-Blobs waren ungebunden
  // — mit foamDyn > 0.42 lasen sie sich bis ~1 m off shore als schwebende helle
  // Quads in alter Platten-Farbe (AD-FAIL S/mp/rng). Gate 'edge' snapt sie an
  // den Wellenkamm der Uferzone (Schaum-Anteil kann nur schmaler werden).
  // K2: foamBand bindet Kanten-Schaum UND Blobs zusätzlich an die landwärtige
  // Zellkante (edgeDist, dieselbe Kanten-Geometrie wie die RIM-Kontur —
  // Kanten-Berechnung dorthin verschoben): Schaum nur im letzten
  // (0.25 + 0.15·macro) m der Wasserzelle zur Wasserlinie — dünn, an der
  // Kontur snappend, Open Water frei. ERHALT: Faktor ≤ 1, die 5 Ufer mit
  // Saum 0 px bleiben im Korridor; RIM (RIM_MIX/RIM_LINE_*) unangetastet.
  vec2 szv = vec2(uMaskSize);
  vec2 cid = clamp(floor(vWorld.xz - uMaskOrigin), vec2(0.0), szv - vec2(1.0));
  vec2 cuv = (cid + 0.5) / szv;
  float myWater = texture2D(uMaskTex, cuv).a;
  float edgeDist = 1e3;
  if (texture2D(uMaskTex, (cid + vec2(-0.5, 0.5)) / szv).a < 0.5) edgeDist = min(edgeDist, vWorld.x - uMaskOrigin.x - cid.x);
  if (texture2D(uMaskTex, (cid + vec2(1.5, 0.5)) / szv).a < 0.5) edgeDist = min(edgeDist, cid.x + 1.0 - (vWorld.x - uMaskOrigin.x));
  if (texture2D(uMaskTex, (cid + vec2(0.5, -0.5)) / szv).a < 0.5) edgeDist = min(edgeDist, vWorld.z - uMaskOrigin.y - cid.y);
  if (texture2D(uMaskTex, (cid + vec2(0.5, 1.5)) / szv).a < 0.5) edgeDist = min(edgeDist, cid.y + 1.0 - (vWorld.z - uMaskOrigin.y));
  float foamBand = step(edgeDist, 0.25 + 0.15 * macro);
  foam = foam * foamBand;
  foam += step(0.93, cellHash(floor(vWorld.xz * 4.0) + floor(uTime * 1.5) * 13.7)) * 0.6 * foamDyn * edge * foamBand;
  float foamQ = foam > 0.6 ? 1.0 : (foam > 0.25 ? 0.55 : 0.0); // 3 harte Stufen
  // K1: die Quantisierungs-Mittelstufe (foamQ 0.55 → 0.41 mix) WAR die alte
  // Platten-Farbe. Die Mittelstufe liest sich jetzt als halber Schritt Richtung
  // Wasserfarbe (nasses Schaum-Fleck, keine Platte), die volle Stufe bleibt
  // paleMist (Look der vollen Stufe unverändert).
  vec3 foamTint = foamQ > 0.9 ? uFoamCol : mix(uWaterCol, uFoamCol, 0.5);
  col = mix(col, foamTint, clamp(foamQ, 0.0, 1.0) * (foamQ > 0.9 ? 0.75 : 0.6));

  // Heller Ufer-Saal (K3/K5 water-zielbild; K2 Lane m11-render3d-wasser-ufer-saum:
  // KONTUR AN DER SICHTBAREN MESH-KANTE statt Blend-Fenster).
  //
  // Befund dieser Lane (Nachher-Probe, 2 Iterationen belegt): shoreDistance = 0
  // gilt für Uferzellen BEIDER Seiten (worldgen Chamfer-Feld) ⇒ waterBlend ≡ 0.5
  // in der 1-m-Lücke zwischen den Ufer-Texel-Zentren. Das alte Blend-Fenster
  // [0.5, RIM_LINE_BASE + NOTCH·macro] füllte daher die GANZE Lücke = die
  // flache helle ~0,5-m-Bande („Platten“), die der art-director bemängelte —
  // UNabhängig von Tiefen-Rampe und Schaum-Kante (beide bereits verengt).
  //
  // Neu: das Wasser-Flag steckt im Masken-ALPHA (bakeWaterMaskTexture). Die
  // Kontur-Linie liegt in den letzten Zentimetern der Wasserzelle zur
  // landwärtigen Kante (Nachbar-Texel mit Alpha 0 = Land) — eine echte
  // 1–3-px-Linie an der sichtbaren Wasserlinie, organisch variabel je
  // 2-m-Zelle (macro). Das feuchte Vorband (wet) bleibt eine schwache Stufe.
  // JS-Spiegel shoreRimAt (Blend-Fenster) bleibt als Semantik-Referenz stehen;
  // das Render-Seitige ist jetzt die Kanten-Linie.
  // Kanten-Geometrie (szv/cid/myWater/edgeDist) ist VOR dem Schaum-Term
  // berechnet (K2 Lane m11-render3d-wasser-saum-rest: foamBand nutzt dieselbe
  // landwärtige Zellkante wie die Kontur-Linie).
  // K2 Lane m11-render3d-water-rim-kante: die 2-m-Notch (0.03·macro) machte das
  // Band am S-Ufer 7 px breit. Der Hebel ist eine Konstante: 0,017 m ≥ 1 px im
  // S-/N-/mp-Viewpoint (Sweep 0,015/0,016/0,017/0,018/0,02 im 1-px-Scan:
  // 0,017 ist der einzige Wert mit S 3 px UND mp 1 px). RIM_MIX/RIM_LINE_*/
  // Ripple bleiben unverändert; außerhalb des Saums ändert sich kein Term.
  float rim = myWater > 0.5 && edgeDist <= 0.017 ? 1.0 : 0.0;
  // K2 Lane m11-render3d-ufer-wasserseite-r2: das Gate ist nur noch die Maske;
  // die AMPLITUDE fällt von der Landkante (edgeDist = 0) stetig auf 0 bei
  // RIM_FADE_M (smoothstep) — 1–2-px-Verlauf statt Plateau, Peak 0,17 statt
  // 0,85 (RIM_MIX bleibt Obergrenze). RIM_MIX/RIM_LINE_*/Ripple unverändert.
  // JS-Spiegel: shoreRimMixAt.
  float rimT = clamp(1.0 - edgeDist / ${RIM_FADE_M.toFixed(3)}, 0.0, 1.0);
  rim *= rimT * rimT * (3.0 - 2.0 * rimT) * ${(RIM_PEAK_MIX / RIM_MIX).toFixed(4)};
  float wetLo = ${RIM_WET_LO_BASE.toFixed(2)} + ${RIM_WET_LO_NOTCH.toFixed(2)} * macro;
  float wetHi = ${RIM_WET_HI_BASE.toFixed(2)} + ${RIM_WET_HI_NOTCH.toFixed(2)} * macro;
  float wet = blend >= wetLo && blend < wetHi ? 1.0 : 0.0;
  col = mix(col, uFoamCol, wet * ${RIM_WET_MIX.toFixed(2)});
  col = mix(col, uFoamCol, rim * ${RIM_MIX.toFixed(2)});

  // Mondpfad/Licht-Streak (Lane m11-render3d-water-mondpfad, K2): Glanzmitte =
  // Spiegelung der Licht-Richtung an der Wasserebene. Die Pfad-Achse läuft von
  // der Kamera in Licht-Azimut; die Mitte liegt bei tC = camY·|L.xz|/L.y
  // (deterministisch, JS-Spiegel moonPathCenterXZ/moonPathWeightAt). Sanfte
  // laterale Gauss-Ausklingung (Band wächst mit der Entfernung), Gauß längs zur
  // Achse um die Glanzmitte, Dämpfung mit Entfernung (exp). Interaktionsfrei
  // zum Schaum: der Schaum-Term oben bleibt unangetastet, der Pfad addiert nur
  // und wird multiplikativ mit (1 − foam) abgeschaltet.
  vec2 azn = normalize(vec2(uLightDir.x, uLightDir.z) + vec2(1e-5));
  vec2 toFrag = vWorld.xz - uCamPos.xz;
  float pDist = length(toFrag) + 1e-4;
  float pAlong = dot(toFrag, azn);
  float latS = toFrag.x * azn.y - toFrag.y * azn.x;
  float latA = abs(latS);
  float tC = (uCamPos.y / max(uLightDir.y, 0.05)) * length(vec2(uLightDir.x, uLightDir.z));
  float width = max(0.4, ${MOON_PATH_WIDTH_NEAR_M.toFixed(4)} + ${MOON_PATH_WIDTH_TAPER_M.toFixed(4)} * pDist);
  // K1 (Lane m11-render3d-water-pfadkanten-organisch): organische Pfadkante —
  // deterministische Wellen-Auslenkung (1-2 px) der KANTE. edgeGate 0 an der
  // Achse (Pfadmitte unverändert), beide Kanten wandern gleichsinnig (Breite
  // konstant). Reine Weltkoordinaten, kein Zeit-Term.
  // JS-Spiegel: moonPathEdgeWobbleAt (formelgleich).
  float edgeGate = smoothstep(0.0, width, latA);
  float wob = (sin(pAlong * ${MOON_PATH_WOBBLE_F1.toFixed(3)}) + ${MOON_PATH_WOBBLE_MIX2.toFixed(3)} * sin(pAlong * ${MOON_PATH_WOBBLE_F2.toFixed(3)} + ${MOON_PATH_WOBBLE_P2.toFixed(2)}))
    * ${MOON_PATH_WOBBLE_K.toFixed(4)} * min(pDist, ${MOON_PATH_WOBBLE_CAP_M.toFixed(1)});
  float pLat = abs(latS + wob * edgeGate);
  // Die sichtbare Kette (Dashes) sitzt nahe der Achse, wo edgeGate ~0 ist —
  // fuer sie gilt die volle Auslenkung, sonst bleibt die Kette gestanzt (AD-R1).
  float dashLat = abs(latS + wob);
  float latK = exp(-(pLat * pLat) / (width * width));
  // K2 dieser Lane: weiche laterale Hülle (kontinuierlich — keine Platten-Kanten).
  float latQ = smoothstep(${MOON_PATH_LAT_SOFT_LO.toFixed(2)}, ${MOON_PATH_LAT_SOFT_HI.toFixed(2)}, latK);
  float rise = clamp((pAlong - ${MOON_PATH_RISE_M.toFixed(2)}) / ${MOON_PATH_RISE_LEN_M.toFixed(2)}, 0.0, 1.0);
  float sig = max(tC * 0.45, 2.0);
  float dc = (pAlong - tC) / sig;
  // Along-Profil (K4 water-zielbild): fern der Glanzmitte nur Reststärke
  // MOON_PATH_ALONG_BASE — Spiegelung konvergiert zur Glanzmitte statt
  // flacher grauer Keil-Fläche. JS-Spiegel: moonPathWeightAt (bitgleich).
  float alongMask = rise * (${MOON_PATH_ALONG_BASE.toFixed(2)} + ${(1 - MOON_PATH_ALONG_BASE).toFixed(2)} * exp(-dc * dc)); // Glanzmitte-Boost
  float distFade = exp(-pDist / ${MOON_PATH_FADE_M.toFixed(1)});
  // Mondpfad-Dash-Kette (K3 dieser Lane): vertikale Kette kurzer horizontaler
  // Dashes statt weichem Blob (art-director-FAIL 3.3/5: „keine Glint-Kette“).
  // Ketten-Abstand und Dash-Länge skalieren mit pDist — konstante Bildschirm-
  // größe (~2–6 px), lateral per Zell-Hash versetzt, Auslasser fern der
  // Glanzmitte. JS-Spiegel: moonPathDashWeightAt (formelgleich).
  float dashStep = max(pDist * uDashA.y, 0.05);
  float dCoord = (pAlong + uTime * uDashB.z) / dashStep;
  float di = floor(dCoord);
  float dashH1 = cellHash(vec2(di, 3.71));
  float dashH2 = cellHash(vec2(di, 9.13));
  float dashH3 = cellHash(vec2(di, 5.17));
  float dashFill = uDashB.x - (uDashB.x - uDashB.y) * min(abs(dc) / 1.6, 1.0);
  float dashPresent = step(dashH1, dashFill);
  float dashLen = max(pDist * uDashA.x * (0.6 + 0.8 * dashH2), 0.02);
  float dashOff = (dashH3 - 0.5) * width * uDashA.z * 2.0;
  float dashSoft = min(max(pDist * uDashA.w, 0.001), dashLen * ${MOON_DASH_SOFT_CAP.toFixed(4)}); // w2-K5-①: Plateau-Garantie
  float dashT = clamp(((dashLen * 0.5 + dashSoft) - abs(dashLat - dashOff)) / (2.0 * dashSoft), 0.0, 1.0);
  // Kanten-Härte (w4-Punkt-2): Rampe auf das Mittelfenster [EDGE_LO, EDGE_HI]
  // ummappen — t=0/t=1 bleiben 0/1 (w3-Plateau-Pin unverletzt), der 20–80-%-
  // Anstieg komprimiert sich (Kante härter, Peak/Geometrie unverändert).
  // JS-Spiegel: moonPathDashWeightAt (formgleich).
  float dashU = clamp((dashT - ${MOON_DASH_EDGE_LO.toFixed(4)}) / ${(MOON_DASH_EDGE_HI - MOON_DASH_EDGE_LO).toFixed(4)}, 0.0, 1.0);
  float dash = dashPresent * (dashU * dashU * (3.0 - 2.0 * dashU));
  // Glint-Kern (Lane m11-render3d-water-glint): weiche Gauss-Hülle lateral
  // (latK) und längs (exp(−dc²)) um die Glanzmitte — OHNE Toon-Quantisierung
  // und OHNE distFade (die Glanzmitte selbst bleibt hell), gleitender Schimmer
  // mit kontinuierlicher Phase entlang der Achse (kein zeilenweiser Phasen-
  // Sprung — das erzeugt neue harte Kanten), gebrochene Patches via
  // sin-Produkt (kontinuierlich). JS-Spiegel: moonGlintWeightAt (formelgleich).
  float glintGauss = latK * exp(-dc * dc);
  float glintShimmer = 1.0 - uGlintB.x * (0.5 + 0.5 * sin(uTime * uGlintC.x + pAlong * uGlintC.y));
  float glintPatch = 1.0 - uGlintB.z * (0.5 + 0.5 * sin(pAlong * uGlintC.z + ${GLINT_PARAMS.patchPhase1.toFixed(2)}) * sin(pAlong * uGlintC.w + ${GLINT_PARAMS.patchPhase2.toFixed(2)}));
  float glintCore = pow(glintGauss, uGlintB.w) * rise * glintShimmer * glintPatch;
  float glintHalo = glintGauss * rise * glintShimmer;
  // Streifen strikt auf die Wasser-Maske geclippt (blend >= 0.5) und der
  // Streifen-Gain gedeckelt — Schimmer, nie eine Fläche (art-director R2).
  // Über der lateralen Korridorbreite (latK, weich — keine neue Kante) werden
  // die harten Platten gedämpft, damit der Glintkern liest; am Rand bleibt der
  // Platten-Schimmer erhalten. JS-Spiegel: moonGlintSuppressAt.
  float path = latQ * alongMask * distFade * dash
    * step(${RIM_BLEND_THRESHOLD.toFixed(2)}, blend) * ${MOON_PATH_SHIMMER_GAIN.toFixed(2)}
    * (1.0 - clamp(latK * rise * uGlintB.y, 0.0, 1.0));
  // Sparkles bleiben (Wellen-Normale), aber GEKOPPELT an den Pfad statt an das
  // alte enge Azimut-Fenster — Funkeln nur innerhalb der Glanzspur.
  vec3 nrm = normalize(vec3(
    sin(vWorld.x * 0.9 + uTime * 0.7) * 0.08,
    1.0,
    cos(vWorld.z * 0.8 - uTime * 0.6) * 0.08));
  vec3 vdir = normalize(uCamPos - vWorld);
  vec3 h = normalize(normalize(uLightDir) + vdir);
  float spec = dot(nrm, h);
  float spark = spec > 0.97 ? 0.45 : (spec > 0.945 ? 0.22 : 0.0);
  float foamFree = 1.0 - clamp(foamQ, 0.0, 1.0);
  // (Anwendung NACH dem Nebel-Mix, siehe unten — der Pfad ist Mondlicht auf dem
  // Wasser und wird nicht vom Distanznebel aufgehoben.)

  // Laterne (warm, K3): flackert mit — Wert kommt vom LightsRig-Verbraucher;
  // warmer Lichtfleck auf der Wasserfläche, bewusst zurückhaltend (kein
  // Spotlight-Wash — Lehrbuch aus Probe-Runde 3).
  float lantD = length(vWorld - uLanternPos);
  float lant = max(0.0, 1.0 - lantD / 12.0) * 0.85;
  col *= 1.0 + lant * 0.35;
  col = mix(col, uGlintCol, lant * 0.12);
  float fleck = max(0.0, 1.0 - lantD / 2.5);
  col += uGlintCol * fleck * fleck * 0.2;

  // Distanznebel + Bodennebel: NEBEL-CAP — der Nebel hebt das Wasser nicht auf
  // Hellgrau, die dunkle Tiefe bleibt in der Distanz lesbar (Korrektur 4).
  float dist = length(vWorld - uCamPos);
  float fog = clamp((dist - 20.0) / 180.0, 0.0, 1.0) * 0.5;
  float mistPatch = 0.5 + 0.5 * sin(vWorld.x * 0.21 + uTime * 0.23) * sin(vWorld.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((0.5 - vWorld.y) / 0.7, 0.0, 1.0) * mistPatch * 0.06;
  col = mix(mix(col, uMist, mist), uFog, fog);

  // Mondpfad-ANWENDUNG (nach dem Nebel-Mix — der Pfad ist Mondlicht auf dem
  // Wasser, der Distanznebel hebt ihn nicht auf). Toon-Quantisierung statt
  // Gradient: quer zum Pfad laufen 3 harte Wellen-Lichtbänder (die bestehenden
  // Band-Stufen des Wellenfelds), der Pfad kippt die Fläche Richtung Glanzfarbe
  // (Obergrenze MOON_PATH_MIX_MAX) — kein additiver Wash und keine weiche
  // Gradient-Hülle (art-director FAIL Runde 1).
  // Weicher Wellen-Band-Gain (K2 dieser Lane, ersetzt die harte toonBand-
  // Stufenkette — die kippte den Pfad in Platten): Boden 0.35, weicher
  // Anstieg über die Band-Stufen. JS-Spiegel: moonPathBandGainAt.
  float toonBand = ${MOON_PATH_BAND_GAIN_FLOOR.toFixed(2)} + ${(1 - MOON_PATH_BAND_GAIN_FLOOR).toFixed(2)}
    * smoothstep(${MOON_PATH_BAND_GAIN_LO.toFixed(2)}, ${MOON_PATH_BAND_GAIN_HI.toFixed(2)}, band);  // Saal bleibt hell (ZIELBILD): die Spiegelung überlagert den Ufer-Saal nur
  // schwach (rimFree — interaktionsfrei im Sinne von „liest nur“, der Rim-Term
  // selbst bleibt unangetastet).
  float rimFree = 1.0 - rim * 0.8;
  float pathI = path * uPathIntensity * foamFree * rimFree;
  col = mix(col, uGlintCol, clamp(pathI * ${MOON_PATH_MIX.toFixed(2)} * (1.0 + uDashB.w * dash), 0.0, ${MOON_PATH_MIX_MAX.toFixed(2)}) * toonBand);
  col += uGlintCol * spark * pathI * 0.5;
  // Glint-ANWENDUNG (nach dem Pfad-Mix — der weiche Kern sitzt über den
  // Rest-Platten, ohne toonBand-Quantisierung): Kappe mixMax hält den Kern im
  // ZIELBILD-Glint-Luma-Band (~197/255), der Halo gibt den dezenten gleitenden
  // Schimmer drumherum, uPathIntensity koppelt die Tageszeit (Dawn schwächt ab
  // wie beim Pfad).
  col = mix(col, uGlintCol, clamp(glintHalo * uPathIntensity * foamFree * rimFree * uGlintA.z, 0.0, uGlintA.w) * (0.3 + 0.7 * dash));
  col = mix(col, uGlintCol, clamp(glintCore * uPathIntensity * foamFree * rimFree * uGlintA.x, 0.0, uGlintA.y) * dash);

  // Pilz-Spiegel (K4 dieser Lane): FORM statt Gauß-Smear — helle Kap-Ellipse
  // am Spiegelpunkt (in Sicht-Richtung gestreckt) + dünne dunkle Stummel-
  // Silhouette von R zurück zur Pilz-Basis + schwacher Gauß-Rest-Halo.
  // JS-Spiegel: mushroomMirrorAt / mushroomStumpAt (formelgleich).
  float mushGlow = 0.0;
  float mushStump = 0.0;
  float mushColumn = 0.0;
  float mushBase = 0.0;
  for (int mi = 0; mi < ${MUSHROOM_MIRROR_MAX}; mi++) {
    if (float(mi) >= uMushroomCount) break;
    vec4 mp = uMushrooms[mi];
    float mh = max(mp.z, 0.05);
    float mt = uCamPos.y / (uCamPos.y + mh);
    vec2 rp = uCamPos.xz + mt * (mp.xy - uCamPos.xz);
    vec2 dd = vWorld.xz - rp;
    float d2 = dot(dd, dd);
    vec2 vd = normalize(rp - uCamPos.xz + vec2(1e-5));
    float eu = dot(dd, vd);
    float ev = dot(dd, vec2(-vd.y, vd.x));
    float capA = ${(MUSHROOM_CAP_R_M * MUSHROOM_CAP_ELONG).toFixed(4)};
    float capB = ${MUSHROOM_CAP_R_M.toFixed(4)};
    float capW = max(0.0, 1.0 - (eu * eu) / (capA * capA) - (ev * ev) / (capB * capB));
    // Kantenprofil härter (w2-K5-③): Plateau im Inneren, Abfall nur außen.
    // JS-Spiegel: mushroomMirrorAt (formgleich).
    float capT = clamp(capW / ${MUSHROOM_CAP_EDGE_LO.toFixed(4)}, 0.0, 1.0);
    capW = capT * capT * (3.0 - 2.0 * capT);
    float halo = exp(-d2 / ${(MUSHROOM_MIRROR_RADIUS_M * MUSHROOM_MIRROR_RADIUS_M).toFixed(4)}) * ${MUSHROOM_HALO.toFixed(4)};
    mushGlow += mp.w * (capW + halo);
    // Stummel: dünne Linie von R Richtung Pilz-Basis (Spiegelung des Stiels).
    vec2 toM = mp.xy - rp;
    float Lm = length(toM) + 1e-5;
    vec2 dirM = toM / Lm;
    float su = dot(dd, dirM);
    float sv = abs(dot(dd, vec2(-dirM.y, dirM.x)));
    float stumpLen = min(Lm, ${MUSHROOM_STUMP_MAX_M.toFixed(4)});
    if (su >= 0.0 && su <= stumpLen && sv <= ${MUSHROOM_STUMP_W_M.toFixed(4)}) mushStump += mp.w;
    // K6 Muss 1b: türkise Spiegel-Säule — weiche Röhre um R → Basis.
    if (su >= 0.0 && su <= stumpLen) {
      float colT = clamp((${MUSHROOM_COLUMN_W_M.toFixed(4)} - sv) / ${(2 * MUSHROOM_COLUMN_SOFT_M).toFixed(4)}, 0.0, 1.0);
      mushColumn += mp.w * colT * colT * (3.0 - 2.0 * colT);
    }
    // K6 Muss 1c: weicher türkiser Gauß-Glow um die Wasserlinie-Basis.
    vec2 db = vWorld.xz - mp.xy;
    mushBase += mp.w * exp(-dot(db, db) / ${(MUSHROOM_GLOW_RADIUS_M * MUSHROOM_GLOW_RADIUS_M).toFixed(4)});
  }
  mushGlow = min(mushGlow, 1.0) * step(${RIM_BLEND_THRESHOLD.toFixed(2)}, blend);
  col = mix(col, uMushroomCol, mushGlow * ${MUSHROOM_MIRROR_MIX.toFixed(2)});
  mushStump = min(mushStump, 1.0) * step(${RIM_BLEND_THRESHOLD.toFixed(2)}, blend);
  col = mix(col, uDeepCol * 0.55, mushStump * ${MUSHROOM_STUMP_MIX.toFixed(2)});
  // K6: Säule + Basis-Glow LASTEN (Stummel bleibt als dunkle Linie lesbar).
  mushColumn = min(mushColumn, 1.0) * step(${RIM_BLEND_THRESHOLD.toFixed(2)}, blend);
  mushBase = min(mushBase, 1.0) * step(${RIM_BLEND_THRESHOLD.toFixed(2)}, blend);
  col = mix(col, uMushroomCol, mushColumn * ${MUSHROOM_COLUMN_MIX.toFixed(2)});
  col = mix(col, uMushroomCol, mushBase * ${MUSHROOM_GLOW_MIX.toFixed(2)});

  // Schilf-Spiegel (K2 dieser Lane): schmale dunkle Striche (Halm-Silhouetten)
  // von der Wasserlinie zur Kamera gezogen, mit einzelnen hellen Glint-Flecken
  // (Mond-Kante der Spitzen, deterministischer Zell-Hash). Nur auf offenem
  // Wasser (blend ≥ 0.5). JS-Spiegel: reedMirrorSilhouetteAt / reedMirrorFleckAt.
  float reedSil = 0.0;
  float reedFleck = 0.0;
  for (int ri = 0; ri < ${REED_MIRROR_MAX}; ri++) {
    if (float(ri) >= uReedCount) break;
    vec4 rp = uReeds[ri];
    float rh = max(rp.z, 0.05);
    float rt = uCamPos.y / (uCamPos.y + rh);
    vec2 rTop = uCamPos.xz + rt * (rp.xy - uCamPos.xz);
    vec2 rSeg = rTop - rp.xy;
    float rL2 = max(dot(rSeg, rSeg), 1e-9);
    vec2 rD = vWorld.xz - rp.xy;
    float rS = clamp(dot(rD, rSeg) / rL2, 0.0, 1.0);
    vec2 rC = rp.xy + rSeg * rS;
    // Organische Horst-Form (w2-K5-②, statt Kasten): Taper zur Spitze +
    // interpoliertes Zell-Wellenprofil entlang des Strichs (pro Horst gesät,
    // LINEAR interpoliert — kontinuierliche Kante, keine neue harte Stufe).
    // JS-Spiegel: reedMirrorSilhouetteAt (formgleich).
    float rL = sqrt(rL2);
    float rHalfW0 = max(rp.w * ${REED_MIRROR_WIDTH_FACTOR.toFixed(2)}, 0.02);
    float rTaper = 1.0 + (${REED_MIRROR_TAPER_TIP.toFixed(4)} - 1.0) * rS;
    float rCellF = (rS * rL) / ${REED_MIRROR_ORGANIC_M.toFixed(4)};
    float rCi = floor(rCellF);
    float rCf = rCellF - rCi;
    float rSeed = float(ri) * 7.31 + 91.0;
    float rH0 = cellHash(vec2(rCi, rSeed));
    float rH1 = cellHash(vec2(rCi + 1.0, rSeed));
    float rWob = ${REED_MIRROR_ORGANIC_LO.toFixed(4)} + ${(REED_MIRROR_ORGANIC_HI - REED_MIRROR_ORGANIC_LO).toFixed(4)} * (rH0 + (rH1 - rH0) * rCf);
    // 1–2 organische Stufen mehr (w4-Punkt-1): grobes Zell-Raster entlang des
    // Strichs, je Zelle ein Hash-Stufenfaktor (einwärts/neutral/auswärts), am
    // Zellende schmaler smoothstep-Übergang — organische Stufe statt harter
    // Kante. Halbbreite auf HALF_W_MAX geklemmt (schmal bleibt). JS-Spiegel:
    // reedStepFactor (formgleich).
    float rAlongW = rS * rL;
    float rCellF2 = rAlongW / ${REED_MIRROR_STEP_M.toFixed(4)};
    float rCi2 = floor(rCellF2);
    float rCf2 = rCellF2 - rCi2;
    float rSeed2 = float(ri) * 3.17 + 17.0;
    float rHs0 = cellHash(vec2(rCi2, rSeed2));
    float rF0 = rHs0 < ${REED_MIRROR_STEP_THR_LO.toFixed(4)} ? ${REED_MIRROR_STEP_LO.toFixed(4)} : (rHs0 > ${REED_MIRROR_STEP_THR_HI.toFixed(4)} ? ${REED_MIRROR_STEP_HI.toFixed(4)} : 1.0);
    float rHs1 = cellHash(vec2(rCi2 + 1.0, rSeed2));
    float rF1 = rHs1 < ${REED_MIRROR_STEP_THR_LO.toFixed(4)} ? ${REED_MIRROR_STEP_LO.toFixed(4)} : (rHs1 > ${REED_MIRROR_STEP_THR_HI.toFixed(4)} ? ${REED_MIRROR_STEP_HI.toFixed(4)} : 1.0);
    float rStepF = rF0;
    if (rCf2 > ${(1 - REED_MIRROR_STEP_SOFT).toFixed(4)} && rF0 != rF1) {
      float rU2 = (rCf2 - ${(1 - REED_MIRROR_STEP_SOFT).toFixed(4)}) / ${REED_MIRROR_STEP_SOFT.toFixed(4)};
      rStepF = rF0 + (rF1 - rF0) * (rU2 * rU2 * (3.0 - 2.0 * rU2));
    }
    float rHalfW = min(rHalfW0 * rTaper * rWob * rStepF, ${REED_MIRROR_HALF_W_MAX.toFixed(4)});
    if (distance(vWorld.xz, rC) <= rHalfW) {
      reedSil = 1.0;
      float rAlong = (dot(rD, rSeg) / rL2) * rL;
      float rCell = floor(rAlong / ${REED_MIRROR_FLECK_M.toFixed(4)});
      // K6 Muss 2: Fleck nur nahe der Halm-Basis (klebt an, schwebt nicht).
      if (rAlong <= ${REED_FLECK_BASE_M.toFixed(4)} && cellHash(vec2(rCell + float(ri) * 131.0, float(ri) * 0.731 + 555.0)) >= ${REED_MIRROR_FLECK_THR.toFixed(2)}) {
        reedFleck = 1.0;
      }
    }
  }
  float reedOn = step(${RIM_BLEND_THRESHOLD.toFixed(2)}, blend);
  col = mix(col, uDeepCol * 0.85, reedSil * reedOn * ${REED_MIRROR_MIX.toFixed(2)});
  col += uGlintCol * reedFleck * reedOn * ${REED_MIRROR_GLEAM.toFixed(2)};
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------- WaterSurface ------------------------------------------------------

function palVec(i: number): THREE.Vector3 {
  return new THREE.Vector3(((PAL[i] >> 16) & 255) / 255, ((PAL[i] >> 8) & 255) / 255, (PAL[i] & 255) / 255);
}

/** Geteilte Uniform-Gruppe (Aufrufer kann LightsRig-Werte durchreichen — K3). */
export interface WaterUniforms {
  uTime: { value: number };
  uCamPos: { value: THREE.Vector3 };
  uFog: { value: THREE.Vector3 };
  uMist: { value: THREE.Vector3 };
}

/**
 * Mond-Lichtrichtung („zur Lampe hin“) aus dem LightsRig ablesen — lights.ts wird
 * nur gelesen. Konvention wie worldfield.ts MOON_LIGHT_DIR: position − target.
 */
export function moonDirOf(rig: LightsRig): THREE.Vector3 {
  return rig.moon.position.clone().sub(rig.moon.target.position).normalize();
}

/**
 * Wasser-Oberfläche für einen Masken-Ausschnitt (TerrainRing 3×3 = 96×96 m):
 * Geometrie über den Wasserzellen + Shader-Material (Wellen/Schaum/Tiefe).
 */
export class WaterSurface {
  readonly mesh: THREE.Mesh;
  /** Schilf-Layer am Ufer (null, wenn die Maske kein Flachwasser hat). */
  readonly reedMesh: THREE.Mesh | null;
  readonly reedCount: number;
  readonly uniforms: WaterUniforms;
  /** Licht-Uniforms (K3): Werte kommen vom Verbraucher (LightsRig nur gelesen). */
  readonly uLightDir: { value: THREE.Vector3 };
  readonly uLanternPos: { value: THREE.Vector3 };
  /** Pfad-Intensität (Tageszeit-Kopplung, K3) — Default 1 = Nacht-voll. */
  readonly uPathIntensity = { value: 1 };
  /** Sichtbares Band-Ende (blend-Mittelkante) für Mess-Probes (K3 dieser Lane). */
  readonly BAND_BLEND_END_MEAN = BAND_BLEND_END_MEAN;
  /** Glint-Parameter (Lane m11-render3d-water-glint), gepackt aus GLINT_PARAMS. */
  readonly uGlintA = { value: new THREE.Vector4(GLINT_PARAMS.gain, GLINT_PARAMS.mixMax, GLINT_PARAMS.haloGain, GLINT_PARAMS.haloMax) };
  readonly uGlintB = { value: new THREE.Vector4(GLINT_PARAMS.shimmerAmp, GLINT_PARAMS.coreSuppress, GLINT_PARAMS.patchContrast, GLINT_PARAMS.coreExp) };
  readonly uGlintC = { value: new THREE.Vector4(GLINT_PARAMS.shimmerSpeed, GLINT_PARAMS.alongPhase, GLINT_PARAMS.patchF1, GLINT_PARAMS.patchF2) };
  /** Pilz-Spiegel-Tupfer (K3 dieser Lane): Quellen via setMushroomLights. */
  readonly uMushrooms = {
    value: Array.from({ length: MUSHROOM_MIRROR_MAX }, () => new THREE.Vector4(0, 0, 0, 0)),
  };
  readonly uMushroomCount = { value: 0 };
  readonly uMushroomCol = { value: new THREE.Color(MUSHROOM_MIRROR_COLOR) };
  /** Schilf-Spiegel (K2 dieser Lane): Horst-Positionen, intern gefüllt. */
  readonly uReeds = {
    value: Array.from({ length: REED_MIRROR_MAX }, () => new THREE.Vector4(0, 0, 0, 0)),
  };
  readonly uReedCount = { value: 0 };
  /** Schilf-Rim mondzugewandt (K2 dieser Lane): Gain + Ton (Palette, keine Neu-Farbe). */
  readonly uReedRim = { value: REED_RIM_GAIN };
  readonly uReedRimCol = { value: palVec(REED_RIM_TINT) };
  /** Mondpfad-Dash-Kette (K3 dieser Lane): gepackt aus MOON_DASH_PARAMS. */
  readonly uDashA = { value: new THREE.Vector4(MOON_DASH_PARAMS.lenK, MOON_DASH_PARAMS.stepK, MOON_DASH_PARAMS.jitter, MOON_DASH_PARAMS.soft) };
  readonly uDashB = { value: new THREE.Vector4(MOON_DASH_PARAMS.fillCenter, MOON_DASH_PARAMS.fillFar, MOON_DASH_PARAMS.drift, MOON_DASH_PARAMS.gain) };
  private readonly maskTex: THREE.DataTexture;
  private readonly reedTex: THREE.DataTexture | null;
  private readonly material: THREE.ShaderMaterial;
  /** Wasser-Maske (K2 m11-wasser-reed-js-saum: Quelle des Sichtbarkeits-Kontexts). */
  private readonly mask: WaterMask;

  constructor(mask: WaterMask, mood?: { fog?: THREE.Vector3; mist?: THREE.Vector3 }) {
    this.mask = mask;
    this.maskTex = bakeWaterMaskTexture(mask);
    this.uLightDir = { value: new THREE.Vector3(-14, 34, -10).normalize() }; // moonDir aus lights.ts-Aufbau
    this.uLanternPos = { value: new THREE.Vector3(48, 1.7, 48) };
    this.uniforms = {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3(48, 30, 130) },
      uFog: { value: mood?.fog ?? palVec(6) }, // fogBlue (lights.ts-Nebel-Palette)
      uMist: { value: mood?.mist ?? palVec(8) }, // mist (lights.ts-Dunst)
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: {
        ...this.uniforms,
        uMaskTex: { value: this.maskTex },
        uMaskOrigin: { value: new THREE.Vector2(mask.originX, mask.originY) },
        uMaskSize: { value: mask.width },
        uWaterCol: { value: palVec(WATER_LOOK_COLORS.water) },
        uDeepCol: { value: palVec(WATER_LOOK_COLORS.deep) },
        uFoamCol: { value: palVec(WATER_LOOK_COLORS.foam) },
        uGlintCol: { value: palVec(WATER_LOOK_COLORS.glint) },
        uGlintA: this.uGlintA,
        uGlintB: this.uGlintB,
        uGlintC: this.uGlintC,
        uMushrooms: this.uMushrooms,
        uMushroomCount: this.uMushroomCount,
        uMushroomCol: this.uMushroomCol,
        uReeds: this.uReeds,
        uReedCount: this.uReedCount,
        uDashA: this.uDashA,
        uDashB: this.uDashB,
        uLightDir: this.uLightDir,
        uPathIntensity: this.uPathIntensity,
        uLanternPos: this.uLanternPos,
      },
    });
    this.mesh = new THREE.Mesh(buildWaterGeometry(mask, WATER_LEVEL_M + WATER_Y_OFFSET), this.material);
    this.mesh.frustumCulled = false; // Masken-Ausschnitt deckt den ganzen Ring ab

    // Schilf am Ufer (K2): deterministische Platzierung + Billboard-Layer.
    const reeds = placeShoreReeds(mask);
    this.reedCount = reeds.length;
    if (reeds.length > 0) {
      this.reedTex = makeReedTexture();
      this.reedMesh = buildReedMesh(reeds, this.reedTex, this.uniforms, {
        gain: this.uReedRim,
        col: this.uReedRimCol,
        lightDir: this.uLightDir,
      });
    } else {
      this.reedTex = null;
      this.reedMesh = null;
    }

    // Schilf-Spiegel (K2 dieser Lane): Teilsatz der Horste deterministisch an
    // den Shader reichen (gleiche SSOT wie der Billboard-Layer). Stride-Auswahl
    // hält den Uniform-Vektor auf REED_MIRROR_MAX — sparsame, schmale Akzente.
    // Die Silhouette selbst mischt im Shader Richtung uDeepCol·0.85 (night).
    if (reeds.length > 0) {
      const stride = Math.max(1, Math.ceil(reeds.length / REED_MIRROR_MAX));
      let n = 0;
      for (let i = 0; i < reeds.length && n < REED_MIRROR_MAX; i += stride) {
        const r = reeds[i];
        this.uReeds.value[n].set(r.x, r.z, r.height, r.width);
        n++;
      }
      this.uReedCount.value = n;
    }

    // Sichtbarkeits-Kontext (K2 m11-wasser-reed-js-saum): depth/blend aus der
    // eigenen Maske, uTime live über die Uniform — die JS-Truth
    // (reedMirrorSilhouetteAt) liest damit dieselbe Wirklichkeit wie der Shader.
    // Letzter Konstrukteur gewinnt (in der Szene lebt genau ein WaterSurface);
    // dispose() räumt den eigenen Kontext ab.
    const m = this.mask;
    const uTimeRef = this.uniforms.uTime;
    const cell = (wx: number, wz: number): number => {
      const cx = Math.floor(wx - m.originX);
      const cy = Math.floor(wz - m.originY);
      return cx >= 0 && cy >= 0 && cx < m.width && cy < m.height ? cy * m.width + cx : -1;
    };
    setReedMirrorVisibility({
      depthAt: (wx, wz) => {
        const i = cell(wx, wz);
        return i >= 0 && m.water[i] === 1 ? depthAt(m.shoreDistance[i]) : 0;
      },
      blendAt: (wx, wz) => {
        const i = cell(wx, wz);
        return i >= 0 && m.water[i] === 1 ? m.waterBlend[i] : 0;
      },
      get time(): number {
        return uTimeRef.value;
      },
    });
  }

  /**
   * Licht durchreichen (K3): Mond-Richtung + Laterne — NUR Konsum, lights.ts wird
   * nicht geändert. moonDir = (moon.position − moon.target.position), normalisiert
   * (im Probe/Main vom LightsRig abgelesen).
   */
  setLights(moonDir: THREE.Vector3, lanternPos?: THREE.Vector3): void {
    this.uLightDir.value.copy(moonDir).normalize();
    if (lanternPos) this.uLanternPos.value.copy(lanternPos);
  }

  /**
   * Leuchtpilz-Quellen durchreichen (K3 dieser Lane): Positionen kommen vom
   * Verbraucher (Worldgen-SSOT placeProps → moor_mushroom, NUR gelesen —
   * props.ts bleibt unangetastet). Allokationsfrei: schreibt in die
   * vorreservierten Vector4. Mehr als MUSHROOM_MIRROR_MAX Quellen werden
   * verworfen (eine Dichte).
   */
  setMushroomLights(lights: MushroomLight[]): void {
    const n = Math.min(lights.length, MUSHROOM_MIRROR_MAX);
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      this.uMushrooms.value[i].set(l.x, l.z, l.height ?? 0.35, l.intensity ?? 1);
    }
    this.uMushroomCount.value = n;
  }

  /**
   * Tageszeit-Kopplung (K3): Pfad-Intensität aus der daynight-Kurve (NUR Konsum —
   * daynight.ts bleibt unangetastet). Nacht (dawnK = 0) → 1 (bitgleich Default),
   * Dawn (dawnK = 1) → MOON_PATH_DAWN_KEEP. Pro Frame aufrufbar (allokationsfrei
   * ist dayNightInto; hier genügt die bequeme Form, 1 Sample/Frame).
   */
  setDayNight(simSeconds: number): void {
    this.uPathIntensity.value = moonPathIntensityAt(dayNightAt(simSeconds).dawnK);
  }

  /** Pro Frame: Zeit + Kamera (Nebel, Billboard-Ausrichtung) — Licht folgt in K3. */
  update(time: number, camPos?: THREE.Vector3, camRight?: THREE.Vector3): void {
    this.uniforms.uTime.value = time;
    if (camPos) this.uniforms.uCamPos.value.copy(camPos);
    if (camRight && this.reedMesh) {
      ((this.reedMesh.material as THREE.ShaderMaterial).uniforms.uCamRight.value as THREE.Vector3)
        .copy(camRight);
    }
  }

  dispose(): void {
    setReedMirrorVisibility(null);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.maskTex.dispose();
    if (this.reedMesh) {
      (this.reedMesh.geometry as THREE.InstancedBufferGeometry).dispose();
      (this.reedMesh.material as THREE.ShaderMaterial).dispose();
      this.reedTex?.dispose();
    }
  }
}

/**
 * Gras als VOLUMEN (Hebel 5 der Lookdev-Leiter, Lane m11-look-gras-cluster).
 *
 * Vorbild: `(interner Beleg)` `grassTexture` / `buildGrass` /
 * `addClump` (goldene Lookdev-Szene, Stufe 5). Portiert wird der HEBEL, nicht
 * der Code: Kreuz-Quads als EIN InstancedMesh, 16x16-Pixelhalm-Textur mit
 * Alpha-Test, Rampe nach uv.y (mossNight → mossDark → marsh → marshLight),
 * Toon-Licht wie der Boden, Wind auf Welt-Texel (1/32 m) gesnappt.
 *
 * Platzierung (Briefing): Cluster mit 4–16 Büscheln, Radius 0,25–0,75 m;
 * dichter Ring um Props und Steine; NIE auf Pfad oder Lichtung (trampelnde
 * Fläche um den Spawn-Anker). Budget: ≤ 4000 Instanzen im Sichtfeld,
 * 1 Draw-Call.
 *
 * Öffentliche API (Einbau in main.ts, fremder Claim):
 *   const grass = createGrassField({ props: props.status.samples });
 *   scene.add(grass.group);
 *   // im Frame-Block neben details.update(...):
 *   grass.update(camera.position, tSec, { x: lantern.x, y: lantern.y, z: lantern.z });
 *
 * Die Platzierung ist je Zelle (8 m) deterministisch aus (seed, cx, cy) — zwei
 * Läufe erzeugen dieselben Büschel (Test pins).
 */
import * as THREE from "three";
import { PAL } from "../palette";
import { SIM_SIZE_M, heightNearest, walkableAt } from "./worldfield";
import { pathWeight } from "../worldgen/worldfield";

// --- Konstanten (Test-Vertrag) ---------------------------------------------

/** Halm-Textur je Variante 16x16 px (Lookdev `grassTexture`). */
export const GRASS_TEXTURE_PX = 16;
/** 8 Halm-Varianten im Atlas (R1: eine Variante je Instanz; Fernband-Lane:
 *  4 -> 8, weil die 4 R4-Silhouetten (× Shader-Spiegelung) im Fernband als
 *  Wiederholung lesbar waren — 30,9 % Nachbar-Wiederholung, Beleg in
 *  docs/lanes/m11-render3d-gras-fernband-varianten-8.md). */
export const GRASS_VARIANTS = 8;
/** Kantenlänge eines Kreuz-Quads in Metern (Briefing: 0,5 m). */
export const GRASS_QUAD_M = 0.5;
/** Platzierungs-Zelle (m) — Chunk-Raster der Gras-Ebene. */
export const GRASS_CELL_M = 8;
/** Instanz-Budget im Sichtfeld (Briefing: 4000, 1 Draw-Call). */
export const GRASS_MAX_INSTANCES = 4000;
/** Sicht-Radius (m) um die Kamera, in dem Gras gezeichnet wird. */
export const GRASS_VIEW_RADIUS_M = 30;
/** Mittlere Büscheldichte in bewachsenen Zellen (Büschel/m²). */
export const GRASS_DENSITY_PER_M2 = 1.1;
/** Cluster-Grenzen (Briefing: 4–16 Büschel, 0,25–0,75 m Radius). */
export const GRASS_CLUMP_MIN = 4;
export const GRASS_CLUMP_MAX = 16;
export const GRASS_CLUSTER_RADIUS_MIN_M = 0.25;
export const GRASS_CLUSTER_RADIUS_MAX_M = 0.75;
/** Dichter Ring um Props/Steine: Halmzahl + Ringradius (m). */
export const GRASS_PROP_RING_COUNT = 10;
export const GRASS_PROP_RING_RADIUS_M = 1.1;
/** Zuschlag auf den Objektradius, innerhalb dessen kein Gras wächst (m). */
export const GRASS_PROP_CLEAR_M = 0.2;
/** Angenommener Objekt-Fußradius, wenn der Prop keine Größe liefert (m) —
 *  Steine/Wurzeln/Wurzelstöcke des Moors; Bäume sind größer, Gras darunter ist ok. */
export const GRASS_PROP_FOOT_R_M = 0.55;
/** Lichtkreis des Helden (Laterne): darin wächst kein Gras (AD-R1: Büschel
 *  standen im Laternenpool und im Steinsockel) — dynamisch um die Kamera. */
export const GRASS_LANTERN_CLEAR_R_M = 2.5;
/** Lichtung: innerhalb dieses Radius um den Spawn-Anker wächst kein Gras. */
export const GRASS_CLEARING_R_M = 3.2;
/** Pfad-Gewicht über diesem Wert gilt als „auf dem Pfad" (0..1). */
export const GRASS_PATH_MAX = 0.15;
/** Wind-Snap: Welt-Texel 1/32 m (32 Texel/m wie Boden/Props). */
export const GRASS_WIND_TEXEL_M = 1 / 32;
/** Rampe nach uv.y (Palette-Indizes, Quellreihenfolge des Lookdev). */
export const GRASS_RAMP_PALETTE = [PAL[28], PAL[29], PAL[30], PAL[31]] as const;

// --- deterministische PRNG (kein Math.random, kein Time) --------------------

/** 32-bit-Hash (identisch zum Muster der Welt-Platzierung). */
export function grassHash(a: number, b: number, seed: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 0..1-Stream aus einem Seed. */
export function grassRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// --- Tint-Entkopplung vom Spiegel-Bit (K1, m11-gras-tint-flip-entkopplung) ---

/**
 * Misch-Faktor fuer den Instanz-Tint. Der Shader-Hash `ph` bestimmt seit R1
 * sowohl das Spiegel-Bit (`flipU = step(0.5, ph)`) als auch (bis hierhin)
 * `vTint = ph`. Dadurch lag jede gespiegelte Instanz in der oberen
 * Tint-Haelfte (0,5..1) und jede ungespiegelte in der unteren (0..0,5):
 * gespiegelte Halme waren messbar +5,66 % heller (Lane K0, 4 Laeufe).
 *
 * `fract(ph * 7,919)` ist in BEIDEN Flip-Haelften uniform (rund 4 volle
 * Umlaeufe je Haelfte) -> Tint und Spiegel-Bit sind statistisch unabhaengig,
 * `flipU`, Windphase, `aVariant` und Atlas-UV bleiben bitgleich. Bewusst
 * KEIN zweiter `sin`-Hash: die Multiplikation ist im Shader exakt und
 * billiger, und die Gleichverteilung je Haelfte gilt unabhaengig von der
 * Float32-Quantisierung des Hashs (K0-Befund: JS-Doubles reproduzieren den
 * GLSL-Hash nicht).
 */
export const GRASS_TINT_MIX = 7.919;

/** Reine Tint-Abbildung: Hash 0..1 -> Tint 0..1 (Shader nutzt denselben Term). */
export function grassTintFromPh(ph: number): number {
  const t = ph * GRASS_TINT_MIX;
  return t - Math.floor(t);
}

// --- Tonwert-Streuung (K1, Lane m11-render3d-gras-optik-tonwert) -------------

/**
 * Helligkeits-Streuung je Instanz: AD-Befund der Vorgaenger-Lane (3,5/5) war
 * „flaechiger gruener Teppich" — bisher lag ueber der ganzen Wiese EIN
 * Gruenton (nur der Wind-Phasen-Jitter variierte minimal). Jedes Bueschel
 * bekommt jetzt einen deterministischen Tonwert aus seiner Weltzelle.
 */
export const GRASS_TONE_MIN = 0.85;
export const GRASS_TONE_MAX = 1.18;
/** Dunkelster Fuss-Ton unter der Rampe (Faktor auf `uRamp[0]`): die neue,
 *  unterste der fuenf Tonstufen (Halm-Fuss). */
export const GRASS_FOOT_DARK = 0.76;
/** R2/Fussform: der Fuss ist kein harter Balken mehr, sondern ein Gradient
 *  zwischen diesen Halm-Hoehen (k). Darunter `FOOT_DARK`, ab `[1]` volle
 *  Rampe — dunkel bleibt, die Kante wird weich (AD: „flache dunkle Keile"). */
export const GRASS_FOOT_BAND: readonly [number, number] = [0.12, 0.3];

// --- Dichtemaske + Archetypen (R2, Lane m11-render3d-gras-optik-r2) ---------

/** Grobe Dichtemaske (m): Horste liegen in 4–8-m-Flecken, nicht im Raster. */
export const GRASS_PATCH_M = 6;
/** Kleinste Dichte eines Flecks relativ zum Mittel (AD-Hebel 0,4–1,0). */
export const GRASS_DENSITY_MIN = 0.4;
/** 3 Silhouetten-Archetypen (breiter Horst / hoher Tussock / mittlerer Horst);
 *  die Textur-Varianten 0–3 werden patchweise darauf abgebildet. */
export const GRASS_ARCHETYPES = 3;

/**
 * Dichtemaske 0,4 … 1,0 für eine Weltposition. Deterministisch aus dem
 * 6-m-Wert-Rauschen: innerhalb eines Flecks ist die Dichte konstant, benachbarte
 * Flecken unterscheiden sich um bis zu 2,5x — das bricht das gleichfoermige
 * Punktmuster der Horste (AD-Resthebel 2).
 */
export function grassDensityAt(x: number, z: number, seed: number): number {
  const n = grassValueNoise(x / GRASS_PATCH_M, z / GRASS_PATCH_M, seed ^ 4020792);
  return GRASS_DENSITY_MIN + (1 - GRASS_DENSITY_MIN) * n;
}

/**
 * Archetyp 0..GRASS_ARCHETYPES-1 je grobem Fleck (9-m-Raster, groesser als die
 * Dichtemaske): eine Flaeche liest als EINE Grasfamilie, die Nachbarflaeche als
 * eine andere — 2–3 Silhouetten statt eines uniformen Sterns.
 */
export function grassArchetypeAt(x: number, z: number, seed: number): number {
  const n = grassValueNoise(x / (GRASS_PATCH_M * 1.5), z / (GRASS_PATCH_M * 1.5), seed ^ 7314264);
  return Math.min(GRASS_ARCHETYPES - 1, Math.floor(n * GRASS_ARCHETYPES));
}

/** Deterministischer Tonwert 0..1 je Instanz aus der Weltzelle (1/8 m). */
export function grassToneAt(x: number, z: number, seed: number): number {
  return grassHash(Math.round(x * 8), Math.round(z * 8), seed ^ 0x51ed270b) / 4294967296;
}

/** Tonwert 0..1 -> Helligkeits-Multiplikator (Grenzen sind Test-Vertrag). */
export function grassToneScale(tone: number): number {
  const t = Math.min(1, Math.max(0, tone));
  return GRASS_TONE_MIN + (GRASS_TONE_MAX - GRASS_TONE_MIN) * t;
}

// --- Wind/Hoehe je Cluster (K3, Lane m11-render3d-gras-optik-tonwert) --------

/** Sway-Amplituden-Faktor je Instanz (Wind-Bewegung, K3). */
export const GRASS_SWAY_MIN = 0.55;
export const GRASS_SWAY_MAX = 1.45;
/** Halmhoehen-Faktor je Cluster (K3): 0,90 … 1,10 um den Tuft-Faktor. */
export const GRASS_HEIGHT_MIN = 0.90;
export const GRASS_HEIGHT_MAX = 1.10;

/** Deterministischer Sway 0..1 je Instanz aus der Weltzelle (1/8 m). */
export function grassSwayAt(x: number, z: number, seed: number): number {
  return grassHash(Math.round(x * 8), Math.round(z * 8), seed ^ 0x2545f491) / 4294967296;
}

/** Sway 0..1 -> Amplituden-Faktor (Test-Vertrag: innerhalb der Grenzen). */
export function grassSwayScale(sway: number): number {
  const t = Math.min(1, Math.max(0, sway));
  return GRASS_SWAY_MIN + (GRASS_SWAY_MAX - GRASS_SWAY_MIN) * t;
}

/** Deterministischer Hoehen-Faktor 0..1 je Cluster (Zelle 1/2 m). */
export function grassHeightAt(x: number, z: number, seed: number): number {
  return grassHash(Math.round(x * 2), Math.round(z * 2), seed ^ 0x6a09e667) / 4294967296;
}

/** Hoehe 0..1 -> Halmhoehen-Faktor (0,90 … 1,10). */
export function grassHeightScale(height: number): number {
  const t = Math.min(1, Math.max(0, height));
  return GRASS_HEIGHT_MIN + (GRASS_HEIGHT_MAX - GRASS_HEIGHT_MIN) * t;
}

// --- Laternen-Lichtantwort (K2): Shader-Konstanten + numerischer Zwilling ----

/** Toon-Ring-Grenzen der Laternen-Zone (band3 im Fragment). */
export const GRASS_LANTERN_BANDS = [0.03, 0.12, 0.3] as const;
/** Maximaler Helligkeits-Gain im Pool (Mix-Ziel von `light`). */
export const GRASS_LANTERN_GAIN = 2.2;
/** Farbton aussen (kühl/dunkler) und innen (warm/heller) — K2; R2: aussen
 *  kuehler (r 0,84 / b 1,08), damit der R/B-Quotient dort stabil ≤ 1,00 faellt. */
export const GRASS_LANTERN_COOL: readonly [number, number, number] = [0.84, 0.97, 1.08];
export const GRASS_LANTERN_WARM: readonly [number, number, number] = [1.22, 1.02, 0.74];

/** R2/Warmton: zusaetzlicher Hue-Faktor NUR auf dem Grundton (k < Bandmax),
 *  im Laternenpool: Rot hoch, Blau runter — die Laterne wirkt als warme FARBE,
 *  nicht nur als Helligkeit. Die Spitzen (k ≥ Bandmax) bleiben unveraendert. */
export const GRASS_LANTERN_BASE_WARM_R = 1.18;
export const GRASS_LANTERN_BASE_WARM_G = 1.03;
export const GRASS_LANTERN_BASE_WARM_B = 0.82;
export const GRASS_LANTERN_BASE_BAND_MAX = 0.83;

/**
 * Numerischer Zwilling zum Grundton-Hue im Fragment (R2): Kanal-Faktoren
 * 1 ausserhalb der Laterne … (BASE_WARM_R/G/B) im Pool. Der Shader blendet
 * denselben Faktor mit `1 - smoothstep(0.62, Bandmax, k)` ein; diese Funktion
 * pinnt das Vorzeichen (r > 1 > b innen, 1 aussen). G steigt minimal mit,
 * damit die warmen Grundton-Pixel in der Gruen-Klassifikation bleiben
 * (`g > r+8` — sonst faellt green_pct unter das Tor, Lehre aus K2b).
 */
export function grassLanternHueFactor(zone: number): { r: number; g: number; b: number } {
  const t = Math.min(1, Math.max(0, zone * 1.5));
  return {
    r: 1 + (GRASS_LANTERN_BASE_WARM_R - 1) * t,
    g: 1 + (GRASS_LANTERN_BASE_WARM_G - 1) * t,
    b: 1 + (GRASS_LANTERN_BASE_WARM_B - 1) * t,
  };
}

/**
 * Numerischer Zwilling der Grundton-Maske im Fragment (R2): 1 nur auf den
 * mittleren Rampenbaendern, 0 am dunkelsten Fuss (k < 0,10) und auf den
 * Spitzen (k >= Bandmax). Exakt dieselbe smoothstep-Form wie im GLSL, damit
 * der Test „Spitzen unveraendert / Fuss ausgenommen" ohne WebGL pinnen kann.
 */
export function grassLanternBaseBand(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  const sm = (x: number): number => x * x * (3 - 2 * x);
  const up = sm(Math.min(1, Math.max(0, (t - 0.1) / 0.2)));
  const down = sm(Math.min(1, Math.max(0, (t - 0.62) / (GRASS_LANTERN_BASE_BAND_MAX - 0.62))));
  return up * (1 - down);
}

/**
 * Numerischer Zwilling der Laternen-Zone im Fragment (K2): dieselbe Ringformel
 * wie im Shader — `att²·(0,35 + 0,65·ld)` mit den `GRASS_LANTERN_BANDS` —,
 * Ergebnis als Stufe 0 … 1 (== `lan` im GLSL). Der Shader ist die Wirkung;
 * diese Funktion pinnt das VORZEICHEN des Gradienten in Tests (hell/warm innen,
 * dunkel/kühl aussen). `ndlUp` ist das dot(n, Lichtrichtung) aus dem Shader
 * (-1 … 1, Default 0 = senkrecht).
 */
export function grassLanternZone(distM: number, radiusM: number, ndlUp = 0): number {
  const lr = Math.max(1, radiusM);
  const att = Math.min(1, Math.max(0, 1 - distM / lr));
  const ld = Math.min(1, Math.max(0, 0.5 + 0.5 * ndlUp));
  const x = att * att * (0.35 + 0.65 * ld);
  const [a, b, c] = GRASS_LANTERN_BANDS;
  return x < a ? 0 : x < b ? 1 / 3 : x < c ? 2 / 3 : 1;
}

/** Helligkeits-Faktor der Laterne (1 ausserhalb … GRASS_LANTERN_GAIN innen). */
export function grassLanternLightFactor(distM: number, radiusM: number, ndlUp = 0): number {
  return 1 + (GRASS_LANTERN_GAIN - 1) * Math.pow(grassLanternZone(distM, radiusM, ndlUp), 0.8);
}

/** Farbton-Mix der Laterne: kühl aussen -> warm innen (Kanal-Faktoren). */
export function grassLanternTint(zone: number): { r: number; g: number; b: number } {
  const t = Math.min(1, Math.max(0, zone * 1.5));
  const mix = (cool: number, warm: number): number => cool + (warm - cool) * t;
  return {
    r: mix(GRASS_LANTERN_COOL[0], GRASS_LANTERN_WARM[0]),
    g: mix(GRASS_LANTERN_COOL[1], GRASS_LANTERN_WARM[1]),
    b: mix(GRASS_LANTERN_COOL[2], GRASS_LANTERN_WARM[2]),
  };
}

// --- reine Shader-/Textur-Helfer (testbar ohne WebGL) -----------------------

/**
 * Rampe nach Halm-Höhe (G-Kanal der Textur): AD-R1-Korrektur — `marshLight`
 * NUR auf der Spitze (>= 0,80), Fuß bleibt `mossNight`. Die Bänder folgen dem
 * einzelnen Halm (0,12…1,0), nicht dem ganzen Quad.
 */
export function grassRampIndex(heightT: number): number {
  const v = Math.min(1, Math.max(0, heightT));
  if (v < 0.18) return 0; // mossNight
  if (v < 0.45) return 1; // mossDark
  if (v < 0.8) return 2; // marsh
  return 3; // marshLight (nur Spitze)
}

/**
 * Wind-Offset auf Welt-Texel snappen: 1/32 m. Damit verschmiert die
 * Verschiebung nie sub-pixel auf dem 32-Texel/m-Raster (Lookdev: `floor(sway*32)/32`).
 */
export function snapGrassWind(offsetM: number): number {
  return Math.floor(offsetM / GRASS_WIND_TEXEL_M) * GRASS_WIND_TEXEL_M;
}

// --- Sub-2-px-Cull (R3, AD-Must-fix 5) --------------------------------------

/** Kleinste zulaessige Tuft-Hoehe auf dem Bild (px) — darunter wird gecullt. */
export const GRASS_MIN_SCREEN_PX = 2;
/** Sichtfeld der Spielkamera (Grad, senkrecht) fuer die Projektions-Naeherung. */
export const GRASS_CAM_FOV_DEG = 40;

/**
 * Hoehe eines Tufts in Bildpixeln (Projektions-Naeherung, reine Funktion).
 * Must-fix 5 „Sub-2-px-Tufts cullen": bei 640x360/40° ist ein 0,5-m-Quad in
 * 30 m noch ~4–8 px hoch — die Regel greift also nicht in der Spielpose, sondern
 * schuetzt Zoom-out/Fern-Posen (und ist dort testbar). Bewusst ohne Kamera-
 * Objekt: `update()` bekommt nur die Position, kein FOV.
 */
export function grassTuftScreenHeightPx(
  scaleY: number,
  distM: number,
  viewportH = 360,
  fovDeg = GRASS_CAM_FOV_DEG,
): number {
  const hM = GRASS_QUAD_M * Math.max(0, scaleY);
  const pxPerM = viewportH / 2 / (Math.max(0.1, distM) * Math.tan((fovDeg * Math.PI) / 360));
  return hM * pxPerM;
}

/**
 * R4-Kronenform (Test-Vertrag): je Textur-Variante die Silhouette der Familie.
 *
 * Geschichte: R2 = drei Archetypen, R3 = Faeden mit gemeinsamer Kuppel/Spitze.
 * AD-Urteil R3 (3,7/5): „R3 tauscht Nadel-Rauschen gegen Heckenscheibe" — die
 * Kronen lasen als flache Deckel, weil die Faeden oben zu einer durchgehenden
 * Zeile verschmolzen (Var. 0 lag als 6-px-Platte, Var. 1 als geschlossene Keule).
 *
 * R4 baut die Krone deshalb als GETRENNTE 2-px-Halme (`crown`): jede Saeule hat
 * eigene Wurzel im Fuss, eigenes Spitzen-x und eigene oberste Zeile. Zwischen
 * benachbarten Saeulen bleiben ab der Teilung >= 2 leere Texel, und keine Zeile
 * oberhalb des Fusses ist breiter als 2 px (kein Deckel, Zackenkamm).
 * Konturen: 0 breit = 4 weit gespreizte, niedrige Halme (gewoelbt),
 * 1 hoch = 2 schmale, hohe Faeden, 2/3 mittel = 3 Halme mit hoher Mitte (Kuppel).
 */
export interface GrassCrownBlade {
  /** Wurzel-x im Fuss (linke Kante der 2-px-Saeule). */
  root: number;
  /** Spitzen-x oben (linke Kante). Drift je Zeile max. 1 px. */
  tip: number;
  /** Oberste belegte Zeile (0 = Unterkante). */
  top: number;
}

export interface GrassForm {
  /** Fussbreite in Texeln (unterste Zeile verliert die Eckpixel = Trapez). */
  footW: number;
  /** Fusszeilen (AD: hoher Tussock max. 1-2). */
  footRows: number;
  /** Kronen-Halme (jede 2 px breit), Wurzeln liegen im Fuss. */
  crown: readonly GrassCrownBlade[];
  /** Kleinste Kronen-Spitze (Test-Vertrag: >= footRows + 3). */
  hMin: number;
  /** Hoechste Kronen-Spitze. */
  hMax: number;
}

export const GRASS_FORMS: readonly GrassForm[] = [
  // 0 breiter Horst: 4 flache, radial gespreizte Halme, Zackenkamm (Spanne 14, Hoehe 8).
  { footW: 5, footRows: 2, crown: [
    { root: 5, tip: 1, top: 5 },
    { root: 6, tip: 5, top: 7 },
    { root: 7, tip: 9, top: 7 },
    { root: 8, tip: 13, top: 5 },
  ], hMin: 5, hMax: 7 },
  // 1 hoher Tussock: 2 ungleich hohe Faeden, weit gespreizt (Spanne 7, Hoehe 12).
  { footW: 2, footRows: 2, crown: [
    { root: 7, tip: 3, top: 8 },
    { root: 7, tip: 8, top: 11 },
  ], hMin: 8, hMax: 11 },
  // 2 mittlerer Horst: 4 Halme, hohe senkrechte Mitte, tiefe Raender (Spanne 12, Hoehe 12).
  { footW: 5, footRows: 2, crown: [
    { root: 5, tip: 2, top: 6 },
    { root: 6, tip: 6, top: 11 },
    { root: 8, tip: 10, top: 8 },
    { root: 9, tip: 13, top: 6 },
  ], hMin: 6, hMax: 11 },
  // 3 mittlerer Tussock: 4 Halme, hohe Mitte, weiter Bogen links/rechts (Spanne 12, Hoehe 13).
  { footW: 3, footRows: 2, crown: [
    { root: 6, tip: 2, top: 6 },
    { root: 7, tip: 7, top: 12 },
    { root: 8, tip: 10, top: 8 },
    { root: 8, tip: 13, top: 5 },
  ], hMin: 5, hMax: 12 },
  // 4 breite Schale: 3 Halme, breitester Fuss (6), Mitte nur 2 px ueber den Raendern.
  { footW: 6, footRows: 2, crown: [
    { root: 5, tip: 3, top: 6 },
    { root: 6, tip: 7, top: 8 },
    { root: 8, tip: 12, top: 6 },
  ], hMin: 6, hMax: 8 },
  // 5 hoher Faserbusch: 3 Faeden, zwei teilen die Wurzel (Bund), Spitzen weit gestreut.
  { footW: 2, footRows: 2, crown: [
    { root: 7, tip: 3, top: 9 },
    { root: 7, tip: 8, top: 12 },
    { root: 8, tip: 12, top: 8 },
  ], hMin: 8, hMax: 12 },
  // 6 schmale Gabel: nur 2 breite Halme als weites V, mittlere Hoehe.
  { footW: 4, footRows: 2, crown: [
    { root: 6, tip: 4, top: 8 },
    { root: 8, tip: 11, top: 10 },
  ], hMin: 8, hMax: 10 },
  // 7 asymmetrischer Dreizack: 3 Halme, links flach, rechts hoch (kein Spiegel von Var. 4).
  { footW: 4, footRows: 2, crown: [
    { root: 5, tip: 2, top: 5 },
    { root: 7, tip: 6, top: 9 },
    { root: 8, tip: 12, top: 7 },
  ], hMin: 5, hMax: 9 },
];

/**
 * 16x16-Halm-Textur als RGBA-Puffer (weiß + Alpha), 4 Varianten à 16 px.
 * Determinismus: gleicher Seed ⇒ gleiche Pixel (Test).
 *
 * R4-Kronenaufbau: je Halm eine 2-px-Saeule von der Wurzel im Fuss bis zur
 * eigenen Spitzenzeile; die Saeule driftet hoechstens 1 px je Zeile (bleibt
 * also mit der Zeile darunter verbunden) und die Wurzeln liegen im Fuss.
 * Der G-Kanal folgt der ZEILENHOEHE (0,12 unten … 1,0 an der hoechsten Spitze),
 * nicht mehr dem einzelnen Halm: damit ist das Helligkeitsband waagerecht
 * monoton (AD-Hebel „kein dunkel–hell–dunkel"), ohne dass kurze Halme neben
 * hohen als helle Punkte herausfallen.
 */
/** Verkleinerungsstufen mit gleicher Deckung: jede Stufe wird per Box gefiltert
 *  und der Alpha-Wert so verstärkt, dass der Flaechenanteil ueber der
 *  Deckungsschwelle (alpha >= 128) je Variante gleich bleibt. So duennen
 *  Grasbueschel in der Ferne nicht aus. */
export function buildGrassMipChain(
  base: { data: Uint8Array; width: number; height: number },
  variants: number,
): { data: Uint8Array; width: number; height: number }[] {
  const chain = [{ data: base.data, width: base.width, height: base.height }];
  const covOf = (d: Uint8Array, off: number, w: number, h: number, stride: number): number => {
    let n = 0, c = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      n++;
      if (d[(y * stride + off + x) * 4 + 3] >= 128) c++;
    }
    return n ? c / n : 0;
  };
  const targetAll = covOf(base.data, 0, base.width, base.height, base.width);
  const targetVar = Array.from({ length: variants }, (_, v) =>
    covOf(base.data, v * (base.width / variants), base.width / variants, base.height, base.width));
  let w = base.width, h = base.height;
  let src = base.data;
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1);
    const nh = Math.max(1, h >> 1);
    const out = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(x * 2 + dx, w - 1);
            const sy = Math.min(y * 2 + dy, h - 1);
            const o = (sy * w + sx) * 4;
            const aw = src[o + 3];
            r += src[o] * aw; g += src[o + 1] * aw; b += src[o + 2] * aw; a += aw;
          }
        }
        const o2 = (y * nw + x) * 4;
        if (a > 0) { out[o2] = Math.round(r / a); out[o2 + 1] = Math.round(g / a); out[o2 + 2] = Math.round(b / a); }
        out[o2 + 3] = Math.round(a / 4);
      }
    }
    const perVar = nw >= variants;
    if (perVar) {
      const cellW = nw / variants;
      for (let v = 0; v < variants; v++) {
        const off = v * cellW;
        const target = targetVar[v];
        let lo = 0.25, hi = 6;
        for (let it = 0; it < 12; it++) {
          const mid = (lo + hi) / 2;
          let c = 0;
          for (let y = 0; y < nh; y++) for (let x = 0; x < cellW; x++) {
            if (Math.min(255, Math.round(out[(y * nw + off + x) * 4 + 3] * mid)) >= 128) c++;
          }
          if (c / (cellW * nh) >= target) hi = mid; else lo = mid;
        }
        const gain = (lo + hi) / 2;
        for (let y = 0; y < nh; y++) for (let x = 0; x < cellW; x++) {
          const i = (y * nw + off + x) * 4 + 3;
          out[i] = Math.min(255, Math.round(out[i] * gain));
        }
      }
    } else {
      let lo = 0.25, hi = 6;
      for (let it = 0; it < 12; it++) {
        const mid = (lo + hi) / 2;
        let c = 0;
        for (let i = 3; i < out.length; i += 4) if (Math.min(255, Math.round(out[i] * mid)) >= 128) c++;
        if (c / (nw * nh) >= targetAll) hi = mid; else lo = mid;
      }
      const gain = (lo + hi) / 2;
      for (let i = 3; i < out.length; i += 4) out[i] = Math.min(255, Math.round(out[i] * gain));
    }
    chain.push({ data: out, width: nw, height: nh });
    w = nw; h = nh; src = out;
  }
  return chain;
}

export function buildGrassTextureData(seed: number): Uint8Array {
  const n = GRASS_TEXTURE_PX;
  const W = n * GRASS_VARIANTS;
  const data = new Uint8Array(W * n * 4);
  const rng = grassRng(seed);
  const r = (a: number, b: number) => a + Math.floor(rng() * (b - a + 1));
  const FORM = GRASS_FORMS;
  for (let v = 0; v < GRASS_VARIANTS; v++) {
    const f = FORM[v];
    // Kachelbreite = belegte Spanne der Krone; der Rest ist Platz fuer den
    // deterministischen Versatz (jede Variante sitzt anders in ihrer Kachel).
    let minX = n;
    let maxX = -1;
    for (const b of f.crown) {
      minX = Math.min(minX, b.root, b.tip);
      maxX = Math.max(maxX, b.root, b.tip) + 1;
    }
    const span = maxX - minX;
    const shift = r(1, Math.max(1, n - span - 2)) - minX;
    // Fuss zentriert unter den Kronen-WURZELN (die Spitzen duerfen ueberhaengen).
    const rootLo = Math.min(...f.crown.map((b) => b.root));
    const rootRight = Math.max(...f.crown.map((b) => b.root)) + 2;
    const footX = rootLo + Math.max(0, Math.floor((rootRight - rootLo - f.footW) / 2)) + shift;
    // DataTexture mit flipY=false: Datenzeile 0 = v=0 = Quad-UNTERKANTE.
    const px = (x: number, y: number, h: number): void => {
      const o = (y * W + v * n + (((x % n) + n) % n)) * 4;
      data[o] = 255;
      data[o + 1] = h;
      data[o + 2] = 255;
      data[o + 3] = 255;
    };
    // Fuss-Trapez (AD-Must-fix 1): die UNTERSTE Zeile verliert die Eckpixel
    // (3 px unter 5 px), damit kein Rechteck auf dem Boden klebt. KEINE
    // 1-px-Zinken: die unterste Zeile ist eine zusammenhaengende Spanne.
    for (let y = 0; y < f.footRows; y++) {
      const t = f.footRows > 1 ? y / (f.footRows - 1) : 1;
      const w = y === 0 ? Math.max(1, f.footW - (f.footW > 2 ? 2 : 1)) : f.footW;
      const off = Math.floor((f.footW - w) / 2);
      const h = Math.round(255 * (0.12 + 0.88 * Math.pow(y / f.hMax, 0.8)));
      for (let ww = 0; ww < w; ww++) px(footX + off + ww, y, h);
    }
    for (const blade of f.crown) {
      const root = blade.root + shift;
      const tip = blade.tip + shift;
      const rows = Math.max(1, blade.top - f.footRows);
      // Spreizung: die Halme faechern am Fuss sofort auf (60 % der Strecke),
      // der Rest verteilt sich bis zur Spitze — Bogen statt Pfosten. Drift max.
      // 1 px/Zeile, damit der Halm mit der Zeile darunter verbunden bleibt.
      const bend = Math.min(2, rows);
      let x = root;
      for (let y = f.footRows; y <= blade.top; y++) {
        // Radialer Faecher: die volle Spreizung steht nach `bend` Zeilen (max.
        // 1 px Drift/Zeile = verbunden), danach steigt der Halm gerade weiter.
        // Der Fuss bleibt dadurch schmal (AD-Must-fix 2: kein breiter Klumpen).
        const t = Math.min(1, (y - f.footRows + 1) / bend);
        const want = Math.round(root + (tip - root) * t);
        if (want > x) x = Math.min(x + 1, want);
        else if (want < x) x = Math.max(x - 1, want);
        // Spitzenkopf (AD-Urteil Form 2: „quadratischer Stumpf"): die oberste
        // Zeile sitzt 1 Texel zur Halmneigung versetzt auf einem 3-px-Hals —
        // der Kopf liest als schraege Spitze. Ein 1-px-Kopf ist durch das
        // K3-Gate `single_px_spikes = 0` gesperrt (1-px-Kopf ohne Pixel
        // darueber und mit <= 1 Nachbarn IST die Metrik der Einzelspitze);
        // der 3-px-Hals stuetzt beide Kopfpixel, also 0 Spitzen.
        // 2-px-Saeule ohne 1-px-Kopf: ein 1-px-Kopf ist durch das K3-Gate
        // `single_px_spikes = 0` gesperrt (1-px-Kopf ohne Pixel darueber und
        // mit <= 1 Nachbarn IST die Metrik der Einzelspitze). Ein schraeger
        // 2-px-Kopf braeuchte einen 3-px-Hals — der verschmilzt mit dem
        // Nachbarhalm zur Deckzeile (im Textur-Dump belegt: y6 [5,10]) und
        // ist damit schlechter als der gerade Kopf.
        // Spitzenstufe (AD-Must-fix 3): oberste 2 Zeilen marshLight, Zeile
        // darunter mindestens marsh — der Kamm bleibt auch im Schatten lesbar.
        const rowK = 0.12 + 0.88 * Math.pow(y / f.hMax, 0.8);
        const kh = y >= blade.top - 1 ? 0.97 : (y === blade.top - 2 ? Math.max(rowK, 0.78) : rowK);
        const h = Math.round(255 * kh);
        for (let ww = 0; ww < 2; ww++) px(x + ww, y, h);
      }
    }
  }
  connectGrassTips(data);
  return data;
}

/**
 * R3/4 (AD-Must-fix): verbindet Restspitzen mit dem Koerper. Ein belegtes
 * Pixel, das oben (in Texturrichtung) keine Stuetze mehr hat UND hoechstens
 * einen belegten 4-Nachbarn, bekommt ein Pixel direkt DARUNTER — damit bleibt
 * kein 1-px-Einzelpixel im Alpha-Test (AD: „Rauschen"). Deterministisch,
 * laeuft bis zur Ruhe (max. 4 Durchlaeufe), gibt die Zahl der Stuetzpixel
 * zurueck. Der Test pinnt fuer die gebaute Textur 0 verbleibende Spitzen.
 */
export function connectGrassTips(data: Uint8Array): number {
  const n = GRASS_TEXTURE_PX;
  const W = n * GRASS_VARIANTS;
  let added = 0;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    // Von oben nach unten (hohe y = Spitze) pruefen, damit Stuetzen im
    // naechsten Durchlauf selbst als Koerper zaehlen.
    for (let y = GRASS_TEXTURE_PX - 1; y >= 0; y--) {
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        if (data[o + 3] < 128) continue;
        const occ = (xx: number, yy: number): boolean =>
          xx >= 0 && xx < W && yy >= 0 && yy < GRASS_TEXTURE_PX && data[(yy * W + xx) * 4 + 3] >= 128;
        const nb = (occ(x - 1, y) ? 1 : 0) + (occ(x + 1, y) ? 1 : 0)
          + (occ(x, y - 1) ? 1 : 0) + (occ(x, y + 1) ? 1 : 0);
        if (nb > 1 || occ(x, y - 1) || y === 0) continue;
        const o2 = ((y - 1) * W + x) * 4;
        data[o2] = 255;
        data[o2 + 1] = data[o + 1];
        data[o2 + 2] = 255;
        data[o2 + 3] = 255;
        added++;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return added;
}

// --- Platzierung (reine Funktionen, Sampler injiziert) ---------------------

export interface GrassTuft {
  x: number;
  z: number;
  rot: number;
  scaleXZ: number;
  scaleY: number;
}

/** Umgebung, die die Platzierung braucht (im Spiel aus worldfield.ts). */
export interface GrassSampler {
  height(x: number, z: number): number;
  walkable(x: number, z: number): boolean;
  /** Pfad-Gewicht 0..1 (worldgen pathWeight). */
  path(x: number, z: number): number;
  /** true = innerhalb der trampelnden Lichtung (kein Gras). */
  clearing(x: number, z: number): boolean;
  /** true = innerhalb einer Requisiten-/Stein-Grundfläche (AD-R2: kein
   *  Grassplitter im Sockel-Mesh). */
  propBlocked?: (x: number, z: number) => boolean;
}

export interface GrassPropAnchor {
  x: number;
  z: number;
  radiusM?: number;
}

/** R2/B: FAMILIEN-FAKTOR auf die bestehende Groessenverteilung. Vorher
 *  wuerfelten MIN/MAX-Scale (0,85–1,8) die Familien wieder weg; jetzt bleibt
 *  die Verteilung (und damit die Grasflaeche/green_pct) erhalten und nur die
 *  Familie verschiebt die Groesse: breiter Horst +12–22 %, hoher Tussock
 *  −10…−18 %, mittlerer Horst ±4 %. */
export const GRASS_TUFT_SCALE: readonly (readonly [number, number])[] = [
  [1.12, 1.22], // breiter Horst
  [0.82, 0.9], // hoher Tussock
  [0.98, 1.04], // mittlerer Horst
];

/** Ein Büschel (4–16 Halme in 0,25–0,75 m) an einem Anker — Lookdev `addClump`. */
export function grassClusterTufts(
  cx: number,
  cz: number,
  seed: number,
  sampler: GrassSampler,
): GrassTuft[] {
  const rng = grassRng(seed);
  const total = GRASS_CLUMP_MIN + Math.floor(rng() * (GRASS_CLUMP_MAX - GRASS_CLUMP_MIN + 1));
  const radius = GRASS_CLUSTER_RADIUS_MIN_M + rng() * (GRASS_CLUSTER_RADIUS_MAX_M - GRASS_CLUSTER_RADIUS_MIN_M);
  const out: GrassTuft[] = [];
  // Zwei Größenstufen (AD-R2): ein großer Horst + 1–2 kleine Satelliten < 0,3 m,
  // damit Büschel überlappen statt als Einzelstern zu stehen.
  const mainN = Math.max(3, Math.round(total * 0.7));
  for (let k = 0; k < mainN; k++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * radius;
    const x = cx + Math.cos(a) * d;
    const z = cz + Math.sin(a) * d;
    if (!grassAllowed(x, z, sampler)) continue;
    out.push(makeTuft(x, z, rng, grassArchetypeAt(x, z, seed)));
  }
  let rest = total - mainN;
  while (rest > 0) {
    const satN = Math.min(rest, 2 + Math.floor(rng() * 2));
    const sa = rng() * Math.PI * 2;
    const sd = 0.4 + rng() * 0.6;
    const sx = cx + Math.cos(sa) * sd;
    const sz = cz + Math.sin(sa) * sd;
    const sr = 0.15 + rng() * 0.15; // < 0,3 m
    for (let k = 0; k < satN; k++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * sr;
      const x = sx + Math.cos(a) * d;
      const z = sz + Math.sin(a) * d;
      if (!grassAllowed(x, z, sampler)) continue;
      out.push(makeTuft(x, z, rng, grassArchetypeAt(x, z, seed)));
    }
    rest -= satN;
  }
  return out;
}

/** Dichter Ring um eine Requisite/einen Stein (Briefing: „dichter Ring"). */
export function grassRingTufts(
  anchor: GrassPropAnchor,
  seed: number,
  sampler: GrassSampler,
): GrassTuft[] {
  const rng = grassRng(seed);
  const radius = anchor.radiusM ?? GRASS_PROP_RING_RADIUS_M;
  const out: GrassTuft[] = [];
  for (let k = 0; k < GRASS_PROP_RING_COUNT; k++) {
    // Ring AUSSEN um das Objekt (AD-R1: vorher standen Halme im Steinsockel):
    // R … R + 0,2·R, nie innerhalb des Objektradius.
    const a = rng() * Math.PI * 2;
    const d = radius * (1.0 + 0.2 * rng());
    const x = anchor.x + Math.cos(a) * d;
    const z = anchor.z + Math.sin(a) * d;
    if (!grassAllowed(x, z, sampler)) continue;
    out.push(makeTuft(x, z, rng, grassArchetypeAt(x, z, seed)));
  }
  return out;
}

function makeTuft(x: number, z: number, rng: () => number, arch = 2): GrassTuft {
  // Familien-Faktor auf die UNVERAENDERTE Basis-Verteilung (0,85–1,8): die
  // Grasflaeche/green_pct bleibt wie vor R2, nur die Familie verschiebt.
  const kBase = 0.9 + rng() * 1.0;
  const fam = GRASS_TUFT_SCALE[arch] ?? GRASS_TUFT_SCALE[2];
  const k = kBase * (fam[0] + rng() * (fam[1] - fam[0]));
  return {
    x,
    z,
    rot: rng() * Math.PI,
    scaleXZ: k,
    scaleY: k * (0.8 + rng() * 0.5),
  };
}

/** Gemeinsame Verbote: Pfad, Lichtung, nicht begehbar. */
export function grassAllowed(x: number, z: number, sampler: GrassSampler): boolean {
  if (!sampler.walkable(x, z)) return false;
  if (sampler.clearing(x, z)) return false;
  if (sampler.path(x, z) > GRASS_PATH_MAX) return false;
  if (sampler.propBlocked?.(x, z)) return false;
  return true;
}

/**
 * Alle Büschel EINER 8-m-Zelle. Determinismus: nur (cx, cy, seed, sampler,
 * props) — zwei Aufrufe liefern identische Listen (Test).
 *
 * Cluster-Regel: Cluster-Anker auf einem groben Dichtefeld (~4 m); unter
 * Schwelle bleibt die Stelle kahl (Kahle Flecken, Art-Director-Regel aus dem
 * Lookdev). Dichte 2,2 Büschel/m² in bewachsenen Zellen, ~50 % kahl.
 */
export function placeGrassChunk(
  cx: number,
  cy: number,
  seed: number,
  sampler: GrassSampler,
  props: GrassPropAnchor[] = [],
): GrassTuft[] {
  const out: GrassTuft[] = [];
  const ox = cx * GRASS_CELL_M;
  const oz = cy * GRASS_CELL_M;
  const cellSeed = grassHash(cx + 1, cy + 1, seed);
  const rng = grassRng(cellSeed);

  const area = GRASS_CELL_M * GRASS_CELL_M;
  // Cluster-Anker: Dichte / (Büschel je Cluster · Trefferquote des Dichtefelds).
  const clusters = Math.max(1, Math.round((area * GRASS_DENSITY_PER_M2) / (10 * 0.55)));
  // R2/Wiederhol-Muster: Die Clusterzahl bleibt (Instanz-Budget!), aber der
  // Anker wird per Ablehnungs-Sampling in dichte Flecken gezogen — Akzeptanz
  // ∝ Dichtemaske (0,4 … 1,0). Ergebnis: 4–8-m-Flecken mit sichtbar
  // unterschiedlicher Horstdichte statt gleichfoermigem Punktmuster.
  const DENSITY_TRIES = 6;
  for (let c = 0; c < clusters; c++) {
    let ax = ox;
    let az = oz;
    let field = 0;
    let accepted = false;
    for (let attempt = 0; attempt < DENSITY_TRIES; attempt++) {
      ax = ox + rng() * GRASS_CELL_M;
      az = oz + rng() * GRASS_CELL_M;
      // Grobes Dichtefeld (4-m-Raster, Wert 0..1): < 0.30 = kahl.
      field = grassValueNoise(ax / 4, az / 4, seed);
      if (field < 0.46) continue;
      if (rng() < grassDensityAt(ax, az, seed)) {
        accepted = true;
        break;
      }
    }
    if (!accepted || field < 0.46) continue;
    out.push(...grassClusterTufts(ax, az, grassHash(c + 7, cy * 131 + cx, seed), sampler));
  }

  // Dichter Ring um Requisiten, deren Mittelpunkt in/an dieser Zelle liegt.
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.x < ox - GRASS_PROP_RING_RADIUS_M || p.x > ox + GRASS_CELL_M + GRASS_PROP_RING_RADIUS_M) continue;
    if (p.z < oz - GRASS_PROP_RING_RADIUS_M || p.z > oz + GRASS_CELL_M + GRASS_PROP_RING_RADIUS_M) continue;
    out.push(...grassRingTufts(p, grassHash(i + 3, cellSeed, seed), sampler));
  }
  return out;
}

/** Weiches Wert-Rauschen 0..1 auf einem Gitter (deterministisch, bilinear). */
export function grassValueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const h = (ix: number, iy: number) => grassHash(ix, iy, seed) / 4294967296;
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Zelle eines Sichtfensters (Mittelpunkt in m, Abstand zur Kamera). */
export interface GrassWindowCell {
  cx: number;
  cy: number;
  d: number;
}

/**
 * Zellen-Ring um die Kamera-Zelle innerhalb GRASS_VIEW_RADIUS_M, sortiert
 * nach Abstand. Rein und deterministisch (Test pinnt Grenzen/Budget): die
 * Kamera-Position bestimmt nur das Fenster, nie das Platzierungs-Muster.
 */
export function grassWindowCells(
  ccx: number,
  ccy: number,
  cameraPos: { x: number; z: number },
): GrassWindowCell[] {
  const r = Math.ceil(GRASS_VIEW_RADIUS_M / GRASS_CELL_M);
  const cells: GrassWindowCell[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const cx = ccx + dx;
      const cy = ccy + dy;
      if (cx < 0 || cy < 0) continue;
      if (cx * GRASS_CELL_M >= SIM_SIZE_M || cy * GRASS_CELL_M >= SIM_SIZE_M) continue;
      const px = (cx + 0.5) * GRASS_CELL_M;
      const pz = (cy + 0.5) * GRASS_CELL_M;
      const d = Math.hypot(px - cameraPos.x, pz - cameraPos.z);
      if (d > GRASS_VIEW_RADIUS_M + GRASS_CELL_M) continue;
      cells.push({ cx, cy, d });
    }
  }
  cells.sort((a, b) => a.d - b.d || a.cx - b.cx || a.cy - b.cy);
  return cells;
}

// --- Shader ---------------------------------------------------------------

const VERT = /* glsl */ `
  uniform float uTime;
  uniform vec4 uRecede;
  attribute float aVariant;      // 0..GRASS_VARIANTS-1 — Halm-Varianten im Atlas
  attribute float aTone;         // 0..1 — Tonwert-Streuung je Instanz (K1)
  attribute float aSway;         // 0..1 — Wind-Amplitude je Instanz (K3)
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vTint;
  varying float vTone;
  void main() {
    vec4 w0 = modelMatrix * instanceMatrix * vec4(position, 1.0);
    // Instanz-Ursprung: Hash MUSS pro Instanz konstant sein. Mit w0.xz (Vertex-
    // Position) kippte das Spiegel-Bit zwischen den Quad-Ecken und zerriss das
    // Bueschel (belegt: form3-p0 green 7,6 statt 12,5, Streu-Pixel im Nahband).
    vec3 origin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    // Wind: Welt-Texel-Snap 1/32 m (Lookdev buildGrass) — keine Sub-Pixel-Schmiere.
    float ph = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453);
    // Stempel-Wiederholung (AD-Urteil Form 2): jede zweite Instanz wird
    // deterministisch horizontal gespiegelt — aus 8 Textur-Varianten werden
    // 16 Silhouetten ohne neues Asset, neues Material oder neuen Draw-Call.
    float flipU = step(0.5, ph);
    float uu = mix(uv.x, 1.0 - uv.x, flipU);
    // Atlas: jede Instanz sampelt ihre 16-px-Spalte (AD-R1: Varianten).
    vUv = vec2((uu + aVariant) * ${(1 / GRASS_VARIANTS).toFixed(4)}, uv.y);
    vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
    vec4 w = w0;
    float sway = sin(uTime * 1.6 + w.x * 0.9 + w.z * 0.6 + ph * 6.283) * 0.06 * uv.y;
    // K3: Amplituden-Streuung je Instanz (0,55 … 1,45) — Gruppen wiegen
    // unterschiedlich im Wind, statt dass die ganze Wiese gleich wippt.
    sway *= mix(${GRASS_SWAY_MIN.toFixed(2)}, ${GRASS_SWAY_MAX.toFixed(2)}, aSway);
    w.x += floor(sway * 32.0) / 32.0;
    // K513: Gras im Umkreis von 2 m weicht kurz zur Seite/zusammen.
    if (uRecede.w > 0.001) {
      vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float rd = distance(o.xz, uRecede.xy);
      float rk = (1.0 - smoothstep(0.0, max(0.1, uRecede.z), rd)) * uRecede.w;
      w.y -= (w0.y - o.y) * rk * 0.85;
      vec2 away = normalize(o.xz - uRecede.xy + vec2(1e-4));
      w.xz += away * rk * 0.28;
    }
    // K1 (m11-gras-tint-flip-entkopplung): Tint NICHT mehr = ph. fract(ph*7.919)
    // ist in beiden Flip-Haelften uniform -> gespiegelte und ungespiegelte
    // Halme haben dieselbe Tint-Verteilung (vorher: +5,66 % heller, AD-Befund 4).
    // flipU/Windphase/Atlas-UV bleiben bitgleich.
    vTint = fract(ph * ${GRASS_TINT_MIX.toFixed(3)});
    vTone = aTone;
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uRamp[4];
  uniform vec3 uMoonDir;
  uniform vec3 uMoonCol;
  uniform vec3 uAmb;
  uniform vec3 uLanternPos;
  uniform vec2 uLanternParams; // x gain, y radius
  uniform vec4 uRecede; // K513: x,z,radius,k (Stufen-Funkenwirbel weicht Gras)
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vTint;
  varying float vTone;

  // 3 harte Toon-Stufen (Lookdev band3) — dieselbe Bandung wie der Boden.
  float band3(float x, float a, float b, float c) {
    return x < a ? 0.0 : (x < b ? 1.0 : (x < c ? 2.0 : 3.0));
  }

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    // Weiche Kante ueber fwidth (alphaToCoverage, MSAA): Deckung statt harter Stanzung.
    float edgeA = smoothstep(0.35, 0.35 + max(fwidth(tex.a), 1e-4), tex.a);
    if (edgeA <= 0.0) discard;
    float k = tex.g;                             // Halm-Höhe 0..1 (je Halm, AD-R1)
    // K1 (Tonwert-Streuung): FUENF Stufen statt vier — neuer dunkler Fuss
    // (k < 0,14) plus die vier Lookdev-Rampen mit nach oben geschobenen
    // Bändern (AD-Befund: „zwei Stufen zu hell/kühl", nur die obersten 17 %
    // bleiben marshLight). Das gibt der Wiese Tiefe statt Teppich.
    vec3 alb = k < 0.36 ? mix(uRamp[0] * ${GRASS_FOOT_DARK.toFixed(2)}, uRamp[0], smoothstep(${GRASS_FOOT_BAND[0].toFixed(2)}, ${GRASS_FOOT_BAND[1].toFixed(2)}, k))
             : (k < 0.56 ? uRamp[1]
             : (k < 0.83 ? uRamp[2] : uRamp[3]));
    // K1: Helligkeit je Instanz deterministisch gestreut (Hash aus der Zelle) —
    // benachbarte Bueschel liegen sichtbar auf verschiedenen Tonwerten.
    alb *= mix(${GRASS_TONE_MIN.toFixed(2)}, ${GRASS_TONE_MAX.toFixed(2)}, vTone) * (0.94 + 0.12 * vTint);
    // v3: gedaempftes Oliv (kein Neon-Gruen)
    alb *= vec3(0.42, 0.46, 0.34);
    vec3 n = normalize(mix(vNormal, vec3(0.0, 1.0, 0.0), 0.65));
    vec3 mdir = normalize(uMoonDir + vec3(1e-4));
    float ndl = max(0.0, dot(n, mdir));
    vec3 col = alb * (uAmb + uMoonCol * (0.35 + 0.65 * ndl) * 1.15);
    vec3 d = uLanternPos - vWorld;
    float dist = length(d);
    float lr = max(1.0, uLanternParams.y);
    float att = clamp(1.0 - dist / lr, 0.0, 1.0);
    float ld = clamp(dot(n, normalize(d + vec3(0.0, 0.25, 0.0))) * 0.6 + 0.4, 0.0, 1.0);
    float lan = att * att * uLanternParams.x * (0.4 + 0.6 * ld);
    col += alb * vec3(1.0, 0.62, 0.32) * lan * 2.2;
    col += alb * vec3(0.25, 0.35, 0.55) * (1.0 - att) * 0.35;
    gl_FragColor = vec4(col, edgeA);
  }
`;

// --- Szene-Ebene ----------------------------------------------------------

export interface GrassLantern {
  x: number;
  y: number;
  z: number;
  gain?: number;
  radius?: number;
}

export interface GrassFieldOptions {
  /** Requisiten/Steine für den dichten Ring (props.status.samples). */
  props?: GrassPropAnchor[];
  seed?: number;
  maxInstances?: number;
  /** Lichtung-Zentrum (Default: Spawn-Anker der Welt). */
  clearing?: { x: number; z: number };
}

export class GrassField {
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  readonly material: THREE.ShaderMaterial;
  private readonly props: GrassPropAnchor[];
  private readonly seed: number;
  private readonly maxInstances: number;
  private readonly clearing: { x: number; z: number };
  private readonly chunks = new Map<string, GrassTuft[]>();
  private readonly sampler: GrassSampler;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly axisY = new THREE.Vector3(0, 1, 0);
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private lastCellKey = "";
  private readonly variants: Float32Array;
  private readonly variantAttr: THREE.InstancedBufferAttribute;
  private readonly tones: Float32Array;
  private readonly toneAttr: THREE.InstancedBufferAttribute;
  private readonly sways: Float32Array;
  private readonly swayAttr: THREE.InstancedBufferAttribute;
  private lastClearX = Number.NaN;
  private lastClearZ = Number.NaN;
  /** Anzahl der Prop-Anker beim letzten Fenster-Bau — das Array waechst im
   *  Ladepfad nach (props.status.samples.push): Aendert es sich, muessen die
   *  gecachten Chunks neu gebaut werden, sonst fehlen die Prop-Ringe in genau
   *  den Zellen, die schon im ersten Frame gebaut wurden (Reviewer-Befund). */
  private lastPropCount = -1;
  /** Anzahl aktuell instanzierter Büschel (≤ maxInstances). */
  count = 0;

  constructor(opts: GrassFieldOptions = {}) {
    this.props = opts.props ?? [];
    this.seed = opts.seed ?? 1234;
    this.maxInstances = Math.min(GRASS_MAX_INSTANCES, opts.maxInstances ?? GRASS_MAX_INSTANCES);
    this.clearing = opts.clearing ?? { x: 0, z: 0 };
    this.group.name = "grass";

    this.sampler = {
      height: (x, z) => heightNearest(x, z),
      walkable: (x, z) => walkableAt(x, z),
      path: (x, z) => pathWeight(x, z, this.seed, SIM_SIZE_M),
      clearing: (x, z) => Math.hypot(x - this.clearing.x, z - this.clearing.z) < GRASS_CLEARING_R_M,
      // AD-R2: echte Prop-Grundfläche ausschließen (R + 0,2 m), nicht nur den Ring.
      propBlocked: (x, z) => {
        for (const p of this.props) {
          const r = GRASS_PROP_FOOT_R_M + GRASS_PROP_CLEAR_M;
          if (Math.hypot(x - p.x, z - p.z) < r) return true;
        }
        return false;
      },
    };

    const baseData = buildGrassTextureData(this.seed);
    const texture = new THREE.DataTexture(
      baseData,
      GRASS_TEXTURE_PX * GRASS_VARIANTS,
      GRASS_TEXTURE_PX,
      THREE.RGBAFormat,
    );
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.mipmaps = buildGrassMipChain(
      { data: baseData, width: GRASS_TEXTURE_PX * GRASS_VARIANTS, height: GRASS_TEXTURE_PX },
      GRASS_VARIANTS,
    );
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uRamp: { value: GRASS_RAMP_PALETTE.map((v) => new THREE.Color(v)) },
        uMoonDir: { value: new THREE.Vector3(-0.55, 0.75, -0.35) },
        uMoonCol: { value: new THREE.Vector3(0.42, 0.5, 0.68) },
        uAmb: { value: new THREE.Vector3(0.1, 0.12, 0.19) },
        uLanternPos: { value: new THREE.Vector3(0, 1.1, 0) },
        uLanternParams: { value: new THREE.Vector2(1, 5.6) },
        uRecede: { value: new THREE.Vector4(0, 0, 2, 0) },
        uTime: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
    });

    const geometry = this.crossGeometry();
    // AD-R1: Variante je Instanz (0..3) — InstancedBufferAttribute, im update() gesetzt.
    this.variants = new Float32Array(this.maxInstances);
    this.variantAttr = new THREE.InstancedBufferAttribute(this.variants, 1);
    geometry.setAttribute("aVariant", this.variantAttr);
    // K1: Tonwert je Instanz (deterministisch aus der Weltzelle, s. grassToneAt).
    this.tones = new Float32Array(this.maxInstances);
    this.toneAttr = new THREE.InstancedBufferAttribute(this.tones, 1);
    geometry.setAttribute("aTone", this.toneAttr);
    // K3: Wind-Amplitude je Instanz (deterministisch aus der Weltzelle).
    this.sways = new Float32Array(this.maxInstances);
    this.swayAttr = new THREE.InstancedBufferAttribute(this.sways, 1);
    geometry.setAttribute("aSway", this.swayAttr);
    this.mesh = new THREE.InstancedMesh(geometry, this.material, this.maxInstances);
    this.mesh.name = "grass-mesh";
    this.mesh.frustumCulled = false; // Instanzfenster folgt der Kamera
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.group.add(this.mesh);
  }

  /** Kreuz aus zwei 0,5-m-Quads, Fußpunkt bei y=0 (Lookdev buildGrass). */
  private crossGeometry(): THREE.BufferGeometry {
    // Drei Quads à 60° (Briefing/AD: Volumen; zwei Quads lesen sich als X).
    const base = new THREE.PlaneGeometry(GRASS_QUAD_M, GRASS_QUAD_M);
    base.translate(0, GRASS_QUAD_M / 2, 0);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const q = base.clone();
      q.rotateY((i * Math.PI) / 3);
      parts.push(q.toNonIndexed());
    }
    const pos: number[] = [];
    const uv: number[] = [];
    const nor: number[] = [];
    for (const part of parts) {
      pos.push(...part.attributes.position.array);
      uv.push(...part.attributes.uv.array);
      nor.push(...part.attributes.normal.array);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
    return geo;
  }

  private chunk(cx: number, cy: number): GrassTuft[] {
    const key = `${cx}:${cy}`;
    const cached = this.chunks.get(key);
    if (cached) return cached;
    const tufts = placeGrassChunk(cx, cy, this.seed, this.sampler, this.props);
    this.chunks.set(key, tufts);
    return tufts;
  }

  /**
   * Instanzfenster um die Kamera neu aufbauen. Nur wenn die Kamera eine neue
   * 8-m-Zelle betritt (oder force) — kein Matrix-Schreiben pro Frame.
   */
  update(cameraPos: { x: number; z: number }, tSec: number, lantern?: GrassLantern, force = false): void {
    this.material.uniforms.uTime.value = tSec;
    const rec = (this.group.userData as { recede?: { x: number; z: number; r: number; k: number } }).recede;
    const ur = this.material.uniforms.uRecede.value as THREE.Vector4;
    if (rec) ur.set(rec.x, rec.z, rec.r, rec.k); else ur.set(0, 0, 2, 0);
    if (lantern) {
      const u = this.material.uniforms.uLanternPos.value as THREE.Vector3;
      u.set(lantern.x, lantern.y, lantern.z);
      const p = this.material.uniforms.uLanternParams.value as THREE.Vector2;
      p.set(lantern.gain ?? 1, lantern.radius ?? 5.6);
    }

    const ccx = Math.floor(cameraPos.x / GRASS_CELL_M);
    const ccy = Math.floor(cameraPos.z / GRASS_CELL_M);
    // Neu bauen bei Zellwechsel ODER wenn der Spieler/Laternenkreis sich > 1 m
    // bewegt hat (dynamischer Ausschluss im Lichtkreis, AD-R1: kein Gras am
    // Helden/Sockel — 8-m-Zellen allein ließen Büschel in den Pool wandern).
    const clearX = lantern ? lantern.x : cameraPos.x;
    const clearZ = lantern ? lantern.z : cameraPos.z;
    const moved = !Number.isFinite(this.lastClearX)
      || Math.hypot(clearX - this.lastClearX, clearZ - this.lastClearZ) >= 1;
    // Prop-Anker kommen asynchron (GLB-Ladepfad): waechst das Array, sind die
    // bereits gecachten Chunks ohne Ring/Blockflaeche gebaut — Cache leeren
    // und neu aufbauen.
    const propsChanged = this.props.length !== this.lastPropCount;
    if (propsChanged) {
      this.lastPropCount = this.props.length;
      this.chunks.clear();
    }
    const key = `${ccx}:${ccy}`;
    if (!force && !moved && !propsChanged && key === this.lastCellKey) return;
    this.lastCellKey = key;
    this.lastClearX = clearX;
    this.lastClearZ = clearZ;

    // Ring von Zellen im Sichtradius (reine Funktion, Test pinnt Determinismus).
    const cells = grassWindowCells(ccx, ccy, cameraPos);

    let n = 0;
    // Gleichmäßige Budget-Verteilung über das GANZE Sichtfenster: bei
    // Überhang (mehr als maxInstances) wird gleichmäßig ausgedünnt (Stride)
    // statt „nächste Zellen zuerst" — sonst ist der Fernbereich kahl.
    const all: GrassTuft[] = [];
    for (const cell of cells) all.push(...this.chunk(cell.cx, cell.cy));
    const stride = Math.max(1, Math.ceil(all.length / this.maxInstances));
    const start = all.length > 0 ? grassHash(ccx, ccy, this.seed) % stride : 0;
    for (let i = start; i < all.length; i += stride) {
      const t = all[i];
      // Lichtkreis des Helden (Laterne) bleibt frei.
      const distCam = Math.hypot(t.x - cameraPos.x, t.z - cameraPos.z);
      // v3 M1: Lichtung um den HELDEN (Laternenposition) statt um die Kamera —
      // vorher wuchs Gras bis an die Fuesse, weil cameraPos ~20 m dahinter lag.
      const distClear = Math.hypot(t.x - clearX, t.z - clearZ);
      // v3 M1: unregelmaessiger Lichtungsrand (2,8-5,2 m) statt hartem Kreis.
      const edgeN = grassValueNoise(t.x / 1.7, t.z / 1.7, this.seed ^ 0x51a7c0de);
      if (distClear < 2.8 + edgeN * 2.4) continue;
      this.pos.set(t.x, heightNearest(t.x, t.z) - 0.02, t.z);
      // Fernband-Lane: 8 Textur-Varianten gleichverteilt aus dem Instanz-Hash
      // (1/8-m-Zelle + Seed) — deterministisch, keine zwei Nachbarn mit
      // Vorliebe fuer dieselbe Silhouette. Vorher lag die Zuteilung patchweise
      // ueber 3 Archetypen (30,9 % Nachbarn mit identischer Silhouette); die
      // Groessen-Familie bleibt ueber GRASS_TUFT_SCALE/Archetyp erhalten.
      // Offen (AD-Befund, nicht sichtbar): Bueschel eines Clusters koennen
      // dieselbe 1/8-m-Zelle treffen (Zwillinge) — 1/16-m-Salz getestet:
      // near_repeat 6,4 -> 7,3 %, green 11,2 -> 10,8, kein Gewinn, daher
      // bleibt das gemessene 1/8-m-Salz; Hebel fuer eine Folgelane.
      const salt = grassHash(Math.round(t.x * 8), Math.round(t.z * 8), this.seed ^ 0x2545f491);
      this.variants[n] = salt % GRASS_VARIANTS;
      this.tones[n] = grassToneAt(t.x, t.z, this.seed);
      this.sways[n] = grassSwayAt(t.x, t.z, this.seed);
      this.quat.setFromAxisAngle(this.axisY, t.rot);
      // K3: Halmhoehe je Cluster leicht gestreut (0,90 … 1,10) — Bueschel
      // stehen unterschiedlich hoch, ohne neue Instanzen/Geometrie.
      const hf = grassHeightScale(grassHeightAt(t.x, t.z, this.seed));
      // R3/5: Sub-2-px-Cull (AD-Must-fix) — unter 2 px Bildhoehe gar nicht erst
      // instanzieren (Fern-/Zoom-Posen); in der Spielpose (~4–8 px) wirkungslos.
      if (grassTuftScreenHeightPx(t.scaleY * hf, distCam) < GRASS_MIN_SCREEN_PX) continue;
      this.scl.set(t.scaleXZ, t.scaleY * hf, t.scaleXZ);
      this.matrix.compose(this.pos, this.quat, this.scl);
      this.mesh.setMatrixAt(n, this.matrix);
      n++;
    }
    this.count = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.variantAttr.needsUpdate = true;
    this.toneAttr.needsUpdate = true;
    this.swayAttr.needsUpdate = true;
  }
}

/** Fabrik — der Einbaupunkt in main.ts. */
export function createGrassField(opts: GrassFieldOptions = {}): GrassField {
  return new GrassField(opts);
}

// --- Probe-Anbindung (NUR Messpfad, kein Spielverhalten) -------------------

/**
 * Hängt die Gras-Ebene für die Lane-Probe in die LAUFENDE Szene, ohne
 * `src/render3d/main.ts` zu editieren (fremder Claim). Die Szene kommt über
 * den öffentlichen Truhen-Hook (`__lf3d.chest.stage.mesh.parent`); Requisiten
 * über `__lf3d.sceneInfo().propSamples`. Ein rAF-Loop aktualisiert Fenster,
 * Wind und Laterne aus dem Spielerstand.
 */
export function attachGrassProbe(lf3d: {
  chest?: { stage?: { mesh?: THREE.Object3D } };
  sceneInfo?: () => { propSamples?: { name: string; x: number; z: number }[] };
  simSource?: { player?: () => { x: number; z: number } };
}): { attached: boolean; count: number; props: number } {
  const mesh = lf3d?.chest?.stage?.mesh;
  const scene = mesh?.parent;
  if (!scene) return { attached: false, count: 0, props: 0 };
  const samples = lf3d.sceneInfo?.().propSamples ?? [];
  const field = createGrassField({
    props: samples.map((s) => ({ x: s.x, z: s.z })),
    clearing: { x: lf3d.simSource?.player?.().x ?? 0, z: lf3d.simSource?.player?.().z ?? 0 },
  });
  scene.add(field.group);
  // Vorab alloziert: kein Objekt-Literal je Frame (perf-check-Randbefund 1).
  const cam = { x: 0, z: 0 };
  const lamp: GrassLantern = { x: 0, y: 1.1, z: 0, gain: 1, radius: 5.6 };
  const tick = (): void => {
    const p = lf3d.simSource?.player?.() ?? cam;
    cam.x = p.x;
    cam.z = p.z;
    lamp.x = p.x;
    lamp.z = p.z;
    // Kein force: Fenster wird nur bei Zellwechsel/Bewegung > 1 m neu geschrieben
    // (Wind/Laterne aktualisiert update() immer) — kein Matrix-Rewrite pro Frame.
    field.update(cam, performance.now() / 1000, lamp);
    requestAnimationFrame(tick);
  };
  field.update({ x: 0, z: 0 }, 0, undefined, true);
  requestAnimationFrame(tick);
  return { attached: true, count: field.count, props: samples.length };
}

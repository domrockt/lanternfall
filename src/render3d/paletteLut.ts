/**
 * paletteLut.ts — 32-Farben-Paletten-LUT für den Composite-Pass
 * (Lane m11-look-paletten-lut, Hebel 3 der HD-2D-Look-Leiter).
 *
 * Vorbild: `~/games/.lookdev/lookdev.js` → `buildLut()` (Z. 33-50) und der
 * post-Shader `lut()`/`bayer4()` (Z. 361-365, 382). Übernommen wird die
 * TECHNIK, nicht der Code: 32³ Abfrage-Zellen werden beim Start EINMAL in JS
 * auf die nächste Palettenfarbe abgebildet (OKLab, Helligkeit 1.0,
 * Chroma-Gewicht 2.2 — hält warm warm und kalt kalt), gepackt in eine
 * 1024×32-RGBA-Textur (NearestFilter), die der Composite-Shader als letzten
 * Schritt abfragt. Kein zusätzlicher Pass.
 *
 * Blut-Band (Paletten-Indizes 23–27) ist für die WELT gesperrt (Vorbild:
 * „blood band is reserved for enemies/danger"). Rot bleibt rot über ein
 * HUE-BAND im Bau (K2-Nachbesserung nach AD R1): ein Pixel mit OKLab-Hue im
 * Rotkeil (≤ 36° bzw. ≥ 335°) und Chroma ≥ 0,045 bekommt den nächsten
 * Blut-Ton, alles andere den nächsten Welt-Ton. Damit bleiben echte rote
 * Gegner-Pixel rot (crimson/hotRed/bloodNight, auch die Bat-Albedo #9c3e49),
 * warme Glut (Hue 38–75°) und Moos (Hue > 75°) aber auf der Welt-Seite.
 * Vorgänger war eine Abstands-Margin (dBlut < 0,6·dWelt): die ließ die
 * gemessene Bat-Albedo auf emberOrange kippen (rot → orange) und ist durch
 * die Hue-Regel ersetzt, Messung in der Lane-Doku. Beide Ausgänge sind
 * Palettenfarben → palette_pct bleibt 100.
 */
import * as THREE from "three";
import { PAL } from "../palette";

/** Kantenlänge der Abfrage-Zellen je Kanal (32³ Zellen). */
export const LUT_SIZE = 32;
/** Textur-Layout: 32 blaue Scheiben à 32 grüne Zeilen, je 32 rote Spalten. */
export const LUT_WIDTH = LUT_SIZE * LUT_SIZE; // 1024
export const LUT_HEIGHT = LUT_SIZE; // 32

/** Helligkeits-Gewicht 1.0, Chroma-Gewicht 2.2 (Vorbild lookdev.js:41). */
export const CHROMA_WEIGHT = 2.2;

/** Blut-Band: für die Welt gesperrt, nur für Gegner-/Gefahren-Pixel. */
export const BLOOD_BAND: readonly number[] = [23, 24, 25, 26, 27];

/**
 * HUE-BAND der Rot-Ausnahme (K2, ersetzt die Abstands-Margin 0.6): ein Ton
 * gilt als „Rot", wenn sein OKLab-Hue höchstens `BLOOD_HUE_MAX` (31°) oder
 * mindestens `BLOOD_HUE_MIN` (335°) ist UND das Chroma
 * `BLOOD_CHROMA_MIN` (0,06) erreicht (gesättigtes Rot, kein entsättigtes
 * Rostbraun). Gemessen an den echten Quellfarben
 * (Lane-Doku K2): Bat-Albedo #9c3e49 Hue 15,9° → Blut; crimson 19,7°,
 * hotRed 27,3°, bloodNight 3,1° → Blut. Die Rost-/Glut-Albedo der Props
 * (gemessene Quelle rgb(81,23,9), Hue 34,7°) sowie emberDark 38,6°,
 * emberBrown 39,2°, emberOrange 42,0°, flame 50,6°, Pool 64–78°, Moos 107°
 * → Welt. Grenzen: 31° liegt zwischen Gegner-Rot (≤27,3°) und Rost (≥32,6°),
 * Chroma 0,06 zwischen Gegner-Rot (≥0,071 auch abgedunkelt) und entsättigtem
 * Rostbraun (≤0,052). Mit 36°/0,045 leckten 4 341 Rost-Pixel ins Blut-Band
 * (AD R2); mit 31°/0,06 bleiben 7 von 307 200 Pixel (0,002 %) im gemessenen
 * Weltbild (t = 20 s, ohne sichtbare Gegner).
 */
export const BLOOD_HUE_MAX = 31;
export const BLOOD_HUE_MIN = 335;
export const BLOOD_CHROMA_MIN = 0.06;

/**
 * Dither-Stärke vor dem LUT-Lookup. Vorbild 0,03 ≈ eine halbe LUT-Zelle
 * (1/31 ≈ 0,032) — auf der 68-%-Moosfläche des Spiels sichtbar als
 * regelmäßiges 4×4-Bayer-Gitter (AD R1). Gemessen (Lane-Doku K2/K4,
 * 4×-Crop): 0,01 glättet das Gitter und hält an Farbkanten etwas Korn.
 */
export const LUT_DITHER = 0.01;

export type Lab = readonly [number, number, number];

/** sRGB (0..1) → OKLab (Björn Ottosson). Identisch zum Vorbild (lookdev.js:24-32). */
export function srgbToOklab(r: number, g: number, b: number): Lab {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lr = lin(r);
  const lg = lin(g);
  const lb = lin(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Gewichteter OKLab-Abstand² (Helligkeit 1.0, Chroma 2.2). */
export function labDist2(a: Lab, b: Lab): number {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return dl * dl + (da * da + db * db) * CHROMA_WEIGHT;
}

/** OKLab der 32 Palettenfarben (Index = PAL-Index). */
export const PAL_LAB: readonly Lab[] = PAL.map((v: number) =>
  srgbToOklab(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255),
);

export interface PaletteMatch {
  /** Gewählter PAL-Index. */
  index: number;
  /** Abstand² zum nächsten Welt-Eintrag (ohne Blut-Band). */
  dWorld: number;
  /** Abstand² zum nächsten Blut-Band-Eintrag. */
  dBlood: number;
  /** true = Blut-Band gewählt (Rot-Ausnahme). */
  blood: boolean;
}

/** OKLab-Chroma und -Hue (Grad, 0..360) einer sRGB-Farbe (0..1). */
export function oklabChromaLch(r: number, g: number, b: number): { chroma: number; hue: number } {
  const q = srgbToOklab(r, g, b);
  const chroma = Math.hypot(q[1], q[2]);
  let hue = (Math.atan2(q[2], q[1]) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  return { chroma, hue };
}

/** true = Quellton liegt im gemessenen Rotkeil (Gegner-Rot/Gefahr). */
export function isBloodHue(r: number, g: number, b: number): boolean {
  const { chroma, hue } = oklabChromaLch(r, g, b);
  return chroma >= BLOOD_CHROMA_MIN && (hue <= BLOOD_HUE_MAX || hue >= BLOOD_HUE_MIN);
}

/**
 * Nächste Palettenfarbe für eine sRGB-Farbe (0..1).
 * Welt-Einträge immer erlaubt; das Blut-Band nur für Töne im Rotkeil
 * (`isBloodHue`, siehe BLOOD_HUE_*). `allowBlood = false` sperrt es ganz
 * (Welt-LUT, Test/Beleg).
 */
export function nearestPalette(r: number, g: number, b: number, allowBlood = true): PaletteMatch {
  const q = srgbToOklab(r, g, b);
  let wIdx = 0;
  let dWorld = Infinity;
  let bIdx = BLOOD_BAND[0];
  let dBlood = Infinity;
  for (let i = 0; i < PAL_LAB.length; i++) {
    const d = labDist2(q, PAL_LAB[i]);
    if (BLOOD_BAND.includes(i)) {
      if (d < dBlood) {
        dBlood = d;
        bIdx = i;
      }
    } else if (d < dWorld) {
      dWorld = d;
      wIdx = i;
    }
  }
  const blood = allowBlood && isBloodHue(r, g, b);
  return { index: blood ? bIdx : wIdx, dWorld, dBlood, blood };
}

/**
 * Baut die 1024×32-RGBA-Daten der LUT (deterministisch, reine Funktion).
 * Zelle (r,g,b) = Palettenfarbe der quantisierten sRGB-Zelle r/31, g/31, b/31
 * — dieselbe Quantisierung wie der Shader (`floor(c*31 + 0.5)`).
 */
export function buildPaletteLutData(allowBlood = true): Uint8Array {
  const data = new Uint8Array(LUT_WIDTH * LUT_HEIGHT * 4);
  for (let gi = 0; gi < LUT_SIZE; gi++) {
    for (let bi = 0; bi < LUT_SIZE; bi++) {
      for (let ri = 0; ri < LUT_SIZE; ri++) {
        const { index } = nearestPalette(ri / 31, gi / 31, bi / 31, allowBlood);
        const v = PAL[index];
        const o = (gi * LUT_WIDTH + bi * LUT_SIZE + ri) * 4;
        data[o] = (v >> 16) & 255;
        data[o + 1] = (v >> 8) & 255;
        data[o + 2] = v & 255;
        data[o + 3] = 255;
      }
    }
  }
  return data;
}

/** DataTexture (1024×32, RGBA, Nearest) für den Composite-Sampler. */
export function createPaletteLutTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(buildPaletteLutData(), LUT_WIDTH, LUT_HEIGHT, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Query-Param `?lut=1` — Opt-in für den LUT-/Dither-Schritt.
 * **Default: AUS** (bitgleich zum Stand ohne Hebel), `?lut=0` bleibt explizit AUS.
 *
 * Vertragswechsel 2026-12-02 (Lane m11-look-lut-default-aus, Board #34807):
 * Die Merge-Bedingung der Lane m11-look-paletten-lut war „Merge mit Default
 * `?lut=0`" — der Merge landete als Fast-Path ohne diesen Schritt, d. h. der
 * Default-Build fuhr die LUT mit dem AD-Urteil 2,0/2,5 (Luma 52,4 statt 55,8,
 * green 78,4 % statt 5,2 %, flat_run 45,4 % — das „flachere, grünere" Bild).
 * Der LUT ist laut derselben Doku erst bei Basis-Luma ~39 brauchbar
 * (`docs/lanes/m11-look-paletten-lut.md`, Board #33961); bis dahin Opt-in.
 */
export function resolveLutEnabled(search?: string): boolean {
  try {
    const q = search ?? (typeof location !== "undefined" ? location.search : "");
    return new URLSearchParams(q).get("lut") === "1";
  } catch {
    return false;
  }
}

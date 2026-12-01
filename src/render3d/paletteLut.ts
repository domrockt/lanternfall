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
 * „blood band is reserved for enemies/danger"). Rot bleibt rot über eine
 * MARGIN-Regel im Bau: das Blut-Band wird nur genommen, wenn sein Abstand
 * dem Quellton DEUTLICH näher liegt als der beste Welt-Eintrag
 * (`BLOOD_MARGIN`). Damit landen warme Moor-/Laternen-Töne (rotbraune Albedo
 * unter warmem Licht) nicht auf Blut, echte rote Gegner-Elemente
 * (crimson/hotRed, Telegraphs, Blut-FX) aber schon. Beide Ausgänge sind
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
 * MARGIN-Regel (K2): Blut wird nur gewählt, wenn `dBlut < BLOOD_MARGIN * dWelt`.
 * 0 = nie (reine Welt-LUT), 1 = schlicht der nächste Paletten-Eintrag.
 * Der Wert ist an repräsentativen Bildfarben gemessen (tests/…: PAL_ANALYZE),
 * nicht per Hand im Loop gedreht: mit 0.6 bleiben Laternen-Pool und
 * rotbraune Prop-Albedo auf der Welt-Seite, crimson/hotRed und deren
 * Alpha-Mischungen über dem Boden auf dem Blut-Band.
 */
export const BLOOD_MARGIN = 0.6;

/** Dither-Stärke vor dem LUT-Lookup (Vorbild: 0.03). */
export const LUT_DITHER = 0.03;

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

/**
 * Nächste Palettenfarbe für eine sRGB-Farbe (0..1).
 * Welt-Einträge immer erlaubt; Blut-Band nur, wenn `dBlood < margin * dWorld`
 * (Margin-Regel, siehe BLOOD_MARGIN). margin = 0 ⇒ Blut nie.
 */
export function nearestPalette(r: number, g: number, b: number, margin = BLOOD_MARGIN): PaletteMatch {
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
  const blood = margin > 0 && dBlood < margin * dWorld;
  return { index: blood ? bIdx : wIdx, dWorld, dBlood, blood };
}

/**
 * Baut die 1024×32-RGBA-Daten der LUT (deterministisch, reine Funktion).
 * Zelle (r,g,b) = Palettenfarbe der quantisierten sRGB-Zelle r/31, g/31, b/31
 * — dieselbe Quantisierung wie der Shader (`floor(c*31 + 0.5)`).
 */
export function buildPaletteLutData(margin = BLOOD_MARGIN): Uint8Array {
  const data = new Uint8Array(LUT_WIDTH * LUT_HEIGHT * 4);
  for (let gi = 0; gi < LUT_SIZE; gi++) {
    for (let bi = 0; bi < LUT_SIZE; bi++) {
      for (let ri = 0; ri < LUT_SIZE; ri++) {
        const { index } = nearestPalette(ri / 31, gi / 31, bi / 31, margin);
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
 * Query-Param `?lut=0` — Beleg-Override (Muster `?dof=0`/`?bloom=0`):
 * schaltet den LUT-/Dither-Schritt ab (bitgleich zum Stand ohne Hebel).
 * Default: an.
 */
export function resolveLutEnabled(search?: string): boolean {
  try {
    const q = search ?? (typeof location !== "undefined" ? location.search : "");
    return new URLSearchParams(q).get("lut") !== "0";
  } catch {
    return true;
  }
}

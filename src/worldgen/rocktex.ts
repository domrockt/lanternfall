/**
 * Fels-Textur-Generator (m11-worldgen-fels-tex-generator K2) — eigenständige
 * Datenbasis für das spätere Fels-Material (Einbindung = Folge-Job
 * m11-render3d-fels-wiring; worldfield.ts bleibt bewusst DRAUSSEN).
 *
 * Quelle: Wünsche von Vorgabe.md 2026-11-30T00:00Z „Kartenrand: Felsoberfläche
 * statt grauer Quader" — prozedurale, KACHELBARE Fels-Textur, 512 px,
 * Pixel-Look, Palette wie ZIELBILD (kühles Moor-Gestein, gemessenes Band:
 * Median #323a3b, Regionen #383b3e / #444c4f / #1b2823), GESCHICHTETES
 * Gestein (Schichten horizontal ausgerichtet), Risse.
 *
 * 3 Kacheln:
 *   - fels_basis: geschichtetes Gestein + Riss-Netz (Vorbild groundtex-Kerne)
 *   - fels_krone: Moos-/Graskante OBEN (Wandkopf)
 *   - fels_fuss:  Geröll + dunkler Kontakt UNTEN (Wandfuß)
 *
 * Kachelbarkeit: alle Rausch-/Walk-Funktionen wrappen (Modulo, Vorbild
 * groundtex). Krone/Fuß sind vertikale Design-Bänder — Naht-Zeite sind
 * absichtlich exempt (Grenze G1 in docs/lanes/m11-worldgen-fels-tex-generator.md,
 * VOR der Messung fixiert); die Naht-Spalte ist gekachelt.
 *
 * Farben: NUR Palettenrampen aus src/palette.ts (kühle Slate-Rampe für Gestein,
 * Moos-Rampe für die Krone, Nacht-Rampe für den Fuß). Deterministisch:
 * gleicher Seed → identische Pixel.
 */

import { PAL } from "../palette";

/** Kachelkante in Pixeln. 512 px / 4 m = 128 Texel/m (Grenze G4, wie groundtex). */
export const ROCK_TEX_PX = 512;
/** Weltkante der Kachel in Metern (UV-Skala-Wahl bleibt beim Wiring-Job). */
export const ROCK_TILE_M = 4;

/** Kachel-Arten (Export-Vertrag, K4 konsumiert diese Liste). */
export type RockTileKind = "fels_basis" | "fels_krone" | "fels_fuss";
export const ROCK_TILE_KINDS = ["fels_basis", "fels_krone", "fels_fuss"] as const;

/** Kühle Gesteins-Rampe (dunkel → hell), alles aus src/palette.ts.
 *  AD-Nachbesserung (Urteil 3/5 → Ziel ≥ 4): Felsstufen Richtung neutrales
 *  Moor-Gestein (ZIELBILD stein B−R ≈ 9) — die Mittelschritte nutzen die
 *  neutralen Grün-Grau-Stufen mossNight/mossDark (ZIELBILD stein_mauern
 *  #1b2823 liegt exakt in dieser Familie), Blautöne nur noch als tiefe Fugen
 *  und helle Lichtkanten. */
export const ROCK_RAMP_BASIS = [
  PAL[1], //   #0a0e16 Fuge (tief)
  PAL[2], //   #101724 Schattenfuge
  PAL[28], //  #16261e neutraler Moor-Schritt (B−R 8)
  PAL[29], //  #22382a neutraler Moor-Schritt (B−R 8) ← Median-Bereich
  PAL[6], //   #3a4a5c Lichtkante (kühl)
  PAL[7], //   #4e5f6e Schichthighlight (kühl)
] as const;

/** Moos-/Gras-Rampe für die Krone (dunkel → hell). Krone bleibt der einzige
 *  Farbakzent: sattere Grünstufen, Highlight als helles Moor (AD Hebel 3:
 *  KEINE Knochen-/Weiß-Sparkles mehr — hellste Stufe marshLight, deutlich
 *  unter Palette-Weiß). */
export const ROCK_RAMP_MOSS = [
  PAL[28], //  #16261e
  PAL[29], //  #22382a
  PAL[30], //  #3d5a38 Moos
  PAL[31], //  #6f9b58 helles Moor (Gras-Glanz, kein Weiß)
] as const;

/** Dunkle Kontakt-/Geröll-Rampe für den Fuß. AD-Re-Abnahme (2,5/5 → Hebel 2):
 *  Masse von Blauschwarz in die ZIELBILD-Dunkelgrün-Familie gezogen
 *  (#1b2823-Richtung); Kontakt unten max. ~2 Tonstufen unter der dunkelsten
 *  Basisbank (mossNight), Steine als helle Stapel-Lichter darüber. */
export const ROCK_RAMP_FUSS = [
  PAL[0], //   #06070c Kontaktschatten (neutral, 1 Stufe unter der Masse)
  PAL[28], //  #16261e Kontaktmasse (dunkelste Basisbank-Familie)
  PAL[29], //  #22382a Kontaktmasse oben / Stein-Kern dunkel
  PAL[30], //  #3d5a38 Stein-Kern
  PAL[31], //  #6f9b58 Stein-Oberkante (Licht oben-links, 1-2 px)
] as const;

/** Krone: Moos-Band-Dicke in px (unregelmäßig ± Krone-Jitter). */
export const ROCK_KRONE_M = 96;
/** Fuß: Geröll-/Kontakt-Band-Dicke in px. */
export const ROCK_FUSS_M = 112;

export interface RockTextureData {
  kind: RockTileKind;
  size: number;
  /** RGBA; Farben ausschließlich aus den Rampen oben, a = 255. */
  data: Uint8Array;
}

/** Optionale Debug-Ausgaben (Test-/Probe-Pins, kein Rendering-Pfad). */
export interface RockTextureDebug {
  /** 1 = Riss-Kern (2-3 px breit), sonst 0. */
  crack?: Uint8Array;
  /** 1 = Moos (Krone-Band), sonst 0 (nur fels_krone gefüllt). */
  moss?: Uint8Array;
  /** > 0 = Geröllstein (Fuß-Band), sonst 0 (nur fels_fuss gefüllt). */
  rubble?: Uint8Array;
  /** Stratum-Index je Pixel (Schicht-Nachweis, Basis/Eltern aller Kacheln). */
  strata?: Uint8Array;
}

/** 32-Bit-Hash → [0, 1). Kachelbar: Gitterkoordinaten werden modulo genommen. */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Wert-Rausch mit Periode P (Kacheln via Modulo), bilinear interpoliert. */
function wrapNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const xa = ((x0 % period) + period) % period;
  const ya = ((y0 % period) + period) % period;
  const a = hash2(xa, ya, seed);
  const b = hash2(x1, ya, seed);
  const c = hash2(xa, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Luminanz (0..1) einer Palettenfarbe. */
function lumOf(hex: number): number {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Rampen-Luminanzen einmal vorrechnen (Farbauswahl unten). */
const RAMP_LUM = {
  basis: ROCK_RAMP_BASIS.map(lumOf),
  moss: ROCK_RAMP_MOSS.map(lumOf),
  fuss: ROCK_RAMP_FUSS.map(lumOf),
} as const;

/** Wert v ∈ [0,1) + Korn → Rampen-Index (quantisiert, Pixel-Look). */
function rampIndex(lums: readonly number[], v: number): number {
  const t = Math.max(0, Math.min(0.999, v));
  return Math.floor(t * lums.length);
}

/**
 * Geschichtetes Gestein: Stratum-Wert je Pixel.
 * Schichten liegen HORIZONTAL (Grenze G3): Stratum-Index = Bänke mit
 * variabler Höhe (AD-Nachbesserung 2: 26–80 px statt gleichförmige ~34-px-
 * Periode — bricht den „Jalousien“-Rhythmus). Stratum-Töne wrappen über die
 * Kachelhöhe (Bänke spannen exakt [0, s), Grenz-Jitter geklemmt).
 */
function buildStrata(
  s: number,
  seed: number,
  strata: Uint8Array,
  value: Float32Array,
): void {
  const N = 12; // Bänke je Kachel (variable Höhe)
  const heights: number[] = [];
  let sumH = 0;
  for (let i = 0; i < N; i++) {
    heights.push(26 + hash2(i, 3, seed ^ 0x57a7) * 54);
    sumH += heights[i];
  }
  const bounds = new Float64Array(N + 1);
  bounds[0] = 0;
  for (let i = 0; i < N; i++) bounds[i + 1] = bounds[i] + heights[i] * (s / sumH);
  bounds[N] = s; // exakt: vertikale Kachelung
  for (let i = 1; i < N; i++) {
    const jit = (hash2(i, 9, seed ^ 0x57a8) - 0.5) * 0.7
      * Math.min(bounds[i] - bounds[i - 1], bounds[i + 1] - bounds[i]);
    bounds[i] += jit;
    if (bounds[i] < bounds[i - 1] + 6) bounds[i] = bounds[i - 1] + 6;
    if (bounds[i] > bounds[i + 1] - 6) bounds[i] = bounds[i + 1] - 6;
  }
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      // Schichtgrenzen-Wobble: 2 Skalen, nur horizontal variierend (x-only →
      // sauberer vertikaler Wrap; Rhythmus kommt aus den variablen Bankhöhen).
      const w1 = (wrapNoise(x / s * 8, 0, 8, seed ^ 0x0be5) - 0.5) * 9;
      const w2 = (wrapNoise(x / s * 23, 1, 23, seed ^ 0x0be6) - 0.5) * 4;
      const yy = (((y + w1 + w2) % s) + s) % s;
      let idx = 0;
      while (idx < N - 1 && yy >= bounds[idx + 1]) idx++;
      const h = bounds[idx + 1] - bounds[idx];
      const inLayer = (yy - bounds[idx]) / h;
      strata[y * s + x] = idx & 255;
      // Stratum-Grundton (je Bank gehasht → variabler Rhythmus).
      const base = hash2(idx, 7, seed ^ 0x57a7);
      // Hellere Lichtkante oben (Abbruchkante), dunkle Fuge unten.
      const edge = inLayer < 0.12 ? 0.18 : inLayer > 0.88 ? -0.16 : 0;
      // Makro-Variation (2 Skalen, schwach — muss die Horizontality nicht brechen).
      const m1 = (wrapNoise(x / 128, y / 128, s / 128, seed ^ 0x0a11) - 0.5) * 0.10;
      const m2 = (wrapNoise(x / 48, y / 48, s / 48, seed ^ 0x0a12) - 0.5) * 0.07;
      // Feines Korn in 2-px-Gruppen (v1-Konvention: keine Einzelpixel-Flecken).
      const g = (hash2(x >> 1, y >> 1, seed ^ 0x6a12) - 0.5) * 0.06;
      value[y * s + x] = 0.56 + (base - 0.5) * 0.34 + edge + m1 + m2 + g;
    }
  }
}

/** Riss-Netz: Random-Walks mit Wrap (Vorbild groundtex), dunkler Kern 2-3 px. */
function buildCracks(s: number, seed: number, crack: Uint8Array, value: Float32Array): void {
  function stamp(cx: number, cy: number, r: number, strength: number) {
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const ix = (((Math.floor(cx) + dx) % s) + s) % s;
        const iy = (((Math.floor(cy) + dy) % s) + s) % s;
        crack[iy * s + ix] = Math.max(crack[iy * s + ix], strength);
      }
    }
  }
  const walks: { x: number; y: number; dir: number; len: number }[] = [];
  for (let i = 0; i < 12; i++) {
    walks.push({
      x: hash2(i, 1, seed ^ 0x0c7) * s,
      y: hash2(i, 2, seed ^ 0x0c7) * s,
      dir: hash2(i, 3, seed ^ 0x0c7) * Math.PI * 2,
      len: 90 + hash2(i, 4, seed ^ 0x0c7) * 90,
    });
  }
  const pts: number[] = [];
  for (let k = 0; k < walks.length; k++) {
    const w = walks[k];
    // ~80 % der Walks starten auf einem Punkt eines früheren Walks (Netzwerk).
    if (k > 0 && hash2(k, 5, seed ^ 0x0c7) < 0.8 && pts.length >= 2) {
      const j = Math.floor(hash2(k, 6, seed ^ 0x0c7) * (pts.length / 2)) * 2;
      w.x = pts[j];
      w.y = pts[j + 1];
    }
    let x = w.x;
    let y = w.y;
    let dir = w.dir;
    const step = 1.6;
    for (let t = 0; t < w.len; t += step) {
      stamp(x, y, 1.0 + hash2(t | 0, k, seed ^ 0x0c8) * 0.6, 1);
      if (t % 14 < step) stamp(x, y, 2.4, 0.5); // dunkler Saum
      pts.push(x, y);
      dir += (hash2(t | 0, k + 11, seed ^ 0x0c9) - 0.5) * 0.9;
      x = ((x + Math.cos(dir) * step) % s + s) % s;
      y = ((y + Math.sin(dir) * step) % s + s) % s;
    }
  }
  // Kern dunkelt ab, 1-px-Ring daneben ganz leicht auf (Kanten-Licht).
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const c = crack[y * s + x];
      if (c >= 1) value[y * s + x] -= 0.16;
      else if (c > 0) value[y * s + x] += 0.05;
    }
  }
}

/** Ein Geröllstein (Ellipsen-Stempel) im Fuß-Band. */
export interface RockFussStone {
  x: number; y: number; rx: number; ry: number; tone: number;
  /** AD Hebel (Runde 2): nur ~50-60 % der Steine tragen ein Oberlicht. */
  lit: boolean;
  /** Steinform-Exponent (Lane fels-steinvariaet): 2 = Ellipse/Mooskissen,
   *  >= 3 = eckig (Superellipse, Leitstein). Fehlt → 2 (Rückwärts-Kompatibel). */
  sq?: number;
}
/** Ein Geröll-Cluster: Zentrum + 3–6 Steine drumherum (AD-Punkt 3b). */
export interface RockFussCluster {
  cx: number; cy: number; stones: RockFussStone[];
}

/** Einzelstein stempeln (Wrap horizontal, Fuß-Band wrapt NICHT vertikal, G1).
 *  AD-Runde-2-Hebel 1+2: dunkle 1-px-Innenkontur um jeden Stein (Spalt zwischen
 *  überlappenden Steinen → Stapel lesbar), Oberlicht nur wenn `lit`, Position
 *  je Stein versetzt (tone) statt uniformer Crescente. */
function stampStone(
  s: number,
  seed: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
  tone: number,
  lit: boolean,
  rubble: Uint8Array,
  data: Uint8Array,
  sq: number = 2,
): void {
  const R = Math.ceil(Math.max(rx, ry));
  const pSq = Math.max(2, sq); // 2 = Ellipse, > 2 = eckige Superellipse
  const inside = (ex: number, ey: number): boolean =>
    Math.pow(Math.abs(ex), pSq) + Math.pow(Math.abs(ey), pSq) <= 1;
  // 1) dunkle Kontur (rx + ~1 px): schneidet in bereits gestempelte Nachbarn
  //    → 1-px-Spalt, der Bündel als Haufen aus Einzelsteinen liest.
  const ROut = R + 1;
  for (let dy = -ROut; dy <= ROut; dy++) {
    for (let dx = -ROut; dx <= ROut; dx++) {
      if (!inside(dx / (rx + 0.9), dy / (ry + 0.9))) continue;
      const ix = (((Math.floor(x) + dx) % s) + s) % s;
      const iy = Math.floor(y) + dy;
      if (iy < 0 || iy > s - 1) continue;
      const ii = iy * s + ix;
      rubble[ii] = Math.max(rubble[ii], 1);
      writePx(data, ii, ROCK_RAMP_FUSS[0]); // Kontaktschatten-Spalt
    }
  }
  // 2) Stein-Kern + optional Oberlicht.
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      if (!inside(dx / rx, dy / ry)) continue;
      const ex = dx / rx;
      const ey = dy / ry;
      const ix = (((Math.floor(x) + dx) % s) + s) % s; // horizontal gekachelt
      const iy = Math.floor(y) + dy;
      if (iy < 0 || iy > s - 1) continue; // Fuß-Band wrapt NICHT vertikal (G1)
      const ii = iy * s + ix;
      rubble[ii] = Math.max(rubble[ii], 1);
      // Oberlicht oben-links, je Stein VERSCHOBEN (tone steuert Winkel/Lage);
      // nur lit-Steine bekommen Licht, unlit = Kern + Korn allein.
      const topAt = -0.72 + (tone - 0.5) * 0.24;
      const sideAt = -0.45 + (tone - 0.5) * 0.5;
      const light = lit && (ey < topAt || (ey < sideAt && ex < -0.45 + (tone - 0.5) * 0.4));
      const v = light ? 0.88 : 0.5 + tone * 0.12 + (hash2(dx, dy, seed ^ 0x0f04) - 0.5) * 0.05;
      const ci = rampIndex(RAMP_LUM.fuss, Math.max(0, Math.min(0.95, v)));
      writePx(data, ii, ROCK_RAMP_FUSS[ci]);
    }
  }
}

/** Fuß-Band-Grenze (Abstand vom Boden in px). AD Hebel 1: zur glatten
 *  13-er-Welle kommen hochfrequente Brechungen (Perioden 41 + 67, Runde 2
 *  verstärkt: keine glatten Groß-Hügelbögen mehr, auch nicht links/rechts). */
function fussBound(s: number, seed: number): Int16Array {
  const bound = new Int16Array(s);
  for (let x = 0; x < s; x++) {
    const e = wrapNoise(x / s * 13, 2, 13, seed ^ 0x0f01) * ROCK_FUSS_M * 0.4
      + (wrapNoise(x / s * 41, 5, 41, seed ^ 0x0f07) - 0.5) * 20
      + (wrapNoise(x / s * 67, 8, 67, seed ^ 0x0f08) - 0.5) * 10;
    bound[x] = Math.round(ROCK_FUSS_M * 0.6 + e);
  }
  return bound;
}

/**
 * Geröll-Cluster am Wandfuß (AD-Punkt 3b: 40–50 Cluster-Zentren mit je 3–6
 * Steinen statt 190 Einzelstreuung). Deterministisch je Seed.
 * AD-Re-Abnahme-Hebel 1: Steine 10–24 px breit (lesbares Geröll, keine
 * Mini-Krümel), Cluster AN die lokale Bandgrenze verankert (nichts schwebt
 * über der Kante), Mindestabstand 26 px inkl. Naht-Wrap (fester
 * Annahme-Lauf, kein Hand-Tuning-Loop).
 */
export function buildRockFussStones(seed: number): RockFussCluster[] {
  const s = ROCK_TEX_PX;
  const nClusters = 40 + Math.floor(hash2(11, 3, seed ^ 0x0f05) * 11); // 40..50
  const minPasses = [26, 20, 16]; // progressiv: lockerer Start, dichtere Pässe
  const bound = fussBound(s, seed);
  const centers: { x: number; y: number }[] = [];
  // Feste Annahme-Läufe (kein Such-Loop): je Pass 6× Übersampling, Abnahme
  // sobald nClusters erreicht; engere Pässe nur, wenn der vorherige zu wenig
  // Zentren im Band untergebracht hat (deterministisch).
  for (const minD of minPasses) {
    const minD2Pass = minD * minD;
    for (let c = 0; centers.length < nClusters && c < nClusters * 6; c++) {
      const x = hash2(c, 21, seed ^ 0x0f05) * s;
      // ANKER an der lokalen Bandgrenze: Zentrum liegt IM dunklen Kontaktband,
      // Steinhöhe relativ zur lokalen Bandhöhe → kein Schweben über der Kante.
      const bx = bound[Math.floor(x) % s];
      const fromBottom = 4 + Math.pow(hash2(c, 22, seed ^ 0x0f05), 0.8) * Math.max(4, bx - 8);
      const y = s - 1 - fromBottom;
      let ok = true;
      for (const p of centers) {
        let dxx = Math.abs(p.x - x);
        if (dxx > s / 2) dxx = s - dxx; // Naht-Wrap
        const dyy = p.y - y;
        if (dxx * dxx + dyy * dyy < minD2Pass) { ok = false; break; }
      }
      if (ok) centers.push({ x, y });
    }
    if (centers.length >= nClusters) break;
  }
  const clusters: RockFussCluster[] = [];
  for (let ci = 0; ci < centers.length; ci++) {
    const { x: cx, y: cy } = centers[ci];
    const nStones = 3 + Math.floor(hash2(ci, 31, seed ^ 0x0f06) * 4); // 3..6
    // Kern-Stein am Zentrum; Satelliten GARANTIERT überlappend (Abstand <
    // Kern-Radius) → je Cluster eine zusammenhängende Haufen-Silhouette.
    const coreRx = 6.5 + hash2(ci, 32, seed ^ 0x0f06) * 3.5; // 10-20 px breit
    const coreRy = (5 + hash2(ci, 33, seed ^ 0x0f06) * 2.5) * 0.8;
    const stones: RockFussStone[] = [];
    for (let k = 0; k < nStones; k++) {
      const isCore = k === 0;
      const ang = hash2(ci, 40 + k * 2, seed ^ 0x0f06) * Math.PI * 2;
      const dist = isCore ? 0 : coreRx * 0.6 + 1.5;
      const sx = cx + Math.cos(ang) * dist;
      const sy = cy + Math.sin(ang) * dist * 0.55 - (isCore ? 0 : 1.5); // leicht nach oben gestapelt
      const rx = isCore ? coreRx : 4.5 + hash2(ci, 60 + k, seed ^ 0x0f06) * 3;
      const ry = isCore ? coreRy : (3.5 + hash2(ci, 80 + k, seed ^ 0x0f06) * 2) * 0.8;
      const tone = hash2(ci, 100 + k, seed ^ 0x0f06);
      // AD-Runde-2-Hebel 1: Oberlicht nur ~50-60 % der Steine, gewichtet nach
      // Höhe im Band (oben-anliegende Steine öfter lit als tiefe).
      const heightFrac = Math.max(0, Math.min(1, (s - 1 - sy) / (ROCK_FUSS_M + 16)));
      const lit = hash2(ci, 120 + k, seed ^ 0x0f06) < 0.3 + 0.5 * heightFrac;
      stones.push({ x: sx, y: sy, rx, ry, tone, lit });
    }
    // Lane fels-steinvariaet (Folgetruck fuss-cluster, Beobachtung a): ein
    // fester Anteil der Cluster trägt einen ECKIGEN, GRÖSSEREN Leitstein statt
    // nur flacher Mooskissen-Ellipsen. Wahrscheinlichkeit FIX (0.8; 0.7 ergab
    // bei Seed 42 0.591 < 0.60-Tor — Binomial-Schwankung bei n≈44, deshalb
    // ~3.3σ über dem Tor), deterministisch je (ci, seed) über einen EIGENEN
    // Hash-Slot (140) — kein Drift der bestehenden Hash-Aufrufe, gepinnte
    // Seeds bleiben in ihren Bändern (Cluster 40-50, Steine 3-6 unverändert).
    // Leitstein = Kern-Stein (k=0): Höhe >= 2× Mooskissen-Median des Clusters
    // (2.2× als Mess-Marge), eckige Superellipse (AD Runde 1: sq 3.2 las sich
    // noch rund → 4.6 für ablesbare Kanten), Oberlicht fix an.
    if (hash2(ci, 140, seed ^ 0x0f06) < 0.8) {
      const core = stones[0];
      const satRys = stones.slice(1).map((st) => st.ry).sort((a, b) => a - b);
      const medRy = satRys.length ? satRys[satRys.length >> 1] : core.ry;
      core.sq = 4.6;
      core.ry = Math.min(11, Math.max(2.2 * medRy, core.ry + 1.5));
      core.rx = Math.max(core.rx, core.ry * 1.1);
      core.lit = true;
      // AD Runde 1, Bodenkontakt: Leitstein-Fuß 1.5 px tiefer in den dunklen
      // Kontaktband-Grund (kein Wand-Grau zwischen Fuß und Boden).
      core.y = Math.min(s - 1, core.y + 1.5);
      // AD Runde 1, Innenringe entsymmetrisieren: Satelliten-Konturen nicht
      // konzentrisch in die Kern-Mitte setzen — je Satellit deterministischer
      // Jitter (x ±2 px, y +0.5..2.5 px nach unten) → 0/1/2 Ringe lesen sich
      // als Stapel-/Schattenkanten statt als "Bagel"-Loch.
      for (let k = 1; k < stones.length; k++) {
        const st = stones[k];
        st.x += (hash2(ci, 160 + k, seed ^ 0x0f06) - 0.5) * 4;
        st.y += 0.5 + hash2(ci, 180 + k, seed ^ 0x0f06) * 2;
      }
    }
    // Stapel-Reihenfolge: untere Steine zuerst, obere/vordere zuletzt
    // (Licht trifft den vordersten Stein, Innenkonturen fallen nach hinten).
    stones.sort((a, b) => a.y - b.y);
    clusters.push({ cx, cy, stones });
  }
  return clusters;
}

/**
 * Erzeugt eine der drei Fels-Kacheln.
 * Deterministisch: gleicher (kind, seed) → byteidentische Pixel.
 */
export function makeRockTextureData(
  kind: RockTileKind,
  seed: number,
  debug?: RockTextureDebug,
): RockTextureData {
  const s = ROCK_TEX_PX;
  const data = new Uint8Array(s * s * 4);
  const strata = new Uint8Array(s * s);
  const value = new Float32Array(s * s);
  buildStrata(s, seed, strata, value);
  if (debug?.strata) debug.strata.set(strata);

  const crack = new Uint8Array(s * s);
  buildCracks(s, seed, crack, value);
  if (debug?.crack) debug.crack.set(crack);

  // Re-Zentrierung (deterministisch): der Median des Wertfelds soll auf den
  // Rampen-Mittelbereich fallen (G2: Median-Luminanz 0,16–0,34). Die Stratum-
  // Hashes sind nur ~15 Stützstellen — deren Median schwankt je Seed, deshalb
  // wird das Feld auf 0,56 (→ Rampenindex 3 = mossDark, ZIELBILD-nah) zentriert.
  const sorted = Float32Array.from(value).sort();
  const med = sorted[(s * s) >> 1];
  const shift = 0.56 - med;
  for (let i = 0; i < s * s; i++) value[i] += shift;

  const moss = new Uint8Array(s * s);
  const rubble = new Uint8Array(s * s);

  // Kachel-Farbauswahl. Krone/Fuß nutzen die Basis-Struktur außerhalb ihrer
  // Bänder (ein Fels, drei Ansichten — gleiche Schichten, kein Stilbruch).
  if (kind === "fels_basis") {
    for (let i = 0; i < s * s; i++) {
      const ci = rampIndex(RAMP_LUM.basis, value[i]);
      writePx(data, i, ROCK_RAMP_BASIS[ci]);
    }
  } else if (kind === "fels_krone") {
    // Moos-Band oben: unregelmäßige Grenze (Noise, nur horizontal variierend),
    // Grasbüschel (marshLight, 2-4 px) ragen über die Grenze hinaus.
    const bound = new Int16Array(s);
    for (let x = 0; x < s; x++) {
      // AD-Nachbesserung 3: unregelmäßige Oktagrenzen (Perioden 7/23 statt
      // gleichmäßig 16/41 — keine wiederkehrende Zackenform).
      const e = wrapNoise(x / s * 7, 0, 7, seed ^ 0x0be7) * ROCK_KRONE_M * 0.45
        + wrapNoise(x / s * 23, 1, 23, seed ^ 0x0be8) * ROCK_KRONE_M * 0.30;
      bound[x] = Math.round(ROCK_KRONE_M * 0.55 + e);
    }
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = y * s + x;
        const b = bound[x];
        const inMoss = y < b;
        // Grasbüschel: klumpige 2-4-px-Cluster unterhalb der Grenze.
        const tuft = hash2(x >> 2, y >> 2, seed ^ 0x0be9) > 0.86 && (y < b + 22);
        if (inMoss || tuft) {
          moss[i] = 1;
          // AD Hebel 3: Mooskappe eine halbe Stufe kühler/dunkler gegen die
          // Basisbank abgesetzt, Highlight = helles Moor (kein Weiß).
          const mv = 0.20 + wrapNoise(x / 24, y / 24, s / 24, seed ^ 0x0bf0) * 0.42
            + (hash2(x >> 1, y >> 1, seed ^ 0x0bf1) - 0.5) * 0.16;
          const ci = rampIndex(RAMP_LUM.moss, Math.max(0.06, Math.min(0.9, mv)));
          writePx(data, i, ROCK_RAMP_MOSS[ci]);
        } else {
          // 2-3 px dunkler Kontakt unter der Moosgrenze (Schattenwurf).
          const v = value[i] - (y < b + 3 ? 0.14 : 0);
          const ci = rampIndex(RAMP_LUM.basis, (v));
          writePx(data, i, ROCK_RAMP_BASIS[ci]);
        }
      }
    }
  } else {
    // fels_fuss: dunkler Kontakt unten + Geröll-Cluster (AD-Punkt 3b).
    const bound = fussBound(s, seed);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = y * s + x;
        const fromBottom = s - 1 - y;
        const b = bound[x];
        // Kontaktband: unten ink (1 Stufe unter der Masse), oben am Band
        // mossNight→mossDark (ZIELBILD-Dunkelfamilie, AD Hebel 2).
        if (fromBottom < b) {
          const t = fromBottom / b;
          const v = 0.10 + t * 0.30 + (hash2(x >> 1, y >> 1, seed ^ 0x0f02) - 0.5) * 0.07;
          const ci = rampIndex(RAMP_LUM.fuss, Math.max(0, Math.min(0.95, v)));
          writePx(data, i, ROCK_RAMP_FUSS[ci]);
        } else {
          const ci = rampIndex(RAMP_LUM.basis, value[i]);
          writePx(data, i, ROCK_RAMP_BASIS[ci]);
        }
      }
    }
    // Geröllsteine: gebündelte Cluster am Fuß (AD-Punkt 3b) — siehe
    // buildRockFussStones unten.
    for (const cl of buildRockFussStones(seed)) {
      for (const st of cl.stones) {
        stampStone(s, seed, st.x, st.y, st.rx, st.ry, st.tone, st.lit, rubble, data, st.sq ?? 2);
      }
    }
  }

  if (debug?.moss) debug.moss.set(moss);
  if (debug?.rubble) debug.rubble.set(rubble);
  return { kind, size: s, data };
}

function writePx(data: Uint8Array, i: number, hex: number): void {
  data[i * 4] = (hex >> 16) & 255;
  data[i * 4 + 1] = (hex >> 8) & 255;
  data[i * 4 + 2] = hex & 255;
  data[i * 4 + 3] = 255;
}

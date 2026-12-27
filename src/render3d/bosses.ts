/**
 * Boss-Billboards v2 (Lane m11-bosses-v2-integrate, Vorgabe-Freigabe 02:45Z).
 *
 * Integriert die 6 Bosse nach public/v2/bosses/<id>/ (Leitfaden §6.3):
 * - 3 Schmiede-Bosse (bone_lord, pale_shepherd, hollow_king): 8 Richtungen ×
 *   8 Frames, px 96, Atlas 768² ≤ 1024², Albedo + Normal + Emissive-Maske.
 *   Debt-Postprozess (K2) als deterministische Pixel-Stufe, kein Re-Roll:
 *   Grün-Sprenkel raus (bone_lord/hollow_king), Einzelpixel-Rauschen raus,
 *   dünne dunkle Shard-Spikes raus (pale_shepherd), helle Rot-Fragmente auf
 *   Knochen-Kontext raus (hollow_king Brust).
 * - 3 Übergangs-Bosse (moor_queen B1, bell_golem B3, coven B2): v1-Silhouetten
 *   aus src/gfx/gen-bosses.ts als Billboard (ganzzahlig ×2 nearest hochskaliert,
 *   eine Pixelgröße), Austausch später NUR über bridge.json + Atlas-Datei —
 *   kein Code-Edit. coven: falls composition.json existiert, werden die Teile
 *   nach Config gerendert (Pfad im Probe testbar), sonst Einzel-Sprite.
 *
 * Diese Datei ist isoliert: sie ändert NICHTS an main.ts/billboards.ts/
 * sprites.ts. Gerendert wird über das Probe-Skript
 * scripts/m11-bosses-integrate-probe.mjs (Entry bootBossesProbe); die
 * Verkabelung in main.ts folgt als Follow-up nach den render3d-Bind-Lanes.
 *
 * Rein logische Funktionen (Atlas-Mathematik, Postprozess, Manifest) sind
 * von three entkoppelt und werden von Tests (tests/bosses-v2-integrate.test.ts)
 * und vom Build-Modus des Probe-Skripts direkt benutzt.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PAL } from "../palette";
import { MOON_LIGHT_DIR, WorldField, findWalkableAnchor, heightNearest } from "./worldfield";
import { LightsRig } from "./lights";
import { makeShadowTexture } from "./sprites";
import { createSimBindSource } from "./simSource";
import { applyPropsNightAmbient } from "./props";
import { toonGradientMap } from "./materials";
import { FX_LIGHT_V2 } from "./fxLights";
import { GAME_CAM_SPEC } from "./cameraSpec";

// ---------------------------------------------------------------------------
// Specs (Quelle: docs/lanes/m11-assets-bosses.md K5)
// ---------------------------------------------------------------------------

/** Schmiede-Job-IDs der 3 PASS-Bosse (Belege in (interner Beleg)).
 *  K2 m11-render3d-boss-atlas-rerender: Re-Render über die 512-Render-Pipeline (Wünsche 21:45Z). */
export const FORGE_JOBS = {
  bone_lord: "20261129-153819-boss-bone-lord-0992",
  pale_shepherd: "20261129-162557-boss-pale-shepherd-417e", // Versuch 3 — Hebel „Beine sichtbar" (91fb/8e6a NOT_ANIMATED, Robe-Rig)
  hollow_king: "20261129-153819-boss-hollow-king-dfc2",
  // Lane m11-assets-moor-queen-bruecke (#36299/#36423): Quelle Forge-GLB
  // 20261130-115630-moor-queen-85e3 (Prop-AD 4,25/5); Atlas 8x8x128 aus dem Bake
  // (Budget-Close, keine AD-Abnahme des Boss-Atlas).
  moor_queen: "20261130-115630-moor-queen-85e3",
} as const;

/** Bosse, deren Atlas palettengetreu gebacken ist (der Shader dekodiert selbst). */
export const LINEAR_ALBEDO_BOSSES: ReadonlySet<string> = new Set(["moor_queen"]);

/** Übergangs-Bosse (v1-Sprite) mit Befund-Grund. */
export const BRIDGE_REASONS = {
  moor_queen: "B1",
  bell_golem: "B3",
  coven: "B2",
} as const;

/** v1-Silhouettengrößen aus src/gfx/gen-bosses.ts. */
export const V1_SRC_SIZE = { moor_queen: 56, bell_golem: 80, coven: 96 } as const;
export const V1_FRAMES = 3;
/** Ganzzahlige Nearest-Hochskalierung der v1-Sprites (keine Interpolation, K3). */
export const V1_UPSCALE = 2;

/** Forge-Atlas: 8 Richtungen × 8 Frames, Zelle 128 px → 1024² (= 1024²-Grenze, K1).
 *  K3 m11-render3d-boss-atlas-rerender: 96 → 128 — Bedarf 13:05Z (Boss-Quads 97–138 px im
 *  1280x720-Framebuffer = 1,0–1,4× nicht-ganzzahlig; mit native-Auflösung 21:45Z wächst der
 *  Faktor auf 2,55–3,19× bei 2560x1600, Beleg (interner Beleg)
 *  k1-faktoren.json). Mit 128: Faktor 0,86–1,08× (720p) bzw. 1,91–2,39× (1600p). */
export const CELL_PX = 128;
export const FORGE_DIRS = 8;
export const FORGE_FRAMES = 8;

/** Welthöhe der Billboards (Meter).
 *  Entscheidungsbeleg (verbindlich, Team 2026-11-29 12:15Z im Auftrag Vorgabe,
 *  coding-brain/Lead/Fragen an Vorgabe.md, Eintrag "Team: Zielbild-Bänder"):
 *  Bosse müssen dominieren — Boss-Welthöhen im Korridor 2,4–3,0 m
 *  (moor_queen ≥ 2,44 m), keiner unter 15 % Bildhöhe bei dist ~25; Bänder
 *  anderer Klassen proportional (6–8 % × heightM/1,1). Korridor, nicht alle
 *  exakt gleich — Boss-Mix bleibt erkennbar (gemessen: ~6,38 %/m bei dist 25,
 *  Beleg (interner Beleg)). Mesh-Scale
 *  (Z. ~1083) und Kontaktschatten (0,55 × heightM, Z. ~1088) folgen
 *  automatisch; Schatten bleibt mit 55 % innerhalb der quadraten
 *  Billboard-Breite (PlaneGeometry 1×1, Breite = heightM).
 *  K2 (Lane m11-render3d-zielgroesse-klassen, Karte #20776, Merge-Freigabe
 *  Lead 2026-11-29T14:46Z): moor_queen 2,5 m — Band-Regel Vorgabe/Wünsche
 *  12:15Z (Bosse 2,4–3,0 m, ≥ 15 % Bildhöhe @ dist 25; nach K2 gemessen
 *  15,69 %, Beleg after-k2.json), Referenz bell_golem. Kamera-Distanz
 *  unverändert; Wächter in tests/render3d-kamera-zielbild.test.ts gepinnt. */
export const WORLD_HEIGHT_M = {
  bone_lord: 3,
  pale_shepherd: 2.9,
  hollow_king: 3,
  moor_queen: 2.5,
  bell_golem: 2.7,
  coven: 2.8,
} as const;

export const BOSS_IDS = [
  "moor_queen",
  "bone_lord",
  "pale_shepherd",
  "bell_golem",
  "coven",
  "hollow_king",
] as const;
export type BossId = (typeof BOSS_IDS)[number];

// ---------------------------------------------------------------------------
// Rein logischer Kern: Bilder, Atlas-Mathematik, Postprozess
// ---------------------------------------------------------------------------

/** Einfaches RGBA-Bild (0–255, Alpha binär nach Palette-Snap). */
export interface Img {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export function makeImg(w: number, h: number): Img {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

export function imgGet(img: Img, x: number, y: number): [number, number, number, number] {
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

export function imgSet(img: Img, x: number, y: number, r: number, g: number, b: number, a: number): void {
  const i = (y * img.w + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = a;
}

const PAL_RGB: [number, number, number][] = PAL.map((p) => [(p >> 16) & 255, (p >> 8) & 255, p & 255]);

/** Nächster Palettenindex (euklidisch im sRGB-Raum). */
export function paletteIndexOf(r: number, g: number, b: number): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < PAL_RGB.length; i++) {
    const [pr, pg, pb] = PAL_RGB[i];
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

function paletteIndexOfExcluding(r: number, g: number, b: number, exclude: ReadonlySet<number>): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < PAL_RGB.length; i++) {
    if (exclude.has(i)) continue;
    const [pr, pg, pb] = PAL_RGB[i];
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Box-Filter-Downscale (Verkleinerung linear erlaubt, Leitfaden §6.1 21:45Z). */
export function boxDownscale(src: Img, dw: number, dh: number): Img {
  const out = makeImg(dw, dh);
  for (let y = 0; y < dh; y++) {
    const y0 = (y * src.h) / dh;
    const y1 = ((y + 1) * src.h) / dh;
    for (let x = 0; x < dw; x++) {
      const x0 = (x * src.w) / dw;
      const x1 = ((x + 1) * src.w) / dw;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          const w = wx * wy;
          const i = (sy * src.w + sx) * 4;
          r += src.data[i] * w;
          g += src.data[i + 1] * w;
          b += src.data[i + 2] * w;
          a += src.data[i + 3] * w;
          n += w;
        }
      }
      const o = (y * dw + x) * 4;
      out.data[o] = r / n;
      out.data[o + 1] = g / n;
      out.data[o + 2] = b / n;
      out.data[o + 3] = a / n;
    }
  }
  return out;
}

/** Palette-Snap: opake Pixel (a ≥ 128) auf PAL, Alpha binär; RGB transparenter
 *  Texel wird genullt (Palette-Hygiene: nur ≤ 32 Farbwerte bleiben im Atlas). */
export function snapPalette(img: Img): void {
  for (let i = 0; i < img.data.length; i += 4) {
    const a = img.data[i + 3];
    if (a < 128) {
      img.data[i] = 0;
      img.data[i + 1] = 0;
      img.data[i + 2] = 0;
      img.data[i + 3] = 0;
      continue;
    }
    const idx = paletteIndexOf(img.data[i], img.data[i + 1], img.data[i + 2]);
    const [pr, pg, pb] = PAL_RGB[idx];
    img.data[i] = pr;
    img.data[i + 1] = pg;
    img.data[i + 2] = pb;
    img.data[i + 3] = 255;
  }
}

/** Nearest-Hochskalierung um ganzzahligen Faktor (Brücken-Atlas, K3). */
export function nearestUpscale(src: Img, factor: number): Img {
  const out = makeImg(src.w * factor, src.h * factor);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / factor) * src.w + Math.floor(x / factor)) * 4;
      const di = (y * out.w + x) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = src.data[si + 3];
    }
  }
  return out;
}

/**
 * K2a — Grün-Sprenkel entfernen (bone_lord + hollow_king, likely material/prompt
 * leak): alle Pixel in der Moos/Moor-Familie (PAL 28–31) werden auf die nächste
 * Nicht-Grün-Palettenfarbe umgefärbt. Moor-Grün ist nur als bewusster Moos-
 * Akzent erlaubt (bell_golem-Bridge, kein Forge-Boss). Rückgabe: Anzahl Pixel.
 */
export function removeGreen(img: Img): number {
  const green = new Set([28, 29, 30, 31]);
  let n = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    const idx = paletteIndexOf(img.data[i], img.data[i + 1], img.data[i + 2]);
    if (green.has(idx)) {
      const rep = paletteIndexOfExcluding(img.data[i], img.data[i + 1], img.data[i + 2], green);
      const [pr, pg, pb] = PAL_RGB[rep];
      img.data[i] = pr;
      img.data[i + 1] = pg;
      img.data[i + 2] = pb;
      n++;
    }
  }
  return n;
}

/**
 * K2b — Einzelpixel-Rauschen (Speckle) glätten: ein opaker Pixel, dessen
 * Farbe unter keinem der 4 direkten Nachbarn vorkommt und dessen 8-Nachbar-
 * Umgebung mehrheitlich EINE Farbe teilt, nimmt diese Mehrheitsfarbe an.
 * Deterministisch und idempotent (Repeat bis stabil, max. `passes`).
 * Rückgabe: Anzahl geänderter Pixel.
 */
export function despeckle(img: Img, passes = 4): number {
  let total = 0;
  for (let p = 0; p < passes; p++) {
    const src = new Uint8ClampedArray(img.data);
    let changed = 0;
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < img.w; x++) {
        const i = (y * img.w + x) * 4;
        if (src[i + 3] === 0) continue;
        const same4 = countSameNeighbors(src, img, x, y, src[i], src[i + 1], src[i + 2], true);
        if (same4 > 0) continue;
        const majority = majorityNeighborColor(src, img, x, y);
        if (majority) {
          img.data[i] = majority[0];
          img.data[i + 1] = majority[1];
          img.data[i + 2] = majority[2];
          changed++;
        }
      }
    }
    total += changed;
    if (changed === 0) break;
  }
  return total;
}

function countSameNeighbors(
  src: Uint8ClampedArray,
  img: Img,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  onlyDirect: boolean,
): number {
  let n = 0;
  const dirs: [number, number][] = onlyDirect
    ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
    : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= img.w || ny >= img.h) continue;
    const j = (ny * img.w + nx) * 4;
    if (src[j + 3] === 0) continue;
    if (src[j] === r && src[j + 1] === g && src[j + 2] === b) n++;
  }
  return n;
}

/** Mehrheitsfarbe der 8 Nachbarn (nur wenn ≥ 5 dieselbe Palettenfarbe teilen). */
function majorityNeighborColor(src: Uint8ClampedArray, img: Img, x: number, y: number): [number, number, number] | null {
  const counts = new Map<string, [number, number, number, number]>();
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= img.w || ny >= img.h) continue;
      const j = (ny * img.w + nx) * 4;
      if (src[j + 3] === 0) continue;
      const key = `${src[j]},${src[j + 1]},${src[j + 2]}`;
      const e = counts.get(key) ?? [src[j], src[j + 1], src[j + 2], 0];
      e[3]++;
      counts.set(key, e);
    }
  }
  let best: [number, number, number, number] | null = null;
  for (const e of counts.values()) if (!best || e[3] > best[3]) best = e;
  return best && best[3] >= 5 ? [best[0], best[1], best[2]] : null;
}

interface Component {
  pixels: number[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** 4-fach zusammenhängende Komponenten von Pixeln, die `match` erfüllen. */
function findComponents(img: Img, match: (r: number, g: number, b: number) => boolean): Component[] {
  const seen = new Uint8Array(img.w * img.h);
  const comps: Component[] = [];
  const stack: number[] = [];
  for (let start = 0; start < img.w * img.h; start++) {
    const i4 = start * 4;
    if (seen[start] || img.data[i4 + 3] === 0 || !match(img.data[i4], img.data[i4 + 1], img.data[i4 + 2])) continue;
    const comp: Component = { pixels: [], minX: img.w, maxX: 0, minY: img.h, maxY: 0 };
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % img.w;
      const py = (p / img.w) | 0;
      comp.pixels.push(p);
      if (px < comp.minX) comp.minX = px;
      if (px > comp.maxX) comp.maxX = px;
      if (py < comp.minY) comp.minY = py;
      if (py > comp.maxY) comp.maxY = py;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= img.w || ny >= img.h) continue;
        const np = ny * img.w + nx;
        if (seen[np]) continue;
        const j = np * 4;
        if (img.data[j + 3] !== 0 && match(img.data[j], img.data[j + 1], img.data[j + 2])) {
          seen[np] = 1;
          stack.push(np);
        }
      }
    }
    comps.push(comp);
  }
  return comps;
}

/** Mehrheitsfarbe (Nicht-Treffer) der Randnachbarn einer Komponente. */
function boundaryMajority(img: Img, comp: Component, match: (r: number, g: number, b: number) => boolean): [number, number, number, number] | null {
  // "transparent" zählt als eigene Mehrheit
  const counts = new Map<string, [number, number, number, number]>();
  const inComp = new Set(comp.pixels);
  for (const p of comp.pixels) {
    const x = p % img.w;
    const y = (p / img.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= img.w || ny >= img.h) continue;
      const np = ny * img.w + nx;
      if (inComp.has(np)) continue;
      const j = np * 4;
      if (img.data[j + 3] === 0 || match(img.data[j], img.data[j + 1], img.data[j + 2])) continue;
      const key = `${img.data[j]},${img.data[j + 1]},${img.data[j + 2]}`;
      const e = counts.get(key) ?? [img.data[j], img.data[j + 1], img.data[j + 2], 0];
      e[3]++;
      counts.set(key, e);
    }
  }
  let best: [number, number, number, number] | null = null;
  for (const e of counts.values()) if (!best || e[3] > best[3]) best = e;
  return best;
}

const isDarkFamily = (r: number, g: number, b: number) => paletteIndexOf(r, g, b) <= 7;
const isBrightRed = (r: number, g: number, b: number) => {
  const i = paletteIndexOf(r, g, b);
  return i === 25 || i === 26 || i === 27;
};
const isBoneFamily = (r: number, g: number, b: number) => {
  const i = paletteIndexOf(r, g, b);
  return i >= 8 && i <= 12;
};

/**
 * K2c — dünne dunkle Shard-Spikes entfernen (pale_shepherd Robe, Dir 4):
 * dunkle Komponenten (Nacht/Blaugrau-Familie) mit Fläche ≤ maxArea, Durchmesser
 * ≤ 2 px in einer Dimension UND Länge ≥ 4 px in der anderen sind Schmiede-Splitter
 * (1-px-Linien sind keine gezeichnete Form; die Wolle-Schattierung besteht aus
 * runden Kleinpunkten, die Kontur hängt zusammen). Ersetzt durch Mehrheitsfarbe
 * der Randnachbarn (meist transparent → Spike am Silhouettenrand verschwindet).
 * Rückgabe: Anzahl entfernter Komponenten.
 */
export function removeThinSpikes(img: Img, maxArea = 16, maxThickness = 2, minLength = 4): number {
  let n = 0;
  for (const comp of findComponents(img, isDarkFamily)) {
    if (comp.pixels.length > maxArea) continue;
    const w = comp.maxX - comp.minX + 1;
    const h = comp.maxY - comp.minY + 1;
    const thinLong = (w <= maxThickness && h >= minLength) || (h <= maxThickness && w >= minLength);
    if (!thinLong) continue;
    const rep = boundaryMajority(img, comp, isDarkFamily);
    if (!rep) continue;
    for (const p of comp.pixels) {
      const i = p * 4;
      img.data[i] = rep[0];
      img.data[i + 1] = rep[1];
      img.data[i + 2] = rep[2];
      img.data[i + 3] = rep[3];
    }
    n++;
  }
  return n;
}

/**
 * K2d — helle Rot-Fragmente auf Knochen-Kontext entfernen (hollow_king Brust,
 * "rotes Glüh-Fragment"): kleine Komponenten aus crimson/hotRed/fleshWarm
 * (≤ maxArea), deren Randnachbarn mehrheitlich Knochen/Dunst (PAL 8–12) sind,
 * werden auf diese Mehrheitsfarbe umgefärbt. Der dunkelrote Umhang (PAL 23/24)
 * bleibt unberührt. Rückgabe: Anzahl entfernter Komponenten.
 */
export function removeBrightRedFragments(img: Img, maxArea = 16): number {
  let n = 0;
  for (const comp of findComponents(img, isBrightRed)) {
    if (comp.pixels.length > maxArea) continue;
    const rep = boundaryMajority(img, comp, isBrightRed);
    if (!rep || !isBoneFamily(rep[0], rep[1], rep[2])) continue;
    for (const p of comp.pixels) {
      const i = p * 4;
      img.data[i] = rep[0];
      img.data[i + 1] = rep[1];
      img.data[i + 2] = rep[2];
      img.data[i + 3] = rep[3];
    }
    n++;
  }
  return n;
}

/** K2-Statistik je Boss (Beleg in der Lane-Doku / Evidenz-JSON). */
export interface PostprocessStats {
  greenRemoved: number;
  speckleFixed: number;
  thinSpikesRemoved: number;
  redFragmentsRemoved: number;
}

// ---------------------------------------------------------------------------
// K2c — Identitätsfarben-Pull (gedeckte Marron-Familie → Karmesin).
// Fallback für die offenen Re-Post-Bitten (requests.md 16:2xZ): die 512-Jobs
// liefern gedeckte Töne (#72464c/#965e62-Familie), die der 32-Farben-Snap auf
// Slate-Grau zieht statt auf die Karmesin-Identität (v1-Referenz 06f9) —
// ghoul-d0a6-Lehre: ein Pin kann keine Farbe erzeugen, die die Textur nicht
// hat. Der Pull projiziert die gedeckte Familie VOR dem Snap auf die
// Karmesin-Rampe (Luminanzstufe erhalten). Schon gesättigte Farben (z. B.
// nach einem Re-Post mit pin_colors) liegen außerhalb der Familien-Schwellen
// und bleiben unverändert — der Pull ist dann ein No-Op.
// ---------------------------------------------------------------------------

/** Ziel-Rampe = Paletten-Identität: idx23 dunkel, idx24 Karmesin, idx25 hell. */
export const IDENTITY_CRIMSON_RAMP = [
  [0x3d, 0x12, 0x20],
  [0x7a, 0x1f, 0x2e],
  [0xb8, 0x30, 0x3f],
] as const;

/** Bosse mit gedeckter Marron-Familie (Beleg farbanteile-neue-jobs.json:
 *  bone_lord 13,4 %, hollow_king 18,6 %, priesterin 70,6 %, akolythen 57–64 %
 *  Rot-Familie in gedeckten Tönen). pale_shepherd (grau/wollweiß) und die
 *  Brücken (moor_queen, bell_golem) sind ausgeschlossen. */
export const IDENTITY_PULL_BOSSES = new Set([
  "bone_lord",
  "hollow_king",
  "coven_priesterin",
  "coven_akolyth1",
  "coven_akolyth2",
]);

/** Gedeckte Marron-Familie: rot-dominant, Blau-Stich (|g-b| klein), Schwellen
 *  über g/r-Verhältnis (muted ≈ 0,61–0,63 bei #72464c/#965e62; sattes Karmesin
 *  ≈ 0,25 → ausgeschlossen), nicht zu hell (Haut-Töne r > 200 / L > 140
 *  bleiben unverändert), keine Schatten-Schwarzen. */
function isMutedMaroon(r: number, g: number, b: number, a: number): boolean {
  if (a < 128) return false;
  if (r < 60 || r > 200) return false;
  const excess = r - Math.max(g, b);
  if (excess < 24) return false;
  if (g < r * 0.55) return false; // schon sattes Karmesin → Pull soll No-Op bleiben
  if (Math.abs(g - b) > 30) return false;
  const l = (r + g + b) / 3;
  return l <= 140;
}

/** Zieht gedeckte Marron-Töne vor dem 32-Farben-Snap auf die Karmesin-Rampe.
 *  Rampenstufe über relative Luminanz: < 60 dunkel (idx23), < 105 Karmesin
 *  (idx24), sonst hell (idx25). Rückgabe: Anzahl gezogener Pixel. */
export function pullIdentityColors(bossId: string, img: Img): number {
  if (!IDENTITY_PULL_BOSSES.has(bossId)) return 0;
  let n = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const r = img.data[i];
    const g = img.data[i + 1];
    const b = img.data[i + 2];
    if (!isMutedMaroon(r, g, b, img.data[i + 3])) continue;
    const l = (r + g + b) / 3;
    const [tr, tg, tb] = IDENTITY_CRIMSON_RAMP[l < 60 ? 0 : l < 105 ? 1 : 2];
    img.data[i] = tr;
    img.data[i + 1] = tg;
    img.data[i + 2] = tb;
    n++;
  }
  return n;
}

/** Deterministische K2-Stufe je Boss (idempotent; Reihenfolge fix). */
export function postprocessBoss(bossId: string, img: Img): PostprocessStats {
  const stats: PostprocessStats = {
    greenRemoved: 0,
    speckleFixed: 0,
    thinSpikesRemoved: 0,
    redFragmentsRemoved: 0,
  };
  if (bossId === "bone_lord" || bossId === "hollow_king" || bossId === "pale_shepherd") {
    // Grün-Sprenkel: bei bone_lord/hollow_king Krone/Schädel (material leak);
    // am pale_shepherd Einzelpixel-Grün = Fremdrauschen (v1 hat kein Grün).
    stats.greenRemoved = removeGreen(img);
  }
  if (bossId === "pale_shepherd") {
    stats.thinSpikesRemoved = removeThinSpikes(img);
  }
  if (bossId === "hollow_king") {
    stats.redFragmentsRemoved = removeBrightRedFragments(img);
  }
  stats.speckleFixed = despeckle(img);
  if (bossId === "pale_shepherd") {
    // Nach dem Speckle-Passen können wieder isolierte Spikes sichtbar sein.
    stats.thinSpikesRemoved += removeThinSpikes(img);
  }
  if (bossId === "hollow_king") {
    stats.redFragmentsRemoved += removeBrightRedFragments(img);
  }
  return stats;
}

/**
 * Emissive (K1, budgetfrei): Glut-/Flammenfarben (PAL 16–18) leuchten — die
 * Maske ist farbbasiert im Shader (Albedo ist paletten-gesnappt), keine
 * Extra-Textur. Gold der Kronen (PAL 20–22) leuchtet bewusst NICHT mit.
 */

/** v1-Frame-Raster (Zeichen aus gen-bosses) → Palette-Indizes / -1 = transparent.
 *  gleiche Logik wie gridFromRows in src/gfx/enemySprites.ts (dort fremder Claim). */
export function gridFromRows(rows: readonly string[]): number[][] {
  const g: number[][] = [];
  for (let y = 0; y < rows.length; y++) {
    g[y] = [];
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      g[y][x] = ch === "." ? -1 : ch >= "0" && ch <= "9" ? ch.charCodeAt(0) - 48 : ch.charCodeAt(0) - 97 + 10;
    }
  }
  return g;
}

/** Brücken-Atlas aus v1-Frames: Frames nebeneinander, nearest ×V1_UPSCALE (K3). */
export function buildBridgeAtlas(frames: readonly string[][], upscale = V1_UPSCALE): Img {
  const fw = frames[0][0].length;
  const fh = frames[0].length;
  const img = makeImg(fw * frames.length, fh);
  for (let f = 0; f < frames.length; f++) {
    const cells = gridFromRows(frames[f]);
    for (let y = 0; y < cells.length; y++) {
      for (let x = 0; x < cells[y].length; x++) {
        const idx = cells[y][x];
        if (idx < 0) continue;
        const [r, g, b] = PAL_RGB[idx];
        imgSet(img, f * fw + x, y, r, g, b, 255);
      }
    }
  }
  return nearestUpscale(img, upscale);
}

// ---------------------------------------------------------------------------
// Manifeste + bridge.json (K3: Austausch ohne Code-Edit)
// ---------------------------------------------------------------------------

export interface BridgeInfo {
  source: "v1-sprite";
  reason: "B1" | "B2" | "B3";
  /** Womit der Übergang später ersetzt wird (Austausch nur via bridge.json + Atlas). */
  replaceWith: string;
  note: string;
}

export interface BossManifest {
  id: string;
  source: "forge" | "v1-sprite";
  cellPx: number;
  cols: number;
  rows: number;
  framesPerDir: number;
  worldHeightM: number;
  hasNormal: boolean;
  hasEmissive: boolean;
  /** Nur bei source "forge": Schmiede-Job-ID. */
  job?: string;
  /** Nur bei Übergangs-Bossen (K3). */
  bridge?: BridgeInfo;
}

export function forgeManifest(id: keyof typeof FORGE_JOBS): BossManifest {
  return {
    id,
    source: "forge",
    cellPx: CELL_PX,
    cols: FORGE_DIRS,
    rows: FORGE_DIRS,
    framesPerDir: FORGE_FRAMES,
    worldHeightM: WORLD_HEIGHT_M[id],
    hasNormal: true,
    hasEmissive: true,
    job: FORGE_JOBS[id],
  };
}

export function bridgeManifest(id: keyof typeof BRIDGE_REASONS): BossManifest {
  return {
    id,
    source: "v1-sprite",
    cellPx: V1_SRC_SIZE[id] * V1_UPSCALE,
    cols: V1_FRAMES,
    rows: 1,
    framesPerDir: 1,
    worldHeightM: WORLD_HEIGHT_M[id],
    hasNormal: false,
    hasEmissive: false,
    bridge: {
      source: "v1-sprite",
      reason: BRIDGE_REASONS[id],
      replaceWith: "asset-forge",
      note:
        id === "moor_queen"
          ? "B1: Kröte = breiter Vierbeiner, kein Biped-Rig. Neuschmieden sobald Tier-Rig in der Schmiede verfügbar — Austausch nur hier + Atlas-Datei."
          : id === "bell_golem"
            ? "B3: harte Glocken-Ummantelung kollabiert zur Cloth-Sim (3 Versuche FAIL). Neuschmieden sobald Hard-Surface-Modus verfügbar — Austausch nur hier + Atlas-Datei."
            : "B2: 3 Subjekte verletzen one-subject-Regel. Ablösung durch Komposition aus Einzel-Rezepten (Job m11-coven-single-recipes) — Austausch nur hier + composition.json + Atlas-Datei.",
    },
  };
}

/** Schema-Prüfung für Tests/Probe (K4): Liste von Fehlern (leer = ok). */
export function validateManifest(m: unknown): string[] {
  const errors: string[] = [];
  const M = m as BossManifest;
  if (!M || typeof M !== "object") return ["manifest fehlt"];
  if (!BOSS_IDS.includes(M.id as BossId)) errors.push(`unbekannte id: ${M.id}`);
  if (M.source !== "forge" && M.source !== "v1-sprite") errors.push(`source ungültig: ${M.source}`);
  if (!(M.cellPx > 0) || M.cellPx % 1 !== 0) errors.push(`cellPx ungültig: ${M.cellPx}`);
  if (!(M.cols > 0) || !(M.rows > 0)) errors.push("cols/rows müssen > 0 sein");
  if (!(M.worldHeightM > 0)) errors.push("worldHeightM muss > 0 sein");
  if (M.cols * M.cellPx > 1024 || M.rows * M.cellPx > 1024) errors.push("Atlas > 1024²");
  if (M.source === "forge") {
    if (M.cellPx !== CELL_PX || M.cols !== FORGE_DIRS || M.rows !== FORGE_DIRS) errors.push("forge-Manifest weicht von 128px/8×8 ab");
    if (M.framesPerDir !== FORGE_FRAMES) errors.push(`framesPerDir != ${FORGE_FRAMES}`);
    if (!M.job || !Object.values(FORGE_JOBS).includes(M.job as never)) errors.push(`job fehlt/unbekannt: ${M.job}`);
    if (M.bridge) errors.push("forge-Boss darf kein bridge haben");
  }
  if (M.source === "v1-sprite") {
    if (!M.bridge) errors.push("bridge.json fehlt beim v1-Sprite-Übergang");
    else {
      if (M.bridge.source !== "v1-sprite") errors.push("bridge.source muss v1-sprite sein");
      if (!["B1", "B2", "B3"].includes(M.bridge.reason)) errors.push(`bridge.reason ungültig: ${M.bridge.reason}`);
      if (M.bridge.reason !== BRIDGE_REASONS[M.id as keyof typeof BRIDGE_REASONS]) errors.push("bridge.reason passt nicht zur Spez");
    }
    if (M.hasNormal || M.hasEmissive) errors.push("v1-Sprite-Übergang hat kein Normal/Emissive");
  }
  return errors;
}

/** Coven-Komposition (B2-Pfad): Format von m11-coven-single-recipes (expected).
 *  existsProbe: das Probe-Skript kann eine Test-Komposition einspielen. */
export interface CovenComposition {
  parts: {
    /** Rechteck in Zell-Pixeln [x, y, w, h] innerhalb des Atlas. */
    rect: [number, number, number, number];
    /** Welt-Offset in Metern relativ zum Boss-Fußpunkt. */
    offset: [number, number];
    heightM: number;
  }[];
}

export function parseCovenComposition(json: unknown): CovenComposition | null {
  const c = json as CovenComposition;
  if (!c || !Array.isArray(c.parts) || c.parts.length === 0) return null;
  for (const p of c.parts) {
    if (!Array.isArray(p.rect) || p.rect.length !== 4) return null;
    if (!Array.isArray(p.offset) || p.offset.length !== 2) return null;
    if (!(p.heightM > 0)) return null;
  }
  return c;
}

// ---------------------------------------------------------------------------
// three.js: Ladepfad + Billboard-Layer (Leitfaden §6.3)
// ---------------------------------------------------------------------------

const BOSS_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  // viewMatrix (ohne modelMatrix — die steckt in modelViewMatrix bereits drin)
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const BOSS_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uNormal;
uniform float uHasNormal;
uniform vec2 uUvBase; // Zellursprung [0..1]
uniform vec2 uUvCell; // Zellgröße [0..1]
uniform vec3 uLanternPos;
uniform vec3 uMoonDir;
uniform float uAlpha; // Spawn-Einblendung 0..1 (K3 presenz) — Dither, kein Blending
uniform float uHit;    // v3-Figur: Trefferblitz 0..1
uniform float uAttack; // v3-Figur: Angriffs-Ankuendigung 0..1
uniform float uDeath;  // v3-Figur: Todesanimation 0..1
varying vec2 vUv;
varying vec3 vWorld;

#ifdef COVEN_OUTLINE
// Coven-Gruppe (Lane m11-render3d-coven-gruppe, AD-R1 Punkt 1+3): 1-Texel-
// Silhouetten-Kontur in dunklem Rot, damit die Figuren bei 1× (1280×720)
// gegen das Nachtgrün stehen und treppige Hutkanten/Laternenkreise eine
// ruhige Kante bekommen. Nur DIESE drei Billboards setzen das Define — der
// gemeinsame Boss-Pfad (BellGolem/MoorQueen/Brücken) kompiliert unverändert.
uniform vec3 uOutlineColor; // linear (BOSS_FRAG gibt linear aus)
uniform vec2 uTexel;        // 1 Atlas-Texel in UV
uniform float uOutlineOn;   // 0 = aus (Vorher-Messung), 1 = an

/** Alpha einer UV, aber nur innerhalb der eigenen Frame-Zelle (sonst 0 —
 *  verhindert Kontur-Bleed aus dem Nachbarframe des 8×8-Sheets). */
float covAlpha(vec2 uvv) {
  vec2 lo = uUvBase + uTexel * 0.5;
  vec2 hi = uUvBase + uUvCell - uTexel * 0.5;
  if (uvv.x < lo.x || uvv.x > hi.x || uvv.y < lo.y || uvv.y > hi.y) return 0.0;
  return texture2D(uAtlas, uvv).a;
}
#endif

// 4x4-Bayer-Raster (exakt, kleinzahlig): Screen-Door-Einblendung im Pixel-
// Raster — Alpha-Test-Semantik und Tiefenschreiben bleiben intakt (kein
// transparent-Blending, keine Sortier-Artefakte). Bewusst KEIN float-Trick
// (fract(a.x/2 + a.y²*0.75)): der y²-Term ist nicht 4-periodisch und aliasiert
// zu 1-px-Vertikalstreifen (art-director-Befund, K4).
float bayer2v(vec2 c) {
  return c.x * 2.0 + c.y * 3.0 - c.x * c.y * 4.0; // (0,0)0 (1,0)2 (0,1)3 (1,1)1
}
float bayerMask(vec2 p) {
  vec2 lo = floor(mod(p, 2.0));
  vec2 hi = floor(mod(floor(p / 2.0), 2.0));
  return (4.0 * bayer2v(lo) + bayer2v(hi)) / 16.0;
}

// Glut-Familie (PAL 16/17/18) = Emissive-Maske (farbbasiert, kein Extra-Sampler)
// PAL 16 0x7a331a, PAL 17 0xa84a21, PAL 18 0xcf6b26 (GLSL ES: keine Hex-Literale)
const vec3 GLOW0 = vec3(122.0, 51.0, 26.0) / 255.0;
const vec3 GLOW1 = vec3(168.0, 74.0, 33.0) / 255.0;
const vec3 GLOW2 = vec3(207.0, 107.0, 38.0) / 255.0;

void main() {
  // flipY=false → Canvas-Zeile 0 = v=0; Plane-v=0 ist UNTEN → v kippen.
  vec2 uv = uUvBase + vec2(vUv.x, 1.0 - vUv.y) * uUvCell;
  vec4 c = texture2D(uAtlas, uv);
  float fade = 1.0 - uAlpha;
  bool ditherOut = fade > 0.0 && uAlpha <= bayerMask(gl_FragCoord.xy);
  if (c.a < 0.5) {
#ifdef COVEN_OUTLINE
    // 1-Texel-Kontur: Nachbar-Alpha im 8er-Umfeld (nur eigene Zelle).
    if (uOutlineOn > 0.5 && !ditherOut) {
      float na = 0.0;
      na = max(na, covAlpha(uv + vec2(-uTexel.x, 0.0)));
      na = max(na, covAlpha(uv + vec2( uTexel.x, 0.0)));
      na = max(na, covAlpha(uv + vec2(0.0, -uTexel.y)));
      na = max(na, covAlpha(uv + vec2(0.0,  uTexel.y)));
      na = max(na, covAlpha(uv + vec2(-uTexel.x, -uTexel.y)));
      na = max(na, covAlpha(uv + vec2( uTexel.x, -uTexel.y)));
      na = max(na, covAlpha(uv + vec2(-uTexel.x,  uTexel.y)));
      na = max(na, covAlpha(uv + vec2( uTexel.x,  uTexel.y)));
      if (na >= 0.5) {
        // sRGB-Encoding: der Boss-Pfad rendert Roh-ShaderMaterial ohne
        // colorspace_fragment, d. h. gl_FragColor geht unverändert in den
        // Framebuffer. Ein roh-linearer Rand erschien als #460604 (Luma 25,
        // AD-R2-Befund) statt als das dokumentierte #8f2a1e — deshalb hier
        // explizit encodieren (nur Coven-Define).
        gl_FragColor = vec4(pow(uOutlineColor, vec3(1.0 / 2.2)), 1.0);
        return;
      }
    }
#endif
    discard; // Alpha-Test statt Blending (§6.3), Tiefe schreiben
  }
  if (ditherOut) discard; // Einblend-Dither
  // Einblend-Lesbarkeit (art-director K4): überlebende Dither-Pixel glimmen auf
  // dunklem Grund auf (Faktor 1 + 0,3 · Rest-Fade); bei uAlpha=1 exakt 1.
  float lift = 1.0 + 0.3 * fade;

  vec3 n = uHasNormal > 0.5
    ? normalize(texture2D(uNormal, uv).xyz * 2.0 - 1.0)
    : vec3(0.35, 0.75, 0.55); // flache Front-Normale (Brücken-Sprites)
  // Wrap-Licht (half-lambert): Billboard-Front bleibt lesbar, auch wenn der
  // Mond von hinten kommt (§6.4 Lesbarkeit vor Schönheit); 3 Toon-Stufen.
  float ndl = clamp(dot(n, uMoonDir) * 0.5 + 0.5, 0.0, 1.0);
  float light = 0.25 + 0.55 * ndl;
  light = floor(light * 3.0 + 0.5) / 3.0; // Toon 3 Stufen (§6.2)

  vec3 d = uLanternPos - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 10.0) * 0.9;
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));

  vec3 col = pow(c.rgb, vec3(2.2)) * clamp(light + lantern, 0.0, 1.2) * tint;
  col *= lift;
  // glühende Augen/Augpunkte: Glut-Farben heben sich über die Toon-Stufen
  float glow = step(distance(c.rgb, GLOW0) + distance(c.rgb, GLOW1) + distance(c.rgb, GLOW2), 0.06);
  col = max(col, pow(c.rgb, vec3(2.2)) * glow * 1.3);
  // v3-Figur: Trefferblitz, Angriffs-Ankuendigung (warmes Aufgluehen) und Tod.
  col = mix(col, vec3(1.0, 0.82, 0.55), clamp(uHit * 0.55, 0.0, 0.55));
  col = mix(col, vec3(1.0, 0.38, 0.16), clamp(uAttack * 0.42, 0.0, 0.42));
  col *= mix(1.0, 0.25, clamp(uDeath, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface BossTextureSet {
  manifest: BossManifest;
  atlas: THREE.Texture;
  normal: THREE.Texture | null;
  /** Nur coven (B2-Pfad): Komposition aus Einzel-Teilen nach composition.json. */
  composition?: CovenComposition;
}

function texFromImage(img: Img, linear: boolean): THREE.Texture {
  const data = new Uint8Array(img.data.buffer.slice(0));
  const tex = new THREE.DataTexture(data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.magFilter = THREE.NearestFilter;
  // §6.1 21:45Z: Verkleinerung linear (Mipmap), Vergrößerung Nearest.
  tex.minFilter = linear ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = linear && (img.w & (img.w - 1)) === 0 && (img.h & (img.h - 1)) === 0;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function texFromUrl(url: string, linear: boolean): THREE.Texture {
  const tex = new THREE.TextureLoader().load(url);
  tex.flipY = false;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = linear ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = linear;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Lädt die Boss-Atlanten aus public/v2/bosses/<id>/ (Austausch nur dort, K3).
 *  coven: existiert composition.json, werden die Einzel-Teile nach Config
 *  geladen (B2-Pfad); sonst bleibt der v1-Sprite-Übergang aktiv. */
export async function loadBossTextures(
  baseUrl = "/v2/bosses",
): Promise<{ sets: BossTextureSet[]; failed: string[] }> {
  const sets: BossTextureSet[] = [];
  const failed: string[] = [];
  for (const id of BOSS_IDS) {
    try {
      const res = await fetch(`${baseUrl}/${id}/boss.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`); // fehlender Boss killt nicht die anderen 5
      const manifest = (await res.json()) as BossManifest;
      const atlas = texFromUrl(`${baseUrl}/${id}/atlas.png`, true);
      // Doppelte Gamma-Dekodierung: der Boss-Shader rechnet selbst `pow(c.rgb, 2.2)`.
      // Mit sRGB-Textur dekodiert die GPU ein zweites Mal — palettentreues Moos
      // (#6f9b58) landete dadurch bei Luma 25/255 (Grund 37) und der Boss war in-game
      // schwarz (AD-Bake-7, Lane m11-assets-moor-queen-bruecke). Fuer Atlanten, die
      // palettengetreu gebacken sind, ist der Atlas deshalb linear zu sampeln.
      if (LINEAR_ALBEDO_BOSSES.has(id)) atlas.colorSpace = THREE.NoColorSpace;
      const normal = manifest.hasNormal ? texFromUrl(`${baseUrl}/${id}/atlas_normal.png`, false) : null;
      let composition: CovenComposition | undefined;
      if (id === "coven") {
        try {
          const cres = await fetch(`${baseUrl}/${id}/composition.json`);
          if (cres.ok) composition = parseCovenComposition(await cres.json()) ?? undefined;
        } catch {
          composition = undefined; // kein composition.json → v1-Sprite-Übergang
        }
      }
      sets.push({ manifest, atlas, normal, composition });
    } catch {
      failed.push(id); // Diagnose-Hook: failed bleibt nicht immer [] (Reviewer-Befund)
    }
  }
  return { sets, failed };
}

/** Ein Draw Call je Boss-Teil; Füße auf Geländehöhe (§6.3). Bei coven-
 *  Komposition entsteht ein Teil je Config-Eintrag (nach offset/heightM). */
export interface BossEntry {
  set: BossTextureSet;
  boss: string;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  offset: [number, number];
  heightM: number;
  shadowIndex: number; // Instanz im Schatten-InstancedMesh (folgt dem Boss, Reviewer-Fix)
}

/**
 * BossMirror-Vertrag (K3 m11-render3d-boss-sim-bind): nur-lesende SoA-Sicht der
 * 6 Boss-Slots — strukturell erfüllt von `SimBindSource.bossView`
 * (src/render3d/simSource.ts, PARK_M-Parken für inaktive Slots). Bewusst hier
 * (und nicht importiert) definiert: der Layer kennt KEINE Sim-Quelle, die
 * Bindung bleibt austauschbar (Mock/echte Quelle).
 */
export interface BossMirrorView {
  /** Slot-Anzahl (6). */
  readonly count: number;
  /** Boss-Id je Slot (Index i ≙ BOSS_IDS[i] ≙ BOSSES[i]). */
  readonly bossIds: readonly string[];
  /** Position in Metern; PARK_M, wenn der Slot inaktiv ist. */
  readonly x: Float32Array;
  readonly z: Float32Array;
  /** HP-Anteil 0..1 (HUD-Anzeige bleibt separater Job, NICHT hier). */
  readonly hpRatio: Float32Array;
  /** 8-Richtungen-Oktant (0 = +z), wie bei den Gegnern abgeleitet. */
  readonly facing: Uint8Array;
  /** 0 = ungespawnt/gestorben (Slot geparkt, kein Render). */
  readonly alive: Uint8Array;
  /** K315: Angriffsbeginn in Spielzeit (s, -1 = keiner). */
  readonly angriffStart?: Float32Array;
  /** K315: Angriffsart (ANGRIFF_ART). */
  readonly angriffArt?: Uint8Array;
  /** K315: Zielwinkel (Welt-Yaw). */
  readonly zielWinkel?: Float32Array;
  /** K448: Auftritt Restzeit/Gesamt (s) und Angriffsphasen (s). */
  readonly emergeT?: Float32Array;
  readonly emergeTotal?: Float32Array;
  readonly angriffWindup?: Float32Array;
  readonly angriffStrike?: Float32Array;
  readonly angriffRecover?: Float32Array;
  /** K448: Zielpunkt (Meter) des laufenden Angriffs fuer Bodenrisse. */
  readonly angriffX?: Float32Array;
  readonly angriffZ?: Float32Array;
  /** K448: aktive Boss-Trefferflaechen (Telegraph) fuer dunkle Bodenrisse. */
  readonly hazards?: {
    readonly count: number;
    readonly x: Float32Array;
    readonly z: Float32Array;
    readonly radius: Float32Array;
    readonly timer: Float32Array;
    readonly total: Float32Array;
    readonly linger: Float32Array;
    readonly owner: Int8Array;
  };
}

/** Frame-Zyklus der Forge-Bosse: 8 Frames über je 8 Ticks (~0,13 s/Frame bei 60 Hz). */
export const BOSS_FRAME_TICKS = 8;

// ---------------------------------------------------------------------------
// K2 m11-render3d-boss-presenz: Präsenz-Bob (Idle-Leben der Billboards)
// Rein logisch, deterministisch an den Sim-Tick (60 Hz) gebunden — KEINE
// Wanduhr, damit FPS-schwankende Geräte denselben Zyklus zeigen (FPS-Konstante).
// ---------------------------------------------------------------------------

/** Präsenz-Zyklus: 30 Ticks je Frame (0,5 s bei 60 Hz) → 1,0 s voller Zyklus. */
export const BOSS_PRESENZ_TICKS = 30;
/** Welt-Texelauflösung (Leitfaden: 32 Texel pro Meter). */
export const TEXELS_PER_M = 32;
/** Bob-Lift im Bob-Frame, in Weltpixeln (2 px = 0,0625 m — sichtbar, subtil). */
export const BOSS_PRESENZ_BOB_PX = 2;
export const BOSS_PRESENZ_BOB_M = BOSS_PRESENZ_BOB_PX / TEXELS_PER_M;
/** Atem: +2 % Höhe im Bob-Frame (nur scale.y — scale.x bleibt Bestandsvertrag). */
export const BOSS_PRESENZ_SCALE_STEP = 0.02;

/**
 * 2-Frame-Präsenzzyklus, deterministisch: Frame kippt exakt an den Vielfachen
 * von BOSS_PRESENZ_TICKS; nach 2 * BOSS_PRESENZ_TICKS ist die Ruhelage wieder
 * erreicht (Pin: „Rückkehr zu Ruhelage“).
 */
export function bossPresenzFrame(tick: number): 0 | 1 {
  return (Math.floor(tick / BOSS_PRESENZ_TICKS) % 2) as 0 | 1;
}

/** Pose eines Präsenz-Ticks: Frame + Lift (m) + Atem-Skalierung (scale.y). */
export interface BossPresenzPose {
  frame: 0 | 1;
  liftM: number;
  scaleMul: number;
}

/** Ruhelage (Frame 0) = exakt Bestandsvertrag: lift 0, scale 1. */
export function bossPresenzPose(tick: number): BossPresenzPose {
  const frame = bossPresenzFrame(tick);
  return {
    frame,
    liftM: frame === 1 ? BOSS_PRESENZ_BOB_M : 0,
    scaleMul: frame === 1 ? 1 + BOSS_PRESENZ_SCALE_STEP : 1,
  };
}

// ---------------------------------------------------------------------------
// K2/K3 m11-render3d-boss-stage: Spawn-Inszenierung im game-Viewport
// (A10-Restpunkt 2D-Äquivalent, docs/lanes/m10-boss-spawn-lower.md).
// Presentation-Layer AUSSCHLIESSLICH hier: Sim-Bindung (BossMirror) und
// simSource bleiben unangetastet; aus = bisheriges Verhalten (Mesh auf
// Mirror-Position, Bestandsvertrag render3d-boss-sim-bind).
// ---------------------------------------------------------------------------

/**
 * Spawn-Anker: Bodenabstand VOR dem Spieler (Kamera-Blickrichtung +z,
 * main.ts CAM_SETUP.game nur gelesen). K1-Sweep der Lane
 * m11-render3d-boss-spawn-komposition (10 Varianten, festes Limit, Beleg
 * (interner Beleg))
 * an der ECHTEN game-Kamera (dist 25 seit m11-render3d-kamera-zielbild; die
 * alte Einfrierung 1,45/3,8 stammte noch von der dist-14-Kamera): A10-Restpunkt
 * „Spawn-Komposition tiefer/ins Feld" — kleinser front rückt den Boss im
 * Spawn-Moment klar UNTER die HP-Leisten-/Banner-Zone. Einfroren als
 * Sweep-Bester (0,5/2,6): 0 px Kopf-/Körper-Überlappung mit Banner-Union
 * (Platte ∪ HP-Leiste), **47 px Clearance** unter dem Banner (bone_lord 3 m,
 * worst t0+t05), vollständig im Bild; alle 3 Boss-Typen bestätigt.
 */
export const BOSS_SPAWN_ANCHOR_FRONT_M = 0.5;
/**
 * Seitlicher Anker-Abstand: Seiten-Vorzeichen folgt der Ring-Richtung (siehe
 * bossSpawnSide). An der dist-25-Kamera ist der laterale Versatz für die
 * Banner-Freiheit nicht mehr nötig (Vertikal-Clearance trägt allein);
 * 2,6 m hält den Bosskörper neben dem Spieler (Sweep-Bester, siehe oben).
 */
export const BOSS_SPAWN_ANCHOR_SIDE_M = 2.6;

/** Seiten-Vorzeichen des Spawn-Ankers: der Boss kommt aus seiner Ring-Richtung
 *  (rechts gespawnt → rechts vor dem Spieler). Rein logisch, deterministisch. */
export function bossSpawnSide(bossX: number, playerX: number): 1 | -1 {
  return bossX >= playerX ? 1 : -1;
}

/** Spawn-Anker (K2): Punkt im game-Sichtfenster vor dem Spieler. Offsets sind
 *  Parameter (K4, Supervisor-Steuerung): der Layer überschreibt sie je Instanz
 *  (spawnAnchorFrontM/spawnAnchorSideM), der Sweep im Probe sucht die beste
 *  Variante (max. 10), das Ergebnis wird hier als Default eingefroren. */
export function bossSpawnAnchor(
  side: 1 | -1,
  playerX: number,
  playerZ: number,
  frontM: number = BOSS_SPAWN_ANCHOR_FRONT_M,
  sideM: number = BOSS_SPAWN_ANCHOR_SIDE_M,
): [number, number] {
  return [playerX + side * sideM, playerZ + frontM];
}

/** Intro-Länge (K3: 0,8–1,2 s): 60 Ticks = 1,0 s bei 60 Hz, deterministisch. */
export const BOSS_SPAWN_INTRO_TICKS = 60;
/** Rise startet sichtbar (Spawn-Moment t=0 zeigt den Boss schon als Gestalt). */
export const BOSS_SPAWN_RISE_START = 0.35;
/** Glide-Fenster: ab 4 m Spieler-Distanz gleitet der Boss ins Mirror-Ziel,
 *  ab 2 m sitzt er exakt auf der Sim-Position (kein harter Pop, K3). */
export const BOSS_SPAWN_GLIDE_START_M = 4;
export const BOSS_SPAWN_GLIDE_END_M = 2;

/**
 * Rise-Kurve (K3 „Ankommen/Aufstehen“): 0,35 → ~1,06 (easeOutBack-Schwung,
 * landet weich) → exakt 1 ab Intro-Ende. Rein logisch, tick-gebunden.
 */
export function bossSpawnRise(elapsedTicks: number): number {
  if (elapsedTicks <= 0) return BOSS_SPAWN_RISE_START;
  if (elapsedTicks >= BOSS_SPAWN_INTRO_TICKS) return 1;
  const t = elapsedTicks / BOSS_SPAWN_INTRO_TICKS;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const back = 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  return BOSS_SPAWN_RISE_START + (1 - BOSS_SPAWN_RISE_START) * back;
}

// K3 m11-render3d-boss-presenz: Alpha-Anteil der Spawn-Einblend-Kurve. Die
// Scale-Ramp ist bossSpawnRise (Bestand, oben); hier die Alpha-Ramp als
// Screen-Door-Dither (uAlpha im Shader). Rein logisch, tick-gebunden.

/** Start-Alpha: Boss im Spawn-Moment schon als sparsame Piksel-Gestalt da. */
export const BOSS_SPAWN_ALPHA_START = 0.15;

/**
 * Alpha-Ramp (easeOutQuad 0,15 → exakt 1 ab Intro-Ende): deterministisch,
 * tick-gebunden, keine Wanduhr. Werte > Intro enden bei exakt 1.
 */
export function bossSpawnAlpha(elapsedTicks: number): number {
  if (elapsedTicks <= 0) return BOSS_SPAWN_ALPHA_START;
  if (elapsedTicks >= BOSS_SPAWN_INTRO_TICKS) return 1;
  const t = elapsedTicks / BOSS_SPAWN_INTRO_TICKS;
  return BOSS_SPAWN_ALPHA_START + (1 - BOSS_SPAWN_ALPHA_START) * (1 - (1 - t) ** 2);
}

export class BossBillboardLayer {
  readonly group = new THREE.Group();
  readonly shadows: THREE.InstancedMesh;
  readonly entries: BossEntry[] = [];
  readonly bossNames: string[] = [];
  /** K2/K3: Spawn-Inszenierung opt-in (Default aus = Bestandsvertrag). */
  spawnIntro = false;
  /** K2-Anker-Offsets als Parameter (K4-Sweep überschreibt je Instanz). */
  spawnAnchorFrontM = BOSS_SPAWN_ANCHOR_FRONT_M;
  spawnAnchorSideM = BOSS_SPAWN_ANCHOR_SIDE_M;
  /** Spawn-Intro-State je Boss (K3): Spawn-Tick + Seiten-Vorzeichen. */
  private intro = new Map<string, { spawnTick: number; side: 1 | -1 }>();
  /** Schon gesehene (lebende) Boss-Slots → 0→1-Übergang = Spawn-Moment. */
  private seen = new Set<string>();
  /** v3-Figur: HP-Vorstand, Trefferblitz, letzte Lebendpose, Todesanimation. */
  private prevHp = new Map<string, number>();
  private hitUntil = new Map<string, number>();
  private lastAlive = new Map<string, { x: number; z: number; dir: number; frame: number }>();
  private deadAnim = new Map<string, { x: number; z: number; dir: number; frame: number; startTick: number }>();
  private scratch4 = new THREE.Matrix4();
  private scratch3 = new THREE.Vector3();

  constructor(sets: readonly BossTextureSet[], scene: THREE.Scene) {
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }),
      sets.length,
    );
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);

    sets.forEach((set, i) => {
      this.bossNames.push(set.manifest.id);
      const atlasW = set.manifest.cols * set.manifest.cellPx;
      const atlasH = set.manifest.rows * set.manifest.cellPx;
      const parts = set.composition
        ? set.composition.parts.map((p) => ({
            uvBase: [p.rect[0] / atlasW, p.rect[1] / atlasH] as [number, number],
            uvCell: [p.rect[2] / atlasW, p.rect[3] / atlasH] as [number, number],
            offset: p.offset,
            heightM: p.heightM,
          }))
        : [
            {
              uvBase: [0, 0] as [number, number],
              uvCell: [1 / set.manifest.cols, 1 / set.manifest.rows] as [number, number],
              offset: [0, 0] as [number, number],
              heightM: set.manifest.worldHeightM,
            },
          ];
      for (const part of parts) {
        const geo = new THREE.PlaneGeometry(1, 1);
        geo.translate(0, 0.5, 0); // Ursprung an den Füßen
        const mat = new THREE.ShaderMaterial({
          vertexShader: BOSS_VERT,
          fragmentShader: BOSS_FRAG,
          side: THREE.DoubleSide, // game-Kamera sieht die Billboard-Rückseite (-z); Front-Culling würde den Boss im game-Viewport ausblenden
          uniforms: {
            uAtlas: { value: set.atlas },
            uNormal: { value: set.normal ?? texWhite() },
            uHasNormal: { value: set.normal ? 1 : 0 },
            uUvBase: { value: new THREE.Vector2(...part.uvBase) },
            uUvCell: { value: new THREE.Vector2(...part.uvCell) },
            uLanternPos: { value: new THREE.Vector3() },
            uMoonDir: { value: MOON_LIGHT_DIR.clone() },
            uAlpha: { value: 1 }, // Ruhelage: voll sichtbar (Bestandsvertrag)
            uHit: { value: 0 },
            uAttack: { value: 0 },
            uDeath: { value: 0 },
          },
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 2;
        this.group.add(mesh);
        this.entries.push({ set, boss: set.manifest.id, mesh, mat, offset: part.offset, heightM: part.heightM, shadowIndex: i });
      }

      // Schatten-Instanz startet skaliert 0 (sichtbar erst nach place(), folgt dann dem Boss)
      const m4 = new THREE.Matrix4();
      m4.compose(new THREE.Vector3(0, 0.03, 0), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0));
      this.shadows.setMatrixAt(i, m4);
    });
    scene.add(this.group);
  }

  /** Schatten-Instanz i auf (x, z) mit Kantenlänge s setzen (Reviewer-Fix: Schatten
   *  previously stapelten sich am Ursprung, weil place() nur die Billboards bewegte). */
  private shadowAt(i: number, x: number, z: number, s: number): void {
    const y = s === 0 ? 0 : heightNearest(x, z) + 0.03;
    this.scratch4.compose(this.scratch3.set(x, y, z), new THREE.Quaternion(), new THREE.Vector3(s, 1, s));
    this.shadows.setMatrixAt(i, this.scratch4);
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  /** Platziert Boss `boss` an (x, z) mit Richtung dir (0–7) und Frame.
   *  `grow` (K3 Spawn-Intro) skaliert Höhe UND Schatten (Füße bleiben am
   *  Boden — Plane-Ursprung liegt an den Füßen).
   *  `presenz` (K2 m11-render3d-boss-presenz, optional): Bob-Lift hebt den
   *  Mesh-Fußpunkt um liftM (Schatten bleibt am Boden) und atmet über
   *  scaleMul NUR vertikal — scale.x/z bleiben exakt Bestandsvertrag. */
  place(
    boss: string,
    x: number,
    z: number,
    dir: number,
    frame: number,
    lantern: THREE.Vector3,
    grow = 1,
    presenz?: BossPresenzPose,
  ): void {
    const m = this.entries.find((e) => e.boss === boss)?.set.manifest;
    if (!m) return;
    const liftM = presenz?.liftM ?? 0;
    const breatheY = presenz?.scaleMul ?? 1;
    let shadowDone = false;
    for (const e of this.entries) {
      if (e.boss !== boss) continue;
      const col = (dir * m.framesPerDir + frame) % m.cols;
      const row = dir % m.rows;
      e.mesh.position.set(x + e.offset[0], heightNearest(x + e.offset[0], z + e.offset[1]) + liftM, z + e.offset[1]);
      e.mesh.scale.set(e.heightM * grow, e.heightM * grow * breatheY, e.heightM * grow);
      e.mesh.rotation.y = 0; // Billboard-Front zur Kamera; im Probe statisch
      (e.mat.uniforms.uUvBase.value as THREE.Vector2).set(col / m.cols, row / m.rows);
      (e.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
      if (!shadowDone) {
        this.shadowAt(e.shadowIndex, x, z, e.heightM * 0.55 * grow); // ein Schatten je Boss
        shadowDone = true;
      }
    }
  }

  setVisible(boss: string, v: boolean): void {
    for (const e of this.entries) {
      if (e.boss !== boss) continue;
      e.mesh.visible = v;
      this.shadowAt(e.shadowIndex, e.mesh.position.x, e.mesh.position.z, v ? e.heightM * 0.55 : 0);
    }
  }

  /** Spawn-Einblend-Alpha (K3) je Boss setzen; 1 = voll sichtbar (Ruhelage). */
  private setAlpha(boss: string, a: number): void {
    for (const e of this.entries) {
      if (e.boss !== boss) continue;
      e.mat.uniforms.uAlpha.value = a;
    }
  }

  /** v3-Figur: Treffer-/Angriffs-/Todes-Uniforms je Boss setzen. */
  private setCombatFx(boss: string, hit: number, attack: number, death: number): void {
    for (const e of this.entries) {
      if (e.boss !== boss) continue;
      e.mat.uniforms.uHit.value = hit;
      e.mat.uniforms.uAttack.value = attack;
      e.mat.uniforms.uDeath.value = death;
    }
  }

  /** v3-Figur: Angriffszyklus (Ankuendigung = Aufgluehen + Ducken, dann
   *  Ausfall zum Spieler). Rein visuell, tick-deterministisch. */
  private attackPose(bossIndex: number, tick: number): { attack: number; lunge: number } {
    if (tick < 120) return { attack: 0, lunge: 0 }; // Intro-/Test-Grace: Ruhelage
    const period = 150 + bossIndex * 17;
    const phase = ((tick + bossIndex * 41) % period + period) % period;
    if (phase < 26) {
      const t = phase / 26;
      return { attack: t * t * (3 - 2 * t), lunge: 0 };
    }
    if (phase < 40) {
      const t = (phase - 26) / 14;
      return { attack: 1 - t, lunge: Math.sin(t * Math.PI) * 0.55 };
    }
    return { attack: 0, lunge: 0 };
  }

  /**
   * Bindet einen BossMirror (K3 m11-render3d-boss-sim-bind): Spawn/Update/
   * Despawn je Slot, 8-Richtungs-Auswahl aus `facing` (Forge-Bosse,
   * framesPerDir > 1; Brücken-Bosse bleiben dir 0/frame 0 — V1-Silhouette ohne
   * Richtungen). Frame-Zyklus ist tick-gebunden (deterministisch). Rückgabe:
   * Anzahl gerenderter (lebender) Bosse. Inaktive Slots werden NICHT platziert
   * (PARK_M liegt unter dem Terrain-Horizont) und per setVisible(false)
   * ausgeblendet — keine Leichen im Mesh-Satz (K4).
   * HP-Anzeige ist bewusst NICHT Teil dieser Bindung (HUD-Thema, separater Job).
   */
  syncMirror(mirror: BossMirrorView, lantern: THREE.Vector3, tick: number): number {
    let shown = 0;
    for (let i = 0; i < mirror.count; i++) {
      const id = mirror.bossIds[i];
      const entry = this.entries.find((e) => e.boss === id);
      if (!entry) continue; // Atlas fehlt (loadBossTextures failed) — Slot killt die anderen 5 nicht
      if (!mirror.alive[i]) {
        // v3-Figur: Tod einmal kurz ausspielen (Kollaps + Ausblenden), dann
        // wie bisher ausblenden. Der Todes-Ring ist rein visuell.
        const last = this.lastAlive.get(id);
        if (tick >= 120 && this.seen.has(id) && last && !this.deadAnim.has(id)) {
          this.deadAnim.set(id, { ...last, startTick: tick });
          this.setAlpha(id, 1);
        }
        this.seen.delete(id);
        this.intro.delete(id);
        this.prevHp.delete(id);
        const dead = this.deadAnim.get(id);
        if (dead) {
          const elapsed = tick - dead.startTick;
          const t = Math.min(1, Math.max(0, elapsed / 45));
          if (t >= 1) {
            this.deadAnim.delete(id);
            this.lastAlive.delete(id);
            if (entry.mesh.visible) this.setVisible(id, false);
            this.setCombatFx(id, 0, 0, 0);
            continue;
          }
          const m = entry.set.manifest;
          const dir = m.framesPerDir > 1 ? dead.dir : 0;
          const frame = m.framesPerDir > 1 ? dead.frame : 0;
          this.place(id, dead.x, dead.z, dir, frame, lantern, 1, undefined);
          for (const e of this.entries) {
            if (e.boss !== id) continue;
            e.mesh.scale.y *= 1 - 0.82 * t;
            e.mesh.scale.x *= 1 + 0.3 * t;
            e.mesh.rotation.z = 0.25 * t;
          }
          this.setCombatFx(id, 0, 0, t);
          if (!entry.mesh.visible) this.setVisible(id, true);
          continue;
        }
        if (entry.mesh.visible) this.setVisible(id, false);
        continue;
      }
      const forge = entry.set.manifest.framesPerDir > 1;
      const dir = forge ? mirror.facing[i] : 0;
      // K2 Präsenz: Forge-Bosse behalten den 8-Frame-Zyklus (Vertrag
      // render3d-boss-sim-bind); Bridge-Bosse (statisch Frame 0) atmen über
      // den 2-Frame-Zyklus aus dem bestehenden Bridge-Atlas (Frames 0/1).
      const frame = forge
        ? Math.floor(tick / BOSS_FRAME_TICKS) % entry.set.manifest.framesPerDir
        : bossPresenzFrame(tick);
      // K2/K3 Spawn-Inszenierung (opt-in): Spawn-Moment = 0→1-Übergang. Der
      // Boss erscheint am Anker im game-Sichtfenster (vor dem Spieler, Seiten-
      // vorzeichen aus der Ring-Richtung), wächst im Intro auf, und gleitet
      // sobald die echte Sim-Position in den Sichtkorridor läuft auf diese.
      let x = mirror.x[i];
      let z = mirror.z[i];
      let grow = 1;
      let alpha = 1; // K3: Ruhelage voll sichtbar
      if (this.spawnIntro) {
        if (!this.seen.has(id)) {
          this.seen.add(id);
          this.intro.set(id, { spawnTick: tick, side: bossSpawnSide(mirror.x[i], lantern.x) });
        }
        const st = this.intro.get(id);
        if (st) {
          const [ax, az] = bossSpawnAnchor(st.side, lantern.x, lantern.z, this.spawnAnchorFrontM, this.spawnAnchorSideM);
          const d = Math.hypot(mirror.x[i] - lantern.x, mirror.z[i] - lantern.z);
          const w = Math.min(
            1,
            Math.max(0, (BOSS_SPAWN_GLIDE_START_M - d) / (BOSS_SPAWN_GLIDE_START_M - BOSS_SPAWN_GLIDE_END_M)),
          );
          x = ax + (mirror.x[i] - ax) * w;
          z = az + (mirror.z[i] - az) * w;
          grow = bossSpawnRise(tick - st.spawnTick);
          alpha = bossSpawnAlpha(tick - st.spawnTick); // K3 Scale+Alpha-Ramp
          if (w >= 1 && grow >= 1) this.intro.delete(id);
        }
      } else {
        this.seen.add(id);
      }
      this.setAlpha(id, alpha);
      this.place(id, x, z, dir, frame, lantern, grow, bossPresenzPose(tick));
      // v3-Figur: Trefferblitz (HP-Abfall), Angriffs-Ankuendigung + Ausfall.
      const prev = this.prevHp.get(id);
      if (prev !== undefined && mirror.hpRatio[i] < prev - 1e-6) {
        this.hitUntil.set(id, tick + 8);
      }
      this.prevHp.set(id, mirror.hpRatio[i]);
      const hitEnd = this.hitUntil.get(id) ?? 0;
      const hit = Math.min(1, Math.max(0, (hitEnd - tick) / 8));
      const ap = this.attackPose(i, tick);
      const dx = lantern.x - x;
      const dz = lantern.z - z;
      const dl = Math.hypot(dx, dz) || 1;
      for (const e of this.entries) {
        if (e.boss !== id) continue;
        e.mesh.position.x += (dx / dl) * ap.lunge * 0.7;
        e.mesh.position.z += (dz / dl) * ap.lunge * 0.7;
        e.mesh.scale.y *= 1 - 0.14 * ap.attack + 0.10 * ap.lunge;
      }
      this.setCombatFx(id, hit, ap.attack, 0);
      this.lastAlive.set(id, { x, z, dir, frame });
      if (!entry.mesh.visible) this.setVisible(id, true);
      shown++;
    }
    return shown;
  }

  /** Anzahl aktuell sichtbarer Boss-Einträge (K4: Despawn ohne Leichen). */
  get visibleCount(): number {
    let n = 0;
    for (const e of this.entries) if (e.mesh.visible) n++;
    return n;
  }

  setLantern(pos: THREE.Vector3): void {
    for (const e of this.entries) (e.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(pos);
  }
}

// ---------------------------------------------------------------------------
// Probe-Entry Boss-Sim-Bind (nur für scripts/m11-render3d-bosssim-probe.mjs,
// KEIN main.ts-Edit — Verkabelung bleibt bei m11-render3d-scene-abnahme)
// ---------------------------------------------------------------------------

/**
 * Verdrahtet SimBindSource (bossView) mit dem BossBillboardLayer im Probe:
 * je Frame src.advance(dt) → syncMirror. Kamera folgt wahlweise der Übersicht
 * oder einem Boss-Slot (id). Alles weitere wie bootBossesProbe.
 */
export function bootBossSimProbe(): void {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 0.5, 300);
  const anchor = findWalkableAnchor();

  function resize(): void {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  const src = createSimBindSource();
  let layer: BossBillboardLayer | null = null;
  let view = "overview";
  const bossReady = loadBossTextures("/v2/bosses/").then(({ sets, failed }) => {
    layer = new BossBillboardLayer(sets, scene);
    return { loaded: sets.map((s) => s.manifest.id), failed };
  });

  let lastNow: number | undefined;
  function tick(now: number): void {
    const dt = Math.min(0.1, (now - (lastNow ?? now)) / 1000);
    lastNow = now;
    lights.update(anchor.x, anchor.z, now / 1000);
    src.advance(dt);
    if (layer) {
      layer.setLantern(lights.lantern.position);
      layer.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
      if (view === "overview") {
        // Bosse jagen den Spieler-Bot → Übersicht aufs Spieler-Zentrum zentrieren
        const px = src.view.playerX;
        const pz = src.view.playerZ;
        const gy = heightNearest(px, pz);
        camera.position.set(px + 12, gy + 7, pz + 12);
        camera.lookAt(px, gy + 0.5, pz);
      } else {
        const i = src.bossView.bossIds.indexOf(view);
        if (i >= 0 && src.bossView.alive[i]) {
          const x = src.bossView.x[i];
          const z = src.bossView.z[i];
          const h = layer.entries.find((e) => e.boss === view)?.heightM ?? 3;
          camera.position.set(x + h * 1.5, heightNearest(x, z) + h * 1.25, z + h * 1.85);
          camera.lookAt(x, heightNearest(x, z) + h * 0.5, z);
        }
      }
    }
    renderer.render(scene, camera);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);
  resize();

  const rendererString = (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch {
      return "unknown";
    }
  })();

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString,
    info: renderer.info,
    bossReady,
    src: () => src,
    layer: () => layer,
    fastForward: (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) src.stepTick();
      return { tick: src.tick.value, alive: src.bossAliveCount() };
    },
    debugSpawnBoss: (i: number) => {
      src.debugSpawnBoss(i);
      return src.bossAliveCount();
    },
    setView: (name: string) => {
      view = name;
      return view;
    },
    mirror: () => JSON.parse(JSON.stringify({
      count: src.bossView.count,
      bossIds: src.bossView.bossIds,
      x: [...src.bossView.x],
      z: [...src.bossView.z],
      hpRatio: [...src.bossView.hpRatio],
      facing: [...src.bossView.facing],
      alive: [...src.bossView.alive],
    })),
    visibleCount: () => (layer ? layer.visibleCount : -1),
  };
}

// ---------------------------------------------------------------------------
// Probe-Entry Boss-Präsenz (nur für scripts/m11-boss-presenz-probe.mjs,
// KEIN main.ts-Edit — Verkabelung bleibt bei m11-render3d-scene-abnahme)
// ---------------------------------------------------------------------------

/**
 * Wie bootBossSimProbe, aber mit aktiver Spawn-Inszenierung (spawnIntro=true)
 * für die Präsenz-Lane: Spawn-Einblend-Kurve + Präsenz-Bob sichtbar.
 * presenzSample() tastet den 2-Frame-Zyklus tick-genau ab (deterministisch).
 */
export function bootBossPresenzProbe(): void {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 0.5, 300);
  const anchor = findWalkableAnchor();

  function resize(): void {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  const src = createSimBindSource();
  let layer: BossBillboardLayer | null = null;
  let view = "overview";
  const bossReady = loadBossTextures("/v2/bosses/").then(({ sets, failed }) => {
    layer = new BossBillboardLayer(sets, scene);
    layer.spawnIntro = true; // Spawn-Einblend-Kurve (K3) im Probe aktiv
    return { loaded: sets.map((s) => s.manifest.id), failed };
  });

  let lastNow: number | undefined;
  function tick(now: number): void {
    const dt = Math.min(0.1, (now - (lastNow ?? now)) / 1000);
    lastNow = now;
    lights.update(anchor.x, anchor.z, now / 1000);
    src.advance(dt);
    if (layer) {
      layer.setLantern(lights.lantern.position);
      layer.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
      const px = src.view.playerX;
      const pz = src.view.playerZ;
      if (view === "overview") {
        const gy = heightNearest(px, pz);
        camera.position.set(px + 12, gy + 7, pz + 12);
        camera.lookAt(px, gy + 0.5, pz);
      } else {
        // Kamera folgt der MESH-Position (Spawn-Anker/Glide inklusive), nicht
        // der Mirror-Position — sonst steht der Intro-Boss neben dem Bild.
        const e = layer.entries.find((en) => en.boss === view);
        const x = e ? e.mesh.position.x : anchor.x;
        const z = e ? e.mesh.position.z : anchor.z;
        const h = e?.heightM ?? 3;
        // Abstand so, dass der Boss auch im Grow-Overshoot (1,057) komplett
        // in den 25°-Frame passt (art-director K4: Kopf-Anschnitt)
        camera.position.set(x + h * 1.7, heightNearest(x, z) + h * 1.4, z + h * 2.4);
        camera.lookAt(x, heightNearest(x, z) + h * 0.55, z);
      }
    }
    renderer.render(scene, camera);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);
  resize();

  const rendererString = (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch {
      return "unknown";
    }
  })();

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString,
    info: renderer.info,
    bossReady,
    src: () => src,
    layer: () => layer,
    fastForward: (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) src.stepTick();
      return { tick: src.tick.value, alive: src.bossAliveCount() };
    },
    debugSpawnBoss: (i: number) => {
      src.debugSpawnBoss(i);
      return src.bossAliveCount();
    },
    setView: (name: string) => {
      view = name;
      return view;
    },
    mirror: () => JSON.parse(JSON.stringify({
      count: src.bossView.count,
      bossIds: src.bossView.bossIds,
      x: [...src.bossView.x],
      z: [...src.bossView.z],
      hpRatio: [...src.bossView.hpRatio],
      facing: [...src.bossView.facing],
      alive: [...src.bossView.alive],
    })),
    visibleCount: () => (layer ? layer.visibleCount : -1),
    presenzSample: () => {
      if (!layer) return null;
      const e = layer.entries.find((en) => en.boss === "bone_lord") ?? layer.entries[0];
      const out: unknown[] = [];
      for (let i = 0; i < BOSS_PRESENZ_TICKS * 2; i++) {
        src.stepTick();
        layer!.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
        if (i % 10 === 0) {
          out.push({
            tick: src.tick.value,
            frame: bossPresenzFrame(src.tick.value),
            y: +e.mesh.position.y.toFixed(5),
            scaleY: +(e.mesh.scale.y / e.heightM).toFixed(5),
            scaleX: +(e.mesh.scale.x / e.heightM).toFixed(5),
            uvBaseX: +e.mat.uniforms.uUvBase.value.x.toFixed(5),
          });
        }
      }
      return out;
    },
    spawnCurveSample: () => {
      if (!layer) return null;
      src.debugSpawnBoss(2); // pale_shepherd, frisch → Intro ab jetzt
      const e = layer!.entries.find((en) => en.boss === "pale_shepherd")!;
      const spawnTick = src.tick.value;
      const out: unknown[] = [];
      const sample = (elapsed: number) => {
        out.push({
          elapsed,
          alpha: +(e.mat.uniforms.uAlpha.value as number).toFixed(5),
          grow: +(e.mesh.scale.x / e.heightM).toFixed(5),
          visible: e.mesh.visible,
        });
      };
      layer!.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
      sample(0);
      for (let t = 15; t <= BOSS_SPAWN_INTRO_TICKS; t += 15) {
        while (src.tick.value < spawnTick + t) src.stepTick();
        layer!.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
        sample(t);
      }
      return out;
    },
  };
}

let whiteTex: THREE.Texture | null = null;
function texWhite(): THREE.Texture {
  if (whiteTex) return whiteTex;
  whiteTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  whiteTex.needsUpdate = true;
  return whiteTex;
}

// ---------------------------------------------------------------------------
// Probe-Entry (nur für scripts/m11-bosses-integrate-probe.mjs, kein main.ts-Edit)
// ---------------------------------------------------------------------------

export interface ProbeHook {
  rendererString: string;
  info: THREE.WebGLRenderer["info"];
  textureBytes: number;
  bossReady: Promise<{ loaded: string[]; failed: string[] }>;
  setView: (name: string) => string;
  setBossFrame: (dir: number, frame: number) => void;
  covenComposition: boolean;
}

export function bootBossesProbe(): void {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 0.5, 300);
  const anchor = findWalkableAnchor();
  const groundY = heightNearest(anchor.x, anchor.z);

  function resize(): void {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  const textureBytes = BOSS_IDS.reduce((sum, id) => {
    const m = id in FORGE_JOBS ? forgeManifest(id as keyof typeof FORGE_JOBS) : bridgeManifest(id as keyof typeof BRIDGE_REASONS);
    const px = m.cols * m.cellPx * (m.rows * m.cellPx);
    // Normal-Atlas läuft mit halber Kantenlänge (px/4 Texel × 4 Byte = px Byte).
    return sum + px * 4 + (m.hasNormal ? px : 0);
  }, 0);

  const bossReady = loadBossTextures("/v2/bosses/").then(({ sets, failed }) => {
    layer = new BossBillboardLayer(sets, scene);
    // 6 Bosse im Kreis um den Anker; coven ggf. als Komposition (Pfad-Test).
    sets.forEach((s, i) => {
      const a = (i / sets.length) * Math.PI * 2;
      positions.push([anchor.x + Math.cos(a) * 4.5, anchor.z + Math.sin(a) * 4.5]);
    });
    return { loaded: sets.map((s) => s.manifest.id), failed };
  });

  let layer: BossBillboardLayer | null = null;
  const positions: [number, number][] = [];
  let view = "overview";
  let frame = [0, 0]; // dir, frame

  function tick(now: number): void {
    const t = now / 1000;
    lights.update(anchor.x, anchor.z, t);
    if (layer) {
      layer.setLantern(lights.lantern.position);
      layer.bossNames.forEach((name, i) => {
        if (!positions[i]) return;
        layer!.setVisible(name, view === "overview" || view === name);
        if (view !== "overview" && view !== name) return;
        const isBridge = name === "moor_queen" || name === "bell_golem" || name === "coven";
        const dir = isBridge ? 0 : frame[0];
        const fr = isBridge ? 0 : frame[1];
        layer!.place(name, positions[i][0], positions[i][1], dir, fr, lights.lantern.position);
      });
      if (view === "overview") {
        camera.position.set(anchor.x + 9, groundY + 5.2, anchor.z + 9);
        camera.lookAt(anchor.x, groundY + 1.2, anchor.z);
      } else {
        const i = BOSS_IDS.indexOf(view as BossId);
        const [x, z] = positions[i] ?? [anchor.x, anchor.z];
        const h = layer.entries.find((e) => e.boss === view)?.heightM ?? 3;
        // Abstand so, dass der Boss komplett ins 25°-FOV passt (~2,6× h)
        camera.position.set(x + h * 1.5, heightNearest(x, z) + h * 1.25, z + h * 1.85);
        camera.lookAt(x, heightNearest(x, z) + h * 0.5, z);
      }
    }
    renderer.render(scene, camera);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);
  resize();

  const covenComposition = new URLSearchParams(location.search).get("coven") === "comp";

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    info: renderer.info,
    textureBytes,
    bossReady,
    setView: (name: string) => {
      view = name;
      return view;
    },
    setBossFrame: (dir: number, f: number) => {
      frame = [dir, f];
    },
    covenComposition,
    views: ["overview", ...BOSS_IDS],
    layer: () => layer, // Diagnose im Probe
    positions: () => positions, // Diagnose
    anchor: () => anchor, // Diagnose
  } satisfies ProbeHook & { views: string[]; layer: () => BossBillboardLayer | null; positions: () => [number, number][]; anchor: () => { x: number; z: number } };
}

// ---------------------------------------------------------------------------
// Probe-Entry Boss-Stage (nur für scripts/m11-render3d-bossstage-probe.mjs,
// KEIN main.ts-Edit — Verkabelung bleibt bei m11-render3d-scene-abnahme)
// ---------------------------------------------------------------------------

/**
 * Spawn-Inszenierung im GAME-Viewport (K4/K5): Welt + Boss-Layer mit
 * spawnIntro=true, Kamera exakt wie main.ts CAM_SETUP.game (nur gelesen:
 * dist 14, tilt 50°, fov 25, lift 0,6, Texel-Einrastung). Sim = echte
 * SimBindSource (Bindung unangetastet), Ticks nur über stepTicks(n) — der
 * Probe steuert den Spawn-Moment deterministisch (t=0/0,5/1,5 s).
 */
export function bootBossStageProbe(): void {
  const canvas = document.createElement("canvas");
  canvas.style.width = "1280px";
  canvas.style.height = "720px";
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true, // Headless-Shot: Frame-Lesbarkeit (wie main.ts ?probe=1)
  });
  renderer.setSize(640, 360, false);
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 640 / 360, 0.5, 300);
  const anchor = findWalkableAnchor();

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  const src = createSimBindSource();
  let layer: BossBillboardLayer | null = null;
  const bossReady = loadBossTextures("/v2/bosses/").then(({ sets, failed }) => {
    layer = new BossBillboardLayer(sets, scene);
    layer.spawnIntro = true; // K2/K3: Spawn-Inszenierung an (sonst Bestandsvertrag)
    return { loaded: sets.map((s) => s.manifest.id), failed };
  });

  // GAME-Kamera (main.ts CAM_SETUP.game nur gelesen, Spieler-relativ + Texel-Snap)
  const GAME = { dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 } as const;
  function gameCamera(): void {
    const px = src.view.playerX;
    const pz = src.view.playerZ;
    const groundY = heightNearest(px, pz);
    const tilt = (GAME.tiltDeg * Math.PI) / 180;
    const texel = (2 * GAME.dist * Math.tan((GAME.fov * Math.PI) / 360)) / 360;
    const sx = Math.round(px / texel) * texel;
    const sz = Math.round(pz / texel) * texel;
    camera.position.set(sx, groundY + Math.sin(tilt) * GAME.dist, sz - Math.cos(tilt) * GAME.dist);
    camera.fov = GAME.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(sx, groundY + GAME.lift, sz);
  }

  function render(): void {
    lights.update(src.view.playerX, src.view.playerZ, performance.now() / 1000);
    if (layer) {
      layer.setLantern(lights.lantern.position);
      layer.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
    }
    gameCamera();
    renderer.render(scene, camera);
    window.requestAnimationFrame(render);
  }
  window.requestAnimationFrame(render);

  /** Screen-Rect eines Bosses (Canvas-Pixel 640x360) aus den Mesh-BBoxes. */
  function screenRect(boss: string): Record<string, number> | null {
    if (!layer) return null;
    const box = new THREE.Box3();
    let any = false;
    for (const e of layer.entries) {
      if (e.boss !== boss || !e.mesh.visible) continue;
      box.union(new THREE.Box3().setFromObject(e.mesh));
      any = true;
    }
    if (!any) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.project(camera);
      const sxpx = (corner.x * 0.5 + 0.5) * 640;
      const sypx = (-corner.y * 0.5 + 0.5) * 360;
      if (sxpx < x0) x0 = sxpx;
      if (sypx < y0) y0 = sypx;
      if (sxpx > x1) x1 = sxpx;
      if (sypx > y1) y1 = sypx;
    }
    const entry = layer.entries.find((e) => e.boss === boss);
    const m4 = new THREE.Matrix4();
    if (entry) layer.shadows.getMatrixAt(entry.shadowIndex, m4);
    return {
      x0, y0, x1, y1,
      posX: entry ? entry.mesh.position.x : -1,
      posZ: entry ? entry.mesh.position.z : -1,
      feetWorldY: entry ? entry.mesh.position.y : -1,
      shadowScaleX: entry ? m4.elements[0] : -1,
      inFrameX: x0 >= 0 && x1 <= 640 ? 1 : 0,
      inFrameY: y0 >= 0 && y1 <= 360 ? 1 : 0,
    };
  }

  const rendererString = (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch {
      return "unknown";
    }
  })();

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString,
    info: renderer.info,
    bossReady,
    src: () => src,
    layer: () => layer,
    spawn: (i: number) => {
      src.debugSpawnBoss(i);
      return { tick: src.tick.value, alive: src.bossAliveCount() };
    },
    stepTicks: (n: number) => {
      for (let k = 0; k < n; k++) src.stepTick();
      return { tick: src.tick.value, alive: src.bossAliveCount() };
    },
    mirror: () => JSON.parse(JSON.stringify({
      x: [...src.bossView.x],
      z: [...src.bossView.z],
      alive: [...src.bossView.alive],
    })),
    player: () => ({ x: src.view.playerX, z: src.view.playerZ, tick: src.tick.value }),
    screenRect,
    /** K4-Sweep: Anker-Offsets je Instanz überschreiben (Parameter, max. 10 Varianten). */
    setAnchor: (frontM: number, sideM: number) => {
      if (!layer) return null;
      layer.spawnAnchorFrontM = frontM;
      layer.spawnAnchorSideM = sideM;
      return { frontM: layer.spawnAnchorFrontM, sideM: layer.spawnAnchorSideM };
    },
  };
}

// ---------------------------------------------------------------------------
// Lane m11-render3d-boss-spawn-komposition (K1): Probe-Boot mit der ECHTEN
// game-Kamera. bootBossStageProbe hielt dist 14 (CAM_SETUP.game zum Zeitpunkt
// der boss-stage-Lane); seit m11-render3d-kamera-zielbild steht CAM_SETUP.game
// auf dist 25 — die A10-Restpunkt-Situation („Boss spawnt am oberen Rand hinter
// seiner HP-Leiste, Banner überdeckt die Mitte") ist an dieser Kamera zu
// messen. Werte nur gelesen (Guard-Test tests/render3d-boss-spawn-komp.test.ts
// vergleicht gegen CAM_SETUP.game). Gegenüber bootBossStageProbe:
// (a) dist 25, (b) screenRect liefert zusätzlich headRect (oberes Drittel der
// Boss-BBox) für die Kopf-Verdeckungsmessung gegen die Banner-Zone.
// ---------------------------------------------------------------------------
const BOSS_SPAWN_KOMP_GAME_CAM = GAME_CAM_SPEC;
export { BOSS_SPAWN_KOMP_GAME_CAM }; // K3-Pin: Guard gegen CAM_SETUP.game (tests/render3d-boss-spawn-komp.test.ts)

export function bootBossSpawnKompProbe(): void {
  const canvas = document.createElement("canvas");
  canvas.style.width = "1280px";
  canvas.style.height = "720px";
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true, // Headless-Shot: Frame-Lesbarkeit (wie main.ts ?probe=1)
  });
  renderer.setSize(640, 360, false);
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 640 / 360, 0.5, 300);
  const anchor = findWalkableAnchor();

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  const src = createSimBindSource();
  let layer: BossBillboardLayer | null = null;
  const bossReady = loadBossTextures("/v2/bosses/").then(({ sets, failed }) => {
    layer = new BossBillboardLayer(sets, scene);
    layer.spawnIntro = true; // Spawn-Inszenierung an (sonst Bestandsvertrag)
    return { loaded: sets.map((s) => s.manifest.id), failed };
  });

  // GAME-Kamera (main.ts CAM_SETUP.game nur gelesen, Spieler-relativ + Texel-Snap)
  const GAME = BOSS_SPAWN_KOMP_GAME_CAM;
  function gameCamera(): void {
    const px = src.view.playerX;
    const pz = src.view.playerZ;
    const groundY = heightNearest(px, pz);
    const tilt = (GAME.tiltDeg * Math.PI) / 180;
    const texel = (2 * GAME.dist * Math.tan((GAME.fov * Math.PI) / 360)) / 360;
    const sx = Math.round(px / texel) * texel;
    const sz = Math.round(pz / texel) * texel;
    camera.position.set(sx, groundY + Math.sin(tilt) * GAME.dist, sz - Math.cos(tilt) * GAME.dist);
    camera.fov = GAME.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(sx, groundY + GAME.lift, sz);
  }

  function render(): void {
    lights.update(src.view.playerX, src.view.playerZ, performance.now() / 1000);
    if (layer) {
      layer.setLantern(lights.lantern.position);
      layer.syncMirror(src.bossView, lights.lantern.position, src.tick.value);
    }
    gameCamera();
    renderer.render(scene, camera);
    window.requestAnimationFrame(render);
  }
  window.requestAnimationFrame(render);

  /** Screen-Rect eines Bosses (Canvas-Pixel 640x360) aus den Mesh-BBoxes.
   *  headRect = oberes Drittel der BBox (Kopf-Zone für die Banner-Messung). */
  function screenRect(boss: string): Record<string, number> | null {
    if (!layer) return null;
    const box = new THREE.Box3();
    let any = false;
    for (const e of layer.entries) {
      if (e.boss !== boss || !e.mesh.visible) continue;
      box.union(new THREE.Box3().setFromObject(e.mesh));
      any = true;
    }
    if (!any) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.project(camera);
      const sxpx = (corner.x * 0.5 + 0.5) * 640;
      const sypx = (-corner.y * 0.5 + 0.5) * 360;
      if (sxpx < x0) x0 = sxpx;
      if (sypx < y0) y0 = sypx;
      if (sxpx > x1) x1 = sxpx;
      if (sypx > y1) y1 = sypx;
    }
    const entry = layer.entries.find((e) => e.boss === boss);
    const m4 = new THREE.Matrix4();
    if (entry) layer.shadows.getMatrixAt(entry.shadowIndex, m4);
    const headY1 = y0 + (y1 - y0) / 3;
    return {
      x0, y0, x1, y1,
      headX0: x0, headY0: y0, headX1: x1, headY1,
      posX: entry ? entry.mesh.position.x : -1,
      posZ: entry ? entry.mesh.position.z : -1,
      feetWorldY: entry ? entry.mesh.position.y : -1,
      shadowScaleX: entry ? m4.elements[0] : -1,
      inFrameX: x0 >= 0 && x1 <= 640 ? 1 : 0,
      inFrameY: y0 >= 0 && y1 <= 360 ? 1 : 0,
    };
  }

  const rendererString = (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch {
      return "unknown";
    }
  })();

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString,
    info: renderer.info,
    bossReady,
    src: () => src,
    layer: () => layer,
    spawn: (i: number) => {
      src.debugSpawnBoss(i);
      return { tick: src.tick.value, alive: src.bossAliveCount() };
    },
    stepTicks: (n: number) => {
      for (let k = 0; k < n; k++) src.stepTick();
      return { tick: src.tick.value, alive: src.bossAliveCount() };
    },
    mirror: () => JSON.parse(JSON.stringify({
      x: [...src.bossView.x],
      z: [...src.bossView.z],
      alive: [...src.bossView.alive],
    })),
    player: () => ({ x: src.view.playerX, z: src.view.playerZ, tick: src.tick.value }),
    screenRect,
    /** Anker-Offsets je Instanz überschreiben (Sweep, Parameter). */
    setAnchor: (frontM: number, sideM: number) => {
      if (!layer) return null;
      layer.spawnAnchorFrontM = frontM;
      layer.spawnAnchorSideM = sideM;
      return { frontM: layer.spawnAnchorFrontM, sideM: layer.spawnAnchorSideM };
    },
    gameCam: GAME,
  };
}

// ---------------------------------------------------------------------------
// Lane m11-render3d-bell-golem-procanim: bell_golem als Prop-GLB (OHNE Rig)
// + prozedurale Boss-Animation.
// Vorgabe 16:35Z (Wünsche von Vorgabe.md): das geriggte Modell „sieht aus wie ein
// Kleid" — verbindlicher Weg ist der Prop aus Konzept 53f7 (Lane
// m11-assets-bell-golem-prop, GLB public/v2/bosses/bell_golem/model.glb,
// 1 Mesh, 0 Skins/0 Animationen) plus prozedurale Animation:
// - Stampfen/Wippen: Body-Bob + kleines Vor-/Zurück-Kippen aus dem Sim-Tick
// - Glocke schwingt als GANZES: kleine Rotation um den Aufhängepunkt (Scheitel)
// - Klöppel-Akzent: prozeduraler Klöppel (Stange + Kugel), schwingt dem Glocken-
//   Schwung mit leichtem Nachlauf entgegen
// Kein Skinning, kein Rig, deterministisch (gleicher Sim-Tick ⇒ gleiche Pose,
// KEINE Wanduhr), allokationsfrei im Frame-Pfad (Pose + Scratch-Vektoren sind
// vorab allokiert und werden nur beschrieben). Fehlt das GLB, läuft die
// Darstellung auf den v1-Sprite-Billboard-Pfad zurück (Bestandsvertrag).
// ---------------------------------------------------------------------------

/** Periode des Glocken-Schwungs: 120 Ticks = 2,0 s bei 60 Hz (Pendel-Lesung). */
export const BELL_GOLEM_SWAY_TICKS = 120;
/** Maximaler Schwung um den Aufhängepunkt — KLEIN (≈ 4°): massiv, kein Wackeln. */
export const BELL_GOLEM_SWAY_RAD = 0.07;
/** Periode des Stampfens/Wippens: 30 Ticks = 0,5 s bei 60 Hz (wie Präsenz-Bob). */
export const BELL_GOLEM_BOB_TICKS = 30;
/** Bob-Lift in Metern (2 Weltpixel à 32 Texel/m — sichtbar, subtil). */
export const BELL_GOLEM_BOB_M = BOSS_PRESENZ_BOB_M;
/** Wippen: maximale Vor-/Zurück-Kippe (≈ 1,1°), Anti-Phase zum Bob. */
export const BELL_GOLEM_WIPPE_RAD = 0.02;
/** Klöppel-Akzent: maximale Auslenkung (≈ 12,6°) — deutlich mehr als die Glocke,
 *  damit die Gegenbewegung im Shot lesbar ist (art-director-Befund Note 3). */
export const BELL_GOLEM_CLAPPER_RAD = 0.22;
/** Klöppel-Nachlauf gegenüber dem Glocken-Schwung (Ticks, ≈ 1/10 Periode). */
export const BELL_GOLEM_CLAPPER_LAG_TICKS = 12;

/** Pose des bell_golem zu einem Sim-Tick (alle Winkel rad, lift in Metern). */
export interface BellGolemPose {
  /** Body-Bob (Stampfen): Anhebung des Fußpunkts. */
  liftM: number;
  /** Schwung des GANZEN Prop um den Aufhängepunkt (Seitwärts, z-Achse). */
  swayRad: number;
  /** Wippen (Vor-/Zurück-Kippen, x-Achse). */
  wippeRad: number;
  /** Klöppel-Auslenkung (entgegen dem Schwung, mit Nachlauf). */
  clapperRad: number;
}

/** Vorab allokiertes Pose-Objekt — bellGolemPose beschreibt es nur (kein
 *  Per-Frame-Allokat). GILT NUR BIS ZUM NÄCHSTEN Aufruf (vertraglich dokumen-
 *  tiert, wie die Scratch-Matrizen der Layer). */
const bellGolemPoseScratch: BellGolemPose = { liftM: 0, swayRad: 0, wippeRad: 0, clapperRad: 0 };

/**
 * Prozedurale Pose, deterministisch an den Sim-Tick gebunden (keine Wanduhr —
 * FPS-schwankende Geräte zeigen denselben Zyklus, Muster bossPresenzPose).
 * - Schwung: Sinus über BELL_GOLEM_SWAY_TICKS, Amplitude BELL_GOLEM_SWAY_RAD
 * - Stampfen/Wippen: Kosinus-Lift (0 → BOB_M → 0) über BELL_GOLEM_BOB_TICKS,
 *   Wippen als Sinus in Anti-Phase (Körper kippt zurück, während er steigt)
 * - Klöppel: Sinus mit Nachlauf (BELL_GOLEM_CLAPPER_LAG_TICKS) und größerer
 *   Amplitude, ENTGEGENSETZT zum Schwung (Trägheit des Klöppels)
 */
export function bellGolemPose(tick: number): BellGolemPose {
  const swayT = (2 * Math.PI * tick) / BELL_GOLEM_SWAY_TICKS;
  const bobT = (2 * Math.PI * tick) / BELL_GOLEM_BOB_TICKS;
  const clapT = (2 * Math.PI * (tick - BELL_GOLEM_CLAPPER_LAG_TICKS)) / BELL_GOLEM_SWAY_TICKS;
  bellGolemPoseScratch.liftM = (0.5 - 0.5 * Math.cos(bobT)) * BELL_GOLEM_BOB_M;
  bellGolemPoseScratch.swayRad = Math.sin(swayT) * BELL_GOLEM_SWAY_RAD;
  bellGolemPoseScratch.wippeRad = Math.sin(bobT + Math.PI / 2) * BELL_GOLEM_WIPPE_RAD;
  bellGolemPoseScratch.clapperRad = -Math.sin(clapT) * BELL_GOLEM_CLAPPER_RAD;
  return bellGolemPoseScratch;
}

/** Render-Quelle des bell_golem: Prop-GLB wenn geladen, sonst v1-Sprite-
 *  Billboard (Bestandsvertrag, Fallback). Rein logisch (Test-Pin). */
export function bellGolemRenderSource(glbLoaded: boolean): "prop" | "v1-sprite" {
  return glbLoaded ? "prop" : "v1-sprite";
}

/** Prop-GLB des bell_golem (Lane m11-assets-bell-golem-prop, Job
 *  20261129-165302-boss-bell-golem-9406): 1 Mesh, Basis-Höhe 2,8 m,
 *  BasisColor-Textur eingebettet. */
export const BELL_GOLEM_PROP_URL = "/v2/bosses/bell_golem/model.glb";
/** Ziel-Welthöhe = Bestandsvertrag WORLD_HEIGHT_M.bell_golem (Boss-Band 2,4–3,0 m). */
export const BELL_GOLEM_PROP_HEIGHT_M = WORLD_HEIGHT_M.bell_golem;

export interface BellGolemPropAsset {
  geo: THREE.BufferGeometry;
  map: THREE.Texture | null;
  /** Native Höhe des GLB (Bounding-Box y) — Normierungsbasis. */
  sizeY: number;
}

/** Lädt das Prop-GLB (Fetch + GLTFLoader.parseAsync), mergt alle Meshes auf
 *  Weltposition und entpackt die BasisColor-Map. Fehler fliegen — der Aufrufer
 *  entscheidet über den Fallback (bellGolemRenderSource). */
export async function loadBellGolemProp(url: string = BELL_GOLEM_PROP_URL): Promise<BellGolemPropAsset> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} für ${url}`);
  const buf = await res.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buf, "");
  const geos: THREE.BufferGeometry[] = [];
  let map: THREE.Texture | null = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    geos.push(g);
    const mat0 = mesh.material as THREE.MeshStandardMaterial;
    if (mat0 && mat0.map) {
      // GLB-Texturen sind sRGB — ohne colorSpace-Markierung rendert der Toon-
      // Shader sie linear und die Glocke überstrahlt zu Weiß-Gelb.
      mat0.map.colorSpace = THREE.SRGBColorSpace;
      mat0.map.flipY = false; // glTF-Konvention: texCoord y nach unten
      if (!map) map = mat0.map;
    }
  });
  if (geos.length === 0) throw new Error("kein Mesh im GLB");
  const geo = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox?.getSize(size);
  return { geo, map, sizeY: Math.max(0.001, size.y) };
}

/** Höhe des Klöppel-Balls über dem Boden (Anteil der Boss-Höhe): DEUTLICH
 *  unter dem Mundsaum, zwischen Ober- und Unterschenkel — art-director-Befund
 *  (Note 3): Ball bei 0,34 war in der Mundöffnung verschwunden. */
export const BELL_GOLEM_CLAPPER_BALL_FRAC = 0.2;
/** Obere Ende der Klöppel-Stange (Anteil der Boss-Höhe): am Mundsaum — die
 *  sichtbare Stange tritt aus der Mundöffnung aus (art-director: „Stange + Ball
 *  vollständig unter dem Glockenmund sichtbar"); früher Befund „Stange am
 *  Scheitel sichtbar" bleibt ausgeschlossen (0.5 << 1.0). */
export const BELL_GOLEM_CLAPPER_ROD_TOP_FRAC = 0.5;
/** Ball-Radius in Metern (Akzent-Skala, Note-3-Befund: lesbar vergrößert). */
export const BELL_GOLEM_CLAPPER_BALL_R = 0.13;
/** Klöppel-Stangen-Radius in Metern. */
export const BELL_GOLEM_CLAPPER_ROD_R = 0.035;
/** Vorverlagerung des Klöppels (Meter, Richtung Glockenfront): der Ball liegt
 *  sichtbar in der Mundsaum-Ebene statt zwischen den Beinen im Schatten.
 *  Lane m11-render3d-bellgolem-kloeppel (Z_M-Sweep, committed): 0.12 lässt den
 *  Ball in phase-30/60 HINTER dem eigenen Bein verschwinden (Oklusion — emissive
 *  wirkte dort nicht, Beleg kloeppel-fix-emissive09.json); 0.22 reicht noch
 *  nicht (Δ 28,8); 0.32 stellt den Ball VOR Bein/Schürze (Δ 79,9/79,6). */
export const BELL_GOLEM_CLAPPER_Z_M = 0.32;
/** Klöppel-Stahl-Farbe: dunkelgrau-metallisch (art-director-Befund Note 3:
 *  helles 0x8d939c liest sich im warmen Glockenlicht als „cremeweiß", nicht
 *  als Stahl). Toon-Gradient + Night-Ambient halten ihn dunkel lesbar. */
export const BELL_GOLEM_CLAPPER_COLOR = 0x565c66;
/** Klöppel-Glut-Spur (emissive, Lane m11-render3d-bellgolem-kloeppel): der
 *  Klöppel liest sich als GLÜHENDES Eisen — die Strike-Hitze des Glocken-
 *  schlagens als Intentional-Akzent, nicht als passiv helles Stahl-Material
 *  (AD-Historie „cremeweiß"). Mess-Begründung (K1/Sweeps, committed): die
 *  Lesbarkeit scheitert am Positions-Hebel allein — der Ball steht in
 *  phase-30/60 hinter Bein/Schürze (Oklusion, Beleg-Shots im Sweep) und das
 *  warm-lit Toon-Eisen mischt sich mit JEDEM Hintergrund (Δ ≤ 24 über 5
 *  Konfigurationen). Erst Z_M 0.32 (vor Bein/Schürze) + emissive Akzent
 *  trennen den Klöppel in ALLEN Ticks (Gate A: Δ ≥ 40 ruhe UND phase-30,
 *  Ist 45,4/86,9/89,4/45,6). Farbe = Paletten-SSOT amber (src/palette.ts 20)
 *  — Gold-Familie der Glocke (Glut im Glockenlicht), NICHT emberOrange:
 *  1.2×emberOrange clamped zu Lachsrosa (Flesh-Lesung, Belegshot
 *  fix-final). */
export const BELL_GOLEM_CLAPPER_EMISSIVE_COLOR = 0xffb84d;
/** Intensität der Glut-Spur: Disk-Luminanz ~150–170 — klar Glut-Metall, aber
 *  UNTER den Glocken-Highlights (Erhalt: die Glocke bleibt die helle Instanz
 *  im Shot; 1.2 clamped über ~200, Belegshot kloeppel-nachher-ruhe). Probe
 *  misst, K3. */
export const BELL_GOLEM_CLAPPER_EMISSIVE = 0.8;

/**
 * Boss-Darstellung des bell_golem als Prop-GLB (ohne Rig): das GANZE Prop
 * schwingt um den Aufhängepunkt am Scheitel (Pivot-Gruppe auf Boss-Höhe,
 * Mesh hängt darunter), Stampfen/Wippen hebt/neigt den Körper, der prozedurale
 * Klöppel schwingt mit Nachlauf entgegen. Allokationsfrei im Frame-Pfad:
 * update() beschreibt nur vorab allokierte Scratch-Objekte.
 */
export class BellGolemPropLayer {
  readonly group = new THREE.Group();
  readonly pivot: THREE.Group;
  readonly clapper: THREE.Group;
  readonly shadow: THREE.Mesh;
  readonly asset: BellGolemPropAsset;
  private readonly scratch3 = new THREE.Vector3();

  constructor(asset: BellGolemPropAsset, scene: THREE.Scene) {
    this.asset = asset;
    const h = BELL_GOLEM_PROP_HEIGHT_M;
    const scale = h / asset.sizeY;

    // Prop-Mesh: auf Boss-Höhe normiert, Füße bei y=0, in den Scheitel-Pivot gehängt.
    // Material = exaktes Muster der GLB-Prop-Bindung (propsGltf): Toon mit
    // gradientMap + Night-Ambient — art-director-Befund (Note 3): nacktes Toon
    // ohne Gradient überstrahlt die Glocke zu „leuchtender Laterne" mit
    // Weiß-Streak am Schulterübergang.
    const mat = new THREE.MeshToonMaterial({ map: asset.map ?? undefined, gradientMap: toonGradientMap() });
    applyPropsNightAmbient(mat);
    const mesh = new THREE.Mesh(asset.geo, mat);
    mesh.scale.setScalar(scale);
    this.pivot = new THREE.Group();
    this.pivot.position.y = h;
    mesh.position.y = -h; // Füße am Boden, Pivot am Scheitel
    this.pivot.add(mesh);

    // Klöppel-Akzent: Stange (oberhalb des Kranzes VERDECKT im Glockenkörper)
    // + Kugel, die unter dem Mundsaum hervorlugt; eigenes Pivot ⇒ eigener Schwung
    const hLoc = (frac: number): number => -(1 - frac) * h; // Welt-y frac → Pivot-lokal
    const ballY = hLoc(BELL_GOLEM_CLAPPER_BALL_FRAC);
    const rodTopY = hLoc(BELL_GOLEM_CLAPPER_ROD_TOP_FRAC);
    const iron = new THREE.MeshToonMaterial({
      color: BELL_GOLEM_CLAPPER_COLOR,
      gradientMap: toonGradientMap(),
      emissive: BELL_GOLEM_CLAPPER_EMISSIVE_COLOR,
      emissiveIntensity: BELL_GOLEM_CLAPPER_EMISSIVE,
    });
    applyPropsNightAmbient(iron);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(BELL_GOLEM_CLAPPER_ROD_R, BELL_GOLEM_CLAPPER_ROD_R, rodTopY - ballY, 8), iron);
    rod.position.y = (rodTopY + ballY) / 2;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BELL_GOLEM_CLAPPER_BALL_R, 10, 8), iron);
    ball.position.y = ballY;
    this.clapper = new THREE.Group();
    this.clapper.add(rod, ball);
    this.clapper.position.z = BELL_GOLEM_CLAPPER_Z_M;
    this.pivot.add(this.clapper);

    // Kontaktschatten (Muster BossBillboardLayer: 0,55 × heightM, Textur aus sprites.ts)
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }));
    this.shadow.renderOrder = 1;

    this.group.add(this.pivot, this.shadow);
    scene.add(this.group);
  }

  /** Platziert + stellt den Boss für Sim-Tick `tick` an (x, z). Deterministisch:
   *  gleicher Tick ⇒ gleiche Pose. Allokationsfrei (nur Scratch schreiben). */
  update(x: number, z: number, tick: number): void {
    const pose = bellGolemPose(tick);
    const groundY = heightNearest(x, z);
    this.pivot.position.set(x, groundY + BELL_GOLEM_PROP_HEIGHT_M + pose.liftM, z);
    this.pivot.rotation.set(pose.wippeRad, 0, pose.swayRad);
    this.clapper.rotation.z = pose.clapperRad;
    const s = BELL_GOLEM_PROP_HEIGHT_M * 0.55;
    this.shadow.position.set(x, groundY + 0.03, z);
    this.shadow.scale.set(s, 1, s);
    this.scratch3.set(x, groundY, z);
  }

  get visible(): boolean {
    return this.group.visible;
  }
  set visible(v: boolean) {
    this.group.visible = v;
    this.shadow.visible = v;
  }
}

// ---------------------------------------------------------------------------
// Probe-Entry bell_golem Prop (nur für scripts/m11-bell-golem-procanim-probe.mjs,
// KEIN main.ts-Edit — Verkabelung bleibt bei der main-Lane)
// ---------------------------------------------------------------------------

/**
 * Bindet das Prop-GLB im Probe: Welt + Licht wie bootBossesProbe, Kamera-
 * Frontansicht wie die Boss-Closeups (Boss komplett im 25°-FOV). Die Pose
 * kommt AUSSCHLIESSLICH aus dem über setPoseTick gesetzten Sim-Tick — der
 * Probe fährt die Phasen deterministisch (keine Wanduhr im Frame-Pfad).
 * __lf3d.propReady: { source, fallback, heightM } — source "v1-sprite"
 * signalisiert den Fallback (GLB fehlt), der Probe bricht dann mit Fehler ab.
 */
export function bootBellGolemPropProbe(): void {
  const canvas = document.createElement("canvas");
  canvas.style.width = "1280px";
  canvas.style.height = "720px";
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true, // Headless-Shot: Frame-Lesbarkeit (wie main.ts ?probe=1)
  });
  renderer.setSize(1280, 720, false);
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1280 / 720, 0.5, 300);
  const anchor = findWalkableAnchor();

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  let layer: BellGolemPropLayer | null = null;
  let source: "prop" | "v1-sprite" = "v1-sprite";
  let poseTick = 0;
  const propReady = loadBellGolemProp()
    .then((asset) => {
      layer = new BellGolemPropLayer(asset, scene);
      source = bellGolemRenderSource(true);
      return { source, fallback: false, heightM: BELL_GOLEM_PROP_HEIGHT_M };
    })
    .catch((e) => {
      // Fallback-Bindung (Bestandsvertrag): v1-Sprite-Billboard-Pfad, kein Crash.
      console.warn("[probe] bell_golem Prop nicht geladen, v1-Sprite-Fallback:", e);
      source = bellGolemRenderSource(false);
      return { source, fallback: true, heightM: WORLD_HEIGHT_M.bell_golem };
    });

  function tick(now: number): void {
    const t = now / 1000;
    lights.update(anchor.x, anchor.z, t);
    if (layer) layer.update(anchor.x, anchor.z, poseTick);
    // Frontansicht wie die Boss-Closeups (bootBossesProbe, auf Prop-Höhe normiert)
    const h = BELL_GOLEM_PROP_HEIGHT_M;
    const x = anchor.x;
    const z = anchor.z;
    camera.position.set(x + h * 1.5, heightNearest(x, z) + h * 1.25, z + h * 1.85);
    camera.lookAt(x, heightNearest(x, z) + h * 0.5, z);
    renderer.render(scene, camera);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    info: renderer.info,
    propReady,
    setPoseTick: (t: number) => {
      poseTick = t;
      return poseTick;
    },
    pose: () => JSON.parse(JSON.stringify(bellGolemPose(poseTick))),
    layer: () => layer,
    anchor: () => anchor,
    // Probe-Hilfe (Lane m11-render3d-bellgolem-kloeppel): Bildschirmposition des
    // Klöppel-Balls (Mittelpunkt + Radius in px) für die Kontrast-Messung des
    // Probes. NUR im Probe-Entry (nicht im Frame-Pfad, darf allozieren).
    ballScreen: (): { cx: number; cy: number; rpx: number } | null => {
      if (!layer) return null;
      layer.clapper.updateMatrixWorld(true);
      const ball = layer.clapper.children[1] as THREE.Mesh; // [rod, ball]
      const wp = new THREE.Vector3();
      ball.getWorldPosition(wp);
      const p = wp.clone().project(camera);
      const cx = (p.x * 0.5 + 0.5) * 1280;
      const cy = (1 - (p.y * 0.5 + 0.5)) * 720;
      const d = camera.position.distanceTo(wp);
      const rpx = (BELL_GOLEM_CLAPPER_BALL_R / d) * (720 / (2 * Math.tan((25 * Math.PI) / 360)));
      return { cx, cy, rpx };
    },
  };
}

// ---------------------------------------------------------------------------
// Lane m11-render3d-moorkoenig-procanim-bind: moor_queen als Prop-GLB (OHNE
// Rig) + prozedurale Animation — bell_golem-Muster (Vorgabe 16:35Z zu bell_golem;
// Präzedenz-Lane m11-render3d-bell-golem-procanim, geliefert + gemerged).
//
// Prop-Assets: Lane m11-assets-moorkoenig-prop-anim (Konzept bc29 v1, Forge-
// Job 20261130-115630-moor-queen-85e3): public/v2/enemies/moor-queen/
// model.glb (1 Mesh, 0 Skins/0 Animationen, native 2,5 m). Werkzeug-Befund
// dieser Lane: kind:prop liefert NUR GLB + Kontaktbogen (kein Forge-Sheet);
// der 8x8-Hover-Atlas daneben ist Fallback/Vorrat. AD-Auflage (adRestpunkt,
// PASS 4,25/5): die türkis-Leuchtakzente des Konzepts (ZIELBILD) backen in
// der GLB-Textur NICHT — der türkis GLOW kommt prozedural als procAkzent
// (K2, Muster Klöppel bell_golem, Farbe SSOT FX_LIGHT_V2.mushroomMirror).
//
// Wie bell_golem: kein Rig, kein Skinning, deterministisch aus dem Sim-Tick
// (KEINE Wanduhr), allokationsfrei im Frame-Pfad (Scratch-Vertrag). Fehlt das
// GLB, läuft die Darstellung auf den v1-Sprite-Billboard-Pfad zurück
// (Bestandsvertrag, Fallback). Verkabelung in main.ts bleibt der main-Lane
// (Probe-Entry statt main.ts-Edit, wie bootBellGolemPropProbe).
// ---------------------------------------------------------------------------

/** Prop-GLB der Moorkönigin (Lane m11-assets-moorkoenig-prop-anim, Job
 *  20261130-115630-moor-queen-85e3, Konzept bc29 v1). */
export const MOOR_QUEEN_PROP_URL = "/v2/enemies/moor-queen/model.glb";
/** Ziel-Welthöhe = Bestandsvertrag WORLD_HEIGHT_M.moor_queen = 2,5 m
 *  (Rezept advanced.height_m). Größen-Band Vorgabe 12:15Z: Boss >= 15 % Bildhöhe
 *  bei dist ~25 m (Probe misst das am Frame, K3). */
export const MOOR_QUEEN_PROP_HEIGHT_M = WORLD_HEIGHT_M.moor_queen;

/** Render-Quelle der moor_queen: Prop-GLB wenn geladen, sonst v1-Sprite-
 *  Billboard (Bestandsvertrag, Fallback). Rein logisch (Test-Pin). */
export function moorQueenRenderSource(glbLoaded: boolean): "prop" | "v1-sprite" {
  return glbLoaded ? "prop" : "v1-sprite";
}

export interface MoorQueenPropAsset {
  geo: THREE.BufferGeometry;
  map: THREE.Texture | null;
  /** Native Höhe des GLB (Bounding-Box y) — Normierungsbasis. */
  sizeY: number;
}

/** Lädt das Prop-GLB der Moorkönigin. Das Laden selbst ist generisch —
 *  exakt der bell_golem-Ladepfad (Fetch + GLTFLoader.parseAsync, alle Meshes
 *  auf Weltposition gemerged, BasisColor-Map entpackt + sRGB-Markierung;
 *  dort erlernt: ohne colorSpace-Markierung überstrahlt die Textur zu Weiß).
 *  Fehler fliegen — der Aufrufer entscheidet über den Fallback
 *  (moorQueenRenderSource). */
export async function loadMoorQueenProp(url: string = MOOR_QUEEN_PROP_URL): Promise<MoorQueenPropAsset> {
  return loadBellGolemProp(url);
}

/** Türkis-Leuchtakzent (adRestpunkt der Asset-Lane): Krone, Brust,
 *  Moos-Sockel. Farbe kommt aus der EINEN v2-FX-Licht-SSOT
 *  (`FX_LIGHT_V2.mushroomMirror`, fxLights.ts) — dieselbe Lichtquelle wie
 *  Pilz-Kappe, Wasser-Spiegelung und Wisp, kein eigenes Literal. */
export const MOOR_QUEEN_GLOW_COLOR = FX_LIGHT_V2.mushroomMirror;

// --- K2: Prozedurale Animation (schwebend/gleitend, KEIN Biped-Gang) -------
//
// Die Moorkönigin schwebt: langsamer Hover-Bob, sanftes Kippen um die
// Körpermitte, eine trägle Gleit-Drehung um die Hochachse. Alles WÜRDE:
// Perioden 2–6 s, Amplituden klein. Deterministisch aus dem Sim-Tick (keine
// Wanduhr — FPS-schwankende Geräte zeigen denselben Zyklus, Muster
// bellGolemPose/bossPresenzPose), allokationsfrei (Scratch-Vertrag).

/** Hover-Periode: 144 Ticks = 2,4 s bei 60 Hz — würdevoll langsam. */
export const MOOR_QUEEN_HOVER_TICKS = 144;
/** Hover-Lift (0 → M → 0 über die Periode): 0,15 m = 6 % der Körperhöhe —
 *  art-director-Runde 1 (Note 3 „kein Hub lesbar"): Band 5–8 % Körperhöhe;
 *  SSOT mit dem Atlas-Bake (sheet.json bobAmplitudeM 0,15, bildlesbar
 *  ~6 px auf 128-px-Zellen). Das GANZE Prop (inkl. Moos-Sockel) schwebt —
 *  der Kontaktschatten bleibt am Boden und macht den Hub lesbar. */
export const MOOR_QUEEN_HOVER_M = 0.15;
/** Sanftes Kippen um die Körpermitte (Seitwärts, z-Achse): 240 Ticks, ~2°. */
export const MOOR_QUEEN_SWAY_TICKS = 240;
export const MOOR_QUEEN_SWAY_RAD = 0.035;
/** Gleit-Drehung um die Hochachse (yaw): 360 Ticks = 6 s, ~6,9° — die Silhouette
 *  dreht leicht ins Licht, ohne die Front-Lesung zu verlieren (kein Biped-Gang). */
export const MOOR_QUEEN_YAW_TICKS = 360;
export const MOOR_QUEEN_YAW_RAD = 0.12;
/** Seitliche Gleit-Drift am Körper-Pivot (art-director-Runde 1: „keine Drift
 *  lesbar"): 288 Ticks = 4,8 s, ±0,12 m ≈ 5 % Körperhöhe. Läuft auf dem
 *  Körper-Pivot — die Sim-Bindung (pivot.position) bleibt unverändert,
 *  der Kontaktschatten bleibt am Boden-Punkt. */
export const MOOR_QUEEN_DRIFT_TICKS = 288;
export const MOOR_QUEEN_DRIFT_M = 0.12;
/** Türkis-Glow-Puls (adRestpunkt): 96 Ticks = 1,6 s, ruhiges Atmen. */
export const MOOR_QUEEN_GLOW_TICKS = 96;
/** Grund-Opazität der Glow-Spots (additiv) + Pulsamplitude drumherum. */
export const MOOR_QUEEN_GLOW_BASE = 0.55;
export const MOOR_QUEEN_GLOW_PULSE = 0.25;
/** Glow-Spot-Höhen als Anteile der Boss-Höhe: Krone (0,96), Brust/Umhang
 *  (0,62), Moos-Sockel (0,08) — ZIELBILD-Merkmale. anchor:
 *  - "surface": Position per Konstruktions-Raycast auf die echte GLB-Oberfläche
 *    (+2 cm) — Krone/Sockel (breite Flächen, kleine Parallaxe).
 *  - "axis": auf der Körper-Mittelachse (x=0, depthTest aus) — AD-Runde 2
 *    (Messbeleg Orb-Zentroid): ein Surface-Anker an der BRUST verschiebt sich
 *    durch die schräge Closeup-Kamera (x +1,5 h) optisch ~60 px neben den
 *    Arm (Parallaxe × Front-z). Der Axis-Anker überlappt die Torso-Silhouette
 *    garantiert und liest sich als Glow AUS dem Körper. z = Fallback, wirksam
 *    nur ohne Raycast-Treffer. */
export const MOOR_QUEEN_GLOW_SPOTS = [
  { frac: 0.96, z: 0.1, scaleFrac: 0.12, anchor: "surface" },
  { frac: 0.72, z: 0.4, scaleFrac: 0.14, anchor: "axis" },
  { frac: 0.08, z: 0.6, scaleFrac: 0.26, anchor: "surface" },
] as const;

/** Pose der moor_queen zu einem Sim-Tick (Winkel rad, lift in Metern). */
export interface MoorQueenPose {
  /** Hover-Lift über dem Boden. */
  hoverM: number;
  /** Sanftes Kippen um die Körpermitte (z-Achse). */
  swayRad: number;
  /** Gleit-Drehung um die Hochachse (y-Achse). */
  yawRad: number;
  /** Seitliche Gleit-Drift am Körper-Pivot (x, in Metern). */
  driftM: number;
  /** Türkis-Glow-Puls (0..1, Opazität der additiven Spots). */
  glowPulse: number;
}

/** Vorab allokiertes Pose-Objekt — moorQueenPose beschreibt es nur (kein
 *  Per-Frame-Allok). GILT NUR BIS ZUM NÄCHSTEN Aufruf (Scratch-Vertrag, wie
 *  bellGolemPoseScratch). */
const moorQueenPoseScratch: MoorQueenPose = { hoverM: 0, swayRad: 0, yawRad: 0, driftM: 0, glowPulse: 0 };

/**
 * Prozedurale Pose, deterministisch an den Sim-Tick gebunden (keine Wanduhr):
 * - Hover: Kosinus-Lift (0 → HOVER_M → 0) über MOOR_QUEEN_HOVER_TICKS —
 *   Ruhelage bei t=0 (Muster bellGolemPose), sanftes Abheben/Landen.
 * - Kippen: Sinus über SWAY_TICKS um die Körpermitte (Mittel-Pivot, nicht
 *   Fußspitze — schwebende Lesung).
 * - Gleiten: Sinus über YAW_TICKS um die Hochachse, langsame Phase-Verschränkung
 *   gegen das Kippen (Periode 6 s vs. 4 s — wirkt getragen, nicht mechanisch).
 * - Drift: Sinus über DRIFT_TICKS quer zur Blickachse (Gleit-Lesung, art-director
 *   Runde 1) — am Körper-Pivot, Sim-Bindung unangetastet.
 * - Glow: Sinus über GLOW_TICKS um BASE ± PULSE (türkis Atmen, adRestpunkt).
 */
export function moorQueenPose(tick: number): MoorQueenPose {
  const hoverT = (2 * Math.PI * tick) / MOOR_QUEEN_HOVER_TICKS;
  const swayT = (2 * Math.PI * tick) / MOOR_QUEEN_SWAY_TICKS;
  const yawT = (2 * Math.PI * tick) / MOOR_QUEEN_YAW_TICKS;
  const driftT = (2 * Math.PI * tick) / MOOR_QUEEN_DRIFT_TICKS;
  const glowT = (2 * Math.PI * tick) / MOOR_QUEEN_GLOW_TICKS;
  moorQueenPoseScratch.hoverM = (0.5 - 0.5 * Math.cos(hoverT)) * MOOR_QUEEN_HOVER_M;
  moorQueenPoseScratch.swayRad = Math.sin(swayT) * MOOR_QUEEN_SWAY_RAD;
  moorQueenPoseScratch.yawRad = Math.sin(yawT) * MOOR_QUEEN_YAW_RAD;
  moorQueenPoseScratch.driftM = Math.sin(driftT) * MOOR_QUEEN_DRIFT_M;
  moorQueenPoseScratch.glowPulse = MOOR_QUEEN_GLOW_BASE + MOOR_QUEEN_GLOW_PULSE * Math.sin(glowT);
  return moorQueenPoseScratch;
}

/** Radialer Glow-Spot (additiv, türkis): Textur EINMAL pro Layer erzeugt
 *  (Konstruktion, nicht Frame-Pfad). Weicher Falloff, heller Kern. */
function makeGlowSpotTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Boss-Darstellung der moor_queen als Prop-GLB (ohne Rig). K1 (Bindung):
 * Prop auf Boss-Höhe normiert, Füße am Boden, Kontaktschatten wie
 * BellGolemPropLayer (0,55 × heightM). Struktur wie die Billboard-Bosse:
 * Pivot am BODEN (Spawn-Intro-Rise wächst wie beim Billboard nach oben),
 * Körper hängt an einer Mittel-Pivot-Gruppe — Schwung/Yaw kippen um die
 * Körpermitte (schwebende Lesung), nicht um die Fußspitze. Allokationsfrei
 * im Frame-Pfad: update() beschreibt nur vorab allokierte Objekte.
 */
export class MoorQueenPropLayer {
  readonly group = new THREE.Group();
  /** Boden-Pivot (Position + Rise-Scale). */
  readonly pivot: THREE.Group;
  /** Körper-Pivot auf halber Höhe (Schwung/Yaw, K2). */
  readonly body: THREE.Group;
  /** Türkis-Glow-Akzente (adRestpunkt): additive Sprites, Krone/Brust/Sockel. */
  readonly glow: THREE.Group;
  readonly glowMats: THREE.SpriteMaterial[] = [];
  readonly shadow: THREE.Mesh;
  readonly asset: MoorQueenPropAsset;
  readonly mat: THREE.MeshToonMaterial;
  /** K2: Spawn-Inszenierung opt-in (Muster BossBillboardLayer: Default aus =
   *  Bestandsvertrag; Tests render3d-boss-stage/-presenz bleiben unberührt). */
  spawnIntro = false;
  /** Spawn-Tick (Intro-Start); null = kein Intro aktiv. Terminiert exakt nach
   *  BOSS_SPAWN_INTRO_TICKS (Rise/Alpha-Kurven des Bestands, nur gelesen). */
  introSpawnTick: number | null = null;
  private readonly scratch3 = new THREE.Vector3();

  constructor(asset: MoorQueenPropAsset, scene: THREE.Scene) {
    this.asset = asset;
    const h = MOOR_QUEEN_PROP_HEIGHT_M;
    const scale = h / asset.sizeY;

    // Material = exaktes Muster der GLB-Prop-Bindung (propsGltf/bell_golem):
    // Toon mit gradientMap + Night-Ambient. transparent + opacity: die Spawn-
    // Alpha-Ramp (bossSpawnAlpha, Bestand) fadet das Prop ohne Material-Tausch;
    // in der Ruhelage exakt 1 (visuell identisch zum opaken bell_golem-Pfad).
    this.mat = new THREE.MeshToonMaterial({ map: asset.map ?? undefined, gradientMap: toonGradientMap(), transparent: true });
    applyPropsNightAmbient(this.mat);
    const mesh = new THREE.Mesh(asset.geo, this.mat);
    mesh.scale.setScalar(scale);
    // Bbox-Min auf Pivot-Niveau (robust gegen grounding des GLB): Füße bei
    // Pivot y=0, Körper-Mitte-Pivot auf 0,55 h.
    const minY = (asset.geo.boundingBox?.min.y ?? 0) * scale;
    this.pivot = new THREE.Group();
    this.body = new THREE.Group();
    this.body.position.y = h * 0.55;
    mesh.position.y = -minY - h * 0.55;
    this.body.add(mesh);
    this.pivot.add(this.body);

    // Türkis-Glow-Akzente (adRestpunkt der Asset-Lane): additive Sprites an
    // der Glow-Gruppe (folgt dem Körper). Texture/Materials EINMAL allokiert;
    // update() schreibt nur Opazitäten. Position: Raycast von vorn auf die
    // echte GLB-Oberfläche (einmalig, Konstruktion) + 5 % h Abstand — feste
    // z-Werte lagen im Körper (Probe-Befund, siehe MOOR_QUEEN_GLOW_SPOTS).
    const glowTex = makeGlowSpotTexture();
    this.glow = new THREE.Group();
    this.body.updateMatrixWorld(true);
    const surfaceRay = new THREE.Raycaster();
    surfaceRay.far = 8;
    const rayOrigin = new THREE.Vector3();
    const rayDir = new THREE.Vector3(0, 0, -1);
    for (const spot of MOOR_QUEEN_GLOW_SPOTS) {
      const yLocal = (spot.frac - 0.55) * h;
      const axis = spot.anchor === "axis";
      if (!axis) {
        rayOrigin.set(0, yLocal, 4);
        surfaceRay.set(rayOrigin, rayDir);
      }
      const hits = axis ? [] : surfaceRay.intersectObject(mesh, false);
      // "surface": exakt auf dem Trefferpunkt (x UND y UND z) + 2 cm vor die
      // Oberfläche (AD-Runde 1: nur-z-Anker schwebte). "axis": Körper-Mittel-
      // achse, depthTest aus — AD-Runde 2 (Orb-Zentroid-Messung): ein Surface-
      // Anker an der Brust verschiebt sich durch die schräge Closeup-Kamera
      // optisch neben den Arm (Parallaxe × Front-z).
      const p = hits.length > 0 ? hits[0].point : null;
      const m = new THREE.SpriteMaterial({
        map: glowTex,
        color: MOOR_QUEEN_GLOW_COLOR,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: !axis,
        opacity: MOOR_QUEEN_GLOW_BASE,
      });
      this.glowMats.push(m);
      const s = new THREE.Sprite(m);
      if (axis) {
        s.renderOrder = 3; // nach dem Körper zeichnen (Glow AUS dem Körper)
        s.position.set(0, yLocal, 0.05);
      } else if (p) s.position.set(p.x, p.y, p.z + 0.02);
      else s.position.set(0, yLocal, spot.z);
      s.scale.setScalar(spot.scaleFrac * h);
      this.glow.add(s);
    }
    this.body.add(this.glow);

    // Kontaktschatten (Muster BossBillboardLayer/BellGolemPropLayer:
    // 0,55 × heightM, Textur aus sprites.ts)
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }));
    this.shadow.renderOrder = 1;

    this.group.add(this.pivot, this.shadow);
    scene.add(this.group);
  }

  /** Platziert + stellt den Boss für Sim-Tick `tick` an (x, z). Deterministisch:
   *  gleicher Tick ⇒ gleiche Pose. Allokationsfrei (nur Scratch schreiben).
   *  Spawn-Intro (opt-in, spawnIntro + introSpawnTick): Rise wächst vom Boden
   *  (Muster Billboard: bossSpawnRise), Alpha-Ramp bossSpawnAlpha fadet Prop +
   *  Glow-Spots; nach BOSS_SPAWN_INTRO_TICKS exakt Ruhelage (Intro terminiert). */
  update(x: number, z: number, tick: number): void {
    const pose = moorQueenPose(tick);
    const groundY = heightNearest(x, z);
    this.pivot.position.set(x, groundY + pose.hoverM, z);
    // Drift am Körper-Pivot (Gleit-Lesung); y bleibt der Mittel-Pivot-Anker.
    this.body.position.set(pose.driftM, MOOR_QUEEN_PROP_HEIGHT_M * 0.55, 0);
    this.body.rotation.set(0, pose.yawRad, pose.swayRad);
    let grow = 1;
    let alpha = 1;
    if (this.spawnIntro && this.introSpawnTick !== null) {
      const elapsed = tick - this.introSpawnTick;
      if (elapsed >= BOSS_SPAWN_INTRO_TICKS) {
        this.introSpawnTick = null; // Intro terminiert — exakt Ruhelage
      } else {
        grow = bossSpawnRise(elapsed);
        alpha = bossSpawnAlpha(elapsed);
      }
    }
    this.pivot.scale.setScalar(grow);
    this.mat.opacity = alpha;
    for (const m of this.glowMats) m.opacity = pose.glowPulse * alpha;
    const s = MOOR_QUEEN_PROP_HEIGHT_M * 0.55;
    this.shadow.position.set(x, groundY + 0.03, z);
    this.shadow.scale.set(s, 1, s);
    this.scratch3.set(x, groundY, z);
  }

  get visible(): boolean {
    return this.group.visible;
  }
  set visible(v: boolean) {
    this.group.visible = v;
    this.shadow.visible = v;
  }
}

// ---------------------------------------------------------------------------
// Probe-Entry moor_queen Prop (nur für scripts/m11-moorkoenig-procanim-probe.mjs,
// KEIN main.ts-Edit — Verkabelung bleibt bei der main-Lane)
// ---------------------------------------------------------------------------

/**
 * Bindet das Prop-GLB im Probe: Welt + Licht wie bootBellGolemPropProbe.
 * Zwei Kamera-Modi (K3):
 * - "closeup" (Default): Frontansicht wie die Boss-Closeups — Anim-Phasen
 *   silhouettenlesbar (art-director).
 * - "game25": game-Kamera dist 25 (main.ts CAM_SETUP.game nur gelesen) —
 *   hier misst der Probe die Boss-Bildhöhe gegen das Vorgabe-Band (>= 15 %).
 * Pose/Akzente kommen AUSSCHLIESSLICH aus dem über setPoseTick gesetzten
 * Sim-Tick — der Probe fährt die Phasen deterministisch (keine Wanduhr).
 * __lf3d.propReady: { source, fallback, heightM } — source "v1-sprite"
 * signalisiert den Fallback (GLB fehlt), der Probe bricht dann mit Fehler ab.
 */
export function bootMoorQueenPropProbe(): void {
  const canvas = document.createElement("canvas");
  canvas.style.width = "1280px";
  canvas.style.height = "720px";
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true, // Headless-Shot: Frame-Lesbarkeit (wie main.ts ?probe=1)
  });
  renderer.setSize(1280, 720, false);
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1280 / 720, 0.5, 300);
  const anchor = findWalkableAnchor();

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  // game-Kamera dist 25 (main.ts CAM_SETUP.game nur gelesen — Hebel bleibt
  // bei der Kamera-Lane; Texel-Snap wie bootBossStageProbe.gameCamera).
  const GAME = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 } as const;
  let camMode: "closeup" | "game25" = "closeup";

  let layer: MoorQueenPropLayer | null = null;
  let source: "prop" | "v1-sprite" = "v1-sprite";
  let poseTick = 0;
  const propReady = loadMoorQueenProp()
    .then((asset) => {
      layer = new MoorQueenPropLayer(asset, scene);
      source = moorQueenRenderSource(true);
      return { source, fallback: false, heightM: MOOR_QUEEN_PROP_HEIGHT_M };
    })
    .catch((e) => {
      // Fallback-Bindung (Bestandsvertrag): v1-Sprite-Billboard-Pfad, kein Crash.
      console.warn("[probe] moor_queen Prop nicht geladen, v1-Sprite-Fallback:", e);
      source = moorQueenRenderSource(false);
      return { source, fallback: true, heightM: WORLD_HEIGHT_M.moor_queen };
    });

  function tick(now: number): void {
    const t = now / 1000;
    lights.update(anchor.x, anchor.z, t);
    if (layer) layer.update(anchor.x, anchor.z, poseTick);
    const h = MOOR_QUEEN_PROP_HEIGHT_M;
    const x = anchor.x;
    const z = anchor.z;
    if (camMode === "closeup") {
      // AD-Runde 2 (Framing): lookAt/Distanz so, dass die Krone auch beim
      // Hover-Max (+0,15 m) vollständig im Bild bleibt.
      camera.position.set(x + h * 1.5, heightNearest(x, z) + h * 1.25, z + h * 2.05);
      camera.lookAt(x, heightNearest(x, z) + h * 0.58, z);
    } else {
      const groundY = heightNearest(x, z);
      const tilt = (GAME.tiltDeg * Math.PI) / 180;
      camera.position.set(x, groundY + Math.sin(tilt) * GAME.dist, z - Math.cos(tilt) * GAME.dist);
      camera.fov = GAME.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(x, groundY + GAME.lift, z);
    }
    renderer.render(scene, camera);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);

  /** Screen-Rect des Bosses (Canvas-Pixel) aus der Mesh-BBox — misst die
   *  Boss-Bildhöhe gegen das Vorgabe-Band (>= 15 % bei game25). */
  function screenRect(): Record<string, number> | null {
    if (!layer) return null;
    const box = new THREE.Box3().setFromObject(layer.pivot);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.project(camera);
      const sxpx = (corner.x * 0.5 + 0.5) * 1280;
      const sypx = (-corner.y * 0.5 + 0.5) * 720;
      if (sxpx < x0) x0 = sxpx;
      if (sypx < y0) y0 = sypx;
      if (sxpx > x1) x1 = sxpx;
      if (sypx > y1) y1 = sypx;
    }
    const heightPx = y1 - y0;
    return {
      x0, y0, x1, y1, heightPx,
      heightFrac: heightPx / 720,
      inFrameX: x0 >= 0 && x1 <= 1280 ? 1 : 0,
      inFrameY: y0 >= 0 && y1 <= 720 ? 1 : 0,
    };
  }

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    info: renderer.info,
    propReady,
    setPoseTick: (t: number) => {
      poseTick = t;
      return poseTick;
    },
    pose: () => JSON.parse(JSON.stringify(moorQueenPose(poseTick))),
    /** Spawn-Intro (opt-in): markiert den Spawn-Moment am Layer. */
    beginSpawn: (spawnTick: number) => {
      if (!layer) return null;
      layer.spawnIntro = true;
      layer.introSpawnTick = spawnTick;
      return { spawnIntro: layer.spawnIntro, introSpawnTick: layer.introSpawnTick };
    },
    setCam: (mode: string) => {
      camMode = mode === "game25" ? "game25" : "closeup";
      return camMode;
    },
    screenRect,
    layer: () => layer,
    anchor: () => anchor,
  };
}

// ---------------------------------------------------------------------------
// Lane m11-render3d-coven-gruppe (Grafik-Todo 2.6, P1): Coven-Gruppen-
// Komposition im Renderer. Priesterin + 2 Akolythen stehen als DREI
// Forge-Billboards (composition.json forgeParts) in der echten Szene —
// bisher rendert der Brücken-Pfad nur EIN v1-Frame (parts), die
// Gruppen-Komposition war nie im Renderer abgenommen.
//
// Kein Re-Forge/keine Rezept-Änderung: die drei Subjekt-Sheets
// (coven_priesterin/coven_akolyth1/coven_akolyth2, je 8×8 @128 px) bleiben
// unangetastet. Diese Datei hält ausschließlich Gruppen-/Platzierungs-
// Parameter (Abstand, Facing, minimale Silhouetten-Trennung, Bodenkontakt/AO).
// Die BellGolem-/MoorQueen-Prop-Layer bleiben Erhalt (nicht berührt).
// ---------------------------------------------------------------------------

/** Ein Forge-Teil der Coven-Komposition (Schema in composition.json). */
export interface CovenForgePart {
  id: string;
  atlas: string;
  atlasNormal?: string;
  /** Volles 8×8-Subjekt-Sheet im EIGENEN Atlas [x, y, w, h]. */
  rect: [number, number, number, number];
  cellPx: number;
  cols: number;
  rows: number;
  framesPerDir: number;
  /** Welt-Offset der Config [x, z] in Metern (Ziel-Angabe, Doku). */
  offset: [number, number];
  /** Billboard-Höhe der Config (Ziel-Angabe, Doku). */
  heightM: number;
}

/** composition.json mit forgeParts (Ziel-Komposition, B2 = a). */
export interface CovenCompositionFull extends CovenComposition {
  forgeParts?: CovenForgePart[];
}

/**
 * Prüft die forgeParts aus composition.json (leer = ok). Bewusst getrennt von
 * parseCovenComposition: `parts` bleibt der v1-Übergang des Brücken-Pfads, die
 * Gruppen-Komposition nutzt ausschließlich forgeParts.
 */
export function parseCovenForgeParts(json: unknown): CovenForgePart[] {
  const c = json as CovenCompositionFull;
  if (!c || !Array.isArray(c.forgeParts) || c.forgeParts.length !== 3) return [];
  const out: CovenForgePart[] = [];
  for (const p of c.forgeParts) {
    if (!p || typeof p.id !== "string" || !p.id) return [];
    if (typeof p.atlas !== "string" || !p.atlas) return [];
    if (!Array.isArray(p.rect) || p.rect.length !== 4) return [];
    if (!Array.isArray(p.offset) || p.offset.length !== 2) return [];
    if (!(p.cellPx > 0) || !(p.cols > 0) || !(p.rows > 0) || !(p.framesPerDir > 0)) return [];
    if (!(p.heightM > 0)) return [];
    out.push(p);
  }
  return out;
}

/** Rollen in fester Reihenfolge (Priesterin zuerst = dominant). */
export type CovenRole = "priesterin" | "akolyth1" | "akolyth2";
export const COVEN_ROLES: readonly CovenRole[] = ["priesterin", "akolyth1", "akolyth2"];

/** Ordnet eine forgePart-ID einer Rolle zu (IDs: coven_priesterin, ...). */
export function covenRoleOf(partId: string): CovenRole | null {
  if (partId.includes("priesterin")) return "priesterin";
  if (partId.includes("akolyth1")) return "akolyth1";
  if (partId.includes("akolyth2")) return "akolyth2";
  return null;
}

/**
 * Gruppen-/Platzierungs-Parameter (K2 nach K1-Messung eingefroren). Nur diese
 * Werte steuern Abstand/Facing/Höhen/Bodenkontakt — die Subjekt-Sheets und die
 * Rezepte bleiben unverändert.
 *
 * K1-Ist (composition.json-Ziel): spread 1,6 m, depth 0,3 m, alle dir 0,
 * Akolythen 1,8 m. Befund: Akolythen 9,7–10,1 % Bildhöhe / 1,8 m (Band
 * 2,4–3,0 m und >= 15 % verletzt), Lücke priesterin/akolyth2 exakt 8 px
 * (keine Reserve). Messung: docs/lanes/m11-render3d-coven-gruppe.md.
 * K2-Fix (belegt): spread 2,6 m — bei den höheren Silhouetten bleibt jedes
 * Paar >= 8 px getrennt (Überdeckung 0) und die im Sheet gebackene Laterne
 * des linken Akolythen hängt nicht mehr in der Lücke zur Priesterin
 * (AD-R1-Befund: 16 px reichten, aber die Laterne "verkettete" die Gruppe);
 * Akolythen 2,75 m — im Boss-Band und >= 15 % Bildhöhe bei Game-Kamera
 * (1,8 m reichten perspektivisch nur für ~10 %); Priesterin bleibt mit 3,0 m
 * dominant. Facing bleibt 0 (Front zum Spieler): für eine Drehung gibt es
 * keinen Messbefund, das wäre Blind-Tuning.
 */
export const COVEN_GROUP = {
  /** Halber seitlicher Abstand der Akolythen von der Priesterin (Meter). */
  spreadM: 2.6,
  /** Tiefenstaffelung der Akolythen (+ = hinter der Priesterin, Meter). */
  depthM: 0.3,
  /** Blickrichtung je Rolle (8er-Oktanten, 0 = Front zur Kamera). */
  facing: { priesterin: 0, akolyth1: 0, akolyth2: 0 } as Record<CovenRole, number>,
  /** Billboard-Welthöhen (Meter): Priesterin dominant im Boss-Band. */
  heightsM: { priesterin: 3.0, akolyth1: 2.75, akolyth2: 2.75 } as Record<CovenRole, number>,
  /** Geforderte sichtbare Silhouetten-Lücke bei 1280 px Breite. */
  minGapPx: 8,
  /** Kontaktschatten je Figur (Anteil der Höhe, Bestandsvertrag 0,55). */
  shadowScaleFrac: 0.55,
  /** Fuß-Lift über dem Gelände (Meter, Bodenkontakt). */
  groundLiftM: 0,
  /**
   * Unterer Alpha-Rand des Subjekt-Sheets (Anteil der Zellhöhe): die
   * Atlas-Zellen haben transparente Zeilen unter den Füßen, dadurch schwebte
   * die Figur um genau diesen Anteil über dem Kontaktschatten (K1: 1,8 m
   * Akolyth ≈ 6 px, nach Höhen-Fix 2,75 m ≈ 8,7 px > 8-px-Grenze). Werte
   * gemessen aus `<id>/atlas.png`, dir 0, MINIMUM über die 8 Frames — das ist
   * die Bodenkontakt-Pose; die übrigen Frames heben die Füße (Laufzyklus) und
   * schweben bewusst. Priesterin 2/128, Akolyth1 4/128, Akolyth2 3/128.
   */
  footPadFrac: { priesterin: 2 / 128, akolyth1: 4 / 128, akolyth2: 3 / 128 } as Record<CovenRole, number>,
} as const;

/**
 * Coven-Silhouetten-Kontur (AD-R1 Punkt 1 „Silhouette steht nicht gegen das
 * Nachtgrün" + Punkt 3 „treppige Hutkanten/Laternenkreise"): 1 Atlas-Texel
 * dunkelroter Rand um die Alpha-Silhouette, im Fragment-Shader aus den
 * Nachbar-Texeln der EIGENEN Frame-Zelle gebildet. Kein Re-Forge (die drei
 * Subject-Atlanten bleiben Erhalt) und nur die Coven-Gruppe setzt das
 * Shader-Define `COVEN_OUTLINE` — BellGolem, MoorQueen und der Brücken-Pfad
 * kompilieren unverändert (Erhalt-Pins grün).
 *
 * `colorLinear`: BOSS_FRAG gibt linear aus; sRGB ≈ #8f2a1e (dunkles Ziegelrot,
 * messbar heller als der Nachtboden — ein noch dunklerer Rand verschmilzt mit
 * dem Grund, K4-Kantenmessung |ΔLuma| + Rot/Grün an den Silhouetten-Rändern).
 */
export const COVEN_OUTLINE = {
  colorLinear: [0.276, 0.024, 0.014] as [number, number, number],
  /** Kontur-Radius in Atlas-Texeln (1 Texel ≈ 1 Bild-px bei 1:1 @128er Zelle). */
  texels: 1,
} as const;

/** Uniform-Werte der Kontur für einen Atlas [w, h]: Radius als UV-Vektor. */
export function covenOutlineUv(atlasW: number, atlasH: number): [number, number] {
  return [COVEN_OUTLINE.texels / atlasW, COVEN_OUTLINE.texels / atlasH];
}

/** Platzierung einer Rolle relativ zum Gruppen-Fußpunkt [x, z] (Meter). */
export function covenRoleOffset(role: CovenRole): [number, number] {
  if (role === "priesterin") return [0, 0];
  const sign = role === "akolyth1" ? -1 : 1;
  return [sign * COVEN_GROUP.spreadM, COVEN_GROUP.depthM];
}

/** Facing-Oktant einer Rolle (0–7). */
export function covenRoleFacing(role: CovenRole): number {
  return ((COVEN_GROUP.facing[role] % 8) + 8) % 8;
}

/** Welt-Höhe einer Rolle (Meter). */
export function covenRoleHeight(role: CovenRole): number {
  return COVEN_GROUP.heightsM[role];
}

export interface CovenGroupPart {
  role: CovenRole;
  atlas: THREE.Texture;
  normal: THREE.Texture | null;
  cellPx: number;
  cols: number;
  rows: number;
  framesPerDir: number;
  rect: [number, number, number, number];
}

/** Lädt die drei Subjekt-Sheets (+ Normal-Atlanten) aus composition.json.
 *  Fehler fliegen — der Probe bricht ab (kein stiller Fallback auf den v1-
 *  Sprite: die Gruppen-Messung wäre sonst wertlos). */
export async function loadCovenGroup(
  baseUrl = "/v2/bosses/coven",
): Promise<{ parts: CovenGroupPart[]; failed: string[] }> {
  const res = await fetch(`${baseUrl}/composition.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status} für ${baseUrl}/composition.json`);
  const forge = parseCovenForgeParts(await res.json());
  if (forge.length !== 3) throw new Error("composition.json ohne 3 gültige forgeParts");
  const loader = new THREE.TextureLoader();
  const loadTex = async (url: string, linear: boolean): Promise<THREE.Texture> => {
    const tex = await loader.loadAsync(url);
    tex.flipY = false;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = linear ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
    tex.generateMipmaps = linear;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const failed: string[] = [];
  const parts: CovenGroupPart[] = [];
  for (const p of forge) {
    const role = covenRoleOf(p.id);
    if (!role) {
      failed.push(p.id);
      continue;
    }
    const atlas = await loadTex(`${baseUrl}/${p.atlas}`, true);
    const normal = p.atlasNormal ? await loadTex(`${baseUrl}/${p.atlasNormal}`, false) : null;
    parts.push({
      role,
      atlas,
      normal,
      cellPx: p.cellPx,
      cols: p.cols,
      rows: p.rows,
      framesPerDir: p.framesPerDir,
      rect: p.rect,
    });
  }
  const order = new Map(COVEN_ROLES.map((r, i) => [r, i]));
  parts.sort((a, b) => (order.get(a.role) ?? 9) - (order.get(b.role) ?? 9));
  return { parts, failed };
}

export interface CovenGroupEntry {
  part: CovenGroupPart;
  role: CovenRole;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  shadowIndex: number;
}

/**
 * Drei Forge-Billboards als Coven-GRUPPE (Priesterin + 2 Akolythen) mit
 * eigenem Kontaktschatten je Figur (Bodenkontakt/AO). Nutzt exakt den
 * Boss-Shader (BOSS_VERT/BOSS_FRAG) — aber je Teil den EIGENEN Atlas und den
 * `rect`-Ursprung (der Befund B-C1 der Recipes-Lane: der globale place()-Pfad
 * überschreibt uUvBase; die Gruppe sampelt deshalb rect + Zelloffset selbst).
 */
export class CovenGroupLayer {
  readonly group = new THREE.Group();
  readonly entries: CovenGroupEntry[] = [];
  readonly shadows: THREE.InstancedMesh;
  private scratch4 = new THREE.Matrix4();
  private scratch3 = new THREE.Vector3();

  constructor(parts: readonly CovenGroupPart[], scene: THREE.Scene) {
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }),
      parts.length,
    );
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);

    parts.forEach((part, i) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      // Ursprung an den sichtbaren Füßen: unterer Alpha-Rand des Sheets
      // (footPadFrac) wird herausgerechnet, sonst schwebt die Figur über dem
      // Kontaktschatten (K2-Fix, gemessen in K1/K4).
      geo.translate(0, 0.5 - COVEN_GROUP.footPadFrac[part.role], 0);
      const atlasW = part.cols * part.cellPx;
      const atlasH = part.rows * part.cellPx;
      const mat = new THREE.ShaderMaterial({
        vertexShader: BOSS_VERT,
        fragmentShader: BOSS_FRAG,
        side: THREE.DoubleSide,
        // Nur die Coven-Gruppe aktiviert die 1-Texel-Silhouetten-Kontur
        // (COVEN_OUTLINE, AD-R1 Punkt 1+3); alle anderen Boss-Materialien
        // kompilieren ohne das Define exakt wie vorher.
        defines: { COVEN_OUTLINE: 1 },
        uniforms: {
          uAtlas: { value: part.atlas },
          uNormal: { value: part.normal ?? texWhite() },
          uHasNormal: { value: part.normal ? 1 : 0 },
          uUvBase: { value: new THREE.Vector2(part.rect[0] / atlasW, part.rect[1] / atlasH) },
          uUvCell: { value: new THREE.Vector2(part.cellPx / atlasW, part.cellPx / atlasH) },
          uLanternPos: { value: new THREE.Vector3() },
          uMoonDir: { value: MOON_LIGHT_DIR.clone() },
          uAlpha: { value: 1 },
          uOutlineColor: { value: new THREE.Vector3(...COVEN_OUTLINE.colorLinear) },
          uTexel: { value: new THREE.Vector2(...covenOutlineUv(atlasW, atlasH)) },
          uOutlineOn: { value: 1 },
          uHit: { value: 0 },
          uAttack: { value: 0 },
          uDeath: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.entries.push({ part, role: part.role, mesh, mat, shadowIndex: i });
      const m4 = new THREE.Matrix4();
      m4.compose(new THREE.Vector3(0, 0.03, 0), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0));
      this.shadows.setMatrixAt(i, m4);
    });
    scene.add(this.group);
  }

  /** Platziert die Gruppe an (x, z) — jede Figur auf ihre Rolle (Abstand,
   *  Tiefe, Facing, Höhe) und mit eigenem Kontaktschatten auf dem Gelände. */
  place(x: number, z: number, tick: number, lantern: THREE.Vector3): void {
    for (const e of this.entries) {
      const [ox, oz] = covenRoleOffset(e.role);
      const h = covenRoleHeight(e.role);
      const px = x + ox;
      const pz = z + oz;
      const ground = heightNearest(px, pz) + COVEN_GROUP.groundLiftM;
      e.mesh.position.set(px, ground, pz);
      e.mesh.scale.set(h, h, h);
      e.mesh.rotation.y = 0; // Billboard-Front zur Kamera
      const dir = covenRoleFacing(e.role);
      const frame = Math.floor(tick / BOSS_FRAME_TICKS) % e.part.framesPerDir;
      const col = (dir * e.part.framesPerDir + frame) % e.part.cols;
      const row = dir % e.part.rows;
      const atlasW = e.part.cols * e.part.cellPx;
      const atlasH = e.part.rows * e.part.cellPx;
      (e.mat.uniforms.uUvBase.value as THREE.Vector2).set(
        (e.part.rect[0] + col * e.part.cellPx) / atlasW,
        (e.part.rect[1] + row * e.part.cellPx) / atlasH,
      );
      (e.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(lantern);
      const s = h * COVEN_GROUP.shadowScaleFrac;
      this.scratch4.compose(
        this.scratch3.set(px, heightNearest(px, pz) + 0.03, pz),
        new THREE.Quaternion(),
        new THREE.Vector3(s, 1, s),
      );
      this.shadows.setMatrixAt(e.shadowIndex, this.scratch4);
    }
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  setVisible(role: CovenRole | "all", v: boolean): void {
    for (const e of this.entries) {
      if (role === "all" || e.role === role) e.mesh.visible = v;
    }
  }

  setLantern(pos: THREE.Vector3): void {
    for (const e of this.entries) (e.mat.uniforms.uLanternPos.value as THREE.Vector3).copy(pos);
  }

  setShadowsVisible(v: boolean): void {
    this.shadows.visible = v;
  }

  /** Schaltet die 1-Texel-Silhouetten-Kontur an/aus (Messung Vorher/Nachher). */
  setOutline(v: boolean): void {
    for (const e of this.entries) {
      (e.mat.uniforms.uOutlineOn.value as number) = v ? 1 : 0;
    }
  }
}

/**
 * Probe-Entry Coven-Gruppe (nur für scripts/m11-coven-gruppe-probe.mjs,
 * KEIN main.ts-Edit). Echte Szene (WorldField + LightsRig) und zwei Kameras:
 * - "game": main.ts CAM_SETUP.game (dist 25, tilt 50°, fov 25, lift 0,6;
 *   Werte nur gelesen, Texel-Snap wie bootBossStageProbe).
 * - "closeup": Sicht-Closeup auf die Priesterin (alle drei Figuren im Bild).
 *
 * measureGroup() liefert je Figur Bildposition, Silhouetten-Breite/-Höhe,
 * Weltmaß, Facing, Bodenkontakt (Fußlinie vs. Schatten) und je Paar
 * Interpenetration + minimale sichtbare Silhouetten-Lücke. Die Masken werden
 * per Pixel-Diff gegen die leere Szene (Schatten aus) gemessen — keine
 * BBox-Schätzung, sondern die tatsächliche Alpha-Silhouette.
 */
export function bootCovenGruppeProbe(): void {
  const W = 1280;
  const H = 720;
  const canvas = document.createElement("canvas");
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, W / H, 0.5, 300);
  const anchor = findWalkableAnchor();

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  const GAME = { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 } as const;
  let camMode: "game" | "closeup" = "game";
  let tick = 0;
  let layer: CovenGroupLayer | null = null;
  const groupReady = loadCovenGroup()
    .then(({ parts, failed }) => {
      layer = new CovenGroupLayer(parts, scene);
      layer.place(anchor.x, anchor.z, tick, lights.lantern.position);
      return {
        loaded: parts.map((p) => p.role),
        failed,
        heightsM: Object.fromEntries(parts.map((p) => [p.role, covenRoleHeight(p.role)])),
        spreadM: COVEN_GROUP.spreadM,
        depthM: COVEN_GROUP.depthM,
        facing: parts.map((p) => ({ role: p.role, dir: covenRoleFacing(p.role) })),
      };
    })
    .catch((e) => ({ loaded: [], failed: ["load"], error: String(e?.message ?? e) }));

  function applyCamera(): void {
    const px = anchor.x;
    const pz = anchor.z;
    const groundY = heightNearest(px, pz);
    if (camMode === "game") {
      const tilt = (GAME.tiltDeg * Math.PI) / 180;
      const texel = (2 * GAME.dist * Math.tan((GAME.fov * Math.PI) / 360)) / H;
      const sx = Math.round(px / texel) * texel;
      const sz = Math.round(pz / texel) * texel;
      camera.position.set(sx, groundY + Math.sin(tilt) * GAME.dist, sz - Math.cos(tilt) * GAME.dist);
      camera.fov = GAME.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(sx, groundY + GAME.lift, sz);
    } else {
      // Sicht-Closeup: alle drei Figuren (Spannweite 2·spread + Silhouette) im
      // 25°-Frame; K4-R2: Abstand/Seitenversatz auf die breitere Gruppe
      // (spread 2,6 m) gesetzt — vorher lief Akolyth2 unten/rechts aus dem Bild.
      const h = covenRoleHeight("priesterin");
      camera.position.set(px + h * 0.6, groundY + h * 1.05, pz + h * 3.3);
      camera.lookAt(px, groundY + h * 0.5, pz);
      camera.fov = 25;
      camera.updateProjectionMatrix();
    }
  }

  function renderNow(): void {
    lights.update(anchor.x, anchor.z, 4); // feste Lichtzeit: Messungen deterministisch
    if (layer) {
      layer.setLantern(lights.lantern.position);
      layer.place(anchor.x, anchor.z, tick, lights.lantern.position);
    }
    applyCamera();
    renderer.render(scene, camera);
  }

  function tickAnim(): void {
    renderNow();
    window.requestAnimationFrame(tickAnim);
  }
  window.requestAnimationFrame(tickAnim);

  /** Liest den aktuellen Framebuffer als RGBA (Bildkoordinaten, y oben). */
  function readFrame(): Uint8Array {
    const gl = renderer.getContext();
    const buf = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    // GL-Ursprung ist unten links → auf Bildkoordinaten (y oben) spiegeln.
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      const src = (H - 1 - y) * W * 4;
      out.set(buf.subarray(src, src + W * 4), y * W * 4);
    }
    return out;
  }

  interface MaskStats {
    x0: number; y0: number; x1: number; y1: number;
    width: number; height: number;
    centerX: number; centerY: number; feetY: number;
    pixels: number;
    /** minX/maxX je Bildzeile (leer = -1/1e9). */
    rowMin: Int32Array; rowMax: Int32Array;
    mask: Uint8Array;
  }

  function maskStats(px: Uint8Array, background: Uint8Array): MaskStats {
    const m = new Uint8Array(W * H);
    let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0;
    const rowMin = new Int32Array(H).fill(W);
    const rowMax = new Int32Array(H).fill(-1);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const d = Math.abs(px[i] - background[i]) + Math.abs(px[i + 1] - background[i + 1]) + Math.abs(px[i + 2] - background[i + 2]);
        if (d <= 12) continue;
        m[y * W + x] = 1;
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x < rowMin[y]) rowMin[y] = x;
        if (x > rowMax[y]) rowMax[y] = x;
      }
    }
    const cx = x1 < 0 ? -1 : (x0 + x1 + 1) / 2;
    return {
      x0, y0, x1, y1,
      width: x1 < 0 ? 0 : x1 - x0 + 1,
      height: y1 < 0 ? 0 : y1 - y0 + 1,
      centerX: cx,
      centerY: y1 < 0 ? -1 : (y0 + y1 + 1) / 2,
      feetY: y1 + 1,
      pixels: n,
      rowMin, rowMax, mask: m,
    };
  }

  function measureGroup(): Record<string, unknown> | null {
    const l = layer;
    if (!l) return null;
    l.setVisible("all", false);
    l.setShadowsVisible(false);
    renderer.render(scene, camera);
    const background = readFrame();

    const stats: Record<string, MaskStats> = {};
    for (const e of l.entries) {
      l.setVisible("all", false);
      l.setVisible(e.role, true);
      renderer.render(scene, camera);
      stats[e.role] = maskStats(readFrame(), background);
    }

    // --- Kantenkontrast (AD-R1 Punkt 1: „Roben verschwinden im Nachtgrün") ---
    // |ΔLuma| an der Silhouetten-Außenkante (Nachbar ohne Figur), Mittel + Anteil
    // der Randpixel mit ΔLuma >= 10/255. Kontur an (Auslieferstand) vs. aus
    // (Vorher-Vergleich) im selben Lauf, damit der Hebel messbar bleibt.
    const edgeStats = (frame: Uint8Array, masks: Record<string, Uint8Array>) => {
      const union = new Uint8Array(W * H);
      for (const role in masks) {
        const m = masks[role];
        for (let k = 0; k < W * H; k++) if (m[k]) union[k] = 1;
      }
      const luma = new Float32Array(W * H);
      for (let k = 0; k < W * H; k++) {
        const i = k * 4;
        luma[k] = 0.2126 * frame[i] + 0.7152 * frame[i + 1] + 0.0722 * frame[i + 2];
      }
      const out: Record<string, unknown> = {};
      for (const role in masks) {
        const m = masks[role];
        let edgeN = 0;
        let dSum = 0;
        let hard = 0;
        let rgSum = 0;
        let n = 0;
        let lSum = 0;
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const k = y * W + x;
            if (!m[k]) continue;
            n++;
            lSum += luma[k];
            let d = 0;
            let rg = 0;
            let nb = 0;
            for (const q of [k - 1, k + 1, k - W, k + W]) {
              if (union[q]) continue;
              d += Math.abs(luma[k] - luma[q]);
              // Rot/Grün-Trennung: Nachtboden ist grün, die Robe/Kontur rot.
              rg += frame[k * 4] - frame[k * 4 + 1] - (frame[q * 4] - frame[q * 4 + 1]);
              nb++;
            }
            if (!nb) continue;
            edgeN++;
            d /= nb;
            rg /= nb;
            dSum += d;
            rgSum += rg;
            if (d >= 10) hard++;
          }
        }
        out[role] = {
          pixels: n,
          figureLuma127: +(lSum / Math.max(1, n)).toFixed(2),
          edgePixels: edgeN,
          edgeDeltaLumaMean: +(dSum / Math.max(1, edgeN)).toFixed(2),
          edgeFracContrast10: +(hard / Math.max(1, edgeN)).toFixed(3),
          edgeDeltaRGMean: +(rgSum / Math.max(1, edgeN)).toFixed(2),
        };
      }
      return out;
    };
    const contrast: Record<string, unknown> = {};
    for (const on of [false, true]) {
      l.setOutline(on);
      const masks: Record<string, Uint8Array> = {};
      for (const e of l.entries) {
        l.setVisible("all", false);
        l.setVisible(e.role, true);
        renderer.render(scene, camera);
        masks[e.role] = maskStats(readFrame(), background).mask;
      }
      l.setVisible("all", true);
      renderer.render(scene, camera);
      contrast[on ? "outlineOn" : "outlineOff"] = edgeStats(readFrame(), masks);
    }
    l.setOutline(true);

    l.setVisible("all", true);
    l.setShadowsVisible(true);

    const world = new THREE.Vector3();
    const screen = new THREE.Vector3();
    const figures = l.entries.map((e) => {
      const s = stats[e.role];
      const [ox, oz] = covenRoleOffset(e.role);
      e.mesh.getWorldPosition(world);
      const shadowM = new THREE.Matrix4();
      l.shadows.getMatrixAt(e.shadowIndex, shadowM);
      const sp = new THREE.Vector3(shadowM.elements[12], shadowM.elements[13], shadowM.elements[14]);
      screen.copy(sp).project(camera);
      const shadowScreenY = (-screen.y * 0.5 + 0.5) * H;
      const groundY = heightNearest(anchor.x + ox, anchor.z + oz);
      return {
        role: e.role,
        worldOffset: [ox, oz],
        facingDir: covenRoleFacing(e.role),
        heightM: covenRoleHeight(e.role),
        meshPos: { x: +e.mesh.position.x.toFixed(4), y: +e.mesh.position.y.toFixed(4), z: +e.mesh.position.z.toFixed(4) },
        feetWorldY: +e.mesh.position.y.toFixed(4),
        groundY: +groundY.toFixed(4),
        groundDelta: +(e.mesh.position.y - groundY).toFixed(4),
        shadowScale: +shadowM.elements[0].toFixed(4),
        shadowPosY: +sp.y.toFixed(4),
        shadowScreenY: +shadowScreenY.toFixed(2),
        rect: {
          x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1,
          widthPx: s.width, heightPx: s.height,
          centerX: +s.centerX.toFixed(2), centerY: +s.centerY.toFixed(2), feetY: s.feetY,
          heightFrac: +(s.height / H).toFixed(4),
          widthFrac: +(s.width / W).toFixed(4),
          pixels: s.pixels,
        },
        screenFeetVsShadowPx: +(s.feetY - shadowScreenY).toFixed(2),
      };
    });

    // Paar-Messung: Interpenetration (gemeinsame Pixel) und minimale sichtbare
    // Silhouetten-Lücke über alle gemeinsamen Zeilen (negativ = x-Überlappung).
    const roles = l.entries.map((e) => e.role);
    const pairs: Record<string, unknown>[] = [];
    for (let i = 0; i < roles.length; i++) {
      for (let j = i + 1; j < roles.length; j++) {
        const a = stats[roles[i]];
        const b = stats[roles[j]];
        let overlap = 0;
        for (let k = 0; k < W * H; k++) if (a.mask[k] && b.mask[k]) overlap++;
        let minGap = Infinity;
        let leftIsA = a.centerX <= b.centerX;
        for (let y = 0; y < H; y++) {
          if (a.rowMax[y] < 0 || b.rowMax[y] < 0) continue;
          const leftMax = leftIsA ? a.rowMax[y] : b.rowMax[y];
          const rightMin = leftIsA ? b.rowMin[y] : a.rowMin[y];
          const gap = rightMin - leftMax - 1;
          if (gap < minGap) minGap = gap;
        }
        pairs.push({
          pair: [roles[i], roles[j]],
          overlapPx: overlap,
          minSilhouetteGapPx: Number.isFinite(minGap) ? minGap : null,
          pass: overlap === 0 && minGap >= COVEN_GROUP.minGapPx,
        });
      }
    }

    return {
      camMode,
      width: W,
      height: H,
      tick,
      groupParams: {
        spreadM: COVEN_GROUP.spreadM,
        depthM: COVEN_GROUP.depthM,
        facing: COVEN_GROUP.facing,
        heightsM: COVEN_GROUP.heightsM,
        minGapPx: COVEN_GROUP.minGapPx,
        shadowScaleFrac: COVEN_GROUP.shadowScaleFrac,
        groundLiftM: COVEN_GROUP.groundLiftM,
        outline: { texels: COVEN_OUTLINE.texels, colorLinear: COVEN_OUTLINE.colorLinear },
      },
      figures,
      pairs,
      contrast,
    };
  }

  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    info: renderer.info,
    groupReady,
    layer: () => layer,
    anchor: () => anchor,
    setCam: (mode: string) => {
      camMode = mode === "closeup" ? "closeup" : "game";
      renderNow();
      return camMode;
    },
    setTick: (t: number) => {
      tick = t;
      renderNow();
      return tick;
    },
    measureGroup,
    gameCam: GAME,
  };
}

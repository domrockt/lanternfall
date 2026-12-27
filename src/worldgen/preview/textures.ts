/**
 * Prozedurale Pixel-Texturen für den v2-Worldgen-Preview (K1 Boden, Leitfaden §7.1).
 *
 * Alles wird zur Laufzeit deterministisch erzeugt (kein Asset-Download, keine
 * neue Abhängigkeit): kachelbare Untergrund-Kacheln (128 px = 1 m → 128 Texel/m,
 * Vorgabe 21:45Z) in einem TEXTURE_2D_ARRAY plus kleine Detail-Sprites im Atlas.
 * Jede Farb-Pixel-Wahl ist exakt eine Palette-Farbe (Regel aus src/palette.ts).
 */

import { C, PAL } from "../../palette";
import { schilfTintFor } from "../../../assets/world/detail-set";

/** Kachelkante in Pixeln. Eine Kachel deckt genau 1 × 1 m ab → 128 Texel/m. */
export const GROUND_TILE_PX = 128;
/** Anzahl Untergrund-Schichten im Texture-Array. */
export const GROUND_LAYERS = 6;

// Schicht-Indizes (Reihenfolge = Splat-Attribut-Reihenfolge im Preview).
export const LAYER_SILT = 0; // Seegrund unter Wasser
export const LAYER_MUD = 1; // Schlamm am Ufer / in Pfützen
export const LAYER_MOSS = 2; // Moor-Moos (Grundfläche)
export const LAYER_GRASS = 3; // Gras auf trockeneren Hügeln
export const LAYER_STONE = 4; // Fels / Klippen
export const LAYER_ROOTS = 5; // Torf mit Wurzeln in Senken

// --- kleine deterministische Helfer -----------------------------------------

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

/** P-Writer mit Wrap-Around → nahtlos kachelbare Kachel. */
class Tile {
  data: Uint8Array;
  constructor(public size: number) {
    this.data = new Uint8Array(size * size * 4);
  }
  set(x: number, y: number, c: [number, number, number], a = 255): void {
    const s = this.size;
    const xi = ((x % s) + s) % s;
    const yi = ((y % s) + s) % s;
    const o = (yi * s + xi) * 4;
    this.data[o] = c[0];
    this.data[o + 1] = c[1];
    this.data[o + 2] = c[2];
    this.data[o + 3] = a;
  }
  fill(c: [number, number, number]): void {
    for (let y = 0; y < this.size; y++) for (let x = 0; x < this.size; x++) this.set(x, y, c);
  }
}

// --- Kachel-Maler ------------------------------------------------------------

/** Feine dunkle/helle Sprenkel (Punkte 1–2 px), kachelbar. */
function speckle(t: Tile, rand: () => number, count: number, colors: [number, number, number][], maxPx = 2): void {
  for (let i = 0; i < count; i++) {
    const c = colors[(rand() * colors.length) | 0];
    const x = (rand() * t.size) | 0;
    const y = (rand() * t.size) | 0;
    const w = 1 + ((rand() * maxPx) | 0);
    const h = 1 + ((rand() * maxPx) | 0);
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) if (rand() < 0.85) t.set(x + dx, y + dy, c);
  }
}

/** Zufällige Riss-Linien (random walk), kachelbar. */
function cracks(t: Tile, rand: () => number, count: number, steps: number, colors: [number, number, number][]): void {
  for (let i = 0; i < count; i++) {
    let x = (rand() * t.size) | 0;
    let y = (rand() * t.size) | 0;
    const c = colors[(rand() * colors.length) | 0];
    for (let s = 0; s < steps; s++) {
      t.set(x, y, c);
      if (rand() < 0.4) t.set(x + 1, y, c);
      x += rand() < 0.5 ? 1 : -1;
      y += rand() < 0.6 ? 1 : 0;
    }
  }
}

/** Vertikale Gras-/Halm-Striche (1 px breit), kachelbar. */
function blades(t: Tile, rand: () => number, count: number, colors: [number, number, number][], minH: number, maxH: number): void {
  for (let i = 0; i < count; i++) {
    const x = (rand() * t.size) | 0;
    const y = (rand() * t.size) | 0;
    const h = minH + ((rand() * (maxH - minH)) | 0);
    const c = colors[(rand() * colors.length) | 0];
    for (let s = 0; s < h; s++) {
      t.set(x + (s > h * 0.6 && rand() < 0.3 ? 1 : 0), y - s, c);
    }
  }
}

/** Geschwungene Wurzel-Linien (dickere random walks mit Verzweigung). */
function roots(t: Tile, rand: () => number, count: number, colors: [number, number, number][]): void {
  for (let i = 0; i < count; i++) {
    let x = (rand() * t.size) | 0;
    let y = (rand() * t.size) | 0;
    let dx = rand() < 0.5 ? 1 : -1;
    for (let s = 0; s < 30 + ((rand() * 25) | 0); s++) {
      t.set(x, y, colors[0]);
      if (rand() < 0.5) t.set(x, y + 1, colors[1]);
      if (rand() < 0.25) t.set(x + 1, y, colors[1]);
      x += dx;
      if (rand() < 0.3) y += rand() < 0.5 ? 1 : -1;
      if (rand() < 0.12) dx = -dx;
    }
  }
}

/** Eine 128×128-Kachel je Untergrund — alle Pixel exakte Palette-Farben. */
function paintGroundTile(layer: number): Tile {
  const t = new Tile(GROUND_TILE_PX);
  const rand = mulberry32(0xa11ce + layer * 0x1000);
  switch (layer) {
    case LAYER_SILT: {
      // Seegrund: dunkle Nachtmitte mit feinen Sediment-Sprenkeln.
      t.fill(rgb(PAL[3])); // nightMid
      speckle(t, rand, 2600, [rgb(PAL[2]), rgb(PAL[4])], 2); // night, nightSlate
      speckle(t, rand, 220, [rgb(PAL[5]), rgb(PAL[10])], 1); // blueGrey, bone — Knochenfunde
      cracks(t, rand, 6, 24, [rgb(PAL[2])]);
      break;
    }
    case LAYER_MUD: {
      // Schlamm: warmes Dunkelbraun mit Rissen und Pfützen-Rändern.
      t.fill(rgb(PAL[14])); // emberShadow
      speckle(t, rand, 2200, [rgb(PAL[2]), rgb(PAL[15])], 2); // night, emberDark
      cracks(t, rand, 14, 26, [rgb(PAL[2]), rgb(PAL[23])]); // night, bloodNight
      speckle(t, rand, 140, [rgb(PAL[5])], 2); // blueGrey — Pfützen-Funken
      speckle(t, rand, 90, [rgb(PAL[29])], 1); // mossDark — Moosanlauf
      break;
    }
    case LAYER_MOSS: {
      // Moor-Moos: Marsh-Grund mit dunklen Flecken und hellen Kissen.
      t.fill(rgb(PAL[30])); // marsh
      speckle(t, rand, 1500, [rgb(PAL[29]), rgb(PAL[28])], 3); // mossDark, mossNight
      speckle(t, rand, 700, [rgb(PAL[31])], 2); // marshLight
      speckle(t, rand, 250, [rgb(PAL[16])], 1); // emberBrown — trockene Halme
      break;
    }
    case LAYER_GRASS: {
      // Gras: hellere Grund + dichte vertikale Halme.
      t.fill(rgb(PAL[30])); // marsh
      speckle(t, rand, 900, [rgb(PAL[29])], 2);
      blades(t, rand, 1400, [rgb(PAL[31]), rgb(PAL[30]), rgb(PAL[29])], 2, 6);
      blades(t, rand, 180, [rgb(PAL[16])], 2, 4); // dürre Halme
      break;
    }
    case LAYER_STONE: {
      // Fels: Blaugrau mit blockigen Rissen und hellen Absplitterungen.
      t.fill(rgb(PAL[5])); // blueGrey
      speckle(t, rand, 1200, [rgb(PAL[4]), rgb(PAL[6])], 3); // nightSlate, fogBlue
      cracks(t, rand, 18, 30, [rgb(PAL[1]), rgb(PAL[3])]); // nightDeep, nightMid
      speckle(t, rand, 320, [rgb(PAL[8]), rgb(PAL[9])], 2); // mist, paleMist — Kantenlicht
      speckle(t, rand, 160, [rgb(PAL[29])], 2); // Moos in Rissen
      break;
    }
    default: {
      // Torf/Wurzeln: sehr dunkel mit geschwungenen Wurzeln und Laubresten.
      t.fill(rgb(PAL[28])); // mossNight
      speckle(t, rand, 1400, [rgb(PAL[2]), rgb(PAL[29])], 2);
      roots(t, rand, 26, [rgb(PAL[16]), rgb(PAL[14])]); // emberBrown, emberShadow
      speckle(t, rand, 120, [rgb(PAL[31]), rgb(PAL[10])], 1); // Lauffragmente
      break;
    }
  }
  return t;
}

/** Alle Untergrund-Kacheln als ein RGBA-Buffer (Layer 0 unten, row-major). */
export function makeGroundTiles(): Uint8Array {
  const out = new Uint8Array(GROUND_LAYERS * GROUND_TILE_PX * GROUND_TILE_PX * 4);
  const tilePx = GROUND_TILE_PX * 4;
  for (let l = 0; l < GROUND_LAYERS; l++) {
    const tile = paintGroundTile(l);
    out.set(tile.data, l * GROUND_TILE_PX * tilePx);
  }
  return out;
}

// --- 4-m-Kachelsatz (Lane m11-worldgen-weltkachel-4m-satz K1) ---------------
//
// Der sichtbare Boden (WorldField-TERRAIN_FRAG) sampelt die Untergrund-Kacheln
// mit 1-m-Weltperiode (uv = vWorld.xz). Messung der Vorlane: rep(1 m) = 0,45 —
// die 1-m-Serienwiederholung IST die sichtbare Wiederholung. Diese Kacheln
// decken 4 × 4 m bei UNVERAENDERTER Texeldichte (512 px / 4 m = 128 Texel/m)
// und liefern je Layer 4 Varianten (unterschiedliche Riss-/Patch-Verteilung).
//
// Statistik-Erhalt: alle Maler werden mit der Flaechenskalierung aufgerufen
// (Speckle/Blades ×16 Anzahl, Risse/Wurzeln ×4 Anzahl UND ×4 Laenge) — Deckung
// je Quadratmeter, Korngroesse und Farbmischung bleiben damit gleich; die
// ±2-Luma-/±0,02-Chroma-Baender aus K0 gelten weiter (Test pinnt sie).

/** Kantenlaenge einer 4-m-Kachel in Pixeln: 512 px / 4 m = 128 Texel/m. */
export const GROUND_TILE4M_PX = 512;
/** Weltkante einer 4-m-Kachel in Metern (Shader: uv = vWorld.xz / 4). */
export const GROUND_TILE4M_M = 4;
/** Varianten je Layer; im Shader als 2x2-Pack EINER Textur (1024²) gewaehlt. */
export const GROUND_TILE4M_VARIANTS = 4;

/** Flaechenfaktor 128² → 512² (Anzahl kurzer Sprenkel/Halme). */
const AREA4M = (GROUND_TILE4M_PX / GROUND_TILE_PX) ** 2;
/** Laengenfaktor 128 → 512 (Risse/Wurzeln: Anzahl UND Schritte). */
const LEN4M = GROUND_TILE4M_PX / GROUND_TILE_PX;

/** Eine 512×512-Kachel (4 m) je Untergrund und Variante — gleiche Farben und
 *  gleiche Deckung je m² wie `paintGroundTile`, andere Verteilung je Variante. */
function paintGroundTile4m(layer: number, variant: number): Tile {
  const t = new Tile(GROUND_TILE4M_PX);
  const rand = mulberry32(0x4a11ce + layer * 0x1000 + variant * 0x9e37 + 0x5a17);
  switch (layer) {
    case LAYER_SILT: {
      t.fill(rgb(PAL[3])); // nightMid
      speckle(t, rand, 2600 * AREA4M, [rgb(PAL[2]), rgb(PAL[4])], 2);
      speckle(t, rand, 220 * AREA4M, [rgb(PAL[5]), rgb(PAL[10])], 1);
      cracks(t, rand, 6 * LEN4M, 24 * LEN4M, [rgb(PAL[2])]);
      break;
    }
    case LAYER_MUD: {
      t.fill(rgb(PAL[14])); // emberShadow
      speckle(t, rand, 2200 * AREA4M, [rgb(PAL[2]), rgb(PAL[15])], 2);
      cracks(t, rand, 14 * LEN4M, 26 * LEN4M, [rgb(PAL[2]), rgb(PAL[23])]);
      speckle(t, rand, 140 * AREA4M, [rgb(PAL[5])], 2);
      speckle(t, rand, 90 * AREA4M, [rgb(PAL[29])], 1);
      break;
    }
    case LAYER_MOSS: {
      t.fill(rgb(PAL[30])); // marsh
      speckle(t, rand, 1500 * AREA4M, [rgb(PAL[29]), rgb(PAL[28])], 3);
      speckle(t, rand, 700 * AREA4M, [rgb(PAL[31])], 2);
      speckle(t, rand, 250 * AREA4M, [rgb(PAL[16])], 1);
      break;
    }
    case LAYER_GRASS: {
      t.fill(rgb(PAL[30])); // marsh
      speckle(t, rand, 900 * AREA4M, [rgb(PAL[29])], 2);
      blades(t, rand, 1400 * AREA4M, [rgb(PAL[31]), rgb(PAL[30]), rgb(PAL[29])], 2, 6);
      blades(t, rand, 180 * AREA4M, [rgb(PAL[16])], 2, 4);
      break;
    }
    case LAYER_STONE: {
      t.fill(rgb(PAL[5])); // blueGrey
      speckle(t, rand, 1200 * AREA4M, [rgb(PAL[4]), rgb(PAL[6])], 3);
      cracks(t, rand, 18 * LEN4M, 30 * LEN4M, [rgb(PAL[1]), rgb(PAL[3])]);
      speckle(t, rand, 320 * AREA4M, [rgb(PAL[8]), rgb(PAL[9])], 2);
      speckle(t, rand, 160 * AREA4M, [rgb(PAL[29])], 2);
      break;
    }
    default: {
      t.fill(rgb(PAL[28])); // mossNight
      speckle(t, rand, 1400 * AREA4M, [rgb(PAL[2]), rgb(PAL[29])], 2);
      roots(t, rand, 26 * LEN4M, [rgb(PAL[16]), rgb(PAL[14])]);
      speckle(t, rand, 120 * AREA4M, [rgb(PAL[31]), rgb(PAL[10])], 1);
      break;
    }
  }
  return t;
}

/** Ein 4-m-Kachelsatz EINER Variante: 6 Layer × 512 × 512 RGBA (Layer 0 unten).
 *  Layout wie `makeGroundTiles`, nur 512 px je Kante → 128 Texel/m bei 4 m. */
export function makeGroundTiles4m(variant: number): Uint8Array {
  const v = ((variant % GROUND_TILE4M_VARIANTS) + GROUND_TILE4M_VARIANTS) % GROUND_TILE4M_VARIANTS;
  const px = GROUND_TILE4M_PX;
  const out = new Uint8Array(GROUND_LAYERS * px * px * 4);
  for (let l = 0; l < GROUND_LAYERS; l++) {
    const tile = paintGroundTile4m(l, v);
    out.set(tile.data, l * px * px * 4);
  }
  return out;
}

/**
 * Alle 4 Varianten je Layer in EINER 1024²-Textur (2x2-Quadranten), damit der
 * Shader mit den bestehenden 6 Samplern auskommt (kein Texture-Array, +0
 * Samples): Variante v liegt bei (v%2, v>>1) in der linken oberen Ecke ihres
 * 512²-Quadranten. 6 Layer × 1024² × 4 B = 24 MB Basis, mit Mips 32 MB.
 */
export function makeGroundTiles4mPacked(): Uint8Array {
  const px = GROUND_TILE4M_PX;
  const w = px * 2;
  const out = new Uint8Array(GROUND_LAYERS * w * w * 4);
  for (let v = 0; v < GROUND_TILE4M_VARIANTS; v++) {
    const set = makeGroundTiles4m(v);
    const qx = v % 2;
    const qy = (v / 2) | 0;
    for (let l = 0; l < GROUND_LAYERS; l++) {
      const layerOff = l * w * w * 4;
      const srcOff = l * px * px * 4;
      for (let y = 0; y < px; y++) {
        const dst = layerOff + ((qy * px + y) * w + qx * px) * 4;
        out.set(set.subarray(srcOff + y * px * 4, srcOff + (y + 1) * px * 4), dst);
      }
    }
  }
  return out;
}

// --- Detail-Sprites ----------------------------------------------------------

export interface SpriteAtlas {
  data: Uint8Array;
  width: number;
  height: number;
  /** Kachelkante; Sprite i liegt bei (i * cell, 0). */
  cell: number;
  count: number;
}

export const SPRITE_TUFT = 0;
export const SPRITE_PEBBLE = 1;
export const SPRITE_LEAF = 2;
export const SPRITE_REED = 3;
export const SPRITE_GLOW = 4; // weiches Emissive-Dot (Irrlicht/Glühwürmchen, Additive-Blend)
export const SPRITE_CLOD = 5; // Lehmklumpen (m11-render3d-ground-detail K2)
export const SPRITE_MUSHLIGHT = 6; // Leuchtpilz (türkis selbstleuchtender Hut, Glow-Halo)
export const SPRITE_BONE = 7; // Knochen-Rest
// --- Boden-Decals (m11-world-boden-detail K2, alle flach) -------------------
export const SPRITE_CRACK = 8; // Torfriss
export const SPRITE_PUDDLE = 9; // nasse Pfütze mit Mondglanz
export const SPRITE_TRITTE = 10; // Fußspuren (Trittfolge)
export const SPRITE_RINNE = 11; // Wasser-Rinne / Lehmfahne
export const SPRITE_MOSS_ISLE = 12; // Moos-Insel mit Rand
export const SPRITE_MOSS_FLECK = 13; // kleiner Moos-Fleck
export const SPRITE_ROOT = 14; // freiliegende Wurzel
export const SPRITE_CELL = 128; // K3 (m11-world-boden-detail): 128 Texel/m am Boden — 1-m-Decal = 128 T/m, 2-m-Decal = 64 T/m (Minimum §6.1)
export const SPRITE_COUNT = 15;

/** Auflösungsfaktor der Atlas-Zellen relativ zur 32-px-Referenz. Alle Maler
 *  multiplizieren Koordinaten mit u() — K3 (128 T/m am Boden) hebt nur
 *  SPRITE_CELL, die Formen bleiben identisch (höher aufgelöst). */
const U = SPRITE_CELL / 32;
const u = (v: number): number => Math.round(v * U);

/** Detail-Sprites (Büschel, Kiesel, Laub, Schilf + K2: Klumpen, Pilzlicht, Knochen). */
export function makeSpriteAtlas(): SpriteAtlas {
  const w = SPRITE_CELL * SPRITE_COUNT;
  const h = SPRITE_CELL;
  const atlas = new SpriteCanvas(w, h);
  paintTuft(atlas, SPRITE_TUFT * SPRITE_CELL);
  paintPebble(atlas, SPRITE_PEBBLE * SPRITE_CELL);
  paintLeaf(atlas, SPRITE_LEAF * SPRITE_CELL);
  paintReed(atlas, SPRITE_REED * SPRITE_CELL);
  paintGlow(atlas, SPRITE_GLOW * SPRITE_CELL);
  paintClod(atlas, SPRITE_CLOD * SPRITE_CELL);
  paintMushlight(atlas, SPRITE_MUSHLIGHT * SPRITE_CELL);
  paintBone(atlas, SPRITE_BONE * SPRITE_CELL);
  // Boden-Decals (m11-world-boden-detail K2, alle flach)
  paintCrack(atlas, SPRITE_CRACK * SPRITE_CELL);
  paintPuddle(atlas, SPRITE_PUDDLE * SPRITE_CELL);
  paintTrails(atlas, SPRITE_TRITTE * SPRITE_CELL);
  paintRinne(atlas, SPRITE_RINNE * SPRITE_CELL);
  paintMossIsle(atlas, SPRITE_MOSS_ISLE * SPRITE_CELL);
  paintMossFleck(atlas, SPRITE_MOSS_FLECK * SPRITE_CELL);
  paintRoot(atlas, SPRITE_ROOT * SPRITE_CELL);
  return { data: atlas.data, width: w, height: h, cell: SPRITE_CELL, count: SPRITE_COUNT };
}

/** Alpha-fähige Zeichenfläche mit Clipping auf eine Atlas-Zelle. */
class SpriteCanvas {
  data: Uint8Array;
  constructor(public width: number, public height: number) {
    this.data = new Uint8Array(width * height * 4);
  }
  set(x: number, y: number, c: [number, number, number], a = 255): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const o = (y * this.width + x) * 4;
    this.data[o] = c[0];
    this.data[o + 1] = c[1];
    this.data[o + 2] = c[2];
    this.data[o + 3] = a;
  }
}

/** Fester Atlas-Seed für die Schilf-Tönung → deterministisch, 2 Läufe identisch. */
export const SCHILF_ATLAS_SEED = 0x5eed1;

/**
 * Grasbüschel: 6–8 Halme aus einer dunklen Basis, Ankerpunkt = unten Mitte.
 * Halmfarbe JE HALM (= Instanz) aus der gepinnten oliv/braun-Rampe
 * (schilfTintFor, Lane m11-worldgen-schilf-farbe) — ersetzt die alten
 * hellgrünen Halmfarben (Vorher: 55,2 % hellgrün, Grafik-Todo 1.3). Die
 * dunkle Basis PAL[28] mossNight 0x16261e ist Bestandteil der Rampe.
 */
function paintTuft(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x7e57);
  const baseX = ox + u(16);
  const baseY = u(30);
  for (let i = 0; i < 8; i++) {
    const x = baseX + ((rand() * u(13)) | 0) - u(6);
    const h = u(8) + ((rand() * u(9)) | 0);
    const col = rgb(schilfTintFor("detail_tuft", (x - baseX) / (16 * U), 0, SCHILF_ATLAS_SEED));
    let bend = rand() < 0.5 ? -1 : 1;
    for (let s = 0; s < h; s++) {
      c.set(x + (s > h * 0.55 ? bend * U : 0), baseY - s, col);
      if (s > h * 0.55 && rand() < 0.15) bend = -bend;
    }
  }
  for (let x = -u(5); x <= u(5); x++) c.set(baseX + x, baseY, rgb(PAL[28]));
}

/** Kiesel: flacher Stein mit Kantenlicht oben-links. */
function paintPebble(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0xb3bb1e);
  const cx = ox + u(16);
  const cy = u(26);
  for (let y = -u(4); y <= u(4); y++) {
    for (let x = -u(7); x <= u(7); x++) {
      const d = (x / u(7)) ** 2 + (y / u(4.2)) ** 2;
      if (d > 1) continue;
      c.set(cx + x, cy + y, rgb(PAL[5])); // blueGrey
      if (d < 0.55 && x + y < -u(3)) c.set(cx + x, cy + y, rgb(PAL[8])); // mist — Kantenlicht
      if (y > u(2)) c.set(cx + x, cy + y, rgb(PAL[3])); // nightMid — Schattenkante
      if (rand() < 0.08) c.set(cx + x, cy + y, rgb(PAL[4]));
    }
  }
}

/** Laub: kleines Blatt mit Stiel, mehrere zufällige Drehungen per Instanz. */
function paintLeaf(c: SpriteCanvas, ox: number): void {
  const cx = ox + u(16);
  const cy = u(16);
  for (let y = -u(3); y <= u(3); y++) {
    for (let x = -u(6); x <= u(6); x++) {
      const d = (x / u(6.5)) ** 2 + (y / u(3.2)) ** 2;
      if (d <= 1) c.set(cx + x, cy + y, rgb(PAL[16])); // emberBrown
      if (d <= 0.4 && x < 0) c.set(cx + x, cy + y, rgb(PAL[31])); // marshLight — Licht
    }
  }
  c.set(cx - u(7), cy, rgb(PAL[14])); // Stiel
  c.set(cx + u(7), cy, rgb(PAL[14]));
}

/** Schilf: 3 hohe Halme mit Samenkolben (K2-Ufer). */
function paintReed(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x5eed);
  const baseY = u(31);
  for (let i = 0; i < 3; i++) {
    const x = ox + u(10) + i * u(5) + ((rand() * u(3)) | 0);
    const h = u(20) + ((rand() * u(9)) | 0);
    // Halmfarbe aus der gepinnten oliv/braun-Rampe je Halm (= Instanz,
    // deterministisch via schilfTintFor) statt festem mossDark.
    const col = rgb(schilfTintFor("detail_reed", (x - ox) / (32 * U), 0, SCHILF_ATLAS_SEED));
    for (let s = 0; s < h; s++) {
      c.set(x + (s > h * 0.7 && rand() < 0.25 ? U : 0), baseY - s, col);
    }
    // Samenkolben oben
    for (let s = 0; s < u(4); s++) c.set(x, baseY - h - s + 1, rgb(PAL[16])); // emberBrown
    c.set(x, baseY - h - u(4), rgb(PAL[17])); // emberOrange — Spitze
  }
}

/** Weiches Glüh-Dot (radial, Kerzenweiß → transparent) für additive Emissive-Sprites. */
function paintGlow(c: SpriteCanvas, ox: number): void {
  const cx = ox + u(16);
  const cy = u(16);
  for (let y = -u(15); y <= u(15); y++) {
    for (let x = -u(15); x <= u(15); x++) {
      const d = Math.sqrt(x * x + y * y) / u(15);
      if (d > 1) continue;
      // Drei Stufen statt Verlauf — bleibt pixelig (Licht-Ausnahme der Palette-Regel).
      const a = d < 0.25 ? 255 : d < 0.6 ? 140 : 60;
      const col = d < 0.25 ? rgb(PAL[13]) : d < 0.6 ? rgb(PAL[22]) : rgb(PAL[21]); // lanternWhite, glow, lantern
      c.set(cx + x, cy + y, col, a);
    }
  }
}

/** Lehmklumpen: Erd-Brocken in 3 Stufen + 1 px Kontaktschatten (art-director R2:
 *  emberShadow-Basis las auf hellem Moor-Grün als „schwarzes Loch“, zu dunkel;
 *  jetzt warmes Kernbraun mit Licht-/Schattenkante und Bodenkontakt). */
function paintClod(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0xc10d);
  const cx = ox + u(16);
  const cy = u(25);
  // Kontaktschatten: 1 px dunkler Ring unter dem Klumpen (hebt ihn vom Boden ab).
  for (let x = -u(6); x <= u(6); x++) c.set(cx + x, cy + u(5), rgb(PAL[0])); // ink
  for (let y = -u(4); y <= u(4); y++) {
    for (let x = -u(6); x <= u(6); x++) {
      // Unregelmäßige Kontur: Ellipse + Rausch-Abbruch statt glatter Kante.
      const d = (x / u(6)) ** 2 + (y / u(4)) ** 2 - (rand() - 0.5) * 0.5;
      if (d > 1) continue;
      c.set(cx + x, cy + y, rgb(PAL[16])); // emberBrown — Kernbraun
      if (d < 0.7 && x + y < -1) c.set(cx + x, cy + y, rgb(PAL[17])); // emberOrange — breite Lichtkante (R3: Kontrast)
      if (y > u(1)) c.set(cx + x, cy + y, rgb(PAL[14])); // emberShadow — Schattenwulst unten
      if (rand() < 0.1) c.set(cx + x, cy + y, rgb(PAL[3])); // nightMid — Sandkorn
    }
  }
}

// --- K387: Dunkle Pilzgruppe statt tuerkiser Leuchtscheibe -------------------
// detail_mushlight ist bei 50 Grad / 17 m eine kleine Gruppe aus 3-7 Hueten:
// dunkelbraun bis moosig, feucht (nasse Lichtkante), leicht geneigt, Stiel
// sichtbar. Leuchten nur unter dem Hut (gedecktes Blaugruen) und als
// schwacher Schein am Boden; kein Halo-Ring, keine Scheibe, kein heller Kern.
export const MUSHLIGHT_HUT_BRAUN = 0x76512f;
export const MUSHLIGHT_HUT_MOOS = 0x4c4a2b;
export const MUSHLIGHT_HUT_DUNKEL = 0x3f2f20;
export const MUSHLIGHT_HUT_NASS = 0xa88e6c;
export const MUSHLIGHT_STIEL = 0xa58c6a;
export const MUSHLIGHT_STIEL_DUNKEL = 0x6e5a42;
export const MUSHLIGHT_LAMEELLE = 0x1f3a35;
export const MUSHLIGHT_LAMEELLE_HELL = 0x27463f;
export const MUSHLIGHT_BODEN_SCHEIN = 0x182420;
export const MUSHLIGHT_BODEN_ERDE = 0x241f18;
// Alte Export-Namen bleiben als Aliase (Fremd-Imports/Tests), Werte K387.
export const MUSHLIGHT_KERN = MUSHLIGHT_LAMEELLE_HELL;
export const MUSHLIGHT_LEUCHT = MUSHLIGHT_LAMEELLE;
export const MUSHLIGHT_HALO = MUSHLIGHT_BODEN_SCHEIN;
export const MUSHLIGHT_HUT = MUSHLIGHT_HUT_BRAUN;
export const MUSHLIGHT_HUT_PUNKT = MUSHLIGHT_HUT_NASS;

/** Pilzgruppe K387: 6 Huete verschiedener Groesse, dunkelbraun/moosig, feucht,
 *  leicht geneigt, Stiele sichtbar; Leuchten nur unter dem Hut + schwacher
 *  Bodenschein in gedecktem Blaugruen. Kein Ring, keine Scheibe, kein Kern. */
function paintMushlight(c: SpriteCanvas, ox: number): void {
  const X = (v: number) => ox + u(v);
  const Y = (v: number) => u(v);
  const drawStem = (sx: number, top: number, bot: number, lean: number, halfW: number): void => {
    for (let y = Y(top); y <= Y(bot); y++) {
      const t = (y - Y(top)) / Math.max(1, Y(bot) - Y(top));
      const cx = X(sx) + Math.round(lean * t);
      for (let dx = -halfW; dx <= halfW; dx++) {
        c.set(cx + dx, y, dx === 0 ? rgb(MUSHLIGHT_STIEL) : rgb(MUSHLIGHT_STIEL_DUNKEL));
      }
    }
  };
  const drawCap = (
    cx: number, cy: number, rx: number, ry: number, slope: number,
    topCol: number, darkCol: number,
  ): void => {
    const cxp = X(cx), cyp = Y(cy), rxp = u(rx), ryp = u(ry);
    const y0 = Math.floor(cyp - ryp - Math.abs(slope) * rxp - 1);
    const y1 = Math.ceil(cyp + ryp + Math.abs(slope) * rxp + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = cxp - rxp; x <= cxp + rxp; x++) {
        const dy = (y - cyp) - slope * (x - cxp);
        if (dy > ryp * 0.35 || dy < -ryp) continue;
        const d = ((x - cxp) / rxp) ** 2 + ((dy + ryp * 0.35) / (ryp * 1.35)) ** 2;
        if (d > 1) continue;
        const col = dy > ryp * 0.16 || d > 0.78
          ? darkCol
          : (d < 0.30 && dy < -ryp * 0.15 ? MUSHLIGHT_HUT_NASS : topCol);
        c.set(x, y, rgb(col));
      }
    }
    // Lamellen-Leuchten direkt unter dem Hutrand: gedecktes Blaugruen, nur
    // als duenne unterbrochene Lichtkante (keine Leuchtbalken/Scheibe).
    const yEdge = cyp + ryp * 0.34;
    for (let x = cxp - Math.round(rxp * 0.58); x <= cxp + Math.round(rxp * 0.58); x++) {
      const yy = Math.round(yEdge + slope * (x - cxp)) + 1;
      const k = 1 - Math.abs(x - cxp) / Math.max(1, rxp * 0.58);
      if (k < 0.35 || ((x + yy) & 1)) continue;
      c.set(x, yy, rgb(k > 0.68 ? MUSHLIGHT_LAMEELLE_HELL : MUSHLIGHT_LAMEELLE));
    }
  };
  // Schwacher Schein am Boden: kleiner unregelmaessiger Erd-/Blaugruen-Fleck
  // direkt an den Stielbasen (keine Scheibe, kein Ring).
  for (let i = 0; i < 5; i++) {
    const cx = X(6 + i * 4.4), cy = Y(30.1 + (i % 2) * 0.25), rx = u(1.7 - (i % 2) * 0.3);
    for (let x = -rx; x <= rx; x++) {
      const h = Math.round((1 - (x / rx) ** 2) * u(0.35));
      for (let y = -h; y <= h; y++) {
        if (((x + i + y) & 1) === 0) continue;
        c.set(cx + x, cy + y, rgb(i % 2 ? MUSHLIGHT_BODEN_SCHEIN : MUSHLIGHT_BODEN_ERDE));
      }
    }
  }
  // Stiele zuerst, dann 5 grosse Huete (3-7 erlaubt, verschiedene Groessen).
  drawStem(15.4, 13.5, 30.4, 6, u(1.1));
  drawStem(7.4, 19.2, 30.4, -5, u(0.85));
  drawStem(23.8, 18.4, 30.4, 5, u(0.85));
  drawStem(3.6, 24.2, 30.4, -3, u(0.55));
  drawStem(28.4, 24.8, 30.4, 3, u(0.55));
  drawCap(15.4, 12.2, 7.8, 3.8, -0.12, MUSHLIGHT_HUT_BRAUN, MUSHLIGHT_HUT_DUNKEL);
  drawCap(7.2, 17.8, 5.1, 2.8, 0.20, MUSHLIGHT_HUT_MOOS, MUSHLIGHT_HUT_DUNKEL);
  drawCap(24.0, 16.8, 5.5, 3.0, -0.18, MUSHLIGHT_HUT_BRAUN, MUSHLIGHT_HUT_DUNKEL);
  drawCap(3.5, 23.4, 3.3, 1.9, 0.24, MUSHLIGHT_HUT_MOOS, MUSHLIGHT_HUT_DUNKEL);
  drawCap(28.5, 24.0, 3.1, 1.8, -0.22, MUSHLIGHT_HUT_BRAUN, MUSHLIGHT_HUT_DUNKEL);
}

/** Knochen-Rest: Röhrenknochen im hellsten Elfenbein + 1 px Grau-Schattierung unten
 *  (art-director R2: hellstes Objekt nach dem Pilzlicht, keine Beige-Kollision
 *  mit den Trockengras-Halmen der Büschel). */
function paintBone(c: SpriteCanvas, ox: number): void {
  const cx = ox + u(16);
  const cy = u(20);
  for (let x = -u(5); x <= u(5); x++) {
    for (let y = -U; y <= U; y++) {
      c.set(cx + x, cy + y, rgb(PAL[11])); // boneLight — heller Kern
      if (y === -U) c.set(cx + x, cy + y, rgb(PAL[12])); // candleWhite — Oberlicht (hellste Stufe)
      if (y === U) c.set(cx + x, cy + y, rgb(PAL[8])); // mist — 1 px Grau-Schattierung
    }
  }
  // Gelenk-Knöpfchen an beiden Enden
  for (const ex of [-u(6), u(6)]) {
    c.set(cx + ex, cy - U, rgb(PAL[12]));
    c.set(cx + ex, cy, rgb(PAL[11]));
    c.set(cx + ex, cy + U, rgb(PAL[4])); // nightSlate — Schattenkante
  }
}

// --- Boden-Decals (m11-world-boden-detail K2, alle flach, 32er-Referenz) ----

/**
 * FLACH_DECAL_RAMP — Single Source of Truth für die Töne der sieben flachen
 * Boden-Decals (Lane m11-render3d-decal-sprite-kontrast, K1).
 *
 * Befund K0 (Probe `scripts/m11-decal-sprite-kontrast-probe.mjs`, Ist-Werte in
 * docs/lanes/m11-render3d-decal-sprite-kontrast.md): die Decals sind NICHT
 * kontrastarm, sondern **fast schwarz** — jede Art besteht aus 3 Tönen des
 * dunklen Ember-/Ink-Bandes (Mittelluma im Atlas 17–36, Max 42 bei 5 von 7
 * Arten). Auf dem beleuchteten Moor-Boden (Messung: Luma 70–133 im Laternen-
 * Pool) liest deshalb jeder Stempel als gleichförmiges schwarzes Loch
 * („Stempel-Teppich“, AD 2/5), nicht als Riss/Pfütze/Moos.
 *
 * Ziel dieser Rampe: je Art **drei getrennte Wertbänder** — dunkle 1-px-Kontur,
 * Körper (≥ 8 Luma über der Kontur, ≥ 8 gegen den Moor-Grund) und ein heller
 * Wertakzent (Kante/Patch), bei Pfütze/Rinne zusätzlich ein Glanz-Streifen.
 * Alle Töne sind PAL-Indizes (Regel src/palette.ts) — keine Handpixel ohne
 * Tabellenbezug, kein Ton über Luma 250, kein Ton im Neon-Bereich (> 200 als
 * Fläche). Die Maler unten ziehen jeden Decal-Ton ausschließlich aus dieser
 * Tabelle; ein Test (tests/decal-sprite-kontrast.test.ts) pinnt das.
 */
export type FlachDecalKind = "crack" | "puddle" | "tritte" | "rinne" | "moss_isle" | "moss_fleck" | "root";

export interface FlachDecalRamp {
  /** Dunkle 1-px-Kontur (Rand bzw. Risskern). */
  contour: number;
  /** Körper-Hauptton (trägt die Fläche). */
  body: number;
  /** Körper-Nebenton (Flanke/Patches im Körper). */
  bodyAlt: number;
  /** Heller Wertakzent (Lichtkante/Patch, sparsam). */
  accent: number;
  /** Glanz-Streifen (nur Pfütze/Rinne: nasser Mondglanz). */
  gloss?: number;
}

export const FLACH_DECAL_RAMP: Readonly<Record<FlachDecalKind, FlachDecalRamp>> = {
  // Torfriss: ink-Kern (Kontur) + emberDark-Körper + heller Bruchkanten-Glanz.
  // v3 M1 (Review-Befund 2): Riss/Tritte/Rinne/Wurzel waren als emberDark/
  // emberBrown-Bretter rot/rosa — jetzt kuehle dunkle Schlamm-/Wasser-Toene.
  crack: { contour: C.ink, body: C.nightSlate, bodyAlt: C.nightMid, accent: C.fogBlue },
  // Nasse Pfütze: siltiger mossNight-Rand, nass-kühler Körper, kühle Wurfkante,
  // Mondglanz-Streifen als Wertspitze (keine Flächenaufhellung); Ton mist statt
  // paleMist — auf dem unbelichteten Decal-Pfad las paleMist als weißer Strich
  // (AD-R2-Muss-Fix 2: "fog/mist statt paleMist").
  puddle: { contour: C.mossNight, body: C.blueGrey, bodyAlt: C.nightSlate, accent: C.fog, gloss: C.mist },
  // Fußspuren: nächtlicher Tritt-Rand, dunkler Schlamm-Körper, kühle Lippe.
  tritte: { contour: C.nightDeep, body: C.nightMid, bodyAlt: C.night, accent: C.fogBlue },
  // Wasser-Rinne: ink-Graben, dunkler Schlamm-Körper, kühler Wasser-Saum + Glanz.
  rinne: { contour: C.ink, body: C.nightMid, bodyAlt: C.nightDeep, accent: C.fogBlue, gloss: C.mist },
  // Moos gedeckt (mossNight-Rand, marsh-Kern, spärliche marshLight-Flecken) —
  // kein Neon, kein Leuchtkern.
  moss_isle: { contour: C.mossNight, body: C.marsh, bodyAlt: C.mossDark, accent: C.marshLight },
  moss_fleck: { contour: C.mossNight, body: C.marsh, bodyAlt: C.mossDark, accent: C.marshLight },
  // Freiliegende Wurzel: ink-Kontur, emberDark-Körper, emberBrown-Lichtkante.
  root: { contour: C.ink, body: C.nightSlate, bodyAlt: C.nightMid, accent: C.blueGrey },
};

/** 1-px dunkle Kontur INNERHALB der gesetzten Fläche (Alpha bleibt hart, die
 *  Deckung/Größe wächst nicht): jedes deckende Pixel mit transparentem
 *  4-Nachbarn bekommt den Konturton. Nur für Flächen-Sprites (Pfütze); dünne
 *  Linien (Riss/Rinne/Wurzel) tragen ihre Kontur als Kernlinie selbst. */
function outlineCell(c: SpriteCanvas, ox: number, color: number, size = SPRITE_CELL): void {
  const edge: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * c.width + ox + x) * 4;
      if (c.data[o + 3] === 0) continue;
      const nb = [x + 1, x - 1, y + 1, y - 1];
      const outside =
        nb[0] >= size || nb[1] < 0 || nb[2] >= size || nb[3] < 0 ||
        c.data[(y * c.width + ox + nb[0]) * 4 + 3] === 0 ||
        c.data[(y * c.width + ox + nb[1]) * 4 + 3] === 0 ||
        c.data[((nb[2]) * c.width + ox + x) * 4 + 3] === 0 ||
        c.data[((nb[3]) * c.width + ox + x) * 4 + 3] === 0;
      if (outside) edge.push(x, y);
    }
  }
  for (let i = 0; i < edge.length; i += 2) c.set(ox + edge[i], edge[i + 1], rgb(PAL[color]));
}

/** Querband in Zellpixeln: `count` Zeilen ab `y` in einer Farbe. */
function band(c: SpriteCanvas, x: number, y: number, count: number, color: number): void {
  for (let k = 0; k < count; k++) c.set(x, y + k, rgb(PAL[color]));
}

/** Torfriss: kantige, unterbrochene Linie (ausgetrockneter Torf). Querschnitt
 *  ~16 Zellpixel = 4-5 cm auf dem 0,6-m-Quad (AD-R2: 128er-Zelle → 32er-
 *  Maßstab, sonst ist die Linie auf Spiel-Distanz < 1 px): ink-Kontur 8 px,
 *  emberDark-Körper 4 px, emberShadow-Schattenflanke 4 px, heller mist-Akzent
 *  als UNTERBROCHENE Bruchkante (Segmente, keine Naht). Random-Walk mit
 *  festem Seed → deterministisch, kachelunkritisch (eigenes Quad). */
function paintCrack(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0xc7ac);
  const R = FLACH_DECAL_RAMP.crack;
  const cx = ox + u(16);
  const cy = u(16);
  let y = 0;
  let run = 0; // Restlänge des aktuellen Lichtkanten-Segments
  for (let x = -u(14); x <= u(14); x++) {
    if (rand() < 0.16) y += rand() < 0.5 ? -u(2) : u(2); // kantig, 2-px-Schritte
    else if (rand() < 0.22) y += rand() < 0.5 ? -1 : 1;
    y = Math.max(-u(4), Math.min(u(4), y));
    // Unregelmäßige Breite (4-8 px Körper) + verjüngte Enden: eine Fissur,
    // keine Planke.
    const taper = x < -u(11) || x > u(11) ? 0.5 : 1;
    band(c, cx + x, cy + y, Math.max(2, Math.round(u(1) * taper)), R.contour); // ink-Kern
    band(c, cx + x, cy + y + u(1), Math.max(2, Math.round(u(2) * taper * (rand() < 0.5 ? 1 : 0.6))), R.body);
    if (rand() < 0.5) band(c, cx + x, cy + y + u(3), Math.max(1, Math.round(u(1) * taper)), R.bodyAlt);
    // Bruchkante: nur in Segmenten (4-14 px), dann Pause — kein Dauerstrich.
    if (run > 0) {
      run--;
      c.set(cx + x, cy + y - 1, rgb(PAL[R.accent]));
    } else if (rand() < 0.18) {
      run = u(1) + ((rand() * u(3)) | 0);
    }
    // Eine kantige Verzweigung je ~35 px, 2 px breit.
    if (rand() < 0.03) {
      const dir = rand() < 0.5 ? -1 : 1;
      const len = u(2) + ((rand() * u(2)) | 0);
      for (let s = 1; s <= len; s++) {
        band(c, cx + x + s, cy + y + dir * s, u(2), R.contour);
        c.set(cx + x + s, cy + y + dir * s + (dir < 0 ? -u(2) : u(2)), rgb(PAL[R.body]));
      }
    }
  }
}

/** Nasse Pfütze: unregelmäßiger Nass-Fleck mit Silt-Rand (mossNight), nass-
 *  kühlem Körper (blueGrey/nightSlate) als ZUSAMMENHÄNGENDE Flecken (nicht
 *  Pixel-Schachbrett), warmer emberBrown-Wurfkante unten und EINEM kurzen,
 *  gebrochenen Mondglanz-Streifen (mist) als Wertspitze — keine Flächen-
 *  aufhellung, kein Glow-Halo. Kontur = 1-px-Rand INNERHALB der Form
 *  (outlineCell): Deckung/Größe unverändert, Alpha hart. */
function paintPuddle(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x9fdd);
  const R = FLACH_DECAL_RAMP.puddle;
  const cx = ox + u(16);
  const cy = u(16);
  const gloss = R.gloss ?? R.accent;
  // Unregelmäßige Pfützenform: 3 überlagerte Ellipsen mit Rausch-Kante.
  const blobs = [
    { ex: -u(4), ey: 0, rx: u(9), ry: u(5) },
    { ex: u(4), ey: u(1), rx: u(6), ry: u(4) },
    { ex: u(1), ey: -u(2), rx: u(5), ry: u(3) },
  ];
  for (let y = -u(7); y <= u(7); y++) {
    for (let x = -u(13); x <= u(13); x++) {
      let inside = false;
      for (const b of blobs) {
        const d = ((x - b.ex) / b.rx) ** 2 + ((y - b.ey) / b.ry) ** 2 - (rand() - 0.5) * 0.25;
        if (d <= 1) inside = true;
      }
      if (!inside) continue;
      // Körper als zusammenhängende Flecken (zwei überlagerte Wellenfelder,
      // Perioden 80-170 px) — 3-5 Flächen statt 1-px-Sprenkel.
      const field =
        Math.sin(x * 0.075 + 0.9) + Math.sin(y * 0.11 + 1.7) + Math.cos((x - y) * 0.045);
      if (field > 1.05) c.set(cx + x, cy + y, rgb(PAL[R.bodyAlt]));
      else if (field < -1.15) c.set(cx + x, cy + y, rgb(PAL[R.accent]));
      else c.set(cx + x, cy + y, rgb(PAL[R.body]));
    }
  }
  // Mondglanz: EIN kurzer, gebrochener 2-px-Strich (mist) in der oberen
  // Hälfte — 2 px, weil 1 px die alpha-gewichtete Mip-Kette nicht überlebt.
  for (let s = 0; s < u(8); s++) {
    if (s % 5 === 4) continue; // gebrochen
    const gy = cy - u(2) - (s >> 3);
    c.set(cx - u(5) + s, gy, rgb(PAL[gloss]));
    c.set(cx - u(5) + s, gy + 1, rgb(PAL[gloss]));
  }
  // Wurfkante unten: 1 px emberBrown (Licht fängt an der aufgeworfenen Kante).
  for (let x = -u(8); x <= u(8); x++) {
    if (rand() < 0.5) c.set(cx + x, cy + u(4), rgb(PAL[R.accent]));
  }
  outlineCell(c, ox, R.contour);
}

/** Fußspuren: vier versetzte Tritt-Pads (je ~12 × 5 cm auf dem 1-m-Quad,
 *  links/rechts abwechselnd) in geschwungener Folge — ein Pad trägt
 *  nightDeep-Rand (Kontur), emberDark-Körper und eine emberBrown-Lippe unten. */
function paintTrails(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x71a1);
  const R = FLACH_DECAL_RAMP.tritte;
  const cx = ox + u(16);
  const cy = u(16);
  for (let i = 0; i < 4; i++) {
    const px = -u(10.5) + i * u(7) + ((rand() * 2) | 0);
    // Versatz links/rechts (Trittfolge) + leichte Schwankung.
    const py = (i % 2 === 0 ? -u(1) : u(1)) + Math.round(Math.sin(i * 0.9) * u(1));
    for (let y = -u(2); y <= u(2); y++) {
      for (let x = -u(3); x <= u(3); x++) {
        const d = (x / u(3)) ** 2 + (y / u(2)) ** 2;
        if (d > 1) continue;
        c.set(cx + px + x, cy + py + y, rgb(d < 0.5 ? PAL[R.body] : PAL[R.contour]));
      }
    }
    band(c, cx + px, cy + py + u(2) + 1, u(1), R.accent); // emberBrown — Wurfkante
  }
}

/** Wasser-Rinne: breiterer, glatter Graben (~8 cm auf dem 0,5-m-Quad):
 *  ink-Graben, emberDark-Lehmkörper, emberShadow-Flanke, kühler fogBlue-
 *  Wassersaum und ein GEBROCHENER mist-Glanzstreifen oben (abfließendes
 *  Wasser glättet den Schlamm) — Silhouette klar breiter/glatter als der
 *  kantige Riss. */
function paintRinne(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x51de);
  const R = FLACH_DECAL_RAMP.rinne;
  const gloss = R.gloss ?? R.accent;
  const cx = ox + u(16);
  const cy = u(16);
  let y = 0;
  for (let x = -u(14); x <= u(14); x++) {
    if (rand() < 0.12) y += rand() < 0.5 ? -1 : 1; // glatt (nur 1-px-Schritte)
    y = Math.max(-u(3), Math.min(u(3), y));
    c.set(cx + x, cy + y - u(1), rgb(PAL[R.accent])); // fogBlue — Wassersaum
    if (rand() < 0.55) c.set(cx + x, cy + y - u(1) - 1, rgb(PAL[gloss])); // Mondglanz (gebrochen)
    const taper = x < -u(12) || x > u(12) ? 0.5 : 1;
    band(c, cx + x, cy + y, Math.max(2, Math.round(u(2) * taper)), R.contour); // ink — Graben
    band(c, cx + x, cy + y + u(2), Math.max(2, Math.round(u(2) * taper)), R.body); // Lehmkörper
    if (rand() < 0.6) band(c, cx + x, cy + y + u(4), u(1), R.bodyAlt); // Schattenflanke
  }
}

/** Moos-Insel: unregelmäßiges Moospolster mit DUNKLEM Rand (Kontur mossNight),
 *  gedecktem Kern (marsh dominant + mossDark-Flecken), spärlichen hellen
 *  Moos-Flecken (marshLight ≤ ~5 %) und einem 1-px hellen Oberkanten-Saum
 *  (Rand statt Fläche) — gedecktes Moosgrün aus der SCHILF_RAMP-Familie, KEIN
 *  Leuchtkern (ZIELBILD: Moosinseln am Boden).
 *  Maßstab: `u(v * scaleRef)` — die Zelle ist 128 px (SPRITE_CELL), die Form
 *  MUSS über u() laufen, sonst füllt die Insel nur 22 % der Zelle und bleibt
 *  auf Spiel-Distanz unter 1 Bild-px (AD-R2-Muss-Fix 1). */
function paintMossBlob(c: SpriteCanvas, ox: number, randSeed: number, scaleRef: number): void {
  const rand = mulberry32(randSeed);
  const R = FLACH_DECAL_RAMP.moss_isle;
  const cx = ox + u(16);
  const cy = u(16);
  const s = (v: number): number => u(v * scaleRef);
  const blobs = [
    { ex: s(-4), ey: s(1), rx: s(10), ry: s(7) },
    { ex: s(5), ey: s(-2), rx: s(7), ry: s(5) },
    { ex: 0, ey: s(2), rx: s(5), ry: s(4) },
  ];
  const rx = s(14);
  const ry = s(9);
  const topY = new Map<number, number>();
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      let inside = false;
      for (const b of blobs) {
        const d = ((x - b.ex) / b.rx) ** 2 + ((y - b.ey) / b.ry) ** 2 - (rand() - 0.5) * 0.4;
        if (d <= 1) inside = true;
      }
      if (!inside) continue;
      // Rand = 1-2 px dunkler (Kontur), Kern GEDECKT moosig (marsh dominant),
      // Löcher zeigen den Boden (Integration statt „grüner Teppich“).
      const edge = !insideEdge(blobs, x, y, rand, u(1.5));
      if (edge) {
        c.set(cx + x, cy + y, rgb(PAL[R.contour]));
        continue;
      }
      const patch = rand();
      if (patch < 0.06) continue; // Loch — Boden scheint durch (Integration)
      c.set(cx + x, cy + y, rgb(patch < 0.26 ? PAL[R.bodyAlt] : PAL[R.body]));
      if (rand() < 0.045) c.set(cx + x, cy + y, rgb(PAL[R.accent])); // marshLight — Flecken
      const prev = topY.get(x);
      if (prev === undefined || y < prev) topY.set(x, y);
    }
  }
  // Heller Oberkanten-Saum (1 px, ~50 % der Spalten): das Polster liest als
  // gewölbtes Objekt, ohne dass die Fläche aufgehellt wird.
  for (const [x, y] of topY) {
    if (rand() < 0.5) c.set(cx + x, cy + y, rgb(PAL[R.accent]));
  }
}

/** True, wenn (x,y) auch nach Erosion um `shrink` Zellpixel noch in einem
 *  Blob liegt (Rand-Erkennung ohne zweite Kantenliste). */
function insideEdge(
  blobs: { ex: number; ey: number; rx: number; ry: number }[],
  x: number,
  y: number,
  rand: () => number,
  shrink: number,
): boolean {
  for (const b of blobs) {
    const d = ((x - b.ex) / (b.rx - shrink)) ** 2 + ((y - b.ey) / (b.ry - shrink)) ** 2 - (rand() - 0.5) * 0.4;
    if (d <= 1) return true;
  }
  return false;
}

/** Moos-Insel (groß, ~1,6 m Quad). */
function paintMossIsle(c: SpriteCanvas, ox: number): void {
  paintMossBlob(c, ox, 0x3ee5, 1);
}

/** Moos-Fleck (klein, ~0,8 m Quad). */
function paintMossFleck(c: SpriteCanvas, ox: number): void {
  paintMossBlob(c, ox, 0x2711, 0.75);
}

/** Freiliegende Wurzel: dicker, weich geschwungener Strang (~6-7 cm auf dem
 *  0,4-m-Quad) mit ink-Kontur oben, emberDark-Körper, emberShadow-Schatten
 *  unten und zwei kurzen, DICKEN Seitenwurzeln (keine Stacheln) — Silhouette
 *  klar von Riss (kantig/dünn) und Rinne (Graben/Wassersaum) getrennt. */
function paintRoot(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0xbeef1);
  const R = FLACH_DECAL_RAMP.root;
  const cx = ox + u(16);
  const cy = u(16);
  let y = 0;
  let side = 0;
  for (let x = -u(13); x <= u(13); x++) {
    if (rand() < 0.18) y += rand() < 0.5 ? -1 : 1; // weich (1-px-Schritte)
    y = Math.max(-u(3), Math.min(u(3), y));
    c.set(cx + x, cy + y - 1, rgb(PAL[R.contour])); // ink — Kontur oben
    band(c, cx + x, cy + y, u(2), R.body); // emberDark — Strang 8 px
    band(c, cx + x, cy + y + u(2), u(1), R.bodyAlt); // emberShadow — Schatten unten
    if (rand() < 0.3) c.set(cx + x, cy + y + u(3), rgb(PAL[R.accent])); // emberBrown — Licht unten
    // Zwei dicke Seitenwurzeln (je ~6 px), keine Stacheln.
    if (side < 2 && rand() < 0.02 && Math.abs(x) > u(6)) {
      side++;
      const dir = rand() < 0.5 ? -1 : 1;
      for (let s = 1; s <= u(2); s++) {
        band(c, cx + x, cy + y + dir * s, u(2), R.body);
        c.set(cx + x + 1, cy + y + dir * s, rgb(PAL[R.body]));
      }
    }
  }
}

// --- Requisiten-Kacheln (K3: Ende der Klötze) --------------------------------

export const PROP_TILE_PX = 64;
export const PROP_LAYERS = 6;
export const TEX_STONE = 0;
export const TEX_MUSHROOM = 1;
export const TEX_BUSH = 2;
export const TEX_WALL = 3;
export const TEX_FENCE = 4;
export const TEX_GRAVE = 5;

/** 64×64-Kachel je Requisiten-Typ (64 px / 2 m = 32 Texel/m, Leitfaden §7.2). */
function paintPropTile(layer: number): Tile {
  const t = new Tile(PROP_TILE_PX);
  const rand = mulberry32(0x9e9e + layer * 0x1000);
  switch (layer) {
    case TEX_STONE: // Moorstein: Blaugrau, Risse, Moosflecken
      t.fill(rgb(PAL[5]));
      speckle(t, rand, 500, [rgb(PAL[4]), rgb(PAL[6])], 3);
      cracks(t, rand, 10, 18, [rgb(PAL[1]), rgb(PAL[3])]);
      speckle(t, rand, 160, [rgb(PAL[30]), rgb(PAL[29])], 3); // Moos
      speckle(t, rand, 120, [rgb(PAL[8])], 2);
      break;
    case TEX_MUSHROOM: // Giftpilz: Hut crimson mit hellen Punkten
      t.fill(rgb(PAL[25]));
      speckle(t, rand, 90, [rgb(PAL[11]), rgb(PAL[10])], 3); // helle Punkte
      speckle(t, rand, 200, [rgb(PAL[24]), rgb(PAL[23])], 2);
      break;
    case TEX_BUSH: // Busch: dunkles Laubgefilz
      t.fill(rgb(PAL[29]));
      speckle(t, rand, 700, [rgb(PAL[28]), rgb(PAL[30])], 3);
      speckle(t, rand, 200, [rgb(PAL[31])], 2);
      break;
    case TEX_WALL: { // Mauerwerk: Reihen versetzt
      t.fill(rgb(PAL[7]));
      const row = 16;
      for (let y = 0; y < 64; y++) {
        if (y % row === row - 1) for (let x = 0; x < 64; x++) t.set(x, y, rgb(PAL[3]));
      }
      for (let ry = 0; ry < 4; ry++) {
        const off = ry % 2 === 0 ? 0 : 16;
        for (let x = 0; x < 64; x += 32) {
          const bx = (x + off) % 64;
          for (let dy = 0; dy < row - 1; dy++) t.set(bx, ry * row + dy, rgb(PAL[3]));
        }
      }
      speckle(t, rand, 260, [rgb(PAL[5]), rgb(PAL[6])], 3);
      speckle(t, rand, 90, [rgb(PAL[29])], 2);
      break;
    }
    case TEX_FENCE: // Holzzaun: vertikale Planken
      t.fill(rgb(PAL[16]));
      for (let x = 0; x < 64; x += 8) {
        for (let y = 0; y < 64; y++) t.set(x, y, rgb(PAL[14]));
      }
      speckle(t, rand, 260, [rgb(PAL[15]), rgb(PAL[14])], 2);
      speckle(t, rand, 90, [rgb(PAL[17])], 1);
      break;
    default: // Grabstein: heller Stein, Risse, Moosfuß
      t.fill(rgb(PAL[9]));
      speckle(t, rand, 300, [rgb(PAL[8]), rgb(PAL[10])], 2);
      cracks(t, rand, 7, 20, [rgb(PAL[4]), rgb(PAL[3])]);
      speckle(t, rand, 80, [rgb(PAL[29])], 2);
      break;
  }
  return t;
}

/** Alle Requisiten-Kacheln als RGBA-Buffer. */
export function makePropTiles(): Uint8Array {
  const out = new Uint8Array(PROP_LAYERS * PROP_TILE_PX * PROP_TILE_PX * 4);
  for (let l = 0; l < PROP_LAYERS; l++) {
    out.set(paintPropTile(l).data, l * PROP_TILE_PX * PROP_TILE_PX * 4);
  }
  return out;
}

/**
 * Prozedurale Pixel-Texturen für den v2-Worldgen-Preview (K1 Boden, Leitfaden §7.1).
 *
 * Alles wird zur Laufzeit deterministisch erzeugt (kein Asset-Download, keine
 * neue Abhängigkeit): kachelbare Untergrund-Kacheln (128 px = 1 m → 128 Texel/m,
 * Dom 21:45Z) in einem TEXTURE_2D_ARRAY plus kleine Detail-Sprites im Atlas.
 * Jede Farb-Pixel-Wahl ist exakt eine Palette-Farbe (Regel aus src/palette.ts).
 */

import { PAL } from "../../palette";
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

// --- Türkis-Palette des detail_mushlight (Lane m11-worldgen-mushlight-tint) ---
// ZIELBILD: hell türkis SELBSTLEUCHTENDE Hüte — der Legacy-Giftpilz (crimson-Hut,
// GELBES Glow-Halo lanternWhite/glow/lantern, Hue 42–47°, Vorher-Probe
// ~/games/.evidence/m11-mushlight-tint/mushlight-before.json: Halo-Region 65.4 %
// gelb, türkis 0 %) hatte den falschen Akzentfarbton. Die Familie ist die gemergte
// tuerkis-korridor-Palette (Hue 165–200°): Leuchtstufe = WISP_TINT_ON bzw.
// PROP_PILZ_EMISSIVE (src/render3d/lights.ts, props.ts), Hut = PROP_ZIEL_PILZ_HUT.
// Fix-Ort: NUR dieses Sprite (detail-set.ts enthält nur das Platzierungs-Rezept).
// Licht-Ausnahme der Palette-Regel wie WISP-/PROP-Pilz-Emissive (keine PAL-Farbe
// in diesem Hue-Fenster). Alle 6 Töne liegen im gepinnten Hue-Fenster 165–200°.
export const MUSHLIGHT_KERN = 0xc8fffa; // heißester Kern — near-white teal, Hue 174.5°
export const MUSHLIGHT_LEUCHT = 0x59ffe6; // Leuchtstufe = WISP_TINT_ON/PROP_PILZ_EMISSIVE, Hue 170.8°
export const MUSHLIGHT_HALO = 0x2fbfae; // Halo-Rand — dunkler Teal, Hue 173°
export const MUSHLIGHT_HUT = 0x62d6cc; // Hut = PROP_ZIEL_PILZ_HUT, Hue 174.8°
export const MUSHLIGHT_HUT_DUNKEL = 0x1a5f57; // Hutunterseite, Hue 173°
export const MUSHLIGHT_HUT_PUNKT = 0xaee8de; // helle Hut-Punkte, Hue 169.6°

/** Pilzlicht: Leuchtpilz mit türkis selbstleuchtendem Hut UND türkis Glüh-Halo
 *  (art-director R2: ohne Halo nur ein Punkt — 3-Stufen-Halo liest es als
 *  Lichtquelle; Lane m11-worldgen-mushlight-tint: Akzentfarbe von Legacy-Gelb
 *  auf die türkis wispTint-Familie umgestellt). */
function paintMushlight(c: SpriteCanvas, ox: number): void {
  const cx = ox + u(16);
  const tipX = cx;
  const tipY = u(19);
  // Glüh-Halo: 3 Stufen türkis (Kern/Leucht/Halo), radius 5 px, alpha 255
  // (Alpha-Test-Sprite: weiche Verläufe < 0.5 würden verworfen).
  // Rebase-Auflösung: Lane-Intent (u()-Skalierung für SPRITE_CELL 128, K3) +
  // main-Intent (türkis MUSHLIGHT-Farben der Lane m11-worldgen-mushlight-tint).
  for (let y = -u(5); y <= u(5); y++) {
    for (let x = -u(5); x <= u(5); x++) {
      const d = Math.sqrt(x * x + y * y) / u(5);
      if (d > 1) continue;
      const col = d < 0.3 ? MUSHLIGHT_KERN : d < 0.6 ? MUSHLIGHT_LEUCHT : MUSHLIGHT_HALO;
      c.set(tipX + x, tipY + y, rgb(col));
    }
  }
  // Stiel: bone, 2 px breit (ragt unten aus dem Halo heraus) — unverändert
  // (Hue ~170°/~196°, kein Gelb-Anteil).
  for (let s = 0; s < u(7); s++) {
    c.set(cx - U, u(31) - s, rgb(PAL[10])); // bone
    c.set(cx, u(31) - s, rgb(PAL[9])); // paleMist — Lichtkante
  }
  // Hut: türkis-Halbkugel (ZIELBILD) mit hellen Punkten
  for (let y = -u(4); y <= u(1); y++) {
    for (let x = -u(6); x <= u(6); x++) {
      const d = (x / u(6.5)) ** 2 + (y / u(4.5)) ** 2;
      if (d > 1 || y > u(1)) continue;
      c.set(cx + x, u(25) + y, rgb(MUSHLIGHT_HUT)); // türkis selbstleuchtend
      if (y === u(1)) c.set(cx + x, u(25) + y, rgb(MUSHLIGHT_HUT_DUNKEL)); // Hutunterseite
      if (d < 0.5 && (x + y) % 3 === 0) c.set(cx + x, u(25) + y, rgb(MUSHLIGHT_HUT_PUNKT)); // Punkte
    }
  }
  // Glüh-Kern oben: türkis (Licht-Ausnahme der Palette-Regel, wie WISP/PROP-Pilz)
  c.set(cx, u(20), rgb(MUSHLIGHT_LEUCHT));
  c.set(cx - U, u(19), rgb(MUSHLIGHT_KERN));
  c.set(cx, u(19), rgb(MUSHLIGHT_KERN));
  c.set(cx + U, u(19), rgb(MUSHLIGHT_LEUCHT));
  c.set(cx, u(18), rgb(MUSHLIGHT_KERN));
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

/** Torfriss: dünne, verzweigte Dunkellinie (ausgetrockneter Torf). Farbe
 *  emberShadow (warm-dunkel, lieft unter den Moor-Tints), vereinzelt ink für
 *  Tiefe. Random-Walk mit festem Seed → deterministisch, Kachelunkritisch
 *  (eigenes Quad, 2-px-Rand im Cell). */
function paintCrack(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0xc7ac);
  const cx = ox + u(16);
  const cy = u(16);
  let y = 0;
  // K3 (m11-worldgen-groundtex-kontrast-pool): Riss-Kontrast ×2 — Kern 2-3 px
  // (ink-Tiefenkern + emberShadow-Flanke, vorher 1 px emberShadow), heller
  // Kantensaum 1 px (emberDark — Licht fängt an der Bruchkante). Formen/
  // Verzweigung unverändert.
  for (let x = -u(13); x <= u(13); x++) {
    y += rand() < 0.35 ? (rand() < 0.5 ? -1 : 1) : 0;
    y = Math.max(-u(4), Math.min(u(4), y));
    c.set(cx + x, cy + y, rgb(PAL[0])); // ink — Tiefenkern
    c.set(cx + x, cy + y + 1, rgb(PAL[14])); // emberShadow — Kernflanke (2 px)
    if (rand() < 0.5) c.set(cx + x, cy + y - 1, rgb(PAL[14])); // 3. Kern-px
    if (rand() < 0.5) c.set(cx + x, cy + y + 2, rgb(PAL[15])); // Kantensaum hell
    if (rand() < 0.35) c.set(cx + x, cy + y - 2, rgb(PAL[15])); // Saum oben
    // kurze Verzweigung
    if (rand() < 0.06) {
      const dir = rand() < 0.5 ? -1 : 1;
      const len = u(2) + ((rand() * u(3)) | 0);
      for (let s = 1; s <= len; s++) {
        c.set(cx + x + s, cy + y + dir * s, rgb(PAL[0]));
        c.set(cx + x + s, cy + y + dir * s + Math.sign(dir), rgb(PAL[14]));
        if (s === len) c.set(cx + x + s, cy + y + dir * s, rgb(PAL[0]));
      }
    }
  }
}

/** Nasse Pfütze: unregelmäßiger, SCHLAMMIGER Nass-Fleck — warm-dunkel
 *  (emberShadow/nightMid-Mischung, nicht blau-schwarz), glatte Fläche liest
 *  sonst als Loch (Vorher-Shot k2-cam0). Kühler Mondglanz-Streich nahe der
 *  oberen Kante + emberDark-Wurfkante unten. KEIN Glow-Halo. */
function paintPuddle(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x9fdd);
  const cx = ox + u(16);
  const cy = u(16);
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
      // Schlammton: warm-dunkel gemischt mit kühlem nightMid (nass).
      const wet = rand();
      c.set(cx + x, cy + y, rgb(wet < 0.4 ? PAL[14] : wet < 0.8 ? PAL[3] : PAL[2])); // emberShadow/nightMid/night
    }
  }
  // Mondglanz: kurzer diagonaler Streich in der oberen Hälfte (kühl, hell).
  for (let s = 0; s < u(5); s++) {
    c.set(cx - u(4) + s, cy - u(2) - (s >> 1), rgb(s < u(2) ? PAL[12] : PAL[9])); // candleWhite/paleMist
  }
  c.set(cx + u(2), cy - u(1), rgb(PAL[9])); // zweiter Reflex
  // Wurfkante unten: 1 px emberDark (Licht fängt an der Kante).
  for (let x = -u(8); x <= u(8); x++) {
    if (rand() < 0.4) c.set(cx + x, cy + u(4), rgb(PAL[15]));
  }
}

/** Fußspuren: 4 kleine Tritt-Ovale in leicht geschwungener Folge (14 mit
 *  ink-Kern), Abstand ~4 px — liest sich als Pfad im Schlamm. */
function paintTrails(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x71a1);
  const cx = ox + u(16);
  const cy = u(16);
  for (let i = 0; i < 4; i++) {
    const px = -u(10) + i * u(6) + ((rand() * 2) | 0);
    const py = Math.round(Math.sin(i * 0.9) * u(2));
    for (let y = -u(1); y <= u(1); y++) {
      for (let x = -u(2); x <= u(2); x++) {
        const d = (x / u(2)) ** 2 + (y / u(1)) ** 2;
        if (d > 1) continue;
        c.set(cx + px + x, cy + py + y, rgb(d < 0.4 ? PAL[0] : PAL[14])); // ink-Kern / emberShadow
      }
    }
    c.set(cx + px, cy + py + u(1) + 1, rgb(PAL[15])); // emberDark — Wurfkante
  }
}

/** Wasser-Rinne: geschwungene Lehmfahne — breiterer dunkler Streich mit
 *  warmem emberDark-Rand unten (abfließendes Wasser glättet den Schlamm). */
function paintRinne(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0x51de);
  const cx = ox + u(16);
  const cy = u(16);
  let y = 0;
  // K3 (m11-worldgen-groundtex-kontrast-pool): Rinnen-Kontrast ×2 — Tiefenkern
  // ink (vorher nur 12 %-Punkte), Kern 2-3 px, emberDark-Saum beidseitig.
  for (let x = -u(13); x <= u(13); x++) {
    y += rand() < 0.3 ? (rand() < 0.5 ? -1 : 1) : 0;
    y = Math.max(-u(3), Math.min(u(3), y));
    c.set(cx + x, cy + y, rgb(PAL[0])); // ink — Tiefenkern
    c.set(cx + x, cy + y + 1, rgb(PAL[14])); // emberShadow — Kernflanke
    if (rand() < 0.5) c.set(cx + x, cy + y - 1, rgb(PAL[14])); // 3. Kern-px
    c.set(cx + x, cy + y + 2, rgb(PAL[15])); // emberDark — Saum unten
    if (rand() < 0.4) c.set(cx + x, cy + y - 2, rgb(PAL[15])); // Saum oben
  }
}

/** Moos-Insel: unregelmäßiges Moospolster mit DUNKLEM Rand (mossNight),
 *  gedecktem Kern (mossDark + marsh-Patches) und spärlichen hellen
 *  Moos-Flecken (marshLight ≤ ~5 %) — gedecktes Moosgrün aus der
 *  SCHILF_RAMP-Familie, KEIN Leuchtkern (ZIELBILD: Moos_inseln am Boden). */
function paintMossBlob(c: SpriteCanvas, ox: number, randSeed: number, scaleRef: number): void {
  const rand = mulberry32(randSeed);
  const cx = ox + u(16);
  const cy = u(16);
  const s = (v: number): number => Math.round(v * scaleRef);
  const blobs = [
    { ex: s(-4), ey: s(1), rx: s(10), ry: s(7) },
    { ex: s(5), ey: s(-2), rx: s(7), ry: s(5) },
    { ex: 0, ey: s(2), rx: s(5), ry: s(4) },
  ];
  const rx = s(14);
  const ry = s(9);
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      let inside = false;
      for (const b of blobs) {
        const d = ((x - b.ex) / b.rx) ** 2 + ((y - b.ey) / b.ry) ** 2 - (rand() - 0.5) * 0.4;
        if (d <= 1) inside = true;
      }
      if (!inside) continue;
      // Rand = 1-2 px dunkler (mossNight), Kern GEDDECKT moosig-HELLER als der
      // Torf (marsh-dominant, ZIELBILD: Moos-Inseln heben sich grün ab),
      // Löcher zeigen den Boden (Integration statt „grüner Teppich“).
      const edge = !insideEdge(blobs, x, y, rand, 1);
      if (edge) {
        c.set(cx + x, cy + y, rgb(PAL[28])); // mossNight — dunkler Rand
        continue;
      }
      const patch = rand();
      if (patch < 0.08) continue; // Loch — Boden scheint durch (Integration)
      c.set(cx + x, cy + y, rgb(patch < 0.3 ? PAL[29] : PAL[30])); // mossDark / marsh
      if (rand() < 0.05) c.set(cx + x, cy + y, rgb(PAL[31])); // marshLight — Flecken
    }
  }
}

/** True, wenn (x,y) auch nach Erosion um `shrink` Zelldurchmesser noch in
 *  einem Blob liegt (Rand-Erkennung ohne zweite Kantenliste). */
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

/** Moos-Insel (groß, ~2,2 m). */
function paintMossIsle(c: SpriteCanvas, ox: number): void {
  paintMossBlob(c, ox, 0x3ee5, 1);
}

/** Moos-Fleck (klein, ~0,8 m). */
function paintMossFleck(c: SpriteCanvas, ox: number): void {
  paintMossBlob(c, ox, 0x2711, 0.42);
}

/** Freiliegende Wurzel: geschwungene dunkle Linie (emberDark) mit
 *  emberShadow-Schatten unten, 2 kurzen Seitenwurzeln und spärlichen
 *  emberBrown-Lichtkanten (kein Glow). */
function paintRoot(c: SpriteCanvas, ox: number): void {
  const rand = mulberry32(0xbeef1);
  const cx = ox + u(16);
  const cy = u(16);
  let y = 0;
  for (let x = -u(12); x <= u(12); x++) {
    y += rand() < 0.3 ? (rand() < 0.5 ? -1 : 1) : 0;
    y = Math.max(-u(3), Math.min(u(3), y));
    c.set(cx + x, cy + y, rgb(PAL[15])); // emberDark — Wurzelkörper
    c.set(cx + x, cy + y + 1, rgb(PAL[14])); // emberShadow — Schatten unten
    if (rand() < 0.15) c.set(cx + x, cy + y, rgb(PAL[16])); // emberBrown — Lichtkante
    // Seitenwurzel
    if (rand() < 0.05) {
      const dir = rand() < 0.5 ? -1 : 1;
      for (let s = 1; s <= u(3); s++) c.set(cx + x, cy + y + dir * s, rgb(PAL[15]));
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

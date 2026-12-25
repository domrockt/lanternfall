/**
 * Weltfeld für den HD-2D-Proto (Lane m11-proto-sight, K1).
 *
 * Boden/Wasser/Stimmung aus m11-world-ground-mood übernommen: dasselbe
 * Weltgen-Feld (generateChunks, 3×3 Chunks = 96×96 m, Seed 1234) mit
 * Splat-Texturierung (6 Untergrund-Kacheln, 128 Texel/m, Gewichte im Vertex,
 * Leitfaden §7.1), animierten Pixel-Wellen mit Schaumkante und
 * Nebelschwaden/Distanznebel im Material (§6.2) — Shader 1:1 aus
 * src/worldgen/preview/preview.ts übernommen und auf three.js portiert.
 * Farben werden im Shader nach linear konvertiert (Post macht 1/2.2 zurück).
 *
 * Höhe ist Kulisse (§7.1): Kamera/Billboards/Requisiten sampling
 * heightNearest() aus demselben Höhenraster.
 *
 * Robustheit (Lane m11-render3d-worldfield-nan-halt, K2): nicht-finite
 * Weltkoordinaten (NaN, ±Infinity) werden an der Eintrittsstelle von
 * heightNearest/cellAt/chunkAt auf die FELDMITTE abgebildet — gültige
 * Koordinaten bleiben bitgleich, es gibt keinen globalen Clamp. Vorher warf
 * `chunkAt` bei NaN (`field[NaN] → undefined.cx`) und riss den Frame-Loop mit
 * (BillboardLayer.update → heightNearest). Beleg: docs/lanes/
 * m11-render3d-worldfield-nan-halt.md.
 */
import * as THREE from "three";
import { C, PAL } from "../palette";
import { WORLD_SIZE } from "../config";
// Lane m11-render3d-kartenrand-kulisse (K3): die Render-Welt deckt EXAKT die
// Sim-Fläche ab — Umrechnung nur über die SSOT src/sim/units.ts (32 px/m) und
// die Sim-Grenze aus systems-movement (WORLD_MARGIN_PX), keine lokalen Kopien.
import { PX_PER_METER } from "../sim/units";
import { WORLD_MARGIN_PX } from "../sim/systems-movement";
import { fbm } from "../worldgen/noise";
import {
  CELL_CLIFF,
  CELL_ROCK,
  CELL_WALKABLE,
  CELL_WATER,
  CHUNK_SIZE,
  GRID,
  generateChunks,
  type ChunkTerrain,
} from "../worldgen/terrain";
import {
  GROUND_LAYERS,
} from "../worldgen/preview/textures";
// Lane m11-worldgen-matschpfad (Grafik-Todo 1.2): reines Pfadband-Modul —
// deterministisch je Seed, 1:1 hier konsumiert (Splat + aPath-Attribut).
import { pathWeight } from "../worldgen/worldfield";
// Lane m11-look-lichtung-komposition (K3): Relief-Senke + Matsch-Splat aus dem
// Kompositions-Feld (Lichtungen/Pfade, SSOT worldgen/clearing.ts).
import { getComposition, type CompositionField } from "../worldgen/clearing";
// Lane m11-worldgen-fels-tex-generator (Merge e22f1327): Fels-Kachel-Datenbasis —
// der Wiring-Job (diese Lane) konsumiert die Exporte über assets/world/rock-set.ts.
import {
  ROCK_SET,
  ROCK_WALL_BANDS,
} from "../../assets/world/rock-set";
// Lane m11-render3d-worldfield-water-anim (K2): atmende Schaum-Kante — Konstanten
// aus water.ts IMPORTIERT (kein Drift-gefährdetes Duplikat), 1:1 in WATER_FRAG
// injiziert (foamDyn = foamBase * (FOAM_BREATH_BASE + FOAM_BREATH*wave)).
import { FOAM_BREATH, FOAM_BREATH_BASE } from "./water";
import {
  makeGroundDetailUniforms,
  makeTabletGroundUniforms,
  makeTabletGroundMaterial,
  makeGroundMaterial,
  loadGroundScanTextures,
  type GroundDetailUniforms,
  type TabletGroundUniforms,
} from "./groundMaterial";

const SEED = 1234;
// Lane m11-render3d-kartenrand-kulisse (K1/K3): Vorher deckte das Renderfeld nur
// 96 m (3×3 Chunks) der 128-m-Sim-Fläche ab (WORLD_SIZE 4096 px / 32 px/m) —
// der Sim-Held lief bis 127,69 m und stand optisch im Leeraum hinter der
// Feldkante. Jetzt: Feld = exakt die Sim-Fläche (4×4 Chunks = 128 m).
export const SIM_SIZE_M = WORLD_SIZE / PX_PER_METER; // 128 — Sim-Karte in Metern
export const FIELD_CHUNKS = SIM_SIZE_M / CHUNK_SIZE; // 4
export const FIELD_M = FIELD_CHUNKS * CHUNK_SIZE; // 128 m = SIM_SIZE_M
const HEIGHT_ENC = 4.6; // Höhe = r*4.6 − 2 (wie Preview)

const field: ChunkTerrain[] = generateChunks(0, 0, FIELD_CHUNKS, FIELD_CHUNKS, SEED);

/**
 * Komposition (Lane m11-look-lichtung-komposition): Lichtungen + Pfadnetz +
 * Relief + Rahmen. Anker = Feldmitte — DIESELBE Eingabe wie der worldgen-
 * Platzierungs-Pfad (props.ts Default `spawnX/Y = Feldmitte`), damit Matsch-
 * Fläche, Relief und Vegetationsrahmen exakt auf denselben Lichtungen sitzen
 * (ein Memo, ein Feld). Der Spieler spawnt per findWalkableAnchor() wenige
 * Meter davon — er steht damit in der Start-Lichtung.
 */
const COMPOSITION: CompositionField = getComposition({
  seed: SEED,
  fieldM: FIELD_M,
  anchor: { x: FIELD_M / 2, z: FIELD_M / 2 },
});

/**
 * Relief an Weltposition — 1-m-Raster-Cache (K4, m11-look-lichtung-komposition).
 * `heightNearest` läuft im Frame-Pfad mehrfach je Gegner/Pickup (bis 5×: Höhe +
 * 4 Hang-Nachbarn); der analytische Pfad (Lichtungs-/Segment-Schleife mit fbm)
 * kostete gemessen +2,8 ms JS je Frame (Perf-Probe hero-gameentry 1,35 → 4,58).
 * Der Cache füllt sich träge (NaN = noch nicht berechnet) und liefert exakt den
 * Wert, den `COMPOSITION.relief` an derselben, auf 1 m gerundeten Stelle hat —
 * dieselbe Rasterung, die `heightNearest` für die Höhe ohnehin benutzt.
 */
const RELIEF_N = FIELD_M + 1;
const RELIEF_CACHE = new Float32Array(RELIEF_N * RELIEF_N).fill(Number.NaN);
function reliefAt(wx: number, wz: number): number {
  const x = Math.min(RELIEF_N - 1, Math.max(0, Math.round(wx)));
  const z = Math.min(RELIEF_N - 1, Math.max(0, Math.round(wz)));
  const i = z * RELIEF_N + x;
  let v = RELIEF_CACHE[i];
  if (Number.isNaN(v)) {
    // Merge-Fix (m11-render3d-gras-optik-tonwert): den GERUNDETEN Cache-Wert
    // zurueckgeben, nicht das Double aus COMPOSITION.relief. Bisher lieferte
    // der ERSTE Aufruf je Rasterzelle das ungerundete Double (Float64), jeder
    // weitere den Float32-Cache-Wert — 1 ulp Unterschied (~7e-9 m). Zwei
    // identische Gras-Bauten im selben Prozess wichen dadurch in einzelnen
    // y-Translationswerten ab (Determinismus-Test der Gras-Lane rot).
    RELIEF_CACHE[i] = COMPOSITION.relief(x, z);
    v = RELIEF_CACHE[i];
  }
  return v;
}

/**
 * Lane m11-render3d-lichtung-kern-wear (AD-Hebel 1): Der Lichtungskern las als
 * gemalte orange Platte — 100 % Schlamm-Splat (PAL 14 emberShadow) im flachen
 * Relief-Kern, zusätzlich vom Laternen-Licht warm gezogen. Vier Wear-Stufen
 * ersetzen dort den reinen Matsch: entsättigt Richtung Bodenton (Silt/Stein/
 * Wurzeln), mit hash-basiertem Zwei-Skalen-Noise gebrochen und über eine
 * Gewichts-Summe < 1 abgedunkelt (Splat-Summe skaliert die Albedo direkt, der
 * TERRAIN_FRAG normalisiert nicht). `clearingW` ist der REINE Lichtungsanteil
 * (aClearCore, ohne Pfad) — Pfad-/Außenboden bleibt bitgleich. Gewichte je
 * Stufe: [Silt, Schlamm, Moos, Gras, Stein, Wurzeln]; die Summe IST der
 * Abdunkel-Faktor (0,46–0,72).
 */
export const CLEARING_WEAR: ReadonlyArray<ReadonlyArray<number>> = [
  [0.1288, 0.276, 0.0, 0.0, 0.0184, 0.0368], // nass-dunkel (Tritt), Summe 0,46
  [0.168, 0.28, 0.0, 0.0, 0.0672, 0.0448], // grau abgetreten, Summe 0,56
  [0.1584, 0.3036, 0.0, 0.0, 0.066, 0.132], // Wurzel-/Kieselflecken, Summe 0,66
  [0.2304, 0.3744, 0.0, 0.0, 0.0432, 0.072], // heller Tritt-Rand, Summe 0,72
];

/**
 * K1 (m11-render3d-lichtung-kern-wear): Der sichtbare Spiel-Kameraboden liegt
 * komplett im Moor-Nahband (moorW = 1 bis MOOR_NEAR_M = 36 m) — dort ERSETZT
 * `moorToned` die Splat-Albedo (lumaOut = lumaTgt, Chroma = Torf-Ziel). Der
 * Splat-Zweig allein ist im Spielbild also unsichtbar (belegt: Vorher/Nachher
 * pixelgleich). Deshalb tragen dieselben vier Wear-Stufen im Fragment den
 * Nahband-Kern: Luma-Gain je Stufe (Mittel 0,6425 → Kern im Bodenband) und
 * 48 % Entsättigung der fertig belichteten Bodenfarbe. Nur `vClearCore > 0`, mit
 * moorW gefadet (fern übernimmt der Splat-Zweig — keine Doppel-Abdunkelung).
 */
export const CLEARING_WEAR_GAIN = [0.47, 0.6, 0.7, 0.8] as const;
export const CLEARING_DESAT = 0.48;
/** Shader-Noise des sichtbaren Nahband-Wear (Weltfrequenz 1/m, Salt, Mix) —
 *  eine Quelle für GLSL-Injektion und Test-Pin. Der CPU-Splat-Zweig nutzt
 *  bewusst floorNoise(3,6 m/1,15 m) (andere Domäne/Auflösung). */
export const CLEARING_WEAR_SHADER = { f1: 0.28, f2: 0.87, salt: 13.7, mix: 0.62 } as const;

/** Splat-Gewichte je Vertex (1:1 aus preview.ts): [Silt, Schlamm, Moos, Gras, Stein, Wurzeln]. *  pathW (Lane m11-worldgen-matschpfad): Pfad-Gewicht [0..1] des Matschpfads —
 *  im Korridor dominiert Schlamm, Gras/Wurzeln weichen aus (außerhalb bitgleich). */
export function splatWeights(h: number, cls: number, wx: number, wy: number, pathW = 0, clearingW = 0): number[] {
  if (cls === CELL_WATER) return [1, 0, 0, 0, 0, 0];
  if (cls === CELL_CLIFF || cls === CELL_ROCK) return [0, 0, 0, 0, 1, 0];
  const mistPatch = fbm(wx * 0.055, wy * 0.055, SEED ^ 0x5eed1, 3);
  const fine = fbm(wx * 0.13, wy * 0.13, SEED ^ 0x77aa, 2);
  let mud = 1 - smoothstep(0.04, 0.16, h);
  const puddle = smoothstep(0.66, 0.78, mistPatch) * (1 - smoothstep(0.22, 0.4, h)) * 0.9;
  mud = Math.max(mud, puddle);
  // Lane m11-worldgen-matschpfad: Matschpfad (Grafik-Todo 1.2) — deterministisch
  // je Seed (reines Modul src/worldgen/worldfield.ts). Im Korridor dominiert
  // Schlamm (Splat-Kachel 1); Gras/Wurzeln weichen aus. Nur LOKAL: außerhalb
  // des Pfad-Gewichts bleibt der abgenommene Boden-Grundstand bitgleich
  // (Torf-Gate boden-licht-zielbild unangetastet).
  // K3 (m11-look-lichtung-komposition): Lichtungs-/Pfadfläche ist getretene
  // Matschfläche (Lookdev matAt: clearing() < 0 → mud). Gras/Wurzeln weichen.
  const trampled = Math.max(pathW, clearingW);
  const grass = smoothstep(0.5, 0.72, fine + (h - 0.18) * 0.6) * (1 - mud) * (1 - trampled);
  const roots = smoothstep(0.62, 0.8, mistPatch) * clamp01((0.28 - h) / 0.22) * (1 - mud) * (1 - trampled);
  mud = Math.max(mud, trampled);
  const moss = Math.max(0, 1 - mud - grass - roots);
  // Grundstand ist normalisiert (Summe 1) → außerhalb der Lichtung bitgleich.
  const base = [0, mud, moss, grass, 0, roots];
  if (clearingW <= 0.001) {
    const sum = base.reduce((a, b) => a + b, 0) || 1;
    return base.map((x) => x / sum);
  }
  // K1 (m11-render3d-lichtung-kern-wear): Wear-Flecken im Lichtungskern.
  // Zwei hash-basierte Noise-Skalen (3,6 m Flecken + 1,15 m Tritt-Korn),
  // quantisiert auf 4 Stufen → >= 3 unterscheidbare Luma-/Ton-Stufen.
  const wearN = floorNoise(wx, wy, 3.6, 0x7c1e) * 0.62 + floorNoise(wx, wy, 1.15, 0x2a97) * 0.38;
  const level = Math.min(CLEARING_WEAR.length - 1, Math.floor(clamp01(wearN) * CLEARING_WEAR.length));
  const wear = CLEARING_WEAR[level];
  const k = clamp01(clearingW);
  // k blendet Grundstand → Wear; die kleinere Summe der Wear-Gewichte dunkelt
  // die Albedo ab (TERRAIN_FRAG normalisiert nicht) — kein zusaetzlicher Pass,
  // kein Draw-Call, keine Kollisions-/Gameplay-Aenderung.
  return base.map((x, i) => x * (1 - k) + wear[i] * k);
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Lokaler 32-Bit-Hash → [0, 1) (deterministische Streuung, wie Preview). */
export function hashR(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Lane m11-render3d-worldfield-nan-halt (K2): nicht-finite Weltkoordinate →
 *  definierter Ersatz = Feldmitte. Gültige Koordinaten werden NICHT verändert
 *  (kein globaler Clamp → kein Terrain-Drift). Warum Feldmitte: für NaN gibt es
 *  keine „nächste" Position; die Mitte ist ein garantiert existierender Punkt
 *  im Feld, also liefert der Aufruf eine echte Rasterhöhe statt eines
 *  Sonderwerts — Kamera/Billboards springen dadurch nicht aus dem Feld.
 *  (Allein `Math.min/max` reicht NICHT: `Math.min(3, NaN)` ist NaN, der Index
 *  wird `field[NaN]` → `undefined.cx` → TypeError und der Frame-Loop stirbt.) */
const FIELD_MID_M = FIELD_M / 2;
function finiteAxis(v: number): number {
  return Number.isFinite(v) ? v : FIELD_MID_M;
}

function chunkAt(wx: number, wz: number): ChunkTerrain {
  const x = finiteAxis(wx);
  const z = finiteAxis(wz);
  const cx = Math.min(FIELD_CHUNKS - 1, Math.max(0, Math.floor(x / CHUNK_SIZE)));
  const cy = Math.min(FIELD_CHUNKS - 1, Math.max(0, Math.floor(z / CHUNK_SIZE)));
  return field[cy * FIELD_CHUNKS + cx];
}

/** Lane m11-render3d-bodenhoehe-heightnearest (K2): die opake Wasser-Plane
 *  (Wasser-Mesh im Konstruktor) ist die SICHTBARE Oberfläche an Wasser — der
 *  Seegrund darunter ist verdeckt. heightNearest bindet deshalb an die
 *  gerenderte Oberfläche: unter der Wasserlinie wird die Wasserlinie geliefert
 *  (K1-Beleg: einzige systematische Divergenz feldweit, bis 1.52 m; Verteilung
 *  in docs/lanes/m11-render3d-bodenhoehe-heightnearest.md). Konsumenten-Audit:
 *  Wisps/Glühwürmchen (details.ts max(0.02,·)) und Schilf (−0.06, Konstante)
 *  werden bitgleich (no-op), Hero/Props/Kamera an Ufer-Senken stehen ≤ 2 cm
 *  höher — AUF der sichtbaren Fläche statt darunter (gleiche Bug-Klasse). */
export const WATER_PLANE_Y = 0.02;

/** v3 Boden A3/C1: feines Mikrorelief (Klumpen 3-6 cm, 0.4-1.6 m Welle) —
 *  verschiebt das feine Gelaendegitter um den Helden und die Standhoehe von
 *  Figuren/Requisiten (heightNearest). In Tests/Node standardmaessig AUS
 *  (alte exakte Rasterhoehen bleiben gepinnt); main.ts schaltet es fuer die
 *  hohe Stufe ein, Tablet bleibt ohne Feingitter. */
let groundReliefEnabled = false;
export function setGroundReliefEnabled(on: boolean): void {
  groundReliefEnabled = on;
}
export function isGroundReliefEnabled(): boolean {
  return groundReliefEnabled;
}

export function microReliefRaw(wx: number, wz: number): number {
  const x = finiteAxis(wx);
  const z = finiteAxis(wz);
  const c1 = Math.sin(x * 2.1 + Math.sin(z * 1.3) * 1.7) * Math.sin(z * 2.4 + x * 0.7);
  const c2 = Math.sin(x * 5.3 + z * 3.1 + 0.8) * 0.55 + Math.sin(z * 6.7 - x * 4.3) * 0.35;
  const c3 = Math.sin(x * 13.1 + z * 11.7) * 0.18;
  const v = (0.5 + 0.5 * c1) * 0.038 + c2 * 0.014 + c3 * 0.006;
  return v < -0.015 ? -0.015 : v > 0.065 ? 0.065 : v;
}

/**
 * Spur KARTE: Hoehen-Override fuer feste Orte (Friedhof). Ist er gesetzt,
 * liefern heightNearest/alle Renderer die Ort-Hoehe statt der prozeduralen
 * 128-m-Welt; null stellt das Bestandsverhalten wieder her.
 */
let heightOverride: ((wx: number, wz: number) => number) | null = null;
export function setHeightOverride(fn: ((wx: number, wz: number) => number) | null): void {
  heightOverride = fn;
}

/** Nächste Rasterhöhe (1 m) an Weltposition — Kulisse für Kamera/Props/Billboards.
 *  Nicht-finite x/z (NaN, ±Infinity) werden auf die Feldmitte abgebildet
 *  (finiteAxis) und liefern eine endliche Höhe — der Frame-Pfad (Billboards,
 *  Kamera) darf an einer kaputten Koordinate nicht sterben (K2). */
export function heightNearest(wx: number, wz: number): number {
  if (heightOverride) {
    const h = heightOverride(wx, wz);
    return Number.isFinite(h) ? h : 0;
  }
  const x = finiteAxis(wx);
  const z = finiteAxis(wz);
  const c = chunkAt(x, z);
  const gx = Math.min(GRID - 1, Math.max(0, Math.round(x) - c.cx * CHUNK_SIZE));
  const gy = Math.min(GRID - 1, Math.max(0, Math.round(z) - c.cy * CHUNK_SIZE));
  // K3 (m11-look-lichtung-komposition): Lichtung/Pfad liegt 0,15–0,18 m tiefer —
  // dieselbe Senke wie im Mesh (Relief-SSOT worldgen/clearing.ts).
  let h = c.heights[gy * GRID + gx] - reliefAt(x, z);
  if (groundReliefEnabled) h += microReliefRaw(x, z);
  // Letzte Schranke: nur ein beschädigtes Chunk kann hier NaN/undefined liefern.
  if (!Number.isFinite(h)) return WATER_PLANE_Y;
  return h < WATER_PLANE_Y ? WATER_PLANE_Y : h;
}

/** Weiche Basis-Hoehe (bilinear aus dem 1-m-Raster, inkl. Relief-Senke) fuer
 *  das feine Gelaendegitter — passt zum 1-m-Mesh ohne Stufen. */
function baseTerrainHeightSmooth(wx: number, wz: number): number {
  const x = Math.min(FIELD_M - 0.001, Math.max(0, finiteAxis(wx)));
  const z = Math.min(FIELD_M - 0.001, Math.max(0, finiteAxis(wz)));
  const c = chunkAt(x, z);
  const lx = x - c.cx * CHUNK_SIZE;
  const lz = z - c.cy * CHUNK_SIZE;
  const gx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(lx)));
  const gy = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(lz)));
  const fx = lx - gx;
  const fz = lz - gy;
  const hAt = (ix: number, iy: number): number => {
    const cx = Math.min(FIELD_M, c.cx * CHUNK_SIZE + ix);
    const cz = Math.min(FIELD_M, c.cy * CHUNK_SIZE + iy);
    return c.heights[iy * GRID + ix] - reliefAt(cx, cz);
  };
  const h00 = hAt(gx, gy), h10 = hAt(gx + 1, gy), h01 = hAt(gx, gy + 1), h11 = hAt(gx + 1, gy + 1);
  return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
}

/** Zellklasse an Weltposition (WALKABLE/ROCK/WATER/CLIFF).
 *  Nicht-finite x/z → Feldmitte (wie heightNearest), damit auch die
 *  Begehbarkeits-Abfrage nie wirft. */
export function cellAt(wx: number, wz: number): number {
  const x = finiteAxis(wx);
  const z = finiteAxis(wz);
  const c = chunkAt(x, z);
  const gx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(x) - c.cx * CHUNK_SIZE));
  const gy = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(z) - c.cy * CHUNK_SIZE));
  return c.mask[gy * CHUNK_SIZE + gx];
}

/** Begehbar? (Wasser/Klippe/Fels sind blockiert — §7.1) */
export function walkableAt(wx: number, wz: number): boolean {
  return cellAt(wx, wz) === CELL_WALKABLE;
}

/**
 * Anker: begehbarer Punkt nahe der Feldmitte (von der Mitte spiralförmig
 * gesucht) — Spieler/Kamera-Start. Deterministisch.
 */
export function findWalkableAnchor(): { x: number; z: number } {
  const c = FIELD_M / 2;
  for (let r = 0; r < FIELD_M / 2; r += 2) {
    for (let a = 0; a < 16; a++) {
      const x = c + Math.cos((a / 16) * Math.PI * 2) * r;
      const z = c + Math.sin((a / 16) * Math.PI * 2) * r;
      if (walkableAt(x, z)) return { x, z };
    }
  }
  return { x: c, z: c };
}

/** Nächste Wasserzelle (für die Ufer-Kamera), Suche im Spiralring um den Punkt. */
export function findShore(px: number, pz: number): { x: number; z: number } {
  for (let r = 2; r < 48; r += 1) {
    for (let a = 0; a < 24; a++) {
      const x = px + Math.cos((a / 24) * Math.PI * 2) * r;
      const z = pz + Math.sin((a / 24) * Math.PI * 2) * r;
      if (cellAt(x, z) === CELL_WATER) return { x, z };
    }
  }
  return { x: px, z: pz };
}

export const FIELD = field;

// ---------- Laternenkreis auf dem Boden + Torf-Tönung --------------------------
// (Lane m11-render3d-boden-licht-zielbild — MUSS vor TOON_HEAD stehen, das die
// Werte per Template in den Shader injiziert.)
//
// Vorgabe 2026-11-29T09:45Z Punkt 3 + ZIELBILD: warmer orange Lichtkreis ~15–20 %
// Bildbreite auf dem Boden, weicher radialer Abfall (keine harte Kante, kein
// Flutlicht). Vorher: lanternTerm mit Radius 12 m linear × 0,85 — der Pool
// deckte das GESAMTE Sichtfeld (Flutlicht), messbar: lit-Rechtecke nur 16–28 %
// Luma, Kreis 8,9 %. K1-ZIELBILD-Verifikation: unbelichteter torfiger Boden
// Luma 15–25 % (#2d3326–#4e392b), im Kreis 33–55 % (#824c22–#bd7c41),
// Kreis-Durchmesser dort 21,1 % Bildbreite. Game-Sichtfeld (Kamera „game“,
// dist 14, fov 25) ≈ 11 m → Ziel-Durchmesser 1,7–2,2 m ⇒ R = 1,6 m.

/** Sichtbarer Radius des warmen Laternen-Lichtkreises AUF DEM BODEN (m).
 *  Hergeleitet (K2 boden-licht-zielbild): Gate-Messung → R = 2,45 m beim
 *  ADDITIVEN Peak (licht 1 + 1,75·lant, Kern clipte an der 8-bit-RT).
 *
 *  Lane m11-render3d-bodenlicht-pool (K2): Radius bleibt beim gate-kalibrierten
 *  2,45 m. Mess-Kalibrierung (Probe, Basis m11-world-boden-detail): der
 *  Versuch, den Radius für den multiplikativen Modulator auf 3,4 m zu
 *  reskalieren (Kontur-Modell rho* 0,73×), MAß DIESE überschreit — gemessene
 *  Kontur 22,3 % Bildbreite (Band 15–20 %). Kalibrierung aus derselben Messung:
 *  die 40 %-Kontur skaliert näherungsweise linear mit R → 22,3 %·(2,45/3,4)
 *  ≈ 16,1 % (Band-Mitte). Verbindliche Messung: Probe --gate
 *  (Kontur-Ehalt before−1,0 pp). */
export const LANTERN_GROUND_RADIUS_M = 2.45;

/** Verstärkung des Laternen-Terms im Terrain-Licht — MULTIPLIKATIVER Modulator
 *  (Lane m11-render3d-bodenlicht-pool K2, Bedarf m11-world-boden-detail 19:35Z:
 *  der additive Term `ramp + lant·GAIN` drückte den Kern ins Clippen — das
 *  Terrain schreibt linear in die 8-bit-RT: `(0,31·2,75·1,35)^2,2 ≈ 1,36 > 1`
 *  → der R-Kanal (Wärme) war im ganzen Kern FLACH = strukturlose Waschung;
 *  zusätzlich klemmt die Grade-Stufe (post.ts) bei sRGB 0,9).
 *
 *  Wert-Historie (jede Stufe verbindlich, kein Suchlauf):
 *   GAIN 1,75 additiv (K2 boden-licht-zielbild) — Kern-Peak 2,75: lit/unlit
 *   2,3 ✓, aber R-Clip → Bodentextur im Kreis weg (art-director FAIL 3,5).
 *   MULT 2,1 + SHAPE 0,75 (diese Lane): Peak-Linear `(0,31·2,1·1,35)^2,2 ≈
 *   0,75` → heller Texel (+13 % rel) = 0,98 < 1 → kein RT-Clip; sRGB ≈ 0,91
 *   mildert die Grade-Klemme (0,9) auf die hellsten Texeln. SHAPE 0,75 hebt
 *   den mid-Falloff (breitere helle Kernfläche) und hält die 40 %-Luma-Kontur
 *   (Kreis-Durchmesser). Prognose Kern-Luma ≈ 45–50 % (Torf-Gate-Band 33–55 ✓),
 *   unlit-Pfad bitgleich (lant = 0 → Faktor 1). */
export const LANTERN_GROUND_MULT = 2.1;

/** Kurvenform des Modulators: pow(lant, SHAPE) — < 1 hebt den mid-Falloff
 *  (breitere helle Kernfläche), Peak unverändert (Headroom bleibt). */
export const LANTERN_SHAPE = 0.75;

/**
 * 1:1-Spiegel von `ramp * mix(1.0, LANTERN_MULT, pow(lant, SHAPE))` in
 * TERRAIN_FRAG (Test-Pin K3): multiplikativer Bodenlicht-Modulator.
 */
export function lanternGroundLightTerm(ramp: number, lant: number): number {
  const l = Math.min(1, Math.max(0, lant));
  return ramp * (1 + (LANTERN_GROUND_MULT - 1) * Math.pow(l, LANTERN_SHAPE));
}

/** Linearer Spitzenwert des Bodenlichts im Kern (Kanal-Produkt hoch 2.2 —
 *  Terrain-Shader schreibt linear). No-Clip-Invariante: ≈ 0,7527 (RT-Grenze 1.0
 *  plus Grade-Klemme bei sRGB 0.9, siehe oben). */
export function lanternGroundLinearPeak(): number {
  return Math.pow(TORF_TINT.tone.night[0] * LANTERN_GROUND_MULT * LANTERN_WARM_TINT[0], 2.2);
}

/**
 * 1:1-Spiegel von lanternTerm() in TERRAIN_FRAG: horizontaler Abstand zur
 * Laternen-Achse (uLanternPos.xz — der Kreis liegt auf dem Boden, die Laterne
 * hängt 1,7 m darüber), quadratischer Ease-out 1−(rho/R)² → 0 am Radius
 * (breiter heller Kern + weicher Halo, keine harte Kante — K2-Messung: der
 * smoothstep-Kern war zu schmal, Kreis 5,9 % statt 15–20 %).
 */
export function lanternGroundFalloff(distM: number): number {
  const x = Math.min(1, Math.max(0, distM / LANTERN_GROUND_RADIUS_M));
  return 1 - x * x;
}

/** Torf-Tönung des Bodens (ZIELBILD-Band, siehe oben).
 *  tone: Nahband-TONZIEL direkt aus der ZIELBILD-Messung (K1, an der Datei
 *  verifiziert) — unbelichteter torfiger Boden #4f392b (luma 23,8 %) und
 *  oliv-torfige Patches #2f3326 (19,3 %); ersetzt im NAHBAND die grünen
 *  PAL-28/29-Ziele („Grün-Frosch“-Erbstück), Luminanz-Kompressionsmechanismus
 *  unverändert. tint: Multiplikator für den FERN-Pfad (moorW → 0); im Nahkern
 *  mischt der Shader den Multiplikator mit moorW auf neutral (das Tonziel trägt
 *  dort die ganze Farbe). moss: Moos-Inseln bleiben grünliche Ausnahme. */
export const TORF_TINT = {
  tone: {
    night: [0.31, 0.224, 0.169] as const, // #4f392b — torfig-warm (ZIELBILD-Messung)
    dark: [0.184, 0.2, 0.149] as const, // #2f3326 — oliv-torfig (ZIELBILD-Messung)
  },
  base: [1.06, 0.95, 0.78] as const, // torfig-dunkel (Fern-Pfad-Multiplikator)
  baseLight: [1.14, 1.02, 0.8] as const, // torfig-hell (Patch-Varianz moorPatch)
  moss: [0.88, 1.02, 0.9] as const, // Moos-Inseln: grünliche Ausnahme
  mossMinWeight: 0.32, // Splat-Moos-Gewicht ab dem eine Insel liest
  mossMaxWeight: 0.62,
  mossMix: 0.7, // Insel-Tint-Anteil (0,3 Rest = torfiger Grund schimmert durch)
  mossGrassWeight: 0.3, // Gras-Anteil (vW0.w) im Insel-Erkennungsterm
} as const;

/** Warm-Mix der Laterne im Toon-Ramp (ZIELBILD lit #a96e3b–#c48041, R/B ≈ 2,7):
 *  R-Stange hoch, B-Kanal abgesetzt — Unbelichtet-Seite ist MOON_GROUND_TINT. */
export const LANTERN_WARM_TINT = [1.35, 1.0, 0.58] as const;

// ---------- Pool-Wasch (Lane m11-render3d-pool-wasch, K2) --------------------
//
// Das Moor-Nahband komprimiert bei moorW = 1 die Albedo-Luminanz VOLL auf das
// Torf-Tonziel (Quelle: Belege m11-worldgen-groundtex-kontrast-pool — deren
// groundtex-Hebel brachte im Live-Pfad nur +0,74 hp-std). Im Laternen-Pool
// (Pool-Zoom-Cam dist 6 → Bodendistanz 5–8 m) bleibt dadurch KEINE Textur-
// Struktur: Baseline litHighpass.std 7,78 (pool) vs. 12,68 (nah-Cam) —
// Probe scripts/m11-pool-wasch-probe.mjs, Belege (interner Beleg)
// m11-render3d-pool-wasch/pool-wasch-probe-vor.json.
//
// Hebel: MULTIPLIKATIVER, um 1 zentrierter Struktur-Faktor im Pool-Band —
//   albedo *= mix(1, 1 + clamp(lumaSrc/lumaOut − 1, ±POOL_WASH.clamp), poolK)
// mit poolK = amount · (1 − smoothstep(nearM, farM, moorDist)). Kein additives
// Glied, kein globaler Luminanz-Versatz (außerhalb des Bands poolK = 0 ⇒
// Faktor 1 ⇒ Pixel bitgleich, fern-Cam Δ ≤ 0,05; das FLATGREEN-Pin
// `lumaK = mix(lumaSrc / lumaTgt, 1.0, moorW)` bleibt UNVERÄNDERT). Die
// ±clamp-Zentrierung begrenzt den Versatz im Bandkern auf ±amount·clamp.
// amount = Sweep-Best (Probe --mode sweep, festes Limit, Tabelle in der
// Lane-Doku — kein Hand-Loop).
export const POOL_WASH = {
  /** Volles Gewicht bis hierher (m) — Pool-Kern (Pool-Zoom sieht 5–8 m). */
  nearM: 10,
  /** 0 Gewicht ab hier (m) — Pool-Nähe < 16 m; Game-View sieht Boden erst
   *  ab ~12 m (Bandrand-Auslauf), fern-Cam 18,5–28 m unberührt. */
  farM: 16,
  /** Stärke des Struktur-Auslasses — Suche 1 (12 Kombis, Grenze 20, Beleg
   *  pool-wasch-probe-suche2.json): Kandidaten c1.0/a1.1 (12,52), c0.7/a1.4
   *  (13,19), c1.0/a1.4 (14,25). Gewählt c0.7/a1.4: Gate +1,2 Margin und als
   *  einzige Kombi Faktor ≥ 0 im ganzen rel-Band (kein Negative-Clipping),
   *  lit.mean 120,86 (−1,4 % gegen Baseline 122,54). */
  amount: 1.4,
  /** Zentrier-Band des Faktors: lumaSrc/lumaOut wird auf [1±0,7] begrenzt —
   *  Tonziel-Charakter bleibt, Extremspitzen (Riss-Schwarz) werden gekappt. */
  clamp: 0.7,
  /** Kiesel-Klumpen-Tiefe (K2-R3, AD-FAIL R2: glatte Value-Noise-Oktave liest
   *  als weichkantige Wasch-Fläche — Klumpen statt Glättung). Formel wie
   *  PATH_MATERIAL.detailPebble (9/33 Zyklen/m, Mix 0.65/0.35), Band however
   *  auf die lokale vnoise-Verteilung am Pool-Anker gesetzt (Bisektion, Ziel
   *  pebMean ≈ 0,25 Coverage wie die akzeptierte Pfad-Optik; Beleg
   *  pool-wasch-probe-suche5.json):
   *   peb = smoothstep(pebBand0, pebBand1, vnoise(9/m)·0.65 + vnoise(33/m+17.3)·0.35)
   *   Faktor += grain · (pebMean − peb)  ⇒ E[Faktor] = 1 (mean-neutral). */
  grain: 1.2,
  /** peb-Band (smoothstep) — Bisektion R3 (4 feste Messungen 0.62/0.42/0.32/0.27,
   *  pebMean 0.0275/0.2132/0.3753/0.4758, Interpolation auf Ziel ≈ 0,25; Beleg
   *  pool-wasch-probe-bisec-*.json): Band [0.40, 0.56] ⇒ pebMean ≈ 0,24. */
  pebBand: [0.4, 0.56] as const,
  /** E[peb] im Pool-Band (dbg4-G-Kanal, Bisektions-Lauf) — Mean-Neutralisierung. */
  pebMean: 0.24,
  /** Mean-Neutralisierung: gemessener Mittelwert von clamp(lumaSrc/lumaOut,
   *  1±clamp) im Pool-Band (dbg4-Probe, Anker 64/64, Seed fix; suche2:
   *  0,777 bei clamp 0,7) — der Faktor teilt durch diesen Wert ⇒ E[Faktor] ≈ 1
   *  bei jedem amount (kein Luminanz-Versatz). */
  center: 0.777,
} as const;

/** 1:1-Spiegel des Pool-Bands in TERRAIN_FRAG (Test-Pin): 1 bis nearM,
 *  weich → 0 ab farM. Deterministisch, nur moorDist. */
export function poolWashBand(distM: number): number {
  const t = Math.min(1, Math.max(0, (distM - POOL_WASH.nearM) / (POOL_WASH.farM - POOL_WASH.nearM)));
  return 1 - t * t * (3 - 2 * t);
}

/** Mond-Anteil im Toon-Ramp-Warm-Mix (unbelichteter Grund): NEUTRAL-leicht-warm
 *  statt blau (0.85/0.95/1.1) — das Torf-Tonziel trägt die Farbe, der Mond darf
 *  sie nicht ins Blaue kippen (K2-Messung: vorher R29/B32). */
export const MOON_GROUND_TINT = [1.02, 1.0, 0.93] as const;

const TORF_BASE_GLSL = TORF_TINT.base.map((v) => v.toFixed(2)).join(", ");
const TORF_BASE_LIGHT_GLSL = TORF_TINT.baseLight.map((v) => v.toFixed(2)).join(", ");
const TORF_MOSS_GLSL = TORF_TINT.moss.map((v) => v.toFixed(2)).join(", ");
const TORF_TONE_NIGHT_GLSL = TORF_TINT.tone.night.map((v) => v.toFixed(3)).join(", ");
const TORF_TONE_DARK_GLSL = TORF_TINT.tone.dark.map((v) => v.toFixed(3)).join(", ");
// Pool-Wasch (Lane m11-render3d-pool-wasch, K2) — 1:1 in TERRAIN_FRAG injiziert
// (uPoolAmt/uPoolCenter/uPoolClamp als Uniforms: Probe-Suche ohne Edit,
// Defaults = POOL_WASH).
const POOL_NEAR_GLSL = POOL_WASH.nearM.toFixed(2);
const POOL_FAR_GLSL = POOL_WASH.farM.toFixed(2);
const MOON_GROUND_TINT_GLSL = MOON_GROUND_TINT.map((v) => v.toFixed(2)).join(", ");
const LANTERN_WARM_GLSL = LANTERN_WARM_TINT.map((v) => v.toFixed(2)).join(", ");

/** Weiche Terrain-Ramp (Toon-Stufen mid/low des Bodens, K2-Gate-Messung:
 *  Post-Kette dimmt ~35 % → 0.9/0.78 übernommen ×1,5 = 1.35/1.05, damit der
 *  unbelichtete Boden ins ZIELBILD-Band 15–25 % Luminanz fällt). */
export const TERRAIN_RAMP = { mid: 1.35, low: 1.05 } as const;

// ---------- Fels-Material (Lane m11-render3d-fels-wiring, K2) ------------------
//
// Vorgabe 2026-11-30T00:00Z „Kartenrand: Felsoberfläche statt grauer Quader": die
// Barrier-Wände/Klippe lesen sich heute als graue Quader-Treppe (Terrain-
// Material + Vertexfarbe). Diese Lane verdrahtet die Fels-Kacheln aus
// assets/world/rock-set.ts (Vorgänger m11-worldgen-fels-tex-generator):
//   - fels_basis als Wandkörper, fels_krone als Moos-/Graskante OBEN,
//     fels_fuss als Geröll-/Kontaktband UNTEN (Bänder nach ROCK_SET.bands).
//   - UV nach Wandnormale: Wände sind Achsen-Pläne → u = Weltkoordinate entlang
//     der Wand, v aus der Wand-Geometrie (dTop/dBottom) — Schichten bleiben
//     HORIZONTAL, kein Strecken an den Flanken. Kachel = ROCK_SET.tileM (4 m)
//     → 128 Texel/m (G4 des Vorgängers).
//   - aRock-Attribut (role, topY, contactY) nur an Barrier-Wand-Vertices;
//     role = 0 (Boden, Totwald, Außenboden) nimmt den UNVERÄNDERTEN Boden-Pfad
//     (Guard: Boden-Pfad bitgleich, ERHALT der Pins boden-flatgreen u. a.).
/** role-Codierung in aRock.x: 0 = kein Fels (Boden-Pfad), 1 = Wand entlang x
 *  (u = world.x, N-/S-Flächen), 2 = Wand entlang z (u = world.z, O-/W-Flächen),
 *  3 = fog-reduzierte Kulisse-Fläche (Backdrop/Nassband, kulisse-fix-sued),
 *  4 = Nebelhorizont-Bahn (flache uFog-Bahn, kulisse-fix-sued). */
export const ROCK_ROLE_X = 1;
export const ROCK_ROLE_Z = 2;

/**
 * K3 (kulisse-fix-sued): fog-Keep für die role-3-Quads (Backdrop-Waldrand,
 * Nassband am Klippenfuß). In der Overview (~140 m Distanz) komprimiert der
 * Distanznebel (dist/200 ≈ 0.7) Albedo-Kontraste auf ~1/3 — Tint-Leven allein
 * können G4/G6 dort nicht erreichen (gemessene Sensitivität vorher/nachher:
 * ±0.011 Luma je ±0.14 Tint). applyMistKeep dämpft Fern-Fog UND Senken-Mist
 * dieser Quads (Nassband: y=−6.5 → volle Senken-Gewichtung, Mist dominiert —
 * nachher3-Befund); applyMist bleibt bitgleich (ERHALT-Pin nebel-senken).
 */
export const BACKDROP_FOG_KEEP = 0.35;
export const ROCK_ROLE_BACKDROP = 3;
export const ROCK_ROLE_FOG_BANK = 4;
/** AD-Runde 2: Außenring-Kämme — Fels-Pfad wie die Wand, aber mit
 *  Ambient-Untergrenze (kein Pixel im Mondschatten unter ~Luma 18). */
export const ROCK_ROLE_OUTER_RIDGE = 5;
/** K1-Instrumentierung (Lane m11-render3d-aussenboden-ring-nebel): eigener
 *  Rolle-Code für die Außenboden-Ringe — im Shader 1:1 der Rolle-3-Pfad
 *  (bitgleiches Bild), aber ?dbg=floor rendert NUR diese Fläche magenta →
 *  die Probe hat eine exakte Außenboden-Maske (keine Projektions-Schätzung,
 *  die Wasser/Feld mitzählt). */
export const ROCK_ROLE_OUTER_FLOOR = 6;
/**
 * K3 (kulisse-fix-sued, G6): Nebelhorizont-Bahn hinter dem N-Backdrop — flache
 * uFog-Bahn OHNE Distanznebel (sie selbst IST der Horizont), deckt die
 * fogRef-Messpunkte (z=160, y=16, Ray-Höhe ~20 m an der Bahn) ab und liefert
 * die helle Nebelreferenz HINTER der dunklen Baumlinie (ZIELBILD: Fog-Bank
 * über dem Waldrand). Ohne sie konvergiert fogRef gegen denselben Fog-Ton wie
 * das Backdrop (gemessen 0.107 vs 0.111 → Δ 0.003) und G6 ist unerreichbar.
 */
export const FOG_BANK_GAIN = 1.8;
export const FOG_BANK_Z_M = 156;
export const FOG_BANK_TOP_M = 22;

const FOG_KEEP_GLSL = BACKDROP_FOG_KEEP.toFixed(2);
const BANK_GAIN_GLSL = FOG_BANK_GAIN.toFixed(2);

/**
 * K2-AD-Fix (kulisse-fix-sued, AD-Runde 1): die Moos-Kronen-Bande der Felswände
 * (uRockCrown, crownMask) wird NICHT mit WALL_FACE_GRAD.top skaliert — bei
 * top 5.2 las sie als Neongrün-Streifen an der Wandkante (AD: "Debug/Laserzaun",
 * west/ost-nachher). Cap = der Wert vor Kalibration 2 (2.7): die Krone liest
 * wie vor der Lane, der restliche Face-Gradient trägt G5 weiter (wallTop-Mess-
 * punkt y=2.2 liegt außerhalb der crownMask, G5-west unverändert).
 */
export const WALL_CROWN_TINT_CAP = 2.7;
const WALL_CROWN_CAP_GLSL = WALL_CROWN_TINT_CAP.toFixed(2);

/** Lane m11-render3d-kulisse-wand-flaeche (K2): Auswasch-Dämpfung der Wand-
 *  Innenfläche. Befund K1 (#26227): die Wand-Mid-Face (vTint ≈ 2–3 via
 *  WALL_FACE_GRAD.top 5.2) rendert ost 121.9 / west 121.3 sRGB gegen ZIELBILD
 *  63.0 (AD R2 geroell-wandfuss: „O/W-Mauerfläche wirkt ausgewaschen hell“).
 *  Hebel: der vTint-Überschuss über 1 wird multiplikativ komprimiert — NUR
 *  unterhalb des Kronen-Bands (crownMask → 1 gibt unverändert) und nur für
 *  vTint > 1 (Fuß-Gradient 0.55 bleibt bitgleich). Wert per Sweep fixiert
 *  (probe.mjs --sweep, Beleg (interner Beleg)
 *  kulisse-wand-flaeche-sweep.json); Gate: Mid-Face 45–85 sRGB beide Seiten. */
export const WALL_FACE_DAMP = 0.35;

/** Sweep/Probe-Zugriff: ?dbg=damp0.35 setzt uWallFaceDamp ohne Datei-Edit
 *  (Muster uPoolAmt-Sweep pool-wasch). Ohne damp-Angabe → WALL_FACE_DAMP. */
export function wallFaceDampFromDbg(dbg: string | null | undefined): number {
  const m = /damp([\d.]+)/.exec(dbg ?? "");
  return m ? Math.max(0, Math.min(1, Number(m[1]))) : WALL_FACE_DAMP;
}

/** Licht-Rampen-Hebel für Fels-Flanken (K4): Flanken etwas heller als die
 *  Kronen-Schatten, nicht schwarz absaufen (Briefing Punkt 5). Werte werden
 *  in K4 gegen die Probe-Gates G4/G5 verbindlich justiert. */
export const ROCK_LIGHT_RAMP = { mid: 1.45, low: 1.05 } as const;

/** AO-Kontakt am Wandfuß (K3): dunkler Kontakt-Schatten, weiche Kante zum
 *  Boden — Multiplikator auf der Fels-Albedo im Band [aoBand, 0] über dem
 *  Kontakt (vRock.z). Mild (0.72): das fels_fuss-Band bringt den dunklen
 *  Kontakt selbst mit, der Faktor fügt nur den weichen Übergang hinzu. */
export const ROCK_FOOT_AO = { strength: 0.72, band: 0.55 } as const;

const ROCK_LIGHT_GLSL = `${ROCK_LIGHT_RAMP.mid.toFixed(2)}, ${ROCK_LIGHT_RAMP.low.toFixed(2)}`;
const ROCK_AO_S_GLSL = ROCK_FOOT_AO.strength.toFixed(2);
const ROCK_AO_B_GLSL = ROCK_FOOT_AO.band.toFixed(2);
const ROCK_TILE_GLSL = ROCK_SET.tileM.toFixed(1);

// Band-Tints (K2, Restpunkt 1 der fels-wiring-Lane): aus ROCK_WALL_BANDS
// konsumiert (SSOT, kein Duplikat) — Krone mossDark (PAL 29) α 0,08, Fuß
// nightDeep (PAL 1) α 0,10. Palette-Ausnahme „Licht/Vignette“ wie groundtex-
// Neutralität: die Struktur trägt die Kachel, der Tint nur die Licht-Stimmung.
const bandFor = (role: "crown" | "foot") => {
  const band = ROCK_WALL_BANDS.find((b) => b.role === role);
  if (!band) throw new Error(`ROCK_WALL_BANDS: Rolle ${role} fehlt`);
  return band;
};
const ROCK_CROWN_BAND = bandFor("crown");
const ROCK_FOOT_BAND = bandFor("foot");
const palVecGLSL = (hex: number): string => {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  return `${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)}`;
};
/** Ambient-Untergrenze des Außenring-Felses (Albedo). 0.16 × Mondlicht-Rampe
 *  ≈ Luma 18–22 im Schatten (ZIELBILD-Schattenhang #1a2333). */
const OUTER_RIDGE_AMBIENT = 0.16;
const OUTER_RIDGE_AMBIENT_GLSL = OUTER_RIDGE_AMBIENT.toFixed(2);
const ROCK_CROWN_TINT_GLSL = palVecGLSL(ROCK_CROWN_BAND.tintHex);
const ROCK_FOOT_TINT_GLSL = palVecGLSL(ROCK_FOOT_BAND.tintHex);
const ROCK_CROWN_TINT_A_GLSL = ROCK_CROWN_BAND.tintAlpha.toFixed(2);
const ROCK_FOOT_TINT_A_GLSL = ROCK_FOOT_BAND.tintAlpha.toFixed(2);

// K2b: finale Fels-WANDTEXTUR (Lane m11-assets-fels-wandtextur, K4-Handover
// #23833, AD PASS 4/5) — 512×512 px, kachelbar, 32 Texel/m → Tile = 16 m.
// ts-expect-error: kein ambient "*.png"-Modul im Repo (bewusst, Vite löst den
// Import in Dev und Build auf).
export const ROCK_WALL_TEX_TILE_M = 16;
const ROCK_WALL_TILE_GLSL = ROCK_WALL_TEX_TILE_M.toFixed(1);

// ---------- Shader (aus preview.ts, auf three portiert) ----------------------

const NEAR_FOG_GLSL = /* glsl */ `
// Nah-Nacht-Fog-Band (Lane m11-render3d-nah-fog, Team 06:34Z „Nahbereich wirkt
// tags"): Band-Kurve — 0 am Objektiv, Peak im game-Sichtfeld (~10–15 m), 0 ab
// NEAR_FOG_FAR_M. Konstanten 1:1 mit nearFogWeight() in TS gespiegelt.
const float NEAR_FOG_PEAK_M = 10.0;
const float NEAR_FOG_FAR_M = 40.0;
const float NEAR_FOG_MAX = 0.38; // Nebel-Dichte am Peak (kein Exposure-Hebel)
float nearFogBand(float d) {
  return smoothstep(0.0, NEAR_FOG_PEAK_M, d) * (1.0 - smoothstep(NEAR_FOG_PEAK_M, NEAR_FOG_FAR_M, d));
}
`;

const TOON_HEAD = /* glsl */ `
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform vec3 uLanternPos;
uniform vec3 uFog;
uniform vec3 uMist;
uniform vec3 uNightFog; // Lane m11-render3d-nah-fog: Nacht-Nebel-Ton (PAL 4 nightSlate)
uniform float uTime;
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
${NEAR_FOG_GLSL}
vec3 applyMist(vec3 col, vec3 world) {
  float dist = length(world - uCamPos);
  float fog = clamp(dist / 200.0, 0.0, 1.0); // Distanznebel verstärkt (K3 Hebel 3) — unangetastet
  col = mix(col, uNightFog, nearFogBand(dist) * NEAR_FOG_MAX);
  float mistPatch = 0.5 + 0.5 * sin(world.x * 0.21 + uTime * 0.23) * sin(world.z * 0.17 - uTime * 0.19 + 2.0);
  // Restbedarf m11-render3d-nebel-senken (requests.md, K3-R2): Mist NUR in Senken
  // — Höhenkurve 0.5/0.7 → -0.15/0.55 (Codelogik 1:1 wie details.ts): volles
  // Gewicht ab y ≤ -0.70 (Senken bis -1.35), 0 ab y ≥ -0.15 — Kuppen (+0.42) und
  // nahes Requisiten-Umfeld (y ≈ 0) bleiben frei. Gegenprobe: Probe
  // mist-senke/mist-kuppe/mist-anchor (Kühlheit B−R je groundBand).
  float mist = clamp((-0.15 - world.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5;
  return mix(mix(col, uMist, mist), uFog, fog);
}
// kulisse-fix-sued: Keep-Variante für die role-3/4-Quads (Backdrop-Waldrand,
// Nassband) — reduzieren Fern-Fog UND Senken-Mist dieser Quads um keep (0.35):
// bei ~140 m Overview-Distanz komprimieren Fog (dist/200 ≈ 0.7) und am
// Nassband (y=−6.5, volle Senken-Gewichtung) der MIST die Albedo-Kontraste so
// stark, dass Tint-Leven G4/G6 nicht erreichen können (nachher2–4-Empirie:
// ±0.011 Luma je ±0.14 Tint). applyMist selbst bleibt BITGLEICH erhalten
// (ERHALT-Pin boden-flatgreen K3 / nebel-senken).
vec3 applyMistKeep(vec3 col, vec3 world, float keep) {
  float dist = length(world - uCamPos);
  float fog = clamp(dist / 200.0, 0.0, 1.0) * keep;
  col = mix(col, uNightFog, nearFogBand(dist) * NEAR_FOG_MAX);
  float mistPatch = 0.5 + 0.5 * sin(world.x * 0.21 + uTime * 0.23) * sin(world.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((-0.15 - world.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5 * keep;
  return mix(mix(col, uMist, mist), uFog, fog);
}
// AD-Runde 4b P0 (Rolle 6 = Außenboden): Der Senken-Mist lief als weicher
// Sinus (y = −6,5 m → volles Gewicht, ±17,5 % Blend) über die Ringe und
// überschrieb die Tonstufen ("die Dämpfung fehlt", AD). Jetzt ZWEI harte
// Mist-Stufen (trocken/nass), Grenze mit 4x4-Bayer gedithert.
vec3 applyMistKeepQuant(vec3 col, vec3 world, float keep) {
  float dist = length(world - uCamPos);
  float fog = clamp(dist / 200.0, 0.0, 1.0) * keep;
  col = mix(col, uNightFog, nearFogBand(dist) * NEAR_FOG_MAX);
  float mistPatch = 0.5 + 0.5 * sin(world.x * 0.21 + uTime * 0.23) * sin(world.z * 0.17 - uTime * 0.19 + 2.0);
  float mist = clamp((-0.15 - world.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5 * keep;
  return mix(mix(col, uMist, mist), uFog, fog);
}
const float LANTERN_GROUND_R = ${LANTERN_GROUND_RADIUS_M.toFixed(2)};
const float LANTERN_MULT = ${LANTERN_GROUND_MULT.toFixed(2)};
const float LANTERN_SHAPE = ${LANTERN_SHAPE.toFixed(2)};
// Lane m11-render3d-boden-licht-zielbild: Laternenkreis auf dem BODEN —
// horizontaler Abstand zur Laternen-Achse, quadratischer Ease-out 1−(rho/R)²
// → 0 am Radius (breiter heller Kern + weicher Halo, keine harte Kante, kein
// Flutlicht; vorher 12 m linear × 0,85 über das ganze Feld — smoothstep-Kern
// war in der K2-Messung zu schmal, Kreis 5,9 %). TS-Spiegel:
// lanternGroundFalloff() (Test-Pin).
float lanternTerm(vec3 world) {
  float rho = distance(world.xz, uLanternPos.xz);
  float x = min(1.0, rho / LANTERN_GROUND_R);
  return 1.0 - x * x;
}
vec3 applyToonRamp(vec3 albedo, vec3 n, vec3 world, float mid, float low) {
  float d = dot(n, normalize(uLightDir));
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? mid : low); // 3 Stufen (§6.2), Kontrast je Material
  float lant = lanternTerm(world);
  // Lane m11-render3d-bodenlicht-pool K2: MULTIPLIKATIVER Modulator statt des
  // additiven Terms "ramp + lant * LANTERN_GAIN" — der additive Peak (2,75)
  // clipte den R-Kanal an der 8-bit-RT (linear > 1) und machte den Kern zur
  // strukturlosen Waschung. mix(1, MULT, pow(lant, SHAPE)) bleibt ≤ 2,1 →
  // Peak-Linear 0,75 (Headroom, s. Konstanten-Kommentar), Textur bleibt.
  // Unbelichtet bitgleich: lant = 0 → Faktor 1. TS-Spiegel:
  // lanternGroundLightTerm() (Test-Pin).
  float light = ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE));
  // Wärme im Kreis kräftiger orange (ZIELBILD: #a96e3b–#c48041, R/B ≈ 2,7):
  // B-Kanal stärker abgesetzt als vorher (0,8 → 0,58), R-Stange hoch (1,2 → 1,35).
  // Unbelichteter Grund NEUTRAL-leicht-kühl (MOON_GROUND_TINT — vorher blau
  // 0.85/0.95/1.1, K2-Korrektur: torfiges Tonziel sonst ins Blaue gekippt).
  vec3 warm = mix(vec3(${MOON_GROUND_TINT_GLSL}), vec3(${LANTERN_WARM_GLSL}), clamp(lant * 1.4, 0.0, 1.0));
  return applyMist(albedo * light * warm, world);
}
// Keep-Variante (kulisse-fix-sued, role 3) — Lichtpfad 1:1, nur Atmo-Keep.
vec3 applyToonRampKeep(vec3 albedo, vec3 n, vec3 world, float mid, float low, float keep) {
  float d = dot(n, normalize(uLightDir));
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? mid : low); // 3 Stufen (§6.2), Kontrast je Material
  float lant = lanternTerm(world);
  float light = ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE));
  vec3 warm = mix(vec3(${MOON_GROUND_TINT_GLSL}), vec3(${LANTERN_WARM_GLSL}), clamp(lant * 1.4, 0.0, 1.0));
  return applyMistKeep(albedo * light * warm, world, keep);
}
// Rolle 6 (Außenboden) — Lichtpfad identisch, Atmo trägt die gequantelten
// Mist-Stufen (applyMistKeepQuant). Rolle 3 bleibt bitgleich (applyMistKeep).
vec3 applyToonRampFloor6(vec3 albedo, vec3 n, vec3 world, float mid, float low, float keep) {
  float d = dot(n, normalize(uLightDir));
  float ramp = d > 0.35 ? 1.0 : (d > 0.05 ? mid : low); // 3 Stufen (§6.2), Kontrast je Material
  float lant = lanternTerm(world);
  float light = ramp * mix(1.0, LANTERN_MULT, pow(clamp(lant, 0.0, 1.0), LANTERN_SHAPE));
  vec3 warm = mix(vec3(${MOON_GROUND_TINT_GLSL}), vec3(${LANTERN_WARM_GLSL}), clamp(lant * 1.4, 0.0, 1.0));
  return applyMistKeepQuant(albedo * light * warm, world, keep);
}
vec3 applyToon(vec3 albedo, vec3 n, vec3 world) { return applyToonRamp(albedo, n, world, 0.72, 0.45); }
// Großskaliges Value-Noise (Moor-Tint-Patches, Frequenz ≪ Wellenmuster)
float vhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vhash(i), vhash(i + vec2(1.0, 0.0)), f.x),
             mix(vhash(i + vec2(0.0, 1.0)), vhash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

// Lane m11-render3d-moor-nahband: marsh-Anteil (PAL 30) im Nahband-Tonziel —
// 0 im Nahkern (Tonziel = dunkle Moor-Töne PAL 28/29), dieser Wert am Bandende
// (dort geht der Gesamtbeitrag ohnehin gegen 0). 1:1 in TERRAIN_FRAG injiziert.
export const MOOR_MARSH_BAND = 0.35;

/** Chroma-Anteil des Torf-Tonziels im Nahband-Mix — UNVERÄNDERT 0,65 (K2-Sweep
 *  m11-render3d-boden-flatgreen, 6 Kombinationen, Probe --sweep): Best penalty 0
 *  bei keep 0,65 + Rampe 36/88 (groundBand flatGreenPct nord 7,2 % / ost 17,7 %,
 *  luma 0,188/0,146 im Korridor). Der wirksame Hebel ist die Moor-Rampe
 *  (MOOR_NEAR_M/FAR_M): bei moorW ≈ 1 im Game-View trägt das Tonziel die ganze
 *  Chroma; keep > 0,65 brachte im Bandrand (ost 25,5 %) sogar Schlechteres und
 *  kollidiert mit dem Grün-Dominanz-Pin der moor-palette-Lane. 1:1 in
 *  TERRAIN_FRAG injiziert + moorToneNearCompress (Test-Pin). */
export const MOOR_CHROMA_KEEP = 0.65;

// Lane m11-worldgen-matschpfad (K2, Grafik-Todo 1.2): Pfad-Material — dunkler
// Torf-Schlamm, nass glänzender Anteil, weiche Übergänge (1–2 px Dither nur an
// Kanten). Konstanten 1:1 in TERRAIN_FRAG injiziert (Test-Pins).
export const PATH_MATERIAL = {
  /** Abdunkelung je Kanal: ×(1 − darkening·pw). R2 (FAIL 3,2): Abdunkelung
   *  allein liest im Distanz-Fog als kühl-bläuliche Narbe (B>G>R) — der Hebel
   *  ist brownTone (gesättigtes Nass-Torf-Braun, Wärme muss die Gras-Sättigung
   *  schlagen, sonst gewinnt der blane Distanz-Fog); darkening nur noch als
   *  leichte B-Dämpfung dahinter. */
  darkening: [0.0, 0.04, 0.1] as const,
  /** Nass-Torf-Braun im Kern: R/G ≈ 1,5, R/B ≈ 2,7 (art-director-Kriterium:
   *  Pfadkern-Messung R ≥ G > B, wärmer als umgebendes Gras; Selbstmessung
   *  R3: 0,34/0,24/0,15 erreichte nur R=G — R erhöht, Glanz-Blauanteil
   *  reduziert, der das Kern-Mittel ins Blaue zog). */
  brownTone: [0.38, 0.25, 0.14] as const,
  brownMix: 0.9,
  /** Nass-Glanz: Patch-Frequenz (1/m) + Schwelle [innen, außen] + Mischanteil.
   *  Iteration 2 (K2, Sichtbefund weiße Blobs): Ton dunkler, Mix 0,5→0,4,
   *  Frequenz 1,9→1,2 (größere, weichere Patches — kein Konfetti). */
  glossFreq: 1.2,
  glossLow: 0.6,
  glossHigh: 0.88,
  /** Nass-Spiegel-Ton: blaugrün-kühl mit B > G (art-director R2 Punkt 3:
   *  die Toon-Lichtkette neutralisiert weiche Töne — Mond-Tint 1,02/1,0/0,93 —
   *  daher im Albedo satter ansetzen). R3-Selbstmessung: zu hell/blau im
   *  Übersicht-Kernmittel → dunkler + Mix 0,5 → 0,35 (liest im Nahlicht,
   *  trägt im Fernmittel nicht mehr gegen das Braun). */
  glossTone: [0.28, 0.34, 0.42] as const,
  /** Glanz-Mix (R2: 0,4; R3: 0,5; final 0,35 — Kern-Wärme hat Vorrang). */
  glossMix: 0.35,
  /** Glanz NUR im Pfadkern (art-director R1 Punkt 1: nicht über die
   *  Schlamm-Kante hinauslaufen) — Kern-Band [innen, außen] des pw. */
  glossCoreBand: [0.4, 0.85] as const,
  /** Sparse Schlamm-Eigen-Details (art-director R1 Punkt 3, Vorgabe 21:50Z Punkt 3
   *  „Detail-Streuung"): dunkle Kiesel-Cluster + helle Wurzel-Striche über
   *  GLOTTEN Value-Noise (kein Zell-Hash — der erzeugt Lattice-Raster, K4-
   *  Sichtbefund). R2 (FAIL 3,2): Bänder lagen im Value-Noise-Ausläufer und
   *  feuerten praktisch nie (Closeup uniform) — auf Sichtbefund der AD
   *  gesenkt: Kiesel/Wurzel im Closeup zählbar. */
  detailPebbleFreq: [9, 33] as const, // Niederfrequenz-Mix der Kiesel-Cluster
  detailPebbleBand: [0.62, 0.78] as const,
  detailPebbleDark: 0.35, // R3: zählbar im Closeup (0,22 war zu zart)
  detailRootFreq: 3.1,
  detailRootBand: [0.72, 0.85] as const,
  detailRootLight: 0.16,
  /** Kanten-Dither: Korn-Amplitude ±dither/2 auf dem Pfad-Gewicht, nur in der
   *  Übergangs-Band (0 < pw < 1) — Korn-Raster 1 Texel (128 Texel/m). */
  dither: 0.3,
  ditherTexelsPerM: 128,
} as const;

const PATH_DARK_R_GLSL = PATH_MATERIAL.darkening[0].toFixed(2);
const PATH_DARK_G_GLSL = PATH_MATERIAL.darkening[1].toFixed(2);
const PATH_DARK_B_GLSL = PATH_MATERIAL.darkening[2].toFixed(2);
const PATH_BROWN_GLSL = PATH_MATERIAL.brownTone.map((v) => v.toFixed(2)).join(", ");
const PATH_BROWN_MIX_GLSL = PATH_MATERIAL.brownMix.toFixed(2);
const PATH_GLOSS_FREQ_GLSL = PATH_MATERIAL.glossFreq.toFixed(2);
const PATH_GLOSS_LOW_GLSL = PATH_MATERIAL.glossLow.toFixed(2);
const PATH_GLOSS_HIGH_GLSL = PATH_MATERIAL.glossHigh.toFixed(2);
const PATH_GLOSS_MIX_GLSL = PATH_MATERIAL.glossMix.toFixed(2);
const PATH_GLOSS_TONE_GLSL = PATH_MATERIAL.glossTone.map((v) => v.toFixed(2)).join(", ");
const PATH_GLOSS_CORE0_GLSL = PATH_MATERIAL.glossCoreBand[0].toFixed(2);
const PATH_GLOSS_CORE1_GLSL = PATH_MATERIAL.glossCoreBand[1].toFixed(2);
const PATH_PEB_F1_GLSL = PATH_MATERIAL.detailPebbleFreq[0].toFixed(1);
const PATH_PEB_F2_GLSL = PATH_MATERIAL.detailPebbleFreq[1].toFixed(1);
const PATH_PEB_B0_GLSL = PATH_MATERIAL.detailPebbleBand[0].toFixed(2);
const PATH_PEB_B1_GLSL = PATH_MATERIAL.detailPebbleBand[1].toFixed(2);
const PATH_PEB_DARK_GLSL = PATH_MATERIAL.detailPebbleDark.toFixed(2);
const PATH_ROOT_F_GLSL = PATH_MATERIAL.detailRootFreq.toFixed(1);
const PATH_ROOT_B0_GLSL = PATH_MATERIAL.detailRootBand[0].toFixed(2);
const PATH_ROOT_B1_GLSL = PATH_MATERIAL.detailRootBand[1].toFixed(2);
const PATH_ROOT_LIGHT_GLSL = PATH_MATERIAL.detailRootLight.toFixed(2);
const PATH_DITHER_GLSL = PATH_MATERIAL.dither.toFixed(2);
const PATH_DITHER_TEX_GLSL = String(PATH_MATERIAL.ditherTexelsPerM);
/** K1 (m11-render3d-lichtung-kern-wear): vier Wear-Luma-Gains, 1:1 aus
 *  CLEARING_WEAR_GAIN injiziert (Test-Pin gegen Drift). */
const [WEAR_G0, WEAR_G1, WEAR_G2, WEAR_G3] = CLEARING_WEAR_GAIN.map((v) => v.toFixed(2));

/**
 * Lane m11-worldgen-weltkachel-4m-satz (K2) — Boden-UV und Variantenwahl.
 *
 * Vorher: `uv = vWorld.xz` → 1 Kachel = 1 m (128 Texel/m); gemessene
 * 1-m-Serienwiederholung rep(1 m) = 0,45 (K0). Jetzt: 512-px-Kachel = 4 m
 * (weiter 128 Texel/m), und die 4 Varianten liegen als 2×2-Quadranten in EINER
 * 1024²-Textur je Layer → dieselben 6 Sampler, +0 Textur-Samples, +0 Draw-Calls.
 * Die Variante wählt ein Hash der 4-m-Zelle: Nachbarzellen zeigen verschiedene
 * Riss-/Patch-Verteilungen, die 1-m-Serie ist weg. Als Konstante exportiert,
 * damit der Test den Vertrag (Weltperiode 4 m, 128 Texel/m, 4 Varianten) pinnt.
 */
function palF(idx: number): [number, number, number] {
  const v = PAL[idx];
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export const MOON_LIGHT_DIR = new THREE.Vector3(-14, 34, -10).normalize();

/** Moor-Ziel-Farben — exakt PAL-Quellen, keine neuen Fremdfarben. */
export const MOOR_TONE = {
  mossNight: palF(C.mossNight), // PAL 28 — Torf/Tiefen
  mossDark: palF(C.mossDark), // PAL 29 — gedämpfter Grundton
  marsh: palF(C.marsh), // PAL 30 — helle Moor-Kissen
} as const;

/** Volles Moor-Ton-Gewicht bis hierher (m). Nah-Kameras: game 14 m, closeup 7,5 m. */
export const MOOR_NEAR_M = 36;

/** 0 Gewicht ab hier (m) — Lane m11-render3d-boden-flatgreen K2: 44 → 88.
 *  Befund K1/K2: die Game-Kamera (dist 25, tilt 50°) sieht Boden ERST ab ~25 m
 *  Kameradistanz (nächster sichtbarer Boden, Fernkante des Sichtfelds ≈ 60 m) —
 *  bei NEAR=16 lag das komplette sichtbare Spielfeld im Auslauf (moorW 0,3–0,7),
 *  die Torf-Kompression war im Game-View nie voll aktiv (AD-Nebenfund „flächig-hell",
 *  groundBand flatGreenPct 86,9 %). NEAR=36 deckt das Game-Sichtfeld voll, FAR=88
 *  lässt den Fern-Pfad/Overview (> 100 m, bitgleich — Guard-Test) unberührt. */
export const MOOR_FAR_M = 88;

/** Nah-Gewicht des Moor-Tons: 1 bis MOOR_NEAR_M, weich → 0 bis MOOR_FAR_M. */
export function moorNearWeight(distM: number): number {
  const t = Math.min(1, Math.max(0, (distM - MOOR_NEAR_M) / (MOOR_FAR_M - MOOR_NEAR_M)));
  return 1 - t * t * (3 - 2 * t);
}

/** Rec.709-Luminanz eines sRGB-Tripels (wie im Shader/Mess-Skript). */
export function luma709(c: readonly [number, number, number]): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/**
 * Luminanzehaltende Ton-Mischung: Ziel-Farbe auf die Luminanz der Quelle
 * normiert (Formel 1:1 wie im TERRAIN_FRAG) und die Chroma auf MOOR_CHROMA_KEEP
 * reduziert — Farb-TON wandert in die gedämpfte Moor-Palette, die Helligkeit
 * der Quelle bleibt (Luminanz ist linear, die Grau-Mischung erhält sie exakt).
 * Wert + Protokoll: siehe Export oben (K2 m11-render3d-boden-flatgreen).
 */
export function moorToneLumaPreserve(
  src: readonly [number, number, number],
  target: readonly [number, number, number],
): [number, number, number] {
  const ls = luma709(src);
  const k = ls / Math.max(luma709(target), 1e-4);
  const toned: [number, number, number] = [
    Math.min(1, Math.max(0, target[0] * k)),
    Math.min(1, Math.max(0, target[1] * k)),
    Math.min(1, Math.max(0, target[2] * k)),
  ];
  return [
    Math.min(1, Math.max(0, ls + (toned[0] - ls) * MOOR_CHROMA_KEEP)),
    Math.min(1, Math.max(0, ls + (toned[1] - ls) * MOOR_CHROMA_KEEP)),
    Math.min(1, Math.max(0, ls + (toned[2] - ls) * MOOR_CHROMA_KEEP)),
  ];
}

// ---------- Luminanz-Kompression im Nahband (Lane m11-render3d-moor-nahband) ----
//
// Bedarf: art-director-Neuabnahme der scene-abnahme FAIL R1 (2026-11-29T07:2xZ,
// requests.md): der Game-Entry-Shot liest auch nach der 0,75-Stufe (89d0c6ce,
// gameentry 63,65) VISUELL als Tageswiese — das Nahband trug noch 25 % der
// Quell-Luminanz des hellen Gras-Albedos, und der marsh-Anteil (PAL 30) im
// Tonziel hob die Ziel-Luminanz. Hebel NUR in diesem Nahband: volle,
// moorW-gewichtete Kompression auf die dunkle Moor-Ziel-Luminanz, Farbton
// bleibt Moor (PAL 28/29 + marsh als Bandrand-Tint). Fern-Pfad (overview,
// > 100 m) byte-identisch: bei moorW = 0 wird der Block übersprungen.

/**
 * marsh-Anteil (PAL 30) im Nahband-Tonziel — Deklaration über TERRAIN_FRAG
 * (Template-Injektion, siehe dort). Im Nahkern 0 → Tonziel = dunkle Moor-Töne.
 */
const clamp01c = (x: number) => Math.min(1, Math.max(0, x));

/** 1:1-Mischer (GLSL mix für Tripel). */
function mix3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * 1:1-Spiegel des Moor-Nahband-Blocks in TERRAIN_FRAG (K2):
 *  - Tonziel: mix(mix(mossNight, mossDark, patchT), marsh, MOOR_MARSH_BAND*(1-moorW))
 *  - Luminanz-Kompression: lumaK = mix(lumaSrc/lumaTgt, 1, moorW) → im Nahkern
 *    (moorW = 1) exakt die Tonziel-Luminanz, weich auslaufend zum Bandrand
 *  - Chroma-Basis = komprimierte Luminanz lumaOut (Mechanismus 89d0c6ce),
 *    Chroma-Anteil MOOR_CHROMA_KEEP
 *  - äußere Mischung in die Quelle mit moorW
 * Bei moorW = 0 ist das Ergebnis die unveränderte Quelle (Fern-Pfad bitgleich).
 */
export function moorToneNearCompress(
  src: readonly [number, number, number],
  patchT: number,
  moorW: number,
): [number, number, number] {
  if (moorW <= 0.001) return [src[0], src[1], src[2]];
  const target = mix3(
    mix3(MOOR_TONE.mossNight, MOOR_TONE.mossDark, patchT),
    MOOR_TONE.marsh,
    MOOR_MARSH_BAND * (1 - moorW),
  );
  const lumaSrc = luma709(src);
  const lumaTgt = Math.max(luma709(target), 1e-4);
  const lumaK = lumaSrc / lumaTgt + (1 - lumaSrc / lumaTgt) * moorW;
  const moorToned: [number, number, number] = [
    clamp01c(target[0] * lumaK),
    clamp01c(target[1] * lumaK),
    clamp01c(target[2] * lumaK),
  ];
  const lumaOut = lumaTgt * lumaK;
  const toned: [number, number, number] = [
    clamp01c(lumaOut + (moorToned[0] - lumaOut) * MOOR_CHROMA_KEEP),
    clamp01c(lumaOut + (moorToned[1] - lumaOut) * MOOR_CHROMA_KEEP),
    clamp01c(lumaOut + (moorToned[2] - lumaOut) * MOOR_CHROMA_KEEP),
  ];
  return mix3([src[0], src[1], src[2]], toned, moorW);
}

// ---------- Nah-Nacht-Fog (Lane m11-render3d-nah-fog) --------------------------
//
// Bedarf (Team-Lagebericht 2026-11-29 06:34Z): „Nahbereich wirkt tags — Nacht-Fog
// erst auf Distanz." Die Distanz-Kurve `dist / 200` startet bei 0 (game-Kamera
// 14 m → fog ≈ 0,07), der nächtliche Look existiert nur fern. Hebel ist NUR
// Farb-Ton + Dichte eines Nah-Bands — Helligkeit/Exposure macht NIGHT_EXPOSURE in
// post.ts (hier bewusst nicht angefasst), der Fern-Pfad (overview > 100 m) bleibt
// byte-identisch: das Band ist ab NEAR_FOG_FAR_M exakt 0.

/** Nacht-Nebel-Ton — PAL 4 nightSlate (dunkler/kühler als Fern-Fog PAL 6 fogBlue). */
export const NIGHT_FOG_TONE: readonly [number, number, number] = palF(C.nightSlate);

/** Band-Peak (m): game-Sichtfeld liegt voll im Band. */
export const NEAR_FOG_PEAK_M = 10;
/** 0 Gewicht ab hier (m) — Fern-Pfad (overview > 100 m) unangetastet. */
export const NEAR_FOG_FAR_M = 40;
/** Nebel-Dichte am Band-Peak (kein Exposure-Hebel). */
export const NEAR_FOG_MAX = 0.38;

function smoothstepTs(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Nah-Fog-Gewicht (1:1-Spiegel von nearFogBand() * NEAR_FOG_MAX im Shader). */
export function nearFogWeight(distM: number): number {
  return (
    smoothstepTs(0, NEAR_FOG_PEAK_M, distM) *
    (1 - smoothstepTs(NEAR_FOG_PEAK_M, NEAR_FOG_FAR_M, distM)) *
    NEAR_FOG_MAX
  );
}

// ---------- Aufbau ------------------------------------------------------------

// ---------- Kartenrand-Barriere + Jenseits-Kulisse (Lane m11-render3d-kartenrand-kulisse)
//
// Vorgabe 2026-11-29 17:05Z (P0): „da wo die Karte aufhört muss auch eine Wand sein
// oder Klippe oder Unüberwindbares … aktuell läuft der Testheld auch out of
// bounds." Vorher endete das Renderfeld bei 96 m (3×3 Chunks), die Sim läuft
// bis 128 m − WORLD_MARGIN_PX — dahinter Leere/Hintergrundfarbe.
//
// Geometrie (eine BufferGeometry, dasselbe Terrain-Material → 1 Draw-Call):
//  - N/E/W: Felsmauer, Innenkante EXAKT auf der Kartengrenze (128 m), blockig
//    gezackte Krone 3,2–5,5 m (Vorgabe-Latte: Höhe ≥ 3–6 m, nicht unsichtbar),
//    Krone 2,6 m nach außen, Außenseite bis unter den Außenboden.
//  - S: Felsklippe als Abbruchkante (Vorgabe-Option „Klippe/tiefes Moorwasser"):
//    die Spiel-Kamera steht immer SÜDLICH des Helden — eine aufgehende Südwand
//    würde den Helden am Südrand VERDECKEN (Blickstrahl kreuzt z=0 bei y≈0,95 m
//    < Kronenhöhe). Deshalb fällt der Südrand als Steilklippe auf den
//    Außenboden (−6,5 m, liest als tiefes schwarzes Moorwasser) ab — vom
//    Spiel-Standpunkt (Kamera außerhalb) sichtbar als Kante mit dunklem
//    Wasser-/Nebelgründ dahinter, von innen nie verdeckend.
//  - Jenseits (alle 4 Seiten): dunkle Totwald-Silhouette (7–12 m, Moos/Wurzeln-
//    Splat, dunkel getönt) + Außenboden ±600 m — Distanznebel ist ab 200 m
//    voll, daher NIE Leere/Hintergrundfarbe hinter der Karte.
// Verdrahtung (K3): die Sim klemmt auf [WORLD_MARGIN_PX, WORLD_SIZE−WORLD_MARGIN_PX]
// (px) = [0,3125; 127,6875] m. Die Barriere-Innenkante liegt exakt auf der
// Kartengrenze (SIM_SIZE_M) — der Abstand zur äußersten erreichbaren
// Sim-Position ist damit exakt WORLD_MARGIN_PX (10 px = 0,3125 m). Der Held
// kann die Barriere also nie durchdringen (Sim-Grenze = v1-Vertrag, unverändert).

/** Innenkante der Barriere = Kartengrenze (m). */
export const BARRIER_FACE_M = SIM_SIZE_M;
/** Kronenhöhe der Felsmauer (m) — Vorgabe-Latte: sichtbare Barriere ≥ 3–6 m. */
export const BARRIER_H_MIN_M = 3.2;
export const BARRIER_H_MAX_M = 5.5;
/** Kronen-Tiefe nach außen (m) — Felsmasse, kein Papier-Rand. */
export const BARRIER_CROWN_M = 2.6;
/** Außenboden (m) — Niveau des „tiefen Moorwassers" hinter der Karte. */
export const BARRIER_FLOOR_Y_M = -6.5;
/** Saum zwischen Barrieren-Außenkante und Totwald-Silhouette (m). */
export const BACKDROP_GAP_M = 5;
/** Totwald-Silhouette (m) — dunkle Baumkrone über dem Horizont. */
export const BACKDROP_H_MIN_M = 7;
export const BACKDROP_H_MAX_M = 12;
export const BACKDROP_CROWN_M = 4;
/** Außenboden reicht ±600 m — Distanznebel (applyMist) ist ab 200 m voll,
 *  der Außenboden endet also IM Nebel: nie Leere/Hintergrundfarbe. */
export const VOID_FLOOR_EXTENT_M = 600;
/** Kante der Barriere − äußerste erreichbare Sim-Position = WORLD_MARGIN_PX (m). */
export const BARRIER_REACH_GAP_M = BARRIER_FACE_M - (WORLD_SIZE - WORLD_MARGIN_PX) / PX_PER_METER;

/** K1 (kulisse-fix-sued): S-Face-Gradient der Südklippe. Briefing ~0.3/~0.7
 *  reichte messtechnisch nicht (Nachher-Probe: G1 Δ0.01 — der Fels-Fuß liest
 *  über den hellen fels_fuss-/Basis-Kacheln, die Krone über die dunkle Moos-
 *  Krone; Kalibration auf 0.22/1.35 → G1 Δ≥0.12, ZIELBILD: helle Mooskante,
 *  dunkler nasser Fuß). */
export const SOUTH_FACE_TINT = { foot: 0.22, crown: 1.35 } as const;
/** K1 (kulisse-fix-sued): dunkle Lip-Bande unter der Kronenkante (AD-R1a,
 *  Gate G2 lipKante ≥ 0.08) — Welt-Y-Band + Tint, 0.02 m vor der Face. */
export const SOUTH_LIP_BAND = { yMin: 0.42, yMax: 0.6, tint: 0.2 } as const;
/** K1 (kulisse-fix-sued, R1b → AD-Entscheidung (b), 30.11. 11:xxZ): Süd-Moor-
 *  Bäume sind ENTFERNT. Nach 3 Umsetzungsversuchen (Kronen-Quads → Konus-
 *  Stufen + Mond-Gradient → Höhen-z-Korrelation + z²-Bias + Rim 1,9×) lasen
 *  sie als "Rechteck-Monolithe" (AD-R5: sued 2,5) — strukturell unerreichbar:
 *  die Süd-Game-Kamera (eye y≈19,4, z≈−14) verlangt für eine lesbare
 *  Lippen-Kreuzung bei z=−4 Kronen 5,9 m Welthöhe, der L3-Sicherheits-Pin
 *  begrenzt auf 5,0 m (Baum-Deckenanalyse, Lane-Doku). Der AD hat zwischen
 *  (a) Pin anheben (abgelehnt: Sicherheits-Pin nicht für Dekoration opfern),
 *  (b) Bäume ziehen und (c) Monolithe abnehmen entschieden: (b). Gate G3
 *  (silhouette, Probe-Rechteck x∈[61,67] z=−4) misste dieses Band und entfällt
 *  mit der Entscheidung (Beleg: nachher12-Probe + Lane-Doku Versuch 11). */
export const MOOR_TREE_REMOVED = true as const;
/** K1 (kulisse-fix-sued): Nassband am Süd-Boden — Band z ∈ [−3, 0], Tint-
 *  Gradient von der Klippe (dunkel, nass) zum Moorwasser (Gate G4 wetBand
 *  ≥ 0.04; wetNear z=−1.2 / wetFar z=−8 der Probe). Außenboden-Tint 0.45 →
 *  VOID_FLOOR_TINT (Kalibration: bei 0.45 sind beide Messpunkte im Distanz-
 *  nebel nahezu uFog-gesättigt — G4 Δ 0.00). */
export const SOUTH_WET_BAND = { zMin: -3, zMax: 0, tintNear: 0.1, tintFar: 0.28 } as const;
/** K1 (kulisse-fix-sued): Außenboden-Tint (alle 4 Seiten) — Kalibration gegen
 *  G4/G6 (Distanznebel-Sättigung, siehe SOUTH_WET_BAND). Bleibt der Tint der
 *  NAHEN Außenboden-Zone (K2 aussenflaeche-tint); die weiteren Zonen setzen
 *  eigene Stufen. */
export const VOID_FLOOR_TINT = 0.85;
/**
 * K2 (Lane m11-render3d-aussenflaeche-tint, AD-Must-fix 5): Zonierung des
 * Außenbodens in 3 abstandsabhängige, HARTE Tint-Stufen (keine Gradienten) —
 * die plane blaugraue Fläche der Overview (Vorher-Beleg: 41,4 % der rechten
 * Bildhälfte in EINER ±3-Luma-Band) liest damit als gestuftes Gelände:
 *   Nahsaum 0–10 m   = VOID_FLOOR_TINT (nasser Moorrand, Kalibration halten),
 *   Mittlere Terrasse 10–20 m = 0,28 (dunkler Torf-/Graben — K4: 0,38 war im
 *     ±3-Luma-Band der Mitteltöne nicht vom Nahsaum trennbar),
 *   Ferne Senke ab 20 m = 1,55 (mondbeschienener Moorboden, im Nebel; K4: heller
 *     als 1,25, damit die Stufe gegen den Nebel als eigene Fläche liest).
 * `toM` ist der Abstand zur Feldkante, Grenzen exklusiv nach oben. Die
 * Sichtkante der Overview liegt bei ~20–26 m (South-Band), deshalb sitzen die
 * Stufen im sichtbaren Bereich (Geometrie-Beleg: Overview-Probe K1).
 */
export const OUTER_FLOOR_ZONES = [
  { toM: 10, tint: VOID_FLOOR_TINT },
  { toM: 20, tint: 0.52 },
  { toM: VOID_FLOOR_EXTENT_M, tint: 1.05 },
] as const;

/** Reine Funktion: Tint der Außenboden-Zone für Abstand d (m) zur Feldkante. */
export function outerFloorTintAt(distanceM: number): number {
  const d = Math.max(0, distanceM);
  for (const z of OUTER_FLOOR_ZONES) if (d < z.toM) return z.tint;
  return OUTER_FLOOR_ZONES[OUTER_FLOOR_ZONES.length - 1].tint;
}

/**
 * K2 (Lane m11-render3d-aussenboden-ring-nebel, #32211, AD-Must-fix 4):
 * Der Außenboden war trotz Zonen EINE flache Füllfarbe — die Zonen-Quads
 * trugen alle das GLEICHE Splat-Gewicht (GULF: 100 % Silt) und nur einen
 * skalaren Tint. Bei ~140 m Overview-Distanz mittelt die 1-m-Silt-Kachel im
 * Mipmap zu einer Fläche (Probe vorher: 21,7 % der Außenboden-Pixel in EINER
 * ±3-Luma-Band). Hebel: 3 Paletten-Mischungen aus den vorhandenen Boden-
 * Kacheln (uT0..uT5) + per-Vertex-Tintstreuung, beides aus einer glatten
 * Wertrausch-Funktion der WELTkoordinate (16 m / 11,5 m Zellen). Weil die
 * Eckwerte benachbarter Quads identisch sind, entsteht KEIN Quad-Raster
 * (kein Wellblech-Muster wie in der AD-Runde R1), sondern organische
 * Torf-/Moos-/Stein-Flecken mit 1–2 px harten Tonkanten (Pixel-Art).
 */
const FLOOR_SPLAT_MIXES = {
  /** Nasser Torf/Schlamm (dunkelblau-grau, wie der bisherige GULF-Saum). */
  peat: [0.55, 0.3, 0.1, 0.0, 0.05, 0.0],
  /** Moos/Gras-Polster (grün, leicht heller — Moorvegetation). */
  moss: [0.1, 0.05, 0.45, 0.3, 0.1, 0.0],
  /** Fels/Geröll (Stein + Wurzeln, kühl und körnig). */
  stone: [0.1, 0.05, 0.05, 0.0, 0.6, 0.2],
} as const;
export type FloorSplat = [number, number, number, number, number, number];

/** Glatte Wertrausch-Funktion (bilinear + smoothstep) — deterministisch. */
function floorNoise(x: number, z: number, cellM: number, salt: number): number {
  const fx = x / cellM;
  const fz = z / cellM;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = smoothstep(0, 1, fx - ix);
  const tz = smoothstep(0, 1, fz - iz);
  const a = hashR(ix, iz, SEED ^ salt);
  const b = hashR(ix + 1, iz, SEED ^ salt);
  const c = hashR(ix, iz + 1, SEED ^ salt);
  const d = hashR(ix + 1, iz + 1, SEED ^ salt);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

/** Reine Funktion: Splat-Gewichte [Silt, Schlamm, Moos, Gras, Stein, Wurzeln]
 *  des Außenbodens an Weltposition (x,z). Summe = 1, zwei weiche Übergänge
 *  (Torf→Moos ab 0,5, Moos→Fels ab 0,5) → keine harten Palettenkanten. */
export function outerFloorSplatAt(x: number, z: number): FloorSplat {
  const macro = floorNoise(x, z, 6, 0x81a1);
  const detail = floorNoise(x, z, 3.2, 0x81a2);
  const t = clamp01(0.68 * macro + 0.32 * detail);
  const k = smoothstep(0.34, 0.66, t); // 0 = Torf, 1 = Fels, 0,5 = Moos
  const out: FloorSplat = [0, 0, 0, 0, 0, 0];
  const lo = t < 0.5 ? FLOOR_SPLAT_MIXES.peat : FLOOR_SPLAT_MIXES.moss;
  const hi = t < 0.5 ? FLOOR_SPLAT_MIXES.moss : FLOOR_SPLAT_MIXES.stone;
  for (let i = 0; i < 6; i++) out[i] = lo[i] * (1 - k) + hi[i] * k;
  return out;
}

/** Reine Funktion: multiplikativer Tint-Flecken des Außenbodens —
 *  AD-R4 P2 (Versuch 2): VIER harte Tonstufen (0,775/0,925/1,075/1,225,
 *  Sprung 0,15 ≈ 8–10 Luma) auf 2,2-m-Zellen (≈ 26–35 px bei Overview-
 *  Distanz). Vorher 5,5-m-Zellen mit 0,0967-Sprung: im freien Band (≈ 84 px)
 *  standen 1–1,3 Zellen, also EINE Platte statt Ringe (AD: 72 % lokal flach). */
export function outerFloorTintMulAt(x: number, z: number): number {
  const n = clamp01(floorNoise(x, z, 2.2, 0x81a3));
  const level = Math.min(3, Math.floor(n * 4));
  return 0.70 + (level + 0.5) * 0.15;
}

/**
 * K3 (Lane m11-render3d-aussenboden-ring-nebel, #32212, AD-Must-fix 5): weiche
 * Naht Kartenwand ↔ Außenboden. Ein Alpha-Nebelband (Palettenfarbe fogBlue,
 * Transparenz-Pfad, KEINE neue Datei) liegt als Bodenstreifen am Wandfuß:
 * Alpha 0,85 an der Wand → 0 nach OUTER_SEAM_FOG.widthM (3 m, Korridor 1–3 m).
 * Es bricht die gerade Diagonale (der Vorher-Beleg hat an der Wand KEINE
 * Luma-Rampe: Profil 0–4 m flach, Δ 1,5) und legt Dunst in die Naht.
 */
/** K4-Gate (#32213): das Naht-Nebelband kostet genau EINEN Draw-Call. */
export const SEAM_FOG_DRAW_CALLS = 1;

export const OUTER_SEAM_FOG = {
  /** Abstand der Band-Innenkante zur Feldkante (m). 2,0 m: die Bandmitte liegt
   *  dann AUSSERHALB des Wandfußes (Kronentiefe 2,13–3,07 m). Vorher begann das
   *  Band bei 0 m und lag komplett im Fels — im Bild unsichtbar (AD-R4: „ein
   *  Nebelband am Wandfuß ist nirgends zu sehen", seamRampLuma 2,5). */
  startM: 2.0,
  /** AD-R4 P1: 1,5 m statt 2,6 m — das breite Band deckte ein Drittel des
   *  Außenbodens zu und las als Milchstreifen. */
  widthM: 1.5,
  /** AD-R4 P1: 0,35 statt 0,7 — Dunst, kein Lichtkeil. */
  alpha: 0.35,
  /** AD-R4 P1: 30 % der Segmente fehlen (unregelmäßige Schwaden statt Bahn). */
  gapRatio: 0.3,
  /** AD-R4 P1: wellige Bandmitte ±0,3 m, 9-m-Wellenlänge (keine gerade Linie). */
  waveM: 0.3,
  waveLenM: 9,
  liftM: 0.06,
  colorPal: 8, // C.mist (PAL 8) — heller Dunst, Palette
} as const;

/**
 * K2: die Nebelbank der Außenfläche ist EIN Parameter (Ring 20–30 m ab Kante) —
 * als flache uFog-Bahn (Rolle 4) mit gehashten Segment-Tints gerendert. Sie
 * schließt die plane Fernsicht der Vorher-Overview: dichter Nebel direkt hinter
 * dem ersten Kamm, die Außenfläche liest als Gelände im Nebel (ZIELBILD).
 */
export const OUTER_FOG_BANK = {
  atM: 24,
  hMinM: 10,
  hMaxM: 22,
  gain: 1.95,
  /* K4-Nachbesserung (Gate G3/G2): die Bank war EINE Plane in einem Ton
   * (Probe: rechts kein Pixel über Luma 70, std 20,4 < Gate 25,8). Eine
   * zweite, tiefere Bank bei 30 m mit eigener Höhe/Helligkeit staffelt die
   * Sichtfläche in zwei Nebel-Ebenen — Gelände-Tiefe statt Platte. */
  backAtM: 30,
  backHMinM: 7,
  backHMaxM: 17,
  backGain: 1.55,
} as const;

/**
 * K2: Kamm-/Klippensilhouetten auf dem Außenring — gehashte Kamm-Reihen mit
 * gezackter Krone und mesa-artiger Deckfläche. Die Reihen liegen im Sichtband
 * der Overview (8/16/34 m; die Sichtkante des Süd-Bandes liegt bei ~30 m) und
 * 62/120 m tragen die Fernsicht der übrigen Posen. Bewusst KEIN neuer
 * Shader-Pfad: Rolle 3 (ROCK_ROLE_BACKDROP, fog-reduziert) hält die
 * Silhouetten auch im Distanznebel lesbar. faceTint/crestTint sind Tint-Leven
 * des Boden-Materials (Palette-konform über die Splat-Kacheln), keine neuen
 * Farben. Die Nebelbank (OUTER_FOG_BANK) steht zwischen Reihe 16 und 34.
 */
/**
 * AD-Runde 4 (diese Lane, Versuch 2): Die Reihen standen bei 8/16 m — mit der
 * lateralen Streuung (±14 m) deckten ihre Füße das gesamte Außenbodenband ab.
 * In der Overview war der Außenboden (Ringe/Splat + Naht-Nebel) nur als Säume
 * zwischen den Kämmen sichtbar (AD: „Must-fix 4 nicht belegbar, Must-fix 5
 * nein"). Hebel: erste Reihe auf 20 m (Fog-Bank 24/30 bleibt dahinter), zweite
 * auf 34 m, dritte auf 48 m; je Reihe eine EIGENE Streuung (`driftM`), damit
 * die nahen Kämme nicht zurück auf das freie Band wandern. So bleibt das Band
 * 0–20 m (≈ 95 px bei Overview-Distanz) frei für Ringe + Naht — Kamera-Pin
 * `CAM_SETUP.overview` unverändert.
 */
export const OUTER_RIDGE_ROWS = [
  { distM: 20, hMinM: 3, hMaxM: 9, depthM: 6, faceTint: 0.8, crestTint: 0.85, driftM: 2.5 },
  { distM: 34, hMinM: 5, hMaxM: 12, depthM: 10, faceTint: 0.78, crestTint: 0.86, driftM: 3.5 },
  { distM: 48, hMinM: 8, hMaxM: 18, depthM: 26, faceTint: 0.76, crestTint: 1.0, driftM: 6 },
  { distM: 62, hMinM: 10, hMaxM: 22, depthM: 32, faceTint: 0.74, crestTint: 1.05, driftM: 8 },
  { distM: 120, hMinM: 12, hMaxM: 26, depthM: 40, faceTint: 0.72, crestTint: 1.05, driftM: 12 },
  { distM: 170, hMinM: 14, hMaxM: 30, depthM: 52, faceTint: 0.7, crestTint: 1.05, driftM: 14 },
] as const;

/**
 * AD-Runde 3 (diese Lane, Versuch 2): Die Kamm-Reihen allein lasen in der
 * Overview als PARALLELE BÄNDER gleicher Platten (AD-R2 „Kieselreihe",
 * „Maßstab/Detaildichte"). Drei Hebel, alle reine Geometrie auf dem
 * Fels-Pfad (Rolle 5, Kartenwände bleiben Rolle 1/2 bitgleich):
 *  1. `OUTER_RIDGE_GAP` — Anteil je Reihe ÜBERSPRUNGENER Segmente: die Kämme
 *     werden zu unterbrochenen Hügelketten, man sieht durch die Lücken auf die
 *     tieferen Reihen (kein durchlaufender Sägezahn).
 *  2. `OUTER_RIDGE_DRIFT_M` — laterale Streuung des Kamm-Fußes je Segment
 *     (statt einer Geraden auf `distM`).
 *  3. `OUTER_OUTCROPS` — gestreute Felsblöcke auf dem Außenboden auf HASH-
 *     Abständen (keine Reihe): Geröll/Felsnasen, die die plane Bodenfläche
 *     brechen (AD-Must-fix „keine Oberflächenstruktur").
 * Alle Werte sind deterministisch aus `hashR` (Seed-fest), keine Sim-Berührung.
 */
export const OUTER_RIDGE_GAP = 0.28;
export const OUTER_RIDGE_DRIFT_M = 14;
/** Laterale Neigung der Kamm-/Blockflächen (m über die Höhe): geneigte
 *  Felsflächen statt achsparalleler Boxen — das war der „Platten-Stapel"-
 *  Eindruck der Reihen (AD-R2/R3). */
export const OUTER_RIDGE_LEAN_M = 4.5;
/** AD-Runde 3-Fix: gehashte Blockbreiten der Kamm-Reihen statt eines festen
 *  3,2-m-Rasters. Variable Footprints (2,0–6,5 m) + höhenskalierte Winkel-
 *  Neigung brechen den „Dachschindel"-Eindruck (AD R3: gleich große Rauten
 *  hintereinander). Reine Geometrie, Sim/Kamera unberührt. */
export const OUTER_RIDGE_WIDTH = { min: 2.0, max: 6.5 } as const;
/** Winkel-Neigung der Kamm-Kronen (Grad) — auf die Blockhöhe skaliert, damit
 *  hohe Kämme stärker kippen als flache Felsnasen (natürliche Schichtung). */
export const OUTER_RIDGE_TILT_DEG = { min: 2, max: 8 } as const;
export const OUTER_OUTCROPS = {
  minDistM: 3,
  maxDistM: 90,
  /** Wahrscheinlichkeit eines Blocks je `segM`-Segment je Seite. */
  perSeg: 0.55,
  segM: 5,
  wMinM: 2.2,
  wMaxM: 7.5,
  hMinM: 0.8,
  hMaxM: 3.4,
  depthMinM: 1.6,
  depthMaxM: 5.5,
  faceTint: 0.66,
  crestTint: 1.22,
} as const;

/** K2 (kulisse-fix-sued): Vertikal-Gradient der Felswände — Fuß-Faktor,
 *  Kronen-Faktor auf den Segment-Tint. Briefing ×0.75/×1.1 reichte nicht:
 *  die wallFoot-Probe-Punkte sind VERDECKT (Strahl trifft bei s≈0.8 auf
 *  Terrain — heightprobe-Befund) und messen den Bodenrand (ost 0.177 /
 *  west 0.242); G5 ≥ +0.10 verlangt eine Krone, die heller als der Boden-
 *  rand rendert. Kalibration 1: ×0.55/×2.7 → ost −0.04/west +0.09 (nachher2);
 *  Kalibration 2: top 5.2 — die Krone muss den Bodenrand um ≥ 0.10 Luma
 *  schlagen (ZIELBILD: mondbeleuchtete Wandoberkante, dunkler nasser Fuß). */
export const WALL_FACE_GRAD = { foot: 0.55, top: 5.2 } as const;
/** K2 (kulisse-fix-sued): gehashte Segmentbreiten (1.2–2.8 m statt 2-m-
 *  Rhythmus) + Kronen-Versatz (m) je Segment. */
export const WALL_SEG_WIDTH = { min: 1.2, max: 2.8 } as const;

/** Blockige Kronenhöhe je 2-m-Segment (deterministisch, hashR aus dem Feld). */
export function barrierTopM(seg: number, salt: number): number {
  const t = hashR(seg, salt, SEED ^ 0xba12a);
  return BARRIER_H_MIN_M + (BARRIER_H_MAX_M - BARRIER_H_MIN_M) * t;
}
/** Blockige Totwald-Höhe je 2-m-Segment (deterministisch). */
export function backdropTopM(seg: number, salt: number): number {
  const t = hashR(seg, salt, SEED ^ 0x7a11e);
  return BACKDROP_H_MIN_M + (BACKDROP_H_MAX_M - BACKDROP_H_MIN_M) * t;
}

interface BarrierBuf {
  pos: number[];
  w0: number[];
  w1: number[];
  tint: number[];
  rock: number[]; // Lane m11-render3d-fels-wiring: (role, topY, contactY) je Vertex
}

/** Ecken-Tints (K1 kulisse-fix-sued): je Kante a,b,c,d — per-Vertex-Gradient
 *  über das aTint-Attribut (Fuß/Krone, Nassband). */
type CornerTints = [number, number, number, number];

/** Fügt ein Rechteck (2 Dreiecke) hinzu; Windung so, dass die Fläche von der
 *  Seite der `view`-Richtung sichtbar ist (FrontSide-Culling des Terrains).
 *  tint: eine Zahl (flach, wie bisher) ODER 4 Corner-Tints [a,b,c,d] — bei
 *  gedrehter Windung ([a,d,c,b]) werden die Tints mitgedreht. */
function barrierQuad(
  buf: BarrierBuf,
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  view: [number, number, number],
  tint: number | CornerTints,
): void {
  // Normalen-Check: n = (b−a)×(d−a) muss Richtung view zeigen, sonst Windung
  // tauschen (deterministisch, kein Blick zur Laufzeit).
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const facing = nx * view[0] + ny * view[1] + nz * view[2];
  const quad = facing >= 0 ? [a, b, c, d] : [a, d, c, b];
  const tints: number[] =
    typeof tint === "number" ? [tint, tint, tint, tint] : facing >= 0 ? [tint[0], tint[1], tint[2], tint[3]] : [tint[0], tint[3], tint[2], tint[1]];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const p = quad[i];
    buf.pos.push(p[0], p[1], p[2]);
    // Splat-Gewichte setzt der Aufrufer über buf (Stein/Moos/Schlamm).
    buf.w0.push(0, 0, 0, 0);
    buf.w1.push(0, 0);
    buf.tint.push(tints[i]);
    buf.rock.push(0, 0, 0); // Fels-Rolle setzt der Aufrufer (barrierRock)
  }
}

/** Überschreibt die Splat-Gewichte der zuletzt gepushten n Vertices. */
function barrierWeights(buf: BarrierBuf, from: number, w: [number, number, number, number, number, number]): void {  for (let i = from; i < buf.pos.length / 3; i++) {
    buf.w0[i * 4] = w[0]; buf.w0[i * 4 + 1] = w[1]; buf.w0[i * 4 + 2] = w[2]; buf.w0[i * 4 + 3] = w[3];
    buf.w1[i * 2] = w[4]; buf.w1[i * 2 + 1] = w[5];
  }
}

/** K2 (Lane m11-render3d-aussenboden-ring-nebel): Außenboden-Vertices
 *  bekommen Splat-Mischung UND Zonen-Tint aus ihrer WELTkoordinate — die
 *  Eckwerte benachbarter Quads sind identisch (kein Raster-Muster), zwischen
 *  den Ecken interpoliert der Shader (weiche Torf-/Moos-/Fels-Polster).
 *  AD-Runde 4b: die 4 Flecken-Stufen (outerFloorTintMulAt) werden NICHT mehr
 *  als Vertex-Tint mitgegeben — linear über die Quads interpoliert las das als
 *  Verlauf. Der Shader quantisiert sie je Fragment (qLvl/fTint in TERRAIN_FRAG)
 *  und dithert die Stufenkanten; hier bleibt nur die Zonen-/Segment-Tönung. */
function barrierWeightsFloor(buf: BarrierBuf, from: number, tint: number): void {
  for (let i = from; i < buf.pos.length / 3; i++) {
    const x = buf.pos[i * 3];
    const z = buf.pos[i * 3 + 2];
    const w = outerFloorSplatAt(x, z);
    buf.w0[i * 4] = w[0]; buf.w0[i * 4 + 1] = w[1]; buf.w0[i * 4 + 2] = w[2]; buf.w0[i * 4 + 3] = w[3];
    buf.w1[i * 2] = w[4]; buf.w1[i * 2 + 1] = w[5];
    buf.tint[i] = Math.max(0, Math.min(2.2, tint));
  }
}

/** Überschreibt die Fels-Rolle der zuletzt gepushten n Vertices (K2 fels-wiring):
 *  role ≠ 0 schaltet den Fragment-Shader auf das Fels-Material (rock-set-
 *  Kacheln); topY klebt die Mooskrone an die Wandkrone, contactY das Geröll-/AO-
 *  Band an den Wandkontakt. */
function barrierRock(buf: BarrierBuf, from: number, role: number, topY: number, contactY: number): void {
  for (let i = from; i < buf.pos.length / 3; i++) {
    buf.rock[i * 3] = role;
    buf.rock[i * 3 + 1] = topY;
    buf.rock[i * 3 + 2] = contactY;
  }
}

/** Segment-Länge der blockigen Kronen (m) — Pixel-art-konforme Stufen. */
const BARRIER_SEG_M = 2;

/** Eck-Jitter-Amplitude (m, K2 Restpunkt 2): schräge Facetten an Kronenkante
 *  und Außenfläche. Jitter nur nach außen (jo ∈ [0, amp]) und Y (±amp). */
export const BARRIER_JITTER_M = 0.35;

/** Jitter an einer Wand-Ecke (Koordinate entlang der Wand). Hängt an der
 *  quantisierten Eck-KOORDINATE (12,5-cm-Grid), nicht am Segment —
 *  Nachbarsegmente teilen die Ecke → rissfreie Wand, deterministisch.
 *  Export nur für den Test-Pin (Determinismus/Bounds, Reviewer #25143). */
export const cornerJitter = (a: number, salt: number): [number, number] => {
  const q = Math.round(a * 8);
  const jy = (hashR(q, salt, SEED ^ 0x51f3) - 0.5) * 2 * BARRIER_JITTER_M;
  const jo = hashR(q, salt ^ 0x3f7, SEED ^ 0x51f4) * BARRIER_JITTER_M;
  return [jy, jo];
};

const SEAM_FOG_VERT = /* glsl */ `
attribute vec4 aFogCol;
varying vec4 vFogCol;
void main() {
  vFogCol = aFogCol;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Fragment: Palettenfarbe mit Vertex-Alpha (Transparenz-Saum). TOON_HEAD wird
 *  einbezogen, damit das Mesh dieselben Atmo-Uniforms (uNightFog/uFog/…) und
 *  die Nah/Fern-Nebel-Konstanten teilt wie Terrain und Wasser (§ Atmosphäre). */
const SEAM_FOG_FRAG = /* glsl */ `
${TOON_HEAD}
varying vec4 vFogCol;
void main() {
  // Geometrie liefert die Palette bereits linear (pow 2.2) — der Renderer
  // konvertiert die Ausgabe nach sRGB, also hier KEIN zweites toLinear.
  gl_FragColor = vec4(vFogCol.rgb, vFogCol.a);
}
`;

/**
 * K3 (Lane m11-render3d-aussenboden-ring-nebel, #32212): Geometrie des
 * Naht-Nebelbands — Bodenstreifen AUSSERHALB des Wandfußes, Palettenfarbe
 * mist, Vertex-Alpha im Transparenz-Pfad = 1 zusätzlicher Draw-Call
 * (K4-Budget +0/+1). AD-R4 P1: das Band ist in 5-m-Schwaden zerlegt
 * (30 % Lücken, gehashte Alpha-Dither an der Außenkante), die Bandmitte
 * wellt ±0,3 m (9-m-Wellenlänge) — kein geschlossener Milchstreifen mehr.
 */
function buildOuterSeamFogGeometry(): THREE.BufferGeometry {
  const W = OUTER_SEAM_FOG.widthM;
  const S = OUTER_SEAM_FOG.startM;
  const y = BARRIER_FLOOR_Y_M + OUTER_SEAM_FOG.liftM;
  const rim = 0.2; // Überstand in die Ecken (kein Schlitz)
  const base = palF(OUTER_SEAM_FOG.colorPal);
  const c: [number, number, number] = [Math.pow(base[0], 2.2), Math.pow(base[1], 2.2), Math.pow(base[2], 2.2)];
  const pos: number[] = [];
  const col: number[] = [];
  // AD-R5 (Must-fix 3): Wolken-Profil mit 7 Alpha-Stufen statt 4 — der
  // Wandfuß liest als Volumen (leise → Peak → Auslaufen), nicht als ein
  // heller Streifen mit harter Parallelkante. Bandbreite unverändert
  // (widthM 1,5 m, Briefing-Korridor 1–3 m).
  const A = OUTER_SEAM_FOG.alpha;
  const steps: Array<[number, number, number, number]> = [
    [0, W * 0.1, A * 0.08, A * 0.3],
    [W * 0.1, W * 0.3, A * 0.3, A * 0.7],
    [W * 0.3, W * 0.48, A * 0.7, A * 1.0],
    [W * 0.48, W * 0.62, A * 1.0, A * 0.85],
    [W * 0.62, W * 0.76, A * 0.85, A * 0.45],
    [W * 0.76, W * 0.9, A * 0.45, A * 0.18],
    [W * 0.9, W, A * 0.18, 0],
  ];
  const quad = (
    a: [number, number, number], b: [number, number, number],
    cc: [number, number, number], d: [number, number, number],
    al: [number, number, number, number],
  ) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = [a, b, cc, d][i];
      pos.push(p[0], p[1], p[2]);
      col.push(c[0], c[1], c[2], al[i]);
    }
  };
  const F = BARRIER_FACE_M;
  // Je Seite: Schwaden vom Wandfuß nach außen, in Alpha-Stufen.
  const along: Array<(t: number, d: number) => [number, number, number]> = [
    (t, d) => [-d, y, t], // West
    (t, d) => [F + d, y, t], // Ost
    (t, d) => [t, y, F + d], // Nord
    (t, d) => [t, y, -d], // Süd
  ];
  const SEG = 5; // Schwadenlänge (m)
  const span = F + 2 * rim;
  const n = Math.ceil(span / SEG);
  for (let side = 0; side < along.length; side++) {
    const at = along[side];
    const phase = hashR(side, 0x7f1, SEED) * Math.PI * 2;
    for (let s = 0; s < n; s++) {
      const t0 = -rim + (span * s) / n;
      const t1 = -rim + (span * (s + 1)) / n;
      // AD-R4 P1: 30 % Lücken — Dunstschwaden statt durchlaufender Bahn.
      if (hashR(s, side * 31 + 0x7f2, SEED ^ 0x7e01) < OUTER_SEAM_FOG.gapRatio) continue;
      // Wellige Bandmitte (keine gerade Linie parallel zur Wand).
      const wave = OUTER_SEAM_FOG.waveM *
        Math.sin((t0 / OUTER_SEAM_FOG.waveLenM) * Math.PI * 2 + phase);
      for (let k = 0; k < steps.length; k++) {
        const [d0, d1, a0, a1] = steps[k];
        // AD-R5: Alpha entlang der Wand hashed moduliert (0,75–1,15) — der
        // Verlauf der Stufen ist nicht mehr über die ganze Wand gleich,
        // keine gerade Parallelkante zum Wandfuß.
        const aMod = 0.75 + 0.4 * hashR(s * 7 + k, side * 13 + 0x7f4, SEED ^ 0x7e03);
        // Außenkante (letzte Stufe): 1-px-Hash-Dither — jeder ~0,6-m-Abschnitt
        // bekommt gehasht Alpha 0 / 0,3 / 0,6 des Randes, damit die Kante nicht
        // als 1-px-Linie durchläuft (AD-R5: 3 → 5 Splits).
        if (k === steps.length - 1) {
          for (let m = 0; m < 5; m++) {
            const u0 = t0 + ((t1 - t0) * m) / 5;
            const u1 = t0 + ((t1 - t0) * (m + 1)) / 5;
            const hr = hashR(s * 5 + m, side * 17 + 0x7f3, SEED ^ 0x7e02);
            const aOut = hr < 0.34 ? 0 : hr < 0.67 ? a0 * 0.3 : a0 * 0.6;
            quad(at(u0, S + wave + d0), at(u1, S + wave + d0), at(u1, S + wave + d1), at(u0, S + wave + d1), [a0, a0, aOut, aOut]);
          }
        } else {
          quad(at(t0, S + wave + d0), at(t1, S + wave + d0), at(t1, S + wave + d1), at(t0, S + wave + d1), [a0 * aMod, a0 * aMod, a1 * aMod, a1 * aMod]);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("aFogCol", new THREE.BufferAttribute(new Float32Array(col), 4));
  return g;
}

/**
 * Kartenrand-Barriere + Jenseits-Kulisse als EIN Geometry im Terrain-Material
 * (gleiche Attribute aW0/aW1/aPath/aTint → Splat/Toon/Nebel 1:1 wie der Boden).
 */
function buildBarrierGeometry(part: "all" | "main" | "outer" = "all", tablet = false): THREE.BufferGeometry {
  const wantMain = part !== "outer";
  const wantOuter = part !== "main";
  const buf: BarrierBuf = { pos: [], w0: [], w1: [], tint: [], rock: [] };
  const F = BARRIER_FACE_M;
  const CROWN = BARRIER_CROWN_M;
  const floorY = BARRIER_FLOOR_Y_M;
  const deepY = floorY - 0.5; // Wände tauchen unter den Außenboden

  // Stein-Splat der Felsmauern / dunkle Totwald-Silhouette / Außenboden.
  const ROCK: [number, number, number, number, number, number] = [0, 0, 0, 0, 1, 0];
  // K3-AD-Fix (kulisse-fix-sued, AD-Runde 1): Totwald-Silhouette dunkelgrau-braun
  // (Stein + Wurzeln) statt Moos-grün — der role-3-Keep entzaubert das Backdrop,
  // die alte Moos-Wood-Mischung las als "hellgrün-gestreifte Hecke" (AD,
  // nord/overview-nachher). ZIELBILD: dunkle Baumlinie vor heller Fog-Bank.
  const WOOD: [number, number, number, number, number, number] = [0, 0, 0, 0, 0.55, 0.45];
  const GULF: [number, number, number, number, number, number] = [1, 0, 0, 0, 0, 0];

  const segs = Math.ceil(F / (tablet ? BARRIER_SEG_M * 2 : BARRIER_SEG_M));

  /** Terrain-Kontakt an der Wandposition (für das AO-/Fuß-Band an der
   *  Innenfläche) — 1,2 m innerhalb der Wand gesampelt (heightNearest = dieselbe
   *  SSOT wie Kamera/Props, keine lokale Kopie). */
  const groundContact = (axis: "x" | "z", at: number, t: number, outward: 1 | -1): number =>
    axis === "x"
      ? heightNearest(at + (outward > 0 ? -1.2 : 1.2), t)
      : heightNearest(t, at + (outward > 0 ? -1.2 : 1.2));

  /** Aufgehende Felswand entlang einer Kante: Innenfläche + Krone + Außenfläche.
   *  axis: "x" (Wand bei x=wall, verläuft entlang z) | "z" (Wand bei z=wall).
   *  K2 (kulisse-fix-sued): Segmentbreiten je Segment gehasht (1.2–2.8 m statt
   *  2-m-Rhythmus), Vertikal-Gradient je Innenface (WALL_FACE_GRAD), Krone
   *  leicht abgesetzt (Versatz entlang der Wand). */
  const wall = (axis: "x" | "z", at: number, from: number, to: number, salt: number, outward: 1 | -1) => {
    // Fels-Rolle: Wand entlang z (axis "x") → u = world.z (ROCK_ROLE_Z);
    // Wand entlang x (axis "z") → u = world.x (ROCK_ROLE_X).
    const role = axis === "x" ? ROCK_ROLE_Z : ROCK_ROLE_X;
    let t = from;
    for (let s = 0; t < to - 1e-6; s++) {
      const wSeg = WALL_SEG_WIDTH.min + (WALL_SEG_WIDTH.max - WALL_SEG_WIDTH.min) * hashR(s, salt ^ 0x51ac, SEED);
      const t0 = t;
      const t1 = Math.min(to, t + wSeg);
      t = t1;
      const h = barrierTopM(s, salt);
      const hOut = h * 0.92;
      const tint = 0.85 + 0.3 * hashR(s, salt, SEED ^ 0x51ab);
      // Eck-Jitter (K2 fels-wiring, Restpunkt 2): schräge Facetten — NUR nach
      // außen (jo ≥ 0) und in Y (±jy). Die Innenkante bleibt an der Kartengrenze
      // (BARRIER_REACH_GAP_M-Pin unverletzt); der Jitter hängt an der Eck-
      // KOORDINATE (12,5-cm-Grid), nicht am Segment → Nachbarsegmente teilen
      // die Ecken, kein Riss in der Wand.
      const [jy0, jo0] = cornerJitter(t0, salt);
      const [jy1, jo1] = cornerJitter(t1, salt);
      const hIn0 = h + jy0;
      const hIn1 = h + jy1;
      const hOut0 = hOut + jy0;
      const hOut1 = hOut + jy1;
      // Vertikal-Gradient (kulisse-fix-sued, G5 war INVERTIERT): Fuß dunkler,
      // Krone heller.
      const tintFoot = tint * WALL_FACE_GRAD.foot;
      const tintTop = tint * WALL_FACE_GRAD.top;
      // Kronen-Versatz: variable Kronentiefe je Segment (kulisse-fix-sued, jagt
      // die Außen-Silhouette) + Eck-Jitter (fels-wiring K2) auf derselben
      // Außenkante; Innenkante bleibt bündig — keine Schlitze.
      const crownDepth = CROWN * (0.82 + 0.36 * hashR(s, salt, SEED ^ 0x51ad));
      if (axis === "x") {
        const x = at;
        const mark = buf.pos.length / 3;
        // Innenfläche (Normale −outward·x → zur Karte), Gradient unten→oben,
        // x UNVERÄNDERT (Reach-Pin)
        barrierQuad(buf, [x, deepY, t0], [x, deepY, t1], [x, hIn1, t1], [x, hIn0, t0], [-outward, 0, 0], [tintFoot, tintFoot, tintTop, tintTop]);
        barrierWeights(buf, mark, ROCK);
        barrierRock(buf, mark, role, h, groundContact(axis, at, (t0 + t1) / 2, outward));
        const mark2 = buf.pos.length / 3;
        // Krone (nach außen, leicht abfallend + Jitter) + Außenfläche
        barrierQuad(buf, [x, hIn0, t0], [x, hIn1, t1], [x + outward * (crownDepth + jo1), hOut1, t1], [x + outward * (crownDepth + jo0), hOut0, t0], [0, 1, 0], tint);
        barrierWeights(buf, mark2, ROCK);
        barrierRock(buf, mark2, role, h, hOut - 0.2); // Krone: kein Fuß-Band
        const xo = x + outward * crownDepth;
        const mark3 = buf.pos.length / 3;
        barrierQuad(buf, [x + outward * (crownDepth + jo0), hOut0, t0], [x + outward * (crownDepth + jo1), hOut1, t1], [xo, deepY, t1], [xo, deepY, t0], [outward, 0, 0], tint);
        barrierWeights(buf, mark3, ROCK);
        barrierRock(buf, mark3, role, hOut, deepY);
      } else {
        const z = at;
        const mark = buf.pos.length / 3;
        // Innenfläche — z UNVERÄNDERT (Reach-Pin), Gradient unten→oben
        barrierQuad(buf, [t0, deepY, z], [t1, deepY, z], [t1, hIn1, z], [t0, hIn0, z], [0, 0, -outward], [tintFoot, tintFoot, tintTop, tintTop]);
        barrierWeights(buf, mark, ROCK);
        barrierRock(buf, mark, role, h, groundContact(axis, at, (t0 + t1) / 2, outward));
        const zo = z + outward * crownDepth;
        const mark2 = buf.pos.length / 3;
        // Krone (nach außen, leicht abfallend) — extends in z (K1-Geometrie-Fix
        // fels-wiring: vorher vertikales Quad in der Wandebene, extends entlang x).
        barrierQuad(buf, [t0, hIn0, z], [t1, hIn1, z], [t1, hOut1, zo + outward * jo1], [t0, hOut0, zo + outward * jo0], [0, 1, 0], tint);
        barrierWeights(buf, mark2, ROCK);
        barrierRock(buf, mark2, role, h, hOut - 0.2);
        const mark3 = buf.pos.length / 3;
        barrierQuad(buf, [t0, hOut0, zo + outward * jo0], [t1, hOut1, zo + outward * jo1], [t1, deepY, zo], [t0, deepY, zo], [0, 0, outward], tint);
        barrierWeights(buf, mark3, ROCK);
        barrierRock(buf, mark3, role, hOut, deepY);
      }
    }
  };

  // Felsmauern N (z=128, Krone nach +z), E (x=128, +x), W (x=0, −x).
  // Jede Wand überragt die Ecken um die Kronentiefe → geschlossener Ring.
  if (wantMain) {
  wall("z", F, -CROWN, F + CROWN, 0x11e1, 1);
  wall("x", F, -CROWN, F + CROWN, 0x22e2, 1);
  wall("x", 0, -CROWN, F + CROWN, 0x33e3, -1);

  // Südklippe: Steilface bei z=0 (von oben bis auf den Außenboden), Normale
  // nach −z (sichtbar von außen — der Spiel-Kamera-Standpunkt am Südrand).
  // K1 (kulisse-fix-sued): per-Vertex-Gradient statt Segment-Flat-Tint — Fuß
  // ~0.3 (nass/Schatten), Kronennähe ~0.7 (AD-R1a: Tint-Band auseinanderziehen,
  // Gate G1 faceGradient ≥ 0.12) + dunkle Lip-Bande (G2).
  for (let s = 0; s < segs; s++) {
    const x0 = (F * s) / segs;
    const x1 = (F * (s + 1)) / segs;
    const hv = hashR(s, 0x44e4, SEED ^ 0x9a77c);
    // Südklippe dunkel (Schattenseite, liest als Fels im Moorwasser-Schatten):
    // Grundgradient 0.3 (Fuß) → 0.7 (Krone), je Segment gehasht (±0.10 — AD-Fix
    // Runde 1: mechanische Gleichförmigkeit brechen; die Foot/Crown-DIFFERENZ
    // (G1) bleibt unverändert, nur das Absolutniveau variiert je Segment).
    const tintFoot = SOUTH_FACE_TINT.foot + 0.2 * hv - 0.1;
    const tintCrown = SOUTH_FACE_TINT.crown + 0.2 * hv - 0.1;
    const mark = buf.pos.length / 3;
    barrierQuad(
      buf,
      [x0, deepY, 0],
      [x1, deepY, 0],
      [x1, 0.6, 0],
      [x0, 0.6, 0],
      [0, 0, -1],
      [tintFoot, tintFoot, tintCrown, tintCrown],
    );
    barrierWeights(buf, mark, ROCK);
    // Fels (K2): Krone an der Lippe (0.6), Fuß-/AO-Band am Kontakt zum
    // Moorwasser (floorY) — Wand entlang x → ROCK_ROLE_X.
    barrierRock(buf, mark, ROCK_ROLE_X, 0.6, floorY);
  }

  // K1 (kulisse-fix-sued, AD-R1a): dunkle Lip-Bande unter der Kronenkante —
  // dünnes Band y ∈ [0.42, 0.6] mit Tint ~0.2, 0.02 m VOR der Face (−z, kein
  // Z-Fighting). Gate G2 lipKante ≥ 0.08.
  {
    const mark = buf.pos.length / 3;
    barrierQuad(
      buf,
      [0, SOUTH_LIP_BAND.yMin, -0.02],
      [F, SOUTH_LIP_BAND.yMin, -0.02],
      [F, SOUTH_LIP_BAND.yMax, -0.02],
      [0, SOUTH_LIP_BAND.yMax, -0.02],
      [0, 0, -1],
      SOUTH_LIP_BAND.tint,
    );
    barrierWeights(buf, mark, ROCK);
    barrierRock(buf, mark, ROCK_ROLE_X, SOUTH_LIP_BAND.yMax, floorY);
  }
  }

  // K1 (kulisse-fix-sued): Süd-Moor-Bäume ENTFERNT (AD-Entscheidung (b),
  // 30.11.) — strukturelle Decke: L3-Sicherheits-Pin 5,0 m vs. für eine
  // lesbare Lippen-Kreuzung nötige 5,9 m Kronenhöhe bei z=−4 (Baum-Decken-
  // analyse, Lane-Doku). Süd zeigt nur Klippe + Lip-Bande + Nassband +
  // Moorwasser; das Totwald-Backdrop (bgIn, hinten) bleibt.
  // Totwald-Silhouette (alle 4 Seiten, inkl. Süden — hinter dem Außenboden).
  const bgIn = F + CROWN + BACKDROP_GAP_M;
  const bgOut = bgIn + BACKDROP_CROWN_M;
  const bgSegs = Math.ceil((F + 2 * (CROWN + BACKDROP_CROWN_M)) / (tablet ? BARRIER_SEG_M * 2 : BARRIER_SEG_M));
  const backdrop = (axis: "x" | "z", at: number, outward: 1 | -1) => {
    const span0 = -(CROWN + BACKDROP_CROWN_M);
    const span1 = F + CROWN + BACKDROP_CROWN_M;
    for (let s = 0; s < bgSegs; s++) {
      const t0 = span0 + ((span1 - span0) * s) / bgSegs;
      const t1 = span0 + ((span1 - span0) * (s + 1)) / bgSegs;
      const h = backdropTopM(s, axis === "x" ? 0x55e5 : 0x66e6);
      const hOut = h * 0.94;
      // K3 (kulisse-fix-sued, R3): 0.38+0.14h → 0.24+0.10h — dunklerer,
      // geschlossener Waldrand (Gate G6, Overview-Scan).
      const tint = 0.24 + 0.1 * hashR(s, axis === "x" ? 0x77e7 : 0x88e8, SEED ^ 0x3ec01);
      // K3-AD-Fix Runde 2 (kulisse-fix-sued): die Kronen-OBERSEITEN (Up-Normale,
      // Toon mid 1.45, fog-kept) lasen aus dem Norden als weiße Horizontal-
      // streifen der "Hecke" — das Backdrop ist eine Baumlinie, ihre Olympic-
      // Fläche muss ebenso dunkel sein wie die Face (×0.5).
      const crownTint = tint * 0.35;
      if (axis === "x") {
        const mark = buf.pos.length / 3;
        barrierQuad(buf, [at, deepY, t0], [at, deepY, t1], [at, h, t1], [at, h, t0], [-outward, 0, 0], tint);
        barrierWeights(buf, mark, WOOD);
        barrierRock(buf, mark, ROCK_ROLE_BACKDROP, h, deepY);
        const mark2 = buf.pos.length / 3;
        barrierQuad(buf, [at, h, t0], [at, h, t1], [at + outward * BACKDROP_CROWN_M, hOut, t1], [at + outward * BACKDROP_CROWN_M, hOut, t0], [0, 1, 0], crownTint);
        barrierWeights(buf, mark2, WOOD);
        barrierRock(buf, mark2, ROCK_ROLE_BACKDROP, h, deepY);
        const xo = at + outward * BACKDROP_CROWN_M;
        const mark3 = buf.pos.length / 3;
        barrierQuad(buf, [xo, hOut, t0], [xo, hOut, t1], [xo, deepY, t1], [xo, deepY, t0], [outward, 0, 0], tint);
        barrierWeights(buf, mark3, WOOD);
        barrierRock(buf, mark3, ROCK_ROLE_BACKDROP, h, deepY);
      } else {
        const mark = buf.pos.length / 3;
        barrierQuad(buf, [t0, deepY, at], [t1, deepY, at], [t1, h, at], [t0, h, at], [0, 0, -outward], tint);
        barrierWeights(buf, mark, WOOD);
        barrierRock(buf, mark, ROCK_ROLE_BACKDROP, h, deepY);
        const zo = at + outward * BACKDROP_CROWN_M;
        const mark2 = buf.pos.length / 3;
        // Krone extends in z (K1-Geometrie-Fix fels-wiring, wie wall()-axis-"z");
        // crownTint (kulisse-fix-sued R2): Kronen-Oberseiten dunkel gegen
        // Weißstreifen-Leseart der "Hecke".
        barrierQuad(buf, [t0, h, at], [t1, h, at], [t1, hOut, zo], [t0, hOut, zo], [0, 1, 0], crownTint);
        barrierWeights(buf, mark2, WOOD);
        barrierRock(buf, mark2, ROCK_ROLE_BACKDROP, h, deepY);
        const mark3 = buf.pos.length / 3;
        barrierQuad(buf, [t0, hOut, zo], [t1, hOut, zo], [t1, deepY, zo], [t0, deepY, zo], [0, 0, outward], tint);
        barrierWeights(buf, mark3, WOOD);
        barrierRock(buf, mark3, ROCK_ROLE_BACKDROP, h, deepY);
      }
    }
  };
  if (wantOuter) backdrop("x", bgIn, 1);
  // K3 (kulisse-fix-sued): W-Backdrop auf die KARTENGRENZE x=0 stellen —
  // bgIn = F + CROWN + BACKDROP_GAP_M = 135.6 ist nur für N/O korrekt
  // (Kartengrenze bei F=128); für W (Kartengrenze 0) wäre −(CROWN+GAP) = −7.6.
  // Vorher stand das W-Jenseits 128 m zu weit weg (im vollen Nebel, G6 −0.008).
  // S bewusst AUF −bgIn lassen: ein nahes S-Backdrop würde aus der Süd-Game-
  // Kamera mit seinen Kronen-Oberseiten ein dunkles Band ÜBER den Lip legen
  // (Rechnung Lane-Doku kulisse-kante-sued) — der Süden bekommt stattdessen
  // die eigenen Moor-Bäume (R1b oben).
  if (wantOuter) backdrop("x", -(CROWN + BACKDROP_GAP_M), -1);
  if (wantOuter) backdrop("z", bgIn, 1);
  // K3 (kulisse-fix-sued, G6): Nebelhorizont-Bahn HINTER dem N-Backdrop
  // (role 4, flache uFog-Bahn ohne Distanznebel). Höhe so, dass die fogRef-
  // Strahlen der Probe (z=160, y=16 → Ray-Höhe ~20 m an z=FOG_BANK_Z) die
  // Bahn treffen; nur Nord, weil die Overview-Kamera von O nach W blickt und
  // W/E-Referenzen außerhalb des Frames liegen (nachher2-Befund).
  // AD-Fix Runde 1: Spannweite auf die fogRef-Abdeckung begrenzt (x 4–96,
  // vorher −8–140 — las als harte geometrische Fläche in der Overview) und
  // die Oberkante um 8 % abgedunkelt (weiche Kante gegen den Himmel; an der
  // Ray-Höhe ~20 m bleiben ~97 % des Gains → G6 bleibt).
  // K2 (aussenflaeche-tint): die Nebelhorizont-Bahn bekommt eine GEZACKTE
  // Oberkante (20,8–24,2 m, Mittel 22 → FOG_BANK_TOP_M bleibt) und gehashte
  // Segment-Gains statt einer glatten blaugrauen Platte (AD-Must-fix 5:
  // „plane blaue Gradient-Platte mit Gras-Silhouetten"). Die Unterkante bleibt
  // auf deepY, die fogRef-Strahlen (Ray-Höhe ~20 m) treffen weiter die Bahn.
  if (wantOuter) {
    const bz = FOG_BANK_Z_M;
    const bx0 = 4;
    const bx1 = 96;
    const segN = Math.ceil((bx1 - bx0) / 5);
    for (let s = 0; s < segN; s++) {
      const x0 = bx0 + ((bx1 - bx0) * s) / segN;
      const x1 = bx0 + ((bx1 - bx0) * (s + 1)) / segN;
      const topY = 20.8 + 3.4 * hashR(s, 0xf09a, SEED ^ 0x2ab1);
      const gain = FOG_BANK_GAIN * (0.94 + 0.1 * hashR(s, 0xf09b, SEED ^ 0x2ab2));
      const mark = buf.pos.length / 3;
      barrierQuad(buf, [x0, deepY, bz], [x1, deepY, bz], [x1, topY, bz], [x0, topY, bz], [0, 0, -1],
        [gain, gain, gain * 0.92, gain * 0.92]);
      barrierWeights(buf, mark, WOOD);
      barrierRock(buf, mark, ROCK_ROLE_FOG_BANK, topY, deepY);
    }
  }
  if (wantOuter) backdrop("z", -bgIn, -1);

  // Außenboden: 3 abstandsabhängige Tint-Zonen (K2 aussenflaeche-tint) als
  // konzentrische Ringe ab der Kartengrenze (±600 m, y = −6,5 m). Harte Stufen
  // (je Ring eine flache Quart-Fläche, keine Gradienten) — die Overview liest
  // dadurch Gelände-Terrassen statt einer Fläche (Vorher: 41,4 % Einheitsband).
  // Zusätzlich je Segment (±16 % Tint, 4–24 m Flecken) eine gehashte Stufe:
  // Torf-/Wasserflecken-Muster statt glatter Fläche. Liegt UNTER den Wänden
  // (Außenflächen tauchen bis deepY) → keine Schlitze.
  if (wantMain) {
  const E = VOID_FLOOR_EXTENT_M;
  const zoneEdge = [0, ...OUTER_FLOOR_ZONES.map((z) => z.toM)];
  // K4: Flecken-Streuung je Zone — der Nahsaum (breiteste sichtbare Fläche)
  // verträgt die stärkste Verwitterung, die Ferne bleibt ruhig (sonst zerfallen
  // die Töne in Flecken unter der 0,02-%-Messfläche).
  // AD-R4 (Versuch 2): quadweise Streuung fast aus — sie lief als parallele
  // Ring-Streifen zur Wand ("Wellblech"). Die organischen Flecken kommen aus
  // outerFloorTintMulAt (gequanteltes 5,5-m-Rauschen, 2-D-Patches).
  const FLOOR_PATCH_JITTER = [0.06, 0.06, 0.05] as const;
  // K2-Nachbesserung (Ring-Nebel): RADIALE Unterteilung. Vorher war jede Zone
  // EIN 580 m tiefer Streifen — die Flecken liefen nur LÄNGS der Kante und
  // bildeten parallele Bänder (AD-R1-Kritik "Wellblech"). Jetzt liegen die
  // sichtbaren Ringe (0–20 m) auf 2–3 m und die ferne Ebene (20–600 m) auf
  // wachsenden Ringen; zusammen mit dem Weltkoordinaten-Rauschen entstehen
  // 2-D-Flecken auf der ganzen Außenfläche.
  const zoneRings = [
    [0, 2, 4, 6, 8, 10], // Nahsaum 0–10 m, 2-m-Ringe
    [10, 13, 16.5, 20], // Terrasse 10–20 m, 3,5-m-Ringe
    [20, 26, 34, 45, 60, 80, 105, 140, 185, 245, 325, 430, E], // ferne Senke
  ] as const;
  for (let zi = 0; zi < OUTER_FLOOR_ZONES.length; zi++) {
    const tint = OUTER_FLOOR_ZONES[zi].tint;
    const segM = tablet ? (zi === 0 ? 12 : zi === 1 ? 24 : 64) : (zi === 0 ? 2 : zi === 1 ? 3 : 12);
    const rings = zoneRings[zi];
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const a = rings[ri];
      const b = Math.min(E, rings[ri + 1]);
      // Süd-Nahsaum endet am Nassband (K1): z ∈ [−3, 0] bleibt dem Gradient.
      const southZ1 = zi === 0 ? SOUTH_WET_BAND.zMin : -a;
      const strips: Array<[number, number, number, number, number]> = [
        [-b, -b, -a, F + b, 0x70a1], // West
        [F + a, -b, F + b, F + b, 0x70a2], // Ost
        [-a, F + a, F + a, F + b, 0x70a3], // Nord
        [-a, -b, F + a, southZ1, 0x70a4], // Süd
      ];
    for (const [x0, z0, x1, z1, salt] of strips) {
      const alongZ = z1 - z0 >= x1 - x0;
      const lo = alongZ ? z0 : x0;
      const hi = alongZ ? z1 : x1;
      const n = Math.max(1, Math.ceil((hi - lo) / segM));
      for (let s = 0; s < n; s++) {
        const t0 = lo + ((hi - lo) * s) / n;
        const t1 = lo + ((hi - lo) * (s + 1)) / n;
        const q = Math.round(t0 * 4);
        const q2 = Math.round(t0 * 8);
        // K2: zusätzlich je 2–3-m-Quadrat ein gehashter Ton-Splitter (Mottling
        // wie Kies/Moos, 10–15 px) — bricht die Restfläche unter dem 0,02-%-Raster.
        const speck = 1 + 0.02 * (2 * hashR(q2, salt ^ 0x5a, SEED ^ 0x70f2) - 1);
        // AD-R5 (Must-fix 2): je Quad eine zweite, gröbere Sub-Tint-Stufe
        // (±5 %) — die großen Fern-Quads standen sonst als einfarbige Platten.
        const sub = 1 + 0.12 * (2 * hashR(q, salt ^ 0x5c, SEED ^ 0x70f3) - 1);
        // AD-R5: Quad-Jitter 0,02/0,03 → 0,06/0,05 (sichtbare, aber gedämpfte
        // Tonflecken je Ring-Quad statt einer einfarbigen Zonenfläche).
        const step = tint * speck * sub * (1 + FLOOR_PATCH_JITTER[zi] * (2 * hashR(q, salt, SEED ^ 0x70f1) - 1));
        const mark = buf.pos.length / 3;
        if (alongZ) {
          barrierQuad(buf, [x0, floorY, t0], [x1, floorY, t0], [x1, floorY, t1], [x0, floorY, t1], [0, 1, 0], step);
        } else {
          barrierQuad(buf, [t0, floorY, z0], [t1, floorY, z0], [t1, floorY, z1], [t0, floorY, z1], [0, 1, 0], step);
        }
        // K2 (Ring-Nebel): Splat-Mischung + Tint-Flecken PRO VERTEX aus der
        // Weltkoordinate — Torf/Moos/Fels-Polster statt EINER Silt-Füllung.
        barrierWeightsFloor(buf, mark, step);
        // K2: Rolle 3 = fog-reduziert — sonst komprimiert der Distanznebel die
        // Tint-Stufen in EINE Luma-Band (Vorher: 41 % Einheitsband) und die
        // Zonierung wäre unsichtbar. applyMist bleibt unangetastet.
        // K1 (Ring-Nebel): eigene Rolle 6 — Shader-Pfad identisch Rolle 3,
        // nur die ?dbg=floor-Maske der Probe trennt Außenboden von der Kulisse.
        barrierRock(buf, mark, ROCK_ROLE_OUTER_FLOOR, floorY, floorY);
      }
    }
    }
  }
  }
  // K2 (aussenflaeche-tint): Nebelbank als EIN Parameter (OUTER_FOG_BANK) —
  // senkrechte uFog-Bahn (Rolle 4) mit GEZACKTER Oberkante, 24 m hinter der
  // Kante (im Sichtband der Overview) und HINTER der Kamm-Reihe bei 16 m:
  // dunkle Kämme vor heller Nebelwand, dahinter weitere Kamm-Kronen (34/62 m).
  // ApplyMist bleibt unangetastet — nur der Rolle-4-Pfad wird genutzt.
  if (wantOuter) {
    const bank = OUTER_FOG_BANK;
    const span = 36; // Überstand über die Ecken (geschlossener Ring)
    // K4-Nachbesserung: zwei Nebel-Ebenen (24 m hell, 30 m gedämpft) —
    // zwei getrennte Helligkeits-Planes statt EINER Platte (Gate G2/G3).
    const layers = [
      { atM: bank.atM, hMin: bank.hMinM, hMax: bank.hMaxM, gain: bank.gain, salt: 0xf1a0 },
      { atM: bank.backAtM, hMin: bank.backHMinM, hMax: bank.backHMaxM, gain: bank.backGain, salt: 0xf2a0 },
    ];
    for (const layer of layers) {
      const sides: Array<["x" | "z", number, 1 | -1, number]> = [
        ["x", -layer.atM, -1, layer.salt + 1], // West, Blick +x
        ["x", F + layer.atM, 1, layer.salt + 2], // Ost, Blick −x
        ["z", F + layer.atM, 1, layer.salt + 3], // Nord, Blick −z
        ["z", -layer.atM, -1, layer.salt + 4], // Süd, Blick +z
      ];
      for (const [axis, at, outward, salt] of sides) {
        const from = -layer.atM - span;
        const to = F + layer.atM + span;
        const n = Math.ceil((to - from) / 5);
        for (let s = 0; s < n; s++) {
          const t0 = from + ((to - from) * s) / n;
          const t1 = from + ((to - from) * (s + 1)) / n;
          const h = layer.hMin + (layer.hMax - layer.hMin) * hashR(s, salt, SEED ^ 0xf1b1);
          const top = floorY + h;
          const gain = layer.gain * (0.94 + 0.12 * hashR(s, salt ^ 0x11, SEED ^ 0xf1b2));
          const view: [number, number, number] = axis === "x" ? [-outward, 0, 0] : [0, 0, -outward];
          const mark = buf.pos.length / 3;
          if (axis === "x") {
            barrierQuad(buf, [at, floorY, t0], [at, floorY, t1], [at, top, t1], [at, top, t0], view, gain);
          } else {
            barrierQuad(buf, [t0, floorY, at], [t1, floorY, at], [t1, top, at], [t0, top, at], view, gain);
          }
          barrierWeights(buf, mark, WOOD);
          barrierRock(buf, mark, ROCK_ROLE_FOG_BANK, top, floorY);
        }
      }
    }
  }
  // K1 (kulisse-fix-sued): Nassband am Klippenfuß — nahe zur Klippe dunkel
  // (nass, Gate G4 wetNear z=−1.2), zum Moorwasser hin aufhellend.
  if (wantMain) {
    const mark = buf.pos.length / 3;
    barrierQuad(
      buf,
      [0, floorY, SOUTH_WET_BAND.zMin],
      [F, floorY, SOUTH_WET_BAND.zMin],
      [F, floorY, SOUTH_WET_BAND.zMax],
      [0, floorY, SOUTH_WET_BAND.zMax],
      [0, 1, 0],
      [SOUTH_WET_BAND.tintFar, SOUTH_WET_BAND.tintFar, SOUTH_WET_BAND.tintNear, SOUTH_WET_BAND.tintNear],
    );
    barrierWeights(buf, mark, GULF);
    // K1 (kulisse-fix-sued): role 3 — fog-reduziert (BACKDROP_FOG_KEEP), damit
    // der Nass-Gradient in der Overview die Distanz-Fog-Kompression übersteht
    // (Gate G4 wetBand, nachher2: Δ 0.01 trotz Tint 0.17 vs 0.85).
    barrierRock(buf, mark, ROCK_ROLE_BACKDROP, floorY, floorY);
  }

  // K2 (aussenflaeche-tint): Kamm-/Klippensilhouetten auf dem Außenring —
  // zwei gehashte Kamm-Reihen je Seite, gezackte Krone + mesa-artige Deckfläche
  // (aus der Overview als Plateau sichtbar). Rolle 3 = fog-reduziert; die
  // Abdeckung des Außenbodens bleibt sonst unangetastet.
  if (wantOuter) {
  const ridgeRow = (
    axis: "x" | "z",
    at: number,
    from: number,
    to: number,
    salt: number,
    outward: 1 | -1,
    row: (typeof OUTER_RIDGE_ROWS)[number],
  ) => {
    // AD-Runde 1, Must-fix 4 („keine Oberflächenstruktur"): die Kämme laufen
    // über den FELS-Pfad (Rolle 1/2, triplanar Wandtextur + Mooskrone + AO-Fuß)
    // statt als flache GULF-Füllfläche — Stein-/Schichtstruktur statt Pappe.
    const ridgeRole = ROCK_ROLE_OUTER_RIDGE;
    // AD-Runde 3-Fix: variable Blockbreiten statt festem 3,2-m-Raster — die
    // Kamm-„Platten" haben jetzt unterschiedliche Footprints (Schindel-Effekt weg).
    const W = OUTER_RIDGE_WIDTH;
    let s = 0;
    for (let tc = from; tc < to; s++) {
      const w = W.min + (W.max - W.min) * hashR(s, salt ^ 0x41, SEED ^ 0x6b40);
      const t0 = tc;
      const t1 = Math.min(to, tc + w);
      tc = t1;
      // AD-Runde 3: Lücken — die Reihe ist eine Hügelkette, keine Mauer.
      if (hashR(s, salt ^ 0x5c, SEED ^ 0x6b2a) < OUTER_RIDGE_GAP) continue;
      // AD-Runde 1 („Wellblech-Rhythmus"): jede Reihe wird in einzelne Hügel
      // zerlegt — ~1/3 der Segmente sind Senken (Höhe ×0,35), die Kamm-Linie
      // bricht damit auf und läuft nicht als Sägezahn durch.
      const hh = hashR(s, salt, SEED ^ 0x6b1c);
      // AD-Runde 2 (Must-fix 2): Senken bis 0,4× statt 0,35× der Reihe — der
      // Sockel bleibt geschlossen, die Kette reißt nicht in schwarze Lücken.
      const hNotch = hh < 0.34 ? 0.6 : 1;
      const h = (row.hMinM + (row.hMaxM - row.hMinM) * hh) * hNotch;
      // Streuung je Reihe (AD-R4): die nahen Reihen bleiben vor dem freien
      // Außenbodenband, nur die fernen Kämme streuen weit.
      const dJit = (hashR(s, salt ^ 0x77, SEED ^ 0x6b1e) - 0.5) * 2 * row.driftM;
      const depth = row.depthM * (0.6 + 1.0 * hashR(s, salt ^ 0x88, SEED ^ 0x6b1f));
      const at0 = at + dJit;
      // AD-Runde 3-Fix: Neigung als WINKEL (2–8°, mit der Höhe skaliert) statt
      // fester ±4,5 m — hohe Kämme kippen stärker, flache Felsnasen kaum; die
      // beiden Kronen-Ecken bekommen zusätzlichen Jitter (0,15–0,3 m). Dadurch
      // variieren Silhouette UND Lichtneigung je Block (kein Einheits-Rhombus).
      const tl = OUTER_RIDGE_TILT_DEG;
      const tiltDeg = tl.min + (tl.max - tl.min) * hashR(s, salt ^ 0xcc, SEED ^ 0x6b2b);
      const tiltSign = hashR(s, salt ^ 0xcd, SEED ^ 0x6b2c) < 0.5 ? -1 : 1;
      const leanBase = at0 + tiltSign * Math.tan((tiltDeg * Math.PI) / 180) * h;
      const leanA = leanBase + (hashR(s, salt ^ 0xce, SEED ^ 0x6b2d) - 0.5) * 0.6;
      const leanB = leanBase + (hashR(s, salt ^ 0xcf, SEED ^ 0x6b2e) - 0.5) * 0.6;
      const faceTint = row.faceTint * (0.85 + 0.3 * hashR(s, salt ^ 0x99, SEED ^ 0x6b20));
      // AD-R4 P3: Deckflächen-Tint nur auf jeder dritten Platte (Hash) — sonst
      // wiederholt sich die helle Kante auf jeder Platte ("Barcode").
      const crestTint = hashR(s, salt ^ 0xab, SEED ^ 0x6b22) < 0.34
        ? row.crestTint * (0.85 + 0.3 * hashR(s, salt ^ 0xaa, SEED ^ 0x6b21))
        : 1;
      if (axis === "x") {
        // Kamm-Face zur Karte (+x bei West-Kamm), Deckfläche nach außen
        const mark = buf.pos.length / 3;
        barrierQuad(buf, [at0, floorY, t0], [at0, floorY, t1], [leanB, floorY + h, t1], [leanA, floorY + h, t0], [-outward, 0, 0], faceTint);
        barrierWeights(buf, mark, ROCK);
        barrierRock(buf, mark, ridgeRole, floorY + h, floorY);
        const mark2 = buf.pos.length / 3;
        barrierQuad(
          buf,
          [leanA, floorY + h, t0],
          [leanB, floorY + h, t1],
          [leanB + outward * depth, floorY + h * 0.7, t1],
          [leanA + outward * depth, floorY + h * 0.7, t0],
          [0, 1, 0],
          crestTint,
        );
        barrierWeights(buf, mark2, ROCK);
        barrierRock(buf, mark2, ridgeRole, floorY + h, floorY);
      } else {
        const mark = buf.pos.length / 3;
        barrierQuad(buf, [t0, floorY, at0], [t1, floorY, at0], [t1, floorY + h, leanB], [t0, floorY + h, leanA], [0, 0, -outward], faceTint);
        barrierWeights(buf, mark, ROCK);
        barrierRock(buf, mark, ridgeRole, floorY + h, floorY);
        const mark2 = buf.pos.length / 3;
        barrierQuad(
          buf,
          [t0, floorY + h, leanA],
          [t1, floorY + h, leanB],
          [t1, floorY + h * 0.7, leanB + outward * depth],
          [t0, floorY + h * 0.7, leanA + outward * depth],
          [0, 1, 0],
          crestTint,
        );
        barrierWeights(buf, mark2, ROCK);
        barrierRock(buf, mark2, ridgeRole, floorY + h, floorY);
      }
    }
  };
  for (let ri = 0; ri < OUTER_RIDGE_ROWS.length; ri++) {
    const row = OUTER_RIDGE_ROWS[ri];
    const pad = 24;
    const lo = -row.distM - pad;
    const hi = F + row.distM + pad;
    const salt = 0x6d00 + ri * 0x10;
    ridgeRow("x", -row.distM, lo, hi, salt + 1, -1, row); // West (Face +x)
    ridgeRow("x", F + row.distM, lo, hi, salt + 2, 1, row); // Ost (Face −x)
    ridgeRow("z", F + row.distM, lo, hi, salt + 3, 1, row); // Nord (Face −z)
    ridgeRow("z", -row.distM, lo, hi, salt + 4, -1, row); // Süd (Face +z)
  }
  }

  // AD-Runde 3: gestreute Felsblöcke/Geröll auf dem Außenboden — Abstand und
  // Größe je Block gehasht (KEINE Reihe), dadurch bricht die plane Bodenfläche
  // in Felsnasen und Schutt (Detaildichte in 1×, nicht erst bei 4×). Rolle 5
  // wie die Kämme (Ambient-Untergrenze, keine schwarzen Löcher).
  if (wantOuter) {
    const O = OUTER_OUTCROPS;
    const pad = 40;
    const lo = -O.maxDistM - pad;
    const hi = F + O.maxDistM + pad;
    const sides: Array<["x" | "z", 1 | -1, number]> = [
      ["x", -1, 0x0c01], // West
      ["x", 1, 0x0c02], // Ost
      ["z", 1, 0x0c03], // Nord
      ["z", -1, 0x0c04], // Süd
    ];
    for (const [axis, outward, salt] of sides) {
      const n = Math.ceil((hi - lo) / O.segM);
      for (let s = 0; s < n; s++) {
        if (hashR(s, salt, SEED ^ 0x0c11) >= O.perSeg) continue;
        const t0 = lo + ((hi - lo) * s) / n;
        const w = O.wMinM + (O.wMaxM - O.wMinM) * hashR(s, salt ^ 0x31, SEED ^ 0x0c12);
        const t1 = t0 + w;
        const dist = O.minDistM + (O.maxDistM - O.minDistM) * hashR(s, salt ^ 0x32, SEED ^ 0x0c13);
        const h = O.hMinM + (O.hMaxM - O.hMinM) * hashR(s, salt ^ 0x33, SEED ^ 0x0c14);
        const depth = O.depthMinM + (O.depthMaxM - O.depthMinM) * hashR(s, salt ^ 0x34, SEED ^ 0x0c15);
        const faceTint = O.faceTint * (0.85 + 0.3 * hashR(s, salt ^ 0x35, SEED ^ 0x0c16));
        const crestTint = O.crestTint * (0.85 + 0.3 * hashR(s, salt ^ 0x36, SEED ^ 0x0c17));
        const at = outward > 0 ? F + dist : -dist;
        // AD-Runde 3: auch die Blöcke sind geneigt (kein Boxenstapel).
        const lean = at + (hashR(s, salt ^ 0x37, SEED ^ 0x0c18) - 0.5) * OUTER_RIDGE_LEAN_M;
        const mark = buf.pos.length / 3;
        if (axis === "x") {
          barrierQuad(
            buf,
            [at, floorY, t0],
            [at, floorY, t1],
            [lean, floorY + h, t1],
            [lean, floorY + h, t0],
            [-outward, 0, 0],
            faceTint,
          );
          barrierWeights(buf, mark, ROCK);
          barrierRock(buf, mark, ROCK_ROLE_OUTER_RIDGE, floorY + h, floorY);
          const mark2 = buf.pos.length / 3;
          barrierQuad(
            buf,
            [lean, floorY + h, t0],
            [lean, floorY + h, t1],
            [lean + outward * depth, floorY + h * 0.55, t1],
            [lean + outward * depth, floorY + h * 0.55, t0],
            [0, 1, 0],
            crestTint,
          );
          barrierWeights(buf, mark2, ROCK);
          barrierRock(buf, mark2, ROCK_ROLE_OUTER_RIDGE, floorY + h, floorY);
        } else {
          barrierQuad(
            buf,
            [t0, floorY, at],
            [t1, floorY, at],
            [t1, floorY + h, lean],
            [t0, floorY + h, lean],
            [0, 0, -outward],
            faceTint,
          );
          barrierWeights(buf, mark, ROCK);
          barrierRock(buf, mark, ROCK_ROLE_OUTER_RIDGE, floorY + h, floorY);
          const mark2 = buf.pos.length / 3;
          barrierQuad(
            buf,
            [t0, floorY + h, lean],
            [t1, floorY + h, lean],
            [t1, floorY + h * 0.55, lean + outward * depth],
            [t0, floorY + h * 0.55, lean + outward * depth],
            [0, 1, 0],
            crestTint,
          );
          barrierWeights(buf, mark2, ROCK);
          barrierRock(buf, mark2, ROCK_ROLE_OUTER_RIDGE, floorY + h, floorY);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute("aW0", new THREE.Float32BufferAttribute(buf.w0, 4));
  g.setAttribute("aW1", new THREE.Float32BufferAttribute(buf.w1, 2));
  g.setAttribute("aPath", new THREE.Float32BufferAttribute(new Float32Array(buf.pos.length / 3), 1));
  g.setAttribute("aTint", new THREE.Float32BufferAttribute(buf.tint, 1));
  g.setAttribute("aRock", new THREE.Float32BufferAttribute(buf.rock, 3));
  const buv: number[] = [];
  for (let i = 0; i < buf.pos.length; i += 3) {
    buv.push(buf.pos[i] / FIELD_M, buf.pos[i + 2] / FIELD_M);
  }
  g.setAttribute("uv", new THREE.Float32BufferAttribute(buv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Boden-Apron ausserhalb der Kartengrenze fuer die Spielkamera: setzt das
 * Gelaende an den Feldkanten mit Randhoehe fort (bis in den Nebel), damit der
 * Boden am Kartenrand ohne Wand/Kante in Nebel und Himmel uebergeht.
 */
/** Niedrige, unregelmaessige Bruchstein-Mauer entlang der vier Kartengrenzen
 *  (Spielkamera-Weltabschluss). Hoehe 0.85-1.35 m, Dicke 0.5 m, Segmente 1.6-2.6 m. */
function buildEdgeWallGeometry(): THREE.BufferGeometry {
  const F = FIELD_M;
  const TH = 0.5;
  const pos: number[] = [];
  const idx: number[] = [];
  const addQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const wallRun = (axis: "x" | "z", fixed: number, side: 1 | -1, salt: number) => {
    let t = 0;
    let seg = 0;
    while (t < F - 1e-6) {
      const w = 1.6 + 1.0 * hashR(seg, salt, SEED ^ 0x1e77);
      const t1 = Math.min(F, t + w);
      const h = 0.85 + 0.5 * hashR(seg, salt ^ 0x55, SEED ^ 0x2e77);
      const h2 = 0.85 + 0.5 * hashR(seg + 1, salt ^ 0x55, SEED ^ 0x2e77);
      const g0 = heightNearest(axis === "x" ? fixed : t, axis === "x" ? t : fixed);
      const g1 = heightNearest(axis === "x" ? fixed : t1, axis === "x" ? t1 : fixed);
      const y0 = Math.min(g0, g1) - 0.25;
      const yTop0 = g0 + h;
      const yTop1 = g1 + h2;
      if (axis === "x") {
        // Mauer entlang z bei x = fixed, Dicke in x
        const xa = fixed, xb = fixed + side * TH;
        addQuad([xa, y0, t], [xa, y0, t1], [xa, yTop1, t1], [xa, yTop0, t], );
        addQuad([xb, y0, t1], [xb, y0, t], [xb, yTop0, t], [xb, yTop1, t1]);
        addQuad([xa, yTop0, t], [xa, yTop1, t1], [xb, yTop1, t1], [xb, yTop0, t]);
      } else {
        // Mauer entlang x bei z = fixed, Dicke in z
        const za = fixed, zb = fixed + side * TH;
        addQuad([t, y0, za], [t1, y0, za], [t1, yTop1, za], [t, yTop0, za]);
        addQuad([t1, y0, zb], [t, y0, zb], [t, yTop0, zb], [t1, yTop1, zb]);
        addQuad([t, yTop0, za], [t1, yTop1, za], [t1, yTop1, zb], [t, yTop0, zb]);
      }
      t = t1;
      seg++;
    }
  };
  // Nord/Ost/West AUSSERHALB der Kartengrenze (Spieler laeuft nie in der
  // Mauer); Sued bleibt offen (Kamera steht dort ausserhalb -> keine Mauer
  // zwischen Kamera und Held), dort schliesst dichter Nebel den Rand.
  wallRun("z", F, 1, 0x11);
  wallRun("x", F, 1, 0x22);
  wallRun("x", 0, -1, 0x33);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildOuterApronGeometry(): THREE.BufferGeometry {
  const F = FIELD_M;
  const E = VOID_FLOOR_EXTENT_M;
  const dists = [0, 0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256, E];
  // Entlang der Feldkante im 1-m-Raster (deckungsgleich mit dem Terrainrand),
  // ausserhalb grob — der Apron schliesst ohne Stufe an das Gelaende an.
  const along: number[] = [];
  const outSteps = 8;
  for (let i = 0; i < outSteps; i++) along.push(-E + (E * i) / outSteps);
  for (let i = 0; i <= F; i++) along.push(i);
  for (let i = 1; i <= outSteps; i++) along.push(F + (E * i) / outSteps);
  const pos: number[] = [];
  const w0: number[] = [];
  const w1: number[] = [];
  const wpath: number[] = [];
  const wclear: number[] = [];
  const wcore: number[] = [];
  const wtint: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const clampX = (x: number) => Math.min(F - 0.001, Math.max(0, x));
  const clampZ = (z: number) => Math.min(F - 0.001, Math.max(0, z));
  const pushGrid = (
    pt: (t: number, d: number) => [number, number],
  ) => {
    const base = pos.length / 3;
    const row = along.length;
    for (let di = 0; di < dists.length; di++) {
      for (let ai = 0; ai < row; ai++) {
        const [x, z] = pt(along[ai], dists[di]);
        const cx = clampX(x);
        const cz = clampZ(z);
        const yh = baseTerrainHeightSmooth(cx, cz);
        const y = yh - 0.01;
        // Gleiche Splat-/Pfad-/Lichtungs-Attribute wie der Terrainrand, damit
        // der Apron im Randbereich Material, Naeße und Ton 1:1 fortsetzt.
        const cell = chunkAt(cx, cz);
        const gx = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(cx) - cell.cx * CHUNK_SIZE));
        const gz = Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(cz) - cell.cy * CHUNK_SIZE));
        const cls = cell.mask[gz * CHUNK_SIZE + gx];
        const pw = pathWeight(cx, cz, SEED, FIELD_M);
        const cw = COMPOSITION.weight(cx, cz);
        const cc = 1 - smoothstep(-0.2, 1.2, COMPOSITION.clearingDistance(cx, cz));
        const w = splatWeights(yh, cls, cx, cz, pw, cc);
        pos.push(x, y, z);
        w0.push(w[0], w[1], w[2], w[3]);
        w1.push(w[4], w[5]);
        wpath.push(pw);
        wclear.push(cw);
        wcore.push(cc);
        wtint.push(0.88 + 0.22 * fbm(cx * 0.02, cz * 0.02, SEED ^ 0x1234, 2));
        uv.push(x / F, z / F);
      }
    }
    for (let di = 0; di < dists.length - 1; di++) {
      for (let ai = 0; ai < row - 1; ai++) {
        const a = base + di * row + ai;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
  };
  // Nord/Sued (entlang x), West/Ost (entlang z) — vier getrennte Streifen.
  pushGrid((t, d) => [t, F + d]);
  pushGrid((t, d) => [t, -d]);
  pushGrid((t, d) => [-d, t]);
  pushGrid((t, d) => [F + d, t]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aW0", new THREE.Float32BufferAttribute(w0, 4));
  g.setAttribute("aW1", new THREE.Float32BufferAttribute(w1, 2));
  g.setAttribute("aPath", new THREE.Float32BufferAttribute(wpath, 1));
  g.setAttribute("aClear", new THREE.Float32BufferAttribute(wclear, 1));
  g.setAttribute("aClearCore", new THREE.Float32BufferAttribute(wcore, 1));
  g.setAttribute("aTint", new THREE.Float32BufferAttribute(wtint, 1));
  g.setAttribute("aRock", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 3), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildTerrainGeometry(step = 1): THREE.BufferGeometry {
  const st = Math.max(1, Math.min(4, Math.floor(step)));
  const cells = FIELD_CHUNKS * FIELD_CHUNKS * (CHUNK_SIZE / st) * (CHUNK_SIZE / st);
  const pos = new Float32Array(cells * 6 * 3);
  const w0 = new Float32Array(cells * 6 * 4);
  const w1 = new Float32Array(cells * 6 * 2);
  const wpath = new Float32Array(cells * 6); // Lane m11-worldgen-matschpfad: aPath
  const wclear = new Float32Array(cells * 6); // Lane m11-look-lichtung-komposition: aClear
  // Lane m11-render3d-lichtung-kern-wear: aClearCore = NUR Lichtungsanteil.
  const wcore = new Float32Array(cells * 6);
  const tint = new Float32Array(cells * 6);
  const uv = new Float32Array(cells * 6 * 2);
  let p = 0;
  const put = (x: number, y: number, z: number, cls: number) => {
    const pw = pathWeight(x, z, SEED, FIELD_M);
    // K3 (m11-look-lichtung-komposition): Relief-Senke identisch zu heightNearest
    // (Mesh und Kollisions-/Prop-Höhe dürfen nicht auseinanderlaufen).
    const rh = COMPOSITION.relief(x, z);
    const cw = COMPOSITION.weight(x, z);
    // K1-Review-Fix: Wear/Desat nur im ECHTEN Lichtungskern, nicht auf dem
    // Matschpfad außerhalb (der Pfad hat sein eigenes abgenommenes Material).
    // Formel identisch zu weight()s cw-Zweig (clearing.ts:265), nur ohne
    // max(..., pathWeight).
    const cc = 1 - smoothstep(-0.2, 1.2, COMPOSITION.clearingDistance(x, z));
    const yh = y - rh;
    const w = splatWeights(yh, cls, x, z, pw, cc);
    pos[p * 3] = x; pos[p * 3 + 1] = yh; pos[p * 3 + 2] = z;
    w0[p * 4] = w[0]; w0[p * 4 + 1] = w[1]; w0[p * 4 + 2] = w[2]; w0[p * 4 + 3] = w[3];
    w1[p * 2] = w[4]; w1[p * 2 + 1] = w[5];
    wpath[p] = pw;
    wclear[p] = cw; // K4: Blend-Gewicht der Normalen-Glättung in Lichtung/Pfad
    wcore[p] = cc; // K1: Wear/Desat nur Lichtung
    tint[p] = 0.88 + 0.22 * fbm(x * 0.02, z * 0.02, SEED ^ 0x1234, 2);
    uv[p * 2] = x / FIELD_M;
    uv[p * 2 + 1] = z / FIELD_M;
    p++;
  };
  const heightAt = (cx: number, cy: number, gx: number, gy: number) =>
    field[cy * FIELD_CHUNKS + cx].heights[gy * GRID + gx];
  const classAt = (cx: number, cy: number, x: number, y: number) =>
    field[cy * FIELD_CHUNKS + cx].mask[y * CHUNK_SIZE + x];
  for (let cy = 0; cy < FIELD_CHUNKS; cy++) {
    for (let cx = 0; cx < FIELD_CHUNKS; cx++) {
      for (let y = 0; y < CHUNK_SIZE; y += st) {
        for (let x = 0; x < CHUNK_SIZE; x += st) {
          const cls = classAt(cx, cy, x, y);
          const h00 = heightAt(cx, cy, x, y);
          const h10 = heightAt(cx, cy, x + st, y);
          const h01 = heightAt(cx, cy, x, y + st);
          const h11 = heightAt(cx, cy, x + st, y + st);
          const wx = cx * CHUNK_SIZE + x;
          const wz = cy * CHUNK_SIZE + y;
          // CCW von oben (Normal +Y) — sonst cullt three die Fläche von oben.
          put(wx, h00, wz, cls);
          put(wx, h01, wz + st, cls);
          put(wx + st, h10, wz, cls);
          put(wx + st, h10, wz, cls);
          put(wx, h01, wz + st, cls);
          put(wx + st, h11, wz + st, cls);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aW0", new THREE.BufferAttribute(w0, 4));
  g.setAttribute("aW1", new THREE.BufferAttribute(w1, 2));
  g.setAttribute("aPath", new THREE.BufferAttribute(wpath, 1)); // Lane m11-worldgen-matschpfad
  g.setAttribute("aClear", new THREE.BufferAttribute(wclear, 1)); // Lane m11-look-lichtung-komposition
  g.setAttribute("aClearCore", new THREE.BufferAttribute(wcore, 1)); // Lane m11-render3d-lichtung-kern-wear
  g.setAttribute("aTint", new THREE.BufferAttribute(tint, 1));
  // Lane m11-render3d-fels-wiring: Boden hat KEINE Fels-Rolle (role = 0) —
  // der Boden-Pfad im TERRAIN_FRAG bleibt bitgleich (ERHALT-Pin).
  g.setAttribute("aRock", new THREE.BufferAttribute(new Float32Array(cells * 6 * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function buildHeightTexture(): THREE.DataTexture {
  const px = FIELD_M;
  const out = new Uint8Array(px * px);
  for (let gy = 0; gy < px; gy++) {
    for (let gx = 0; gx < px; gx++) {
      const c = chunkAt(gx, gy);
      // K3: Höhen-Textur trägt dieselbe Relief-Senke wie Mesh/heightNearest.
      const hRel = c.heights[(gy % CHUNK_SIZE) * GRID + (gx % CHUNK_SIZE)] - COMPOSITION.relief(gx, gy);
      out[gy * px + gx] = Math.round(((hRel + 2) / HEIGHT_ENC) * 255);
    }
  }
  const tex = new THREE.DataTexture(out, px, px, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; // Datentextur: gegen Höhen-Quantisierungs-Konturen
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Boden-Daten (v3 A3/C1): grosse Karte nur als grobe Farbwolken + Splat-Maske;
 *  Details/Normalen/Rauheit kommen aus gekachelten 1024er Detailmaterialien. */
export interface TerrainPbrTextures {
  /** Grobe Farbwolken (512, 4 px/m) — keine Details, keine Normalen. */
  map: THREE.DataTexture;
  /** Splat-Maske 512x512 RGBA: R Moos, G Pfad/Erde, B Kies/Fels, A Naehe. */
  mask: THREE.DataTexture;
}

function makeTerrainPbrTextures(): TerrainPbrTextures {
  const BASE = 256;
  const S = 512;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const vnoise = (x: number, z: number, salt: number): number => {
    const xi = Math.floor(x), zi = Math.floor(z);
    const fx = x - xi, fz = z - zi;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hashR(xi, zi, salt), b = hashR(xi + 1, zi, salt);
    const c = hashR(xi, zi + 1, salt), d = hashR(xi + 1, zi + 1, salt);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  };
  const mossF = new Float32Array(BASE * BASE);
  const pathF = new Float32Array(BASE * BASE);
  const rockF = new Float32Array(BASE * BASE);
  const waterF = new Float32Array(BASE * BASE);
  const wetF = new Float32Array(BASE * BASE);
  for (let py = 0; py < BASE; py++) {
    const z = ((py + 0.5) / BASE) * FIELD_M;
    for (let px = 0; px < BASE; px++) {
      const x = ((px + 0.5) / BASE) * FIELD_M;
      const c = chunkAt(x, z);
      const gx = Math.min(GRID - 1, Math.max(0, Math.round(x) - c.cx * CHUNK_SIZE));
      const gy = Math.min(GRID - 1, Math.max(0, Math.round(z) - c.cy * CHUNK_SIZE));
      const rawH = c.heights[gy * GRID + gx];
      const cls = c.mask[Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(z - c.cy * CHUNK_SIZE))) * CHUNK_SIZE + Math.min(CHUNK_SIZE - 1, Math.max(0, Math.floor(x - c.cx * CHUNK_SIZE)))];
      const h = rawH - COMPOSITION.relief(x, z);
      const pw = pathWeight(x, z, SEED, FIELD_M);
      const cc = 1 - smoothstep(-0.2, 1.2, COMPOSITION.clearingDistance(x, z));
      const w = splatWeights(h, cls, x, z, pw, cc);
      const i = py * BASE + px;
      mossF[i] = clamp01((w[2] - 0.18) * 1.15 + w[5] * 0.2);
      pathF[i] = clamp01(Math.max(pw, cc * 0.85));
      rockF[i] = clamp01(w[4]);
      waterF[i] = cls === CELL_WATER ? 1 : 0;
      // Naehe: Senken (tiefe h), Pfad, Wasser und nasse Flecken (grosse Wellen).
      const hollow = 1 - smoothstep(-0.35, 0.35, h);
      wetF[i] = clamp01(waterF[i] * 0.85 + pathF[i] * 0.26 + hollow * 0.34
        + 0.30 * (vnoise(x * 0.42, z * 0.42, 0x91b3) - 0.45));
    }
  }
  const sampleF = (arr: Float32Array, x: number, z: number): number => {
    const fx = Math.min(BASE - 1.001, Math.max(0, (x / FIELD_M) * BASE - 0.5));
    const fz = Math.min(BASE - 1.001, Math.max(0, (z / FIELD_M) * BASE - 0.5));
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const tx = fx - x0, tz = fz - z0;
    const i = z0 * BASE + x0;
    const a = arr[i], b = arr[i + 1], c = arr[i + BASE], d = arr[i + BASE + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  const color = new Uint8Array(S * S * 4);
  const mask = new Uint8Array(S * S * 4);
  for (let py = 0; py < S; py++) {
    const z = ((py + 0.5) / S) * FIELD_M;
    for (let px = 0; px < S; px++) {
      const x = ((px + 0.5) / S) * FIELD_M;
      const mossK = sampleF(mossF, x, z);
      const pathK = sampleF(pathF, x, z);
      const rockK = sampleF(rockF, x, z);
      const wetK = sampleF(wetF, x, z);
      // Grobe Farbwolken (grosse Formen, keine Details): dunkler Moorboden,
      // Moos-/Pfad-/Steinfamilien nur als weiche Farbe.
      const n1 = vnoise(x * 0.13, z * 0.13, 0x2b17);
      const n2 = vnoise(x * 0.55, z * 0.55, 0x71a3);
      let r = lerp(0.20, 0.36, n1 * 0.65 + n2 * 0.35);
      let g = lerp(0.145, 0.25, n1 * 0.65 + n2 * 0.35);
      let b = lerp(0.095, 0.165, n1 * 0.65 + n2 * 0.35);
      if (mossK > 0.001) { r = lerp(r, 0.17, mossK); g = lerp(g, 0.22, mossK); b = lerp(b, 0.11, mossK); }
      if (rockK > 0.001) { r = lerp(r, 0.30, rockK); g = lerp(g, 0.29, rockK); b = lerp(b, 0.26, rockK); }
      if (pathK > 0.001) { r = lerp(r, 0.18, pathK * 0.8); g = lerp(g, 0.13, pathK * 0.8); b = lerp(b, 0.09, pathK * 0.8); }
      const o = (py * S + px) * 4;
      color[o] = Math.round(clamp01(r) * 255);
      color[o + 1] = Math.round(clamp01(g) * 255);
      color[o + 2] = Math.round(clamp01(b) * 255);
      color[o + 3] = 255;
      mask[o] = Math.round(clamp01(mossK) * 255);
      mask[o + 1] = Math.round(clamp01(pathK) * 255);
      mask[o + 2] = Math.round(clamp01(rockK) * 255);
      mask[o + 3] = Math.round(clamp01(wetK) * 255);
    }
  }
  const mk = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(color, true), mask: mk(mask, false) };
}

// Feines Gelaendegitter um den Helden (Bauplan A3/C1.4): 0.2-m-Raster ueber
// 28x28 m, um Mikrorelief verschoben; Figuren/Requisiten nutzen dasselbe
// Mikrorelief ueber heightNearest. Tablet-Stufe: aus.
const PATCH_R = 14;
const PATCH_STEP = 0.2;
const PATCH_N = Math.round((PATCH_R * 2) / PATCH_STEP) + 1;

function buildPatchGeometry(): THREE.BufferGeometry {
  const n = PATCH_N;
  const pos = new Float32Array(n * n * 3);
  const nrm = new Float32Array(n * n * 3);
  for (let i = 0; i < n * n; i++) nrm[i * 3 + 1] = 1;
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Fog/Mist-Uniform-Set (geteilt von Terrain/Wasser/Details). */
export interface MoodUniforms {
  uLightDir: { value: THREE.Vector3 };
  uCamPos: { value: THREE.Vector3 };
  uLanternPos: { value: THREE.Vector3 };
  uFog: { value: THREE.Vector3 };
  uNightFog: { value: THREE.Vector3 };
  uMist: { value: THREE.Vector3 };
  uTime: { value: number };
}

export function makeMoodUniforms(): MoodUniforms {
  return {
    uLightDir: { value: MOON_LIGHT_DIR.clone() },
    uCamPos: { value: new THREE.Vector3() },
    uLanternPos: { value: new THREE.Vector3() },
    uFog: { value: new THREE.Vector3(...palF(6)) },
    uNightFog: { value: new THREE.Vector3(...NIGHT_FOG_TONE) },
    uMist: { value: new THREE.Vector3(...palF(8)) },
    uTime: { value: 0 },
  };
}

export class WorldField {
  readonly group = new THREE.Group();
  readonly mood: MoodUniforms;
  readonly heightTex: THREE.DataTexture;
  /** PBR-Bodenmaterial (v3: Detailmaterialien + Splat-Maske + Hoehenmischung). */
  readonly terrainMat: THREE.MeshStandardMaterial | THREE.ShaderMaterial;
  /** Wird erfuellt, sobald die Detailmaterialien geladen sind (Abnahme wartet darauf). */
  readonly groundReady: Promise<void>;
  private readonly waterMat: THREE.MeshPhysicalMaterial;
  private readonly groundUniforms: GroundDetailUniforms | null;
  private readonly patchMesh: THREE.Mesh;
  private readonly barrierMain: THREE.Mesh;
  private readonly barrierOuter: THREE.Mesh;
  private readonly outerApron: THREE.Mesh;
  private readonly edgeWall: THREE.Mesh;
  private patchEnabled = false;
  private patchCx = Number.NaN;
  private patchCz = Number.NaN;

  constructor(dbg?: string | null, tablet = false) {
    this.mood = makeMoodUniforms();
    this.heightTex = buildHeightTexture();

    const pbr = makeTerrainPbrTextures();
    // K79: PC PBR; Tablet realistischer Ein-Pass-Shader mit denselben Karten
    // (gemessener PC-PBR-Pfad kostete auf dem Adreno ~21 ms/Bild, 17 statt 30 fps).
    let terrainMat: THREE.MeshStandardMaterial | THREE.ShaderMaterial;
    let groundUniforms: GroundDetailUniforms | null = null;
    let tabletGroundUniforms: TabletGroundUniforms | null = null;
    if (tablet) {
      tabletGroundUniforms = makeTabletGroundUniforms(pbr.mask, this.mood);
      terrainMat = makeTabletGroundMaterial(tabletGroundUniforms);
    } else {
      const made = makeGroundMaterial(pbr.mask);
      terrainMat = made.mat;
      groundUniforms = made.uniforms;
    }
    this.groundUniforms = groundUniforms;
    const terrain = new THREE.Mesh(buildTerrainGeometry(tablet ? 2 : 1), terrainMat);
    terrain.receiveShadow = true;
    this.terrainMat = terrainMat;
    this.group.add(terrain);

    // Kartenrand-Barriere + Jenseits-Kulisse im selben Bodenmaterial.
    // Die weiten Aussenring-Kaemme/Nebelbank (Overview-Kulisse) liegen in
    // einem eigenen Mesh und sind in der Spielkamera ausgeblendet, damit der
    // Horizont ohne Block-Silhouetten in Nebel/Himmel uebergeht.
    const barrier = new THREE.Mesh(buildBarrierGeometry("main", tablet), terrainMat);
    barrier.receiveShadow = true;
    this.barrierMain = barrier;
    this.group.add(barrier);

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x03090f,
      emissive: 0x082028,
      emissiveIntensity: 0.12,
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.0,
      transparent: true,
      opacity: 0.94,
    });
    // Ausgebrannte Weissflaechen auf dem Wasser vermeiden (HDR-Kappe vor ACES).
    waterMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        "#include <opaque_fragment>\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.55));",
      );
    };
    waterMat.customProgramCacheKey = () => "world-water-clamp";
    this.waterMat = waterMat;
    const waterGeo = new THREE.PlaneGeometry(FIELD_M, FIELD_M);
    waterGeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.name = "water";
    water.position.set(FIELD_M / 2, WATER_PLANE_Y, FIELD_M / 2);
    water.receiveShadow = true;
    this.group.add(water);

    // K3 (#32212): weiche Naht Wand↔Außenboden — Alpha-Nebelband am Wandfuß.
    // Ans ENDE der Gruppe (children-Indizes 0..3 bleiben unverändert).
    const seamFog = new THREE.Mesh(
      buildOuterSeamFogGeometry(),
      new THREE.ShaderMaterial({
        vertexShader: SEAM_FOG_VERT,
        fragmentShader: SEAM_FOG_FRAG,
        uniforms: { ...this.mood },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    seamFog.name = "seam-fog";
    seamFog.renderOrder = 2;
    this.group.add(seamFog);

    // Feines Gelaendegitter (Index 4): um Mikrorelief verschoben, folgt dem Helden.
    this.patchMesh = new THREE.Mesh(buildPatchGeometry(), terrainMat);
    this.patchMesh.name = "ground-fine-patch";
    this.patchMesh.receiveShadow = true;
    this.patchMesh.frustumCulled = false;
    this.patchMesh.visible = false;
    this.group.add(this.patchMesh);

    // Weite Overview-Kulisse (Aussenring-Kaemme, Nebelbank, Felsbloecke) —
    // Index 5, in der Spielkamera aus, in der Overview an.
    this.barrierOuter = new THREE.Mesh(buildBarrierGeometry("outer", tablet), terrainMat);
    this.barrierOuter.receiveShadow = true;
    this.barrierOuter.visible = false;
    this.barrierOuter.name = "outer-backdrop";
    this.group.add(this.barrierOuter);

    // Boden-Apron fuer die Spielkamera (Index 6): Gelaendefortsetzung nach
    // aussen, damit am Kartenrand kein Wand-/Kantenabschluss sichtbar ist.
    this.outerApron = new THREE.Mesh(buildOuterApronGeometry(), terrainMat);
    this.outerApron.name = "outer-apron";
    this.outerApron.receiveShadow = true;
    this.outerApron.visible = false;
    this.outerApron.frustumCulled = false;
    this.group.add(this.outerApron);

    // Niedrige Kartenrand-Mauer (Spielkamera): schliesst das Weltende mit
    // dunklem Bruchstein statt der smeared Overview-Felswaende; davor dichter
    // Nebel und der Aussenboden.
    this.edgeWall = new THREE.Mesh(buildEdgeWallGeometry(), new THREE.MeshStandardMaterial({
      color: 0x4b4d4f, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.25, side: THREE.DoubleSide,
    }));
    this.edgeWall.name = "edge-wall";
    this.edgeWall.receiveShadow = true;
    this.edgeWall.castShadow = false;
    this.edgeWall.visible = false;
    this.edgeWall.frustumCulled = false;
    this.group.add(this.edgeWall);

    // Detailmaterialien laden (Dateien unter public/v2/textures/ground/<satz>/).
    // Vorgemischte Moor-Bodenkarten laden (4 Sampler; Tablet nutzt dieselben
    // Namen als moor_color.ktx2 / moor_nrh.ktx2).
    if (typeof document === "undefined") {
      this.groundReady = Promise.resolve();
    } else {
      this.groundReady = loadGroundScanTextures(terrainMat, tablet, "worldfield");
    }
  }

  /** Kulisse je Kameramodus: Spielkamera zeigt den Boden-Apron ohne Mauern,
   *  Overview die volle Kulisse, Referenzkameras die Haupt-Barriere. */
  setBackdropMode(mode: "game" | "overview" | "reference"): void {
    // Spielkamera: niedrige Kartenrand-Mauer + Aussenboden (keine smeared
    // Felswaende der Overview-Kulisse); Overview/Referenz: volle Kulisse.
    this.barrierMain.visible = mode !== "game";
    this.barrierOuter.visible = mode === "overview";
    this.outerApron.visible = mode === "game";
    this.edgeWall.visible = mode === "game";
  }

  /** Weite Aussenring-Kulisse (Overview) ein-/ausblenden. */
  setOuterDetailVisible(on: boolean): void {
    this.barrierOuter.visible = on;
  }

  /** Feines Gelaendegitter + Mikrorelief an/aus (Tablet: aus). */
  setFineRelief(on: boolean): void {
    this.patchEnabled = on;
    this.patchMesh.visible = on;
    if (!on) {
      this.patchCx = Number.NaN;
      this.patchCz = Number.NaN;
    }
  }

  private rebuildPatch(cx: number, cz: number): void {
    const n = PATCH_N;
    const half = (n - 1) / 2;
    const attr = this.patchMesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let j = 0; j < n; j++) {
      const z = cz + (j - half) * PATCH_STEP;
      for (let i = 0; i < n; i++) {
        const x = cx + (i - half) * PATCH_STEP;
        const d = Math.max(Math.abs(x - cx), Math.abs(z - cz));
        const fade = 1 - smoothstep(PATCH_R - 3.0, PATCH_R, d);
        const y = baseTerrainHeightSmooth(x, z) + microReliefRaw(x, z) * fade + 0.012;
        const o = (j * n + i) * 3;
        arr[o] = x; arr[o + 1] = y; arr[o + 2] = z;
      }
    }
    attr.needsUpdate = true;
    this.patchCx = cx;
    this.patchCz = cz;
  }

  /** Pro Frame: Kamera/Laterne/Zeit in die geteilten Uniforms schreiben.
   *  Optional Fokus (Spielerposition) fuer das feine Gelaendegitter. */
  update(camPos: THREE.Vector3, lanternPos: THREE.Vector3, time: number, focusX?: number, focusZ?: number): void {
    this.mood.uCamPos.value.copy(camPos);
    this.mood.uLanternPos.value.copy(lanternPos);
    this.groundUniforms?.uGroundLanternPos.value.copy(lanternPos);
    this.mood.uTime.value = time;
    if (this.patchEnabled && focusX !== undefined && focusZ !== undefined) {
      const sx = Math.round(focusX / PATCH_STEP) * PATCH_STEP;
      const sz = Math.round(focusZ / PATCH_STEP) * PATCH_STEP;
      if (!Number.isFinite(this.patchCx) || Math.hypot(sx - this.patchCx, sz - this.patchCz) > 1.6) {
        this.rebuildPatch(sx, sz);
      }
    }
  }
}

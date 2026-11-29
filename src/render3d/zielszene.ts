/**
 * Feste, reproduzierbare Ziel-Szene (Lane m11-zielszene-harness, K1).
 *
 * WAS: Die Szene aus Wissen/Zielbild-Umsetzung.md Teil 2, Karte 1 — ein
 * reproduzierbarer Messrahmen, gegen den alle Szenen-Abnahmen des Zielbild-
 * Kurses ihre Zahlen fahren (scene-vs-target-Korridore: Luma 50–75,
 * flächiges Grün < 8 %, warm 3–8 %, türkis 3–12 %, Sättigung ≥ 0,3).
 * KEINE Optik-Arbeit: Diese Szene zeigt bewusst den IST-Stand (Baseline,
 * siehe docs/lanes/m11-zielszene-harness-baseline.json).
 *
 * Inventar (deterministisch, Seed fest):
 *  - Held (Laterne) im Zentrum: Spielerposition auf dem Worldfield-Anker,
 *    Laterne = LightsRig (Punktlicht + Glow + Körper) — exakt der Spiel-Pfad.
 *    Die Held-FIGUR selbst ist im v2-Renderpfad noch nicht verdrahtet
 *    (offener Punkt hero.ts, fremd geclaimed — siehe Lane-Doku).
 *  - 15 Gegner im Kreis (Radius 4,5 m): echte Billboard-Typen aus dem Atlas —
 *    skeleton / bat / ghoul (defIndex = ENEMY_LIST-Order, wie simSource.ts).
 *  - 1 Ruinen-Vignette, 1 Teich, 1 Pilzgruppe: deterministisch aus dem
 *    Worldgen-Placement selektiert (gleiche Quelle wie propsGltf.ts —
 *    placeProps + bindingOffsetPosition), nichts neu platziert.
 *
 * Grenzen (bewusst eingehalten, siehe Briefing):
 *  - main.ts ist fremd geclaimed und wird NICHT importiert (Auto-Boot!) und
 *    NICHT editiert: die Spiel-Kamera-Konstanten sind 1:1 aus main.ts
 *    CAM_SETUP.game ÜBERNOMMEN (nur gelesen, Herkunft vermerkt).
 *  - worldfield/terrain/lights/props/water/billboards werden nur importiert
 *    und konfiguriert — keine Edits an fremden Claims.
 *
 * Browser-Entry: /src/render3d/index.html?zielszene=1 bootet diese Szene
 * (main.ts bleibt daneben unberührt; der Probe ersetzt main.ts per
 * Route-Interception, siehe scripts/m11-zielszene-probe.mjs). In node
 * (Tests) ist das Modul side-effect-frei importierbar.
 */
import * as THREE from "three";
import { mulberry32, type SimSource, type SimView } from "./mockSim";
import { ENEMY_LIST } from "../data";
import {
  WorldField,
  FIELD,
  FIELD_M,
  cellAt,
  findWalkableAnchor,
  findShore,
  heightNearest,
  walkableAt,
} from "./worldfield";
import { WORLD_SEED } from "./terrain";
import { CELL_WATER } from "../worldgen/terrain";
import { biomeWeights } from "../worldgen/biome";
import { placeProps, type PropInstance } from "../worldgen/props";
import { MOOR_SET } from "../../assets/world/moor-set";
import { RUINS_SET } from "../../assets/world/ruins-set";
import { bindingOffsetPosition, PropFieldGltf, PROP_WORLDGEN_SEED } from "./propsGltf";
import { LightsRig } from "./lights";
import { PostPipeline } from "./post";
import { BillboardLayer } from "./billboards";
import { DetailLayer } from "./details";
import { FxLayer } from "./fx";
import { SimEventRing } from "../sim/events";
import { weaponVfxPlan, WEAPON_VFX_IDS } from "./weaponsVfx";

// ---------------------------------------------------------------------------
// Konstanten
// ---------------------------------------------------------------------------

/** Fester Seed der Ziel-Szene (jede Abnahme misst gegen DIESELBE Szene). */
export const ZIELSZENE_SEED = 90211;

/** Gegner-Klassen der Ziel-Szene (echte Billboard-Typen aus dem Atlas). */
export const ZIELSZENE_ENEMY_IDS = ["skeleton", "bat", "ghoul"] as const;

/** 15 Gegner im Kreis (Briefing Karte 1). */
export const ZIELSZENE_ENEMY_COUNT = 15;

/** Kreis-Radius um den Helden (m) — im Sichtband der Spiel-Kamera (~11×6 m). */
export const ZIELSZENE_ENEMY_RADIUS_M = 4.5;

/** Jitter des Kreis-Radius (m) — aus dem Seed, macht die Szene nicht symmetrisch. */
export const ZIELSZENE_RADIUS_JITTER_M = 0.3;

/** Ruinen-Vignette: Radius um den Vignetten-Shader, ab dem ein ruin_*-Prop
 * als Mitglied zählt (m). */
export const ZIELSZENE_VIGNETTE_RADIUS_M = 8;

/** Pilzgruppe: Radius um das dichteste Pilz-Zentrum (m). */
export const ZIELSZENE_MUSHROOM_RADIUS_M = 6;

/**
 * Spiel-Kamera — 1:1 ÜBERNOMMEN aus main.ts CAM_SETUP.game (nur gelesen;
 * main.ts ist fremd geclaimed und exportiert die Konstanten nicht, daher
 * hier kopiert mit dieser Herkunftsnotiz — beim Ändern in main.ts hier
 * nachziehen, Pin im Test: tests/render3d-zielszene.test.ts).
 */
export const ZIELSZENE_CAM_GAME = { dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 } as const;

/** Entry-Auflösung (wie ?res=host in main.ts). Der Probe schaltet per
 * setResolution zwischen 960×540 und 1280×720. */
export const ZIELSZENE_RES_W = 1280;
export const ZIELSZENE_RES_H = 720;

// ---------------------------------------------------------------------------
// m25-Dichte-Variante (Lane m11-zielszene-minute25-ref, K1)
//
// WAS: zweiter Szenen-Modus "m25" — die reproduzierbare Messgrundlage für
// alle Lesbarkeits-Karten unter Last (Grafik-Todo P-Zeilen): 300 Gegner,
// 6 Evo-Signaturen sichtbar, gegen das Referenzbild
// Wissen/zielbild/REF-minute25.png (worst 25. Minute).
//
// Regeln: Radius-/Jitter-/Walkable-Regeln wie die bestehende Szene; die
// Evo-Signaturen werden ausschließlich über die BESTEHENDEN Verträge
// konsumiert (weaponVfxPlan + FxLayer.spawnWeaponFx) — fx.ts/weaponsVfx.ts
// werden NICHT editiert. Bestehende Szene/Exporte bleiben bitgleich
// unangetastet (Rückwärts-Pflicht: alte Zielszene bleibt Abnahme-Referenz).
// ---------------------------------------------------------------------------

/** Seed-Salz der m25-Ableitung: deterministisch aus ZIELSZENE_SEED abgeleitet
 * (gleicher Worldgen-Untergrund, eigener Gegner-RNG). */
export const ZIELSZENE_M25_SEED_SALT = 0x4d25;

/** 300 Gegner (Minute-25-Dichte des Briefings). */
export const ZIELSZENE_M25_ENEMY_COUNT = 300;

/** Basis-Radius des m25-Gegner-Rings (m) — gleiche Regel wie die 15er-Szene,
 * weiter Jitter, damit die Schar das Sichtband füllt (wie REF-minute25). */
export const ZIELSZENE_M25_RADIUS_M = 4.0;

/** Jitter des m25-Kreis-Radius (m) — aus dem abgeleiteten Seed. */
export const ZIELSZENE_M25_RADIUS_JITTER_M = 1.5;

/** Evo-Signaturen: Basis-Radius um den Helden (m) + festes Stufen-Muster
 * (i % 2) · Stufe — feste Positionen, kein RNG. */
export const ZIELSZENE_M25_EVO_RADIUS_M = 2.6;
export const ZIELSZENE_M25_EVO_RADIUS_STEP_M = 0.8;

/** Evo-Signatur-Winkel (°, 0 = Osten/+x = Bild rechts) — fester Fächer
 * rechts des Helden wie im Referenzbild (FX-Cluster rechts). */
export const ZIELSZENE_M25_EVO_ANGLE_DEG: readonly number[] = [-60, -36, -12, 12, 36, 60];

/**
 * Die 6 Evo-Signatur-Ids — aus dem BESTEHENDEN weaponsVfx-Vertrag abgeleitet
 * (SSOT weaponsVfx/gen-fx, kein Daten-Klon): alle Pläne mit evolution=true.
 */
export const ZIELSZENE_M25_EVO_IDS: readonly string[] = WEAPON_VFX_IDS.filter(
  (id) => weaponVfxPlan(id)?.evolution === true,
);

/** Evo-Signatur-Position (feste Position, id aus dem weaponsVfx-Vertrag). */
export interface ZielszeneM25EvoPos {
  id: string;
  x: number;
  z: number;
}

/** Layout der m25-Dichte-Variante: Basis-Inventar der Zielszene + dichte
 * Gegnerschar + Evo-Signaturen. */
export interface ZielszeneM25Layout extends ZielszeneLayout {
  evoSignatures: ZielszeneM25EvoPos[];
}

/**
 * Baut das LAYOUT der m25-Dichte-Variante (rein, kein three, kein DOM):
 * gleicher Seed ⇒ bitgleiches Layout (gepinnt in tests/zielszene-m25.test.ts).
 * Held/Vignette/Teich/Pilzgruppe werden 1:1 aus buildZielszeneLayout
 * übernommen (dieselbe Welt); nur die Gegnerschar (eigener Seed-Ableitung) und
 * die festen Evo-Positionen kommen neu dazu.
 */
export function buildZielszeneM25Layout(seed: number = ZIELSZENE_SEED): ZielszeneM25Layout {
  if (ZIELSZENE_M25_EVO_IDS.length !== ZIELSZENE_M25_EVO_ANGLE_DEG.length) {
    throw new Error(
      `zielszene-m25: ${ZIELSZENE_M25_EVO_IDS.length} Evo-Ids, aber ` +
        `${ZIELSZENE_M25_EVO_ANGLE_DEG.length} feste Winkel`,
    );
  }
  const base = buildZielszeneLayout(seed);
  const rng = mulberry32((seed ^ ZIELSZENE_M25_SEED_SALT) >>> 0);

  // 300 Gegner, gleiche Regel wie die 15er-Szene (Kreis + Seed-Jitter +
  // Walkable-Nudge in 0,5-m-Schritten Richtung Held), Klassen zyklisch
  // skeleton/bat/ghoul (echte Atlas-Typen wie die Referenz).
  const enemies: ZielszeneEnemyPos[] = [];
  for (let i = 0; i < ZIELSZENE_M25_ENEMY_COUNT; i++) {
    const angle = (i / ZIELSZENE_M25_ENEMY_COUNT) * Math.PI * 2;
    const r = ZIELSZENE_M25_RADIUS_M + (rng() * 2 - 1) * ZIELSZENE_M25_RADIUS_JITTER_M;
    let x = base.hero.x + Math.cos(angle) * r;
    let z = base.hero.z + Math.sin(angle) * r;
    for (let step = 0; step < 8 && !walkableAt(x, z); step++) {
      x += (base.hero.x - x) * 0.5;
      z += (base.hero.z - z) * 0.5;
    }
    enemies.push({
      x,
      z,
      type: ZIELSZENE_ENEMY_TYPES[i % ZIELSZENE_ENEMY_TYPES.length],
      classId: ZIELSZENE_ENEMY_IDS[i % ZIELSZENE_ENEMY_IDS.length],
    });
  }

  // 6 Evo-Signaturen an FESTEN Positionen (Fächer rechts des Helden, wie das
  // Referenzbild) — Position rein geometrisch, keine Weltgen-Abhängigkeit.
  const evoSignatures: ZielszeneM25EvoPos[] = ZIELSZENE_M25_EVO_IDS.map((id, i) => {
    const a = (ZIELSZENE_M25_EVO_ANGLE_DEG[i] * Math.PI) / 180;
    const r = ZIELSZENE_M25_EVO_RADIUS_M + (i % 2) * ZIELSZENE_M25_EVO_RADIUS_STEP_M;
    return { id, x: base.hero.x + Math.cos(a) * r, z: base.hero.z + Math.sin(a) * r };
  });

  return { ...base, seed, enemies, evoSignatures };
}

/** SimSource der m25-Variante: derselbe frozen-Vertrag wie die 15er-Szene
 * (statisch, gleicher Seed ⇒ bitgleich), nur mit 300 Gegnern + M25-Label. */
export function createZielszeneM25Source(layout: ZielszeneM25Layout = buildZielszeneM25Layout()): SimSource {
  const src = createZielszeneSource(layout);
  return {
    ...src,
    label: `ZIELSZENE-M25 seed=${layout.seed} enemies=${layout.enemies.length}`,
  };
}

/** Inventar der m25-Szene (Probe/Abnahme-Beleg). */
export interface ZielszeneM25Inventory extends ZielszeneInventory {
  mode: "m25";
  evoSignatures: ZielszeneM25EvoPos[];
}

export function zielszeneM25Inventory(layout: ZielszeneM25Layout): ZielszeneM25Inventory {
  return {
    ...zielszeneInventory(layout),
    mode: "m25",
    evoSignatures: layout.evoSignatures.map((e) => ({ id: e.id, x: e.x, z: e.z })),
  };
}

// ---------------------------------------------------------------------------
// Typ-Indizes (defIndex = ENEMY_LIST-Order, Vertrag simSource.ts/billboards.ts)
// ---------------------------------------------------------------------------

/** defIndex einer Gegner-Klasse (ENEMY_LIST-Order) — rein, wirft bei Unbekannt. */
export function zielszeneTypeIndex(classId: string): number {
  const i = ENEMY_LIST.findIndex((e) => e.id === classId);
  if (i < 0) throw new Error(`zielszene: unbekannte Gegner-Klasse "${classId}"`);
  return i;
}

/** defIndex-Liste der Ziel-Szene-Gegner (abgeleitet, nicht hart verdrahtet). */
export const ZIELSZENE_ENEMY_TYPES: readonly number[] = ZIELSZENE_ENEMY_IDS.map(zielszeneTypeIndex);

// ---------------------------------------------------------------------------
// Rein: deterministisches Layout
// ---------------------------------------------------------------------------

export interface ZielszeneEnemyPos {
  x: number;
  z: number;
  /** defIndex in ENEMY_LIST (soa.type-Vertrag). */
  type: number;
  classId: string;
}

export interface ZielszenePropPos {
  typeId: string;
  x: number;
  z: number;
}

export interface ZielszeneLayout {
  seed: number;
  hero: { x: number; z: number; dirX: number; dirZ: number };
  enemies: ZielszeneEnemyPos[];
  /** Ruinen-Vignette: Zentrum (nächstes ruin_*-Prop zum Feld-Zentrum) + Mitglieder. */
  vignette: { center: ZielszenePropPos; members: ZielszenePropPos[] };
  /** Teich: nächste Wasserzelle (Worldfield-CELL_WATER) zur Vignette. */
  pond: { x: number; z: number };
  /** Pilzgruppe: dichtestes moor_mushroom-Cluster nahe Vignette/Teich. */
  mushrooms: ZielszenePropPos[];
}

/** Weltgen-Instanzen mit Bindungs-Offset (gleiche Kette wie propsGltf.ts —
 * placeProps + bindingOffsetPosition), rein + deterministisch. */
function zielszeneWorldgenInstances(): ZielszenePropPos[] {
  const raw: PropInstance[] = [
    ...placeProps(FIELD, PROP_WORLDGEN_SEED, MOOR_SET),
    ...placeProps(FIELD, PROP_WORLDGEN_SEED, RUINS_SET),
  ];
  return raw.map((inst) => {
    const p = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
    return { typeId: inst.typeId, x: p.x, z: p.z };
  });
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
}

/**
 * Baut das LAYOUT der Ziel-Szene (rein, kein three, kein DOM): gleicher Seed →
 * bitgleiches Layout (gepinnt in tests/render3d-zielszene.test.ts). Die Szene
 * besteht aus Bestandteilen, die der normale Renderer-Pfad ohnehin liefert
 * (Worldgen-Requisiten via PropFieldGltf, Wasser via WorldField) — hier wird
 * nur DETERMINISTISCH ausgewählt, nichts verschoben.
 */
export function buildZielszeneLayout(seed: number = ZIELSZENE_SEED): ZielszeneLayout {
  const rng = mulberry32(seed);

  // Held: Worldfield-Anker (Feld-Zentrum, deterministisch — World-Seed fix).
  const anchor = findWalkableAnchor();
  const hero = { x: anchor.x, z: anchor.z, dirX: 0, dirZ: 1 };

  // 15 Gegner im Kreis, Klassen zyklisch skeleton/bat/ghoul (echte Atlas-Typen).
  const enemies: ZielszeneEnemyPos[] = [];
  for (let i = 0; i < ZIELSZENE_ENEMY_COUNT; i++) {
    const angle = (i / ZIELSZENE_ENEMY_COUNT) * Math.PI * 2;
    const r = ZIELSZENE_ENEMY_RADIUS_M + (rng() * 2 - 1) * ZIELSZENE_RADIUS_JITTER_M;
    let x = hero.x + Math.cos(angle) * r;
    let z = hero.z + Math.sin(angle) * r;
    // Begehbar nudge: deterministisch in 0,5-m-Schritten Richtung Held.
    for (let step = 0; step < 8 && !walkableAt(x, z); step++) {
      x += (hero.x - x) * 0.5;
      z += (hero.z - z) * 0.5;
    }
    enemies.push({
      x,
      z,
      type: ZIELSZENE_ENEMY_TYPES[i % ZIELSZENE_ENEMY_TYPES.length],
      classId: ZIELSZENE_ENEMY_IDS[i % ZIELSZENE_ENEMY_IDS.length],
    });
  }

  // Ruinen-Vignette: nächstes ruin_*-Prop zum Feld-Zentrum, Mitglieder im Radius.
  const instances = zielszeneWorldgenInstances();
  const cx = FIELD_M / 2;
  const cz = FIELD_M / 2;
  const ruins = instances.filter((p) => p.typeId.startsWith("ruin_"));
  if (ruins.length === 0) throw new Error("zielszene: keine ruin_*-Instanzen im Worldgen-Placement");
  let vignetteCenter = ruins[0];
  let best = dist2(ruins[0].x, ruins[0].z, cx, cz);
  for (const p of ruins) {
    const d = dist2(p.x, p.z, cx, cz);
    if (d < best) {
      best = d;
      vignetteCenter = p;
    }
  }
  const vignetteMembers = ruins
    .filter((p) => dist2(p.x, p.z, vignetteCenter.x, vignetteCenter.z) <=
      ZIELSZENE_VIGNETTE_RADIUS_M * ZIELSZENE_VIGNETTE_RADIUS_M)
    .sort((a, b) => dist2(a.x, a.z, vignetteCenter.x, vignetteCenter.z) -
      dist2(b.x, b.z, vignetteCenter.x, vignetteCenter.z));

  // Teich: nächste Wasserzelle zur Vignette (dieselbe Semantik wie die
  // Ufer-Kamera — das Wasser wird vom WorldField gerendert).
  const pond = findShore(vignetteCenter.x, vignetteCenter.z);

  // Pilzgruppe: dichtestes moor_mushroom-Cluster — Zentrum = die Pilz-Instanz
  // mit den meisten Nachbarn im Radius (Tie-Break: nächste zur Vignette).
  const mushroomsAll = instances.filter((p) => p.typeId === "moor_mushroom");
  if (mushroomsAll.length === 0) {
    throw new Error("zielszene: keine moor_mushroom-Instanzen im Worldgen-Placement");
  }
  let mushroomCenter = mushroomsAll[0];
  let mushroomBest = -1;
  for (const p of mushroomsAll) {
    const neighbours = mushroomsAll.filter((q) =>
      dist2(p.x, p.z, q.x, q.z) <= ZIELSZENE_MUSHROOM_RADIUS_M * ZIELSZENE_MUSHROOM_RADIUS_M).length;
    const score = neighbours * 1e6 - dist2(p.x, p.z, vignetteCenter.x, vignetteCenter.z);
    const curScore = mushroomBest;
    if (score > curScore) {
      mushroomBest = score;
      mushroomCenter = p;
    }
  }
  const mushrooms = mushroomsAll
    .filter((p) => dist2(p.x, p.z, mushroomCenter.x, mushroomCenter.z) <=
      ZIELSZENE_MUSHROOM_RADIUS_M * ZIELSZENE_MUSHROOM_RADIUS_M)
    .sort((a, b) => dist2(a.x, a.z, mushroomCenter.x, mushroomCenter.z) -
      dist2(b.x, b.z, mushroomCenter.x, mushroomCenter.z));

  return { seed, hero, enemies, vignette: { center: vignetteCenter, members: vignetteMembers }, pond, mushrooms };
}

// ---------------------------------------------------------------------------
// Rein: Zielbild-Zahlen (scene-vs-target-Korridore)
// ---------------------------------------------------------------------------

export interface ZielszeneMetrics {
  /** Mittlere Luminanz (Rec.709, 0–255-Skala) — Korridor 50–75. */
  lumaMean: number;
  /** % flächiges Grün (grün-dominante px) — Korridor < 8 %. */
  greenPct: number;
  /** % warm (Laterne, orange-dominant) — Korridor 3–8 %. */
  warmPct: number;
  /** % türkis (Leuchtakzente, cyan-teal) — Korridor 3–12 %. */
  turkisPct: number;
  /** Mittlere Sättigung (HSV, 0–1) — Korridor ≥ 0,3. */
  saturationMean: number;
}

/**
 * Zielkorridore aus Wissen/Zielbild-Umsetzung.md F10 (scene-vs-target).
 */
export const ZIELSZENE_KORRIDORE = {
  lumaMean: { min: 50, max: 75 },
  greenPct: { max: 8 },
  warmPct: { min: 3, max: 8 },
  turkisPct: { min: 3, max: 12 },
  saturationMean: { min: 0.3 },
} as const;

/**
 * Zielbild-Zahlen über RGBA-Pixeln (0–255). REIN, kein DOM — der Probe ruft
 * sie im Browser auf dem Canvas-Buffer auf, der gepinnte Test auf
 * synthetischen Buffern (eine Definition, zwei Konsumenten).
 *
 * Definitionen (scene-vs-target.mjs existiert im Repo nicht — eigene kleine
 * Messung laut Briefing, semantisch an Zielbild-Umsetzung F1/F10 angelehnt):
 *  - Luma: Mittelwert Rec.709-Luminanz (0–255).
 *  - flächiges Grün: g > 1,15·r UND g > 1,15·b UND g > 30 (moosgrüne Flächen).
 *  - warm: r > g ≥ b UND (r − b) ≥ 40 UND r ≥ 60 (Laternen-Orange).
 *  - türkis: g > 1,2·r UND b > 1,2·r UND min(g, b) > 30 (Pilz-/Mond-Akzente).
 *  - Sättigung: Mittelwert (max−min)/max über ALLE Pixel — Pixel mit max = 0
 *    (schwarz) zählen 0 (0–1).
 * Alle Werte mit 2-px-Raster (wie die Metrik-Fn des scene-probe).
 */
export function computeZielszeneMetrics(
  data: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
): ZielszeneMetrics {
  let n = 0;
  let lumaSum = 0;
  let green = 0;
  let warm = 0;
  let turkis = 0;
  let satSum = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max > 0) satSum += (max - min) / max;
      if (g > 1.15 * r && g > 1.15 * b && g > 30) green++;
      if (r > g && g >= b && r - b >= 40 && r >= 60) warm++;
      if (g > 1.2 * r && b > 1.2 * r && Math.min(g, b) > 30) turkis++;
      n++;
    }
  }
  if (n === 0) throw new Error("computeZielszeneMetrics: leerer Buffer");
  return {
    lumaMean: lumaSum / n,
    greenPct: (green / n) * 100,
    warmPct: (warm / n) * 100,
    turkisPct: (turkis / n) * 100,
    saturationMean: satSum / n,
  };
}

export interface ZielszeneCorridorResult {
  key: keyof ZielszeneMetrics;
  value: number;
  min?: number;
  max?: number;
  pass: boolean;
}

/** Korridor-Auswertung (rein): je Kennzahl Wert + Grenzen + pass. */
export function evaluateZielszeneCorridors(m: ZielszeneMetrics): ZielszeneCorridorResult[] {
  const out: ZielszeneCorridorResult[] = [];
  const korridore = ZIELSZENE_KORRIDORE as Record<string, { min?: number; max?: number }>;
  for (const key of Object.keys(ZIELSZENE_KORRIDORE) as (keyof ZielszeneMetrics)[]) {
    const c = korridore[key as string];
    const v = m[key];
    out.push({
      key,
      value: v,
      ...(c.min !== undefined ? { min: c.min } : {}),
      ...(c.max !== undefined ? { max: c.max } : {}),
      pass: (c.min === undefined || v >= c.min) && (c.max === undefined || v <= c.max),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// SimSource: statische 15-Gegner-Szene (frozen — Reproduzierbarkeit)
// ---------------------------------------------------------------------------

/**
 * SimSource der Ziel-Szene: SoA-Sicht mit den 15 Layout-Gegnern um den Helden,
 * FACING Richtung Held, Frame 0. advance() ist bewusst ein No-op (Zeit friert
 * auf 0) — gleicher Seed ⇒ bitgleiches Bild in jedem Lauf. kind „mock“: eine
 * DEBUG-Quelle (wie mockSim), kein Sim-Takt.
 */
export function createZielszeneSource(layout: ZielszeneLayout = buildZielszeneLayout()): SimSource {
  const n = layout.enemies.length;
  const view: SimView = {
    playerX: layout.hero.x,
    playerZ: layout.hero.z,
    playerDirX: layout.hero.dirX,
    playerDirZ: layout.hero.dirZ,
    count: n,
    x: new Float32Array(n),
    z: new Float32Array(n),
    vx: new Float32Array(n),
    vz: new Float32Array(n),
    type: new Uint8Array(n),
    frame: new Uint8Array(n),
    facing: new Uint8Array(n),
    time: 0,
  };
  for (let i = 0; i < n; i++) {
    const e = layout.enemies[i];
    view.x[i] = e.x;
    view.z[i] = e.z;
    view.type[i] = e.type;
    // 8-Richtungen-Facing Richtung Held (Vertrag mockSim.advance: atan2(dx, dz)).
    const a = Math.atan2(layout.hero.x - e.x, layout.hero.z - e.z);
    view.facing[i] = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  }
  return {
    kind: "mock",
    label: `ZIELSZENE seed=${layout.seed}`,
    view,
    advance: () => {
      /* frozen: Ziel-Szene ist statisch — gleicher Seed, gleiche Zahlen */
    },
    animTime: () => 0,
    enemyCount: () => view.count,
  };
}

// ---------------------------------------------------------------------------
// Browser-Entry: Renderer-Verdrahtung (nur importiert + konfiguriert)
// ---------------------------------------------------------------------------

export interface ZielszeneInventory {
  enemyCount: number;
  enemyClassIds: string[];
  vignetteMembers: number;
  vignetteCenter: { x: number; z: number };
  pond: { x: number; z: number; isWater: boolean };
  mushroomCount: number;
  hero: { x: number; z: number };
  seed: number;
}

/** Inventar der laufenden Szene (Probe/Abnahme-Beleg). */
export function zielszeneInventory(layout: ZielszeneLayout): ZielszeneInventory {
  return {
    enemyCount: layout.enemies.length,
    enemyClassIds: layout.enemies.map((e) => e.classId),
    vignetteMembers: layout.vignette.members.length,
    vignetteCenter: { x: layout.vignette.center.x, z: layout.vignette.center.z },
    pond: {
      x: layout.pond.x,
      z: layout.pond.z,
      isWater: cellAt(layout.pond.x, layout.pond.z) === CELL_WATER,
    },
    mushroomCount: layout.mushrooms.length,
    hero: { x: layout.hero.x, z: layout.hero.z },
    seed: layout.seed,
  };
}

/**
 * Bootet die Ziel-Szene im Browser (gleicher Rendepfad wie main.ts —
 * WorldField/Details/Props/Lights/Billboards/Post unverändert konsumiert).
 * preserveDrawingBuffer ist an (Probe liest den Buffer für die Zielbild-Zahlen).
 * mode "ref" (Default) = bestehende 15-Gegner-Szene (bitgleich, Rückwärts-
 * Pflicht); mode "m25" = Dichte-Variante (300 Gegner + 6 Evo-Signaturen,
 * Lane m11-zielszene-minute25-ref).
 */
export function createZielszeneRenderer(mode: "ref" | "m25" = "ref"): void {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true, // Metric-Readback (canvas.toDataURL) im Probe
  });
  let curW = ZIELSZENE_RES_W;
  let curH = ZIELSZENE_RES_H;
  renderer.setSize(curW, curH, false);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ZIELSZENE_CAM_GAME.fov, curW / curH, 0.5, 300);

  const layout: ZielszeneLayout | ZielszeneM25Layout =
    mode === "m25" ? buildZielszeneM25Layout() : buildZielszeneLayout();
  const source =
    mode === "m25" ? createZielszeneM25Source(layout as ZielszeneM25Layout) : createZielszeneSource(layout);
  const sim = source.view;

  const lights = new LightsRig(scene);
  const post = new PostPipeline(renderer, curW, curH);
  const world = new WorldField(null);
  scene.add(world.group);
  const details = new DetailLayer();
  scene.add(details.group);
  const props = new PropFieldGltf(sim.playerX, sim.playerZ);
  scene.add(props.group);
  const billboards = new BillboardLayer(sim, scene);
  // FX-Ebene NUR im m25-Modus (Verbrauch der bestehenden fx/weaponsVfx-Verträge;
  // die 15er-Referenz-Szene bleibt ohne FX — Rückwärts-Pflicht).
  const m25Layout = mode === "m25" ? (layout as ZielszeneM25Layout) : null;
  const fx = m25Layout ? new FxLayer(scene, new SimEventRing(64)) : null;
  // TTL-Gate je Evo-Signatur (Reviewer-Fix): letzte Spawn-Zeit (fx-Sekunden)
  // + TTL des Plans — neu wird nur gespawnt, wenn die EIGENE TTL abgelaufen ist.
  const evoLastSpawn: number[] = m25Layout ? m25Layout.evoSignatures.map(() => Number.NEGATIVE_INFINITY) : [];
  const evoTtl: number[] = m25Layout ? m25Layout.evoSignatures.map(() => 0) : [];
  let fxTime = 0;

  const biomeScratch = new Float32Array(3);

  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    renderer.info.reset();
    source.advance(dt); // no-op (frozen)

    lights.update(sim.playerX, sim.playerZ, 0);
    lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
    billboards.update(sim, lights.lantern.position, 0);

    // m25: 6 Evo-Signaturen persistent — TTL-gegate Spawns über den
    // BESTEHENDEN Vertrag (weaponVfxPlan + spawnWeaponFx, kein Edit an
    // fx.ts/weaponsVfx.ts). Reviewer-Fix 2026-11-29: ein Spawn JEDE Frame
    // belegt jeweils den NÄCHSTEN Quad-Slot (Cursor-Rotation) und stapelte
    // jede Signatur ~21× additiv im 128er-Puffer = künstliches White-out.
    // Jetzt: neu nur, wenn die EIGENE TTL (plan.ttl = deathLifetime)
    // abgelaufen ist — live bleiben ~6-12 Quads, der Cursor läuft erst nach
    // 128 Spawns (≫ 10 s) um und trifft dann längst abgelaufene Slots.
    // Die Signatur verlischt linear über die TTL (2D-Semantik) und glüht
    // beim Respawn wieder auf. Feste Reihenfolge + fester Salt ⇒ deterministisch.
    if (fx && m25Layout) {
      fxTime += dt;
      for (let i = 0; i < m25Layout.evoSignatures.length; i++) {
        if (fxTime - evoLastSpawn[i] < evoTtl[i]) continue;
        const e = m25Layout.evoSignatures[i];
        const plan = weaponVfxPlan(e.id);
        if (!plan) continue;
        fx.spawnWeaponFx(plan, e.x, e.z, i + 1);
        evoLastSpawn[i] = fxTime;
        evoTtl[i] = plan.ttl;
      }
      fx.update(dt, camera);
    }

    // Spiel-Kamera: Zweig „game" aus main.ts (CAM_SETUP.game, nur gelesen) —
    // Spieler-relativ + Texel-Snap, unverändert übernommen.
    const groundY = heightNearest(sim.playerX, sim.playerZ);
    const tilt = ((ZIELSZENE_CAM_GAME.tiltDeg ?? 50) * Math.PI) / 180;
    const dist = ZIELSZENE_CAM_GAME.dist ?? 14;
    const texel = (2 * dist * Math.tan(((ZIELSZENE_CAM_GAME.fov ?? 25) * Math.PI) / 360)) / curH;
    const sx = Math.round(sim.playerX / texel) * texel;
    const sz = Math.round(sim.playerZ / texel) * texel;
    camera.position.set(sx, groundY + Math.sin(tilt) * dist, sz - Math.cos(tilt) * dist);
    camera.fov = ZIELSZENE_CAM_GAME.fov ?? 25;
    camera.updateProjectionMatrix();
    camera.lookAt(sx, groundY + (ZIELSZENE_CAM_GAME.lift ?? 0.6), sz);

    world.update(camera.position, lights.lantern.position, 0);
    details.update(camera.position, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), 0);
    post.render(scene, camera);

    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);

  /** Qualitätswechsel (Probe: 960×540 ↔ 1280×720) — Muster main.ts setResolution. */
  function setResolution(w: number, h: number): void {
    renderer.setSize(w, h, false);
    post.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    curW = w;
    curH = h;
  }

  // Beleg-Hook des Probes (eigener Name, kein Konflikt mit __lf3d):
  (window as unknown as Record<string, unknown>).__lf3dz = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    setResolution,
    mode,
    inventory: () => (m25Layout ? zielszeneM25Inventory(m25Layout) : zielszeneInventory(layout)),
    layout,
    /** Nur m25: Sichtbarkeits-Zähler je Evo-Signatur (Frustum-Test am
     * Effekt-Zentrum, Boden + WEAPON_VFX_HEIGHT.signature) — der Probe
     * schreibt die Zähler ins JSON. */
    evoVisibility: m25Layout
      ? () => {
          const projScreen = new THREE.Matrix4().multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse,
          );
          const frustum = new THREE.Frustum().setFromProjectionMatrix(projScreen);
          return m25Layout.evoSignatures.map((e) => {
            const plan = weaponVfxPlan(e.id);
            const y = heightNearest(e.x, e.z) + (plan?.height ?? 0.7);
            return {
              id: e.id,
              x: e.x,
              z: e.z,
              visible: frustum.containsPoint(new THREE.Vector3(e.x, y, e.z)),
            };
          });
        }
      : null,
    /** PNG-DataURL des exakten Buffers (preserveDrawingBuffer = an). */
    capture: () => canvas.toDataURL("image/png"),
    /** Zielbild-Zahlen auf einer PNG-DataURL (eine Definition mit dem Test). */
    computeMetrics: async (dataUrl: string): Promise<ZielszeneMetrics> => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      const ctx = cv.getContext("2d");
      if (!ctx) throw new Error("kein 2d-Kontext");
      ctx.drawImage(img, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height);
      return computeZielszeneMetrics(data, width, height);
    },
    propsReady: props.ready as Promise<unknown>,
    calls: () => renderer.info.render.calls,
  };
}

// Browser-Boot NUR mit ?zielszene=1 (Referenz-Szene) oder ?zielszene=m25
// (Dichte-Variante, Lane m11-zielszene-minute25-ref). index.html lädt main.ts;
// der Probe ersetzt main.ts per Route-Interception durch einen Stub, der
// dieses Modul importiert. In node (Tests) kein window → kein Boot,
// side-effect-frei.
if (typeof window !== "undefined") {
  const q = new URLSearchParams(location.search);
  const zs = q.get("zielszene");
  if (zs === "1") createZielszeneRenderer();
  else if (zs === "m25") createZielszeneRenderer("m25");
}

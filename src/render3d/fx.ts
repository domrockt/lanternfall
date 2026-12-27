/**
 * Effekt-Licht-Ebene für den HD-2D-Renderer (Plan v2 T1-Schnitt m11-port-fx,
 * Lane m11-render3d-fx-layer K1+K2).
 *
 * Verbraucher-Seite des S2-Ereignisvertrags: Diese Ebene konsumiert den
 * gemergten `SimEventRing` (src/sim/events.ts) per `drain` und erzeugt
 * additive Licht-/Sprite-Effekte — bisher hatte der 3D-Proto KEINE Effekte
 * (Treffer, Tode, Truhen-Moment unsichtbar).
 *
 * Effekt-Mapping (K1):
 * - HIT        → gebackener 8-Ton-Einschlag (`*-einschlag-f0`-Tile, K2 der
 *                Lane m11-render3d-fx-hit-einschlag; `aux` = Schaden skaliert
 *                die Intensität, gedämpft — Near-White-Hebel: Maximum 1.0).
 *                Fehlt das Tile, rendert die alte prozedurale Glow-Maske.
 * - DEATH      → Verlösch-Funken am Slot (glutfarbenes, flackernd schrumpfendes
 *                Billboard).
 * - CHEST      → Glow-Puls an der Truhen-Mitte (Dauer/Helligkeit; Phasen-Hebel
 *                ist `chestGlowPhase` aus src/sim/systems-chest.ts — NUR
 *                importiert, nie dort geändert).
 * - BOSS       → Bodenring (karmesin, expandierend).
 * - LEVEL_UP   → Bodenring (warm, expandierend) — Anker ist der Spieler
 *                (Event trägt keine Position, `index` = -1): Option
 *                `levelUpAnchor` ist ein veränderliches {x,z}-Objekt, das der
 *                Anschluss (Folge-Karte an main.ts) je Frame aktuell hält.
 *                Ohne Option liegt der Ring am Ursprung (dokumentierter
 *                Anschluss-Punkt).
 *
 * Rendering (K1): instanzierte additive Quads — ZWEI Attribut-Gruppen
 * (§10 „EIN Drawing-Aufruf je Attribut-Gruppe je Layer“):
 * - Quads (Billboard-Glows: HIT/DEATH/CHEST) — 1 Draw-Call,
 * - Ringe (flach auf dem Boden: BOSS/LEVEL_UP) — 1 Draw-Call.
 * Jede Gruppe ist ein `InstancedBufferGeometry` mit FESTER Kapazität; die
 * Instanzattribute werden je Frame in die vorallokierten Float32Arrays
 * geschrieben (`instanceCount` = lebende Effekte, Gruppe unsichtbar bei 0).
 *
 * KEINE Allokation im Hot Path (Muster src/sim/events.ts, Android-Regel):
 * - Effekt-Slots werden im Konstruktor angelegt; `onSimEvent` schreibt nur in
 *   vorhandene Slot-Objekte (Ring-Cursor: Überlauf verwirft das älteste Licht
 *   und zählt `droppedQuads`/`droppedRings`).
 * - `update` iteriert ohne Hilfsarray und schreibt in die Attribut-Arrays.
 *
 * DRAIN-VERTRAG (K2, src/sim/events.ts): konsumiert wird ausschließlich per
 * `ring.drain(this)`; in denselben Ring wird NIEMALS gepusht — Push während
 * des Drains ist verboten und würde einen `RangeError` werfen. `onSimEvent`
 * berührt den Ring nicht.
 *
 * Anschluss (Folge-Karte, NICHT Teil dieser Lane): src/render3d/main.ts
 * instanziiert die Ebene nach dem Sim-Bind (`new FxLayer(scene, ring)`),
 * ruft `fx.update(dt, camera)` im Frame und hält `levelUpAnchor` aktuell.
 * Diese Lane fasst main.ts NICHT an (fremder Claim m11-render3d-hud-bind).
 *
 * Cap/LOD (Lane m11-render3d-fx-cap-500, K2): im 500er-Chaos ist die
 * Billboard-Gruppe zu 100 % gesaettigt (K1-Befund, docs/lanes/
 * m11-render3d-fx-cap-500.md) — Billboard-Glows tragen deshalb einen
 * Entfernungs-LOD (Ausblenden lodNearM..lodFarM, Drop jenseits lodFarM) und
 * ein harta konfigurierbares Nutzungs-Cap (fernste zuerst, deterministisch
 * ueber Distanzbaender; siehe FX_LOD/FX_CAP_DEFAULT). Ringe nur Cap, kein
 * LOD. Metrik: `renderedQuads`/`renderedRings` = gerenderte Instanzen,
 * `liveQuads`/`liveRings` bleibt aktive Slots (Vertrag K1-Lane).
 */
import * as THREE from "three";
import { PAL } from "../palette";
import { pxToM } from "../sim/units";
import { SIM_EVENT, SIM_WEAPON_ID, SIM_WEAPON_ID_BY_ID, type SimEvent, type SimEventHandler, type SimEventRing } from "../sim/events";
import { chestGlowPhase } from "../sim/systems-chest";
import { heightNearest } from "./worldfield";
import { GroundFxLayer, GROUND_FX_ANCHOR_MAX_M, GROUND_FX_BACKSWING_DELAY_S, groundFxHalfExtentM } from "./groundFx";
import { DeathEmberSystem, DEATH_EMBERS_PC, DEATH_EMBERS_TABLET, emberPointScale, emberMaxPx } from "./effekte/deathEmbers";
import { liveWeaponRadiusPx } from "./weaponRadiusLive";
import type { WeaponVfxPlan, WeaponVfxSpriteSet } from "./weaponsVfx";
import {
  WEAPON_FX_KIND,
  WEAPON_VFX_SPRITES,
  coreTintTriple,
  weaponVfxCoreTint,
  kuehlChromaTriple,
  weaponVfxGroundLookup,
  weaponVfxKuehlChroma,
  weaponVfxSpriteModColor,
  FX_EXTRA_SPRITE_SETS,
} from "./weaponsVfx";

/**
 * Waffen-/Evo-FX (Lane m11-render3d-weapon-vfx-bind K3): die Ebene nimmt
 * zusätzlich plan-getriebene Waffen-Effekte an — `spawnWeaponFx(plan, x, z)`
 * schreibt über denselben writeQuad-Pfad in die BESTEHENDE Billboard-Gruppe
 * (kein Umbau der Pipeline, keine neue Attribut-Gruppe, Budget §10 bleibt).
 * Grund für den plan-getriebenen Weg (kein Ring-Event): der SimEventRing
 * trägt keine Waffen-Id (K1-Befund, weaponsVfx.ts-Kopf).
 */

/** Kapazität der Billboard-Gruppe (Treffer/Verlösch-Glows). */
export const FX_QUAD_CAPACITY = 128;
/** Kapazität der Bodenring-Gruppe (Boss/Level-Up — seltene Ereignisse). */
export const FX_RING_CAPACITY = 16;

/** Lebensdauern in Sekunden (deterministische Vertragswerte, K4 testet sie). */
export const FX_TTL = {
  hit: 0.12,
  chest: 1.4,
  bossRing: 1.0,
  levelUpRing: 0.9,
} as const;

/** Kantenlänge der Billboard-Glows in Metern (Basis; Treffer skaliert leicht). */
export const FX_SIZE = {
  hit: 1.0,
  chest: 1.6,
} as const;

/** Helligkeitsdeckel pro Effekt (Near-White-Hebel: nie > 1.0). */
export const FX_INTENSITY = {
  hitBase: 0.35,
  hitPerDamage: 1 / 60,
  hitMax: 1.0,
  chest: 0.9,
  bossRing: 0.8,
  levelUpRing: 0.7,
} as const;

/** Effektmittelpunkt über dem Boden (m) je Billboard-Art (reviewer Sollte 2). */
export const FX_HEIGHT = {
  hit: 0.9,
  chest: 0.7,
} as const;

/** Bodenringe: Start-/Max-Radius (m) je Art + Z-Fighting-Offset (reviewer Sollte 2). */
export const FX_RING = {
  bossStart: 0.5,
  bossMax: 4.0,
  levelUpStart: 0.4,
  levelUpMax: 2.6,
  groundOffset: 0.03,
} as const;

/**
 * Distanz-LOD + Nutzungs-Cap (Lane m11-render3d-fx-cap-500, K2): die Effekt-
 * Ebene darf im 500er-Chaos (Minute-25-Dichte) nicht ungebremst wachsen —
 * die Billboard-Gruppe ist im Chaos zu 100 % gesaettigt (K1-Befund:
 * liveQuads 128/128, Haelfte der Glows 12–40 m fern, Overdraw ohne
 * Lesbarkeitsgewinn). Staffelung:
 * - **LOD:** Billboard-Glows zwischen `lodNearM` und `lodFarM` blenden
 *   linear bis auf den Alpha-Boden `minAlpha` aus (K3 dieser Lane), jenseits
 *   von `lodFarM` werden sie gar nicht mehr gerendert
 *   (Slot bleibt aktiv und altert weiter — nur die INSTANZ entfaellt).
 * - **Cap:** `capQuads`/`capRings` sind harte Obergrenzen GERENDERTER
 *   Instanzen. Ueber dem Cap werden die fernsten zuerst nicht gerendert —
 *   deterministisch ueber Distanzbaender (Breite `lodBandM`), innerhalb
 *   eines Bands in Slot-Index-Reihenfolge (stabil, kein RNG, keine
 *   Sortier-Allokation).
 * - Ohne Kamera (`update(dt)` ohne camera, Tests/Probe-Registrierung) gilt
 *   kein LOD (alle Distanzen 0), das Cap greift nach Slot-Index.
 * Ringe bewusst OHNE Distanz-LOD: Boss-/Level-Up-Ringe sind seltene,
 * spielrelevante Signale; das Ring-Cap greift erst im Extremfall.
 *
 * Fenster-Messung (Lane m11-render3d-fx-lod-fenster K1, Probe am echten
 * Game-Entry, Mesa RPL-S): die Spiel-Kamera (dist 25, tilt 50°, fov 25) sieht
 * den Boden von 9,98 m (unterer Rand) bis **24,84 m (oberer Bildrand)** vor
 * der Kamera. Das alte Fenster 9..18 m deckte davon nur 73 % — jenseits 18 m
 * war das ferne Bilddrittel effektlos (Probe: 21/24 m renderedQuads 0,
 * lodSkippedQuads 1). Das Fenster reicht deshalb bis hinter den gemessenen
 * BODEN-ECKPUNKT (farM 32), damit die LOD-Kante NICHT im sichtbaren Bild liegt;
 * die Daempfung endet im Fernband auf dem Alpha-Boden statt auf 0.
 */
export const FX_LOD = {
  nearM: 10,
  // Der Bildrand ist NICHT die Bildmitte: top-center trifft den Boden bei
  // 24,84 m (K1-Probe), der sichtbare BODEN-ECKPUNKT (NDC ±1/1) aber erst bei
  // 28,6 m (16:9) bzw. 29,9 m (780x360, aspect 2,17) — reviewer-Befund K6.
  // farM 32 haelt den Hartabschnitt (alpha 0,5 -> 0) fuer alle Ziel-Viewports
  // draussen (Puffer 2,1 m bei 780x360) und deckt auch 21:9.
  farM: 32,
  bandM: 2,
  maxBands: 64,
  // Alpha-Boden (art-director K6: 0,4 las sich im 24-m-Band als kalt-oliver
  // Dunst; 0,5 haelt dort einen warmen Lichtpunkt). Untergrenze der Abnahme
  // bleibt 0,4.
  minAlpha: 0.5,
} as const;

/** Standard-Nutzungs-Caps (gerenderte Instanzen; konfigurierbar je Option). */
export const FX_CAP_DEFAULT = {
  quads: 64,
  rings: 12,
} as const;

/**
 * Mehr-Quad-Pfad für Waffen-/Evo-Signaturen (Lane m11-render3d-fx-shapes K2,
 * Feature-Flag): `spawnWeaponFx` schreibt je Plan ALLE Form-Bausteine
 * (`plan.quads`, Haupt-Quad + Satelliten) in die BESTEHENDE Billboard-Gruppe —
 * Partikel-Schweife (phoenix), Kristall-Ring (eternal_winter), Ketten-Pendel
 * (flail/wrath_pendulum), Blitz-Echo (thunder_seal), Wispen (soul_beacon).
 * Default EIN; `multiQuad: false` stellt den Ein-Quad-Pfad der Vorgänger-Lane
 * wieder her (Bitgleichheit über plan.form/plan.variant, Probe/Test-Hebel).
 * Sim-Events (HIT/DEATH/CHEST) nutzen den Pfad NICHT — deren Ein-Quad-Vertrag
 * bleibt unberührt. Cap: Satelliten zählen als normale Quads gegen
 * FX_CAP_DEFAULT.quads (64 unverändert, fernste zuerst).
 */
export const FX_MULTI_QUAD = true;

/**
 * Sprite-Atlas der gebundenen Waffen-/Evo-FX (Lane m11-render3d-fx-sprites-bind
 * K2): die 59 gebundenen Flipbook-Frames (WEAPON_VFX_SPRITES, Zuordnungstabelle
 * docs/lanes/m11-render3d-fx-sprites-bind.md K1) werden zur Laufzeit aus
 * `public/v2/fx/<name>-f<N>.png` (512 px) in EINEN 1024×1280-Atlas geblittet
 * (128-px-Tiles, 8×10 = 80 Slots für 59 Frames + 10 Einschläge; 5,0 MiB VRAM
 * statt ~83 MB Einzeltexturen — Android-Budget) und über ein zusätzliches
 * Instanz-Attribut `iSprite` (tile0, frames, 0, flag) im Quad-Shader gesampelt. EIN zusätzlicher Draw-Call
 * (gleiche Attribut-Gruppe), statt 83 Einzelbindungen (§10).
 *
 * - **Kein Upscale (Pin):** 32 Texel/m — größte gebundene Quad-Kante 3 m →
 *   96 Texel ≤ 128 Tile-px (Test). Quellen werden beim Blit auf 128 px
 *   RUNTERSKALIERT (eine Pixelgröße, gemalte Sprites verlieren keine Kanten).
 * - **Flipbook:** Frame-Index = floor(age01 × frames), geklemmt — deterministisch.
 * - **Farbraum:** NoColorSpace (Raw-Bytes als additive Intensität — gleiche
 *   Konvention wie billboards.ts/sprites.ts; Sprite-Farben sind mit den
 *   gepinnten PAL-Hex gebacken).
 * - **Fallback:** Sim-Events, Satelliten-Quads und alle Quads BIS der Atlas
 *   bereit ist (oder bei Lade-/Canvas-Fehlern dauerhaft) rendern die
 *   prozedurale Glow-Maske (`iSprite.w = 0`) — kein Crash, Muster
 *   billboards.ts-Mock-Fallback.
 */
export const FX_SPRITE_TILE_PX = 128;
/** Spalten des Runtime-Atlas; row-major (tile = row·Spalten + col). */
export const FX_SPRITE_ATLAS_TILES = 8;
/**
 * Zeilen (K2, Lane m11-render3d-hit-evo-atlas): 8×8 war mit 64/64 voll, die
 * 5 Evo-/Lantern-Einschläge brauchen Platz. 8×10 = 80 Slots, 69 belegt.
 * RGBA8 1024×1280 = 5,0 MiB statt 4,0 MiB (+1,0 MiB ≪ +8-MB-Android-Budget).
 */
export const FX_SPRITE_ATLAS_ROWS = 10;
/** Breite in px (bestehender Pin: TILE_PX × Spalten). */
export const FX_SPRITE_ATLAS_PX = FX_SPRITE_TILE_PX * FX_SPRITE_ATLAS_TILES; // 1024
/** Höhe in px (Zeilen × TILE_PX) — Canvas-Höhe und v-Tile-Schritt. */
export const FX_SPRITE_ATLAS_HEIGHT_PX = FX_SPRITE_TILE_PX * FX_SPRITE_ATLAS_ROWS; // 1280
/** Gesamtkapazität in Tiles (Spalten × Zeilen). */
export const FX_SPRITE_ATLAS_SLOTS = FX_SPRITE_ATLAS_TILES * FX_SPRITE_ATLAS_ROWS; // 80
/** Weltpixel-Dichte des Renderers (32 Texel/m, Leitfaden) — Upscale-Pin-Basis. */
export const FX_SPRITE_TEXEL_PER_M = 32;
/** Basis-URL der FX-Sprites (public/v2/fx wird unter /v2/fx serviert). */
export const FX_SPRITE_BASE_URL = "/v2/fx";

/** Eine Tile-Zuordnung: Frame-Dateiname → Atlas-Tile-Index (row-major). */
export interface FxSpriteTileRef {
  /** Frame-Dateiname ohne Endung (z. B. "ember-projektil-f0"). */
  readonly name: string;
  /** Atlas-Tile-Index 0..79 (Zeile-major: tile = row·8 + col). */
  readonly tile: number;
}

/**
 * Deterministische Tile-Zuordnung: Signatur-Reihenfolge = Import-Reihenfolge
 * von WEAPON_VFX_SPRITES (Insertion-Order, stabil), Frames f0…f{N-1} je Set
 * aufsteigend. Reine Funktion — Test/Probe rechnen dieselbe Tabelle.
 */
export function fxSpriteTiles(): readonly FxSpriteTileRef[] {
  const out: FxSpriteTileRef[] = [];
  let tile = 0;
  for (const set of Object.values(WEAPON_VFX_SPRITES)) {
    for (let f = 0; f < set.frames; f++) {
      out.push({ name: `${set.base}-f${f}`, tile: tile++ });
    }
  }
  // Zusatz-Sets ohne Waffen-Signatur (K2 dieser Lane): die additive Licht-Ebene
  // des Flegels (`flail-swing-light-f0..3`) liegt im selben Atlas, ist aber
  // kein Waffen-Plan — eigene Liste, damit `WEAPON_VFX_SPRITES` (= 12 Signa-
  // turen, Test-Pin) unverändert bleibt.
  for (const set of FX_EXTRA_SPRITE_SETS) {
    for (let f = 0; f < set.frames; f++) {
      out.push({ name: `${set.base}-f${f}`, tile: tile++ });
    }
  }
  return out;
}

/**
 * Einschlag-Tiles der Basiswaffen (K2, Lane m11-render3d-fx-hit-einschlag):
 * die 5 gebackenen `*-einschlag-f0`-Sprites der Basiswaffen belegen die Tiles
 * 59…63. Die Evolutions-/Lantern-Einschläge stehen getrennt darunter
 * (`FX_HIT_IMPACT_EVO_BASES`, Tiles 64…68) — der 8×10-Atlas hat 80 Slots.
 * `flail` bleibt Default: körperlicher, waffen-neutraler Aufprall (grauer
 * 8-Ton-Stern mit dunkler Kontur), lesbar auf dunklem Moorboden UND auf der
 * warmen Laternen-Lichtpfütze — und kein Elementar-Signal, das eine falsche
 * Waffe suggeriert.
 */
export const FX_HIT_IMPACT_BASES: readonly string[] = [
  "ember-einschlag",
  "flail-einschlag",
  "frost-einschlag",
  "thorn-einschlag",
  "storm-einschlag",
];
/**
 * Einschlag-Tiles der Evolutionswaffen + `lantern` (K2, Lane
 * m11-render3d-hit-evo-atlas): eigenes Artwork je Element (Feuer/Eis/Natur/
 * Gold), damit Vorgabe „Effekte ausgereift"-Kern nicht mehr auf dem neutralen
 * flail-Stern sitzt. Reihenfolge = Tile 64…68 (stabil; nie umsortieren).
 */
export const FX_HIT_IMPACT_EVO_BASES: readonly string[] = [
  "lantern-einschlag",
  "phoenix-einschlag",
  "wrath-pendulum-einschlag",
  "eternal-winter-einschlag",
  "thorn-storm-einschlag",
];
/** Neutrales Einschlag-Tile (Default ohne Waffen-ID im Sim-Event). */
export const FX_HIT_IMPACT_DEFAULT_BASE = "flail-einschlag";

/**
 * Waffe → Einschlag-Tile-Basis. Das Sim-Event `HIT` trägt seit Lane
 * m11-render3d-hit-waffen-id die numerische Waffe (`SimEvent.weaponId`,
 * aufgelöst über `fxHitImpactTileForSimWeapon`). Seit
 * m11-render3d-hit-evo-atlas haben auch die Evolutionswaffen und `lantern`
 * eigene Tiles. `thunder_seal`/`soul_beacon` bleiben (noch) ohne Artwork →
 * neutrales Default-Tile.
 */
export const FX_HIT_IMPACT_BY_WEAPON: Readonly<Record<string, string>> = {
  ember: "ember-einschlag",
  flail: "flail-einschlag",
  frost: "frost-einschlag",
  thorn: "thorn-einschlag",
  storm: "storm-einschlag",
  lantern: "lantern-einschlag",
  phoenix: "phoenix-einschlag",
  wrath_pendulum: "wrath-pendulum-einschlag",
  eternal_winter: "eternal-winter-einschlag",
  thorn_storm: "thorn-storm-einschlag",
};

/**
 * Einschlag-Frames als Atlas-Tiles — ANSCHLUSS an die 59 Waffen-/Evo-Frames
 * (Tile 59…63). Getrennt von `fxSpriteTiles()`, damit der Pin
 * `FX_SPRITE_FRAME_COUNT == WEAPON_VFX_SPRITE_FRAMES_TOTAL` (59) unberührt
 * bleibt: die Einschlag-Frames sind eine Renderer-Zugabe, keine Waffen-Signatur.
 */
export function fxHitImpactTiles(): readonly FxSpriteTileRef[] {
  const base = fxSpriteTiles().length; // 59 — keine Abhaengigkeit auf die Konstante (Init-Reihenfolge)
  return FX_HIT_IMPACT_BASES.map((b, i) => ({ name: `${b}-f0`, tile: base + i }));
}

/**
 * Evo-/Lantern-Einschläge als Atlas-Tiles (64…68), direkt hinter den
 * Basis-Einschlägen. Getrennt von `fxHitImpactTiles()`, damit der bestehende
 * Basis-Vertrag (59…63) unverändert bleibt.
 */
export function fxHitImpactEvoTiles(): readonly FxSpriteTileRef[] {
  const base = fxSpriteTiles().length + FX_HIT_IMPACT_BASES.length; // 64
  return FX_HIT_IMPACT_EVO_BASES.map((b, i) => ({ name: `${b}-f0`, tile: base + i }));
}

/** Frame-Name → Tile-Index (Konstruktor-Zeit, für writeQuad-Lookup). */
const FX_SPRITE_TILE_BY_NAME: ReadonlyMap<string, number> = new Map(
  [...fxSpriteTiles(), ...fxHitImpactTiles(), ...fxHitImpactEvoTiles()].map((t) => [t.name, t.tile]),
);

/**
 * Set-Basis → Tile von f0 (Konstruktor-Zeit, Hot-Path-frei: spawnWeaponFx
 * liest nur diese Map — KEIN String-Bau je Spawn, reviewer-Sollte K5).
 */
const FX_SPRITE_TILE_BY_BASE: ReadonlyMap<string, number> = new Map(
  Object.values(WEAPON_VFX_SPRITES).map((s) => [s.base, FX_SPRITE_TILE_BY_NAME.get(`${s.base}-f0`) ?? -1]),
);

/** Gebundene Frames gesamt (Atlas-Belegung, Test/Probe). */
export const FX_SPRITE_FRAME_COUNT = fxSpriteTiles().length;

/** Tile-Index des neutralen Einschlag-Tiles oder -1 (→ Glow-Masken-Fallback). */
export const FX_HIT_IMPACT_TILE_DEFAULT = FX_SPRITE_TILE_BY_NAME.get(`${FX_HIT_IMPACT_DEFAULT_BASE}-f0`) ?? -1;

/**
 * Tile-Index des Einschlags für eine Waffe (deterministisch, ohne Allokation):
 * bekannte Waffe → ihr Einschlag-Tile, unbekannt/leer → neutrales Default.
 * Fehlt das Tile im Atlas (-1), rendert der HIT-Zweig die bisherige
 * prozedurale Glow-Maske (Fallback-Pflicht des Briefings).
 */
export function fxHitImpactTileForWeapon(weaponId: string | null | undefined): number {
  if (!weaponId) return FX_HIT_IMPACT_TILE_DEFAULT;
  // Nur eigene Schluessel (Prototype-Kette: "toString" waere sonst eine Funktion).
  if (!Object.prototype.hasOwnProperty.call(FX_HIT_IMPACT_BY_WEAPON, weaponId)) return FX_HIT_IMPACT_TILE_DEFAULT;
  const base = FX_HIT_IMPACT_BY_WEAPON[weaponId];
  if (!base) return FX_HIT_IMPACT_TILE_DEFAULT;
  return FX_SPRITE_TILE_BY_NAME.get(`${base}-f0`) ?? FX_HIT_IMPACT_TILE_DEFAULT;
}

/** Tile-Index eines Frame-Namens oder -1 (kein Sprite → prozedural). */
export function fxSpriteTileOf(name: string): number {
  return FX_SPRITE_TILE_BY_NAME.get(name) ?? -1;
}

/** Status des Runtime-Atlats (Probe/Probe-Harness liest readiness). */
export interface FxSpriteAtlasStatus {
  /** Atlas-Textur (null bis bereit bzw. bei Fehler — prozeduraler Fallback). */
  texture: THREE.Texture | null;
  /** true = Atlas geladen und hochgeladen → Sprite-Pfad aktiv. */
  ready: boolean;
  /** true = Laden/Blit fehlgeschlagen → dauerhaft prozedural (kein Crash). */
  failed: boolean;
  /** Geladene Frames (Probe-Telemetrie). */
  loaded: number;
  /** Erwartete Tiles (59 Frames + 10 Einschläge = 69). */
  total: number;
}

/** 1×1-Platzhalter (Uniform-Default vor Atlas-Bereitschaft, Shader kompiliert). */
let FX_SPRITE_PLACEHOLDER: THREE.DataTexture | null = null;
function spritePlaceholderTexture(): THREE.DataTexture {
  if (!FX_SPRITE_PLACEHOLDER) {
    FX_SPRITE_PLACEHOLDER = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    FX_SPRITE_PLACEHOLDER.needsUpdate = true;
  }
  return FX_SPRITE_PLACEHOLDER;
}

/**
 * Runtime-Atlas laden (nur Browser-Kontext): lädt alle gebundenen Frames,
 * blittet sie 1:1 auf 128-px-Tiles (die Rebake-Quellen in `public/v2/fx/`
 * sind exakt 128 px — keine Skalierung, deshalb pixel-exakt) in eine
 * 1024×1280-Canvas und erzeugt die Atlas-Textur. `null` in node (kein DOM —
 * FxLayer-Konstruktor bleibt node-fähig für fx-layer-Tests; dort rendert alles
 * prozedural). Ein fehlgeschlagener Frame → `failed` (dauerhaft prozedural),
 * keine Ausnahme.
 */
export function loadFxSpriteAtlas(baseUrl: string = FX_SPRITE_BASE_URL): FxSpriteAtlasStatus | null {
  if (typeof document === "undefined") return null;
  // Waffen-/Evo-Frames + Basis-Einschläge + Evo-/Lantern-Einschläge (69 Tiles).
  const tiles = [...fxSpriteTiles(), ...fxHitImpactTiles(), ...fxHitImpactEvoTiles()];
  if (tiles.length > FX_SPRITE_ATLAS_SLOTS) {
    throw new Error(`fx-atlas: ${tiles.length} Tiles > ${FX_SPRITE_ATLAS_SLOTS} Slots (8×10)`);
  }
  const status: FxSpriteAtlasStatus = { texture: null, ready: false, failed: false, loaded: 0, total: tiles.length };
  try {
    const canvas = document.createElement("canvas");
    canvas.width = FX_SPRITE_ATLAS_PX;
    canvas.height = FX_SPRITE_ATLAS_HEIGHT_PX;
    const ctx = canvas.getContext("2d")!;
    // Quellen sind 128 px und Tiles sind 128 px → 1:1-Blit: Smoothing hat hier
    // KEINE Wirkung (kein Resample). Bewusst aus, damit auch ein künftig
    // größerer Quell-Frame nicht bilinear verschmiert wird.
    ctx.imageSmoothingEnabled = false;
    const jobs = tiles.map((t) =>
      new Promise<void>((resolveTile, rejectTile) => {
        const img = new Image();
        img.onload = () => {
          const col = t.tile % FX_SPRITE_ATLAS_TILES;
          const row = (t.tile / FX_SPRITE_ATLAS_TILES) | 0;
          ctx.drawImage(img, col * FX_SPRITE_TILE_PX, row * FX_SPRITE_TILE_PX, FX_SPRITE_TILE_PX, FX_SPRITE_TILE_PX);
          status.loaded++;
          resolveTile();
        };
        img.onerror = () => rejectTile(new Error(`fx-atlas: ${baseUrl}/${t.name}.png nicht ladbar`));
        img.src = `${baseUrl}/${t.name}.png`;
      }),
    );
    void Promise.all(jobs)
      .then(() => {
        // Kein Mipmaps (Atlas-Kanten würden zwischen Tiles bluten); Sprites
        // werden nie hochskaliert (Pin) und maximal 0.75× verkleinert —
        // LinearFilter ohne Mips reicht und hält die gemalten Kanten.
        const tex = new THREE.CanvasTexture(canvas);
        // K5 (Lane m11-render3d-fx-lod-fenster, Folgebedarf der Atlas-Lane):
        // die 128-px-Tiles werden 1:1 oder verkleinert gesampelt — magFilter
        // Nearest hält die gebackene Pixelkante scharf (LinearFilter weichte
        // sie auf, requests.md-Zeile der Atlas-Lane). minFilter bleibt Linear
        // (Verkleinerung ohne Mipmaps: bilinear ist dort korrekt).
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.NoColorSpace;
        tex.needsUpdate = true;
        status.texture = tex;
        status.ready = true;
      })
      .catch((e) => {
        console.warn("[fx] Sprite-Atlas unvollständig, prozeduraler Fallback:", e);
        status.failed = true;
      });
  } catch (e) {
    console.warn("[fx] Sprite-Atlas-Aufbau fehlgeschlagen, prozeduraler Fallback:", e);
    status.failed = true;
  }
  return status;
}

/**
 * Hit-Größenwachstum: Größe += min(hitSizeMaxGain, Schaden · hitSizePerDamage)
 * (getrennte Hebel statt gemischter Einheiten — reviewer Nit 6).
 */
export const FX_HIT_SIZE_GAIN = {
  maxGain: 0.6,
  perDamage: 1 / 80,
} as const;

/** Chest-Glow-Ramp (mit chestGlowPhase moduliert) + Puls-Frequenz (rad/s). */
export const FX_CHEST_RAMP = {
  floor: 0.35,
  span: 0.65,
  pulseFreq: 6.0,
  pulseDepth: 0.15,
} as const;

/**
 * Deterministischer Phasen-Seed je Slot: seed = index-Beimischung (goldener
 * Schnitt) + Schaden-Skalierung — verteilt Flacker-Phasen ohne RNG.
 */
export const FX_SEED = {
  indexWeight: 0.618,
  auxWeight: 0.011,
  flickerFreq: 24.0,
  flickerScale: 37.0,
  /** Satelliten-Beimischung je Form-Baustein (Mehr-Quad-Pfad, K2 fx-shapes). */
  satelliteWeight: 0.101,
} as const;

/**
 * Glow-Chroma-Boost (Lane m11-render3d-fx-shapes K3): die Post-Pipeline
 * desaturiert gedimmte additive Werte (Schatten-Band des Split-Tonings +
 * Körnung) — kühle Signaturen (frost/eternal_winter/soul_beacon, Kern-Chroma
 * 0.05–0.11) kommen am Kern als Neutralton an (Vorher-Probe: 0.005–0.023).
 * Der Quad-Shader verstärkt deshalb die SÄTTIGUNG schwach-chromatischer
 * Glow-Farben Richtung Luma-Pol: boost = 1 + boostMax·(1 − clamp(chroma /
 * fullChroma)). Chromatische Farben (chroma ≥ fullChroma 0.15 — ALLE Sim-
 * Event-Farben flameBright/emberOrange/lantern/crimson/glow) bekommen boost
 * exakt 1.0 → bitgleich zum Vorher-Pfad. TS-Spiegel: glowChroma() unten
 * (gleiche Formel, Test/Probe).
 */
export const FX_GLOW_CHROMA = {
  boostMax: 2.0,
  fullChroma: 0.15,
} as const;

/** 0xRRGGBB → normalisiertes Triple (Modul-Init, kein Hot-Path). */
function palTriple(index: number): [number, number, number] {
  return [((PAL[index] >> 16) & 255) / 255, ((PAL[index] >> 8) & 255) / 255, (PAL[index] & 255) / 255];
}

const HIT_COLOR = palTriple(19); // flameBright — warmer Treffer-Blitz

/**
 * Einschlag-Tint je Waffe (K4-Fix, AD-Muss 4): die BASIS-Einschläge sind
 * GRAUE 8-Ton-Tiles, die im Sprite-Pfad mit der Instanz-Farbe multipliziert
 * werden — ohne eigenen Tint wäre jeder Treffer gleich warm-weiß (AD-Kriterium
 * C „zwei Waffen unterscheidbar" FAIL). Die Tabelle liefert die Farbfamilie je
 * Basiswaffe (physisch warm-weiß / Feuer / Kälte / Grün / Blass) aus der
 * Palette. Unbekannt/leer (auch `thunder_seal`/`soul_beacon`) → `HIT_COLOR`
 * bitgleich zum bisherigen Verhalten.
 */
export const FX_HIT_TINT_BY_WEAPON: Readonly<Record<string, [number, number, number]>> = {
  flail: HIT_COLOR, // physisch, warm-weiß (Palette 19 flameBright)
  ember: palTriple(18), // Feuer (18 flame)
  frost: palTriple(9), // Kälte (9 paleMist — kühlster Palettenton)
  thorn: palTriple(31), // Natur (31 marshLight)
  storm: palTriple(11), // Blass/Bone (11 boneLight → kühler Blitz)
  // Evo-/Lantern-Einschläge (Lane m11-render3d-hit-evo-atlas): diese Tiles
  // sind bereits elementar EINGEFÄRBT (Palette-Snap der farbigen Artworks).
  // Ein Farb-Tint würde sie doppelt tönen (Reviewer-Messung: Luma ×0,48–0,61);
  // deshalb nahezu neutral (13 lanternWhite) — die Element-Farbe steckt im Tile.
  lantern: palTriple(13),
  phoenix: palTriple(13),
  wrath_pendulum: palTriple(13),
  eternal_winter: palTriple(13),
  thorn_storm: palTriple(13),
};

/** Tint des Einschlags für eine Waffe; unbekannt/leer → HIT_COLOR (bitgleich). */
export function fxHitTintForWeapon(weaponId: string | null | undefined): [number, number, number] {
  if (!weaponId) return HIT_COLOR;
  // Nur eigene Schluessel (s. fxHitImpactTileForWeapon).
  if (!Object.prototype.hasOwnProperty.call(FX_HIT_TINT_BY_WEAPON, weaponId)) return HIT_COLOR;
  return FX_HIT_TINT_BY_WEAPON[weaponId];
}

/**
 * Numerische Sim-Waffen-Kennung → Tile/Tint (Lane m11-render3d-hit-waffen-id).
 * Die Tabellen werden EINMAL im Modul-Init aus der String-SSOT abgeleitet
 * (kein Daten-Klon, keine Allokation je Treffer): `SIM_WEAPON_ID_BY_ID` liefert
 * Kennung↔Name, die vorhandenen Tabellen die Werte. `SIM_WEAPON_ID.NONE` und
 * unbekannte Kennungen sind NICHT enthalten → `?? Default` = bisheriges
 * Verhalten (Tile 60 `flail-einschlag`, `HIT_COLOR`) bitgleich.
 */
const FX_HIT_IMPACT_TILE_BY_SIM_WEAPON: ReadonlyMap<number, number> = new Map(
  Object.entries(SIM_WEAPON_ID_BY_ID).map(([name, id]) => [id, fxHitImpactTileForWeapon(name)]),
);
const FX_HIT_TINT_BY_SIM_WEAPON: ReadonlyMap<number, [number, number, number]> = new Map(
  Object.entries(SIM_WEAPON_ID_BY_ID).map(([name, id]) => [id, fxHitTintForWeapon(name)]),
);

/** Einschlag-Tile für eine Sim-Waffen-Kennung; unbekannt/fehlend → Default. */
export function fxHitImpactTileForSimWeapon(weaponId: number): number {
  return FX_HIT_IMPACT_TILE_BY_SIM_WEAPON.get(weaponId) ?? FX_HIT_IMPACT_TILE_DEFAULT;
}

/** Einschlag-Tint für eine Sim-Waffen-Kennung; unbekannt/fehlend → HIT_COLOR. */
export function fxHitTintForSimWeapon(weaponId: number): [number, number, number] {
  return FX_HIT_TINT_BY_SIM_WEAPON.get(weaponId) ?? HIT_COLOR;
}

/**
 * Daempfung des Einschlag-Sprite-Pfads (AD-Muss 1, 15:3xZ): additiv addierte
 * Einschläge sättigten den Kern zur Weiß-Platte; 0,62 hält die oberen
 * Tonstufen (202/225) im Frame getrennt, ohne den Treffer unsichtbar zu machen.
 */
export const FX_HIT_SPRITE_GAIN = 0.62;
/** K351: Daempfung des prozeduralen Treffer-Scheins (keine helle Flaeche). */
export const FX_HIT_MASK_GAIN = 0.32;

/**
 * Hit-Blitz-Overlay (Lane m11-render3d-vfx-trefferblitz-rest K2): der
 * Einschlag-Decalsatz (HIT-Branch, EIN gemeinsamer Pfad fuer alle Waffen)
 * bekommt in den ersten `FX_HIT_FLASH_FRAMES` RENDER-Frames einen additiven
 * Weiss-Ramp auf der bestehenden Instanz plus eine 1-Texel-Kontur um die
 * getroffene Silhouette — KEIN neues Mesh, KEINE neue Textur, KEIN neuer
 * Draw-Call (Instanz-Attribut `iFlash`).
 *
 * Takt ist bewusst RENDER-Frames (nicht Sekunden): im Chaos (300+ Gegner,
 * schwankende dt) soll der Blitz genau 3 sichtbare Frames stehen und dann
 * HART auf 0 gehen (bitgleich zum alten Stand, kein Dauer-Flackern).
 * Rampe faellt (hellster Frame zuerst), Werte in Shader-Kanal 0..1.
 */
export const FX_HIT_FLASH_FRAMES = 3;
export const FX_HIT_FLASH_LEVELS: readonly number[] = [0.75, 0.50, 0.28];

/**
 * Flash-Staerke fuer einen Slot mit `remaining` Rest-Frames (0 = aus).
 * Index 0 = erster Render-Frame (Peak), danach fallend. Ausserhalb des
 * Fensters exakt 0 (kein Restlicht).
 */
export function hitFlashLevel(remaining: number, frames = FX_HIT_FLASH_FRAMES): number {
  if (remaining <= 0) return 0;
  const idx = frames - Math.min(frames, remaining);
  return idx >= 0 && idx < FX_HIT_FLASH_LEVELS.length ? FX_HIT_FLASH_LEVELS[idx] : 0;
}

/**
 * R7-Kern (Lane m11-render3d-vfx-trefferblitz-r7 K1): der Kern war bis R6
 * additiv candleWhite und damit auf 216,9-hellen Koerpern (Knochenwand,
 * Bild-Deckel) unsichtbar — der AD sah nur einen Rand ohne Kern (43/49 % der
 * dunklen Pixel ohne hellen Kern). Der Kern ist jetzt PREMULTIPLIED:
 * Farbe = mix(Sprite-Farbe, ink, 0.45), Deckkraft 0,55, rampengebunden
 * (`0.55 · min(1, vFlash/0.75)`). Ergebnis auf Knochen 216,9: Luma 139…175
 * (Delta -42…-78); auf dunklem Grund (40) wird derselbe Kern HELLER (~86) —
 * Kontrast in beiden Richtungen. Zahlen: Doku K1 / Commit c541d9a4d.
 */
export const FX_HIT_FLASH_CORE_INK_MIX = 0.45;
export const FX_HIT_FLASH_CORE_ALPHA = 0.55;
/** Volle Kern-Deckkraft ab vFlash 0,75 (Frame 0 der Rampe), darunter linear. */
export const FX_HIT_FLASH_CORE_FULL_LEVEL = 0.75;
/**
 * Rand als BILD-PIXEL-Kante (Lane r7 K1): `fwidth(tex.a)` statt 8-Nachbar-
 * Sampling in Texel-Schritten (1 Texel = 0,43 Bild-px @640 → 1–3 px
 * schwankende Randdicke). Der Rand liegt damit per Definition 0,4…1,3
 * Bild-px ausserhalb der 0,5-Alpha-Kante — bei 640 UND 1280 gleich breit.
 */
export const FX_HIT_FLASH_RIM_EDGE_LO = 0.4;
export const FX_HIT_FLASH_RIM_EDGE_HI = 1.3;
/**
 * Konturfarbe des Blitzes (Lane premult K2): **ink**, nicht mehr lanternWhite.
 * Grund (AD-Runde 2, Befund 2): der Blitz-Peak (Luma 216,9) liegt auf dem
 * Deckel des Bildes, additive Konturen koennen auf einer 216,9-hellen
 * Knochenwand nichts hinzufuegen — der AD fordert dort eine DUNKLE 1-px-
 * Kontur. Premultiplied-Blending (K1) macht das ohne zweiten Pass moeglich.
 */
export const FX_HIT_FLASH_CONTOUR = palTriple(0); // ink
/**
 * Deckkraft des Ink-Rands (premultiplied): Ergebnis auf hellem Koerper =
 * ink·0,8 + Ziel·0,2 -> Luma ~49 statt 217 (Delta ~-168). Voll deckend (1,0)
 * wuerde als schwarzer Sticker lesen; 0,8 haelt die Pixelkante weich.
 */
export const FX_HIT_FLASH_RIM_ALPHA = 0.8;

const CHEST_COLOR = palTriple(21); // lantern — warmes Truhen-Glow
const BOSS_RING_COLOR = palTriple(25); // crimson — Bossauftritt (Gefahr)
const LEVEL_UP_RING_COLOR = palTriple(22); // glow — Level-Up (warmes Glühen)

/** Ein Billboard-Effekt-Slot (Konstruktor-Objekt, wird wiederverwendet). */
export interface FxQuadSlot {
  /** Slot belegt (Alter < TTL)? */
  active: boolean;
  /** Ereignisart (SIM_EVENT) — für Probe/Test/Mapping-Beleg. */
  kind: number;
  /** Welt-Position in Metern (v1-Pixel via pxToM; y = Boden des Slots). */
  x: number;
  groundY: number;
  z: number;
  /** Effektmittelpunkt über dem Boden (m). */
  height: number;
  /** Kantenlänge (m). */
  size: number;
  /** Alter/Laufzeit (s). */
  age: number;
  ttl: number;
  /** Basisfarbe (normalisiert, Palettenfarbe). */
  r: number;
  g: number;
  b: number;
  /** Basisintensität (0..1, Near-White-Hebel). */
  intensity: number;
  /** Effektive Intensität des letzten update (Ramp/Puls/Flackern angewandt). */
  effIntensity: number;
  /** Deterministischer Phasen-Seed (aus dem Ereignis-Slot abgeleitet). */
  seed: number;
  /** 3D-Form-Code (WEAPON_VFX_FORM; 0 = radialer Falloff, Sim-Events). */
  form: number;
  /** Form-Variante (trennt Evo-Signaturen mit gleicher Grundform). */
  variant: number;
  /** Quadratische XZ-Distanz zur Kamera im letzten update (Cap/LOD, K2). */
  dist2: number;
  /**
   * Instanz-Farbe MIT Kern-Tint (Lane m11-render3d-fx-kern-sat K2):
   * identisch zu r/g/b bei Tint-Identität (Sim-Events + ember) — die
   * gepinnte SLOT-Farbe (render3d-weapon-vfx Z. 148) bleibt r/g/b, der
   * Tint wirkt erst auf dem Instanz-Attribut (updateQuads Pass 3).
   */
  tintR: number;
  tintG: number;
  tintB: number;
  /**
   * Sprite-Bindung (Lane m11-render3d-fx-sprites-bind K2): Atlas-Tile des
   * Flipbook-Starts (f0) + Framezahl; -1/0 = prozedural (Sim-Events,
   * Satelliten, Fallback). Nur les-bar für Probe/Test — der Frame-Index
   * folgt im Shader aus age01.
   */
  spriteTile: number;
  spriteFrames: number;
  /**
   * Modulator-Farbe DES Sprite-Pfads (Lane m11-render3d-fx-sprites-bind
   * K5-Fix, weaponVfxSpriteModColor): Identität = Tint-Farbe (bitgleich);
   * storm/flail/thunder_seal/soul_beacon tragen die AD-Korrektur (kühler
   * Blitz, wärmeres Stahl, Gold-Sättigung, Türkis-Kern). Der MASKEN-Pfad
   * (Fallback) nutzt weiterhin tintR/G/B — Fallback-Vertrag unverändert.
   */
  spriteModR: number;
  spriteModG: number;
  spriteModB: number;
  /**
   * Daempfung NUR fuer den Sprite-Pfad (K4-Fix, Lane m11-render3d-fx-hit-
   * einschlag): additiv gestapelte Einschlag-Tiles sättigten den Kern zu einer
   * flachen Weiss-Platte (AD-Befund 15:3xZ: „30×30-Mitte = 1 Ton"), die
   * gebackene 8-Ton-Leiter war im Frame nicht mehr getrennt. 1 = unveraendert
   * (alle Waffen-/Evo-Sprites + der Masken-Fallback), HIT = 0,62.
   */
  spriteGain: number;
  /**
   * Verbleibende Hit-Blitz-Render-Frames (Lane m11-render3d-vfx-trefferblitz-
   * rest K2): 0 = aus. Wird beim Spawn eines HIT-Slots gesetzt und im
   * Frame-Update dekrementiert — RENDER-Frame-Takt, nicht Sekunden. Nur der
   * Sprite-Pfad liest den Wert (Instanz-Attribut iFlash).
   */
  flashFrames: number;
}

/** Ein Bodenring-Effekt-Slot (Konstruktor-Objekt, wird wiederverwendet). */
export interface FxRingSlot {
  active: boolean;
  kind: number;
  x: number;
  z: number;
  /** Bodenhöhe am Ring-Zentrum (m) + Z-Fighting-Offset im Update. */
  groundY: number;
  radius: number;
  age: number;
  ttl: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
}

/** Vertragsoptionen (alles optional — Fallback dokumentiert). */
export interface FxLayerOptions {
  /**
   * Veränderlicher Anker {x, z} in Metern für LEVEL_UP-Ringe (der Event
   * trägt keine Position). Der Anschluss (main.ts-Folge-Karte) aktualisiert
   * das Objekt je Frame; ohne Option liegt der Ring am Ursprung.
   */
  levelUpAnchor?: { x: number; z: number };
  /** K513: Ersatz fuer den entfernten LEVEL_UP-Bodenring (Funkenwirbel an der Laterne). */
  onLevelUp?: (x: number, z: number) => void;
  /**
   * Nutzungs-Cap/LOD (Lane m11-render3d-fx-cap-500): Obergrenzen gerendeter
   * Instanzen + LOD-Schwellen (Meter). Defaults: FX_CAP_DEFAULT / FX_LOD.
   * Nur Hebel für Probe/Verify — die Spiellogik liest sie nie.
   */
  capQuads?: number;
  capRings?: number;
  lodNearM?: number;
  lodFarM?: number;
  /**
   * Alpha-Boden des Distanz-LOD (Lane m11-render3d-fx-lod-fenster K3).
   * Default: FX_LOD.minAlpha (0.5). Die Daempfung laeuft nur bis zu diesem
   * Boden, NICHT auf 0 — sonst waere das Fernband (bis zum Bildrand) wieder
   * unsichtbar. Nur Hebel für Probe/Test.
   */
  lodMinAlpha?: number;
  /**
   * Mehr-Quad-Pfad für Waffen-/Evo-Signaturen (FX_MULTI_QUAD): false = nur
   * der Haupt-Quad je Plan (Ein-Quad-Vertrag der Vorgänger-Lane). Default:
   * FX_MULTI_QUAD (true). Nur Probe/Test-Hebel — die Spiellogik liest sie nie.
   */
  multiQuad?: boolean;
  /**
   * Dauer des Hit-Blitzes in RENDER-Frames (Lane m11-render3d-vfx-trefferblitz-
   * rest K2). Default FX_HIT_FLASH_FRAMES (3); 0 = Overlay aus (A/B, Test).
   * Nur Mess-/Test-Hebel — die Spiellogik liest ihn nie.
   */
  hitFlashFrames?: number;
  /**
   * K351: Treffer-Zusatz-FX (Funken, Splitter, Staub) ausserhalb der
   * Billboard-Gruppe. Wird je HIT-Event mit Weltposition (Meter), Schaden und
   * Waffenkennung gerufen; ohne Option unveraendert (Tests/Node).
   */
  onHit?: (xMeters: number, zMeters: number, damage: number, weaponId: number) => void;
  /**
   * K474: HIT-Einschlag-Quad fuer bestimmte Waffen ueberspringen (z. B. flail,
   * dessen Treffer als Funke + Knochensplitter in BladeArcLayer laufen).
   * `onHit` wird weiter gerufen; ohne Option bleibt das Verhalten bitgleich.
   */
  hitImpactSkip?: (weaponId: number) => boolean;
  /** K411: Todes-Funken (Punktgroesse in der Zeichenflaeche); Defaults PC/720. */
  tablet?: boolean;
  lowResH?: () => number;
  fovDeg?: () => number;
}

/** Zähler/Telemetrie der Ebene (Probe K3 + Test K4). */
export interface FxMetrics {
  /** Konsumierte Ereignisse insgesamt (seit Konstruktion). */
  consumed: number;
  /** Billboard-Slots, die durch Überlauf verworfen wurden. */
  droppedQuads: number;
  /** Ring-Slots, die durch Überlauf verworfen wurden. */
  droppedRings: number;
  /** Lebende Effekte im letzten `update` (aktive Slots — vor Cap/LOD). */
  liveQuads: number;
  liveRings: number;
  /** GERENDERETE Instanzen im letzten `update` (nach LOD + Cap, K2). */
  renderedQuads: number;
  renderedRings: number;
  /** Instanzen, die im letzten `update` wegen Distanz-LOD entfielen. */
  lodSkippedQuads: number;
  /** Instanzen, die im letzten `update` wegen des Nutzungs-Caps entfielen. */
  capSkippedQuads: number;
  capSkippedRings: number;
  /**
   * Boden-Decals (Lane m11-render3d-vfx-bind-frost-flegel K1): live/dropped,
   * zuletzt gespawntes Set (1 = frost-nova, 2 = flail-swing), sichtbarer
   * Radius in px (Gate gegen den Hitbox-SSOT) und Frame-Index.
   */
  groundLive: number;
  /** Lebende Slots der additiven Licht-Ebene (K2). */
  groundLightLive: number;
  groundDropped: number;
  groundKind: number;
  groundRadiusPx: number;
  groundFrame: number;
  /** Abstand Spawn-Punkt → Decal-Zentrum (m; >0 = Spieleranker gegriffen). */
  groundCentreDist: number;
  /** K411: lebende Todes-Funken (hoechstens 12) im letzten update. */
  liveEmbers: number;
}

/* --- Shader: Billboard-Glows (eine Attribut-Gruppe = ein Draw-Call) --- */

const QUAD_VERT = /* glsl */ `
attribute vec4 iPos;   // x, Boden-Y, z, Kantenlaenge (m)
attribute vec4 iCol;   // r, g, b, Intensitaet
attribute vec4 iMeta;  // age01, seed, form, variant
attribute vec4 iSprite; // tile0, frames, reserviert, spriteFlag (0 = Maske)
attribute float iFlash; // Hit-Blitz-Staerke 0..1 (0 = aus, Lane trefferblitz-rest)
uniform vec3 uCamRight;
uniform vec3 uCamUp;
varying vec2 vP;
varying vec4 vCol;
varying float vSeed;
varying float vForm;
varying float vVariant;
varying float vAge01;
varying vec4 vSprite;
varying float vFlash;
void main() {
  vP = vec2(position.x, position.y) * 2.0; // -1..1 ueber das Quad
  vCol = iCol;
  vSeed = iMeta.y;
  vForm = iMeta.z;
  vVariant = iMeta.w;
  vAge01 = iMeta.x;
  vSprite = iSprite;
  vFlash = iFlash;
  vec3 p = iPos.xyz + uCamRight * position.x * iPos.w + uCamUp * position.y * iPos.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

/**
 * GLSL-smoothstep (nur STEIGENDE Kanten — GLSL definiert edge0 > edge1 nicht).
 * Identische Formel in quadGlowMask (TS-Spiegel, tests/render3d-evo-shape).
 */
const MASK_SSTEP = /* glsl */ `
float maskSmoothstep(float e0, float e1, float x) {
  float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
float maskLobe(vec2 p, vec2 c, float br, float amp) {
  float bd = distance(p, c);
  float solid = 1.0 - maskSmoothstep(0.70 * br, br, bd);        // Lappen-Silhouette
  float coreB = 1.0 - maskSmoothstep(0.0, 0.45 * br, bd);       // helle Kernzone
  float rim = maskSmoothstep(0.62 * br, 0.78 * br, bd)
    * (1.0 - maskSmoothstep(0.80 * br, 0.95 * br, bd));         // dunklerer Rand
  return max(0.0, amp * (0.55 + 0.65 * coreB) * solid - rim * 0.45);
}
/**
 * Kristall-Splitter (Lane m11-render3d-fx-kern-sat K3): dünne, rotierte
 * Eisnadel-Rhombi (normierte Diamant-Metrik: Länge 1.4·br, Breite 0.45·br —
 * gerade Facetten-Kanten, spitz zulaufend). Nur Form 4 (eternal_winter).
 */
float crystalShard(vec2 p, vec2 c, float br, float amp, float rot) {
  vec2 q = p - c;
  float ca = cos(rot), sa = sin(rot);
  q = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
  float bd = abs(q.x) / (br * 1.4) + abs(q.y) / (br * 0.45); // Eisnadel-Diamant
  float solid = 1.0 - maskSmoothstep(0.70, 1.00, bd);
  float coreB = 1.0 - maskSmoothstep(0.00, 0.45, bd);
  float rim = maskSmoothstep(0.62, 0.78, bd)
    * (1.0 - maskSmoothstep(0.80, 0.95, bd));
  return max(0.0, amp * (0.55 + 0.65 * coreB) * solid - rim * 0.45);
}
`;

/**
 * Form-abhängige Glow-Maske (Lane m11-render3d-evo-shape-form K2): das Rezept
 * (EVOLUTION_SIGNATURES.shape + palette[0], vermittelt über WeaponVfxPlan.form/
 * .variant in weaponsVfx.ts) wählt die Signaturform — statt 6x desselben
 * radialen Falloff:
 *  0 radial   — UNVERÄNDERTER Falloff ((1-d)²; Schüsse + Sim-Events, Pins)
 *  1 ring     — Zackenring (wrath_pendulum, 2D "ring")
 *  2 beam     — vertikaler Zickzack-Blitz (thunder_seal, 2D "beam")
 *  3 splitter — Speichen-Splitter (phoenix/thorn_storm, 2D "splitter";
 *               Speichenzahl 4 + variant%3, Rotation variant*0.37)
 *  4 cloudIce — asymmetrische Eiswolke (eternal_winter, 2D cloud/palette 9)
 *  5 wisp     — aufsteigender Geist-Wisp (soul_beacon, 2D cloud/Wisp-Zweig)
 * Spiegel in TS: quadGlowMask (fx.ts) — Kennzahl-Tests rechnen dieselbe Formel.
 */
const QUAD_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform sampler2D uAtlas;
varying vec2 vP;
varying vec4 vCol;
varying float vSeed;
varying float vForm;
varying float vVariant;
varying float vAge01;
varying vec4 vSprite; // tile0, frames, reserviert, spriteFlag
varying float vFlash; // Hit-Blitz 0..1 (0 = Pfad bitgleich zum alten Stand)
${MASK_SSTEP}
/**
 * Glow-Chroma-Boost (FX_GLOW_CHROMA, Lane m11-render3d-fx-shapes K3): Sättigung
 * schwach-chromatischer Glow-Farben Richtung Luma-Pol — kompensiert die
 * Post-Desaturierung gedimmter additiver Werte. chroma >= fullChroma → boost
 * exakt 1.0 (Sim-Events bitgleich).
 */
vec3 glowChroma(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float chroma = mx - mn;
  float boost = 1.0 + ${FX_GLOW_CHROMA.boostMax.toFixed(1)} * (1.0 - clamp(chroma / ${FX_GLOW_CHROMA.fullChroma.toFixed(2)}, 0.0, 1.0));
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(vec3(luma), c, boost);
}
float glowMask(vec2 p, float form, float variant) {
  float d = length(p);
  if (form < 0.5) {
    float a = max(0.0, 1.0 - d);
    return a * a;                  // sanfter radialer Falloff, kein harter Rand
  }
  float ang = atan(p.y, p.x);
  if (form < 1.5) {
    // Geschlossener 2-px-Zackenring: Band nahe r=0.62, Zacken wie 2D (8-fold).
    float rr = d + 0.07 * sin(ang * 8.0 + variant * 0.4);
    float band = maskSmoothstep(0.40, 0.56, rr) * (1.0 - maskSmoothstep(0.62, 0.80, rr));
    float inner = max(0.0, 1.0 - d); inner *= inner;
    return band * 1.15 + inner * 0.30;
  }
  if (form < 2.5) {
    // Vertikaler Blitz: Zickzack aus GERADEN Segmenten (Dreieckswelle, ~3
    // harte Knickpunkte, ~45 Grad Richtungswechsel) — KEIN geglätteter Bogen
    // (art-director K4 Runde 1: S-Kurve las nicht als Blitz).
    float t = p.y * 1.6 + variant * 0.37;
    float tri = abs(mod(t, 2.0) - 1.0) * 2.0 - 1.0; // -1..1, stueckweise linear
    float xoff = abs(p.x - 0.30 * tri);
    float yfade = 1.0 - maskSmoothstep(0.55, 0.95, abs(p.y));
    float core = (1.0 - maskSmoothstep(0.03, 0.15, xoff)) * yfade;
    float glow = max(0.0, 1.0 - d); glow *= glow;
    return core * 1.05 + glow * 0.25;
  }
  if (form < 3.5) {
    // Splitter-Familien aus der Variante (deterministisch, wie die 2D-
    // Signatur palette[0]%7 nutzt): kleine Variante = Dornen-Kranz (schmal,
    // lang, gebogen, Spitzen-Ausbuchtung — thorn_storm, variant 2), grosse =
    // Keil-Splitter (kompakt, gerade — phoenix, variant 6).
    float shards = 4.0 + mod(variant, 3.0);
    float rot = variant * 0.37;
    float stepA = 6.2831853 / shards;
    float am = mod(mod(ang - rot, 6.2831853), stepA);
    float sd = am - stepA * 0.5;                  // signiert
    float fam = variant / 6.0;                    // 0 = Dorn, 1 = Keil
    float bend = 0.34 * (1.0 - fam);              // gebogene Doernen
    float daC = abs(sd - bend * d);
    float e0 = mix(0.75, 0.45, fam);              // Doernen laufen weiter aus
    float e1 = mix(1.00, 0.85, fam);
    float len = 1.0 - maskSmoothstep(e0, e1, d);
    float w = mix(0.62, 1.35, fam);               // Doernen schmal, Keile breit
    float tip = maskSmoothstep(0.55, 0.75, d) * (1.0 - maskSmoothstep(0.78, 0.95, d)) * (1.0 - fam);
    float k = (2.6 + d * 5.5) / w - tip * 1.4;
    float spoke = max(0.0, 1.0 - daC * k) * len * maskSmoothstep(0.04, 0.16, d);
    float core = max(0.0, 1.0 - d); core *= core;
    return spoke + core * 0.22;                   // Keil-X dominant (K4 Runde 1)
  }
  if (form < 4.5) {
    // Kristall-Facetten (Lane m11-render3d-fx-kern-sat K3, art-director
    // Stichprobe „Kristall- statt Kugelform“): die 5 runden Lappen der
    // Eiswolke lasen als Kugeln/Bubbles — sie werden zu dünnen, rotierten
    // Eisnadel-Rhombi (crystalShard), der radiale Grund-Glow bleibt klein
    // (0.08), damit die Kanten tragen. Nur Form 4 (eternal_winter) —
    // alle anderen Masken/Pins unberührt.
    float m = 0.0;
    m += crystalShard(p, vec2(-0.38, -0.22), 0.46, 1.05, -0.5);
    m += crystalShard(p, vec2(0.32, -0.30), 0.42, 0.90, 0.9);
    m += crystalShard(p, vec2(0.44, 0.24), 0.46, 1.30, 0.2); // akzentuierter Splitter
    m += crystalShard(p, vec2(-0.20, 0.38), 0.40, 0.85, -1.1);
    m += crystalShard(p, vec2(0.02, 0.02), 0.36, 0.95, 0.7);
    float glow = max(0.0, 1.0 - d); glow *= glow;
    return min(1.15, m * 0.55 + glow * 0.08);
  }
  // Aufsteigender Geist-Wisp: schmaler Kern (Sway), Schweif nach unten.
  // Kanten-Falloff (Lane m11-render3d-billboard-kanten K2): der tail-Term war
  // am unteren Quad-Rand MAXIMAL (0.55) → harte Schnittkante (art-director
  // Nebenfund post-dim-glow R1 Fund 6; Probe edgeAlphaBottomMax 0.433,
  // radiale Kontrolle 0.144). core trug ~0.06 über die Oberkante (e1 0.95 +
  // Offset 0.15 = 1.10 > Kante 1.0). Beide verlöschen jetzt WEICH im 20-%-
  // Randband (edgeFade, exakt 0 bei 0.98) — Kern-Form/-Farbe im Inneren
  // unverändert, alle anderen Maskenformen unberührt.
  float wob = 0.08 * sin(p.y * 5.0 + variant * 1.1);
  float core = (1.0 - maskSmoothstep(0.06, 0.28, abs(p.x + wob * p.y)))
    * (1.0 - maskSmoothstep(0.30, 0.95, abs(p.y - 0.15)));
  float tail = (1.0 - maskSmoothstep(0.02, 0.24, abs(p.x - wob))) * max(0.0, -p.y) * 0.55;
  float glow = max(0.0, 1.0 - d); glow *= glow;
  float edgeFade = 1.0 - maskSmoothstep(0.78, 0.98, abs(p.y));
  return (core + tail + glow * 0.20) * edgeFade;
}
void main() {
  float m = glowMask(vP, vForm, vVariant);
  // Deterministisches Flackern über ALLE Billboard-Arten (HIT/DEATH/CHEST;
  // Phase via seed aus dem Ereignis-Slot — kein RNG, uTime + seed·Scale):
  // bei DEATH liest es als Verlösch-Glut, bei HIT/CHEST als Glut-Zittern.
  float flick = 0.85 + 0.15 * sin(uTime * 24.0 + vSeed * 37.0);
  // Prozeduraler Pfad (Pin fx-shapes: diese Zeile ist exakt gepinnt und bleibt
  // UNVERÄNDERT — Sim-Events, Satelliten und Fallback rendern sie weiter).
  vec3 c = glowChroma(vCol.rgb) * vCol.a * m * flick;
  // Ausgabe-Alpha (premultiplied): 0 = rein additiv (alle bisherigen Pfade),
  // >0 nur der Ink-Rand des Trefferblitzes (K2).
  float aPremul = 0.0;
  if (vSprite.w > 0.5) {
    // Sprite-Pfad (Lane m11-render3d-fx-sprites-bind K2): gebackenes Effekt-
    // Sprite aus dem Runtime-Atlas ÜBERSCHREIBT den Masken-Beitrag. Flipbook:
    // Frame-Index = floor(age01 × frames), geklemmt auf frames-1 (determi-
    // nistisch über die TTL-Rampe, die weiter in vCol.a wirkt). Tile-UV:
    // row-major (tile = row·8 + col), Canvas-y zeigt nach unten →
    // uv.y = 1 − (row+1−lokal)·tileUV (CanvasTexture flipY). Farbmodulation:
    // sprite.rgb × Instanz-Farbe (Kern-Tint/Kuehl-Push wirken weiter) ×
    // Intensität × flicker — additiv + Bloom wie übergeben; glowChroma wird
    // NICHT nochmal angewandt (Sprite-Chroma ist gebacken).
    float tile = vSprite.x + min(floor(vAge01 * vSprite.y), vSprite.y - 1.0);
    float col = mod(tile, ${FX_SPRITE_ATLAS_TILES.toFixed(1)});
    float row = floor(tile / ${FX_SPRITE_ATLAS_TILES.toFixed(1)});
    vec2 lo = vP * 0.5 + 0.5;
    float tu = ${(FX_SPRITE_TILE_PX / FX_SPRITE_ATLAS_PX).toFixed(5)};
    float tv = ${(FX_SPRITE_TILE_PX / FX_SPRITE_ATLAS_HEIGHT_PX).toFixed(5)};
    vec2 uv = vec2(
      (col + lo.x) * tu,
      1.0 - (row + 1.0 - lo.y) * tv
    );
    vec4 tex = texture2D(uAtlas, uv);
    c = tex.rgb * vCol.rgb * vCol.a * flick;
    // Bild-pixel-Breite der Alpha-Kante (Derivative VOR dem Blitz-Branch, weil
    // Derivatives in nicht-uniformem Kontrollfluss undefiniert sind). CHEBYSHEV-
    // Gradient max(|dFdx|,|dFdy|) statt fwidth (=|dx|+|dy|): fwidth ueber-
    // schaetzt diagonale Kanten um Faktor 2 -> dpx 0,25 -> der Rand fiel dort
    // KOMPLETT weg (Probe r7-kern: 2 statt 46 Randpixel bei 640-storm). max()
    // ist die Distanz in Bild-pix fuer JEDE Kantenrichtung (bin. Alpha: 1,0).
    float aa = max(max(abs(dFdx(tex.a)), abs(dFdy(tex.a))), 1e-4);
    // Hit-Blitz (Lane m11-render3d-vfx-trefferblitz-rest K2, r7 K1): premulti-
    // plied Kern + Bild-px-Rand auf der BESTEHENDEN Decal-Instanz. vFlash ist 0
    // -> Branch wird nicht betreten, c/a bleibt BITGLEICH zum alten Stand
    // (harter Abbau nach 3 Render-Frames).
    if (vFlash > 0.0) {
      vec3 ink = vec3(${FX_HIT_FLASH_CONTOUR[0].toFixed(4)}, ${FX_HIT_FLASH_CONTOUR[1].toFixed(4)}, ${FX_HIT_FLASH_CONTOUR[2].toFixed(4)});
      // Kern-Maske statt flaechigem tex.a: nur der STRAHLKERN wird dunkel
      // (Silhouette/Interieur-Tonstufen bleiben an den Raendern erhalten).
      float coreMask = smoothstep(0.55, 0.99, tex.a);
      // Rampen-gebunden: Frame 0 (vFlash 0,75) = volle Deckkraft, danach
      // linear mit der Rampe (0,50 -> 0,37 | 0,28 -> 0,21).
      float coreT = coreMask * min(1.0, vFlash / ${FX_HIT_FLASH_CORE_FULL_LEVEL.toFixed(2)});
      float aCore = ${FX_HIT_FLASH_CORE_ALPHA.toFixed(2)} * coreT;
      // Kernfarbe = Waffen-/Sprite-Tint mit 45 % ink: auf hellem Koerper
      // dunkler Kern (Delta -42..-78), auf dunklem Grund heller (mix gegen
      // Ziel) — der Rand kann damit nicht mehr ohne Kern dastehen.
      vec3 coreCol = mix(tex.rgb, ink, ${FX_HIT_FLASH_CORE_INK_MIX.toFixed(2)});
      // Der additive Sprite-Beitrag faellt im Kern weg (sonst waescht er den
      // dunklen Kern wieder aus); premultiplied: coreCol·a + Ziel·(1-a).
      c = c * (1.0 - coreT) + coreCol * aCore;
      // Rand: 1 Bild-px AUSSERHALB der 0,5-Alpha-Kante (fwidth). Kein
      // 8-Nachbar-Sampling mehr: die Kante ist aufloesungsunabhaengig 1 px
      // breit (640 und 1280 gleich) und beruehrt immer den Kern.
      float dpx = (0.5 - tex.a) / aa;
      float edge = step(0.0, dpx) * (1.0 - smoothstep(${FX_HIT_FLASH_RIM_EDGE_LO.toFixed(2)}, ${FX_HIT_FLASH_RIM_EDGE_HI.toFixed(2)}, dpx));
      // rimA haelt die ersten zwei Frames voll (0,8) und faellt im dritten mit
      // (min(1, vFlash*2) -> 0,8 / 0,8 / 0,45); Frame 3 hat vFlash = 0 und
      // betritt den Branch nicht (harter Abbau, a bleibt 0).
      float rimA = ${FX_HIT_FLASH_RIM_ALPHA.toFixed(2)} * min(1.0, vFlash * 2.0);
      // Auf Randpixeln ersetzt der Rand den additiven Beitrag (kein heller
      // Saum uebrig), Farbe ist bereits mit alpha vorverrechnet (premultiplied).
      c = mix(c, ink * rimA, edge);
      aPremul = max(aCore, edge * rimA);
    }
  }
  // Premultiplied-Blending (Lane premult K1): Beitrag = c·1 + Ziel·(1-a).
  // a = 0 -> exakt der alte additive Beitrag (c + Ziel), bitgleich; nur der
  // Ink-Rand (K2) setzt a > 0 und kann damit ABDUNKELN (Additiv kann das nie).
  gl_FragColor = vec4(c, aPremul);
}
`;

/* --- Shader: Bodenringe (zweite Attribut-Gruppe = ein Draw-Call) --- */

const RING_VERT = /* glsl */ `
attribute vec4 iPos;   // x, Boden-Y, z, Radius (m)
attribute vec4 iCol;   // r, g, b, Intensitaet
attribute vec2 iMeta;  // age01, reserviert
attribute vec2 iTilt;  // K368: Gelaendegefaelle (dh/dx, dh/dz)
varying vec2 vP;
varying vec4 vCol;
varying float vAge;
void main() {
  vP = vec2(position.x, position.y) * 2.0;
  vCol = iCol;
  vAge = iMeta.x;
  vec3 p = iPos.xyz + vec3(position.x, 0.0, position.y) * iPos.w;
  p.y += (iTilt.x * position.x + iTilt.y * position.y) * iPos.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
precision highp float;
varying vec2 vP;
varying vec4 vCol;
varying float vAge;
void main() {
  float d = length(vP); // 0 Mitte .. 1 Rand (1 = Radius)
  // Ringband nahe der Kante + weicher Binnenschein
  float band = smoothstep(0.45, 0.72, d) * (1.0 - smoothstep(0.80, 0.98, d));
  float inner = max(0.0, 0.55 - d) * 0.35;
  float a = (band + inner) * (1.0 - vAge) * vCol.a;
  vec3 c = vCol.rgb * a;
  gl_FragColor = vec4(c, 1.0);     // AdditiveBlending: Beitrag = c
}
`;

/**
 * Reine TS-Spiegel der QUAD_FRAG-Maske (gleiche Formel wie glowMask im
 * Shader): Normierte Quad-Koordinaten u/v in [-1,1] → Maskenwert 0..~1.2.
 * Kennzahl-Tests (tests/render3d-evo-shape.test.ts) rechnen damit Radial-/
 * Azimutprofile und paarweise Distanzen, OHNE WebGL — der Probe (Browser)
 * belegt, dass das GERENDERTE Bild derselben Kennzahl folgt.
 */
function maskSstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function quadGlowMask(u: number, v: number, form: number, variant: number): number {
  const d = Math.hypot(u, v);
  if (form < 0.5) {
    // radial: exakt die bisherige Formel ((1-d)², Pin-Kompatibilität).
    const a = Math.max(0, 1 - d);
    return a * a;
  }
  const ang = Math.atan2(v, u);
  if (form < 1.5) {
    const rr = d + 0.07 * Math.sin(ang * 8 + variant * 0.4);
    const band = maskSstep(0.4, 0.56, rr) * (1 - maskSstep(0.62, 0.8, rr));
    const inner = Math.max(0, 1 - d) ** 2;
    return band * 1.15 + inner * 0.3;
  }
  if (form < 2.5) {
    // Blitz-Zickzack: Dreieckswelle (gerade Segmente, harte Knickpunkte) —
    // KEIN geglätteter Bogen (art-director K4 Runde 1: S-Kurve las nicht als
    // Blitz). Spiegel der GLSL-Formel.
    const t = v * 1.6 + variant * 0.37;
    const tri = Math.abs((((t % 2) + 2) % 2) - 1) * 2 - 1;
    const xoff = Math.abs(u - 0.3 * tri);
    const yfade = 1 - maskSstep(0.55, 0.95, Math.abs(v));
    const core = (1 - maskSstep(0.03, 0.15, xoff)) * yfade;
    const glow = Math.max(0, 1 - d) ** 2;
    return core * 1.05 + glow * 0.25;
  }
  if (form < 3.5) {
    // Splitter-Familien aus der Variante (deterministisch): kleine Variante =
    // Dornen-Kranz (schmal, lang, gebogen, Spitzen — thorn_storm, variant 2),
    // grosse = Keil-Splitter (kompakt, gerade — phoenix, variant 6).
    const shards = 4 + (variant % 3);
    const rot = variant * 0.37;
    const stepA = (Math.PI * 2) / shards;
    let am = (ang - rot) % (Math.PI * 2);
    if (am < 0) am += Math.PI * 2;
    am %= stepA;
    const sd = am - stepA * 0.5;
    const fam = variant / 6;
    const bend = 0.34 * (1 - fam);
    const daC = Math.abs(sd - bend * d);
    const e0 = 0.75 - 0.3 * fam;
    const e1 = 1.0 - 0.15 * fam;
    const len = 1 - maskSstep(e0, e1, d);
    const w = 0.62 + 0.73 * fam;
    const tip = maskSstep(0.55, 0.75, d) * (1 - maskSstep(0.78, 0.95, d)) * (1 - fam);
    const k = (2.6 + d * 5.5) / w - tip * 1.4;
    const spoke = Math.max(0, 1 - daC * k) * len * maskSstep(0.04, 0.16, d);
    const core = Math.max(0, 1 - d) ** 2;
    return spoke + core * 0.22; // Keil-X dominant (K4 Runde 1)
  }
  if (form < 4.5) {
    // Kristall-Facetten (Lane m11-render3d-fx-kern-sat K3): Spiegel der
    // GLSL-Formel crystalShard — dünne, rotierte Eisnadel-Rhombi (normierte
    // Diamant-Metrik: Länge 1.4·br, Breite 0.45·br), Grund-Glow 0.08.
    // Nur Form 4 (eternal_winter).
    const shard = (cx: number, cy: number, br: number, amp: number, rot: number): number => {
      const qx0 = u - cx, qy0 = v - cy;
      const ca = Math.cos(rot), sa = Math.sin(rot);
      const qx = ca * qx0 - sa * qy0;
      const qy = sa * qx0 + ca * qy0;
      const bd = Math.abs(qx) / (br * 1.4) + Math.abs(qy) / (br * 0.45); // Eisnadel-Diamant
      const solid = 1 - maskSstep(0.7, 1.0, bd);
      const coreB = 1 - maskSstep(0, 0.45, bd);
      const rim = maskSstep(0.62, 0.78, bd) * (1 - maskSstep(0.8, 0.95, bd));
      return Math.max(0, amp * (0.55 + 0.65 * coreB) * solid - rim * 0.45);
    };
    const m =
      shard(-0.38, -0.22, 0.46, 1.05, -0.5) +
      shard(0.32, -0.3, 0.42, 0.9, 0.9) +
      shard(0.44, 0.24, 0.46, 1.3, 0.2) + // akzentuierter Splitter
      shard(-0.2, 0.38, 0.4, 0.85, -1.1) +
      shard(0.02, 0.02, 0.36, 0.95, 0.7);
    const glow = Math.max(0, 1 - d) ** 2;
    return Math.min(1.15, m * 0.55 + glow * 0.08);
  }
  const wob = 0.08 * Math.sin(v * 5 + variant * 1.1);
  const core = (1 - maskSstep(0.06, 0.28, Math.abs(u + wob * v)))
    * (1 - maskSstep(0.3, 0.95, Math.abs(v - 0.15)));
  const tail = (1 - maskSstep(0.02, 0.24, Math.abs(u - wob))) * Math.max(0, -v) * 0.55;
  const glow = Math.max(0, 1 - d) ** 2;
  // Kanten-Falloff (Lane m11-render3d-billboard-kanten K2): tail war am
  // unteren Quad-Rand MAXIMAL → harte Schnittkante; core trug ~0.06 über die
  // Oberkante. Weiches Verlöschen im 20-%-Randband (Spiegel des GLSL-Edge-Fade).
  const edgeFade = 1 - maskSstep(0.78, 0.98, Math.abs(v));
  return (core + tail + glow * 0.2) * edgeFade;
}

/**
 * TS-Spiegel des Glow-Chroma-Boosts (gleiche Formel wie glowChroma im
 * Quad-Shader, Lane m11-render3d-fx-shapes K3): normalisiertes RGB →
 * gesättigtes Triple. chroma ≥ FX_GLOW_CHROMA.fullChroma → identisches Triple
 * (Sim-Events bitgleich); Test rechnet Kern-Chroma nach dem Boost nach.
 */
export function glowChroma(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const chroma = mx - mn;
  const boost = 1 + FX_GLOW_CHROMA.boostMax * (1 - Math.min(1, chroma / FX_GLOW_CHROMA.fullChroma));
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return [
    luma + (r - luma) * boost,
    luma + (g - luma) * boost,
    luma + (b - luma) * boost,
  ];
}

/** Billboard-Gruppe bauen (Konstruktor — alles vorallokiert). */
function buildQuadMesh(capacity: number): {
  mesh: THREE.Mesh;
  pos: THREE.InstancedBufferAttribute;
  col: THREE.InstancedBufferAttribute;
  meta: THREE.InstancedBufferAttribute;
  sprite: THREE.InstancedBufferAttribute;
  flash: THREE.InstancedBufferAttribute;
  geo: THREE.InstancedBufferGeometry;
  uniforms: Record<string, THREE.IUniform>;
} {
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  geo.setAttribute("uv", base.getAttribute("uv"));
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const meta = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const sprite = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  // Hit-Blitz: ein Float je Instanz (kein neuer Draw-Call; 0 = alter Stand).
  const flash = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  geo.setAttribute("iPos", pos);
  geo.setAttribute("iCol", col);
  geo.setAttribute("iMeta", meta);
  geo.setAttribute("iSprite", sprite);
  geo.setAttribute("iFlash", flash);
  geo.instanceCount = 0;
  // Achtung (reviewer Sollte 1): index/position/uv sind DIESELBEN Attribute wie
  // in `base` — `base.dispose()` löscht deren GL-Buffer, aber three legt sie
  // lazy beim ersten Render neu an (Muster steht so in details.ts; Probe-Beleg:
  // 2 DC / 34 Tris). Vor dem ersten Render disposen = kein Risiko.
  base.dispose();
  const uniforms: Record<string, THREE.IUniform> = {
    uCamRight: { value: new THREE.Vector3(1, 0, 0) },
    uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    uTime: { value: 0 },
    // Sprite-Atlas (Lane m11-render3d-fx-sprites-bind K2): Platzhalter bis der
    // Runtime-Atlas bereit ist (Fallback-Pfad flag=0 → prozedurale Maske).
    uAtlas: { value: spritePlaceholderTexture() },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader: QUAD_FRAG,
    uniforms,
    transparent: true,
    // Premultiplied-Blending (Lane premult K1): Beitrag = src·1 + Ziel·(1-a).
    // Der Shader gibt fuer ALLE bisherigen Pfade a = 0 aus -> identisch zum
    // alten AdditiveBlending (src·1 + Ziel). Nur der Ink-Rand (K2) nutzt a>0
    // und dunkelt damit helle Koerper ab, ohne zweiten Pass/Draw-Call.
    // KEIN AdditiveBlending mehr: das kann per Definition nicht abdunkeln.
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
    // Rand-Breite in Bild-pix (Lane r7 K1) braucht fwidth im Fragment-Shader:
    // three 0.15x rendert WebGL2 -> fwidth ist Kern-GLSL (kein Extension-Flag,
    // das `extensions`-Objekt kennt nur clipCullDistance/multiDraw).
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // nach der Welt zeichnen (additive Glows)
  return { mesh, pos, col, meta, sprite, flash, geo, uniforms };
}

/** Bodenring-Gruppe bauen (Konstruktor — alles vorallokiert). */
function buildRingMesh(capacity: number): {
  mesh: THREE.Mesh;
  pos: THREE.InstancedBufferAttribute;
  col: THREE.InstancedBufferAttribute;
  meta: THREE.InstancedBufferAttribute;
  tilt: THREE.InstancedBufferAttribute;
  geo: THREE.InstancedBufferGeometry;
  uniforms: Record<string, THREE.IUniform>;
} {
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  geo.setAttribute("uv", base.getAttribute("uv"));
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const meta = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  const tilt = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  geo.setAttribute("iPos", pos);
  geo.setAttribute("iCol", col);
  geo.setAttribute("iMeta", meta);
  geo.setAttribute("iTilt", tilt);
  geo.instanceCount = 0;
  base.dispose();
  const uniforms: Record<string, THREE.IUniform> = { uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, pos, col, meta, tilt, geo, uniforms };
}

/**
 * Effekt-Licht-Ebene: konsumiert den SimEventRing und hält additive
 * Licht-Effekte am Leben. Siehe Datei-Kopf für Vertrag und Mapping.
 */
export class FxLayer implements SimEventHandler {
  readonly group = new THREE.Group();
  readonly metrics: FxMetrics = {
    consumed: 0,
    droppedQuads: 0,
    droppedRings: 0,
    liveQuads: 0,
    liveRings: 0,
    renderedQuads: 0,
    renderedRings: 0,
    lodSkippedQuads: 0,
    capSkippedQuads: 0,
    capSkippedRings: 0,
    groundLive: 0,
    groundLightLive: 0,
    groundDropped: 0,
    groundKind: 0,
    groundRadiusPx: 0,
    groundFrame: 0,
    groundCentreDist: 0,
    liveEmbers: 0,
  };

  /** Feste Slot-Objekte (Inspektion für Probe/Test — nie neu angelegt). */
  readonly quads: readonly FxQuadSlot[];
  readonly rings: readonly FxRingSlot[];
  /**
   * Boden-Decals der Waffen (K1): eigene Gruppe UNTER den Billboards, eigener
   * Draw-Call (+1 — Gateregel „Draw-Calls/Frame höchstens +2"). Die Textur ist
   * der bestehende FX-Sprite-Atlas (kein zweiter Upload).
   */
  readonly ground = new GroundFxLayer({
    tileOf: (name) => FX_SPRITE_TILE_BY_NAME.get(name) ?? -1,
    cols: FX_SPRITE_ATLAS_TILES,
    rows: FX_SPRITE_ATLAS_ROWS,
  });
  /**
   * Additive Licht-Ebene der Bodendecals (K2): gleiches Atlas-/Gitter-Muster,
   * eigene Slots, `AdditiveBlending` und renderOrder eine Stufe über dem Decal
   * (Styleguide §5 Ebene 3). Zweiter Draw-Call — Budget „+≤2" ist damit
   * ausgeschöpft (Decal + Licht).
   */
  readonly groundLight = new GroundFxLayer({
    tileOf: (name) => FX_SPRITE_TILE_BY_NAME.get(name) ?? -1,
    cols: FX_SPRITE_ATLAS_TILES,
    rows: FX_SPRITE_ATLAS_ROWS,
  }, { additive: true, renderOrder: -9 });

  private readonly ring: SimEventRing;
  private readonly levelUpAnchor: { x: number; z: number } | null;
  private readonly onLevelUp: FxLayerOptions["onLevelUp"];

  // Cap/LOD-Konfiguration (K2, Defaults FX_CAP_DEFAULT/FX_LOD) + Zustand:
  private readonly capQuads: number;
  private readonly capRings: number;
  private readonly lodNearM: number;
  private readonly lodFarM: number;
  private readonly lodMinAlpha: number;
  private readonly multiQuad: boolean;
  /** Hit-Blitz-Dauer in Render-Frames (K2; 0 = aus). */
  private readonly hitFlashFrames: number;
  private readonly onHit: FxLayerOptions["onHit"];
  private readonly hitImpactSkip: FxLayerOptions["hitImpactSkip"];
  private readonly bandCount: number;
  /** Distanzbaender (Konstruktor-Vorallokation — kein Alloc im Hot Path). */
  private readonly bandCounts: Int32Array;
  /** Kameraposition des letzten update (XZ-Distanz fuer LOD/Cap). */
  private readonly camPos = new THREE.Vector3();
  private hasCam = false;

  private readonly quadMesh: ReturnType<typeof buildQuadMesh>;
  private readonly ringMesh: ReturnType<typeof buildRingMesh>;
  /** K411: kleine steigende Todes-Funken statt grosser DEATH-Scheiben. */
  private readonly embers: DeathEmberSystem;
  private readonly tablet: boolean;
  private readonly lowResH: () => number;
  private readonly fovDeg: () => number;
  /**
   * Runtime-Atlas der FX-Sprites (Lane m11-render3d-fx-sprites-bind K2):
   * lazy im Konstruktor gestartet (null in node — Tests/CI rendern prozedural).
   */
  readonly spriteAtlas: FxSpriteAtlasStatus | null;
  private spriteReady = false;
  private quadCursor = 0;
  private ringCursor = 0;
  private time = 0;

  // Hot-Path-Temporaries (Konstruktor, kein Frame-Alloc)
  private readonly camRight = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();

  constructor(scene: THREE.Scene, ring: SimEventRing, options: FxLayerOptions = {}) {
    this.ring = ring;
    this.levelUpAnchor = options.levelUpAnchor ?? null;
    this.onLevelUp = options.onLevelUp;
    this.capQuads = Math.max(1, Math.min(FX_QUAD_CAPACITY, options.capQuads ?? FX_CAP_DEFAULT.quads));
    this.capRings = Math.max(1, Math.min(FX_RING_CAPACITY, options.capRings ?? FX_CAP_DEFAULT.rings));
    this.lodNearM = Math.max(0, options.lodNearM ?? FX_LOD.nearM);
    this.lodFarM = Math.max(this.lodNearM, options.lodFarM ?? FX_LOD.farM);
    // NaN-sicher (reviewer K6): Math.max(0, NaN) ist NaN und liefe als NaN ins
    // Alpha-Attribut — ungueltige Probe-Hebel fallen auf den Default zurueck.
    const minA = options.lodMinAlpha ?? FX_LOD.minAlpha;
    this.lodMinAlpha = Number.isFinite(minA) ? Math.min(1, Math.max(0, minA)) : FX_LOD.minAlpha;
    this.multiQuad = options.multiQuad ?? FX_MULTI_QUAD;
    const flash = options.hitFlashFrames ?? FX_HIT_FLASH_FRAMES;
    this.hitFlashFrames = Number.isFinite(flash) ? Math.max(0, Math.min(16, Math.floor(flash))) : FX_HIT_FLASH_FRAMES;
    this.onHit = options.onHit;
    this.hitImpactSkip = options.hitImpactSkip;
    this.tablet = options.tablet === true;
    this.lowResH = options.lowResH ?? (() => (typeof window !== "undefined" ? window.innerHeight : 720));
    this.fovDeg = options.fovDeg ?? (() => 45);
    this.bandCount = Math.min(FX_LOD.maxBands, Math.max(1, Math.ceil(this.lodFarM / FX_LOD.bandM)));
    this.bandCounts = new Int32Array(FX_LOD.maxBands);
    this.quadMesh = buildQuadMesh(FX_QUAD_CAPACITY);
    this.ringMesh = buildRingMesh(FX_RING_CAPACITY);
    this.spriteAtlas = loadFxSpriteAtlas();
    this.embers = new DeathEmberSystem();
    this.group.add(this.quadMesh.mesh, this.ringMesh.mesh, this.embers.points, this.ground.group, this.groundLight.group);
    scene.add(this.group);
    const quads: FxQuadSlot[] = new Array(FX_QUAD_CAPACITY);
    for (let i = 0; i < FX_QUAD_CAPACITY; i++) {
      quads[i] = {
        active: false, kind: -1, x: 0, groundY: 0, z: 0, height: 0,
        size: 0, age: 0, ttl: 0, r: 0, g: 0, b: 0, intensity: 0, effIntensity: 0, seed: 0,
        form: 0, variant: 0, dist2: 0, tintR: 0, tintG: 0, tintB: 0,
        spriteTile: -1, spriteFrames: 0, spriteModR: 0, spriteModG: 0, spriteModB: 0, spriteGain: 1,
        flashFrames: 0,
      };
    }
    this.quads = quads;
    const rings: FxRingSlot[] = new Array(FX_RING_CAPACITY);
    for (let i = 0; i < FX_RING_CAPACITY; i++) {
      rings[i] = { active: false, kind: -1, x: 0, z: 0, groundY: 0, radius: 0, age: 0, ttl: 0, r: 0, g: 0, b: 0, intensity: 0 };
    }
    this.rings = rings;
  }

  /**
   * SimEventHandler — WIRD NUR VON `ring.drain` AUFGERUFEN (K2). Schreibt in
   * feste Slot-Objekte (Ring-Cursor); Überlauf überschreibt den ältesten
   * Effekt und zählt. Push in denselben Ring: unmöglich — hier wird nie
   * gepusht.
   */
  onSimEvent(event: Readonly<SimEvent>): void {
    this.metrics.consumed++;
    const seed = event.index >= 0 ? event.index : event.tick;
    const seedPhase = seed * FX_SEED.indexWeight + Math.max(0, event.aux) * FX_SEED.auxWeight;
    if (event.kind === SIM_EVENT.HIT) {
      const wx = pxToM(event.x);
      const wz = pxToM(event.y);
      const wid = event.weaponId ?? SIM_WEAPON_ID.NONE;
      // K474: Treffer-FX dieser Waffe laufen ausserhalb (z. B. flail-Funke +
      // Knochensplitter in BladeArcLayer); onHit bleibt der gemeinsame Kanal.
      if (this.hitImpactSkip?.(wid)) {
        this.onHit?.(wx, wz, Math.max(0, event.aux), wid);
        return;
      }
      const slot = this.quads[this.quadCursor];
      if (slot.active) this.metrics.droppedQuads++;
      this.quadCursor = (this.quadCursor + 1) % FX_QUAD_CAPACITY;
      // aux = Schaden (v1-HP): skaliert die Intensität, Deckel 1.0 (Near-White)
      const intensity = Math.min(
        FX_INTENSITY.hitMax,
        FX_INTENSITY.hitBase + Math.max(0, event.aux) * FX_INTENSITY.hitPerDamage,
      );
      const sizeGain = Math.min(FX_HIT_SIZE_GAIN.maxGain, Math.max(0, event.aux) * FX_HIT_SIZE_GAIN.perDamage);
      // Tint je Waffe (AD-Muss 4, Lane m11-render3d-hit-waffen-id): die
      // numerische Kennung aus dem Event waehlt die Farbfamilie; unbekannt/
      // fehlend (-1) → HIT_COLOR bitgleich zum bisherigen Verhalten.
      const hitTint = fxHitTintForSimWeapon(event.weaponId ?? SIM_WEAPON_ID.NONE);
      // Einschlag-Sprite (K2, Lane m11-render3d-fx-hit-einschlag): statt der
      // prozeduralen Glow-Kapsel rendert der Treffer das gebackene 8-Ton-
      // Einschlag-Tile (128 px, harte Alpha-Kante, NearestFilter). Seit
      // m11-render3d-hit-waffen-id traegt das HIT-Event die Waffe
      // (`event.weaponId`, SIM_WEAPON_ID) → je Basiswaffe/Evolution ihr
      // `*-einschlag-f0` (Tiles 59…68); unbekannt/fehlend → neutrales
      // Default-Tile 60.
      // Geometrie UNVERAENDERT (height/size/ttl wie bisher); fehlt das Tile
      // (-1) oder ist der Atlas nicht bereit, faellt `update()` auf die
      // bisherige Glow-Maske zurueck.
      this.writeQuad(
        slot, event.kind, wx, wz, FX_HEIGHT.hit, FX_SIZE.hit + sizeGain, FX_TTL.hit,
        hitTint, intensity, seedPhase, 0, 0, 1, 0, 0,
        fxHitImpactTileForSimWeapon(event.weaponId ?? SIM_WEAPON_ID.NONE), 1,
      );
      // Sprite-Pfad gedaempft (AD-Muss 1): der additive Peak darf die oberen
      // Tonstufen des 8-Ton-Tiles nicht zu einer Platte zuklaten.
      slot.spriteGain = FX_HIT_SPRITE_GAIN;
      // Hit-Blitz (K2 dieser Lane): 3 Render-Frames additiv aufhellen. Gilt
      // fuer JEDEN HIT-Slot — alle 6 Basiswaffen laufen durch diesen Zweig.
      slot.flashFrames = this.hitFlashFrames;
      this.onHit?.(wx, wz, Math.max(0, event.aux), event.weaponId ?? SIM_WEAPON_ID.NONE);
      return;
    }
    if (event.kind === SIM_EVENT.DEATH) {
      // K411: keine grosse weiche Glut-Scheibe (1,3 m Billboard) mehr, sondern
      // wenige kleine aufsteigende Funken (<=12 gesamt, <=4 px im 720p-Bild).
      const wx = pxToM(event.x);
      const wz = pxToM(event.y);
      const gy = heightNearest(wx, wz);
      this.embers.spawnBurst(wx, gy + 0.55, wz, this.tablet ? DEATH_EMBERS_TABLET : DEATH_EMBERS_PC);
      return;
    }
    if (event.kind === SIM_EVENT.CHEST) {
      const wx = pxToM(event.x);
      const wz = pxToM(event.y);
      const slot = this.quads[this.quadCursor];
      if (slot.active) this.metrics.droppedQuads++;
      this.quadCursor = (this.quadCursor + 1) % FX_QUAD_CAPACITY;
      this.writeQuad(slot, event.kind, wx, wz, FX_HEIGHT.chest, FX_SIZE.chest, FX_TTL.chest, CHEST_COLOR, FX_INTENSITY.chest, seedPhase);
      return;
    }
    if (event.kind === SIM_EVENT.LEVEL_UP) {
      // K513: kein Bodenring um die Spielfigur mehr; stattdessen meldet die
      // Ebene den Aufstieg an den 3D-Funkenwirbel (an der Laterne).
      const wx = this.levelUpAnchor?.x ?? 0;
      const wz = this.levelUpAnchor?.z ?? 0;
      this.onLevelUp?.(wx, wz);
      return;
    }
    if (event.kind === SIM_EVENT.BOSS) {
      const wx = pxToM(event.x);
      const wz = pxToM(event.y);
      const slot = this.rings[this.ringCursor];
      if (slot.active) this.metrics.droppedRings++;
      this.ringCursor = (this.ringCursor + 1) % FX_RING_CAPACITY;
      slot.active = true;
      slot.kind = event.kind;
      slot.x = wx;
      slot.z = wz;
      slot.groundY = heightNearest(wx, wz);
      slot.radius = FX_RING.bossStart;
      slot.age = 0;
      slot.ttl = FX_TTL.bossRing;
      slot.r = BOSS_RING_COLOR[0];
      slot.g = BOSS_RING_COLOR[1];
      slot.b = BOSS_RING_COLOR[2];
      slot.intensity = FX_INTENSITY.bossRing;
      return;
    }
    // SPAWN (und künftige Arten) erzeugt bewusst kein Licht — Budget §10.
  }

  /** Hot-Path-Scratch-Triple für Waffen-Pläne (kein Alloc je Spawn — writeQuad kopiert sofort). */
  private readonly weaponColor: [number, number, number] = [0, 0, 0];
  /** Scratch-Triple für den Sprite-Modulator (K5-Fix — kein Alloc je Spawn). */
  private readonly spriteModScratch: [number, number, number] = [0, 0, 0];

  /**
   * Waffen-/Evo-FX spawnen (K3, Lane m11-render3d-weapon-vfx-bind): Plan aus
   * src/render3d/weaponsVfx.ts → Quad über die BESTEHENDE Billboard-Gruppe
   * (writeQuad-Pfad, keine neue Attribut-Gruppe). Deterministisch: die
   * Flacker-Phase kommt aus `seedSalt` über dieselbe goldene-Schnitt-Formel
   * wie in onSimEvent — kein RNG, fixer Salt → bitgleiches Arrangement.
   * Allokationsfrei (Scratch-Triple, Slot-Objekte aus dem Konstruktor).
   */
  spawnWeaponFx(plan: WeaponVfxPlan, xMeters: number, zMeters: number, seedSalt = 0, weaponRadiusPx = 0): void {
    // Boden-Decal-Zweig (Lane m11-render3d-vfx-bind-frost-flegel K1): Frostnova
    // und Kettenflegel liegen laut Styleguide §5 auf Ebene 2 (Boden-Decals) —
    // NICHT als additiver Billboard an der Mündung. Der Stufen-Radius kommt
    // vom Aufrufer (SSOT `BindWeapon.radius`); fehlt er, gilt L8.
    const groundSpec = plan.ground;
    if (groundSpec) {
      this.spawnGroundWeaponFx(plan, xMeters, zMeters, weaponRadiusPx);
      return;
    }
    this.weaponColor[0] = plan.r;
    this.weaponColor[1] = plan.g;
    this.weaponColor[2] = plan.b;
    // Kern-Tint je Id (Lane m11-render3d-fx-kern-sat K2): Identitäts-Default
    // für alle Ids außerhalb WEAPON_VFX_CORE_TINT (ember-Guard bitgleich).
    const tint = weaponVfxCoreTint(plan.id);
    // Kuehl-Chroma-Push je Id (Lane m11-palette-kuehl-chroma K2): Identitäts-
    // Default 0 für alle Ids außerhalb WEAPON_VFX_KUEHL_CHROMA (Warm-Guard
    // bitgleich); Anwendung beim Instanz-Farbschreiben in writeQuad.
    const kuehlChroma = weaponVfxKuehlChroma(plan.id);
    // Mehr-Quad-Pfad (K2, FX_MULTI_QUAD): alle Form-Bausteine des Plans in die
    // BESTEHENDE Billboard-Gruppe (Haupt-Quad zuerst — Probe/Pins lesen ihn).
    // Sprite-Bindung (K3, diese Lane): nur der HAUPT-Quad (i === 0) rendert das
    // gebackene Sprite/Frameset des Plans; Satelliten bleiben prozedural
    // (fx-shapes-Pins). Tile-Lookup Konstruktor-Zeit-Wert (Map-Lookup je Spawn,
    // kein Alloc); fehlt das Tile im Atlas → -1 → prozeduraler Fallback.
    const spriteSet = plan.sprite;
    // Tile aus der Konstruktor-Zeit-Map (kein String-Alloc je Spawn —
    // reviewer-Sollte K5): fehlt die Basis → -1 → prozeduraler Fallback.
    const spriteTile = spriteSet && spriteSet.frames > 0
      ? FX_SPRITE_TILE_BY_BASE.get(spriteSet.base) ?? -1
      : -1;
    const quads = this.multiQuad ? plan.quads : null;
    if (quads && quads.length > 0) {
      for (let i = 0; i < quads.length; i++) {
        const q = quads[i];
        const slot = this.quads[this.quadCursor];
        if (slot.active) this.metrics.droppedQuads++;
        this.quadCursor = (this.quadCursor + 1) % FX_QUAD_CAPACITY;
        // Phasen-Seed: goldene-Schnitt-Formel + deterministische Beimischung
        // je Baustein (kein RNG, fixe Reihenfolge → bitgleiches Arrangement).
        this.writeQuad(
          slot, plan.kind, xMeters + q.dx, zMeters + q.dz,
          plan.height + q.dHeight, plan.size * q.sizeMul, plan.ttl,
          this.weaponColor, plan.intensity * q.intensityMul,
          seedSalt * FX_SEED.indexWeight + i * FX_SEED.satelliteWeight, q.form, q.variant,
          tint.sat, tint.hueDeg, kuehlChroma,
          i === 0 ? spriteTile : -1, i === 0 ? spriteSet?.frames ?? 0 : 0,
          i === 0 ? plan.id : undefined,
        );
      }
      return;
    }
    const slot = this.quads[this.quadCursor];
    if (slot.active) this.metrics.droppedQuads++;
    this.quadCursor = (this.quadCursor + 1) % FX_QUAD_CAPACITY;
    this.writeQuad(
      slot, plan.kind, xMeters, zMeters, plan.height, plan.size, plan.ttl,
      this.weaponColor, plan.intensity, seedSalt * FX_SEED.indexWeight,
      plan.form, plan.variant, tint.sat, tint.hueDeg, kuehlChroma,
      spriteTile, spriteSet?.frames ?? 0, plan.id,
    );
  }

  /**
   * Boden-Decal eines Waffen-Plans spawnen (K1/K2). Zentrum ist der
   * Spieleranker (`levelUpAnchor`, in main.ts je Frame auf `sim.playerX/Z`
   * gehalten) — der Aufrufer übergibt die Mündung (1 m in Blickrichtung), aus
   * der hier Blickwinkel UND Zentrum abgeleitet werden. Ohne Anker (Tests,
   * Zielszene) liegt das Decal am übergebenen Punkt mit Rotation 0.
   *
   * `weaponRadiusPx` = Hitbox-Radius der Stufe (SSOT `BindWeapon.radius`);
   * ohne Wert gilt L8. Der L5-Rückschwung (gespiegelt, 100 ms versetzt) folgt
   * aus dem SSOT-Stufenbild (count ≥ 2) — kein zweiter Simulationszustand.
   */
  private spawnGroundWeaponFx(
    plan: WeaponVfxPlan, xMeters: number, zMeters: number, weaponRadiusPx: number,
  ): void {
    const spec = plan.ground;
    if (!spec) return;
    // Stufen-Radius: Aufrufer-Wert gewinnt; fehlt er (Live-Pfad main.ts, dort
    // ist die Waffe fremd geclaimt), gilt der zuletzt gefeuerte Hitbox-Radius
    // dieser Waffe aus der Sim (`weaponRadiusLive.ts`); ohne beides L8.
    const radiusPx = weaponRadiusPx > 0 ? weaponRadiusPx : liveWeaponRadiusPx(plan.id);
    const look = weaponVfxGroundLookup(plan.id, radiusPx);
    const half = groundFxHalfExtentM(spec.set.worldRadiusPx, look.radiusPx);
    let cx = xMeters;
    let cz = zMeters;
    let rot = 0;
    let dist = 0;
    const a = this.levelUpAnchor;
    if (a) {
      const dx = xMeters - a.x;
      const dz = zMeters - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-3 && d <= GROUND_FX_ANCHOR_MAX_M) {
        cx = a.x;
        cz = a.z;
        rot = Math.atan2(dz, dx);
        dist = d;
      }
    }
    this.metrics.groundCentreDist = dist;
    this.ground.spawn({
      x: cx, z: cz, halfExtentM: half, rotationRad: rot, set: spec.set, kick: spec.kick,
    });
    // L5-Rückschwung: gleiche Sichel, gespiegelt, 100 ms versetzt (Briefing).
    if (look.backswing) {
      this.ground.spawn({
        x: cx, z: cz, halfExtentM: half, rotationRad: rot, set: spec.set,
        mirror: true, delayS: GROUND_FX_BACKSWING_DELAY_S,
      });
    }
    // Additive Licht-Ebene (K2): gleiches Flipbook-Timing, gleiche Lage/Rotation,
    // eigener Draw-Call (Funkenband flameBright, Styleguide §5 Ebene 3).
    if (spec.light) {
      const lightHalf = groundFxHalfExtentM(spec.light.worldRadiusPx, look.radiusPx);
      this.groundLight.spawn({
        x: cx, z: cz, halfExtentM: lightHalf, rotationRad: rot, set: spec.light, kick: spec.kick,
      });
      if (look.backswing) {
        this.groundLight.spawn({
          x: cx, z: cz, halfExtentM: lightHalf, rotationRad: rot, set: spec.light,
          mirror: true, delayS: GROUND_FX_BACKSWING_DELAY_S,
        });
      }
    }
  }

  /** Quad-Slot befüllen (Hilfsmethode, auch nur aus onSimEvent). */
  private writeQuad(
    slot: FxQuadSlot, kind: number, x: number, z: number, height: number,
    size: number, ttl: number, color: [number, number, number], intensity: number, seed: number,
    form = 0, variant = 0, tintSat = 1, tintHueDeg = 0, kuehlChroma = 0,
    spriteTile = -1, spriteFrames = 0, spriteModId?: string,
  ): void {
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.z = z;
    slot.groundY = heightNearest(x, z);
    slot.height = height;
    slot.size = size;
    slot.age = 0;
    slot.ttl = ttl;
    slot.r = color[0];
    slot.g = color[1];
    slot.b = color[2];
    slot.intensity = intensity;
    slot.seed = seed;
    slot.form = form;
    slot.variant = variant;
    // Sprite-Bindung (Lane m11-render3d-fx-sprites-bind K2): Tile/Framezahl am
    // Slot (Probe/Test lesbar); ob der Sprite-Pfad AKTIV ist, entscheidet das
    // Frame-Update über die Atlas-Bereitschaft (Fallback flag=0 → Maske).
    slot.spriteTile = spriteTile;
    slot.spriteFrames = spriteFrames;
    slot.spriteGain = 1; // Sprite-Pfad ungedaempft; HIT-Zweig setzt den Wert danach
    slot.flashFrames = 0; // Hit-Blitz nur im HIT-Zweig (Reuse ohne Restlicht)
    // Kern-Tint (Lane m11-render3d-fx-kern-sat K2): Spawn-Zeit, nicht Frame-
    // Zeit. Identität (tintSat 1 / hueDeg 0) schreibt das Triple BITGLEICH
    // (Sim-Events + ember); nur die Zielsignaturen von WEAPON_VFX_CORE_TINT
    // erhalten die getintete Instanz-Farbe.
    if (tintSat === 1 && tintHueDeg === 0 && kuehlChroma === 0) {
      slot.tintR = color[0];
      slot.tintG = color[1];
      slot.tintB = color[2];
    } else {
      // Reihenfolge (Lane m11-palette-kuehl-chroma K2): Kern-Tint (fx-kern-sat)
      // → Kuehl-Chroma-Push auf ZIEL-Chroma (luma-erhaltend, hue-erhaltend).
      const t0 = coreTintTriple(color[0], color[1], color[2], tintSat, tintHueDeg);
      const t = kuehlChroma > 0
        ? kuehlChromaTriple(t0[0], t0[1], t0[2], kuehlChroma)
        : t0;
      slot.tintR = t[0];
      slot.tintG = t[1];
      slot.tintB = t[2];
    }
    // Sprite-Modulator (Lane m11-render3d-fx-sprites-bind K5-Fix, AD-R1):
    // aus der getINTEN Instanz-Farbe (Kern-Tint → Kuehl-Push) je Id
    // Mix/Sat/Gain — Identität (kein Eintrag) schreibt die Tint-Farbe
    // BITGLEICH (ember-Guard, Sim-Events). Nur Sprite-Pfad nutzt ihn
    // (updateQuads), der Masken-Fallback bleibt bei tintR/G/B.
    if (spriteModId) {
      weaponVfxSpriteModColor(spriteModId, slot.tintR, slot.tintG, slot.tintB, this.spriteModScratch);
      slot.spriteModR = this.spriteModScratch[0];
      slot.spriteModG = this.spriteModScratch[1];
      slot.spriteModB = this.spriteModScratch[2];
    } else {
      slot.spriteModR = slot.tintR;
      slot.spriteModG = slot.tintG;
      slot.spriteModB = slot.tintB;
    }
  }

  /** Feste Instanz-Arrays (Identität für den Allokations-Test K4). */
  get quadPosArray(): Float32Array {
    return this.quadMesh.pos.array as Float32Array;
  }
  get quadColArray(): Float32Array {
    return this.quadMesh.col.array as Float32Array;
  }
  get quadMetaArray(): Float32Array {
    return this.quadMesh.meta.array as Float32Array;
  }
  /** Sprite-Instanz-Array (Lane m11-render3d-fx-sprites-bind K2, Test/Probe). */
  get quadSpriteArray(): Float32Array {
    return this.quadMesh.sprite.array as Float32Array;
  }
  /**
   * Hit-Blitz-Instanz-Array (Lane m11-render3d-vfx-trefferblitz-rest K2,
   * Test/Probe): ein Float je gerendertem Quad, 0 = kein Blitz.
   */
  get quadFlashArray(): Float32Array {
    return this.quadMesh.flash.array as Float32Array;
  }
  get ringPosArray(): Float32Array {
    return this.ringMesh.pos.array as Float32Array;
  }
  get ringColArray(): Float32Array {
    return this.ringMesh.col.array as Float32Array;
  }

  /**
   * Frame-Update: altert die Effekte, schreibt die Instanzattribute (kein
   * Alloc — nur Schreibvorgänge in Konstruktor-Arrays) und konsumiert den
   * Ring per `drain`. `camera` ist optional: ohne Kamera zeigen Billboard-
   * Glows nach +Y (reicht für Tests/Probe-Registrierung).
   */
  update(dt: number, camera?: THREE.Camera): void {
    this.time += dt;
    // K2: EIN Drain je Frame; onSimEvent pusht nie in denselben Ring.
    this.ring.drain(this);

    if (camera) {
      this.camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      this.camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      (this.quadMesh.uniforms.uCamRight.value as THREE.Vector3).copy(this.camRight);
      (this.quadMesh.uniforms.uCamUp.value as THREE.Vector3).copy(this.camUp);
      // Cap/LOD (K2): Kameraposition des Frames (XZ-Distanz zur Staffelung).
      this.camPos.copy(camera.position);
      this.hasCam = true;
    } else {
      this.hasCam = false;
    }
    this.quadMesh.uniforms.uTime.value = this.time;
    this.ringMesh.uniforms.uTime.value = this.time;
    // Sprite-Atlas-Bereitschaft (Lane m11-render3d-fx-sprites-bind K2): erst
    // wenn die Textur hochgeladen ist, schreibt Pass 3 spriteFlag=1 und der
    // Uniform wird umgehängt; vorher (und bei failed) rendern alle Quads
    // prozedural (Pin-Kompatibilität, kein Pop-in-Risiko durch Teilladestand).
    if (!this.spriteReady && this.spriteAtlas?.ready && this.spriteAtlas.texture) {
      this.quadMesh.uniforms.uAtlas.value = this.spriteAtlas.texture;
      this.spriteReady = true;
      // Boden-Decals hängen am selben Atlas (K1): erst jetzt rendern.
      this.ground.setAtlasTexture(this.spriteAtlas.texture);
      this.groundLight.setAtlasTexture(this.spriteAtlas.texture);
    }

    const lowH = this.lowResH();
    this.embers.setPointScale(emberPointScale(lowH, this.fovDeg()));
    this.embers.setMaxPx(emberMaxPx(lowH));
    this.embers.update(dt);
    this.metrics.liveEmbers = this.embers.count;
    this.updateQuads(dt);
    this.updateRings(dt);
    // Boden-Decals (K1/K2): eigener Draw-Call, eigene Zeitachse (hold-Ticks).
    this.ground.update(dt);
    this.groundLight.update(dt);
    this.metrics.groundLive = this.ground.metrics.live;
    this.metrics.groundLightLive = this.groundLight.metrics.live;
    this.metrics.groundDropped = this.ground.metrics.dropped + this.groundLight.metrics.dropped;
    this.metrics.groundKind = this.ground.metrics.kind;
    this.metrics.groundRadiusPx = this.ground.metrics.radiusPx;
    this.metrics.groundFrame = this.ground.metrics.frame;
  }

  /**
   * Billboard-Slots altern + Instanzattribute schreiben (allokationsfrei).
   * K2-Staffelung in drei Pässen (kein Sortieren, keine Allokation):
   * 1. altern + Distanz-Klassifikation (LOD-Fall zählt, Baender zaehlen),
   * 2. Cap-Grenze deterministisch finden (fernste Baender zuerst entfallen),
   * 3. Instanzattribute in Slot-Index-Reihenfolge schreiben (Reihenfolge
   *    stabil — innerhalb eines Bands entscheidet der Slot-Index).
   * `liveQuads` zählt weiter ALLE aktiven Slots (Vertrag der K1-Lane);
   * `renderedQuads` zählt die tatsächlich geschriebenen Instanzen.
   */
  private updateQuads(dt: number): void {
    const { pos, col, meta, sprite, flash, geo } = this.quadMesh;
    const posArr = pos.array as Float32Array;
    const colArr = col.array as Float32Array;
    const metaArr = meta.array as Float32Array;
    const spriteArr = sprite.array as Float32Array;
    const flashArr = flash.array as Float32Array;
    const spriteReady = this.spriteReady;
    const hasCam = this.hasCam;
    const nearM = this.lodNearM;
    const farM = this.lodFarM;
    const minAlpha = this.lodMinAlpha;
    const far2 = farM * farM;
    const bandCount = this.bandCount;
    const bandW = FX_LOD.bandM;
    const bands = this.bandCounts;
    bands.fill(0);
    let lodSkipped = 0;
    let activeCount = 0;
    // Pass 1: altern + Klassifikation (noch kein Schreiben).
    for (let i = 0; i < FX_QUAD_CAPACITY; i++) {
      const s = this.quads[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.ttl) {
        s.active = false;
        continue;
      }
      activeCount++;
      if (hasCam) {
        const dx = s.x - this.camPos.x;
        const dz = s.z - this.camPos.z;
        const d2 = dx * dx + dz * dz;
        s.dist2 = d2;
        if (d2 > far2) {
          lodSkipped++; // fern: Instanz entfällt, Slot altert weiter
          continue;
        }
        bands[Math.min((Math.sqrt(d2) / bandW) | 0, bandCount - 1)]++;
      } else {
        s.dist2 = 0;
        bands[0]++;
      }
    }
    // Pass 2: Cap-Grenze (Band) deterministisch bestimmen.
    let boundary = -1;
    let allowance = 0;
    if (activeCount - lodSkipped > this.capQuads) {
      let acc = 0;
      for (let b = 0; b < bandCount; b++) {
        acc += bands[b];
        if (acc >= this.capQuads) {
          boundary = b;
          allowance = this.capQuads - (acc - bands[b]);
          break;
        }
      }
    }
    // Pass 3: Instanzattribute schreiben (Slot-Index-Reihenfolge = stabil).
    let live = 0;
    let capSkipped = 0;
    for (let i = 0; i < FX_QUAD_CAPACITY; i++) {
      const s = this.quads[i];
      if (!s.active) continue;
      if (hasCam && s.dist2 > far2) continue;
      if (boundary >= 0) {
        const band = hasCam ? Math.min((Math.sqrt(s.dist2) / bandW) | 0, bandCount - 1) : 0;
        if (band > boundary || (band === boundary && allowance <= 0)) {
          capSkipped++;
          continue;
        }
        if (band === boundary) allowance--;
      }
      const age01 = s.age / s.ttl;
      // CHEST: Phasen-Hebel aus der Sim (chestGlowPhase, 0..1 über die
      // Lid-Zeit) moduliert den Ramp-in des Glow-Pulses.
      let intensity = s.intensity;
      if (s.kind === SIM_EVENT.CHEST) {
        const phase = chestGlowPhase(s.age * 1000);
        intensity *=
          (FX_CHEST_RAMP.floor + FX_CHEST_RAMP.span * phase) *
          (1.0 - FX_CHEST_RAMP.pulseDepth + FX_CHEST_RAMP.pulseDepth * Math.sin(this.time * FX_CHEST_RAMP.pulseFreq + s.seed));
      } else if (s.kind === WEAPON_FX_KIND.signature) {
        // Evo-Signatur: nichtlineares Verlöschen (art-director K5) — sqrt hält
        // den Kern länger auf Signaturhelligkeit, das Ende fällt schneller.
        intensity *= Math.sqrt(1.0 - age01);
      } else {
        intensity *= 1.0 - age01 * age01; // Treffer: blitzhaft, kurzer Nachglow
      }
      // Distanz-LOD (K2): zwischen nearM und farM linear daempfen — aber nur
      // bis auf den Alpha-Boden (K3, FX_LOD.minAlpha), NICHT bis 0: das
      // Fernband liegt bis zum gemessenen Bildrand (24,84 m) im Bild, eine
      // 0-Kante mitten im sichtbaren Bild loeschte die Wirkung dort aus
      // (Probe K1). Jenseits von farM ist die Instanz bereits gefiltert.
      if (hasCam) {
        const d = Math.sqrt(s.dist2);
        if (d > nearM) {
          intensity *= Math.max(minAlpha, 1.0 - Math.min(1.0, (d - nearM) / (farM - nearM)));
        }
      }
      s.effIntensity = intensity;
      // Sprite-Pfad (K2 + K5-Fix): aktive Sprite-Instanzen modulieren mit der
      // AD-Korrektur-Farbe (weaponVfxSpriteModColor), der Masken-Fallback
      // bleibt bei der getINTEN Instanz-Farbe (Pin-Vertrag unverändert).
      // K351: Treffer-Sterne aus dem Atlas werden nicht mehr gezeichnet — der
      // HIT-Slot bleibt nur als kurzer weicher, dunkler Warm-Schein stehen
      // (Funken/Splitter/Staub liefert HitVfxLayer). Waffen-/Evo-Sprites
      // bleiben unveraendert.
      const isHit = s.kind === SIM_EVENT.HIT;
      const useSprite = !isHit && spriteReady && s.spriteTile >= 0 && s.spriteFrames > 0;
      const o = live * 4;
      posArr[o] = s.x;
      posArr[o + 1] = s.groundY + s.height;
      posArr[o + 2] = s.z;
      posArr[o + 3] = s.size;
      colArr[o] = useSprite ? s.spriteModR : s.tintR;
      colArr[o + 1] = useSprite ? s.spriteModG : s.tintG;
      colArr[o + 2] = useSprite ? s.spriteModB : s.tintB;
      colArr[o + 3] = useSprite ? intensity * s.spriteGain : (isHit ? intensity * FX_HIT_MASK_GAIN : intensity);
      metaArr[live * 4] = age01;
      metaArr[live * 4 + 1] = s.seed;
      metaArr[live * 4 + 2] = s.form;
      metaArr[live * 4 + 3] = s.variant;
      // Sprite-Pfad (K2): Flag nur bei gebundenem Tile UND bereitem Atlas —
      // sonst prozedurale Maske (Fallback, Pin-Kompatibilität).
      spriteArr[live * 4] = s.spriteTile;
      spriteArr[live * 4 + 1] = s.spriteFrames;
      spriteArr[live * 4 + 2] = 0; // reserviert
      spriteArr[live * 4 + 3] = useSprite ? 1 : 0;
      // Hit-Blitz (K2): Render-Frame-Takt. Der Zaehler sinkt NUR, wenn der
      // Slot wirklich geschrieben (gerendert) wird — LOD/Cap-Skip verbraucht
      // keinen Blitz-Frame. Ab 0 exakt 0.0 -> Shader-Branch aus (bitgleich).
      flashArr[live] = s.flashFrames > 0 ? hitFlashLevel(s.flashFrames, this.hitFlashFrames) : 0;
      if (s.flashFrames > 0) s.flashFrames--;
      live++;
    }
    geo.instanceCount = live;
    this.quadMesh.mesh.visible = live > 0;
    if (live > 0) {
      pos.needsUpdate = true;
      col.needsUpdate = true;
      meta.needsUpdate = true;
      sprite.needsUpdate = true;
      flash.needsUpdate = true;
    }
    this.metrics.liveQuads = activeCount;
    this.metrics.renderedQuads = live;
    this.metrics.lodSkippedQuads = lodSkipped;
    this.metrics.capSkippedQuads = capSkipped;
  }

  /** Ring-Slots altern + Instanzattribute schreiben (allokationsfrei).
   * K2: Ring-Cap (harte Grenze gerendeter Ringe, Slot-Index-Reihenfolge) —
   * bewusst KEIN Distanz-LOD: Boss-/Level-Up-Ringe sind seltene, spiel-
   * relevante Signale (FX_LOD-Doku). */
  private updateRings(dt: number): void {
    const { pos, col, meta, tilt, geo } = this.ringMesh;
    const posArr = pos.array as Float32Array;
    const colArr = col.array as Float32Array;
    const metaArr = meta.array as Float32Array;
    const tiltArr = tilt.array as Float32Array;
    let activeCount = 0;
    for (let i = 0; i < FX_RING_CAPACITY; i++) {
      const s = this.rings[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.ttl) {
        s.active = false;
        continue;
      }
      activeCount++;
    }
    // Ring-Cap: ueber der Grenze entfaellt das aelteste Ende (Slot-Index).
    let allowance = activeCount > this.capRings ? this.capRings : -1;
    let live = 0;
    let capSkipped = 0;
    for (let i = 0; i < FX_RING_CAPACITY; i++) {
      const s = this.rings[i];
      if (!s.active) continue;
      if (allowance >= 0) {
        if (allowance === 0) {
          capSkipped++;
          continue;
        }
        allowance--;
      }
      const age01 = s.age / s.ttl;
      const maxR = FX_RING.bossMax;
      const radius = s.radius + (maxR - s.radius) * age01;
      s.radius = radius; // am Slot lesbar (Probe/Test)
      const o = live * 4;
      posArr[o] = s.x;
      // Boden leicht angehoben (Z-Fighting gegen Terrain vermeiden); die
      // Ring-Verteks liegen flach in XZ (RING_VERT mappt die Quad-Ebene).
      posArr[o + 1] = s.groundY + FX_RING.groundOffset;
      posArr[o + 2] = s.z;
      posArr[o + 3] = radius;
      colArr[o] = s.r;
      colArr[o + 1] = s.g;
      colArr[o + 2] = s.b;
      colArr[o + 3] = s.intensity;
      metaArr[live * 2] = age01;
      metaArr[live * 2 + 1] = 0;
      // K368: Ring legt sich an die Gelaendeneigung.
      const d = 0.5;
      const hx = (heightNearest(s.x + d, s.z) - heightNearest(s.x - d, s.z)) / (2 * d);
      const hz = (heightNearest(s.x, s.z + d) - heightNearest(s.x, s.z - d)) / (2 * d);
      tiltArr[live * 2] = hx;
      tiltArr[live * 2 + 1] = hz;
      live++;
    }
    geo.instanceCount = live;
    this.ringMesh.mesh.visible = live > 0;
    if (live > 0) {
      pos.needsUpdate = true;
      col.needsUpdate = true;
      meta.needsUpdate = true;
      tilt.needsUpdate = true;
    }
    this.metrics.liveRings = activeCount;
    this.metrics.renderedRings = live;
    this.metrics.capSkippedRings = capSkipped;
  }
}

/**
 * Detail-Streuung für den HD-2D-Proto (Lane m11-proto-sight, K1).
 *
 * Aus m11-world-ground-mood übernommen: Grasbüschel/Kiesel/Laub
 * (placeDetails, assets/world/detail-set.ts) + Schilf an Ufer-Wasserzellen,
 * gerendert als instanzierte Sprite-Quads (Alpha-Test, Wind-Schwanken,
 * Distanz-Ausblendung) — Shader aus src/worldgen/preview/preview.ts
 * (VS_DETAIL/FS_DETAIL) auf three.js portiert.
 */
import * as THREE from "three";
import { CELL_WATER, CELL_WALKABLE, CHUNK_SIZE } from "../worldgen/terrain";
import { MOOR_DETAILS, placeDetails, type DetailInstance } from "../../assets/world/detail-set";
import { RUINS_SET } from "../../assets/world/ruins-set";
// Lane m11-render3d-wisp-ruinen-anker K2 (#23724): lesender Konsum des props.ts-
// Exports (Anker-Quelle „sichtbare Ruinen“) — propsGltf.ts bleibt DRAUSSEN.
import { placeProps, ruinLandmarks, type RuinAnchor } from "../worldgen/props";
import { makeSpriteAtlas, SPRITE_COUNT, SPRITE_GLOW, SPRITE_REED } from "../worldgen/preview/textures";
import {
  FIELD,
  LANTERN_GROUND_RADIUS_M,
  MOON_GROUND_TINT,
  hashR,
  heightNearest,
  makeMoodUniforms,
  type MoodUniforms,
} from "./worldfield";
// Lane m11-render3d-decal-lichtterm K1: effektiver Laternen-Reaktionsradius der
// gepatchten Welt-Materialien (applyLanternReaction klemmt auf 5,5 m) — die
// Mond-Aufhellung endet genau dort, wo die Laterne anfaengt (keine Doppel-
// Aufhellung). materials.ts importiert details.ts nicht (kein Zyklus).
import { PROP_LANTERN_REACTION_RADIUS_M } from "./materials";
// Lane m11-render3d-tuerkis-irrlichter (K2): das Nacht-Tor der Irrlichter hängt
// an derselben Tageszeit-Kurve wie Wasser-/Post-Pfade — NUR Konsum, daynight.ts
// bleibt unangetastet (Dawn-Start/Rundenlänge sind dort SSOT).
import { DAWN_START_SECONDS, ROUND_SECONDS, clampSimSeconds } from "./daynight";

/**
 * Schilf an Ufer-Wasserzellen (1:1 aus preview.ts). Exportiert für die
 * ambient-life-Probe (Kamera-Zielwahl Schilf/Pilz, Lane m11-render3d-ambient-life).
 */
export function makeReeds(): DetailInstance[] {
  const out: DetailInstance[] = [];
  for (const c of FIELD) {
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        if (c.mask[y * CHUNK_SIZE + x] !== CELL_WATER) continue;
        let shore = false;
        for (let dy = -1; dy <= 1 && !shore; dy++) {
          for (let dx = -1; dx <= 1 && !shore; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= CHUNK_SIZE || ny >= CHUNK_SIZE) continue;
            if (c.mask[ny * CHUNK_SIZE + nx] === CELL_WALKABLE) shore = true;
          }
        }
        if (!shore) continue;
        if (hashR(x, y, 777) < 0.5) continue; // ~50 % der Uferzellen
        const wx = c.cx * CHUNK_SIZE + x + 0.15 + 0.7 * hashR(x, y, 888);
        const wz = c.cy * CHUNK_SIZE + y + 0.15 + 0.7 * hashR(x, y, 999);
        const scale = 0.9 + 0.9 * hashR(x, y, 111);
        out.push({
          recipeId: "detail_reed",
          sprite: SPRITE_REED,
          upright: true,
          x: wx,
          y: wz,
          scale,
          rotDeg: 360 * hashR(x, y, 222),
        });
      }
    }
  }
  return out;
}

/**
 * Glühwürmchen (Lane m11-render3d-ambient-life K3, Platzierung R1): 15 aktive
 * Punkte (Korridor 8–15), gekoppelt an die Schilf-Hälme (makeReeds): jede
 * k-te Uferzelle des Reed-Scans bekommt ein Tier, 0.5–1.5 m versetzt —
 * deterministisch, thematisch (Licht an Schilf) und in JEDEM Ufer-Blick
 * lesbar, weil Schilf die ganze Uferlinie säumt (art-director R1: vorher
 * Hash-Streuung → Korridor leer).
 */
export const FIREFLY_COUNT = 15;

/** Exportiert für die Glow-Punktlicht-Probe (m11-glow-punktlicht-probe.mjs) und
 *  die Punktlichter (lights.ts, K3 dieser Lane) — Basen sind Build-Zeit und
 *  deterministisch, Drift/Puls kommen als reine Funktionen dazu. */
export function makeFireflies(): DetailInstance[] {
  const reeds = makeReeds();
  const out: DetailInstance[] = [];
  if (reeds.length === 0) return out;
  // Die 15 dem Spieler-Anker nächsten Halme (deterministisch) — die Laterne
  // des Spielers ist dort, und jeder Ufer-Blick in Anker-Nähe trifft Halme.
  const withD = reeds.map((r, i) => ({ r, i, d: (r.x - 48) ** 2 + (r.y - 48) ** 2 }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, FIREFLY_COUNT);
  for (const { r, i } of withD) {
    const ox = hashR(i * 7 + 1, i * 13 + 3, 818) * 2.0 - 1.0; // −1..1 m
    const oz = hashR(i * 11 + 5, i * 3 + 9, 819) * 2.0 - 1.0;
    out.push({
      recipeId: "firefly",
      sprite: SPRITE_GLOW,
      upright: true,
      x: r.x + ox,
      y: r.y + oz,
      scale: 0.55 + 0.25 * hashR(i, i * 17 + 2, 515),
      rotDeg: 0,
    });
  }
  return out;
}

/**
 * Irrlichter (Lane m11-render3d-tuerkis-irrlichter K2): 30–60 kleine additive
 * türkis Leuchtpunkte — dritte Akzentfarbe des ZIELBILDs (gepinnte Mess-Defini-
 * tion: Hue 165–200°, sat ≥ 0.25, val ≥ 50; Vorher-Messung K1: 0 % der Bild-
 * fläche, Korridor 3–12 %). Muster = makeFireflies/fireflyDrift/fireflyGlow:
 *
 *  - Platzierung deterministisch aus dem Welt-Seed (hashR, feste Salze): ~70 %
 *    der Punkte sitzen AUF Wasserzellen (Teich-/Ufer-Nähe — stärker geclustert
 *    als die Glühwürmchen an den Schilf-Hälmchen), der Rest in bodennahen
 *    Senken (heightNearest < WISP_SINK_H) UND nahe der Leuchtpilz-Akzente
 *    (detail_mushlight — tuerkis-dichte K2). Auswahl hash-sortiert (kein Scan-
 *    Ordnungs-Bias). Dichte-Korridor strukturell: allein der Wasser-Pool
 *    liefert nWater = round(150·0.7) = 105 Punkte; die vollen 150 nur mit
 *    beiden Pools.
 *  - langsame Drift (wispDrift ≤ ~0.7 m) + sanftes Pulsieren (wispGlow).
 *  - nur im Dunkeln sichtbar: Luma-Schwelle über die Tageszeit-Kurve —
 *    vNight = 1 − smoothstep(DAWN_START_SECONDS, ROUND_SECONDS, t) blendet die
 *    Punkte zur Dämmerung hin aus (Spiegel: wispNightK).
 *
 * Kein lights.ts/worldfield/props/main-Edit (Lane-Grenze): türkis kommt hier
 * ausschließlich aus Emissive-/Additive-Punkten; kleine türkis Punktlichter
 * bleiben Folge-Karte einer lights.ts-Lane (Doku „Offen“).
 */
export const WISP_COUNT = 150; // Dichte-Korridor (Briefing tuerkis-dichte K2): 60
// (Vorgänger-Lane) reichte nicht für den Zielkorridor 3–12 % — Baseline
// ground 1,56 % (#20815). Mehr Instanzen, strukturell gesichert: allein der
// Wasser-Pool liefert nWater = round(150·0.7) = 105 Punkte. Hinweis (reviewer
// K4): der türkis-Korridor ist NUR auf dem welt-festen ground-Frame garantiert
// — wandernde Spieler-Sichten treffen die Cluster nicht verlässlich (Evidence
// game-Frame 0 %); gelöst erst durch die Punktlichter (lights.ts-Folge-Karte).
export const WISP_WATER_SHARE = 0.7; // ~70 % der Punkte auf Wasserzellen
export const WISP_SINK_H = 0.22; // Senken-Schwelle (m) über heightNearest
/** Anteil „Frame-nah“ (Lesbarkeit im Mess-/Referenz-Frame): die welt-feste
 *  ground-Referenz-Kamera (ZIELBILD-Frame der boden-licht-Lane, CAM_SETUP.ground)
 *  blickt von (40.3, 49.9) auf (52.8, 57.6) — K2/K3-Befund: Anker-Picks an der
 *  alten Sight-Anchor-Stelle (48,48) lagen seitlich OUTSIDE des Frustums
 *  (türkis 0.01 %). Deshalb bekommt ein Teil der Punkte die ZELL-NÄCHSTEN
 *  Wasser-/Senken-Zellen um den Blick-Punkt (gierig, Mindest-Abstand gegen
 *  Klumpen), der Rest hash-streut über die Welt (shore/overview/game-Frames). */
export const WISP_ANCHOR_NEAR_SHARE = 0.5;
/** Blick-Punkt des ZIELBILD-Referenz-Frames (CAM_SETUP.ground.target). */
export const WISP_VIEW_CENTER_X = 52.8;
export const WISP_VIEW_CENTER_Z = 57.6;
/** Mindest-Abstand (m) zwischen frame-nahen Punkten (Cluster-Dichte im
 *  Mess-Frame — tuerkis-dichte K2: 1.5 → 1.0, damit die ~75 frame-nahen
 *  Irrlichter (WISP_COUNT 150 · 50 %) im ZIELBILD-Referenz-Frame als dichtes
 *  Feld lesen, nicht als Einzelpunkte). */
export const WISP_NEAR_SPACING = 1.0;

/** K4 (#23352): Cluster statt Teppich — 1 Cluster am Referenz-Blick + diese
 *  Anzahl Pilz-Cluster an detail_mushlight-Props (gesamt 2–4, AD-Briefing). */
export const WISP_MUSH_CLUSTERS = 3;

/**
 * Lane m11-render3d-wisp-ruinen-anker K2 (#23724): Irrlichter JE sichtbarer
 * Ruine (props.ts-Anker-Quelle, Typen s. RUIN_LANDMARK_TYPE_IDS) — gleicher
 * Stil wie die Pilz-Anker: 2 Irrlichter direkt am Prop (≤ 0.4 m). Die Cluster
 * kommen zusätzlich zu Blick- + Pilz-Clustern (diese bleiben unveraendert);
 * die Irrlichter werden aus der globalen Senken-Verteilung umverteilt
 * (WISP_COUNT bleibt 150 exakt).
 */
export const WISP_RUIN_AT_COUNT = 2;

/** K2 (#23724): Anker der sichtbaren Ruinen — lesender Konsum der props.ts-
 *  Platzierung (placeProps, RUINS_SET, Prop-Worldgen-Seed 1234 — derselbe
 *  Aufruf wie in propsGltf.ts/zielszene.ts, dort als PROP_WORLDGEN_SEED).
 *  Rein berechenbar (Build-Zeit, deterministisch), exportiert für den
 *  Anker->Cluster-Test. */
export function wispRuinAnchors(): RuinAnchor[] {
  return ruinLandmarks(placeProps(FIELD, 1234, RUINS_SET));
}

/** Mindest-Abstand der Pilz-Anker (m) — Cluster trennen statt verschmelzen. */
export const WISP_MUSH_MIN_DIST = 10.0;
/** Radius (m) des Wasser-Pools um einen Pilz-Anker (bei Bedarf einmal 2r). */
export const WISP_CLUSTER_WATER_R = 8.0;

/** Türkis-Tönung (ZIELBILD-Familie, Hue 165–200°): AUS = tieferes Teal,
 *  AN = helles Leucht-Teal — Spiegel der fireflyTint-Mischung (WISP_FRAG).
 *  K3: flache Farbe (Sprite = nur Form/Alpha) — Hue-Anteil, siehe oben.
 *  Diese Lane (K2): AUS-Chroma erhöht (0.43 → 0.52) — die Nahband-A/B-Messung
 *  (Probe before3, Fehl-Attributions-Befund) zeigt, dass der additive
 *  Laternen-Glow den Halo um −12…−30° Hue entfärbt; der gesättigtere
 *  AUS-Tint hält den Halo in der türkis-Familie, ohne den Kern zu ändern.
 *  Exportiert für den Near-White-/Hue-Familie-Pin (tuerkis-dichte-Test). */
export const WISP_TINT_OFF: [number, number, number] = [0.08, 0.6, 0.54];
export const WISP_TINT_ON: [number, number, number] = [0.35, 1.0, 0.9];

/** Puls-Boden der Irrlichter (Muster GLOW_FLOOR 0.45): die Punkte atmen, bleiben
 *  aber auch im Tief als lesbare türkise Punkte stehen (K3-Befund: 0.3 las
 *  sich im ground-Frame nur als schwacher Schimmer). */
export const WISP_FLOOR = 0.45;

/** Rein berechenbare Tönung (JS-Spiegel der WISP_FRAG-Mischung) — für den
 *  Hue-Familie-Pin im Test (165–200°). */
export function wispTint(glow: number): [number, number, number] {
  const k = Math.min(1, Math.max(0, (glow - WISP_FLOOR) / (1 - WISP_FLOOR)));
  return [
    WISP_TINT_OFF[0] + (WISP_TINT_ON[0] - WISP_TINT_OFF[0]) * k,
    WISP_TINT_OFF[1] + (WISP_TINT_ON[1] - WISP_TINT_OFF[1]) * k,
    WISP_TINT_OFF[2] + (WISP_TINT_ON[2] - WISP_TINT_OFF[2]) * k,
  ];
}

/** JS-Spiegel der WISP_VERT-Puls-Formel. */
export function wispGlow(t: number, phase: number): number {
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.5 + phase * 2.9);
  return WISP_FLOOR + (1 - WISP_FLOOR) * pulse * pulse;
}

/** Toon-Abstufung (K3): 2–3 harte Stufen statt kontinuierlicher Mischung —
 *  das Irrlicht liest sich als stufenweise aufflammendes Leuchten (ZIELBILD-
 *  Anmutung), nicht als weiches Streulicht. 3 Stufen = {0, 0.5, 1}. */
export const WISP_TOON_STEPS = 3;

/** Rein berechenbar (JS-Spiegel der WISP_FRAG-Quantisierung). */
export function wispToonK(k: number): number {
  const c = Math.min(1, Math.max(0, k));
  const s = WISP_TOON_STEPS - 1;
  return Math.round(c * s) / s;
}

/** Kern-Schwelle (tuerkis-dichte K3): Sprite-Alpha ≥ dieser Schwelle zählt zum
 *  flächig hellen Kern (AN-Stufe, keine Puls-Dimnung, kein Dither). */
export const WISP_CORE_ALPHA = 0.75;

/** Unterkante des Dither-Bands (tuerkis-dichte K3): NUR zwischen Kern und Halo
 *  (WISP_BAND_ALPHA ≤ c.a < WISP_CORE_ALPHA) ersetzt der Hash-Stipple den
 *  weichen Gradienten. Begründung (#20817, 1. Verifikation): ganzflächiges
 *  Dither killte die dimmen Halo-Pixel (ground 4,47 % → 2,35 % — gepinnte
 *  Zählschwelle sqrt(a)·vGlow ≥ 0,47 ⇒ a ≥ ~0,22 bei vollem Puls); das Band
 *  sitzt bewusst im gezählten Bereich nahe des Kerns. */
export const WISP_BAND_ALPHA = 0.5;

/** JS-Spiegel des WISP_FRAG-Dither-Hashes (Übergangskante): fract(sin(dot(p,
 *  vec2(12.9898, 78.233))) * 43758.5453) — deterministisch pro Bildpixel. */
export function wispDither(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** JS-Spiegel der WISP_VERT-Drift-Formel: Lissajous ≤ ~0.7 m horizontal,
 *  ±0.10 m Auf/Ab (diese Lane K3: 0.15 → 0.10 — Hover und Drift-Amplitude
 *  müssen zusammen unter dem sichtbaren Halo-Radius bleiben, sonst löst sich
 *  der Halo im Drift-Hochpunkt wieder vom Terrain ab; siehe wispHover). */
export function wispDrift(t: number, phase: number): [number, number, number] {
  return [
    Math.sin(t * 0.19 + phase) * 0.45 + Math.sin(t * 0.07 + phase * 1.7) * 0.25,
    Math.sin(t * 0.13 + phase * 1.1) * 0.1,
    Math.cos(t * 0.17 + phase * 0.9) * 0.45 + Math.cos(t * 0.11 + phase) * 0.25,
  ];
}

/** Lane m11-render3d-wisp-drift-clamp K2: Anker-Nahe-Clamp. Befund der
 *  AD-Recheck-Abnahme (wisp-nah-ruinen-recheck, 4/5, Nachbessern 1): gerendert
 *  driftet der Wisp bis ~0.7 m horizontal vom Ruinen-Anker weg (K1-Probe:
 *  boundCountMin 0 an allen 4 Ankern, centerDistMax ~1.0 m) — der
 *  Kontaktbogen "Wisp am Anker" verliert das Ziel. In Anker-Nähe fällt die
 *  Drift-Amplitude daher auf eine Rest-Auslenkung ≤ 0.3 m, außerhalb bleibt
 *  alles unverändert (weicher Smoothstep-Übergang, kein Pop).
 *
 *  Hebel (laut Briefing): NUR die Drift — WISP_VERT multipliziert die
 *  Drift-Formel mit iMeta.z (= wispAnchorClampK, JS-Spiegel dieser Datei);
 *  die WISP-BASIS bleibt bitgleich (Erhalt: die Recheck-Lane pinnt das
 *  Anker→Cluster-Band 0.34–0.48 m als korrekt, makeWisps bleibt unangetastet).
 *  Bewusst KEINE radiale Basis-Anziehung: Zwischenstand mit Pull auf ≤ 0.1 m
 *  (Probe-Beleg in (interner Beleg)) zeigt
 *  die Wisps GAR NICHT — der Anker liegt im Prop-Fußabdruck ("Prop-Verdeckung",
 *  dokumentiert in der Recheck-Lane); lesbar sind die Wisps erst ab ~0.3 m
 *  NEBEN dem Prop. Ein centerDist-Band ≤ 0.3 m ist mit Bildlesbarkeit daher
 *  unverträglich (Konflikt in der Lane-Doku dokumentiert); die Drift-Rest-
 *  Auslenkung ≤ 0.14 m ≤ 0.3 m erfüllt die AD-Vorgabe ("Drift clampen
 *  ≤ 0.3 m") und hält den Wisp dauerhaft im 1,0-m-Radius am Anker. */

/** Volle Drift ab diesem Anker-Abstand (m) — außerhalb unverändert. */
export const WISP_ANCHOR_CLAMP_FAR_M = 1.4;
/** Ab diesem Anker-Abstand (m) gilt der Mindest-Multiplikator. */
export const WISP_ANCHOR_CLAMP_NEAR_M = 1.0;
/** Drift-Multiplikator in Anker-Nähe: Rest-Auslenkung ≤ 0.7 · 0.2 = 0.14 m
 *  horizontal (±0.02 m vertikal) ≤ 0.3 m (AD-Vorgabe). */
export const WISP_ANCHOR_CLAMP_MIN = 0.2;

/** JS-Spiegel des WISP_VERT-Clamps (`drift * iMeta.z`): Drift-Multiplikator
 *  k(d) — 0.2 innerhalb 1.0 m, 1.0 ab 1.4 m, smoothstep dazwischen (kein Pop).
 *  Rein berechenbar, für Test-Pins exportiert. */
export function wispAnchorClampK(distM: number): number {
  if (distM <= WISP_ANCHOR_CLAMP_NEAR_M) return WISP_ANCHOR_CLAMP_MIN;
  if (distM >= WISP_ANCHOR_CLAMP_FAR_M) return 1;
  const t = (distM - WISP_ANCHOR_CLAMP_NEAR_M) / (WISP_ANCHOR_CLAMP_FAR_M - WISP_ANCHOR_CLAMP_NEAR_M);
  const s = t * t * (3 - 2 * t); // smoothstep — weicher Übergang
  return WISP_ANCHOR_CLAMP_MIN + (1 - WISP_ANCHOR_CLAMP_MIN) * s;
}

/** Nacht-Tor (JS-Spiegel von vNight in WISP_VERT): 1 = Nacht (Irrlichter voll
 *  sichtbar), 0 = Dawn (aus). Gleiche Hermite-Form wie daynight.ts. */
export function wispNightK(simSeconds: number): number {
  const t = clampSimSeconds(simSeconds);
  const s = Math.min(1, Math.max(0, (t - DAWN_START_SECONDS) / (ROUND_SECONDS - DAWN_START_SECONDS)));
  return 1 - (s * s * (3 - 2 * s));
}

/** Schwebehöhe eines Irrlichts über der Grundhöhe (Wasserlinie/Boden).
 *  Lane m11-render3d-wisp-nahband K3 (Bodenbindung): SKALEN-relativ statt
 *  absolut. Diese Lane (K2, wisp-form-details OP 3): Koeffizient 0.25 → 0.20 —
 *  mit Drift-Ausschlag ±0.10 m bleibt die Halo-Unterkante (Hover + Drift-y·k
 *  − 0.4375·Kante) für JEDE Skala unter/n auf dem Terrain: worst case
 *  (0.05 + 0.20)·Kante + 0.10 − 0.4375·Kante = 0.10 − 0.1875·Kante ≤ −0.003 m
 *  bei Kante ≥ 0.55 (Vorher-Messung: 32/36 150 Samples bis +0.0143 m frei bei
 *  0.25 — Probe m11-wisp-glimmer-probe, Halo-Scan). Der Halo-Kreis schneidet
 *  also IMMER das Terrain/die Wasserlinie statt frei zu schweben. */
export function wispHover(f: DetailInstance): number {
  return f.scale * (0.05 + 0.2 * hashR(f.x | 0, f.y | 0, 636));
}

/** K4 (#23352): Cluster-Anker an Props — Pilze MIT Wasser-Umfeld bevorzugt
 *  (Cluster am Teich/Ufer; ein Pilz auf trockenem Land bekäme sonst keinen
 *  Wasser-Pool), hash-sortiert (deterministisch, kein Scan-Ordnungs-Bias),
 *  Mindest-Abstand. Fallback: freie Plätze werden mit den übrigen Pilzen
 *  gefüllt. Exportiert für den Cluster-Test (rein berechenbar). */
export function wispMushAnchors(water: DetailInstance[], mush: DetailInstance[]): DetailInstance[] {
  const waterNearMush = (m: DetailInstance): boolean =>
    water.some((w) => (w.x - m.x) ** 2 + (w.y - m.y) ** 2 <= WISP_CLUSTER_WATER_R ** 2);
  const byHash = (list: DetailInstance[]) =>
    list
      .map((m, i) => ({ m, i, k: hashR(m.x | 0, m.y | 0, 5150) }))
      .sort((a, b) => a.k - b.k || a.i - b.i);
  const out: DetailInstance[] = [];
  for (const { m } of [...byHash(mush.filter(waterNearMush)), ...byHash(mush)]) {
    if (out.length >= WISP_MUSH_CLUSTERS) break;
    if (out.some((o) => (o.x - m.x) ** 2 + (o.y - m.y) ** 2 < WISP_MUSH_MIN_DIST ** 2)) continue;
    out.push(m);
  }
  return out;
}

/** Deterministische Irrlicht-Platzierung (K2, s. Block-Kommentar oben). */
export function makeWisps(): DetailInstance[] {
  const mk = (x: number, y: number, sx: number, sy: number): DetailInstance => ({
    recipeId: "wisp",
    sprite: SPRITE_GLOW, // weicher Radial-Glow aus dem Atlas, türkis getönt
    upright: true,
    x,
    y,
    scale: 0.55 + 0.3 * hashR(sx, sy, 4848),
    rotDeg: 0,
  });
  const water: DetailInstance[] = [];
  const sink: DetailInstance[] = [];
  for (const c of FIELD) {
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const cell = c.mask[y * CHUNK_SIZE + x];
        if (cell !== CELL_WATER && cell !== CELL_WALKABLE) continue;
        const wx = c.cx * CHUNK_SIZE + x + 0.2 + 0.6 * hashR(x, y, 4242);
        const wz = c.cy * CHUNK_SIZE + y + 0.2 + 0.6 * hashR(x, y, 4343);
        if (cell === CELL_WATER) {
          if (hashR(x, y, 4444) >= 0.35) continue; // ~35 % der Wasserzellen: Cluster, kein Teppich
          water.push(mk(wx, wz, x, y));
        } else if (heightNearest(wx, wz) < WISP_SINK_H) {
          if (hashR(x, y, 4545) >= 0.22) continue; // Senken (tuerkis-dichte K2: 0.1 → 0.22 — mehr Instanzen in Senken)
          sink.push(mk(wx, wz, x, y));
        }
      }
    }
  }
  // K4 (#23352): Cluster statt Teppich — 1 Cluster am Referenz-Blick (Gate-Frame)
  // + 3 Pilz-Cluster an detail_mushlight-Props + K2 (#23724) Ruinen-Cluster an
  // den props.ts-Ankern (sichtbare Ruinen). Anker welt-fest und
  // deterministisch (hash-sortiert bzw. total-geordnet), der Ruinen-Anteil
  // schließt den offenen Punkt der wisp-form-details-Lane (K4-Auflage).
  const mush = placeDetails(FIELD, 1234, MOOR_DETAILS).filter((d) => d.recipeId === "detail_mushlight");
  const mushAnchors = wispMushAnchors(water, mush);
  const ruinAnchors = wispRuinAnchors();
  // Direkt am Prop: je 2 Irrlichter in ≤ 0.4 m Abstand (Pilz-Nähe-Pin < 1 m).
  const atMush = (m: DetailInstance, idx: number): DetailInstance[] =>
    [0, 1].map((j) =>
      mk(
        m.x + 0.15 + 0.25 * hashR((m.x | 0) + idx, (m.y | 0) + j, 5252),
        m.y + 0.15 + 0.25 * hashR((m.y | 0) + j, (m.x | 0) + idx, 5353),
        (m.x | 0) + j,
        (m.y | 0) + idx,
      ));
  // K2 (#23724): 2 Irrlichter direkt an der Ruine (≤ 0.4 m) — gleicher Stil wie
  // atMush, eigene Hash-Salze (kein Zusammenfallen mit den Pilz-Offsets).
  const atRuin = (r: RuinAnchor, idx: number): DetailInstance[] =>
    [0, 1].map((j) =>
      mk(
        r.x + 0.15 + 0.25 * hashR((r.x | 0) + idx, (r.y | 0) + j, 6161),
        r.y + 0.15 + 0.25 * hashR((r.y | 0) + j, (r.x | 0) + idx, 6262),
        (r.x | 0) + j,
        (r.y | 0) + idx,
      ));
  // Auswahl (deterministisch): „nah“ = frame-nächste Zellen (WISP_VIEW_CENTER =
  // ground-Referenz-Frame) mit Mindest-Abstand (gierig über Distanz aufsteigend),
  // Cluster = wasser-nahe Zellen um die Pilz-Anker (Radius einmal verdoppelt,
  // falls der Pool zu klein ist), Rest hash-sortiert über die ganze Welt (kein
  // Scan-Ordnungs-Bias). Doppelte Positionen werden vermieden, der „fern“-Anteil
  // füllt auf, falls ein Pool zu klein ist.
  const AX = WISP_VIEW_CENTER_X;
  const AZ = WISP_VIEW_CENTER_Z;
  const pickNearestSpread = (list: DetailInstance[], n: number): DetailInstance[] => {
    const out: DetailInstance[] = [];
    const ordered = list
      .map((d, i) => ({ d, i, d2: (d.x - AX) ** 2 + (d.y - AZ) ** 2 }))
      .sort((a, b) => a.d2 - b.d2 || a.i - b.i);
    for (const { d } of ordered) {
      if (out.length >= n) break;
      if (out.some((o) => (o.x - d.x) ** 2 + (o.y - d.y) ** 2 < WISP_NEAR_SPACING ** 2)) continue;
      out.push(d);
    }
    return out;
  };
  // Wasser-Cluster um einen Anker: nächstgelegene Zellen (gierig, Mindest-
  // Abstand gegen Klumpen); Radius r → 2r → 3r, damit die Quote IM Cluster
  // bleibt (Reserve wandert nicht zurück in den globalen Teppich).
  const pickAround = (list: DetailInstance[], ax: number, az: number, n: number): DetailInstance[] => {
    const collect = (r: number): DetailInstance[] => {
      const out: DetailInstance[] = [];
      const pool = list
        .map((d, i) => ({ d, i, d2: (d.x - ax) ** 2 + (d.y - az) ** 2 }))
        .filter((e) => e.d2 <= r * r)
        .sort((a, b) => a.d2 - b.d2 || a.i - b.i);
      for (const { d } of pool) {
        if (out.length >= n) break;
        if (out.some((o) => (o.x - d.x) ** 2 + (o.y - d.y) ** 2 < WISP_NEAR_SPACING ** 2)) continue;
        out.push(d);
      }
      return out;
    };
    const tight = collect(WISP_CLUSTER_WATER_R);
    if (tight.length >= n) return tight;
    const mid = [...tight, ...collect(WISP_CLUSTER_WATER_R * 2)];
    return mid.length >= n ? mid : [...mid, ...collect(WISP_CLUSTER_WATER_R * 3)];
  };
  // Hash-sortierte „fern“-Auswahl (deterministisch, kein Scan-Ordnungs-Bias);
  // nutzt Weltkoordinaten — die Platzierungs-Hashes oben nutzen lokale
  // Zellkoordinaten (Muster je Chunk identisch, unauffällig, reviewer-nit).
  const pickHash = (list: DetailInstance[]) =>
    list
      .map((d, i) => ({ d, i, k: hashR(d.x | 0, d.y | 0, 4747) }))
      .sort((a, b) => a.k - b.k || a.i - b.i)
      .map((e) => e.d);
  // Dedupe + Kapazität (Muster des alten fill, jetzt über explizite Reihenfolge).
  const fillFrom = (ordered: DetailInstance[], totalN: number): DetailInstance[] => {
    const seen = new Set<string>();
    const out: DetailInstance[] = [];
    for (const d of ordered) {
      const key = `${d.x},${d.y}`;
      if (seen.has(key) || out.length >= totalN) continue;
      seen.add(key);
      out.push(d);
    }
    return out;
  };
  const nWater = Math.round(WISP_COUNT * WISP_WATER_SHARE);
  const nNear = Math.round(WISP_COUNT * WISP_ANCHOR_NEAR_SHARE);
  const nearWater = Math.round(nWater * WISP_ANCHOR_NEAR_SHARE);
  // Wasser: Blick-Cluster + Pilz-Cluster (Quote je Anker) + globaler Rest.
  const mushWaterQ = Math.floor((nWater - nearWater) / Math.max(1, mushAnchors.length));
  const waterOrdered = [
    ...pickNearestSpread(water, nearWater),
    ...mushAnchors.flatMap((m) => pickAround(water, m.x, m.y, mushWaterQ)),
    ...pickHash(water),
  ];
  // Senken/Land: Blick-Cluster + 2 Punkte je Pilz-Anker (direkt am Prop) +
  // K2 (#23724) 2 Punkte je Ruinen-Anker (direkt am Prop, „Rest der Cluster“
  // = Blick-/Pilz-Anteile in alter Reihenfolge davor) + Cluster-Reserve um
  // die Pilz-Anker (8→16→24 m) + globaler Rest.
  const sinkOrdered = [
    ...pickNearestSpread(sink, nNear - nearWater),
    ...mushAnchors.flatMap((m, idx) => atMush(m, idx)),
    ...ruinAnchors.flatMap((r, idx) => atRuin(r, idx)),
    ...mushAnchors.flatMap((m) => pickAround(sink, m.x, m.y, 12)),
    ...pickHash(sink),
  ];
  return [
    ...fillFrom(waterOrdered, nWater),
    ...fillFrom(sinkOrdered, WISP_COUNT - nWater),
  ];
}

/**
 * Mindest-Screensize des Knochen-Kerns (Lane m11-render3d-bone-minsize, K2 — * art-director R3, ground-detail Offener Punkt 3): der helle candleWhite/boneLight-
 * Kern (11/32 des Sprite) liest sich an game-Distanz (dist 14) nur als 3-px-Sprenkel
 * (Vorher-Beleg: boneminsize-before.json, Kern-Größe 3 px). Der Faktor 1.5 hebt den
 * Kern auf ≥ 4 px (3 px × 1.5 = 4.5 px) — NUR Darstellungsgröße: Platzierung/Seed/
 * Verteilung bleiben bitgleich, Nachbar-Details (clod, mushlight) unverändert.
 */
export const BONE_MINSCREEN_FACTOR = 1.5;

/** Art-Name je Sprite-Index (Probe-Zähler, Lane m11-render3d-ambient-life K1;
 *  Decal-Arten 8–14 ergänzt in Lane m11-render3d-nahband-decals K0 — die
 *  Instanzen wurden bisher nur als "sprite8"…"sprite14" gezählt, obwohl
 *  MOOR_DETAILS sie seit m11-world-boden-detail K2 platziert). */
const KIND_BY_SPRITE: Record<number, string> = {
  0: "tuft",
  1: "pebble",
  2: "leaf",
  3: "reed",
  4: "glow",
  5: "clod",
  6: "mushlight",
  7: "bone",
  8: "crack",
  9: "puddle",
  10: "tritte",
  11: "rinne",
  12: "moss_isle",
  13: "moss_fleck",
  14: "root",
};

/** Nahband-Radius (m) der Detail-Inventur (K0): alles innerhalb dieser
 *  Sichtweite gilt als „im Nahband“ — Briefing: Sichtfeld <= 20 m. */
export const NEARBAND_R = 20;

/** Rein beobachtende Inventur: Instanzen je Art im Kreis (cx, cz, r) —
 *  gleiche Art-Namen wie countsByKind, damit Probe/Test die Verteilung im
 *  Nahband gegen die Welt-Gesamtzahl stellen können. Kein Renderpfad. */
export function countDetailsByKindNear(
  list: ReadonlyArray<{ sprite: number; x: number; y: number }>,
  cx: number,
  cz: number,
  r: number = NEARBAND_R,
): Record<string, number> {
  const out: Record<string, number> = {};
  const r2 = r * r;
  for (const d of list) {
    const dx = d.x - cx;
    const dz = d.y - cz;
    if (dx * dx + dz * dz > r2) continue;
    const kind = KIND_BY_SPRITE[d.sprite] ?? `sprite${d.sprite}`;
    out[kind] = (out[kind] ?? 0) + 1;
  }
  return out;
}

/** Inventur-Liste (K0): alle Streu-Instanzen OHNE Additiv-Ebenen (Glühwürmchen/
 *  Irrlichter sind Lichtpunkte, keine Boden-Decals). Exportiert für die Probe. */
export function detailInventory(): DetailInstance[] {
  return [...placeDetails(FIELD, 1234, MOOR_DETAILS), ...makeReeds()];
}

/** Reine Darstellungs-Größe je Detail-Typ (m): nur detail_bone skaliert. */
export function detailDisplaySize(recipeId: string, sizeM: [number, number], scale: number): [number, number] {
  const f = recipeId === "detail_bone" ? BONE_MINSCREEN_FACTOR : 1.0;
  return [sizeM[0] * scale * f, sizeM[1] * scale * f];
}

/**
 * Wind-Phase aus der Welt-Position (Lane m11-render3d-ambient-life K2): reine
 * Funktion aus (x, z) — gleiche Stelle ⇒ gleiche Phase, deterministisch pro
 * Sim-Zeit (der Shader mischt sie mit uTime). Kein Zufall, keine Sprünge.
 */
export function detailSwayPhase(x: number, z: number): number {
  return (x * 12.9898 + z * 78.233) % 6.283;
}

/**
 * Sway-Amplitude je Sprite (K2, art-director R1: +1–2 px Spitzenauslenkung,
 * ruhig halten): Schilf (Sprite 3) schwingt spürbar, Grasbüschel
 * und Pilze nur dezent — alles klein gegen die Halmhöhe (kein Positionssprung,
 * Anker am Boden bleibt fix: Offset ∝ uv.y). Schilf = Sprite 3.
 */
export function swayAmplitude(sprite: number): number {
  return sprite === 3 ? 0.075 : 0.02;
}

/** Instanzdaten: x, Bodenhöhe, z, Breite, Höhe, Sprite, rotRad, Wind-Phase (Stride 8). */
function buildDetailData(list: DetailInstance[], upright: boolean): Float32Array {
  const rows = list.filter((d) => d.upright === upright);
  const data = new Float32Array(rows.length * 8);
  const recipeBySprite = new Map(MOOR_DETAILS.details.map((r) => [r.sprite, r]));
  const sizeFallback: Record<number, [number, number]> = { [SPRITE_REED]: [0.7, 1.7] };
  let p = 0;
  for (const d of rows) {
    const r = recipeBySprite.get(d.sprite);
    const [wM, hM] = r
      ? detailDisplaySize(r.id, r.sizeM, d.scale)
      : (sizeFallback[d.sprite] ?? [0.5, 0.5]);
    // K2 dieser Lane: Formvarianz fuer FLACHE Decals (Rotation kommt schon
    // uniform aus der Platzierung). Anisotropie + Groessen-Streuung aus
    // hashR(Weltposition, Salze 9171/9172) — identische Sprites lesen dann
    // nicht mehr als Reihe gleicher Marker. Gleicher Seed ⇒ gleiches Bild.
    // KEINE Spiegelung ueber negatives iPos.w: spiegelt im Shader auch die
    // v-Achse und erzeugte schwarze Platten (Befund K2). upright unangetastet.
    let w = wM;
    let h = hM;
    if (!upright) {
      // K353: unregelmaessigere Formen (Breite 0,55..1,50, Hoehe 0,65..1,40),
      // damit Kiesel/Samen nicht als gleichfoermige Punkte lesen.
      w = wM * (0.55 + 0.95 * hashR(d.x | 0, d.y | 0, 9171));
      h = hM * (0.65 + 0.75 * hashR(d.y | 0, d.x | 0, 9172));
    }
    // Schilf steht auf der Wasserlinie (Seegrund läge zu tief).
    const hgt = d.sprite === SPRITE_REED ? -0.06 : heightNearest(d.x, d.y);
    data[p++] = d.x;
    data[p++] = hgt;
    data[p++] = d.y;
    data[p++] = w;
    data[p++] = h;
    data[p++] = d.sprite;
    data[p++] = (d.rotDeg * Math.PI) / 180;
    data[p++] = detailSwayPhase(d.x, d.y);
  }
  return data;
}

const DETAIL_VERT = /* glsl */ `
attribute vec4 iPos;  // x, Bodenhöhe, z, Breite
attribute vec4 iMeta; // Höhe, Sprite, rotRad, Wind-Phase
uniform vec3 uCamRight;
uniform vec3 uCamPos;
uniform float uFlat;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSprite;
void main() {
  float w = iPos.w;
  float h = iMeta.x;
  float dist = length(iPos.xyz - uCamPos);
  w *= 1.0 - clamp((dist - 30.0) / 60.0, 0.0, 0.6); // Distanz-Ausblendung
  // Nah-Ring (art-director R2): Details im Fokusbereich (r < ~9 m) bis +35 %,
  // damit Knochen (hell) und Pilzlicht an game-Distanz (14) herauslesbar sind.
  float near = 1.0 + 0.35 * (1.0 - clamp(dist / 9.0, 0.0, 1.0));
  w *= near;
  h *= near;
  vec3 base = iPos.xyz;
  float cx = position.x; // Quad-Corner −0.5..0.5 (wie Preview aCorner.x)
  vec3 p;
  if (uFlat > 0.5) {
    float c = cos(iMeta.z), sn = sin(iMeta.z);
    vec3 t = vec3(c, 0.0, sn);
    vec3 b = vec3(-sn, 0.0, c);
    p = base + (t * cx + b * (uv.y - 0.5)) * w;
  } else {
    // Wind (ambient-life K2): weicher Sway mit Phase aus dem Welt-Hash
    // (iMeta.w = detailSwayPhase) + Sim-Zeit — rein berechenbar, gleicher
    // Tick ⇒ gleiches Bild. Zwei überlagerte Sinus für organisches Schwingen,
    // kleine Amplitude, Anker am Boden fix (Offset ∝ uv.y, keine Sprünge).
    // Weltfeste Windrichtung (alle Halme lehnen gleich, kamerunabhängig).
    float isReed = step(2.5, iMeta.y) * step(iMeta.y, 3.5); // Sprite 3 = Schilf
    float swayAmp = 0.02 + 0.055 * isReed; // = swayAmplitude (K2, R1: 0.075)
    float sway = (sin(uTime * 1.7 + iMeta.w) + 0.4 * sin(uTime * 2.9 + iMeta.w * 1.7 + 1.3)) * swayAmp * uv.y;
    p = base + uCamRight * (cx * w) + vec3(0.94, 0.0, 0.34) * sway + vec3(0.0, uv.y * h, 0.0);
  }
  vWorld = p;
  vSprite = iMeta.y;
  vUv = vec2((iMeta.y + cx + 0.5) / ${SPRITE_COUNT}.0, 1.0 - uv.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

/**
 * Mond-/Hemisphaeren-Term der Boden-Decals (Lane m11-render3d-decal-lichtterm K1).
 *
 * Befund (Team 2026-12-01): DETAIL_FRAG hatte keinen Lichtterm — flache Decals
 * blieben nachts ausserhalb des Laternenkreises dunkel-auf-dunkel (Baseline K0:
 * dLuma Decal−Boden -36,4 bei >=6 m Laternenabstand, nur 1,6 % der Pixel >= +6).
 *
 * Herkunft der Werte (keine freien Zahlen):
 *  - Richtung/Farbe: Uniform `uLightDir` — lights.ts schreibt dort MOON_DIR
 *    (-0,8/0,3/-0,52, lights.ts:82) hinein; SSOT zur Laufzeit, keine Kopie.
 *  - Tint: MOON_GROUND_TINT (worldfield.ts:381) — derselbe Mond-Grundtint, den
 *    der Boden daneben traegt (importiert, keine Kopie).
 *  - Toon-Charakter: flaches Decal (n = up) hat dot ≈ 0,30 wie der flache
 *    Boden in worldfield.applyToonRamp (Stufe "low", worldfield.ts:629).
 *  - AMBIENT/DIFFUSE kalibriert aus der K0-Baseline EINMAL (kein Loop):
 *    Boden 65,6 / Decal 29,2 (display) → linear 0,043 / 0,009; Ziel +6..+12
 *    Luma ueber dem Boden ⇒ additive 0,060 linear (+ 0,02 diffuse·0,3);
 *    zwei kalibrierte Zwischenstaende (0,048 → +5,2 Mittel / 44,9 % Anteil;
 *    0,056 → +8,8 / 56,5 %), Ziel sind +6 in >= 60 % der Stichproben.
 *  - Aufrechte Halme/Schilf: eigener, welterfester Normalenvektor (Vertex-Pfad:
 *    up + 0,55·Mondazimut — kamera- und windunabhaengig) mit dem Gate G3
 *    (-10 %..+15 % Luma) entsprechend kleinerem Anteil (0,06).
 *  - Laternenkreis: Maske 0 innerhalb LANTERN_GROUND_RADIUS_M (worldfield.ts:237,
 *    importiert), voll ab PROP_LANTERN_REACTION_RADIUS_M (materials.ts:84,
 *    importiert) — dort hellt bereits die Laternen-Reaktion auf.
 */
export const DECAL_MOON_AMBIENT = 0.060;
export const DECAL_MOON_DIFFUSE = 0.02;
export const DECAL_MOON_UPRIGHT_SCALE = 0.06;
/** Neigung des Halm-Normalenvektors zum Mondazimut (weltfest, dimensionslos). */
export const DECAL_MOON_UPRIGHT_TILT = 0.55;
/** AD-R1 (Helle Decal-Albedos wirkten als "Leuchtspaene", z. B. Knochen/Schiefer
 *  `#ADB0A6` = Luma 175 auf Luma-50-Boden): der Mond-Term wird luma-abhaengig
 *  gedaempft — voll bis zur Boden-Luma (~65 display ≈ 0,06 linear), 0 ab
 *  Luma ~147 (0,30 linear). Dunkle Decals (die eigentliche Zielflaeche) bleiben
 *  unveraendert; bereits helle Albedos werden nicht weiter aufgehellt. */
export const DECAL_MOON_BRIGHT_FROM = 0.06;
export const DECAL_MOON_BRIGHT_TO = 0.30;

/** Reiner JS-Spiegel der Luma-Daempfung (GLSL smoothstep) fuer den Test. */
export function decalBrightTaper(ownLinearLuma: number): number {
  const t = Math.min(1, Math.max(0, (ownLinearLuma - DECAL_MOON_BRIGHT_FROM) / (DECAL_MOON_BRIGHT_TO - DECAL_MOON_BRIGHT_FROM)));
  return 1 - t * t * (3 - 2 * t);
}

/** Reiner JS-Spiegel des GLSL-Terms (Test-Pin): additiver Linear-Anteil eines
 *  Decals ohne Tint/Maske. `flat` = Boden-Stempel (n = up), sonst aufrechter
 *  Halm. `moonDir` = normierte Mondrichtung (uLightDir). */
export function decalMoonAmount(flat: boolean, moonDir: readonly [number, number, number]): number {
  const [mx, my, mz] = moonDir;
  const len = Math.hypot(mx, my, mz) || 1;
  const dx = mx / len, dy = my / len, dz = mz / len;
  let nx = 0, ny = 1, nz = 0;
  if (!flat) {
    const az = Math.hypot(dx, dz) || 1;
    const r = DECAL_MOON_UPRIGHT_TILT;
    nx = (dx / az) * r; nz = (dz / az) * r; ny = 1;
    const nl = Math.hypot(nx, ny, nz);
    nx /= nl; ny /= nl; nz /= nl;
  }
  const d = Math.max(0, nx * dx + ny * dy + nz * dz);
  const scale = flat ? 1 : DECAL_MOON_UPRIGHT_SCALE;
  return (DECAL_MOON_AMBIENT + DECAL_MOON_DIFFUSE * d) * scale;
}

/** Kantensaum der flachen Decals (Lane m11-render3d-decal-kante-streuung K1,
 *  Backlog #33540): die Silhouette wurde bisher binaer geschnitten
 *  (`if (c.a < 0.5) discard;`), weil der Atlas-Alpha 0/255 traegt und nearest
 *  gesampelt wird — flache Platten lasen dadurch als "ausgeschnittene Chips".
 *
 *  Hebel: die Rand-Texel (4-Nachbar-Alpha im Sprite) bekommen statt eines
 *  harten Sprungs eine geordnete 2-Stufen-Dither in ZWEI Zwischentoenen
 *  (Checker aus der Texel-Parität, also uv-fix und zeitunabhaengig — kein
 *  Flimmern, kein Blending, kein neues Material). Die zwei Stufen sind so
 *  gewaehlt, dass beide zwischen Sprite-Ton und Grund liegen (0,58 / 0,78 der
 *  Decal-Luma) — der Rand wird aufgeloest, nicht weichgezeichnet.
 *
 *  Nur flache Stempel (uFlat) und nur im Nahband (< 14 m): aufrechte Halme,
 *  Schilf, Pilzlicht (Sprite 6) und die Ferne bleiben bitgleich. */
/* AD-R1 (02.12.): der Saum dunkelte das Decal ab — in dieser Szene liegen die
   Decals aber DUNKLER als der laternenhelle Boden, Abdunkeln erhoeht den
   Kontrast ("Sticker") statt ihn zu loesen. Richtung daher umgedreht: der
   Rand wandert ZUM GRUND (hier = heller). Die Werte sind LINEAR-
   Multiplikatoren auf die fertige Farbe: Display-Luma 0,90 (A) und 1,10 (B) —
   10 % Abstand, damit die zwei Stufen als Dither lesbar sind (AD: "0,72 vs
   0,76 liegt unter der Wahrnehmungsschwelle"). 0,90^2,2 = 0,79 | 1,10^2,2 = 1,23. */
export const DECAL_SEAM_TONE_A = 0.79;
export const DECAL_SEAM_TONE_B = 1.23;
/** Alpha-Schwelle fuer den 4-Nachbar-Test im Screen-Raum: ein Nachbar mit
 *  Alpha < 0,5 ist leer (Atlas-Alpha ist 0/255, mip-gefiltert dazwischen). */
export const DECAL_SEAM_NEIGHBOR_ALPHA_T = 0.5;
/** Ab dieser Distanz (m) ist der Saum aus (smoothstep 9→14) — Mipmap-Ferne
 *  bleibt unberuehrt (dort ist der Atlas minifiziert, Alpha nicht mehr 0/1). */
export const DECAL_SEAM_FADE_FROM_M = 9;
export const DECAL_SEAM_FADE_TO_M = 14;

/** Reiner JS-Spiegel des GLSL-Rands (Test-Pin, gleiche Stufen wie im Shader):
 *  ein Fragment ist Rand, wenn es selbst deckend ist und mindestens ein
 *  4-Nachbar im Screen-Raum (fwidth-Schritt) Alpha < 0,5 hat. */
export function decalSeamEdge(ownAlpha: number, neighborAlphas: readonly number[]): boolean {
  return ownAlpha >= DECAL_SEAM_NEIGHBOR_ALPHA_T && neighborAlphas.some((a) => a < DECAL_SEAM_NEIGHBOR_ALPHA_T);
}

/** Reiner JS-Spiegel der Saum-Maske: Nachbar-Alpha unter der Schwelle = leer. */
export function decalSeamMask(neighborAlpha: number): boolean {
  return neighborAlpha < DECAL_SEAM_NEIGHBOR_ALPHA_T;
}

/** Reiner JS-Spiegel der 2-Stufen-Dither: Stufe aus der Pixelparität
 *  (gl_FragCoord, screen-fix — deterministisch, ohne Zeit). */
export function decalSeamTone(px: number, py: number): number {
  const chk = (Math.floor(px) + Math.floor(py)) % 2;
  return chk === 0 ? DECAL_SEAM_TONE_A : DECAL_SEAM_TONE_B;
}

/** Reiner JS-Spiegel des Nahband-Gates (smoothstep 9→14 m). */
export function decalSeamNearBand(distM: number): number {
  const t = Math.min(1, Math.max(0, (distM - DECAL_SEAM_FADE_FROM_M) / (DECAL_SEAM_FADE_TO_M - DECAL_SEAM_FADE_FROM_M)));
  return 1 - t * t * (3 - 2 * t);
}

export const DETAIL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSprite;
uniform sampler2D uAtlas;
uniform vec3 uCamPos;
uniform vec3 uFog;
uniform vec3 uMist;
uniform float uTime;
// Lane m11-render3d-decal-lichtterm K1: Mondrichtung kommt aus dem geteilten
// Welt-Uniform (lights.ts schreibt MOON_DIR hinein), uLampPos spiegelt die
// Laternen-Position der bestehenden Reaktion, uFlat trennt Stempel von Halmen.
uniform vec3 uLightDir;
uniform vec3 uLampPos;
uniform float uFlat;
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  vec4 c = texture2D(uAtlas, vUv);
  float detailCov = smoothstep(0.5, 0.5 + max(fwidth(c.a), 1e-4), c.a);
  if (detailCov <= 0.0) discard;
  // v3: flache Decals (Riss 8, Pfuetze 9, Tritte 10, Rinne 11, Moos-Insel 12,
  // Moos-Fleck 13, Wurzel 14) entfernen — keine blassblauen/-gruenen Ovale.
  if (vSprite > 7.5 && vSprite < 14.5) discard;
  float dist = length(vWorld - uCamPos);
  float fog = clamp(dist / 260.0, 0.0, 1.0);
  float mistPatch = 0.5 + 0.5 * sin(vWorld.x * 0.21 + uTime * 0.23) * sin(vWorld.z * 0.17 - uTime * 0.19 + 2.0);
  // Lane m11-render3d-nebel-senken K3-R2 (Grafik-Todo 1.12): Höhenkurve wie
  // worldfield.ts applyMist geschärft — Details (Gras/Schilf) nur noch in
  // Senken (y < −0.15, voll ≤ −0.70) angemistet, Kuppen/nahes Umfeld frei.
  float mist = clamp((-0.15 - vWorld.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5;
  // Pilzlicht als Emissive (ambient-life K4): der Glühkern leuchtet eigen-
  // ständig — Nachtaufhellung/Mist-Glaze wirken NICHT auf ihn (sonst pulst
  // das Licht mit dem Nebel). Kein Washout: Boost klein (1.1), Distanz-Nebel
  // bleibt zu 30 % (ferne Pilze verblassten sonst als falsche Punkte am
  // Horizont). Mixel-Regel unberührt: eine Pixelgröße, magFilter Nearest.
  float isMush = step(5.5, vSprite) * step(vSprite, 6.5); // Sprite 6 = Pilzlicht
  mist *= 1.0 - isMush;
  fog *= 1.0 - isMush * 0.7;
  vec3 col = mix(mix(c.rgb, uMist, mist), uFog, fog);
  col = mix(col, col * 1.1, isMush);
  // Mond-/Hemisphaeren-Anteil (K1, Herleitung an den Konstanten oben):
  // flache Stempel liegen mit n = up in derselben Toon-Stufe wie der Boden
  // daneben; Halme bekommen einen welterfesten Normalenvektor (up + Neigung
  // zum Mondazimut — NICHT kamerabhaengig wie das Billboard, nicht wind-
  // abhaengig wie die Sway-Phase). Laternenkreis bleibt aussen vor (Maske 0
  // bis LANTERN_GROUND_RADIUS_M, voll ab dem Reaktionsradius), Nebelferne
  // bleibt neblig (1-fog). Pilzlicht (isMush) exakt unveraendert.
  vec3 mdir = normalize(uLightDir + vec3(1e-5));
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 az = normalize(vec3(mdir.x, 0.0, mdir.z) + vec3(1e-4, 0.0, 0.0));
  vec3 nDecal = uFlat > 0.5 ? up : normalize(up + az * ${DECAL_MOON_UPRIGHT_TILT.toFixed(2)});
  float moonD = clamp(dot(nDecal, mdir), 0.0, 1.0);
  float upShare = uFlat > 0.5 ? 1.0 : ${DECAL_MOON_UPRIGHT_SCALE.toFixed(3)};
  float lampD = length(vWorld.xz - uLampPos.xz);
  float lampMask = smoothstep(${LANTERN_GROUND_RADIUS_M.toFixed(2)}, ${PROP_LANTERN_REACTION_RADIUS_M.toFixed(2)}, lampD);
  // AD-R1: luma-abhaengige Daempfung — bereits helle Albedos duerfen nicht
  // weiter Richtung Near-White wandern (sonst "glowing pebbles").
  float ownLum = dot(toLinear(c.rgb), vec3(0.2126, 0.7152, 0.0722)); // rohe Albedo (AD-R2: nicht col nach Mist/Fog)
  float brightTaper = 1.0 - smoothstep(${DECAL_MOON_BRIGHT_FROM.toFixed(2)}, ${DECAL_MOON_BRIGHT_TO.toFixed(2)}, ownLum);
  vec3 moonTerm = vec3(${MOON_GROUND_TINT.map((v) => v.toFixed(2)).join(", ")})
    * (${DECAL_MOON_AMBIENT.toFixed(3)} + ${DECAL_MOON_DIFFUSE.toFixed(3)} * moonD)
    * upShare * lampMask * (1.0 - fog) * brightTaper * (1.0 - isMush);
  // K1 dieser Lane: 1-px-Kantensaum als geordnete 2-Stufen-Dither. Gedithert
  // wird die FERTIGE Farbe (nach Mond-Term), sonst hellt der additive Term den
  // dunkleren Rand wieder auf (gemessen: Rand blieb sonst bei 0,86 der
  // Innen-Luma = weiter "binaer"). Nur flache Stempel, nur Nahband, Pilzlicht
  // und Halme (uFlat=0) aus.
  vec3 lit = toLinear(col) + moonTerm;
  // K353: helle Sprenkel (Kiesel 1, Laub/Samen 2) an den Boden angleichen.
  float speckK = (vSprite > 0.5 && vSprite < 2.5) ? 0.62 : 1.0;
  lit *= speckK;
  // Rand-Maske in SCREEN-Raum: fwidth(vUv) ist EIN Pixel in Atlas-UV. Ein
  // Texel-Ring waere bei den grossen Decals (Rinne 2,6 m) 3-4 px dick und bei
  // den kleinen (Kiesel minifiziert) subpixel — beides falsch. Mit fwidth ist
  // der Saum bei jeder Groesse genau 1 px. Stufe = Pixelparitaet der
  // gl_FragCoord (screen-fix): zwei feste Zwischentoene, Pixel-Look.
  float nearBand = 1.0 - smoothstep(${DECAL_SEAM_FADE_FROM_M.toFixed(1)}, ${DECAL_SEAM_FADE_TO_M.toFixed(1)}, dist);
  float seamOn = nearBand * step(0.5, uFlat) * (1.0 - isMush);
  if (seamOn > 0.01) {
    float u0 = vSprite / ${SPRITE_COUNT}.0;
    float u1 = (vSprite + 1.0) / ${SPRITE_COUNT}.0;
    vec2 du = vec2(fwidth(vUv.x), 0.0);
    vec2 dv = vec2(0.0, fwidth(vUv.y));
    vec2 uvN = clamp(vUv + dv, vec2(u0, 0.0), vec2(u1, 1.0));
    vec2 uvS = clamp(vUv - dv, vec2(u0, 0.0), vec2(u1, 1.0));
    vec2 uvE = clamp(vUv + du, vec2(u0, 0.0), vec2(u1, 1.0));
    vec2 uvW = clamp(vUv - du, vec2(u0, 0.0), vec2(u1, 1.0));
    float nMin = min(min(texture2D(uAtlas, uvN).a, texture2D(uAtlas, uvS).a),
                     min(texture2D(uAtlas, uvE).a, texture2D(uAtlas, uvW).a));
    float isEdge = 1.0 - step(${DECAL_SEAM_NEIGHBOR_ALPHA_T.toFixed(2)}, nMin);
    // Geordnete 2-Stufen-Dither auf dem Rand: die beiden Stufen sind zwei
    // benachbarte Zwischentoene (kein harter Sprung zum Grund, keine
    // flaechige Abdunklung) und wechseln im 2x2-Checker der Pixelparitaet.
    // 2x2-BLOECKE statt Einzelpixel (AD-R1: bei 3-6-px-Stempeln ist ein
    // Ein-Pixel-Checker unter der Wahrnehmungsschwelle; Bloecke lesen als
    // Dither-Rand).
    float seamTone = mix(${DECAL_SEAM_TONE_A.toFixed(3)}, ${DECAL_SEAM_TONE_B.toFixed(3)},
      mod(floor(gl_FragCoord.x * 0.5) + floor(gl_FragCoord.y * 0.5), 2.0));
    lit *= mix(1.0, seamTone, isEdge * seamOn);
  }
  gl_FragColor = vec4(lit, detailCov);
}
`;

/** Blink-Boden (art-director R2-Empfehlung, Lane m11-render3d-glow-punktlicht K2):
 *  0.3 machte den AUS-Zustand matt-braun (nur 1 Tier im Ufer-Still sofort
 *  lesbar). 0.45 hält jeden der 15 Punkte als schwachen warmen Punkt sichtbar,
 *  der AN-Puls liest sich danach ohne Rätselraten. Messung: Probe
 *  scripts/m11-glow-punktlicht-probe.mjs, Vorher 1 → Nachher ≥ 3 lesbar. */
export const GLOW_FLOOR = 0.45;

/** Reiner JS-Spiegel der Blink-Formel (GLOW_VERT): Puls 0..1 quadratisch
 *  geglättet, nie unter GLOW_FLOOR. Deterministisch (uTime + Welt-Hash-Phase). */
export function fireflyGlow(t: number, phase: number): number {
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.9 + phase * 3.7);
  return GLOW_FLOOR + (1 - GLOW_FLOOR) * pulse * pulse;
}

/** Reiner JS-Spiegel der Drift-Formel (GLOW_VERT): Lissajous ≤ ~1.4 m
 *  horizontal, ±0.25 m Auf/Ab. Nutzbar für die Punktlichter (lights.ts) und
 *  die Probe — GLEICHE Formel wie im Shader, damit Licht und Sprite wandern. */
export function fireflyDrift(t: number, phase: number): [number, number, number] {
  return [
    Math.sin(t * 0.31 + phase) * 0.9 + Math.sin(t * 0.13 + phase * 2.1) * 0.5,
    Math.sin(t * 0.23 + phase * 1.3) * 0.25,
    Math.cos(t * 0.27 + phase * 0.7) * 0.9 + Math.cos(t * 0.17 + phase) * 0.5,
  ];
}

/** Grundhöhe eines Glühwürmchens (Boden/Wasserlinie) und Schwebehöhe darüber —
 *  EINE Definition für buildGlowData UND die Punktlichter (lights.ts K3).
 *  Bewusst GETRENNT: GLOW_VERT addiert iPos.y + iMeta.x selbst. */
export function fireflyGroundY(f: DetailInstance): number {
  return Math.max(0.02, heightNearest(f.x, f.y));
}
export function fireflyHover(f: DetailInstance): number {
  return 0.35 + 0.75 * hashR(f.x | 0, f.y | 0, 616);
}

/**
 * Deterministische Auswahl der ≤ max nächsten Glühwürmchen um (px, pz) —
 * K3 (m11-render3d-glow-punktlicht): die ≤ 4 echten Punktlichter im
 * Spielernahbereich. Rein berechenbar (kein Zufall, kein Frame-Zufall):
 * Distanz aufsteigend, Gleichstand per Index gebrochen. Schreibt in `out`
 * (vorallokiert) statt zu allokieren — 0 Allokationen im Frame-Pfad.
 * Rückgabe: Anzahl der geschriebenen Indizes (≤ max).
 */
export function selectFireflyLights(
  bases: ReadonlyArray<{ x: number; y: number }>,
  px: number,
  pz: number,
  max: number,
  radius: number,
  out: number[],
): number {
  const r2 = radius * radius;
  let n = 0;
  for (let i = 0; i < bases.length; i++) {
    const dx = bases[i].x - px;
    const dz = bases[i].y - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    // Einfügeposition: bei vollem out ersetzt der Kandidat den schlechtesten
    // Platz (max-1), sonst hängt er hinten an — out bleibt sortiert aufsteigend
    // nach (Distanz², Index) — Gleichstand per Index gebrochen (deterministisch).
    let pos: number;
    if (n < max) {
      pos = n;
    } else {
      const w = out[max - 1];
      const wdx = bases[w].x - px;
      const wdz = bases[w].y - pz;
      const wd2 = wdx * wdx + wdz * wdz;
      if (d2 > wd2 || (d2 === wd2 && i > w)) continue;
      pos = max - 1;
    }
    while (pos > 0) {
      const k = out[pos - 1];
      const kdx = bases[k].x - px;
      const kdz = bases[k].y - pz;
      const kd2 = kdx * kdx + kdz * kdz;
      if (kd2 > d2 || (kd2 === d2 && k > i)) {
        out[pos] = out[pos - 1];
        pos--;
      } else {
        break;
      }
    }
    out[pos] = i;
    if (n < max) n++;
  }
  return n;
}

const TINT_OFF: [number, number, number] = [0.75, 0.9, 0.32];
const TINT_ON: [number, number, number] = [0.95, 1.0, 0.5]; // gruengelb (D3)

/** AUS-Zustand wärmer tönen (R2: „matt-braun“): im Blink-Tief drückt die Tönung
 *  Richtung Glut (R voll, G/B runter), im AN-Zustand bleibt die abgenommene
 *  warme Tönung aus R1. Rein berechenbar, Spiegel der GLOW_FRAG-Mischung. */
export function fireflyTint(glow: number): [number, number, number] {
  const k = Math.min(1, Math.max(0, (glow - GLOW_FLOOR) / (1 - GLOW_FLOOR)));
  return [
    1.0,
    TINT_OFF[1] + (TINT_ON[1] - TINT_OFF[1]) * k,
    TINT_OFF[2] + (TINT_ON[2] - TINT_OFF[2]) * k,
  ];
}

/**
 * Glühwürmchen-Shader (ambient-life K3): additive Leuchtpunkte. Drift und
 * Blinken sind reine Funktionen aus uTime + Welt-Hash-Phase (iMeta.w) —
 * deterministisch pro Sim-Zeit, keine CPU-Arbeit im Frame. Exportiert für
 * Test-Pins (floor/Tönung im Source gepinnt).
 */
export const GLOW_VERT = /* glsl */ `
attribute vec4 iPos;  // x, Grundhöhe (Boden), z, Kantenlänge
attribute vec4 iMeta; // Schwebehöhe über Boden, Sprite, unbenutzt, Phase
uniform vec3 uCamRight;
uniform vec3 uCamPos;
uniform float uTime;
varying vec2 vUv;
varying float vGlow;
void main() {
  float ph = iMeta.w;
  float t = uTime;
  // Langsame Drift nahe Boden: überlagerte Lissajous-Kreise (r ≤ ~1.4 m)
  // + sanftes Auf/Ab (±0.25 m) um die Schwebehöhe.
  vec3 drift = vec3(
    sin(t * 0.31 + ph) * 0.9 + sin(t * 0.13 + ph * 2.1) * 0.5,
    sin(t * 0.23 + ph * 1.3) * 0.25,
    cos(t * 0.27 + ph * 0.7) * 0.9 + cos(t * 0.17 + ph) * 0.5
  );
  vec3 base = vec3(iPos.x, iPos.y + iMeta.x, iPos.z) + drift;
  vec3 p = base
    + uCamRight * position.x * iPos.w
    + vec3(0.0, uv.y * iPos.w, 0.0);
  // Sanftes Blinken (K2: Boden 0.45 — in jedem 1-s-Fenster sind alle 15 Punkte
  // als warme Punkte präsent): Puls 0..1, quadratisch geglättet.
  float pulse = 0.5 + 0.5 * sin(t * 0.9 + ph * 3.7);
  vGlow = ${GLOW_FLOOR.toFixed(3)} + ${(1 - GLOW_FLOOR).toFixed(3)} * pulse * pulse;
  vUv = vec2((iMeta.y + position.x + 0.5) / ${SPRITE_COUNT}.0, 1.0 - uv.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const GLOW_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vGlow;
uniform sampler2D uAtlas;
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  vec4 c = texture2D(uAtlas, vUv);
  if (c.a < 0.5) discard;
  // art-director R1: warme Paletten-Tönung (emberOrange-Richtung) — additive
  // Punkte lasen sonst neutralgrau-weiß auf dem dunklen Wasser.
  // K2 (R2-Restpunkt): der AUS-Zustand tönt wärmer (Richtung Glut), damit der
  // Blink-Tiefpunkt nicht matt-braun liest — Mischung via fireflyTint.
  // K2-Korrektur: die Puls-Intensität wirkt im sRGB-Raum (toLinear NUR auf die
  // Farbe) — toLinear(warm * vGlow) machte den Boden 0.45 perceptuell zu
  // 0.45^2.2 ≈ 0.17 (daher matt-braun). AN-Zustand (vGlow = 1) unverändert.
  float k = clamp((vGlow - ${GLOW_FLOOR.toFixed(3)}) / ${(1 - GLOW_FLOOR).toFixed(3)}, 0.0, 1.0);
  vec3 warm = c.rgb * mix(vec3(${TINT_OFF.map((v) => v.toFixed(2)).join(", ")}), vec3(${TINT_ON.map((v) => v.toFixed(2)).join(", ")}), k);
  gl_FragColor = vec4(toLinear(warm) * vGlow, 1.0); // additiv: Alpha ungenutzt
}
`;

/**
 * Irrlichter-Shader (m11-render3d-tuerkis-irrlichter K2): additive türkise
 * Leuchtpunkte — Aufbau wie GLOW_VERT/GLOW_FRAG, aber langsamere Drift, eigener
 * Puls und das Nacht-Tor vNight (1 − smoothstep(DAWN_START, ROUND, t), SSOT
 * daynight.ts): zur Dämmerung hin werden die Punkte ausgeblendet. Tönung über
 * WISP_TINT_OFF/ON (ZIELBILD-Familie Hue 165–200°).
 */
export const WISP_VERT = /* glsl */ `
attribute vec4 iPos;  // x, Grundhöhe (Boden/Wasserlinie), z, Kantenlänge
attribute vec4 iMeta; // Schwebehöhe über Grund, Sprite, Anker-Clamp k, Phase
uniform vec3 uCamRight;
uniform vec3 uCamPos;
uniform float uTime;
varying vec2 vUv;
varying float vGlow;
varying float vNight;
void main() {
  float ph = iMeta.w;
  float t = uTime;
  // Langsame Drift nahe Grund: überlagerte Lissajous-Kreise (r ≤ ~0.7 m)
  // + sanftes Auf/Ab (±0.10 m — K3 Bodenbindung, Spiegel wispDrift) um die
  // Schwebehöhe.
  // wisp-drift-clamp K2: in Anker-Nähe dämpft iMeta.z (= wispAnchorClampK,
  // JS-Spiegel) die Amplitude auf ≤ 0.3 m Rest-Auslenkung — der Wisp bleibt
  // am Ruinen-Anker lesbar (Kontaktbogen); fern davon k = 1 (unverändert).
  vec3 drift = vec3(
    sin(t * 0.19 + ph) * 0.45 + sin(t * 0.07 + ph * 1.7) * 0.25,
    sin(t * 0.13 + ph * 1.1) * 0.10,
    cos(t * 0.17 + ph * 0.9) * 0.45 + cos(t * 0.11 + ph) * 0.25
  ) * iMeta.z;
  vec3 base = vec3(iPos.x, iPos.y + iMeta.x, iPos.z) + drift;
  vec3 p = base
    + uCamRight * position.x * iPos.w
    + vec3(0.0, uv.y * iPos.w, 0.0);
  // Sanftes Atmen: Puls 0..1, quadratisch geglättet (Muster GLOW_VERT).
  float pulse = 0.5 + 0.5 * sin(t * 0.5 + ph * 2.9);
  vGlow = ${WISP_FLOOR.toFixed(3)} + ${(1 - WISP_FLOOR).toFixed(3)} * pulse * pulse;
  // Nacht-Tor (K2): nur im Dunkeln sichtbar — zur Dämmerung hin aus.
  vNight = 1.0 - smoothstep(${DAWN_START_SECONDS.toFixed(1)}, ${ROUND_SECONDS.toFixed(1)}, t);
  // wisp-form K2: dediziertes Irrlicht-Sprite (eigenes DataTexture, EIN Sprite
  // über die volle Textur) — UV direkt auf 0..1, kein Atlas-Index mehr.
  vUv = vec2(position.x + 0.5, 1.0 - uv.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const WISP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vGlow;
varying float vNight;
uniform sampler2D uAtlas;
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  vec4 c = texture2D(uAtlas, vUv);
  // K3: KEIN 0.5-Alpha-Cutoff (der schluckt beim Glow-Sprite den ganzen Halo —
  // Kern ist nur d<0.25): die Sprite-Alpha moduliert additiv (weicher Halo,
  // ZIELBILD-Anmutung „Leuchten“). Rest-Cutoff killt nur leere Ecken.
  if (c.a < 0.02) discard;
  // türkise Tönung (ZIELBILD-Familie Hue 165–200°, K1-Pin) — Mischung wie
  // GLOW_FRAG via wispTint; Toon-Abstufung (floor(k*2+0.5)/2, Spiegel
  // wispToonK) — stufenweises Aufflamm statt weichem Streulicht.
  // K3-Korrektur (Muster GLOW_FRAG K2-Korrektur): Puls- UND Nacht-Intensität
  // wirken im sRGB-Raum (toLinear NUR auf das Produkt) — toLinear(teal) * vGlow
  // machte den Boden 0.3 perceptuell zu 0.3^2.2 ≈ 0.07 (daher Streusel-Dimmen).
  // K3-Befund (blobpick-Messung): die Multiplikation mit dem warm-gelblichen
  // Glow-Sprite-RGB (lanternWhite/glow/lantern, R≈B) verschob das Produkt auf
  // Hue 156–166 (GRÜN statt türkis). Der Sprite liefert jetzt nur die FORM
  // (Alpha/Halo), die Farbe ist flach türkis — wispTint liegt bei Hue 171–173,
  // mitten in der gepinnten Familie 165–200°.
  float k = clamp((vGlow - ${WISP_FLOOR.toFixed(3)}) / ${(1 - WISP_FLOOR).toFixed(3)}, 0.0, 1.0);
  // Toon-Quantisierung via floor(+0.5) — round() ist erst GLSL ES 3.00
  // (ShaderMaterial kompiliert ES 1.00; reviewer-Fund #19750, Android-Ziel).
  k = floor(k * ${(WISP_TOON_STEPS - 1).toFixed(1)} + 0.5) / ${(WISP_TOON_STEPS - 1).toFixed(1)};
  // tuerkis-dichte K3: Kern flächig hell türkis (WISP_CORE_ALPHA) — AN-Stufe
  // (kein Gradient) und KEINE Puls-Dimnung im Kern. Dither NUR an der
  // Übergangskante Kern→Halo (WISP_BAND_ALPHA ≤ c.a < WISP_CORE_ALPHA):
  // Hash-Stipple (Spiegel wispDither) ersetzt dort den weichen Alpha-Gradienten
  // — gestuft statt gegrinst, eine Pixelgröße (nearest, keine Mixel). Der
  // äußere Halo bleibt additiv weich (Anmutung „Leuchten“).
  float core = step(${WISP_CORE_ALPHA.toFixed(2)}, c.a);
  float band = step(${WISP_BAND_ALPHA.toFixed(2)}, c.a) - core;
  float dith = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float edge = max(core, max(1.0 - band, step(dith, c.a)));
  k = max(k, core);
  vec3 teal = mix(vec3(${WISP_TINT_OFF.map((v) => v.toFixed(2)).join(", ")}), vec3(${WISP_TINT_ON.map((v) => v.toFixed(2)).join(", ")}), k) * sqrt(c.a) * edge * mix(vGlow, 1.0, core);
  gl_FragColor = vec4(toLinear(teal * vNight), 1.0); // additiv: Alpha steckt in teal
}
`;

/**
 * Dediziertes Irrlicht-Sprite (Lane m11-render3d-wisp-form-details K2): ersetzt
 * das geteilte GLOW-Sprite NUR im WISP-Pfad. Warum: das GLOW-Sprite endet mit
 * Alpha 60/255 AM Quad-Rand (additive Blending → sichtbare quadratische Kante,
 * art-director-Befund „quad-artige Irrlicht-Kerne“) und hat seine breite
 * a=140-Stufe IM Dither-Band. Das WISP-Sprite ist ein runder Kern mit Alpha-
 * Profil, das VOR der Zellkante auf 0 fällt (rim-clean). RGB bleibt 0 —
 * WISP_FRAG liest nur die Sprite-Alpha (Farbe ist flach wispTint).
 *
 * Profil (K3): Kern r ≤ 18 Texel flächig (a 255, step 0.75 im Shader), Dither-
 * Band als SCHMALER Übergangsring r ≤ 21 (a 165 ∈ [0.5; 0.75) — an Mess-Distanz
 * ~1–2 Bildpixel, statt der breiten a=140-Stufe des GLOW-Sprites, die das
 * gesamte Kern-Umfeld verrauscht hat), Halo a 110 (< 0.5 — additiv weich, kein
 * Dither), auslaufende Stufe a 40, Alpha 0 ab r 56 von 64 (Halbkantenlänge) —
 * Quad-Rand immer sauber. Stufen-Dither-Semantik der tuerkis-dichte-Lane
 * erhalten: Dither NUR im Band, Shader-Zeilen unverändert.
 */
export const WISP_TEX_SIZE = 128;
export const WISP_CORE_R = 18; // Kern-Radius (Texel) — flächig hell (step 0.75)
export const WISP_BAND_R = 21; // Dither-Band-Außenkante: 3 Texel ≈ 1–2 px an Mess-Distanz
export const WISP_HALO_R = 56; // Sprite endet VOR der Zellkante (rim-clean)

/** Diese Lane (K2, kernlose Blasen): die WISP-Textur nutzt die Mip-Kette mit
 *  DEEPEM Alpha-Max (Stufen 1–6 statt Atlas-Default 1–2). Messbefund (Probe
 *  before3, statisches Mip-Profil): mit Atlas-Default fällt die zentrale
 *  Kern-Alpha ab Level 5 auf 162 (< 0.75·255 = 191) — Sprites ≲ 4 Bildpx
 *  verlieren den Kern („kernlose Blasen") und der Dither-Ring blendt größen-
 *  abhängig aus. Mit Alpha-Max bis Level 6 bleibt das Kern-/Band-Profil bis
 *  zu ~2-Bildpx-Sprites erhalten (Level 7 = 1 Texel ist der Endpunkt). Der
 *  geteilte Atlas behält den Default (Bitgleichheit dort gepinnt). */
export const WISP_MIP_ACCENT_LEVELS = 6;

/** Alpha-Profil des WISP-Sprites (rein berechenbar — Test-Pin Kernform/Band). */
export function wispSpriteAlpha(r: number): number {
  if (r <= WISP_CORE_R) return 255;
  if (r <= WISP_BAND_R) return 165;
  if (r <= WISP_HALO_R - 6) return 110;
  if (r <= WISP_HALO_R) return 40;
  return 0;
}

/** Baut das WISP-Sprite (128×128, nur Alpha-kanal belegt). */
export function makeWispSprite(): { data: Uint8Array; width: number; height: number } {
  const n = WISP_TEX_SIZE;
  const data = new Uint8Array(n * n * 4);
  const c = (n - 1) / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - c, y - c);
      data[(y * n + x) * 4 + 3] = wispSpriteAlpha(r);
    }
  }
  return { data, width: n, height: n };
}

/** Ebenes Einheits-Quad (x −0.5..0.5, y 0..1) als InstancedBufferGeometry. */
function buildDetailMesh(data: Float32Array, upright: boolean, atlasTex: THREE.Texture, mood: MoodUniforms): THREE.Mesh {
  const instCount = data.length / 8;
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  base.translate(0, 0.5, 0);
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  geo.setAttribute("uv", base.getAttribute("uv"));
  const posArr = new Float32Array(instCount * 4);
  const metaArr = new Float32Array(instCount * 4);
  for (let i = 0; i < instCount; i++) {
    posArr[i * 4] = data[i * 8];
    posArr[i * 4 + 1] = data[i * 8 + 1];
    posArr[i * 4 + 2] = data[i * 8 + 2];
    posArr[i * 4 + 3] = data[i * 8 + 3];
    metaArr[i * 4] = data[i * 8 + 4];
    metaArr[i * 4 + 1] = data[i * 8 + 5];
    metaArr[i * 4 + 2] = data[i * 8 + 6];
    metaArr[i * 4 + 3] = data[i * 8 + 7];
  }
  geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(posArr, 4));
  geo.setAttribute("iMeta", new THREE.InstancedBufferAttribute(metaArr, 4));
  geo.instanceCount = instCount;
  base.dispose();

  const mat = new THREE.ShaderMaterial({
    vertexShader: DETAIL_VERT,
    fragmentShader: DETAIL_FRAG,
    uniforms: {
      uAtlas: { value: atlasTex },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamPos: mood.uCamPos,
      uFog: mood.uFog,
      uMist: mood.uMist,
      uTime: mood.uTime,
      // K1: uLightDir = geteiltes Welt-Uniform (lights.ts setzt MOON_DIR);
      // uLampPos wird in DetailLayer.update aus der gepatchten Laternen-
      // Position gespiegelt (Fallback Kamera = Spieler-Anker).
      uLightDir: mood.uLightDir,
      uLampPos: { value: new THREE.Vector3() },
      uFlat: { value: upright ? 0 : 1 },
    },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** Additive Glühwürmchen-/Irrlichter-Ebene (ambient-life K3 / tuerkis K2):
 *  eigene Mesh-Ebene, Blend additiv — vert/frag parametrisch (Irrlichter nutzen
 *  WISP_VERT/WISP_FRAG mit Nacht-Tor + türkiser Tönung). */
function buildGlowMesh(
  data: Float32Array,
  atlasTex: THREE.Texture,
  mood: MoodUniforms,
  vert = GLOW_VERT,
  frag = GLOW_FRAG,
): THREE.Mesh {
  const instCount = data.length / 8;
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  base.translate(0, 0.5, 0);
  geo.index = base.index;
  geo.setAttribute("position", base.getAttribute("position"));
  geo.setAttribute("uv", base.getAttribute("uv"));
  const posArr = new Float32Array(instCount * 4);
  const metaArr = new Float32Array(instCount * 4);
  for (let i = 0; i < instCount; i++) {
    posArr[i * 4] = data[i * 8];
    posArr[i * 4 + 1] = data[i * 8 + 1];
    posArr[i * 4 + 2] = data[i * 8 + 2];
    posArr[i * 4 + 3] = data[i * 8 + 3];
    metaArr[i * 4] = data[i * 8 + 4];
    metaArr[i * 4 + 1] = data[i * 8 + 5];
    metaArr[i * 4 + 2] = data[i * 8 + 6];
    metaArr[i * 4 + 3] = data[i * 8 + 7];
  }
  geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(posArr, 4));
  geo.setAttribute("iMeta", new THREE.InstancedBufferAttribute(metaArr, 4));
  geo.instanceCount = instCount;
  base.dispose();

  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uAtlas: { value: atlasTex },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamPos: mood.uCamPos,
      uTime: mood.uTime,
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false, // Leuchtpunkte: kein Tiefen-Schreiben (additiv)
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** Eine Stufe der manuellen Mip-Kette (DataTexture.mipmaps: [0] = Basis). */
interface MipLevel { data: Uint8Array; width: number; height: number; }

/** Glühwürmchen-Instanzdaten (Stride 8): x, Bodenhöhe, z, Kante, Schwebehöhe, Sprite, 0, Phase. */
function buildGlowData(list: DetailInstance[]): Float32Array {
  const data = new Float32Array(list.length * 8);
  let p = 0;
  for (const d of list) {
    data[p++] = d.x;
    // Über Wasser (R1) an der Wasserlinie ansetzen, nicht im Seegrund.
    data[p++] = fireflyGroundY(d);
    data[p++] = d.y;
    data[p++] = 0.6 * d.scale; // v3 D3: lesbare gruengelbe Punkte (4-6 px)
    // Spieldistanz 8–14 m; 1.0·scale waren ~68-px-Blobs — zu groß)
    data[p++] = fireflyHover(d);
    data[p++] = d.sprite;
    data[p++] = 0;
    data[p++] = detailSwayPhase(d.x, d.y); // Phase aus dem Welt-Hash (wie Wind)
  }
  return data;
}

/** Irrlichter-Instanzdaten (Stride 8, Muster buildGlowData): x, Grundhöhe, z,
 *  Kante, Schwebehöhe, Sprite, Clamp-k, Phase. Kante kleiner als Glühwürmchen
 *  (Punktanmutung — Feinschliff Größe/Toon folgt in K3).
 *  wisp-drift-clamp K2: Slot 6 (iMeta.z, vorher unbenutzt) trägt den Clamp-k
 *  = wispAnchorClampK(Ankerabstand); WISP_VERT multipliziert die Drift damit.
 *  Die BASIS bleibt bitgleich wie vor der Lane (kein Pull — s. Konstanten-
 *  Kommentar "Prop-Verdeckung"). Exportiert für die Probe-/Test-Spiegel
 *  (rendernahe Position = Basis + k·wispDrift(t)). */
export function buildWispData(list: DetailInstance[]): Float32Array {
  const data = new Float32Array(list.length * 8);
  const anchors = wispRuinAnchors();
  let p = 0;
  for (const d of list) {
    let bestD2 = Infinity;
    for (const an of anchors) {
      const dd = (d.x - an.x) ** 2 + (d.y - an.y) ** 2;
      if (dd < bestD2) bestD2 = dd;
    }
    data[p++] = d.x;
    data[p++] = Math.max(0.02, heightNearest(d.x, d.y)); // über Wasser: Wasserlinie
    data[p++] = d.y;
    data[p++] = 1.0 * d.scale; // tuerkis-dichte K2: Kante 0.8 → 1.0·scale —
    // Kern (~0.18 m) + Halo lesen sich an Mess-Distanz als 2–3-px-Kern plus
    // weicher Halo; Sprite bleibt nearest (magFilter Nearest, eine Pixel-
    // größe, keine Mixel — Atlas-Regel unberührt)
    data[p++] = wispHover(d);
    data[p++] = d.sprite;
    data[p++] = wispAnchorClampK(Math.sqrt(bestD2)); // wisp-drift-clamp K2:
    // iMeta.z = Clamp-k (JS-Spiegel) — 1.0 fern des Ankers (bitgleich),
    // 0.2 in Anker-Nähe (Drift-Rest-Auslenkung ≤ 0.14 m)
    data[p++] = detailSwayPhase(d.x, d.y); // Phase aus dem Welt-Hash (wie Wind)
  }
  return data;
}

/**
 * Alpha-gewichtete Mip-Kette für den Detail-Atlas (art-director-Abnahme K5,
 * FAIL-Behebung: Auto-Mips bluten RGB-Schwarz der Alpha-0-Texel in die
 * Sprites → matschige Dunkel-Blobs an Spieldistanz; Alpha verdünnt sich →
 * Fragment-Wust vor dem `c.a < 0.5`-Cutoff).
 *
 * Regel je 2×2-Block: RGB = mit Alpha gewichtete Mittelung (Hue der Halme/
 * Blüten bleibt erhalten, kein Schwarz-Blut). Alpha: Stufen 1–2 = Maximum
 * (1-px-Halme überleben die Verkleinerung — harter `c.a < 0.5`-Cutoff würde
 * sie sonst auslöschen; art-director-FAIL „matschige Blobs an Spieldistanz“),
 * tiefere Stufen = Mittelung (Details blenden mit Distanz aus — fern bleibt
 * ruhig, K1 wird nicht rückgebaut).
 */
export function buildAtlasMipChain(
  base: { data: Uint8Array; width: number; height: number },
  accentLevels = 2,
): MipLevel[] {
  const chain: MipLevel[] = [{ data: base.data, width: base.width, height: base.height }];
  let { width: w, height: h } = base;
  let src = base.data;
  let level = 0;
  while (w > 1 || h > 1) {
    const accentKeep = level < accentLevels; // Stufen 1–2 (Atlas-Default): Alpha max statt Mittelung
    level++;
    const nw = Math.max(1, w >> 1);
    const nh = Math.max(1, h >> 1);
    const out = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let r = 0, g = 0, b = 0, a = 0, aMax = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(x * 2 + dx, w - 1);
            const sy = Math.min(y * 2 + dy, h - 1);
            const o = (sy * w + sx) * 4;
            const aw = src[o + 3];
            r += src[o] * aw;
            g += src[o + 1] * aw;
            b += src[o + 2] * aw;
            a += aw;
            if (aw > aMax) aMax = aw;
          }
        }
        const o2 = (y * nw + x) * 4;
        if (a > 0) {
          out[o2] = Math.round(r / a);
          out[o2 + 1] = Math.round(g / a);
          out[o2 + 2] = Math.round(b / a);
        }
        out[o2 + 3] = Math.round(accentKeep ? aMax : a / 4);
      }
    }
    chain.push({ data: out, width: nw, height: nh });
    w = nw;
    h = nh;
    src = out;
  }
  return chain;
}

export class DetailLayer {
  readonly group = new THREE.Group();
  readonly mood: MoodUniforms;
  readonly count: number;
  /** Instanzen je Detail-Art (Probe-Zähler, ambient-life K1 — rein beobachtend). */
  readonly countsByKind: Record<string, number>;
  /** Irrlicht-Instanzen (ruinen-anker K3: Anker->Cluster-Mapping der Probe —
   *  rein beobachtend, kein Renderpfad). */
  readonly wisps: DetailInstance[];
  /** Anker der sichtbaren Ruinen (ruinen-anker K3 — rein beobachtend). */
  readonly ruinAnchors: RuinAnchor[];

  constructor(opts: { decals?: boolean } = {}) {
    this.mood = makeMoodUniforms();
    const atlas = makeSpriteAtlas();
    const atlasTex = new THREE.DataTexture(
      atlas.data, atlas.width, atlas.height, THREE.RGBAFormat, THREE.UnsignedByteType,
    );
    atlasTex.magFilter = THREE.LinearFilter;
    atlasTex.minFilter = THREE.LinearMipmapLinearFilter; // trilineare Verkleinerung: kein Minification-Rauschen in fern
    atlasTex.mipmaps = buildAtlasMipChain(atlas); // manuell: alpha-gewichtet (art-director K5), mipmaps[0] = Basis
    atlasTex.generateMipmaps = false;
    atlasTex.wrapS = THREE.ClampToEdgeWrapping;
    atlasTex.wrapT = THREE.ClampToEdgeWrapping;
    atlasTex.needsUpdate = true;

    const details: DetailInstance[] = detailInventory();
    this.count = details.length;
    const countsByKind: Record<string, number> = {};
    for (const d of details) {
      const kind = KIND_BY_SPRITE[d.sprite] ?? `sprite${d.sprite}`;
      countsByKind[kind] = (countsByKind[kind] ?? 0) + 1;
    }
    const fireflies = makeFireflies();
    countsByKind["glow"] = fireflies.length; // K3: aktive Glühwürmchen (8–15)
    const wisps = makeWisps(); // tuerkis K2: Irrlichter (30–60)
    this.wisps = wisps;
    this.ruinAnchors = wispRuinAnchors();
    countsByKind["wisp"] = wisps.length;
    this.countsByKind = countsByKind;
    // Beleg-Hook (Muster __lf3dHero/__lf3dBillboards): Probe greift über die
    // echte App-Seite auf Zähler/Instanzdaten zu, ohne main.ts anzufassen.
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__lf3dDetails = this;
    }

    const flat = buildDetailData(details, false);
    const upright = buildDetailData(details, true);
    // v3 A3: alte Pixel-Decal-Sprites (orange Splitter, Risse, Blaetter) sind
    // durch die PBR-Bodendetails + 3D-Grasbuesche ersetzt; main.ts schaltet
    // sie ab, Tests/Probe behalten den vollen Layer.
    if (opts.decals !== false) {
      if (flat.length > 0) this.group.add(buildDetailMesh(flat, false, atlasTex, this.mood));
      if (upright.length > 0) this.group.add(buildDetailMesh(upright, true, atlasTex, this.mood));
    } else {
      // K387: im Spiel nur die dunklen Pilzgruppen (detail_mushlight) zeigen;
      // die hellen Irrlicht-Scheiben entfallen (keine Ringe/Scheiben mehr).
      const mush = buildDetailData(details.filter((d) => d.recipeId === "detail_mushlight"), true);
      if (mush.length > 0) this.group.add(buildDetailMesh(mush, true, atlasTex, this.mood));
    }
    if (fireflies.length > 0) this.group.add(buildGlowMesh(buildGlowData(fireflies), atlasTex, this.mood));
    if (wisps.length > 0 && opts.decals !== false) {
      // wisp-form K2: dediziertes rundes WISP-Sprite statt geteiltem GLOW-Sprite
      // (alpha-gewichtete Kette, nearest). Diese Lane K2: DEEPEM Alpha-Max
      // (WISP_MIP_ACCENT_LEVELS) — Kern/Dither-Ring distanzstabil, kein
      // größenabhängiges Ausblenden mehr (Befund in der Konstante dokumentiert).
      const wispSprite = makeWispSprite();
      const wispTex = new THREE.DataTexture(
        wispSprite.data, wispSprite.width, wispSprite.height, THREE.RGBAFormat, THREE.UnsignedByteType,
      );
      wispTex.magFilter = THREE.LinearFilter;
      wispTex.minFilter = THREE.LinearMipmapLinearFilter;
      wispTex.mipmaps = buildAtlasMipChain(wispSprite, WISP_MIP_ACCENT_LEVELS);
      wispTex.generateMipmaps = false;
      wispTex.wrapS = THREE.ClampToEdgeWrapping;
      wispTex.wrapT = THREE.ClampToEdgeWrapping;
      wispTex.needsUpdate = true;
      this.group.add(buildGlowMesh(buildWispData(wisps), wispTex, this.mood, WISP_VERT, WISP_FRAG));
    }
  }

  update(camPos: THREE.Vector3, camRight: THREE.Vector3, time: number): void {
    this.mood.uCamPos.value.copy(camPos);
    this.mood.uTime.value = time;
    for (const child of this.group.children) {
      const mat = (child as THREE.Mesh).material as THREE.ShaderMaterial;
      (mat.uniforms.uCamRight.value as THREE.Vector3).copy(camRight);
      // K1: Laternen-Position fuer die Mond-Maske. applyLanternReaction haengt
      // uLanternPos an dieses Material (erst nach dem ersten lights.update) —
      // vorhandene Referenz spiegeln, sonst Kamera (= Spieler-Anker) als Naeherung.
      const lamp = mat.uniforms.uLampPos?.value as THREE.Vector3 | undefined;
      if (lamp) {
        const src = mat.uniforms.uLanternPos?.value as THREE.Vector3 | undefined;
        lamp.copy(src ?? camPos);
      }
    }
  }
}

/**
 * Instanzierte Billboard-Gegner für den HD-2D-Spike (K3, Leitfaden §6.3).
 *
 * - Instanz-Puffer/InstancedMesh in ENEMY_SOA_CAPACITY (1024, Fix K2):
 *   mesh.count wird pro Frame aus der Quelle gesetzt (`billboardInstanceCount`)
 *   — Quellen mit wachsender Gegnerzahl (?sim=bind) werden vollständig
 *   gerendert, keine toten/geparkten Instanzen im Draw.
 * - Alle sichtbaren Gegner in EINEM InstancedMesh (1 Draw Call), Alpha-Test
 *   statt Blending, Tiefe schreibend → Gegner verdecken sich korrekt.
 * - Aufrecht, Füße exakt auf Geländehöhe; Billboard dreht nur um die Hochachse
 *   (Spike: Kamera rotiert nie → statische 180°-Drehung reicht).
 * - 8 Richtungen vorbereitet (Instanz-Attribut aFacing, horizontal gespiegelt);
 *   echte 8-Direction-Sheets kommen aus der Asset-Schmiede.
 * - Kein Shadow-Map-Schatten für Billboards: weiche Kontakt-Ellipse (§6.3).
 * - Beleuchtung im Shader: Toon 3 Stufen aus Mond-Basis + Laterne-Distanz.
 */
import * as THREE from "three";
import { SimView } from "./mockSim";
import { heightNearest } from "./worldfield";
import { ENEMY_SOA_CAPACITY } from "../sim/state";
import { ENEMY_LIST } from "../data";
// K2 (diese Lane): Pool-SSOT lights.ts nur GELESEN (Konstanten importiert, keine
// Kopie) — lights.ts importiert billboards.ts nicht (zyklenfrei geprüft).
import {
  PILZ_LIGHT_COUNT,
  PILZ_LIGHT_RADIUS,
  WISP_LIGHT_ADD,
  WISP_LIGHT_COUNT,
  WISP_LIGHT_GAIN,
  WISP_LIGHT_RADIUS,
  WISP_LIGHT_TINT,
} from "./lights";
import {
  ATLAS_COLS,
  ATLAS_DIRS,
  ATLAS_ROWS,
  AtlasClassInput,
  atlasCellOrigin,
  BillboardAtlas,
  buildBillboardAtlas,
  CELL,
  EnemyBakeRecipe,
  makeEnemyAtlas,
  makeShadowTexture,
} from "./sprites";

/**
 * Sim-Typ → Klasse: Index = defIndex = ENEMY_LIST-Order (die echte Sim
 * spiegelt `defIndex = ENEMY_LIST.indexOf(def)` in soa.type — simSource.ts;
 * Mock-Sim nutzt die Typen 0..2 = bog_rat/wisp/mudling). null → Mock-Fallback.
 *
 * Gebundene Klassen (diese Lane, K2+K3): ALLE 30 von ENEMY_LIST —
 * 22 Sheets + 8 Proc-Rezepte (Lane m11-render3d-gegner-klassen-bind-rest).
 * - Humanoid-Sheets (Schmiede-8×8-Kontaktbögen → 512²-Blöcke): die 16
 *   Humanoid-Klassen.
 * - Forge-Sheets (384², 4×4 à 96 px, `-prop`-Rezepte als Höhen-SSOT): bat,
 *   bog_rat, crow, reaper_bat, spider, wisp — standen vor dieser Lane im
 *   Proc-Bake (`RECIPE_CLASS_IDS`), obwohl die Sheets fertig abgenommen waren.
 *   Nur `wisp` ist `hover: true` (Flamme ohne Beine); bat/crow/reaper_bat sind
 *   stehende Chibi-Figuren (Rezept-move "walk") und Bodenklassen.
 * - Proc-Anim-Rezepte (Runtime-Bake): die 8 verbleibenden `-prop`-Rezepte
 *   (wolf, slime, toad, centipede, mudling = quadrupede/Blobs; horror =
 *   schweber; bomber, treant = sonderformen). Anim-Kinds procWalkQuadruped/
 *   procFlyFlap/procSquashStretch (Alt-Spec) + procHover/procWalkStubby/
 *   procSwayStep (Group-Spec) — Semantik 1:1 aus den validierten
 *   m11-proc-anim-Probes.
 * Fehlschlagender Einzel-Sheet → Mock-Fallback (Vertrag: kein Crash).
 */
/** Sim-Typ → Klasse (Export für K4-Test: deterministische Zuordnung SSOT). */
export const SHEET_CLASSES: { classId: string; heightM: number; hover?: true }[] = [
  // K2: Familien-Vertreter
  { classId: "ghoul", heightM: 1.1 },
  { classId: "cultist", heightM: 1.1 },
  { classId: "knight", heightM: 1.25 },
  { classId: "imp", heightM: 0.85 },
  // K3: restliche Humanoid-16-Klassen (gleicher Ableitungspfad)
  { classId: "skeleton", heightM: 1.1 },
  { classId: "bogzombie", heightM: 1.05 },
  { classId: "witchling", heightM: 0.9 },
  { classId: "scarecrow", heightM: 1.3 },
  { classId: "banshee", heightM: 1.2 },
  { classId: "golem", heightM: 1.6 },
  { classId: "harpy", heightM: 1.1 },
  { classId: "lich", heightM: 1.4 },
  { classId: "wraith", heightM: 1.2 },
  { classId: "gargoyle", heightM: 1.3 },
  { classId: "abom", heightM: 1.5 },
  { classId: "voidcaller", heightM: 1.35 },
  // Forge-Sheets, Lane klassen-bind-rest: fertige, AD-abgenommene 384²-Sheets
  // (heightM = Rezept-heightM der -prop.json, SSOT bleibt HEIGHT_BY_CLASS).
  { classId: "bat", heightM: 1.0 },
  { classId: "bog_rat", heightM: 0.72 },
  { classId: "crow", heightM: 0.85 },
  { classId: "reaper_bat", heightM: 1.15 },
  { classId: "spider", heightM: 0.59 },
  { classId: "wisp", heightM: 0.95, hover: true }, // Flamme ohne Beine (Rezept move "hover")
  // Enforced Forge-Sheets Runde 3 (Lane m11-assets-enforced-sheets-import-ad):
  // 96-px-Zellen, Palette-Re-Snap, harte Alpha; heightM = -prop-Rezept (SSOT).
  { classId: "horror", heightM: 1.35, hover: true }, // schweber, move "hover"
  { classId: "toad", heightM: 0.74 },
  { classId: "wolf", heightM: 0.72 },
  { classId: "mudling", heightM: 0.94 },
];
export const RECIPE_CLASS_IDS = [
  "slime", "centipede", // quadrupede + Blobs
  "bomber", "treant", // sonderformen
];

/** Typ → Klasse (Index = defIndex): Export für K4-Test (Zuordnungs-SSOT). */
export const TYPE_CLASS_IDS: (string | null)[] = ENEMY_LIST.map((e) =>
  SHEET_CLASSES.some((s) => s.classId === e.id) || RECIPE_CLASS_IDS.includes(e.id)
    ? e.id
    : null,
);

/** Weltgröße der Mock-Billboards (Meter, Fallback wenn kein echter Atlas). */
const MOCK_TYPE_HEIGHT = [0.75, 1.1, 1.7]; // Ratte / Irrlicht / Moorleiche
const TYPE_ASPECT = 1.0; // Sprite-Zelle quadratisch

/**
 * Instanz-Kapazität der Billboard-Puffer (Fix K2, Reviewer-FAIL K1 aus
 * m11-render3d-sim-bind): Puffer/InstancedMesh werden NICHT mehr auf
 * `sim.count` zum Konstruktionszeitpunkt eingefroren, sondern in der vollen
 * SoA-Kapazität gebaut — Quellen mit wachsender Gegnerzahl (?sim=bind) können
 * dann pro Frame `mesh.count` hochsetzen.
 */
export const BILLBOARD_INSTANCE_CAPACITY = ENEMY_SOA_CAPACITY;

/**
 * Rein: Instanz-Zahl für den aktuellen Frame (Test K2). `enemyCount()` (lebende
 * Slots) gewinnt über `sim.count`; ohne enemyCount zählt `sim.count` (Mock-
 * Vertrag: count = lebende Gegner). Geclippt auf die Puffer-Kapazität.
 *
 * Voraussetzung an die Quelle: enemyCount() zählt KOMPAKTE lebende Slots
 * 0..n-1 (Schatten/Lücken werden sonst nicht gerendert — Hinweis an
 * sim-bind in der Lane-Doku K5).
 */
export function billboardInstanceCount(
  sim: { count: number; enemyCount?: () => number },
  capacity: number = BILLBOARD_INSTANCE_CAPACITY,
): number {
  return Math.min(sim.enemyCount?.() ?? sim.count, capacity);
}

/**
 * Gepinnte Billboard-Instanz für Mess-Probes (Lane m11-render3d-nachtsilhouette-
 * dof-rand, K1): deterministische Gegner-Platzierung am Bildrand. Alle Felder
 * gepinnt (auch frame/facing) → 2 Probe-Läufe sind bitgleich; type = Atlas-
 * Typ-Id (Probe wählt einen gebundenen echten Typ aus der SimView).
 */
export interface BillboardInstanceOverride {
  x: number;
  z: number;
  type: number;
  facing: number;
  frame: number;
  /** Optionale Höhe in Metern (default: Atlas/Klasse wie im Sim-Pfad). */
  h?: number;
  /** v3-Figur (Debug/Kontaktbogen): Trefferblitz 0..1, Tod 0..1. */
  hit?: number;
  death?: number;
}

// ───────────────────────────────────────────────────────────────────────────
// Muss 4 der Folgeabnahme (docs/lanes/m11-scene-folgeabnahme.md K2, art-
// director R2: „In Übersicht/Ufer sind trotz 1024 Billboard-Instanzen < 10
// Gegner erkennbar“): minimale Screen-Größe an die Kameradistanz koppeln.
// Basis ist die minsize-Logik der Lane m11-render3d-bone-minsize
// (BONE_MINSCREEN_FACTOR, src/render3d/details.ts) — hier als DISTANZ-
// gekoppelter Faktor erweitert, nicht neu gebaut: ein Billboard, das an der
// aktuellen Kamera kleiner als BILLBOARD_MIN_SCREEN_PX projizieren würde,
// wird um den Faktor minPx/projPx aufgeskaliert (nur Vergrößern — das
// Nahband bleibt exakt unverändert, Faktor 1).
// ───────────────────────────────────────────────────────────────────────────

/**
 * Minimale projizierte Billboard-Höhe in Low-Res-Buffer-Pixeln (Muss 4:
 * „Gegner auch in Weit-Shots ≥ ~2–3 px“). Absolut in Buffer-Pixeln — bei
 * kleinerem Buffer ist der Floor relativ großzügiger, nie kleiner als 3 px.
 */
export const BILLBOARD_MIN_SCREEN_PX = 3;

/**
 * Obergrenze des Aufskalierungs-Faktors: verhindert, dass sehr weit entfernte
 * Zwerg-Klassen (z. B. bog_rat 0.72 m) zu Riesen-Billboards entarten. 4×
 * means 0.72 m → max 2.88 m Weltgröße — im Weit-Shot lesbar, im Nahband nie
 * aktiv (dort ist der Faktor 1).
 */
export const BILLBOARD_MINSCREEN_MAX_FACTOR = 4;

// ───────────────────────────────────────────────────────────────────────────
// Billboard-Licht (Lane m11-render3d-billboard-licht-zielbild, K2):
// Billboards nehmen dieselben Lichter an wie Boden/Requisiten —
//   Laternen-Bodenkreis (boden-licht-Lane, worldfield.ts nur GELESEN):
//   R = 2.45 m quadratischer Ease-out × Gain 1.75; Mond kühl über Wrap-Licht
//   (Muster bosses.ts — nur gelesen); Alpha-Bevel-Normale statt fehlender
//   Normal-Map (keine /v2/enemies/<id>/atlas_normal.png — Befund K2);
//   kühles Rand-Rim nur AUSSERHALB des Laternenkreises (Nicht-Elites;
//   Elite-Rim bleibt eliteRim.ts — unangetastet).
// ───────────────────────────────────────────────────────────────────────────

/** Laternen-Bodenkreis-Radius in Metern (Pin: gleiches Terrain-Reaktions-Mass). */
export const BILLBOARD_LANTERN_RADIUS = 2.45;
/** Laternen-Gain am Kreis-Zentrum (quadratischer Ease-out, wie Boden-Pool). */
export const BILLBOARD_LANTERN_GAIN = 1.75;
/** Rim-Übergangsbreite am Kreisrand (Meter) — sanft, kein Hartes Ein/Aus. */
export const BILLBOARD_RIM_EDGE_M = 0.6;
/** Rim-Stärke (linearer Zusatz an der Silhouetten-Kante) — dezent. */
export const BILLBOARD_RIM_STRENGTH = 0.12;
/** Kühle Rim-Farbe (paleMist-Mond, PAL 9 — nur gelesen aus lights.ts). */
export const BILLBOARD_RIM_COLOR: Readonly<[number, number, number]> = [0.55, 0.68, 1.0];

// ── Gerichteter Saum (Lane m11-render3d-helligkeit-h5-rim-gerichtet, K1/K2) ──
// AD-Runde 2 (PASS 4/5) hat drei Saum-Abzüge hinterlassen: (a) der Saum ist
// rundum gleich hell (auch Schattenseite), (b) im Laternenkreis nimmt der Körper
// kein warmes Licht an, (c) der Cool-Fill wird bei treant/bat lila-rosa.
// K1: der Saum bekommt eine RICHTUNG. Die Laternenrichtung ist bereits als
// uLantern-Uniform vorhanden; sie wird über die Kamera-Rechts-Achse
// (viewMatrix[0], drei.js-Builtin) in die Sprite-X-Achse projiziert und mit der
// Alpha-Bevel-Normale n.xy der Kante verglichen. Lichtseite warm ~#c8875a,
// Schattenseite kalter Steel-Saum. Der Warm-Anteil klingt ausserhalb des
// Laternenkreises aus (kein Warm-Saum im Mondlicht).
/** Warmer Saum auf der Lichtseite: AD-Nachbesserung 1 dieser Lane —
 *  #c8875a linear [0,586/0,247/0,101] war bei 1:1 luma-schwächer als der
 *  Steel-Saum; jetzt linear [0,78/0,33/0,13] = sRGB ~#e69c66 (Luma 0,411 vs
 *  0,309, +33 %) → der Saum liest auf der Lichtseite als Licht. */
export const BILLBOARD_RIM_WARM_COLOR: Readonly<[number, number, number]> = [0.78, 0.33, 0.13];
/** Kalter Steel-Saum der Schattenseite: #93a0ad, entsättigt ins Neutralgrau
 *  (K2: behebt den Lila/Rosa-Saum bei treant/bat — Chroma 0,13 statt 0,39
 *  der alten paleMist-Farbe [0,55/0,68/1,0]). */
export const BILLBOARD_RIM_STEEL_COLOR: Readonly<[number, number, number]> = [0.298, 0.359, 0.426];
/** Abstand (m) ausserhalb des Laternenkreises, über den der Warm-Anteil des
 *  Saums auf 0 ausklingt (Steel-Saum bleibt). */
export const BILLBOARD_RIM_WARM_FADE_M = 1.2;

/**
 * Rein (Test K1): Gewicht des warmen Saums 0..1 aus der Bevel-Normalen der
 * Kante (sprite-x/y) und der Laternenrichtung in Sprite-Achsen
 * (`lightX` = horizontale Laternenrichtung · Kamera-Rechts, `lightY` = Höhe).
 * 0 = Schattenseite (Steel), 1 = klar beleuchtete Kante. `near` = 1 innerhalb
 * des Laternenkreises, 0 nach dem Fade → ausserhalb exakt 0.
 */
export function billboardRimWarmWeight(
  nx: number, ny: number, lightX: number, lightY: number, near: number,
): number {
  const len = Math.hypot(lightX, lightY);
  if (!(len > 1e-6)) return 0;
  const dot = (nx * lightX + ny * lightY) / len;
  const side = Math.min(1, Math.max(0, dot * 0.5 + 0.5));
  const t = Math.min(1, Math.max(0, (side - 0.45) / 0.4));
  const sm = t * t * (3 - 2 * t);
  return sm * Math.min(1, Math.max(0, near));
}
// ── Saum-Stärke je Klasse + Richtungsmaske (Lanes warm-saum-treant + r2) ──
// AD-Nachbesserungen der Vorlane (PASS 4,1/5, "Warm-Anteil bei 1:1 nicht
// ablesbar, Treant in allen Ständen rundum Steel"):
//  (1) Stärke ist ein KLASSEN-Parameter statt global. Default exakt 1,0 ⇒
//      x*1.0 === x (nur der Körper-Saum; die Richtungsmaske gilt fuer alle
//      Klassen). Nur `treant` bekommt einen eigenen Wert.
//  (2) Der Saum ist POSITIONAL gerichtet: lfRimSideCap = Sprite-x gegen die
//      horizontale Laternenrichtung (das liest der AD als "Licht kommt von der
//      Laterne", auch bei gespiegelten Facings). Die Bevel-Normale entscheidet
//      nur im Totband |lfLightX| < 0,02. Frueher stand hier das invertierte
//      Kappenfenster (|n.y| > 0,85), das die Normale auf den SEITENkanten
//      aktivierte — behoben in r2.
//      Die Maske multipliziert Basis-, Nachtkontur- und Koerper-Saum; der
//      Mond-Key haengt NICHT daran (eigene Richtung ueber uMoonDir).
/** Gain des Körper-Saums je Klasse (SSOT). Fehlende Klasse ⇒ exakt 1,0.
 *  r2: 1,45 → 1,75 (gemessen, kein Hand-Loop): 1,75 liefert iso ΔLuma 42,4;
 *  ein Schritt auf 1,85 brachte 42,3 (Post-Kurve saettigt, kein Gewinn) und
 *  wurde verworfen — 1,75 haelt den Saum 1-2 px statt Outline. */
export const BILLBOARD_RIM_CLASS_GAIN: Readonly<Record<string, number>> = { treant: 1.75 };
/** Default-Gain — MUSS 1,0 bleiben (Bytegleich-Vertrag für Kontrollklassen). */
export const BILLBOARD_RIM_CLASS_GAIN_DEFAULT = 1;
/** Richtungsmaske: unter LO kein Saum (Schattenseite), ab HI voller Saum. */
export const BILLBOARD_RIM_SIDE_LO = 0.50;
export const BILLBOARD_RIM_SIDE_HI = 0.56;

/** Rein (Test K1): Gain-Lookup — unbekannte Klasse/kein Eintrag ⇒ 1,0. */
export function billboardRimClassGain(classId: string | null | undefined): number {
  if (!classId) return BILLBOARD_RIM_CLASS_GAIN_DEFAULT;
  const v = BILLBOARD_RIM_CLASS_GAIN[classId];
  return Number.isFinite(v) && (v as number) > 0 ? (v as number) : BILLBOARD_RIM_CLASS_GAIN_DEFAULT;
}

/**
 * Rein (Test K1/K2): Richtungsmaske des Körper-Saums 0..1 — EXAKT die Formel
 * aus BILLBOARD_FRAG (positional über die Sprite-x-Lage zur Laterne,
 * Totband bei |lightX| ≈ 0 → Bevel-Normale, Fussunterseite aus).
 * `nx/ny` = Bevel-Normale der Alpha-Kante, `lightX/lightY` = Laternenrichtung
 * in Sprite-Achsen (wie billboardRimWarmWeight), `spriteX` = vUv.x (0..1,
 * links→rechts im Sprite).
 * 1 = Saum zeichnen (Lichtseite), 0 = frei (Schattenseite/Innenkante).
 * Gilt für alle Laternen-Rim-Terme (Basis, Nachtkontur, Körper-Saum); der
 * Mond-Key ist seit r2 separat über uMoonDir gerichtet (Reviewer-Punkt 1).
 */
export function billboardRimSideMask(
  nx: number, ny: number, lightX: number, lightY: number, spriteX: number,
): number {
  const len = Math.hypot(lightX, lightY);
  if (!(len > 1e-6)) return 1; // ohne Lichtrichtung bleibt der Bestand
  const lx = lightX / len;
  const ly = lightY / len;
  const sideNormal = Math.min(1, Math.max(0, (nx * lx + ny * ly) * 0.5 + 0.5));
  // Positional (sprite-x) entscheidet, solange die Laterne eine horizontale
  // Komponente hat; im Totband |lightX| < 0,02 entscheidet die Bevel-Normale.
  const capBand = smoothstep01(0.005, 0.02, Math.abs(lightX));
  const sideCap = Math.min(1, Math.max(0, (spriteX - 0.5) * lx * 10 + 0.5));
  const side = sideNormal + (sideCap - sideNormal) * capBand;
  // Fussunterseite (n.y < -0,2) trägt keinen Saum (weiches Band wie im Shader).
  return smoothstep01(BILLBOARD_RIM_SIDE_LO, BILLBOARD_RIM_SIDE_HI, side)
    * smoothstep01(-0.2, -0.1, ny);
}

/** Toon-Stufen (§6.2, hart gepinnt — Test-K3). */
export const BILLBOARD_TOON_STEPS = 3;

// ───────────────────────────────────────────────────────────────────────────
// Nacht-Silhouetten-Lesbarkeit (Lane m11-render3d-nachtsilhouette-lesbar, K2):
// AD-Befund (Recheck m11-render3d-wisp-nah-ruinen K3, Fund Brunnenrand):
// Feind-Nachtsilhouetten sind fast rein schwarz — K1-Messung (vorher.json):
// silLuma mean je Stand 0,033–0,078 / min 0,033 gegen Hintergrund 0,15–0,28.
// Hebel NUR im Billboard-Shader, beide Terme an rimF gekoppelt (rimF ist im
// Laternenkreis exakt 0 → dort bytegleich, Erhalt-Pflicht Licht-Lane):
//  - Mindest-Luma-Floor: liftet nur Körper, die nach Mond-Toon fast schwarz
//    blieben (additiv linear bis BILLBOARD_NIGHT_FLOOR_LUMA, helle Pixel
//    unverändert — Shape-Detail über dem Floor bleibt voll erhalten).
//  - Nacht-Kontur-Rim: dezenter Zusatz zur Basis-Rim-Stärke 0.12 an der
//    Alpha-Kante — trägt die Abhebung, während der Floor die Körper anhebt
//    (Zielband: dSep ≥ 0,10 bleibt, ohne in den Hintergrund zu waschen).
// Zielband K4 (Doku, VOR dem Fix fixiert): silLuma mean ≥ 0,12 / min ≥ 0,08,
// dSep mean ≥ 0,10, silLuma max ≤ 0,55 (kein Neon) + Kontaktbogen-Sichtprüfung.
// ───────────────────────────────────────────────────────────────────────────

/** Mindest-Luma (linear, vor Post) mondlichter Feind-Körper. Pipeline-bewusst
 *  hergeleitet (KEIN Hand-Loop): Post = Encode pow 1/2.2 → Grade (×1.25 um
 *  0,5, GRADE_CONTRAST post.ts) → Knee-Toe (<0,06) → Exposure-Gate (Luma
 *  < 0,28 unberührt). Inverse für Final-sRGB ≈ 0,13: graded = 1,25·pow(l,1/2.2)
 *  − 0,125 = 0,13 → l = ((0,255)/1,25)^2,2 ≈ 0,030. K1-Befund (0,011 ≈ „sRGB-
 *  Domäne") landete nur bei 0,04–0,06 Final — 0,030 ≈ 0,13 sRGB: deutlich
 *  über „fast rein schwarz", unter dem BG-Band (0,15–0,28), kein Neon. */
// AeNDERUNG dieser Lane (m11-render3d-helligkeit-nachbesser-h3, K3): die
// Vorlage hatte den Floor auf 0,076 angehoben (H2). Der art-director hat das
// in G6 als Detail-Killer bewertet (innerStd 105/120 FAIL, z. B. bog_rat
// 13,6 -> 8,0) und "kein additiver Floor" verlangt. Der Floor bleibt daher
// auf dem gepinnten Silhouetten-Wert 0,03 (nachtsilhouette-Vertrag); die
// zusaetzliche Aufhellung kommt als multiplikativer Soft-Knee im unteren
// Luma-Band (billboardMoonKneeLuma, unten).
export const BILLBOARD_NIGHT_FLOOR_LUMA = 0.03;
/** Kühle Mond-Tint-Richtung des Floors (wie Basis-Tint fern). */
export const BILLBOARD_NIGHT_FLOOR_TINT: Readonly<[number, number, number]> = [0.85, 0.95, 1.1];
/** Zusätzliche Kontur-Stärke an der Alpha-Kante (zur Basis-Rim-Stärke 0.12). */
export const BILLBOARD_NIGHT_RIM_STRENGTH = 0.06;

// ── Kontur-Lift für sehr dunkle Klassen (Lane m11-render3d-gegner-kante-und-groesse, K5) ──
// AD-Befund (K5-R1, 3/5): cultist (dunkles Violett) und bogzombie (Oliv) lösen
// sich vor dem Moor-Boden auf (Figur-Median 33/42 vs Boden-Median 42; 70-75 %
// der Figurpixel liegen innerhalb ±10 Luma des Bodens). Ursache ist NICHT der
// Sampler (K2 belegt) sondern fehlender Kontrast: der Rim oben ist an rimF
// gekoppelt und im Laternenkreis (distH < BILLBOARD_LANTERN_RADIUS) exakt 0 —
// dort hatte eine dunkle Figur gar keine abhebende Kante.
// Hebel: luma-gekoppelter Kontur-Lift (1-2 Texel), der NUR sehr dunkle Körper
// voll trifft. Bei lfBaseLuma >= HI ist der Term exakt 0; im Übergang
// (0,025–0,07, dort liegen skeleton/banshee mit ~0,05) bleibt ein abklingender
// 1-Texel-Ring — gemessen +1,1 (skeleton) / +0,3 (banshee) Luma im Figuren-
// Mittel, im 4x als blasser Sprenkelring sichtbar, kein Neon/Detailverlust
// (AD-R2). Der Körper selbst bleibt in jedem Fall unverändert.
/** Luma (linear, vor Rim/Pools), ab der der Kontur-Lift aus ist (helle Klassen). */
export const BILLBOARD_DARK_EDGE_LUMA_HI = 0.07;
/** Luma, unter der der Lift voll wirkt (cultist ~0,013 / bogzombie ~0,031). */
export const BILLBOARD_DARK_EDGE_LUMA_LO = 0.025;
/** Zusatz-Luma an der Kontur (linear). Hergeleitet wie der Nacht-Floor: Ziel
 *  Final-sRGB ≈ 0,31 an der Kante (≈ 81/255) gegen Boden 42/255 ⇒ Δ ≈ +0,15;
 *  inverse Post-Kette 1,25·l^0,4545 − 0,125 = 0,31 ⇒ l ≈ 0,09. */
export const BILLBOARD_DARK_EDGE_STRENGTH = 0.09;
/** Anteil des zweiten Kantenrings (2 Atlas-Texel ≈ 1 Bild-px bei ~0,5 px/Texel). */
export const BILLBOARD_DARK_EDGE_RING2 = 0.65;

/**
 * Rein (Test K5): Kontur-Lift-Faktor eines Pixels. `luma` = lfBaseLuma
 * (linear, vor Rim), `isEdge`/`isEdge2` = 0/1 wie im Shader (1 bzw. 2 Texel
 * von der Alpha-Kante). 0 ab HI (helle Körper), 1 für sehr dunkle; dazwischen
 * klingt der Term ab (skeleton/banshee ~0,05 ⇒ ~40 % Stärke, nur an der Kante).
 */
export function billboardDarkEdgeTerm(
  luma: number, isEdge: number, isEdge2: number,
): number {
  if (!(isEdge > 0 || isEdge2 > 0)) return 0;
  const d = (BILLBOARD_DARK_EDGE_LUMA_HI - BILLBOARD_DARK_EDGE_LUMA_LO);
  const t = Math.min(1, Math.max(0, (luma - BILLBOARD_DARK_EDGE_LUMA_LO) / d));
  const dark = 1 - t * t * (3 - 2 * t); // 1 - smoothstep(LO, HI, luma)
  return dark * Math.max(isEdge, BILLBOARD_DARK_EDGE_RING2 * isEdge2)
    * BILLBOARD_DARK_EDGE_STRENGTH;
}

// ── 2-px-Rim im DOF-Randband (Lane m11-render3d-nachtsilhouette-dof-rand, K2) ──
// Offener Punkt der nachtsilhouette-Lane (K4): die DOF-Bande der Post-Pipeline
// wäscht 1–2-px-Strukturen am oberen/unteren Bildrand aus — die Kontur verliert
// dort gegen die Feldmitte (K1 dieser Lane: dSep rand/mitte 0.77/0.64/0.94).
// Hebel NUR im Billboard-Shader: die Alpha-Kanten-Erkennung wird im Randband
// auf ±2 Texel erweitert (Rim 2 px dick statt 1) — Spiegel der post.ts-Bande
// (Tilt-Shift: scharf |vUv.y−0.5| < 0.24, voll unscharf > 0.46; hier in NDC:
// |ndcY| = 2·|vUv.y−0.5| → Grenzen 0.48/0.92). Feldmitte bytegleich (bandF = 0
// → edgeDraw = max(isEdge, 0) = isEdge exakt), Laternenkreis unverändert
// (rimF = 0 → beide Rim-Terme 0).
/** DOF-Fokus-Band post.ts (UV): scharf |vUv.y−0.5| < 0.24 — GESPIEGELT. */
export const BILLBOARD_DOF_BAND_SHARP_UV = 0.24;
/** DOF-voll-unscharf post.ts (UV): > 0.46 — GESPIEGELT. */
export const BILLBOARD_DOF_BAND_FULL_UV = 0.46;
/** Dieselben Grenzen in NDC (|ndcY| = 2·|vUv.y−0.5|). */
export const BILLBOARD_DOF_BAND_SHARP_NDC = BILLBOARD_DOF_BAND_SHARP_UV * 2; // 0.48
export const BILLBOARD_DOF_BAND_FULL_NDC = BILLBOARD_DOF_BAND_FULL_UV * 2; // 0.92

/**
 * Rein (Test K3): DOF-Randband-Faktor 0..1 aus der NDC-Screen-Y — GLSL-Spiegel
 * von `smoothstep(0.48, 0.92, abs(vNdcY))` (Hermite 3t²−2t³). 0 = Fokus-Band
 * (Feldmitte, bytegleich), 1 = voll unscharfes Randband.
 */
export function billboardDofBandF(ndcY: number): number {
  const t = Math.min(1, Math.max(0, (Math.abs(ndcY) - BILLBOARD_DOF_BAND_SHARP_NDC)
    / (BILLBOARD_DOF_BAND_FULL_NDC - BILLBOARD_DOF_BAND_SHARP_NDC)));
  return t * t * (3 - 2 * t);
}

/**
 * Rein (Test K3): Nacht-Floor-Term in linear Luma — additiv ∝ rimF, 0 über
 * dem Floor (helle Pixel bytegleich), 0 im Laternenband (rimF = 0).
 */
export function billboardNightFloorTerm(lumaLinear: number, rimF: number): number {
  if (!(rimF > 0)) return 0;
  return rimF * Math.max(0, BILLBOARD_NIGHT_FLOOR_LUMA - lumaLinear);
}

/**
 * Rein (Test K3): Nacht-Kontur-Rim-Term (Zusatz zur Basis-Rim-Stärke; isEdge
 * 0/1 wie im Shader).
 */
export function billboardNightRimTerm(rimF: number, isEdge: number): number {
  return rimF * isEdge * BILLBOARD_NIGHT_RIM_STRENGTH;
}

// ───────────────────────────────────────────────────────────────────────────
// Türkis Licht-Pools auf Billboards (diese Lane, K2 — Offen-Punkt 5 der
// tuerkis-korridor-Lane, art-director R2 Note 4): die WISP-/Pilz-Pool-
// Uniforms des Terrain-Wraps (lights.ts WISP_GLSL/PILZ_GLSL) wirken ab jetzt
// AUCH im BILLBOARD_FRAG — mit denselben referenzgeteilten Rig-Uniforms
// (kein zweiter Licht-Modellpfad), demselben Falloff und derselben Stärke.
//
// K1-Befund (Lane-Doku): der generische patchWispReaction-Wrap hing zwar
// bereits am Billboard-Material, (a) war in den Abnahme-Frames aber nie ein
// Billboard im Pool (ground-Frame: 2 Instanzen, beide > 1,4 r) und (b) liest
// der multiplikative Tint auf sehr dunklen Billboard-Pixeln kaum. Deshalb:
// der Tint steht jetzt IM Billboard-Shader (Guard „uWispLights schon im
// Source" von patchWispReaction/patchPilzReaction hält den Doppel-Patch aus)
// und bekommt eine Dunkel-Pixel-Kompensation (additiv ∝ (1−Luma), Muster
// PILZ_GLSL Luma-Gegenkoppelung) — dunkle Silhouetten lesen den Pool, helle
// werden nicht gewaschen.
// ───────────────────────────────────────────────────────────────────────────

/**
 * Dunkel-Pixel-Kompensation (begründete Festlegung, kein Hand-Loop-Tuning):
 * zusätzlicher additiver türkis-Anteil ∝ (1 − Luma). 0,30 heißt: ein
 * schwarz Billboard-Pixel im Pool-Zentrum (wf = 1) bekommt +30 % türkis
 * Flat-Add zusätzlich zum Terrain-Formel-Rest (0,06) — lesbar aber nicht
 * waschend; volle Stärke nur bei Luma 0, linear aus. Das AD-Urteil (K4)
 * ist das Konvergenzkriterium.
 */
export const BILLBOARD_WISP_DARK_ADD = 0.3;

/** Rein (Test K3): smoothstep-Spiegel (GLSL-ES-Builtin, edge0 < edge1). */
export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Rein (Test K3): WISP-Pool-Falloff eines Lichts — Spiegel WISP_GLSL
 * `w * (1 - smoothstep(0, uWispRadius, dist))`. 0 außerhalb des Radius
 * (GUARD: bitgleich, der Shader-Branch greift nicht).
 */
export function billboardWispLightTerm(
  distM: number, intensity: number, radiusM: number = WISP_LIGHT_RADIUS,
): number {
  if (!(distM >= 0) || intensity <= 0) return 0;
  return intensity * (1 - smoothstep01(0, radiusM, distM));
}

/**
 * Rein (Test K3): Dunkel-Pixel-Kompensation — additiver türkis Rest ∝
 * (1 − Luma), 0 bei weißem Pixel (kein Washout).
 */
export function billboardWispDarkBoost(luma: number): number {
  return BILLBOARD_WISP_DARK_ADD * (1 - Math.min(1, Math.max(0, luma)));
}

/**
 * Rein (Test K3, GUARD): Anwendung des türkis Tints auf ein LinearrGB-Triple
 * — Spiegel der Shader-Formel (Terrain-Formel + Dunkel-Kompensation).
 * Bei wf ≤ 0 wird die EINGABE unverändert zurückgegeben (bytegleich, ===),
 * wie der Shader-Branch `if (lfWf > 0.0)`.
 */
export function applyBillboardWispTint(
  rgb: Readonly<[number, number, number]>,
  wf: number,
): [number, number, number] {
  if (!(wf > 0)) return [rgb[0], rgb[1], rgb[2]];
  const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const k = Math.min(1, wf);
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const mul = (1 + WISP_LIGHT_GAIN * k) * (1 + (WISP_LIGHT_TINT[i] - 1) * k);
    out[i] = rgb[i] * mul + WISP_LIGHT_TINT[i] * k * (WISP_LIGHT_ADD + billboardWispDarkBoost(luma));
  }
  return out;
}
/** Mond-Richtung (Spiegel von lights.ts MOON_DIR −0.8/0.3/−0.52, fremd gelesen). */
export const BILLBOARD_MOON_DIR: Readonly<[number, number, number]> = (() => {
  const [x, y, z] = [-0.8, 0.3, -0.52];
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
})();

// ── Mond-Kantenlicht + Soft-Knee (Lane m11-render3d-helligkeit-nachbesser-h3,
//    K3; art-director G6 = 2/5, drei Korrekturen) ─────────────────────────
// AD-Korrektur 1: H1 (BILLBOARD_MOON_AMBIENT) war ein KOERPER-Grundlicht und
// hob jede dunkle Flaeche gleichmaessig — Koerper wurden heller als der
// Boden, die Binnenzeichnung flacher. Stattdessen jetzt:
//   (a) 1-px-Key-Rand in Mondrichtung: nur die Alpha-Kante, nur die
//       mondzugewandte Bevel-Normale (ndl > 0,5), ∝ rimF (im Laternenkreis
//       exakt 0, keine Reichweiten-Aenderung).
//   (b) die FLAECHE traegt der Soft-Knee (AD-Korrektur 2), s. unten.
/** Zusatz-Luma des 1-px-Mond-Key-Randes (linear, kuehle Mondfarbe). */
export const BILLBOARD_MOON_KEY_STRENGTH = 0.1;
/** Warmer Mindest-Luma-Lift der FIGUR im Laternenkreis (linear, vor Post).
 *  Nur innerhalb des bestehenden Radius 2,45 m; Ziel: Figur <= 25 Luma unter
 *  ihrem Ring (Vorher: wolf 4,9 vs Ring 70,0 = 65 zu dunkel). */
export const BILLBOARD_LANTERN_FIGURE_LUMA = 0.05;
/** Multiplikativer Lift NUR der dunkelsten Toon-Stufe (AD-Korrektur 1:
 *  "nur die dunkelste Toon-Stufe anheben"). KEIN additiver Floor
 *  (AD-Korrektur 2): ein Faktor erhaelt den Binnenkontrast exakt (Steigung 1
 *  im linearen Band; 8-bit-std steigt mit F^0,4545), waehrend ein Floor die
 *  Flaeche auf einen Wert zieht (innerStd 105/120 FAIL der Vorlage).
 *  Herleitung (h3): Vorher-Koerper am Lichtrand 28–36/255 ⇒ l ≈ 0,024–0,036;
 *  Ziel ≥ Ring(≈66)+8 = 74/255 ⇒ l_ziel ≈ 0,109 (Post-Grade + Exposure-
 *  Gate 0,28/0,33). Faktor = 0,109/0,024 ≈ 4,5.
 *  Herleitung (h4, klassenbedingter Lift): der Lift greift NUR noch auf
 *  Klassen mit dunkler Albedo (s. BILLBOARD_CLASS_*). Deren Koerper liegt
 *  vorher bei 25–36/255 (linear 0,010–0,024); Ziel ≥ 74/255 (linear ≈ 0,10
 *  nach Post-Gate) ⇒ Faktor = 0,10/0,012 ≈ 8,3 → 8. Das Neon-Risiko der h3
 *  (helle Klassen 145–164/255) ist durch das Klassen-Gate ausgeschlossen;
 *  zusaetzlich kappt BILLBOARD_CLASS_LIFT_CEIL_LUMA jeden Pixel auf 140/255.
 *  K3-Kalibrierung (Fix-Iteration 2, EINE Iteration): Faktor 8 liess die
 *  dunkelsten Klassen bei Koerper 71,2/255 (Ring 67,2) = −4 unter dem Tor
 *  (horror); 8 · 75,2/71,2 = 8,45 → auf 10 gesetzt (Reserve fuer die
 *  2560-Aufloesung). Unabhaengig davon braucht das DOF-Band mehr Lift
 *  (Post-Tilt-Shift waescht den Koerper: −4 Luma), s. CLASS_DOF_LIFT. */
export const BILLBOARD_MOON_DARK_LIFT = 10;
/** Weiches Ausblenden des Lifts ueber die Toon-Stufengrenze (Soft-Knee auf
 *  der Stufe, nicht auf der Luma — deshalb kein Detailverlust). */
export const BILLBOARD_MOON_LIFT_STEP_HI = 0.5;
/** Untere Grenze der Toon-Stufe (1/3) fuer das Ausblenden. */
export const BILLBOARD_MOON_LIFT_STEP_LO = 0.36;
/** Key-Rand nur auf dunklen Koerpern (lfBaseLuma < 0,05..0,10 linear):
 *  verhindert einen weissen Neon-Saum auf skeleton/wisp. */
export const BILLBOARD_MOON_KEY_LUMA_LO = 0.05;
export const BILLBOARD_MOON_KEY_LUMA_HI = 0.1;

/**
 * Rein (Test K3): multiplikativer Lift der dunkelsten Toon-Stufe —
 * GLSL-Spiegel von
 * `1 + (LIFT−1)·(1−smoothstep(0.36,0.50,light))·smoothstep(0.0,0.20,ndl)`.
 * 1 fuer helle Toon-Stufen (2/3, 3/3) und fuer die Schattenseite.
 */
export function billboardMoonDarkLift(light: number, _ndl: number): number {
  const stepDark = 1 - smoothstep01(BILLBOARD_MOON_LIFT_STEP_LO, BILLBOARD_MOON_LIFT_STEP_HI, light);
  return 1 + (BILLBOARD_MOON_DARK_LIFT - 1) * stepDark;
}

/**
 * Rein (Test K3): 1-px-Mond-Key-Rand — GLSL-Spiegel von
 * `rimF · isEdge · smoothstep(0.5, 0.8, ndl) · KEY`. 0 im Laternenkreis
 * (rimF = 0), 0 auf nicht-mondzugewandten Kanten, max = KEY.
 */
export function billboardMoonKeyTerm(ndl: number, rimF: number, isEdge: number): number {
  if (!(rimF > 0) || !(isEdge > 0)) return 0;
  const t = Math.min(1, Math.max(0, (ndl - 0.5) / 0.3));
  return rimF * t * t * (3 - 2 * t) * BILLBOARD_MOON_KEY_STRENGTH;
}

// ── Klassenbedingter Lift (Lane m11-render3d-helligkeit-nachbesser-h3-klassenlift, K1) ──
// h3-Restpunkt: der Luma-Gate (per Pixel) blendete den x5-Lift auf hellen
// Klassen aus (innerStd skeleton 34,8→26,2, wisp 20,3→17,3) und liess ihn auf
// den dunklen Klassen an der hellen Toon-Stufe aus (Körper−Ring < 8). Deshalb
// jetzt eine KLASSEN-Klassifikation aus der gemessenen Albedo-Luma:
//   dunkle Klasse → Lift, helle Klasse → exakt 1,0 / +0 (bytegleich, kein
//   innerStd-Verlust).
// AD-Runde 2 (K4, 2/5): der multiplikative Defizit-Faktor (Fix 1+2) hob die
// Koerper-Mediane auf 86…122/255 — bis 2,2× ueber den Ring ("Selbstbeleuchtung
// statt Licht", Neon-Verdacht, Hue-Kippen). Jetzt ein ZIELKORRIDOR statt
// Maximal-Lift, additiv im sRGB-Luma:
/** Max. Atlas-Bloecke im Uniform-Array (Atlas heute 6×6 = 36 Bloecke, Reserve). */
export const BILLBOARD_CLASS_LUMA_MAX = 64;
/** Relative Breite des Uebergangs der Klassenschwelle (1,0..1,02 × Schwelle).
 *  K2 dieser Lane: 0,12 → 0,02. witchling (Albedo 0,372 = 1,099×Schwelle) lag
 *  im alten 1,12-Übergang und bekam ~3 % Restlift; mit 1,02 ist das Gate dort
 *  exakt 0 (helle Klassen bytegleich, Faktor 1,0). */
export const BILLBOARD_CLASS_THRESHOLD_SPAN = 0.02;
/** Mindest-Relativabstand der beiden Albedo-Cluster (log): darunter gilt die
 *  Verteilung als nicht trennbar → Schwelle 0 = kein Lift (alter Zustand). */
export const BILLBOARD_CLASS_MIN_SPLIT = 0.15;
/** Klassen-Lift, multiplikativer Faktor für dunkle Klassen (linear, vor Post).
 *  Kalibrierung aus der K3-Messung, nicht gedreht: die Koerper-Mediane ALLER
 *  14 dunklen Klassen liegen VORHER in einem engen Band 25…36/255 — die
 *  KOERPER-Luma haengt also praktisch nicht an der Albedo (0,123…0,301). Eine
 *  Albedo-abhaengige Differenzierung (Defizit-Faktor der Fix-Iteration 1/2,
 *  Faktor 10…28) hat deshalb nur ueberliftet (Koerper 86…122, bis 2,2× Ring).
 *
 *  AD-Runde 2 (K4, 2/5) hat "Selbstbeleuchtung statt Licht" + Neon-Verdacht
 *  bemaengelt. Messung dieser Runde (nachher2, 1280): mit additivem +52/255
 *  sRGB landet der Koerper bei 58…75/255, ABER der Post-Pfad komprimiert stark
 *  (gemessene Transferkurve: ×1,245 Grade unterhalb Prae-Pipeline 68/255,
 *  darueber Schulter bis Faktor ~0,25) — jedes Pixel ueber ~68 wird flach
 *  gedrueckt (innerStd 8/56 erfuellt). Deshalb multiplikativ: der Faktor
 *  erhaelt die RELATIVEN Luma-Abstaende (innerStd steigt mit F^0,45), und mit
 *  F = 3,2 bleibt der Koerper mit ~0,10 linear sicher UNTER der Schulter
 *  (0,258) — kein Clip, keine Flachzeichnung, kein Neon. */
export const BILLBOARD_CLASS_DARK_FACTOR = 3.2;
/** Harte Obergrenze des Koerper-Pixels nach dem Lift, linear: der alte G4-Wert
 *  140/255 (sRGB) → (140/255)^2,2. Sie greift mit F = 3,2 im Messband NICHT
 *  (0,0302 · 3,2 = 0,097 « 0,258) und ist reine Sicherung (G4 unverletzbar). */
export const BILLBOARD_CLASS_LIFT_CEIL_LUMA = Math.pow(140 / 255, 2.2);
/** Zusatz-Lift im Tilt-Shift-Randband (relativ, nur dunkle Klassen): die
 *  Post-Unschaerfe senkt den Koerper-Median dort gemessen um ~4 Luma (K3:
 *  69,8 vs 74,0) — vor der Unschaerfe kompensiert. */
export const BILLBOARD_CLASS_DOF_LIFT = 0.2;

/**
 * Rein (Test K2): Schwelle dunkel/hell aus den gemessenen Klassen-Albedo-Lumas
 * (8-bit-sRGB-Luma 0..1). 2-Means auf log(Luma), Start = min/max, feste 64
 * Iterationen (deterministisch, keine Zufallswerte). Rueckgabe = geometrisches
 * Mittel der beiden Centroids. Damit kommt die Grenze AUS DER VERTEILUNG, es
 * gibt keinen Magic-Wert je Gegnertyp. 0 = keine trennbare Verteilung.
 */
export function billboardClassAlbedoThreshold(lumas: readonly number[]): number {
  const v = lumas.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (v.length < 4) return 0;
  let c0 = Math.log(v[0]);
  let c1 = Math.log(v[v.length - 1]);
  for (let it = 0; it < 64; it++) {
    let s0 = 0, n0 = 0, s1 = 0, n1 = 0;
    for (const x of v) {
      const l = Math.log(x);
      if (Math.abs(l - c0) <= Math.abs(l - c1)) { s0 += l; n0++; } else { s1 += l; n1++; }
    }
    if (n0 === 0 || n1 === 0) return 0;
    const n0c = s0 / n0;
    const n1c = s1 / n1;
    if (Math.abs(n0c - c0) < 1e-9 && Math.abs(n1c - c1) < 1e-9) { c0 = n0c; c1 = n1c; break; }
    c0 = n0c;
    c1 = n1c;
  }
  if (Math.abs(c0 - c1) < BILLBOARD_CLASS_MIN_SPLIT) return 0;
  return Math.exp((c0 + c1) / 2);
}

/**
 * Rein (Test K2): Klassen-Gate 1 = Lift voll (dunkle Albedo), 0 = keine
 * Aufhellung (helle Klasse, bytegleich). Zwischen 1,0 und 1,12 × Schwelle
 * klingt das Gate ab. threshold ≤ 0 (nicht trennbar) ⇒ 0 = kein Lift, statt
 * blind aufzuhellen (G4-Schutz).
 */
export function billboardClassLiftGate(classAlbedoLuma: number, threshold: number): number {
  if (!(threshold > 0) || !(classAlbedoLuma > 0)) return 0;
  return 1 - smoothstep01(threshold, threshold * (1 + BILLBOARD_CLASS_THRESHOLD_SPAN), classAlbedoLuma);
}

/**
 * Rein (Test K2/K4): multiplikativer Klassen-Lift — GLSL-Spiegel von
 * `f = 1 + (FACTOR−1)·gate·(1 + DOF·band)` mit pixelweisem G4-Deckel
 * `min(f, CEIL/base)` (nie < 1, kein Abdunkeln). Rueckgabe = Faktor.
 * 1 fuer helle Klassen (Gate 0, bytegleich). Erhaelt die relativen
 * Luma-Abstaende im Koerper (innerStd) — der Grund fuer multiplikativ.
 */
export function billboardClassDarkLift(
  baseLuma: number, classAlbedoLuma: number, threshold: number, bandF = 0,
): number {
  const gate = billboardClassLiftGate(classAlbedoLuma, threshold);
  if (gate <= 0) return 1;
  const band = Math.min(1, Math.max(0, bandF));
  const f = 1 + (BILLBOARD_CLASS_DARK_FACTOR * (1 + BILLBOARD_CLASS_DOF_LIFT * band) - 1) * gate;
  const cap = BILLBOARD_CLASS_LIFT_CEIL_LUMA / Math.max(baseLuma, 1e-4);
  return Math.min(f, Math.max(1, cap));
}

// ── Klassenspezifischer Nacht-Kontrast (Lane m11-render3d-horror-nacht-kontrast, K1) ──
// AD-Befund (m11-assets-enforced-sheets-bind, 20:1xZ): der horror-Koerper
// kollabiert nachts auf EINE Wertstufe (#1B212D, 39k px) und ist von der
// Pond-Flaeche nicht zu trennen — Ursache sind die SHEET-Farben selbst: das
// Forge-Sheet nutzt exakt die Pond-Paletten-Indizes 3/4 (#17202e/#1e2a3a,
// siehe public/v2/enemies/horror/sheet.json palette_out) und der Shader-Rim
// ist derselbe. Deshalb hier ein KLASSEN-Tabellen-Hebel: nur horror bekommt
// eine zusaetzliche Koerper-Wertstufe, alle anderen Klassen exakt Faktor 1,0
// (Multiplikation mit 1,0 = bitgleich, kein Byte-Diff).
//
// Zielwert aus der Palette, nicht gedreht: die naechste Stufe UEBER dem
// hellsten Pond-Ton #1e2a3a (Luma 40,6/255) ist #2a3547 (55,0/255) — das ist
// die "+1 Wertstufe", die den Koerper sicher aus dem Wasserband hebt.
// Faktor aus der Post-Kette (GRADE_CONTRAST 1,25 um 0,5, post.ts):
//   Ist  #1B212D  -> l = ((0,128+0,125)/1,25)^2,2 = 0,0297 (linear, inkl. Licht)
//   Ziel #2a3547  -> l = ((0,216+0,125)/1,25)^2,2 = 0,0574
//   Faktor = 0,0574 / 0,0297 ≈ 1,93 -> 1,9 (keine Hand-Iteration)
/** SSOT: zusaetzlicher Koerper-Lift je KLASSE (linear, multiplikativ).
 *  Nur hier eingetragene Klassen weichen von 1,0 ab; alles andere ist
 *  bytegleich. Neue Eintraege nur mit Messbeleg (Lane-Doku). */
export const BILLBOARD_NIGHT_CLASS_LIFT: Readonly<Record<string, number>> = { horror: 1.9 };
/** Default fuer alle nicht gelisteten Klassen — MUSS 1,0 bleiben (Bytegleich-
 *  Vertrag, Test pinnt das). */
export const BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT = 1;
/** Luma-Knie (linear, vor Rim/Pools): unter LO wird der Koerper voll geliftet,
 *  ueber HI bleibt das Pixel unangetastet. Damit steigen die Augen-/Akzent-
 *  Pixel (#b8303f/#e4574d/#ff8a6b) NICHT mit in den Neon-Bereich.
 *  Herleitung: horror-Koerper liegt nacht bei lfBaseLuma ≈ 0,009 (Palette 3/4,
 *  Mond-Toon), die Sheet-Akzente bei ≈ 0,03…0,13 (Licht × Albedo). */
export const BILLBOARD_NIGHT_CLASS_KNEE_LO = 0.06;
export const BILLBOARD_NIGHT_CLASS_KNEE_HI = 0.14;

/** Rein (Test K1): Tabellen-Lookup — unbekannte Klasse/kein Eintrag ⇒ 1,0. */
export function billboardNightClassLift(classId: string | null | undefined): number {
  if (!classId) return BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT;
  const v = BILLBOARD_NIGHT_CLASS_LIFT[classId];
  return Number.isFinite(v) && (v as number) > 0 ? (v as number) : BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT;
}

/**
 * Rein (Test K1): GLSL-Spiegel von `mix(1.0, lift, 1.0 - smoothstep(LO,HI,luma))`.
 * Fuer lift = 1 exakt 1 (jede Klasse ausser horror bytegleich), fuer luma ≥ HI
 * exakt 1 (helle Pixel/Akzente unveraendert).
 *
 * `bodyLumaAfterClassLift` ist die Luma des Pixels NACH dem Klassen-Darklift —
 * genau der Wert, den der Shader als `lfBaseLuma * lfDarkLift` in den Deckel
 * einsetzt. `ceilingLuma` ist der absolute Kopfraum (140/255 linear); ohne
 * Angabe (Unendlich) gilt nur das Knie.
 */
export function billboardNightClassBodyLift(
  bodyLumaAfterClassLift: number,
  classLift: number,
  ceilingLuma = Number.POSITIVE_INFINITY,
): number {
  const baseLuma = bodyLumaAfterClassLift;
  if (!(classLift > 1) || !Number.isFinite(baseLuma)) return 1;
  const t = Math.min(1, Math.max(0,
    (baseLuma - BILLBOARD_NIGHT_CLASS_KNEE_LO) / (BILLBOARD_NIGHT_CLASS_KNEE_HI - BILLBOARD_NIGHT_CLASS_KNEE_LO)));
  const knee = 1 - t * t * (3 - 2 * t);
  const f = 1 + (classLift - 1) * knee;
  // G4-Sicherung — identisch zum Klassen-Darklift (BILLBOARD_CLASS_LIFT_CEIL_LUMA,
  // 140/255 linear): der Nacht-Lift darf einen Pixel nie ueber die Decke heben.
  // Ohne Angabe (Unendlich) bleibt das reine Knie-Ergebnis (Test-Vertrag).
  if (!Number.isFinite(ceilingLuma) || ceilingLuma <= 0) return f;
  return Math.min(f, Math.max(1, ceilingLuma / Math.max(baseLuma, 1e-4)));
}

/**
 * Mittel der Albedo-Luma eines Atlas-Blocks (8-bit-sRGB-Luma 0..1, nur
 * Alpha-Pixel) — Grundlage der Klassen-Klassifikation. Einmal beim Atlas-Bau
 * (nicht im Frame); leerer Block → 0.
 */
export function measureBlockAlbedoLuma(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  blocks: number,
  block: number,
  alphaByte = BILLBOARD_ALPHA_TEST_BYTE,
): number {
  let sum = 0;
  let n = 0;
  for (let dir = 0; dir < ATLAS_DIRS; dir++) {
    for (let frame = 0; frame < ATLAS_COLS; frame++) {
      const { px, py } = atlasCellOrigin(block, frame, dir, blocks);
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          const i = ((py + y) * width + (px + x)) * 4;
          if (data[i + 3] < alphaByte) continue;
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          n++;
        }
      }
    }
  }
  return n > 0 ? sum / (n * 255) : 0;
}

/**
 * Rein (Test K3): Laternen-Term 0..Gain am Boden-Lichtkreis — quadratischer
 * Ease-out (0 am Rand, Gain im Zentrum), horizontaler Distanz-Metrik wie der
 * Terrain-Pool (boden-licht-Lane K2).
 */
export function billboardLanternTerm(distHM: number): number {
  if (!(distHM >= 0) || distHM >= BILLBOARD_LANTERN_RADIUS) return 0;
  const t = 1 - distHM / BILLBOARD_LANTERN_RADIUS;
  return t * t * BILLBOARD_LANTERN_GAIN;
}

/**
 * Rein (Test K3): Rim-Faktor 0..1 — nur AUSSERHALB des Laternen-Radius aktiv
 * (am/über dem Kreisrand sanft hoch über BILLBOARD_RIM_EDGE_M).
 */
export function billboardRimFactor(distHM: number): number {
  if (!(distHM > BILLBOARD_LANTERN_RADIUS)) return 0;
  return Math.min(1, (distHM - BILLBOARD_LANTERN_RADIUS) / BILLBOARD_RIM_EDGE_M);
}

/**
 * Rein (Test K3): Kontaktschatten-Skalierung aus der EFFEKTIVEN Billboard-
 * Höhe (nach min-Screen-Faktor) — EINE Umrechnung (Regression gegen Doppel-
 * Umrechnung: der Schatten folgt demselben Faktor wie das Billboard).
 */
export function contactShadowScale(heightMEff: number): { sx: number; sz: number } {
  return { sx: heightMEff * 1.1, sz: heightMEff * 0.55 };
}

/**
 * Rein (Test K3): Schatten-Anhebung über der Terrain-Interpolation — der
 * Boden-Mesh interpoliert zwischen heightNearest-Grid-Punkten; auf konvexem
 * Boden (Laternen-Hügel) versinkt die flache Ellipse bis auf einen Streifen
 * (K1-Befund: 84×6 px bei 113 px Körperhöhe). Anhebung = Konvexität
 * (Zentrum minus TIEFSTE Sample-Ecke, Sample am Ellipsenrand) + Basis-Offset;
 * an konkaven Stellen bleibt es beim Basis-Offset (nie unter dem Zentrum).
 */
export function contactShadowLift(
  hC: number, hNE: number, hSE: number, hSW: number, hNW: number,
): number {
  const hMin = Math.min(hNE, hSE, hSW, hNW);
  return 0.03 + Math.max(0, hC - hMin);
}

/**
 * Rein (Test K3): Alpha-Bevel-Normale kodieren (Tangentenraum, Textur-y =
 * unten): n ∝ (−dA/dx, +dA/dy, 1) — Kanten-Fragmente kippen zur Silhouetten-
 * Außenseite,Laterne/Mond trifft die zugewandte Seite. Bytes RGBA.
 */
export const BILLBOARD_BEVEL_STRENGTH = 2.5;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export function bevelNormalRGBA(
  gx: number, gy: number, strength: number = BILLBOARD_BEVEL_STRENGTH,
): [number, number, number, number] {
  return [
    Math.round(clamp01(0.5 - gx * strength * 0.5) * 255),
    Math.round(clamp01(0.5 + gy * strength * 0.5) * 255),
    255,
    255,
  ];
}

/**
 * Rein (Test-Pin je Distanzband): Aufskalierungs-Faktor ≥ 1 für ein Billboard
 * der Welthöhe `worldHeightM` in `distM` Meter vor einer Perspektivkamera
 * (fov `fovDeg`, Buffer-Höhe `bufferH` px).
 *
 * projPx = h · (bufferH/2) / (tan(fov/2) · dist)  — Näherung: europäische
 * Distanz zur Kamera, vertikale Foreshortening (Kamera-Niedrigwinkel) macht
 * die Realität minimal KLEINER, der Floor greift also leicht großzügiger.
 * Nahband (projPx ≥ minPx): Faktor exakt 1 — Verhalten bitgleich.
 */
export function billboardMinScreenFactor(
  distM: number,
  worldHeightM: number,
  bufferH: number,
  fovDeg: number,
  minPx: number = BILLBOARD_MIN_SCREEN_PX,
  maxFactor: number = BILLBOARD_MINSCREEN_MAX_FACTOR,
): number {
  if (!(distM > 0) || !(worldHeightM > 0) || !(bufferH > 0) || !(fovDeg > 0)) return 1;
  const projPx = (worldHeightM * (bufferH * 0.5)) / (Math.tan((fovDeg * Math.PI) / 360) * distM);
  if (!(projPx > 0) || projPx >= minPx) return 1;
  return Math.min(maxFactor, minPx / projPx);
}

/**
 * Echte Klassen je Sim-Typ (Index = defIndex, ENEMY_LIST-Order). Rezept-
 * Klassen sind ab Construction real; Humanoid-Sheets kommen asynchron
 * (fetch /v2/enemies/<id>/atlas.png) und binden beim Rebuild — bis dahin
 * Mock-Fallback. Typen ohne Klasse → Mock-Fallback.
 */
const REAL_CLASSES: AtlasClassInput[] = [
  recipeOf(wolfRaw),
  recipeOf(slimeRaw),
  recipeOf(toadRaw),
  recipeOf(centipedeRaw),
  recipeOf(mudlingRaw),
  recipeOf(horrorRaw),
  recipeOf(bomberRaw),
  recipeOf(treantRaw),
];

// Rezept-Rohimporte (Vite ?raw): die JSON-Dateien liegen bewusst außerhalb
// src/ (Schmiede-Quelle, assets/recipes/enemies/) — resolveJsonModule ist
// nicht an, daher ?raw + JSON.parse zur Laufzeit (Bake braucht eh nur Werte).
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import wolfRaw from "../../assets/recipes/enemies/wolf-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import slimeRaw from "../../assets/recipes/enemies/slime-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import toadRaw from "../../assets/recipes/enemies/toad-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import centipedeRaw from "../../assets/recipes/enemies/centipede-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import mudlingRaw from "../../assets/recipes/enemies/mudling-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import horrorRaw from "../../assets/recipes/enemies/horror-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import bomberRaw from "../../assets/recipes/enemies/bomber-prop.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import treantRaw from "../../assets/recipes/enemies/treant-prop.json?raw";

/** Rezept-JSON → Bake-Eingabe (Restfelder der Animation nutzt buildBakedClass). */
function recipeOf(raw: string): AtlasClassInput {
  const r = JSON.parse(raw) as EnemyBakeRecipe;
  return { classId: r.id, recipe: r, heightM: r.heightM };
}

/**
 * K1 (Lane m11-render3d-zielgroesse-klassen): erwartete Welthöhe je Klassen-Id
 * — SSOT aus SHEET_CLASSES + Rezept-heightM (REAL_CLASSES). Der Klassen-
 * Mapping-Bug: vor dem Sheet-Bind (und im Mock-Fallback) lief die Höhe über
 * die hartkodierte Typ-Tabelle MOCK_HEIGHT[type] (0.75/1.1/1.7 bzw. 1 für
 * Typ ≥ 3) statt über die heightM DER KLASSE — alle 16 Humanoid-Klassen
 * renderten pre-bind mit 1,0 m (Beleg before.json preBindMappingFails).
 * Fix: Klasse → erwartete Bildhöhe aus heightM (billboardClassHeightM).
 */
export const HEIGHT_BY_CLASS: ReadonlyMap<string, number> = new Map([
  ...SHEET_CLASSES.map((s) => [s.classId, s.heightM] as const),
  ...REAL_CLASSES.map((c) => [c.classId, c.heightM ?? c.recipe?.heightM ?? 1] as const),
]);

// ───────────────────────────────────────────────────────────────────────────
// Zielgrößen-Band, Stufe „Weltgröße → Billboard-Scale“ (diese Lane K2):
// K1-Befund (Pixel-Probe, (interner Beleg)
// vorher.json): die vorige Lane maß die QUAD-Höhe (Instanz-Matrix = heightM)
// und sah alle 30 Klassen im Band. Die gerenderte SILHOUETTE füllt aber nur
// einen Teil der Atlas-Zelle (Alpha-BBox je Zelle; im Mittel 0,807 des Quads,
// Extremfälle: bat 0,19 / crow 0,33 / reaper_bat 0,38 / centipede 0,14).
// Dadurch lag die sichtbare Höhe bei 19/30 Klassen unter dem proportionalen
// Band [6,8]·h/1,1 ±0,3 pp — die Direktmessung war durch genau diesen
// Mapping-Verlust verdeckt.
//
// Fix: die Billboard-Scale wird mit der Zell-Füllung der Klasse normalisiert,
// sodass die SICHTBARE Silhouetten-Hüllkurve (höchste Pose aller Frames ×
// Richtungen) auf den Band-Mittelpunkt 7 % bei 1,1 m zielt.
//   Faktor 7,0 / 6,61 = 1,06  (6,61 % ist die gemessene Quad-Projektion
//   einer 1,1-m-Klasse @ Kamera-Spec game/dist 25, fov 25°, tilt 50°).
// Bewusst nur die HÜLLKURVE (nicht jede Anim-Pose): Flügel-/Lauf-Posen haben
// naturgemäß kleinere BBoxen; per-Frame-Zoom würde die Animation verzerren.
// Zellwahl/Atlas/Rezepte bleiben unverändert.
// ───────────────────────────────────────────────────────────────────────────
export const ENEMY_ENVELOPE_TARGET_FACTOR = 1.06;

/**
 * Kante (Lane m11-render3d-gegner-kante-und-groesse K2): Alpha-Test des
 * Billboard-Shaders. Der Shader verwirft alles unter dieser Deckung
 * (`discard`), es gibt kein Blending — die Silhouettenkante ist damit
 * grundsaetzlich binaer. Der Defekt (AD-Nebenbefund 2026-12-01: weiche,
 * halbtransparente Raender an Haenden/Schweif/Aermeln) kam aus dem
 * MINIFIKATIONS-Sampler: `magFilter` war schon Nearest, `minFilter` lief als
 * `LinearMipmapLinear` mit Mipmaps. Bei ~66 Bild-px aus einer 96er-Zelle
 * mittelt die Mip-Kette Alpha UND Farbe ueber Nachbartexel → duenne
 * Gliedmassen fallen unter den Test, die Kante bekommt eine Mischrampe.
 * Der Billboard-Pfad besitzt das Material, also erzwingt er den harten
 * Vertrag auf der Textur, die er tatsaechlich sampled (auch nach dem
 * asynchronen ASTC-Upgrade in sprites.ts, das die Textur austauscht).
 */
export const BILLBOARD_ALPHA_TEST = 0.5;

/** Alpha-Byte-Schwelle, ab der ein Texel GEZEICHNET wird (a >= 128 ≙ 0,502).
 *  Der Fill wird mit genau dieser Schwelle gemessen (K3): die Fuellung, die
 *  die Groessen-Kompensation teilt, muss die GEZEICHNETE Silhouette sein. */
export const BILLBOARD_ALPHA_TEST_BYTE = Math.round(BILLBOARD_ALPHA_TEST * 255) - 1; // 127

/**
 * Harter Sampler-Vertrag fuer den Gegner-Atlas (K2): Vergroesserung UND
 * Verkleinerung Nearest, keine Mipmaps. Mutiert die uebergebene Textur
 * (Eigentum des Billboard-Layers zur Laufzeit, sprites.ts bleibt unberuehrt)
 * und laedt sie nur neu, wenn sich etwas geaendert hat. Rueckgabe = dieselbe
 * Textur (Ketten-freundlich).
 */
export function hardenBillboardAtlasSampler<T extends THREE.Texture>(tex: T): T {
  let dirty = false;
  if (tex.magFilter !== THREE.NearestFilter) {
    tex.magFilter = THREE.NearestFilter;
    dirty = true;
  }
  if (tex.minFilter !== THREE.NearestFilter) {
    tex.minFilter = THREE.NearestFilter;
    dirty = true;
  }
  if (tex.generateMipmaps) {
    tex.generateMipmaps = false;
    dirty = true;
  }
  if (dirty) tex.needsUpdate = true;
  return tex;
}

/** Rein (Test K4): Ziel-Höhe der sichtbaren Silhouetten-Hüllkurve in Metern. */
export function enemyEnvelopeHeightM(classHeightM: number): number {
  return classHeightM * ENEMY_ENVELOPE_TARGET_FACTOR;
}

/**
 * Rein (Test K3): Quad-Welthöhe, die die SICHTBARE Silhouette auf die
 * Ziel-Hüllkurve bringt. `contentFill` = Alpha-BBox-Höhe der Atlas-Zelle
 * relativ zur Zellhöhe (0..1, computeContentFill). Entartete/fehlende Füllung
 * (≤ 0, nicht endlich) → keine Kompensation (1), Untergrenze 0,05 wie
 * contentFillForType. Die Kette ist damit ohne WebGL testbar:
 * Klasse → heightM → Hüllkurve → Quad-Höhe → Bildhöhen-Anteil.
 */
export function enemyBillboardHeightM(classHeightM: number, contentFill: number): number {
  // 0/negativ/unendlich = keine Messung (Mock, komprimierte Textur) →
  // keine Kompensation; sehr flache Zellen bleiben bei ihrer echten Füllung.
  const fill = Number.isFinite(contentFill) && contentFill > 0 ? Math.max(0.05, contentFill) : 1;
  return enemyEnvelopeHeightM(classHeightM) / fill;
}

/**
 * Rein (Reviewer-R2-Fix): **Körperhöhe** aus der kompensierten Quad-Höhe —
 * Rückrechnung von `enemyBillboardHeightM`. Das Quad ist seit K2 um
 * 1/Zellfüllung gestreckt (plus 1,06 Hüllkurven-Faktor); der Kontaktschatten
 * gehört aber zur FIGUR, nicht zum transparenten Planenrand. Ohne diese
 * Rückrechnung wuchs die Ellipse um 1/fill: centipede 8,5× (3,17 m), bat 4,8×
 * (5,32 m) unter einem 1,0-m-Tier — Reviewer-Befund zu `contactShadowScale(h)`.
 * `compensated = false` (Mock/Fallback, `o.h`-Override) ⇒ unverändert.
 */
export function billboardShadowHeightM(
  quadHeightM: number, contentFill: number, compensated: boolean,
): number {
  if (!compensated) return quadHeightM;
  const fill = Number.isFinite(contentFill) && contentFill > 0 ? Math.max(0.05, contentFill) : 1;
  return (quadHeightM * fill) / ENEMY_ENVELOPE_TARGET_FACTOR;
}

/**
 * Rein (Reviewer-R2): Alpha-BBox EINER Atlas-Zelle aus dem RGBA8-Byte-Puffer
 * des Bakes messen. `cellCol`/`cellRow` sind ABSOLUTE Zell-Koordinaten im
 * Atlas, `cell` die Zellkante in px. Rückgabe:
 *   fill          = sichtbare Körperhöhe / Zellhöhe (0..1, 0 = leer)
 *   bottomPadFrac = leere Zeilen unter dem Körper / Zellhöhe
 * Bewusst frei von WebGL, damit der Byte-Scan (und die Falle „Blockkante statt
 * Zellkante“ — WIP-Fehler, der alle Klassen 4× zu groß skalierte) als reine
 * Funktion getestet werden kann. `alphaThreshold` ist die Byte-Schwelle
 * „zählt als Inhalt“: Default 8 wie im Bake-Pfad; `computeContentFill` misst
 * mit BILLBOARD_ALPHA_TEST_BYTE (127), also der Schwelle, ab der der Shader
 * das Texel tatsaechlich zeichnet (K3 dieser Lane).
 */
export function measureCellContent(
  data: ArrayLike<number>, width: number, cellCol: number, cellRow: number, cell: number,
  alphaThreshold = 8,
): { fill: number; bottomPadFrac: number } {
  const ox = cellCol * cell;
  const oy = cellRow * cell;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < cell; y++) {
    const row = oy + y;
    let hit = false;
    for (let x = 0; x < cell; x++) {
      if (data[(row * width + ox + x) * 4 + 3] > alphaThreshold) { hit = true; break; }
    }
    if (hit) {
      if (top < 0) top = row;
      bottom = row;
    }
  }
  if (top < 0) return { fill: 0, bottomPadFrac: 0 };
  return {
    fill: (bottom - top + 1) / cell,
    bottomPadFrac: (oy + cell - (bottom + 1)) / cell,
  };
}
/**
 * Rein (Test K4-Nachbesserung): Fußpunkt-Ausgleich. Die Billboard-Plane hängt
 * an ihren FÜSSEN (`geo.translate(0, 0.5, 0)`, pos.y = Boden), die Zelle ist
 * unten aber nicht immer voll: der sichtbare Körper beginnt `bottomPadFrac`
 * über dem Plane-Boden. Nach der Füllungs-Kompensation (K2) wächst der
 * Bodenrand mit — AD-Befund #28203: bat 1,40 m, centipede 0,83 m über Grund.
 * Rückgabe = Betrag, um den die Plane nach UNTEN gesetzt wird:
 *   Bodenklassen: sichtbarer Fuß exakt auf dem Boden.
 *   Flieger/Schweber (`hover`): der eingebackene Schwebe-Versatz
 *   (bottomPad · heightM, Stand vor K2) bleibt erhalten — ein Bodenkontakt
 *   wäre hier falsch (Rezepte `procFlyFlap`/`procHover`, Schatten-Ellipse am
 *   Boden).
 */
export function billboardGroundOffsetM(
  classHeightM: number,
  quadHeightM: number,
  bottomPadFrac: number,
  hover: boolean,
): number {
  const pad = Number.isFinite(bottomPadFrac) ? Math.min(1, Math.max(0, bottomPadFrac)) : 0;
  const ref = hover && Number.isFinite(classHeightM) ? Math.max(0, classHeightM) : 0;
  return pad * (quadHeightM - ref);
}

/**
 * Rein (Test K4): erwartete Billboard-Welthöhe für Sim-Typ `type` — die
 * heightM der Klasse (HEIGHT_BY_CLASS), nicht die hartkodierte Mock-Tabelle.
 * Nur wenn die Klasse unbekannt ist (null), fällt sie auf `fallbackH` zurück.
 */
export function billboardClassHeightM(
  type: number,
  fallbackH: number,
  typeClassIds: (string | null)[] = TYPE_CLASS_IDS,
  heights: ReadonlyMap<string, number> = HEIGHT_BY_CLASS,
): number {
  const cls = typeClassIds[type];
  const h = cls ? heights.get(cls) : undefined;
  return h ?? fallbackH;
}

/**
 * Kombinierten Atlas bauen; schlägt der Bake fehl (z. B. kein WebGL2 im
 * Kontext), fällt ALLES auf den Mock-Atlas zurück — Status-Flag `baked:false`,
 * kein Crash (Vertrag K2).
 */
function buildAtlasOrMock(classes: AtlasClassInput[]): BillboardAtlas {
  try {
    return buildBillboardAtlas(classes, TYPE_CLASS_IDS);
  } catch (e) {
    console.warn("[billboards] Atlas-Bake fehlgeschlagen, Mock-Fallback:", e);
    return {
      texture: makeEnemyAtlas(),
      status: { real: [], fallback: TYPE_CLASS_IDS.map((_, t) => `type${t}`), blocks: 1, baked: false },
      blockForType: (type) => Math.min(type, 3),
      // K1 (zielgroesse-klassen): Höhe aus der Klassen-heightM, nicht aus der
      // hartkodierten Typ-Tabelle (Klassen-Mapping-Bug).
      worldHeightForType: (type) => billboardClassHeightM(type, MOCK_TYPE_HEIGHT[type] ?? 1),
      isRealType: () => false,
    };
  }
}

/** Lädt ein Humanoid-Sheet (512²-Block) asynchron; Fehler → null (Fallback). */
async function loadSheetCanvas(classId: string): Promise<HTMLCanvasElement | null> {
  try {
    const img = new Image();
    img.src = `/v2/enemies/${classId}/atlas.png`;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 512;
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    // v3 M1: Fledermaus-Sheet war blutrot/rosa (las wie rote Splitter) — im
    // Lade-Pfad auf dunkles Blaugrau umfaerben (Alpha/Silhouette unveraendert,
    // Datei/Manifest bleiben bitgleich).
    if (classId === "bat") {
      const id = ctx.getImageData(0, 0, cv.width, cv.height);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        d[i] = Math.round(l * 0.52);
        d[i + 1] = Math.round(l * 0.62);
        d[i + 2] = Math.round(l * 0.78);
      }
      ctx.putImageData(id, 0, 0);
    }
    return cv;
  } catch (e) {
    console.warn(`[billboards] Sheet /v2/enemies/${classId}/atlas.png nicht ladbar, Mock-Fallback:`, e);
    return null;
  }
}

export const BILLBOARD_VERT = /* glsl */ `
attribute vec3 aData; // block, frame, facing
attribute vec2 aAnim; // v3-Figur: x = Trefferblitz 0..1, y = Tod 0..1
uniform float uTime;
varying vec2 vUv;
varying vec3 vData;
varying vec2 vAnim;
varying float vNdcY; // Screen-Y in NDC (diese Lane K2: DOF-Randband-Spiegel)
void main() {
  vUv = uv;
  vData = aData;
  vAnim = aAnim;
  vec3 p = position;
  // v3-Figur: Todes-Kollaps (in die Knie, breiter, nach hinten kippen)
  float death = clamp(aAnim.y, 0.0, 1.0);
  float dy = death * death * (3.0 - 2.0 * death);
  p.y *= (1.0 - 0.82 * dy);
  p.x *= (1.0 + 0.35 * dy);
  p.z += 0.30 * dy;
  // v3-Figur: Treffer-Ruck (kurzer seitlicher Auslenk-Ruck, gestaucht)
  float hit = clamp(aAnim.x, 0.0, 1.0);
  p.x += sin(uTime * 78.0 + instanceMatrix[3].x * 3.1) * 0.06 * hit;
  p.y *= (1.0 - 0.10 * hit);
  vec4 world = instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * world;
  vNdcY = gl_Position.y / gl_Position.w; // NDC-y je Vertex (varying-Interpolation perspektivkorrekt)
}
`;

export const BILLBOARD_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uNormal; // Alpha-Bevel-Normale (gebacken, gleiche Layout-UV)
uniform float uBlocks; // Blöcke pro Atlas-Kante (1 = nur Mock, 2 = 1024² …)
uniform vec3 uLantern; // Welt-Position der Laterne
uniform vec3 uMoonDir; // Richtung zum Mond (Spiegel lights.ts MOON_DIR)
uniform float uTime;
uniform vec4 uWispLights[${WISP_LIGHT_COUNT}]; // xyz Position, w Intensität (0..1) — referenzgeteilt mit lights.ts
uniform float uWispRadius;
uniform vec4 uPilzLights[${PILZ_LIGHT_COUNT}]; // xyz Position, w Faktor (0..1) — referenzgeteilt mit lights.ts
uniform float uPilzRadius;
uniform float uClassLuma[${BILLBOARD_CLASS_LUMA_MAX}]; // Albedo-Luma je Atlas-Block (0..1 sRGB)
uniform float uClassThresh; // Schwelle dunkel/hell aus der Verteilung (2-Means log)
uniform float uNightClassLift[${BILLBOARD_CLASS_LUMA_MAX}]; // Nacht-Koerper-Lift je Block (1,0 = bytegleich)
uniform float uRimClassGain[${BILLBOARD_CLASS_LUMA_MAX}]; // Saum-Gain je Block (1,0 = bytegleich)
varying vec2 vUv;
varying vec3 vData; // block, frame, facing
varying vec2 vAnim; // v3-Figur: Trefferblitz, Tod
varying float vNdcY; // Screen-Y in NDC (diese Lane K2: DOF-Randband-Spiegel)
// vWorld wird im Konstruktor vorangestellt (Laterne in Welt-Metern).

void main() {
  float block = vData.x;
  float frame = vData.y;
  float facing = vData.z;

  // Kombinierter Atlas: Klassen-Block (4 Frames × 4 Richtungen), Zellen
  // ${CELL}². Reihe im Block = facing mod 4 (0 vorne, 1 Seite, 2 hinten, 3
  // Seite gespiegelt); facing >= 4 flippt horizontal wie im Mock-Atlas.
  float dir = mod(facing, ${ATLAS_DIRS}.0);
  vec2 blockXY = vec2(mod(block, uBlocks), floor(block / uBlocks));
  vec2 cellPx = blockXY * ${ATLAS_COLS}.0 + vec2(frame, dir);
  float edge = uBlocks * ${ATLAS_COLS}.0; // Atlas-Kante in ZELLEN (UV-Mathematik wie bisher)
  float mx = facing >= 4.0 ? (1.0 - vUv.x) : vUv.x;
  // flipY=false → Canvas-Zeile 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec2 uvCell = cellPx / edge + vec2(mx, 1.0 - vUv.y) / edge;
  vec4 c = texture2D(uAtlas, uvCell);
  // Weiche Deckung ueber fwidth (alphaToCoverage): Haare/Mantelsaum/Kreuze
  // werden an der Kante gedeckt statt hart ausgestanzt.
  float lfCov = smoothstep(${BILLBOARD_ALPHA_TEST.toFixed(2)}, ${BILLBOARD_ALPHA_TEST.toFixed(2)} + max(fwidth(c.a), 1e-4), c.a);
  if (lfCov <= 0.0) discard;

  // Bevel-Normale (K2): Silhouetten-Kanten kippen zur Außenseite → Laterne/
  // Mond treffen die zugewandte Seite (Zielbild: Licht-Seite + Schattenseite).
  // K1 (r2): facing >= 4 spiegelt die Atlas-Zelle horizontal (mx = 1-vUv.x),
  // damit auch die Bevel-Normale — die x-Komponente muss mitspiegeln, sonst
  // liegt der Saum bei den gespiegelten Facings auf der Schattenseite
  // (K1-Befund: facings 4-7 iso-Schwerpunkt links statt rechts).
  float lfMirror = facing >= 4.0 ? -1.0 : 1.0;
  vec3 n = normalize(texture2D(uNormal, uvCell).xyz * 2.0 - 1.0);
  n.x *= lfMirror;

  // Mond: kühle Wrap-Basis (half-lambert, Muster bosses.ts — nur gelesen),
  // ${BILLBOARD_TOON_STEPS} Toon-Stufen (hart gepinnt, §6.2).
  float ndl = clamp(dot(n, uMoonDir) * 0.5 + 0.5, 0.0, 1.0);
  float light = 0.3 + 0.4 * ndl;
  light = floor(light * ${BILLBOARD_TOON_STEPS}.0 + 0.5) / ${BILLBOARD_TOON_STEPS}.0;

  // Laterne (K2): derselbe Boden-Lichtkreis wie das Terrain — R
  // ${BILLBOARD_LANTERN_RADIUS} m quadratischer Ease-out × Gain ${BILLBOARD_LANTERN_GAIN}
  // (boden-licht-Lane; Figuren am Kreisrand bekommen nur Mondlicht). Horizontale
  // Distanz (Pool-Metrik), die Bevel-Normale kippt die Lichtseite.
  vec3 d = uLantern - vWorld;
  float distH = length(d.xz);
  float t = max(0.0, 1.0 - distH / ${BILLBOARD_LANTERN_RADIUS});
  float lndl = clamp(dot(n, normalize(d + vec3(0.0, 0.001, 0.0))) * 0.6 + 0.4, 0.0, 1.0);
  float lantern = t * t * ${BILLBOARD_LANTERN_GAIN} * lndl;
  float lightAll = clamp(light + lantern, 0.0, 1.3);

  // warm nahe Laterne, kühl in der Ferne
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  vec3 col = pow(c.rgb, vec3(2.2)) * lightAll * tint; // Palette → linear (Post macht 1/2.2)
  // K1 (h4, klassenbedingter Lift): Albedo-Luma der KLASSE aus dem Atlas
  // (CPU-Mittel je Block, uClassLuma) gegen die datengetriebene Schwelle
  // (2-Means auf log, uClassThresh). Nur dunkle Klassen werden aufgehellt —
  // helle Klassen bleiben bytegleich (behebt den innerStd-Verlust der h3:
  // skeleton 34,8→26,2, wisp 20,3→17,3).
  float lfClassLuma = uClassLuma[int(clamp(block + 0.5, 0.0, ${(BILLBOARD_CLASS_LUMA_MAX - 1).toFixed(1)}))];
  float lfClassDark = 0.0;
  if (uClassThresh > 0.0) {
    lfClassDark = 1.0 - smoothstep(uClassThresh, uClassThresh * ${(1 + BILLBOARD_CLASS_THRESHOLD_SPAN).toFixed(2)}, lfClassLuma);
  }
  // AD-Korrektur 3 (h3 K3) + Runde 2: Laternenlicht auf die Figur — NUR Farbton
  // (warm) innerhalb des BESTEHENDEN Kreises (Radius 2,45 m unveraendert) und nur
  // auf dunklen Klassen (helle bytegleich). Runde 2 hat den Warm-Anteil von 0,60
  // auf 0,25 zurueckgenommen und weniger gesaettigt (AD: "Saum wird pink/magenta
  // statt kuehl", "Hue kippt") — der Koerper selbst traegt jetzt den Klassen-Lift.
  float lfLampWarm = clamp(lantern * 5.0, 0.0, 0.25) * lfClassDark;
  col = mix(col, col * vec3(1.12, 1.0, 0.84), lfLampWarm);
  // Nacht-Floor-Basis (Vorgaenger-Lane): Körper-Luma VOR dem Klassen-Lift.
  float lfBaseLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // K1 (h4) + AD-Runde 2 (K4): multiplikativer Klassen-Lift, Faktor 3,2 fuer
  // dunkle Klassen (Albedo unter der datengetriebenen Schwelle), helle exakt
  // 1,0. Ein Faktor erhaelt die inneren Luma-Abstaende (innerStd) und bleibt
  // mit ~0,10 linear unter der Post-Schulter (0,258) — kein Clip, kein Neon,
  // keine Ganzkoerper-Aufhellung ueber Ring+25 (Messung nachher2/nachher3).
  float lfBand = smoothstep(${BILLBOARD_DOF_BAND_SHARP_NDC.toFixed(2)}, ${BILLBOARD_DOF_BAND_FULL_NDC.toFixed(2)}, abs(vNdcY));
  float lfDarkLift = 1.0 + (${BILLBOARD_CLASS_DARK_FACTOR.toFixed(1)}
    * (1.0 + ${BILLBOARD_CLASS_DOF_LIFT.toFixed(2)} * lfBand) - 1.0) * lfClassDark;
  // G4-Sicherung (greift im Messband nicht): kein Pixel ueber 140/255 linear.
  lfDarkLift = min(lfDarkLift, max(1.0, ${BILLBOARD_CLASS_LIFT_CEIL_LUMA.toFixed(4)} / max(lfBaseLuma, 0.0001)));
  col *= lfDarkLift;
  // Nacht-Kontrast je Klasse (Lane m11-render3d-horror-nacht-kontrast, K1):
  // Tabelle BILLBOARD_NIGHT_CLASS_LIFT als SSOT. Fuer jede Klasse ausser horror
  // ist der Block-Wert exakt 1.0 => mix(1,1,knee) = 1 => col bytegleich.
  // Das Luma-Knie haelt Akzent-Pixel (Augen) aus dem Lift: Koerper (lfBaseLuma
  // ~0,009) voll, Akzente (>= 0.14) gar nicht, dazwischen weich.
  // max(1.0, …) schuetzt gegen einen Tabellenwert < 1 (Abdunkeln): Lift ist
  // ausschliesslich positiv, nie eine Daempfung.
  float lfNightLift = max(1.0, uNightClassLift[int(clamp(block + 0.5, 0.0, ${(BILLBOARD_CLASS_LUMA_MAX - 1).toFixed(1)}))]);
  float lfNightKnee = 1.0 - smoothstep(${BILLBOARD_NIGHT_CLASS_KNEE_LO.toFixed(2)}, ${BILLBOARD_NIGHT_CLASS_KNEE_HI.toFixed(2)}, lfBaseLuma);
  // G4-Sicherung wie beim Klassen-Darklift: Restkopffreiheit bis 140/255 linear
  // (col ist bereits mit lfDarkLift skaliert) — horror faellt damit nie ins Neon.
  float lfNightHead = ${BILLBOARD_CLASS_LIFT_CEIL_LUMA.toFixed(4)} / max(lfBaseLuma * lfDarkLift, 0.0001);
  lfNightLift = min(lfNightLift, max(1.0, lfNightHead));
  col *= mix(1.0, lfNightLift, lfNightKnee);
  // AD-Runde 2 (K4): der fruehere Laternen-MINDEST-Lift (Ziel 0,05 linear,
  // also sRGB 61) ist durch den Klassen-Lift (Ziel 77…88) abgeloest — er wuerde
  // den Koerper im Laternenkreis ueber den Zielkorridor schieben (0,089 + 0,038
  // linear = sRGB 100 > Ring+25). Entfernt; Radius/Reichweite unveraendert.

  // Kühles Rand-Rim NUR außerhalb des Laternenkreises (K2, Nicht-Elites —
  // Elite-Rim bleibt eliteRim.ts): Alpha-Kante (4 Nachbarn), dezenter Zusatz,
  // kein Glow-Rahmen (Zielbild zeigt Silhouetten).
  float rimF = smoothstep(${BILLBOARD_LANTERN_RADIUS}, ${(BILLBOARD_LANTERN_RADIUS + BILLBOARD_RIM_EDGE_M).toFixed(2)}, distH);
  float texel = 1.0 / (uBlocks * ${(CELL * ATLAS_COLS)}.0); // EIN Atlas-Texel in UV
  float aL = texture2D(uAtlas, uvCell + vec2(-texel, 0.0)).a;
  float aR = texture2D(uAtlas, uvCell + vec2(texel, 0.0)).a;
  float aU = texture2D(uAtlas, uvCell + vec2(0.0, texel)).a;
  float aD = texture2D(uAtlas, uvCell + vec2(0.0, -texel)).a;
  float isEdge = (aL < 0.5 || aR < 0.5 || aU < 0.5 || aD < 0.5) ? 1.0 : 0.0;
  // 2-px-Rim im DOF-Randband (diese Lane K2): zweite Kanten-Ringe bei ±2 Texel —
  // die post.ts-DOF-Bande wäscht 1-px-Konturen am oberen/unteren Bildrand aus
  // (K1: dSep rand/mitte 0.77/0.64/0.94); 2 px überleben die Unschärfe. Das
  // Band ist der GESPIEGELTE post.ts-Tilt-Shift (0.24/0.46 UV → 0.48/0.92 NDC):
  // bandF = 0 im Fokus-Band → edgeDraw = max(isEdge, 0·isEdge2) = isEdge EXAKT
  // (Feldmitte bytegleich, Erhalt-Pflicht); 1 im voll unscharfen Band.
  float aL2 = texture2D(uAtlas, uvCell + vec2(-2.0 * texel, 0.0)).a;
  float aR2 = texture2D(uAtlas, uvCell + vec2(2.0 * texel, 0.0)).a;
  float aU2 = texture2D(uAtlas, uvCell + vec2(0.0, 2.0 * texel)).a;
  float aD2 = texture2D(uAtlas, uvCell + vec2(0.0, -2.0 * texel)).a;
  float isEdge2 = (aL2 < 0.5 || aR2 < 0.5 || aU2 < 0.5 || aD2 < 0.5) ? 1.0 : 0.0;
  // Vertrag nachtsilhouette-dof-rand (Test pinnt genau diese Zeile): der
  // Rim-Band-Faktor bleibt die eigene smoothstep-Formel; lfBand oben ist nur
  // der Klassen-Lift-Zusatz (gleiche Grenzen, doppelt berechnet = 2 FLOPs).
  float bandF = smoothstep(${BILLBOARD_DOF_BAND_SHARP_NDC.toFixed(2)}, ${BILLBOARD_DOF_BAND_FULL_NDC.toFixed(2)}, abs(vNdcY));
  float edgeDraw = max(isEdge, bandF * isEdge2);
  // K2 (diese Lane): Richtungsmaske des Saums — nur die Lichtseite traegt
  // Saum, Schattenseite und Innenkanten bleiben frei. Die Laternenrichtung
  // wird horizontal auf die Kamera-Rechts-Achse projiziert (viewMatrix[0] =
  // Welt-Rechts; Sprite-x = Kamera-Rechts), Höhe aus d.y. Bei flachen/runden
  // Bevel-Normalen (|n.y| > 0,75, z. B. treant-Kappen) richtet die Sprite-x-Lage
  // gegen die Laterne (AD-Punkt 2); sonst die Bevel-Normale. Gilt fuer ALLE
  // Rim-Terme: sonst bliebe der alte rundum-gleiche Cool-Saum auf der
  // Schattenseite stehen (K0: 42-46 % Schattenanteil).
  // K1 (r2): Die Laternenrichtung kommt aus der INSTANZ-Mitte (vCenter), nicht
  // aus vWorld: vorher lief d = uLantern - vWorld ueber das ganze Billboard-
  // Quadrat, dadurch kippte lfLightX von der linken zur rechten Kante und die
  // Normalseite wurde unscharf (K0-iso: 57,9 % Schattenanteil). distH bleibt
  // pixelweise (Lichtfalloff ueber den Koerper), nur die Richtung ist konstant.
  vec3 lfToLamp = uLantern - vCenter;
  vec2 lfDirH = lfToLamp.xz / max(length(lfToLamp.xz), 1e-4);
  vec3 lfCamRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  float lfLightX = dot(lfDirH, lfCamRight.xz);
  float lfLightY = clamp(lfToLamp.y / max(length(lfToLamp), 1e-3), -0.5, 0.5);
  float lfSide = clamp(dot(n.xy, normalize(vec2(lfLightX, lfLightY) + vec2(1e-5))) * 0.5 + 0.5, 0.0, 1.0);
  // K1-Fix: die Richtung ist POSITIONAL (sprite-x gegen die Laterne) — das ist
  // die Metrik, die der AD als "Licht kommt von der Laterne" liest, und sie
  // bleibt auch fuer gespiegelte Facings in Screen-Richtung korrekt. Die
  // Bevel-Normale entscheidet nur im Totband |lfLightX| < 0,02 (Laterne fast
  // senkrecht, Position unbrauchbar). Vorher (1 - smoothstep-Kappenfenster)
  // war die Normale auf den Seitenkanten aktiv und das Bild beidseitig.
  float lfCapBand = smoothstep(0.005, 0.02, abs(lfLightX));
  float lfRimSideCap = clamp((vUv.x - 0.5) * lfLightX * 10.0 + 0.5, 0.0, 1.0);
  float lfRimSide = mix(lfSide, lfRimSideCap, lfCapBand);
  // K1-Fix: kein Saum an abwaerts gerichteten Normalen (Fussunterseite,
  // AD-Punkt c) — weiches Band -0,20 .. -0,10, darunter exakt 0.
  float lfUpFade = smoothstep(-0.20, -0.10, n.y);
  float lfRimMask = smoothstep(${BILLBOARD_RIM_SIDE_LO.toFixed(2)}, ${BILLBOARD_RIM_SIDE_HI.toFixed(2)}, lfRimSide) * lfUpFade;
  col += rimF * edgeDraw * vec3(${BILLBOARD_RIM_COLOR[0]}, ${BILLBOARD_RIM_COLOR[1]}, ${BILLBOARD_RIM_COLOR[2]}) * ${BILLBOARD_RIM_STRENGTH} * lfRimMask;
  // Nacht-Kontur-Rim (Vorgänger-Lane K2): Zusatz zur Basis-Rim-Stärke — trägt die
  // Abhebung, während der Floor die Körper anhebt (rimF = 0 im Laternenkreis
  // → dort bytegleich, Erhalt-Pflicht Licht-Lane). Im Randband ebenfalls 2 px.
  col += rimF * edgeDraw * vec3(${BILLBOARD_RIM_COLOR[0]}, ${BILLBOARD_RIM_COLOR[1]}, ${BILLBOARD_RIM_COLOR[2]}) * ${BILLBOARD_NIGHT_RIM_STRENGTH} * lfRimMask;
  // AD-Korrektur 1 (diese Lane K3): 1-px-Mond-Key-Rand NUR auf der
  // mondzugewandten Alpha-Kante (Bevel-Normale, ndl > 0,5), ∝ rimF => im
  // Laternenkreis exakt 0. Kein Koerper-Grundlicht mehr (H1 ersetzt).
  float lfKeySide = smoothstep(0.5, 0.8, clamp(dot(n, uMoonDir) * 0.5 + 0.5, 0.0, 1.0));
  // K1 (h4): Key-Rand nur auf Klassen mit dunkler Albedo (helle bytegleich).
  float lfKeyDark = lfClassDark;
  // Vertrag nachtsilhouette-dof-rand: Rim-Terme zeichnen edgeDraw (1 px im
  // Fokus-Band, 2 px im DOF-Band), nicht isEdge — sonst Test-FAIL.
  // K1 (r2, Reviewer-Punkt 1): der Mond-Key ist bereits ueber lfKeySide auf
  // uMoonDir gerichtet und wird NICHT mehr mit der Laternen-Maske (lfRimMask)
  // gegated — sonst war der Mond-Rim auf der mondzugewandten Kante 0, sobald
  // der Held auf der Mondschattenseite stand (physikalisch invertiert).
  col += rimF * edgeDraw * lfKeySide * lfKeyDark * vec3(${BILLBOARD_RIM_COLOR[0]}, ${BILLBOARD_RIM_COLOR[1]}, ${BILLBOARD_RIM_COLOR[2]}) * ${BILLBOARD_MOON_KEY_STRENGTH.toFixed(2)};
  // Nacht-Mindest-Luma-Floor (diese Lane K2): liftet nur fast schwarze Körper
  // (∝ rimF, nur außerhalb des Laternenkreises; helle Pixel bytegleich).
  col += rimF * max(0.0, ${BILLBOARD_NIGHT_FLOOR_LUMA.toFixed(4)} - lfBaseLuma)
    * vec3(${BILLBOARD_NIGHT_FLOOR_TINT.map((v) => v.toFixed(2)).join(", ")});
  // Kontur-Lift sehr dunkler Klassen (Lane gegner-kante-und-groesse, K5):
  // luma-gekoppelt statt rimF-gekoppelt — greift auch IM Laternenkreis, wo der
  // Rim oben exakt 0 ist. 1-2 Texel; ab lfBaseLuma >= HI exakt 0 (helle Klassen),
  // im Uebergang nur ein abklingender 1-Texel-Ring (AD-R2: +1,1 Luma im Mittel).
  // Gerichteter Farbverlauf (Vorlane K1): Lichtseite warm ~#c8875a, Schattenseite
  // Steel. K2 (r2, AD-Punkt b/c): der Warm-Anteil haengt an der EFFEKTIVEN
  // Seite inkl. Kappenfenster (lfRimSide) — vorher nur an lfSide, dadurch
  // blieb der Kappensaum mit n.xy ~ 0 auf Steel (r−b +5..-17). Der Warm-Anteil
  // klingt ausserhalb des Laternenkreises aus (Steel bleibt).
  float lfWarmT = clamp((lfRimSide - 0.45) / 0.40, 0.0, 1.0);
  float lfWarmW = (lfWarmT * lfWarmT * (3.0 - 2.0 * lfWarmT))
    * (1.0 - smoothstep(${BILLBOARD_LANTERN_RADIUS}, ${(BILLBOARD_LANTERN_RADIUS + BILLBOARD_RIM_WARM_FADE_M).toFixed(2)}, distH));
  vec3 lfRimCol = mix(
    vec3(${BILLBOARD_RIM_STEEL_COLOR.map((v) => v.toFixed(3)).join(", ")}),
    vec3(${BILLBOARD_RIM_WARM_COLOR.map((v) => v.toFixed(3)).join(", ")}),
    lfWarmW);
  // K1 (diese Lane): Saum-Gain je Klasse. Default exakt 1,0 (x*1.0 === x):
  // Kontrollklassen bleiben bytegleich, nur treant bekommt einen eigenen Wert.
  float lfRimGain = uRimClassGain[int(clamp(block + 0.5, 0.0, ${(BILLBOARD_CLASS_LUMA_MAX - 1).toFixed(1)}))];
  float lfDarkEdge = 1.0 - smoothstep(${BILLBOARD_DARK_EDGE_LUMA_LO.toFixed(3)}, ${BILLBOARD_DARK_EDGE_LUMA_HI.toFixed(3)}, lfBaseLuma);
  col += lfDarkEdge * max(isEdge, ${BILLBOARD_DARK_EDGE_RING2.toFixed(2)} * isEdge2)
    * lfRimCol * ${BILLBOARD_DARK_EDGE_STRENGTH.toFixed(3)} * lfRimGain * lfRimMask;

  // Türkis Licht-Pools (diese Lane K2): dieselben Pool-Uniforms wie der
  // Terrain-Pool (lights.ts WISP_GLSL/PILZ_GLSL — referenzgeteilt über
  // bindWispUniforms(), kein zweiter Licht-Modellpfad). Falloff/Stärke 1:1
  // aus dem Terrain-Wrap; zusätzlich Dunkel-Pixel-Kompensation (additiv ∝
  // (1−Luma), Muster PILZ-Gegenkoppelung) — K1-Befund: multiplikativer Tint
  // allein liest auf dunklen Billboard-Pixeln kaum. GUARD: außerhalb beider
  // Radien (lfWf = 0 UND lfPzF = 0) läuft der Originale-Pfad BYTEGLEICH
  // weiter (Branch statt Mix-Arithmetik).
  float lfWf = 0.0;
  ${Array.from({ length: WISP_LIGHT_COUNT }, (_, i) => `
  lfWf += uWispLights[${i}].w * (1.0 - smoothstep(0.0, uWispRadius, length(vWorld - uWispLights[${i}].xyz)));`).join("\n")}
  lfWf = min(lfWf, 1.0);
  float lfPzF = 0.0;
  ${Array.from({ length: PILZ_LIGHT_COUNT }, (_, i) => `
  { float lfQ = max(0.0, 1.0 - length(vWorld - uPilzLights[${i}].xyz) / uPilzRadius);
  lfPzF += uPilzLights[${i}].w * lfQ * lfQ; }`).join("\n")}
  lfPzF = min(lfPzF, 1.0);
  if (lfWf > 0.0 || lfPzF > 0.0) {
    float lfLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    // WISP-Pool (Formel = WISP_GLSL, Stärke WISP_LIGHT_GAIN/ADD):
    col = col * (1.0 + ${WISP_LIGHT_GAIN.toFixed(2)} * lfWf)
        * mix(vec3(1.0), vec3(${WISP_LIGHT_TINT.map((v) => v.toFixed(2)).join(", ")}), lfWf)
      + vec3(${WISP_LIGHT_TINT.map((v) => v.toFixed(2)).join(", ")}) * lfWf
        * (${WISP_LIGHT_ADD.toFixed(2)} + ${BILLBOARD_WISP_DARK_ADD.toFixed(2)} * (1.0 - clamp(lfLuma, 0.0, 1.0)));
    // Pilz-Pool (Formel = PILZ_GLSL, Luma-Gegenkoppelung lfPzK):
    float lfPzK = lfPzF * (1.0 - clamp(lfLuma * 1.6, 0.0, 1.0));
    col = col * (1.0 + 0.4 * lfPzK) * mix(vec3(1.0), vec3(0.8, 1.15, 1.1), lfPzK)
      + vec3(0.25, 0.85, 0.78) * lfPzK * 0.55;
  }
  // v3-Figur: Trefferblitz (warmer Aufheller) und Todes-Ausblendung.
  col = mix(col, vec3(1.0, 0.82, 0.55), clamp(vAnim.x * 0.55, 0.0, 0.55));
  col *= mix(1.0, 0.22, clamp(vAnim.y, 0.0, 1.0));
  gl_FragColor = vec4(col, lfCov);
}
`;

/**
 * K2: Bevel-Normal-Atlas aus dem Albedo-Atlas backen (gleiche Kanten-Größe,
 * gleiche Zellen): Alpha-Sobel je Zelle (an Zellgrenzen geklemmt, kein Blutens
 * in Nachbarzellen) → bevelNormalRGBA. Keine /v2/enemies/<id>/atlas_normal.png
 * (Befund K2) — das Alpha selbst liefert die Silhouetten-Bevels; Interior
 * bleibt flach (Front-Normale). Fehlbräuchlicher Quell-Zugriff → null (Shader-
 * Fallback über uHasNormal … hier stattdessen: 1×1 flache Normale).
 */
export function buildBevelNormalTexture(albedo: THREE.Texture): THREE.Texture {
  const img = albedo.image as
    | { data?: Uint8Array; width?: number; height?: number }
    | HTMLCanvasElement
    | undefined;
  let w = 0;
  let h = 0;
  let src: Uint8Array | null = null;
  if (img && "data" in img && img.data) {
    src = img.data;
    w = img.width ?? 0;
    h = img.height ?? 0;
  } else if (img && "getContext" in img) {
    const ctx2d = img.getContext("2d");
    if (ctx2d) {
      const id = ctx2d.getImageData(0, 0, img.width, img.height);
      src = new Uint8Array(id.data.buffer, id.data.byteOffset, id.data.byteLength);
      w = img.width;
      h = img.height;
    }
  }
  if (!src || w <= 0 || h <= 0) {
    const flat = new Uint8Array([128, 128, 255, 255]); // Front-Normale
    const tex = new THREE.DataTexture(flat, 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  }
  const cell = CELL; // Zellen-Kante px (Zellgrenzen sauber halten)
  const out = new Uint8Array(w * h * 4);
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const cellX = cx % cell;
      const cellY = cy % cell;
      const a = (x: number, y: number): number => {
        const cl = Math.min(cell - 1, Math.max(0, x));
        const rw = Math.min(cell - 1, Math.max(0, y));
        return src![((cy - cellY + rw) * w + (cx - cellX + cl)) * 4 + 3] / 255;
      };
      // Sobel 3×3 über Alpha (Zelle geklemmt): gx → rechts positiv
      const gx =
        (a(cellX + 1, cellY - 1) + 2 * a(cellX + 1, cellY) + a(cellX + 1, cellY + 1) -
          a(cellX - 1, cellY - 1) - 2 * a(cellX - 1, cellY) - a(cellX - 1, cellY + 1)) / 8;
      // gy → unten positiv (Textur-y = Canvas-y)
      const gy =
        (a(cellX - 1, cellY + 1) + 2 * a(cellX, cellY + 1) + a(cellX + 1, cellY + 1) -
          a(cellX - 1, cellY - 1) - 2 * a(cellX, cellY - 1) - a(cellX + 1, cellY - 1)) / 8;
      const [r, g, b, al] = bevelNormalRGBA(gx, gy);
      const o = (cy * w + cx) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = al;
    }
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false; // gleicher Vertrag wie Albedo (Reihe 0 = oben)
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter; // Normale nie glätten (Toon-Stufen)
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class BillboardLayer {
  readonly mesh: THREE.InstancedMesh;
  readonly shadows: THREE.InstancedMesh;
  /** Atlas-Status: welche Typen echte Frames zeigen, welche auf Mock fallen.
   * Wird beim Sheet-Rebuild (async) getauscht — Hook liest live. */
  atlasStatus: BillboardAtlas["status"];
  private atlas: BillboardAtlas;
  private sheetsReady = false;
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly anim: THREE.InstancedBufferAttribute;
  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  /** Debug/Probe: Block/Facing aller Instanzen erzwingen (Beleg-Shots je Typ). */
  private blockOverride: number | null = null;
  private facingOverride: number | null = null;
  private readonly yRot = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0), Math.PI,
  );
  /** Muss 4: Kamera + Buffer-Höhe der letzten echten Renderung (onBeforeRender
   * des Billboard-Meshes) — ein Frame veraltet, in Sicht-/Weit-Shots aber
   * statisch; keine Allokation im Frame (Android-Regel). */
  private lastCamera: THREE.Camera | null = null;
  private lastBufferH = 0;
  // Debug-Hook (Lane m11-render3d-nachtsilhouette-dof-rand, K1): gepinnte
  // Instanzen für deterministische Mess-Probes (Gegner bewusst an den Bildrand
  // platzieren). null = normaler Sim-Pfad (bytegleich, Erhalt-Pflicht).
  private instanceOverride: BillboardInstanceOverride[] | null = null;
  /** Letzte SimView (Probe-Lese-Hook simView(), u.a. Typ-Ids + time-Freeze). */
  private lastSim: SimView | null = null;
  private readonly sizeScratch = new THREE.Vector2();
  /** K2: Szene-Referenz für die sparsame Uniform-Bind (Pools). */
  private readonly sceneRef: THREE.Scene;
  /** K2: Pools-Uniform an die Rig-SSOT gebunden (einmalig, danach fertig). */
  private wispBound = false;
  private wispBindAttempts = 0;
  /** K2 (Klassenband): max. Alpha-BBox-Höhe je Atlas-Block relativ zur Block-
   *  Kante (sichtbare Silhouetten-Hüllkurve über alle Frames × Richtungen). */
  private contentFillByBlock: number[] = [];
  /** K4b (Fußpunkt): tiefster leerer Bodenrand je Block (Max über die Frames). */
  private bottomPadByBlock: number[] = [];
  /** K4c (AD-Runde 1, Fusslinie): leerer Bodenrand je ZELLE (dir × frame,
   *  Index = dir*ATLAS_COLS+frame). Die Hüllkurven-Pose (K4b) stand als
   *  einzige exakt auf dem Boden; Lauf-/Idle-Posen mit anderem Bodenrand
   *  schwebten (ghoul F0 8,5-9,2 px, golem bis 11,5 px) oder sanken ein
   *  (gargoyle/scarecrow/cultist -3,1..-3,6 px). Der Offset wird deshalb je
   *  gezeichneter Zelle angewendet, nicht typ-global. */
  private bottomPadByCell: number[][] = [];
  /** K1 (h4): Albedo-Luma je Atlas-Block (sRGB 0..1, Alpha-Mittel) — Quelle
   *  der Klassen-Klassifikation dunkel/hell. */
  private classAlbedoByBlock: number[] = [];
  /** K1 (h4): datengetriebene Schwelle dunkel/hell (2-Means log); 0 = kein Lift. */
  private classAlbedoThreshold = 0;
  /** K1 (Nacht-Kontrast): Lift je Atlas-Block (1,0 = bytegleich). */
  private nightLiftByBlock: number[] = [];
  /** K1 (diese Lane): Saum-Gain je Atlas-Block (1,0 = bytegleich). */
  private rimGainByBlock: number[] = [];
  /** K4b: Flieger/Schweber je Block (Rezept-Animation procFlyFlap/procHover). */
  private hoverByBlock: boolean[] = [];
  /** K2 (Kante): zuletzt auf den harten Sampler gebrachte Atlas-Textur —
   *  Identitaets-Check im Frame (sprites.ts tauscht sie beim ASTC-Upgrade). */
  private lastHardenedTexture: THREE.Texture | null = null;

  constructor(sim: SimView, scene: THREE.Scene, skipAtlas = false) {
    this.sceneRef = scene;
    if (skipAtlas) {
      // Tablet mit v3-Figuren: die alten Pixel-Billboards sind ausgeblendet.
      // Kein 2304er-Atlas, keine Sheet-Downloads (spart VRAM und Ladezeit).
      const dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
      dummy.needsUpdate = true;
      this.atlas = {
        texture: dummy,
        status: { real: [], fallback: TYPE_CLASS_IDS.map((_, t) => `type${t}`), blocks: 1, baked: false },
        blockForType: () => 0,
        worldHeightForType: (type) => billboardClassHeightM(type, MOCK_TYPE_HEIGHT[type] ?? 1),
        isRealType: () => false,
      };
    } else {
      this.atlas = buildAtlasOrMock(REAL_CLASSES);
      hardenBillboardAtlasSampler(this.atlas.texture); // K2: harte Pixelkante
      this.lastHardenedTexture = this.atlas.texture;
      this.computeContentFill();
      this.computeNightLift(); // K1 (Nacht-Kontrast): Tabellen-Lift je Block
      this.computeRimGain(); // K1 (diese Lane): Saum-Gain je Block
    }
    this.atlasStatus = this.atlas.status;
    // Debug-/Probe-Hook (m11-render3d-billboard-probe.mjs liest den Status)
    this.publishAtlasHook();

    // Humanoid-Sheets asynchron binden (K2): fetch + decode → Rebuild des
    // kombinierten Atlas mit denselben Sampler-/Block-Verträgen. Bis dahin
    // laufen die Sheet-Klassen auf Mock-Fallback.
    if (!skipAtlas) void this.bindSheets();

    const geo = new THREE.PlaneGeometry(TYPE_ASPECT, 1);
    geo.translate(0, 0.5, 0); // Ursprung an den Füßen (§6.3)
    this.data = new THREE.InstancedBufferAttribute(
      new Float32Array(BILLBOARD_INSTANCE_CAPACITY * 3), 3,
    );
    geo.setAttribute("aData", this.data);
    this.anim = new THREE.InstancedBufferAttribute(
      new Float32Array(BILLBOARD_INSTANCE_CAPACITY * 2), 2,
    );
    geo.setAttribute("aAnim", this.anim);

    const material = new THREE.ShaderMaterial({
      vertexShader: BILLBOARD_VERT,
      fragmentShader: BILLBOARD_FRAG,
      alphaToCoverage: true,
      uniforms: {
        uAtlas: { value: this.atlas.texture },
        uNormal: { value: buildBevelNormalTexture(this.atlas.texture) },
        uBlocks: { value: this.atlas.status.blocks },
        uLantern: { value: new THREE.Vector3() },
        uMoonDir: { value: new THREE.Vector3(...BILLBOARD_MOON_DIR) },
        uTime: { value: 0 },
        // Türkis Licht-Pools (K2): Nullwert-Defaults = neutral (GUARD); die
        // echte Quelle kommt referenzgeteilt aus dem Rig (bindWispUniforms).
        uWispLights: {
          value: Array.from({ length: WISP_LIGHT_COUNT }, () => new THREE.Vector4(0, 0, 0, 0)),
        },
        uWispRadius: { value: WISP_LIGHT_RADIUS },
        uPilzLights: {
          value: Array.from({ length: PILZ_LIGHT_COUNT }, () => new THREE.Vector4(0, 0, 0, 0)),
        },
        uPilzRadius: { value: PILZ_LIGHT_RADIUS },
        // K1 (h4): Klassen-Albedo + datengetriebene Schwelle (siehe
        // computeContentFill; 0-Werte = unbekannt → kein Lift).
        uClassLuma: { value: this.classLumaUniformValues() },
        uClassThresh: { value: this.classAlbedoThreshold },
        // K1 (Nacht-Kontrast): Lift je Block; Default 1,0 = bytegleich.
        uNightClassLift: { value: this.nightLiftUniformValues() },
        // K1 (diese Lane): Saum-Gain je Block; Default 1,0 = bytegleich.
        uRimClassGain: { value: this.rimGainUniformValues() },
      },
    });
    // vWorld-Varying für Laterne: über onBeforeCompile nachrüsten
    material.vertexShader = `
      varying vec3 vWorld;
      varying vec3 vCenter;
      ${material.vertexShader.replace("gl_Position = projectionMatrix * modelViewMatrix * world;",
        "vWorld = (modelMatrix * world).xyz;\n  vCenter = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n  gl_Position = projectionMatrix * modelViewMatrix * world;")}
    `;
    material.fragmentShader = `varying vec3 vWorld;\nvarying vec3 vCenter;\n${material.fragmentShader}`;

    this.mesh = new THREE.InstancedMesh(geo, material, BILLBOARD_INSTANCE_CAPACITY);
    this.mesh.count = 0; // bis zum ersten update() nichts rendern (kein Geister-Render)
    this.mesh.frustumCulled = false; // Gegner können jederzeit sichtbar werden (v1-Lektion)
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    // Kontakt-Ellipsen
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: makeShadowTexture(),
      transparent: true,
      depthWrite: false,
    });
    this.shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, BILLBOARD_INSTANCE_CAPACITY);
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    scene.add(this.shadows);

    // Instanz-Zähler für Probe/Verify (K4: mesh.count wächst mit enemyCount)
    (window as unknown as Record<string, unknown>).__lf3dBillboards = {
      mesh: this.mesh,
      shadows: this.shadows,
      // Debug-Hook (diese Lane K1): gepinnte Instanzen für deterministische
      // Mess-Probes + Lese-Hook auf die letzte SimView (Typ-Ids, time-Freeze).
      // Beide ohne Nutzung = normales Verhalten (Erhalt-Pflicht).
      setInstanceOverride: (list: BillboardInstanceOverride[] | null) => {
        this.instanceOverride = list;
      },
      simView: () => this.lastSim,
      // K2 (Klassenband): Beleg-Hook für Probe/Test — Zell-Füllung + effektive
      // Billboard-Höhe (Quad-Scale) je Sim-Typ.
      contentFillForType: (type: number) => this.contentFillForType(type),
      billboardHeightForType: (type: number) => this.billboardHeightFor(type),
      // K0/K2 (Lane m11-assets-enforced-sheets-bind): Klassenhöhe direkt aus
      // dem Atlas-Lookup (SHEET_CLASSES-heightM bzw. Rezept-heightM) — der
      // Belegwert der Bindung, nicht die um Hüllkurve/Füllung skalierte
      // Quad-Höhe. Mess-Hook, kein Frame-Pfad.
      worldHeightForType: (type: number) => this.atlas.worldHeightForType(type),
      // K4b (Fußpunkt-Beleg): Bodenrand, Schwebe-Flag und effektive
      // Vertikal-Verschiebung je Sim-Typ.
      bottomPadForType: (type: number) => this.contentBottomPadForType(type),
      isHoverType: (type: number) => this.isHoverType(type),
      // K1 (h4): Klassen-Albedo + datengetriebene Schwelle (Probe/Test/AD-Beleg).
      classAlbedoForType: (type: number) => this.classAlbedoByBlock[this.atlas.blockForType(type)] ?? 0,
      classAlbedoThreshold: () => this.classAlbedoThreshold,
      // K1 (Nacht-Kontrast): Tabellen-Lift je Typ/Block (Probe + Test).
      nightLiftForType: (type: number) => this.nightLiftByBlock[this.atlas.blockForType(type)] ?? BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT,
      nightLiftForBlock: (block: number) => this.nightLiftByBlock[block] ?? BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT,
      // K1 (diese Lane): Saum-Gain je Typ/Block (Probe + Test, Mess-Hook).
      rimGainForType: (type: number) => this.rimGainByBlock[this.atlas.blockForType(type)] ?? BILLBOARD_RIM_CLASS_GAIN_DEFAULT,
      groundOffsetForType: (type: number) =>
        this.groundOffsetFor(type, this.billboardHeightFor(type)),
    };

    // Debug-Hook K1 (Block-0-Bug): Renderer erfassen, sobald der Billboard-Mesh
    // gezeichnet wird — damit kann die Probe den AtlasTexture-Inhalt IM
    // APP-KONTEXT dumpen (GPU-Truth) statt nur das CPU-Canvas.
    let capturedRenderer: THREE.WebGLRenderer | null = null;
    let capturedScene: THREE.Scene | null = null;
    let capturedCamera: THREE.Camera | null = null;
    this.mesh.onBeforeRender = (r, s, c) => {
      capturedRenderer = r as THREE.WebGLRenderer;
      capturedScene = s as THREE.Scene;
      capturedCamera = c as THREE.Camera;
      // Muss 4 (m11-render3d-billboard-fern-lesbar): Kamera + Buffer-Höhe für
      // die Distanz-Kopplung der min-Screen-Größe im nächsten update().
      this.lastCamera = c as THREE.Camera;
      (r as THREE.WebGLRenderer).getSize(this.sizeScratch);
      this.lastBufferH = this.sizeScratch.y;
    };
    (window as unknown as Record<string, unknown>).__lf3dBillboardAtlasDebug = {
      renderer: () => capturedRenderer,
      scene: () => capturedScene,
      camera: () => capturedCamera,
      THREE, // Probe braucht three im Page-Kontext (RT-Dump)
      setBlockOverride: (v: number | null) => {
        this.blockOverride = v;
      },
      setFacingOverride: (v: number | null) => {
        this.facingOverride = v;
      },
    };
  }

  /**
   * K2 (Klassenband): Alpha-BBox je Atlas-Zelle messen → maximale Füllhöhe je
   * Block (0..1, Hüllkurve über alle Frames × Richtungen). Quelle ist die
   * RGBA8-DataTexture des Bakes (vor einem evtl. ASTC-Upgrade; die Zahlen
   * bleiben danach gültig). Ohne Byte-Quelle (komprimierte Textur / Mock):
   * Füllung 1 = keine Kompensation (alter Stand, kein Crash).
   */
  private computeContentFill(): void {
    const blocks = this.atlas.status.blocks;
    const fills: number[] = new Array(blocks * blocks).fill(1);
    const pads: number[] = new Array(blocks * blocks).fill(0);
    const padsByCell: number[][] = new Array(blocks * blocks);
    this.hoverByBlock = this.hoverFlagsByBlock();
    const img = this.atlas.texture.image as
      | { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number }
      | undefined;
    if (!img?.data || !img.width || !img.height) {
      this.contentFillByBlock = fills;
      this.bottomPadByBlock = pads;
      this.bottomPadByCell = padsByCell.map(() => new Array(ATLAS_DIRS * ATLAS_COLS).fill(0));
      this.classAlbedoByBlock = new Array(blocks * blocks).fill(0);
      this.classAlbedoThreshold = 0; // kein Byte-Bild → kein Lift (alter Zustand)
      return;
    }
    const data = img.data;
    const width = img.width;
    const cell = CELL;
    const albedo: number[] = new Array(blocks * blocks).fill(0);
    // Die Plane zeigt GENAU EINE Zelle (CELL²) — die Füllhöhe ist relativ zur
    // Zellhöhe, nicht zur Block-Kante (4×4 Zellen). Fehler der ersten
    // Iteration: /blockEdge ergab ~0,25 und skalierte alle Klassen 4× zu groß.
    for (let b = 0; b < blocks * blocks; b++) {
      const bx = b % blocks;
      const by = Math.floor(b / blocks);
      let maxFrac = 0;
      let maxPad = 0;
      const cellPads: number[] = new Array(ATLAS_DIRS * ATLAS_COLS).fill(0);
      albedo[b] = measureBlockAlbedoLuma(data, width, blocks, b);
      // Richtungs-Achse ist ATLAS_DIRS (Shader-/Bake-Achse `mod(facing, ATLAS_DIRS)`),
      // nicht ATLAS_ROWS — heute beide 4, die Kopplung ist damit explizit.
      for (let dir = 0; dir < ATLAS_DIRS; dir++) {
        for (let frame = 0; frame < ATLAS_COLS; frame++) {
          const cellCol = bx * ATLAS_COLS + frame;
          const cellRow = by * ATLAS_ROWS + dir;
          const m = measureCellContent(data, width, cellCol, cellRow, cell, BILLBOARD_ALPHA_TEST_BYTE);
          // K4c: Bodenrand JEDER Zelle (auch der nicht-Hüllkurven-Posen) für
          // den Fusslinien-Offset der gezeichneten Pose.
          cellPads[dir * ATLAS_COLS + frame] = m.fill > 0 ? m.bottomPadFrac : 0;
          if (m.fill <= 0) continue;
          // Fußpunkt (K4b): Hüllkurven-Pose. Ihr Bodenrand dient als Fallback
          // und für Flieger (eingebackene Schwebehöhe). Bodenklassen nehmen
          // seit K4c den Bodenrand ihrer GEZEICHNETEN Zelle (cellPads) —
          // sonst schweben/sinken die übrigen Anim-Posen (AD-Runde 1).
          if (m.fill > maxFrac) {
            maxFrac = m.fill;
            maxPad = m.bottomPadFrac;
          }
        }
      }
      fills[b] = maxFrac;
      pads[b] = maxPad;
      padsByCell[b] = cellPads;
    }
    this.contentFillByBlock = fills;
    this.bottomPadByBlock = pads;
    this.bottomPadByCell = padsByCell;
    // K1 (h4): Klassen-Albedo + datengetriebene Schwelle (nur echte Klassen-
    // bloecke, nicht die Mock-Bloecke; jeder Block einmal).
    this.classAlbedoByBlock = albedo;
    const realLumas: number[] = [];
    const seen = new Set<number>();
    for (let t = 0; t < TYPE_CLASS_IDS.length; t++) {
      if (!this.atlas.isRealType(t)) continue;
      const block = this.atlas.blockForType(t);
      if (seen.has(block)) continue;
      seen.add(block);
      const l = albedo[block];
      if (l > 0) realLumas.push(l);
    }
    this.classAlbedoThreshold = billboardClassAlbedoThreshold(realLumas);
  }

  /** K1 (h4): Uniform-Werte des Klassen-Albedo-Arrays (Länge MAX, Rest 0). */
  private classLumaUniformValues(): Float32Array {
    const out = new Float32Array(BILLBOARD_CLASS_LUMA_MAX);
    const n = Math.min(out.length, this.classAlbedoByBlock.length);
    for (let i = 0; i < n; i++) out[i] = this.classAlbedoByBlock[i];
    return out;
  }

  /** K1 (Nacht-Kontrast): Lift je Block aus der SSOT-Tabelle. Muss nach jedem
   *  Atlas-(Re-)Build laufen, weil sich Block-Indizes verschieben koennen. */
  private computeNightLift(): void {
    const blocks = this.atlas.status.blocks;
    const arr: number[] = new Array(blocks * blocks).fill(BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT);
    for (let t = 0; t < TYPE_CLASS_IDS.length; t++) {
      if (!this.atlas.isRealType(t)) continue;
      arr[this.atlas.blockForType(t)] = billboardNightClassLift(TYPE_CLASS_IDS[t]);
    }
    this.nightLiftByBlock = arr;
  }

  /** K1 (Nacht-Kontrast): Uniform-Array (Länge MAX, Rest = Default 1,0). */
  private nightLiftUniformValues(): Float32Array {
    const out = new Float32Array(BILLBOARD_CLASS_LUMA_MAX).fill(BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT);
    const n = Math.min(out.length, this.nightLiftByBlock.length);
    for (let i = 0; i < n; i++) out[i] = this.nightLiftByBlock[i];
    return out;
  }

  /** K1 (diese Lane): Saum-Gain je Block aus der SSOT-Tabelle; muss wie der
   *  Nacht-Lift nach jedem Atlas-Rebuild laufen (Block-Indizes verschieben). */
  private computeRimGain(): void {
    const blocks = this.atlas.status.blocks;
    const arr: number[] = new Array(blocks * blocks).fill(BILLBOARD_RIM_CLASS_GAIN_DEFAULT);
    for (let t = 0; t < TYPE_CLASS_IDS.length; t++) {
      if (!this.atlas.isRealType(t)) continue;
      arr[this.atlas.blockForType(t)] = billboardRimClassGain(TYPE_CLASS_IDS[t]);
    }
    this.rimGainByBlock = arr;
  }

  /** K1 (diese Lane): Uniform-Array (Länge MAX, Rest = Default 1,0). */
  private rimGainUniformValues(): Float32Array {
    const out = new Float32Array(BILLBOARD_CLASS_LUMA_MAX).fill(BILLBOARD_RIM_CLASS_GAIN_DEFAULT);
    const n = Math.min(out.length, this.rimGainByBlock.length);
    for (let i = 0; i < n; i++) out[i] = this.rimGainByBlock[i];
    return out;
  }

  /** K1 (h4): nach einem Atlas-Rebuild (Sheets) die Klassen-Uniforms live
   *  nachziehen — gleiches Objekt, keine Material-Neuanlage. */
  private syncClassLumaUniforms(): void {
    const mat = this.mesh.material as THREE.ShaderMaterial;
    const arr = mat.uniforms.uClassLuma.value as Float32Array;
    arr.fill(0);
    const n = Math.min(arr.length, this.classAlbedoByBlock.length);
    for (let i = 0; i < n; i++) arr[i] = this.classAlbedoByBlock[i];
    mat.uniforms.uClassThresh.value = this.classAlbedoThreshold;
    // K1 (Nacht-Kontrast): Lift-Array nach demselben Rebuild mitziehen.
    const night = mat.uniforms.uNightClassLift.value as Float32Array;
    night.fill(BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT);
    const nn = Math.min(night.length, this.nightLiftByBlock.length);
    for (let i = 0; i < nn; i++) night[i] = this.nightLiftByBlock[i];
    // K1 (diese Lane): Saum-Gain nach demselben Rebuild mitziehen.
    const gain = mat.uniforms.uRimClassGain.value as Float32Array;
    gain.fill(BILLBOARD_RIM_CLASS_GAIN_DEFAULT);
    const ng = Math.min(gain.length, this.rimGainByBlock.length);
    for (let i = 0; i < ng; i++) gain[i] = this.rimGainByBlock[i];
  }

  /** K4b: je Block true, wenn die Klasse ein Flieger/Schweber ist (Rezept-
   *  Animation procFlyFlap/procHover oder Sheet-Merkmal `hover`, z. B. wisp).
   *  Mock-Blöcke sind nie Flieger. */
  private hoverFlagsByBlock(): boolean[] {
    const blocks = this.atlas.status.blocks;
    const flags: boolean[] = new Array(blocks * blocks).fill(false);
    for (let t = 0; t < TYPE_CLASS_IDS.length; t++) {
      if (!this.atlas.isRealType(t)) continue;
      const cls = TYPE_CLASS_IDS[t];
      const input = REAL_CLASSES.find((c) => c.classId === cls);
      const kind = input?.recipe?.animation?.kind;
      const sheetHover = SHEET_CLASSES.find((s) => s.classId === cls)?.hover === true;
      if (kind === "procFlyFlap" || kind === "procHover" || sheetHover) {
        flags[this.atlas.blockForType(t)] = true;
      }
    }
    return flags;
  }

  /** K4b: tiefster leerer Bodenrand der Klasse (0..1), 0 wenn unbekannt. */
  contentBottomPadForType(type: number): number {
    const pad = this.bottomPadByBlock[this.atlas.blockForType(type)];
    return Number.isFinite(pad) && pad > 0 ? Math.min(1, pad) : 0;
  }

  /**
   * K4c (AD-Runde 1): leerer Bodenrand der GEZEICHNETEN Zelle (dir × frame).
   * `facing` wird wie im Shader auf `mod(facing, ATLAS_DIRS)` abgebildet.
   * Unbekannte Zelle/Block → Hüllkurven-Pad (K4b-Verhalten, kein Sprung).
   */
  contentBottomPadForCell(type: number, frame: number, facing: number): number {
    const block = this.atlas.blockForType(type);
    const dirs = ATLAS_DIRS;
    const f = Number.isFinite(frame) ? ((Math.floor(frame) % ATLAS_COLS) + ATLAS_COLS) % ATLAS_COLS : 0;
    const d = Number.isFinite(facing) ? ((Math.floor(facing) % dirs) + dirs) % dirs : 0;
    const cell = this.bottomPadByCell[block];
    const pad = cell ? cell[d * ATLAS_COLS + f] : undefined;
    if (pad === undefined || !Number.isFinite(pad)) return this.contentBottomPadForType(type);
    return Math.max(0, Math.min(1, pad));
  }

  /** K4b: Flieger/Schweber? (Rezept-Animation; Mock = false → Bodenkontakt). */
  isHoverType(type: number): boolean {
    return this.hoverByBlock[this.atlas.blockForType(type)] === true;
  }

  /**
   * K4b (AD-Befund): Betrag, um den die Plane nach unten gesetzt wird, damit
   * der sichtbare Fuß auf dem Boden steht (Flieger: eingebackene Schwebehöhe
   * bleibt). Mock-/unbekannte Typen → 0 (alter Stand, keine Verschiebung).
   * K4c: Für Bodenklassen zählt der Bodenrand der GEZEICHNETEN Zelle
   * (frame/facing); ohne diese Angaben (Debug-Hook/Altaufrufe) die Hüllkurve.
   */
  groundOffsetFor(type: number, quadHeightM: number, frame?: number, facing?: number): number {
    if (!this.atlas.isRealType(type)) return 0;
    const hClass = billboardClassHeightM(type, this.atlas.worldHeightForType(type));
    const hover = this.isHoverType(type);
    const pad = !hover && frame !== undefined && facing !== undefined
      ? this.contentBottomPadForCell(type, frame, facing)
      : this.contentBottomPadForType(type);
    return billboardGroundOffsetM(
      hClass,
      quadHeightM,
      pad,
      hover,
    );
  }

  /** K2 (Klassenband): sichtbare Füllhöhe der Klasse (0..1), nie ≤ 0. */
  contentFillForType(type: number): number {
    const f = this.contentFillByBlock[this.atlas.blockForType(type)];
    if (!(f > 0) || !Number.isFinite(f)) return 1;
    // Untergrenze nur gegen Entartung (leere/kaputte Zelle): sehr flache
    // Kreaturen (centipede ~0,13) müssen ihre echte Hüllkurve behalten.
    return Math.max(0.05, f);
  }

  /**
   * Reviewer-R2-Fix: Höhe für die Kontakt-Ellipse. Der Körper ist
   * `quadHeight × fill / 1,06`, nicht das gestreckte Quad — sonst wächst der
   * Schatten um 1/fill (bat 5,32 m, centipede 3,17 m). Mock-Typen und
   * `o.h`-Overrides werden nicht kompensiert und bleiben unverändert.
   */
  private shadowHeightFor(type: number, quadH: number, compensated: boolean): number {
    return billboardShadowHeightM(quadH, this.contentFillForType(type), compensated);
  }

  /**
   * K2 (Klassenband): Billboard-Welthöhe (Quad-Scale), so gewählt, dass die
   * sichtbare Silhouetten-Hüllkurve die Klassen-heightM × Band-Mitte trifft.
   * `o.h` (Probe-Override) gewinnt unverändert; Mock-Fallback bleibt alt.
   */
  private billboardHeightFor(type: number, explicitH?: number): number {
    const hAtlas = this.atlas.worldHeightForType(type);
    if (explicitH !== undefined) return explicitH;
    if (!this.atlas.isRealType(type)) return billboardClassHeightM(type, hAtlas);
    const hClass = billboardClassHeightM(type, hAtlas);
    return enemyBillboardHeightM(hClass, this.contentFillForType(type));
  }

  /** Status-Hook für Probe/Verify (live-Sicht auf den aktuellen Atlas). */
  private publishAtlasHook(): void {
    (window as unknown as Record<string, unknown>).__lf3dBillboardAtlas = {
      ...this.atlasStatus,
      sheetsReady: this.sheetsReady,
      blocksPerType: TYPE_CLASS_IDS.map((_, t) => this.atlas.blockForType(t)),
      texture: this.atlas.texture, // Probe-A/B Sampler + GPU-Dump (K1/K2)
      canvas: (this.atlas.texture as { image?: HTMLCanvasElement }).image ?? null,
    };
  }

  /**
   * Humanoid-Sheets laden und den kombinierten Atlas NEU bauen (K2): gleiche
   * Block-/Sampler-Verträge, Sheet-Klassen bekommen echte Blöcke; der alte
   * Atlas wird disposed. Fehlschlag einzelner Sheets → diese Klassen bleiben
   * im Mock-Fallback (kein Crash, Status ehrlich).
   */
  private async bindSheets(): Promise<void> {
    const entries: AtlasClassInput[] = [];
    for (const s of SHEET_CLASSES) {
      const canvas = await loadSheetCanvas(s.classId);
      if (canvas) entries.push({ classId: s.classId, sheet: canvas, heightM: s.heightM });
    }
    if (entries.length === 0) return; // alles Fallback — Atlas bleibt wie er ist
    const old = this.atlas;
    // v3: Sheets haben Vorrang vor dem Rezept-Bake derselben Klasse (keine
    // doppelten Blöcke/Ids im Status: 30 Klassen = 30 eindeutige Blöcke).
    const sheetIds = new Set(entries.map((e) => e.classId));
    this.atlas = buildAtlasOrMock([
      ...REAL_CLASSES.filter((c) => !sheetIds.has(c.classId)),
      ...entries,
    ]);
    hardenBillboardAtlasSampler(this.atlas.texture); // K2: harte Pixelkante
    this.lastHardenedTexture = this.atlas.texture;
    this.atlasStatus = this.atlas.status;
    this.computeContentFill(); // K2: neue Sheet-Blöcke → neue Füllhöhen
    this.computeNightLift(); // K1 (Nacht-Kontrast): neue Bloecke → neuer Lift
    this.computeRimGain(); // K1 (diese Lane): neue Bloecke → neuer Saum-Gain
    this.syncClassLumaUniforms(); // K1 (h4): neue Bloecke → neue Albedo-Grenze
    this.sheetsReady = true;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    old.texture.dispose();
    mat.uniforms.uAtlas.value = this.atlas.texture;
    (mat.uniforms.uNormal.value as THREE.Texture).dispose(); // alte Bevel-Normale frei (kein GPU-Leak)
    mat.uniforms.uNormal.value = buildBevelNormalTexture(this.atlas.texture);
    mat.uniforms.uBlocks.value = this.atlas.status.blocks;
    this.publishAtlasHook();
  }

  /**
   * K2: Pool-Uniforms an die Rig-SSOT binden — die Szene wird sparsam
   * traversiert (alle 30 Frames bis zum Fund, Muster RETRY_INTERVAL_FRAMES
   * lights.ts) bis ein Welt-Material die Rig-Uniforms trägt
   * (userData.lfWispApplied = von patchWispReaction referenzgeteilt). Wir
   * teilen die Vector4-LISTE (live) und kopieren die Radius-Zahl (Rig-SSOT,
   * Konstante). Ohne LightsRig im Szenen-Graph bleiben die Nullwert-Defaults
   * aktiv = neutral (GUARD).
   */
  private bindWispUniforms(): void {
    let source: THREE.ShaderMaterial | null = null;
    this.sceneRef.traverse((o) => {
      if (source) return;
      const mesh = o as THREE.Mesh;
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : [];
      for (const m of mats) {
        if (m.userData?.lfWispApplied && (m as THREE.ShaderMaterial).uniforms?.uWispLights) {
          source = m as THREE.ShaderMaterial;
          return;
        }
      }
    });
    const src = source as THREE.ShaderMaterial | null;
    if (!src) return;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    // Referenz-teilen (live-Werte des Rigs), NICHT das Uniform-Objekt ersetzen
    // (Muster patchWispReaction „referenzgeteilt" — ein update() erreicht alle).
    mat.uniforms.uWispLights.value = src.uniforms.uWispLights.value;
    mat.uniforms.uWispRadius.value = src.uniforms.uWispRadius?.value ?? WISP_LIGHT_RADIUS;
    if (src.uniforms.uPilzLights) {
      mat.uniforms.uPilzLights.value = src.uniforms.uPilzLights.value;
      mat.uniforms.uPilzRadius.value = src.uniforms.uPilzRadius?.value ?? PILZ_LIGHT_RADIUS;
    }
    this.wispBound = true;
  }

  /** Pro Frame: Positionen/Frames aus der SimView in Instanz-Attribute schreiben. */
  update(sim: SimView, lantern: THREE.Vector3, time: number): void {
    const mat = this.mesh.material as THREE.ShaderMaterial;
    // K2 (Kante): sprites.ts tauscht die Atlas-Textur asynchron gegen die
    // ASTC-Variante (Mip-Kette gebacken). Der Billboard-Pfad erzwingt auf der
    // jeweils aktiven Textur den harten Sampler — Identitaets-Check, damit
    // nach dem Tausch kein Frame mit weicher Minifikation rendert.
    const activeTex = mat.uniforms.uAtlas.value as THREE.Texture;
    if (activeTex !== this.lastHardenedTexture) {
      this.lastHardenedTexture = hardenBillboardAtlasSampler(activeTex);
    }
    (mat.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    mat.uniforms.uTime.value = time;
    // K2: sparsame Pool-Bind (0 Allokation im gebundenen Zustand).
    if (!this.wispBound && this.wispBindAttempts++ % 30 === 0) this.bindWispUniforms();

    // Fix K2 (Reviewer-FAIL K1, m11-render3d-sim-bind): Instanz-Zahl pro Frame
    // aus der Quelle — wachsende Gegnerzahl erhöht mesh.count (Konstruktion ist
    // in voller Kapazität gebaut, siehe BILLBOARD_INSTANCE_CAPACITY).
    const n = billboardInstanceCount(sim);
    const nDying = sim.dying ? Math.min(sim.dying.count, BILLBOARD_INSTANCE_CAPACITY) : 0;
    const nLive = Math.min(n, BILLBOARD_INSTANCE_CAPACITY - nDying);
    this.mesh.count = nLive + nDying;
    this.shadows.count = nLive + nDying;

    // Debug-Hook (diese Lane K1): gepinnte Instanzen statt Sim — deterministische
    // Probe-Platzierung. Sim-Referenz trotzdem merken (simView()-Lese-Hook).
    this.lastSim = sim;
    if (this.instanceOverride) {
      this.writeOverrideInstances(this.instanceOverride, time);
      return;
    }

    const d = this.data.array as Float32Array;
    // Muss 4 (m11-render3d-billboard-fern-lesbar): min-Screen-Größe an die
    // Kameradistanz koppeln. Kamera/Buffer-Höhe stammen aus onBeforeRender
    // (ein Frame veraltet — Sicht-/Weit-Kameras sind statisch, die Spiel-
    // Kamera folgt weich). Ohne Kamera (erster Frame) Faktor 1 = alter Stand.
    // Allokationsfrei: tanHalf einmal je Frame, Distanz als euclid. dx²+dy²+dz²-
    // Summe (Näherung wie Probe).
    const cam = this.lastCamera as { position?: THREE.Vector3; fov?: number } | null;
    const camX = cam?.position?.x ?? 0;
    const camZ = cam?.position?.z ?? 0;
    const camY = cam?.position?.y ?? 0;
    const tanHalf = cam && typeof cam.fov === "number" && cam.fov > 0
      ? Math.tan((cam.fov * Math.PI) / 360)
      : 0;
    const bufferH = this.lastBufferH;
    const a = this.anim.array as Float32Array;
    const hitArr = sim.hit;
    for (let i = 0; i < nLive; i++) {
      const type = sim.type[i];
      // K1 (zielgroesse-klassen): Klasse → erwartete Bildhöhe aus heightM.
      // Vor dem Sheet-Bind (oder bei Fallback) liefert der Atlas die hart-
      // kodierte Mock-Tabelle — für bekannte Klassen gilt stattdessen deren
      // heightM (SSOT HEIGHT_BY_CLASS), damit Größe nie von der Klasse
      // abweicht (Direktmessung/Kontaktbogen zeigen dieselbe Größe).
      let h = this.billboardHeightFor(type);
      // v3 M1: Mindest-Lesegroesse fuer Gegner (6-8 % Bildhoehe = 1,08-1,44 m
      // bei dist 25/fov 25). Kleine Tier-0-Klassen (Ratte 0,72 m) waren im
      // Zielbild-Vergleich zu klein; nur der Render-Pfad wird angehoben, die
      // Klassen-SSOT/HEIGHT_BY_CLASS bleibt unveraendert.
      if (h < 1.22) h = 1.22;
      if (h > 1.34) h = 1.34;
      const gy = heightNearest(sim.x[i], sim.z[i]);
      // Schweben nur für Mock-Fallback-Typ 1 (Irrlicht); echte Klassen haben
      // ihre Schwebe-Höhe in den gebackenen Frames.
      const lift = !this.atlas.isRealType(type) && type === 1 ? 0.25 + Math.sin(time * 3 + i) * 0.1 : 0;
      // Muss 4: nur VERGRÖSSERN (Faktor 1 im Nahband → bitgleich); Floor in
      // Low-Res-Buffer-Pixeln, gedeckelt durch BILLBOARD_MINSCREEN_MAX_FACTOR.
      if (tanHalf > 0 && bufferH > 0) {
        const dx = sim.x[i] - camX;
        const dz = sim.z[i] - camZ;
        const dy = gy + lift - camY;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz); // euclid. Distanz (Näherung wie Probe)
        const projPx = (h * (bufferH * 0.5)) / (tanHalf * dist);
        if (projPx > 0 && projPx < BILLBOARD_MIN_SCREEN_PX) {
          h *= Math.min(BILLBOARD_MINSCREEN_MAX_FACTOR, BILLBOARD_MIN_SCREEN_PX / projPx);
        }
      }
      // K4b (AD-Befund #28203): sichtbarer Fuß auf den Boden (Flieger behalten
      // ihre eingebackene Schwebehöhe) — ohne das schwebt z. B. bat 1,4 m.
      // K4c: Offset aus dem Bodenrand der GEZEICHNETEN Zelle (frame/facing).
      const frame = sim.frame[i];
      const facing = this.facingOverride ?? sim.facing[i];
      const off = this.groundOffsetFor(type, h, frame, facing);
      this.pos.set(sim.x[i], gy + lift - off, sim.z[i]);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, this.yRot, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);

      d[i * 3] = this.blockOverride ?? this.atlas.blockForType(type);
      d[i * 3 + 1] = frame;
      d[i * 3 + 2] = facing;
      a[i * 2] = hitArr ? hitArr[i] ?? 0 : 0;
      a[i * 2 + 1] = 0;

      // Kontakt-Ellipse (K2): EINE Skalierungs-Umrechnung aus der effektiven
      // Höhe (min-Screen-Faktor bereits in h) — Regression gegen Doppel-
      // Umrechnung ist gepinnt (tests/render3d-billboard-licht.test.ts);
      // Anhebung über Konvexität, Sample am Ellipsenrand (±0.6 m, K1:
      // Ellipse versank auf dem Laternen-Hügel).
      // Reviewer-R2: Höhe der FIGUR, nicht des gefüllungs-gestreckten Quads.
      const s = contactShadowScale(this.shadowHeightFor(type, h, this.atlas.isRealType(type)));
      const hNE = heightNearest(sim.x[i] + 0.6, sim.z[i] + 0.6);
      const hSE = heightNearest(sim.x[i] + 0.6, sim.z[i] - 0.6);
      const hSW = heightNearest(sim.x[i] - 0.6, sim.z[i] - 0.6);
      const hNW = heightNearest(sim.x[i] - 0.6, sim.z[i] + 0.6);
      this.pos.set(sim.x[i], gy + contactShadowLift(gy, hNE, hSE, hSW, hNW), sim.z[i]);
      this.scale.set(s.sx, 1, s.sz);
      this.mat4.compose(this.pos, this.q, this.scale);
      this.shadows.setMatrixAt(i, this.mat4);
    }
    // v3-Figur: kurze Todesanimationen als zusätzliche Instanzen hinter den
    // lebenden Slots (Render-Ring aus simSource, keine Sim-Regel).
    const dying = sim.dying;
    if (dying && nDying > 0) {
      for (let j = 0; j < nDying; j++) {
        const i = nLive + j;
        const type = dying.type[j];
        let h = this.billboardHeightFor(type);
        if (h < 1.22) h = 1.22;
        const gy = heightNearest(dying.x[j], dying.z[j]);
        const frame = dying.frame[j];
        const facing = dying.facing[j];
        const off = this.groundOffsetFor(type, h, frame, facing);
        this.pos.set(dying.x[j], gy - off, dying.z[j]);
        this.scale.set(h, h, h);
        this.mat4.compose(this.pos, this.yRot, this.scale);
        this.mesh.setMatrixAt(i, this.mat4);
        d[i * 3] = this.blockOverride ?? this.atlas.blockForType(type);
        d[i * 3 + 1] = frame;
        d[i * 3 + 2] = facing;
        a[i * 2] = 0;
        a[i * 2 + 1] = Math.min(1, dying.age[j] / 0.45);
        const s = contactShadowScale(this.shadowHeightFor(type, h, this.atlas.isRealType(type)));
        this.pos.set(dying.x[j], gy + 0.03, dying.z[j]);
        this.scale.set(s.sx, 1, s.sz);
        this.mat4.compose(this.pos, this.q, this.scale);
        this.shadows.setMatrixAt(i, this.mat4);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
    this.anim.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  /**
   * Debug-Pfad (diese Lane K1, m11-render3d-nachtsilhouette-dof-rand): schreibt
   * gepinnte Instanzen mit derselben Logik wie der Sim-Pfad (Atlas-Höhe,
   * heightNearest, min-Screen-Kopplung, Kontakt-Ellipse) — nur die Quelle der
   * Felder (x/z/type/facing/frame) ist der Probe-Override statt der SimView.
   * Inaktiver Pfad (instanceOverride = null) wird NIE betreten → Sim-Pfad
   * bytegleich (Erhalt-Pflicht).
   */
  private writeOverrideInstances(list: BillboardInstanceOverride[], time: number): void {
    const n = Math.min(list.length, BILLBOARD_INSTANCE_CAPACITY);
    this.mesh.count = n;
    this.shadows.count = n;
    const d = this.data.array as Float32Array;
    const cam = this.lastCamera as { position?: THREE.Vector3; fov?: number } | null;
    const camX = cam?.position?.x ?? 0;
    const camZ = cam?.position?.z ?? 0;
    const camY = cam?.position?.y ?? 0;
    const tanHalf = cam && typeof cam.fov === "number" && cam.fov > 0
      ? Math.tan((cam.fov * Math.PI) / 360)
      : 0;
    const bufferH = this.lastBufferH;
    for (let i = 0; i < n; i++) {
      const o = list[i];
      const type = o.type;
      let h = this.billboardHeightFor(type, o.h);
      const gy = heightNearest(o.x, o.z);
      const lift = !this.atlas.isRealType(type) && type === 1 ? 0.25 + Math.sin(time * 3 + i) * 0.1 : 0;
      if (tanHalf > 0 && bufferH > 0) {
        const dx = o.x - camX;
        const dz = o.z - camZ;
        const dy = gy + lift - camY;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const projPx = (h * (bufferH * 0.5)) / (tanHalf * dist);
        if (projPx > 0 && projPx < BILLBOARD_MIN_SCREEN_PX) {
          h *= Math.min(BILLBOARD_MINSCREEN_MAX_FACTOR, BILLBOARD_MIN_SCREEN_PX / projPx);
        }
      }
      const frame = o.frame;
      const facing = this.facingOverride ?? o.facing;
      const off = this.groundOffsetFor(type, h, frame, facing);
      this.pos.set(o.x, gy + lift - off, o.z);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, this.yRot, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);

      d[i * 3] = this.blockOverride ?? this.atlas.blockForType(type);
      d[i * 3 + 1] = frame;
      d[i * 3 + 2] = facing;
      const a = this.anim.array as Float32Array;
      a[i * 2] = o.hit ?? 0;
      a[i * 2 + 1] = o.death ?? 0;

      const s = contactShadowScale(
        this.shadowHeightFor(type, h, o.h === undefined && this.atlas.isRealType(type)),
      );
      const hNE = heightNearest(o.x + 0.6, o.z + 0.6);
      const hSE = heightNearest(o.x + 0.6, o.z - 0.6);
      const hSW = heightNearest(o.x - 0.6, o.z - 0.6);
      const hNW = heightNearest(o.x - 0.6, o.z + 0.6);
      this.pos.set(o.x, gy + contactShadowLift(gy, hNE, hSE, hSW, hNW), o.z);
      this.scale.set(s.sx, 1, s.sz);
      this.mat4.compose(this.pos, this.q, this.scale);
      this.shadows.setMatrixAt(i, this.mat4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
    this.anim.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Figuren-Bindung (Lane m11-assets-mira-bind, K2): gebundene Hero-Sheets.
//
// Stand K1 (docs/lanes/m11-assets-mira-bind.md): die Spieler-Figur läuft im
// v2-Pfad bisher nur über den Hero-Probe-Entry (hero.ts bootHeroProbe), dessen
// Sheet-URL `/hero-sheets/<id>.png` im Probe-Skript auf Belege außerhalb des
// Repos geroutet wird — für Mira war das das v5-Sheet VOR der Retouch. Diese
// SSOT mappt die Helden auf ihre GEBUNDENEN Pfad-Quellen; die
// Produktionsverdrahtung (hero.ts liest FIGURE_SHEET_SOURCES statt des
// Route-Hardcodes) ist ein offener Punkt (hero.ts ist fremd geclaimed —
// Request in der Lane-Doku). Bis dahin serviert scripts/m11-mira-bind-probe.mjs
// die gebundene Textur an genau diese Route.
// ---------------------------------------------------------------------------

/** Gebundene Sheet-Quelle je Held (Pfad-SSOT, Pins in tests/mira-figures-bind.test.ts). */
export const FIGURE_SHEET_SOURCES: Readonly<Record<string, { albedoUrl: string; layoutUrl: string | null }>> = {
  mira: {
    albedoUrl: "/v2/figures/mira/mira_albedo.png",
    layoutUrl: "/v2/figures/mira/mira.json",
  },
  // Kael: noch kein /v2-Deliverable — weiter über die Probe-Route (Stand K2).
  kael: { albedoUrl: "/hero-sheets/kael.png", layoutUrl: null },
};

/**
 * Restpunkt 1 der Retouch-Lane (docs/lanes/m11-assets-mira-albedo.md): Stiefel-
 * spitze row 6 f4–6 — 187 Salmon-px (255,138,107) im Fenster x87–106, y229–263.
 * Sie werden im Bind-Kontext zu Cream/Hellton ersetzt (wie es row 7 f0 im
 * R2-PASS hat): pro Pixel die häufigste nicht-Salmon-Nachbarfarbe (8-Nachbarn,
 * deterministisch, ≤ 16 Pässe). Das REZEPT (assets/recipes/mira.json, v5) bleibt
 * unangetastet; das md5-verifizierte Deliverable wird nicht umgeschrieben — der
 * Patch ist Teil des Bindens (Referenz-Implementierung hier, gespiegelt im
 * Probe-Skript; byte-gleicher Output wird im Test erzwungen).
 */
export const MIRA_BOOT_PATCH = {
  row: 6,
  frames: [4, 5, 6],
  x0: 87,
  x1: 106,
  y0: 229,
  y1: 263,
  salmon: [255, 138, 107],
  /** Ersetzungs-Familie wie row 7 f0 (Stiefel-Leder/Hellton), nur Fallback. */
  fallback: [122, 51, 26],
} as const;

/** RGBA-Sheet-Sicht (strukturell kompatibel zu HeroSheetImg in hero.ts). */
export interface FigureSheetImg {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** Salmon-px (255,138,107) im Fenster zählen (Test-Pin für Restpunkte 1 und 3). */
export function countFigureSalmon(
  img: FigureSheetImg,
  row: number,
  frames: readonly number[],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  cell = 278,
): number {
  const isSalmon = (x: number, y: number): boolean => {
    const i = (y * img.w + x) * 4;
    return img.data[i + 3] > 127 && img.data[i] === MIRA_BOOT_PATCH.salmon[0] &&
      img.data[i + 1] === MIRA_BOOT_PATCH.salmon[1] && img.data[i + 2] === MIRA_BOOT_PATCH.salmon[2];
  };
  let n = 0;
  for (const f of frames) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (isSalmon(f * cell + x, row * cell + y)) n++;
      }
    }
  }
  return n;
}

/** Restpunkt 1 patchen. Rückgabe: Anzahl ersetzter Pixel (Erwartung 187). */
export function patchMiraBootSalmon(img: FigureSheetImg, cell = 278): number {
  const R = MIRA_BOOT_PATCH;
  const isSalmon = (x: number, y: number): boolean => {
    const i = (y * img.w + x) * 4;
    return img.data[i + 3] > 127 && img.data[i] === R.salmon[0] &&
      img.data[i + 1] === R.salmon[1] && img.data[i + 2] === R.salmon[2];
  };
  const open: [number, number][] = [];
  for (const f of R.frames) {
    for (let y = R.y0; y <= R.y1; y++) {
      for (let x = R.x0; x <= R.x1; x++) {
        const cx = f * cell + x, cy = R.row * cell + y;
        if (isSalmon(cx, cy)) open.push([cx, cy]);
      }
    }
  }
  let changed = 0;
  for (let pass = 0; pass < 16 && open.length > 0; pass++) {
    const still: [number, number][] = [];
    for (const [x, y] of open) {
      const from = new Map<string, number>();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= img.w || ny >= img.h) continue;
          const i = (ny * img.w + nx) * 4;
          if (img.data[i + 3] <= 127 ||
            (img.data[i] === R.salmon[0] && img.data[i + 1] === R.salmon[1] && img.data[i + 2] === R.salmon[2])) continue;
          const key = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
          from.set(key, (from.get(key) ?? 0) + 1);
        }
      }
      let bestKey: string | null = null, bestN = 0;
      for (const [k, n] of from) if (n > bestN) { bestKey = k; bestN = n; }
      if (!bestKey) { still.push([x, y]); continue; }
      const [r, g, b] = bestKey.split(",").map(Number);
      const i = (y * img.w + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b;
      changed++;
    }
    open.length = 0;
    open.push(...still);
  }
  if (open.length > 0) throw new Error(`patch unvollständig: ${open.length} Salmon-px ohne Nachbarn`);
  return changed;
}

/**
 * Restpunkt 3: 17 Salmon-px row 7 y200–208 (Umhang/Kleid-Grenze, f0 1 / f1 4 /
 * f7 12) sind eine LEGITIME Ausnahme (Haar-/Umhang-Highlight-Farbe) und werden
 * bewusst NICHT gepatcht — künftige automatische Salmon-Entfernung muss sie
 * aussparen (Pin im Test).
 */
export const MIRA_ROW7_SALMON_EXCEPTION = {
  row: 7,
  y0: 200,
  y1: 208,
  expectedCount: 17,
} as const;

/**
 * Restpunkt 2: `mira_normal.png` spiegelt die Retouch NICHT (Licht-Mismatch der
 * gepatchten Regionen). Im aktuellen Bind-Pfad WIRKUNGSLOS — der Hero-Shader
 * nutzt eine Fake-Normale (Front) ohne Normal-Map-Textur. Risiko als bekannt
 * markiert: BEVOR eine spätere Lane Normal-Maps für Figuren bindet, muss die
 * Normal-Map an die Retouch/patched-Albedo angeglichen werden (Quelle:
 * (interner Beleg)).
 * Bewusst KEIN Code hier — der Pfad bindet keine Normal-Maps.
 */
export const MIRA_NORMAL_MAP_RISK = "normal-map nicht angebunden (Fake-Normale); vor Normal-Bindung angleichen" as const;

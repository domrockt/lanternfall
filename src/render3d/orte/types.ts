/**
 * Ort-Datenmodell (Spur KARTE).
 *
 * Ein Ort ist eine reine Datenbeschreibung (Meter, 1 Einheit = 1 m) und wird
 * von Simulation (Kollision, Flussfeld, Spawnquellen), Darstellung (OrtField),
 * Planzeichnung (scripts/ort-plan.mjs) und Weltkarten-Vorberechnung
 * (weltkarte.ts) gemeinsam gelesen. Der Burghof ist spaeter nur eine zweite
 * Datei mit demselben Interface.
 *
 * LOKALES KOORDINATENSYSTEM (wie docs/v3/ORT-FRIEDHOF.md):
 *   Ursprung = Mitte des Ortes.
 *   +x = Osten, +z = Sueden  =>  Norden = -z ("vom Spieler weg").
 *   Der Weltbezug steht in `centerWorld` (bisherige Kartenmitte 64/64) und
 *   wird ueber ortGeometry.ts eindeutig umgerechnet:
 *     worldX = centerWorld.x - localX   (Osten liegt im Bild rechts)
 *     worldZ = centerWorld.z - localZ   (Norden liegt im Bild oben / fern)
 *   Drehungen `rot` sind lokale Yaw-Winkel um die Hochachse; 0 = Vorderseite
 *   zeigt nach Sueden (+z, zur Spielkamera).
 */

export type EnemyIdString = string;

export interface Vec2 {
  x: number;
  z: number;
}

export interface OrtRect {
  x: number;
  z: number;
  /** Breite (Ost-West) in Metern. */
  w: number;
  /** Tiefe (Nord-Sued) in Metern. */
  d: number;
}

export interface OrtCircle {
  x: number;
  z: number;
  r: number;
}

export type OrtSurfaceKind = "grass" | "path" | "plaza" | "gravefield" | "water" | "outside";

export interface OrtPath {
  id: string;
  points: Vec2[];
  /** Breite in Metern (Bauplan: mindestens 4 m). */
  widthM: number;
}

export interface OrtGraveField extends OrtRect {
  id: string;
  rows: number;
  cols: number;
  /** Modellnamen fuer Grabsteine (Rotation/Variante je Seed). */
  models: string[];
}

export interface OrtOpenGrave {
  id: string;
  x: number;
  z: number;
  rot: number;
  w: number;
  d: number;
}

export interface OrtWater extends OrtRect {
  id: string;
  shape: "rect" | "ellipse";
  /** Tempo-Faktoren laut GAME.md (Wasser bremst, blockiert nicht). */
  slowPlayer: number;
  slowEnemy: number;
  /** Hoehe der Wasseroberflaeche ueber Boden (m). */
  surfaceY: number;
}

export interface OrtWallOpening {
  /** Lage entlang der Wandachse (lokale x bei Nord/Sued, lokale z bei Ost/West). */
  at: number;
  widthM: number;
  reason: "gate" | "chapel" | "breach" | "ruin";
}

export interface OrtWall {
  id: string;
  /** "north" | "south" | "east" | "west" */
  side: "north" | "south" | "east" | "west";
  from: Vec2;
  to: Vec2;
  heightM: number;
  thicknessM: number;
  /** Modellname fuer die Wandstuecke (Wiederholung alle ~2 m). */
  model: string;
  openings: OrtWallOpening[];
  style: "bruchstein" | "niedrig-zerfallen";
}

export interface OrtObstacle {
  id: string;
  /** Art des Hindernisses (auch fuer Kamera-/Sichtpruefung). */
  kind: "chapel" | "crypt" | "mausoleum" | "oak" | "monument" | "prop";
  shape: "rect" | "circle";
  x: number;
  z: number;
  w?: number;
  d?: number;
  r?: number;
  heightM: number;
  /** Boden-Gegner/Spieler gleiten daran ab; Flieger/Geister ignorieren es. */
  blocksMovement: boolean;
  /** Projektile bleiben daran haengen (grosse Hindernisse). */
  blocksProjectiles: boolean;
  /** Verdecken die Sicht der Kamera (fuer die Suedrand-Pruefung). */
  blocksSight: boolean;
}

export type EmergeStyle =
  | "dig"
  | "rise"
  | "run_in"
  | "fly_over"
  | "emerge"
  | "mist"
  | "gate"
  | "chapel"
  | "tear";

export interface OrtEmerge {
  style: EmergeStyle;
  /** Dauer der Auftauch-Bewegung in Sekunden (Figuren-Spur spielt sie ab). */
  durationS: number;
  /** Senkrechte Bewegung (m), z. B. Absenken beim Ausgraben. */
  sinkM?: number;
  /** Haupt-Blickrichtung beim Auftauchen (lokaler Yaw). */
  yaw?: number;
}

export type OrtSourceKind =
  | "grave"
  | "gravefield"
  | "pond"
  | "breach"
  | "gate"
  | "wall"
  | "crypt"
  | "chapel"
  | "mist";

export interface OrtSpawnSource {
  id: string;
  kind: OrtSourceKind;
  label: string;
  shape: "point" | "rect" | "ellipse";
  x: number;
  z: number;
  w?: number;
  d?: number;
  rx?: number;
  rz?: number;
  /** Erlaubte Gegner-IDs (leer = alle). */
  enemies: EnemyIdString[];
  emerge: OrtEmerge;
  /** Gewicht bei der Quellenwahl. */
  weight: number;
  /** Mindestabstand zum Spieler in Metern (Bauplan: 6 m). */
  minDistM: number;
}

export interface OrtBossEntrance {
  /** Index in BOSSES (0..5). */
  bossIndex: number;
  bossId: string;
  sourceId: string;
  /** Auftauchposition (lokal). */
  x: number;
  z: number;
  /** Arena-Mittelpunkt fuer die Platzpruefung der Angriffsmuster. */
  arena: OrtCircle;
  emerge: OrtEmerge;
}

export type OrtPropKind =
  | "structure"
  | "gate"
  | "tree"
  | "gravestone"
  | "cross"
  | "open-grave"
  | "lantern"
  | "statue"
  | "deko"
  | "rubble";

export interface OrtProp {
  id: string;
  /** Modellname: propTable-Eintrag oder /v2/deko|props-v3|props/<name>.glb. */
  name: string;
  kind: OrtPropKind;
  x: number;
  z: number;
  /** Lokaler Yaw (0 = Vorderseite nach Sueden / zur Kamera). */
  rot: number;
  /** Zielhoehe in Metern (0 = Modell-Naturgroesse). */
  heightM: number;
  widthM?: number;
  depthM?: number;
  /** Fehlt das Modell, zeichnet der Platzhalter diese Grundform. */
  placeholder?: "box" | "cylinder" | "cross" | "slab" | "gate" | "arch" | "mound";
  /** Optional: feste Blockier-Kollision (sonst steht sie in `obstacles`). */
  blocking?: boolean;
  /** Optional: Neigung in Radiant (z. B. umgestuerzter Engel). */
  tiltX?: number;
  tiltZ?: number;
  /** K340: fester Zustand aus friedhof.fest.json (gefallen/zerbrochen). */
  zustand?: "gefallen" | "zerbrochen";
  /** K340: Ort aus der Tabelle in friedhof.fest.json. */
  ort?: string;
  /** K340: Breite/Tiefe als Zielmasse skalieren (flache Erdhuegel). */
  stretch?: boolean;
  /** K431: Geschichten-Gruppe, Hauptstueck und Nebel-Ausduennung um es. */
  gruppe?: string;
  istHaupt?: boolean;
  nebelFreiM?: number;
  nebelDichte?: number;
}

export interface OrtLight {
  id: string;
  x: number;
  z: number;
  kind: "lantern" | "window" | "candle";
  lit: boolean;
  color: number;
  intensity: number;
  distanceM: number;
  heightM: number;
  /** Flackerfrequenz (Hz), 0 = ruhig. */
  flickerHz?: number;
}

export interface OrtFogZone {
  id: string;
  shape: "rect" | "ellipse";
  x: number;
  z: number;
  w?: number;
  d?: number;
  rx?: number;
  rz?: number;
  /** 0..1 relative Dichte. */
  density: number;
  heightM: number;
  /** Run-Zeitfenster (Sekunden), in dem die Zone aktiv ist. */
  fromS: number;
  toS: number;
}

export interface OrtScatterRule {
  /** propTable-/Modellname fuer die Kleinteile. */
  model: string;
  /** Erlaubte Oberflaechen. */
  surfaces: OrtSurfaceKind[];
  /** Punkte je 100 m². */
  density: number;
  minScale: number;
  maxScale: number;
  /** Zielhoehe in Metern (0/fehlt = Modell-Naturgroesse * Scale). */
  heightM?: number;
  /** Mindestabstand zu Wegen in Metern (0 = auch am Weg). */
  pathClearanceM: number;
  castShadow?: boolean;
  /** Senkrecht versenken (m). */
  sinkM?: number;
}

export interface OrtTimeline {
  /** Tor schliesst zwischen diesen Sekunden (0 = offen, 1 = zu). */
  gateCloseFromS: number;
  gateCloseToS: number;
  /** Graeber brechen ab dieser Sekunde auf. */
  gravesOpenAtS: number;
  /** Nebel-Dichtefaktor am Ende des Laufs (linear ueber 30 min). */
  fogDensityEnd: number;
  /** Morgendaemmerung im Osten ab dieser Sekunde. */
  dawnFromS: number;
}

export interface OrtDef {
  id: string;
  name: string;
  version: number;
  /** Innenflaeche (Meter), ohne Aussenkranz. */
  widthM: number;
  heightM: number;
  /** Weltbezug: Mitte des Ortes in Weltmetern (bisherige Kartenmitte 64/64). */
  centerWorld: Vec2;
  /** Startpunkt des Spielers (lokal). */
  playerStart: Vec2;
  /** Bauplan-Vorgaben, gegen die geprueft wird. */
  rules: {
    minWalkableRatio: number;
    minPathWidthM: number;
    minSpawnDistanceM: number;
    /** Max. freie Arena-Radius-Anforderung fuer alle Boss-Angriffsmuster (m). */
    bossArenaRadiusM: number;
  };
  walls: OrtWall[];
  paths: OrtPath[];
  plaza: OrtCircle;
  graveFields: OrtGraveField[];
  openGraves: OrtOpenGrave[];
  water: OrtWater[];
  obstacles: OrtObstacle[];
  spawnSources: OrtSpawnSource[];
  bossEntrances: OrtBossEntrance[];
  props: OrtProp[];
  lights: OrtLight[];
  fogZones: OrtFogZone[];
  scatter: OrtScatterRule[];
  timeline: OrtTimeline;
}

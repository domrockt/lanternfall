/**
 * ORT 1: Der ummauerte Friedhof (docs/v3/ORT-FRIEDHOF.md) — EINZIGE QUELLE.
 *
 * Lokale Koordinaten (Meter): Ursprung = Mitte, +x = Osten, +z = Sueden
 * (Norden = -z). Weltbezug centerWorld 64/64 (bisherige Kartenmitte), siehe
 * ortGeometry.ts: world = center - local (Norden liegt im Bild oben/fern,
 * Osten rechts, wie im Referenzbild docs/v3/ref/ort/ort-friedhof.png).
 *
 * Innenflaeche 72 x 60 m. Alle Masse sind Bauplanwerte; die Pruefung gegen
 * den Bauplan laeuft in tests/ort-friedhof.test.ts und scripts/ort-plan.mjs.
 */
import type {
  OrtBossEntrance,
  OrtDef,
  OrtFogZone,
  OrtGraveField,
  OrtLight,
  OrtObstacle,
  OrtOpenGrave,
  OrtPath,
  OrtProp,
  OrtScatterRule,
  OrtSpawnSource,
  OrtWall,
} from "./types";
import { DEKO_MASS, DEKO_PROPS } from "./friedhofDeko";

const W = 72;
const H = 60;

// --- Wege (Bauplan: mindestens 4 m breit, keine Sackgassen) ----------------
const PATHS: OrtPath[] = [
  {
    id: "hauptweg",
    widthM: 5.0,
    points: [
      { x: -6, z: -29.5 }, // Tor (Nordmauer)
      { x: -6, z: -13.0 },
      { x: -2, z: -7.0 },
      { x: 0, z: -4.0 },   // in den runden Platz
    ],
  },
  {
    id: "westweg",
    widthM: 4.5,
    points: [
      { x: -9.0, z: 0.0 }, // Platz Westrand
      { x: -20.0, z: 1.0 },
      { x: -30.0, z: 3.0 },
      { x: -35.5, z: 3.0 }, // Mauerluecke West
    ],
  },
  {
    id: "ostweg",
    widthM: 4.5,
    points: [
      { x: 9.0, z: 0.0 },  // Platz Ostrand
      { x: 18.0, z: -2.0 },
      { x: 25.0, z: -7.0 },
      { x: 26.5, z: -8.0 }, // vor der Gruft
    ],
  },
];

// --- Vier Grabfelder --------------------------------------------------------
const GRAVE_FIELDS: OrtGraveField[] = [
  { id: "grabfeld-nw", x: -18, z: -18, w: 16, d: 12, rows: 4, cols: 6, models: ["grab-1", "grab-2", "grab-3", "eisenkreuz"] },
  { id: "grabfeld-no", x: 10, z: -15, w: 16, d: 10, rows: 3, cols: 6, models: ["grab-2", "grab-4", "eisenkreuz", "grab-1"] },
  { id: "grabfeld-sw", x: -18, z: 15, w: 16, d: 14, rows: 5, cols: 6, models: ["grab-3", "grab-5", "grab-1", "eisenkreuz"] },
  { id: "grabfeld-so", x: 10, z: 16, w: 14, d: 12, rows: 4, cols: 5, models: ["grab-4", "grab-5", "grab-2", "eisenkreuz"] },
];

// --- Fuenf offene Graeber ---------------------------------------------------
const OPEN_GRAVES: OrtOpenGrave[] = [
  { id: "grab-1", x: -4.5, z: -2.5, rot: 0.25, w: 0.9, d: 2.0 },
  { id: "grab-2", x: 4.5, z: -1.5, rot: -0.4, w: 0.9, d: 2.0 },
  { id: "grab-3", x: -5.5, z: 8.5, rot: 0.12, w: 0.9, d: 2.0 },
  { id: "grab-4", x: 6.0, z: 9.0, rot: 1.25, w: 0.9, d: 2.0 },
  { id: "grab-5", x: -1.0, z: 10.5, rot: -0.2, w: 0.9, d: 2.0 },
];

// --- Mauern ----------------------------------------------------------------
const WALLS: OrtWall[] = [
  {
    id: "mauer-nord",
    side: "north",
    from: { x: -W / 2, z: -H / 2 },
    to: { x: W / 2, z: -H / 2 },
    heightM: 3.2,
    thicknessM: 0.45,
    model: "bruchsteinmauer",
    style: "bruchstein",
    openings: [
      { at: -6, widthM: 4.5, reason: "gate" },
      { at: 11, widthM: 6.0, reason: "chapel" },
    ],
  },
  {
    id: "mauer-ost",
    side: "east",
    from: { x: W / 2, z: -H / 2 },
    to: { x: W / 2, z: H / 2 },
    heightM: 3.2,
    thicknessM: 0.45,
    model: "bruchsteinmauer",
    style: "bruchstein",
    openings: [],
  },
  {
    id: "mauer-west",
    side: "west",
    from: { x: -W / 2, z: -H / 2 },
    to: { x: -W / 2, z: H / 2 },
    heightM: 3.2,
    thicknessM: 0.45,
    model: "bruchsteinmauer",
    style: "bruchstein",
    openings: [{ at: 3, widthM: 6.0, reason: "breach" }],
  },
  {
    id: "mauer-sued",
    side: "south",
    from: { x: -W / 2, z: H / 2 },
    to: { x: W / 2, z: H / 2 },
    heightM: 0.35,
    thicknessM: 0.45,
    model: "bruchsteinmauer",
    style: "niedrig-zerfallen",
    openings: [
      { at: -20, widthM: 3.0, reason: "ruin" },
      { at: 22, widthM: 2.5, reason: "ruin" },
    ],
  },
];

// --- Grosse Hindernisse (Kreis/Rechteck, Bauplan) --------------------------
const OBSTACLES: OrtObstacle[] = [
  { id: "kapelle", kind: "chapel", shape: "rect", x: 11, z: -26, w: 6.0, d: 8.0, heightM: 7.5, blocksMovement: true, blocksProjectiles: true, blocksSight: true },
  { id: "gruft", kind: "crypt", shape: "rect", x: 30, z: -8, w: 5.0, d: 6.0, heightM: 4.2, blocksMovement: true, blocksProjectiles: true, blocksSight: true },
  { id: "mausoleum", kind: "mausoleum", shape: "rect", x: -30, z: 18, w: 4.0, d: 4.5, heightM: 3.8, blocksMovement: true, blocksProjectiles: true, blocksSight: true },
  { id: "eiche", kind: "oak", shape: "circle", x: 28, z: -28, r: 1.5, heightM: 8.0, blocksMovement: true, blocksProjectiles: true, blocksSight: true },
  { id: "denkmal", kind: "monument", shape: "circle", x: 6.2, z: -5.2, r: 1.0, heightM: 3.0, blocksMovement: true, blocksProjectiles: true, blocksSight: true },
];

// --- Spawnquellen (Bauplan: Auftauchen statt Aufploppen, 6 m Abstand) ------
const GRAVE_GHOSTS = ["skeleton", "ghoul", "spider"];
const FIELD_UNDEAD = [
  "skeleton", "ghoul", "spider", "witchling", "slime", "scarecrow",
  "golem", "bomber", "centipede", "abom", "bogzombie",
];
const POND_CREATURES = ["bogzombie", "mudling", "toad", "slime", "bog_rat"];
const BREACH_RUNNERS = ["wolf", "bog_rat", "cultist", "knight", "golem", "treant", "centipede"];
const GATE_RUNNERS = ["wolf", "bog_rat", "cultist", "knight", "scarecrow", "imp", "abom"];
const WALL_FLYERS = ["crow", "bat", "harpy", "gargoyle", "reaper_bat"];
const CRYPT_SPIRITS = ["wisp", "banshee", "wraith", "lich", "voidcaller"];
const MIST_SPIRITS = ["wisp", "banshee", "wraith", "witchling", "bomber", "horror"];
const CHAPEL_CULT = ["cultist", "lich", "imp", "horror", "voidcaller", "banshee"];

const SPAWN_SOURCES: OrtSpawnSource[] = [
  // Offene Graeber (Skelette graben sich aus, 0,7 s)
  ...OPEN_GRAVES.map((g, i): OrtSpawnSource => ({
    id: `quelle-${g.id}`,
    kind: "grave",
    label: `Offenes Grab ${i + 1}`,
    shape: "ellipse",
    x: g.x,
    z: g.z,
    rx: 0.9,
    rz: 1.3,
    enemies: GRAVE_GHOSTS,
    emerge: { style: "dig", durationS: 0.7, sinkM: 0.55, yaw: g.rot },
    weight: 1.1,
    minDistM: 6,
  })),
  // Vier Grabfelder (grosse Quellenflaechen, Skelette dominieren frueh)
  ...GRAVE_FIELDS.map((f): OrtSpawnSource => ({
    id: `quelle-${f.id}`,
    kind: "gravefield",
    label: f.id,
    shape: "rect",
    x: f.x,
    z: f.z,
    w: f.w,
    d: f.d,
    enemies: FIELD_UNDEAD,
    emerge: { style: "dig", durationS: 0.7, sinkM: 0.5, yaw: 0 },
    weight: 1.35,
    minDistM: 6,
  })),
  // Teich im Suedosten (Moorleichen, Mudlinge, Kroeten steigen aus dem Wasser)
  {
    id: "quelle-teich",
    kind: "pond",
    label: "Teich",
    shape: "ellipse",
    x: 24,
    z: 20,
    // Quelle umfasst den Teich samt Schlammufer, damit auch ein Spieler im
    // Teichzentrum noch >= 6 m Abstand halten kann (Bauplan-Regel).
    rx: 6.4,
    rz: 4.7,
    enemies: POND_CREATURES,
    emerge: { style: "rise", durationS: 0.85, sinkM: 0.9, yaw: 0 },
    weight: 1.05,
    minDistM: 6,
  },
  // Mauerluecke West (Woelfe, Ratten, Kultisten, Ritter)
  {
    id: "quelle-mauerluecke",
    kind: "breach",
    label: "Mauerluecke West",
    shape: "ellipse",
    x: -34.2,
    z: 3,
    rx: 1.2,
    rz: 2.4,
    enemies: BREACH_RUNNERS,
    emerge: { style: "run_in", durationS: 0.6, yaw: Math.PI / 2 },
    weight: 1.0,
    minDistM: 6,
  },
  // Tor Nord (Kultisten, Ritter, Woelfe, Ratten laufen herein)
  {
    id: "quelle-tor",
    kind: "gate",
    label: "Eisentor Nord",
    shape: "ellipse",
    x: -6,
    z: -27.6,
    rx: 1.6,
    rz: 1.4,
    enemies: GATE_RUNNERS,
    emerge: { style: "gate", durationS: 0.7, yaw: 0 },
    weight: 1.0,
    minDistM: 6,
  },
  // Mauer (Flieger ueber die Mauer)
  ...([
    ["wand-n1", -20, -29.1, 1.4, 0.7],
    ["wand-n2", 20, -29.1, 1.4, 0.7],
    ["wand-o1", 35.1, -10, 0.7, 1.4],
    ["wand-o2", 35.1, 12, 0.7, 1.4],
    ["wand-w1", -35.1, -12, 0.7, 1.4],
    ["wand-w2", -35.1, 14, 0.7, 1.4],
    ["wand-s1", 0, 29.1, 1.4, 0.7],
  ] as const).map(([id, x, z, rx, rz]): OrtSpawnSource => ({
    id: `quelle-${id}`,
    kind: "wall",
    label: id,
    shape: "ellipse",
    x,
    z,
    rx,
    rz,
    enemies: WALL_FLYERS,
    emerge: { style: "fly_over", durationS: 0.5, sinkM: 1.4, yaw: 0 },
    weight: 0.85,
    minDistM: 6,
  })),
  // Gruft Ost (Geister, Irrlichter)
  {
    id: "quelle-gruft",
    kind: "crypt",
    label: "Gruft Ost",
    shape: "ellipse",
    x: 26.0,
    z: -8,
    rx: 1.4,
    rz: 2.0,
    enemies: CRYPT_SPIRITS,
    emerge: { style: "emerge", durationS: 0.9, sinkM: 0.4, yaw: -Math.PI / 2 },
    weight: 0.8,
    minDistM: 6,
  },
  // Kapellenruine Nord (Kultisten, Lich, Horror)
  {
    id: "quelle-kapelle",
    kind: "chapel",
    label: "Kapellenruine",
    shape: "ellipse",
    x: 11,
    z: -21.0,
    rx: 2.0,
    rz: 1.4,
    enemies: CHAPEL_CULT,
    emerge: { style: "chapel", durationS: 0.9, sinkM: 0.3, yaw: 0 },
    weight: 0.85,
    minDistM: 6,
  },
  // Nebel (Geister, Irrlichter aus dem Nebel)
  ...([
    ["nebel-w", -32.5, 12, 2.6, 3.0],
    ["nebel-s", -12, 26, 3.0, 2.0],
    ["nebel-so", 28, 27, 2.5, 2.0],
  ] as const).map(([id, x, z, rx, rz]): OrtSpawnSource => ({
    id: `quelle-${id}`,
    kind: "mist",
    label: id,
    shape: "ellipse",
    x,
    z,
    rx,
    rz,
    enemies: MIST_SPIRITS,
    emerge: { style: "mist", durationS: 0.9, sinkM: 0.2, yaw: 0 },
    weight: 0.7,
    minDistM: 6,
  })),
];

// --- Boss-Auftritte (Teich, Gruft, Tor, Kapelle) ---------------------------
const BOSS_ENTRANCES: OrtBossEntrance[] = [
  {
    bossIndex: 0,
    bossId: "moor_queen",
    sourceId: "quelle-teich",
    x: 24,
    z: 20,
    arena: { x: 24, z: 20, r: 6.0 },
    emerge: { style: "rise", durationS: 1.6, sinkM: 1.6, yaw: 0 },
  },
  {
    bossIndex: 1,
    bossId: "bone_lord",
    sourceId: "quelle-gruft",
    x: 26.2,
    z: -8,
    arena: { x: 23.0, z: -8, r: 6.0 },
    emerge: { style: "emerge", durationS: 1.2, sinkM: 0.5, yaw: -Math.PI / 2 },
  },
  {
    bossIndex: 2,
    bossId: "pale_shepherd",
    sourceId: "quelle-tor",
    x: -6,
    z: -27.4,
    arena: { x: -6.0, z: -24.5, r: 5.5 },
    emerge: { style: "gate", durationS: 1.2, sinkM: 0.2, yaw: 0 },
  },
  {
    bossIndex: 3,
    bossId: "bell_golem",
    sourceId: "quelle-tor",
    x: -6,
    z: -27.2,
    arena: { x: -6.0, z: -24.0, r: 5.5 },
    emerge: { style: "gate", durationS: 1.5, sinkM: 0.3, yaw: 0 },
  },
  {
    bossIndex: 4,
    bossId: "coven",
    sourceId: "quelle-kapelle",
    x: 11,
    z: -20.4,
    arena: { x: 11.0, z: -17.0, r: 5.5 },
    emerge: { style: "chapel", durationS: 1.2, sinkM: 0.4, yaw: 0 },
  },
  {
    bossIndex: 5,
    bossId: "hollow_king",
    sourceId: "quelle-kapelle",
    x: 11,
    z: -20.2,
    arena: { x: 11.0, z: -16.8, r: 5.5 },
    emerge: { style: "chapel", durationS: 1.5, sinkM: 0.5, yaw: 0 },
  },
];

// --- Requisiten (feste grosse Stuecke; Kleinteile/Grabsteine je Seed) -----
const FIXED_PROPS: OrtProp[] = [
  { id: "kapelle", name: "kapelle", kind: "structure", x: 11, z: -26, rot: 0, heightM: 7.5, widthM: 6.0, depthM: 8.0, placeholder: "box" },
  { id: "gruft", name: "gruft", kind: "structure", x: 30, z: -8, rot: -Math.PI / 2, heightM: 4.2, widthM: 5.0, depthM: 6.0, placeholder: "box" },
  { id: "mausoleum", name: "mausoleum", kind: "structure", x: -30, z: 18, rot: Math.PI / 2, heightM: 3.8, widthM: 4.0, depthM: 4.5, placeholder: "box" },
  { id: "eiche", name: "eiche-a", kind: "tree", x: 28, z: -28, rot: 0.4, heightM: 8.0, widthM: 7.0, depthM: 7.0, placeholder: "cylinder" },
  { id: "denkmal", name: "sensenmann-denkmal", kind: "statue", x: 6.2, z: -5.2, rot: -0.4, heightM: 3.0, widthM: 1.4, depthM: 1.4, placeholder: "cylinder" },
  { id: "eisentor", name: "eisentor", kind: "gate", x: -6, z: -30, rot: 0, heightM: 3.4, widthM: 4.5, depthM: 0.3, placeholder: "gate" },
  // Vier Wegelaternen (die meisten erloschen: nur die erste brennt)
  { id: "laterne-1", name: "laterne", kind: "lantern", x: -9.5, z: -21, rot: 0, heightM: 2.6, placeholder: "cylinder" },
  { id: "laterne-2", name: "laterne", kind: "lantern", x: -3.5, z: -12, rot: 0, heightM: 2.6, placeholder: "cylinder" },
  { id: "laterne-3", name: "laterne", kind: "lantern", x: 8.5, z: 3.5, rot: 0, heightM: 2.6, placeholder: "cylinder" },
  { id: "laterne-4", name: "laterne", kind: "lantern", x: 19, z: -3.5, rot: 0, heightM: 2.6, placeholder: "cylinder" },
  // Geroell an der eingestuerzten Westmauer
  { id: "geroell-1", name: "geroell-steine", kind: "rubble", x: -35.1, z: 1.2, rot: 0.3, heightM: 0.75, widthM: 1.8, depthM: 1.4, placeholder: "mound" },
  { id: "geroell-2", name: "geroell-steine", kind: "rubble", x: -34.9, z: 4.8, rot: 1.7, heightM: 0.65, widthM: 1.6, depthM: 1.5, placeholder: "mound" },
  // Fuenf offene Graeber (Deko ohne Kollision; Quellen; DEKO-Modelle
  // grab-aufgebrochen-a/b/c in drei Arten, Platzhalter bis sie geladen sind)
  ...OPEN_GRAVES.map((g, i): OrtProp => ({
    id: g.id, name: `grab-aufgebrochen-${["a", "b", "c"][i % 3]}`, kind: "open-grave", x: g.x, z: g.z, rot: g.rot,
    heightM: 1.62, widthM: 1.52, depthM: 2.62, placeholder: "mound",
  })),
  // DEKO-Stuecke aus ORT-FRIEDHOF (Platzhalter bis die Modelle da sind)
  { id: "engel", name: "weinender-engel", kind: "statue", x: -8.4, z: -6.2, rot: 0.5, heightM: 2.4, widthM: 0.9, depthM: 0.9, placeholder: "cylinder" },
  { id: "heilige", name: "kopflose-heilige", kind: "statue", x: 10.0, z: -4.5, rot: -0.4, heightM: 2.1, widthM: 0.8, depthM: 0.8, placeholder: "cylinder" },
  { id: "trauernde", name: "kniende-trauernde", kind: "statue", x: -12.0, z: 6.0, rot: 1.1, heightM: 1.2, widthM: 0.8, depthM: 0.8, placeholder: "box" },
  { id: "sarkophag", name: "sarkophag", kind: "deko", x: 18.5, z: -13.5, rot: 0.35, heightM: 1.1, widthM: 1.0, depthM: 2.3, placeholder: "slab" },
  { id: "familiengrab", name: "familiengrab", kind: "deko", x: -24, z: -8, rot: 0.05, heightM: 1.3, widthM: 3.0, depthM: 3.0, placeholder: "box" },
  { id: "kindergrab", name: "kindergrab", kind: "deko", x: -15, z: 12, rot: -0.2, heightM: 0.5, widthM: 0.6, depthM: 0.9, placeholder: "box" },
  { id: "grabglocke", name: "grabglocke", kind: "deko", x: 7, z: 12, rot: 0.1, heightM: 1.22, widthM: 0.85, depthM: 0.9, placeholder: "cross" },
  { id: "beinhaus", name: "beinhaus", kind: "deko", x: -35.9, z: -12, rot: Math.PI / 2, heightM: 2.0, widthM: 2.4, depthM: 0.4, placeholder: "slab" },
  { id: "speier-1", name: "wasserspeier-a", kind: "deko", x: -20, z: -29.6, rot: 0, heightM: 1.0, widthM: 0.6, depthM: 0.8, placeholder: "box" },
  { id: "speier-2", name: "wasserspeier-b", kind: "deko", x: 22, z: -29.6, rot: 0, heightM: 1.0, widthM: 0.6, depthM: 0.8, placeholder: "box" },
  // Tote Baeume AUSSERHALB der Mauern (Kulisse; nicht suedlich der Kamera)
  { id: "baum-w1", name: "eiche-b", kind: "tree", x: -43, z: -12, rot: 1.2, heightM: 5.5, widthM: 4.5, depthM: 4.5, placeholder: "cylinder" },
  { id: "baum-w2", name: "eiche-c", kind: "tree", x: -46, z: 8, rot: 2.4, heightM: 6.8, widthM: 5.0, depthM: 5.0, placeholder: "cylinder" },
  { id: "baum-w3", name: "baum-a", kind: "tree", x: -41, z: 24, rot: 0.7, heightM: 5.0, widthM: 4.0, depthM: 4.0, placeholder: "cylinder" },
  { id: "baum-n1", name: "eiche-b", kind: "tree", x: -20, z: -39, rot: 0.3, heightM: 5.5, widthM: 4.5, depthM: 4.5, placeholder: "cylinder" },
  { id: "baum-n2", name: "baum-b", kind: "tree", x: 26, z: -38, rot: 1.9, heightM: 4.4, widthM: 3.6, depthM: 3.6, placeholder: "cylinder" },
  { id: "baum-o1", name: "eiche-c", kind: "tree", x: 43, z: -8, rot: 0.9, heightM: 6.8, widthM: 5.0, depthM: 5.0, placeholder: "cylinder" },
  { id: "baum-o2", name: "baum-a", kind: "tree", x: 42, z: 12, rot: 2.7, heightM: 5.0, widthM: 4.0, depthM: 4.0, placeholder: "cylinder" },
  // K127: Landmarken-Kulisse noerdlich der Nordmauer, 15-30 m hinter dem
  // Kampffeld (ausserhalb der begehbaren Innenflaeche, daher ohne Kollision
  // und ohne Einfluss auf Wege/Flussfeld/Balance). Im 1:00-Blick am Tor
  // stehen Mausoleum (Giebel, 4,6 m) und kahle Eiche (8,0 m) als Silhouette
  // im Nebel; die inneren Stuecke (Gruft Ost, Eiche NO, Mausoleum SW) bleiben.
  { id: "mausoleum-nord", name: "mausoleum", kind: "structure", x: -7.0, z: -40.5, rot: 0, heightM: 4.6, widthM: 4.8, depthM: 5.4, placeholder: "box" },
  { id: "eiche-nord", name: "eiche-a", kind: "tree", x: 3.0, z: -45.0, rot: 0.6, heightM: 8.0, widthM: 7.0, depthM: 7.0, placeholder: "cylinder" },
];

/** Deterministische Grabsteinreihen aus den Grabfeldern (feste Orte). */
function buildGravestones(): OrtProp[] {
  const out: OrtProp[] = [];
  const hash = (a: number, b: number, c: number): number => {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  for (let fi = 0; fi < GRAVE_FIELDS.length; fi++) {
    const f = GRAVE_FIELDS[fi];
    const marginX = 1.1;
    const marginZ = 1.1;
    const spanX = f.w - marginX * 2;
    const spanZ = f.d - marginZ * 2;
    for (let r = 0; r < f.rows; r++) {
      for (let c = 0; c < f.cols; c++) {
        const fx = f.cols > 1 ? c / (f.cols - 1) : 0.5;
        const fz = f.rows > 1 ? r / (f.rows - 1) : 0.5;
        const jx = (hash(fi * 31 + r, c, 11) - 0.5) * 0.45;
        const jz = (hash(fi * 17 + c, r, 23) - 0.5) * 0.35;
        const x = f.x - f.w * 0.5 + marginX + fx * spanX + jx;
        const z = f.z - f.d * 0.5 + marginZ + fz * spanZ + jz;
        const model = f.models[(r * 7 + c * 3 + fi) % f.models.length];
        // K70: kleine Drehung, Neigung bis 15 Grad meist vor/zurueck (tiltX),
        // selten seitlich (tiltZ); alte Steine etwas kuerzer/abgesunken.
        const yaw = (hash(fi, r * 13 + c, 37) - 0.5) * 0.14;
        const leanFwd = (hash(fi, r * 17 + c, 53) - 0.5) * 0.50;
        const leanSide = (hash(fi, r * 19 + c, 59) - 0.5) * 0.14;
        const hBase = model === "eisenkreuz" ? 1.4 : model === "grab-5" ? 0.7 : model === "grab-4" ? 0.95 : model === "grab-3" ? 1.05 : 1.3;
        const h = hBase * (0.86 + hash(fi, r * 23 + c, 61) * 0.22);
        out.push({
          id: `grab-${fi}-${r}-${c}`,
          name: model,
          kind: model === "eisenkreuz" ? "cross" : "gravestone",
          x, z, rot: yaw, heightM: h,
          widthM: model === "eisenkreuz" ? 0.7 : 0.5,
          depthM: 0.16,
          tiltX: leanFwd, tiltZ: leanSide,
          placeholder: model === "eisenkreuz" ? "cross" : "slab",
        });
      }
    }
  }
  return out;
}

const PROPS: OrtProp[] = [...FIXED_PROPS, ...buildGravestones(), ...DEKO_PROPS];

/**
 * K114: Fuss-/Sockelkollider fuer die 7 grossen Statuen/Wasserspeier
 * (weinender Engel, kopflose Heilige, Engel-Blick/SO/gefallen, 2 Speier).
 * Form/Groesse aus public/v2/deko/deko.json (DEKO_MASS); das Sensenmann-
 * Denkmal steht bereits als "denkmal" in OBSTACLES. Kleinteile, kniende
 * Trauernde (1,2 m) und offene Graeber bleiben begehbar. Die Kollider
 * blockieren nur Bewegung (keine Projektile/Sicht). Der gute Bot koppelt
 * seine Ausweichzone an die Kollidergroesse (botBlockedAt).
 */
function buildDekoObstacles(): OrtObstacle[] {
  const covered = new Set(["denkmal"]);
  const out: OrtObstacle[] = [];
  for (const p of PROPS) {
    if (covered.has(p.id) || p.kind === "gate" || p.kind === "tree") continue;
    const largeStatue = p.kind === "statue" && p.heightM >= 2.0;
    const speier = p.name.startsWith("wasserspeier");
    if (!largeStatue && !speier) continue;
    const mass = DEKO_MASS[p.name];
    const col = mass?.col;
    if (!col || mass.small) continue;
    const base = {
      id: `koll-${p.id}`,
      kind: "prop" as const,
      x: p.x, z: p.z,
      heightM: p.heightM,
      blocksMovement: true,
      blocksProjectiles: false,
      blocksSight: false,
    };
    if (col.form === "circle") {
      out.push({ ...base, shape: "circle", r: col.r });
    } else {
      let w = col.w, d = col.d;
      if (Math.abs(Math.sin(p.rot)) > 0.7) { const t = w; w = d; d = t; }
      out.push({ ...base, shape: "rect", w, d });
    }
  }
  return out;
}

const DEKO_OBSTACLES = buildDekoObstacles();

// --- Lichter ---------------------------------------------------------------
const LIGHTS: OrtLight[] = [
  { id: "laterne-1", x: -9.5, z: -21, kind: "lantern", lit: true, color: 0xffb066, intensity: 7, distanceM: 9, heightM: 2.35, flickerHz: 7 },
  { id: "laterne-2", x: -3.5, z: -12, kind: "lantern", lit: false, color: 0xffb066, intensity: 0, distanceM: 8, heightM: 2.35 },
  { id: "laterne-3", x: 8.5, z: 3.5, kind: "lantern", lit: false, color: 0xffb066, intensity: 0, distanceM: 8, heightM: 2.35 },
  { id: "laterne-4", x: 19, z: -3.5, kind: "lantern", lit: false, color: 0xffb066, intensity: 0, distanceM: 8, heightM: 2.35 },
  { id: "kapelle-fenster", x: 11, z: -23.4, kind: "window", lit: true, color: 0xff9a4a, intensity: 2.2, distanceM: 7, heightM: 3.4, flickerHz: 1.3 },
];

// --- Nebelzonen ------------------------------------------------------------
const FOG_ZONES: OrtFogZone[] = [
  { id: "nebel-west", shape: "ellipse", x: -32, z: 4, rx: 7, rz: 12, density: 0.75, heightM: 1.4, fromS: 0, toS: 1800 },
  { id: "nebel-sued", shape: "rect", x: 0, z: 27, w: 68, d: 5, density: 0.55, heightM: 1.1, fromS: 0, toS: 1800 },
  { id: "nebel-teich", shape: "ellipse", x: 24, z: 20, rx: 7, rz: 5, density: 0.6, heightM: 0.9, fromS: 0, toS: 1800 },
  { id: "nebel-kapelle", shape: "ellipse", x: 11, z: -23, rx: 8, rz: 5, density: 0.5, heightM: 1.6, fromS: 0, toS: 1800 },
  { id: "nebel-mitte", shape: "ellipse", x: 0, z: 0, rx: 11, rz: 9, density: 0.3, heightM: 0.8, fromS: 0, toS: 1800 },
];

// --- Kleinteile-Streuung (je Seed; Dichte/Flaeche) -------------------------
const SCATTER: OrtScatterRule[] = [
  { model: "grasbusch-a", surfaces: ["grass", "gravefield", "plaza"], density: 3.4, minScale: 0.7, maxScale: 1.3, heightM: 0.5, pathClearanceM: 0.6, castShadow: false },
  { model: "grasbusch-b", surfaces: ["grass", "gravefield"], density: 2.4, minScale: 0.65, maxScale: 1.2, heightM: 0.45, pathClearanceM: 0.6, castShadow: false },
  { model: "mooskissen", surfaces: ["grass", "gravefield"], density: 0.8, minScale: 0.7, maxScale: 1.2, heightM: 0.18, pathClearanceM: 0.8, castShadow: false },
  { model: "leuchtpilz-gross", surfaces: ["grass", "gravefield"], density: 1.80, minScale: 0.75, maxScale: 1.1, heightM: 0.28, pathClearanceM: 0.6, castShadow: false },
  { model: "leuchtpilz-klein", surfaces: ["grass", "gravefield", "water"], density: 3.20, minScale: 0.75, maxScale: 1.15, heightM: 0.16, pathClearanceM: 0.4, castShadow: false },
  { model: "kiesel", surfaces: ["path", "plaza"], density: 3.0, minScale: 0.6, maxScale: 1.1, heightM: 0.09, pathClearanceM: 0, castShadow: false },
  { model: "totholz", surfaces: ["grass", "gravefield"], density: 0.06, minScale: 0.7, maxScale: 1.1, heightM: 0.42, pathClearanceM: 2.0, castShadow: false },
  { model: "farn", surfaces: ["grass", "gravefield"], density: 0.4, minScale: 0.7, maxScale: 1.1, heightM: 0.5, pathClearanceM: 1.4, castShadow: false },
];

export const FRIEDHOF: OrtDef = {
  id: "friedhof",
  name: "Der ummauerte Friedhof",
  version: 1,
  widthM: W,
  heightM: H,
  centerWorld: { x: 64, z: 64 },
  playerStart: { x: 0, z: 4 },
  rules: {
    minWalkableRatio: 0.65,
    minPathWidthM: 4.0,
    minSpawnDistanceM: 6.0,
    bossArenaRadiusM: 4.2,
  },
  walls: WALLS,
  paths: PATHS,
  plaza: { x: 0, z: 0, r: 9 },
  graveFields: GRAVE_FIELDS,
  openGraves: OPEN_GRAVES,
  water: [
    { id: "teich", x: 24, z: 20, w: 10, d: 7, shape: "ellipse", slowPlayer: 0.6, slowEnemy: 0.75, surfaceY: 0.035 },
  ],
  obstacles: [...OBSTACLES, ...DEKO_OBSTACLES],
  spawnSources: SPAWN_SOURCES,
  bossEntrances: BOSS_ENTRANCES,
  props: PROPS,
  lights: LIGHTS,
  fogZones: FOG_ZONES,
  scatter: SCATTER,
  timeline: {
    gateCloseFromS: 900,
    gateCloseToS: 1200,
    gravesOpenAtS: 600,
    fogDensityEnd: 1.6,
    dawnFromS: 1680,
  },
};

export const ORTE: Record<string, OrtDef> = {
  friedhof: FRIEDHOF,
};

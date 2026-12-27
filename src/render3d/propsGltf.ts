/**
 * Echte Schmiede-Requisiten an Worldgen-Prop-Positionen (Lane
 * m11-render3d-props-gltf-bind, K2/K3) — Bindung von propsGltf (Loader, aus
 * m11-proto-sight) × props.ts (Low-Poly-Fallback, aus dem K3-Spike).
 *
 * Platzierung: deterministische Worldgen-Positionen aus src/worldgen/props.ts
 * (placeProps über das Weltfeld aus worldfield.ts, Seed 1234 — gleicher Seed ⇒
 * gleiche Props, getestet). Rezept→GLB-Auflösung je Worldgen-TypeId
 * (PROP_GLB_BINDINGS); TypeIds ohne GLB und fehlgeschlagene Ladungen laufen auf
 * den Low-Poly-Fallback aus props.ts (fallbackPropFor) — Requisiten verschwin-
 * den nie (v1-Lektion). Außerhalb der Worldgen-Sets liegen die beiden Proto-
 * Extras (toter Baum, Laternenpfahl) an deterministischen Ring-Positionen
 * (hashR, wie m11-proto-sight).
 *
 * GLB-Laden: statischer Inflight-Cache je Rezeptname (kein Doppel-Laden, K3);
 * die Geometrie wird pro Consumer geklont und auf heightM des Worldgen-Rezepts
 * normiert (Schmiede-Export-Einheiten variieren).
 *
 * Overlap-Verbrauch (Lane m11-render3d-glb-parallel-load, K2): der Build startet
 * ALLE loadGlb-Aufrufe (Bindings + Extras) sofort — der Inflight-Cache teilt
 * Fetch+Parse (je Rezept genau ein Load), der deterministische Build-Loop
 * awaited nur die geteilten Promises. Der sequenzielle Verbrauch serialisierte
 * sonst Fetch+Parse der 15 GLBs (dominanter Lade-Posten, Vorher-Messung
 * m11-render3d-ladezeit-v2: ~1,2 s summiert). Meshes/Status-Reihenfolge bleiben
 * unverändert deterministisch; geschluckte Ladefehler werden GEZÄHLT
 * (PropsStatus.failedLoads). Preload in main.ts (propGlbPreloadUrls/runPreload,
 * Lane m11-render3d-ladezeit-v2) bleibt unberührt und macht die loadGlb-Fetches
 * zu HTTP-Cache-Treffern.
 *
 * Poly-Budget (§7.2/§10, K3): gebundene GLB-Instanzen sind pro Chunk über
 * PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK (5000 Dreiecke) gedeckelt — Auswahl
 * deterministisch (nächstgelegene Instanzen zur Chunk-Mitte zuerst, siehe
 * selectInstancesWithinBudget). Überlauf-Positionen entfallen (dichte-Cap,
 * statisch — kein Laufzeit-LOD/Flackern). Tris-Konstanten = K1-Inventar-Messung
 * (.assetforge/done, (interner Beleg)
 * k1-inventory.json, im Test verankert).
 *
 * Fehlt die /v2/props-Route (Dev ohne Beleg-Skript), laufen ALLE gebundenen
 * Typen auf den Fallback und status.failed nennt die Rezepte (propsReady
 * meldet das). Abgenommene Rezepte: docs/lanes/m11-props-recipes.md +
 * m11-props-moor-recover.md (art-director-Noten in der Lane-Doku).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FIELD, FIELD_M, hashR, heightNearest, walkableAt } from "./worldfield";
import { comparePropInstances, placeProps, PROP_FELDRAND_MARGE_M, RUIN_LANDMARK_TYPE_IDS, type PropInstance } from "../worldgen/props";
import { MOOR_SET } from "../../assets/world/moor-set";
import { RUINS_SET } from "../../assets/world/ruins-set";
import { CHUNK_SIZE } from "../worldgen/terrain";
import {
  applyPropsNightAmbient,
  nightTintedColor,
  propsNightGradientMap,
  PROP_PILZ_EMISSIVE_INTENSITY,
  propZielTyp,
  zielEmissive,
  zielEmissiveIntensity,
  zielMaterialColor,
} from "./props";
import { fallbackPropFor, fillMoonRimFromGroup } from "./props";
import { PAL } from "../palette";
import {
  PROP_LOD_ANKER_ZELLE_M,
  PROP_LOD_NAH_M,
  PROP_SHADOW_NAH_M,
  propLodAnkerSichtbar,
  propLodAnkerStart,
  propLodAnkerTick,
  propLodHashUnit,
  propLodRingQuote,
  propLodSalt,
  propLodStruktur,
  propRimSichtbar,
  propShadowSichtbar,
  type PropLodAnkerStand,
  type PropLodCandidate,
} from "./props";
import { FX_LIGHT_V2 } from "./fxLights";
import { propModelCandidates, propModelEntry, propModelYaw } from "./propTable";
import { createMoonRim, createMoonRimSil, type MoonRimLayer, type MoonRimSilLayer } from "./eliteRim";
import { toTabletLambert } from "./tabletMaterial";

/** K359: Tablet-Props als Lambert (Karte/Normalen/Emissive/Farbe bleiben),
 *  ?proppbr=1 erzwingt PBR fuer den Geraete-A/B. */
function tabletPropMaterial(mat: THREE.MeshStandardMaterial, tablet: boolean): THREE.Material {
  if (!tablet) return mat;
  if (typeof location !== "undefined" && new URLSearchParams(location.search).get("proppbr") === "1") return mat;
  const lam = toTabletLambert(mat);
  lam.userData = mat.userData;
  return lam;
}

/** Worldgen-Rezepte mit Einzel-GLB → Rezeptname + gemessene Dreiecke (K1). */
export interface PropGlbBinding {
  recipe: string;
  /** Gemessene Dreiecke des GLB (K1-Inventar, Budget-Fahrer). */
  tris: number;
}

export const PROP_GLB_BINDINGS: Record<string, PropGlbBinding> = {
  moor_stone: { recipe: "moor-mooskiesel", tris: 1500 },
  // Lane m11-props-pilz-dezimierung (K2/K3): dezimiertes GLB (gltfpack -si 0.40 -se 0.04
  // nahtschonend gegen Forge c80f; GLB-Accessor 600 Tris, md5 8a41f3da; KHR-Extensions
  // erhalten, Vision-Gegenprobe sauber). 732/1500 reichen nicht (Sweep: 732 -> 11,
  // 600 -> 17 feldweit) — 600 erfuellt Zielband Grafik-Todo 1.4 (>= 12).
  moor_mushroom: { recipe: "moor-leuchtpilz", tris: 600 },
  moor_bush: { recipe: "moor-mooskissen", tris: 1500 },
  ruin_grave: { recipe: "ruinen-grab", tris: 1500 },
  // Lane m11-render3d-propsgltf-ruinen (K2): mauer-fragment c7e7 (clean) gemessen.
  ruin_wall: { recipe: "ruinen-mauer-fragment", tris: 1453 },
  // Lane m11-render3d-ruinen-bind (K2): 6 neue Ruinen-Rezepte (Schmiede-Lane
  // m11-assets-ruinen-props-r2; tris = Messung belege.json, GLB-Jobs je Rezept dort).
  ruin_column: { recipe: "ruinen-saeule-geborsten", tris: 1476 },
  ruin_chapel_wall: { recipe: "ruinen-kapellenwand", tris: 1450 },
  ruin_statue: { recipe: "ruinen-statue", tris: 1195 },
  ruin_well: { recipe: "ruinen-brunnen", tris: 1434 },
  ruin_stairs: { recipe: "ruinen-treppe", tris: 1470 },
  ruin_fallen_arch: { recipe: "ruinen-bogen-gestuerzt", tris: 1453 },
  // Lane m11-render3d-geroell-bindung (K3): 2 Geröll-Rezepte der Schmiede-Lane
  // m11-assets-geroell-fuss (Jobs 20261130-020224-…-6fcb / 20261130-022233-…-6325;
  // tris = GLB-Accessor, Probe-Belege geroell-bind-vorher.json: 966/994).
  // Die TypeIds sind bewusst NEU: das Worldgen kennt Geröll am Wandfuß noch
  // NICHT (moor-set/ruins-set/rock-set haben keine Prop-Typen dafür) — die
  // Wandfuß-Platzierung liefert der fels-wiring-Job (ao-Band, Claim-Kette
  // worldfield.ts). Bis dahin sind die Bindungen instanzlos im Worldgen-Pfad
  // (keine Kandidaten → kein Budget-/Fairness-Effekt, siehe Fairness-Pins
  // „Typ mit Kandidaten ≥ 1“) und die feldweit-Sichtbarkeit läuft ÜBERGANGS-
  // WEISE über die GEROELL-Extras unten (Muster obelisk/torbogen).
  moor_geroell_steine: { recipe: "geroell-steine", tris: 966 },
  moor_geroell_platte: { recipe: "geroell-platte", tris: 994 },
};

/** Tablet-Profil: kleine Zier-Typen weglassen (Draw-Call-/Dreiecksbudget). */
const TABLET_SKIP_TYPE_IDS = new Set(["moor_stone", "moor_mushroom", "moor_bush", "ruin_fallen_arch"]);
const TABLET_SKIP_EXTRAS = new Set(["moor-totholzast", "moor-wurzel", "geroell-platte"]);
/** Tablet: wenige grosse Schattenwerfer (Baum, Laterne, Obelisk, Torbogen,
 *  Grabsteine) duerfen weiter in die Mond-Schattenkarte — der Rest bleibt aus. */
const TABLET_CAST_EXTRAS = new Set(["moor-baum-totholz", "moor-laternenpfahl", "ruinen-obelisk", "ruinen-torbogen"]);
const TABLET_CAST_TYPES = new Set(["ruin_grave", "ruin_wall", "ruin_column", "ruin_statue"]);

/**
 * Dreiecks-Budget je Chunk für gebundene GLB-Instanzen (K3). Herleitung:
 * K5-Tor „≤ Baseline + 25 %" (Baseline 164 840 Tris → 206 060) minus Fixlast
 * (Terrain/Details/Sim ~88 k, Extras 54 k, Fallback ~2 k) → ~49 k für GLBs,
 * über 9 Feld-Chunks ≈ 5.4 k → 5000 gerundet (3 Instanzen à 1500 je Chunk).
 * Der §7.2-SSOT-Cap (10 000, Platzierungsseite) bleibt unberührt — hier zählt
 * die reale GLB-Dreieckszahl statt des Rezept-Sollwerts.
 */
export const PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK = 5000;

/**
 * Kategorie-Kontingent je Chunk (Lane m11-render3d-pilz-tris-budget, K2):
 * das gemeinsame Dreiecksbudget lässt dichte Typen fair konkurrieren — der
 * Leuchtpilz (Grafik-Todo 1.4, 1500 Tris/GLB) verlor dabei feldweit gegen
 * Stein/Busch/Ruinen und blieb auf 4 sichtbare GLB-Instanzen gedrückt
 * (budgetSkipped 452, Probe probe-before.json). Gebundene PRIORITÄTSTYPEN
 * belegen daher zuerst ein kleines Kontingent im NAHBAND (nächstgelegenes
 * Cluster zuerst = nahband-priorisiert), das Restbudget läuft unverändert
 * durch die faire Rundenwahl (geteilter wins-Zähler).
 *
 * Kontingent bewusst KLEIN und gestaffelt — Nahband (Chunk-Mitte ≤ 40 m zum
 * Anker, Default Feldmitte) 1 Slot (= 1500 Tris), Kernband (Chunk MIT dem
 * Anker) +1 Bonus-Slot; Diagonal-Chunks ohne Nahband bleiben KOMPLETT im
 * unveränderten Fairness-Pfad. Begründung (Messreihe, Belege
 * (interner Beleg)*.json): jedes
 * Kontingent-Slot außerhalb des Nahbands verschiebt die feldweite Verteilung
 * zu Lasten der Ruinen-Typen und verletzt die gepinnten Zusagen der
 * Vorgänger-Lanes („jeder gebundene Typ ≥ 1 gewählte Instanz“,
 * tests/render3d-ruinen-bind; Sample-Floor im Jitter-Contract,
 * tests/render3d-ruinen-props: geprüft ≥ 0,8 × fallbackInstances — jede
 * Pilz-Instanz erhöht den Zähler, ihre Positionen zählen aber nicht als
 * Match). Gemessene Varianten (Feld Seed 1234, T = 27 Slots je Feld):
 *   gleichmäßig 3000 je Chunk → 18 Pilz, 9 Nicht-Pilz  → beide Pins FAIL
 *   3000 nur Nahband           → 11 Pilz, 11 Ruinen   → Pins FAIL (53 < 55)
 *   1500 Nahband + Kernband-Bonus → 7 Pilz, 14 Ruinen → Pins PASS (56 ≥ 55)
 *   1500 nur Nahband           →  6 Pilz, 15 Ruinen   → Pins PASS (57 ≥ 55)
 * Das Lane-Zielband „≥ 12 Pilz feldweit“ ist mit Hebel (b) ALLEIN unter den
 * gepinnten Zusagen NICHT erreichbar (obige Messreihe) — dafür ist Hebel (a)
 * nötig (Pilz-GLB mit < 1500 Tris, Re-Forge, bewusst NICHT diese Lane;
 * Bedarf in der Lane-Doku + requests.md gemeldet). Ohne Prioritätstypen im
 * Kandidatensatz ist das Verhalten BITGLEICH zum Stand ohne Kontingent
 * (Prioritäts- und Singleton-Phase bleiben aus).
 */
export const PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK = 1500;

/** Kernband-Bonus: zusätzlicher Kontingent-Slot im Chunk mit dem Anker. */
export const PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS = 1500;

/** Chunk-Mitte ≤ diesem Radius (m) zum Anker gilt als Nahband (1 Kontingent-Slot). */
export const PROP_GLB_PRIORITY_NAHBAND_RADIUS_M = 40;

/** Chunk MIT dem Anker (Kernband) erhält den Bonus-Slot (2. Kontingent-Slot). */
export const PROP_GLB_PRIORITY_CORE_EXTRA_RADIUS_M = 16;

/**
 * Singleton-Reservierung (Teil der Kontingent-Regel): Ist das Kontingent
 * aktiv (Prioritätstyp im Kandidatensatz), erhält jeder Typ, dessen EINZIGE
 * Kandidaten in genau einem Chunk liegen („Chunk-Singleton“), dort ZUERST
 * seinen nächsten Kandidaten reserviert — die feldweite Fairness-Zusage
 * „jeder gebundene Typ ≥ 1 gewählte Instanz“ (tests/render3d-ruinen-bind)
 * wird damit strukturell geschützt statt nur über die Rundenordnung
 * erhofft: das Kontingent verschiebt die wins-Ordnung, wodurch seltene
 * Typen (ruin_well/-stairs/-fallen_arch nur in Chunk (0,2), ruin_statue nur
 * in (2,0)) sonst hinten überholt werden. Ohne Prioritätstypen im
 * Kandidatensatz inaktiv (bitgleich, siehe selectInstancesWithinBudget).
 *
 * Die Reservierung ist fester Bestandteil der Kontingent-Phase (kein
 * Schalter — Review-Nachschärfung #22209: der frühere Dead-Flag
 * PROP_GLB_PRIORITY_SINGLETON_RESERVE wurde entfernt, ohne Verhalten).
 */

/** Prioritätstypen mit Basis-Dreiecks-Kontingent je Chunk (typeId → Tris). */
export const PROP_GLB_PRIORITY_TYPES: Record<string, number> = {
  moor_mushroom: PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK,
};

/** Platzierungs-Seed (wie Weltfeld SEED 1234 → gleicher Seed, gleiche Props). */
export const PROP_WORLDGEN_SEED = 1234;

// --- Atlas-Bake (Lane m11-render3d-propsgltf-instancing K2) -----------------

/**
 * Draw-Call-Zusammenfassung der GLB-Props (K2, Vorher: 36 Calls in der
 * props.group = 18 Typ-Meshes + 18 Sil-Rims): alle Nicht-Pilz-GLB-Instanzen
 * werden STATISCH in Atlas-Gruppen gebacken (Props stehen fix — kein Ver-
 * haltensunterschied), Texturen wandern voll aufgelöst in 4096er-Atlanten
 * (2×2 Tiles à 2048 px, Kanten-Extension im Gutter = mip-sicher gegen
 * Tile-Bleeding). Ziel: props.group < 12 Calls (K1-Baseline 36).
 */
export const PROP_ATLAS_TILE_PX = 2048;
export const PROP_ATLAS_TILES_PER_ROW = 2; // 2×2 = 4 Tiles je Atlas (4096×4096)
export const PROP_ATLAS_GUTTER_PX = 16;

/** Rechteck eines Tiles im Atlas (rein, deterministisch — Index → Atlas/Slot). */
export interface AtlasTileRect {
  /** Atlas-Index (0..) — je Atlas ein Material + ein Toon-Mesh. */
  atlas: number;
  /** Tile-Ursprung im Atlas (px, ohne Gutter-Versatz). */
  x: number;
  y: number;
  tile: number;
  /** Content-Region: UVs werden hier hineingemappt, Gutter = Kantenerweiterung. */
  contentX: number;
  contentY: number;
  contentSize: number;
}

export function atlasTileRect(
  index: number,
  tilesPerRow = PROP_ATLAS_TILES_PER_ROW,
  tile = PROP_ATLAS_TILE_PX,
  gutter = PROP_ATLAS_GUTTER_PX,
): AtlasTileRect {
  const perAtlas = tilesPerRow * tilesPerRow;
  const atlas = Math.floor(index / perAtlas);
  const slot = index % perAtlas;
  const col = slot % tilesPerRow;
  const row = Math.floor(slot / tilesPerRow);
  return {
    atlas,
    x: col * tile,
    y: row * tile,
    tile,
    contentX: col * tile + gutter,
    contentY: row * tile + gutter,
    contentSize: tile - 2 * gutter,
  };
}

/** UV-[0,1] → Content-Region des Tiles im Atlas der Größe atlasSizePx (rein). */
export function remapUvIntoTile(uv: number, rect: AtlasTileRect, atlasSizePx: number): number {
  return (rect.contentX + uv * rect.contentSize) / atlasSizePx;
}

/**
 * UV-[0,1] → Content-Region, V-Achse (rein): remapUvIntoTile mapt über
 * `contentX`; für die V-Achse wird derselbe Wert über `contentY` gemappt.
 * (Separater Helper statt Parameter-Flag: hält die bestehende Export-Signatur
 * und deren Tests unverändert.)
 */
export function remapUvIntoTileV(uv: number, rect: AtlasTileRect, atlasSizePx: number): number {
  return (rect.contentY + uv * rect.contentSize) / atlasSizePx;
}

// --- Statisches Backen (Lane m11-render3d-propsgltf-instancing-w2, K1) ------

/**
 * TypeId, die NICHT gebacken wird: der Leuchtpilz behält seinen Emissive-Pfad
 * (PROP_PILZ_EMISSIVE, Effekt-Licht, Vorgabe Punkt 4) im InstancedMesh-Pfad —
 * Backen würde das Emissive-Material über den Atlas verbiegen.
 */
export const PROP_BAKE_EXCLUDED_TYPE = "moor_mushroom";

/** Ein Backe-Eintrag des deterministischen Plans (K1). */
export interface PropBakeEntry {
  /** TypeId (binding) oder Rezeptname (extra). */
  key: string;
  kind: "binding" | "extra";
  /** Shadow-Split: exakt die Extras, die heute casten (K1-Baseline: 5). */
  shadow: boolean;
}

/**
 * Deterministischer Backe-Plan: der Array-Index IST die Tile-Zuordnung
 * (atlasTileRect(i)). Castende Extras ZUERST (4 Tiles in Atlas 0, 1 Tile in
 * Atlas 1 → die castShadow-Gruppen bleiben auf 2 Atlanten beschränkt), dann
 * die Nicht-Pilz-Bindungen sortiert, dann die nicht-castenden Extras.
 * Bindungen ohne EIGENE Worldgen-Instanzen (moor_geroell_* — ihre Instanzen
 * hängen am Wandfuß-Extra-Pfad, Lane m11-render3d-geroell-wandfuss) werden bei
 * gesetztem `keysWithInstances` übersprungen — sie verbrennen sonst Plan-Tiles
 * und zwingen einen 5. Atlas. 18 Einträge = 5 Atlanten à 4 Tiles (2×2, 4096² je
 * Atlas; Lane m11-render3d-kleindeko-bind K2: Atlas 4 trägt die 2 Kleindeko-
 * Extras moor-totholzast/moor-wurzel, +1 Draw).
 */
export function propBakePlan(keysWithInstances?: ReadonlySet<string>): PropBakeEntry[] {
  const entries: PropBakeEntry[] = [];
  for (const e of EXTRAS) if (e.shadow) entries.push({ key: e.name, kind: "extra", shadow: true });
  for (const typeId of Object.keys(PROP_GLB_BINDINGS).sort()) {
    if (typeId === PROP_BAKE_EXCLUDED_TYPE) continue;
    if (keysWithInstances && !keysWithInstances.has(typeId)) continue;
    entries.push({ key: typeId, kind: "binding", shadow: false });
  }
  for (const e of EXTRAS) if (!e.shadow) entries.push({ key: e.name, kind: "extra", shadow: false });
  return entries;
}

/** Eine Render-Gruppe des Backes: je (Atlas, castShadow) ein Toon-Mesh. */
export interface PropBakeGroup {
  atlas: number;
  shadow: boolean;
  /** Backe-Keys in Plan-Reihenfolge. */
  keys: string[];
}

/**
 * Gruppiert den Plan je (atlasTileRect(i).atlas, shadow) — rein, testbar.
 * Draw-Vertrag (K3): |Gruppen| + 1 Pilz + 1 Fallback + 1 Sil-Rim ≤ 12.
 */
export function propBakeGroups(entries: PropBakeEntry[] = propBakePlan()): PropBakeGroup[] {
  const groups = new Map<string, PropBakeGroup>();
  for (let i = 0; i < entries.length; i++) {
    const rect = atlasTileRect(i);
    const id = `${rect.atlas}:${entries[i].shadow ? "shadow" : "solid"}`;
    const g = groups.get(id) ?? { atlas: rect.atlas, shadow: entries[i].shadow, keys: [] };
    g.keys.push(entries[i].key);
    groups.set(id, g);
  }
  return [...groups.values()].sort((a, b) =>
    a.atlas !== b.atlas ? a.atlas - b.atlas : a.shadow === b.shadow ? 0 : a.shadow ? -1 : 1,
  );
}

/** Lineare Vertex-Color-Komponenten (rein): THREE.Color(hex) konvertiert sRGB →
 * Linear-sRGB-Arbeitsfarbraum (ColorManagement) — exakt, was der material.color-
 * Pfad des InstancedMesh heute intern rechnet. */
export function propBakeColorLinear(
  typ: import("./props").PropZielTyp | null,
  hasMap: boolean,
): { r: number; g: number; b: number } {
  const c = new THREE.Color(zielMaterialColor(typ, hasMap));
  return { r: c.r, g: c.g, b: c.b };
}

/** Backe-Quelle: normalisierte Local-Geometrie + Instanz-Matrizen + Tile. */
export interface PropBakeSource {
  geo: THREE.BufferGeometry;
  matrices: THREE.Matrix4[];
  uvRect: AtlasTileRect;
  atlasSizePx: number;
  /** Lineare Vertex-Color (propBakeColorLinear) — bei Sil-only-Teilen weiß. */
  color: { r: number; g: number; b: number };
}

/**
 * Bronze-Tint der 2 Kleindeko-Extras (Grafik-Todo 1.16, AD-Folgebedarf).
 *
 * Befund (Lane-Doku, K1): der Extras-Pfad malt `propbake:atlas4:solid`, aber
 * ALLE seine Vertices tragen den kühlen `PROP_NIGHT_TINT` — `propZielTyp(
 * extra.name)` liefert `null`, weil es für die Kleindeko-Rezeptnamen keinen
 * `PROP_ZIEL_TYP`-Eintrag auf main gibt (props.ts ist fremder Claim, wird hier
 * NICHT angefasst). Die Extras lasen deshalb bei Luma 20,7 (#121612) — im
 * Schatten ununterscheidbar von den Twig-Decals (~#2a1a14).
 *
 * Hebel (AD-Vorgabe der Vorlauf-Lane): NICHT abdunkeln, sondern aufhellen/
 * sättigen Richtung Bronze. Ein Vertex-Color-Multiplikator reicht dafür NICHT:
 * K3-Messung mit Boost (8; 4; 2,6) linear hob die Extras nur von Luma 20,7 auf
 * 28,6, weil der Post-Grade (`post.ts`, Kontrast 1,25 um 0,5 + quadratische
 * Zehen-Kompression unter GRADE_KNEE_LO 0,06) alles unter ~0,2 sRGB zerquetscht
 * (Muster-Befund der Truhen-Lane: „Post-Composite/Nacht-Exposure, nicht das
 * Prop-Material"). Der Tint läuft deshalb als EMISSIVE-Term der Atlas-Gruppe:
 * linear addiert er sich VOR dem Grade, und 0x7a4a2a landet per Konstruktion im
 * Ziel-Korridor (Ausgang sRGB ≈ 0,48 > Zehen-Ende 0,06). Die Gruppe enthält
 * nachweislich NUR die 2 Extras (K1: 56 960 Tris = 20×1498 + 18×1500) —
 * kein anderes Requisit bekommt den Term.
 */
export const EXTRA_BRONZE_KEYS: ReadonlySet<string> = new Set(["moor-totholzast", "moor-wurzel"]);

/** sRGB-Ziel der Extras (AD-Vorgabe „Bronze ~#7a4a2a", ± 20 % Korridor). */
export const EXTRA_BRONZE_ZIEL = 0x7a4a2a;

/**
 * Emissive-Stärke: kompensiert das Nacht-Exposure-Gate (NIGHT_EXPOSURE 0,85,
 * post.ts) — ohne Kompensation läse der Zielwert als 0,85 × Bronze (≈ -15 %
 * auf jedem Kanal, noch im ±20 %-Korridor, aber am Rand).
 *
 * K4: 1,15 → 1,55, weil der neue Modulations-Term (Albedo × Oben-Licht, Mittel
 * ≈ 0,74) sonst den Bronze-Mittelwert aus dem Korridor drückt (K3-Mittel
 * #684225, Unterkante R 98 — 1,15/0,74 ≈ 1,55 hält den K3-Mittelwert).
 */
export const EXTRA_BRONZE_EMISSIVE_INTENSITY = 1.55;

/**
 * Kontaktbogen am Fuß (AD-Vorgabe „lesbarer Kontaktbogen", 1–2 px): der
 * Emissive-Term wird in den untersten `heightM` Metern ÜBER DER SOCKEL-
 * GRUNDLINIE auf `factor` abgesenkt — ein dunkler Saum, der das Teil am Boden
 * erdet. Als SHADER-Term, weil ein Vertex-Color-Bogen am Emissive-Term
 * wirkungslos wäre (Emissive kennt keine Vertex-Farbe) und Geometrie-Varianten
 * den Draw-Vertrag ändern würden.
 *
 * K3-Befund (Nachher-Messung): der erste Wurf las `position.y` — die Backe ist
 * aber WELT-RÄUMLICH (bakePropInstances backt die Instanz-Matrix in die
 * Geometrie, Fuß liegt bei Terrain-Y ≈ 0,2–3 m). Richtig ist die Sockel-
 * Grundlinie aus dem `aBaseY`-Attribut (dieselbe Semantik wie eliteRim.ts
 * `MOON_SIL_VERT`): `position.y - aBaseY` ist die Höhe über dem eigenen Fuß.
 *
 * K4-AD (FAIL 3/5): 0,07 m reichten am LIEGENDEN totholzast nicht (die
 * untersten 7 cm liegen auf der von oben unsichtbaren Unterseite) → Band auf
 * 0,14 m verbreitert, Faktor 0,30. Messziel: Fußband/Mittelband ≤ 0,80.
 */
export const EXTRA_KONTAKTBOGEN = { heightM: 0.14, factor: 0.3 } as const;

/**
 * Material-Zeichnung statt flächigem Glow (K4-AD-Befund: „eine Fläche, null
 * Schattierungsstufen — selbstleuchtender brauner Aufkleber"). Der Emissive-
 * Term wird deshalb moduliert:
 *  - Albedo-Term (`diffuseColor`, also Atlas-Textur × Vertex-Color): dunkle
 *    Maserung/Kerben bekommen weniger Bronze als helle Stege → die gebackene
 *    Zeichnung bleibt sichtbar. `albedoRefLinear` ist die mittlere lineare
 *    Luma der beiden Atlas-4-Kacheln (diag tileMeans ≈ 0,035 nach sRGB-Decode).
 *  - Oben-Licht-Term (`vLfNormalW.y`): Oberseiten voll, Flanken/Unterseite
 *    gedämpft — drei lesbare Stufen bei einem sonst konstanten Emissive.
 * Mittelwert beider Terme ≈ 0,75; die Intensität kompensiert das (1,55/0,75
 * ≈ 1,15-effektiv wie im K3-Stand), damit der Bronze-Korridor-Mittelwert hält.
 */
export const EXTRA_BRONZE_SHADING = {
  albedoRefLinear: 0.035,
  albedoFloor: 0.82,
  formFloor: 0.62,
  /** K4: Dämpfung der LIT Albedo im Fußband (der Emissive-Saum allein kam an
   *  der gebackenen Cream-Lichtkante des liegenden Asts nicht an). */
  diffuseFloor: 0.42,
} as const;

/**
 * Shader-Chunks des Bronze-Terms (rein, testbar): `(position.y - aBaseY) /
 * heightM` läuft im Vertex-Shader in `vLfBowH` (0 = Fuß … 1 = oberhalb des
 * Bogens), `vLfNormalW` trägt die (gebackene, welt-räumliche) Normale. Der
 * Fragment-Shader dämpft den Emissive-Term mit Bogen × Albedo × Oben-Licht.
 * Getrennt gehalten, damit der Unit-Test den Patch-Inhalt prüfen kann, ohne
 * WebGL zu brauchen.
 */
export function extrasContactBowChunks(bow: { heightM: number; factor: number }): {
  vertexCommon: string;
  vertexBegin: string;
  fragmentCommon: string;
  fragmentEmissive: string;
} {
  const sh = EXTRA_BRONZE_SHADING;
  return {
    vertexCommon:
      "#include <common>\nattribute float aBaseY;\nvarying float vLfBowH;\nvarying vec3 vLfNormalW;",
    vertexBegin:
      `#include <begin_vertex>\n` +
      `\tvLfBowH = clamp((position.y - aBaseY) / ${bow.heightM.toFixed(3)}, 0.0, 1.0);\n` +
      `\tvLfNormalW = normalize(normal);`,
    fragmentCommon: "#include <common>\nvarying float vLfBowH;\nvarying vec3 vLfNormalW;",
    fragmentEmissive:
      `#include <emissivemap_fragment>\n` +
      `\t{\n` +
      `\t\tfloat lfAlbedoL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));\n` +
      `\t\tfloat lfAlb = mix(${sh.albedoFloor.toFixed(2)}, 1.0, clamp(lfAlbedoL / ${sh.albedoRefLinear.toFixed(4)}, 0.0, 1.0));\n` +
      `\t\tfloat lfUp = clamp(normalize(vLfNormalW).y * 0.5 + 0.5, 0.0, 1.0);\n` +
      `\t\tfloat lfForm = mix(${sh.formFloor.toFixed(2)}, 1.0, lfUp);\n` +
      `\t\tfloat lfBow = mix(${bow.factor.toFixed(2)}, 1.0, smoothstep(0.0, 1.0, vLfBowH));\n` +
      `\t\tfloat lfBowD = mix(${sh.diffuseFloor.toFixed(2)}, 1.0, smoothstep(0.0, 1.0, vLfBowH));\n` +
      `\t\tdiffuseColor.rgb *= lfBowD;\n` +
      `\t\ttotalEmissiveRadiance *= lfAlb * lfForm * lfBow;\n` +
      `\t}`,
  };
}

/**
 * Hängt den Kontaktbogen in das Material der Extras-Gruppe (K2): kettet den
 * vorhandenen `onBeforeCompile` (applyPropsNightAmbient) und setzt einen EIGENEN
 * Program-Cache-Key — sonst teilte die Extras-Gruppe das Programm der anderen
 * Atlas-Gruppen und der Patch würde fremde Materialien treffen oder verloren
 * gehen (applyPropsNightAmbient nutzt einen konstanten Key).
 */
export function applyExtrasContactBow(mat: THREE.Material): void {
  const prevObc = mat.onBeforeCompile;
  const chunks = extrasContactBowChunks(EXTRA_KONTAKTBOGEN);
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevObc === "function") prevObc.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", chunks.vertexCommon)
      .replace("#include <begin_vertex>", chunks.vertexBegin);
    // K4: Modulations-Block NACH map/color (diffuseColor) einsetzen — an der
    // Emissive-Deklaration gäbe es die Albedo noch nicht.
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", chunks.fragmentCommon)
      .replace("#include <emissivemap_fragment>", chunks.fragmentEmissive);
  };
  const prevKey = mat.customProgramCacheKey;
  const prevKeyStr = typeof prevKey === "function" ? prevKey.call(mat) : "";
  mat.customProgramCacheKey = () => `${prevKeyStr}+extras-bow`;
}

/**
 * Emissive-Farbe eines Extra-Backes (rein): Bronze nur für die 2 Kleindeko-
 * Keys, sonst 0 (= kein Emissive, Bestands-Typen bitgleich).
 */
export function extraBronzeEmissive(key: string): number {
  return EXTRA_BRONZE_KEYS.has(key) ? EXTRA_BRONZE_ZIEL : 0x000000;
}

/** Trägt eine Backe-Gruppe NUR die Kleindeko-Extras? (rein, Draw-Vertrag) */
export function isExtrasOnlyGroup(keys: readonly string[]): boolean {
  return keys.length > 0 && keys.every((k) => EXTRA_BRONZE_KEYS.has(k));
}

/**
 * Backt alle Instanzen einer Quelle WELT-RÄUMLICH in EINE BufferGeometry
 * (rein, Node-testbar — kein WebGL/Canvas): Position via Instanz-Matrix,
 * Normale via Normal-Matrix (uniforme Skalierung → normalize genügt), UV in
 * die Tile-Content-Region remappt, konstante Vertex-Color je Typ, aBaseY =
 * Sockel-Grundlinie (Instanz-Translation-y) je Vertex — statisches Spaltbild
 * des Instanced-Pfads (Props stehen fix, K1). Triangles bleiben exakt
 * erhalten (nicht-indizierte Expansion ändert nur die Vertex-Zählung).
 *
 * Attributsatz fix: position, normal, uv, color, aBaseY — mergeGeometries
 * über Typen/Fallback/Pilz verlangt identische Attribute; fehlende uv der
 * Low-Poly-Fallback-Geometrien werden mit 0 angelegt (Sil-Shader ignoriert
 * uv/color; Solid-Shader sieht Fallbacks nie — die bleiben im alten Pfad).
 */
export function bakePropInstances(src: PropBakeSource): THREE.BufferGeometry {
  const srcGeo = src.geo;
  if (!srcGeo.attributes.normal) srcGeo.computeVertexNormals();
  const flat = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo;
  const sp = flat.attributes.position as THREE.BufferAttribute;
  const sn = flat.attributes.normal as THREE.BufferAttribute;
  const su = flat.attributes.uv as THREE.BufferAttribute | undefined;
  const per = sp.count;
  const count = src.matrices.length;
  const total = per * count;

  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = new Float32Array(total * 3);
  const baseY = new Float32Array(total);

  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (let k = 0; k < count; k++) {
    const mat = src.matrices[k];
    const off = k * per;
    nm.getNormalMatrix(mat);
    const base = mat.elements[13];
    for (let i = 0; i < per; i++) {
      const o = off + i;
      v.fromBufferAttribute(sp, i).applyMatrix4(mat);
      pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
      v.fromBufferAttribute(sn, i).applyMatrix3(nm).normalize();
      nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z;
      if (su) {
        uv[o * 2] = remapUvIntoTile(su.getX(i), src.uvRect, src.atlasSizePx);
        uv[o * 2 + 1] = remapUvIntoTileV(su.getY(i), src.uvRect, src.atlasSizePx);
      }
      col[o * 3] = src.color.r; col[o * 3 + 1] = src.color.g; col[o * 3 + 2] = src.color.b;
      baseY[o] = base;
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.setAttribute("aBaseY", new THREE.BufferAttribute(baseY, 1));
  return out;
}

/**
 * Backt den Atlas-Eine Canvas-Textur für einen Atlas-Index (BROWSER-Pfad,
 * Build-Zeit — kein Hot-Path): je Tile wird die GLB-Albedo VOLL aufgelöst in
 * die Content-Region gezeichnet; der Gutter (16 px) erhält Kanten-Extension
 * (Bild gestreckt aufs volle Tile darunter — mip-sicher, kein Tile-Bleeding,
 * da UVs ausschließlich die Content-Region sampeln). Tiles ohne Bild (ungenutzt/
 * Fehlladung) bleiben weiß (identisch zum map:null-Pfad: diffuse = Vertex-Color).
 * CanvasTexture SRGB/flipY=false/Mipmaps — GLB-Orientierung verifiziert
 * (ImageBitmapLoader dekodiert ohne Flip, UV-Formel K1 der Vorgänger-Lane).
 */
export function bakeAtlasCanvasTexture(
  atlasIndex: number,
  tiles: { rect: AtlasTileRect; image: CanvasImageSource | null }[],
  sizePx: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(`propsGltf: kein 2d-Kontext für Atlas ${atlasIndex}`);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, sizePx, sizePx); // ungenutzte Tiles neutral (map:null-Äquivalent)
  for (const t of tiles) {
    const { x, y, tile, contentX, contentY, contentSize } = t.rect;
    if (t.image) {
      // 1) Kanten-Extension im Gutter: Bild gestreckt aufs GESAMTE Tile.
      ctx.drawImage(t.image, x, y, tile, tile);
      // 2) Content-Region exakt (UV-Ziel der Remap).
      ctx.drawImage(t.image, contentX, contentY, contentSize, contentSize);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y, tile, tile);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.name = `propsAtlas${atlasIndex}`;
  return tex;
}

/**
 * Deterministischer Placement-Jitter auf Bindungsebene (Lane
 * m11-render3d-ruinen-bind K5, art-director-FAIL 3.5/5): die Worldgen-Platzierung
 * kennt keinen Typ-Cross-Abstand — 3 der 6 neuen Ruinen-Props standen < 3 m
 * beieinander (treppe 0,5 m neben der 3,6 m-Kapellenwand → im Shot unlesbar),
 * während weite Flächen leer blieben. Jede GLB-Instanz wird daher um 2–4 m in
 * einem aus (typeId, Position) abgeleiteten Winkel verschoben (begehbar geprüft,
 * sonst Originalposition) — gleicher Seed ⇒ gleicher Offset. Muster-Seed wie
 * worldgen/props.ts (FNV-1a + imul-Hash).
 */
export const PROP_BINDING_JITTER_MIN_M = 2;
export const PROP_BINDING_JITTER_MAX_M = 4;

function bindingHash(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function bindingHashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Verschobene Position einer Instanz (rein, deterministisch).
 *
 * Lane m11-render3d-propsgltf-anker-jitter (K2/K3), Vorher-Belege
 * (interner Beleg) (probe-vorher.json +
 * vorher-headless.json):
 *
 * K2 — Ruinen-Landmarks OHNE Jitter: der 2–4-m-Jitter verschob die 4 Anker-
 * Props (RUIN_LANDMARK_TYPE_IDS, details.ts-Anker-Quelle) 2,7–4,0 m vom
 * details-Anker weg — im Nah-Frame am Anker stand daher teils KEIN Prop
 * ("Wisp am Anker liest sich ohne Prop nicht", Fremd-Befund 2 der Lane
 * m11-render3d-wisp-drift-clamp). Der Verdacht Prop-Budget/Culling wurde
 * datenbelegt WIDERLEGT: die Singleton-Reservierung wählt alle 4 Landmarks
 * bei 22/22 getesteten Build-Ankern (vorher-headless.json, worstLandmarks
 * 4/4). Der Landmark-Jitter entfällt daher GANZ (Position = placeProps-Basis,
 * deterministisch, begehbar per placeProps-Garantie) — das Prop steht genau
 * am Anker, auf dem die Wisp-Cluster und Nah-Frames aufbauen. Alle anderen
 * Typen behalten den Jitter unverändert.
 *
 * K3 — Feldrand-Clamp: der Jitter konnte Kernband-Basen über die Feldflucht
 * schießen (vorher: 20 Verstöße feldweit, u. a. ruin_column 126.444/6.353 →
 * 128.003/2.672 auf der Wandflucht; der Fallback-Pfad renderte ruin_fence bei
 * z = 1.176 IN der Barrier-Wand). Die gerenderte Position wird deshalb auf
 * [PROP_FELDRAND_MARGE_M, FIELD_M − PROP_FELDRAND_MARGE_M] geclampt (SSOT-
 * Import aus worldgen/props, gleiche Kante wie placeProps). Fallback
 * Originalposition wie beim walkableAt-Fail — Positionen tief im Kernband
 * bleiben bitgleich (Clamp ist dort ein No-op). */
export function bindingOffsetPosition(typeId: string, x: number, y: number): { x: number; z: number } {
  // K2: Landmark-Anker-Props stehen ohne Jitter an der placeProps-Basis.
  if (RUIN_LANDMARK_TYPE_IDS.includes(typeId)) return { x, z: y };
  const s = bindingHashStr(typeId) | 0;
  const angle = bindingHash(s, x * 100 | 0, y * 100 | 0) * Math.PI * 2;
  const r = PROP_BINDING_JITTER_MIN_M +
    bindingHash(s ^ 0x5bf03635, x * 100 | 0, y * 100 | 0) * (PROP_BINDING_JITTER_MAX_M - PROP_BINDING_JITTER_MIN_M);
  const nx = x + Math.cos(angle) * r;
  const nz = y + Math.sin(angle) * r;
  // K3: Feldrand-Clamp (1,5-m-Marge, SSOT worldgen/props.ts).
  const cx = Math.min(Math.max(nx, PROP_FELDRAND_MARGE_M), FIELD_M - PROP_FELDRAND_MARGE_M);
  const cz = Math.min(Math.max(nz, PROP_FELDRAND_MARGE_M), FIELD_M - PROP_FELDRAND_MARGE_M);
  if (!walkableAt(cx, cz)) return { x, z: y }; // geclampte Position muss begehbar bleiben
  return { x: cx, z: cz };
}

/** Rezept→GLB-Auflösung (rein, für Tests + Loader). */
export function resolvePropBinding(typeId: string): { kind: "glb"; recipe: string; tris: number } | { kind: "fallback" } {
  const b = PROP_GLB_BINDINGS[typeId];
  return b ? { kind: "glb", recipe: b.recipe, tris: b.tris } : { kind: "fallback" };
}

/**
 * Budget-Auswahl (rein, deterministisch): pro Chunk (32×32 m) wird das
 * reale Dreiecksbudget (GETEILT über alle gebundenen Typen eines Chunks)
 * rundeweise fair vergeben — jeder Typ erhält zuerst seinen nächsten
 * Kandidaten zur Chunk-Mitte, erst in der nächsten Runde zieht ein Typ
 * nach (siehe Kommentar im Rumpf, Lane m11-render3d-ruinen-bind K2).
 * Vor der fairen Rundenwahl belegen Prioritätstypen ihr Kategorie-Kontingent
 * (opts.priorityTypes, Default moor_mushroom — Lane
 * m11-render3d-pilz-tris-budget): nächstgelegene Kandidaten zuerst, Abbruch
 * wenn Kontingent oder Chunk-Budget voll; Chunks nah am Anker (opts.anchor*)
 * erhalten den Nahband-Bonus. Ohne Prioritätstypen bitgleich zum Verhalten
 * ohne Kontingent.
 * Rückgabe: angenommene Instanzen + Anzahl Überslauf-Positionen
 * (statische Dichte-Cap, kein Laufzeit-LOD).
 */

/** Optionen der Budget-Auswahl (alle optional — Default = Feldmitte als Anker). */
export interface BudgetSelectOptions {
  /** Anker (Kamera-/Spielerposition beim Build) für den Nahband-Bonus. Default: Feldmitte. */
  anchorX?: number;
  anchorZ?: number;
  /** Prioritätstypen mit Basis-Kontingent. Default: PROP_GLB_PRIORITY_TYPES; {} = aus. */
  priorityTypes?: Record<string, number>;
}

export interface BudgetCandidate {
  typeId: string;
  inst: PropInstance;
  tris: number;
}

export function selectInstancesWithinBudget(
  candidates: BudgetCandidate[],
  budgetPerChunk: number,
  opts: BudgetSelectOptions = {},
): { chosen: BudgetCandidate[]; skipped: number } {
  const byChunk = new Map<string, BudgetCandidate[]>();
  for (const c of candidates) {
    const key = `${Math.floor(c.inst.x / CHUNK_SIZE)},${Math.floor(c.inst.y / CHUNK_SIZE)}`;
    const list = byChunk.get(key);
    if (list) list.push(c);
    else byChunk.set(key, [c]);
  }
  const chosen: BudgetCandidate[] = [];
  let skipped = 0;
  const wins = new Map<string, number>(); // feldweite Fairness: gewonnene Slots je Typ
  // Kontingent nur aktiv, wenn Prioritätstypen überhaupt vorkommen — ohne sie
  // ist das VERHALTEN BITGLEICH zum Stand ohne Kontingent (Prioritäts- UND
  // Singleton-Reservierungsphase bleiben aus). priorityTypes ist der
  // Typ→Basis-Kontingent-Map (Default PROP_GLB_PRIORITY_TYPES).
  const priorityTypes = opts.priorityTypes ?? PROP_GLB_PRIORITY_TYPES;
  const hasPriorityCandidate =
    Object.keys(priorityTypes).length > 0 && candidates.some((c) => priorityTypes[c.typeId]);
  // Singleton-Typen (alle Kandidaten in genau einem Chunk) für die
  // Reservierungsphase — nur Nicht-Prioritätstypen.
  const singletonTypeIds = new Set<string>();
  if (hasPriorityCandidate) {
    const chunksOfNonPriorityType = new Map<string, Set<string>>();
    for (const c of candidates) {
      if (priorityTypes[c.typeId]) continue;
      const key = `${Math.floor(c.inst.x / CHUNK_SIZE)},${Math.floor(c.inst.y / CHUNK_SIZE)}`;
      const set = chunksOfNonPriorityType.get(c.typeId);
      if (set) set.add(key);
      else chunksOfNonPriorityType.set(c.typeId, new Set([key]));
    }
    for (const [typeId, chunkSet] of chunksOfNonPriorityType) {
      if (chunkSet.size === 1) singletonTypeIds.add(typeId);
    }
  }
  for (const [, list] of byChunk) {
    const cx = (Math.floor(list[0].inst.x / CHUNK_SIZE) + 0.5) * CHUNK_SIZE;
    const cy = (Math.floor(list[0].inst.y / CHUNK_SIZE) + 0.5) * CHUNK_SIZE;
    const sorted = [...list].sort((a, b) => {
      const da = (a.inst.x - cx) ** 2 + (a.inst.y - cy) ** 2;
      const db = (b.inst.x - cx) ** 2 + (b.inst.y - cy) ** 2;
      if (da !== db) return da < db ? -1 : 1;
      if (a.typeId !== b.typeId) return a.typeId < b.typeId ? -1 : 1;
      return comparePropInstances(a.inst, b.inst);
    });
    // Faire Auswahl (Lane m11-render3d-ruinen-bind K2): reine Distanz-Sortierung
    // lässt dichte Typen (Moor-Steine/Pilze) ALLE Budget-Slots gewinnen — die neuen
    // Ruinen-Typen bekamen 0 Instanzen (Messung: 0 chosen trotz 20 Kandidaten).
    // Rundeweise je Typ, Rundenordnung nach (feldweite Züge, Distanz, typeId):
    // jeder gebundene Typ kommt zum Zug, bevor dichte Typen zweite Slots kriegen.
    // Gesamt-Slotzahl/Dreiecksbudget je Chunk unverändert. Deterministisch:
    // Queue-Reihenfolge = sortierte Reihenfolge, Rundenordnung totale Ordnung.
    const queues = new Map<string, BudgetCandidate[]>();
    for (const c of sorted) {
      const q = queues.get(c.typeId);
      if (q) q.push(c);
      else queues.set(c.typeId, [c]);
    }
    let used = 0;
    let remaining = sorted.length;
    if (hasPriorityCandidate) {
      // Phase A — Singleton-Reservierung (Lane m11-render3d-pilz-tris-budget):
      // Typen, deren sämtliche Kandidaten in DIESEM Chunk liegen, erhalten
      // zuerst ihren nächsten Kandidaten — struktureller Schutz der Zusage
      // „jeder gebundene Typ ≥ 1“ gegen die wins-Verschiebung durch das
      // Kontingent (Doku: Singleton-Reservierung oben bei
      // PROP_GLB_PRIORITY_QUOTA_TRIS_PER_CHUNK).
      for (const [typeId, q] of [...queues.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        if (!singletonTypeIds.has(typeId)) continue;
        const c = q[0];
        if (c && used + c.tris <= budgetPerChunk) {
          q.shift();
          remaining--;
          used += c.tris;
          chosen.push(c);
          wins.set(typeId, (wins.get(typeId) ?? 0) + 1);
        }
      }
    }
    // Phase B — Prioritätsphase (Kategorie-Kontingent, Lane
    // m11-render3d-pilz-tris-budget): gebundene Prioritätstypen (Leuchtpilz)
    // belegen ihre Kontingent-Slots ZUERST — die Queue ist bereits nach
    // Distanz zur Chunk-Mitte sortiert, also gewinnt das NAHGELEGENE Cluster
    // (nahband-priorisiert). Chunks mit Mitte ≤
    // PROP_GLB_PRIORITY_NAHBAND_RADIUS_M zum Anker (Default Feldmitte)
    // erhalten den Nahband-Bonus (2. Slot). Abbruch, sobald Kontingent ODER
    // Chunk-Budget ausgeschöpft ist. Ohne Prioritätstypen im Chunk/Map: No-op.
    const anchorX = opts.anchorX ?? FIELD_M / 2;
    const anchorZ = opts.anchorZ ?? FIELD_M / 2;
    const nahbandMaxSq = PROP_GLB_PRIORITY_NAHBAND_RADIUS_M ** 2;
    const coreMaxSq = PROP_GLB_PRIORITY_CORE_EXTRA_RADIUS_M ** 2;
    for (const [typeId, q] of [...queues.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const baseQuota = priorityTypes[typeId];
      if (!baseQuota || !hasPriorityCandidate) continue;
      // Kontingent NUR im Nahband (Lane-Entscheidung, sweep-belegt): die
      // Diagonal-Chunks ohne Nahband bleiben komplett im unveränderten
      // Fairness-Pfad — jedes Kontingent-Slot dort würde die feldweite
      // Ruinen-Verteilung drücken (gepinnte Zusagen der Vorgänger-Lanes).
      // Kernband-Staffelung: der Chunk mit dem Anker (Kameranähe) erhält den
      // Bonus-Slot, die übrigen Nahband-Chunks 1 Slot.
      const distSq = (cx - anchorX) ** 2 + (cy - anchorZ) ** 2;
      if (distSq > nahbandMaxSq) continue;
      const quota = baseQuota + (distSq <= coreMaxSq ? PROP_GLB_PRIORITY_NAHBAND_EXTRA_TRIS : 0);
      let quotaUsed = 0;
      while (q.length > 0) {
        const c = q[0];
        if (quotaUsed + c.tris > quota) break; // Kontingent voll
        if (used + c.tris > budgetPerChunk) break; // Chunk-Budget hart
        q.shift();
        remaining--;
        used += c.tris;
        quotaUsed += c.tris;
        chosen.push(c);
        wins.set(typeId, (wins.get(typeId) ?? 0) + 1);
      }
    }
    while (remaining > 0) {
      const round = [...queues.entries()]
        .filter(([, q]) => q.length > 0)
        .map(([typeId, q]) => {
          const c = q[0];
          return { typeId, c, d: (c.inst.x - cx) ** 2 + (c.inst.y - cy) ** 2 };
        })
        .sort(
          (a, b) =>
            (wins.get(a.typeId) ?? 0) - (wins.get(b.typeId) ?? 0) ||
            (a.d !== b.d ? (a.d < b.d ? -1 : 1) : 0) ||
            (a.typeId < b.typeId ? -1 : 1),
        );
      for (const { typeId, c } of round) {
        const q = queues.get(typeId)!;
        q.shift();
        remaining--;
        if (used + c.tris > budgetPerChunk) {
          skipped++;
          continue;
        }
        used += c.tris;
        chosen.push(c);
        wins.set(typeId, (wins.get(typeId) ?? 0) + 1);
      }
    }
  }
  chosen.sort((a, b) => (a.typeId !== b.typeId ? (a.typeId < b.typeId ? -1 : 1) : comparePropInstances(a.inst, b.inst)));
  return { chosen, skipped };
}

/** Beleg-Hook: Momentaufnahme für das Shot-Skript. */
export interface PropsStatus {
  ready: boolean;
  /** Geladene GLB-Rezepte mit Instanzzahl (z. B. "moor-mooskiesel(9×)"). */
  loaded: string[];
  /** Fehlgeschlagene GLB-Ladungen (Rezept: Ursache) — Positionen → Fallback. */
  failed: string[];
  /**
   * Geschluckte Ladefehler, GEZÄHLT (Lane m11-render3d-glb-parallel-load K2):
   * Fehler werden nicht geworfen (Entry crasht nie, Fallback übernimmt), aber
   * auch nicht still — jeder geschluckte Load-Fehler erhöht diesen Zähler
   * deterministisch (== failed.length, da je Typ/Extra genau ein Eintrag).
   */
  failedLoads: number;
  /** TypeIds ohne GLB-Bindung (dauerhafter Low-Poly-Fallback). */
  fallback: string[];
  /** Echte GLB-Instanzen im Feld. */
  glbInstances: number;
  /** Fallback-Instanzen im Feld. */
  fallbackInstances: number;
  /** Überslauf-Positionen (Dreiecksbudget, statisch). */
  budgetSkipped: number;
  /** K1 (Distanz-LOD): Instanzen, die der Anker-LOD beim Build ausgedünnt hat
   *  (deterministisch aus Weltposition + Seed; glbInstances/fallbackInstances
   *  zählen weiterhin die BUDGET-Auswahl = unveränderte Trefferquote). */
  lodSkipped: number;
  /** Je Rezept eine Beispiel-Instanz (für Nahaufnahmen des Shot-Skripts). */
  samples: { name: string; x: number; z: number }[];
  /** K5 Versuch 2: Instanz-Positionen je Rezept (max. 24) — das Shot-Skript
   *  wählt daraus die Instanz nahe dem Anchor (Biome-Konsistenz der Shots). */
  instances: Record<string, { x: number; z: number }[]>;
  /**
   * K1 (Lane m11-render3d-props-lod-anker): ALLE LOD-Kandidaten mit
   * Behalten-Flag (Weltposition, wie die Instanz-Matrix). Mess-SSOT der
   * Ring-Quote — die Abnahme muss die Budget-Auswahl nicht nachbauen.
   */
  lodCandidates: PropLodCandidate[];
  /** LOD-Anker, gegen den der aktuelle Build ausgedünnt hat (Weltkoordinaten). */
  lodAnchor: { x: number; z: number };
}

/** Die Proto-Extras außerhalb der Worldgen-Sets (Baum 2799 Tris ≤ 3000, Laternenpfahl).
 *  Lane m11-render3d-propsgltf-ruinen (K2): Ruinen-Singles ohne Worldgen-Kategorie als
 *  deterministische Ring-Extras — ruinen-obelisk (1238 Tris, 4.5 PASS,
 *  20261129-033630-…-2bc4) und ruinen-torbogen (1500 Tris, 4/5 PASS,
 *  20261128-231731-…-dd1a). Kleine Stückzahlen (Dreiecksbudget §7.2, K4-Messung). */
/** Feldrand-Marge (m): Extras-Instanzen bleiben ≥ 1,5 m von allen 4 Feldkanten
 * entfernt (Lane m11-render3d-props-feldrand-abstand K2) — keine Wand-Overlaps
 * mit den Barrier-Wänden.
 * Lane m11-render3d-propsgltf-anker-jitter (K3): die Marge ist SSOT in
 * src/worldgen/props.ts (placeProps-Kante) und wird HIER nur noch importiert
 * und re-exportiert (Richtung worldgen → render3d erlaubt; alter lokaler
 * Wert 1.5 war identisch — bitgleich). Verbraucher: placeInstances (Extras)
 * und bindingOffsetPosition (Jitter-Clamp, diese Lane K3). */
export { PROP_FELDRAND_MARGE_M };

/** Lane m11-render3d-geroell-wandfuss (K2): Wandfuß-Eintrag — rMin/rMax sind
 *  das INWARD-Band zur Wandflucht (Wandfuß-Abstand in Metern), clusters/
 *  perCluster steuern die Geröll-Häufung (Muster worldgen buildStones: Schutt
 *  liegt in Flecken, nicht gestreut). `count` ist im wandfuss-Pfad NICHT in
 *  Verwendung (Legacy des Übergangs-Rings, Pin-Anker der distanz-cull-Lane);
 *  Ist-Zahl = clusters × perCluster × 4 Seiten. */
const EXTRAS: {
  name: string; targetHeight: number; count: number; shadow: boolean; rMin: number; rMax: number; seed: number;
  wandfuss?: boolean; clusters?: number; perCluster?: number;
}[] = [
  { name: "moor-baum-totholz", targetHeight: 5.0, count: 14, shadow: true, rMin: 6, rMax: 40, seed: 901 },
  { name: "moor-laternenpfahl", targetHeight: 2.8, count: 10, shadow: true, rMin: 5, rMax: 30, seed: 902 },
  { name: "ruinen-obelisk", targetHeight: 3.2, count: 3, shadow: true, rMin: 8, rMax: 36, seed: 903 },
  { name: "ruinen-torbogen", targetHeight: 2.6, count: 2, shadow: true, rMin: 10, rMax: 34, seed: 904 },
  // Lane m11-render3d-geroell-wandfuss (K2, ersetzt den Übergangs-Ring der Lane
  // m11-render3d-geroell-bindung K3): ECHTE Wandfuß-Platzierung der 2 Geröll-
  // Rezepte entlang der Felsmauern (N/O/W) + Südklippe (worldfield wall()/
  // Klippengeometrie, Vorgabe 17:05Z/00:00Z „Geröll-Props + dunkler Kontakt-Schatten
  // am Wandfuß, keine harte Kante"). Der Eintrag bleibt in dieser Liste
  // (Rezeptname/Preload-Vertrag 17 GLBs, ladezeit-v2-Pin), die Ring-Erzeugung
  // (placeInstances) wird per wandfuss:true ÜBERGEGANGEN — Platzierung siehe
  // placeWallFootSide unten. Band 0.3–1.0 m innen vor der Wandflucht
  // (Wandfuß-Abstand ≤ 1 m, Probe-Tor); Marge 1,5 m gilt weiter gegenüber den
  // 3 fremden Kanten (Owner-Entscheidung, Lane-Doku). Zielhöhen wie gehabt
  // (0,9 m Steine-Cluster / 0,4 m Liegendplatte). Beide Typen casten (K3):
  // der Kontakt-Schatten am Fuß ist der Auftrag — die 0,7-m-Regel des RINGS
  // gilt für die Wandfuß-Typen nicht.
  { name: "geroell-steine", targetHeight: 0.9, count: 6, shadow: true, rMin: 0.3, rMax: 1.0, seed: 905, wandfuss: true, clusters: 4, perCluster: 3 },
  { name: "geroell-platte", targetHeight: 0.4, count: 4, shadow: true, rMin: 0.3, rMax: 1.0, seed: 906, wandfuss: true, clusters: 3, perCluster: 2 },
  // Lane m11-render3d-kleindeko-bind (K2, Grafik-Todo 1.16): 2 Kleindeko-Rezepte
  // als verstreute Ring-Extras (ZIELBILD: verstreute Kleindeko, keine Felder).
  // moor-knochen bewusst NICHT gebunden — keine AD-PASS-Fassung (FAIL 2/5 R3,
  // docs/lanes/m11-props-moor-recover.md; 4 Forge-Jobs), Bremse: kein Re-Forge
  // in dieser Lane. Eigener Ring mit eigenem seed (Muster moor-baum-totholz):
  // Dichte ≤ Baum-Ring × ~1.4, weiter gestreut (bis 50–52 m), rMin ≥ 4 m hält
  // die Anker-Nahframes frei. shadow=false: flache Bodenteile (kein Wandfuß-
  // Kontakt-Schatten-Argument) — casten würde die gepinnte Shadow-Gruppen-
  // Ordnung (geroell-Boost-Fail-safe, tests/render3d-propsgltf-instancing)
  // verschieben. Tris 1498/1500 (K1, GLB-Accessor) laufen als Extras AUSSERHALB
  // des 5000er-Bindungs-Caps — feldweites Budget im Probe (K3) gemessen
  // (Soll +56 960, Gate ≤ 60 000).
  { name: "moor-totholzast", targetHeight: 0.5, count: 20, shadow: false, rMin: 4, rMax: 52, seed: 907 },
  { name: "moor-wurzel", targetHeight: 0.45, count: 18, shadow: false, rMin: 5, rMax: 50, seed: 908 },
];
/** Extras (Proto-Singles UND Wandfuß-Geröll): Ring-Platzierung außerhalb der
 *  Worldgen-Sets via placeInstances; Einträge mit wandfuss:true laufen über die
 *  Wandfuß-Platzierung (placeWallFootSide, Lane m11-render3d-geroell-wandfuss
 *  K2). geroell-steine/-platte sind zusätzlich als PROP_GLB_BINDINGS-Entries
 *  (moor_geroell_*) gepinnt — die Bindungen werden HIER mit Instanzen versorgt
 *  (Instanz-Pfad = Extra-Name, Probe-Fenster status.instances[Rezept]). */
export const PROP_GLB_EXTRAS = EXTRAS;

export const PROP_BASE_URL = "/v2/props";

// --- Mond-Rim-Bindung (Lane m11-render3d-mond-rim-bind, K1/K2) --------------

/**
 * Distanz-Gewichtung der Requisiten-Bindung (K2, per Suchskript kalibriert —
 * fixed Budget 36 Kandidaten über die REALen Kamera→Requisit-Distanzen der
 * Probe-Szene, Tabelle in docs/lanes/m11-render3d-mond-rim-bind.md + JSON in
 * (interner Beleg)).
 *
 * Ausgangslage (Lehre 12:55 — quantitatives Kriterium VOR dem Tuning-Edit):
 * Modul-Erstwahl near 4 / far 46 m war auf Zielbild-Nähe geeicht; die
 * Spiel-Distanzen liegen bei 14–80 m (Kontext Lehre 11:55). Sweep-Ergebnis
 * (festes Budget 49 Kandidaten, Kriterium vorab fixiert: lit50Frac × 0.5 +
 * meanW × 0.5 über die REALen sichtbaren Kamera→Requisit-Distanzen der Probe,
 * far ≤ 80 = Sichtrelevanz; Tabelle + JSON:
 * (interner Beleg)):
 * near 14 / far 80 → Score 0.9929 (lit50Frac 1.0, meanW 0.986) gegen
 * near 4 / far 46 → Score 0.8822 (meanW 0.764). Gewählt: near 14 / far 80.
 * Caveat (dokumentiert): Basis = 10 sichtbare Instanzen der Probe-Kamera
 * (Distanzen 11.4–16.6 m) — die Nahband-Entscheidung „ab 14 m voll“ folgt
 * der Spiel-Distanz-Kontextangabe, nicht nur der Probe.
 */
export const MOON_RIM_BIND_DISTANCE_FADE: { near: number; far: number } | null = {
  near: 14,
  far: 80,
};

/**
 * Instanz-Kapazität der Mond-Rim-BINDUNG (K7/#21217): seit der Silhouetten-
 * Proxy-Bindung schreibt `fillMoonRimFromGroup` mehrere Y-Slab-Boxen je
 * Requisit (≤ MOON_RIM_BIND_SLABS_Y, Lücken-Schichten entfallen) — das Feld
 * hat ~95 Requisiten, die AABB-Bindung brauchte 95 Instanzen, die Slab-
 * Bindung typisch ~250–350. 2048 deckt auch dichte Felder; das Modul-Default
 * (256) würde hier bereits bei mäßiger Dichte klemmen (anker-nah zuerst).
 */
export const MOON_RIM_BIND_CAPACITY = 2048;

/** Rezept-Höhen aus den Worldgen-Sets (SSOT) — typeId → Zielhöhe in Metern. */
const HEIGHT_M: Record<string, number> = {};
for (const set of [MOOR_SET, RUINS_SET]) {
  for (const recipe of set.props) HEIGHT_M[recipe.id] = recipe.heightM;
}

// --- GLB-Loader mit statischem Cache (K3: kein Doppel-Laden) ---------------

interface GlbAsset {
  /** Roh-Geometrie (Weltraum, unskaliert) — Consumer klonen und normieren. */
  geo: THREE.BufferGeometry;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
  emissiveMap: THREE.Texture | null;
  material: THREE.MeshStandardMaterial | null;
  /** Ursprüngliche Höhe (Bounding-Box y) — Normierungsbasis. */
  sizeY: number;
}

const glbCache = new Map<string, Promise<GlbAsset>>();

function extractGeometryAndMap(gltfScene: THREE.Object3D): GlbAsset {
  const geos: THREE.BufferGeometry[] = [];
  const holder: { mat: THREE.MeshStandardMaterial | null } = { mat: null };
  gltfScene.updateMatrixWorld(true);
  gltfScene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    geos.push(g);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const flag = mat as unknown as { isMeshStandardMaterial?: boolean };
    if (mat && flag.isMeshStandardMaterial && !holder.mat) holder.mat = mat;
  });
  if (geos.length === 0) throw new Error("kein Mesh im GLB");
  const merged = geos.length === 1 ? geos[0] : (mergeGeometries(geos, false) ?? geos[0]);
  merged.computeBoundingBox();
  const size = new THREE.Vector3();
  merged.boundingBox?.getSize(size);
  return {
    geo: merged,
    map: holder.mat?.map ?? null,
    normalMap: holder.mat?.normalMap ?? null,
    roughnessMap: holder.mat?.roughnessMap ?? null,
    metalnessMap: holder.mat?.metalnessMap ?? null,
    emissiveMap: holder.mat?.emissiveMap ?? null,
    material: holder.mat,
    sizeY: Math.max(0.001, size.y),
  };
}

const glbBufCache = new Map<string, Promise<ArrayBuffer>>();

/** Geteilter GLB-Fetch (Preload + Loader teilen sich EINEN Request je URL). */
export function fetchGlbBuffer(url: string): Promise<ArrayBuffer> {
  const cached = glbBufCache.get(url);
  if (cached) return cached;
  const job = fetch(url).then(async (res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res.arrayBuffer();
  });
  glbBufCache.set(url, job);
  job.catch(() => glbBufCache.delete(url));
  return job;
}

/** Preload-Adapter fuer runPreload: Response-artiges Objekt aus dem Cache. */
export async function preloadGlbUrl(url: string): Promise<{ ok: boolean; arrayBuffer: () => Promise<ArrayBuffer> }> {
  try {
    const buf = await fetchGlbBuffer(url);
    return { ok: true, arrayBuffer: async () => buf };
  } catch {
    return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
  }
}

function loadGlb(recipe: string, tablet = false): Promise<GlbAsset> {
  const cacheKey = `${tablet ? "t" : "p"}:${recipe}`;
  const cached = glbCache.get(cacheKey);
  if (cached) return cached;
  const job = (async (): Promise<GlbAsset> => {
    const candidates = propModelCandidates(recipe, tablet, tablet ? "fern" : "near");
    const urls = candidates.length > 0 ? candidates : [`${PROP_BASE_URL}/${recipe}.glb`];
    let lastErr = "nicht gefunden";
    for (const url of urls) {
      try {
        const buf = await fetchGlbBuffer(url);
        const gltf = await new GLTFLoader().parseAsync(buf, "");
        return extractGeometryAndMap(gltf.scene);
      } catch (e) {
        lastErr = `${String(e)} ${url}`;
      }
    }
    throw new Error(lastErr);
  })();
  glbCache.set(cacheKey, job);
  // Bei Fehler Cache-Eintrag entfernen — ein späterer Versuch lädt neu.
  job.catch(() => glbCache.delete(cacheKey));
  return job;
}

/**
 * Overlap-Verbrauch (Lane m11-render3d-glb-parallel-load, K2): startet ALLE
 * loadGlb-Aufrufe SOFORT — der Inflight-Cache (glbCache) sorgt dafür, dass
 * parallele Verbraucher sich Fetch+Parse teilen (je Rezept genau ein Load,
 * Dedup hier auf Rezept-Ebene). Der deterministische Build-Loop awaited nur
 * noch die geteilten Promises, sodass Fetch+Parse der 15 GLBs überlappen
 * statt zu serialisieren. Reines Lade-Pfad-Verhalten: keine Render-/Platz-
 * change, Reihenfolge der Status-Einträge folgt weiterhin der Loop-Reihenfolge.
 */
function startGlbLoads(recipes: string[], tablet = false): Map<string, Promise<GlbAsset>> {
  const inflight = new Map<string, Promise<GlbAsset>>();
  for (const recipe of recipes) {
    if (inflight.has(recipe)) continue; // Dedup: ein Load je Rezept
    inflight.set(recipe, loadGlb(recipe, tablet));
  }
  return inflight;
}

// --- Instanz-Verdrahtung ----------------------------------------------------

export function placeInstances(count: number, rMin: number, rMax: number, seed: number, cx: number, cz: number): { x: number; z: number; rot: number; scale: number }[] {
  const out: { x: number; z: number; rot: number; scale: number }[] = [];
  let guard = 0;
  while (out.length < count && guard < count * 400) {
    guard++;
    const a = hashR(guard, seed, seed) * Math.PI * 2;
    const r = rMin + hashR(guard * 3, seed, 17) * (rMax - rMin);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    // Feldrand-Marge 1,5 m (Lane m11-render3d-props-feldrand-abstand K2): Extras
    // klemmen nicht mehr in/über die Barrier-Wände (toter Baum clippte durch die
    // Ost-Wand, x≈127.5–128, z 8–10 — vorher.json). Verwurf wie walkableAt,
    // deterministisch über guard/seed; FIELD_M aus der Feld-Konstante.
    if (x < PROP_FELDRAND_MARGE_M || z < PROP_FELDRAND_MARGE_M || x > FIELD_M - PROP_FELDRAND_MARGE_M || z > FIELD_M - PROP_FELDRAND_MARGE_M) continue;
    if (!walkableAt(x, z)) continue;
    out.push({ x, z, rot: hashR(guard, seed, 31) * Math.PI * 2, scale: 0.85 + hashR(guard, seed, 41) * 0.35 });
  }
  return out;
}

// --- Wandfuß-Platzierung (Lane m11-render3d-geroell-wandfuss, K2) -----------

/** Wandseiten: Felsmauern N (z=F) / O (x=F) / W (x=0) + Südklippe (z=0) —
 *  Geometrie worldfield.ts (wall()/Klippe, NUR lesend): Innenfläche exakt an
 *  der Kartengrenze, Wandfuß = Terrainkontakt an der Flucht. */
export type PROP_WANDFUSS_SIDE = "nord" | "ost" | "sued" | "west";
export const PROP_WANDFUSS_SIDES: PROP_WANDFUSS_SIDE[] = ["nord", "ost", "sued", "west"];

/** Wandfuß-Band (m, INNEN vor der Wandflucht): Abstand Wandfuß ≤ 1,0 m
 *  (Probe-Tor), Minimum 0,3 m gegen Z-Fighting mit der Wandfläche. */
export const PROP_WANDFUSS_BAND_M = { min: 0.3, max: 1.0 } as const;
/** Cluster-Streuung (m): Geröll liegt in Flecken (Muster worldgen buildStones),
 *  nicht gleichmäßig gestreut — ±Streuung/2 längs der Wand bzw. zum Wand. */
export const PROP_WANDFUSS_CLUSTER_SPREAD_M = { along: 2.4, depth: 0.7 } as const;
/** Größen-/Grab-Mix (AD-Abnahme #25556 R1 Fix 1): groß + klein nebeneinander,
 *  teils halb vergraben — scale 0.6–1.35, sink 0–0.15 m unter Terrain. */
export const PROP_WANDFUSS_SCALE = { min: 0.6, max: 1.35 } as const;
export const PROP_WANDFUSS_SINK_M = 0.15;
/** Hash-Strides der Kandidatenkette (Reviewer-Finding 2: kollisionsfreie
 *  Spannen — guard < 40 < SLOT_STRIDE < CLUSTER_STRIDE, perCluster < SLOT_STRIDE). */
const WANDFUSS_GUARD_MAX = 40;
const WANDFUSS_SLOT_STRIDE = 100;
const WANDFUSS_CLUSTER_STRIDE = 1000;

/** Wandfuß-Stelle: Position + Drehung + Skalierung + Grab-Tiefe (m). */
export interface WandfussSpot { x: number; z: number; rot: number; scale: number; sink: number }

/** Position einer Wandfuß-Stelle: t = Längskoordinate (Marge-klemmend),
 *  d = Abstand zur Wandflucht (Band-klemmend). Rückkehr [x, z]. */
function wandfussXZ(side: PROP_WANDFUSS_SIDE, t: number, d: number): [number, number] {
  const tKlemm = Math.min(FIELD_M - PROP_FELDRAND_MARGE_M, Math.max(PROP_FELDRAND_MARGE_M, t));
  const dKlemm = Math.min(PROP_WANDFUSS_BAND_M.max, Math.max(PROP_WANDFUSS_BAND_M.min, d));
  switch (side) {
    case "nord": return [tKlemm, FIELD_M - dKlemm];
    case "ost": return [FIELD_M - dKlemm, tKlemm];
    case "sued": return [tKlemm, dKlemm];
    case "west": return [dKlemm, tKlemm];
  }
}

/**
 * Wandfuß-Platzierung einer Seite (K2): `clusters` Häufungen je Seite, je
 * `perCluster` Exemplare im Band [rMin, rMax] zur Wandflucht. Deterministisch
 * über hashR(guard/seed) — Muster placeInstances — und UNABHÄNGIG vom Anker
 * (feldweite Kulisse, Wiederaufbau-identisch). Filter walkableAt (Wasserlachen
 * an W/S-Kante: Cluster-Zentrum mit bis zu 40 Hash-Versuchen, je Exemplar bis
 * zu 40 Streu-Versuche; gescheiterte Cluster entfallen — Pin ist "> 0 je
 * Wandseite", nicht Soll-Zahl). Höhe via heightNearest (Höhen-Pfad-SSOT),
 * Grab-Tiefe je Spot (Prop-Größe gemischt, teils halb vergraben).
 */
export function placeWallFootSide(
  side: PROP_WANDFUSS_SIDE,
  seed: number,
  clusters: number,
  perCluster: number,
  rMin: number = PROP_WANDFUSS_BAND_M.min,
  rMax: number = PROP_WANDFUSS_BAND_M.max,
): WandfussSpot[] {
  const out: WandfussSpot[] = [];
  for (let c = 0; c < clusters; c++) {
    // Cluster-Zentrum: t längs der Wand (Marge-klemmend), d im Band.
    let tC = 0;
    let dC = 0;
    let ok = false;
    for (let g = 0; g < WANDFUSS_GUARD_MAX && !ok; g++) {
      const h = c * WANDFUSS_CLUSTER_STRIDE + g;
      tC = PROP_FELDRAND_MARGE_M + hashR(h + 1, seed, seed) * (FIELD_M - 2 * PROP_FELDRAND_MARGE_M);
      dC = rMin + hashR(h + 2, seed, 17) * (rMax - rMin);
      const [x, z] = wandfussXZ(side, tC, dC);
      ok = walkableAt(x, z);
    }
    if (!ok) continue; // Seite komplett untauglich an dieser Stelle (Wasser)
    for (let i = 0; i < perCluster; i++) {
      for (let g = 0; g < WANDFUSS_GUARD_MAX; g++) {
        const h = c * WANDFUSS_CLUSTER_STRIDE + i * WANDFUSS_SLOT_STRIDE + g;
        const t = tC + (hashR(h + 3, seed, 23) - 0.5) * PROP_WANDFUSS_CLUSTER_SPREAD_M.along;
        const d = dC + (hashR(h + 5, seed, 29) - 0.5) * PROP_WANDFUSS_CLUSTER_SPREAD_M.depth;
        const [x, z] = wandfussXZ(side, t, d);
        if (!walkableAt(x, z)) continue;
        out.push({
          x, z,
          rot: hashR(h + 7, seed, 31) * Math.PI * 2,
          scale: PROP_WANDFUSS_SCALE.min + hashR(h + 9, seed, 41) * (PROP_WANDFUSS_SCALE.max - PROP_WANDFUSS_SCALE.min),
          sink: hashR(h + 11, seed, 43) * PROP_WANDFUSS_SINK_M,
        });
        break;
      }
    }
  }
  return out;
}

/** Alle 4 Wandseiten in fester Reihenfolge (deterministisch, Seiten-Attribution
 *  der Probe/Tests leitet die Seite aus der Position her). */
export function placeWallFootInstances(
  clusters: number,
  perCluster: number,
  seed: number,
  rMin: number = PROP_WANDFUSS_BAND_M.min,
  rMax: number = PROP_WANDFUSS_BAND_M.max,
): WandfussSpot[] {
  const out: WandfussSpot[] = [];
  for (const side of PROP_WANDFUSS_SIDES) out.push(...placeWallFootSide(side, seed, clusters, perCluster, rMin, rMax));
  return out;
}

/** Geröll-Lichtantwort (AD-Abnahme #25556 R1, Fix 2 — wichtigster Fix): die
 *  Schmiede-Albedo (retopo_albedo, gemessen 30.11.: mean 64–79/255, Licht-
 *  facetten ~0.7 sRGB, Kluft-Inseln near-black) rendert unter dem Nacht-
 *  Ambient (applyPropsNightAmbient, Ambient × SCALE) als Schwarz-Silhouette —
 *  gemessen: Steine 35 vs. Moor-Boden 50 sRGB. Ein Vertex-Multiplikator ≤ 1
 *  erreicht die Latte „Oberfacetten dunkles Grau-Blau, spürbar heller als der
 *  Boden" deshalb nicht; der Hebel ist die MATERIAL-Farbe der geroell-only
 *  Shadow-Gruppe (Atlas 1) mit Faktoren > 1: Ziel gerenderte Steine ~75–85
 *  sRGB (≈ 1.5–1.7× Boden), kühler Stich (b > r), Kluften dunkel → 2–3
 *  Abstufungen. Faktoren aus Shot-Messungen abgeleitet (R1: 35 → 45 mit
 *  1.9/2.1/2.4, Toon-Band-Quantisierung frisst einen Teil; R2: ×1.7 →
 *  3.2/3.5/3.9), nicht im Loop gedreht. Gilt NUR für die Gruppe, deren Keys
 *  genau die 2 Geröll-Typen sind (fail-safe: bei Gruppierungs-Änderungen
 *  greift der Boost nicht). */
export const PROP_GEROELL_LICHT = FX_LIGHT_V2.geroellLicht;

/**
 * K1 (diese Lane): GPU-Ressourcen eines alten Build-Zweigs freigeben.
 * Geometrien nur, wenn der Build sie besitzt (`userData.lfDisposeGeometry`) —
 * geteilte Fallback-Geometrien bleiben; Atlas-Texturen sind im Cache und
 * werden NICHT disposed (Map-Referenz = keepTextures).
 */
function disposePropsGraph(root: THREE.Object3D, keepTextures: Set<THREE.Texture>): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry && mesh.userData.lfDisposeGeometry === true) mesh.geometry.dispose();
    const mat = mesh.material;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of mats) {
      if (m.userData?.lfKeep === true) continue;
      const map = (m as THREE.MeshToonMaterial).map;
      m.dispose();
      if (map && !keepTextures.has(map)) map.dispose();
    }
  });
}

export class PropFieldGltf {
  readonly group = new THREE.Group();
  readonly status: PropsStatus = { ready: false, loaded: [], failed: [], failedLoads: 0, fallback: [], glbInstances: 0, fallbackInstances: 0, budgetSkipped: 0, lodSkipped: 0, samples: [], instances: {}, lodCandidates: [], lodAnchor: { x: 0, z: 0 } };
  readonly ready: Promise<PropsStatus>;
  /**
   * K1 (Lane m11-render3d-props-lod-anker): Mess-/Belegstand des mitwandernden
   * Ankers. `rebuilds` zählt NUR Zellwechsel-Rebuilds (max 1 je 16 m), nie
   * Frame-Rebuilds. `follow` ist der A/B-Schalter (Vorher = aus).
   */
  readonly lodAnchorStatus = {
    x: 0, z: 0, zelleX: 0, zelleZ: 0,
    // Aufploppen-Fix: Follow-Rebuild ist AUS. Ein Rebuild tauschte die ganze
    // Prop-Gruppe asynchron (Luecke) und waehlte die Anker-LOD-Quote neu
    // (Requisiten verschwanden/erschienen beim Ueberqueren einer 16-m-Zelle).
    follow: false, busy: false, rebuilds: 0, skipped: 0, cellChanges: 0,
    lastRebuildMs: 0, totalRebuildMs: 0, maxRebuildMs: 0, checks: 0,
    /** Grobe Build-Phasen des LETZTEN Builds (ms, Diagnose — kein Verhalten). */
    parts: { glb: 0, bake: 0, rim: 0, total: 0 },
  };
  /** Build-Anker (Streuung + Budget-Auswahl) — bleibt über Rebuilds konstant. */
  private placeX = 0;
  private placeZ = 0;
  /** Follow-Zustand (Zellraster 16 m). */
  private readonly lodStand: PropLodAnkerStand = propLodAnkerStart(0, 0);
  private built = false;
  private rebuilding = false;
  private pendingAnchor: { x: number; z: number } | null = null;
  private followCounter = 0;
  /** Atlas-Texturen überleben Rebuilds (4096²-Repaint wäre der teuerste Teil). */
  private readonly atlasTexCache = new Map<number, THREE.CanvasTexture>();
  /** Normierte Requisiten-Geometrien je Typ/Extra — Klon+Scale nur beim ersten
   *  Build (der Rebuild ist sonst von Geometrie-Kopien dominiert). */
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();
  /** PBR-Materialien je Rezept (map + normalMap + roughnessMap), geteilt. */
  private readonly pbrMatCache = new Map<string, THREE.MeshStandardMaterial>();
  /** Tablet-Profil: props-v3-Fernstufen, kein Sil-Rim, sparsamere Schatten. */
  private readonly tablet: boolean;

  private pbrMaterialFor(recipe: string, asset: GlbAsset): THREE.MeshStandardMaterial {
    const cached = this.pbrMatCache.get(recipe);
    if (cached) return cached;
    const entry = propModelEntry(recipe);
    const src = asset.material;
    for (const tex of [asset.map, asset.normalMap, asset.roughnessMap, asset.metalnessMap, asset.emissiveMap]) {
      if (!tex) continue;
      tex.anisotropy = 8;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
    }
    if (asset.map) asset.map.colorSpace = THREE.SRGBColorSpace;
    if (asset.emissiveMap) asset.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    for (const t of [asset.normalMap, asset.roughnessMap, asset.metalnessMap]) {
      if (t) t.colorSpace = THREE.NoColorSpace;
    }
    const mat = new THREE.MeshStandardMaterial({
      name: `pbr:${recipe}`,
      map: asset.map,
      normalMap: asset.normalMap,
      roughnessMap: asset.roughnessMap,
      metalnessMap: asset.metalnessMap,
      emissiveMap: asset.emissiveMap,
      color: src?.color ? src.color.clone() : new THREE.Color(0xffffff),
      roughness: src?.roughness ?? 1,
      metalness: src?.metalness ?? 0,
      normalScale: src?.normalScale ? src.normalScale.clone() : new THREE.Vector2(1, 1),
      emissive: entry?.emissive !== undefined
        ? new THREE.Color(entry.emissive)
        : (src?.emissive ? src.emissive.clone() : new THREE.Color(0x000000)),
      emissiveIntensity: entry?.emissiveIntensity ?? src?.emissiveIntensity ?? 1,
      side: THREE.DoubleSide,
    });
    mat.envMapIntensity = 0.8;
    if (recipe.includes("leuchtpilz")) {
      // K387: dunkelbraun/moosige feuchte Huete, gedecktes Blaugruen statt
      // tuerkiser Leuchtkappe/Scheibe.
      mat.color.setRGB(0.42, 0.36, 0.24);
      mat.emissive = new THREE.Color(0x1f4a43);
      mat.emissiveMap = null;
      mat.emissiveIntensity = 0.18;
      mat.roughness = 0.52;
      mat.metalness = 0;
      mat.userData.lfPilz = true;
    }
    mat.userData.lfKeep = true;
    const out = tabletPropMaterial(mat, this.tablet) as unknown as THREE.MeshStandardMaterial;
    this.pbrMatCache.set(recipe, out);
    return out;
  }
  /**
   * Mond-Rim-Ebene (Lane m11-render3d-mond-rim-bind K1/K7): wird im Build nach
   * allen Requisiten-Meshes erzeugt und aus deren silhouettennahen Y-Slab-
   * Boxen befüllt (`fillMoonRimFromGroup` — Fallbacks UND GLBs/Extras,
   * anker-nah zuerst, Kapazität MOON_RIM_BIND_CAPACITY). null, falls der Build
   * früh scheitert. Frame-Update:
   * `updateMoonRim(camera)` — NACH dem Kamera-Update rufen (Muster Lane-Doku
   * m11-render3d-mond-rim-modul K2; Anschluss in main.ts = fremder Claim,
   * Bedarf in requests.md gemeldet).
   */
  moonRim: MoonRimLayer | null = null;
  /**
   * K7 (#21217): Silhouetten-Rim (Inverted-Hull) — hängt 1:1 an ALLEN
   * Requisiten-InstancedMeshes (GLBs UND Fallbacks) und zeichnet die kühle
   * Kante entlang der ECHTEN Silhouette (kein AABB/Slab-Proxy mehr; Befund
   * art-director Note 2). Frame-Update gemeinsam über `updateMoonRim`.
   */
  moonRimSil: MoonRimSilLayer | null = null;
  /** K2 (w2): Instanz-Zahl des statischen Sil-Rims (attachStatic-Metrik). */
  private staticSilInstances = 0;
  /** Metrik der Befüllung (K1): gefundene vs. gebundene Sub-Boxen/Requisiten. */
  moonRimBind = { total: 0, bound: 0, props: 0 };
  /** Alle Requisiten-InstancedMeshes (K7: Attach-Liste des Sil-Layers). */
  private readonly propMeshes: THREE.InstancedMesh[] = [];

  constructor(centerX: number, centerZ: number, tablet = false) {
    this.tablet = tablet;
    this.placeX = centerX;
    this.placeZ = centerZ;
    this.lodStand.zelleX = Math.floor(centerX / PROP_LOD_ANKER_ZELLE_M);
    this.lodStand.zelleZ = Math.floor(centerZ / PROP_LOD_ANKER_ZELLE_M);
    this.lodAnchorStatus.x = centerX;
    this.lodAnchorStatus.z = centerZ;
    this.lodAnchorStatus.zelleX = this.lodStand.zelleX;
    this.lodAnchorStatus.zelleZ = this.lodStand.zelleZ;
    this.status.lodAnchor = { x: centerX, z: centerZ };
    this.ready = this.build(centerX, centerZ, centerX, centerZ).then((st) => {
      this.built = true;
      this.flushPendingRebuild();
      return st;
    }).catch((e) => {
      console.error("[props-gltf] Build-Fehler:", e);
      this.status.ready = true;
      this.built = true;
      return this.status;
    });
    // Beleg-Hook (Muster __lf3dDetails/__lf3dHero): Diag-/Probe-Skripte greifen
    // über globalThis.__lf3dProps auf Gruppe + Materialien zu (Lane
    // m11-render3d-props-nacht-tint). globalThis statt window: Tests laufen im
    // Node-Environment (globalThis existiert dort, window nicht).
    (globalThis as unknown as Record<string, unknown>).__lf3dProps = this;
  }

  /**
   * K1 (Lane m11-render3d-propsgltf-distanz-lod): Anker-LOD-Entscheidung einer
   * Instanz — SSOT-Regel in props.ts (`propLodAnkerSichtbar`: Quote 1,0/0,6/
   * 0,4/0,25/0 je Distanzband, Struktur-Typen ausgenommen). Deterministisch
   * aus Weltposition + Typ-Salz + Seed; KEIN Zufall pro Frame, kein Zustand.
   */
  private lodKeep(d: number, x: number, z: number, key: string): boolean {
    if (this.tablet) {
      if (d <= 22) return true;
      const h = propLodHashUnit(x, z, propLodSalt(key));
      if (propLodStruktur(key)) return d <= 30 || h < 0.6;
      return propLodAnkerSichtbar(d * 1.35, h, false);
    }
    if (d <= PROP_LOD_NAH_M) return true;
    return propLodAnkerSichtbar(d, propLodHashUnit(x, z, propLodSalt(key)), propLodStruktur(key));
  }

  private async build(cx: number, cz: number, lodX: number = cx, lodZ: number = cz): Promise<PropsStatus> {
    const gradient = propsNightGradientMap(); // Nacht-Rampe (Lane m11-render3d-props-nacht-tint)
    // K1 (diese Lane): Rebuild-fähig. Aufbau in eine FRISCHE Gruppe, die am Ende
    // atomar gegen die alte getauscht wird (installGroup); der Status wird an
    // Ort und Stelle geleert (samples-Array-Identität für die Gras-Ebene bleibt).
    // cx/cz = BUILD-Anker (Streuung + Budget, konstant) · lodX/lodZ = Follow-Anker
    // (Ausdünnungs-/Schatten-/Rim-Referenz, wandert je 16-m-Zelle).
    this.resetStatusForBuild();
    const clock = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const tBuild = clock();
    let tGlb = 0;
    let tBake = 0;
    const group = new THREE.Group();
    const lodDump = this.status.lodCandidates;
    const pushCand = (key: string, x: number, z: number, kept: boolean): void => {
      lodDump.push({ key, x, z, kept });
    };
    this.status.lodAnchor = { x: lodX, z: lodZ };

    // K1 (w2): Backe-Kontext — Entries werden in den Lade-Loops gesammelt und
    // NACH allen Meshes gebacken (Browser: Canvas; Node-Tests laden keine GLBs
    // → keine Entries → alter Pfad, bitgleich). Plan/Tile-Zuordnung entsteht
    // im Bake-Block (braucht chosenByType für die Instanz-Filterung).
    interface BakeEntry {
      key: string;
      shadow: boolean;
      geo: THREE.BufferGeometry;
      matrices: THREE.Matrix4[];
      image: CanvasImageSource | null;
      color: { r: number; g: number; b: number };
    }
    const bakeEntries: BakeEntry[] = [];
    const bakeImagesByKey = new Map<string, CanvasImageSource | null>();
    /** Sil-Backe-Quellen der ALTEN Pfade (Pilz + Fallback) — landen im selben
     *  statischen Sil-Rim (K2), rendern aber weiterhin als InstancedMesh. */
    const silLegacy: { geo: THREE.BufferGeometry; matrices: THREE.Matrix4[] }[] = [];


    // 1) Deterministische Worldgen-Positionen (Moor + Ruinen, Seed 1234).
    const instances = [
      ...placeProps(FIELD, PROP_WORLDGEN_SEED, MOOR_SET),
      ...placeProps(FIELD, PROP_WORLDGEN_SEED, RUINS_SET),
    ];

    // 2) Nach TypeId gruppieren (stabile Reihenfolge via comparePropInstances).
    const byType = new Map<string, PropInstance[]>();
    const CLEARING_R = 8.0;
    for (const inst of instances) {
      if (this.tablet && TABLET_SKIP_TYPE_IDS.has(inst.typeId)) continue;
      // Negative Space: nichts im Umkreis der Start-Lichtung (E2)
      if (Math.hypot(inst.x - cx, inst.y - cz) < CLEARING_R) continue;
      const list = byType.get(inst.typeId);
      if (list) list.push(inst);
      else byType.set(inst.typeId, [inst]);
    }

    // 3) TypeIds ohne GLB → synchroner Low-Poly-Fallback (Positionen bleiben).
    for (const [typeId, list] of [...byType.entries()].sort()) {
      if (resolvePropBinding(typeId).kind === "glb") continue;
      const fb = fallbackPropFor(typeId);
      if (!fb) continue; // unbekannter Typ: Position entfällt (dokumentiert)
      // K1: Anker-LOD (Instanz-Quote aus Weltposition + Seed, Struktur exempt).
      const keptFb = list.filter((it) => this.lodKeep(Math.hypot(it.x - lodX, it.y - lodZ), it.x, it.y, typeId));
      this.status.lodSkipped += list.length - keptFb.length;
      {
        const keptSet = new Set(keptFb);
        for (const it of list) {
          const p = bindingOffsetPosition(typeId, it.x, it.y);
          pushCand(typeId, p.x, p.z, keptSet.has(it));
        }
      }
      if (keptFb.length === 0) {
        this.status.fallback.push(typeId);
        this.status.fallbackInstances += list.length; // Trefferquote = Budget-Auswahl
        continue;
      }
      // v3 M1: Zaun-Fallback nicht mehr schwarz (nightTint + Ambient 0,45
      // drueckten ihn auf #050505) — wetterbraunes Holz bleibt lesbar.
      const mat = tabletPropMaterial(new THREE.MeshStandardMaterial({
        color: typeId === "ruin_fence" ? new THREE.Color().setRGB(0.16, 0.14, 0.11) : new THREE.Color(fb.color),
        roughness: 0.85,
        metalness: 0.0,
        emissive: fb.emissive ?? 0x000000,
        emissiveIntensity: fb.emissive ? 0.45 : 1,
      }), this.tablet);
      const mesh = new THREE.InstancedMesh(fb.geo, mat, keptFb.length);
      mesh.castShadow = !this.tablet;
      if (typeId === "ruin_fence") mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie
      silLegacy.push({ geo: fb.geo, matrices: this.setInstanceMatrices(mesh, keptFb, 1, typeId) });
      mesh.instanceMatrix.needsUpdate = true;
      // Probe-Vertrag (m11-render3d-propsgltf-instancing K1): Name für die
      // Per-Typ-Draw-Call-Attribution des Probes — verhaltensneutral.
      mesh.name = `propfb:${typeId}`;
      group.add(mesh);
    this.propMeshes.push(mesh);
      this.status.fallback.push(typeId);
      this.status.fallbackInstances += list.length; // Budget-Auswahl (Trefferquote)
    }

    // 4) Gebundene Typen: GETEILTE Budget-Auswahl je Chunk, dann GLB laden
    //    (Cache); Fehler → Fallback an denselben Positionen.
    const candidates: BudgetCandidate[] = [];
    for (const [typeId, list] of [...byType.entries()].sort()) {
      const binding = resolvePropBinding(typeId);
      if (binding.kind !== "glb") continue;
      for (const inst of list) candidates.push({ typeId, inst, tris: binding.tris });
    }
    // Lane m11-render3d-pilz-tris-budget: Anker (Kamera-/Spielerposition des
    // Builds) an die Budget-Auswahl durchreichen — Nahband-Bonus des Pilz-
    // Kontingents richtet sich nach dem Sichtband, nicht pauschal Feldmitte.
    const { chosen, skipped } = selectInstancesWithinBudget(candidates, PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK, { anchorX: cx, anchorZ: cz });
    this.status.budgetSkipped += skipped;
    const chosenByType = new Map<string, PropInstance[]>();
    for (const c of chosen) {
      const list = chosenByType.get(c.typeId);
      if (list) list.push(c.inst);
      else chosenByType.set(c.typeId, [c.inst]);
    }
    // 4a) Overlap (Lane m11-render3d-glb-parallel-load K2): ALLE Ladungen
    //     (Bindings + Extras) starten SOFORT — Fetch+Parse überlappt, der
    //     Build-Loop unten awaited nur die geteilten Promises. Die Reihenfolge
    //     der Rezepte folgt der Loop-Reihenfolge (sortierte TypeIds, dann
    //     Extras) — deterministisch.
    const loadRecipes: string[] = [];
    for (const [typeId] of [...chosenByType.entries()].sort()) {
      const binding = resolvePropBinding(typeId);
      if (binding.kind === "glb") loadRecipes.push(binding.recipe);
    }
    for (const extra of EXTRAS) {
      if (this.tablet && TABLET_SKIP_EXTRAS.has(extra.name)) continue;
      loadRecipes.push(extra.name);
    }
    const inflight = startGlbLoads(loadRecipes, this.tablet);
    const tGlb0 = clock();
    for (const [typeId, list] of [...chosenByType.entries()].sort()) {
      const binding = resolvePropBinding(typeId);
      if (binding.kind !== "glb") continue;
      let asset: GlbAsset | null = null;
      const job = inflight.get(binding.recipe);
      try {
        asset = job ? await job : null;
      } catch (e) {
        // Geschluckt, aber GEZÄHLT (PropsStatus.failedLoads) — Positionen
        // laufen auf den Fallback (v1-Lektion: Requisiten verschwinden nie).
        this.status.failed.push(`${binding.recipe}: ${String(e)}`);
        this.status.failedLoads++;
      }
      if (!asset) {
        // Fehlgeschlagene Ladung → Low-Poly-Ersatz an denselben Positionen.
        const fb = fallbackPropFor(typeId);
        if (fb && list.length > 0) {
          const mat = tabletPropMaterial(new THREE.MeshStandardMaterial({
            color: new THREE.Color(fb.color),
            roughness: 0.85,
            metalness: 0.0,
            emissive: fb.emissive ?? 0x000000,
            emissiveIntensity: fb.emissive ? 0.45 : 1,
          }), this.tablet);
          const mesh = new THREE.InstancedMesh(fb.geo, mat, list.length);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          silLegacy.push({ geo: fb.geo, matrices: this.setInstanceMatrices(mesh, list, 1, typeId) });
          mesh.instanceMatrix.needsUpdate = true;
          mesh.name = `propfb:${typeId}`; // Probe-Vertrag (K1), s. o.
          for (const it of list) {
            const p = bindingOffsetPosition(typeId, it.x, it.y);
            pushCand(typeId, p.x, p.z, true); // Ladefehler-Pfad: kein LOD (Bestand)
          }
          group.add(mesh);
    this.propMeshes.push(mesh);
          this.status.fallback.push(typeId);
          this.status.fallbackInstances += list.length;
        }
        continue;
      }
      // Normierung auf Tabellenhoehe (Meter) des Modells.
      const heightM = propModelEntry(binding.recipe)?.heightM ?? HEIGHT_M[typeId] ?? 1;
      let geo = this.geoCache.get(typeId);
      if (!geo) {
        geo = asset.geo.clone();
        const s = heightM / asset.sizeY;
        geo.scale(s, s, s);
        geo.computeBoundingBox();
        const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
        geo.translate(0, -minY, 0); // Ursprung am Fuß
        this.geoCache.set(typeId, geo);
      }
      // v3 PBR: alle Weltmodelle direkt als InstancedMesh mit
      // MeshStandardMaterial (map, normalMap, roughnessMap) — kein Atlas-Bake.
      const kept = list.filter((it) => this.lodKeep(Math.hypot(it.x - lodX, it.y - lodZ), it.x, it.y, typeId));
      this.status.lodSkipped += list.length - kept.length;
      {
        const keptSet = new Set(kept);
        for (const it of list) {
          const p = bindingOffsetPosition(typeId, it.x, it.y);
          pushCand(typeId, p.x, p.z, keptSet.has(it));
        }
      }
      if (kept.length === 0) {
        this.status.loaded.push(`${binding.recipe}(${list.length}× LOD-ausgedünnt)`);
        this.status.glbInstances += list.length;
        continue;
      }
      const mat = this.pbrMaterialFor(binding.recipe, asset);
      const entry = propModelEntry(binding.recipe);
      const mesh = new THREE.InstancedMesh(geo, mat, kept.length);
      mesh.castShadow = (!this.tablet || TABLET_CAST_TYPES.has(typeId)) && entry?.castShadow !== false && (entry?.heightM ?? heightM) >= 0.7;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie
      this.setInstanceMatrices(mesh, kept, 1, binding.recipe);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.name = `prop:${typeId}`;
      group.add(mesh);
      this.propMeshes.push(mesh);
      this.status.glbInstances += list.length;
      this.status.loaded.push(`${binding.recipe}(${list.length}×, h=${asset.sizeY.toFixed(2)}→${heightM}m)`);
      const insts = (this.status.instances[binding.recipe] ??= []);
      for (const inst of kept.slice(0, 24)) {
        const p = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
        insts.push({ x: p.x, z: p.z });
      }
      if (kept[0]) {
        const p0 = bindingOffsetPosition(kept[0].typeId, kept[0].x, kept[0].y);
        this.status.samples.push({ name: binding.recipe, x: p0.x, z: p0.z });
      }
    }

    tGlb = clock() - tGlb0;
    // 5) Proto-Extras (Baum/Laternenpfahl) an deterministischen Ring-Positionen
    //    — Load läuft über den geteilten Inflight-Pool (4a), Verbrauch bleibt
    //    deterministisch in Extra-Reihenfolge.
    for (const extra of EXTRAS) {
      if (this.tablet && TABLET_SKIP_EXTRAS.has(extra.name)) continue;
      const job = inflight.get(extra.name);
      try {
        const asset = job ? await job : await loadGlb(extra.name, this.tablet);
        // Lane m11-render3d-geroell-wandfuss (K2): wandfuss-Einträge laufen über
        // die echte Wandfuß-Platzierung (placeWallFootSide je Seite), alle
        // anderen über den deterministischen Ring.
        const spotsAlle = extra.wandfuss
          ? placeWallFootInstances(extra.clusters ?? 2, extra.perCluster ?? 2, extra.seed, extra.rMin, extra.rMax)
          : placeInstances(extra.count, extra.rMin, extra.rMax, extra.seed, cx, cz);
        // K1: Anker-LOD (gleiche Regel wie Worldgen-Typen, Struktur-Typen exempt).
        const spots = spotsAlle.filter((sp) =>
          Math.hypot(sp.x - cx, sp.z - cz) >= CLEARING_R
          && this.lodKeep(Math.hypot(sp.x - lodX, sp.z - lodZ), sp.x, sp.z, extra.name));
        this.status.lodSkipped += spotsAlle.length - spots.length;
        {
          const spotSet = new Set(spots);
          for (const sp of spotsAlle) pushCand(extra.name, sp.x, sp.z, spotSet.has(sp));
        }
        if (spots.length === 0) {
          this.status.glbInstances += spotsAlle.length;
          this.status.loaded.push(`${extra.name}(${spotsAlle.length}× LOD-ausgedünnt)`);
          continue;
        }
        const entry = propModelEntry(extra.name);
        const targetH = entry?.heightM ?? extra.targetHeight;
        let geo = this.geoCache.get(`extra:${extra.name}`);
        if (!geo) {
          geo = asset.geo.clone();
          const s = targetH / asset.sizeY;
          geo.scale(s, s, s);
          geo.computeBoundingBox();
          const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
          geo.translate(0, -minY, 0);
          this.geoCache.set(`extra:${extra.name}`, geo);
        }
        const mat = this.pbrMaterialFor(extra.name, asset);
        const q = new THREE.Quaternion();
        const pos = new THREE.Vector3();
        const scl = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0);
        const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
        mesh.castShadow = (!this.tablet || TABLET_CAST_EXTRAS.has(extra.name)) && extra.shadow && entry?.castShadow !== false && targetH >= 0.7;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        for (let i = 0; i < spots.length; i++) {
          const sp = spots[i];
          pos.set(sp.x, heightNearest(sp.x, sp.z) - ((sp as { sink?: number }).sink ?? 0), sp.z);
          q.setFromAxisAngle(up, propModelYaw(extra.name, sp.rot));
          scl.set(sp.scale, sp.scale, sp.scale);
          mesh.setMatrixAt(i, new THREE.Matrix4().compose(pos, q, scl));
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.name = `propextra:${extra.name}`;
        group.add(mesh);
        this.propMeshes.push(mesh);
        this.status.glbInstances += spotsAlle.length;
        this.status.loaded.push(`${extra.name}(${spotsAlle.length}×, h=${asset.sizeY.toFixed(2)}→${targetH}m)`);
        const insts = (this.status.instances[extra.name] ??= []);
        // Probe-Fenster: Wandfuß-Typen tragen ALLE Instanzen (bis 64 — die
        // Wandseiten-Attribution der Probe braucht die volle Liste), Ring-
        // Extras bleiben beim alten Fenster (24).
        for (const sp of spots.slice(0, extra.wandfuss ? 64 : 24)) insts.push({ x: sp.x, z: sp.z });
        if (spots[0]) this.status.samples.push({ name: extra.name, x: spots[0].x, z: spots[0].z });
      } catch (e) {
        this.status.failed.push(`${extra.name}: ${String(e)}`);
        this.status.failedLoads++;
      }
    }

    // --- K1 (w2): Atlas-Backe -------------------------------------------------
    // Browser-Pfad (Canvas). Node-Tests laden keine GLBs → bakeEntries leer →
    // alter Pfad (attach je InstancedMesh), bitgleich zum Vorher-Stand.
    let staticSil: THREE.BufferGeometry | null = null;
    const tBake0 = clock();
    if (bakeEntries.length > 0 && typeof document !== "undefined") {
      // Plan NUR über Typen mit realen Worldgen-Instanzen — die moor_geroell_*
      // -Bindungen ziehen ihre Instanzen über den Wandfuß-Extra-Pfad
      // (Lane m11-render3d-geroell-wandfuss) und haben keine Worldgen-
      // Positionen; sie verbrennen sonst Tiles.
      const bakePlan = propBakePlan(new Set(chosenByType.keys()));
      const bakeRectByKey = new Map<string, AtlasTileRect>();
      bakePlan.forEach((e, i) => bakeRectByKey.set(e.key, atlasTileRect(i)));
      const atlasSizePx = PROP_ATLAS_TILE_PX * PROP_ATLAS_TILES_PER_ROW;
      /** K1/K2: drei Distanz-Eimer um den Bau-Anker — `nah` (≤ 25 m,
       *  PROP_SHADOW_NAH_M: Schatten-Prefix + Rim), `ring` (≤ 45 m,
       *  PROP_RIM_NAH_M: nur Rim) und `fern`. Die Eimer werden in dieser
       *  Reihenfolge gemergt, damit der Schatten-Pass den Nah-Prefix per
       *  `setDrawRange` zeichnen kann (kein zusätzlicher Draw-Call). */
      const partsByGroup = new Map<string, { nah: THREE.BufferGeometry[]; ring: THREE.BufferGeometry[]; fern: THREE.BufferGeometry[] }>();
      const sourcesByAtlas = new Map<number, { rect: AtlasTileRect; image: CanvasImageSource | null }[]>();
      const silParts: THREE.BufferGeometry[] = [];
      let silInstances = 0;
      for (const e of bakeEntries) {
        const rect = bakeRectByKey.get(e.key);
        if (!rect) continue;
        const nah: THREE.Matrix4[] = [];  // ≤ Schatten-Grenze: Schatten-Prefix + Rim
        const ring: THREE.Matrix4[] = []; // ≤ Rim-Grenze: nur Rim
        const fern: THREE.Matrix4[] = []; // Rest: solid, ohne Rim/Schatten
        for (const m of e.matrices) {
          const d = Math.hypot(m.elements[12] - lodX, m.elements[14] - lodZ);
          if (propShadowSichtbar(d)) nah.push(m);
          else if (propRimSichtbar(d)) ring.push(m);
          else fern.push(m);
        }
        const bake = (mats: THREE.Matrix4[]) =>
          bakePropInstances({ geo: e.geo, matrices: mats, uvRect: rect, atlasSizePx, color: e.color });
        const id = `${rect.atlas}:${e.shadow ? "shadow" : "solid"}`;
        const slot = partsByGroup.get(id) ?? { nah: [], ring: [], fern: [] };
        if (nah.length > 0) {
          const g = bake(nah);
          slot.nah.push(g);
          silParts.push(g); // K1: Sil-Rim aus dem Nahband
          silInstances += nah.length;
        }
        if (ring.length > 0) {
          const g = bake(ring);
          slot.ring.push(g);
          silParts.push(g); // K1: Rim reicht bis zur Rim-Grenze (45 m)
          silInstances += ring.length;
        }
        if (fern.length > 0) slot.fern.push(bake(fern)); // Ferne: Solid ja, Rim nein
        partsByGroup.set(id, slot);
        const imgs = sourcesByAtlas.get(rect.atlas);
        if (imgs) imgs.push({ rect, image: (bakeImagesByKey.get(e.key) as CanvasImageSource | null) ?? null });
        else sourcesByAtlas.set(rect.atlas, [{ rect, image: (bakeImagesByKey.get(e.key) as CanvasImageSource | null) ?? null }]);
      }
      // K2: alte Pfade (Pilz + Fallback) wandern in DENSELBEN statischen Rim —
      // Dummy-Tile hinter dem Plan (uv im Sil-Shader ungenutzt), weißes Vertex-Color.
      const silDummyRect = atlasTileRect(bakePlan.length);
      for (const s of silLegacy) {
        silParts.push(bakePropInstances({
          geo: s.geo, matrices: s.matrices, uvRect: silDummyRect, atlasSizePx, color: { r: 1, g: 1, b: 1 },
        }));
        silInstances += s.matrices.length;
      }
      const atlasTex = this.atlasTexCache; // Rebuild: 4096²-Repaint vermeiden
      for (const g of propBakeGroups(bakePlan)) {
        const id = `${g.atlas}:${g.shadow ? "shadow" : "solid"}`;
        const slot = partsByGroup.get(id);
        if (!slot || slot.nah.length + slot.ring.length + slot.fern.length === 0) continue;
        // Non-indexiert (bakePropInstances) → count = Vertexzahl; Prefix LÄNGE
        // = Vertexzahl des Nah-Teils (drawRange-Einheit von three.js).
        const nahCount = slot.nah.reduce((n, geo) => n + geo.attributes.position.count, 0);
        const merged = mergeGeometries([...slot.nah, ...slot.ring, ...slot.fern], false);
        if (!merged) {
          // v1-Lektion „Requisiten verschwinden nie": ein Merge-Fehlschlag darf
          // NICHT stumm sein (Review w2, Sollte-Fund 2) — praktisch ausgeschlossen
          // (attribut-konsistente Eigen-Geos), aber laut gemeldet.
          console.error(`[props-gltf] Bake-Merge fehlgeschlagen (atlas ${g.atlas}, shadow=${g.shadow}) — ${slot.nah.length + slot.ring.length + slot.fern.length} Teile verworfen`);
          continue;
        }
        let tex = atlasTex.get(g.atlas);
        if (!tex) {
          tex = bakeAtlasCanvasTexture(g.atlas, sourcesByAtlas.get(g.atlas) ?? [], atlasSizePx);
          atlasTex.set(g.atlas, tex);
        }
        const mat = new THREE.MeshToonMaterial({
          map: tex,
          gradientMap: gradient,
          color: 0xffffff, // Grundfarbe steckt je Vertex im color-Attribut (Linear)
          vertexColors: true,
        });
        applyPropsNightAmbient(mat);
        // Geröll-Lichtantwort (Lane m11-render3d-geroell-wandfuss, AD-Abnahme
        // R1 Fix 2): die geroell-only Shadow-Gruppe erhält Material-Faktoren
        // > 1 (PROP_GEROELL_LICHT) — sonst lesen die Steine als Schwarz-
        // Silhouette (Messung im Blockkommentar). Fail-safe: nur wenn die
        // Gruppe WIRKLICH nur die 2 Geröll-Typen trägt.
        if (
          g.keys.length === 2 &&
          g.keys.every((k) => k === "geroell-steine" || k === "geroell-platte")
        ) {
          mat.color.setRGB(PROP_GEROELL_LICHT.r, PROP_GEROELL_LICHT.g, PROP_GEROELL_LICHT.b);
        }
        // K2: die Atlas-4-Gruppe trägt NUR die 2 Kleindeko-Extras → Bronze-
        // Emissive (lesbar im Schatten, AD-Vorgabe; Begründung am Konstanten-
        // Block oben). Andere Gruppen bleiben bitgleich (isExtrasOnlyGroup).
        if (isExtrasOnlyGroup(g.keys)) {
          mat.emissive.setHex(EXTRA_BRONZE_ZIEL);
          mat.emissiveIntensity = EXTRA_BRONZE_EMISSIVE_INTENSITY;
          applyExtrasContactBow(mat); // Fuß-Saum (Shader-Term, kein neuer Draw)
        }
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = g.shadow; // Shadow-Split: exakt die castenden Extras (K1)
        if (g.shadow && nahCount > 0) {
          // K2 (diese Lane): Mond-Schatten NUR aus dem Nahband (≤ 30 m). Der
          // Nah-Teil liegt als Prefix vorn (Merge-Reihenfolge oben); der
          // Schatten-Pass zeichnet ihn per drawRange, der Haupt-Pass danach
          // wieder die volle Geometrie — 0 zusätzliche Draw-Calls.
          mesh.onBeforeShadow = () => merged.setDrawRange(0, nahCount);
          mesh.onAfterShadow = () => merged.setDrawRange(0, Infinity);
        } else if (g.shadow) {
          mesh.castShadow = false; // kein Nahband-Caster → kein Schatten-Beitrag
        }
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie
        mesh.name = `propbake:atlas${g.atlas}:${g.shadow ? "shadow" : "solid"}`;
        mesh.userData.lfDisposeGeometry = true; // Rebuild: gebackene Buffer freigeben
        group.add(mesh);
      }
      // K2: EIN statisches Sil-Rim über alle gebackenen Teile (inkl. Pilz/
      // Fallback) — attachStatic (eliteRim.ts, additive Ergänzung K2 der
      // Vorgänger-Lane). Ohne Entries: alter attach-Pfad unten, bitgleich.
      const mergedSil = mergeGeometries(silParts, false);
      if (mergedSil) {
        staticSil = mergedSil;
        this.staticSilInstances = silInstances;
      } else {
        console.error("[props-gltf] Sil-Merge fehlgeschlagen — Fallback auf attach je InstancedMesh");
      }
    }
    tBake = clock() - tBake0;

    this.status.ready = true;

    // K1 (Lane m11-render3d-mond-rim-bind): Mond-Rim NACH allen Requisiten-
    // Meshes erzeugen und befüllen — das Rim hängt an dieser Gruppe (die
    // Instanz-Boxen sind statisch, Requisiten bewegen sich nicht). Der Rim-
    // Eigen-Anschluss (rim.update(camera) je Frame nach dem Kamera-Update)
    // geschieht über updateMoonRim() — Aufrufer main.ts (fremder Claim,
    // Bedarf in requests.md gemeldet).
    //
    // K7 (#21217, art-director-FAIL Note 2): der AABB/Slab-Proxy rendert NICHT
    // mehr (visual:false — der Layer bleibt Instanz-Registry: Kapazitäts-Vertrag
    // anker-nah, Fenster-/Metrik-Daten des Probes). Die KANTE zeichnet der
    // Sil-Layer (Inverted-Hull entlang der echten Silhouette, 1:1 an allen
    // Requisiten-Meshes — auch > 256 Instanzen, kein Capacity-Limit).
    this.moonRim = createMoonRim(group, {
      distanceFade: MOON_RIM_BIND_DISTANCE_FADE,
      capacity: MOON_RIM_BIND_CAPACITY,
      visual: false,
    });
    const tRim0 = clock();
    this.moonRimBind = fillMoonRimFromGroup(this.moonRim, group, lodX, lodZ);
    // Tablet: Sil-Rim aus (halbiert Props-Draw-Calls und Dreiecke; die
    // Silhouettenkante ist bei 1280x800 ohnehin subpixel).
    this.moonRimSil = this.tablet ? null : createMoonRimSil(group, {
      distanceFade: MOON_RIM_BIND_DISTANCE_FADE,
    });
    if (this.moonRimSil) {
      if (staticSil) {
        // K2 (w2): gebackener Pfad — EIN statisches Rim statt 18 Zwillingen.
        this.moonRimSil.attachStatic(staticSil, this.staticSilInstances);
      } else {
        for (const mesh of this.propMeshes) this.moonRimSil.attach(mesh);
      }
    }

    this.lodAnchorStatus.parts = {
      glb: Math.round(tGlb), bake: Math.round(tBake),
      rim: Math.round(clock() - tRim0), total: Math.round(clock() - tBuild),
    };
    this.installGroup(group);
    return this.status;
  }

  /**
   * Frame-Update des Mond-Rims (allokationsfrei, Muster eliteRim.ts): NACH dem
   * Kamera-Update rufen — uCamPos/distanceFade lesen die Kameraposition.
   * K1 (diese Lane): treibt zugleich den mitwandernden LOD-Anker (16-m-Zelle,
   * Rebuild nur beim Zellwechsel — nie je Frame).
   */
  updateMoonRim(camera: THREE.Camera): void {
    if (this.moonRim) this.moonRim.update(camera);
    if (this.moonRimSil) this.moonRimSil.update(camera);
    this.stepFollowAnchor();
  }

  /** A/B-Schalter des Follow-Ankers (Vorher-Messung = false; Default true). */
  setLodFollowEnabled(v: boolean): boolean {
    this.lodAnchorStatus.follow = v;
    return this.lodAnchorStatus.follow;
  }

  /** Mess-Hook: Ring-Quote [r0, r1) um (x, z) aus der Build-Kandidatenliste. */
  lodRingQuote(x: number, z: number, r0 = 45, r1 = 60): { cand: number; kept: number; quote: number | null } {
    return propLodRingQuote(this.status.lodCandidates, x, z, r0, r1);
  }

  /** Status für den nächsten Build leeren — Array-Identitäten bleiben erhalten. */
  private resetStatusForBuild(): void {
    const s = this.status;
    s.ready = false;
    s.failedLoads = 0;
    s.loaded.length = 0;
    s.failed.length = 0;
    s.fallback.length = 0;
    s.samples.length = 0;
    for (const k of Object.keys(s.instances)) delete s.instances[k];
    s.glbInstances = 0;
    s.fallbackInstances = 0;
    s.budgetSkipped = 0;
    s.lodSkipped = 0;
    s.lodCandidates.length = 0;
    this.propMeshes.length = 0;
    this.staticSilInstances = 0;
    this.moonRimBind = { total: 0, bound: 0, props: 0 };
  }

  /** Atomarer Tausch der Build-Gruppe (alte GPU-Ressourcen freigeben, Atlas-
   *  Texturen bleiben im Cache — der 4096²-Repaint wäre der teuerste Teil). */
  private installGroup(next: THREE.Group): void {
    const keep = new Set<THREE.Texture>(this.atlasTexCache.values());
    const old = this.group.children.slice();
    for (const o of old) this.group.remove(o);
    for (const o of old) disposePropsGraph(o, keep);
    for (const o of next.children.slice()) {
      next.remove(o);
      this.group.add(o);
    }
  }

  /**
   * K1: Follow-Anker prüfen. Der Spieler kommt aus dem bestehenden Beleg-Hook
   * `__lf3d.sight.player()` (dieselbe Quelle wie post.ts/__lf3d.simSource;
   * Mock- UND Bind-Pfad). Abtastung alle 8 Frames genügt: die Zelle ist 16 m
   * groß, ein Zellwechsel kann nicht zwischen zwei Frames „verloren" gehen.
   * Ohne Hook (Node-Tests, Headless ohne Entry) passiert nichts.
   */
  private stepFollowAnchor(): void {
    if (!this.lodAnchorStatus.follow) return;
    if ((this.followCounter++ & 7) !== 0) return;
    this.lodAnchorStatus.checks++;
    const host = (globalThis as unknown as {
      __lf3d?: { sight?: { player?: () => { x: number; z: number } } };
    }).__lf3d;
    const p = host?.sight?.player?.();
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    if (!propLodAnkerTick(this.lodStand, p.x, p.z)) return;
    this.lodAnchorStatus.cellChanges++;
    this.lodAnchorStatus.zelleX = this.lodStand.zelleX;
    this.lodAnchorStatus.zelleZ = this.lodStand.zelleZ;
    this.requestRebuild(p.x, p.z);
  }

  /** Rebuild einreihen: läuft höchstens einer gleichzeitig; der jüngste
   *  Zellwechsel gewinnt (kein Frame-Rebuild, max 1 je 16 m). */
  private requestRebuild(x: number, z: number): void {
    if (!this.built || this.rebuilding) {
      this.pendingAnchor = { x, z };
      return;
    }
    this.rebuilding = true;
    this.lodAnchorStatus.busy = true;
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.build(this.placeX, this.placeZ, x, z).then(() => {
      const dt = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      this.lodAnchorStatus.rebuilds++;
      this.lodAnchorStatus.lastRebuildMs = Math.round(dt * 100) / 100;
      this.lodAnchorStatus.totalRebuildMs += dt;
      if (dt > this.lodAnchorStatus.maxRebuildMs) this.lodAnchorStatus.maxRebuildMs = Math.round(dt * 100) / 100;
      this.lodAnchorStatus.x = x;
      this.lodAnchorStatus.z = z;
    }).catch((e) => {
      this.lodAnchorStatus.skipped++;
      console.error("[props-gltf] Follow-Rebuild-Fehler:", e);
    }).finally(() => {
      this.rebuilding = false;
      this.lodAnchorStatus.busy = false;
      this.flushPendingRebuild();
    });
  }

  private flushPendingRebuild(): void {
    const p = this.pendingAnchor;
    if (!p || this.rebuilding) return;
    this.pendingAnchor = null;
    this.requestRebuild(p.x, p.z);
  }

  /** Instanz-Matrizen: Weltposition (x, heightNearest, y), Drehung rotDeg, Skalierung.
   *  K5-Fix: Position über bindingOffsetPosition (2–4 m, begehbar) — TypeIds haben
   *  untereinander keinen Cross-Mindestabstand, Cluster werden auseinandergezogen.
   *  K1 (w2): gibt die komponierten Matrizen zurück (Backe-Quelle für den
   *  statischen Atlas-Pfad und den Sil-Rim). */
  private setInstanceMatrices(mesh: THREE.InstancedMesh, list: PropInstance[], baseScale: number, recipe?: string): THREE.Matrix4[] {
    const mats: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < list.length; i++) {
      const inst = list[i];
      const p = bindingOffsetPosition(inst.typeId, inst.x, inst.y);
      pos.set(p.x, heightNearest(p.x, p.z), p.z);
      const rotRad = (inst.rotDeg * Math.PI) / 180;
      q.setFromAxisAngle(up, recipe ? propModelYaw(recipe, rotRad) : rotRad);
      const s = inst.scale * baseScale;
      scl.set(s, s, s);
      const m = new THREE.Matrix4().compose(pos, q, scl);
      mesh.setMatrixAt(i, m);
      mats.push(m);
    }
    return mats;
  }
}

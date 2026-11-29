/**
 * ~150 instanzierte Low-Poly-Requisiten für den HD-2D-Spike (K3, Leitfaden §7.2).
 *
 * 5 Typen (toter Baum, Findling, Stumpf, Grabstein, Laternenpfahl), je EIN
 * InstancedMesh, prozedurale Geometrie ≤ 1500 Tris (hier ≤ 200), Pixel-Optik
 * durch Toon-Material + Palettenfarben. Requisiten > 0,7 m werfen Mond-Schatten.
 * Laternenpfahl-Kopf emissive → Bloom-Beleg aus Emissive.
 */
import * as THREE from "three";
import { PAL } from "../palette";
import { terrainHeight } from "./terrain";
import { mulberry32 } from "./mockSim";
import { toonGradientMap } from "./materials";

const PROP_SEED = 777;
const COUNT_PER_TYPE = 30; // 5 Typen × 30 = 150 Requisiten
const RING_MIN = 5;
const RING_MAX = 40;

function deadTree(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.09, 0.16, 2.6, 5, 1);
  g.translate(0, 1.3, 0);
  const branch = new THREE.CylinderGeometry(0.04, 0.07, 1.1, 4, 1);
  branch.translate(0, 0.55, 0);
  branch.rotateZ(0.9);
  branch.translate(0.25, 1.9, 0);
  const branch2 = branch.clone().rotateZ(-1.7).translate(0.15, -0.25, 0.1);
  return mergeGeoms([g, branch, branch2]);
}

function boulder(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.55, 0);
  g.scale(1.2, 0.75, 1.0);
  g.translate(0, 0.35, 0);
  return g;
}

function stump(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.22, 0.3, 0.5, 6, 1);
  g.translate(0, 0.25, 0);
  return g;
}

function gravestone(): THREE.BufferGeometry {
  const slab = new THREE.BoxGeometry(0.42, 0.7, 0.1);
  slab.translate(0, 0.35, 0);
  const top = new THREE.CylinderGeometry(0.21, 0.21, 0.1, 6, 1);
  top.rotateX(Math.PI / 2);
  top.translate(0, 0.7, 0);
  return mergeGeoms([slab, top]);
}

function lanternPost(): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.05, 0.07, 2.2, 5, 1);
  pole.translate(0, 1.1, 0);
  const head = new THREE.BoxGeometry(0.22, 0.26, 0.22);
  head.translate(0, 2.25, 0);
  return mergeGeoms([pole, head]);
}

function mergeGeoms(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Merge ohne BufferGeometryUtils (Bundle-Gewicht): nicht-indizierte Positionen + Normalen + UVs
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  for (const g of list) {
    const ng = g.index ? g.toNonIndexed() : g;
    const p = ng.attributes.position as THREE.BufferAttribute;
    const n = ng.attributes.normal as THREE.BufferAttribute;
    const u = ng.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      norm.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u.getX(i), u.getY(i));
    }
    if (ng !== g) ng.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

interface PropType {
  geo: THREE.BufferGeometry;
  color: number;
  emissive?: number;
  height: number; // Schatten ab dieser Höhe (§7.2: > 0,7 m)
}

/**
 * Low-Poly-Fallback für Worldgen-Prop-Positionen ohne (belastbares) GLB
 * (K2/K3, Lane m11-render3d-props-gltf-bind). Zwei Zwecke:
 *  - TypeIds ohne gebundenes Rezept (ruin_fence) dauerhaft als
 *    Low-Poly-Ersatz (Budget: GLB-Draw-Calls/Dreiecke, siehe Lane-Doku).
 *  - Fehlgeschlagene GLB-Ladungen (Route fehlt) ersetzen die Positionen
 *    synchron, damit Requisiten nie komplett verschwinden (v1-Lektion).
 * Höhen = heightM der Worldgen-Rezepte (assets/world/*-set.ts, SSOT).
 * Farben: Paletton mit Lesbarkeits-Kontrast zum Moor-Untergrund
 * (Lane m11-render3d-zaun-fallback — fence in emberOrange statt emberBrown,
 * Silhouette 3 Pfosten + 2 Querlatten statt „Torrahmen“).
 */
export interface FallbackProp {
  geo: THREE.BufferGeometry;
  color: number;
  height: number;
  /** Optionaler Emissive-Ton (Leuchtpilze — Lane m11-render3d-requisiten-farben-zielbild). */
  emissive?: number;
}

// --- Nacht-Tönung der Prop-Materialien (Lane m11-render3d-props-nacht-tint) --

/**
 * Muss 3 der Folgeabnahme (art-director R2, docs/lanes/
 * m11-scene-folgeabnahme.md K2): GLB-Props wirkten in Übersicht/Ufer entfärbt
 * blassgrau statt als Nacht-Objekte — Albedo × Mond (0,9) + Hemisphere (0,55)
 * kam auf der Lichtseite an Near-White heran, während Terrain/Boden eigene
 * dunkle Nacht-Tints haben. Hebel (Lane-Empfehlung K2): Material-Ambient-/
 * Nebel-Anteil der Props tonen — dunkle Grundtönung bleibt erhalten, direkte
 * Lichter (warme Laterne, kühler Mond) wirken weiter auf der Lichtseite.
 *
 * Drei Zahlen drehen zusammen (im Test gepinnt, tests/render3d-props-nacht-
 * tint.test.ts):
 *  - PROP_NIGHT_GRADIENT_STEPS: eigene Toon-Rampe der Props, dunkler als die
 *    geteilte Rampe aus materials.ts (70/145/255) — die Licht-Stufe bleibt
 *    unter 255, damit die Mondseite kein Near-White erreicht.
 *  - PROP_NIGHT_TINT: kühler Multiplikator (r < g < b) auf Albedo bzw.
 *    Fallback-Farbe — dunkle, entsättigte Grundtönung statt Tagschau-Grau.
 *  - PROP_NIGHT_AMBIENT_SCALE: Skalar auf Ambient-/Hemi-Irradiance im
 *    Fragment (onBeforeCompile-Patch, idempotent).
 *  - PROP_NIGHT_FOG_SCALE: Skalar auf den Fog-Faktor derselben Materialien.
 *
 * Root cause (Versuch 2, Szenen-Diagnose scripts/m11-props-nacht-tint-
 * scene.mjs): Die Szene hat Fog(#607183, 12, 44) — die Übersicht-Kamera
 * (eye 126/92/134, ~148 m) fegt ALLE Props zu 100 % in die helle Nebelfarbe
 * (#607183 = der blassgraue FAIL), während Terrain/Wasser als ShaderMaterials
 * mit fog=false nachtdunkel bleiben. Der blassgrau-Anteil ist also überwiegend
 * Fog, nicht Ambient. Daher skaliert der Patch zusätzlich den Fog-Faktor der
 * Prop-Materialien: Props behalten Tiefenstaffelung (kein harter Abschalter),
 * lesen sich aber auch aus der Übersicht als Nacht-Objekte. Diag-Belege:
 * ~/games/.evidence/m11-render3d-props-nacht-tint/ (scene-dump + Exp hide).
 * Werte-Rationale: ein Sweep war gegen das Zielbild nicht automatisierbar
 * (visuelles Kriterium, art-director) — Entscheidung analog Analyse-Regel 3
 * festgehalten: Ambient ×0,45 ≈ Hemipanel 0,55 → 0,25 effektiv (Moor-Nacht-
 * Richtung der lighting-mood-Lane), Rampe ×~0,8 der geteilten Stufen,
 * Fog ×0,25 (Rest-Dunst hält Tiefe, Nacht-Tönung dominiert; Lane
 * m11-render3d-requisiten-farben-zielbild — Dom Punkt 4 „nicht entfärbt
 * durch Nebel“ — hat 0,4 auf 0,25 reduziert, Test-Pin angepasst).
 */
export const PROP_NIGHT_GRADIENT_STEPS = [46, 92, 205] as const;
export const PROP_NIGHT_TINT = 0x7e8899;
export const PROP_NIGHT_AMBIENT_SCALE = 0.45;
/**
 * Fog ×0,25 (Lane m11-render3d-requisiten-farben-zielbild, Dom 2026-11-29
 * Punkt 4 „Requisiten … nicht entfärbt durch Nebel“): die nacht-tint-Lane
 * hatte 0,4 gesetzt; der props-seitige Anteil wird weiter reduziert —
 * Props behalten Tiefenstaffelung, der helle Nebel wischt sie aber nur
 * noch schwach aus (globaler Nebel/Fog-Farben gehören NICHT in diese Lane).
 */
export const PROP_NIGHT_FOG_SCALE = 0.25;

let propNightGradient: THREE.DataTexture | null = null;

/** Eigene 3-Stufen-Toon-Rampe der Props (NearestFilter, keine Mipmaps). */
export function propsNightGradientMap(): THREE.DataTexture {
  if (propNightGradient) return propNightGradient;
  const steps = PROP_NIGHT_GRADIENT_STEPS;
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => {
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  });
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  propNightGradient = tex;
  return tex;
}

/** Fallback-/Basisfarbe × Nacht-Tint (rein — neue Instanz, kein Mutieren). */
export function nightTintedColor(hex: number): THREE.Color {
  return new THREE.Color(hex).multiply(new THREE.Color(PROP_NIGHT_TINT));
}

/** Idempotenter Fragment-Patch: (a) Ambient-/Hemi-Irradiance ×
 *  PROP_NIGHT_AMBIENT_SCALE (direkte Lichter bleiben unangetastet → warme
 *  Laterne-/Mond-Akzente auf der Lichtseite), (b) Fog-Faktor ×
 *  PROP_NIGHT_FOG_SCALE — ohne (b) sind Props in der Übersicht (~148 m
 *  Kamera-Abstand vs Fog far 44) zu 100 % Nebelfarbe und wirken blassgrau
 *  (Root cause Versuch 2, siehe Blockkommentar oben). Setzt
 *  customProgramCacheKey, damit Three den gepatchten Shader nicht mit
 *  ungepatchten teilt. */
export function applyPropsNightAmbient(mat: THREE.Material): void {
  const ud = mat.userData as Record<string, unknown>;
  if (ud.lfPropsNightAmbient) return;
  ud.lfPropsNightAmbient = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLfPropNightAmbient = { value: PROP_NIGHT_AMBIENT_SCALE };
    shader.uniforms.uLfPropFogScale = { value: PROP_NIGHT_FOG_SCALE };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uLfPropNightAmbient;\nuniform float uLfPropFogScale;")
      .replace(
        "#include <lights_fragment_begin>",
        "#include <lights_fragment_begin>\n#ifdef RE_IndirectDiffuse\n\tirradiance *= uLfPropNightAmbient;\n#endif",
      )
      .replace(
        "#include <fog_fragment>",
        "#ifdef USE_FOG\n\tfloat lfFogFactor = smoothstep( fogNear, fogFar, vFogDepth ) * uLfPropFogScale;\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, lfFogFactor );\n#endif",
      );
  };
  mat.customProgramCacheKey = () => "lf-prop-night-ambient";
}

// --- Zielbild-Farben der Requisiten (Lane m11-render3d-requisiten-farben-zielbild) ---

/**
 * Dom 2026-11-29T09:45Z Punkt 4: „Requisiten farbig und plastisch — Stein
 * grau-beige, Holz braun, Leuchtpilze leuchtend türkis (Effekt-Lichter/
 * Emissive) — nicht entfärbt durch Nebel.“ Referenzbänder aus ZIELBILD
 * (Bildmessung scripts/m11-zielbild-farbband.mjs, Belege in
 * ~/games/.evidence/m11-render3d-requisiten-farben-zielbild/):
 *  - Stein: Lit-Flächen #7d7a72/#8a8f94 (Briefing), warme Grabstein-Flächen
 *    #8c7159 (eigene Messung) → grau-beige.
 *  - Holz: #483a33 (eigene Messung, Warmfilter) ≈ Briefing #4a4038.
 *  - Pilz: Hut-Körper ~#2a9d88, Glanzlicht #3fd0c9 (Briefing) → Emissive.
 *
 * Die Werte ersetzen den kühlen PROP_NIGHT_TINT (0x7e8899) an den
 * Material-Aufrufstellen je Typ — die gepinnte Nacht-Rampe/Ambient der
 * nacht-tint-Lane bleibt unangetastet. Baseline (K1, typ-regionen-vorher):
 * Stein median #160b03, Holz #020101 (fast schwarz), Pilz-Hut #1a2f25
 * (dunkel blauviolett, keine Emissive) → Multiplikatoren bewusst heller
 * als der alte Nacht-Tint, da die GLB-Texturen dunkel sind.
 */
export const PROP_ZIEL_STEIN = 0x8a948e; // grau-beige, Korrektur 2 (art-director FAIL: 0x9c968a liest sich auf bräunlicher GLB-Albedo als „Schokobraun" — kühler Multiplikator je ZIELBILD-Region #323a3b, g≥r)
export const PROP_ZIEL_HOLZ = 0xb08868; // warmes Braun, Korrektur 1 (nachher-Messung: 0x8a6f58 blieb in Rampen-Schatten fast schwarz)
export const PROP_ZIEL_PILZ_HUT = 0x62d6cc; // türkis Hut-Multiplikator
export const PROP_PILZ_EMISSIVE = 0x3fd0c9; // Leuchtfarbe (Briefing ~#3fd0c9)
/**
 * 0,5 statt 1,2 — Korrektur 2 (art-director FAIL): bei 1,2 dominiert der
 * Emissive-Term die Toon-Rampe → flache Einfarbtürkis-Silhouette ohne
 * Schattierung („Kleckseffekt"). Additiv gedimmt bleibt die 3-stufige
 * Toon-Plastizität sichtbar, der Leuchtakzent bleibt erhalten.
 */
export const PROP_PILZ_EMISSIVE_INTENSITY = 0.5;

/** Requisitentyp für die Zielbild-Farben. */
export type PropZielTyp = "stein" | "holz" | "pilz";

/**
 * Key (Worldgen-TypeId ODER GLB-Rezeptname) → Typ. moor_bush (Mooskissen)
 * und ruin_fence (Zaun, emberOrange — Lane zaun-fallback) bleiben ohne
 * Ziel-Typ und behalten die Nacht-Tönung.
 */
export const PROP_ZIEL_TYP: Record<string, PropZielTyp> = {
  // Stein
  moor_stone: "stein",
  "moor-mooskiesel": "stein",
  ruin_grave: "stein",
  ruin_wall: "stein",
  ruin_column: "stein",
  ruin_chapel_wall: "stein",
  ruin_statue: "stein",
  ruin_well: "stein",
  ruin_stairs: "stein",
  ruin_fallen_arch: "stein",
  "ruinen-grab": "stein",
  "ruinen-mauer-fragment": "stein",
  "ruinen-saeule-geborsten": "stein",
  "ruinen-kapellenwand": "stein",
  "ruinen-statue": "stein",
  "ruinen-brunnen": "stein",
  "ruinen-treppe": "stein",
  "ruinen-bogen-gestuerzt": "stein",
  "ruinen-obelisk": "stein",
  "ruinen-torbogen": "stein",
  // Holz
  "moor-baum-totholz": "holz",
  "moor-laternenpfahl": "holz",
  // Pilz
  moor_mushroom: "pilz",
  "moor-leuchtpilz": "pilz",
};

/** Typ zu TypeId/Rezeptname (rein; null = kein Ziel-Typ, Verhalten unverändert). */
export function propZielTyp(key: string): PropZielTyp | null {
  return PROP_ZIEL_TYP[key] ?? null;
}

/**
 * Material-Grundfarbe je Typ: bei GLB mit Textur (map) ist die Farbe der
 * Multiplikator auf die dunkle Albedo (heller Zielton direkt), ohne Textur
 * ist sie die Albedo selbst → nightTintedColor (Nacht-Grundtönung bleibt).
 * Ohne Ziel-Typ: unverändertes Verhalten (Nacht-Tint bzw. 0xb0b0b0-Fallback).
 */
export function zielMaterialColor(typ: PropZielTyp | null, hasMap: boolean): number {
  if (!typ) return hasMap ? PROP_NIGHT_TINT : nightTintedColor(0xb0b0b0).getHex();
  const base =
    typ === "stein" ? PROP_ZIEL_STEIN : typ === "holz" ? PROP_ZIEL_HOLZ : PROP_ZIEL_PILZ_HUT;
  return hasMap ? base : nightTintedColor(base).getHex();
}

/** Emissive-Farbe je Typ (nur Leuchtpilze leuchten — Dom Punkt 4). */
export function zielEmissive(typ: PropZielTyp | null): number {
  return typ === "pilz" ? PROP_PILZ_EMISSIVE : 0x000000;
}

/** Emissive-Intensität (nur sinnvoll mit zielEmissive > 0). */
export function zielEmissiveIntensity(typ: PropZielTyp | null): number {
  return typ === "pilz" ? PROP_PILZ_EMISSIVE_INTENSITY : 1;
}

function mushroom(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.05, 0.07, 0.22, 5, 1);
  stem.translate(0, 0.11, 0);
  const cap = new THREE.SphereGeometry(0.16, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(1, 0.6, 1);
  cap.translate(0, 0.22, 0);
  return mergeGeoms([stem, cap]);
}

function bush(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.42, 0);
  g.scale(1.1, 0.7, 1.0);
  g.translate(0, 0.3, 0);
  return g;
}

function wallSlab(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1.6, 0.9, 0.4);
  g.translate(0, 0.45, 0);
  return g;
}

// Fallback-Silhouetten für die 6 neuen Ruinen-TypeIds (Lane
// m11-render3d-ruinen-bind K2) — einfache Primitive in Palettenfarben,
// Höhe = heightM des Rezepts; die echten Schmiede-GLBs werden gebunden
// geladen, das hier ist nur der Ladefehler-Pfad (v1-Lektion).
function fallbackColumn(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.35, 0.45, 3.4, 6, 1);
  g.translate(0, 1.7, 0);
  return g;
}

function fallbackChapelWall(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(3.2, 3.6, 0.4);
  g.translate(0, 1.8, 0);
  return g;
}

function fallbackStatue(): THREE.BufferGeometry {
  const robe = new THREE.BoxGeometry(0.6, 2.0, 0.5);
  robe.translate(0, 1.0, 0);
  const head = new THREE.SphereGeometry(0.22, 6, 4);
  head.translate(0, 2.3, 0);
  return mergeGeoms([robe, head]);
}

function fallbackWell(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.9, 1.0, 1.4, 8, 1);
  g.translate(0, 0.7, 0);
  return g;
}

function fallbackStairs(): THREE.BufferGeometry {
  const steps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.BoxGeometry(1.6, 0.32, 0.5);
    s.translate(0, 0.16 + i * 0.32, -i * 0.5);
    steps.push(s);
  }
  return mergeGeoms(steps);
}

function fallbackFallenArch(): THREE.BufferGeometry {
  const beam = new THREE.BoxGeometry(2.2, 0.5, 0.6);
  beam.translate(0, 0.35, 0);
  const stubL = new THREE.BoxGeometry(0.5, 0.7, 0.5);
  stubL.translate(-0.9, 0.35, 0);
  const stubR = new THREE.BoxGeometry(0.5, 0.7, 0.5);
  stubR.translate(0.9, 0.35, 0);
  return mergeGeoms([beam, stubL, stubR]);
}

function fence(): THREE.BufferGeometry {
  // Lesbar als Zaun (Lane m11-render3d-zaun-fallback, K1-Befund „Torrahmen“):
  // 3 Pfosten (±0.85/0, wie Worldgen-Rezept 1,8 m Breite) + 2 Querlatten in
  // mittlerer Höhe, Pfostenköpfe sichtbar über der oberen Latte. Außenpfosten
  // leicht schief (Rezept „schief“, Ruinen-Charakter). 84 Tris ≤ 1500.
  const post = () => new THREE.CylinderGeometry(0.04, 0.055, 1.0, 5, 1);
  const postL = post();
  postL.translate(-0.85, 0.5, 0);
  postL.rotateZ(0.05);
  const postM = post();
  postM.translate(0, 0.5, 0);
  const postR = post();
  postR.translate(0.85, 0.5, 0);
  postR.rotateZ(-0.05);
  const railHi = new THREE.BoxGeometry(1.8, 0.06, 0.05);
  railHi.translate(0, 0.82, 0);
  const railLo = new THREE.BoxGeometry(1.8, 0.06, 0.05);
  railLo.translate(0, 0.48, 0);
  return mergeGeoms([postL, postM, postR, railHi, railLo]);
}

const FALLBACK_PROPS: Record<string, FallbackProp> = {
  // Farben je Typ nach ZIELBILD (Lane m11-render3d-requisiten-farben-zielbild):
  // Stein grau-beige (PROP_ZIEL_STEIN statt blaugraues PAL[5]/PAL[6]/PAL[7]),
  // Leuchtpilz türkis + Emissive (statt moor-grün PAL[30]). Call-Sites tönen
  // über nightTintedColor weiter auf Nacht ab. moor_bush/moor-Grün und der
  // Zaun (emberOrange, Lane zaun-fallback) bleiben unverändert.
  moor_stone: { geo: boulder(), color: PROP_ZIEL_STEIN, height: 0.9 },
  moor_mushroom: { geo: mushroom(), color: PROP_ZIEL_PILZ_HUT, emissive: PROP_PILZ_EMISSIVE, height: 0.35 },
  moor_bush: { geo: bush(), color: PAL[29], height: 1.1 },
  ruin_grave: { geo: gravestone(), color: PROP_ZIEL_STEIN, height: 0.8 },
  ruin_wall: { geo: wallSlab(), color: PROP_ZIEL_STEIN, height: 1.8 },
  ruin_fence: { geo: fence(), color: PAL[17], height: 1.0 },
  // Lane m11-render3d-ruinen-bind (K2): die 6 neuen Ruinen-TypeIds brauchen
  // Fallback-Geometrie — ohne Eintrag verschwinden ihre Positionen bei
  // fehlgeschlagener GLB-Ladung (v1-Lektion „Requisiten verschwinden nie“).
  // Einfache Paletten-Silhouetten (Höhe = heightM des Rezepts, SSOT ruins-set.ts).
  ruin_column: { geo: fallbackColumn(), color: PROP_ZIEL_STEIN, height: 3.4 },
  ruin_chapel_wall: { geo: fallbackChapelWall(), color: PROP_ZIEL_STEIN, height: 3.6 },
  ruin_statue: { geo: fallbackStatue(), color: PROP_ZIEL_STEIN, height: 2.6 },
  ruin_well: { geo: fallbackWell(), color: PROP_ZIEL_STEIN, height: 1.4 },
  ruin_stairs: { geo: fallbackStairs(), color: PROP_ZIEL_STEIN, height: 1.6 },
  ruin_fallen_arch: { geo: fallbackFallenArch(), color: PROP_ZIEL_STEIN, height: 1.2 },
};

export function fallbackPropFor(typeId: string): FallbackProp | null {
  return FALLBACK_PROPS[typeId] ?? null;
}

// --- Mond-Rim-Bindung (Lane m11-render3d-mond-rim-bind, K1) -----------------

/**
 * Eine Mond-Rim-Instanz: Weltraum-Achsen-Box eines geladenen Requisits
 * (Zentrum + VOLLE Ausdehnung, Meter) — die Instanzform des Mond-Rim-Moduls
 * (`writeInstance`-Vertrag in eliteRim.ts). Nur Build-Zeit (kein Hot-Path).
 */
export interface MoonRimPropBox {
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
}

/**
 * Welt-Achsen-BBox je Instanz eines InstancedMesh (Build-Zeit, kein Hot-Path):
 * Geometrie-BBox × Instanz-Matrix (Position/Drehung/Skalierung) — die 8
 * BBox-Ecken werden durch die volle Matrix transformiert, min/max je Achse.
 * Y-Drehungen (alle Requisiten rotieren nur um Y) erscheinen so korrekt als
 * achsenausgerichtete Welt-Box (x/z-Ausdehnungen tauschen bei 90°).
 * Temporaries sind Modul-lokal — die Funktion läuft EINMAL pro Feld-Build.
 */
const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const _corner = new THREE.Vector3();

export function collectPropBoxesFromInstancedMesh(
  mesh: THREE.InstancedMesh,
  out: MoonRimPropBox[],
  onlyIndex?: number,
): number {
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  if (!bb) return 0;
  let written = 0;
  const n = onlyIndex === undefined ? mesh.count : onlyIndex + 1;
  for (let i = onlyIndex === undefined ? 0 : onlyIndex; i < n; i++) {
    mesh.getMatrixAt(i, _m4);
    _m4.decompose(_pos, _quat, _scl);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let c = 0; c < 8; c++) {
      _corner.set(
        c & 1 ? bb.max.x : bb.min.x,
        c & 2 ? bb.max.y : bb.min.y,
        c & 4 ? bb.max.z : bb.min.z,
      );
      _corner.multiply(_scl).applyQuaternion(_quat).add(_pos);
      if (_corner.x < minX) minX = _corner.x;
      if (_corner.y < minY) minY = _corner.y;
      if (_corner.z < minZ) minZ = _corner.z;
      if (_corner.x > maxX) maxX = _corner.x;
      if (_corner.y > maxY) maxY = _corner.y;
      if (_corner.z > maxZ) maxZ = _corner.z;
    }
    out.push({
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      cz: (minZ + maxZ) / 2,
      sx: maxX - minX,
      sy: maxY - minY,
      sz: maxZ - minZ,
    });
    written++;
  }
  return written;
}

/* --- Sub-Box-Proxy (K1, Korrektur nach Probe-Lauf 1) ---------------------- */

/**
 * PROBE-BEFUND 1 (Beleg ~/games/.evidence/m11-render3d-mond-rim-bind/
 * mond-rim-bind-after.png): EINE Achsen-BBox je Requisit produziert bei
 * dünnen/ruunden Requisiten (Zaun, Laternenpfahl, Baumkrone) leuchtende
 * blaue AABB-FLÄCHEN statt Silhouetten-Kanten — der Slab liegt auf
 * Zentrumstiefe, die dünne Geometrie verdeckt ihn nicht, der Rest der
 * AABB-Fläche bleibt sichtbar (mondseitigerAnteil −0,266 statt ≥ 0,30).
 * Der Modul-Box-Proxy ist je Instanz richtig, aber die INSTANZFORM braucht
 * die echte Silhouette.
 *
 * Lösung: Proxy aus BELEGTEN SUB-BOXEN — die Geometrie wird (lokal) voxelisiert
 * (Ziel-Zellkante ~0,35 m Welt, max. 8 Zellen je Achse), belegte Zellen werden
 * gierig entlang x → y → z zu maximalen Boxen konsolidiert (feste Reihenfolge,
 * deterministisch) und je Instanz-Matrix in den Welt-Raum transformiert. Die
 * Vereinigung der Sub-Box-Slabs umarmt die Silhouette (Krone → Ring von Boxen,
 * Zaun → dünne Balken, Findling → EINE Box). Rein + build-time (kein Hot-Path).
 */

/** Ziel-Zellkante in Welt-Metern (Kompromiss: Band-Detail vs. Instanz-Zahl). */
export const MOON_RIM_PROXY_CELL_M = 0.35;
/** Max. Zellen je Achse (Instanz-Budget: konsolidiert ohnehin). */
export const MOON_RIM_PROXY_MAX_CELLS = 8;
/** Max. konsolidierte Boxen je Requisit-Instanz (Rest: nach Volumen abwerfen). */
export const MOON_RIM_PROXY_MAX_BOXES = 24;
/**
 * Feste Welt-Bande je Seite (m), die fillMoonRimFromGroup beim Schreiben auf
 * die Sub-Box-Ausdehnung schlägt: der Modul-Gain (1.06) ist RELATIV zur Box —
 * bei 0,35-m-Zellen wäre der Saum ~5 mm (sub-pixel, unsichtbar). Die feste
 * Bande hält das Rim in Spiel-Nähe bei ~4–8 Screen-px (0.04 m ≈ 5 px @ 14 m,
 * FOV 25°, 720 p); der Gain wirkt zusätzlich (K2-Hebel bleibt).
 */
export const MOON_RIM_PROXY_BAND_M = 0.04;

interface LocalBox {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  marks: number;
}

/**
 * Rein: Geometrie voxelisieren + belegte Zellen zu maximalen Boxen konsolidieren
 * (Lokalraum). 3 Gier-Pässe (x-Läufe → y-Stacks → z-Säulen) mit fester
 * Reihenfolge — gleiche Geometrie, gleiche Boxen. Zellbelegung über Dreiecks-
 * AABBs (Überschätzung pro Zelle ≤ Zellkante — für den Band-Rand unsichtbar).
 */
export function moonRimProxyLocalBoxes(geo: THREE.BufferGeometry): LocalBox[] {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) return [];
  const sxW = bb.max.x - bb.min.x, syW = bb.max.y - bb.min.y, szW = bb.max.z - bb.min.z;
  const nx = Math.max(1, Math.min(MOON_RIM_PROXY_MAX_CELLS, Math.round(sxW / MOON_RIM_PROXY_CELL_M)));
  const ny = Math.max(1, Math.min(MOON_RIM_PROXY_MAX_CELLS, Math.round(syW / MOON_RIM_PROXY_CELL_M)));
  const nz = Math.max(1, Math.min(MOON_RIM_PROXY_MAX_CELLS, Math.round(szW / MOON_RIM_PROXY_CELL_M)));
  const dx = sxW / nx || 1e-6, dy = syW / ny || 1e-6, dz = szW / nz || 1e-6;
  const marks = new Map<number, number>(); // (z*ny + y)*nx + x → Sample-Treffer
  const pos = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
  if (!pos) return [];
  const idx = geo.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  // OBERFLÄCHEN-Markierung (Probe-Befund 3): Dreiecks-AABBs markieren bei
  // großen Low-Poly-Dreiecken ganze Zellbalken inkl. Interior → konsolidierte
  // Riesen-Boxen (blaue Flächen). Stattdessen werden die Dreiecke baryzentrisch
  // GESAMPTE (Raster über das Dreieck, Schrittweite ≈ Zellkante) — markiert
  // wird nur, wo wirklich Geometrie ist: Zellen an der Oberfläche.
  const mark = (x: number, y: number, z: number) => {
    const cx = Math.max(0, Math.min(nx - 1, Math.floor((x - bb.min.x) / dx)));
    const cy = Math.max(0, Math.min(ny - 1, Math.floor((y - bb.min.y) / dy)));
    const cz = Math.max(0, Math.min(nz - 1, Math.floor((z - bb.min.z) / dz)));
    const k = (cz * ny + cy) * nx + cx;
    marks.set(k, (marks.get(k) ?? 0) + 1);
  };
  const ax = new Array<number>(3), ay = new Array<number>(3), az = new Array<number>(3);
  for (let t = 0; t < triCount; t++) {
    for (let v = 0; v < 3; v++) {
      const vi = idx ? idx.getX(t * 3 + v) : t * 3 + v;
      ax[v] = pos.getX(vi); ay[v] = pos.getY(vi); az[v] = pos.getZ(vi);
    }
    const e01 = Math.hypot(ax[1] - ax[0], ay[1] - ay[0], az[1] - az[0]);
    const e02 = Math.hypot(ax[2] - ax[0], ay[2] - ay[0], az[2] - az[0]);
    const cellLocal = Math.min(dx, dy, dz);
    // Schrittweite ≈ Zellkante → mindestens 2 Samples je Kante, max 6 (Budget).
    const n01 = Math.max(2, Math.min(6, Math.ceil(e01 / cellLocal) + 1));
    const n02 = Math.max(2, Math.min(6, Math.ceil(e02 / cellLocal) + 1));
    for (let i = 0; i <= n01; i++) {
      for (let j = 0; j <= n02; j++) {
        if (i / n01 + j / n02 > 1) continue;
        const u = i / n01, v = j / n02, w = 1 - u - v;
        mark(ax[0] * w + ax[1] * u + ax[2] * v, ay[0] * w + ay[1] * u + ay[2] * v, az[0] * w + az[1] * u + az[2] * v);
      }
    }
  }
  if (marks.size === 0) return [];
  // 1) x-Läufe je (y,z)
  const runs: LocalBox[] = [];
  const occupied = (x: number, y: number, z: number) => marks.has((z * ny + y) * nx + x);
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) {
      let x = 0;
      while (x < nx) {
        if (!occupied(x, y, z)) { x++; continue; }
        let x1 = x;
        while (x1 + 1 < nx && occupied(x1 + 1, y, z)) x1++;
        runs.push({
          x0: bb.min.x + x * dx, x1: bb.min.x + (x1 + 1) * dx,
          y0: bb.min.y + y * dy, y1: bb.min.y + (y + 1) * dy,
          z0: bb.min.z + z * dz, z1: bb.min.z + (z + 1) * dz,
          marks: 0,
        });
        for (let xi = x; xi <= x1; xi++) runs[runs.length - 1].marks += marks.get((z * ny + y) * nx + xi)!;
        x = x1 + 1;
      }
    }
  // 2) y-Stacks: gleiche (x0,x1,z0,z1), y direkt anschließend
  const key3 = (b: LocalBox) => `${b.x0}|${b.x1}|${b.z0}|${b.z1}`;
  const yMerged: LocalBox[] = [];
  const byKey = new Map<string, LocalBox[]>();
  for (const b of runs) {
    const list = byKey.get(key3(b));
    if (list) list.push(b); else byKey.set(key3(b), [b]);
  }
  for (const [, list] of byKey) {
    list.sort((a, b) => a.y0 - b.y0);
    let cur: LocalBox | null = null;
    for (const b of list) {
      if (cur && Math.abs(cur.y1 - b.y0) < 1e-9) {
        cur.y1 = b.y1;
        cur.marks += b.marks;
      } else {
        cur = { ...b };
        yMerged.push(cur);
      }
    }
  }
  // 3) z-Säulen: gleiche (x0,x1,y0,y1), z direkt anschließend
  const key4 = (b: LocalBox) => `${b.x0}|${b.x1}|${b.y0}|${b.y1}`;
  const zMerged: LocalBox[] = [];
  const byKey4 = new Map<string, LocalBox[]>();
  for (const b of yMerged) {
    const list = byKey4.get(key4(b));
    if (list) list.push(b); else byKey4.set(key4(b), [b]);
  }
  for (const [, list] of byKey4) {
    list.sort((a, b) => a.z0 - b.z0);
    let cur: LocalBox | null = null;
    for (const b of list) {
      if (cur && Math.abs(cur.z1 - b.z0) < 1e-9) {
        cur.z1 = b.z1;
        cur.marks += b.marks;
      } else {
        cur = { ...b };
        zMerged.push(cur);
      }
    }
  }
  // Cap: größte Boxen zuerst (Volumen, dann feste Lage) — deterministisch.
  zMerged.sort((a, b) =>
    (b.x1 - b.x0) * (b.y1 - b.y0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.y1 - a.y0) * (a.z1 - a.z0) ||
    a.x0 - b.x0 || a.y0 - b.y0 || a.z0 - b.z0);
  return zMerged.length > MOON_RIM_PROXY_MAX_BOXES ? zMerged.slice(0, MOON_RIM_PROXY_MAX_BOXES) : zMerged;
}

/**
 * Sub-Box-Proxy je Instanz eines InstancedMesh (Build-Zeit): Voxel-Boxen der
 * Geometrie × Instanz-Matrix → Welt-Achsen-Boxen (8 Ecken je Box durch die
 * volle Matrix). Wird von fillMoonRimFromGroup über den Inline-Pfad genutzt;
 * die Funktion bleibt als reine Test-/Diagnose-Sicht auf EINE Instanz.
 */
export function collectPropProxyBoxesFromInstancedMesh(
  mesh: THREE.InstancedMesh,
  out: MoonRimPropBox[],
  onlyIndex?: number,
): number {
  const local = moonRimProxyLocalBoxes(mesh.geometry);
  if (local.length === 0) return 0;
  let written = 0;
  const n = onlyIndex === undefined ? mesh.count : onlyIndex + 1;
  for (let i = onlyIndex === undefined ? 0 : onlyIndex; i < n; i++) {
    mesh.getMatrixAt(i, _m4);
    _m4.decompose(_pos, _quat, _scl);
    for (const b of local) {
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let c = 0; c < 8; c++) {
        _corner.set(c & 1 ? b.x1 : b.x0, c & 2 ? b.y1 : b.y0, c & 4 ? b.z1 : b.z0);
        _corner.multiply(_scl).applyQuaternion(_quat).add(_pos);
        if (_corner.x < minX) minX = _corner.x;
        if (_corner.y < minY) minY = _corner.y;
        if (_corner.z < minZ) minZ = _corner.z;
        if (_corner.x > maxX) maxX = _corner.x;
        if (_corner.y > maxY) maxY = _corner.y;
        if (_corner.z > maxZ) maxZ = _corner.z;
      }
      out.push({
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
        cz: (minZ + maxZ) / 2,
        sx: maxX - minX,
        sy: maxY - minY,
        sz: maxZ - minZ,
      });
      written++;
    }
  }
  return written;
}

/**
 * Befüllt ein MoonRimLayer aus ALLEN InstancedMeshes einer Gruppe (props.ts-
 * Fallbacks UND propsGltf.ts-GLBs/Extras — dieselbe Sub-Box-Regel).
 *
 * Instanzform (K1, Korrektur nach Probe-Lauf 1 — s. Sub-Box-Proxy oben): je
 * Requisit-Instanz mehrere konsolidierte Sub-Boxen der ECHTEN Geometrie statt
 * einer AABB (die produzierte blaue Flächen an dünnen/ruunden Requisiten).
 *
 * > capacity (dokumentiertes Verhalten, K1): die dem Anker (`anchorX/anchorZ`
 * = Spieler-/Feld-Anker) NÄCHSTGELEGENEN REQUISITEN zuerst (Distanz² der
 * Instanz-Position, Gleichstand über Index), deren Sub-Boxen lückenlos; ab
 * Kapazität received der Rest kein Rim — die Distanz-Gewichtung
 * (`distanceFade`) würde ihm in Spiel-Distanzen ohnehin das Gewicht nehmen.
 * Sortierung + Schreiben sind Build-Zeit (kein Hot-Path); das Frame-Update
 * bleibt `rim.update(camera)`.
 *
 * Rückgabe: { total, bound, props } — total = Sub-Boxen aller Requisiten,
 * bound = gebundene (≤ rim.capacity), props = Requisiten-Instanzen. In der
 * Lane-Doku/Metrik.
 */
export function fillMoonRimFromGroup(
  rim: import("./eliteRim").MoonRimLayer,
  group: THREE.Object3D,
  anchorX: number,
  anchorZ: number,
): { total: number; bound: number; props: number } {
  const items: (MoonRimPropBox & { d2: number; prop: number })[] = [];
  let prop = 0;
  group.traverse((o) => {
    if (!(o as THREE.InstancedMesh).isInstancedMesh) return;
    const mesh = o as THREE.InstancedMesh;
    const local = moonRimProxyLocalBoxes(mesh.geometry);
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++, prop++) {
      mesh.getMatrixAt(i, _m4);
      _m4.decompose(_pos, _quat, _scl);
      const d2 = (_pos.x - anchorX) ** 2 + (_pos.z - anchorZ) ** 2;
      // Degenerierte Geometrie (keine/belegte Zellen): einzelne AABB (v1-Verhalten).
      const boxes: MoonRimPropBox[] = [];
      if (local.length === 0) collectPropBoxesFromInstancedMesh(mesh, boxes, i);
      else {
        for (const b of local) {
          let minX = Infinity, minY = Infinity, minZ = Infinity;
          let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
          for (let c = 0; c < 8; c++) {
            _corner.set(c & 1 ? b.x1 : b.x0, c & 2 ? b.y1 : b.y0, c & 4 ? b.z1 : b.z0);
            _corner.multiply(_scl).applyQuaternion(_quat).add(_pos);
            if (_corner.x < minX) minX = _corner.x;
            if (_corner.y < minY) minY = _corner.y;
            if (_corner.z < minZ) minZ = _corner.z;
            if (_corner.x > maxX) maxX = _corner.x;
            if (_corner.y > maxY) maxY = _corner.y;
            if (_corner.z > maxZ) maxZ = _corner.z;
          }
          boxes.push({
            cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, cz: (minZ + maxZ) / 2,
            sx: maxX - minX, sy: maxY - minY, sz: maxZ - minZ,
          });
        }
      }
      for (const b of boxes) {
        items.push({ ...b, d2, prop });
      }
    }
  });
  const propD2 = new Map<number, number>();
  for (const it of items) {
    const cur = propD2.get(it.prop);
    if (cur === undefined || it.d2 < cur) propD2.set(it.prop, it.d2);
  }
  const order = [...propD2.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const rank = new Map<number, number>();
  order.forEach(([p], r) => rank.set(p, r));
  // Requisiten anker-nah zuerst, deren Sub-Boxen lückenlos (deterministisch:
  // Anker-Distanz² des Requisits, dann Requisit-Index, dann Box-Lage).
  items.sort((a, b) =>
    rank.get(a.prop)! - rank.get(b.prop)! ||
    a.prop - b.prop || a.cx - b.cx || a.cy - b.cy || a.cz - b.cz);
  const bound = Math.min(items.length, rim.capacity);
  for (let i = 0; i < bound; i++) {
    const b = items[i];
    // Feste Welt-Bande je Seite (s. MOON_RIM_PROXY_BAND_M): Ausdehnung + 2·band.
    rim.writeInstance(
      i,
      b.cx, b.cy, b.cz,
      b.sx + 2 * MOON_RIM_PROXY_BAND_M,
      b.sy + 2 * MOON_RIM_PROXY_BAND_M,
      b.sz + 2 * MOON_RIM_PROXY_BAND_M,
    );
  }
  rim.instanceCount = bound;
  return { total: items.length, bound, props: propD2.size };
}

export class PropField {
  readonly group = new THREE.Group();

  constructor() {
    const rng = mulberry32(PROP_SEED);
    const gradient = toonGradientMap();
    const types: PropType[] = [
      { geo: deadTree(), color: PAL[14], height: 2.6 },
      { geo: boulder(), color: PAL[5], height: 0.75 },
      { geo: stump(), color: PAL[15], height: 0 },
      { geo: gravestone(), color: PAL[6], height: 0.7 },
      { geo: lanternPost(), color: PAL[4], height: 2.2, emissive: PAL[13] },
    ];

    for (const t of types) {
      const mat = new THREE.MeshToonMaterial({
        color: t.color,
        gradientMap: gradient,
        emissive: t.emissive ?? 0x000000,
      });
      const mesh = new THREE.InstancedMesh(t.geo, mat, COUNT_PER_TYPE);
      mesh.castShadow = t.height > 0.7; // nur hohe Requisiten werfen Schatten
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // v1-Lektion: Requisiten verschwinden nie

      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < COUNT_PER_TYPE; i++) {
        const a = rng() * Math.PI * 2;
        const r = RING_MIN + rng() * (RING_MAX - RING_MIN);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        pos.set(x, terrainHeight(x, z), z);
        q.setFromAxisAngle(up, rng() * Math.PI * 2);
        const s = 0.8 + rng() * 0.5;
        scl.set(s, s, s);
        m.compose(pos, q, scl);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
    }
  }
}

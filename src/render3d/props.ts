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
import { MOON_RIM_GAIN } from "./eliteRim";
import { terrainHeight } from "./terrain";
import { mulberry32 } from "./mockSim";
import { toonGradientMap } from "./materials";
import { FX_LIGHT_V2 } from "./fxLights";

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
/**
 * Leuchtfarbe der Pilzkappen — SSOT seit Lane m11-render3d-fx-licht-ssot:
 * `FX_LIGHT_V2.pilzEmissive` (src/render3d/fxLights.ts). Dort ist die
 * Licht-Ausnahme der Palette-Regel dokumentiert hergeleitet (Basiston
 * PAL[C.mist] + benannte Hue/Sat/Level-Konstanten → Türkis der wispTint-AN-
 * Familie, Hue 165–200°, Vorgänger: textures.ts „Licht-Ausnahme"). Der Wert
 * ist unverändert die FLACHE Farbe im sRGB-Raum: der Emissive-Term wird NICHT
 * mit einem warmen Glow-Sprite-RGB multipliziert (Produkt-Falle der
 * tuerkis-Lane, „Umsetzung" Punkt 3). Der Name bleibt für Pins/Verbraucher,
 * hier steht KEIN zweiter Farbwert mehr.
 */
export const PROP_PILZ_EMISSIVE = FX_LIGHT_V2.pilzEmissive;
/**
 * 0,9 statt 0,5 — tuerkis-korridor K1 (Flächen-Hebel Richtung ZIELBILD:
 * „große weiche türkis Fläche" aus dem Leuchtpilz-Glow, ZIELBILD misst
 * 8,39 % türkis). Bleibt bewusst UNTER dem verworfenen 1,2 (Korrektur 2,
 * art-director FAIL „Kleckseffekt"): die 3-stufige Toon-Plastizität bleibt
 * sichtbar. Baseline ground 4,04 % (Probe --label before, RPL-S).
 */
export const PROP_PILZ_EMISSIVE_INTENSITY = 0.9;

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
  // Kleindeko-Extras (Grafik-Todo 1.16, AD-Folgebedarf kleindeko-bind K4 Hinweis 1):
  // Rezeptname als Key (propsGltf Extras-Pfad propZielTyp(extra.name)) — vorher
  // typ=null → kühler NIGHT-TINT; jetzt warmer Holz-Multiplikator (PROP_ZIEL_HOLZ),
  // damit sich die GLB-Teile von den hellkeitsähnlichen Twig-Decals trennen.
  // Lane m11-render3d-props-holz-tint; Bestands-Einträge bitgleich.
  "moor-totholzast": "holz",
  "moor-wurzel": "holz",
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
 * Feste Welt-Bande je Seite (m), die fillMoonRimFromGroup beim Schreiben
 * verwendet (K7/#21217): die Slab-Expansion ist jetzt EXPLIZIT in Metern —
 * die geschriebene Ausdehnung `moonRimBindSlabSizeM` NEUTRALISIERT den
 * proportionalen Modul-Gain (1.06), damit die sichtbare Kantenbreite
 * größen- und distanzunabhängig bei der ZIELBILD-Kennzahl liegt: 2–4 px
 * harte Kante + Falloff ≤ 4 px @1x ≈ 0.03–0.05 m @ 14 m (FOV 25°, 720 p;
 * 0.035 m ≈ 4 px @ 14 m, 4,6 px @ 12 m). Der frühere K1-Stand (Bande 0.04 m
 * + Gain-Anteil) ergab an großen Requisiten ~15 px — Probe-Lauf 4
 * (bandWidthMaxPx 29.26 gegen Tor ≤ 8) belegte die Überbreite.
 */
export const MOON_RIM_BIND_BAND_M = 0.035;

/**
 * Wirksame Schreib-Ausdehnung einer Slab-Box (K7): `(size + 2·BAND_M) /
 * MOON_RIM_GAIN` — nach der Shader-Skalierung mit dem Modul-Gain bleibt
 * EXAKT `size + 2·BAND_M` zeichnerisch wirksam (Bande je Seite = BAND_M).
 */
export function moonRimBindSlabSizeM(sizeM: number): number {
  return (sizeM + 2 * MOON_RIM_BIND_BAND_M) / MOON_RIM_GAIN;
}

/**
 * Y-Slab-Dekomposition je Requisit-GEOMETRIE (K7/#21217, art-director-
 * Vorschlag „silhouettennaher Proxy"): die Geometrie-BBox wird in diese
 * Anzahl horizontaler Schichten geteilt; je Schicht wird die reale XZ-
 * Ausdehnung der DREIECKE in der Schicht genommen (ein Durchlauf, kein
 * Konsolidierungs-Loop — der Regel-4-Stopp für Sub-Box-Konsolidierung bleibt
 * unberührt). Dünne/ruunde Requisiten (Zaun, Pfahl, Krone) bekommen so Teil-
 * Boxen, die knapp an der Silhouette liegen, statt einer AABB-Fläche.
 * Kompromiss (dokumentiert): innerhalb einer Schicht bleibt es eine Box —
 * Rest-Flächen an sehr runden Silhouetten werden über den Kanten-Falloff
 * (`MOON_RIM_EDGE_BAND_M`, Modul K7) auf ~0 gedrückt.
 */
export const MOON_RIM_BIND_SLABS_Y = 4;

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

/**
 * Y-Slab-Boxen je Instanz eines InstancedMesh (Build-Zeit, K7/#21217 —
 * silhouettennaher Proxy): die Geometrie wird in `MOON_RIM_BIND_SLABS_Y`
 * horizontale Schichten geteilt; je Schicht entsteht die Achsen-Box der
 * DREIECKE, die die Schicht berühren (lokale XZ-Bounds je Schicht, EINMAL pro
 * GEOMETRIE berechnet und gecacht — alle Instanzen eines Meshes teilen die
 * Geometrie), transformiert mit der vollen Instanz-Matrix (Y-Drehung korrekt,
 * 8 Ecken wie in `collectPropBoxesFromInstancedMesh`). Schichten ohne
 * Geometrie-Inhalt (Lücken, z. B. zwischen Zaunlatte und Krone) erzeugen
 * KEINE Box. Deterministisch: feste Schicht-Grenzen, feste Dreiecks-Reihen-
 * folge. KEIN Konsolidierungs-Loop (Regel-4-Stopp unberührt — das ist eine
 * einmalige, feste Dekomposition, keine Suche nach Box-Zerlegung).
 */
interface GeoYSlab {
  y0: number; y1: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
}

const _geoSlabCache = new WeakMap<THREE.BufferGeometry, GeoYSlab[] | null>();

function geometryYSlabs(geo: THREE.BufferGeometry, slabsY: number): GeoYSlab[] | null {
  const cached = _geoSlabCache.get(geo);
  if (cached !== undefined) return cached;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) {
    _geoSlabCache.set(geo, null);
    return null;
  }
  let out: GeoYSlab[] | null = null;
  const h = bb.max.y - bb.min.y;
  if (h < 1e-6) {
    // Degenerate (planar in Y): EINE Schicht = volle BBox.
    out = [{ y0: bb.min.y, y1: bb.max.y, minX: bb.min.x, maxX: bb.max.x, minZ: bb.min.z, maxZ: bb.max.z }];
  } else {
    const acc: GeoYSlab[] = [];
    for (let s = 0; s < slabsY; s++) {
      acc.push({
        y0: bb.min.y + (h * s) / slabsY,
        y1: bb.min.y + (h * (s + 1)) / slabsY,
        minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity,
      });
    }
    const pos = geo.getAttribute("position");
    const idxA = geo.getIndex();
    const tris = (idxA ? idxA.count : pos.count) / 3;
    for (let t = 0; t < tris; t++) {
      const a = idxA ? idxA.getX(t * 3) : t * 3;
      const b = idxA ? idxA.getX(t * 3 + 1) : t * 3 + 1;
      const c = idxA ? idxA.getX(t * 3 + 2) : t * 3 + 2;
      const lo = Math.min(pos.getY(a), pos.getY(b), pos.getY(c));
      const hi = Math.max(pos.getY(a), pos.getY(b), pos.getY(c));
      // Schicht-Indizes, die das Dreieck berührt (geklemmt).
      let s0 = Math.floor(((lo - bb.min.y) / h) * slabsY);
      let s1 = Math.floor(((hi - bb.min.y) / h) * slabsY);
      if (s0 < 0) s0 = 0;
      if (s1 >= slabsY) s1 = slabsY - 1;
      const minX = Math.min(pos.getX(a), pos.getX(b), pos.getX(c));
      const maxX = Math.max(pos.getX(a), pos.getX(b), pos.getX(c));
      const minZ = Math.min(pos.getZ(a), pos.getZ(b), pos.getZ(c));
      const maxZ = Math.max(pos.getZ(a), pos.getZ(b), pos.getZ(c));
      for (let s = s0; s <= s1; s++) {
        const sl = acc[s];
        if (minX < sl.minX) sl.minX = minX;
        if (maxX > sl.maxX) sl.maxX = maxX;
        if (minZ < sl.minZ) sl.minZ = minZ;
        if (maxZ > sl.maxZ) sl.maxZ = maxZ;
      }
    }
    out = acc.filter((sl) => sl.minX !== Infinity);
  }
  _geoSlabCache.set(geo, out);
  return out;
}

/**
 * Y-Slab-Welt-Boxen je Instanz eines InstancedMesh (K7-Vertrag): schreibt für
 * JEDE Instanz und JEDE nicht-leere Geometrie-Schicht eine Welt-Achsen-Box in
 * `out`. Rückgabe: Anzahl geschriebener Boxen. `onlyInstance` begrenzt auf
 * eine Instanz (Befüllungs-Schleife in `fillMoonRimFromGroup`).
 */
export function collectPropSlabsFromInstancedMesh(
  mesh: THREE.InstancedMesh,
  out: MoonRimPropBox[],
  slabsY: number = MOON_RIM_BIND_SLABS_Y,
  onlyInstance?: number,
): number {
  const slabs = geometryYSlabs(mesh.geometry, slabsY);
  if (!slabs || slabs.length === 0) return 0;
  const first = onlyInstance === undefined ? 0 : onlyInstance;
  const n = onlyInstance === undefined ? mesh.count : onlyInstance + 1;
  let written = 0;
  for (let i = first; i < n; i++) {
    mesh.getMatrixAt(i, _m4);
    for (const sl of slabs) {
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let c = 0; c < 8; c++) {
        _corner.set(
          c & 1 ? sl.maxX : sl.minX,
          c & 2 ? sl.y1 : sl.y0,
          c & 4 ? sl.maxZ : sl.minZ,
        );
        _corner.applyMatrix4(_m4);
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
 * Fallbacks UND propsGltf.ts-GLBs/Extras).
 *
 * Instanzform (K7-Vertrag, Folge von #21217): SILHOUETTENNAHE Y-Slab-Boxen je
 * Requisit-Instanz (`collectPropSlabsFromInstancedMesh` — je Geometrie-
 * Schicht die reale Dreiecks-Ausdehnung), Schreibweise um die feste Welt-
 * Bande MOON_RIM_BIND_BAND_M erweitert — der Modul-Gain (1.06) ist relativ
 * zur Box, bei kleinen Requisiten wäre der Saum sonst sub-pixel. Der frühere
 * K1-AABB-Vertrag (eine Voll-Box je Requisit) erzeugte an dünnen/ruunden
 * Requisiten sichtbare AABB-FLÄCHEN (art-director Note 2, Belege Probe-Läufe
 * 1–3 in ~/games/.evidence/m11-render3d-mond-rim-bind/); der Rest-Flächen-
 * Anteil innerhalb der Slabs wird über den Kanten-Falloff des Moduls
 * (`MOON_RIM_EDGE_BAND_M`, K7) auf ~0 gedrückt.
 *
 * > capacity (dokumentiertes Verhalten, K1/K7): die dem Anker (`anchorX/
 * anchorZ` = Spieler-/Feld-Anker) NÄCHSTGELEGENEN REQUISITEN zuerst (Distanz²
 * der Instanz-Position, Gleichstand über Index) — ab Kapazität bekommt der
 * Rest kein Rim (die Distanz-Gewichtung `distanceFade` würde ihm in Spiel-
 * Distanzen ohnehin das Gewicht nehmen); ein Requisit, dessen Slabs die
 * Kapazität überschreiten, wird TEILWEISE gebunden (anker-nah hat Vorrang).
 * Sortierung + Schreiben sind Build-Zeit (kein Hot-Path); das Frame-Update
 * bleibt `rim.update(camera)`.
 *
 * Rückgabe: { total, bound, props } — total = gefundene Slab-Boxen, bound =
 * geschriebene (≤ rim.capacity), props = Requisiten-Instanzen.
 */
export function fillMoonRimFromGroup(
  rim: import("./eliteRim").MoonRimLayer,
  group: THREE.Object3D,
  anchorX: number,
  anchorZ: number,
): { total: number; bound: number; props: number } {
  const boxes: MoonRimPropBox[] = [];
  const spans: { start: number; end: number; d2: number; idx: number }[] = [];
  let idx = 0;
  group.traverse((o) => {
    if (!(o as THREE.InstancedMesh).isInstancedMesh) return; // Rim-Mesh ist plain Mesh → nie Selbstbindung
    const mesh = o as THREE.InstancedMesh;
    for (let i = 0; i < mesh.count; i++, idx++) {
      const start = boxes.length;
      collectPropSlabsFromInstancedMesh(mesh, boxes, MOON_RIM_BIND_SLABS_Y, i);
      const end = boxes.length;
      // Anker-Distanz je REQUISIT (Instanz-Position aus der Matrix, Spalten 12/13/14).
      mesh.getMatrixAt(i, _m4);
      spans.push({
        start, end,
        d2: (_m4.elements[12] - anchorX) ** 2 + (_m4.elements[14] - anchorZ) ** 2,
        idx,
      });
    }
  });
  // Anker-nah zuerst (deterministisch: Distanz², dann Requisit-Index).
  spans.sort((a, b) => (a.d2 !== b.d2 ? a.d2 - b.d2 : a.idx - b.idx));
  let bound = 0;
  const cap = rim.capacity;
  for (const p of spans) {
    for (let k = p.start; k < p.end && bound < cap; k++) {
      const b = boxes[k];
      // K7: Bande + Gain-Anteil, gekappt auf BAND_MAX_M je Seite
      // (moonRimBindSlabSizeM — Kennzahl 2–4 px + Falloff ≤ 4 px).
      rim.writeInstance(
        bound,
        b.cx, b.cy, b.cz,
        moonRimBindSlabSizeM(b.sx),
        moonRimBindSlabSizeM(b.sy),
        moonRimBindSlabSizeM(b.sz),
      );
      bound++;
    }
  }
  rim.instanceCount = bound;
  return { total: boxes.length, bound, props: spans.length };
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

// --- Distanz-Cull mit Hysterese (Lane m11-render3d-props-distanz-cull, K2) ---

/**
 * Quelle (Lane m11-v2-endurance-guard, K4 Befund B + Fix-Empfehlung 1): die
 * Props/GLB-Kulisse (props.group) trägt 58 % der Draw-Calls und 80 % der
 * Dreiecke (33/57 Calls, 290k/364k Tris) — Hebel „Distanz-Cull/fade für
 * ferne Prop-Instanzen". Vorher-Messung dieser Lane (Probe --tag vorher,
 * Belege ~/games/.evidence/m11-render3d-props-distanz-cull/):
 * props.group = 418 Instanzen / 338 978 Tris; im Spiel-Fenster (Kamera game)
 * liegen 73 734 Tris (22 %) im fern-Band ≥ 60 m.
 *
 * Schwellwerte (EINMALIG gewählt, Analyse-Regel 3 — keine Hand-Loop):
 *  - FAR 90 m (Lane m11-render3d-props-cull-fernband K2b, zuvor 60): das
 *    60–90-m-Fernband der Spiel-Kamera wird GEÖFFNET — Folgebedarf der
 *    fernband-Lane (requests.md 30.11T14:5xZ): der 60-m-Cull leerte die
 *    GLB-Kulisse hinter 60 m (Game-Frame 62/115 culled). Sichtbarer Grund
 *    der Spiel-Kamera endet ~45 m; bis 90 m liegt das Band in der Nebelzone
 *    (Kulisse, kein Gameplay-Raum). Zuwachs wird durch den Fern-Tris-Deckel
 *    begrenzt (unten), Nahband 25–60 m unverändert.
 *  - Hysterese 6 m: Wiedereinblenden erst bei < FAR − HYST — kein Flattern
 *    an der Grenze bei Spieler-Bewegung (Mechanik unverändert).
 * NAHBEREICH bitgleich: Instanzen < 54 m werden NIE gecullt; die Slot-
 * Kompression erhält die Instanz-Reihenfolge (siehe unten), also bleibt die
 * gezeichnete Instanzmenge UND Reihenfolge im Nahbereich identisch — auch für
 * den additiven Rim-Zwilling (gleiche Slot-Reihenfolge, gleiche Summierung).
 */
export const PROP_CULL_FAR_M = 90;
export const PROP_CULL_HYST_M = 6;

/**
 * Fern-Tris-Deckel (K2b): Fern-Instanzen (> PROP_CULL_FERN_BAND_UNTERGRENZE_M,
 * Kamera-Distanz) kehren nur zurück, solange die Summe ihrer geoTris unter
 * diesem Deckel liegt. Begründung (Analyse-Regel 3, EINMALIG): gemessenes
 * GLB-Fernband ≥ 60 m = 73 734 Tris = 22 % der Szene (distanz-cull-Vorher,
 * Lane m11-render3d-props-distanz-cull) → Deckel 74 000 erlaubt das komplette
 * gemessene Band und begrenzt Zuwachs aus künftiger Fernband-Dichte (die
 * fernband-Lane baut genau dort aus) auf ≈ 22 %-Niveau.
 *
 * Determinismus: Restauration in Build-Index-Reihenfolge über Registrierungs-
 * reihenfolge der Meshes; aktive Fern-Instanzen werden NIE evaktiert (kein
 * Flattern — Budget wird erst durch Deaktivierung > FAR frei).
 */
export const PROP_CULL_FERN_TRIS_DECKEL = 74_000;
/** Untergrenze des budgetierten Fernbands (Vorher-FAR; Nahband bleibt frei). */
export const PROP_CULL_FERN_BAND_UNTERGRENZE_M = 60;

/**
 * Kamera-Ausnahme (Hebel A, Lane m11-render3d-props-cull-fernband K2a): Kameras,
 * deren Auge > 30 m ÜBER DEM BODEN liegt, nehmen am Prop-Cull NICHT teil —
 * sie bekommen den vollen Build-Stand restauriert und rendern die komplette
 * GLB-/Prop-Kulisse. Grund: der Cull ist ein Spiel-Kamera-Budget (sichtbarer
 * Boden endet ~45 m, CAM_SETUP.game dist 25 / tilt 50°); Welt-Referenz-Kameras
 * fliegen darüber (overview: Auge 100 m, CAM_SETUP.overview main.ts:184) und
 * leerten bisher die Kulisse in Overview-Shots (Vorher: 0/115 GLB-Instanzen,
 * ~/games/.evidence/m11-render3d-props-cull-fernband/props-fernband-before.json).
 *
 * Spiel-Kamera NIE betroffen (Bitgleichkeit): Auge ≈ sin(50°)·25 + 0,6 ≈ 19,8 m
 * über Boden; maximale Zeilendifferenz Auge↔Boden ≤ 4,7 m (Klippe 2,6 m + Welle
 * 0,5 m vs. Wasser −1,6 m) → max ≈ 24,5 m < 30 m (Margin > 5 m). Shore/ground
 * (Auge 26/3,2 m) bleiben im Cull.
 */
export const PROP_CULL_KAMERA_AUSNAHME_UEBER_BODEN_M = 30;

/** Rein: Kamera-Ausnahme — true, wenn die Kamera vom Cull ausgenommen ist. */
export function propCullKameraAusnahme(camY: number, bodenY: number): boolean {
  return camY - bodenY > PROP_CULL_KAMERA_AUSNAHME_UEBER_BODEN_M;
}

/** Pre-Gate (billig, vor terrainHeight): Boden ≥ −1,6 m → unter diesem Auge-y
 *  kann die Ausnahme nie greifen (Spiel-Kamera-Pfad bleibt frei von Höhen-Lookups). */
const KAMERA_AUSNAHME_PRE_Y_M = PROP_CULL_KAMERA_AUSNAHME_UEBER_BODEN_M - 1.7;

/**
 * Rein: Sichtbarkeits-Entscheidung einer Instanz mit Hysterese. `culled` =
 * aktueller Zustand. Sichtbar bleibt, wer ≤ FAR ist; gecullte kehren erst
 * unter FAR − HYST zurück.
 */
export function propCullSichtbar(distM: number, culled: boolean): boolean {
  return culled
    ? distM < PROP_CULL_FAR_M - PROP_CULL_HYST_M
    : distM <= PROP_CULL_FAR_M;
}

// --- Instanz-Quoten-LOD (K1, Lane m11-render3d-propsgltf-distanz-lod) ---

/**
 * Quelle: Briefing K1 „Instanzen jenseits einer dokumentierten Distanz auf
 * Budget-Basis (Tri-Budget/Instanzquote) reduzieren bzw. cullen —
 * deterministisch aus Weltposition + Seed, kein Zufall pro Frame".
 *
 * Der Distanz-Cull allein (FAR 90 m) spart im Spiel-Fenster nur das Band
 * > 60 m (Vorher-Messung dieser Lane, ~/games/.evidence/
 * m11-render3d-propsgltf-distanz-lod/propsgltf-lod-vorher.json):
 * props.group = 282 962 Tris, davon 25–45 m 104 591 / 45–60 m 38 551 /
 * 60–90 m 101 069 / > 90 m 7 750 — der Rest liegt IM Cull-Fenster.
 *
 * Quoten-Tabelle (EINMALIG aus dieser Verteilung gerechnet, Analyse-Regel 3 —
 * kein Hand-Loop):
 *   ≤ 30 m  → 1,00  (Spielbereich um den Spieler: Kamera dist 25, tilt 50°,
 *                    fov 25° → dieser Ring ist die untere Bildhälfte; NIE
 *                    reduziert ⇒ Erhalt-Anker „Nahband ≤ 8 m Diff 0" ist
 *                    strukturell garantiert)
 *   30–45 m → 0,55  (oberes Bilddrittel, sichtbarer Grund endet ~45 m)
 *   45–90 m → 0,45  (Nebel-/Kulissenband; der Fernband-Bedarf der Lane
 *                    m11-render3d-props-cull-fernband bleibt erfüllt: der Ring
 *                    ist NICHT leer, sondern dünner besetzt)
 *   > 90 m  → 0     (bestehender Distanz-Cull)
 * Erwartung aus der Verteilung: ≈ 123 000 Tris = −43 % (Zielband 40–60 %).
 *
 * Determinismus: je Instanz EIN Hash aus (Weltposition, Mesh-Salz, Seed) —
 * stabil über Frames und Läufe (kein Math.random, keine Kameraposition in
 * der Auswahl). Die Quote hängt nur vom Distanzband ab; an den Bandgrenzen
 * sorgt PROP_LOD_HYST_M für späte Rückkehr (kein Flattern).
 */
export const PROP_LOD_NAH_M = 30;
export const PROP_LOD_MITTE_M = 45;
export const PROP_LOD_QUOTE_NAH = 1;
export const PROP_LOD_QUOTE_MITTE = 0.55;
export const PROP_LOD_QUOTE_FERN = 0.45;
/** Hysterese der Bandgrenzen (m): gecullte kommen erst unter Grenze − HYST zurück. */
export const PROP_LOD_HYST_M = 5;
/** LOD-Seed (Welt-Hash-Salz; ändert die Auswahl deterministisch, nie pro Frame). */
export const PROP_LOD_SEED = 0x9e3779b9;

/**
 * Kamera-Nahband des FRAME-LOD (InstancedMesh-Rest: Pilz + Zaun-Fallback):
 * 45 m = weit jenseits des Spieler-Rings. Kamera dist 25 + Spieler-Nahband 8
 * ≤ 33 m — so kann der Frame-LOD nie eine Instanz treffen, die ≤ 8 m um den
 * SPIELER liegt (Abnahme „Nahband Diff 0"); der Build-LOD (Anker) deckt den Rest.
 */
export const PROP_LOD_KAMERA_NAH_M = 45;

/** Rein: Instanzquote eines Distanzbands (0 = nicht zeichnen). */
export function propLodQuote(distM: number): number {
  if (Number.isNaN(distM)) return PROP_LOD_QUOTE_NAH; // NaN-Schutz: nie doppelt cullen
  if (distM <= PROP_LOD_KAMERA_NAH_M) return PROP_LOD_QUOTE_NAH;
  if (distM <= PROP_CULL_FERN_BAND_UNTERGRENZE_M) return PROP_LOD_QUOTE_MITTE;
  if (distM <= PROP_CULL_FAR_M) return PROP_LOD_QUOTE_FERN;
  return 0;
}

/**
 * Rein: stabiler Hash einer Weltposition in [0, 1). Deterministisch über
 * Plattformen (Math.imul = exakte 32-bit-Multiplikation), quantisierte
 * Position (mm) → zwei FNV-Runden + Avalanche. `salt` trennt Mesh-Typen
 * (propsGltf.ts setzt mesh.name je Rezept).
 */
export function propLodHashUnit(x: number, z: number, salt: number): number {
  let h = (2166136261 ^ salt) >>> 0;
  h = Math.imul(h ^ (Math.round(x * 1000) | 0), 16777619) >>> 0;
  h = Math.imul(h ^ (Math.round(z * 1000) | 0), 16777619) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Rein: Sichtbarkeit einer Instanz unter Distanz-Cull + Quoten-LOD.
 * `culled` = aktueller Zustand; gecullte Instanzen werden mit d + HYST geprüft
 * (Rückkehr erst tiefer im Band → kein Flattern an der Grenze).
 */
export function propLodSichtbar(distM: number, hashUnit: number, culled: boolean): boolean {
  if (Number.isNaN(distM)) return true; // kaputte Matrix: nicht doppelt cullen
  const d = culled ? distM + PROP_LOD_HYST_M : distM;
  if (d > PROP_CULL_FAR_M) return false;
  return hashUnit < propLodQuote(d);
}

/** LOD-Schalter (Probe/Abnahme: `__lf3dPropLod.setEnabled(false)` = Build-Stand). */
let propLodEnabled = true;
export function propLodSetEnabled(v: boolean): void {
  propLodEnabled = v;
  if (!v) propCullRestoreAlles();
  else propCullLastCamKey = null; // nächster Cull-Frame rechnet voll
}
export function propLodAktiv(): boolean {
  return propLodEnabled;
}

// --- Anker-LOD für die gemergte Atlas-Backe (K1) -----------------------------

/**
 * Warum ein ANKER-LOD und nicht der Kamera-Cull: `propsGltf.ts` backt die
 * GLB-Instanzen je (Atlas, castShadow) zu EINEM Mesh (Lane
 * m11-render3d-propsgltf-instancing-w2 — Draw-Call-Budget). Ein gemergtes Mesh
 * hat keine Instanzen mehr, auf die ein Frame-Cull zugreifen könnte (belegt
 * K0: `props.group` 679 548 Tris, davon 548 320 im Haupt-Pass und 131 228 im
 * Schatten-Pass; nur 2 Meshes sind noch InstancedMesh).
 *
 * Deshalb wird die Instanzmenge EINMAL beim Build (deterministisch aus
 * Weltposition + Seed) budgetiert — exakt der Briefing-Wortlaut „deterministisch
 * aus Weltposition + Seed, KEIN Zufall pro Frame". Der Anker ist der
 * Build-Mittelpunkt der Props (`PropFieldGltf(cx, cz)` = Spielerpose beim Build):
 *   ≤ 30 m  1,00  (Nahband unangetastet → „Nahband ≤ 8 m Diff 0" strukturell)
 *   30–45 m 0,60
 *   45–60 m 0,40
 *   60–90 m 0,25
 *   > 90 m  0     (Weltrand; deckungsgleich mit dem Kamera-Cull)
 * Zahlen EINMALIG aus der K0-Anker-Verteilung gerechnet (Analyse-Regel 3):
 * 30–45 m = 58 013 Tris, 45–60 m = 27 782, 60–90 m = 83 844 (davon 69 624
 * Geröll-Wandfuß) → diese Quoten bringen ~−38 % Instanz-Tris und wirken
 * dreifach (Solid-Bake, Schatten-Pass, Sil-Rim) ⇒ Zielband 40–60 % Frame-Tris.
 *
 * STRUKTUR-Typen (Zäune, Mauern, Säulen, Treppen, Torbögen …) sind AUSGENOMMEN:
 * eine gehashte Teilmenge würde Löcher in eine sonst geschlossene Zaunlinie/
 * Mauerreihe reißen (art-director-Kriterium „keine Löcher im begehbaren Band").
 */
export const PROP_LOD_STRUKTUR_KEYS: readonly string[] = [
  "ruin_fence",
  "ruin_wall",
  "ruin_chapel_wall",
  "ruin_column",
  "ruin_grave",
  "ruin_stairs",
  "ruin_well",
  "ruin_fallen_arch",
  "ruin_statue",
  "ruinen-torbogen",
  "ruinen-obelisk",
];

/** Rein: Struktur-Typ? (`prop:ruin_wall`, `propfb:ruin_fence`, `ruinen-obelisk` …) */
export function propLodStruktur(key: string): boolean {
  return PROP_LOD_STRUKTUR_KEYS.some((k) => key.includes(k));
}

/** Salz je Typ (Mesh-Name/TypeId) — trennt Typen an derselben Weltposition. */
export function propLodSalt(key: string): number {
  let h = PROP_LOD_SEED >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Rein: Anker-Quote (1 = voll, 0 = nicht backen). Struktur immer 1. */
export function propLodAnkerQuote(distM: number, struktur: boolean): number {
  if (struktur || Number.isNaN(distM)) return 1;
  if (distM <= PROP_LOD_NAH_M) return 1;
  if (distM <= PROP_LOD_MITTE_M) return 0.6;
  if (distM <= PROP_CULL_FERN_BAND_UNTERGRENZE_M) return 0.4;
  if (distM <= PROP_CULL_FAR_M) return 0.25;
  return 0;
}

/** Rein: Build-Zeit-Auswahl einer Instanz (Anker-Distanz + stabiler Hash). */
export function propLodAnkerSichtbar(distM: number, hashUnit: number, struktur: boolean): boolean {
  const q = propLodAnkerQuote(distM, struktur);
  if (q >= 1) return true;
  if (q <= 0) return false;
  return hashUnit < q;
}

/**
 * Sil-Rim-Grenze (K1): nur Instanzen ≤ 30 m um den Anker legen die additive
 * Silhouetten-Hülle an. Begründung: der Rim ist als EIN gemergtes Mesh
 * 283 046 Tris = 36 % der Props-Last (K0), bei Ferne ist er ohnehin
 * sub-pixel/nebelgedeckt (Mond-Licht-Kante). Die Props selbst bleiben
 * vollständig — es verschwindet nur die Ferne-Kontur, keine Geometrie.
 */
export const PROP_RIM_NAH_M = PROP_LOD_MITTE_M; // 45 m: bis zum Ende des sichtbaren Grunds
export function propRimSichtbar(distM: number): boolean {
  return Number.isNaN(distM) ? true : distM <= PROP_RIM_NAH_M;
}

/**
 * Mond-Schatten-Grenze (K2 „nur noch Nahband-Props werfen Mond-Schatten"):
 * im Bake werden Near-Instanzen (≤ 30 m) zuerst gebacken; der Schatten-Pass
 * zeichnet per `setDrawRange` nur diesen Prefix (0 zusätzliche Draw-Calls).
 */
export const PROP_SHADOW_NAH_M = 25; // unmittelbarer Spielring (Kamera dist 25)
export function propShadowSichtbar(distM: number): boolean {
  return Number.isNaN(distM) ? true : distM <= PROP_SHADOW_NAH_M;
}

// --- Mitwandernder LOD-Anker (K1, Lane m11-render3d-props-lod-anker) ---------
//
// Befund der Vorgänger-Lane (docs/lanes/m11-render3d-propsgltf-distanz-lod.md,
// offener Punkt 1): der Anker-LOD dünnt relativ zur BUILD-POSE aus. Läuft der
// Spieler 45 m+ hinaus, liegt der 45–60-m-Ring um IHN großteils jenseits der
// Anker-Bänder (Quote 0,25 ab 60 m, 0 ab 90 m) — die Streuung um den Spieler
// wird dünner als am Start, im Extremfall verschwinden Instanzen im Nahband.
//
// Hebel: der LOD-/Cull-Anker wandert mit dem Spieler in 16-m-Zellen
// (`floor(pos / 16 m)`). Der Rebuild passiert NUR beim Zellwechsel (~1× je
// 16 m statt je Frame) — kein Frame-Rebuild. Die deterministische Streuung
// (placeProps + Seed) und die Budget-Auswahl bleiben am BUILD-Anker; nur die
// Ausdünnungs-Referenz (und die Schatten-/Rim-Bänder) folgen dem Spieler.
// Damit ist der 45–60-m-Ring um den Spieler immer ~0,40 (statt 1,0/0,6/0,4/
// 0,25/0 je nach Anker-Distanz).

/** Kantenlänge der Follow-Zelle (m). */
export const PROP_LOD_ANKER_ZELLE_M = 16;

/** Rein: Zellenindex einer Weltkoordinate im 16-m-Raster (floor). */
export function propLodAnkerZelle(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.floor(v / PROP_LOD_ANKER_ZELLE_M);
}

/** Zustand des Follow-Ankers (reiner Zähler, kein three/DOM). */
export interface PropLodAnkerStand {
  zelleX: number;
  zelleZ: number;
  rebuilds: number;
}

export function propLodAnkerStart(x: number, z: number): PropLodAnkerStand {
  return { zelleX: propLodAnkerZelle(x), zelleZ: propLodAnkerZelle(z), rebuilds: 0 };
}

/**
 * Rein: Tick des Follow-Ankers. true = ZELLWECHSEL → genau EIN Rebuild nötig;
 * gleiche Zelle bleibt 0. Mutiert nur den Zähler/Zellstand, nie Weltzustand.
 * 1000 Ticks in derselben Zelle ⇒ 0 Rebuilds (Vertrag K1-Test).
 */
export function propLodAnkerTick(stand: PropLodAnkerStand, x: number, z: number): boolean {
  const zx = propLodAnkerZelle(x);
  const zz = propLodAnkerZelle(z);
  if (zx === stand.zelleX && zz === stand.zelleZ) return false;
  stand.zelleX = zx;
  stand.zelleZ = zz;
  stand.rebuilds++;
  return true;
}

/**
 * Kandidat der Anker-LOD-Auswahl (je Instanz: Weltposition + behalten?).
 * Wird beim Build mitgeschrieben (PropsStatus.lodCandidates) — Mess-SSOT für
 * die Ring-Quote, damit die Abnahme NICHT den Build nachbauen muss (die
 * Budget-Auswahl ist nicht trivial reproduzierbar).
 */
export interface PropLodCandidate {
  key: string;
  x: number;
  z: number;
  kept: boolean;
}

/**
 * Rein: Instanz-Quote im Distanzring [r0, r1) um (x, z) — behaltene /
 * Kandidaten. STRUKTUR-Typen (Zäune/Mauern) sind per Vertrag vom LOD
 * ausgenommen und zählen nicht mit (sie würden die Quote künstlich heben).
 * quote = null, wenn der Ring keine Kandidaten enthält.
 */
export function propLodRingQuote(
  candidates: readonly PropLodCandidate[],
  x: number,
  z: number,
  r0 = PROP_LOD_MITTE_M,
  r1 = PROP_CULL_FERN_BAND_UNTERGRENZE_M,
): { cand: number; kept: number; quote: number | null } {
  let cand = 0;
  let kept = 0;
  for (const c of candidates) {
    if (propLodStruktur(c.key)) continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < r0 || d >= r1) continue;
    cand++;
    if (c.kept) kept++;
  }
  return { cand, kept, quote: cand > 0 ? kept / cand : null };
}


/**
 * Einstieg eines InstancedMesh in den Cull (SSOT-Kennung): applyPropsNight-
 * Ambient (diese Datei) setzt `userData.lfPropsNightAmbient` — JEDES Prop-
 * Material (Fallbacks, GLBs, Extras; propsGltf.ts) trägt sie, Rim-Zwillinge
 * (ShaderMaterial) und fremde InstancedMeshes nicht.
 */
function lfIsPropCullMaterial(mat: THREE.Material | undefined): boolean {
  const ud = mat?.userData as Record<string, unknown> | undefined;
  return ud?.lfPropsNightAmbient === true;
}

interface PropCullMeshEntry {
  mesh: THREE.InstancedMesh;
  /** Build-Stand der Instanz-Matrizen (SSOT: Matrizen sind nach dem Build statisch). */
  orig: Float32Array;
  /** Aktive Slots 0..active-1 halten Instanz-Indizes AUFSTEIGEND (Reihen-
   *  folge-Invariante → Draw-Order stabil → Nahbereich bitgleich). */
  instAtSlot: Int32Array;
  slotOfInst: Int32Array;
  active: number;
  geoTris: number;
  /** LOD-Hash je Instanz in [0,1) (K1: Quoten-LOD; stabil aus Weltposition). */
  lodUnit: Float32Array;
  /** Quoten-LOD aktiv (Produktion: true; reine Distanz-Cull-Tests: false). */
  lod: boolean;
  /** Struktur-Typ (Zaun/Mauer): Quote 1, nur der >90-m-Cull greift. */
  struktur: boolean;
}

const propCullEntries: PropCullMeshEntry[] = [];
/** instanceMatrix-Attribut → Eintrag: erkennt Rim-Zwillinge, die dasselbe
 *  InstancedBufferAttribute teilen (eliteRim.ts attach: `rim.instanceMatrix =
 *  mesh.instanceMatrix`) — deren count führt der Cull nach, sonst zeichneten
 *  sie Slots als Geister, die der Prop-Mesh längst nicht mehr zeichnet. */
const propCullByAttr = new Map<THREE.BufferAttribute, PropCullMeshEntry>();
/** Bekannte Rim-Zwillinge (Reviewer-Sollte 2): Count-Sync am Ende JEDES
 *  Cull-Durchlaufs — nicht erst beim eigenen Draw des Zwillings. */
const propCullTwins = new Set<{ mesh: THREE.InstancedMesh; entry: PropCullMeshEntry }>();
let propCullLastCamKey: string | null = null;
/** Letzte Cull-Kameraposition (Probe-Hook `__lf3dPropsLodProbe.sample`, K3). */
let propCullLastCamPos: { x: number; y: number; z: number } | null = null;

/**
 * Registriert ein Prop-InstancedMesh für den Distanz-Cull (idempotent über
 * `userData.lfPropCullRegistered`). Kopiert die Build-Matrizen als
 * Wiederherstellungs-Quelle. Zurückgegeben wird der Eintrag (Tests).
 */
export function registerPropCullMesh(
  mesh: THREE.InstancedMesh,
  opts: { lod?: boolean } = {},
): PropCullMeshEntry {
  const ud = mesh.userData as Record<string, unknown>;
  if (ud.lfPropCullRegistered) {
    return propCullEntries.find((e) => e.mesh === mesh) as PropCullMeshEntry;
  }
  ud.lfPropCullRegistered = true;
  const n = mesh.count;
  const orig = new Float32Array(n * 16);
  orig.set(mesh.instanceMatrix.array.subarray(0, n * 16));
  // Mesh-Salz aus dem Namen (propsGltf.ts setzt `prop:…`/`propextra:…`/`propfb:…`)
  // → Instanzen verschiedener Typen an derselben Stelle fallen unabhängig.
  let salt = 0;
  const name = mesh.name ?? "";
  for (let i = 0; i < name.length; i++) salt = Math.imul(salt ^ name.charCodeAt(i), 16777619) >>> 0;
  const lodUnit = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    lodUnit[i] = propLodHashUnit(orig[i * 16 + 12], orig[i * 16 + 14], (salt ^ PROP_LOD_SEED) >>> 0);
  }
  const entry: PropCullMeshEntry = {
    mesh,
    orig,
    instAtSlot: new Int32Array(n).map((_, i) => i),
    slotOfInst: new Int32Array(n).map((_, i) => i),
    active: n,
    geoTris: Math.round(
      (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3,
    ),
    lodUnit,
    lod: opts.lod === true,
    struktur: propLodStruktur(name),
  };
  propCullEntries.push(entry);
  propCullByAttr.set(mesh.instanceMatrix, entry);
  propCullLastCamKey = null; // Registrierung ändert den Zustand → volle Aktualisierung
  return entry;
}

/** Deaktiviert Instanz i (heraus aus dem aktiven Bereich, Reihenfolge bleibt). */
function propCullDeactivate(e: PropCullMeshEntry, i: number): void {
  const s = e.slotOfInst[i];
  const last = e.active - 1;
  const dst = e.mesh.instanceMatrix.array as Float32Array;
  for (let k = s; k < last; k++) {
    const inst = e.instAtSlot[k + 1];
    dst.set(e.orig.subarray(inst * 16, inst * 16 + 16), k * 16);
    e.instAtSlot[k] = inst;
    e.slotOfInst[inst] = k;
  }
  e.slotOfInst[i] = -1;
  e.instAtSlot[last] = -1;
  e.active--;
}

/** Aktiviert Instanz i wieder (einsortiert aufsteigend, Reihenfolge bleibt). */
function propCullActivate(e: PropCullMeshEntry, i: number): void {
  // Einfügeposition: erster aktiver Slot mit Instanz-Index > i (Binärsuche).
  let lo = 0;
  let hi = e.active;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (e.instAtSlot[mid] < i) lo = mid + 1;
    else hi = mid;
  }
  const dst = e.mesh.instanceMatrix.array as Float32Array;
  for (let k = e.active - 1; k >= lo; k--) {
    const inst = e.instAtSlot[k];
    dst.set(e.orig.subarray(inst * 16, inst * 16 + 16), (k + 1) * 16);
    e.instAtSlot[k + 1] = inst;
    e.slotOfInst[inst] = k + 1;
  }
  dst.set(e.orig.subarray(i * 16, i * 16 + 16), lo * 16);
  e.instAtSlot[lo] = i;
  e.slotOfInst[i] = lo;
  e.active++;
}

/**
 * Build-Stand restaurieren (Hebel A, K2a): ALLE registrierten Prop-Meshes
 * voll aktivieren (Matrizen aus `orig`, Count = Build-Umfang) — Overview-/
 * Hoch-Kameras rendern die komplette Kulisse. No-Op für Meshes im Build-Stand
 * (active == total ⇒ Slot-Reihenfolge bereits Identität). Rim-Zwillinge
 * werden im selben Schritt nachgeführt. `propCullLastCamKey = null` zwingt
 * dem nächsten Spiel-Kamera-Durchlauf eine volle Aktualisierung → der
 * Spiel-Frame kehrt bitgleich in den gecullten Soll-Zustand zurück
 * (Deaktivierung in Index-Reihenfolge ⇒ dieselbe aufsteigende Slot-Folge).
 */
/** Exportiert für Tests (Hebel A): Build-Stand-Restore ist Hook-intern nicht
 *  direkt prüfbar — der Test ruft diese Funktion nach einem Cull-Lauf auf. */
export function propCullRestoreAlles(): void {
  for (const e of propCullEntries) {
    const total = e.orig.length / 16;
    if (e.active === total) continue;
    (e.mesh.instanceMatrix.array as Float32Array).set(e.orig);
    e.instAtSlot = new Int32Array(total).map((_, i) => i);
    e.slotOfInst = new Int32Array(total).map((_, i) => i);
    e.active = total;
    e.mesh.count = total;
    e.mesh.instanceMatrix.needsUpdate = true;
  }
  for (const t of propCullTwins) {
    if (t.mesh.count !== t.entry.active) t.mesh.count = t.entry.active;
  }
  propCullLastCamKey = null; // nächster Cull-Kamera-Frame: volle Aktualisierung
}

export interface PropCullFrameStats {
  farM: number;
  hystM: number;
  cam: { x: number; y: number; z: number };
  /** cull ↔ restore-Änderungen dieses Aufrufs (0 = nur Sichtprüfung). */
  changes: number;
  /** Aktive Fern-Tris (K2b Deckel-Bilanz). */
  fernTris: number;
  meshes: { active: number; total: number; geoTris: number }[];
}

/**
 * Ein Cull-Durchlauf über ALLE registrierten Prop-Meshes für eine Kameraposi-
 * tion (idempotent; dedupliziert auf die Kameraposition — ein Frame ruft den
 * Hook je gezeichnetem Mesh, der erste aktualisiert alle). Sortierte Slot-
 * Kompression: culled Instanzen wandern als Lücken nach hinten, aktive
 * bleiben aufsteigend sortiert → die gezeichnete Instanzfolge ist eine
 * TEILFOLGE der Build-Folge (kein Swap-Chaos) → Nahbereich bitgleich, auch
 * für den additiven Rim-Zwilling.
 */
export function runPropDistanceCull(cam: { x: number; y: number; z: number }): PropCullFrameStats {
  if (!propLodEnabled) {
    // Abnahme-Schalter (K3 A/B): LOD AUS ⇒ exakt der Build-Stand.
    propCullRestoreAlles();
    return { farM: PROP_CULL_FAR_M, hystM: PROP_CULL_HYST_M, cam, changes: 0, fernTris: -1, meshes: propCullEntries.map(propCullEntryStats) };
  }
  propCullLastCamPos = { x: cam.x, y: cam.y, z: cam.z };
  const camKey = `${cam.x},${cam.y},${cam.z}`;
  if (camKey === propCullLastCamKey) {
    return { farM: PROP_CULL_FAR_M, hystM: PROP_CULL_HYST_M, cam, changes: 0, fernTris: -1, meshes: propCullEntries.map(propCullEntryStats) };
  }
  propCullLastCamKey = camKey;
  let changes = 0;
  /** Aktive Fern-Tris über alle Meshes (K2b Fern-Tris-Deckel). */
  let fernTris = 0;
  for (const e of propCullEntries) {
    const orig = e.orig;
    // Phase 1 — Deaktivierung (SSOT: propCullSichtbar(d, false) === false ⇔
    // d > FAR): gibt Fern-Budget frei, BEVOR Phase 2 neue Instanzen einlädt.
    let changed = false;
    for (let i = 0; i < e.slotOfInst.length; i++) {
      if (e.slotOfInst[i] < 0) continue;
      const o = i * 16;
      const dx = orig[o + 12] - cam.x;
      const dy = orig[o + 13] - cam.y;
      const dz = orig[o + 14] - cam.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const sichtbar = e.lod && !e.struktur
        ? propLodSichtbar(d, e.lodUnit[i], false)
        : propCullSichtbar(d, false);
      if (!sichtbar) {
        propCullDeactivate(e, i);
        changed = true;
        changes++;
      } else if (d > PROP_CULL_FERN_BAND_UNTERGRENZE_M) {
        fernTris += e.geoTris; // aktive Fern-Instanz verbraucht Budget
      }
    }
    // Phase 2 — Aktivierung in Index-Reihenfolge (aufsteigende Slot-Folge
    // bleibt erhalten → Nahbereich bitgleich, auch Rim-Zwilling). Nahband
    // (≤ 60 m) ALWAYS aktiv; Fern-Rückkehr (60 < d < FAR − HYST) nur im
    // Budget — sonst bleibt die Instanz gecullt (kein Evikt Aktiver).
    for (let i = 0; i < e.slotOfInst.length; i++) {
      if (e.slotOfInst[i] >= 0) continue;
      const o = i * 16;
      const dx = orig[o + 12] - cam.x;
      const dy = orig[o + 13] - cam.y;
      const dz = orig[o + 14] - cam.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const zurueck = e.lod && !e.struktur
        ? propLodSichtbar(d, e.lodUnit[i], true)
        : propCullSichtbar(d, true);
      if (!zurueck) continue; // bleibt gecullt (Hysterese + LOD-Quote)
      if (d > PROP_CULL_FERN_BAND_UNTERGRENZE_M) {
        if (fernTris + e.geoTris > PROP_CULL_FERN_TRIS_DECKEL) continue; // Deckel
        fernTris += e.geoTris;
      }
      propCullActivate(e, i);
      changed = true;
      changes++;
    }
    if (changed) e.mesh.instanceMatrix.needsUpdate = true;
    // Count NACHführen (auch unverändert — billig): aktive Instanzen zeichnet
    // nur, wer im count-Bereich liegt.
    if (e.mesh.count !== e.active) e.mesh.count = e.active;
  }
  // Rim-Zwillinge SOFORT nachführen (Reviewer-Sollte 2): im selben Frame —
  // zeichnet der Zwilling VOR seinem Prop-Mesh, trug er sonst den Vorframe-
  // Count (1-Frame-Geister im additiven Rim).
  for (const t of propCullTwins) {
    if (t.mesh.count !== t.entry.active) t.mesh.count = t.entry.active;
  }
  // Diag-Hook (Muster __lf3dProps): Probe-Lesung von Kameraposition + Counts.
  (globalThis as unknown as Record<string, unknown>).__lf3dPropCull = {
    farM: PROP_CULL_FAR_M,
    hystM: PROP_CULL_HYST_M,
    fernTris,
    cam: { ...cam },
    meshes: propCullEntries.map(propCullEntryStats),
  };
  return { farM: PROP_CULL_FAR_M, hystM: PROP_CULL_HYST_M, cam, changes, fernTris, meshes: propCullEntries.map(propCullEntryStats) };
}

function propCullEntryStats(e: PropCullMeshEntry): { active: number; total: number; geoTris: number } {
  return { active: e.active, total: e.orig.length / 16, geoTris: e.geoTris };
}

/**
 * Test-/Probe-Rücksetzer: verwirft alle Registrierungen. HINWEIS: `mesh.count`
 * und Slot-Matrizen der registrierten Meshes werden NICHT zurückgeschrieben —
 * Tests bauen frische Meshes; für einen Produktions-Reset (Szenen-Rebuild)
 * wäre zusätzlich count/Matrizen je Eintrag aus `orig` wiederherzustellen
 * (offener Punkt, siehe Lane-Doku).
 */
export function propCullResetForTests(): void {
  propCullEntries.length = 0;
  propCullByAttr.clear();
  propCullTwins.clear();
  propCullLastCamKey = null;
}

/**
 * Verkabelung OHNE fremde Claims (main.ts rendert props.group, propsGltf.ts
 * baut die Meshes — beide fremd-geclaimed, Disponent claims.json 2026-11-30):
 * der InstancedMesh-Prototyp-Hook hängt den Cull an DEN RENDER-PFAD. Gates:
 *  1. nur PerspectiveCameras (Haupt-Kamera; Schatten-/Post-Kameras nie),
 *  2. Rim-Zwilling über geteilte instanceMatrix → nur count nachführen,
 *  3. Prop-Material über lfIsPropCullMaterial → registrieren + Cull laufen
 *     lassen (dedupliziert auf Kameraposition — 1× je Frame).
 */
type PropCullOnBeforeRender = (
  this: THREE.InstancedMesh,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  group: THREE.Group,
) => void;

const lfPropCullOnBeforeRender: PropCullOnBeforeRender = function (this, _renderer, _scene, camera, _geometry, material) {
  if (!camera || !(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return;
  const p = _matrixPositionFromCamera(camera);
  // Hebel A (K2a): Overview-/Hoch-Kameras nehmen NICHT am Cull teil — Build-
  // Stand restaurieren (einmal je Kamera-Wechsel) und Kulisse voll rendern.
  if (p.y > KAMERA_AUSNAHME_PRE_Y_M && propCullKameraAusnahme(p.y, terrainHeight(p.x, p.z))) {
    propCullRestoreAlles();
    // Diag-Hook für Probes: voller Stand unter der Ausnahme-Kamera.
    (globalThis as unknown as Record<string, unknown>).__lf3dPropCull = {
      farM: PROP_CULL_FAR_M,
      hystM: PROP_CULL_HYST_M,
      kameraAusnahme: true,
      cam: { ...p },
      meshes: propCullEntries.map(propCullEntryStats),
    };
    return;
  }
  // Rim-Zwilling: geteilte instanceMatrix → Count des Prop-Eintrags übernehmen
  // (Zwilling merken — runPropDistanceCull sync't ihn zusätzlich am Ende).
  const twin = propCullByAttr.get(this.instanceMatrix);
  if (twin && twin.mesh !== this) {
    if (this.count !== twin.active) this.count = twin.active;
    propCullTwins.add({ mesh: this, entry: twin });
    return;
  }
  if (!lfIsPropCullMaterial(material)) return;
  const ud = this.userData as Record<string, unknown>;
  if (!ud.lfPropCullRegistered) registerPropCullMesh(this, { lod: true });
  runPropDistanceCull(p);
};

const _lfCamPos = new THREE.Vector3();
function _matrixPositionFromCamera(camera: THREE.Camera): { x: number; y: number; z: number } {
  camera.matrixWorld.decompose(_lfCamPos, _lfQuat, _lfScl);
  return { x: _lfCamPos.x, y: _lfCamPos.y, z: _lfCamPos.z };
}
const _lfQuat = new THREE.Quaternion();
const _lfScl = new THREE.Vector3();

// Hook EINMAL installieren (Modul-Side-Effekt). HMR: bei Modul-Neuladen wird
// der Hook neu installiert und die Szene ohnehin neu gebaut (frische Meshes,
// frische Registrierungen) — die Registrierungs-Flags alter Meshes sind damit
// folgenlos.
const lfPropCullProto = THREE.InstancedMesh.prototype as unknown as {
  onBeforeRender?: PropCullOnBeforeRender;
};
if (lfPropCullProto.onBeforeRender !== lfPropCullOnBeforeRender) {
  lfPropCullProto.onBeforeRender = lfPropCullOnBeforeRender;
}

// --- Probe-/Abnahme-Hooks (K1/K3, Lane m11-render3d-propsgltf-distanz-lod) ---
// Mess-Hooks, kein Spielverhalten: LOD-Schalter für das A/B (LOD AN vs. AUS am
// selben Frame) und eine Stichprobe der AKTIVEN Instanzen relativ zur Kamera
// (Nahband ≤ 8 m) für die Kamerafahrt-Prüfung K3.
(globalThis as unknown as Record<string, unknown>).__lf3dPropLod = {
  setEnabled: (v: boolean) => {
    propLodSetEnabled(v);
    return propLodEnabled;
  },
  enabled: () => propLodEnabled,
  quote: (d: number) => propLodQuote(d),
  stufen: { nahM: PROP_LOD_NAH_M, mitteM: PROP_LOD_MITTE_M, fernM: PROP_CULL_FAR_M },
};

(globalThis as unknown as Record<string, unknown>).__lf3dPropsLodProbe = {
  /** Aktive Instanzen je Mesh + Nahband (≤ 8 m zur letzten Cull-Kamera, stabiler Hash). */
  sample: () => {
    const cam = propCullLastCamPos;
    let active = 0;
    let nah8 = 0;
    const nahMatrices: number[][] = [];
    const perMesh: { name: string; active: number; total: number }[] = [];
    for (const e of propCullEntries) {
      const arr = e.mesh.instanceMatrix.array as Float32Array;
      for (let s = 0; s < e.active; s++) {
        active++;
        if (!cam) continue;
        const o = s * 16;
        const d = Math.hypot(arr[o + 12] - cam.x, arr[o + 13] - cam.y, arr[o + 14] - cam.z);
        if (d <= 8) {
          nah8++;
          nahMatrices.push(Array.from(arr.slice(o, o + 16)));
        }
      }
      perMesh.push({ name: e.mesh.name, active: e.active, total: e.orig.length / 16 });
    }
    nahMatrices.sort((a, b) => {
      for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    });
    let h = 0xcbf29ce484222325n;
    for (const m of nahMatrices) {
      for (const v of m) {
        const u = new Uint8Array(new Float32Array([v]).buffer);
        for (let i = 0; i < 4; i++) {
          h ^= BigInt(u[i]);
          h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
        }
      }
    }
    return { active, nah8: { count: nah8, hash: h.toString(16) }, lod: propLodEnabled, cam, perMesh };
  },
};
